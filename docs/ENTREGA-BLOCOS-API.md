# Blocos e consulta externa | Entrega de 12 de dezembro de 2026

## Estado da entrega

Código e testes locais concluídos. Sem commit, push, publicação, escrita no banco real ou alteração de infraestrutura. Faltam confirmar a limpeza no ambiente publicado e a consulta autenticada de dados reais no navegador. O valor do token de leitura não estava disponível no ambiente de trabalho.

## O que mudou

| Arquivos | Finalidade |
| --- | --- |
| `src/App.jsx`, `src/styles.css` | Remover a gestão dos inativos e a ação redundante de encerrar. Mostrar somente pendências na grade e nos destinos. Criar grupos a partir da seleção e manter edição, ordem e opção de desfazer grupos ativos. |
| `src/blocks.js`, `src/store.js` | Identificar blocos sem pendências na leitura completa e separar materiais faturados, cancelados ou concluídos. Reutilizar a RPC administrativa e manter o modo demonstração equivalente. |
| `src/excel.js`, `server/materials.js` | Exibir o bloco atual apenas quando a pendência está agrupada, inclusive antes da limpeza. Preservar vínculos, valores, relatórios, campos e estrutura da API. |
| `server/access.js`, `server/api.js` | Responder ao preflight do arquivo local para GET com Authorization. Preservar Bearer, restrições de origens HTTP/HTTPS e proibição de escrita. Tornar Retry-After legível no navegador. |
| `public/api/consulta.html` | HTML autônomo com token em memória, busca por Forms e SAP, tabela, status, NF, paginação integral, JSON, atualização manual e automática, cancelamento e tratamento de falhas. |
| `public/api/docs.html`, `docs/openapi.yaml`, `docs/API.md`, `docs/INTEGRACAO-HTML.md`, `PROMPT-INTEGRACAO-COPILOT.md` | Documentar contrato 1.0.0, navegador, campos, filtros, erros e integração pelo Copilot. |
| `vite.config.js`, `server/local.js` | Disponibilizar exemplo e textos do guia e do prompt junto à documentação. |
| `README.md`, `docs/IMPLANTACAO.md`, `docs/ENTREGA-BLOCOS-API.md` | Separar a publicação atual do provisionamento de instalações antigas e registrar resultados. |
| `tests/api.test.mjs`, `tests/blocks-demo.test.mjs`, `tests/blocks-postgres.test.mjs` | Validar CORS, autenticação, encerramento, movimentação, retorno sem bloco, vínculos, volumes e exportação. |
| `tests/e2e/auth.spec.mjs`, `tests/e2e/blocks.spec.mjs`, `tests/e2e/file.spec.mjs`, `tests/e2e/integration.spec.mjs` | Verificar perfis, interface, operação do HTML via file://, atualização após nova NF, links públicos, download e compatibilidade do proxy anterior. |

## Evidências

- 63 testes locais passaram com Node e PostgreSQL isolado em memória (PGlite). A limpeza removeu 42 blocos vazios e um faturado, preservou a pendência do bloco parcial e não repetiu alterações na segunda execução. Conferidos materiais, notas, vínculos, quantidades, preços, exclusão de NF e novas inclusões. Testados documentos com 1, 4, 9, 20 e 61 materiais e leitura do Excel gerado. Quatro permanece somente na sugestão automática.
- A API local foi testada com autenticação, negação de acesso, três rotas, filtros, paginação, status, restrição por unidade, valores e chave fiscal com e sem permissão, rejeição de escritas, controle de erros e limite simulado. O teste de TLS verifica a configuração. Nenhuma conexão autenticada com o banco de produção foi realizada.
- 16 testes de navegador passaram no Edge em desktop e emulação móvel. Após as últimas alterações na documentação e nos testes de perfil, os seis casos de sessão e documentação passaram novamente. Os testes usaram dados sintéticos, autenticação Supabase simulada para perfis e o proxy antigo com resposta simulada para compatibilidade.
- O teste do HTML abriu um arquivo local no Edge com a origem de destino trocada pela da API de teste na política de conteúdo e no fetch. O navegador enviou OPTIONS e GET reais, sem interceptação e sem desativar proteções. O servidor do projeto consultou PGlite com o papel de leitura. O teste recusou token inválido, leu 103 itens em duas páginas, filtrou Forms e SAP e viu uma NF nova no ciclo de 30 segundos. Conferiu preço, chave, JSON e desconexão. O servidor de teste é usado só pela suíte.
- O build passou com aviso de tamanho do módulo ExcelJS. Os hashes dos cinco arquivos em dist/api coincidiram com as fontes. A verificação de diferenças do Git passou.
- Produção antes da publicação: GET sem token em /health e /pecas retornou 401. OPTIONS com Origin null retornou 403. O Edge abriu o HTML original e confirmou o bloqueio do preflight antes do GET. Nenhum dado de negócio foi lido.

## Publicação e verificação real

1. Inclua todos os arquivos da entrega no commit, inclusive os novos. Faça push na branch de produção. Aguarde o deploy automático da Vercel. Não execute SQL. Permanecem inalterados esquema, gatilhos, papéis, RLS, permissões, escopo das unidades, configurações de preços e chaves, segredos, certificado, validação TLS e configurações da Vercel.
2. No próximo acesso normal de administrador, o aplicativo tratará os agrupamentos que ainda estiverem sem pendências, sem depender de uma contagem fixa. Confira o histórico. O perfil de leitura e a API externa nunca executam essa operação. Se a sessão for interrompida, a limpeza volta a ser avaliada ao atualizar.
3. A verificação de pendência e a chamada a nf_close_block são separadas. Prefira o primeiro acesso em momento de pouca movimentação. Um material que entre nesse curto intervalo pode ficar sem bloco. A RPC preserva materiais e vínculos. O histórico e a data de atualização podem mudar ao sair de um grupo.
4. Abra [a documentação](https://controle-notas-sap.vercel.app/api/docs), baixe o HTML, abra com dois cliques e use o token autorizado no próprio campo. Compare um Forms ou SAP conhecido e sua NF com o NotaFlow. Na próxima mudança normal, confira a atualização automática. Não crie dados de teste em produção.

## O que enviar ao colega após a publicação

- [Consulta de materiais](https://controle-notas-sap.vercel.app/api/v1/pecas), [documentação](https://controle-notas-sap.vercel.app/api/docs), [OpenAPI](https://controle-notas-sap.vercel.app/api/openapi.yaml), [HTML](https://controle-notas-sap.vercel.app/api/consulta.html), [guia](https://controle-notas-sap.vercel.app/api/integracao.txt) e [prompt](https://controle-notas-sap.vercel.app/api/copilot.txt). A documentação reúne os arquivos e o link de download.
- Escopo autorizado de unidades, preços e chaves. Se o colega puder acessar todo esse escopo, forneça o token de leitura por canal privado separado. O valor é compartilhado, sem expiração ou revogação individual. O token nunca deve ser enviado ao Copilot. Não forneça o hash, a senha do NotaFlow, dados do banco ou chaves administrativas.
- O colega informa ao Copilot o objetivo e a frequência desejada e anexa o próprio HTML sem dados confidenciais. A origem null também pode pertencer a outros documentos. Use somente HTML confiável e revisado. Qualquer script executado na página pode acessar a credencial informada. Se preferir, utilize o link oficial hospedado.
