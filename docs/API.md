# NotaFlow | API de peças v1

Uma requisição autenticada consulta diretamente o PostgreSQL primário do Supabase. A resposta reflete as transações confirmadas antes do início da consulta. A aplicação externa decide quando chamar novamente. A função reaproveita conexões, sem guardar resultados, e envia `no-store` para navegador e CDN. Não há cron, WebSocket, réplica, arquivo de dados ou etapa de sincronização. A publicação inicial e a troca de configuração são independentes das alterações de notas, materiais e status.

## Endereços

| Ambiente | URL base |
| --- | --- |
| Node local com `npm run api:local` | `http://127.0.0.1:3000/api/v1` |
| Vercel | `https://<domínio-confirmado-da-implantação>/api/v1` |

Confirme o domínio com o responsável pelo projeto. O repositório não contém uma URL de produção verificada. A porta do React pelo Vite não serve a API. A [especificação OpenAPI 3.1](openapi.yaml) usa sintaxe JSON compatível com YAML 1.2. Há uma referência navegável em [localhost/api/docs](http://127.0.0.1:3000/api/docs) e na rota `/api/docs` após publicação. A referência é pública e usa exemplos fictícios.

## Autenticação e fronteira da integração

O HTML usa uma sessão autorizada no **seu próprio servidor**. Esse servidor verifica o usuário, chama a API com `Authorization: Bearer <token>` via HTTPS e entrega apenas os dados permitidos a esse usuário. A versão 1 atende uma integração e um escopo de unidades por implantação. Não compartilhe o token entre aplicações com permissões diferentes. Nenhum cliente recebe login de banco, token de serviço ou chave Supabase. Um HTML estático sozinho precisa de um proxy ou função serverless autenticada. Consulte [o kit de integração](INTEGRACAO-HTML.md).

Todas as rotas v1 exigem o token, inclusive saúde. O preflight OPTIONS não devolve dados. O backend do NotaFlow confere o SHA-256 em tempo constante, usa uma conexão TLS com papel dedicado e consulta somente colunas autorizadas. A RLS limita o acesso a unidades habilitadas e exclui lançamentos sem unidade. Uma NF compartilhada permite consultar apenas os seus materiais autorizados. Os campos fiscais da NF dizem respeito ao documento inteiro. Autorize a chave somente se esse compartilhamento for adequado.

## Operações

| Método e caminho relativo | Resultado |
| --- | --- |
| `GET /health` | Verifica leitura do escopo, devolve `{"success":true,"status":"ok"}`. |
| `GET /pecas` | Lista em `data` e objeto `pagination`. Pesquisa vazia devolve 200 e `[]`. |
| `GET /pecas/{id}` | Objeto em `data` por UUID de lançamento. 404 se ausente ou fora do escopo. |

Somente a coleção aceita parâmetros de consulta. Combine com `&` para exigir todas as condições. Não repita parâmetros. Valores vazios, desconhecidos, com controles ou fora das faixas resultam em 400. O servidor remove espaços externos. Use codificação de URL. Limite da URL de 2.048 caracteres.

| Filtro | Regra |
| --- | --- |
| `codigo_sap`, `codigo_forms`, `numero_nf` | Texto exato de até 80 caracteres. Preserve zeros iniciais. |
| `id`, `unidade_id` | UUID com hífens. |
| `unidade` | Nome exato, até 120 caracteres. |
| `descricao` | Trecho literal de até 150 caracteres. Ignora caixa e preserva acentos. |
| `processo` | `3d`, `cnc`, `outro`, `indefinido`. |
| `status` | Um dos cinco valores abaixo. |
| `page`, `limit` | Inteiros de 1 a 10.000 e de 1 a 100, respectivamente. Padrões 1 e 50. |

A ordem é crescente pelo UUID. O total cobre a pesquisa autorizada inteira, inclusive quando a página está vazia. Cada página tem uma nova leitura consistente com seu total. Entre páginas, mudanças concorrentes podem deslocar resultados. Elimine repetições por `id` e reinicie a consulta para atualizar a lista inteira. Há múltiplos lançamentos possíveis para cada SAP, Forms e número de NF. Não há número de pedido armazenado para pesquisa.

| Status | Significado |
| --- | --- |
| `a_pedir` | Lançamento em preparação. |
| `pedido` | Solicitado no SAP. |
| `nota_recebida` | Etapa de recebimento fiscal. |
| `concluido` | Conclusão operacional registrada. |
| `cancelado` | Lançamento cancelado. |

### Exemplo fictício de resposta

```json
{
  "success": true,
  "data": [{
    "id": "20000000-0000-4000-8000-000000000001",
    "codigo_sap": "00077",
    "codigo_forms": "003",
    "descricao": "Espaçador de teste",
    "processo": "3d",
    "quantidade": 2,
    "status": "nota_recebida",
    "unidade": {"id": "10000000-0000-4000-8000-000000000001", "nome": "Local fictício"},
    "pedido": {"numero": null, "data_solicitacao": "2026-12-08"},
    "nota_fiscal": {
      "id": "40000000-0000-4000-8000-000000000001",
      "numero": "0009",
      "chave_acesso": null,
      "data_emissao": "2026-12-10"
    },
    "valor_unitario": null,
    "valor_total": null,
    "envio": {"confirmado": null, "destino": null, "data_envio": null},
    "bloco_atual": null,
    "atualizado_em": "2026-12-11T14:30:00.000Z"
  }],
  "pagination": {"page": 1, "limit": 50, "total": 1}
}
```

- `id` é o UUID do material. SAP e Forms são strings opcionais. `descricao` pode ser nula. `quantidade` é numérica. `unidade` traz o UUID e o nome acessível.
- `pedido.data_solicitacao` é a data do pedido preenchida no cadastro, inclusive em rascunhos. Ela não comprova o instante da solicitação no SAP. O número fica nulo.
- `nota_fiscal` é nula sem vínculo. Use o UUID da NF para identificar o documento. Número e chave são strings. A chave tem 44 dígitos ou é nula. Datas civis usam `AAAA-MM-DD`. Não as desloque pelo fuso horário.
- Valores autorizados são números em reais. O total por material multiplica quantidade por preço unitário, arredondado ao centavo. Valores indisponíveis são nulos. Zero é um valor válido.
- `envio` mantém os três campos nulos. Não há confirmação de envio, destino ou entrega. `bloco_atual` informa apenas `{"id":"<UUID>"}` enquanto há vínculo físico, inclusive em bloco sem pendências. Após encerramento é nulo.
- `atualizado_em` é o mais recente dos carimbos do material e da NF vinculada, em UTC. Não é um cursor para sincronização nem registra a alteração do nome do site. Consulte diretamente quando precisar de dados atuais.

## Erros

```json
{"success":false,"error":{"code":"MATERIAL_NOT_FOUND","message":"Material não encontrado."}}
```

| HTTP | Código | Ação |
| --- | --- | --- |
| 400 | INVALID_QUERY | Corrigir filtros, formato do UUID ou paginação. |
| 401 | UNAUTHORIZED | Conferir o token no backend. |
| 403 | FORBIDDEN | Conferir origem, papel de leitura e unidades concedidas. |
| 404 | MATERIAL_NOT_FOUND | Conferir UUID e autorização. |
| 405 | METHOD_NOT_ALLOWED | Usar GET. OPTIONS responde 204 para preflight permitido. |
| 429 | RATE_LIMITED | Respeitar Retry-After e evitar repetição imediata. |
| 500 | INTERNAL_ERROR | Tentar novamente com espera e contatar a operação se persistir. |

A infraestrutura externa pode responder com outro formato em bloqueio de firewall ou erro de rede. Confira o HTTP antes de interpretar o corpo.

## Consultas pelo backend

Exemplos em shell com variáveis já configuradas pelo servidor. Nunca grave tokens em URLs, histórico de terminal, repositório ou logs.

```sh
curl -fsS -H "Authorization: Bearer $NOTAFLOW_API_TOKEN" "$NOTAFLOW_API_BASE/health"
curl -fsS -H "Authorization: Bearer $NOTAFLOW_API_TOKEN" "$NOTAFLOW_API_BASE/pecas?codigo_sap=00077&page=1&limit=20"
curl -fsS -H "Authorization: Bearer $NOTAFLOW_API_TOKEN" "$NOTAFLOW_API_BASE/pecas?codigo_forms=003&processo=3d&status=pedido"
curl -fsS -H "Authorization: Bearer $NOTAFLOW_API_TOKEN" "$NOTAFLOW_API_BASE/pecas/20000000-0000-4000-8000-000000000001"
```

Exemplo de função Node para um servidor que já validou a sessão do usuário.

```js
async function buscar(sap, page = 1) {
  const query = new URLSearchParams({codigo_sap:sap,page:String(page),limit:'50'});
  const response = await fetch(process.env.NOTAFLOW_API_BASE+'/pecas?'+query, {
    headers:{Authorization:'Bearer '+process.env.NOTAFLOW_API_TOKEN},
    cache:'no-store', redirect:'error', signal:AbortSignal.timeout(13000)
  });
  if (!response.ok) throw new Error('Consulta indisponível, HTTP '+response.status);
  return response.json();
}
```

## Configuração pelo responsável do NotaFlow

1. Use Node 22 e um Supabase de homologação. Siga [o procedimento de implantação e reversão](IMPLANTACAO.md). Aplique o SQL de operação, quando necessário, e depois [API_LEITURA.sql](../supabase/API_LEITURA.sql) mediante autorização. O papel nasce sem login. Valide que não há políticas permissivas adicionais direcionadas a PUBLIC, associação a outros papéis ou permissões herdadas fora do esperado.
2. No painel de conexão do projeto, escolha o **pooler de transações** do primário. Use o usuário `nf_api_reader.<referência>` na URL do pooler. Configure senha forte exclusiva por canal seguro. Em psql administrativo utilize `\password nf_api_reader`, que solicita a senha interativamente. Não use a senha do administrador na API. Autorize somente unidades aprovadas e confirme cada alteração no ambiente correto.

```sql
-- Exemplo de provisionamento manual. Troque o UUID pelo de homologação aprovado.
begin;
insert into nf_api_private.allowed_sites(site_id)
  select id from public.nf_sites where id='10000000-0000-4000-8000-000000000001'
  on conflict do nothing;
alter role nf_api_reader set statement_timeout = '7s';
alter role nf_api_reader set default_transaction_read_only = on;
alter role nf_api_reader login;
commit;
select site_id from nf_api_private.allowed_sites;
```

3. Gere um token opaco com 32 bytes aleatórios em base64url, sem padding. Por exemplo, use `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))"` em terminal privado sem gravação. Armazene o valor somente no cofre do backend consumidor. Para calcular o digest no ambiente seguro em que o token já está definido, use `node -e "console.log(require('node:crypto').createHash('sha256').update(process.env.NOTAFLOW_API_TOKEN).digest('hex'))"`. Entregue apenas o digest ao operador do NotaFlow. O token aceito tem 43 a 128 caracteres base64url sem padding.
4. Configure as variáveis abaixo no servidor. No desenvolvimento use `.env.api.local` ignorado pelo Git. No painel Vercel use **Project → Settings → Environment Variables** e separe Preview de Production. O site mantém apenas as duas variáveis públicas `VITE_SUPABASE_URL` e `VITE_SUPABASE_ANON_KEY`. Evite tokens privados em qualquer variável VITE.
5. Execute `npm ci`, `npm test`, `npm run test:e2e`, `npm run build` e `npm run api:local`. Use `npm.cmd` no Windows se necessário. Testes automatizados usam PGlite ou mocks. O comando de API local usa o banco configurado, sem fallback à demonstração. Confira saúde, erros sem token, filtros, restrições por unidade e um lançamento fictício antes e após alteração confirmada. Repita a mesma URL na implantação de Preview antes de liberar produção.

| Variável do servidor NotaFlow | Uso |
| --- | --- |
| `NOTAFLOW_DATABASE_URL` | Obrigatória. Modelo `postgresql://nf_api_reader.<ref>:<senha-codificada>@<host-do-pooler>:6543/postgres`. Codifique caracteres especiais da senha. Sem parâmetros de URL. |
| `NOTAFLOW_DB_CA` | CA PEM, se necessária para a cadeia TLS do host. Aceita quebras de linha escapadas. A validação TLS permanece ativa. |
| `NOTAFLOW_TOKEN_SHA256` | Obrigatória. Digest hexadecimal de 64 posições. |
| `NOTAFLOW_ALLOW_ACCESS_KEY`, `NOTAFLOW_ALLOW_PRICES` | Cada campo exige `true` e concessão correspondente. Padrão desativado. |
| `NOTAFLOW_ORIGINS` | Vazia para servidor a servidor. Se necessário, lista de origens exatas separadas por vírgulas, com protocolo e porta, sem barra final. Sem curinga. |
| `NOTAFLOW_LOG_REQUESTS` | `true` habilita registro de rota abstrata, código e duração. Erros internos sempre registram esses metadados. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Opcionais em conjunto para limite distribuído. Use instância separada por ambiente. |

### Privilégios adicionais e revogação

Por padrão o SQL não permite ler preço nem chave. Se houver autorização expressa, conceda apenas a coluna desejada e depois ative sua variável. Para retirar acesso, desative primeiro a variável e revogue o SELECT correspondente. Uma concessão ausente com a opção ligada resulta em erro fechado.

```sql
-- Opcionais e independentes, sujeitos à aprovação.
grant select(unit_price) on public.nf_materials to nf_api_reader;
grant select(access_key) on public.nf_invoices to nf_api_reader;
```

Para rotação, substitua o digest no NotaFlow, publique a configuração e troque o token no proxy coordenadamente. Revogue também acessos a URLs de implantações antigas na Vercel. Para bloqueio imediato do escopo, o administrador pode retirar as unidades autorizadas da tabela privada mediante autorização. Bloquear o login impede novas conexões, mas conexões abertas podem continuar ativas. Para revogar a credencial SQL, encerre as sessões do papel de integração após conferir seus identificadores.

### Controles operacionais

- O CORS valida apenas requisições que trazem Origin. A autenticação continua obrigatória. O HTML chama o proxy na mesma origem.
- Configure no [firewall da Vercel](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting) uma regra de limite por IP abrangendo `/api/v1/`, inclusive tentativas inválidas. Ajuste ao volume de uso do proxy. As regras de borda dependem da implantação.
- Com as duas variáveis Upstash, [a transação Redis](https://upstash.com/docs/redis/features/restapi) contabiliza GET autenticados válidos, incluindo saúde, em janelas fixas de um minuto, até 60 por integração. A chave de contagem expira em 120 segundos. Não armazena dados operacionais. Falha desse serviço configurado resulta em 500. Sem essas variáveis a limitação fica a cargo do firewall. Há ainda limites de URL, paginação e tempo de conexão/consulta.
- Revise a retenção dos logs de acesso e redija parâmetros sensíveis na infraestrutura do proxy e da hospedagem. A função não imprime tokens, parâmetros ou consultas. Verifique [conexões serverless no Supabase](https://supabase.com/docs/guides/database/connecting-to-postgres), [TLS no pg](https://node-postgres.com/features/ssl) e [política de cache da Vercel](https://vercel.com/docs/caching/cache-control-headers).
