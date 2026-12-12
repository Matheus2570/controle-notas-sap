# NotaFlow — Materiais, blocos temporários e notas fiscais

Aplicativo React + Vite + Supabase para controle de materiais SAP, Forms, blocos de trabalho e notas fiscais.

**Atualização da instalação já configurada.** Publique o código normalmente. Não há novo SQL nem novas variáveis. Veja o [guia de implantação](docs/IMPLANTACAO.md).

**API de consulta.** Abra o [HTML independente](public/api/consulta.html) em navegador atual. Consulte [guia do navegador](docs/INTEGRACAO-HTML.md), [prompt do Copilot](PROMPT-INTEGRACAO-COPILOT.md), [contrato](docs/API.md) e [OpenAPI](docs/openapi.yaml). O proxy em `examples/` permanece opcional para sistemas com backend.

**Excel.** Veja [chave NF-e e relatório](EXPORTACAO-EXCEL.md).

## O que está incluído

- Visão geral com indicadores e últimos lançamentos, botão **Ver todos** funcional.
- Lançamentos: cadastro, edição, exclusão, busca global, filtros por status/processo/site/data/NF, ordenação **antes** da paginação, exportação CSV e importação por copiar/colar do Excel.
- Blocos: cada material possui um `block_id` e status **próprio**, seleção por identificador único, criação/renomeação, movimentação, alteração do status apenas dos itens do bloco selecionado.
- Notas fiscais: número, data, chave de 44 dígitos opcional, vínculo de **um ou mais materiais**, inclusive de blocos e processos diferentes; sincronização de status ao criar, editar ou excluir. Exclusão de nota **não exclui os materiais**.
- Consulta SAP / Forms, histórico e cadastro de sites.
- Login Supabase Auth, permissões `admin` / `viewer`, RLS; demo local automática sem Supabase.

## Personalizar o NotaFlow

Abra **Configurações** no menu ou use **Personalizar painel** na barra superior. O botão **Sites e acesso** leva ao cadastro de localidades e às informações do ambiente.

- **Aparência** reúne temas claro, escuro e do sistema, tamanho da fonte, cor principal e cores das situações. A barra superior também permite alternar entre claro e escuro.
- **Rotina e notas** define a paginação de Lançamentos e Consulta SAP / Forms, a quantidade de lançamentos na visão geral e quando recolher a lista de materiais de uma NF. Também permite escolher o site, o processo, a quantidade, a situação inicial e o agrupamento de novos materiais. A importação do Excel preserva quantidades e processos da planilha.
- **Painel e textos** permite editar NotaFlow, Torre de Manutenção, Wireframe, o título e a descrição da visão geral. Você pode ocultar indicadores, atalhos e informações das tabelas sem mudar os arquivos exportados.

O **limite de itens por nota** conta lançamentos distintos. O padrão é zero, sem limite. Ao carregar um bloco maior que o limite, revise a seleção antes de salvar. As notas anteriores continuam editáveis com os vínculos originais. Esse ajuste é local e independe do agrupamento automático de materiais em blocos.

As preferências são salvas automaticamente no navegador e compartilhadas por quem usa o mesmo perfil de navegador nesse endereço. Use **Exportar preferências** e **Importar preferências** para transferir um arquivo JSON entre dispositivos. Ele inclui o identificador do site padrão quando selecionado. Se o site não estiver disponível no destino, a importação avisa antes de usar o primeiro disponível. **Restaurar padrões** preserva todos os registros. Os ajustes não alteram permissões, regras no banco ou a API.

## Primeiro teste (sem banco)

1. Com Node.js 22, execute `npm ci`. Se já existir configuração local, siga o [modo de teste isolado](docs/IMPLANTACAO.md#testes-e-publicação) antes de iniciar o Vite.
2. Acesse o endereço mostrado pelo Vite. Sem `.env`, você verá o **modo demonstração**.
3. Vá em **Configurações** e adicione um site. Depois cadastre materiais em **Lançamentos**, organize os **Blocos** e registre as **Notas fiscais**.
4. O modo demonstração salva os dados localmente no navegador (não na nuvem). A opção **Zerar demonstração** apaga apenas esses dados locais, com confirmação.

## Banco Supabase completamente novo

**Recomendado: crie um novo projeto Supabase.** Assim o banco começa realmente vazio, sem risco de apagar os registros de outra aplicação. Não execute os scripts legados `schema.sql`, `roles_upgrade.sql` etc. nesta instalação nova.

1. Crie o projeto em <https://supabase.com>.
2. Somente em projeto novo, execute `supabase/BANCO.sql` inteiro no SQL Editor. A instalação já configurada com API e blocos não precisa de SQL para esta atualização.
3. Vá em **Authentication → Users** e crie os usuários. Desative cadastro público se o app for interno.
4. Siga a instrução comentada ao final de `supabase/BANCO.sql` para promover o administrador pelo e-mail. O primeiro admin **não é criado automaticamente** por segurança. Essa etapa é exclusiva da instalação nova.
5. Na raiz do projeto, crie `.env.local` (não publique esse arquivo):

   ```env
   VITE_SUPABASE_URL=https://seu-projeto.supabase.co
   VITE_SUPABASE_ANON_KEY=sua-chave-publishable-ou-anon
   ```

6. Reinicie `npm run dev` e faça login. O perfil admin cadastra e edita; viewer apenas lê. **Nunca** use `service_role`, a senha do banco ou `secret` no navegador.

### Tabelas

`nf_profiles`, `nf_sites`, `nf_blocks`, `nf_materials`, `nf_invoices`, `nf_invoice_materials`, `nf_activity`. Usam prefixo `nf_` para não colidir com versões antigas. O script **não contém** `DROP TABLE`, `TRUNCATE` nem exclusão em massa. O Supabase Auth mantém seus próprios usuários; criá-los no painel é etapa obrigatória.

### Regras importantes

- Cada material tem status individual, por isso a alteração de um bloco não altera os materiais de outros blocos, mesmo que compartilhem SAP ou Forms.
- `nf_invoice_materials` tem PK composta e um vínculo único por material. O editor aceita N lançamentos e usa o UUID da NF. Uma mesma numeração fiscal pode ocorrer em documentos diferentes.
- A RPC `nf_save_invoice_checked` valida versões antes de chamar `nf_save_invoice` na mesma transação. As políticas RLS restringem escritas a administradores. O editor preserva os 44 dígitos sem truncamento e aceita separadores.
- Ao excluir ou remover material de uma nota, seu status anterior é restaurado automaticamente. Um material com NF vinculada pode ficar `nota_recebida` ou `concluido`, mas não pode voltar para `rascunho`/`solicitado` sem desvincular a nota.
- Exclusão de material que está em nota é impedida pelo banco.
- Audite operações em `nf_activity`; os registros são gerados por triggers, sem permissão direta de escrita no navegador.

### Uso da importação do Excel

Cole **sem cabeçalho**, na ordem: SAP | Forms | Descrição | Processo (`3d`, `cnc`, `outro`) | Quantidade | Valor unitário. O valor pode conter vírgula decimal. Confirme o preview antes de gravar.

## Publicação

O Vite gera a interface em `dist` com `npm run build`. Na Vercel publique o projeto completo com funções Node em `api/v1`. O [guia](docs/IMPLANTACAO.md) detalha homologação, permissões e configuração. O site usa as duas chaves públicas do Vite. A API exige variáveis privadas exclusivas de servidor descritas em [API.md](docs/API.md). Não publique arquivos de ambiente.

## Verificações

`npm test` executa os testes de regra de negócio. `npm run build` compila a interface. Antes de usar em produção, teste também com contas separadas `admin`/`viewer` e Supabase real, incluindo NF criada, editada e excluída. A compilação local não substitui esses testes no banco remoto.

## Migração de versões antigas

Esta versão **não apaga** dados antigos nem importa automaticamente os bancos anteriores. Caso algum banco seja recuperado, faça backup e trate a importação como tarefa separada: o modelo dos dados mudou. Não execute scripts antigos sobre o projeto novo.

## Blocos temporários, histórico e armazenamento

O fluxo continua **A pedir → Pedido no SAP → Nota recebida → Concluído**. O cadastro agrupa apenas os novos elegíveis. Selecione pendências para criar um grupo manual. É possível misturar processos, renomear, reordenar e desfazer grupos ativos.

A grade e os destinos incluem só blocos com pendências. A numeração visual parte de 001 antes dos filtros. Uma nota parcial retira os itens faturados. A última pendência encerra o bloco automaticamente. Uma nota desfeita restaura o status anterior sem recuperar o grupo encerrado. O agrupamento automático sugere lotes de até quatro. Uma NF pode reunir qualquer número de materiais de vários grupos.

`npm test` inclui testes dos gatilhos e das políticas RLS em PostgreSQL local em memória. `npm run test:e2e` verifica a interface em desktop e celular usando somente dados de demonstração isolados. O CI executa os testes de regras/banco e o build antes da integração.
