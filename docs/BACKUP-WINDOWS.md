# NotaFlow | Backup manual antes das migrações

Este procedimento atende ao banco existente, na versão do diagnóstico anterior à evolução operacional. Só há leitura e exportação do banco. Nenhum passo executa uma restauração, publica código ou altera senha, usuários, tabelas ou políticas.

## No computador já preparado

1. Abra a pasta `controle-notas-sap` no VS Code. Abra um terminal PowerShell privado, sem compartilhamento de tela, gravação de sessão ou redirecionamento para arquivo. Use o usuário habitual do Windows.
2. No [painel do projeto existente](https://supabase.com/dashboard), abra **Connect → Session pooler** e exiba os parâmetros. Confira a porta **5432**. Copie somente **Host**, por exemplo `aws-0-sa-east-1.pooler.supabase.com`. Use o valor do seu painel. A [documentação de conexão](https://supabase.com/docs/guides/database/connecting-to-postgres) também permite conexão direta pelo host `db.<referência>.supabase.co` quando a rede a suporta. Evite o modo Transaction e a porta 6543.
3. No terminal, execute o comando abaixo. A preparação local e a validação da pasta já fazem parte dele.

   ```powershell
   node .\scripts\backup-notaflow.mjs
   ```

4. Compare a referência exibida com a do projeto aberto no painel. Ela vem exclusivamente do endereço público `VITE_SUPABASE_URL` no `.env.local`. Se houver diferença, interrompa com **Ctrl+C**. Se coincidir, insira somente o host e pressione Enter. Nunca cole a URI completa.
5. Aguarde o pedido **Password** ou **Senha** do PostgreSQL. Digite a senha do banco de dados e pressione Enter, mesmo sem aparecerem asteriscos. Haverá um segundo pedido para os papéis. Use a mesma senha. Guarde-a apenas em um gerenciador de senhas. Mantenha chaves de API e credenciais de login do painel fora do procedimento. Se desconhecer a senha do banco, interrompa aqui sem redefini-la.
6. Aguarde **BACKUP VERIFICADO LOCALMENTE** e o resultado das contagens. Confira se materiais, notas, vínculos, blocos, histórico, usuários e notas com chave preenchida têm totais plausíveis. Acompanhe qualquer divergência antes de considerar a cópia utilizável. O sistema pode receber novas operações após o início da cópia.
7. Pare nesta etapa. O resultado não autoriza nenhuma migração.

## Onde ficam os arquivos

Cada execução cria uma subpasta exclusiva em `%LOCALAPPDATA%\NotaFlow\Backups` com data e hora UTC e um identificador aleatório. Para localizar a pasta pelo PowerShell, use `Join-Path $env:LOCALAPPDATA 'NotaFlow\Backups'`. A pasta está fora do repositório, com acesso NTFS restrito ao usuário do Windows. O script não sobrescreve cópias anteriores.

| Arquivo | Conteúdo |
| --- | --- |
| `notaflow.dump` | Arquivo PostgreSQL em formato custom, com estrutura, dados, relacionamentos, índices, sequências, funções, gatilhos, permissões e políticas dos esquemas selecionados. |
| `papeis.sql` | Definições e associações de papéis, em uma segunda leitura com [pg_dumpall](https://www.postgresql.org/docs/17/app-pg-dumpall.html) e `--no-role-passwords`. Guarde para análise. Não execute este arquivo em um Supabase gerenciado. |
| `manifesto-backup.json` | Data, tamanhos, resumos SHA-256 de ambos os arquivos e contagens agregadas. É gerado após a primeira leitura integral. |

**Proteja a pasta inteira, inclusive tentativas incompletas.** Ela pode conter chaves fiscais, dados pessoais, hashes de senhas e tokens do Auth. A compactação do arquivo não fornece criptografia. Prefira um disco com BitLocker e guarde uma segunda cópia em mídia criptografada sob sua guarda. Mantenha os arquivos fora do Git, da Vercel, de pastas compartilhadas e do material de integração. Não envie arquivos, capturas ou dados de conexão em conversas. O manifesto detecta alterações acidentais quando preservado com a cópia. Ele não é uma assinatura digital.

## Como conferir de novo, sem acessar o Supabase

Na raiz do projeto, execute o comando abaixo. Ele usa a tentativa mais recente mesmo quando ela está incompleta. Para uma tentativa anterior, acrescente o nome da subpasta após `--verificar`.

```powershell
node .\scripts\backup-notaflow.mjs --verificar
```

A ferramenta exige os três arquivos. Ela confere os tamanhos e SHA-256, lista o índice com [pg_restore](https://www.postgresql.org/docs/17/app-pgrestore.html) e percorre o SQL descompactado em memória, sem conexão com banco e sem imprimir as linhas. Ela verifica as sete tabelas `public.nf_*`, os dados de `auth.users` e `auth.identities`, a coluna `access_key`, as contagens, a sequência do histórico, as referências entre tabelas, as políticas RLS e as rotinas e gatilhos esperados no diagnóstico pré-migração.

A comparação usa as linhas do próprio arquivo. Uma restauração de teste em ambiente isolado exigiria autorização separada. Ela não faz parte desta etapa de leitura.

## Alcance da recuperação

O [pg_dump](https://www.postgresql.org/docs/17/app-pgdump.html) exporta `public` e `auth` na mesma visão consistente do banco e inclui `storage` e `supabase_migrations` quando presentes. O usuário do banco precisa conseguir ler os dados integralmente. Não se solicita um export limitado às linhas visíveis pelo aplicativo. A opção de sessão pede transações somente leitura. Os únicos programas que se conectam são os exportadores do PostgreSQL.

Essa cópia cobre o banco da aplicação no estado anterior à migração. Guarde também o código da versão em uso e, em cofre separado, os segredos necessários à operação. Os arquivos de buckets, configurações de provedores do Auth, segredos de serviços, chaves de criptografia, Edge Functions, publicações de replicação e extensões gerenciadas fora dos esquemas selecionados têm tratamento próprio. O [guia de backup do Supabase](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore) descreve essas limitações. Em eventual recuperação, revisar antes a disponibilidade de `pgcrypto`, papéis e objetos gerenciados de Auth e Storage. Uma restauração integral cega sobre produção pode conflitar com objetos existentes.

## Se algo falhar

- **BACKUP NÃO CONFIRMADO**, manifesto ausente ou falha de SHA-256 indicam uma cópia sem validação. Preserve a pasta com o mesmo cuidado. Não edite o manifesto e não prossiga para as migrações.
- Se a autenticação falhar, confira o projeto, host e senha do banco. Evite tentativas repetidas. Não use a chave pública, `service_role`, token da API ou uma senha nova.
- Se a verificação TLS falhar, confira data, hora, host e certificado em **Database Settings → SSL Configuration** no Supabase. Mantenha [verify-full](https://supabase.com/docs/guides/platform/ssl-enforcement) para validar o servidor antes do envio da senha.
- Se houver erro de permissões, versão do servidor mais recente que a do cliente, mudança no esquema ou objeto ausente, interrompa para revisão. Não conceda novos privilégios, remova esquemas nem desative RLS para contornar o erro. Para pedir ajuda, informe apenas a etapa e o tipo de falha, omitindo dados e identificadores.
- Se os usuários continuarem trabalhando depois do backup, as gravações posteriores não estarão nele. Faça uma nova cópia perto de uma futura janela autorizada.

## Ferramentas locais

Este computador usa Node 22 e os [clientes PostgreSQL para Windows](https://www.postgresql.org/download/windows/) 17.12 portáteis em `%LOCALAPPDATA%\NotaFlow\Ferramentas\postgresql-17.12\bin`. A raiz pública do Supabase foi salva em `%LOCALAPPDATA%\NotaFlow\Ferramentas\prod-ca-2021.crt`. O procedimento verifica sua impressão digital e validade. Nenhuma instalação de servidor, serviço ou Docker é necessária.

Para repetir só a preparação, use `node .\scripts\backup-notaflow.mjs --preparar`. Esse modo confere a referência local, o certificado, os executáveis e a pasta privada sem se conectar ao banco. Em outra máquina ou após trocar o certificado oficial ou os clientes, revise a configuração e as versões antes de exportar.
