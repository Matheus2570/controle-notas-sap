import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeView} from '../src/store.js';
import {indexBlocks,materialTotal} from '../src/domain.js';

const blocks=['BLOCO 023','BLOCO 069 — Corte','Montagem','BLOCO 071'].map((name,i)=>({
  id:'bloco-'+i,position:i,name,created_at:'2026-01-01'
}));
const materials=blocks.map((b,i)=>({id:'m'+i,block_id:b.id,sap_code:'0001',quantity:1,unit_price:30,status:'solicitado'}));
const active=entries=>entries.filter(e=>e.pending.length).map(e=>e.block.label);

test('numeração ativa ignora blocos sem pendência, fecha lacunas e preserva UUID e nomes',()=>{
  const original=structuredClone(blocks);
  const items=structuredClone(materials);
  items[0].invoice_id='nf';
  assert.deepEqual(active(indexBlocks(blocks,items)),['BLOCO 001 — Corte','BLOCO 002 — Montagem','BLOCO 003']);
  items[1].block_id=null;
  assert.deepEqual(active(indexBlocks(blocks,items)),['BLOCO 001 — Montagem','BLOCO 002']);
  const newBlock={id:'new',name:'Novo',position:4};
  assert.deepEqual(active(indexBlocks([...blocks,newBlock],[...items,{...items[1],id:'novo',block_id:'new'}])),
    ['BLOCO 001 — Montagem','BLOCO 002','BLOCO 003 — Novo']);
  assert.deepEqual(original,blocks);
  const tied=blocks.map(b=>({...b,position:0}));
  assert.deepEqual(indexBlocks(tied,items),indexBlocks([...tied].reverse(),items));
});

test('um UUID por material, totais de centavos e rejeição de leituras conflitantes',()=>{
  const link={invoice_id:'nf',material_id:'m0'};
  const raw={blocks,sites:[],materials:[...materials,materials[2],{...materials[2],id:'outra',quantity:0.125,unit_price:1.32}],
    invoices:[{id:'nf',number:'0001'}],invoice_materials:[link,link]};
  const view=mergeView(raw);
  assert.equal(view.materials.length,5);assert.equal(view.invoices[0].items.length,1);
  assert.equal(view.entries[2].members.length,2);
  assert.equal(materialTotal(view.entries[2].members),30.17);
  assert.throws(()=>mergeView({...raw,materials:[...materials,{...materials[0],block_id:blocks[3].id}]}),/movimentação/);
  assert.throws(()=>mergeView({...raw,invoice_materials:[link,{...link,invoice_id:'outra'}]}),/conflitantes/);
});
