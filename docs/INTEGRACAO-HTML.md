# NotaFlow no navegador | Guia para o operador e o Copilot

## Primeira consulta

1. Abra https://controle-notas-sap.vercel.app/api/docs e escolha “Baixar HTML”. Também é possível abrir https://controle-notas-sap.vercel.app/api/consulta.html diretamente.
2. Abra o arquivo salvo com dois cliques num Edge ou Chrome atual. Confira a origem do arquivo. Não use cópias alteradas por terceiros. Não é necessário instalar nada ou iniciar um servidor.
3. Receba o token de leitura por canal privado. Cole só o valor em “Token de leitura” e clique em “Conectar”. Não salve a senha no navegador. O token é diferente da senha do NotaFlow, da chave fiscal e do hash SHA-256.
4. Sem filtros, a consulta traz todos os lançamentos autorizados. Clique em Próxima para navegar. Para restringir, informe Forms, SAP ou ambos e clique em Atualizar. Preserve zeros. Expanda a resposta JSON para ver todos os campos da página.
5. Escolha 30, 60 ou 120 segundos ou desligue a atualização automática. O padrão é 60 segundos após terminar cada ciclo. Novos filtros só entram em vigor ao clicar em Atualizar. Use Desconectar ao terminar.

Não envie token, dados da empresa, respostas reais ou capturas com informações privadas ao Copilot. Forneça apenas um HTML sem segredos ou dados comerciais, o objetivo desejado e o prompt em https://controle-notas-sap.vercel.app/api/copilot.txt. Se o Copilot não abrir links, copie este guia e a especificação pública. Nenhum acesso ao repositório é necessário.

## Referência da versão 1.0.0

Base https://controle-notas-sap.vercel.app/api/v1
Documentação https://controle-notas-sap.vercel.app/api/docs
OpenAPI https://controle-notas-sap.vercel.app/api/openapi.yaml

- GET /health retorna success e status "ok" quando a leitura está disponível.
- GET /pecas retorna {success:true, data:[...], pagination:{page,limit,total}}. Uma consulta sem resultados retorna lista vazia com HTTP 200.
- GET /pecas/{id} usa UUID do material e retorna {success:true, data:{...}}. Ausente ou fora do escopo retorna 404.
- As três rotas exigem Authorization: Bearer <token> e fazem nova leitura. OPTIONS é automático no navegador. Não há gravação nem envio de alterações pelo servidor ao cliente.
- Apenas /pecas aceita parâmetros. Combine com URLSearchParams sem repetir nem enviar valores vazios. Todos os filtros precisam coincidir. Limite da URL de 2.048 caracteres.
- codigo_forms, codigo_sap e numero_nf exigem texto exato de até 80 caracteres. unidade exige nome exato de até 120. descricao busca trecho literal de até 150, ignorando caixa, com acentos. id e unidade_id exigem UUID. processo aceita cnc, 3d, outro ou indefinido. status aceita um valor da lista abaixo.
- page vai de 1 a 10.000, padrão 1. limit vai de 1 a 100, padrão 50. A ordem é pelo UUID. Cada página lê o estado confirmado daquele momento. Se o total mudar ou houver duplicatas, reinicie o ciclo. Não há garantia de uma única fotografia entre páginas. Para mais de um milhão de registros, particione por unidade ou processo.

## Como interpretar os dados

- id identifica o lançamento. codigo_forms, codigo_sap e descricao são textos opcionais. Códigos podem se repetir. processo identifica o processo produtivo. quantidade é numérica. unidade contém id e nome quando disponíveis.
- status aceita a_pedir (rascunho), pedido (solicitado no SAP), nota_recebida (recebimento fiscal), concluido (conclusão operacional) e cancelado. Pendência de bloco exige a_pedir ou pedido e nota_fiscal nula. bloco_atual contém apenas id ou é null.
- nota_fiscal é null sem vínculo. Quando presente, contém id, numero, chave_acesso e data_emissao. Use o UUID da NF para agrupar seus materiais. A chave de 44 dígitos pode ser nula. Nunca converta códigos, número da nota ou chave em números.
- valor_unitario e valor_total são números em reais se autorizados. O total arredonda quantidade vezes preço ao centavo por linha. Null significa indisponível. Zero é válido.
- pedido.data_solicitacao é a data informada no cadastro. pedido.numero e envio.confirmado, envio.destino e envio.data_envio permanecem nulos. Nenhum status comprova entrega física. Preserve datas civis AAAA-MM-DD. atualizado_em indica a atualização mais recente do material ou da nota em UTC e não é um cursor de sincronização.

## Adaptação em JavaScript

O HTML de demonstração contém uma implementação completa, incluindo cancelamento e tratamento de erros. Esta função independente pode ser chamada dentro do script do seu HTML. Passe o token de um campo de senha em memória e um objeto de filtros, por exemplo {processo:'cnc'}. Não defina o endereço de destino por parâmetro externo.

```js
async function consultarPecas(token, filtros = {}) {
  const itens = new Map();
  let total;
  for (let page = 1; page <= 10000; page++) {
    const url = new URL('https://controle-notas-sap.vercel.app/api/v1/pecas');
    for (const [nome, valor] of Object.entries(filtros)) {
      if (valor != null && String(valor).trim()) url.searchParams.set(nome, String(valor).trim());
    }
    url.searchParams.set('page', page);
    url.searchParams.set('limit', 100);
    const r = await fetch(url, {
      headers: {Authorization: 'Bearer ' + token}, credentials: 'omit',
      cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(20000)
    });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), {
      status: r.status, retryAfter: Number(r.headers.get('Retry-After')) || 60
    });
    const {data, pagination: p} = await r.json();
    total ??= p.total;
    for (const m of data) itens.set(m.id, m);
    if (p.total !== total || itens.size !== Math.min(page * p.limit, total))
      throw new Error('Lista alterada. Repita a consulta.');
    if (itens.size === total) return [...itens.values()];
    await new Promise(resolve => setTimeout(resolve, 1100));
  }
  throw new Error('Refine os filtros para reduzir a quantidade de páginas.');
}
```

Atualize sua tabela ou relatório somente com o conjunto completo, usando textContent. Programe o próximo ciclo com setTimeout ao terminar o anterior. Não execute requisições em paralelo a cada tecla. Uma consulta de 230 itens consome três GETs. Prefira filtros e intervalos maiores para grandes volumes. As abas em segundo plano podem sofrer atrasos. Com a página fechada não há atualização.

## Erros e segurança

A API responde com {success:false,error:{code,message}} quando possível. Em 400 corrija os filtros. Em 401 descarte a credencial e peça nova conexão. Em 403 verifique origem e permissões. Em 404 confira o UUID. Em 405 use GET. Em 429 respeite Retry-After em segundos e espere pelo menos 60 segundos se ausente. O limitador compartilhado opcional admite 60 GETs válidos por minuto quando habilitado. Podem existir limites da hospedagem. Em timeout, rede ou 5xx aumente o intervalo progressivamente e sinalize falha. Nunca trate uma falha como ausência de materiais.

“Failed to fetch” pode indicar rede, certificado ou CORS. Tente o link oficial hospedado. Não desative proteções do navegador. Um arquivo local normalmente envia Origin: null. Outros documentos também podem enviar essa origem. O servidor permite a consulta local com Bearer explícito e sem cookies. Não use mode no-cors, cabeçalhos extras ou credenciais automáticas. Sites HTTP/HTTPS externos continuam sujeitos às origens configuradas.

Use apenas HTML revisado e confiável. Scripts executados na página e extensões com acesso podem ler a credencial e a resposta. Não guarde tokens em código, links, console, cookies ou armazenamento do navegador. O HTML oficial restringe a conexão ao domínio da API. Desconectar limpa a aba. O token existente continua válido para quem possuir uma cópia, com o mesmo escopo de unidades e campos. Não há revogação individual nem validade automática. A rotação do token afeta as integrações que o compartilham. Se o operador não puder ter esse acesso, mantenha o token em backend autenticado, como no exemplo opcional para servidores do projeto.
