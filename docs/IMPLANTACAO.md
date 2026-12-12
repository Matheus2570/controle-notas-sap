# NotaFlow | Implantação controlada e reversão

## Atualização com a API e os blocos já configurados

Publique por commit e push na branch de produção. A Vercel publica o aplicativo, as funções, a documentação e o HTML. Esta entrega não exige SQL, novo serviço, segredo, regra de rede ou alteração de certificado.

Ao entrar ou atualizar dados, a sessão de administrador usa a leitura completa para identificar grupos sem pendências. O app repete a verificação antes de chamar a RPC existente `nf_close_block` por UUID. Em blocos parciais, altera apenas block_id e position de materiais fora do fluxo pendente. As operações acionam os carimbos e a auditoria habituais. Leituras externas e perfis viewer não fazem manutenção. A limpeza é retomada em nova atualização após falha ou interrupção.

A gravação da NF, a verificação e o encerramento são chamadas separadas. A RPC encerra cada grupo em transação, mas não testa a pendência internamente. Uma alteração simultânea no intervalo pode deixar um item sem bloco. Prefira o primeiro acesso administrativo em horário de pouca movimentação. Verifique o histórico, os totais e os vínculos. Não crie documentos de teste em produção. Reverter o código não recria agrupamentos encerrados.

Confira /api/docs e /api/consulta.html e faça uma leitura com o token autorizado. As seções sobre instalação de banco e migração abaixo se aplicam apenas a versões anteriores ou instalações novas.

## Diagnóstico da versão anterior

O cartão anterior usava a lista completa do bloco para contar e somar. Já o corpo removia notas recebidas e concluídos antes de filtrar. Em um grupo com 3 vínculos e 1 faturado, apareciam 2 linhas e a indicação de 3/4. A visibilidade do cartão também era decidida por materiais que não seriam exibidos. O sufixo fixo reforçava a impressão de capacidade obrigatória. O código anterior já comparava o UUID e usava esse identificador nas chaves React.

O cliente de nuvem removia `auto_group_on_insert` de cadastros e importações. Assim, o banco podia agrupar itens mesmo após a escolha de “Sem bloco”. O encerramento também estava separado em requisições de leitura, desvinculação, exclusão e eventual restauração. Além disso, a interface aceitava respostas antigas de recarga e exibia a numeração gravada no nome. Esses riscos foram corrigidos. A função mais antiga descrita no histórico do repositório reagrupava qualquer material solto. O SQL consolidado já tinha substituído essa varredura no INSERT.

Não foi possível identificar o gatilho efetivamente instalado nem a origem de um vínculo histórico específico. A consulta ao catálogo REST do projeto com a chave pública retornou HTTP 401. O histórico resumido registra “bloco alterado” e pode não conter o UUID anterior. Números antigos, SAP repetido e materiais faturados em um bloco parcialmente aberto não provam mistura.

## Regras da entrega

- A grade usa a lista completa em ordem de posição, criação e UUID. Só recebe índice o bloco com pelo menos um rascunho ou pedido sem vínculo fiscal. A aplicação formata 001, 002 e assim por diante e mantém o nome original para edição. O prefixo automático legado aparece substituído pelo número visual apenas na apresentação. A pesquisa e os filtros vêm depois.
- Os cartões mostram o total pendente e, ao filtrar, o subtotal visível. O cálculo considera UUIDs distintos e arredonda cada linha ao centavo.
- Selecione materiais pendentes antes de criar um bloco manual de qualquer tamanho. Só os ativos são destinos. A sugestão automática considera até quatro por site, processo e etapa, sem limitar notas.
- A seleção de NF por cartão respeita o UUID e os itens solicitados selecionados ou visíveis. Trocar de bloco substitui a seleção no modo simples. “Combinar blocos” mantém a seleção deliberadamente e permite selecionar mais. Na edição a combinação já vem ativa. A chave fiscal é texto e não é truncada. A RPC valida versões, inclui ou edita uma NF pelo UUID e grava todos os vínculos em uma transação. Cada material admite uma única nota. Números de NF iguais podem ter UUIDs diferentes.
- Itens faturados permanecem nas consultas fiscais e saem dos blocos. As três abas do Excel continuam disponíveis.

## Sequência histórica para bancos sem a evolução operacional

1. Obtenha autorização antes de qualquer modificação em produção. Siga o [roteiro de backup manual para Windows](BACKUP-WINDOWS.md) e confira as definições atuais, permissões, políticas e gatilhos. Prepare uma janela sem concorrência para comparar os totais. Trabalhe primeiro em um Supabase de homologação sem registros reais.
2. Rode [DIAGNOSTICO.sql](../supabase/DIAGNOSTICO.sql) em modo de leitura no projeto correto. Arquive as saídas com acesso restrito. Confira FKs, chaves, políticas, índices e funções. A associativa deve ter PK composta `(invoice_id,material_id)`, unicidade de `material_id` e nenhum requisito de coluna `id`. Confira especialmente os gatilhos de status e carimbo, `nf_is_admin`, `nf_guard_linked_status`, as três colunas de agrupamento em `nf_blocks` e possíveis gatilhos personalizados de capacidade. Compare com [BANCO.sql](../supabase/BANCO.sql). Resolva diferenças de schema e privilégios antes de aplicar. O SQL não tenta corrigir dados legados.
3. Com o esquema compatível e autorização, aplique [EVOLUCAO_OPERACIONAL.sql](../supabase/EVOLUCAO_OPERACIONAL.sql) inteiro. O script usa uma transação e inclui a correção anterior de blocos. Não reaplique o arquivo antigo. A atualização mantém a RPC fiscal original compatível, acrescenta `nf_save_invoice_checked` e `nf_apply_selection`, substitui a validação de capacidade por elegibilidade e recompõe as funções de organização, movimentação, ordem e encerramento. Se ausente, o sinalizador `auto_group_on_insert` ganha padrão verdadeiro para preservar o comportamento legado. A migração não executa as funções de negócio. O DDL pode aguardar bloqueios de tabelas.
4. Para habilitar a API, revise e aplique separadamente [API_LEITURA.sql](../supabase/API_LEITURA.sql). Reserve um esquema privado e papel exclusivos. Verifique que esses nomes não pertencem a outro serviço. O único cadastro auxiliar é a lista de UUIDs de unidades autorizadas. As políticas novas se aplicam exclusivamente a `nf_api_reader`. O papel não deve ter associação com outros grupos nem acesso administrativo. Não exponha o esquema privado na Data API do Supabase. Siga [a configuração segura](API.md#configuração-pelo-responsável-do-notaflow) para definir escopo, senha, login e variáveis.
5. Repita o diagnóstico. Compare os totais, pendências e vínculos por UUID. Verifique que existe somente um gatilho de agrupamento após INSERT com tabela de transição, que o antigo gatilho de capacidade não está ativo e que a validação fiscal não contém teto de itens. A ordem de leitura da associativa segue sua PK composta. Confirme que os perfis e as políticas anteriores não mudaram.
6. Uma instalação realmente nova utiliza `BANCO.sql` em vez da migração operacional e depois o script da API se desejado. Nunca use scripts de limpeza, o instalador completo ou o gerador legado `upgrade.py` para atualizar o banco ou cliente atual.

### Se houver divergências históricas

Registre separadamente o UUID do material, bloco atual, NF e os eventos disponíveis. Compare com documentos de origem e backup sob acesso autorizado. Um vínculo fiscal alterado pode mudar o status e os relatórios. Uma movimentação de bloco muda totais, ordem e histórico. Prepare uma proposta individual com estado anterior e desejado, motivo, transação e reversão. Aguarde aprovação expressa por caso. Esta entrega não executa reparos históricos.

## Testes e publicação

Use Node 22, `npm ci`, `npm test`, `npm run test:e2e` e `npm run build`. A suíte de navegador inicia Vite em 4173 com demonstração e em 4174 com Supabase simulado em loopback. A demonstração do proxy utiliza 3100. No Windows usa Edge instalado. Os outros ambientes precisam do Chromium do Playwright. Para demonstração manual, abra um novo PowerShell na pasta do projeto.

```powershell
$env:VITE_SUPABASE_URL=''
$env:VITE_SUPABASE_ANON_KEY=''
npm.cmd run dev -- --host 127.0.0.1
```

Confirme “Modo demonstração” antes de testar. O Vite pode ler credenciais reais de `.env.local` se iniciado normalmente. O script de API local tem configuração própria. Confira o destino de `NOTAFLOW_DATABASE_URL`. Para testar a integração consulte [INTEGRACAO-HTML.md](INTEGRACAO-HTML.md).

Na Vercel mantenha a raiz do repositório, preset Vite, Node 22, build `npm run build` e saída `dist`. Publique a partir do projeto inteiro para incluir `api/`, `server/` e as dependências das funções. Configure as variáveis separadamente por ambiente. A regra de SPA exclui `/api`. Confira também limites de execução e os controles de firewall. Uma cópia isolada da pasta dist contém apenas a parte estática.

Faça primeiro um Preview apontando exclusivamente para homologação. Confirme as sessões admin e viewer, cadastros separados e automáticos, filtros, movimentação, edição simultânea, NF com mais de quatro itens, Excel e o diagnóstico. Confira `/api/docs`, `/api/openapi.yaml`, as três rotas da v1 com e sem token, o filtro por unidade e a atualização da mesma URL após alteração confirmada. Valide TLS, acesso do pooler e limites reais do firewall. Libere produção apenas após aprovação, migração e validação. Não há push, deploy ou SQL de produção automático nesta entrega.

## Reversão

- Antes do COMMIT, interrompa a transação com ROLLBACK se houver erro. Se o editor mantiver a sessão em transação abortada, emita ROLLBACK antes de investigar.
- Após publicação, suspenda novas escritas na janela de manutenção e preserve a base. A API pode ser retirada independentemente. Bloqueie a rota na borda, revogue o token e impeça novas sessões do papel dedicado. Confira conexões existentes e retire as autorizações de leitura com aprovação. O esquema privado vazio e as funções inativas podem permanecer sem apagar dados.
- Confira os tamanhos das NFs e dos blocos antes de reverter a UI. A consulta abaixo identifica os casos que o editor anterior poderia cortar.

```sql
select invoice_id, count(*) from public.nf_invoice_materials
group by invoice_id having count(*)>4;
select block_id, count(*) from public.nf_materials
where block_id is not null group by block_id having count(*)>4;
```

- Com documentos maiores, preserve o modelo ampliado e use uma correção compatível ou mantenha a edição suspensa. Não reintroduza os antigos limites nem trunque associações. Sem incompatibilidades, valide a versão anterior em homologação e restaure o deploy aprovado. Se a reversão estrutural for necessária, restaure em transação as definições de funções, gatilhos e concessões obtidas **do próprio banco antes da mudança**, removendo somente os gatilhos novos conflitantes. Não restaure tabelas sobre registros novos. A coluna adicional pode permanecer. Repita o diagnóstico e compare os vínculos antes de reabrir as escritas.
