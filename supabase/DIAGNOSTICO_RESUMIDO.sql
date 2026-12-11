-- NotaFlow | Etapa 1. Execute a consulta inteira no SQL Editor do projeto existente.
-- Um único SELECT. Não chama RPCs da aplicação nem devolve linhas individuais.
-- Os resultados estruturais são para revisão, sem autorização automática para migrar.
with tabelas(nome) as (
  values ('nf_profiles'), ('nf_sites'), ('nf_blocks'), ('nf_materials'),
         ('nf_invoices'), ('nf_invoice_materials'), ('nf_activity')
), colunas(tabela, campos) as (
  values
    ('nf_profiles', 'user_id role'),
    ('nf_sites', 'id name'),
    ('nf_blocks', 'id name position created_at auto_created process site_id'),
    ('nf_materials', 'id site_id requested_on sap_code forms_code description process quantity unit_price status block_id position created_at updated_at'),
    ('nf_invoices', 'id number access_key issued_on notes updated_at created_by'),
    ('nf_invoice_materials', 'invoice_id material_id prior_status'),
    ('nf_activity', 'id entity entity_id action summary happened_at')
), faltantes as (
  select tabela || '.' || campo as coluna
  from colunas cross join lateral unnest(string_to_array(campos,' ')) as lista(campo)
  where not exists (
    select 1 from information_schema.columns c
    where c.table_schema='public' and c.table_name=tabela and c.column_name=campo
  )
), rotinas as (
  select p.proname, pg_get_function_identity_arguments(p.oid) as argumentos,
         p.prosecdef, md5(p.prosrc) as versao
  from pg_proc p
  where p.pronamespace='public'::regnamespace and p.prokind='f'
    and p.proname in ('nf_is_admin','nf_save_invoice','nf_save_invoice_checked',
      'nf_before_invoice_link','nf_after_invoice_link','nf_guard_linked_status',
      'nf_autogroup_materials','nf_autogroup_on_insert','nf_group_materials',
      'nf_guard_block_capacity','nf_guard_block_assignment','nf_next_block_name',
      'nf_move_materials','nf_apply_selection','nf_reorder_blocks','nf_close_block')
), vinculos as (
  select material_id, count(*) as quantidade
  from public.nf_invoice_materials group by material_id
), verificacoes as (
  select '01. Colunas obrigatórias ausentes' as verificacao,
         coalesce(string_agg(coluna, ', ' order by coluna),'nenhuma') as resultado from faltantes
  union all
  select '02. Tabelas ausentes ou sem RLS',
         coalesce(string_agg(t.nome, ', ' order by t.nome),'nenhuma')
  from tabelas t left join pg_class c
    on c.relnamespace='public'::regnamespace and c.relname=t.nome and c.relkind in ('r','p')
  where c.relrowsecurity is not true
  union all
  select '03. Agrupamento automático configurável',
         case when exists(select 1 from information_schema.columns where table_schema='public'
           and table_name='nf_materials' and column_name='auto_group_on_insert')
           then 'coluna presente' else 'coluna ausente' end
  union all
  select '04. Chaves e vínculos da associativa',
         coalesce(string_agg(pg_get_constraintdef(oid),' | ' order by conname),'nenhuma')
  from pg_constraint where conrelid='public.nf_invoice_materials'::regclass and contype in ('p','u','f')
  union all
  select '05. Materiais com múltiplos vínculos fiscais',count(*)::text from vinculos where quantidade>1
  union all
  select '06. Vínculos sem material ou sem nota',count(*)::text
  from public.nf_invoice_materials l
  left join public.nf_materials m on m.id=l.material_id
  left join public.nf_invoices n on n.id=l.invoice_id
  where m.id is null or n.id is null
  union all
  select '07. Materiais apontando para bloco inexistente',count(*)::text
  from public.nf_materials m left join public.nf_blocks b on b.id=m.block_id
  where m.block_id is not null and b.id is null
  union all
  select '08. Status incompatível com o vínculo fiscal',count(*)::text
  from public.nf_materials m left join vinculos v on v.material_id=m.id
  where (m.status='nota_recebida' and v.material_id is null)
     or (m.status not in ('nota_recebida','concluido') and v.material_id is not null)
  union all
  select '09. Objetos de integração já existentes',
         concat('papel=',exists(select 1 from pg_roles where rolname='nf_api_reader'),
                ', esquema=',exists(select 1 from pg_namespace where nspname='nf_api_private'))
  union all
  select '10. Gatilho em ' || c.relname || ' / ' || t.tgname,
         concat('estado=',t.tgenabled,', função=',t.tgfoid::regprocedure,
           ', linhas novas=',coalesce(t.tgnewtable::text,'-'))
  from pg_trigger t join pg_class c on c.oid=t.tgrelid
  where not t.tgisinternal and c.relnamespace='public'::regnamespace
    and c.relname in ('nf_materials','nf_invoices','nf_invoice_materials','nf_blocks')
  union all
  select '11. Função ' || proname || '(' || argumentos || ')',
         concat(case when prosecdef then 'definer' else 'invoker' end, ' / versão ', versao)
  from rotinas
  union all
  select '12. Políticas em ' || tablename,
         string_agg(policyname || ' (' || cmd || ')',', ' order by policyname)
  from pg_policies where schemaname='public' and tablename in (select nome from tabelas)
  group by tablename
)
select verificacao,resultado from verificacoes order by verificacao;
