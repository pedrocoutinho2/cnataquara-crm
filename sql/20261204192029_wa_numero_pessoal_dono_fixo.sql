-- Regra (Pedro, 04/12/2026): conversa em número pessoal de consultor (crm_wa_contas.atendente_id preenchido)
-- pertence SEMPRE ao dono do número. Vínculo de lead e troca de responsável do lead não mexem nela.
-- Transferência manual continua possível. Vale para a rede (schema único).

create or replace function public.crm_wa_conversa_atribuir()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_dono uuid; v_fixo uuid;
begin
  select atendente_id into v_fixo from crm_wa_contas where id = new.conta_id;
  if v_fixo is not null then
    new.atendente_id := v_fixo; new.atribuicao := 'numero'; new.atribuida_em := now();
    return new;
  end if;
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
  new.atendente_id := crm_wa_proximo_agente(new.unidade);
  if new.atendente_id is not null then new.atribuicao := 'rodizio'; new.atribuida_em := now(); end if;
  return new;
end $function$;

create or replace function public.crm_wa_conversa_dono_sync()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_dono uuid; v_fixo uuid;
  v_vinculou boolean := tg_op = 'INSERT' or new.lead_id is distinct from old.lead_id;
  v_mudou_atendente boolean := tg_op = 'UPDATE' and new.atendente_id is distinct from old.atendente_id;
begin
  if new.lead_id is null or not (v_vinculou or v_mudou_atendente) then return new; end if;
  select atendente_id into v_fixo from crm_wa_contas where id = new.conta_id;
  if v_fixo is not null then
    -- número pessoal: a conversa não segue o lead; só preenche o responsável do lead se estiver vazio
    if new.atendente_id is not null then
      update crm_leads set responsavel_id = new.atendente_id
       where id = new.lead_id and unidade = new.unidade and responsavel_id is null;
    end if;
    return new;
  end if;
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
end $function$;

create or replace function public.crm_wa_lead_responsavel_sync()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
begin
  if new.responsavel_id is not distinct from old.responsavel_id or new.responsavel_id is null then
    return new;
  end if;
  update crm_wa_conversas c set atendente_id = new.responsavel_id, atribuicao = 'lead', atribuida_em = now(),
         transf_para = null, transf_de = null, transf_em = null
   where c.lead_id = new.id and c.unidade = new.unidade and c.atendente_id is distinct from new.responsavel_id
     and not exists (select 1 from crm_wa_contas ct where ct.id = c.conta_id and ct.atendente_id is not null);
  return new;
end $function$;

notify pgrst, 'reload schema';