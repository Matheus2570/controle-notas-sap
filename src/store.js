import { createClient } from '@supabase/supabase-js';
import { blockMaintenance } from './blocks.js';

import {
  id,
  today,
  transitionOnLink,
  transitionOnUnlink,
  validateInvoiceSelection,
  canGroupMaterial, isPending, uniqueMaterials, indexBlocks, normalizeAccessKey,
  nextBlockName,
  blockNumber
} from './domain.js';

const url = import.meta.env?.VITE_SUPABASE_URL?.trim();
const key = import.meta.env?.VITE_SUPABASE_ANON_KEY?.trim();

export const cloud = Boolean(
  url &&
  key &&
  !url.includes('SEU-PROJETO')
);

export const supabase = cloud
  ? createClient(url, key, {
      global: { fetch: (input, init) => fetch(input, {...init, cache:'no-store'}) },
      auth: {
        persistSession: true,
        autoRefreshToken: true
      }
    })
  : null;

const KEY = 'notaflow-v2-demo-v1';

const empty = () => ({
  sites: [],
  blocks: [],
  materials: [],
  invoices: [],
  invoice_materials: [],
  activity: []
});

const now = () => new Date().toISOString();

let memory = null;

const read = () => {
  if (memory) {
    return memory;
  }

  try {
    const data = JSON.parse(localStorage.getItem(KEY));

    memory = {
      ...empty(),
      ...data
    };
  } catch {
    memory = empty();
  }

  return memory;
};

const write = ({creatingBlock = false} = {}) => {
  if (!creatingBlock) reconcileDemoBlocks(memory);
  localStorage.setItem(KEY, JSON.stringify(memory));
};

function reconcileDemoBlocks(db) {
  const {close, detach} = blockMaintenance(db);
  if (!close.length && !detach.length) return false;
  const closed = new Set(close.map(b => b.id));
  const finished = new Set(detach.map(m => m.id));
  for (const m of db.materials) {
    if (!closed.has(m.block_id) && !finished.has(m.id)) continue;
    Object.assign(m, {block_id:null, position:0, updated_at:now()});
    log('materials', m.id, 'update', materialRef(m) + ' · retirado do bloco');
  }
  db.blocks = db.blocks.filter(b => !closed.has(b.id));
  for (const block of close) log('blocks', block.id, 'delete', block.name);
  return true;
}

const log = (
  entity,
  entity_id,
  action,
  summary
) => {
  const db = read();

  db.activity.unshift({
    id: id(),
    entity,
    entity_id,
    action,
    summary: String(summary || '').slice(0, 240),
    author_id: null,
    happened_at: now()
  });
};

const materialRef = row =>
  ['sap_code', 'forms_code']
    .map(keyName =>
      row?.[keyName]
        ? `${keyName === 'sap_code' ? 'SAP' : 'Forms'} ${row[keyName]}`
        : ''
    )
    .filter(Boolean)
    .join(' · ') || 'Material';

const changeDetails = (before, after) => {
  const fields = {
    status: 'status',
    quantity: 'qtd',
    unit_price: 'unitário',
    process: 'processo',
    block_id: 'bloco',
    site_id: 'site',
    sap_code: 'SAP',
    forms_code: 'Forms',
    description: 'descrição',
    requested_on: 'data',
    notes: 'observações'
  };

  return Object.entries(fields)
    .filter(
      ([keyName]) =>
        String(before?.[keyName] ?? '') !==
        String(after?.[keyName] ?? '')
    )
    .map(([keyName, label]) =>
      ['status', 'quantity', 'unit_price', 'process'].includes(keyName)
        ? `${label} ${before?.[keyName] ?? '—'} → ${after?.[keyName] ?? '—'}`
        : `${label} alterado(a)`
    )
    .join('; ');
};

const names = {
  sites: 'nf_sites',
  blocks: 'nf_blocks',
  materials: 'nf_materials',
  invoices: 'nf_invoices',
  invoice_materials: 'nf_invoice_materials',
  activity: 'nf_activity'
};

const fail = error => {
  if (error) {
    throw new Error(error.message || String(error));
  }
};

export async function fetchAll(
  table,
  client = supabase
) {
  // A tabela de vínculos possui PK composta e não possui coluna id.
  const orderColumns =
    table === 'invoice_materials'
      ? ['invoice_id', 'material_id']
      : ['id'];

  const all = [];

  let expected;
  for (;;) {
    let query = client
      .from(names[table])
      .select('*', all.length ? {} : {count:'exact'});

    for (const column of orderColumns) {
      query = query.order(column, {
        ascending: true
      });
    }

    const { data, error, count } = await query.range(all.length, all.length+749);
    fail(error);
    if (!all.length && Number.isInteger(count)) expected = count;
    const rows = data || [];
    all.push(...rows);
    if (expected === undefined ? rows.length < 750 : all.length === expected) return all;
    if (!rows.length || all.length > expected) throw new Error('Os dados mudaram durante a leitura. Atualize novamente.');
  }
}

async function fetchRecentActivity() {
  const { data, error } = await supabase
    .from('nf_activity')
    .select('*')
    .order('happened_at', {
      ascending: false
    })
    .limit(150);

  fail(error);

  return data || [];
}

export async function loadAll() {
  if (!cloud) {
    if (reconcileDemoBlocks(read())) localStorage.setItem(KEY, JSON.stringify(memory));
    const data = structuredClone(read());
    data.activity = data.activity.slice(0, 150);
    return data;
  }

  const tables = Object.keys(names);

  // Evita carregar todo o histórico em cada atualização.
  // Os registros continuam armazenados no banco.
  const responses = await Promise.all(
    tables.map(table =>
      table === 'activity'
        ? fetchRecentActivity()
        : fetchAll(table)
    )
  );

  const result = Object.fromEntries(tables.map((table, index) => [table, responses[index]]));
  const distinct = uniqueMaterials(result.materials);
  const links = indexLinks(result.invoice_materials);
  if (result.materials.length !== distinct.length || links.size !== result.invoice_materials.length)
    throw new Error('A paginação mudou durante a leitura. Atualize os dados novamente.');
  result.materials = distinct;
  return result;
}

export async function getDatabaseUsageBytes() {
  if (!cloud) {
    return null;
  }

  const { data, error } = await supabase.rpc('nf_database_usage_bytes');

  fail(error);

  const bytes = Number(data);

  if (!Number.isFinite(bytes) || bytes < 0) {
    throw new Error('Tamanho do banco inválido.');
  }

  return bytes;
}

export async function getRole(userId) {
  if (!cloud) {
    return 'admin';
  }

  const { data, error } = await supabase
    .from('nf_profiles')
    .select('role')
    .eq('user_id', userId)
    .maybeSingle();

  fail(error);

  return data?.role || 'viewer';
}

export async function saveRow(
  table,
  payload
) {
  const row = {
    ...payload
  };

  if (!cloud) {
    const db = read();

    if (
      table === 'materials' &&
      row.status === 'nota_recebida' &&
      !db.invoice_materials.some(
        link => link.material_id === row.id
      )
    ) {
      throw new Error(
        'Nota recebida só pode ser definida pelo vínculo com uma NF.'
      );
    }

    const list = db[table];

    const original = list.find(
      item => item.id === row.id
    );

    if (
      table === 'blocks' &&
      row.name !== undefined &&
      (!original || original.name !== row.name)
    ) {
      const number = blockNumber(row.name);

      if (
        number !== null &&
        db.blocks.some(
          block =>
            block.id !== row.id &&
            blockNumber(block.name) === number
        )
      ) {
        throw new Error(
          'Já existe um bloco ativo com este número. Escolha outro nome.'
        );
      }
    }

    if (table === 'materials') {
      if (
        row.block_id &&
        (!original ||
          row.block_id !== original.block_id)
      ) {
        if (!isPending({...original, ...row}) || (original && !isPending(original))) {
          throw new Error('Somente materiais pendentes sem nota podem ser agrupados.');
        }
        validateDemoDestination(db, row.block_id);
      }

      if (
        original &&
        db.invoice_materials.some(
          link => link.material_id === row.id
        ) &&
        row.status &&
        !['nota_recebida', 'concluido'].includes(
          row.status
        )
      ) {
        throw new Error(
          'Material possui nota fiscal. Desvincule a nota primeiro.'
        );
      }
    }

    if (
      table === 'materials' &&
      original &&
      db.invoice_materials.some(
        link => link.material_id === row.id
      ) &&
      [
        'sap_code',
        'forms_code',
        'description',
        'quantity',
        'unit_price',
        'site_id',
        'requested_on'
      ].some(
        keyName =>
          row[keyName] !== undefined &&
          String(row[keyName]) !==
            String(original[keyName])
      )
    ) {
      throw new Error(
        'Desvincule a nota fiscal antes de alterar os dados fiscais do material.'
      );
    }

    if (original) {
      const before = {
        ...original
      };

      Object.assign(original, row, {
        updated_at: now()
      });

      log(
        table,
        row.id,
        table === 'materials' &&
          before.status !== row.status
          ? 'status'
          : 'update',
        table === 'materials'
          ? `${materialRef(row)} · ${changeDetails(
              before,
              original
            )}`
          : row.name || row.number || ''
      );
    }

    const saved =
      original || {
        id: id(),
        created_at: now(),
        ...row
      };

    if (!original) {
      list.unshift(saved);

      log(
        table,
        saved.id,
        'insert',
        table === 'materials'
          ? materialRef(saved)
          : saved.name || saved.number || ''
      );
    }

    if (
      table === 'materials' &&
      !original &&
      row.auto_group_on_insert !== false
    ) {
      groupUnassignedDemo([saved.id]);
    }

    write({creatingBlock:table === 'blocks' && !original});

    return structuredClone(saved);
  }

  // Nunca recriar um registro que foi encerrado/excluído enquanto o editor estava aberto.
  const { id: rowId, updated_at: version, ...values } = row;
  const target = supabase.from(names[table]);
  let query = rowId ? target.update(values).eq('id', rowId) : target.insert(values);
  if (rowId && version && table === 'materials') query = query.eq('updated_at',version);
  const { data, error } = await query.select('*').single();

  fail(error);

  return data;
}

export async function deleteRow(
  table,
  rowId
) {
  if (table === 'invoices') {
    return deleteInvoice(rowId);
  }

  if (table === 'blocks') {
    return closeBlock(rowId);
  }

  if (!cloud) {
    const db = read();

    if (
      table === 'sites' &&
      db.materials.some(
        material => material.site_id === rowId
      )
    ) {
      throw new Error(
        'Site possui materiais vinculados.'
      );
    }

    if (
      table === 'materials' &&
      db.invoice_materials.some(
        link => link.material_id === rowId
      )
    ) {
      throw new Error(
        'Remova a nota fiscal antes de excluir o material.'
      );
    }

    const deleted = db[table].find(
      item => item.id === rowId
    );

    db[table] = db[table].filter(
      item => item.id !== rowId
    );

    log(
      table,
      rowId,
      'delete',
      table === 'materials'
        ? materialRef(deleted)
        : deleted?.name || deleted?.number || ''
    );

    write();
    return;
  }

  const { error } = await supabase
    .from(names[table])
    .delete()
    .eq('id', rowId);

  fail(error);
}

async function applySelection(ids, snapshot, action, status=null, blockId=null) {
  const selected = new Set(ids);
  const versions = Object.fromEntries(snapshot.filter(m=>selected.has(m.id)).map(m=>[m.id,m.updated_at]));
  const { error } = await supabase.rpc('nf_apply_selection', {
    p_material_ids: ids, p_versions: versions, p_action: action, p_status: status, p_block_id: blockId
  });
  fail(error);
}

export async function setMaterialStatus(materialIds, status, snapshot) {
  if (!materialIds.length) {
    return;
  }

  if (!cloud) {
    const db = read();

    const chosen = db.materials.filter(
      material =>
        materialIds.includes(material.id)
    );

    for (const material of chosen) {
      const linked = db.invoice_materials.some(
        link =>
          link.material_id === material.id
      );

      if (
        linked &&
        !['nota_recebida', 'concluido'].includes(
          status
        )
      ) {
        throw new Error(
          'Material possui nota fiscal. Desvincule a nota primeiro.'
        );
      }

      if (
        status === 'nota_recebida' &&
        !linked
      ) {
        throw new Error(
          'Somente vincular uma nota fiscal pode definir Nota recebida.'
        );
      }
    }

    for (const material of chosen) {
      material.status = status;
      material.updated_at = now();

      log(
        'materials',
        material.id,
        'status',
        `${materialRef(
          material
        )} · status alterado para ${status}`
      );
    }

    write();
    return;
  }

  return applySelection(materialIds, snapshot, 'status', status);
}

// IDs explícitos no cadastro.
// A varredura completa existe apenas na ação manual.
function groupUnassignedDemo(materialIds) {
  const db = read();

  let count = 0;

  const linkedIds = new Set(
    db.invoice_materials.map(
      link => link.material_id
    )
  );

  const pending = db.materials
    .filter(
      material =>
        (!materialIds ||
          materialIds.includes(material.id)) &&
        canGroupMaterial(material) &&
        !linkedIds.has(material.id)
    )
    .sort(
      (first, second) =>
        String(first.site_id || '').localeCompare(
          String(second.site_id || '')
        ) ||
        [
          'cnc',
          '3d',
          'outro',
          'indefinido'
        ].indexOf(first.process) -
          [
            'cnc',
            '3d',
            'outro',
            'indefinido'
          ].indexOf(second.process) ||
        String(
          first.created_at || ''
        ).localeCompare(
          String(second.created_at || '')
        ) ||
        String(first.id).localeCompare(
          String(second.id)
        )
    );

  for (const material of pending) {
    const site = material.site_id || null;
    const process =
      material.process || 'indefinido';

    let block = db.blocks
      .filter(blockItem => {
        const members = db.materials.filter(
          item =>
            item.block_id === blockItem.id
        );

        return (
          blockItem.auto_created &&
          (blockItem.site_id || null) === site &&
          blockItem.process === process &&
          members.length > 0 && members.length < 4 &&
          members.every(
            item =>
              item.status === material.status &&
              item.process === process &&
              (item.site_id || null) === site &&
              !item.invoice_id &&
              !linkedIds.has(item.id)
          )
        );
      })
      .sort(
        (first, second) =>
          first.position - second.position
      )[0];

    if (!block) {
      const position =
        Math.max(
          -1,
          ...db.blocks.map(
            item =>
              Number(item.position) || 0
          )
        ) + 1;

      block = {
        id: id(),
        name: nextBlockName(db.blocks),
        position,
        process,
        site_id: site,
        auto_created: true,
        created_at: now()
      };

      db.blocks.push(block);

      log(
        'blocks',
        block.id,
        'insert',
        block.name
      );
    }

    material.block_id = block.id;

    material.position =
      Math.max(
        -1,
        ...db.materials
          .filter(
            item =>
              item.block_id === block.id &&
              item.id !== material.id
          )
          .map(
            item =>
              Number(item.position) || 0
          )
      ) + 1;

    material.updated_at = now();

    log(
      'materials',
      material.id,
      'update',
      `${materialRef(
        material
      )} · bloco alterado`
    );

    count++;
  }

  return count;
}

export async function autoGroupMaterials() {
  if (!cloud) {
    const count = groupUnassignedDemo();
    write();
    return count;
  }

  const { data, error } = await supabase.rpc(
    'nf_autogroup_materials'
  );

  fail(error);

  return data;
}

function validateDemoDestination(db, blockId) {
  if (!db.blocks.some(block => block.id === blockId)) throw new Error('Bloco de destino não encontrado.');
  const members = db.materials.filter(m => m.block_id === blockId);
  if (members.length && !members.some(isPending)) throw new Error('O bloco de destino já não tem pendências.');
}

export async function closeBlock(blockId) {
  if (!blockId) {
    throw new Error(
      'ID do bloco não informado.'
    );
  }

  if (!cloud) {
    const db = read();

    const block = db.blocks.find(
      item => item.id === blockId
    );

    if (!block) {
      throw new Error(
        'Bloco não encontrado. Atualize os dados.'
      );
    }

    for (
      const material of db.materials.filter(
        item => item.block_id === blockId
      )
    ) {
      material.block_id = null;
      material.position = 0;
      material.updated_at = now();

      log(
        'materials',
        material.id,
        'update',
        `${materialRef(
          material
        )} · bloco encerrado`
      );
    }

    db.blocks = db.blocks.filter(
      item => item.id !== blockId
    );

    log(
      'blocks',
      blockId,
      'delete',
      block.name
    );

    write();
    return;
  }

  const {error} = await supabase.rpc('nf_close_block', { p_block_id: blockId });
  fail(error);
}

export async function reorderBlocks(
  blockIds
) {
  if (!cloud) {
    const db = read();

    if (
      new Set(blockIds).size !==
        db.blocks.length ||
      blockIds.length !== db.blocks.length ||
      blockIds.some(
        blockId =>
          !db.blocks.some(
            block => block.id === blockId
          )
      )
    ) {
      throw new Error(
        'A lista de blocos mudou. Atualize os dados.'
      );
    }

    blockIds.forEach(
      (blockId, position) => {
        const block = db.blocks.find(
          item => item.id === blockId
        );

        if (block.position !== position) {
          block.position = position;

          log(
            'blocks',
            blockId,
            'update',
            `${block.name} · ordem alterada`
          );
        }
      }
    );

    write();
    return;
  }

  const { error } = await supabase.rpc(
    'nf_reorder_blocks',
    {
      p_block_ids: blockIds
    }
  );

  fail(error);
}

export async function moveMaterials(materialIds, blockId, snapshot) {
  if (!materialIds.length) {
    return;
  }

  if (!cloud) {
    const db = read();

    const unique = [
      ...new Set(materialIds)
    ];

    if (
      unique.some(
        materialId =>
          !db.materials.some(
            material =>
              material.id === materialId
          )
      )
    ) {
      throw new Error(
        'Material não encontrado.'
      );
    }

    if (blockId) validateDemoDestination(db, blockId);
    if (db.materials.some(m => unique.includes(m.id) && !isPending(m))) {
      throw new Error('Mova somente materiais pendentes sem nota.');
    }

    for (
      const material of db.materials.filter(
        item =>
          unique.includes(item.id) &&
          (item.block_id || null) !==
            (blockId || null)
      )
    ) {
      material.block_id =
        blockId || null;

      material.position = blockId
        ? Math.max(
            -1,
            ...db.materials
              .filter(
                item =>
                  item.block_id === blockId &&
                  item.id !== material.id
              )
              .map(
                item =>
                  Number(item.position) || 0
              )
          ) + 1
        : 0;

      material.updated_at = now();

      log(
        'materials',
        material.id,
        'update',
        `${materialRef(
          material
        )} · bloco alterado`
      );
    }

    write();
    return;
  }

  return applySelection(materialIds, snapshot, 'move', null, blockId || null);
}

export async function saveManyMaterials(
  items
) {
  if (!items.length) {
    return;
  }

  if (!cloud) {
    const before = structuredClone(read());

    try {
      for (const item of items) {
        await saveRow(
          'materials',
          item
        );
      }
    } catch (error) {
      memory = before;
      write();
      throw error;
    }

    return;
  }

  const { error, count } = await supabase
    .from('nf_materials')
    .insert(items, {count:'exact'});
  fail(error);
  if (count !== items.length) throw new Error('Confira a quantidade importada antes de repetir o envio.');
  return count;
}

export async function saveInvoice(
  invoice,
  materialIds,
  selection
) {
  if (invoice.access_key != null && typeof invoice.access_key !== 'string') {
    throw new Error('A chave NF-e precisa ser texto.');
  }
  invoice = {...invoice, number: String(invoice.number ?? '').trim(), access_key: normalizeAccessKey(invoice.access_key)};
  if (invoice.access_key && !/^\d{44}$/.test(invoice.access_key)) {
    throw new Error('Chave NF-e inválida. Informe 44 dígitos.');
  }
  if (!cloud) {
    const db = read();

    const existing = invoice.id
      ? db.invoices.find(
          item => item.id === invoice.id
        )
      : null;

    if (invoice.id && !existing) {
      throw new Error(
        'Nota fiscal não encontrada.'
      );
    }

    if (
      !String(invoice.number || '').trim()
    ) {
      throw new Error(
        'Informe o número da nota.'
      );
    }

    if (selection && (existing?.updated_at !== selection.invoiceVersion ||
        selection.items.some(item => !db.materials.some(m => m.id===item.id &&
          m.block_id===item.block_id && m.updated_at===item.updated_at)))) {
      throw new Error('A seleção mudou. Atualize os dados e revise a nota.');
    }

    const unique =
      validateInvoiceSelection(
        materialIds,
        db.materials,
        existing?.id || null
      );

    const last =
      db.invoice_materials.filter(
        link =>
          link.invoice_id === existing?.id
      );

    for (
      const link of last.filter(
        item =>
          !unique.includes(
            item.material_id
          )
      )
    ) {
      const material =
        db.materials.find(
          item =>
            item.id === link.material_id
        );

      Object.assign(
        material,
        transitionOnUnlink({
          ...material,
          prior_status: link.prior_status
        })
      );
    }

    db.invoice_materials =
      db.invoice_materials.filter(
        link =>
          link.invoice_id !== existing?.id ||
          unique.includes(link.material_id)
      );

    const row = {
      ...invoice,
      id: existing?.id || id(),
      created_at:
        existing?.created_at || now(),
      updated_at: now()
    };

    if (existing) {
      Object.assign(existing, row);
    } else {
      db.invoices.unshift(row);
    }

    for (const materialId of unique) {
      if (
        db.invoice_materials.some(
          link =>
            link.invoice_id === row.id &&
            link.material_id === materialId
        )
      ) {
        continue;
      }

      const material = db.materials.find(
        item => item.id === materialId
      );

      const oldStatus =
        material.status;

      Object.assign(
        material,
        transitionOnLink(material),
        {
          invoice_id: row.id
        }
      );

      db.invoice_materials.push({
        invoice_id: row.id,
        material_id: materialId,
        prior_status: oldStatus,
        added_at: now()
      });
    }

    log(
      'invoices',
      row.id,
      existing ? 'update' : 'insert',
      row.number
    );

    write();

    return row.id;
  }

  const { data, error } =
    await supabase.rpc(
      selection ? 'nf_save_invoice_checked' : 'nf_save_invoice',
      {
        p_id: invoice.id || null,
        p_number: invoice.number,
        p_access_key:
          invoice.access_key || '',
        p_issued_on:
          invoice.issued_on || today(),
        p_notes: invoice.notes || '',
        p_material_ids: materialIds,
        ...(selection && {
          p_invoice_version: selection.invoiceVersion || null,
          p_versions: Object.fromEntries(selection.items.map(m => [m.id,m.updated_at]))
        })
      }
    );

  fail(error);

  return data;
}

export async function deleteInvoice(
  invoiceId
) {
  if (!cloud) {
    const db = read();

    const links =
      db.invoice_materials.filter(
        link =>
          link.invoice_id === invoiceId
      );

    for (const link of links) {
      const material =
        db.materials.find(
          item =>
            item.id === link.material_id
        );

      if (material) {
        Object.assign(
          material,
          transitionOnUnlink({
            ...material,
            prior_status:
              link.prior_status
          })
        );
      }
    }

    db.invoice_materials =
      db.invoice_materials.filter(
        link =>
          link.invoice_id !== invoiceId
      );

    db.invoices =
      db.invoices.filter(
        invoice =>
          invoice.id !== invoiceId
      );

    log(
      'invoices',
      invoiceId,
      'delete',
      ''
    );

    write();
    return;
  }

  const { error } = await supabase
    .from('nf_invoices')
    .delete()
    .eq('id', invoiceId);

  fail(error);
}

function indexLinks(links) {
  const byMaterial = new Map();
  for (const link of links) {
    const previous = byMaterial.get(link.material_id);
    if (previous && previous.invoice_id !== link.invoice_id) {
      throw new Error('Vínculos fiscais conflitantes. Atualize e confira o diagnóstico antes de editar.');
    }
    byMaterial.set(link.material_id, link);
  }
  return byMaterial;
}

export function mergeView(raw) {
  const sites = new Map(raw.sites.map(s => [s.id,s]));
  const invoices = new Map(raw.invoices.map(n => [n.id,{...n,material_ids:[],items:[]}]));
  const links = indexLinks(raw.invoice_materials);
  const materials = uniqueMaterials(raw.materials).map(m => {
    const invoiceId = links.get(m.id)?.invoice_id || null;
    const nf = invoices.get(invoiceId);
    const item = {
      ...m, block_id: !invoiceId && isPending(m) ? m.block_id : null,
      invoice_id: invoiceId, invoice_number: nf?.number || '',
      invoice_issued_on: nf?.issued_on || '', site_name: sites.get(m.site_id)?.name || ''
    };
    if (nf) {
      nf.material_ids.push(m.id);
      nf.items.push(item);
    }
    return item;
  });
  const entries = indexBlocks(raw.blocks,materials);
  const labels = new Map(entries.map(({block})=>[block.id,block.visual ? block.label : '']));
  for (const item of materials) item.block_name = labels.get(item.block_id) || '';
  return {...raw, materials, invoices:[...invoices.values()], invoice_materials:[...links.values()], entries};
}
