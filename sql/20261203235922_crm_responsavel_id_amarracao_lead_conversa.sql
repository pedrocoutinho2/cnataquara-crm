-- CRM CNA · rede · amarração responsável lead <-> conversa por ID (decisões Pedro 03/12/2026)
alter table public.crm_leads add column if not exists responsavel_id uuid references public.crm_usuarios(id);
create index if not exists crm_leads_unidade_responsavel_id on public.crm_leads (unidade, responsavel_id);

create or replace function public.crm_resp_id_por_nome(p_nome text, p_unidade text)
returns uuid language sql stable security definer set search_path to 'public' as $f$
  select min(u.id::text)::uuid
    from crm_usuario_unidades uu join crm_usuarios u on u.id = uu.usuario_id
   where uu.unidade = p_unidade and u.nome = p_nome
  having count(*) = 1
$f$;

update public.crm_leads l
   set responsavel_id = crm_resp_id_por_nome(l.responsavel, l.unidade)
 where l.responsavel is not null and l.responsavel_id is null;

create or replace function public.crm_leads_responsavel_id()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if tg_op = 'UPDATE' and new.responsavel_id is distinct from old.responsavel_id
     or tg_op = 'INSERT' and new.responsavel_id is not null then
    if new.responsavel_id is not null and not exists (
        select 1 from crm_usuario_unidades uu where uu.usuario_id = new.responsavel_id and uu.unidade = new.unidade) then
      raise exception 'responsavel_fora_da_unidade' using errcode = 'P0001';
    end if;
    new.responsavel := (select nome from crm_usuarios where id = new.responsavel_id);
  elsif tg_op = 'INSERT' or new.responsavel is distinct from old.responsavel then
    new.responsavel_id := case when new.responsavel is null then null
                               else crm_resp_id_por_nome(new.responsavel, new.unidade) end;
  end if;
  return new;
end $f$;

drop trigger if exists a02_leads_responsavel_id on public.crm_leads;
create trigger a02_leads_responsavel_id before insert or update of responsavel, responsavel_id
  on public.crm_leads for each row execute function public.crm_leads_responsavel_id();

create or replace function public.crm_wa_lead_responsavel_sync()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
begin
  if new.responsavel_id is not distinct from old.responsavel_id or new.responsavel_id is null then
    return new;
  end if;
  update crm_wa_conversas set atendente_id = new.responsavel_id, atribuicao = 'lead', atribuida_em = now(),
         transf_para = null, transf_de = null, transf_em = null
   where lead_id = new.id and unidade = new.unidade and atendente_id is distinct from new.responsavel_id;
  return new;
end $f$;

drop trigger if exists z_wa_lead_responsavel_sync on public.crm_leads;
create trigger z_wa_lead_responsavel_sync after update of responsavel, responsavel_id
  on public.crm_leads for each row execute function public.crm_wa_lead_responsavel_sync();

create or replace function public.crm_wa_dono_do_lead(p_lead uuid, p_unidade text)
returns uuid language sql stable security definer set search_path to 'public' as $f$
  select l.responsavel_id from crm_leads l where l.id = p_lead and l.unidade = p_unidade
$f$;

create or replace function public.crm_wa_conversa_atribuir()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_dono uuid; v_fixo uuid;
begin
  if new.lead_id is not null then
    v_dono := crm_wa_dono_do_lead(new.lead_id, new.unidade);
    if v_dono is not null then
      new.atendente_id := v_dono; new.atribuicao := 'lead'; new.atribuida_em := now();
      return new;
    end if;
  end if;
  if new.atendente_id is not null then
    new.atribuicao := coalesce(new.atribuicao, 'manual');
    new.atribuida_em := coalesce(new.atribuida_em, now());
    return new;
  end if;
  select atendente_id into v_fixo from crm_wa_contas where id = new.conta_id;
  if v_fixo is not null then
    new.atendente_id := v_fixo; new.atribuicao := 'numero'; new.atribuida_em := now();
    return new;
  end if;
  new.atendente_id := crm_wa_proximo_agente(new.unidade);
  if new.atendente_id is not null then new.atribuicao := 'rodizio'; new.atribuida_em := now(); end if;
  return new;
end $f$;

create or replace function public.crm_wa_conversa_dono_sync()
returns trigger language plpgsql security definer set search_path to 'public' as $f$
declare v_dono uuid;
  v_vinculou boolean := tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id;
  v_mudou_atendente boolean := tg_op = 'UPDATE' and new.atendente_id is distinct from old.atendente_id;
begin
  if new.lead_id is null or not (v_vinculou or v_mudou_atendente) then return new; end if;
  v_dono := crm_wa_dono_do_lead(new.lead_id, new.unidade);
  if v_dono is null then
    if new.atendente_id is not null then
      update crm_leads set responsavel_id = new.atendente_id
       where id = new.lead_id and unidade = new.unidade and responsavel_id is null;
    end if;
  elsif v_dono is distinct from new.atendente_id then
    if v_mudou_atendente and new.atendente_id is not null then
      update crm_leads set responsavel_id = new.atendente_id where id = new.lead_id and unidade = new.unidade;
    else
      update crm_wa_conversas set atendente_id = v_dono, atribuicao = 'lead', atribuida_em = now(),
             transf_para = null, transf_de = null, transf_em = null
       where id = new.id;
    end if;
  end if;
  return new;
end $f$;

drop trigger if exists z_wa_conversa_dono_sync on public.crm_wa_conversas;
create trigger z_wa_conversa_dono_sync after insert or update of atendente_id, lead_id
  on public.crm_wa_conversas for each row execute function public.crm_wa_conversa_dono_sync();

create or replace function public.crm_ve_carteira_toda(p_usuario uuid, p_unidade text)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from crm_usuario_unidades uu
                  where uu.usuario_id = p_usuario and uu.unidade = p_unidade and uu.ativo
                    and (uu.admin or uu.papel in ('coordenacao', 'admin')))
$f$;

create or replace function public.crm_lead_visivel(p_usuario uuid, p_unidade text, p_responsavel_id uuid)
returns boolean language sql stable security definer set search_path to 'public' as $f$
  select crm_ve_carteira_toda(p_usuario, p_unidade)
      or (p_responsavel_id is not null and (p_responsavel_id = p_usuario
          or crm_wa_atende_por(p_usuario, p_responsavel_id, p_unidade)))
$f$;

revoke execute on function public.crm_resp_id_por_nome(text, text), public.crm_ve_carteira_toda(uuid, text),
  public.crm_lead_visivel(uuid, text, uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';