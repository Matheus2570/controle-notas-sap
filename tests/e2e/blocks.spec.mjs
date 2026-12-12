import {test,expect} from '@playwright/test';

const storageKey='notaflow-v2-demo-v1';
const state=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storageKey);
async function navigate(page,name){
  const menu=page.getByRole('button',{name:'Abrir menu',exact:true});
  if(await menu.isVisible())await menu.click();
  await page.locator('nav').getByRole('button',{name,exact:true}).click();
}
async function create(page,description,process='cnc',separate=false){
  await navigate(page,'Lançamentos');await page.getByRole('button',{name:'Novo material',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'Novo lançamento'});
  await dialog.getByLabel('Código SAP',{exact:true}).fill(`SAP-${description}`);
  await dialog.getByLabel('Número do Forms',{exact:true}).fill(`F-${description}`);
  await dialog.getByLabel('Descrição do material',{exact:true}).fill(description);
  await dialog.getByRole('combobox',{name:'Processo',exact:true}).selectOption(process);
  if(separate)await dialog.getByRole('combobox',{name:/^Bloco/}).selectOption('');
  await dialog.getByRole('button',{name:'Salvar material',exact:true}).click();await expect(dialog).toBeHidden();
}
async function seedSite(page){
  await page.goto('/');await expect(page.getByText('Modo demonstração',{exact:true})).toBeAttached();
  await page.evaluate(async()=>{
    const store=await import('/src/store.js');if(store.cloud)throw new Error('Testes exigem modo demonstração');
    await store.saveRow('sites',{name:'Site de teste',center_code:'1000'});
  });await page.reload();
}

test('blocos temporários: agrupar, misturar, faturar, encerrar e recarregar preservam os dados',async({page},testInfo)=>{
  test.setTimeout(60000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await seedSite(page);await navigate(page,'Lançamentos');
  await page.getByRole('button',{name:'Colar do Excel'}).click();const importer=page.getByRole('dialog',{name:'Importar materiais do Excel'});
  await importer.locator('.paste-area').fill([
    ...Array.from({length:4},(_,i)=>`${100+i}\t${800+i}\tPeça CNC ${i+1}\tcnc\t1\t25,00`),
    '200\t900\tPeça 3D\t3d\t1\t30,00'
  ].join('\n'));
  await importer.getByRole('button',{name:'Conferir dados'}).click();await importer.getByRole('button',{name:'Importar 5 materiais'}).click();await expect(importer).toBeHidden();
  await navigate(page,'Blocos');
  const cnc=page.locator('.blocks-grid .block-panel').filter({hasText:'Peça CNC 4'});const threeD=page.getByRole('region',{name:'BLOCO 002',exact:true});
  await expect(cnc.locator('.block-item')).toHaveCount(4);await expect(threeD.locator('.block-item')).toHaveCount(1);
  await threeD.getByTitle('Renomear bloco',{exact:true}).click();const rename=page.getByRole('dialog',{name:'Editar bloco'});
  await rename.getByLabel('Nome do bloco').fill('Misto — Pt2');await rename.getByRole('button',{name:'Salvar bloco'}).click();await expect(rename).toBeHidden();
  const mixed=page.getByRole('region',{name:/BLOCO \d+ — Misto — Pt2/});
  await mixed.getByTitle('Mover bloco para cima',{exact:true}).click();
  await expect(page.getByRole('region',{name:'Blocos ativos',exact:true}).locator('h3')).toHaveText(['BLOCO 001 — Misto — Pt2','BLOCO 002']);
  await page.reload();await navigate(page,'Blocos');
  await expect(page.getByRole('region',{name:'Blocos ativos',exact:true}).locator('h3')).toHaveText(['BLOCO 001 — Misto — Pt2','BLOCO 002']);
  const mixedId=(await state(page)).blocks.find(b=>b.name==='Misto — Pt2').id;
  for(let i=1;i<=3;i++)await cnc.getByRole('checkbox',{name:`Selecionar Peça CNC ${i}`,exact:true}).check();
  await page.getByLabel('Bloco de destino',{exact:true}).selectOption(mixedId);await page.getByRole('button',{name:'Mover selecionados',exact:true}).click();
  await expect(mixed.locator('.block-item')).toHaveCount(4);await expect(mixed.getByText('Misto',{exact:true})).toBeVisible();await expect(cnc.locator('.block-item')).toHaveCount(1);
  page.once('dialog',dialog=>dialog.accept());await mixed.getByRole('button',{name:'Solicitar no SAP (4)',exact:true}).click();
  await expect(mixed.getByText('Pedido no SAP',{exact:true})).toBeVisible();
  await mixed.getByRole('button',{name:'Registrar NF deste bloco (4)',exact:true}).click();const invoice=page.getByRole('dialog',{name:'Registrar nota fiscal',exact:true});
  await expect(invoice.locator('.invoice-choice input:checked')).toHaveCount(4);
  await invoice.getByLabel('Número da nota',{exact:true}).fill('123456');await invoice.getByLabel('Chave NF-e (44 dígitos, opcional)',{exact:true}).fill(('0'+'1'.repeat(43)).match(/.{1,4}/g).join(' '));
  await expect(invoice.getByLabel('Chave NF-e (44 dígitos, opcional)',{exact:true})).toHaveValue('0'+'1'.repeat(43));
  await invoice.getByRole('button',{name:'Salvar NF e marcar Nota recebida',exact:true}).click();await expect(invoice).toBeHidden();
  await expect(mixed).toHaveCount(0);await expect(cnc.locator('h3')).toHaveText('BLOCO 001');
  await expect(page.getByText('Pronto para encerrar')).toHaveCount(0);
  const before=await state(page);expect(before.invoices[0].access_key).toBe('0'+'1'.repeat(43));
  expect(before.blocks.some(b=>b.id===mixedId)).toBeFalsy();
  await expect(page.getByLabel('Bloco de destino').locator('option')).toHaveCount(2);
  await expect(page.locator('.block-management')).toHaveCount(0);
  let after=await state(page);
  expect(after.invoices).toEqual(before.invoices);expect(after.invoice_materials).toEqual(before.invoice_materials);
  expect(after.materials.filter(m=>m.status==='nota_recebida').every(m=>!m.block_id)).toBeTruthy();
  await create(page,'Novo CNC');await navigate(page,'Blocos');await expect(cnc.locator('.block-item')).toHaveCount(2);
  page.once('dialog',dialog=>dialog.accept());await cnc.getByTitle('Excluir bloco (preservar materiais e notas)',{exact:true}).click();await expect(cnc).toHaveCount(0);
  await create(page,'Novo 3D','3d');await create(page,'Separado','cnc',true);await navigate(page,'Blocos');
  await expect(page.getByRole('region',{name:'BLOCO 001',exact:true}).locator('.block-item')).toHaveCount(1);
  const unassigned=page.getByRole('region',{name:'Sem bloco',exact:true});await expect(unassigned.locator('.block-item')).toHaveCount(3);
  await page.reload();await navigate(page,'Blocos');await expect(unassigned.locator('.block-item')).toHaveCount(3);await expect(page.locator('.received-blocks')).toHaveCount(0);
  await page.getByRole('button',{name:'Organizar sem bloco',exact:true}).click();await expect(unassigned.locator('.block-item')).toHaveCount(0);await expect(page.locator('.received-blocks')).toHaveCount(0);
  after=await state(page);expect(after.invoice_materials).toEqual(before.invoice_materials);expect(after.invoices).toEqual(before.invoices);
  expect(after.materials.filter(m=>m.status==='nota_recebida').every(m=>!m.block_id)).toBeTruthy();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  await page.screenshot({path:`test-results/blocos-${testInfo.project.name}.png`,fullPage:true});
  await navigate(page,'Notas fiscais');await expect(page.getByRole('heading',{name:'NF 123456',exact:true})).toBeVisible();await expect(page.locator('.invoice-tag')).toHaveCount(4);
  await page.getByRole('button',{name:'Editar nota',exact:true}).click();const existingInvoice=page.getByRole('dialog',{name:'Editar nota fiscal',exact:true});
  await expect(existingInvoice.locator('.invoice-choice input:checked')).toHaveCount(4);await expect(existingInvoice.getByLabel('Número da nota',{exact:true})).toHaveValue('123456');
  await existingInvoice.getByRole('button',{name:'Cancelar',exact:true}).click();
  await navigate(page,'Lançamentos');await page.getByRole('combobox',{name:'Filtrar situação',exact:true}).selectOption('nota_recebida');await expect(page.locator('tbody tr')).toHaveCount(4);
  await navigate(page,'Consulta SAP / Forms');await expect(page.locator('tbody tr')).toHaveCount(4);
  await page.getByRole('button',{name:'Exportar Excel',exact:true}).click();
  const downloadPromise=page.waitForEvent('download');
  await page.getByRole('button',{name:'Exportar Excel completo',exact:true}).click();
  const download=await downloadPromise;expect(download.suggestedFilename()).toMatch(/NotaFlow_Relatorio_Completo_.*\.xlsx$/);
  const ExcelJS=(await import('exceljs')).default;const report=new ExcelJS.Workbook();await report.xlsx.readFile(await download.path());
  expect(report.getWorksheet('TODOS OS MATERIAIS').rowCount).toBe(after.materials.length+5);
  expect(report.getWorksheet('NOTAS FISCAIS').getCell('B5').value).toBe('0'+'1'.repeat(43));
  expect(errors).toEqual([]);
});

test('UUID, filtros e pendências parciais preservam seleção fiscal e valores',async({page})=>{
  await seedSite(page);
  await page.evaluate(async()=>{
    const store=await import('/src/store.js');
    const site=(await store.loadAll()).sites[0];
    const second=await store.saveRow('sites',{name:'Outro site'});
    for(const name of ['BLOCO 023','BLOCO 069 — Corte','CNC','BLOCO 071']){
      const b=await store.saveRow('blocks',{name,position:Number(name.slice(-2))||30});
      const items=[];
      for(let i=0;i<(name==='BLOCO 071'?3:1);i++){
        const m=await store.saveRow('materials',{site_id:i===2?second.id:site.id,sap_code:i===2?'000088':'001',forms_code:'003',description:name+' item '+i,quantity:2,unit_price:10+i,process:i===2?'3d':'cnc',block_id:b.id,status:'solicitado'});
        items.push(m.id);
      }
      if(name==='BLOCO 023'||name==='BLOCO 071')await store.saveInvoice({number:'0099'},[items[0]]);
    }
  });
  await page.reload();await navigate(page,'Blocos');
  const active=page.getByRole('region',{name:'Blocos ativos',exact:true});
  const headings=active.locator('h3');
  const third=page.getByRole('region',{name:'BLOCO 003',exact:true});
  await expect(headings).toHaveCount(3);
  await expect(third.locator('.block-item')).toHaveCount(2);
  await expect(active).not.toContainText('023 item');
  await expect(third.locator('.block-summary')).toContainText('2 pendentes · R$ 46,00');
  await expect(third.locator('.block-summary')).not.toContainText('Total vinculado');
  expect((await state(page)).materials.filter(m=>m.invoice_id).every(m=>!m.block_id)).toBeTruthy();
  await third.locator('.block-item input').first().check();
  await page.getByLabel('Pesquisar SAP, Forms ou descrição').fill('000088');
  await page.getByLabel('Filtrar processo').selectOption('3d');
  await page.getByLabel('Filtrar site').selectOption({label:'Outro site'});
  await expect(headings).toHaveText(['BLOCO 003']);
  await expect(page.getByText('0 selecionado(s)',{exact:true})).toBeVisible();
  await expect(third.locator('.block-summary')).toContainText('1 visível · R$ 24,00');
  await third.getByRole('button',{name:'Registrar NF dos visíveis (1)'}).click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.locator('input:checked')).toHaveCount(1);
  await expect(dialog.locator('.chosen')).toContainText('000088');
  const block=dialog.getByLabel('Carregar materiais de um bloco');
  for(const index of [1,2,3,1])await block.selectOption({index});
  await expect(dialog.locator('input:checked')).toHaveCount(1);
  await expect(dialog.locator('.chosen')).not.toContainText('071 item');
  await dialog.getByRole('button',{name:'Cancelar'}).click();
  await page.getByText('Limpar filtros',{exact:true}).click();
  await expect(headings).toHaveCount(3);
  await expect(third.locator('.block-item')).toHaveCount(2);
  await expect(third).not.toContainText('1 visível');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
test('NF com 20 itens de dois blocos, chave longa sem truncamento, edição e recarga',async({page})=>{
  await seedSite(page);
  await page.evaluate(async()=>{
    const store=await import('/src/store.js');
    const {sites}=await store.loadAll();
    for(const [position,process] of ['cnc','3d'].entries()){
      const b=await store.saveRow('blocks',{name:'Lote '+process,position});
      await store.saveManyMaterials(Array.from({length:10},(_,i)=>({sap_code:'0001',forms_code:'00'+i,description:process+' peça '+i,quantity:1,unit_price:25,site_id:sites[0].id,block_id:b.id,process,status:'solicitado'})));
    }
  });
  await page.reload();await navigate(page,'Blocos');
  await page.getByRole('button',{name:'Registrar NF deste bloco (10)'}).first().click();
  const dialog=page.getByRole('dialog');
  await expect(dialog.locator('.chosen')).toHaveCount(10);
  await dialog.getByRole('button',{name:'Combinar blocos'}).click();
  await dialog.getByRole('button',{name:'Selecionar visíveis (20)'}).click();
  await dialog.getByLabel('Número da nota',{exact:true}).fill('0007');
  const access=dialog.getByLabel(/Chave NF-e/);
  const save=dialog.getByRole('button',{name:/Salvar NF/});
  await access.fill('0'.repeat(45));await expect(access).toHaveValue('0'.repeat(45));await expect(save).toBeDisabled();
  await access.fill('0000 '.repeat(11));await save.click();await expect(dialog).toBeHidden();
  await expect(page.locator('.blocks-grid .block-panel')).toHaveCount(0);
  await page.reload();await navigate(page,'Notas fiscais');
  await page.getByText('Ver os 20 materiais').click();await expect(page.locator('.invoice-tag')).toHaveCount(20);
  await expect(page.locator('.invoice-value')).toHaveText('R$ 500,00');
  await page.getByRole('button',{name:'Editar nota'}).click();
  await expect(dialog.locator('.chosen')).toHaveCount(20);
  await dialog.getByLabel('Observações').fill('Revisada');await save.click();await expect(dialog).toBeHidden();
  expect((await state(page)).invoice_materials.length).toBe(20);
  await navigate(page,'Histórico');await expect(page.locator('.activity-entry')).not.toHaveCount(0);
});

test('criação exige pendências e encerra a origem ao mover o último material',async({page})=>{
  await seedSite(page);
  await create(page,'Item único');
  await navigate(page,'Blocos');
  const createBlock=page.getByRole('button',{name:'Criar bloco',exact:true});
  await expect(createBlock).toBeDisabled();
  const old=(await state(page)).blocks[0].id;
  await page.getByRole('checkbox',{name:'Selecionar Item único'}).check();
  await createBlock.click();
  await page.getByLabel('Nome do bloco').fill('Novo lote');
  await page.getByRole('button',{name:'Salvar bloco'}).click();
  await expect(page.locator('.blocks-grid h3')).toHaveText(['BLOCO 001 — Novo lote']);
  const data=await state(page);
  expect(data.blocks).toHaveLength(1);
  expect(data.blocks[0].id).not.toBe(old);
  expect(data.materials[0].block_id).toBe(data.blocks[0].id);
});
