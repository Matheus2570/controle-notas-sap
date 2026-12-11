-- Somente leitura. Salve os resultados em local restrito antes e depois.
begin transaction read only;

-- Ambiente, colunas, PK, FKs, chaves únicas e validações.
select current_database(),current_user;
select table_name,column_name,data_type,is_nullable,column_default
from information_schema.columns where table_schema='public' and table_name like 'nf\_%'
order by table_name,ordinal_position;

select conrelid::regclass as tabela,conname,pg_get_constraintdef(oid) as regra
from pg_constraint where connamespace='public'::regnamespace and conrelid::regclass::text like '%nf\_%'
order by 1,2;
select tablename,indexname,indexdef from pg_indexes
where schemaname='public' and tablename like 'nf\_%' order by 1,2;
select relname,relrowsecurity,relforcerowsecurity from pg_class
where relnamespace='public'::regnamespace and relkind='r' and relname like 'nf\_%' order by 1;
select schemaname,tablename,policyname,roles,cmd,qual,with_check from pg_policies
where (schemaname='public' and tablename like 'nf\_%') or schemaname='nf_api_private' order by 1,2,3;

-- Capture as definições e as permissões para eventual reversão.
select p.oid::regprocedure as rotina,p.proacl,pg_get_functiondef(p.oid) as definicao
from pg_proc p where p.pronamespace='public'::regnamespace and p.proname like 'nf\_%'
and p.prokind='f' order by 1;
select tgrelid::regclass as tabela,tgname,tgenabled,pg_get_triggerdef(oid) as definicao
from pg_trigger where not tgisinternal and tgrelid::regclass::text like '%nf\_%' order by 1,2;

-- Quantidades para comparar em janela sem alterações concorrentes.
select (select count(*) from public.nf_sites) as sites,
       (select count(*) from public.nf_profiles) as perfis,
       (select count(*) from public.nf_blocks) as blocos,
       (select count(*) from public.nf_materials) as materiais,
       (select count(*) from public.nf_invoices) as notas,
       (select count(*) from public.nf_invoice_materials) as vinculos,
       (select count(*) from public.nf_activity) as eventos;

-- Não pressupõe id na associativa. As próximas quatro consultas devem retornar zero anomalias.
select material_id,count(*) as vinculos from public.nf_invoice_materials
group by material_id having count(*)>1;
select im.invoice_id,im.material_id from public.nf_invoice_materials im
left join public.nf_invoices i on i.id=im.invoice_id
left join public.nf_materials m on m.id=im.material_id
where i.id is null or m.id is null;
select m.id,m.block_id from public.nf_materials m left join public.nf_blocks b on b.id=m.block_id
where m.block_id is not null and b.id is null;
select m.id,m.status from public.nf_materials m
where (m.status='nota_recebida' and not exists(select 1 from public.nf_invoice_materials l where l.material_id=m.id))
or (m.status not in ('nota_recebida','concluido') and exists(select 1 from public.nf_invoice_materials l where l.material_id=m.id));

-- Compara o total associado com a grade operacional. Uma NF parcial é válida.
with itens as (
  select m.id,m.block_id,round(m.quantity*m.unit_price,2) as valor,
    m.status in ('rascunho','solicitado') and not exists(
      select 1 from public.nf_invoice_materials l where l.material_id=m.id
    ) as pendente
  from public.nf_materials m
), resumo as (
  select b.id,b.name,b.position,b.created_at,count(i.id) as total,
    count(i.id) filter(where i.pendente) as pendentes,
    coalesce(sum(i.valor),0) as valor_total,
    coalesce(sum(i.valor) filter(where i.pendente),0) as valor_pendente
  from public.nf_blocks b left join itens i on i.block_id=b.id group by b.id
)
select *,case when pendentes>0 then count(*) filter(where pendentes>0)
  over(order by position,created_at,id) end as indice_visual
from resumo order by position,created_at,id;

-- Para conferir um caso, filtre pelo UUID real. A repetição de SAP/número é permitida.
select m.block_id,m.id as material_id,m.status,im.invoice_id,im.added_at,m.updated_at
from public.nf_materials m left join public.nf_invoice_materials im on im.material_id=m.id
where m.block_id is not null -- and m.block_id='UUID_A_CONFERIR'::uuid
order by m.block_id,m.id;

-- Antes da implantação os objetos novos podem estar ausentes.
select to_regprocedure('public.nf_save_invoice_checked(uuid,text,text,date,text,uuid[],jsonb,timestamptz)') as editor,
       to_regprocedure('public.nf_close_block(uuid)') as encerramento,
       to_regclass('nf_api_private.allowed_sites') as escopo;
select rolname,rolcanlogin,rolinherit,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,
       has_table_privilege(rolname,'public.nf_materials','UPDATE,INSERT,DELETE,TRUNCATE') as grava,
       has_column_privilege(rolname,'public.nf_invoices','access_key','SELECT') as le_chave,
       has_column_privilege(rolname,'public.nf_materials','unit_price','SELECT') as le_preco
from pg_roles where rolname='nf_api_reader';

commit;
