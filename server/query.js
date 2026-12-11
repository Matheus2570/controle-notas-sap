import { invalid } from './access.js';

export const statuses = new Map([
  ['a_pedir','rascunho'], ['pedido','solicitado'], ['nota_recebida','nota_recebida'],
  ['concluido','concluido'], ['cancelado','cancelado']
]);
const processes = ['cnc','3d','outro','indefinido'];
const uuid = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const lengths = new Map([
  ['id',36], ['codigo_sap',80], ['codigo_forms',80], ['descricao',150],
  ['unidade',120], ['unidade_id',36], ['numero_nf',80], ['status',20],
  ['processo',12], ['page',5], ['limit',3]
]);

export function parameters(route, url, routeId) {
  if (url.length > 2048) throw invalid();
  const {pathname,searchParams} = new URL(url, 'http://localhost');
  const params = Object.create(null);
  for (const [key, raw] of searchParams) {
    const value = raw.trim();
    if (route !== 'list' || !lengths.has(key) || Object.hasOwn(params,key) ||
        !value || value.length > lengths.get(key) || /[\x00-\x1f\x7f]/.test(raw)) throw invalid();
    params[key] = value;
  }
  if (route === 'detail') params.id = routeId || pathname.replace(/\/$/,'').split('/').pop();
  for (const name of ['id','unidade_id']) {
    if (Object.hasOwn(params,name) && !uuid.test(params[name])) throw invalid();
  }
  if (params.processo && !processes.includes(params.processo)) throw invalid();
  if (params.status && !statuses.has(params.status)) throw invalid();
  for (const [name,max,initial] of [['page',10000,1],['limit',100,50]]) {
    if (params[name] && (!/^[1-9]\d*$/.test(params[name]) || Number(params[name]) > max)) throw invalid();
    params[name] = Number(params[name] || initial);
  }
  if (route === 'detail') params.limit = 1;
  return params;
}
