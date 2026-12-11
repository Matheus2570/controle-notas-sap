-- ================================================================
-- NOTAFLOW | BANCO FINAL (2.7) - INSTALACAO LIMPA
-- ================================================================
-- UNICO arquivo para criar o banco de um projeto Supabase NOVO.
-- Consolida: CRIAR_BANCO_NOVO + CORRIGIR_ERRO_OLD_NUMBER +
-- ATIVAR_BLOCOS_AUTOMATICOS + ATUALIZAR_FLUXO_PEDIDO_NF +
-- ATUALIZAR_HISTORICO_E_ARMAZENAMENTO.
--
-- O app usa as tabelas nf_* e auth.users do Supabase.
-- Execute UMA VEZ no SQL Editor, num projeto NOVO ou depois de
-- executar APAGAR_TUDO_NOTAFLOW.sql e confirmar o reset.
-- NAO execute os SQLs antigos depois deste arquivo: eles podem
-- substituir funcoes mais recentes por versoes antigas.
--
-- IMPORTANTE: este arquivo NAO EXCLUI registros existentes.
-- Ele tambem NAO cria usuarios/senhas no Supabase Auth.
-- Depois do SQL, crie usuarios em Authentication > Users e
-- promova o admin com o SQL comentado no fim do arquivo.
-- ================================================================
BEGIN;

-- (1) ESTRUTURA, AUTENTICACAO, RLS, REGRAS DE NF E AUDITORIA FINAL
create extension if not exists pgcrypto;

create table if not exists public.nf_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  role text not null default 'viewer' check(role in ('admin','viewer')),
  created_at timestamptz not null default now()
);

create or replace function public.nf_create_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.nf_profiles(user_id,email,role) values(new.id,coalesce(new.email,''),'viewer')
  on conflict(user_id) do update set email=excluded.email;
  return new;
end; $$;
drop trigger if exists nf_profile_signup on auth.users;
create trigger nf_profile_signup after insert on auth.users for each row execute function public.nf_create_profile();
insert into public.nf_profiles(user_id,email,role)
  select id,coalesce(email,''),'viewer' from auth.users on conflict(user_id) do nothing;

create or replace function public.nf_is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.nf_profiles where user_id=(select auth.uid()) and role='admin');
$$;
revoke all on function public.nf_is_admin() from public;
grant execute on function public.nf_is_admin() to authenticated;

create table if not exists public.nf_sites (
 id uuid primary key default gen_random_uuid(),
 name text not null unique check(length(trim(name))>0),
 center_code text not null default '',
 region text not null default '',
 carrier_info text not null default '',
 created_at timestamptz not null default now()
);
create table if not exists public.nf_blocks (
 id uuid primary key default gen_random_uuid(),
 name text not null default 'Novo bloco',
 position int not null default 0,
 created_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id) on delete set null
);
create table if not exists public.nf_materials (
 id uuid primary key default gen_random_uuid(),
 site_id uuid references public.nf_sites(id) on delete restrict,
 requested_on date not null default current_date,
 sap_code text not null default '',
 forms_code text not null default '',
 description text not null default '',
 process text not null default 'indefinido' check(process in ('3d','cnc','outro','indefinido')),
 quantity numeric(12,3) not null default 1 check(quantity>0),
 unit_price numeric(14,2) not null default 0 check(unit_price>=0),
 status text not null default 'rascunho' check(status in ('rascunho','solicitado','nota_recebida','concluido','cancelado')),
 block_id uuid references public.nf_blocks(id) on delete set null,
 position int not null default 0,
 notes text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id) on delete set null,
 constraint nf_material_requires_identifier check(length(trim(sap_code))>0 or length(trim(forms_code))>0)
);
create table if not exists public.nf_invoices (
 id uuid primary key default gen_random_uuid(),
 number text not null check(length(trim(number))>0),
 access_key text not null default '' check(access_key='' or access_key ~ '^[0-9]{44}$'),
 issued_on date not null default current_date,
 notes text not null default '',
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 created_by uuid default auth.uid() references auth.users(id) on delete set null
);
create table if not exists public.nf_invoice_materials (
 invoice_id uuid not null references public.nf_invoices(id) on delete cascade,
 material_id uuid not null unique references public.nf_materials(id) on delete restrict,
 prior_status text not null default 'solicitado',
 added_at timestamptz not null default now(),
 primary key(invoice_id,material_id)
);
create table if not exists public.nf_activity (
 id bigint generated always as identity primary key,
 entity text not null,
 entity_id uuid,
 action text not null,
 summary text not null default '',
 author_id uuid,
 happened_at timestamptz not null default now()
);

create index if not exists nf_materials_date_idx on public.nf_materials(requested_on desc);
create index if not exists nf_materials_sap_idx on public.nf_materials(sap_code);
create index if not exists nf_materials_forms_idx on public.nf_materials(forms_code);
create index if not exists nf_materials_site_idx on public.nf_materials(site_id);
create index if not exists nf_materials_block_idx on public.nf_materials(block_id,position);
create index if not exists nf_activity_time_idx on public.nf_activity(happened_at desc);

create or replace function public.nf_stamp() returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at=now();return new;end;$$;
drop trigger if exists nf_material_stamp on public.nf_materials;
create trigger nf_material_stamp before update on public.nf_materials for each row execute function public.nf_stamp();
drop trigger if exists nf_invoice_stamp on public.nf_invoices;
create trigger nf_invoice_stamp before update on public.nf_invoices for each row execute function public.nf_stamp();

create or replace function public.nf_after_invoice_link() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op='INSERT' then
   update public.nf_materials set status='nota_recebida' where id=new.material_id;
   return new;
 elsif tg_op='DELETE' then
   update public.nf_materials set status=old.prior_status where id=old.material_id;
   return old;
 end if;
 return null;
end;$$;
drop trigger if exists nf_link_status_insert on public.nf_invoice_materials;
create trigger nf_link_status_insert after insert on public.nf_invoice_materials for each row execute function public.nf_after_invoice_link();
drop trigger if exists nf_link_status_delete on public.nf_invoice_materials;
create trigger nf_link_status_delete after delete on public.nf_invoice_materials for each row execute function public.nf_after_invoice_link();

create or replace function public.nf_guard_linked_status() returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op='UPDATE' then
    if exists(select 1 from public.nf_invoice_materials where material_id=new.id) and
       (new.sap_code,new.forms_code,new.description,new.quantity,new.unit_price,new.site_id,new.requested_on) is distinct from
       (old.sap_code,old.forms_code,old.description,old.quantity,old.unit_price,old.site_id,old.requested_on) then
      raise exception 'Material vinculado a nota: desvincule a NF antes de alterar seus dados fiscais';
    end if;
    if new.status is distinct from old.status
       and exists(select 1 from public.nf_invoice_materials where material_id=new.id)
       and new.status not in ('nota_recebida','concluido') then
      raise exception 'Material com nota vinculada: remova a nota antes de voltar o status';
    end if;
  end if;
  if new.status='nota_recebida' and not exists(select 1 from public.nf_invoice_materials where material_id=new.id) then
    raise exception 'Nota recebida só pode ser definida pelo vínculo com uma nota fiscal';
  end if;
  return new;
end;$$;
drop trigger if exists nf_guard_material_status on public.nf_materials;
create trigger nf_guard_material_status before insert or update of status on public.nf_materials
  for each row execute function public.nf_guard_linked_status();

-- Registro de alterações no servidor, inclusive quando os clientes não enviam logs.
-- Auditoria robusta: campos variam entre materials, invoices e blocks.
-- JSONB evita resolução indevida de OLD.number em tabelas sem essa coluna.
create or replace function public.nf_audit()
returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  previous_data jsonb := '{}'::jsonb;
  current_data jsonb := '{}'::jsonb;
  picked jsonb;
  v_id uuid;
  v_action text := lower(tg_op);
  v_subject text := '';
  v_diff text := '';
  v_summary text;
begin
  if tg_op in ('UPDATE','DELETE') then previous_data := to_jsonb(old); end if;
  if tg_op in ('INSERT','UPDATE') then current_data := to_jsonb(new); end if;
  picked := case when tg_op='DELETE' then previous_data else current_data end;
  v_id := nullif(picked->>'id','')::uuid;

  -- Não gerar histórico quando só o carimbo updated_at foi alterado.
  if tg_op='UPDATE' and (previous_data - 'updated_at') = (current_data - 'updated_at') then
    return new;
  end if;

  if tg_table_name='nf_materials' then
    v_subject := concat_ws(' · ',
      case when coalesce(picked->>'sap_code','')<>'' then 'SAP '||left(picked->>'sap_code',35) end,
      case when coalesce(picked->>'forms_code','')<>'' then 'Forms '||left(picked->>'forms_code',35) end
    );
    if v_subject='' then v_subject:='Material'; end if;
    if tg_op='UPDATE' then
      v_diff := concat_ws('; ',
        case when previous_data->>'status' is distinct from current_data->>'status'
          then 'status '||coalesce(previous_data->>'status','—')||' → '||coalesce(current_data->>'status','—') end,
        case when previous_data->>'quantity' is distinct from current_data->>'quantity'
          then 'qtd '||coalesce(previous_data->>'quantity','—')||' → '||coalesce(current_data->>'quantity','—') end,
        case when previous_data->>'unit_price' is distinct from current_data->>'unit_price'
          then 'unitário '||coalesce(previous_data->>'unit_price','—')||' → '||coalesce(current_data->>'unit_price','—') end,
        case when previous_data->>'process' is distinct from current_data->>'process'
          then 'processo '||coalesce(previous_data->>'process','—')||' → '||coalesce(current_data->>'process','—') end,
        case when previous_data->>'block_id' is distinct from current_data->>'block_id'
          then 'bloco alterado' end,
        case when previous_data->>'site_id' is distinct from current_data->>'site_id'
          then 'site alterado' end,
        case when previous_data->>'sap_code' is distinct from current_data->>'sap_code'
          then 'SAP alterado' end,
        case when previous_data->>'forms_code' is distinct from current_data->>'forms_code'
          then 'Forms alterado' end,
        case when previous_data->>'description' is distinct from current_data->>'description'
          then 'descrição editada' end,
        case when previous_data->>'requested_on' is distinct from current_data->>'requested_on'
          then 'data alterada' end,
        case when previous_data->>'notes' is distinct from current_data->>'notes'
          then 'observações editadas' end
      );
      if v_diff='' then return new; end if;
      if previous_data->>'status' is distinct from current_data->>'status' then v_action:='status'; end if;
    end if;
  elsif tg_table_name='nf_invoices' then
    v_subject := 'NF '||coalesce(nullif(picked->>'number',''),'—');
    if tg_op='UPDATE' then
      v_diff := concat_ws('; ',
        case when previous_data->>'number' is distinct from current_data->>'number' then 'número alterado' end,
        case when previous_data->>'issued_on' is distinct from current_data->>'issued_on' then 'data alterada' end,
        case when previous_data->>'access_key' is distinct from current_data->>'access_key' then 'chave alterada' end,
        case when previous_data->>'notes' is distinct from current_data->>'notes' then 'observações editadas' end
      );
      if v_diff='' then return new; end if;
    end if;
  elsif tg_table_name='nf_blocks' then
    v_subject := left(coalesce(nullif(picked->>'name',''),'Bloco'),75);
    if tg_op='UPDATE' then
      v_diff := concat_ws('; ',
        case when previous_data->>'name' is distinct from current_data->>'name' then 'nome alterado' end,
        case when previous_data->>'position' is distinct from current_data->>'position' then 'ordem alterada' end
      );
      if v_diff='' then return new; end if;
    end if;
  else
    if tg_op='DELETE' then return old; end if;
    return new;
  end if;

  v_summary := left(v_subject || case when v_diff<>'' then ' · '||v_diff else '' end, 240);
  insert into public.nf_activity(entity,entity_id,action,summary,author_id)
    values (tg_table_name,v_id,v_action,v_summary,auth.uid());

  if tg_op='DELETE' then return old; end if;
  return new;
end;
$$;

-- Audit only the business entities, never profile/links.
drop trigger if exists nf_audit_materials on public.nf_materials;
create trigger nf_audit_materials after insert or update or delete on public.nf_materials for each row execute function public.nf_audit();
drop trigger if exists nf_audit_invoices on public.nf_invoices;
create trigger nf_audit_invoices after insert or update or delete on public.nf_invoices for each row execute function public.nf_audit();
drop trigger if exists nf_audit_blocks on public.nf_blocks;
create trigger nf_audit_blocks after insert or update or delete on public.nf_blocks for each row execute function public.nf_audit();

-- RLS: viewer lê, admin escreve. Papel nunca é editável pelo usuário via API.
alter table public.nf_profiles enable row level security;
alter table public.nf_sites enable row level security;
alter table public.nf_blocks enable row level security;
alter table public.nf_materials enable row level security;
alter table public.nf_invoices enable row level security;
alter table public.nf_invoice_materials enable row level security;
alter table public.nf_activity enable row level security;

drop policy if exists nf_profiles_self_read on public.nf_profiles;
create policy nf_profiles_self_read on public.nf_profiles for select to authenticated using(user_id=(select auth.uid()));

-- FOR ALL policies: check permissions on both old/new rows.
drop policy if exists nf_sites_read on public.nf_sites;
create policy nf_sites_read on public.nf_sites for select to authenticated using(true);
drop policy if exists nf_sites_write on public.nf_sites;
create policy nf_sites_write on public.nf_sites for all to authenticated using(public.nf_is_admin()) with check(public.nf_is_admin());

drop policy if exists nf_blocks_read on public.nf_blocks;
create policy nf_blocks_read on public.nf_blocks for select to authenticated using(true);
drop policy if exists nf_blocks_write on public.nf_blocks;
create policy nf_blocks_write on public.nf_blocks for all to authenticated using(public.nf_is_admin()) with check(public.nf_is_admin());

drop policy if exists nf_materials_read on public.nf_materials;
create policy nf_materials_read on public.nf_materials for select to authenticated using(true);
drop policy if exists nf_materials_write on public.nf_materials;
create policy nf_materials_write on public.nf_materials for all to authenticated using(public.nf_is_admin()) with check(public.nf_is_admin());

drop policy if exists nf_invoices_read on public.nf_invoices;
create policy nf_invoices_read on public.nf_invoices for select to authenticated using(true);
drop policy if exists nf_invoices_write on public.nf_invoices;
create policy nf_invoices_write on public.nf_invoices for all to authenticated using(public.nf_is_admin()) with check(public.nf_is_admin());

drop policy if exists nf_invoice_materials_read on public.nf_invoice_materials;
create policy nf_invoice_materials_read on public.nf_invoice_materials for select to authenticated using(true);
drop policy if exists nf_invoice_materials_write on public.nf_invoice_materials;
create policy nf_invoice_materials_write on public.nf_invoice_materials for all to authenticated using(public.nf_is_admin()) with check(public.nf_is_admin());

drop policy if exists nf_activity_read on public.nf_activity;
create policy nf_activity_read on public.nf_activity for select to authenticated using(true);
-- audit INSERT by security definer trigger only; direct client writes denied.

-- Supabase Auth usa o papel authenticated. As GRANTs abaixo permitem acesso à API,
-- mas as políticas RLS acima é que determinam quem pode alterar dados.
grant select on public.nf_profiles, public.nf_sites, public.nf_blocks,
  public.nf_materials, public.nf_invoices, public.nf_invoice_materials,
  public.nf_activity to authenticated;
grant insert,update,delete on public.nf_sites, public.nf_blocks, public.nf_materials,
  public.nf_invoices, public.nf_invoice_materials to authenticated;

-- Vínculo único por material. Mantém o bloqueio da NF e valida cada lançamento.
create or replace function public.nf_before_invoice_link()
returns trigger language plpgsql security invoker set search_path = '' as $$
declare v_status text;
begin
  perform 1 from public.nf_invoices where id=new.invoice_id for update;
  if not found then raise exception 'Nota fiscal não encontrada'; end if;
  select status into v_status from public.nf_materials where id=new.material_id for update;
  if not found then raise exception 'Material não encontrado'; end if;
  if v_status <> 'solicitado' then raise exception 'Solicite o material no SAP (status Pedido) antes de vincular a NF'; end if;
  new.prior_status := v_status;
  return new;
end; $$;
drop trigger if exists nf_link_validate on public.nf_invoice_materials;
create trigger nf_link_validate before insert on public.nf_invoice_materials
  for each row execute function public.nf_before_invoice_link();

-- RPC anterior preservada para clientes já publicados. Nada é consolidado pelo número.
create or replace function public.nf_save_invoice(
 p_id uuid, p_number text, p_access_key text, p_issued_on date, p_notes text, p_material_ids uuid[]
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  v_id uuid;
  v_key text := regexp_replace(coalesce(p_access_key,''), '[[:space:]./-]+', '', 'g');
  v_count integer := coalesce(cardinality(p_material_ids),0);
begin
  if not public.nf_is_admin() then raise exception 'Sem permissão'; end if;
  if v_count=0 then raise exception 'Selecione ao menos um material'; end if;
  if (select count(distinct x) from unnest(p_material_ids) x) <> v_count then
    raise exception 'Materiais duplicados ou inválidos na nota';
  end if;
  if length(trim(coalesce(p_number,'')))=0 then raise exception 'Número obrigatório'; end if;
  if coalesce(p_access_key,'')<>'' and v_key !~ '^[0-9]{44}$' then raise exception 'Chave deve ter 44 dígitos'; end if;

  if p_id is null then
    insert into public.nf_invoices(number,access_key,issued_on,notes,created_by)
    values(trim(p_number),v_key,coalesce(p_issued_on,current_date),coalesce(p_notes,''),auth.uid()) returning id into v_id;
  else
    update public.nf_invoices set number=trim(p_number),access_key=v_key,
      issued_on=coalesce(p_issued_on,current_date),notes=coalesce(p_notes,'') where id=p_id returning id into v_id;
    if not found then raise exception 'Nota fiscal não encontrada ou sem permissão'; end if;
    delete from public.nf_invoice_materials where invoice_id=v_id and material_id <> all(p_material_ids);
  end if;
  insert into public.nf_invoice_materials(invoice_id,material_id)
    select v_id, x from unnest(p_material_ids) x
    where not exists (select 1 from public.nf_invoice_materials im where im.invoice_id=v_id and im.material_id=x)
    order by x;
  if (select count(*) from public.nf_invoice_materials where invoice_id=v_id) <> v_count then
    raise exception 'Vínculos incompletos. Atualize e tente novamente.';
  end if;
  return v_id;
end; $$;
revoke all on function public.nf_save_invoice(uuid,text,text,date,text,uuid[]) from public, anon;
grant execute on function public.nf_save_invoice(uuid,text,text,date,text,uuid[]) to authenticated;

-- O novo editor envia o instante da leitura de cada material e da nota.
-- Uma movimentação, nova NF ou edição concorrente invalida o formulário inteiro.
create or replace function public.nf_save_invoice_checked(
 p_id uuid, p_number text, p_access_key text, p_issued_on date, p_notes text,
 p_material_ids uuid[], p_versions jsonb, p_invoice_version timestamptz
) returns uuid language plpgsql security invoker set search_path = '' as $$
declare v_matched integer;
begin
  if not public.nf_is_admin() then raise exception 'Sem permissão'; end if;
  if p_id is not null then
    perform 1 from public.nf_invoices where id=p_id and updated_at=p_invoice_version for update;
    if not found or exists(
      select 1 from public.nf_invoice_materials im where im.invoice_id=p_id
      and not coalesce(p_versions ? im.material_id::text,false)
    ) then raise exception 'A nota foi alterada. Atualize os dados e revise os vínculos.'; end if;
  end if;
  perform m.id from public.nf_materials m
    where m.id=any(p_material_ids) and m.updated_at=(p_versions->>m.id::text)::timestamptz
    order by m.id for update;
  get diagnostics v_matched = row_count;
  if v_matched is distinct from cardinality(p_material_ids) then
    raise exception 'A seleção de materiais mudou. Atualize os dados e revise a nota.';
  end if;
  return public.nf_save_invoice(p_id,p_number,p_access_key,p_issued_on,p_notes,p_material_ids);
end; $$;
revoke all on function public.nf_save_invoice_checked(uuid,text,text,date,text,uuid[],jsonb,timestamptz) from public, anon;
grant execute on function public.nf_save_invoice_checked(uuid,text,text,date,text,uuid[],jsonb,timestamptz) to authenticated;

ALTER TABLE public.nf_blocks
  ADD COLUMN IF NOT EXISTS auto_created boolean NOT NULL DEFAULT false;
ALTER TABLE public.nf_blocks
  ADD COLUMN IF NOT EXISTS process text;
ALTER TABLE public.nf_blocks
  ADD COLUMN IF NOT EXISTS site_id uuid;

ALTER TABLE public.nf_materials
  ADD COLUMN IF NOT EXISTS auto_group_on_insert boolean NOT NULL DEFAULT true;

-- Número livre entre os nomes ATUAIS, inclusive nomes legados com sufixo.
-- O lock é compartilhado por agrupamento, movimentação, encerramento e ordem.
CREATE OR REPLACE FUNCTION public.nf_next_block_name()
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_number integer;
BEGIN
  IF current_user NOT IN ('postgres','service_role') AND NOT public.nf_is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem criar blocos';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(936100, 4204);
  SELECT min(candidate) INTO v_number
  FROM pg_catalog.generate_series(1,(SELECT count(*)::integer+1 FROM public.nf_blocks)) candidate
  WHERE NOT EXISTS (
    SELECT 1 FROM public.nf_blocks b
    WHERE substring(trim(b.name) FROM '(?i)^BLOCO[[:space:]]+([0-9]+)(?:[[:space:]]*[—–-].*)?$')::numeric=candidate
  );
  RETURN 'BLOCO '||lpad(v_number::text,greatest(3,length(v_number::text)),'0');
END;
$$;
REVOKE ALL ON FUNCTION public.nf_next_block_name() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nf_next_block_name() TO authenticated;

-- Não modifica nomes existentes. Impede novas colisões de numeração automática,
-- inclusive entre cadastro manual e automático em sessões concorrentes.
CREATE OR REPLACE FUNCTION public.nf_guard_block_name()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_number numeric;
BEGIN
  IF tg_op='UPDATE' THEN
    IF new.name IS NOT DISTINCT FROM old.name THEN RETURN new; END IF;
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(936100, 4204);
  v_number:=substring(trim(new.name) FROM '(?i)^BLOCO[[:space:]]+([0-9]+)(?:[[:space:]]*[—–-].*)?$')::numeric;
  IF v_number IS NOT NULL AND EXISTS (
    SELECT 1 FROM public.nf_blocks b WHERE b.id<>new.id
    AND substring(trim(b.name) FROM '(?i)^BLOCO[[:space:]]+([0-9]+)(?:[[:space:]]*[—–-].*)?$')::numeric=v_number
  ) THEN
    RAISE EXCEPTION 'Já existe um bloco ativo com este número. Escolha outro nome.';
  END IF;
  RETURN new;
END;
$$;
DROP TRIGGER IF EXISTS nf_guard_block_name_trigger ON public.nf_blocks;
CREATE TRIGGER nf_guard_block_name_trigger
BEFORE INSERT OR UPDATE OF name ON public.nf_blocks
FOR EACH ROW EXECUTE FUNCTION public.nf_guard_block_name();

-- Núcleo compartilhado. NUNCA varre materiais fora da lista explícita de IDs.
-- A ação manual fornece os elegíveis atuais; o trigger fornece só os inseridos.
CREATE OR REPLACE FUNCTION public.nf_group_materials(p_material_ids uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_item record;
  v_block uuid;
  v_slot integer;
  v_position integer;
  v_done integer:=0;
BEGIN
  IF current_user NOT IN ('postgres','service_role') AND NOT public.nf_is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem organizar materiais';
  END IF;
  IF coalesce(cardinality(p_material_ids),0)=0 THEN RETURN 0; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(936100, 4204);
  FOR v_item IN
    SELECT m.id,m.site_id,m.process,m.status FROM public.nf_materials m
    WHERE m.id=ANY(p_material_ids) AND m.block_id IS NULL
      AND m.status IN ('rascunho','solicitado')
      AND NOT EXISTS (SELECT 1 FROM public.nf_invoice_materials im WHERE im.material_id=m.id)
    ORDER BY m.site_id,
      CASE m.process WHEN 'cnc' THEN 0 WHEN '3d' THEN 1 WHEN 'outro' THEN 2 ELSE 3 END,
      m.created_at,m.id
    FOR UPDATE OF m
  LOOP
    v_block:=NULL;
    SELECT b.id,coalesce((SELECT max(x.position)+1 FROM public.nf_materials x WHERE x.block_id=b.id),0)
      INTO v_block,v_slot
    FROM public.nf_blocks b
    WHERE b.auto_created=true AND b.site_id IS NOT DISTINCT FROM v_item.site_id
      AND b.process=v_item.process
      AND (SELECT count(*) FROM public.nf_materials x WHERE x.block_id=b.id) BETWEEN 1 AND 3
      AND NOT EXISTS (
        SELECT 1 FROM public.nf_materials x WHERE x.block_id=b.id AND (
          x.process IS DISTINCT FROM v_item.process OR x.site_id IS DISTINCT FROM v_item.site_id
          OR x.status IS DISTINCT FROM v_item.status
          OR EXISTS (SELECT 1 FROM public.nf_invoice_materials im WHERE im.material_id=x.id)
        )
      )
    ORDER BY b.position,b.created_at,b.id LIMIT 1 FOR UPDATE OF b;
    IF v_block IS NULL THEN
      SELECT coalesce(max(position),-1)+1 INTO v_position FROM public.nf_blocks;
      INSERT INTO public.nf_blocks(name,position,auto_created,process,site_id)
      VALUES(public.nf_next_block_name(),v_position,true,v_item.process,v_item.site_id)
      RETURNING id INTO v_block;
      v_slot:=0;
    END IF;
    UPDATE public.nf_materials SET block_id=v_block,position=v_slot
    WHERE id=v_item.id AND block_id IS NULL;
    v_done:=v_done+1;
  END LOOP;
  RETURN v_done;
END;
$$;
REVOKE ALL ON FUNCTION public.nf_group_materials(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nf_group_materials(uuid[]) TO authenticated;

-- RPC público existente: somente o botão manual chama esta varredura.
CREATE OR REPLACE FUNCTION public.nf_autogroup_materials()
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_ids uuid[];
BEGIN
  IF current_user NOT IN ('postgres','service_role') AND NOT public.nf_is_admin() THEN
    RAISE EXCEPTION 'Somente administradores podem organizar materiais';
  END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(936100, 4204);
  SELECT array_agg(m.id) INTO v_ids FROM public.nf_materials m
  WHERE m.block_id IS NULL AND m.status IN ('rascunho','solicitado')
    AND NOT EXISTS (SELECT 1 FROM public.nf_invoice_materials im WHERE im.material_id=m.id);
  RETURN public.nf_group_materials(v_ids);
END;
$$;
REVOKE ALL ON FUNCTION public.nf_autogroup_materials() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nf_autogroup_materials() TO authenticated;

-- Tabela de transição contém apenas as linhas realmente INSERIDAS nesta operação.
-- ON CONFLICT DO UPDATE não inclui materiais antigos nesta relação.
CREATE OR REPLACE FUNCTION public.nf_autogroup_on_insert()
RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE v_ids uuid[];
BEGIN
  SELECT array_agg(id) INTO v_ids FROM nf_inserted_materials
  WHERE block_id IS NULL AND auto_group_on_insert AND status IN ('rascunho','solicitado');
  IF coalesce(cardinality(v_ids),0)>0 THEN
    PERFORM public.nf_group_materials(v_ids);
  END IF;
  RETURN NULL;
END;
$$;
DROP TRIGGER IF EXISTS nf_autogroup_after_insert ON public.nf_materials;
CREATE TRIGGER nf_autogroup_after_insert AFTER INSERT ON public.nf_materials
REFERENCING NEW TABLE AS nf_inserted_materials
FOR EACH STATEMENT EXECUTE FUNCTION public.nf_autogroup_on_insert();

-- Encerramento atômico: altera SOMENTE block_id e exclui SOMENTE o agrupamento.
-- As notas e nf_invoice_materials continuam vinculadas aos mesmos material_id.
CREATE OR REPLACE FUNCTION public.nf_close_block(p_block_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT public.nf_is_admin() THEN RAISE EXCEPTION 'Somente administradores podem encerrar blocos'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(936100, 4204);
  PERFORM 1 FROM public.nf_blocks WHERE id=p_block_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Bloco não encontrado. Atualize os dados.'; END IF;
  UPDATE public.nf_materials SET block_id=NULL, position=0 WHERE block_id=p_block_id;
  DELETE FROM public.nf_blocks WHERE id=p_block_id;
END;
$$;
REVOKE ALL ON FUNCTION public.nf_close_block(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nf_close_block(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.nf_reorder_blocks(p_block_ids uuid[])
RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
BEGIN
  IF NOT public.nf_is_admin() THEN RAISE EXCEPTION 'Somente administradores podem ordenar blocos'; END IF;
  PERFORM pg_catalog.pg_advisory_xact_lock(936100, 4204);
  IF coalesce(cardinality(p_block_ids),0)<>(SELECT count(*) FROM public.nf_blocks)
    OR (SELECT count(DISTINCT x) FROM unnest(p_block_ids) x)<>(SELECT count(*) FROM public.nf_blocks)
    OR EXISTS(SELECT 1 FROM unnest(p_block_ids) x WHERE NOT EXISTS(SELECT 1 FROM public.nf_blocks b WHERE b.id=x)) THEN
    RAISE EXCEPTION 'A lista de blocos mudou. Atualize os dados.';
  END IF;
  UPDATE public.nf_blocks b SET position=chosen.ord::integer-1
  FROM unnest(p_block_ids) WITH ORDINALITY AS chosen(id,ord)
  WHERE b.id=chosen.id AND b.position IS DISTINCT FROM chosen.ord::integer-1;
END;
$$;
REVOKE ALL ON FUNCTION public.nf_reorder_blocks(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.nf_reorder_blocks(uuid[]) TO authenticated;

-- Restrição de destino substitui o antigo teto dos blocos manuais.
drop trigger if exists nf_guard_block_capacity_trigger on public.nf_materials;
create or replace function public.nf_guard_block_assignment()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  if new.block_id is null then return new; end if;
  if tg_op='UPDATE' then
    if new.block_id is not distinct from old.block_id then return new; end if;
    if old.status not in ('rascunho','solicitado') then
      raise exception 'Somente materiais pendentes podem ser movidos';
    end if;
  end if;
  if new.status not in ('rascunho','solicitado') or
     exists(select 1 from public.nf_invoice_materials where material_id=new.id) then
    raise exception 'Somente materiais pendentes sem nota podem ser agrupados';
  end if;
  perform 1 from public.nf_blocks where id=new.block_id for update;
  if not found then raise exception 'Bloco de destino não encontrado'; end if;
  if exists(select 1 from public.nf_materials where block_id=new.block_id)
     and not exists(
       select 1 from public.nf_materials m where m.block_id=new.block_id
       and m.status in ('rascunho','solicitado') and not exists(
         select 1 from public.nf_invoice_materials im where im.material_id=m.id
       )
     ) then raise exception 'O bloco de destino já não tem pendências'; end if;
  return new;
end; $$;
drop trigger if exists nf_guard_block_assignment_trigger on public.nf_materials;
create trigger nf_guard_block_assignment_trigger before insert or update of block_id on public.nf_materials
  for each row execute function public.nf_guard_block_assignment();

-- Movimentação em lote por UUID, inclusive entre processos e para Sem bloco.
create or replace function public.nf_move_materials(p_material_ids uuid[], p_block_id uuid)
returns integer language plpgsql security invoker set search_path = '' as $$
declare v_count integer; v_start integer := 0;
begin
  if not public.nf_is_admin() then raise exception 'Somente administradores podem mover materiais'; end if;
  if coalesce(cardinality(p_material_ids),0)=0 then return 0; end if;
  perform pg_catalog.pg_advisory_xact_lock(936100, 4204);
  if p_block_id is not null then
    perform 1 from public.nf_blocks where id=p_block_id for update;
    if not found then raise exception 'Bloco de destino não encontrado'; end if;
    select coalesce(max(position),-1)+1 into v_start from public.nf_materials where block_id=p_block_id;
  end if;
  perform m.id from public.nf_materials m where m.id=any(p_material_ids)
    and m.status in ('rascunho','solicitado')
    and not exists(select 1 from public.nf_invoice_materials im where im.material_id=m.id)
    order by m.id for update;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_material_ids) then
    raise exception 'A seleção mudou. Mova somente materiais pendentes, sem nota e sem repetições.';
  end if;
  with moving as (
    select id, row_number() over(order by id)::integer-1 as slot
    from public.nf_materials where id=any(p_material_ids) and block_id is distinct from p_block_id
  )
  update public.nf_materials m set block_id=p_block_id,
    position=case when p_block_id is null then 0 else v_start+moving.slot end
    from moving where moving.id=m.id;
  get diagnostics v_count = row_count;
  return v_count;
end; $$;
revoke all on function public.nf_move_materials(uuid[],uuid) from public, anon;
grant execute on function public.nf_move_materials(uuid[],uuid) to authenticated;

-- O frontend envia versões e IDs no corpo, inclusive em lotes grandes.
-- Uma lista obsoleta não pode mover ou alterar um material que saiu do bloco.
create or replace function public.nf_apply_selection(
  p_material_ids uuid[], p_versions jsonb, p_action text, p_status text, p_block_id uuid
) returns integer language plpgsql security invoker set search_path = '' as $$
declare v_count integer;
begin
  if not public.nf_is_admin() then raise exception 'Sem permissão'; end if;
  if coalesce(cardinality(p_material_ids),0)=0 then raise exception 'Selecione materiais'; end if;
  if p_action='move' then perform pg_catalog.pg_advisory_xact_lock(936100,4204); end if;
  perform m.id from public.nf_materials m where m.id=any(p_material_ids)
    and m.updated_at=(p_versions->>m.id::text)::timestamptz order by m.id for update;
  get diagnostics v_count = row_count;
  if v_count <> cardinality(p_material_ids) then
    raise exception 'Os materiais selecionados mudaram. Atualize os dados e revise a seleção.';
  end if;
  if p_action='move' then
    return public.nf_move_materials(p_material_ids,p_block_id);
  elsif p_action='status' then
    update public.nf_materials set status=p_status where id=any(p_material_ids);
    get diagnostics v_count = row_count;
    if v_count <> cardinality(p_material_ids) then raise exception 'Atualização incompleta'; end if;
    return v_count;
  end if;
  raise exception 'Ação inválida';
end; $$;
revoke all on function public.nf_apply_selection(uuid[],jsonb,text,text,uuid) from public, anon;
grant execute on function public.nf_apply_selection(uuid[],jsonb,text,text,uuid) to authenticated;

-- (3) MEDIDOR REAL DE ARMAZENAMENTO SOMENTE PARA ADMIN
create or replace function public.nf_database_usage_bytes()
returns bigint
language plpgsql security definer stable set search_path = '' as $$
begin
  if auth.uid() is null or not public.nf_is_admin() then
    raise exception 'Apenas administradores podem consultar o tamanho do banco';
  end if;
  return pg_catalog.pg_database_size(pg_catalog.current_database());
end;
$$;
revoke all on function public.nf_database_usage_bytes() from public;
revoke all on function public.nf_database_usage_bytes() from anon;
grant execute on function public.nf_database_usage_bytes() to authenticated;

COMMIT;

-- ================================================================
-- CONFERENCIA OPCIONAL (somente leitura):
-- SELECT table_name FROM information_schema.tables
-- WHERE table_schema='public' AND table_name LIKE 'nf_%'
-- ORDER BY table_name;
--
-- IMPORTANTE - CADASTRAR ADMIN (PASSO SEPARADO):
-- 1. Crie a conta no Supabase > Authentication > Users.
-- 2. Em outra consulta, substitua o email e execute:
-- UPDATE public.nf_profiles SET role = 'admin'
-- WHERE user_id = (
--   SELECT id FROM auth.users
--   WHERE lower(email)=lower('SEU_EMAIL@EXEMPLO.COM')
-- );
-- SELECT email,role FROM public.nf_profiles ORDER BY email;
--
-- Este banco nao preenche automaticamente seus sites/fabricas;
-- cadastre-os na tela Configuracoes do NotaFlow.
-- ================================================================
