import {ChristmasScene, Lights, useChristmas} from './Christmas.jsx';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {LayoutDashboard,Table2,Layers3,ReceiptText,Search,History,Settings,Plus,Download,Upload,Filter,ArrowUpDown,RefreshCw,LogOut,Menu,X,Check,CheckCircle2,AlertCircle,Trash2,Pencil,Save,MoveRight,ChevronLeft,ChevronRight,Copy,Moon,Sun,Factory,SlidersHorizontal,PanelLeft,ShieldCheck,CalendarDays,MapPin,Boxes,Eye,Lock,Info,ArrowRight,Database} from 'lucide-react';
import {STATUSES,STATUS_NAMES,PROCESSES,PROCESS_NAMES,today,money,dateLabel,itemTotal,matches,sortMaterials,toCsv,parseExcel,materialTotal,isPending,canGroupMaterial,normalizeAccessKey,validateInvoiceSelection} from './domain.js';
import {reconcileCloudBlocks} from './blocks.js';
import {cloud,supabase,loadAll,getRole,saveRow,deleteRow,setMaterialStatus,moveMaterials,saveManyMaterials,saveInvoice,deleteInvoice,mergeView,autoGroupMaterials,getDatabaseUsageBytes,closeBlock,reorderBlocks} from './store.js';
import {Preferences, PreferencesPanel, usePreferences} from './Preferences.jsx';
import {exceedsLimit} from './preferences.js';
import {Mark, Tower, Art} from './Illustrations.jsx';

import {downloadWorkbook} from './excel.js';

const menu=[{id:'dashboard',name:'Visão geral',icon:LayoutDashboard},{id:'records',name:'Lançamentos',icon:Table2},{id:'blocks',name:'Blocos',icon:Layers3},{id:'invoices',name:'Notas fiscais',icon:ReceiptText},{id:'lookup',name:'Consulta SAP / Forms',icon:Search},{id:'activity',name:'Histórico',icon:History},{id:'settings',name:'Configurações',icon:Settings}];
const EMPTY_FILTERS={search:'',status:'',process:'',site_id:'',from:'',to:'',invoice:'',min_value:'',max_value:''};
const SORTS=[['recent','Mais recentes'],['oldest','Mais antigos'],['date_desc','Data (recente)'],['date_asc','Data (antiga)'],['sap','Código SAP'],['forms','Forms'],['description','Descrição'],['value_desc','Maior valor'],['value_asc','Menor valor'],['status','Status'],['quantity_desc','Maior quantidade'],['quantity_asc','Menor quantidade'],['unit_desc','Maior preço unitário'],['unit_asc','Menor preço unitário'],['site','Site / fábrica'],['process','Processo']];
const FIELDS=['sap_code','forms_code','description','process','quantity','unit_price','site_id','requested_on','status','block_id','notes','auto_group_on_insert','updated_at'];
const cleanMaterial=row=>({...Object.fromEntries(FIELDS.map(k=>[k,row[k]]).filter(([,v])=>v!==undefined)),...(row.id?{id:row.id}:{})});

function Button({children, icon: Icon, variant='primary', small=false, disabled=false,
  pending=false, onClick, type='button', className=''}) {
  return <button type={type} disabled={disabled || pending} aria-busy={pending || undefined}
    onClick={onClick} className={`btn btn-${variant} ${small?'btn-sm':''} ${className}`}>
    {Icon && <Icon size={small ? 14 : 17}/>}
    <span>{children}</span>
  </button>;
}
function Field({label,children,hint}){return <label className="field"><span className="field-label">{label}</span>{children}{hint&&<span className="field-hint">{hint}</span>}</label>}
function TextInput({value,onChange,...rest}){return <input {...rest} value={value??''} onChange={e=>onChange(e.target.value)}/>}
function Select({value,onChange,children,...rest}){return <select {...rest} value={value??''} onChange={e=>onChange(e.target.value)}>{children}</select>}
function Opts({items,blank='Todos'}){return <><option value="">{blank}</option>{items.map(([key,label])=><option value={key} key={key}>{label}</option>)}</>}
function Status({value}){return <span className={`status status-${value||'rascunho'}`}><span className="status-dot"/>{STATUS_NAMES[value]||value||'—'}</span>}
function Pill({children}){return <span className="pill">{children}</span>}
function Empty({icon:Icon=Boxes,title='Nenhum registro encontrado',description='Cadastre o primeiro item ou ajuste os filtros.',action}){return <div className="empty"><div className="empty-icon"><Icon size={26}/></div><strong>{title}</strong><span>{description}</span>{action}</div>}
function Modal({title,onClose,children,wide=false}){useEffect(()=>{const h=e=>{if(e.key==='Escape')onClose();};window.addEventListener('keydown',h);return()=>window.removeEventListener('keydown',h)},[onClose]);return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose()}}><div role="dialog" aria-modal="true" aria-label={title} className={`modal ${wide?'modal-wide':''}`}><div className="modal-top"><h2>{title}</h2><button className="icon-button" onClick={onClose} title="Fechar"><X size={20}/></button></div><div className="modal-body">{children}</div></div></div>}
function Heading({eyebrow,title,description,actions}){return <div className="page-heading"><div><span className="eyebrow">{eyebrow}</span><h1>{title}</h1>{description&&<p>{description}</p>}</div>{actions&&<div className="heading-actions">{actions}</div>}</div>}
function Subhead({title,description,actions}){return <div className="subhead"><div><h2>{title}</h2>{description&&<p>{description}</p>}</div>{actions&&<div className="subhead-actions">{actions}</div>}</div>}
function ExportButton({rows}){return <Button variant="secondary" icon={Download} small onClick={()=>{const data=toCsv(rows);const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));a.download=`notaflow-${today()}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000)}}>Exportar CSV</Button>}
function ExcelExport({filters,sort='recent',invoiceSearch=''}){
 const [open,setOpen]=useState(false),[working,setWorking]=useState(false),[error,setError]=useState('');
 const download=async filtered=>{setWorking(true);setError('');try{const raw=await loadAll();await downloadWorkbook(raw,{filtered,filters,sort,invoiceSearch});setOpen(false);}catch(e){setError(e.message||'Falha ao exportar Excel.');}finally{setWorking(false);}};
 return <><Button variant="secondary" small icon={Download} onClick={()=>setOpen(true)}>Exportar Excel</Button>{open&&<Modal title="Exportar Excel" onClose={()=>{if(!working)setOpen(false);}}><p className="muted">O relatório inclui materiais, notas fiscais e resumo geral. A opção filtrada considera todos os resultados dos filtros, em todas as páginas. Totais da aba Notas fiscais consideram os materiais exportados.</p><div className="modal-actions"><Button disabled={working} onClick={()=>download(false)}>Exportar Excel completo</Button><Button variant="secondary" disabled={working} onClick={()=>download(true)}>Exportar Excel filtrado</Button></div>{working&&<p role="status">Preparando relatório. Aguarde…</p>}{error&&<p role="alert" className="error-text">{error}</p>}</Modal>}</>;
}
function Filters({value,set,sites,operational=false,invoice=false,compact=false,showSort=false,sort,setSort}){
 const update=(key,v)=>set(p=>({...p,[key]:v}));
 return <div className={`filters-wrap ${compact?'filters-compact':''}`}>
  <div className="filters">
   <div className="search-field"><Search size={17}/><TextInput aria-label="Pesquisar SAP, Forms ou descrição" placeholder="Buscar SAP, Forms, descrição, site..." value={value.search} onChange={v=>update('search',v)}/></div>
   <Select aria-label="Filtrar situação" value={value.status} onChange={v=>update('status',v)}><Opts items={(operational?['rascunho','solicitado']:STATUSES).map(s=>[s,STATUS_NAMES[s]])} blank="Todas as situações"/></Select>
   <Select aria-label="Filtrar processo" value={value.process} onChange={v=>update('process',v)}><Opts items={PROCESSES.map(s=>[s,PROCESS_NAMES[s]])} blank="CNC / 3D / Todos"/></Select>
   <Select aria-label="Filtrar site" value={value.site_id} onChange={v=>update('site_id',v)}><Opts items={sites.map(s=>[s.id,s.name])} blank="Todos os sites"/></Select>
   {invoice&&<Select aria-label="Filtrar vínculo de nota" value={value.invoice} onChange={v=>update('invoice',v)}><Opts items={[["with","Com nota"],["without","Sem nota"]]} blank="Todas as notas"/></Select>}
  </div>
  <div className="filters-extras">
   <label>Valor mínimo (R$) <TextInput aria-label="Valor total mínimo" inputMode="decimal" type="number" min="0" step="0.01" value={value.min_value} onChange={v=>update('min_value',v)} placeholder="0,00"/></label>
   <label>Valor máximo (R$) <TextInput aria-label="Valor total máximo" inputMode="decimal" type="number" min="0" step="0.01" value={value.max_value} onChange={v=>update('max_value',v)} placeholder="Sem limite"/></label>
   <label>De <TextInput aria-label="Data inicial" type="date" value={value.from} onChange={v=>update('from',v)}/></label>
   <label>Até <TextInput aria-label="Data final" type="date" value={value.to} onChange={v=>update('to',v)}/></label>
   {showSort&&<label>Ordenar por <Select aria-label="Ordenar materiais" value={sort} onChange={setSort}>{SORTS.map(([k,v])=><option key={k} value={k}>{v}</option>)}</Select></label>}
   <button type="button" className="clear-filters" onClick={()=>set({...EMPTY_FILTERS})}>Limpar filtros</button>
  </div>
 </div>;
}
function ProcessTag({process}){return <span className={`process-label process-label-${process==='cnc'?'cnc':process==='3d'?'3d':'other'}`}>{PROCESS_NAMES[process]||'Não definido'}</span>}
function BlockPanel({block,members,rows,selected,setSelected,canWrite,busy,onEdit,onRename,onClose,onShift,canMoveUp,canMoveDown,onStatus,onInvoice}){
 const [status,setStatus]=useState('solicitado');
 const open=members.filter(isPending);
 const processes=[...new Set(open.map(m=>m.process))];
 const pending=rows.filter(m=>m.status==='rascunho');
 const ready=rows.filter(m=>m.status==='solicitado');
 const stage=open.some(m=>m.status==='solicitado')?'requested':'pending';
 const stageLabel=stage==='requested'?'Pedido no SAP':'Aguardando solicitação';
 const title=block.label;
 const chosen=ready.filter(m=>selected.includes(m.id));
 const forInvoice=rows.some(m=>selected.includes(m.id))?chosen:ready;
 const filtered=rows.length!==open.length;
 return <section aria-label={title} data-block-id={block.id} className={`panel block-panel colored-block ${processes.length===1?`block-type-${processes[0]}`:processes.length>1?'block-type-mixed':''}`}>
  <div className="block-head">
   <div className="block-heading-main">
    <span className={`block-stage-label block-stage-${stage}`}>{block.id?stageLabel:'Organização manual'}</span>
    <h3>{title}</h3>
    <div className="block-processes">{processes.length>1&&<span className="mixed-label">Misto</span>}{processes.map(process=><ProcessTag key={process} process={process}/>)}</div>
    <div className="block-summary">
     <strong>{open.length} {open.length===1?'pendente':'pendentes'} · {money(materialTotal(open))}</strong>
     {filtered&&<span>{rows.length} {rows.length===1?'visível':'visíveis'} · {money(materialTotal(rows))}</span>}
    </div>
    {block.id&&<div className="block-stage-stats">
      <span className="stage-draft">{open.filter(m=>m.status==='rascunho').length} A pedir</span>
      <span className="stage-requested">{open.filter(m=>m.status==='solicitado').length} Pedido</span>
    </div>}
   </div>
   {canWrite&&block.id&&<div className="block-card-controls">
    <div className="inline-buttons"><button disabled={busy||!canMoveUp} title="Mover bloco para cima" className="icon-button block-order-up" onClick={()=>onShift(block,-1)}><ChevronLeft size={17}/></button><button disabled={busy||!canMoveDown} title="Mover bloco para baixo" className="icon-button block-order-down" onClick={()=>onShift(block,1)}><ChevronRight size={17}/></button></div>
    <div className="inline-buttons"><button disabled={busy} title="Renomear bloco" className="icon-button" onClick={()=>onRename(block)}><Pencil size={17}/></button><button disabled={busy} title="Excluir bloco (preservar materiais e notas)" className="icon-button" onClick={()=>onClose(block)}><Trash2 size={17}/></button></div>
   </div>}
  </div>
  {canWrite&&block.id&&<div className="block-primary-actions">
   {pending.length>0&&<Button small variant="secondary" icon={Check} disabled={busy} onClick={()=>{if(window.confirm(`Confirmar solicitação no SAP de ${pending.length} material(is) do ${title}?`))onStatus(pending.map(m=>m.id),'solicitado')}}>Solicitar no SAP ({pending.length})</Button>}
   {forInvoice.length>0&&<Button small icon={ReceiptText} disabled={busy} onClick={()=>onInvoice(block.id,forInvoice.map(m=>m.id))}>Registrar NF {chosen.length?'dos selecionados':filtered?'dos visíveis':'deste bloco'} ({forInvoice.length})</Button>}
  </div>}
  {canWrite&&rows.length>0&&<div className="block-operations">
   <label><input type="checkbox" aria-label={`Selecionar visíveis de ${title}`} checked={rows.every(m=>selected.includes(m.id))} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,...rows.map(m=>m.id)])]:prev.filter(k=>!rows.some(m=>m.id===k)))}/> Selecionar visíveis</label>
   <div className="block-status-action"><Select aria-label={`Status dos itens visíveis de ${title}`} value={status} onChange={setStatus}><option value="solicitado">Pedido</option><option value="rascunho">A pedir</option><option value="concluido">Concluído</option><option value="cancelado">Cancelado</option></Select><Button variant="secondary" small disabled={busy} onClick={()=>onStatus(rows.map(m=>m.id),status)}>Aplicar aos visíveis</Button></div>
  </div>}
  <div className="block-items">{rows.map(m=><div className={`block-item block-item-${m.process==='3d'?'3d':m.process==='cnc'?'cnc':'other'}`} key={m.id}>
   {canWrite&&<input type="checkbox" aria-label={`Selecionar ${m.description||m.sap_code||m.forms_code}`} checked={selected.includes(m.id)} onChange={e=>setSelected(prev=>e.target.checked?[...new Set([...prev,m.id])]:prev.filter(k=>k!==m.id))}/>}
   <div className="block-item-main"><strong title={m.description}>{m.description||m.sap_code||m.forms_code}</strong><small>SAP {m.sap_code||'—'} · Forms {m.forms_code||'—'} · {m.site_name||'—'}</small><small>{dateLabel(m.requested_on)} · {money(itemTotal(m))}</small></div><ProcessTag process={m.process}/><Status value={m.status}/>{canWrite&&<button className="icon-button" title="Editar material" disabled={busy} onClick={()=>onEdit(m)}><Pencil size={15}/></button>}
  </div>)}{!rows.length&&<p className="block-empty-hint">{members.length?'Nenhum material corresponde aos filtros.':'Mova materiais para este grupo.'}</p>}</div>
 </section>;
}
function MaterialTable({rows,selection=[],onSelect,onSelectAll,onEdit,onOpenInvoice,compact=false,showCheckbox=false,invoiceDates=false}){
 const p=React.useContext(Preferences);
 return <div className="table-wrap">
  <table>
   <thead><tr>
    {showCheckbox&&<th className="col-check"><input type="checkbox" aria-label="Selecionar os itens visíveis"
      checked={rows.length>0&&rows.every(r=>selection.includes(r.id))}
      onChange={e=>onSelectAll(rows.map(x=>x.id),e.target.checked)}/></th>}
    <th>{invoiceDates?'Data NF / pedido':'Data'}</th>
    {p.showSite&&<th>Site</th>}
    <th>Material</th><th>SAP / Forms</th>
    {p.showProcess&&<th>Processo</th>}
    <th className="num">Qtd.</th>
    {p.showTotal&&<th className="num">Valor total</th>}
    <th>Situação</th>
    {!compact&&<th>Nota</th>}
    {onEdit&&<th className="action-col">Ação</th>}
   </tr></thead>
   <tbody>{rows.map(r=><tr key={r.id}>
    {showCheckbox&&<td><input type="checkbox" aria-label={`Selecionar ${r.description||r.sap_code||r.forms_code}`} checked={selection.includes(r.id)} onChange={e=>onSelect(r.id,e.target.checked)}/></td>}
    <td className="cell-date no-wrap muted">{dateLabel(invoiceDates?r.invoice_issued_on||r.requested_on:r.requested_on)}</td>
    {p.showSite&&<td className="cell-site no-wrap">{r.site_name||'—'}</td>}
    <td className="cell-material">
     <strong className="material-name" title={r.description||'Material sem descrição'}>{r.description||'Sem descrição'}</strong>
     {p.showBlock&&r.block_name&&<small className="subcell">{r.block_name}</small>}
    </td>
    <td className="cell-codes"><div className="codes"><span>{r.sap_code||'—'}</span><span>{r.forms_code||'—'}</span></div></td>
    {p.showProcess&&<td className="cell-process"><ProcessTag process={r.process}/></td>}
    <td className="cell-quantity num">{Number(r.quantity||0).toLocaleString('pt-BR')}</td>
    {p.showTotal&&<td className="cell-value num no-wrap strong">{money(itemTotal(r))}</td>}
    <td className="cell-status"><Status value={r.status}/></td>
    {!compact&&<td>{!r.invoice_number?<span className="muted">—</span>:onOpenInvoice
      ?<button className="text-link" onClick={()=>onOpenInvoice(r.invoice_id)}>{r.invoice_number}</button>
      :r.invoice_number}</td>}
    {onEdit&&<td className="cell-edit"><button title="Editar material" className="icon-button" onClick={()=>onEdit(r)}><Pencil size={16}/></button></td>}
   </tr>)}</tbody>
  </table>
  {!rows.length&&<Empty title="Nenhum material nesta visualização" description="Experimente ajustar a busca ou cadastrar um material."/>}
 </div>;
}
function useMaterialDefaults(sites){
 const p=React.useContext(Preferences);
 return {process:p.process,quantity:p.quantity,status:p.status,block_id:p.group?'auto':'',
   site_id:p.site?(sites.find(s=>s.id===p.site)?.id||''):(sites[0]?.id||'')};
}
function MaterialEditor({saving,record,sites,blocks,onClose,onSave,onDelete,busy}){
 const initial=useMaterialDefaults(sites);
 const [form,setForm]=useState(()=>({sap_code:'',forms_code:'',description:'',unit_price:0,requested_on:today(),notes:'',...initial,...(record?{block_id:'',...record}:{})}));
 const put=(key,value)=>setForm(p=>({...p,[key]:value}));
 const submit=async e=>{e.preventDefault();if(!form.sap_code?.trim()&&!form.forms_code?.trim())return alert('Informe SAP ou Forms.');if(!form.site_id)return alert('Cadastre um site antes de lançar.');if(!(Number(form.quantity)>0)||Number(form.unit_price)<0)return alert('Confira quantidade e valor.');await onSave(cleanMaterial({...form,quantity:Number(form.quantity),unit_price:Number(form.unit_price),block_id:form.block_id==='auto'?null:form.block_id||null,...(!record?{auto_group_on_insert:form.block_id==='auto'}:{}),...(record?.id?{id:record.id}:{})}));};
 return <Modal title={record?'Editar material':'Novo lançamento'} onClose={onClose} wide><form onSubmit={submit}><div className="form-grid"><Field label="Código SAP"><TextInput autoFocus value={form.sap_code} onChange={v=>put('sap_code',v)} placeholder="Ex.: 10083071"/></Field><Field label="Número do Forms"><TextInput value={form.forms_code} onChange={v=>put('forms_code',v)} placeholder="Ex.: 859"/></Field><div className="span-2"><Field label="Descrição do material"><TextInput value={form.description} onChange={v=>put('description',v)} placeholder="Nome ou descrição da peça"/></Field></div><Field label="Site"><Select required value={form.site_id} onChange={v=>put('site_id',v)}><Opts items={sites.map(s=>[s.id,s.name])} blank="Selecione o site"/></Select></Field><Field label="Data do pedido"><TextInput type="date" required value={form.requested_on} onChange={v=>put('requested_on',v)}/></Field><Field label="Processo"><Select value={form.process} onChange={v=>put('process',v)}>{PROCESSES.map(s=><option key={s} value={s}>{PROCESS_NAMES[s]}</option>)}</Select></Field><Field label="Situação"><Select value={form.status} onChange={v=>put('status',v)} disabled={Boolean(record?.invoice_id)}>{STATUSES.filter(s=>s!=='nota_recebida'||!!record?.invoice_id).map(s=><option key={s} value={s}>{STATUS_NAMES[s]}</option>)}</Select></Field><Field label="Quantidade"><TextInput type="number" min="0.001" max="999999999.999" step="0.001" required value={form.quantity} onChange={v=>put('quantity',v)}/></Field><Field label="Valor unitário (R$)"><TextInput type="number" min="0" max="999999999999.99" step="0.01" required value={form.unit_price} onChange={v=>put('unit_price',v)}/></Field><Field label="Bloco" hint="Sem bloco mantém o material separado até você organizá-lo."><Select disabled={!!record&&!isPending(record)} value={form.block_id||''} onChange={v=>put('block_id',v)}>{!record&&<option value="auto">Organizar automaticamente</option>}<Opts items={blocks.map(b=>[b.id,b.label])} blank="Sem bloco"/></Select></Field><Field label="Total calculado"><div className="read-only-value">{Number(form.quantity)<1e9&&Number(form.unit_price)<1e12?money(itemTotal(form)):'Confira os valores'}</div></Field><div className="span-2"><Field label="Observações"><textarea rows="3" value={form.notes||''} onChange={e=>put('notes',e.target.value)} placeholder="Informações complementares"/></Field></div>{record?.invoice_id&&<div className="notice span-2"><Lock size={16}/> Material com nota fiscal vinculada. Desvincule a nota para alterar seu status.</div>}</div><div className="modal-actions">{record&&<Button variant="danger" icon={Trash2} disabled={busy||!!record.invoice_id} onClick={()=>onDelete(record)}>Excluir</Button>}<span className="grow"/><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button pending={saving} icon={Save} type="submit" disabled={busy}>Salvar material</Button></div></form></Modal>
}
function ImportEditor({saving,sites,blocks,onClose,onSave,busy}){
 const initial=useMaterialDefaults(sites);
 const [raw,setRaw]=useState('');const [site,setSite]=useState(initial.site_id);const [block,setBlock]=useState(initial.block_id);const [date,setDate]=useState(today());const [status,setStatus]=useState(initial.status);const [preview,setPreview]=useState(null);const [err,setErr]=useState('');
 const check=()=>{try{const parsed=parseExcel(raw);setPreview(parsed);setErr('')}catch(e){setErr(e.message);setPreview(null)}};
 return <Modal title="Importar materiais do Excel" onClose={onClose} wide><p className="muted">Cole as colunas nesta ordem: <strong>SAP, Forms, Descrição, Processo, Quantidade, Valor unitário</strong>. Uma linha por material; campos separados por tabulação.</p><div className="form-grid"><Field label="Site"><Select value={site} onChange={setSite}><Opts items={sites.map(s=>[s.id,s.name])} blank="Selecione o site"/></Select></Field><Field label="Data"><TextInput type="date" value={date} onChange={setDate}/></Field><Field label="Bloco"><Select value={block} onChange={setBlock}><option value="auto">Organizar automaticamente</option><Opts items={blocks.map(b=>[b.id,b.label])} blank="Sem bloco"/></Select></Field><Field label="Etapa inicial (A pedir → Pedido)"><Select value={status} onChange={setStatus}>{STATUSES.filter(s=>s!=='nota_recebida').map(s=><option key={s} value={s}>{STATUS_NAMES[s]}</option>)}</Select></Field></div><textarea className="paste-area" rows="9" value={raw} onChange={e=>{setRaw(e.target.value);setPreview(null)}} placeholder={'10083071\t859\tSuporte de sensor\t3d\t2\t45,90\n10122618\t862\tGabarito\tcnc\t1\t120,00'}/><div className="info-strip">{preview?<span><CheckCircle2 size={16}/> {preview.length} material(is) válido(s). Total: {money(materialTotal(preview))}</span>:<span><Info size={16}/> Copie diretamente as células da planilha, sem cabeçalho.</span>}{err&&<span className="error-text">{err}</span>}</div><div className="modal-actions"><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button variant="secondary" icon={Eye} onClick={check}>Conferir dados</Button><Button pending={saving} icon={Upload} disabled={busy||!site||!preview?.length} onClick={()=>onSave(preview.map((r,i)=>({...r,site_id:site,block_id:block==='auto'?null:block||null,auto_group_on_insert:block==='auto',requested_on:date,status,position:i,notes:''})))}>Importar {preview?.length||''} materiais</Button></div></Modal>
}
function InvoiceEditor({saving,invoice,materials,entries,startBlockId='',initialIds,onClose,onSave,busy}){
 const {invoiceLimit}=React.useContext(Preferences);
 const [form,setForm]=useState({number:invoice?.number||'',access_key:invoice?.access_key||'',issued_on:invoice?.issued_on||today(),notes:invoice?.notes||''});
 const canInvoice=m=>m.invoice_id ? m.invoice_id===invoice?.id : m.status==='solicitado';
 const eligible=materials.filter(canInvoice);
 const blockList=entries.filter(entry=>entry.members.some(canInvoice));
 const [chosenBlock,setChosenBlock]=useState(startBlockId);
 const [combine,setCombine]=useState(Boolean(invoice));
 const [selected,setSelected]=useState(()=>{
   if(invoice)return invoice.material_ids;
   if(!startBlockId)return [];
   const ids=initialIds&&new Set(initialIds);
   return eligible.filter(m=>m.block_id===startBlockId&&(!ids||ids.has(m.id))).map(m=>m.id);
 });
 const [search,setSearch]=useState('');const [site,setSite]=useState('');const [process,setProcess]=useState('');const [order,setOrder]=useState('sap');
 const chooseBlock=blockId=>{
   setChosenBlock(blockId);
   setSite('');setSearch('');setProcess('');
   if(!combine)setSelected(blockId?eligible.filter(m=>m.block_id===blockId).map(m=>m.id):[]);
 };
 const available=sortMaterials(eligible.filter(m=>(!chosenBlock||m.block_id===chosenBlock)&&
   (!search||[m.sap_code,m.forms_code,m.description,m.site_name].some(x=>String(x||'').toLowerCase().includes(search.toLowerCase())))&&
   (!site||m.site_id===site)&&(!process||m.process===process)),order);
 const siteOptions=[...new Map(materials.map(x=>[x.site_id,x.site_name])).entries()].filter(x=>x[0]);
 const toggle=materialId=>setSelected(prev=>prev.includes(materialId)?prev.filter(x=>x!==materialId):[...prev,materialId]);
 const ids=new Set(selected);
 const selectedItems=eligible.filter(m=>ids.has(m.id));
 const hidden=selected.length-available.filter(m=>ids.has(m.id)).length;
 const tooMany=exceedsLimit(invoiceLimit,selected,invoice?.material_ids);
 const full=invoiceLimit>0 && selected.length>=invoiceLimit;
 const addVisible=available.filter(m=>!ids.has(m.id));
 const room=invoiceLimit?Math.max(0,invoiceLimit-selected.length):addVisible.length;
 const toAdd=addVisible.slice(0,room);
 const invalidKey=form.access_key&&!/^\d{44}$/.test(form.access_key);
 const submit=async e=>{
   e.preventDefault();
   if(!selected.length||invalidKey||tooMany)return;
   if(!combine&&chosenBlock&&selectedItems.some(m=>m.block_id!==chosenBlock))return alert('Confira os materiais do bloco selecionado.');
   try{validateInvoiceSelection(selected,materials,invoice?.id);}
   catch(error){return alert(error.message);}
   await onSave({id:invoice?.id||null,...form},selected,{items:[...(invoice?.items||[]),...selectedItems],invoiceVersion:invoice?.updated_at});
 };
 return <Modal title={invoice?'Editar nota fiscal':'Registrar nota fiscal'} onClose={onClose} wide><form onSubmit={submit}>
  <div className="workflow-hint"><ReceiptText size={20}/><div><strong>Etapa 3 — Nota recebida</strong><span>Primeiro solicite os materiais no SAP (status Pedido). Escolha um bloco ou marque os materiais individualmente. Confira a seleção antes de salvar.</span></div></div>
  <div className="form-grid">
   <div className="span-2">
    <Field label={combine?'Filtrar materiais por bloco':'Carregar materiais de um bloco'}>
     <Select value={chosenBlock} onChange={chooseBlock}>
      <Opts blank="Todos os blocos e materiais sem bloco" items={blockList.map(({block,members})=>[
        block.id,`${block.label} · ${members.filter(canInvoice).length} disponível(is)`
      ])}/>
     </Select>
    </Field>
    {!combine?<div className="invoice-mode">
      <small>Trocar de bloco substitui a seleção. Para manter os itens marcados, use a opção ao lado.</small>
      <Button variant="secondary" small onClick={()=>{setCombine(true);setChosenBlock('');}}>Combinar blocos</Button>
    </div>:<div className="block-ready-hint">Combinação ativa. Filtrar por bloco mantém os materiais marcados. Marque os novos itens abaixo.</div>}
   </div>
   <Field label="Número da nota"><TextInput autoFocus required placeholder="Ex.: 123456" value={form.number} onChange={v=>setForm(p=>({...p,number:v}))}/></Field>
   <Field label="Data de emissão"><TextInput type="date" required value={form.issued_on} onChange={v=>setForm(p=>({...p,issued_on:v}))}/></Field>
   <div className="span-2"><Field label="Chave NF-e (44 dígitos, opcional)"><TextInput
    value={form.access_key}
    inputMode="numeric"
    onChange={v=>setForm(p=>({...p,access_key:normalizeAccessKey(v)}))}
    placeholder="Cole a chave com ou sem espaços"
   /></Field>{invalidKey&&<small role="alert" className="error-text">A chave deve conter exatamente 44 dígitos. Confira o valor colado.</small>}</div>
  </div>
  <div className="subhead compact"><div><h2>Materiais desta nota</h2><p>Selecione os materiais já solicitados no SAP.</p></div><span className="count-badge">{selected.length}{invoiceLimit?' de '+invoiceLimit:''} selecionado(s)</span></div>
  {tooMany && <div className="storage-error" role="alert">A seleção excede o limite de {invoiceLimit} por nota. Desmarque {selected.length-invoiceLimit} ou mais itens antes de salvar.</div>}
  {!tooMany && full && <div className="block-ready-hint">{selected.length>invoiceLimit?'Esta nota já tinha mais itens que o limite atual. Os vínculos foram mantidos.':'Limite por nota atingido.'} Para adicionar outro item, libere espaço na seleção.</div>}
  <div className="invoice-select-filters"><div className="search-field"><Search size={16}/><TextInput value={search} onChange={setSearch} placeholder="SAP / Forms / descrição"/></div><Select value={site} onChange={setSite}><Opts items={siteOptions} blank="Todos os sites"/></Select><Select value={process} onChange={setProcess}><Opts items={PROCESSES.map(x=>[x,PROCESS_NAMES[x]])} blank="Todos os processos"/></Select><Select value={order} onChange={setOrder}>{SORTS.map(([k,v])=><option key={k} value={k}>{v}</option>)}</Select></div>
  <div className="invoice-mode">
   <Button variant="secondary" small disabled={!toAdd.length} onClick={()=>setSelected([...selected,...toAdd.map(m=>m.id)])}>{toAdd.length<addVisible.length?'Selecionar até o limite ('+toAdd.length+')':'Selecionar visíveis ('+available.length+')'}</Button>
   <Button variant="secondary" small disabled={!selected.length} onClick={()=>setSelected([])}>Limpar seleção</Button>
  </div>
  {hidden>0&&<details className="selection-review"><summary>{hidden} selecionado(s) fora do filtro · revisar seleção completa</summary>
    {selectedItems.map(m=><label key={m.id}><input type="checkbox" checked onChange={()=>toggle(m.id)}/> {m.block_name||'Sem bloco ativo'} · {m.sap_code||m.forms_code} · {m.description}</label>)}
  </details>}
  <div className="invoice-picker">{available.length?available.map(m=><label key={m.id} className={`invoice-choice ${ids.has(m.id)?'chosen':''}`}><input type="checkbox" disabled={full&&!ids.has(m.id)} checked={ids.has(m.id)} onChange={()=>toggle(m.id)}/><span className="choice-content"><strong>{m.description||m.sap_code||m.forms_code}</strong><small>SAP {m.sap_code||'—'} · Forms {m.forms_code||'—'} · {m.site_name||'—'} · {m.block_name||'Sem bloco ativo'}</small><ProcessTag process={m.process}/></span><span className="num">{money(itemTotal(m))}</span></label>):<div className="picker-empty">Nenhum material em Pedido disponível. Solicite o bloco no SAP primeiro, ou altere os filtros.</div>}</div>
  <div className="invoice-total"><span>Total dos materiais selecionados</span><strong>{money(materialTotal(selectedItems))}</strong></div>
  <Field label="Observações"><textarea rows="2" value={form.notes} onChange={e=>setForm(p=>({...p,notes:e.target.value}))}/></Field>
  <div className="modal-actions"><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button pending={saving} type="submit" icon={Save} disabled={busy||!selected.length||!!invalidKey||tooMany}>Salvar NF e marcar Nota recebida</Button></div>
 </form></Modal>;
}
function InvoiceItems({items}){
 const {invoicePreview}=React.useContext(Preferences);
 const tags=<div className="invoice-tags">{items.map(m=><span key={m.id} className="invoice-tag">
   <ProcessTag process={m.process}/>{m.sap_code||m.forms_code} · {m.description||'Material'}
 </span>)}</div>;
 return items.length>invoicePreview?<details className="invoice-details"><summary>Ver os {items.length} materiais</summary>{tags}</details>:tags;
}

function Login({error,onLogin,busy,p,christmas}){const [email,setEmail]=useState('');const [password,setPassword]=useState('');return <div className={christmas.active ? 'login-page winter-login' : 'login-page'}>
  <div className="login-box">
    {christmas.active && <div className="winter-postcard" aria-hidden="true"/>}
    {christmas.snowfall}
    {christmas.button}
    <div className="brand-mark login-mark"><Mark/></div><div className="login-head"><span className="eyebrow">{p.team}</span><h1>Bem-vindo ao {p.name}</h1><p>Entre com sua conta autorizada para acessar os registros SAP.</p></div><form onSubmit={e=>{e.preventDefault();onLogin(email,password)}}><Field label="E-mail corporativo"><TextInput type="email" autoComplete="username" required value={email} onChange={setEmail} placeholder="seu@email.com"/></Field><Field label="Senha"><TextInput type="password" autoComplete="current-password" required value={password} onChange={setPassword} placeholder="••••••••"/></Field>{error&&<div className="inline-error"><AlertCircle size={16}/>{error}</div>}<Button type="submit" pending={busy} className="login-submit">{busy?'Entrando...':'Acessar plataforma'}</Button></form><div className="login-foot"><ShieldCheck size={15}/> Acesso protegido por Supabase Authentication</div></div></div>}


const activityPretty=text=>String(text||'').replace(/\b(rascunho|solicitado|nota_recebida|concluido|cancelado)\b/g,code=>({rascunho:'A pedir',solicitado:'Pedido',nota_recebida:'Nota recebida',concluido:'Concluído',cancelado:'Cancelado'}[code]||code));
const STORAGE_REFERENCE_BYTES=500*1024*1024; // Referência do plano Free; pode mudar no Supabase.
function StoragePanel({usage,onRefresh}){
 const isValid=usage.bytes!==null&&Number.isFinite(usage.bytes);
 const used=isValid?usage.bytes:0;
 const ratio=isValid?used/STORAGE_REFERENCE_BYTES:0;
 const percent=Math.max(0,Math.min(100,ratio*100));
 const displayMb=bytes=>`${(bytes/(1024*1024)).toLocaleString('pt-BR',{maximumFractionDigits:1,minimumFractionDigits:1})} MB`;
 const state=ratio>=.95?'critical':ratio>=.8?'warning':'normal';
 return <section className="panel storage-panel" aria-label="Armazenamento do banco">
   <div className="storage-head"><div className="storage-title"><span className="storage-icon"><Database size={20}/></span><div><h2>Armazenamento do Supabase</h2><p>Tamanho real do PostgreSQL, incluindo índices e estruturas internas</p></div></div><Button variant="secondary" small icon={RefreshCw} onClick={onRefresh} disabled={usage.loading}>{usage.loading?'Consultando...':'Atualizar'}</Button></div>
   {isValid?<><div className="storage-values"><div><small>Utilizado</small><strong>{displayMb(used)}</strong></div><div><small>Restante (estimado)</small><strong>{displayMb(Math.max(0,STORAGE_REFERENCE_BYTES-used))}</strong></div><div><small>Referência do Free</small><strong>500 MB</strong></div></div>
     <div className="storage-progress" role="progressbar" aria-label="Percentual utilizado do limite de referência" aria-valuenow={Number((ratio*100).toFixed(2))} aria-valuemin={0} aria-valuemax={100}><span className={`storage-fill storage-${state}`} style={{width:`${percent}%`}}/></div>
     <div className="storage-foot"><span>{(ratio*100).toLocaleString('pt-BR',{maximumFractionDigits:2})}% da referência utilizada</span><span>{usage.checkedAt?`Atualizado em ${new Date(usage.checkedAt).toLocaleString('pt-BR')}`:''}</span></div>
     {ratio>=.8&&<div className={`storage-alert storage-${state}`}>{ratio>=.95?'Atenção: o espaço está próximo do limite de referência.':'O banco ultrapassou 80% do limite de referência.'}</div>}
   </>:<p className="storage-placeholder">{usage.loading?'Consultando o Supabase...':'Clique em Atualizar para consultar o espaço em uso.'}</p>}
   {usage.error&&<div className="storage-error"><AlertCircle size={16}/><span>{usage.error} Execute primeiro a atualização SQL desta versão.</span></div>}
   <p className="storage-disclaimer">Os 500 MB são uma referência para o plano Free, não uma consulta da sua franquia contratada. O tamanho pode incluir dados do próprio PostgreSQL. O painel não guarda medições históricas.</p>
 </section>;
}

export default function App(){
 const settings=usePreferences();
 const christmas=useChristmas();
 const {values:p,dark,save}=settings;
 const [collapsed,setCollapsed]=useState(false);
 const [page,setPage]=useState('dashboard');const [sidebar,setSidebar]=useState(false);const [db,setDb]=useState({sites:[],blocks:[],materials:[],invoices:[],invoice_materials:[],activity:[]});
 const [session,setSession]=useState(null);const [authReady,setAuthReady]=useState(!cloud);const [role,setRole]=useState('viewer');const [loginError,setLoginError]=useState('');const [busy,setBusy]=useState(false);const [loading,setLoading]=useState(true);
 const [toast,setToast]=useState(null);const [modal,setModal]=useState(null);const [filter,setFilter]=useState({...EMPTY_FILTERS});const [sort,setSort]=useState('recent');const [pageno,setPageno]=useState(1);const [selected,setSelected]=useState([]);const [blockSelected,setBlockSelected]=useState([]);const [targetBlock,setTargetBlock]=useState('');const [blockStatus,setBlockStatus]=useState('solicitado');const [invoiceSearch,setInvoiceSearch]=useState('');const [formsBatch,setFormsBatch]=useState('');const [blockFilters,setBlockFilters]=useState({...EMPTY_FILTERS});const [blockSort,setBlockSort]=useState('sap');const [invoiceFilters,setInvoiceFilters]=useState({...EMPTY_FILTERS});const [invoiceSort,setInvoiceSort]=useState('recent');const [activitySearch,setActivitySearch]=useState('');const [activityKind,setActivityKind]=useState('');const [activitySort,setActivitySort]=useState('recent');const [siteSearch,setSiteSearch]=useState('');const [dashboardSearch,setDashboardSearch]=useState('');const [dashboardSort,setDashboardSort]=useState('recent');
 const [dbUsage,setDbUsage]=useState({bytes:null,loading:false,error:'',checkedAt:null});
 const [activityShown,setActivityShown]=useState(20);
 const canWrite=!cloud||role==='admin';
 const refreshDbUsage=async()=>{
   if(!cloud||!canWrite)return;
   setDbUsage(prev=>({...prev,loading:true,error:''}));
   try{const bytes=await getDatabaseUsageBytes();setDbUsage({bytes,loading:false,error:'',checkedAt:new Date().toISOString()});}
   catch(e){setDbUsage(prev=>({...prev,loading:false,error:e.message||'Falha ao consultar armazenamento.'}));}
 };
 useEffect(()=>{if(page==='settings'&&cloud&&canWrite&&session?.user?.id)refreshDbUsage();},[page,cloud,canWrite,session?.user?.id]);
 useEffect(()=>{setActivityShown(20);},[activitySearch,activityKind,activitySort]);

 const shown=useMemo(()=>mergeView(db),[db]);
 const activityRows=useMemo(()=>{
   const materialById=new Map(shown.materials.map(m=>[m.id,m]));
   return [...shown.activity].map(a=>{
     const material=materialById.get(a.entity_id);
     let displaySummary=a.summary||'Registro atualizado';
     // Contexto para eventos antigos: sem criar nem gravar novos registros no banco.
     if(material&&['materials','nf_materials'].includes(a.entity)&&!displaySummary.includes('Forms')){
       displaySummary+=material.forms_code?` · Forms ${material.forms_code}`:'';
     }
     return {...a,displaySummary};
   }).filter(a=>(!activityKind||a.action===activityKind)&&(!activitySearch||[a.entity,a.action,a.displaySummary].some(v=>String(v||'').toLocaleLowerCase('pt-BR').includes(activitySearch.toLocaleLowerCase('pt-BR')))))
     .sort((a,b)=>activitySort==='oldest'?String(a.happened_at).localeCompare(String(b.happened_at)):String(b.happened_at).localeCompare(String(a.happened_at)));
 },[shown.activity,shown.materials,activityKind,activitySearch,activitySort]);

 const orderedBlocks=shown.entries.map(e=>e.block);
 const active=shown.entries.filter(e=>e.pending.length);
 const blockOptions=active.map(e=>e.block);
 const unassigned=shown.materials.filter(canGroupMaterial);
 const filtered=useMemo(()=>sortMaterials(shown.materials.filter(x=>matches(x,filter,shown.sites)),sort),[shown.materials,shown.sites,filter,sort]);
 const pageSize=p.pageSize;const pages=Math.max(1,Math.ceil(filtered.length/pageSize));const current=Math.min(pageno,pages);const rows=filtered.slice((current-1)*pageSize,current*pageSize);
 useEffect(()=>setPageno(1),[filter,sort,pageSize]);
 const notify=(message,error=false)=>{setToast({message,error,at:Date.now()});};
 useEffect(()=>{
   if(!toast||toast.error)return;
   const timer=setTimeout(()=>setToast(null),4000);
   return ()=>clearTimeout(timer);
 },[toast]);
 const loadSequence=useRef(0);
 const refresh=async(admin=canWrite)=>{
   const request=++loadSequence.current;
   setLoading(true);
   try{
     let snapshot=await loadAll();
     if(request!==loadSequence.current)return false;
     let cleanupFailed=false;
     if(cloud&&admin===true){
       let reload;
       try{reload=await reconcileCloudBlocks(snapshot,supabase);}
       catch{cleanupFailed=true;reload=true;}
       if(reload)snapshot=await loadAll();
     }
     if(request!==loadSequence.current)return false;
     setDb(snapshot);setBlockSelected([]);setSelected([]);setTargetBlock('');
     if(cleanupFailed)notify('Dados carregados. A limpeza dos blocos ficou incompleta e será retomada na próxima atualização.',true);
     return !cleanupFailed;
   }catch(error){
     if(request===loadSequence.current)notify(`Não foi possível atualizar. Confira os dados antes de repetir a operação. ${error.message}`,true);
     return false;
   }finally{if(request===loadSequence.current)setLoading(false);}
 };
 useEffect(()=>{if(!cloud)return;let active=true;
  supabase.auth.getSession().then(({data,error})=>{if(!active)return;if(error)setLoginError(error.message);setSession(data?.session||null);setAuthReady(true);});
  const {data:{subscription}}=supabase.auth.onAuthStateChange((_event,next)=>{if(active){setSession(next);setAuthReady(true);}});
  return()=>{active=false;subscription.unsubscribe()};
 },[]);
 useEffect(()=>{
   if(!authReady)return;
   let current=true;
   if(cloud&&!session){
     setRole('viewer');setModal(null);setLoading(false);
     setDb({sites:[],blocks:[],materials:[],invoices:[],invoice_materials:[],activity:[]});
     return;
   }
   (async()=>{
     try{
       const access=await getRole(session?.user?.id);
       if(current){setRole(access);await refresh(access==='admin');}
     }catch(e){if(current){notify(e.message,true);setLoading(false);}}
   })();
   return()=>{current=false;loadSequence.current++;};
 },[authReady,session?.user?.id]);
 useEffect(()=>{setBlockSelected([]);},[blockFilters]);
 const [savingEditor,setSavingEditor]=useState(null);
 const run=async(fn,success='Salvo com sucesso',editor=null)=>{
   if(busy||!canWrite)return false;
   setBusy(true);
   setSavingEditor(editor);
   try{
     await fn();setModal(null);setSelected([]);setBlockSelected([]);
     const updated=await refresh();
     if(updated)notify(success);
     return updated;
   }catch(e){notify(e.message,true);return false;}
   finally{setSavingEditor(null);setBusy(false);}
 };
 const selectPage=next=>{window.scrollTo(0,0);setPage(next);setSidebar(false);setSelected([]);setBlockSelected([]);setTargetBlock('');setPageno(1)};
 const removeConfirm=(table,row,label)=>{if(!window.confirm(`Excluir ${label}? Esta ação não pode ser desfeita.`))return;run(()=>deleteRow(table,row.id),'Excluído com sucesso')};
 const toggleSelect=(materialId,enabled)=>setSelected(prev=>enabled?[...new Set([...prev,materialId])]:prev.filter(x=>x!==materialId));
 const toggleSelectAll=(ids,enabled)=>setSelected(prev=>enabled?[...new Set([...prev,...ids])]:prev.filter(x=>!ids.includes(x)));
 const materialModal=(record=null)=>setModal({kind:'material',record});
 const invoiceModal=(record=null,blockId='',initialIds)=>{if(canWrite)setModal({kind:'invoice',record,blockId,initialIds});else selectPage('invoices');};
 const counts={materials:shown.materials.length,open:shown.materials.filter(isPending).length,notes:shown.invoices.length,amount:materialTotal(shown.materials)};
 const latest=sortMaterials(shown.materials.filter(m=>matches(m,{...EMPTY_FILTERS,search:dashboardSearch},shown.sites)),dashboardSort).slice(0,p.recent);
 // Exclusão em massa por ID do material. Não afeta outros materiais do mesmo bloco.
 const deleteSelectedMaterials=async()=>{
   if(!canWrite||busy||!selected.length)return;
   const ids=[...new Set(selected)];
   const targets=shown.materials.filter(material=>ids.includes(material.id));
   if(targets.length!==ids.length){notify('A seleção mudou. Atualize os dados e selecione novamente.',true);return;}
   const linkedIds=new Set(shown.invoice_materials.map(link=>link.material_id));
   const linked=targets.filter(material=>material.invoice_id||linkedIds.has(material.id));
   if(linked.length){
     notify(`${linked.length} material(is) vinculado(s) a nota fiscal. Desvincule a nota antes de excluir. Nenhum material foi excluído.`,true);
     return;
   }
   const question=`Excluir definitivamente ${ids.length} material(is) selecionado(s) do banco de dados?\n\nOs demais materiais serão preservados. Blocos sem pendências serão encerrados automaticamente. O histórico resumido de exclusão será mantido.\n\nEsta ação não pode ser desfeita.`;
   if(!window.confirm(question))return;
   setBusy(true);
   try{
     if(cloud){
       // Um DELETE transacional para a seleção inteira; RLS e FKs continuam sendo aplicadas.
       const {data,error}=await supabase.from('nf_materials').delete().in('id',ids).select('id');
       if(error)throw error;
       if((data||[]).length!==ids.length)throw new Error(`Exclusão incompleta: ${(data||[]).length} de ${ids.length} material(is) removido(s). Confira as permissões e atualize.`);
     }else{
       // Mesmo comportamento da exclusão individual no modo demonstração.
       for(const materialId of ids)await deleteRow('materials',materialId);
     }
     setSelected([]);
     notify(`${ids.length} material(is) excluído(s) do banco com sucesso.`);
   }catch(error){
     notify(error.message||'Não foi possível excluir os materiais selecionados.',true);
   }finally{
     await refresh();
     setBusy(false);
   }
 };
 const onStatus=()=>{if(!selected.length)return;run(()=>setMaterialStatus(selected,blockStatus,shown.materials),'Status atualizado para os materiais selecionados')};
 const filterRows=source=>sortMaterials(source.filter(m=>matches(m,blockFilters,shown.sites)),blockSort);
 const visibleBlocks=active.map((entry,order)=>({...entry,order,rows:filterRows(entry.pending)})).filter(entry=>entry.rows.length);
 const closeBlockConfirm=block=>{
   if(window.confirm('Excluir o bloco “'+block.label+'”? Os materiais ficarão sem bloco. Notas, vínculos e histórico serão preservados.'))run(()=>closeBlock(block.id),'Bloco excluído');
 };
 const saveBlock=async name=>{
   if(modal.record)return saveRow('blocks',{id:modal.record.id,name,auto_created:false});
   if(!blockSelected.length)throw new Error('Selecione materiais pendentes para criar um bloco.');
   const position=Math.max(-1,...orderedBlocks.map(b=>Number(b.position)||0))+1;
   const block=await saveRow('blocks',{name,auto_created:false,position});
   try{await moveMaterials(blockSelected,block.id,shown.materials);}
   catch(error){
     setModal(null);
     await refresh();
     throw error;
   }
 };
 const shiftBlock=(block,direction)=>{
   const peers=active.map(entry=>entry.block.id);
   const neighbor=peers[peers.indexOf(block.id)+direction];if(!neighbor)return;
   const ids=orderedBlocks.map(b=>b.id);const first=ids.indexOf(block.id),second=ids.indexOf(neighbor);
   [ids[first],ids[second]]=[ids[second],ids[first]];
   run(()=>reorderBlocks(ids),'Ordem dos blocos salva');
 };
 const renderBlock=entry=>{
   const index=entry.order;
   return <BlockPanel key={entry.block.id} block={entry.block} members={entry.members} rows={entry.rows}
     selected={blockSelected} setSelected={setBlockSelected} canWrite={canWrite} busy={busy} onEdit={materialModal}
     onRename={block=>setModal({kind:'block',record:block})} onClose={closeBlockConfirm} onShift={shiftBlock}
     canMoveUp={index>0} canMoveDown={index<active.length-1}
     onStatus={(ids,status)=>run(()=>setMaterialStatus(ids,status,shown.materials),'Status dos materiais atualizado')}
     onInvoice={(blockId,ids)=>invoiceModal(null,blockId,ids)}/>;
 };
 const initial=!authReady||(loading&&(!cloud||session));
 if(initial)return <div className="loading-screen"><div className="brand-mark"><Mark/></div><strong>{p.name}</strong><span>Carregando seu ambiente...</span></div>;
 if(cloud&&!session)return <Login christmas={christmas} p={p} error={loginError} busy={busy} onLogin={async(email,password)=>{setBusy(true);setLoginError('');try{const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;}catch(e){setLoginError(e.message)}finally{setBusy(false)}}}/>;
 return <Preferences.Provider value={p}><div className={`shell ${collapsed?'rail-only':''}`}>
  {christmas.snowfall}
  <aside className={`sidebar ${sidebar?'sidebar-open':''}`}><div className="brand"><div className="brand-mark"><Mark/></div><div><strong>{p.name}</strong><span>{p.team}</span></div><button className="sidebar-close icon-button" onClick={()=>setSidebar(false)}><X size={19}/></button></div>
  <img className="sidebar-team-logo" src="/torre-de-manutencao-transparente.webp" alt="Torre de Manutenção, Inteligência Estratégica, Unilever Brasil" width={640} height={453}/>
  <div className="nav-label">MENU PRINCIPAL</div><nav>{menu.map(({id,name,icon:Icon})=><button key={id} title={name} aria-label={name} aria-current={page===id?"page":undefined} className={`nav-item ${page===id?'active':''}`} onClick={()=>selectPage(id)}><Icon size={19}/><span>{name}</span>{page===id&&<span className="nav-active"/>}</button>)}</nav><Tower/><div className="sidebar-bottom"><div className="status-cloud"><span className="cloud-dot"/>{cloud?'Supabase conectado':'Modo demonstração'}</div><div className="sidebar-user"><div className="avatar">{cloud?session.user.email?.[0]?.toUpperCase():'D'}</div><div><strong>{cloud?session.user.email?.split('@')[0]:'Demonstração'}</strong><small>{canWrite?'Administrador':'Visualizador'}</small></div>{cloud&&<button className="icon-button" title="Sair" onClick={()=>supabase.auth.signOut()}><LogOut size={17}/></button>}</div></div></aside>
  {sidebar&&<button className="mobile-backdrop" onClick={()=>setSidebar(false)} aria-label="Fechar navegação"/>}
  <div className="main-column"><header className="topbar"><div className="top-left"><button className="mobile-menu icon-button" onClick={()=>setSidebar(true)} aria-label="Abrir menu"><Menu size={22}/></button><button className="icon-button collapse-button" aria-label={collapsed?'Expandir menu':'Recolher menu'} onClick={()=>setCollapsed(!collapsed)}><PanelLeft size={18}/></button><div className="breadcrumb"><Factory size={17}/><span>{p.workspace}</span><ChevronRight size={14}/><strong>{menu.find(x=>x.id===page)?.name}</strong></div></div><div className="top-actions">{christmas.button}<span className="top-date"><CalendarDays size={15}/>{dateLabel(today())}</span><span className="permission-label"><ShieldCheck size={15}/>{canWrite?'Admin':'Leitura'}</span><button className="icon-button" title={dark?'Ativar tema claro':'Ativar tema escuro'} onClick={()=>save({...p,theme:dark?'light':'dark'})}>{dark?<Sun size={18}/>:<Moon size={18}/>}</button><button title="Personalizar painel" className="icon-button" onClick={()=>selectPage('settings')}><SlidersHorizontal size={18}/></button><button title="Atualizar dados" aria-busy={loading || undefined} disabled={busy||!!modal} className="icon-button" onClick={()=>refresh()}><RefreshCw size={18}/></button></div>{christmas.active&&<Lights/>}</header>
  <main className="content" data-winter={christmas.active && page !== 'dashboard' ? page : undefined}>
   {page==='dashboard'&&<>
    {christmas.active&&<ChristmasScene key={christmas.today.key} christmas={christmas}/>}
    <Heading title={p.title} description={p.description} actions={canWrite&&<>
      <Button variant="secondary" icon={ReceiptText} onClick={()=>invoiceModal()}>Registrar NF</Button>
      <Button icon={Plus} onClick={()=>materialModal()}>Novo lançamento</Button>
    </>}/>
    {p.showStats&&<div className="stats-grid">
      <Stat type="materials" label="Materiais" value={counts.materials} detail="Total cadastrado"/>
      <Stat type="orders" label="Em andamento" value={counts.open} detail="A pedir e Pedido"/>
      <Stat type="notes" label="Notas fiscais" value={counts.notes} detail="Notas registradas"/>
      <Stat type="value" label="Valor total" value={money(counts.amount)} detail="Todos os materiais"/>
    </div>}
    <section className="panel recent-panel">
     <Subhead title="Últimos lançamentos" actions={<>
       <div className="search-field"><Search size={16}/><TextInput aria-label="Pesquisar lançamentos" value={dashboardSearch} onChange={setDashboardSearch} placeholder="Buscar SAP, Forms, material"/></div>
       <Select aria-label="Ordenar lançamentos" value={dashboardSort} onChange={setDashboardSort}>{SORTS.map(([k,v])=><option key={k} value={k}>{v}</option>)}</Select>
       <button className="text-link" onClick={()=>{setFilter({...EMPTY_FILTERS,search:dashboardSearch});setSort(dashboardSort);selectPage('records')}}>Ver todos <ArrowRight size={15}/></button>
     </>}/>
     {latest.length?<MaterialTable rows={latest} compact onEdit={canWrite?materialModal:null}/>
       :dashboardSearch?<Empty icon={Search} title="Nenhum resultado" description="Tente outro código ou descrição." action={<Button variant="secondary" small onClick={()=>setDashboardSearch('')}>Limpar busca</Button>}/>
       :<Empty title="Nenhum lançamento ainda" description={!canWrite?'Os materiais cadastrados aparecerão aqui.':shown.sites.length?'Cadastre um material ou importe uma lista do Excel.':'Adicione o primeiro site para começar a lançar materiais.'}
         action={canWrite&&(shown.sites.length?<Button variant="secondary" icon={Upload} onClick={()=>setModal({kind:'import'})}>Colar do Excel</Button>:<Button variant="secondary" icon={Plus} onClick={()=>setModal({kind:'site'})}>Adicionar site</Button>)}/>}
    </section>
    {p.showShortcuts&&<section className="panel quick-panel"><Subhead title="Acesso rápido"/><div className="quick-list">{[{name:'Lançamentos',desc:'Filtrar e atualizar materiais',icon:Table2,to:'records'},{name:'Blocos',desc:'Organizar por grupos e processos',icon:Layers3,to:'blocks'},{name:'Notas fiscais',desc:'Vincular materiais em Pedido',icon:ReceiptText,to:'invoices'},{name:'Consulta SAP / Forms',desc:'Localizar códigos rapidamente',icon:Search,to:'lookup'}].map(({name,desc,icon:Icon,to})=><button key={to} onClick={()=>selectPage(to)} className="quick-item"><span className="quick-icon"><Icon size={19}/></span><span><strong>{name}</strong><small>{desc}</small></span><ArrowRight size={17}/></button>)}</div></section>}
   </>}
   {page==='records'&&<><Heading eyebrow="GESTÃO DE MATERIAIS" title="Lançamentos" description="Planilha de materiais com buscas, filtros, ordenação e atualização individual de status." actions={canWrite&&<><Button variant="secondary" icon={Upload} onClick={()=>setModal({kind:'import'})}>Colar do Excel</Button><Button icon={Plus} onClick={()=>materialModal()}>Novo material</Button></>}/><section className="panel"><Subhead title="Planilha de lançamentos" description={`${filtered.length} material(is) encontrado(s)`} actions={<><ExcelExport filters={filter} sort={sort}/><ExportButton rows={filtered}/><div className="sort-control"><ArrowUpDown size={15}/><Select aria-label="Ordenar" value={sort} onChange={setSort}>{SORTS.map(([k,v])=><option key={k} value={k}>{v}</option>)}</Select></div></>}/><Filters value={filter} set={setFilter} sites={shown.sites} invoice/><div className="date-filters"><label>De <TextInput type="date" value={filter.from} onChange={v=>setFilter(p=>({...p,from:v}))}/></label><label>Até <TextInput type="date" value={filter.to} onChange={v=>setFilter(p=>({...p,to:v}))}/></label></div>{canWrite&&selected.length>0&&<div className="bulk-bar"><strong>{selected.length} selecionado(s)</strong><Select value={blockStatus} onChange={setBlockStatus}>{STATUSES.filter(s=>s!=='nota_recebida').map(s=><option key={s} value={s}>{STATUS_NAMES[s]}</option>)}</Select><Button small icon={Check} disabled={busy} onClick={onStatus}>Alterar status</Button><Button small variant="secondary" disabled={busy} onClick={()=>setSelected([])}>Desmarcar</Button><Button small variant="danger" icon={Trash2} disabled={busy} onClick={deleteSelectedMaterials}>Excluir selecionados</Button></div>}<MaterialTable rows={rows} selection={selected} showCheckbox={canWrite} onSelect={toggleSelect} onSelectAll={toggleSelectAll} onEdit={canWrite?materialModal:null} onOpenInvoice={r=>invoiceModal(shown.invoices.find(x=>x.id===r))}/><Pagination current={current} pages={pages} total={filtered.length} onPage={setPageno}/></section></>}
   {page==='blocks'&&<>
    <Heading eyebrow="ORGANIZAÇÃO DE MATERIAIS" title="Blocos de trabalho" description="Selecione materiais pendentes para criar um bloco ou movê-los. O bloco se encerra quando sai a última pendência." actions={canWrite&&<><Button variant="secondary" icon={Layers3} disabled={busy} onClick={()=>run(autoGroupMaterials,'Materiais elegíveis sem bloco organizados; notas preservadas')}>Organizar sem bloco</Button><Button icon={Plus} disabled={busy||!blockSelected.length} onClick={()=>setModal({kind:'block'})}>Criar bloco</Button></>}/>
    <div className="workflow-steps"><span>1 · <b>A pedir</b> — aguardando solicitação</span><ChevronRight size={15}/><span>2 · <b>Pedido</b> — solicitado no SAP</span><ChevronRight size={15}/><span>3 · <b>Nota recebida</b> — consultar em Notas fiscais</span></div>
    <section className="panel block-toolbar enhanced-block-toolbar">
     <div className="block-filters-full"><Filters value={blockFilters} set={setBlockFilters} sites={shown.sites} operational showSort sort={blockSort} setSort={setBlockSort}/></div>
     {canWrite&&<div className="block-move-bar"><strong>{blockSelected.length} selecionado(s)</strong><Select aria-label="Bloco de destino" value={targetBlock} onChange={setTargetBlock}><Opts items={blockOptions.map(block=>[block.id,block.label])} blank="Mover para Sem bloco"/></Select><Button variant="secondary" small icon={MoveRight} disabled={busy||!blockSelected.length} onClick={()=>run(()=>moveMaterials(blockSelected,targetBlock,shown.materials),'Materiais movidos')}>Mover selecionados</Button><Button variant="secondary" small disabled={!blockSelected.length||busy} onClick={()=>setBlockSelected([])}>Desmarcar</Button></div>}
    </section>
    <section className="blocks-section" aria-label="Blocos ativos">
     <Subhead title="Blocos ativos" description={`${visibleBlocks.length} de ${active.length} blocos · Numeração pela ordem de trabalho, antes dos filtros.`}/>
     <div className="blocks-grid">{visibleBlocks.map(renderBlock)}</div>
     {!visibleBlocks.length&&<p className="section-empty">Nenhum bloco com pendências nesta visualização.</p>}
    </section>
    <section className="blocks-section" aria-label="Materiais temporariamente sem bloco">
     <Subhead title="Temporariamente sem bloco" description="Aqui ficam as pendências sem grupo, inclusive após a exclusão de uma nota. Novos cadastros não as movimentam."/>
     <BlockPanel block={{id:null,label:'Sem bloco'}} members={unassigned} rows={filterRows(unassigned)} selected={blockSelected} setSelected={setBlockSelected} canWrite={canWrite} busy={busy} onEdit={materialModal} onStatus={(ids,status)=>run(()=>setMaterialStatus(ids,status,shown.materials),'Status dos materiais atualizado')}/>
    </section>
   </>}
   {page==='invoices'&&<>
     <Heading eyebrow="DOCUMENTOS FISCAIS" title="Notas fiscais" description="Vincule os materiais solicitados no SAP, inclusive de diferentes blocos e processos." actions={canWrite&&<Button icon={Plus} onClick={()=>invoiceModal()}>Registrar NF</Button>}/>
     <section className="panel invoice-ready-panel"><Subhead title="Blocos aguardando nota" description="Você pode chamar os materiais já solicitados de um bloco diretamente aqui."/>
       <div className="invoice-block-grid">{active.map(({block,members})=>{const pending=members.filter(m=>m.status==='solicitado'&&!m.invoice_id);if(!pending.length)return null;return <div className={`invoice-block-pick ${members.some(m=>m.process==='cnc')?'type-cnc':'type-3d'}`} key={block.id}><strong>{block.label}</strong><span className="muted">{pending.length} aguardando nota · {money(materialTotal(pending))}</span><div className="block-processes">{[...new Set(pending.map(m=>m.process))].map(p=><ProcessTag process={p} key={p}/>)}</div>{canWrite&&<Button small icon={ReceiptText} onClick={()=>invoiceModal(null,block.id)}>Chamar bloco para NF</Button>}</div>})}</div>
       {!shown.materials.some(m=>m.status==='solicitado'&&!m.invoice_id)&&<p className="muted">Nenhum material aguardando NF. Vá a Blocos e clique em “Solicitar no SAP”.</p>}
     </section>
     <section className="panel"><Subhead title="Notas cadastradas" description={`${shown.invoices.length} nota(s) cadastrada(s)`} actions={<ExcelExport filters={{...invoiceFilters,invoice:'with'}} invoiceSearch={invoiceSearch}/>}/>
       <Filters value={invoiceFilters} set={setInvoiceFilters} sites={shown.sites} showSort={false}/>
       <div className="invoice-select-filters invoice-list-options"><div className="search-field"><Search size={17}/><TextInput value={invoiceSearch} onChange={setInvoiceSearch} placeholder="Número, chave, SAP ou Forms da NF"/></div><label>Ordenar notas <Select value={invoiceSort} onChange={setInvoiceSort}><option value="recent">Mais recentes</option><option value="oldest">Mais antigas</option><option value="number">Número da nota</option><option value="value_desc">Maior valor total</option><option value="value_asc">Menor valor total</option><option value="date_desc">Data da NF (recente)</option><option value="date_asc">Data da NF (antiga)</option></Select></label></div>
       <div className="invoice-cards">{[...shown.invoices].filter(invoice=>{const contents=invoice.items;return (!invoiceSearch||[invoice.number,invoice.access_key,...contents.flatMap(m=>[m.sap_code,m.forms_code,m.description])].some(x=>String(x||'').toLowerCase().includes(invoiceSearch.toLowerCase())))&&contents.some(m=>matches(m,invoiceFilters,shown.sites));}).sort((a,b)=>{const total=i=>materialTotal(i.items);switch(invoiceSort){case 'oldest':return String(a.created_at).localeCompare(String(b.created_at));case 'number':return String(a.number).localeCompare(String(b.number),'pt-BR',{numeric:true});case 'value_desc':return total(b)-total(a);case 'value_asc':return total(a)-total(b);case 'date_desc':return String(b.issued_on).localeCompare(String(a.issued_on));case 'date_asc':return String(a.issued_on).localeCompare(String(b.issued_on));default:return String(b.created_at).localeCompare(String(a.created_at))}}).map(invoice=>{const contents=invoice.items;return <div className="invoice-card" key={invoice.id}><div className="invoice-card-top"><div><span className="eyebrow">NOTA FISCAL</span><h3>NF {invoice.number}</h3><p>Emitida em {dateLabel(invoice.issued_on)} · {contents.length} material(is)</p></div><strong className="invoice-value">{money(materialTotal(contents))}</strong></div><InvoiceItems items={contents}/>{invoice.access_key&&<div className="key-row"><span>Chave NF-e: <code>{invoice.access_key}</code></span><button className="icon-button" title="Copiar chave" onClick={()=>navigator.clipboard.writeText(invoice.access_key).then(()=>notify('Chave copiada')).catch(()=>notify('Não foi possível copiar',true))}><Copy size={16}/></button></div>}<div className="invoice-actions">{canWrite&&<><Button variant="secondary" small icon={Pencil} onClick={()=>invoiceModal(invoice)}>Editar nota</Button><Button variant="danger" small icon={Trash2} disabled={busy} onClick={()=>{if(window.confirm(`Excluir NF ${invoice.number}? Os materiais serão desvinculados e retornarão ao status anterior.`))run(()=>deleteInvoice(invoice.id),'Nota excluída, status recalculado')}}>Excluir</Button></>}</div></div>})}</div>{!shown.invoices.length&&<Empty icon={ReceiptText} title="Nenhuma nota fiscal registrada" description="Depois de solicitar no SAP, selecione o bloco para registrar a NF." action={canWrite&&<Button icon={Plus} onClick={()=>invoiceModal()}>Registrar nota</Button>}/>}</section>
   </>}
   {page==='lookup'&&<><Heading eyebrow="LOCALIZAÇÃO RÁPIDA" title="Consulta SAP / Forms" description="Encontre códigos de materiais e seus Forms correspondentes, inclusive ocorrências repetidas."/><section className="panel batch-lookup"><Subhead title="Pesquisar vários Forms de uma vez" description="Cole os números de Forms (um por linha, ou separados por vírgula). Copie o resultado direto para o Excel."/><textarea rows="4" value={formsBatch} onChange={e=>setFormsBatch(e.target.value)} placeholder={'859\n860\n862'}/><div className="batch-bottom"><span className="muted">{formsBatch.split(/[\n,;\t]+/).filter(x=>x.trim()).length} Forms informados</span><Button variant="secondary" icon={Copy} small disabled={!formsBatch.trim()} onClick={()=>{const keys=[...new Set(formsBatch.split(/[\n,;\t]+/).map(x=>x.trim()).filter(Boolean))];const lines=keys.flatMap(f=>{const codes=[...new Set(shown.materials.filter(x=>x.forms_code?.trim().toLowerCase()===f.toLowerCase()).map(x=>x.sap_code).filter(Boolean))];return codes.length?codes.map(c=>`${f}\t${c}`):[`${f}\tNÃO ENCONTRADO`]});navigator.clipboard.writeText('Forms\tCódigo SAP\n'+lines.join('\n')).then(()=>notify('Tabela Forms → SAP copiada')).catch(()=>notify('Não foi possível copiar',true))}}>Copiar Forms + SAP</Button></div>{formsBatch.trim()&&<div className="batch-preview">{[...new Set(formsBatch.split(/[\n,;\t]+/).map(x=>x.trim()).filter(Boolean))].slice(0,30).map(f=><div key={f}><strong>{f}</strong><span>{[...new Set(shown.materials.filter(x=>x.forms_code?.trim().toLowerCase()===f.toLowerCase()).map(x=>x.sap_code).filter(Boolean))].join(', ')||'Não encontrado'}</span></div>)}</div>}</section><section className="panel"><Subhead title="Pesquisar materiais" description={`${filtered.length} resultado(s) — consulta de leitura`} actions={<><ExcelExport filters={filter} sort={sort}/><ExportButton rows={filtered}/><Button variant="secondary" icon={Copy} small disabled={!filtered.length} onClick={()=>navigator.clipboard.writeText([...new Set(filtered.map(x=>x.forms_code).filter(Boolean))].join('\n')).then(()=>notify('Forms copiados')).catch(()=>notify('Falha ao copiar',true))}>Copiar Forms</Button></>}/><Filters value={filter} set={setFilter} sites={shown.sites}/><div className="sort-control standalone"><ArrowUpDown size={15}/><Select value={sort} onChange={setSort}>{SORTS.map(([k,v])=><option value={k} key={k}>{v}</option>)}</Select></div><MaterialTable rows={rows}/><Pagination current={current} pages={pages} total={filtered.length} onPage={setPageno}/></section></>}
   {page==='activity'&&<><Heading eyebrow="RASTREABILIDADE" title="Histórico de alterações" description="Resumo leve de quem alterou, quando e o que mudou, sem duplicar os materiais no banco."/><section className="panel">
    <Subhead title="Atividades recentes" description={`Busca nas 150 atividades mais recentes · ${activityRows.length} resultado(s). Eventos antigos permanecem no Supabase.`}/>
    <div className="auxiliary-filters"><div className="search-field"><Search size={16}/><TextInput value={activitySearch} onChange={setActivitySearch} placeholder="Buscar SAP, Forms, NF ou alteração"/></div><Select aria-label="Tipo de alteração" value={activityKind} onChange={setActivityKind}><option value="">Todas as ações</option><option value="insert">Criado</option><option value="update">Atualizado</option><option value="delete">Excluído</option><option value="status">Mudança de status</option></Select><Select aria-label="Ordenar histórico" value={activitySort} onChange={setActivitySort}><option value="recent">Mais recentes</option><option value="oldest">Mais antigos</option></Select></div>
    <div className="activity-list activity-compact">{activityRows.slice(0,activityShown).map(a=><div className={`activity-entry activity-${a.action}`} key={a.id}><div className="activity-icon"><History size={16}/></div><div className="activity-content"><strong><span className={`activity-kind activity-kind-${a.action}`}>{a.action==='insert'?'Criado':a.action==='update'?'Editado':a.action==='delete'?'Excluído':a.action==='status'?'Status':a.action}</span>{' · '}{a.entity==='materials'||a.entity==='nf_materials'?'Material':a.entity==='invoices'||a.entity==='nf_invoices'?'Nota fiscal':a.entity==='blocks'||a.entity==='nf_blocks'?'Bloco':a.entity}</strong><small>{activityPretty(a.displaySummary)}</small></div><time>{new Date(a.happened_at).toLocaleString('pt-BR')}{a.author_id&&<span className="activity-author" title={a.author_id}> · Usuário {String(a.author_id).slice(0,8)}</span>}</time></div>)}{!activityRows.length&&<Empty icon={History} title="Nenhuma atividade corresponde aos filtros" description="Tente pesquisar por SAP, Forms ou escolha outro tipo de alteração."/>}</div>
    {activityShown<activityRows.length&&<div className="history-pagination"><Button variant="secondary" small onClick={()=>setActivityShown(n=>n+20)}>Mostrar mais {Math.min(20,activityRows.length-activityShown)} eventos</Button><span>{Math.min(activityShown,activityRows.length)} de {activityRows.length}</span></div>}
    <p className="activity-note"><Info size={14}/> Nenhuma cópia completa dos materiais é salva no histórico. As alterações antigas não são apagadas.</p>
   </section></>}
   {page==='settings'&&<><Heading title="Configurações" description="Personalize a interface e os padrões de trabalho." actions={<Button variant="secondary" icon={MapPin} onClick={()=>document.getElementById('sites').scrollIntoView()}>Sites e acesso</Button>}/>
    <PreferencesPanel settings={settings} sites={shown.sites} notify={notify}/>
    <div id="sites" className="settings-grid"><section className="panel"><Subhead title="Sites e centros" description="Localidades disponíveis no cadastro de materiais." actions={canWrite&&<Button small icon={Plus} onClick={()=>setModal({kind:'site'})}>Adicionar site</Button>}/><div className="auxiliary-filters"><div className="search-field"><Search size={16}/><TextInput value={siteSearch} onChange={setSiteSearch} placeholder="Pesquisar site, centro, transportadora ou região"/></div></div><div className="site-list">{[...shown.sites].filter(s=>!siteSearch||[s.name,s.center_code,s.region,s.carrier_info].some(v=>String(v||'').toLowerCase().includes(siteSearch.toLowerCase()))).sort((a,b)=>a.name.localeCompare(b.name)).map(s=><div key={s.id} className="site-row"><div className="site-icon"><MapPin size={18}/></div><div><strong>{s.name}</strong><small>{s.region||'Sem região'} · {s.center_code||'Sem centro'}</small></div>{canWrite&&<div className="inline-buttons"><button className="icon-button" onClick={()=>setModal({kind:'site',record:s})} title="Editar site"><Pencil size={16}/></button><button className="icon-button" onClick={()=>removeConfirm('sites',s,`o site ${s.name}`)} title="Excluir site"><Trash2 size={16}/></button></div>}</div>)}{!shown.sites.length&&<Empty icon={MapPin} title="Nenhum site cadastrado" description="Cadastre um site para começar a lançar materiais."/>}</div></section><section className="panel"><Subhead title="Ambiente e acesso"/><div className="setting-detail"><span>Armazenamento</span><strong>{cloud?'Supabase PostgreSQL':'Demonstração local'}</strong></div><div className="setting-detail"><span>Permissão atual</span><strong>{canWrite?'Administrador':'Visualizador'}</strong></div><div className="setting-detail"><span>Banco</span><strong>{cloud?'NotaFlow 2 · nf_*':'Dados apenas neste navegador'}</strong></div><div className="notice"><ShieldCheck size={20}/><span>{cloud?'Dados protegidos pelas políticas RLS do Supabase. Usuários visualizadores não podem editar pelo aplicativo nem pela API.':'O modo demonstração salva no navegador. Para compartilhar os dados, configure um Supabase novo conforme o README.'}</span></div>{!cloud&&<Button variant="danger" icon={Trash2} onClick={()=>{if(window.confirm('Apagar TODOS os dados do modo demonstração deste navegador?')){localStorage.removeItem('notaflow-v2-demo-v1');location.reload();}}}>Zerar demonstração</Button>}</section></div>{cloud&&canWrite&&<StoragePanel usage={dbUsage} onRefresh={refreshDbUsage}/>}</>}
  </main></div>
  {toast&&<div role="status" className={`toast ${toast.error?'toast-error':''}`} key={toast.at}><div>{toast.error?<AlertCircle size={19}/>:<CheckCircle2 size={19}/>}<span>{toast.message}</span></div><button className="icon-button" onClick={()=>setToast(null)} aria-label="Fechar aviso"><X size={15}/></button></div>}
  {modal?.kind==='material'&&<MaterialEditor saving={savingEditor===modal} record={modal.record} sites={shown.sites} blocks={blockOptions} busy={busy} onClose={()=>setModal(null)} onSave={r=>run(()=>saveRow('materials',r),'Material salvo',modal)} onDelete={r=>{if(r.invoice_id)return notify('Desvincule a nota antes de excluir',true);if(window.confirm('Excluir material?'))run(()=>deleteRow('materials',r.id),'Material excluído')}}/>}
  {modal?.kind==='import'&&<ImportEditor saving={savingEditor===modal} sites={shown.sites} blocks={blockOptions} busy={busy} onClose={()=>setModal(null)} onSave={r=>run(()=>saveManyMaterials(r),`${r.length} materiais importados`,modal)}/>}
  {modal?.kind==='invoice'&&<InvoiceEditor saving={savingEditor===modal} key={modal.record?.id||modal.blockId||'new'} invoice={modal.record} materials={shown.materials} entries={shown.entries} initialIds={modal.initialIds} startBlockId={modal.blockId||''} busy={busy} onClose={()=>setModal(null)} onSave={(form,ids,selection)=>run(()=>saveInvoice(form,ids,selection),'Nota fiscal salva; status atualizado',modal)}/>}
  {modal?.kind==='block'&&<NameEditor saving={savingEditor===modal} title={modal.record?'Editar bloco':'Criar bloco'} record={modal.record} onClose={()=>setModal(null)} onSave={value=>run(()=>saveBlock(value),'Bloco salvo',modal)} busy={busy}/>}
  {modal?.kind==='site'&&<SiteEditor saving={savingEditor===modal} record={modal.record} busy={busy} onClose={()=>setModal(null)} onSave={value=>run(()=>saveRow('sites',value),'Site salvo',modal)}/>}
 </div></Preferences.Provider>;
}
function Stat({type,label,value,detail}){
 return <div className={'stat-card stat-'+type+(String(value).length>11?' stat-long':'')}>
   <Art type={type}/><div className="stat-top">{label}</div>
   <strong title={String(value)}>{value}</strong><small>{detail}</small>
 </div>;
}
function Pagination({current,pages,total,onPage}){return <div className="pagination"><span>{total} registro(s) · Página {current} de {pages}</span><div><button className="icon-button" aria-label="Página anterior" disabled={current<=1} onClick={()=>onPage(current-1)}><ChevronLeft size={18}/></button><button className="icon-button" aria-label="Próxima página" disabled={current>=pages} onClick={()=>onPage(current+1)}><ChevronRight size={18}/></button></div></div>}
function NameEditor({saving,title,record,onClose,onSave,busy}){const [name,setName]=useState(record?.name||'');return <Modal title={title} onClose={onClose}><form onSubmit={e=>{e.preventDefault();if(name.trim())onSave(name)}}><Field label="Nome do bloco"><TextInput value={name} onChange={setName} autoFocus required maxLength={80} placeholder="Ex.: BLOCO 001 — CNC"/></Field><div className="modal-actions"><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button pending={saving} type="submit" icon={Save} disabled={busy||!name.trim()}>Salvar bloco</Button></div></form></Modal>}
function SiteEditor({saving,record,onClose,onSave,busy}){const [r,setR]=useState({name:'',region:'',center_code:'',carrier_info:'',...record});const set=(k,v)=>setR(p=>({...p,[k]:v}));return <Modal title={record?'Editar site':'Adicionar site'} onClose={onClose}><form onSubmit={e=>{e.preventDefault();onSave({...(record?.id?{id:record.id}:{}),name:r.name.trim(),region:r.region,center_code:r.center_code,carrier_info:r.carrier_info})}}><div className="form-grid"><div className="span-2"><Field label="Nome"><TextInput value={r.name} onChange={v=>set('name',v)} required autoFocus placeholder="Ex.: Valinhos"/></Field></div><Field label="Região"><TextInput value={r.region} onChange={v=>set('region',v)} placeholder="Ex.: Sudeste"/></Field><Field label="Centro"><TextInput value={r.center_code} onChange={v=>set('center_code',v)} placeholder="Código ou descrição"/></Field><div className="span-2"><Field label="Transportadora / observações"><TextInput value={r.carrier_info} onChange={v=>set('carrier_info',v)}/></Field></div></div><div className="modal-actions"><Button variant="secondary" onClick={onClose}>Cancelar</Button><Button pending={saving} type="submit" icon={Save} disabled={busy||!r.name.trim()}>Salvar site</Button></div></form></Modal>}
