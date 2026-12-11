export const STATUSES = ['rascunho','solicitado','nota_recebida','concluido','cancelado'];
export const STATUS_NAMES = {rascunho:'A pedir',solicitado:'Pedido',nota_recebida:'Nota recebida',concluido:'Concluído',cancelado:'Cancelado'};
export const PROCESSES = ['3d','cnc','outro','indefinido'];
export const PROCESS_NAMES = {'3d':'Impressão 3D',cnc:'CNC',outro:'Outro',indefinido:'Não definido'};
export const today = () => new Date().toLocaleDateString('en-CA');
export const id = () => globalThis.crypto?.randomUUID?.() ?? `id-${Date.now()}-${Math.random().toString(36).slice(2)}`;
export const money = value => Number(value||0).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
export const dateLabel = value => value ? String(value).slice(0,10).split('-').reverse().join('/') : '—';
// quantity numeric(12,3) × unit_price numeric(14,2). Arredonde cada linha
// uma vez para centavos, mantendo soma e linhas exibidas em acordo.
const lineCents = item => {
  const qty = Math.round(Number(item.quantity || 0) * 1000);
  const price = Math.round(Number(item.unit_price || 0) * 100);
  if (!Number.isSafeInteger(qty) || !Number.isSafeInteger(price)) throw new Error('Quantidade ou preço fora da faixa suportada.');
  return (BigInt(qty) * BigInt(price) + 500n) / 1000n;
};
export const itemTotal = item => Number(lineCents(item)) / 100;
export const materialTotal = rows => Number(rows.reduce((sum,m) => sum + lineCents(m), 0n)) / 100;
export const normalizeAccessKey = value => String(value ?? '').replace(/[\s./-]+/g,'');
export const normalizeKey = v => String(v||'').trim().toLocaleLowerCase('pt-BR');
export const isReceivedMaterial = material => Boolean(material.invoice_id)||['nota_recebida','concluido'].includes(material.status);
export const isPending = m => !m.invoice_id && ['rascunho','solicitado'].includes(m.status);
export const canGroupMaterial = material => !material.block_id && isPending(material);
export function blockStage(materials) {
  const pending = materials.filter(isPending);
  if (!pending.length) return materials.length ? 'received' : 'empty';
  return pending.some(m => m.status === 'solicitado') ? 'requested' : 'pending';
}

export function uniqueMaterials(materials) {
  const byId = new Map();
  for (const m of materials) {
    if (!m.id) throw new Error('Material sem identificador. Atualize os dados.');
    const other = byId.get(m.id);
    if (other && (other.block_id !== m.block_id || other.updated_at !== m.updated_at)) {
      throw new Error('Uma movimentação ocorreu durante a leitura. Atualize os dados.');
    }
    byId.set(m.id, m);
  }
  return [...byId.values()];
}

// Uma só lista ordenada antes dos filtros. Nunca se persiste o rótulo visual.
export function indexBlocks(blocks, materials) {
  const ordered = [...new Map(blocks.map(b=>[b.id,b])).values()].sort((a,b) =>
    (a.position || 0) - (b.position || 0) ||
    String(a.created_at || '').localeCompare(String(b.created_at || '')) ||
    String(a.id).localeCompare(String(b.id)));
  const byId = new Map(ordered.map(b=>[b.id, []]));
  for (const m of uniqueMaterials(materials)) {
    if (m.block_id) byId.get(m.block_id)?.push(m);
  }
  let number = 0;
  return ordered.map(block => {
    const members = byId.get(block.id);
    const pending = members.filter(isPending);
    const visual = pending.length ? String(++number).padStart(3,'0') : null;
    const suffix = block.name.trim().replace(/^BLOCO\s+\d+(?:\s*[—–-]\s*|$)/i, '');
    const label = visual ? [`BLOCO ${visual}`,suffix].filter(Boolean).join(' — ') : block.name;
    return {block:{...block,visual,label}, members, pending, stage:blockStage(members)};
  });
}
// Nomes legados com sufixo também reservam seu número. A posição não define o nome.
export const blockNumber = name => {
  const match=String(name||'').trim().match(/^BLOCO\s+([0-9]+)(?:\s*[—–-].*)?$/i);
  return match?Number(match[1]):null;
};
export const nextBlockName = blocks => {
  const used=new Set(blocks.map(b=>blockNumber(b.name)));
  let number=1;while(used.has(number))number++;
  return `BLOCO ${String(number).padStart(3,'0')}`;
};
export const matches = (m,filters, sites=[]) => {
  const q=normalizeKey(filters.search); const site=sites.find(s=>s.id===m.site_id);
  if(q && ![m.sap_code,m.forms_code,m.description,m.notes,site?.name].some(v=>normalizeKey(v).includes(q))) return false;
  if(filters.status && m.status!==filters.status) return false;
  if(filters.process && m.process!==filters.process) return false;
  if(filters.site_id && m.site_id!==filters.site_id) return false;
  if(filters.from && m.requested_on<filters.from) return false;
  if(filters.to && m.requested_on>filters.to) return false;
  if(filters.min_value!==''&&filters.min_value!=null&&itemTotal(m)<Number(filters.min_value))return false;
  if(filters.max_value!==''&&filters.max_value!=null&&itemTotal(m)>Number(filters.max_value))return false;
  if(filters.invoice==='with' && !m.invoice_id) return false;
  if(filters.invoice==='without' && m.invoice_id) return false;
  return true;
};
export const sortMaterials = (rows,sort='recent') => [...rows].sort((a,b)=>{
  const cmp=(x,y)=>String(x??'').localeCompare(String(y??''),'pt-BR',{numeric:true,sensitivity:'base'});
  switch(sort){
    case 'oldest':return cmp(a.created_at,b.created_at);
    case 'date_asc':return cmp(a.requested_on,b.requested_on)||cmp(a.id,b.id);
    case 'date_desc':return cmp(b.requested_on,a.requested_on)||cmp(b.created_at,a.created_at);
    case 'sap':return cmp(a.sap_code,b.sap_code)||cmp(a.created_at,b.created_at);
    case 'forms':return cmp(a.forms_code,b.forms_code)||cmp(a.created_at,b.created_at);
    case 'description':return cmp(a.description,b.description);
    case 'value_asc':return itemTotal(a)-itemTotal(b);
    case 'value_desc':return itemTotal(b)-itemTotal(a);
    case 'status':return cmp(a.status,b.status);
    case 'quantity_desc':return Number(b.quantity||0)-Number(a.quantity||0);
    case 'quantity_asc':return Number(a.quantity||0)-Number(b.quantity||0);
    case 'unit_desc':return Number(b.unit_price||0)-Number(a.unit_price||0);
    case 'unit_asc':return Number(a.unit_price||0)-Number(b.unit_price||0);
    case 'site':return cmp(a.site_name,b.site_name);
    case 'process':return cmp(PROCESS_NAMES[a.process],PROCESS_NAMES[b.process]);
    default:return cmp(b.created_at,a.created_at)||cmp(b.id,a.id);
  }
});
export const validateInvoiceSelection = (ids,materials,currentInvoiceId=null) => {
  const unique=[...new Set(ids)];
  if(!unique.length) throw new Error('Selecione ao menos um material por nota fiscal.');
  if(unique.length!==ids.length) throw new Error('Materiais duplicados na nota.');
  const byId=new Map(materials.map(m=>[m.id,m]));
  for (const k of unique) {
    const m=byId.get(k);
    if(!m) throw new Error('Material não encontrado.');
    if(m.invoice_id && m.invoice_id!==currentInvoiceId) throw new Error('Este material já está vinculado a outra nota.');
    if(m.status!=='solicitado' && !(currentInvoiceId && m.invoice_id===currentInvoiceId))
      throw new Error('Solicite o material no SAP (status Pedido) antes de vincular a nota fiscal.');
  }
  return unique;
};
export const parseExcel = input => String(input||'').split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map((line,i)=>{
  const [sap_code='',forms_code='',description='',process='indefinido',quantity='1',unit_price='0']=line.split('\t');
  if(!sap_code.trim()&&!forms_code.trim())throw new Error(`Linha ${i+1}: preencha SAP ou Forms.`);
  const qty=Number(String(quantity).replace(',','.'));const price=Number(String(unit_price).includes(',') ? String(unit_price).replace(/\./g,'').replace(',','.') : String(unit_price));
  if(!(qty>0)||!(price>=0))throw new Error(`Linha ${i+1}: quantidade ou preço inválido.`);
  return {sap_code:sap_code.trim(),forms_code:forms_code.trim(),description:description.trim(),process:PROCESSES.includes(process.trim().toLowerCase())?process.trim().toLowerCase():'indefinido',quantity:qty,unit_price:price};
});
export const toCsv = rows => {
  const esc=v=>'"'+String(v??'').replaceAll('"','""')+'"';
  const cols=['Data','Site','SAP','Forms','Descrição','Processo','Quantidade','Valor unitário','Total','Status','Bloco','Nota fiscal'];
  const lines=rows.map(r=>[r.requested_on,r.site_name||'',r.sap_code,r.forms_code,r.description,PROCESS_NAMES[r.process],r.quantity,r.unit_price,itemTotal(r),STATUS_NAMES[r.status],r.block_name||'',r.invoice_number||''].map(esc).join(';'));
  return '\uFEFF'+[cols.map(esc).join(';'),...lines].join('\r\n');
};
export const transitionOnLink = (material) => ({...material, prior_status:material.status,status:'nota_recebida'});
export const transitionOnUnlink = (material) => ({...material,status:material.prior_status||'solicitado',prior_status:null,invoice_id:null});
