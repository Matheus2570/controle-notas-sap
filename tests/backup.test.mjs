import test from 'node:test'
import assert from 'node:assert/strict'
import { connection } from '../scripts/backup-notaflow.mjs'
import { checkInventory, checkRoles, countRows } from '../scripts/validar-backup.mjs'

const fields = {
  'public.nf_profiles': 'user_id role',
  'public.nf_sites': 'id name',
  'public.nf_blocks': 'id position site_id name',
  'public.nf_materials': 'id site_id block_id unit_price quantity status',
  'public.nf_invoices': 'id number issued_on access_key',
  'public.nf_invoice_materials': 'invoice_id material_id prior_status',
  'public.nf_activity': 'id entity entity_id action summary happened_at',
  'auth.users': 'id encrypted_password',
  'auth.identities': 'id user_id',
}
const lines = Object.entries(fields).flatMap(([name, columns]) => [
  'COPY ' + name + ' (' + columns.replaceAll(' ', ', ') + ') FROM stdin;',
  ...{
    'public.nf_invoices': ['3\t42\t2026-01-01\t' + '1'.repeat(44), '2\t41\t2026-01-01\t'],
    'public.nf_materials': ['1\t1\t4\t25.10\t2.000\tsolicitado'],
    'public.nf_sites': ['1\tLoja\\nLinha\\tB'],
    'auth.users': ['4\t\\N'],
  }[name] || [],
  '\\.',
])

test('aceita somente host do Supabase na porta de sessão, sem strings de conexão', () => {
  const ref = 'a'.repeat(20)
  const pooler = 'aws-0-sa-east-1.pooler.supabase.com'
  assert.deepEqual(connection(pooler, ref), [
    '--host=' + pooler, '--port=5432', '--username=postgres.' + ref, '--password',
  ])
  assert.ok(connection('db.' + ref + '.supabase.co', ref).includes('--username=postgres'))
  for (const host of ['db.outro.supabase.co', pooler + '.example.org', pooler + ':6543', 'postgres://user@' + pooler]) {
    assert.throws(() => connection(host, ref), /Host inválido/)
  }
})

test('valida COPY com ordem variável, campos escapados, chaves opcionais e tabelas vazias', async () => {
  const totals = await countRows(lines)
  assert.equal(totals.linhas['public.nf_invoices'], 2)
  assert.equal(totals.notasComChave, 1)
  assert.equal(totals.linhas['public.nf_sites'], 1)
  assert.equal(totals.linhas['public.nf_activity'], 0)
  assert.equal(Object.keys(totals.linhas).length, 9)
  assert.ok(!JSON.stringify(totals).includes('1'.repeat(44)))
})

test('rejeita dados cortados, chaves omitidas e seções ausentes ou repetidas', async () => {
  await assert.rejects(countRows(lines.slice(0, -1)), /interrompida/)
  await assert.rejects(countRows(lines.slice(0, -2)), /auth.identities/)
  await assert.rejects(countRows([...lines, ...lines]), /repetida/)
  await assert.rejects(countRows(lines.map(line => line.replace('access_key', 'outra'))), /access_key/)
  await assert.rejects(countRows(lines.filter(line => !line.endsWith('solicitado'))), /vazia/)
  await assert.rejects(countRows(lines.map(line => line.endsWith('solicitado') ? '1' : line)), /incompleta/)
})

test('rejeita inventário insuficiente e arquivo de papéis incompleto ou com senha', () => {
  assert.throws(() => checkInventory('1; 1259 1 TABLE public nf_sites postgres'), /TABLE DATA/)
  const roles = 'CREATE ROLE authenticated;\r\n-- PostgreSQL database cluster dump complete\r\n--'
  checkRoles(roles)
  assert.throws(() => checkRoles('CREATE ROLE authenticated;'), /incompleto/)
  assert.throws(() => checkRoles(roles + "\nALTER ROLE authenticated PASSWORD 'x';"), /senhas/)
})
