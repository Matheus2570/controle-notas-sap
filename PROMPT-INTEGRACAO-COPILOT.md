Integre a API de leitura do NotaFlow ao HTML anexo. Preserve o layout, os dados e os recursos existentes. Entregue um único HTML completo para abrir por dois cliques, com CSS e JavaScript internos, sem servidor local, instalações, bibliotecas externas ou dados simulados.

Meu objetivo é [descreva o que deseja fazer com os dados].
Quero atualizar a cada [30 ou 60] segundos e também por botão.

Consulte o contrato 1.0.0 e o exemplo de navegador.
- Base https://controle-notas-sap.vercel.app/api/v1
- Lista https://controle-notas-sap.vercel.app/api/v1/pecas
- Documentação https://controle-notas-sap.vercel.app/api/docs
- OpenAPI https://controle-notas-sap.vercel.app/api/openapi.yaml
- Exemplo https://controle-notas-sap.vercel.app/api/consulta.html

Use apenas GET em /health, /pecas e /pecas/{id}. Peça o token somente em um campo de senha no próprio HTML ao conectar. Limpe o campo e mantenha o valor em memória até desconectar ou fechar. Envie Authorization: Bearer <token> só ao destino HTTPS fixo, com credentials omit, cache no-store e redirect error. Nunca peça o token no chat. Não grave segredos ou respostas em código, URLs, logs ou armazenamento. Não envie dados a terceiros nem acesse o Supabase. Avise se o HTML anexo executar scripts externos que possam ler a credencial.

Monte filtros com URLSearchParams. Consulte page=1&limit=100 e avance sequencialmente até pagination.total. Identifique lançamentos pelo UUID id. Preserve zeros nos códigos, números e chaves. Diferencie null de zero. Use nota_fiscal para identificar vínculo e bloco_atual apenas para pendências agrupadas. Não deduza envio físico. Exiba dados com textContent.

Substitua o conjunto somente depois de completar a consulta. Evite sobreposição de ciclos e resultados obsoletos. Trate lista vazia, timeout, rede, HTTP 400, 401, 403, 404, 405, 429 com Retry-After e 5xx. Interrompa em erro de autorização. Inclua indicador de conexão, última atualização, ajuste do intervalo e botão Desconectar que cancele as requisições e limpe os dados.
