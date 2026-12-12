import pg from 'pg';
import { ApiError } from './access.js';
import { statuses } from './query.js';
import { itemTotal, isPending } from '../src/domain.js';

const externalStatus = new Map([...statuses].map(([label,code])=>[code,label]));
let pool;

export function connectionOptions(env) {
  const url = new URL(env.NOTAFLOW_DATABASE_URL);
  const user = decodeURIComponent(url.username);
  if (!['postgres:','postgresql:'].includes(url.protocol) || !/^nf_api_reader(?:\.[a-z0-9]+)?$/.test(user) ||
      !url.password || !url.hostname || url.search || url.hash || url.pathname !== '/postgres') {
    throw new Error('Conexão de leitura inválida');
  }
  const ca = env.NOTAFLOW_DB_CA?.replaceAll('\\n','\n');
  return {
    host:url.hostname, port:Number(url.port || 5432), database:'postgres', user,
    password:decodeURIComponent(url.password), ssl:{rejectUnauthorized:true,...(ca && {ca})},
    max:2, idleTimeoutMillis:10000, connectionTimeoutMillis:4000, query_timeout:7500,
    allowExitOnIdle:true
  };
}

export async function readDatabase(statement, values) {
  if (!pool) {
    pool = new pg.Pool(connectionOptions(process.env));
    pool.on('error',()=>console.warn('notaflow_pool_disconnected'));
  }
  // Pool de conexões apenas. Uma leitura nova no primário para cada GET.
  return pool.query(statement,values);
}

function mapMaterial(row, permissions) {
  const status = externalStatus.get(row.status);
  if (!status) throw new Error('Status desconhecido');
  return {
    id:row.id, codigo_sap:row.sap_code || null, codigo_forms:row.forms_code || null,
    descricao:row.description || null, processo:row.process, quantidade:Number(row.quantity), status,
    unidade:row.site_id ? {id:row.site_id,nome:row.site_name ?? null} : null,
    pedido:{numero:null,data_solicitacao:row.requested_on},
    nota_fiscal:row.invoice_id ? {
      id:row.invoice_id, numero:row.number, chave_acesso:permissions.fiscalKey ? row.access_key || null : null,
      data_emissao:row.issued_on
    } : null,
    valor_unitario:permissions.financial ? Number(row.unit_price) : null,
    valor_total:permissions.financial ? itemTotal(row) : null,
    envio:{confirmado:null,destino:null,data_envio:null},
    bloco_atual:row.block_id && isPending(row) ? {id:row.block_id} : null,
    atualizado_em:new Date(row.updated_at).toISOString()
  };
}

const access = `current_user='nf_api_reader' and exists(
  select 1 from nf_api_private.allowed_sites
) as allowed`;

export async function consult(route, params, permissions, query = readDatabase) {
  if (route === 'health') {
    const {rows} = await query(`select ${access}`,[]);
    checkAccess(rows);
    return {status:'ok'};
  }
  const values = [];
  const bind = x => '$' + values.push(x);
  const clauses = ['m.site_id in (select site_id from nf_api_private.allowed_sites)'];
  for (const [key,column] of [
    ['id','m.id'], ['codigo_sap','m.sap_code'], ['codigo_forms','m.forms_code'],
    ['unidade_id','m.site_id'], ['processo','m.process']
  ]) {
    if (params[key]) clauses.push(column + '=' + bind(params[key]));
  }
  if (params.status) clauses.push('m.status=' + bind(statuses.get(params.status)));
  if (params.descricao) clauses.push(`strpos(lower(m.description),lower(${bind(params.descricao)}))>0`);
  if (params.unidade) clauses.push(`exists(select 1 from public.nf_sites s where s.id=m.site_id and s.name=${bind(params.unidade)})`);
  if (params.numero_nf) clauses.push(`exists(
    select 1 from public.nf_invoice_materials l join public.nf_invoices n on n.id=l.invoice_id
    where l.material_id=m.id and n.number=${bind(params.numero_nf)}
  )`);

  // A contagem e a página compartilham o mesmo snapshot, inclusive em página vazia.
  // A chave única em material_id garante no máximo um vínculo por lançamento.
  const sql = `
    with matched as (
      select m.id from public.nf_materials m
      where ${clauses.join(' and ')}
    ), page_ids as (
      select id from matched order by id limit ${bind(params.limit)} offset ${bind((params.page-1)*params.limit)}
    )
    select meta.total,meta.allowed,m.id,m.sap_code,m.forms_code,m.description,m.process,m.quantity,m.status,
      s.id as site_id,s.name as site_name,to_char(m.requested_on,'YYYY-MM-DD') as requested_on,m.block_id,
      n.id as invoice_id,n.number,to_char(n.issued_on,'YYYY-MM-DD') as issued_on,greatest(m.updated_at,n.updated_at) as updated_at
      ${permissions.financial ? ',m.unit_price' : ''}
      ${permissions.fiscalKey ? ',n.access_key' : ''}
    from (select count(*) as total,${access} from matched) meta
    left join page_ids p on true
    left join public.nf_materials m on m.id=p.id
    left join public.nf_sites s on s.id=m.site_id
    left join public.nf_invoice_materials l on l.material_id=m.id
    left join public.nf_invoices n on n.id=l.invoice_id
    order by m.id`;
  const {rows} = await query(sql,values);
  checkAccess(rows);
  const items = rows.filter(row=>row.id).map(row=>mapMaterial(row,permissions));
  if (route === 'detail') {
    if (!items.length) throw new ApiError(404,'MATERIAL_NOT_FOUND','Material não encontrado.');
    return {data:items[0]};
  }
  return {data:items,pagination:{page:params.page,limit:params.limit,total:Number(rows[0].total)}};
}

function checkAccess(rows) {
  if (!rows[0]?.allowed) throw new ApiError(403,'FORBIDDEN','Consulta não autorizada.');
}
