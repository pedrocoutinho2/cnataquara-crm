-- crm_tn_agendar: horario livre (origem_tipo = 'manual').
-- Quem agenda escolhe a pessoa que aplica e pode marcar fora da grade publicada
-- (ex.: Pedro ou Marianna, que nao tem faixa na grade). Nesse modo nao ha slot
-- para validar: o banco so confere modalidade, horario futuro e choque com outro
-- teste da mesma pessoa. O caminho pela grade continua igual.
CREATE OR REPLACE FUNCTION public.crm_tn_agendar(p_lead_id uuid, p_data date, p_hora_inicio time without time zone, p_aplicador text, p_modalidade text, p_email text DEFAULT NULL::text, p_observacoes text DEFAULT NULL::text, p_criado_por text DEFAULT NULL::text, p_origem_tipo text DEFAULT 'grade'::text, p_origem_id uuid DEFAULT NULL::uuid, p_duracao_min smallint DEFAULT NULL::smallint)
 RETURNS crm_tn_agendamentos
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_slot record;
  v_lead record;
  v_ag   crm_tn_agendamentos;
  v_dur  smallint;
  v_mod  text;
  v_fim  time;
  v_choque text;
  v_agora timestamp := (now() at time zone 'America/Sao_Paulo');
begin
  select * into v_lead from crm_leads where id = p_lead_id;
  if not found then
    raise exception 'Lead não encontrado.' using errcode = 'P0002';
  end if;

  if p_origem_tipo = 'manual' then
    if coalesce(trim(p_aplicador),'') = '' then
      raise exception 'Escolha quem vai aplicar o teste.' using errcode = 'P0001';
    end if;
    if p_modalidade is null or p_modalidade not in ('presencial','online') then
      raise exception 'Informe se o teste é presencial ou online.' using errcode = 'P0001';
    end if;
    if p_data is null or p_hora_inicio is null or (p_data + p_hora_inicio) <= v_agora then
      raise exception 'Escolha uma data e hora no futuro.' using errcode = 'P0001';
    end if;
    v_dur := coalesce(p_duracao_min, 40);
    if v_dur < 10 or v_dur > 240 then
      raise exception 'Duração fora do intervalo (10 a 240 min).' using errcode = 'P0001';
    end if;
    v_fim := (p_hora_inicio + make_interval(mins => v_dur))::time;
    if v_fim <= p_hora_inicio then
      raise exception 'O teste precisa terminar no mesmo dia.' using errcode = 'P0001';
    end if;

    select coalesce(a.nome_aluno,'outro teste') into v_choque
      from crm_tn_agendamentos a
     where a.unidade = v_lead.unidade and a.aplicador = p_aplicador
       and a.data = p_data and a.status <> 'cancelado'
       and a.hora_inicio < v_fim and a.hora_fim > p_hora_inicio
     limit 1;
    if found then
      raise exception '% já tem teste nesse horário (%).', p_aplicador, v_choque using errcode = 'P0001';
    end if;

    insert into crm_tn_agendamentos(
      unidade, lead_id, data, hora_inicio, hora_fim, duracao_min, modalidade, aplicador,
      origem_tipo, origem_id, nome_aluno, email, whatsapp, observacoes, criado_por)
    values(
      v_lead.unidade, p_lead_id, p_data, p_hora_inicio, v_fim, v_dur, p_modalidade, p_aplicador,
      'manual', null,
      coalesce(v_lead.nome_aluno, v_lead.nome), p_email, v_lead.whatsapp, p_observacoes, p_criado_por)
    returning * into v_ag;
  else
    -- o slot e' identificado por data, hora e aplicadora, dentro da unidade do lead.
    -- A modalidade e' validada depois, porque a faixa pode aceitar as duas.
    select * into v_slot
      from crm_tn_disponibilidade(p_data, p_data, null, p_aplicador, true, v_lead.unidade)
     where hora_inicio = p_hora_inicio
     limit 1;

    if not found then
      raise exception 'Este horário não está mais na disponibilidade publicada.' using errcode = 'P0001';
    end if;
    if v_slot.ocupado then
      raise exception 'Horário já ocupado por %.', coalesce(v_slot.ocupado_por,'outro agendamento') using errcode = 'P0001';
    end if;

    if v_slot.modalidade = 'ambas' then
      v_mod := p_modalidade;
    else
      v_mod := v_slot.modalidade;
      if p_modalidade is not null and p_modalidade <> v_slot.modalidade then
        raise exception 'Este horário é só %.', v_slot.modalidade using errcode = 'P0001';
      end if;
    end if;

    if v_mod is null or v_mod not in ('presencial','online') then
      raise exception 'Informe se o teste é presencial ou online.' using errcode = 'P0001';
    end if;

    v_dur := coalesce(p_duracao_min, v_slot.duracao_min);

    insert into crm_tn_agendamentos(
      unidade, lead_id, data, hora_inicio, hora_fim, duracao_min, modalidade, aplicador,
      origem_tipo, origem_id, nome_aluno, email, whatsapp, observacoes, criado_por)
    values(
      v_lead.unidade, p_lead_id, p_data, p_hora_inicio, v_slot.hora_fim, v_dur, v_mod, v_slot.aplicador,
      coalesce(v_slot.origem_tipo, p_origem_tipo), coalesce(v_slot.origem_id, p_origem_id),
      coalesce(v_lead.nome_aluno, v_lead.nome), p_email, v_lead.whatsapp, p_observacoes, p_criado_por)
    returning * into v_ag;
  end if;

  if p_email is not null and coalesce(v_lead.email,'') = '' then
    update crm_leads set email = p_email, updated_at = now() where id = p_lead_id;
  end if;

  update crm_leads
     set proximo_atendimento = p_data,
         proximo_atendimento_hora = p_hora_inicio,
         proximo_canal = 'teste_nivel',
         updated_at = now()
   where id = p_lead_id;

  return v_ag;
end;
$function$;

notify pgrst, 'reload schema';
