-- Dani · base gpnwmsnayrqjcmhqrtpx · rede
-- Desde 17/12 o roteador de notificações (a00_notif_rotear) recalcula wa_status e push_status,
-- então o 'sem_numero' que segurava a conversa de teste deixou de valer: teste avisaria o consultor de verdade.
-- Agora conversa com dani_teste não cria notificação nenhuma.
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
  if not v.dani_teste then
    select dani_resumo into v_resumo from crm_leads where id = v.lead_id;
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
      values (v.unidade, v_usr, 'dani_consultor', v_titulo,
              v_corpo || coalesce(E'\n' || left(v_resumo, 300), ''), p_conversa, v.lead_id,
              case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = v_usr) then 'pendente' else 'sem_numero' end);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'atendente_id', v_usr, 'atendente_nome', v_nome,
                            'primeiro_nome', split_part(coalesce(v_nome, ''), ' ', 1),
                            'destino', v_dest, 'dani_status', v_status);
end $function$;

revoke all on function public.crm_dani_transferir(uuid, text) from public, anon, authenticated;
grant execute on function public.crm_dani_transferir(uuid, text) to service_role;
notify pgrst, 'reload schema';