# NotaFlow | Relatório de entrega para revisão

**11 de dezembro de 2026** · Alterações locais para homologação. Nenhum push, deploy, migração remota, movimentação ou alteração de dados reais foi executado. A árvore de trabalho estava limpa no início. A comparação da `main` do GitHub com o commit local `7094746` não mostrou divergências no início nem ao final da revisão.

## Resultado operacional

| Pedido | Implementação e evidência |
| --- | --- |
| Contagem e valores confiáveis | Índice por UUID de bloco e material. O cartão separa pendências, visíveis e total associado. No teste com uma NF parcial, as duas pendências somaram R$ 46,00. O filtro mostrou uma por R$ 24,00 e o total de três vínculos foi R$ 66,00. |
| Ordem visual | A sequência 001, 002, 003 é derivada da ordem completa antes da pesquisa. Filtros não mudam a identificação. Desativação e reordenação recalculam a sequência sem gravar novos nomes. |
| Menos cartões | A grade contém apenas pendências. O gerenciamento recolhido permite encerrar agrupamentos inativos por escolha explícita. O cadastro manual vazio aparece como destino e ganha número ao receber uma pendência. |
| Seleção e histórico | Os materiais têm chaves estáveis e a associativa usa `invoice_id` e `material_id`. A escolha Sem bloco chega ao banco. Pedidos e movimentações recusam versões antigas. O encerramento é transacional. |
| N materiais | NFs e grupos manuais aceitam tamanhos variados. A sugestão automática permanece em lotes de até quatro. “Combinar blocos” reúne itens de blocos e processos distintos. O editor valida versões, chave textual e status, mantendo o vínculo único por lançamento. |
| Excel | O relatório preserva abas, filtros, estilos, identificadores textuais e todos os lançamentos. Os valores usam arredondamento ao centavo por material e soma dos centavos. |
| API | Cada GET válido faz uma nova leitura no PostgreSQL primário do Supabase com TLS. Página, total e campos fiscais compartilham a mesma consulta. Apenas as conexões são reaproveitadas. O consumidor controla a frequência. |

### O que explica a divergência

O cálculo anterior incluía membros ocultados depois pelo status e pelos filtros da tela. O indicador de capacidade permanecia fixo. O código também descartava a opção de não agrupar na gravação em nuvem. A grade já relacionava os membros por UUID. Nomes históricos, reagrupamento indevido em versões anteriores e a antiga restauração não transacional são riscos distintos. **Não há evidência suficiente para afirmar a causa do vínculo de um material específico em produção.** A leitura do catálogo REST devolveu HTTP 401. Use [o diagnóstico de leitura](../supabase/DIAGNOSTICO.sql) antes de qualquer decisão. O [guia de implantação](IMPLANTACAO.md) descreve o impacto e a revisão individual de divergências históricas.

## Arquivos

| Grupo | Criados |
| --- | --- |
| Funções da Vercel | `api/v1/health.js`, `api/v1/pecas.js`, `api/v1/pecas/[id].js` |
| Camada de servidor | `server/api.js`, `server/access.js`, `server/query.js`, `server/materials.js`, `server/local.js`, `server/start.js`, `.env.example` |
| SQL | `supabase/DIAGNOSTICO.sql`, `supabase/EVOLUCAO_OPERACIONAL.sql`, `supabase/API_LEITURA.sql` |
| Integração | [API](API.md), [OpenAPI](openapi.yaml), [guia do HTML](INTEGRACAO-HTML.md), [página de referência](../public/api/docs.html), [HTML](../examples/consulta-api.html), [JavaScript](../examples/consulta-api.js), [proxy local](../examples/proxy.mjs), [prompt Copilot](../PROMPT-INTEGRACAO-COPILOT.md) |
| Revisão | [Implantação e reversão](IMPLANTACAO.md), `docs/RELATORIO.md` |
| Testes | `tests/api.test.mjs`, `tests/integrity.test.mjs`, `tests/e2e/auth.spec.mjs`, `tests/e2e/integration.spec.mjs` |

**Arquivos modificados**

- Interface e dados em `src/App.jsx`, `src/domain.js`, `src/store.js`, `src/excel.js`, `src/styles.css`.
- Instalação nova em `supabase/BANCO.sql`. O instalador completo é exclusivo de banco novo.
- Projeto em `package.json`, `package-lock.json`, `vercel.json`, `vite.config.js`, `playwright.config.js`. Única dependência direta nova, `pg` 8.23.1, de uso exclusivo do servidor.
- Testes em `tests/blocks-demo.test.mjs`, `tests/blocks-postgres.test.mjs`, `tests/domain.test.mjs`, `tests/e2e/blocks.spec.mjs` e `tests/invoice-loading.test.mjs`.
- Orientações em [README](../README.md), [Excel](../EXPORTACAO-EXCEL.md) e [aviso no guia histórico](../CORRECAO-BLOCOS-LEIA-PRIMEIRO.md).

O pacote local `NotaFlow-Integracao-v1.zip` está na raiz e segue a regra existente de ignorar ZIP no Git. Reúne o contrato para o consumidor, OpenAPI, exemplos, instruções, prompt e proteção para arquivos de ambiente. Exclui o manual de provisionamento interno, SQL e credenciais. O código e os documentos de origem estão no projeto.

## API e configuração

- `GET /api/v1/health`, `GET /api/v1/pecas`, `GET /api/v1/pecas/{id}`. Referência pública em `/api/docs` e contrato em `/api/openapi.yaml`. Sem endpoints operacionais de escrita.
- Token Bearer do proxy autenticado. Apenas o digest SHA-256 fica no NotaFlow. O papel `nf_api_reader` começa sem login e sem escopo. A RLS contempla apenas unidades concedidas. Preços e chave exigem concessão SQL e configuração explícita. Envio e número de pedido permanecem desconhecidos.
- O site usa `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. A API requer `NOTAFLOW_DATABASE_URL` e `NOTAFLOW_TOKEN_SHA256`. Parâmetros opcionais incluem `NOTAFLOW_DB_CA`, `NOTAFLOW_ALLOW_ACCESS_KEY`, `NOTAFLOW_ALLOW_PRICES`, `NOTAFLOW_ORIGINS`, `NOTAFLOW_LOG_REQUESTS` e o par `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`. O proxy usa `NOTAFLOW_API_BASE` e `NOTAFLOW_API_TOKEN`. A demonstração local requer ainda `DEMO_PASSWORD`.
- O [manual da API](API.md) detalha geração, rotação e revogação, TLS, CORS, filtros e erros. A limitação por IP depende da configuração do firewall. O limite por integração de 60 requisições por minuto requer as duas variáveis do contador distribuído.

## Validação executada

| Verificação | Resultado |
| --- | --- |
| `npm test` | **56 de 56 aprovados**, sem testes pulados. Inclui PostgreSQL em memória, RLS, importação, filtros, paginação, vínculos, edição, concorrência simulada, histórico, Excel e API. |
| Notas de 1, 4, 9, 20 e 61 itens | Gravadas, editadas e consultadas em PGlite. Grupos encerrados e XLSX gerados e relidos com ExcelJS. Testes também cobrem documentos distintos com mesmo número e lançamento sem nota. |
| Atualização da API | GET HTTP local com a consulta SQL real em PGlite. A mesma URL refletiu edição, mudança de status, criação e alteração da NF e encerramento no GET seguinte. Testados 200, 400, 401, 403, 404, 405, 429 simulado, 500 sanitizado e preflight 204. |
| `npm run test:e2e` | **12 de 12 aprovados** no Edge sem janela, desktop e celular simulado. Login admin e viewer com Auth simulado, navegação, cadastro, Excel, ordenação, filtros, NF parcial, NF com 20 itens, chave com espaços e excesso de dígitos, página da API e HTML com proxy e respostas fictícias. |
| Reaplicação SQL | Teste adicional com o instalador extraído de `7094746`, dados fictícios e os dois scripts aplicados duas vezes. Sete tabelas conferidas sem alteração de linhas. A edição posterior ampliou uma NF de 2 para 20 materiais. Diagnóstico também executado em memória. |
| `npm run build` | Aprovado. Aviso de tamanho do ExcelJS carregado sob demanda, cerca de 940 kB antes de compressão. A compilação usou modo demo e marcadores fictícios de servidor. A varredura de `dist` não encontrou esses marcadores nem as variáveis privadas verificadas. O contrato publicado no build coincide com o arquivo de origem. |
| Compatibilidade Vercel | Três entradas empacotadas em modo local pelo construtor Node instalado. Verificadas dependências do servidor, exclusão de arquivos de ambiente e expressões de reescrita. A ferramenta local emitiu alerta de depreciação de punycode. |
| Git e lint | `git diff --check` passou. O projeto não define script de lint. |

## O que falta para disponibilizar

1. Em homologação, revisar o diagnóstico antes e depois, aplicar o SQL incremental e o de leitura com autorização, definir unidades, configurar o papel e validar o pooler TLS real. Nenhum ajuste histórico está incluído.
2. Reproduzir com Node 22, `npm ci`, `npm test`, `npm run test:e2e` e `npm run build`. Para a API local use `.env.api.local` de homologação, `npm run api:local` e [o proxy de demonstração](INTEGRACAO-HTML.md). Para a UI use [o modo isolado](IMPLANTACAO.md#testes-e-publicação).
3. Configurar Vercel com projeto Vite completo e variáveis de Preview separadas. Validar rotas, login real, RLS instalada, escopo, limites, latência, certificados e dados fictícios em homologação. Conferir abertura no Microsoft Excel e aparelho físico se necessário. Esses testes externos ainda não foram feitos.
4. Obter aprovação da implantação e das permissões de produção. Publicar sob controle, testar as rotas autorizadas e entregar ao consumidor a URL confirmada e a credencial por canal seguro. O arquivo ZIP pode ser compartilhado separadamente. Nenhum envio externo foi feito.
