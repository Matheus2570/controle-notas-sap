// Windows, Node 22. Este utilitário só exporta ou lê arquivos locais.
import { spawnSync } from 'node:child_process'
import { randomBytes, X509Certificate } from 'node:crypto'
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { fileURLToPath } from 'node:url'
import { check, inspect } from './validar-backup.mjs'

const script = fileURLToPath(import.meta.url)
const root = dirname(dirname(script))
const base = join(process.env.LOCALAPPDATA || '', 'NotaFlow')
const backups = join(base, 'Backups')
const tools = join(base, 'Ferramentas')
const bin = join(tools, 'postgresql-17.12', 'bin')
const ca = join(tools, 'prod-ca-2021.crt')
const restore = join(bin, 'pg_restore.exe')
const manifest = 'manifesto-backup.json'
const folderName = /^\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d-\d{3}Z-[a-f0-9]{8}$/

// Nunca herdar URLs, tokens, PGPASSWORD, serviços libpq ou perfis do cliente.
const env = Object.fromEntries(Object.entries(process.env)
  .filter(([key]) => /^(SystemRoot|windir|TEMP|TMP|USERPROFILE|APPDATA|LOCALAPPDATA|ComSpec|SystemDrive)$/i.test(key)))
const local = { env, cwd: bin, windowsHide: true }

function project() {
  const text = readFileSync(join(root, '.env.local'), 'utf8')
  const ref = /^\s*VITE_SUPABASE_URL\s*=\s*['"]?https:\/\/([a-z0-9]{20})\.supabase\.co\/?['"]?\s*$/m.exec(text)?.[1]
  check(ref, 'Confira VITE_SUPABASE_URL no .env.local. Use o projeto existente.')
  return ref
}

export function connection(host, ref) {
  const direct = host === 'db.' + ref + '.supabase.co'
  check(direct || /^[a-z0-9]+-[a-z0-9-]+\.pooler\.supabase\.com$/.test(host),
    'Host inválido. Use apenas o nome do servidor indicado em Connect, sem porta, URL ou senha.')
  const user = direct ? 'postgres' : 'postgres.' + ref
  return ['--host=' + host, '--port=5432', '--username=' + user, '--password']
}

function checkOutsideGit(folder) {
  check(resolve(folder).toLowerCase() === realpathSync.native(folder).toLowerCase(),
    'O destino precisa ser uma pasta local sem redirecionamento.')
  for (let dir = folder; ; dir = dirname(dir)) {
    check(!existsSync(join(dir, '.git')), 'O destino está em uma pasta do Git.')
    if (dirname(dir) === dir) break
  }
}

function prepareFolder() {
  checkOutsideGit(base)
  // Cria a pasta já com uma ACL privada. Não muda permissões de pastas preexistentes.
  const command = [
    "$ErrorActionPreference='Stop'",
    '$sid=[Security.Principal.WindowsIdentity]::GetCurrent().User',
    '$dir=$env:NF_DEST',
    'if (!(Test-Path -LiteralPath $dir)) {',
    '$acl=[Security.AccessControl.DirectorySecurity]::new()',
    '$acl.SetAccessRuleProtection($true,$false)',
    "$acl.AddAccessRule([Security.AccessControl.FileSystemAccessRule]::new($sid,'FullControl','ContainerInherit,ObjectInherit','None','Allow'))",
    '[void][IO.Directory]::CreateDirectory($dir,$acl)',
    '}',
    '$item=Get-Item -LiteralPath $dir -Force',
    'if (!$item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {exit 2}',
    '$acl=Get-Acl -LiteralPath $dir',
    '$rules=$acl.GetAccessRules($true,$true,[Security.Principal.SecurityIdentifier])',
    'if (!$acl.AreAccessRulesProtected -or $rules.Count -ne 1 -or $rules[0].IdentityReference.Value -ne $sid.Value -or [int]$rules[0].InheritanceFlags -ne 3 -or $rules[0].AccessControlType -ne "Allow") {exit 3}',
  ].join('\n')
  const ps = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
  const acl = spawnSync(ps, ['-NonInteractive', '-NoProfile', '-Command', command],
    { ...local, env: { ...env, NF_DEST: backups } })
  check(acl.status === 0, 'Não foi possível confirmar a pasta privada do Windows. Confira o acesso e as permissões NTFS.')
  checkOutsideGit(backups)
}

function prepare() {
  const ref = project()
  const cert = new X509Certificate(readFileSync(ca))
  check(cert.fingerprint256.replaceAll(':', '') === '807025AD50D4ED219D2C9C7D299C004F824EB00CF7F65AFEF607D07B72E6CAFA'
    && Date.parse(cert.validFrom) <= Date.now() && Date.now() < Date.parse(cert.validTo),
  'Confira o certificado raiz em Database Settings no Supabase.')
  for (const program of ['pg_dump', 'pg_dumpall', 'pg_restore']) {
    const result = spawnSync(join(bin, program + '.exe'), ['--version'], { ...local, encoding: 'utf8' })
    check(result.status === 0 && result.stdout.includes('17.12'), 'Confira a instalação local de ' + program + '.')
  }
  prepareFolder()
  console.log('Clientes PostgreSQL 17.12, certificado e pasta privada conferidos.')
  return ref
}

function verifyFolder(name) {
  check(existsSync(backups), 'Ainda não existe uma pasta de backups.')
  checkOutsideGit(backups)
  const latest = name || readdirSync(backups).filter(entry => folderName.test(entry)).sort().at(-1)
  check(latest && folderName.test(latest), 'Nenhuma exportação encontrada com esse nome.')
  const dir = join(backups, latest)
  checkOutsideGit(dir)
  check(existsSync(join(dir, manifest)), 'Exportação sem manifesto. Trate a pasta como incompleta.')
  for (const file of ['notaflow.dump', 'papeis.sql', manifest]) {
    check(lstatSync(join(dir, file)).isFile(), 'Arquivo ausente ou redirecionado.')
  }
  return dir
}

async function verify(name) {
  const dir = verifyFolder(name)
  const previous = JSON.parse(readFileSync(join(dir, manifest), 'utf8'))
  check(previous?.formato === 1 && previous.arquivos && previous.totais, 'Manifesto inválido.')
  const result = await inspect(dir, restore, local, previous)
  console.log('BACKUP VERIFICADO LOCALMENTE')
  console.log('Pasta', dir)
  console.table(result.totais.linhas)
  console.log('Notas com chave preenchida', result.totais.notasComChave)
  console.log('Índice, leitura completa, contagens e SHA-256 dos dois arquivos conferidos.')
}

async function exportBackup() {
  check(process.stdin.isTTY && process.stderr.isTTY && process.stdout.isTTY,
    'Abra um terminal interativo privado do PowerShell no VS Code. Não redirecione entrada ou saída.')
  const ref = prepare()
  console.log('Confirme o projeto no painel do Supabase. Referência', ref)
  console.log('Em Connect, selecione Session pooler, porta 5432. Copie somente Host.')
  const reader = createInterface({ input: process.stdin, output: process.stdout })
  let host
  try {
    host = (await reader.question('Host do banco, sem URL nem senha > ')).trim().toLowerCase()
  } finally {
    reader.close()
  }
  const args = connection(host, ref)
  const started = new Date().toISOString()
  const folder = join(backups, started.replaceAll(/[:.]/g, '-') + '-' + randomBytes(4).toString('hex'))
  mkdirSync(folder)
  checkOutsideGit(folder)
  const client = {
    cwd: folder, stdio: ['inherit', 'ignore', 'inherit'],
    env: {
      ...env, PGSSLMODE: 'verify-full', PGSSLROOTCERT: ca, PGGSSENCMODE: 'disable',
      PGCONNECT_TIMEOUT: '15', PGOPTIONS: '-c default_transaction_read_only=on',
      PGCLIENTENCODING: 'UTF8', PGPASSFILE: join(folder, 'sem-pgpass'),
    },
  }
  // -W solicita a senha diretamente no console pelo próprio cliente PostgreSQL.
  console.log('1/2 — Digite a senha do banco no pedido Password/Senha. A digitação fica oculta.')
  const data = spawnSync(join(bin, 'pg_dump.exe'), [
    ...args, '--dbname=postgres', '--format=custom', '--file=notaflow.dump',
    '--schema=public', '--schema=auth', '--schema=storage', '--schema=supabase_migrations',
    '--no-publications', '--no-subscriptions', '--lock-wait-timeout=15s',
  ], client)
  check(data.status === 0, 'Falha no pg_dump. A pasta é incompleta. Não avance para migrações.')
  console.log('2/2 — Repita a senha do banco para exportar as definições dos papéis.')
  const roles = spawnSync(join(bin, 'pg_dumpall.exe'), [
    ...args, '--database=postgres', '--roles-only', '--no-role-passwords', '--file=papeis.sql',
  ], client)
  check(roles.status === 0, 'Falha na exportação dos papéis. A pasta é incompleta.')
  console.log('Lendo o arquivo inteiro, conferindo objetos e calculando hashes localmente…')
  const result = await inspect(folder, restore, local)
  const record = { formato: 1, inicioUTC: started, verificadoUTC: new Date().toISOString(), ...result }
  writeFileSync(join(folder, manifest), JSON.stringify(record, null, 2) + '\n', { flag: 'wx', flush: true })
  await verify(basename(folder))
}

async function main(args) {
  check(process.platform === 'win32' && process.env.LOCALAPPDATA, 'Este roteiro requer Windows com LOCALAPPDATA.')
  if (args.length === 0) return exportBackup()
  if (args.length === 1 && args[0] === '--preparar') {
    prepare()
    console.log('Preparação local concluída. Nenhuma conexão ou exportação realizada.')
    return
  }
  if (args[0] === '--verificar' && args.length <= 2) return verify(args[1])
  throw new Error('Use o comando sem argumentos, --preparar ou --verificar [nome-da-pasta].')
}

if (process.argv[1] && resolve(process.argv[1]).toLowerCase() === script.toLowerCase()) {
  main(process.argv.slice(2)).catch(error => {
    console.error('BACKUP NÃO CONFIRMADO')
    console.error(error.code ? 'Falha local ' + error.code + '. Confira arquivos, permissões e espaço livre.' : error.message)
    process.exitCode = 1
  })
}
