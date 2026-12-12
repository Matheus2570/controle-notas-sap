import {test,expect} from '@playwright/test';

for (const role of ['admin','viewer']) test('login, permissões e logout com Auth simulado · '+role,async({page})=>{
  const user={id:'10000000-0000-4000-9000-000000000001',email:role+'@example.test',role:'authenticated',aud:'authenticated'};
  const writes=[];
  let legacyBlock=true;
  let seenLogin=false;
  await page.route('http://127.0.0.1:4189/**',async route=>{
    const req=route.request(),path=new URL(req.url()).pathname;
    const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'};
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers});
    if(path==='/auth/v1/token'){
      seenLogin=true;
      return route.fulfill({json:{token_type:'bearer',access_token:'fake-token',refresh_token:'fake-refresh',expires_in:3600,user},headers});
    }
    if(path==='/auth/v1/logout')return route.fulfill({status:204,headers});
    if(path==='/auth/v1/user')return route.fulfill({json:user,headers});
    if(path==='/rest/v1/nf_profiles')return route.fulfill({json:[{role}],headers});
    if(path==='/rest/v1/nf_blocks' && req.method()==='GET'){
      return route.fulfill({json:legacyBlock?[{id:'old',name:'Grupo antigo'}]:[],headers});
    }
    if(path==='/rest/v1/rpc/nf_close_block'){
      writes.push(req.postDataJSON());
      legacyBlock=false;
      return route.fulfill({status:204,headers});
    }
    if(path==='/rest/v1/rpc/nf_database_usage_bytes'&&role==='admin')return route.fulfill({json:4096,headers});
    if(req.method()!=='GET')writes.push(path);
    return route.fulfill({json:path==='/rest/v1/nf_sites'?[{id:'site',name:'Teste'}]:[],headers});
  });
  await page.goto('http://127.0.0.1:4174/');
  await page.getByLabel('E-mail corporativo').fill(user.email);
  await page.getByLabel('Senha').fill('apenas-simulacao');
  await page.getByRole('button',{name:'Acessar plataforma'}).click();
  await expect(page.getByRole('heading',{name:'Visão geral'})).toBeVisible();
  expect(seenLogin).toBe(true);
  const menu=page.getByRole('button',{name:'Abrir menu',exact:true});
  async function openMenu(){if(await menu.isVisible())await menu.click();}
  async function navigate(name){await openMenu();await page.locator('nav').getByRole('button',{name,exact:true}).click();}
  await expect(page.getByRole('button',{name:'Novo lançamento'})).toHaveCount(role==='admin'?1:0);
  await navigate('Blocos');
  await expect(page.getByRole('button',{name:'Criar bloco'})).toHaveCount(role==='admin'?1:0);
  await navigate('Notas fiscais');
  await expect(page.getByRole('button',{name:'Registrar NF',exact:true})).toHaveCount(role==='admin'?1:0);
  await navigate('Configurações');
  await expect(page.getByText('Teste',{exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'Adicionar site'})).toHaveCount(role==='admin'?1:0);
  await expect(page.getByRole('region',{name:'Armazenamento do banco'})).toHaveCount(role==='admin'?1:0);
  await openMenu();
  await page.getByTitle('Sair',{exact:true}).click();
  await expect(page.getByRole('button',{name:'Acessar plataforma'})).toBeVisible();
  expect(writes).toEqual(role==='admin'?[{p_block_id:'old'}]:[]);
  expect(legacyBlock).toBe(role==='viewer');
});
