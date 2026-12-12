import {test, expect} from '@playwright/test';

async function navigate(page, name) {
  const menu=page.getByRole('button',{name:'Abrir menu',exact:true});
  if(await menu.isVisible()) await menu.click();
  await page.locator('nav').getByRole('button',{name,exact:true}).click();
}
const btn=(page,name)=>page.getByRole('button',{name,exact:true});
const db=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('notaflow-v2-demo-v1')));

test.beforeEach(async({page})=>{
  await page.goto('/');
  await expect(page.getByText('Modo demonstração',{exact:true})).toBeAttached();
  await page.evaluate(async()=>{
    const store=await import('/src/store.js');
    if(store.cloud)throw new Error('Somente demonstração');
    const site=await store.saveRow('sites',{name:'Centro A'});
    await store.saveRow('sites',{name:'Centro B'});
    await store.saveManyMaterials(Array.from({length:3},(_,i)=>({
      sap_code:'000'+i,description:'Peça '+i,site_id:site.id,quantity:5,unit_price:10,
      process:'cnc',status:'solicitado',auto_group_on_insert:true
    })));
  });
  await page.reload();
  await page.getByTitle('Personalizar painel').click();
});

test('painel, tema e preferências portáteis não alteram os dados',async({page})=>{
  const initial=await db(page);
  await btn(page,'Escuro').click();
  await btn(page,'Verde').click();
  await page.getByLabel('Tamanho da fonte').selectOption('large');
  await btn(page,'Painel e textos').click();
  await page.getByLabel('Nome do sistema').fill('Torre');
  await page.getByLabel('Título da visão geral').fill('Central');
  await page.getByRole('switch',{name:'Valor total'}).click();
  await page.getByRole('switch',{name:'Acesso rápido'}).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page.locator('html')).toHaveCSS('font-size','18px');
  await expect(page.locator('h1')).toHaveText('Central');
  await expect(page.locator('.quick-list')).toHaveCount(0);
  await expect(page.getByRole('columnheader',{name:'Valor total'})).toHaveCount(0);
  await navigate(page,'Configurações');
  await expect(btn(page,'Verde')).toHaveAttribute('aria-pressed','true');
  const pending=page.waitForEvent('download');
  await btn(page,'Exportar preferências').click();
  const file=await (await pending).path();
  page.once('dialog',d=>d.accept());
  await btn(page,'Restaurar padrões').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  const upload=page.locator('input[type=file]');
  await upload.setInputFiles({name:'invalido.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  await expect(page.locator('.toast')).toContainText('Arquivo inválido');
  await expect(page.locator('html')).toHaveAttribute('data-theme','light');
  page.once('dialog',d=>d.accept());
  await upload.setInputFiles(file);
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark');
  await expect(page).toHaveTitle(/Torre \| Torre de Manutenção/);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  expect(await db(page)).toEqual(initial);
});

test('padrões, paginação e limite em seleção de bloco, seleção em massa e edição',async({page})=>{
  await btn(page,'Rotina e notas').click();
  await page.getByLabel('Limite de itens por nota').fill('2');
  await page.getByLabel('Registros por página').fill('2');
  await page.getByLabel('Itens visíveis por nota').fill('1');
  await page.getByLabel('Site padrão').selectOption({label:'Centro B'});
  await page.getByLabel('Processo padrão').selectOption('3d');
  await page.getByLabel('Situação inicial').selectOption('solicitado');
  await page.getByLabel('Quantidade padrão').fill('9');
  await navigate(page,'Lançamentos');
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await btn(page,'Próxima página').click();
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await btn(page,'Novo material').click();
  const modal=page.getByRole('dialog');
  await expect(modal.getByLabel('Quantidade',{exact:true})).toHaveValue('9');
  await expect(modal.getByRole('combobox',{name:'Processo',exact:true})).toHaveValue('3d');
  await expect(modal.getByRole('combobox',{name:'Situação',exact:true})).toHaveValue('solicitado');
  await expect(modal.locator('option:checked').filter({hasText:'Centro B'})).toHaveCount(1);
  await btn(modal,'Cancelar').click();
  await navigate(page,'Notas fiscais');
  await btn(page,'Chamar bloco para NF').click();
  await expect(modal.getByRole('alert')).toContainText('excede o limite');
  const save=modal.getByRole('button',{name:/Salvar NF/});
  await expect(save).toBeDisabled();
  await btn(modal,'Limpar seleção').click();
  await btn(modal,'Selecionar até o limite (2)').click();
  await expect(modal.locator('.chosen')).toHaveCount(2);
  await expect(modal.locator('input[type=checkbox]:disabled')).toHaveCount(1);
  await modal.getByLabel('Número da nota').fill('009');
  await save.click();
  await expect(modal).toBeHidden();
  await expect(page.getByText('Ver os 2 materiais')).toBeVisible();
  const before=await db(page);
  expect(before.invoice_materials.length).toBe(2);
  await navigate(page,'Configurações');
  await btn(page,'Rotina e notas').click();
  await page.getByLabel('Limite de itens por nota').fill('1');
  await navigate(page,'Notas fiscais');
  await btn(page,'Editar nota').click();
  await expect(modal.locator('.chosen')).toHaveCount(2);
  await modal.getByLabel('Observações').fill('Conferida');
  await save.click();
  await expect(modal).toBeHidden();
  expect((await db(page)).invoice_materials.map(x=>x.material_id).sort()).toEqual(before.invoice_materials.map(x=>x.material_id).sort());
});
