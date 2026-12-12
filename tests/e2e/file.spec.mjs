import { test, expect } from '@playwright/test';
import { randomBytes, createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { handler } from '../../server/api.js';

const source = file => readFile(new URL('../../'+file,import.meta.url),'utf8');
const admin = '30000000-0000-4000-8000-000000000001';
const site = '10000000-0000-4000-8000-000000000001';

test('file:// usa preflight, Bearer, todas as páginas e recebe nova NF sem recarregar', async ({page},info) => {
  test.setTimeout(90000);
  const token = randomBytes(32).toString('base64url');
  const env = {NOTAFLOW_TOKEN_SHA256:createHash('sha256').update(token).digest('hex'),
    NOTAFLOW_ALLOW_PRICES:'true', NOTAFLOW_ALLOW_ACCESS_KEY:'true'};
  const db = new PGlite();
  const traffic = [];
  const query = async (sql,params) => {
    await db.exec('set role nf_api_reader');
    try { return await db.query(sql,params); }
    finally { await db.exec('reset role'); }
  };
  const api = handler('list',{env,query});
  const server = createServer(async (req,res)=>{
    await api(req,res);
    traffic.push([req.method,req.headers.origin,res.statusCode,req.url]);
  });
  try {
    await db.exec(`
      create role authenticated; create role anon;
      create schema auth; create table auth.users(id uuid primary key,email text);
      create function auth.uid() returns uuid language sql stable as $$ select '${admin}'::uuid; $$;
      grant usage on schema auth to authenticated;
    `);
    await db.exec((await source('supabase/BANCO.sql')).replace('create extension if not exists pgcrypto;',''));
    await db.exec(await source('supabase/API_LEITURA.sql'));
    await db.exec(`
      insert into auth.users values ('${admin}','admin@example.test');
      update public.nf_profiles set role='admin' where user_id='${admin}';
      insert into public.nf_sites(id,name) values ('${site}','Teste');
      insert into nf_api_private.allowed_sites values ('${site}');
      grant select(access_key) on public.nf_invoices to nf_api_reader;
      grant select(unit_price) on public.nf_materials to nf_api_reader;
      insert into public.nf_materials(site_id,sap_code,forms_code,description,status,quantity,unit_price,auto_group_on_insert)
      select '${site}','00'||i,'0'||i,'<b>Teste</b>','solicitado',2,1.25,false from generate_series(1,103) i;
    `);
    await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
    // Troca apenas a origem de destino, inclusive na CSP. Nenhuma interceptação de rede.
    const html = await source('public/api/consulta.html');
    const path = info.outputPath('consulta.html');
    await writeFile(path,html.replaceAll('https://controle-notas-sap.vercel.app','http://127.0.0.1:'+server.address().port));
    await page.goto(pathToFileURL(path).href);
    const input = page.getByLabel('Token de leitura');
    const connect = page.getByRole('button',{name:'Conectar',exact:true});
    const state = page.locator('#state');
    await input.fill(randomBytes(32).toString('base64url'));
    await connect.click();
    await expect(state).toHaveText('Erro 401');
    await input.fill(token);
    await connect.click();
    await expect(state).toHaveText('Conectado',{timeout:10000});
    await expect(input).toHaveValue('');
    expect(traffic.some(([verb,origin,code])=>verb==='OPTIONS' && origin==='null' && code===204)).toBe(true);
    expect(traffic.filter(([verb,,code])=>verb==='GET'&&code===200)).toHaveLength(2);
    await expect(page.locator('#count')).toContainText('103 material');
    await expect(page.locator('tbody tr')).toHaveCount(100);
    await expect(page.locator('tbody b')).toHaveCount(0);
    await page.getByText('Próxima',{exact:true}).click();
    await expect(page.locator('tbody tr')).toHaveCount(3);
    await page.getByLabel('Código Forms').fill('03');
    await page.getByLabel('Código SAP').fill('003');
    await page.getByLabel('Atualização automática').selectOption('30');
    await page.getByRole('button',{name:'Atualizar',exact:true}).click();
    await expect(page.locator('tbody tr')).toHaveCount(1);
    await expect(page.locator('tbody')).toContainText('Pedido');
    await page.locator('summary').click();
    const json = async () => JSON.parse(await page.locator('#json').textContent()).data[0];
    const item = await json();
    expect(item.codigo_sap).toBe('003');
    expect(item.codigo_forms).toBe('03');
    expect(item.valor_total).toBe(2.5);
    expect(item.nota_fiscal).toBeNull();
    await db.query("select public.nf_save_invoice(null,'00042',$1,current_date,'',$2)",['0'.repeat(44),[item.id]]);
    await expect(page.locator('tbody')).toContainText('00042',{timeout:40000});
    await expect(page.locator('tbody')).toContainText('Nota recebida');
    expect((await json()).nota_fiscal.chave_acesso).toBe('0'.repeat(44));
    expect(JSON.stringify(traffic)).not.toContain(token);
    expect(await page.content()).not.toContain(token);
    expect(await page.evaluate(()=>[localStorage.length,sessionStorage.length])).toEqual([0,0]);
    await page.getByText('Desconectar',{exact:true}).click();
    await expect(page.locator('tbody tr')).toHaveCount(0);
    await expect(page.locator('#json')).toBeEmpty();
    await expect(state).toHaveText('Desconectado');
  } finally {
    server.close();
    await db.close();
  }
});
