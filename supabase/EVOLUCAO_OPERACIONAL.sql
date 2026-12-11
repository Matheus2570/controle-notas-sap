-- NotaFlow 2.7. Banco existente. Conferir DIAGNOSTICO.sql e guardar definições antes de aplicar.
-- Inclui a correção anterior de agrupamento. Não chama as RPCs nem altera dados históricos.
BEGIN;

do $$
begin
  if not exists (
    select 1 from pg_constraint c join pg_attribute a on a.attrelid=c.conrelid and a.attname='material_id'
    where c.conrelid='public.nf_invoice_materials'::regclass and c.contype='u'
      and c.conkey=array[a.attnum]
  ) then raise exception 'Verifique a unicidade de nf_invoice_materials.material_id antes da atualização'; end if;
  if (select count(*) from pg_trigger where not tgisinternal and tgenabled in ('O','A')
      and tgrelid='public.nf_invoice_materials'::regclass
      and tgname in ('nf_link_status_insert','nf_link_status_delete'))<>2
    or not exists (select 1 from pg_trigger where tgrelid='public.nf_materials'::regclass
      and tgname='nf_material_stamp' and tgenabled in ('O','A'))
    or not exists (select 1 from pg_trigger where tgrelid='public.nf_invoices'::regclass
      and tgname='nf_invoice_stamp' and tgenabled in ('O','A')) then
    raise exception 'Verifique os gatilhos fiscais e de atualização antes de prosseguir';
  end if;
  perform auto_created,process,site_id from public.nf_blocks limit 0;
  perform updated_at,block_id,position from public.nf_materials limit 0;
  perform updated_at,access_key from public.nf_invoices limit 0;
end; $$;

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

COMMIT;
