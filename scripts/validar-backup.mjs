import { createHash } from 'node:crypto'
import { createReadStream, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { isDeepStrictEqual } from 'node:util'

// O diagnóstico do banco anterior à evolução operacional define o mínimo aceitável.
const columns = {
  'public.nf_sites': 'id name',
  'public.nf_profiles': 'user_id role',
  'public.nf_blocks': 'id name position site_id',
  'public.nf_materials': 'id block_id site_id quantity unit_price status',
  'public.nf_invoices': 'id number access_key issued_on',
  'public.nf_invoice_materials': 'invoice_id material_id prior_status',
  'public.nf_activity': 'id entity entity_id action summary happened_at',
  'auth.users': 'id encrypted_password',
  'auth.identities': 'id user_id',
}
const triggers = {
  'auth users': 'nf_profile_signup',
  'public nf_blocks': 'nf_audit_blocks',
  'public nf_invoice_materials': 'nf_link_status_delete nf_link_status_insert nf_link_validate',
  'public nf_invoices': 'nf_audit_invoices nf_invoice_stamp',
  'public nf_materials': 'nf_audit_materials nf_autogroup_after_insert nf_guard_block_capacity_trigger nf_guard_material_status nf_material_stamp',
}
const routines = [
  'nf_create_profile', 'nf_is_admin', 'nf_stamp', 'nf_audit', 'nf_save_invoice',
  'nf_before_invoice_link', 'nf_after_invoice_link', 'nf_guard_linked_status',
  'nf_guard_block_capacity', 'nf_move_materials', 'nf_autogroup_materials', 'nf_autogroup_on_insert',
]

export function check(ok, reason) {
  if (!ok) throw new Error(reason)
}

export function checkInventory(list) {
  const entries = list.split(/\r?\n/).filter(line => /^\d+;/.test(line))
    .map(line => line.replace(/^\d+;\s+\d+\s+\d+\s+/, ''))
  function need(prefix, min = 1) {
    check(entries.filter(entry => entry.startsWith(prefix)).length >= min, 'Objeto ausente no índice do backup — ' + prefix.trim())
  }
  for (const key of Object.keys(columns)) {
    const [schema, name] = key.split('.')
    const table = schema + ' ' + name + ' '
    need('TABLE ' + table)
    need('TABLE DATA ' + table)
    if (schema !== 'public') continue
    need('CONSTRAINT ' + table)
    need('ROW SECURITY ' + table)
    const policies = name === 'nf_profiles' ? ['self_read'] : name === 'nf_activity' ? ['read'] : ['read', 'write']
    for (const policy of policies) need('POLICY ' + table + name + '_' + policy + ' ')
  }
  for (const [table, names] of Object.entries(triggers)) {
    for (const name of names.split(' ')) need('TRIGGER ' + table + ' ' + name + ' ')
  }
  for (const name of routines) need('FUNCTION public ' + name + '(')
  need('SEQUENCE SET public nf_activity_id_seq ')
  need('FK CONSTRAINT public nf_invoice_materials ', 2)
  need('FK CONSTRAINT public nf_materials ')
  need('FK CONSTRAINT public nf_profiles ')
}

// O pg_dump padrão usa COPY em modo texto. Até que apareça a linha "\.",
// até mesmo campos com quebras de linha ou tabulações vêm escapados.
export async function countRows(lines) {
  let table, fields
  const result = { linhas: {}, notasComChave: 0 }
  for await (const line of lines) {
    if (!table) {
      const copy = /^COPY ([\w."]+) \((.+)\) FROM stdin;$/.exec(line)
      if (!copy) continue
      table = copy[1].replaceAll('"', '')
      if (!Object.hasOwn(columns, table)) continue
      check(!Object.hasOwn(result.linhas, table), 'Seção COPY repetida em ' + table)
      fields = copy[2].replaceAll('"', '').split(/,\s*/)
      for (const field of columns[table].split(' ')) {
        check(fields.includes(field), 'Coluna obrigatória ausente — ' + table + '.' + field)
      }
      result.linhas[table] = 0
    } else if (line === '\\.') {
      table = null
    } else if (Object.hasOwn(columns, table)) {
      const row = line.split('\t')
      check(row.length === fields.length, 'Linha incompleta em ' + table)
      result.linhas[table]++
      if (table === 'public.nf_invoices') {
        const key = row[fields.indexOf('access_key')]
        if (key !== '' && key !== '\\N') result.notasComChave++
      }
    }
  }
  check(!table, 'Seção COPY interrompida.')
  for (const name of Object.keys(columns)) check(Object.hasOwn(result.linhas, name), 'Dados ausentes — ' + name)
  check(result.linhas['public.nf_materials'] > 0 && result.linhas['auth.users'] > 0,
    'Exportação inesperadamente vazia. Confira o projeto e as permissões.')
  return result
}

export function checkRoles(sql) {
  check(/^CREATE ROLE /m.test(sql) && /^-- PostgreSQL database cluster dump complete\s*$/m.test(sql),
    'O arquivo de papéis está ausente ou incompleto.')
  check(!/\bPASSWORD\s+(?:'|E')/i.test(sql), 'O arquivo de papéis contém senhas e exige revisão.')
}

export async function fingerprint(file) {
  const hash = createHash('sha256')
  let bytes = 0
  for await (const chunk of createReadStream(file)) {
    hash.update(chunk)
    bytes += chunk.length
  }
  check(bytes > 0, 'Arquivo vazio.')
  return { bytes, sha256: hash.digest('hex') }
}

export async function inspect(folder, pgRestore, options, previous) {
  const dump = join(folder, 'notaflow.dump')
  const roles = join(folder, 'papeis.sql')
  const arquivos = { 'notaflow.dump': await fingerprint(dump), 'papeis.sql': await fingerprint(roles) }
  if (previous) check(isDeepStrictEqual(arquivos, previous.arquivos), 'Tamanho ou SHA-256 divergente. Preserve os arquivos e investigue.')
  checkRoles(readFileSync(roles, 'utf8'))
  const list = spawnSync(pgRestore, ['--list', dump], { ...options, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 })
  check(list.status === 0, 'O pg_restore não conseguiu ler o índice.')
  checkInventory(list.stdout)

  // Sem --dbname. Todo o SQL é lido em memória, linha a linha, sem execução nem logs.
  const child = spawn(pgRestore, ['--file=-', dump], { ...options, stdio: ['ignore', 'pipe', 'ignore'] })
  const exit = once(child, 'close')
  const input = createInterface({ input: child.stdout, crlfDelay: Infinity })
  let totals
  try {
    totals = await countRows(input)
  } finally {
    input.close()
    if (!child.stdout.readableEnded) child.kill()
    const [code] = await exit
    if (totals) check(code === 0, 'Falha na descompactação do arquivo.')
  }
  if (previous) check(isDeepStrictEqual(totals, previous.totais), 'As contagens diferem do manifesto.')
  return { arquivos, totais: totals }
}
