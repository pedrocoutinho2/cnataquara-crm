-- Dani D2 · crm_dani_transferir: (1) conversa de teste não mexe no rodízio nem manda WhatsApp;
-- (2) notificação do consultor leva o resumo da Dani. Base gpnwmsnayrqjcmhqrtpx · rede.
CREATE OR REPLACE FUNCTION public.crm_dani_transferir(p_conversa uuid, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v crm_wa_conversas%rowtype; v_usr uuid; v_nome text; v_status text; v_dest text; v_sec_wa text; v_titulo text; v_corpo text; v_resumo text;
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
    select nullif(valor, '') into v_sec_wa from crm_configs where unidade = v.unidade and chave = 'dani_secretaria_wa';
  elsif v.dani_teste then
    select a.usuario_id into v_usr from crm_wa_agentes(v.unidade) a where a.no_rodizio order by a.nome limit 1;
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
  select dani_resumo into v_resumo from crm_leads where id = v.lead_id;
  v_corpo := coalesce((select nome from crm_leads where id = v.lead_id), nullif(v.nome_contato, ''), nullif(v.nome_perfil, ''), v.numero_e164);
  if v_dest = 'secretaria' then
    insert into crm_notificacoes (unidade, usuario_id, wa_destino, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
    values (v.unidade, null, coalesce(v_sec_wa, '-'), 'dani_secretaria', 'Dani: contato para a secretaria',
            v_corpo || ' · ' || v.numero_e164, p_conversa, v.lead_id,
            case when v_sec_wa is not null and not v.dani_teste then 'pendente' else 'sem_numero' end);
  elsif v_usr is not null then
    v_titulo := case when p_motivo = 'pedido_humano' then 'Dani: lead pediu atendimento humano'
                     else 'Dani: novo lead para você' end;
    insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
    values (v.unidade, v_usr, 'dani_consultor', v_titulo,
            v_corpo || coalesce(E'\n' || left(v_resumo, 300), ''), p_conversa, v.lead_id,
            case when not v.dani_teste and exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = v_usr)
                 then 'pendente' else 'sem_numero' end);
  end if;

  return jsonb_build_object('ok', true, 'atendente_id', v_usr, 'atendente_nome', v_nome,
                            'primeiro_nome', split_part(coalesce(v_nome, ''), ' ', 1),
                            'destino', v_dest, 'dani_status', v_status);
end $function$;

create or replace function public.crm_dani_rotina()
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  r record; v_campos jsonb; v_res jsonb; v_min1 int; v_min2 int; v_base timestamptz;
  n_preso int := 0; n_parado int := 0; n_falha int := 0; n_c1 int := 0; n_c2 int := 0;
  v_agora_sp timestamp := now() at time zone 'America/Sao_Paulo';
begin
  update crm_dani_jobs set status = 'erro', erro = coalesce(erro, 'travado'), updated_at = now()
   where status = 'processando' and updated_at < now() - interval '3 minutes' and tentativas >= 3;
  get diagnostics n_preso = row_count;

  for r in
    select c.id, m.direcao, m.origem, m.created_at
      from crm_wa_conversas c
      join lateral (select direcao, origem, created_at from crm_wa_mensagens
                     where conversa_id = c.id order by created_at desc limit 1) m on true
     where c.dani_status = 'ativa'
       and ((m.direcao = 'saida' and m.created_at < now() - interval '30 minutes')
         or (m.direcao = 'entrada' and m.created_at < now() - interval '5 minutes'
             and not exists (select 1 from crm_dani_jobs j where j.conversa_id = c.id
                              and j.status in ('pendente', 'processando'))))
  loop
    begin
      select l.saida -> 'campos' into v_campos from crm_dani_log l
       where l.conversa_id = r.id and l.saida ? 'campos' order by l.id desc limit 1;
      perform crm_dani_salvar_lead(r.id, coalesce(v_campos, '{}'::jsonb));
      v_res := crm_dani_transferir(r.id, 'regra');
      if coalesce((v_res ->> 'ok')::boolean, false) then
        update crm_wa_conversas
           set dani_motivo_fim = case when r.direcao = 'saida' then 'lead_parou' else 'dani_sem_resposta' end
         where id = r.id;
        if r.direcao = 'saida' then n_parado := n_parado + 1; else n_falha := n_falha + 1; end if;
      end if;
    exception when others then
      raise warning 'crm_dani_rotina timeout (conversa %): %', r.id, sqlerrm;
    end;
  end loop;

  for r in
    select c.id, c.unidade, c.atendente_id, c.lead_id, c.dani_fim_em, u.hora_inicio, u.hora_fim,
           coalesce(l.nome, nullif(c.nome_contato, ''), nullif(c.nome_perfil, ''), c.numero_e164) as nome,
           exists (select 1 from crm_notificacoes n where n.conversa_id = c.id and n.tipo = 'dani_cobranca1') as c1
      from crm_wa_conversas c
      join crm_usuarios u on u.id = c.atendente_id
      left join crm_leads l on l.id = c.lead_id
     where c.dani_destino = 'consultor' and c.dani_status like 'transferida%'
       and not c.dani_teste
       and c.dani_fim_em > now() - interval '24 hours'
       and not exists (select 1 from crm_wa_mensagens m where m.conversa_id = c.id and m.direcao = 'saida'
                         and coalesce(m.origem, 'humano') <> 'dani' and m.created_at > c.dani_fim_em)
       and not exists (select 1 from crm_notificacoes n where n.conversa_id = c.id and n.tipo = 'dani_cobranca2')
  loop
    if not coalesce(crm_wa_no_horario(r.hora_inicio, r.hora_fim, v_agora_sp::time), true) then continue; end if;
    v_base := greatest(r.dani_fim_em,
                       case when r.hora_inicio is not null
                            then (v_agora_sp::date + r.hora_inicio) at time zone 'America/Sao_Paulo' end);
    v_min1 := coalesce((select nullif(valor, '')::int from crm_configs where unidade = r.unidade and chave = 'dani_cobranca1_min'), 5);
    v_min2 := coalesce((select nullif(valor, '')::int from crm_configs where unidade = r.unidade and chave = 'dani_cobranca2_min'), 10);

    if now() >= v_base + make_interval(mins => v_min2) then
      insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
      select r.unidade, x.uid, 'dani_cobranca2',
             case when x.uid = r.atendente_id then 'Dani: lead ainda sem resposta sua'
                  else 'Dani: lead sem resposta do consultor' end,
             r.nome || ' · transferido pela Dani há ' || floor(extract(epoch from now() - r.dani_fim_em) / 60)::int || ' min'
               || case when x.uid = r.atendente_id then '' else ' · com ' || coalesce((select nome from crm_usuarios where id = r.atendente_id), '?') end,
             r.id, r.lead_id,
             case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = x.uid) then 'pendente' else 'sem_numero' end
        from (select r.atendente_id as uid
              union
              select uu.usuario_id from crm_usuario_unidades uu
               where uu.unidade = r.unidade and uu.papel = 'coordenacao' and coalesce(uu.ativo, true)) x;
      n_c2 := n_c2 + 1;
    elsif not r.c1 and now() >= v_base + make_interval(mins => v_min1) then
      insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
      values (r.unidade, r.atendente_id, 'dani_cobranca1', 'Dani: lead esperando sua resposta',
              r.nome || ' · transferido pela Dani há ' || floor(extract(epoch from now() - r.dani_fim_em) / 60)::int || ' min',
              r.id, r.lead_id,
              case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = r.atendente_id) then 'pendente' else 'sem_numero' end);
      n_c1 := n_c1 + 1;
    end if;
  end loop;

  return jsonb_build_object('presos', n_preso, 'lead_parou', n_parado, 'dani_sem_resposta', n_falha,
                            'cobranca1', n_c1, 'cobranca2', n_c2);
end $$;

revoke all on function public.crm_dani_rotina(), public.crm_dani_transferir(uuid, text) from public, anon, authenticated;
grant execute on function public.crm_dani_transferir(uuid, text) to service_role;

notify pgrst, 'reload schema';