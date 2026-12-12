import { isPending } from './domain.js';

// Sempre a partir da leitura completa, nunca de cartões, filtros ou páginas da UI.
export function blockMaintenance({blocks, materials, invoice_materials}) {
  const linked = new Set(invoice_materials.map(link => link.material_id));
  const active = new Set();
  const finished = [];
  for (const m of materials) {
    if (!m.block_id) continue;
    if (isPending(m) && !linked.has(m.id)) active.add(m.block_id);
    else finished.push(m);
  }
  return {
    close: blocks.filter(b => !active.has(b.id)),
    detach: finished.filter(m => active.has(m.block_id))
  };
}

// Somente na sessão administrativa do aplicativo. A API externa não participa.
export async function reconcileCloudBlocks(snapshot, client) {
  const { close, detach } = blockMaintenance(snapshot);
  if (!close.length && !detach.length) return false;

  // Nos blocos parciais, proteja contra uma NF desfeita entre leitura e PATCH.
  // Lotes curtos limitam a URL do PostgREST, sem limitar o tamanho da nota.
  for (let i = 0; i < detach.length; i += 50) {
    const ids = detach.slice(i, i + 50).map(m => m.id);
    const { error } = await client.from('nf_materials').update({block_id:null, position:0})
      .in('id', ids).in('status', ['nota_recebida', 'concluido', 'cancelado'])
      .not('block_id', 'is', null);
    if (error) throw error;
  }

  // A RPC também pode dissolver blocos ativos. Reconfira imediatamente antes
  // de cada chamada e nunca interprete falha de leitura como grupo vazio.
  async function closeIfInactive(block) {
    const {data, error} = await client.from('nf_materials').select('id')
      .eq('block_id', block.id).in('status', ['rascunho', 'solicitado']).limit(1);
    if (error) throw error;
    if (!Array.isArray(data) || data.length) return;
    const result = await client.rpc('nf_close_block', {p_block_id:block.id});
    if (result.error) throw result.error;
  }
  for (let i = 0; i < close.length; i += 4) {
    const results = await Promise.allSettled(close.slice(i, i + 4).map(closeIfInactive));
    const failed = results.find(r => r.status === 'rejected');
    if (failed) throw failed.reason;
  }
  return true;
}
