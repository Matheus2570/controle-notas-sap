-- Integração opcional. Aplicar separadamente, após a conferência de DIAGNOSTICO.sql.
-- O papel nasce SEM login e SEM unidades. Ativação e concessões opcionais em docs/API.md.
begin;
do $$
begin
  if not exists (select 1 from pg_roles where rolname='nf_api_reader') then
    create role nf_api_reader nologin noinherit;
  elsif not exists (select 1 from pg_namespace where nspname='nf_api_private') or exists (
    select 1 from pg_roles r where r.rolname='nf_api_reader' and
      (r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication or r.rolinherit
       or exists(select 1 from pg_auth_members where member=r.oid))
  ) then
    raise exception 'Verifique o papel nf_api_reader existente antes de continuar';
  end if;
  if (select count(*) from pg_class c join pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname in ('nf_materials','nf_sites','nf_invoices','nf_invoice_materials')
        and c.relrowsecurity and not has_table_privilege('nf_api_reader',c.oid,'INSERT,UPDATE,DELETE,TRUNCATE')
        and not has_any_column_privilege('nf_api_reader',c.oid,'INSERT,UPDATE')) <> 4 then
    raise exception 'RLS ou privilégios de escrita incompatíveis';
  end if;
end; $$;

-- Lista de autorização, sem cópia de materiais nem FK que afete a operação.
create schema if not exists nf_api_private;
revoke all on schema nf_api_private from public,anon,authenticated;
create table if not exists nf_api_private.allowed_sites(site_id uuid primary key);
alter table nf_api_private.allowed_sites enable row level security;
revoke all on nf_api_private.allowed_sites from public,anon,authenticated;
grant usage on schema nf_api_private,public to nf_api_reader;
grant select(site_id) on nf_api_private.allowed_sites to nf_api_reader;
drop policy if exists nf_api_read_sites_scope on nf_api_private.allowed_sites;
create policy nf_api_read_sites_scope on nf_api_private.allowed_sites for select to nf_api_reader using(true);

-- Somente colunas do contrato básico. Sem chave, preço, perfil, notas livres ou histórico.
grant select(id,site_id,sap_code,forms_code,description,process,quantity,status,requested_on,block_id,updated_at)
  on public.nf_materials to nf_api_reader;
grant select(id,name) on public.nf_sites to nf_api_reader;
grant select(invoice_id,material_id) on public.nf_invoice_materials to nf_api_reader;
grant select(id,number,issued_on,updated_at) on public.nf_invoices to nf_api_reader;

-- Políticas novas, exclusivas deste papel. As políticas do aplicativo permanecem intactas.
drop policy if exists nf_api_sites on public.nf_sites;
create policy nf_api_sites on public.nf_sites for select to nf_api_reader
  using(id in (select site_id from nf_api_private.allowed_sites));
drop policy if exists nf_api_materials on public.nf_materials;
create policy nf_api_materials on public.nf_materials for select to nf_api_reader
  using(site_id in (select site_id from nf_api_private.allowed_sites));
drop policy if exists nf_api_links on public.nf_invoice_materials;
create policy nf_api_links on public.nf_invoice_materials for select to nf_api_reader
  using(exists(select 1 from public.nf_materials m where m.id=material_id));
drop policy if exists nf_api_invoices on public.nf_invoices;
create policy nf_api_invoices on public.nf_invoices for select to nf_api_reader
  using(exists(select 1 from public.nf_invoice_materials im where im.invoice_id=nf_invoices.id));

commit;
