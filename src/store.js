import { createClient } from '@supabase/supabase-js';

import {
  id,
  today,
  transitionOnLink,
  transitionOnUnlink,
  validateInvoiceSelection,
  canGroupMaterial,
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

const write = () => {
  localStorage.setItem(KEY, JSON.stringify(memory));
};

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

  for (let page = 0; ; page++) {
    let query = client
      .from(names[table])
      .select('*');

    for (const column of orderColumns) {
      query = query.order(column, {
        ascending: true
      });
    }

    const { data, error } = await query.range(
      page * 750,
      (page + 1) * 750 - 1
    );

    fail(error);

    all.push(...(data || []));

    if ((data || []).length < 750) {
      return all;
    }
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

  return Object.fromEntries(
    tables.map((table, index) => [
      table,
      responses[index]
    ])
  );
}

export async function getDatabaseUsageBytes() {
  if (!cloud) {
    return null;
  }

  const { data, error } = await supabase.rpc(
    'nf_database_usage_bytes'
  );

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
        validateDemoDestination(
          db,
          original ? [original.id] : [],
          row.block_id,
          original ? 0 : 1
        );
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

    write();

    return structuredClone(saved);
  }

  // Compatibilidade com bancos que ainda não possuem a coluna
  // auto_group_on_insert no Supabase.
  const cloudRow = {
    ...row
  };

  delete cloudRow.auto_group_on_insert;

  const { data, error } = await supabase
    .from(names[table])
    .upsert(cloudRow)
    .select('*')
    .single();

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

export async function setMaterialStatus(
  materialIds,
  status
) {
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

  const { error } = await supabase
    .from('nf_materials')
    .update({
      status
    })
    .in('id', materialIds);

  fail(error);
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
          members.length < 4 &&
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

function validateDemoDestination(
  db,
  materialIds,
  blockId,
  additional = 0
) {
  if (
    !db.blocks.some(
      block => block.id === blockId
    )
  ) {
    throw new Error(
      'Bloco de destino não encontrado.'
    );
  }

  const total =
    db.materials.filter(
      material =>
        material.block_id === blockId &&
        !materialIds.includes(material.id)
    ).length +
    materialIds.length +
    additional;

  if (total > 4) {
    throw new Error(
      'O bloco aceita no máximo 4 materiais.'
    );
  }
}

/*
 * Encerramento de bloco sem RPC.
 *
 * Esta implementação não depende da função:
 * public.nf_close_block(p_block_id)
 *
 * Primeiro desvincula os materiais do bloco e depois exclui
 * somente o registro do bloco.
 */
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

  /*
   * Busca o bloco antes de fazer qualquer alteração.
   * Também confirma que o usuário consegue visualizar o registro.
   */
  const {
    data: block,
    error: blockError
  } = await supabase
    .from('nf_blocks')
    .select('id, name')
    .eq('id', blockId)
    .maybeSingle();

  fail(blockError);

  if (!block) {
    throw new Error(
      'Bloco não encontrado. Atualize os dados.'
    );
  }

  /*
   * Busca os materiais originais para permitir uma tentativa
   * de restauração caso a exclusão do bloco seja bloqueada.
   */
  const {
    data: originalMaterials,
    error: originalMaterialsError
  } = await supabase
    .from('nf_materials')
    .select('id, position')
    .eq('block_id', blockId);

  fail(originalMaterialsError);

  /*
   * Retira os materiais do bloco sem excluir materiais,
   * notas fiscais ou vínculos.
   */
  const {
    data: detachedMaterials,
    error: materialsError
  } = await supabase
    .from('nf_materials')
    .update({
      block_id: null,
      position: 0,
      updated_at: now()
    })
    .eq('block_id', blockId)
    .select('id');

  fail(materialsError);

  /*
   * Verifica se todos os materiais localizados foram realmente
   * atualizados. Isso ajuda a detectar bloqueio do RLS.
   */
  if (
    (originalMaterials || []).length !==
    (detachedMaterials || []).length
  ) {
    throw new Error(
      'Não foi possível retirar todos os materiais do bloco. Verifique as permissões do Supabase.'
    );
  }

  /*
   * Exclui apenas o agrupamento.
   */
  const {
    data: deletedBlocks,
    error: deleteError
  } = await supabase
    .from('nf_blocks')
    .delete()
    .eq('id', blockId)
    .select('id');

  if (deleteError) {
    /*
     * A exclusão falhou depois que os materiais foram
     * desvinculados. Tenta restaurar os materiais.
     */
    const rollbackErrors = [];

    for (const material of originalMaterials || []) {
      const { error: rollbackError } =
        await supabase
          .from('nf_materials')
          .update({
            block_id: blockId,
            position:
              Number(material.position) || 0,
            updated_at: now()
          })
          .eq('id', material.id);

      if (rollbackError) {
        rollbackErrors.push(
          rollbackError.message ||
            String(rollbackError)
        );
      }
    }

    if (rollbackErrors.length) {
      throw new Error(
        'O bloco não foi excluído e alguns materiais não puderam ser restaurados. Atualize os dados e verifique as permissões do Supabase.'
      );
    }

    throw new Error(
      deleteError.message ||
        'O bloco não foi excluído.'
    );
  }

  /*
   * O Supabase pode retornar sucesso com nenhuma linha quando
   * uma política RLS impede silenciosamente a exclusão.
   */
  if (!deletedBlocks?.length) {
    const rollbackErrors = [];

    for (const material of originalMaterials || []) {
      const { error: rollbackError } =
        await supabase
          .from('nf_materials')
          .update({
            block_id: blockId,
            position:
              Number(material.position) || 0,
            updated_at: now()
          })
          .eq('id', material.id);

      if (rollbackError) {
        rollbackErrors.push(
          rollbackError.message ||
            String(rollbackError)
        );
      }
    }

    if (rollbackErrors.length) {
      throw new Error(
        'O bloco não foi excluído e alguns materiais não puderam ser restaurados. Atualize os dados e verifique as permissões do Supabase.'
      );
    }

    throw new Error(
      'O bloco não foi excluído. Os materiais foram restaurados. Verifique a permissão de administrador.'
    );
  }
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

export async function moveMaterials(
  materialIds,
  blockId
) {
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

    if (blockId) {
      validateDemoDestination(
        db,
        unique,
        blockId
      );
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

  const { error } = await supabase.rpc(
    'nf_move_materials',
    {
      p_material_ids: materialIds,
      p_block_id: blockId || null
    }
  );

  fail(error);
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

  // O banco publicado ainda não possui auto_group_on_insert.
  // Remove somente esse campo e preserva block_id e os demais dados.
  const cloudItems = items.map(item => {
    const cloudItem = {
      ...item
    };

    delete cloudItem.auto_group_on_insert;

    return cloudItem;
  });

  const { data, error } = await supabase
    .from('nf_materials')
    .insert(cloudItems)
    .select('id');

  fail(error);

  if ((data || []).length !== cloudItems.length) {
    throw new Error(
      `Importação incompleta: ${(data || []).length} de ${cloudItems.length} material(is) foram inseridos.`
    );
  }

  return data;
}

export async function saveInvoice(
  invoice,
  materialIds
) {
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

    if (
      invoice.access_key &&
      !/^\d{44}$/.test(
        invoice.access_key
      )
    ) {
      throw new Error(
        'Chave NF-e inválida: digite 44 números.'
      );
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
      'nf_save_invoice',
      {
        p_id: invoice.id || null,
        p_number: invoice.number,
        p_access_key:
          invoice.access_key || '',
        p_issued_on:
          invoice.issued_on || today(),
        p_notes: invoice.notes || '',
        p_material_ids: materialIds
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

export function mergeView(raw) {
  const siteMap = new Map(
    raw.sites.map(site => [
      site.id,
      site
    ])
  );

  const blockMap = new Map(
    raw.blocks.map(block => [
      block.id,
      block
    ])
  );

  const invoiceMap = new Map(
    raw.invoices.map(invoice => [
      invoice.id,
      invoice
    ])
  );

  const linkMap = new Map(
    raw.invoice_materials.map(link => [
      link.material_id,
      link
    ])
  );

  const materials = raw.materials.map(
    material => {
      const link = linkMap.get(
        material.id
      );

      const invoice =
        link &&
        invoiceMap.get(
          link.invoice_id
        );

      return {
        ...material,
        invoice_id:
          link?.invoice_id || null,
        invoice_number:
          invoice?.number || '',
        invoice_issued_on:
          invoice?.issued_on || '',
        site_name:
          siteMap.get(
            material.site_id
          )?.name || '',
        block_name:
          blockMap.get(
            material.block_id
          )?.name || ''
      };
    }
  );

  const invoices = raw.invoices.map(
    invoice => ({
      ...invoice,
      material_ids:
        raw.invoice_materials
          .filter(
            link =>
              link.invoice_id ===
              invoice.id
          )
          .map(
            link =>
              link.material_id
          )
    })
  );

  return {
    ...raw,
    materials,
    invoices
  };
}
