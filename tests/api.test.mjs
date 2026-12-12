import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {PGlite} from '@electric-sql/pglite';
import {handler} from '../server/api.js';
import {connectionOptions} from '../server/materials.js';
import {localServer} from '../server/local.js';

const sql=name=>readFileSync(new URL('../supabase/'+name+'.sql',import.meta.url),'utf8');
const token=randomBytes(32).toString('base64url');
const auth='Bearer '+token;
const env={NOTAFLOW_TOKEN_SHA256:createHash('sha256').update(token).digest('hex'),NOTAFLOW_ORIGINS:'https://exemplo.test'};
const site='10000000-0000-4000-8000-000000000001';
const other='10000000-0000-4000-8000-000000000002';
const a='20000000-0000-4000-8000-000000000001';
const b='20000000-0000-4000-8000-000000000002';
const c='20000000-0000-4000-8000-000000000003';
const admin='30000000-0000-4000-8000-000000000001';
let db,server,base,queries=0,breakQuery=false,redisCount=1;
const query=async(statement,values)=>{
  queries++;
  assert.match(statement.trim(),/^(with|select)/i);
  if(breakQuery)throw new Error('privado nf_materials '+token);
  await db.exec('set role nf_api_reader');
  try{return await db.query(statement,values);}
  finally{await db.exec('reset role');}
};
const request=async(url,opts)=>{
  assert.equal(url.pathname,'/multi-exec');
  assert.equal(opts.cache,'no-store');
  assert.ok(!opts.body.includes(token));
  return Response.json([{result:redisCount},{result:1}]);
};
async function call(path,options={}){
  const {authorization=auth,origin,method='GET'}=options;
  const response=await fetch(base+path,{method,headers:{...(authorization&&{authorization}),...(origin&&{Origin:origin})}});
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.equal(response.headers.get('vercel-cdn-cache-control'),'no-store');
  const content=await response.text();
  assert.ok(!content.includes(token));
  assert.doesNotMatch(content,/nf_materials|nf_invoices|@teste|postgres|stack|privado|created_by|sigiloso/);
  const body=content&&JSON.parse(content);
  return {...body,status:response.status,headers:response.headers,body};
}
before(async()=>{
  db=new PGlite();
  await db.exec(`
    create role authenticated; create role anon;
    create schema auth;create table auth.users(id uuid primary key,email text);
    create function auth.uid() returns uuid language sql stable as $$ select '${admin}'::uuid; $$;
    grant usage on schema auth to authenticated;
  `);
  await db.exec(sql('BANCO').replace('create extension if not exists pgcrypto;',''));
  await db.exec(sql('DIAGNOSTICO'));
  await db.exec(sql('API_LEITURA'));await db.exec(sql('API_LEITURA'));
  await db.exec(sql('DIAGNOSTICO'));
  await db.exec(`
    insert into auth.users values ('${admin}','admin@teste');
    update public.nf_profiles set role='admin' where user_id='${admin}';
    insert into public.nf_sites(id,name) values ('${site}','Local A'),('${other}','Outro local');
    insert into public.nf_materials(id,sap_code,forms_code,description,process,status,site_id,unit_price,quantity,notes) values
    ('${a}','00077','003','Espacador 100%','3d','rascunho','${site}',12.50,2,'sigiloso'),
    ('${b}','00077','004','Espacador','cnc','solicitado','${site}',20,1,'sigiloso'),
    ('${c}','00077','004','sigiloso','3d','solicitado','${other}',10,1,'sigiloso');
  `);
  server=createServer((req,res)=>{
    const route=req.url.startsWith('/health')?'health':req.url.startsWith('/pecas/')?'detail':'list';
    return handler(route,{env,query,request})(req,res);
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  base='http://127.0.0.1:'+server.address().port;
});
after(async()=>{server?.close();await db?.close();});

test('escopo começa vazio, RLS restringe unidades e papel não grava nem lê campos privados',async()=>{
  assert.equal((await call('/pecas')).status,403);
  await db.query('insert into nf_api_private.allowed_sites values ($1)',[site]);
  await db.exec('set role nf_api_reader');
  try{
    for(const sql of ['select notes from public.nf_materials','select unit_price from public.nf_materials',
      'select access_key from public.nf_invoices','select email from public.nf_profiles',
      'update public.nf_materials set quantity=3','delete from public.nf_materials',
      "insert into public.nf_materials(sap_code) values ('000')","select public.nf_close_block(null)"]){
      await assert.rejects(()=>db.query(sql),/permission denied/);
    }
    const result=await db.query('select id from public.nf_materials order by id');
    assert.deepEqual(result.rows.map(m=>m.id),[a,b]);
  }finally{await db.exec('reset role');}
  const health=await call('/health');
  assert.equal(health.status,200);assert.deepEqual(health.body,{success:true,status:'ok'});
});
test('recusa métodos de escrita, origem não autorizada, parâmetros e autenticação antes do banco',async()=>{
  const before=queries;
  for(const authorization of ['', 'Bearer errado','Bearer '+'a'.repeat(43)]){
    assert.equal((await call('/pecas',{authorization})).status,401);
  }
  for(const method of ['POST','PUT','PATCH','DELETE','HEAD'])assert.equal((await call('/pecas',{method})).status,405);
  assert.equal((await call('/pecas',{origin:'https://outra.test'})).status,403);
  const preflight=await call('/pecas',{origin:'https://exemplo.test',method:'OPTIONS',authorization:''});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('access-control-allow-origin'),'https://exemplo.test');
  for(const invalid of ['?page=0','?limit=101','?page=3.5','?page=10001','?status=fora','?processo=outro2','?codigo_sap=',
    '?codigo_sap=1&codigo_sap=2','?__proto__=abc','?id=123','?unidade_id=abc','?descricao='+'x'.repeat(151),'/abc','/'+a+'?page=1']){
    assert.equal((await call('/pecas'+invalid)).status,400,invalid);
  }
  assert.equal(queries,before);
});
test('pesquisa exata, filtros combinados, repetição de SAP, paginação e 404',async()=>{
  const all=await call('/pecas?codigo_sap=00077');
  assert.equal(all.status,200);
  const spec=JSON.parse(readFileSync(new URL('../docs/openapi.yaml',import.meta.url),'utf8'));
  assert.deepEqual(Object.keys(all.data[0]).sort(),spec.components.schemas.Peca.required.toSorted());
  assert.equal(spec.openapi,'3.1.0');
  assert.equal(spec.info.version,'1.0.0');
  assert.deepEqual(all.data.map(m=>m.id),[a,b]);
  assert.deepEqual(all.pagination,{page:1,limit:50,total:2});
  assert.equal(all.data[0].codigo_forms,'003');assert.equal(all.data[0].unidade.nome,'Local A');
  assert.equal(all.data[0].valor_unitario,null);assert.equal(all.data[0].pedido.numero,null);
  for(const [filters,ids] of [['?codigo_forms=003',[a]],['?codigo_sap=77',[]],['?descricao=espaca',[a,b]],
    ['?descricao=%25',[a]],['?processo=cnc&status=pedido&unidade=Local%20A',[b]],['?id='+b,[b]],['?unidade_id='+other,[]],
    ['?page=2&limit=1',[b]],['?page=3&limit=1',[]],['?codigo_sap=inexistente',[]]]){
    const result=await call('/pecas'+filters);
    assert.equal(result.status,200);assert.deepEqual(result.data.map(m=>m.id),ids,filters);
    if(filters.includes('page'))assert.equal(result.pagination.total,2);
  }
  const missing=await call('/pecas/'+c);
  assert.equal(missing.status,404);assert.equal(missing.error.code,'MATERIAL_NOT_FOUND');
});
test('mesma URL vê edição, status, NF e encerramento no próximo GET, com uma leitura por chamada',async()=>{
  const path='/pecas/'+a;
  const before=queries;
  const first=(await call(path)).data;
  assert.equal(first.status,'a_pedir');assert.equal(first.nota_fiscal,null);
  await db.query("update public.nf_materials set description='Nova peça',status='solicitado' where id=$1",[a]);
  const next=(await call(path)).data;
  assert.equal(next.status,'pedido');assert.equal(next.descricao,'Nova peça');
  const key='0'+'2'.repeat(43);
  const nf=await db.query("select public.nf_save_invoice(null,'0009',$1,'2026-12-10','sigiloso',$2) id",[key,[a,c]]);
  const received=(await call(path)).data;
  assert.equal(received.bloco_atual,null);
  assert.equal(received.status,'nota_recebida');assert.equal(received.nota_fiscal.numero,'0009');
  assert.equal(received.nota_fiscal.chave_acesso,null);assert.equal(received.nota_fiscal.id,nf.rows[0].id);
  assert.equal(received.nota_fiscal.data_emissao,'2026-12-10');assert.equal(received.envio.confirmado,null);
  await db.query("update public.nf_invoices set number='0008' where id=$1",[nf.rows[0].id]);
  await db.query('select public.nf_close_block($1)',[first.bloco_atual.id]);
  const closed=(await call(path)).data;
  assert.equal(closed.bloco_atual,null);assert.equal(closed.nota_fiscal.numero,'0008');
  assert.equal(queries,before+4);
  assert.deepEqual((await call('/pecas?numero_nf=0008')).data.map(m=>m.id),[a]);
  await db.exec('grant select(access_key) on public.nf_invoices to nf_api_reader; grant select(unit_price) on public.nf_materials to nf_api_reader');
  assert.equal((await call(path)).data.nota_fiscal.chave_acesso,null);
  env.NOTAFLOW_ALLOW_PRICES='true';env.NOTAFLOW_ALLOW_ACCESS_KEY='true';
  const enabled=(await call(path)).data;
  assert.equal(enabled.nota_fiscal.chave_acesso,key);assert.equal(enabled.valor_total,25);
  assert.equal(enabled.valor_unitario,12.5);assert.equal(enabled.quantidade,2);
});
test('erro interno sanitizado, 429 distribuído simulado e controle do usuário SQL',async()=>{
  breakQuery=true;
  const error=await call('/pecas');breakQuery=false;
  assert.equal(error.status,500);assert.equal(error.error.code,'INTERNAL_ERROR');
  env.UPSTASH_REDIS_REST_URL='https://example.upstash.io';env.UPSTASH_REDIS_REST_TOKEN='fake';
  redisCount=61;
  const before=queries;
  const limited=await call('/pecas');assert.equal(limited.status,429);assert.equal(limited.headers.get('retry-after'),'60');
  assert.equal(queries,before);
  redisCount=1;assert.equal((await call('/pecas')).status,200);
  const opts=value=>connectionOptions({NOTAFLOW_DATABASE_URL:value});
  assert.throws(()=>opts('postgres://postgres:x@test.invalid/postgres'));
  assert.throws(()=>opts('postgres://nf_api_reader:x@test.invalid/postgres?sslmode=disable'));
  assert.equal(opts('postgres://nf_api_reader.test:x@test.invalid:6543/postgres').ssl.rejectUnauthorized,true);
});
test('adaptação Node das rotas reais exige autenticação inclusive no health',async()=>{
  const app=localServer();await new Promise(resolve=>app.listen(0,'127.0.0.1',resolve));
  try{
    const url='http://127.0.0.1:'+app.address().port;
    for(const path of ['health','pecas','pecas/'+a]){
      const response=await fetch(url+'/api/v1/'+path);
      assert.equal(response.status,401);
    }
  }finally{app.close();}
});

test('CORS para origens opacas exige preflight GET com Authorization e mantém autenticação',async()=>{
  const headers={origin:'null','access-control-request-method':'GET','access-control-request-headers':'authorization'};
  const preflight=await fetch(base+'/pecas',{method:'OPTIONS',headers});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),'null');
  assert.equal(preflight.headers.get('access-control-allow-credentials'),null);
  assert.equal(preflight.headers.get('access-control-allow-headers'),'Authorization');
  assert.equal(preflight.headers.get('access-control-expose-headers'),'Retry-After');
  for(const invalid of [{'access-control-request-method':'DELETE'},{'access-control-request-headers':'content-type'},{cookie:'a=b'}]){
    const res=await fetch(base+'/pecas',{method:'OPTIONS',headers:{...headers,...invalid}});
    assert.equal(res.status,403);
    assert.equal(res.headers.get('access-control-allow-origin'),null);
  }
  for(const path of ['/health','/pecas','/pecas/'+a]){
    assert.equal((await call(path,{origin:'null',authorization:''})).status,401);
    assert.equal((await call(path,{origin:'null'})).status,200);
  }
});
