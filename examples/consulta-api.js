// Navegador. A sessão pertence ao sistema externo. O token do NotaFlow fica no proxy.
const form = document.querySelector('#search');
const feedback = document.querySelector('#feedback');
const results = document.querySelector('#results');
const more = document.querySelector('#more');
const statuses = {a_pedir:'A pedir',pedido:'Pedido',nota_recebida:'Nota recebida',concluido:'Concluído',cancelado:'Cancelado'};
const currency = new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'});
let filters, nextPage;
const seen = new Set();

function add(parent, tag, text) {
  const el = document.createElement(tag);
  el.textContent = text;
  parent.append(el);
  return el;
}

function show(item) {
  if (seen.has(item.id)) return;
  seen.add(item.id);
  const article = document.createElement('article');
  add(article,'h2',item.descricao || 'Material sem descrição');
  add(article,'strong',[statuses[item.status],item.unidade?.nome || 'Unidade indisponível',item.processo].join(' · '));
  add(article,'p',`SAP ${item.codigo_sap ?? '—'} · Forms ${item.codigo_forms ?? '—'} · Quantidade ${item.quantidade}`);
  const nf = item.nota_fiscal;
  add(article,'p',nf ? `NF ${nf.numero} · Emissão ${nf.data_emissao ?? '—'}` : 'Sem nota disponível');
  if (nf?.chave_acesso) add(article,'p','Chave NF-e '+nf.chave_acesso);
  if (item.valor_total !== null) add(article,'p','Total '+currency.format(item.valor_total));
  add(article,'code',item.id);
  results.append(article);
}

async function consult(page) {
  const query = new URLSearchParams(filters);
  query.set('page',String(page));
  query.set('limit','20');
  form.querySelector('button').disabled = more.disabled = true;
  feedback.className = '';
  feedback.textContent = 'Consultando…';
  try {
    const response = await fetch('/integracao/pecas?'+query,{
      credentials:'same-origin',cache:'no-store',signal:AbortSignal.timeout(15000)
    });
    const messages = {400:'Revise os filtros.',401:'Entre novamente no sistema externo.',403:'Consulta sem permissão.',
      404:'Lançamento não encontrado.',429:'Limite de consultas atingido. Aguarde um minuto.'};
    if (!response.ok) throw new Error(messages[response.status] || 'Consulta indisponível. Tente novamente.');
    const body = await response.json();
    if (!body.success || !Array.isArray(body.data)) throw new Error('Resposta inesperada do servidor.');
    body.data.forEach(show);
    const {limit,total} = body.pagination;
    feedback.textContent = total ? `${seen.size} de ${total} lançamento(s)` : 'Nenhum material encontrado.';
    nextPage = page+1;
    more.hidden = page*limit >= total || !body.data.length;
  } catch(error) {
    feedback.className = 'error';
    feedback.textContent = error.name==='TimeoutError' ? 'A consulta demorou. Tente novamente.' :
      error.name==='Error' ? error.message : 'Falha na comunicação com o servidor.';
  } finally {
    form.querySelector('button').disabled = more.disabled = false;
  }
}
form.addEventListener('submit',event=>{
  event.preventDefault();
  filters = new URLSearchParams();
  for (const [key,value] of new FormData(form)) if (value.trim()) filters.set(key,value.trim());
  seen.clear();
  results.replaceChildren();
  more.hidden = true;
  if (!filters.size) { feedback.textContent='Preencha pelo menos um campo.'; return; }
  consult(1);
});
more.addEventListener('click',()=>consult(nextPage));
