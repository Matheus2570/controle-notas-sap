import {test,expect} from '@playwright/test';
import {randomBytes} from 'node:crypto';
import {demoProxy} from '../../examples/proxy.mjs';
import {localServer} from '../../server/local.js';

test('documentação navegável e consulta segura pelo proxy, com múltiplos resultados',async({page,browser})=>{
  const local=localServer();
  const token=randomBytes(32).toString('base64url'), password=randomBytes(18).toString('hex');
  let calls=0;
  const proxy=demoProxy({NOTAFLOW_API_TOKEN:token,DEMO_PASSWORD:password,NOTAFLOW_API_BASE:'http://127.0.0.1:3000/api/v1'},async(url,options)=>{
    calls++;
    expect(options.headers.Authorization).toEqual('Bearer '+token);
    expect(options.cache).toEqual('no-store');
    expect(url.pathname).toEqual('/api/v1/pecas');
    const sap=url.searchParams.get('codigo_sap');
    if(sap==='erro')return new Response(null,{status:429});
    const current=Number(url.searchParams.get('page'));
    const total=sap==='00077'?21:0;
    return Response.json({success:true,pagination:{page:current,total,limit:20},
      data:Array.from({length:total?(current===1?20:1):0},(_,i)=>({
        id:current+'-'+i,codigo_sap:sap,codigo_forms:'0003',descricao:'<b>Peça</b>',quantidade:2,status:'pedido',
        processo:'3d',unidade:{nome:'Unidade fictícia'},valor_total:null,nota_fiscal:null
      }))});
  });
  const start=server=>new Promise((resolve,reject)=>server.once('error',reject).listen(0,'127.0.0.1',resolve));
  const port=server=>server.address().port;
  await start(local);
  let context;
  try{
    await page.goto('http://127.0.0.1:'+port(local)+'/api/docs');
    await expect(page.locator('#paths summary')).toHaveCount(3);
    await expect(page.locator('#fields')).toContainText('nota_fiscal');
    await expect(page.locator('#errors')).toContainText('401');
    const downloaded=page.waitForEvent('download');
    await page.getByRole('link',{name:'Baixar HTML'}).click();
    expect((await downloaded).suggestedFilename()).toBe('NotaFlow-Consulta.html');
    for(const path of ['/api/copilot.txt','/api/integracao.txt']){
      const guide=await page.request.get('http://127.0.0.1:'+port(local)+path);
      expect(guide.ok()).toBe(true);
      expect(await guide.text()).toContain('https://controle-notas-sap.vercel.app/api/v1');
    }
    await new Promise((resolve,reject)=>proxy.once('error',reject).listen(3100,'127.0.0.1',resolve));
    const origin='http://127.0.0.1:3100';
    expect((await fetch(origin+'/integracao/pecas')).status).toBe(401);
    context=await browser.newContext({httpCredentials:{username:'demo',password},viewport:page.viewportSize()});
    const demo=await context.newPage();
    const traffic=[];
    demo.on('request',req=>traffic.push([req.url(),req.headers()]));
    await demo.goto(origin);
    const sap=demo.getByLabel('Código SAP'),consult=demo.getByRole('button',{name:'Consultar'});
    await sap.fill('00077');await consult.click();
    await expect(demo.locator('article')).toHaveCount(20);
    await expect(demo.locator('article').first()).toContainText('Pedido · Unidade fictícia');
    await expect(demo.locator('article b')).toHaveCount(0);
    await demo.getByRole('button',{name:'Carregar mais'}).click();
    await expect(demo.locator('article')).toHaveCount(21);
    await sap.fill('nada');await consult.click();
    await expect(demo.getByRole('status')).toHaveText('Nenhum material encontrado.');
    await sap.fill('erro');await consult.click();
    await expect(demo.getByRole('status')).toContainText('Limite de consultas');
    expect(calls).toBe(4);
    expect(JSON.stringify(traffic)).not.toContain(token);
    expect(await demo.content()).not.toContain(token);
  }finally{
    await context?.close();
    local.close();proxy.close();
  }
});
