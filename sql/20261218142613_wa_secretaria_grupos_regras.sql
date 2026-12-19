-- wa_secretaria_grupos_regras · rede (todas as unidades). 18/12/2026.
-- 1) Conta com cria_lead = false (número da secretaria): o dono fixo do número vence o dono do lead e o rodízio.
-- 2) Conversa em conta com cria_lead = false não mexe no funil (etapa e contato do dia).
-- 3) RPCs dos grupos (token + módulo wa_grupos) e da transferência para o comercial.

create or replace function public.crm_wa_conversa_atribuir()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare v_dono uuid; v_fixo uuid; v_cria_lead boolean;
begin
  new.interno_tipo := crm_wa_interno(new.unidade, new.wa_chave);
  if coalesce(new.dani_teste, false) then
    new.atendente_id := null; new.atribuicao := 'dani'; return new;   -- simulação da Dani: sem dono, sem rodízio
  end if;

  -- 18/12/2026: número fora do funil (secretaria): o dono fixo do número vence tudo; sem dono fixo, fica sem dono (nunca rodízio)
  select atendente_id, cria_lead into v_fixo, v_cria_lead from crm_wa_contas where id = new.conta_id;
  if v_cria_lead is false then
    if new.atendente_id is null then
      new.atendente_id := v_fixo; new.atribuicao := 'numero'; new.atribuida_em := now();
    else
      new.atribuicao := coalesce(new.atribuicao, 'manual'); new.atribuida_em := coalesce(new.atribuida_em, now());
    end if;
    return new;
  end if;

  if new.lead_id is null and new.atendente_id is null and new.interno_tipo is null
     and crm_dani_elegivel(new.unidade, new.conta_id, new.wa_chave) then
    new.dani_status := 'ativa'; new.dani_inicio_em := now(); new.atribuicao := 'dani';
    return new;
  end if;

  -- ordem (Pedro, 14/12/2026): dono do lead > atendente explícito > número fixo > interno (sem rodízio) > rodízio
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
  if v_fixo is not null then
    new.atendente_id := v_fixo; new.atribuicao := 'numero'; new.atribuida_em := now();
    return new;
  end if;
  if new.interno_tipo is not null then
    new.atribuicao := 'interno';   -- fora do rodízio: fica para coordenação/admin
    return new;
  end if;
  new.atendente_id := crm_wa_proximo_agente(new.unidade);
  if new.atendente_id is not null then new.atribuicao := 'rodizio'; new.atribuida_em := now(); end if;
  return new;
end $function$;

create or replace function public.crm_wa_msg_funil()
 returns trigger language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_conv crm_wa_conversas%rowtype;
  v_etapa text; v_resp text; v_nova text; v_autor text;
  v_dia date; v_ini timestamptz; v_fim timestamptz;
begin
  -- mensagem antiga (importação de histórico) não mexe no funil
  if new.wa_timestamp is null or new.wa_timestamp < now() - interval '2 hours' then return new; end if;
  if new.tipo = 'sistema' or coalesce(new.apagada, false) then return new; end if;
  if coalesce(new.origem, '') = 'dani' then return new; end if;
  begin
    select * into v_conv from crm_wa_conversas where id = new.conversa_id;
    if v_conv.lead_id is null then return new; end if;
    -- 18/12/2026: conversa em número fora do funil (secretaria) não mexe em etapa nem em contato do dia
    if exists (select 1 from crm_wa_contas c where c.id = v_conv.conta_id and c.cria_lead is false) then return new; end if;
    select etapa, responsavel into v_etapa, v_resp from crm_leads
      where id = v_conv.lead_id and unidade = v_conv.unidade for update;
    if not found then return new; end if;

    -- 1) etapas de fato, só para a frente
    v_nova := case
      when v_etapa = 'novo' and new.direcao = 'saida' then 'contato_feito'
      when v_etapa = 'contato_feito' and new.direcao = 'entrada' then 'respondeu'
      when v_etapa = 'novo' and new.direcao = 'entrada'
           and exists (select 1 from crm_wa_mensagens m where m.conversa_id = new.conversa_id
                       and m.direcao = 'saida' and coalesce(m.origem, '') <> 'dani' and m.id <> new.id) then 'respondeu'
    end;
    if v_nova is not null then
      update crm_leads set etapa = v_nova, updated_at = now() where id = v_conv.lead_id;
      insert into crm_leads_etapas (lead_id, etapa, autor, unidade)
        values (v_conv.lead_id, v_nova, 'Automático (WhatsApp)', v_conv.unidade);
    end if;

    -- 2) contato do dia: troca dos dois lados no dia = 1 interação de WhatsApp
    v_dia := (new.wa_timestamp at time zone 'America/Sao_Paulo')::date;
    v_ini := v_dia::timestamp at time zone 'America/Sao_Paulo';
    v_fim := v_ini + interval '1 day';
    if exists (select 1 from crm_wa_mensagens m where m.conversa_id = new.conversa_id and m.direcao = 'entrada'
                 and m.wa_timestamp >= v_ini and m.wa_timestamp < v_fim)
       and exists (select 1 from crm_wa_mensagens m where m.conversa_id = new.conversa_id and m.direcao = 'saida'
                 and coalesce(m.origem, '') <> 'dani'
                 and m.wa_timestamp >= v_ini and m.wa_timestamp < v_fim)
       and not exists (select 1 from crm_leads_interacoes i where i.lead_id = v_conv.lead_id
                 and i.data = v_dia and i.tipo = 'whatsapp') then
      select nome into v_autor from crm_usuarios where id = v_conv.atendente_id;
      v_autor := coalesce(v_autor, nullif(v_resp, ''));
      if v_autor is not null then
        insert into crm_leads_interacoes (lead_id, data, autor, tipo, nota, efetivo, unidade, automatico)
          values (v_conv.lead_id, v_dia, v_autor, 'whatsapp',
                  'Conversa pelo WhatsApp (registro automático)', true, v_conv.unidade, true)
          on conflict (lead_id, data) where automatico do nothing;
      end if;
    end if;
  exception when others then
    raise warning 'crm_wa_msg_funil falhou (conversa %): %', new.conversa_id, sqlerrm;
  end;
  return new;
end $function$;

-- unidade da sessão (após crm_exige)
create or replace function public.crm_sessao_unidade(p_token uuid)
 returns text language sql stable security definer set search_path to 'public'
as $$ select unidade from crm_sessoes where token = p_token and expira_em > now() $$;
revoke all on function public.crm_sessao_unidade(uuid) from public, anon, authenticated;

-- lista os grupos (em que o número é admin) das contas da unidade da sessão
create or replace function public.crm_wa_grupos_listar(p_token uuid)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare u crm_usuarios; v_un text;
begin
  u := crm_exige(p_token, 'wa_grupos', 1);
  v_un := crm_sessao_unidade(p_token);
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.ultima_mensagem_em desc nulls last, x.nome) from (
    select g.id, g.nome, g.descricao, g.participantes, g.so_admins_falam, g.ultima_mensagem_em, g.ultima_previa,
           g.nao_lidas, g.conta_id, c.rotulo as conta_rotulo
      from crm_wa_grupos g join crm_wa_contas c on c.id = g.conta_id
     where g.unidade = v_un and c.unidade = v_un and g.sou_admin and g.ativo and c.grupos and c.ativa) x), '[]'::jsonb);
end $$;

-- mensagens de um grupo (paginado por wa_timestamp); abrir zera as não lidas
create or replace function public.crm_wa_grupo_mensagens(p_token uuid, p_grupo uuid, p_antes timestamptz default null, p_limite integer default 50)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare u crm_usuarios; v_un text;
begin
  u := crm_exige(p_token, 'wa_grupos', 1);
  v_un := crm_sessao_unidade(p_token);
  if not exists (select 1 from crm_wa_grupos g where g.id = p_grupo and g.unidade = v_un and g.sou_admin) then
    raise exception 'grupo_nao_encontrado' using errcode = 'P0001';
  end if;
  if p_antes is null then update crm_wa_grupos set nao_lidas = 0 where id = p_grupo and nao_lidas <> 0; end if;
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.wa_timestamp) from (
    select m.id, m.direcao, m.tipo, m.texto, m.midia_mime, m.midia_nome, m.status, m.erro_msg, m.editada, m.apagada,
           m.wa_timestamp, m.autor_nome, m.autor_numero,
           (select nome from crm_usuarios where id = m.autor_id) as autor_crm
      from crm_wa_grupo_mensagens m
     where m.grupo_id = p_grupo and m.unidade = v_un and (p_antes is null or m.wa_timestamp < p_antes)
     order by m.wa_timestamp desc limit least(greatest(coalesce(p_limite, 50), 1), 200)) x), '[]'::jsonb);
end $$;

-- transferência da secretaria para o comercial: lead nasce aqui (ou o que já existe é usado), o consultor
-- recebe uma conversa no NÚMERO PRINCIPAL da unidade, e a conversa da secretaria ganha nota interna.
create or replace function public.crm_wa_transferir_comercial(p_token uuid, p_conversa uuid, p_nome text default null, p_nota text default null)
 returns jsonb language plpgsql security definer set search_path to 'public'
as $$
declare
  u crm_usuarios; v_un text; v crm_wa_conversas%rowtype; v_conta crm_wa_contas%rowtype;
  v_lead uuid; v_cons uuid; v_cons_nome text; v_principal uuid; v_nova uuid; v_nome text; v_num text; d text;
begin
  u := crm_exige(p_token, 'conversas', 2);
  v_un := crm_sessao_unidade(p_token);
  select * into v from crm_wa_conversas where id = p_conversa and unidade = v_un for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada'); end if;
  select * into v_conta from crm_wa_contas where id = v.conta_id;
  if v_conta.cria_lead is not false then return jsonb_build_object('ok', false, 'erro', 'conta_do_funil'); end if;

  select id into v_principal from crm_wa_contas where unidade = v_un and principal and ativa limit 1;
  if v_principal is null then return jsonb_build_object('ok', false, 'erro', 'sem_numero_principal'); end if;

  v_lead := v.lead_id;
  if v_lead is null then
    select id into v_lead from crm_leads where unidade = v_un and wa_chave = v.wa_chave order by created_at desc limit 1;
  end if;
  if v_lead is not null then
    v_cons := crm_wa_dono_do_lead(v_lead, v_un);
  end if;
  if v_cons is null then v_cons := crm_wa_proximo_agente(v_un); end if;
  select nome into v_cons_nome from crm_usuarios where id = v_cons;

  if v_lead is null then
    d := regexp_replace(coalesce(v.wa_id, ''), '\D', '', 'g');
    if length(d) >= 12 and left(d, 2) = '55' then d := substr(d, 3); end if;
    v_num := case length(d) when 11 then '(' || left(d, 2) || ') ' || substr(d, 3, 5) || '-' || right(d, 4)
                            when 10 then '(' || left(d, 2) || ') ' || substr(d, 3, 4) || '-' || right(d, 4) else d end;
    v_nome := coalesce(nullif(trim(p_nome), ''), nullif(v.nome_contato, ''), nullif(v.nome_ia, ''), nullif(v.nome_perfil, ''), 'WhatsApp ' || v_num);
    insert into crm_leads (unidade, nome, nome_auto, whatsapp, etapa, origem, responsavel)
      values (v_un, v_nome, nullif(trim(p_nome), '') is null, v_num, 'novo', 'WhatsApp', v_cons_nome)
      returning id into v_lead;
  end if;
  update crm_wa_conversas set lead_id = v_lead where id = v.id and lead_id is null;

  -- conversa no número principal (o consultor chama por lá)
  select id into v_nova from crm_wa_conversas where conta_id = v_principal and wa_id = v.wa_id;
  if v_nova is null then
    insert into crm_wa_conversas (conta_id, wa_id, numero_e164, wa_chave, nome_perfil, nome_contato, lead_id, atendente_id, atribuicao)
      values (v_principal, v.wa_id, v.numero_e164, v.wa_chave, v.nome_perfil, v.nome_contato, v_lead, v_cons, 'manual')
      returning id into v_nova;
  end if;

  insert into crm_wa_notas (conversa_id, unidade, autor_id, texto)
    values (v.id, v_un, u.id, 'Transferido para o comercial' || coalesce(': ' || v_cons_nome, '') || coalesce(E'\n' || nullif(trim(p_nota), ''), ''));
  if v_cons is not null then
    insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
    values (v_un, v_cons, 'secretaria_comercial', 'Secretaria: contato para o comercial',
            coalesce((select nome from crm_leads where id = v_lead), v.numero_e164) || ' · ' || v.numero_e164
              || coalesce(E'\n' || left(nullif(trim(p_nota), ''), 300), ''),
            v_nova, v_lead,
            case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = v_cons) then 'pendente' else 'sem_numero' end);
  end if;
  return jsonb_build_object('ok', true, 'lead_id', v_lead, 'consultor_id', v_cons, 'consultor_nome', v_cons_nome, 'conversa_comercial_id', v_nova);
end $$;

revoke all on function public.crm_wa_grupos_listar(uuid) from public;
revoke all on function public.crm_wa_grupo_mensagens(uuid, uuid, timestamptz, integer) from public;
revoke all on function public.crm_wa_transferir_comercial(uuid, uuid, text, text) from public;
grant execute on function public.crm_wa_grupos_listar(uuid) to anon, authenticated;
grant execute on function public.crm_wa_grupo_mensagens(uuid, uuid, timestamptz, integer) to anon, authenticated;
grant execute on function public.crm_wa_transferir_comercial(uuid, uuid, text, text) to anon, authenticated;

notify pgrst, 'reload schema';
