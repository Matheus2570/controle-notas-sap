# Prompt para integrar o controle de peças ao NotaFlow

Copie o texto abaixo para o Copilot e anexe os arquivos citados. Não anexe segredos, arquivos de ambiente ou registros da empresa.

---

Analise meu HTML atual e seus scripts, `docs/API.md`, `docs/openapi.yaml`, `docs/INTEGRACAO-HTML.md` e os exemplos. Preserve layout, identidade visual, responsividade, dados e funcionalidades do meu sistema. Implemente a consulta de peças ao NotaFlow com o menor conjunto de mudanças necessário. Explique os arquivos modificados e entregue o código e os testes.

1. Identifique onde o sistema autentica operadores. Use um endpoint do meu backend ou uma função serverless que valide sessão e autorização para cada unidade e campo. Se a aplicação for puramente estática, forneça essa camada e explique como ativar a autenticação antes da publicação. Nunca deixe um proxy aberto. Use a autenticação local de `examples/proxy.mjs` somente na demonstração.
2. Só no servidor leia `NOTAFLOW_API_BASE` e `NOTAFLOW_API_TOKEN` de variáveis privadas. Envie Authorization Bearer para o destino HTTPS previamente configurado. Não exponha o token no HTML, JavaScript do navegador, repositório, armazenamento local, URLs, logs ou mensagens. Não peça credenciais reais neste chat. Não acesse o Supabase diretamente.
3. Use apenas GET nas rotas documentadas de saúde, coleção e detalhe por UUID. Não cadastre, altere, encerre ou exclua nenhum registro do NotaFlow. Aceite somente filtros permitidos. Preserve no servidor as restrições de acesso, inclusive ao buscar um UUID específico.
4. Integre busca por SAP e Forms exatos, descrição, processo, unidade, status e número da nota conforme o contrato. Não converta SAP, Forms, número ou chave em números. Para um SAP repetido, mostre todos os lançamentos, com paginação e escolha pelo UUID. Não use número de NF, posição ou nome do bloco como chave.
5. Exiba descrição, processo, quantidade, unidade, status e informações fiscais permitidas. Trate null como indisponível e zero como valor válido. Preserve datas civis. Não deduza envio ou entrega pela nota, conclusão ou data de emissão. Apresente o texto com APIs seguras do DOM.
6. Implemente botão Consultar, estado de carregamento, resultado vazio, falha de rede, timeout, 400, 401, 403, 404, 405, 429 e 5xx. Evite respostas fora de ordem. Use no-store na chamada e no proxy, sem persistir respostas. O sistema consumidor decide quando consultar. Não dependa de WebSockets, sincronização ou republicação do NotaFlow após alteração de dados.
7. Teste com dados fictícios, inclusive vários resultados, paginação, código iniciado por zero, chave ausente, unidades sem acesso, erro de autenticação e repetição da mesma consulta após mudança no servidor. Não use dados reais para testes de escrita. Documente a configuração, as limitações e os testes efetivamente executados.
