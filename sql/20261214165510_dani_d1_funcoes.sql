-- Dani D1 · funções e triggers · base gpnwmsnayrqjcmhqrtpx (CRM CNA) · escopo: rede
-- Com dani_ativa = false em todo lugar, as mudanças de comportamento imediatas são:
--   números internos (contas, equipe, crm_wa_internos, parceiros) ficam FORA do rodízio e não viram lead automático;
--   atribuição da conversa nova passa a decidir o dono do lead antes do número fixo (Pedro, 14/12/2026).

-- 1. Número interno? ('conta' | 'equipe' | 'interno' | 'parceiro' | null)
create or replace function public.crm_wa_interno(p_unidade text, p_wa_chave text)
returns text language plpgsql stable security definer set search_path to 'public' as $$
begin
  if p_wa_chave is null or p_wa_chave = '' then return null; end if;
  if exists (select 1 from crm_wa_contas c where crm_wa_chave(c.numero_e164) = p_wa_chave) then return 'conta'; end if;
  if exists (select 1 from crm_usuario_whatsapp w where w.wa_chave = p_wa_chave) then return 'equipe'; end if;
  if exists (select 1 from crm_wa_internos i where i.unidade = p_unidade and i.wa_chave = p_wa_chave) then return 'interno'; end if;
  if exists (select 1 from crm_parceiros p where p.unidade = p_unidade
               and (crm_wa_chave(p.telefone) = p_wa_chave or crm_wa_chave(p.portal_whatsapp) = p_wa_chave)) then return 'parceiro'; end if;
  if exists (select 1 from crm_parceiros_contatos c where c.unidade = p_unidade and crm_wa_chave(c.telefone) = p_wa_chave) then return 'parceiro'; end if;
  return null;
end $$;

-- 2. Conversa nova entra na Dani?
create or replace function public.crm_dani_elegivel(p_unidade text, p_conta uuid, p_wa_chave text)
returns boolean language plpgsql stable security definer set search_path to 'public' as $$
begin
  if p_wa_chave is null or p_wa_chave = '' then return false; end if;
  if not coalesce((select dani_ativa from crm_wa_contas where id = p_conta and unidade = p_unidade), false) then return false; end if;
  if not coalesce((select lower(valor) = 'true' from crm_configs where unidade = p_unidade and chave = 'dani_ativa'), false) then return false; end if;
  if crm_wa_interno(p_unidade, p_wa_chave) is not null then return false; end if;
  if exists (select 1 from crm_wa_optout o where o.unidade = p_unidade and o.wa_chave = p_wa_chave) then return false; end if;
  if exists (select 1 from crm_leads l where l.unidade = p_unidade and l.wa_chave = p_wa_chave) then return false; end if;
  if exists (select 1 from crm_leads_arquivo a where a.unidade = p_unidade and a.lead ->> 'wa_chave' = p_wa_chave) then return false; end if;
  return true;
end $$;

-- 3. Atribuição da conversa nova: Dani primeiro; dono do lead antes do número fixo; interno fora do rodízio
create or replace function public.crm_wa_conversa_atribuir()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v_dono uuid; v_fixo uuid;
begin
  new.interno_tipo := crm_wa_interno(new.unidade, new.wa_chave);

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
  select atendente_id into v_fixo from crm_wa_contas where id = new.conta_id;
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

-- 4. Lead automático do WhatsApp não nasce para número interno (equipe e parceiros entram no filtro)
create or replace function public.crm_leads_wa_oculto()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare k text;
begin
  if coalesce(new.nome_auto, false) and new.origem = 'WhatsApp' then
    k := crm_wa_chave(new.whatsapp);
    if exists (select 1 from crm_wa_ocultos o where o.unidade = new.unidade and o.wa_chave = k)
       or crm_wa_interno(new.unidade, k) is not null then
      return null;
    end if;
  end if;
  return new;
end $function$;

-- 5. Funil pelo WhatsApp ignora mensagem da Dani (não é contato do consultor nem muda etapa)
create or replace function public.crm_wa_msg_funil()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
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

-- 6. Mensagem em conversa com Dani ativa: entrada enfileira (rajada de 20 s); saída humana tira a Dani para sempre
create or replace function public.crm_dani_msg()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare v crm_wa_conversas%rowtype;
begin
  if new.tipo = 'sistema' then return new; end if;
  begin
    select * into v from crm_wa_conversas where id = new.conversa_id;
    if v.dani_status is distinct from 'ativa' then return new; end if;

    if new.direcao = 'entrada' then
      insert into crm_dani_jobs (unidade, conversa_id, executar_apos)
        values (v.unidade, v.id, now() + interval '20 seconds')
        on conflict (conversa_id) where status = 'pendente'
        do update set executar_apos = excluded.executar_apos, updated_at = now();
    elsif coalesce(new.origem, 'humano') <> 'dani' then
      update crm_wa_conversas
         set dani_status = 'encerrada_humano', dani_fim_em = now(), dani_motivo_fim = 'humano_respondeu',
             atribuicao  = case when atendente_id is null
                                then case when new.autor_id is not null then 'manual' else 'rodizio' end
                                else atribuicao end,
             atendente_id = coalesce(atendente_id, new.autor_id,
                                     (select c.atendente_id from crm_wa_contas c where c.id = crm_wa_conversas.conta_id),
                                     crm_wa_proximo_agente(unidade)),
             atribuida_em = coalesce(atribuida_em, now())
       where id = v.id;
      update crm_dani_jobs set status = 'descartado', updated_at = now()
       where conversa_id = v.id and status = 'pendente';
    end if;
  exception when others then
    raise warning 'crm_dani_msg falhou (conversa %): %', new.conversa_id, sqlerrm;
  end;
  return new;
end $function$;

drop trigger if exists z_dani_msg on public.crm_wa_mensagens;
create trigger z_dani_msg after insert on public.crm_wa_mensagens
  for each row execute function public.crm_dani_msg();

-- 7. Grava/atualiza a ficha a partir da qualificação (só service_role)
create or replace function public.crm_dani_salvar_lead(p_conversa uuid, p_dados jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare v crm_wa_conversas%rowtype; v_lead uuid; v_disp smallint[]; v_nome text;
begin
  select * into v from crm_wa_conversas where id = p_conversa for update;
  if not found then raise exception 'nao_encontrado'; end if;

  if jsonb_typeof(p_dados -> 'disponibilidade') = 'array' then
    select array_agg(x::smallint) into v_disp from jsonb_array_elements_text(p_dados -> 'disponibilidade') x;
  end if;
  v_nome := nullif(trim(p_dados ->> 'nome'), '');

  if v.lead_id is null then
    insert into crm_leads (unidade, nome, nome_auto, whatsapp, origem, etapa, data_entrada,
                           curso, idade, nome_aluno, responsavel_legal, para_quem, contato_idioma, escola,
                           curso_anterior, disponibilidade, turno_desejado,
                           dani_atendido_em, dani_resumo, dani_qualificacao_completa)
    values (v.unidade, coalesce(v_nome, nullif(v.nome_perfil, ''), 'Contato WhatsApp'), v_nome is null,
            v.numero_e164, 'WhatsApp', 'novo', (now() at time zone 'America/Sao_Paulo')::date,
            nullif(p_dados ->> 'curso', ''), nullif(p_dados ->> 'idade', '')::smallint,
            nullif(p_dados ->> 'nome_aluno', ''), nullif(p_dados ->> 'responsavel_legal', ''),
            nullif(p_dados ->> 'para_quem', ''), nullif(p_dados ->> 'contato_idioma', ''),
            nullif(p_dados ->> 'escola', ''), nullif(p_dados ->> 'curso_anterior', ''),
            v_disp, nullif(p_dados ->> 'turno_desejado', ''),
            now(), nullif(p_dados ->> 'resumo', ''), coalesce((p_dados ->> 'qualificacao_completa')::boolean, false))
    returning id into v_lead;
    if v_lead is null then raise exception 'lead_nao_criado'; end if;
    update crm_wa_conversas set lead_id = v_lead where id = v.id;
  else
    v_lead := v.lead_id;
    update crm_leads set
      nome              = coalesce(v_nome, nome),
      nome_auto         = case when v_nome is not null then false else nome_auto end,
      curso             = coalesce(nullif(p_dados ->> 'curso', ''), curso),
      idade             = coalesce(nullif(p_dados ->> 'idade', '')::smallint, idade),
      nome_aluno        = coalesce(nullif(p_dados ->> 'nome_aluno', ''), nome_aluno),
      responsavel_legal = coalesce(nullif(p_dados ->> 'responsavel_legal', ''), responsavel_legal),
      para_quem         = coalesce(nullif(p_dados ->> 'para_quem', ''), para_quem),
      contato_idioma    = coalesce(nullif(p_dados ->> 'contato_idioma', ''), contato_idioma),
      escola            = coalesce(nullif(p_dados ->> 'escola', ''), escola),
      curso_anterior    = coalesce(nullif(p_dados ->> 'curso_anterior', ''), curso_anterior),
      disponibilidade   = coalesce(v_disp, disponibilidade),
      turno_desejado    = coalesce(nullif(p_dados ->> 'turno_desejado', ''), turno_desejado),
      dani_atendido_em  = coalesce(dani_atendido_em, now()),
      dani_resumo       = coalesce(nullif(p_dados ->> 'resumo', ''), dani_resumo),
      dani_qualificacao_completa = coalesce((p_dados ->> 'qualificacao_completa')::boolean, dani_qualificacao_completa),
      updated_at        = now()
    where id = v_lead and unidade = v.unidade;
  end if;
  return v_lead;
end $function$;

-- 8. Transferência: consultor pelo rodízio, ou secretaria pelo WhatsApp dela; fecha a Dani e cria a notificação
create or replace function public.crm_dani_transferir(p_conversa uuid, p_motivo text)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v crm_wa_conversas%rowtype; v_usr uuid; v_nome text; v_status text; v_dest text; v_sec_wa text; v_titulo text; v_corpo text;
begin
  if p_motivo not in ('completa','pedido_humano','regra','secretaria') then
    return jsonb_build_object('ok', false, 'erro', 'motivo_invalido');
  end if;
  select * into v from crm_wa_conversas where id = p_conversa for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  if v.dani_status is distinct from 'ativa' then
    return jsonb_build_object('ok', false, 'erro', 'dani_inativa', 'dani_status', v.dani_status, 'atendente_id', v.atendente_id);
  end if;

  v_dest := case when p_motivo = 'secretaria' then 'secretaria' else 'consultor' end;
  if v_dest = 'secretaria' then
    -- aluno não vai para consultor: fica sem atendente (coordenação/admin veem) e a secretaria é avisada no WhatsApp dela
    select nullif(valor, '') into v_sec_wa from crm_configs where unidade = v.unidade and chave = 'dani_secretaria_wa';
  else
    v_usr := crm_wa_proximo_agente(v.unidade);
  end if;

  v_status := case p_motivo when 'completa' then 'transferida_completa' when 'pedido_humano' then 'transferida_pedido'
                            when 'secretaria' then 'transferida_secretaria' else 'transferida_regra' end;

  update crm_wa_conversas
     set atendente_id = v_usr,
         atribuicao   = case when v_dest = 'secretaria' then 'dani_secretaria' else 'dani_rodizio' end,
         atribuida_em = now(),
         dani_status  = v_status, dani_fim_em = now(), dani_motivo_fim = p_motivo, dani_destino = v_dest
   where id = p_conversa;
  update crm_dani_jobs set status = 'descartado', updated_at = now()
   where conversa_id = p_conversa and status = 'pendente';

  select nome into v_nome from crm_usuarios where id = v_usr;
  v_corpo := coalesce((select nome from crm_leads where id = v.lead_id), nullif(v.nome_contato, ''), nullif(v.nome_perfil, ''), v.numero_e164);
  if v_dest = 'secretaria' then
    insert into crm_notificacoes (unidade, usuario_id, wa_destino, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
    values (v.unidade, null, coalesce(v_sec_wa, '-'), 'dani_secretaria', 'Dani: contato para a secretaria',
            v_corpo || ' · ' || v.numero_e164, p_conversa, v.lead_id,
            case when v_sec_wa is not null then 'pendente' else 'sem_numero' end);
  elsif v_usr is not null then
    v_titulo := case when p_motivo = 'pedido_humano' then 'Dani: lead pediu atendimento humano'
                     else 'Dani: novo lead para você' end;
    insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
    values (v.unidade, v_usr, 'dani_consultor', v_titulo, v_corpo, p_conversa, v.lead_id,
            case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = v_usr) then 'pendente' else 'sem_numero' end);
  end if;

  return jsonb_build_object('ok', true, 'atendente_id', v_usr, 'atendente_nome', v_nome,
                            'primeiro_nome', split_part(coalesce(v_nome, ''), ' ', 1),
                            'destino', v_dest, 'dani_status', v_status);
end $function$;

revoke all on function public.crm_wa_interno(text, text), public.crm_dani_elegivel(text, uuid, text),
                       public.crm_dani_salvar_lead(uuid, jsonb), public.crm_dani_transferir(uuid, text)
  from public, anon, authenticated;
grant execute on function public.crm_dani_salvar_lead(uuid, jsonb), public.crm_dani_transferir(uuid, text) to service_role;

notify pgrst, 'reload schema';
