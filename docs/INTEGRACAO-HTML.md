# Como conectar o HTML de peças ao NotaFlow

## O que você precisa receber

- A URL base confirmada para o ambiente, terminando em `/api/v1`.
- Um token de integração por canal seguro ou uma referência ao segredo no cofre do seu backend. O administrador do NotaFlow precisa do SHA-256 correspondente. Mantenha o token fora do chat do Copilot.
- A lista de unidades e os campos fiscais autorizados. A v1 usa um escopo único por integração.
- O [contrato](API.md), o [OpenAPI](openapi.yaml), o [prompt para o Copilot](../PROMPT-INTEGRACAO-COPILOT.md) e a pasta [examples](../examples).

## Fluxo de consulta

1. O operador entra no sistema de peças. Seu servidor valida a sessão e o direito de consultar as unidades e os campos solicitados.
2. O HTML faz GET para `/integracao/pecas` na mesma origem. Ele transmite filtros com `URLSearchParams` e usa a sessão normal.
3. O servidor chama a rota fixa `GET /api/v1/pecas` com seu próprio token Bearer. O servidor só envia filtros permitidos. Preserve os filtros de autorização mesmo se o navegador tentar trocá-los. Se cada operador tiver uma unidade diferente, derive `unidade_id` da sessão aprovada no servidor e limite também o acesso ao detalhe por UUID.
4. A API aplica RLS, filtra os dados no Supabase e responde com JSON, sem cache de resultados. O proxy mantém `Cache-Control: private, no-store`. Não armazene respostas em service workers ou localStorage. Cada consulta volta à fonte. Não é preciso republicar após alterações.
5. O HTML apresenta todos os lançamentos correspondentes com paginação e permite escolher pelo UUID. Comece na página 1 após alterar os filtros. Use atualização manual ou defina a política de consulta no sistema consumidor.

Uma página aberta diretamente pelo sistema de arquivos ou uma hospedagem que só entrega HTML estático precisa de uma função serverless ou backend com autenticação. Um proxy público que repassa consultas de qualquer visitante equivale a liberar os dados. CORS e ocultação do código não protegem credenciais.

## Rodar o exemplo completo

Use Node 22 e credenciais de homologação. O exemplo funciona sem dependências adicionais. O HTML e o JavaScript ficam em [consulta-api.html](../examples/consulta-api.html) e [consulta-api.js](../examples/consulta-api.js). O servidor [proxy.mjs](../examples/proxy.mjs) só escuta em loopback e exige autenticação HTTP Basic local para a demonstração.

1. Se o NotaFlow rodar localmente, o responsável configura `.env.api.local` e inicia `npm run api:local`. Também é possível usar uma URL HTTPS já publicada de homologação.
2. No diretório do kit, configure estas variáveis pelo cofre ou em `.env.proxy.local` privado e temporário, fora da pasta publicada. Substitua os marcadores.

```dotenv
NOTAFLOW_API_BASE=http://127.0.0.1:3000/api/v1
NOTAFLOW_API_TOKEN=<token_do_backend_de_homologacao>
DEMO_PASSWORD=<senha_local_independente_de_16_ou_mais_caracteres>
```

3. Inicie o exemplo com `node --env-file=.env.proxy.local examples/proxy.mjs`. Se o ambiente já fornece as variáveis, use `node examples/proxy.mjs`.
4. Acesse [a demonstração](http://127.0.0.1:3100/) pelo endereço IP indicado. Entre como `demo` com a senha local. O token Bearer fica no processo Node. A API de produção deve usar HTTPS. O exemplo local não deve ser exposto à internet.
5. Preencha SAP, Forms ou descrição com um dado fictício conhecido no banco autorizado. Combine os filtros para restringir. A página apresenta 20 resultados por vez, com opção de carregar mais. Sem resultado, confira zeros, acentos e escopo. O exemplo mostra o status da operação. Envio físico permanece desconhecido.
6. No ambiente de teste, confirme uma alteração no NotaFlow e repita a consulta. Confira a chave quando autorizada, ausência de campos privados e a mensagem quando não houver resultados. Na aba de rede do navegador devem aparecer apenas chamadas ao proxy local. Finalize o processo com Ctrl+C.

## Adaptação no sistema existente

- Substitua a autenticação Basic da demonstração pela sessão real do usuário, protegida por HTTPS. Aplique autorização e limite de requisições também no proxy. Use destinos fixos e rejeite redirecionamentos. Não aceite URL de destino ou cabeçalho de integração vindos do cliente.
- No exemplo, `401` do proxy significa que o usuário precisa entrar. Se a API rejeitar a credencial do servidor, o proxy responde com falha de integração, sem repassar a credencial nem induzir o navegador a pedir o token. Trate 400, 403, 404, 405, 429, falhas de rede e 5xx conforme o contrato.
- Use `textContent` para dados recebidos e mantenha identificadores em texto. Diferencie valores nulos de zero. Ao consultar por ID, use a rota de detalhe com UUID validado. Cada material tem identidade própria, mesmo quando SAP, número de NF ou descrição se repetem.
- O endpoint de listagem aceita filtros adicionais. Consulte a referência em `/api/docs`. Não confunda publicação inicial, rotação de segredo e leitura de dados. Apenas as duas primeiras podem exigir nova implantação.
- Para o Copilot, anexe o HTML original, os arquivos de exemplo e a documentação com o prompt. Remova dados e configurações privadas dos anexos.
