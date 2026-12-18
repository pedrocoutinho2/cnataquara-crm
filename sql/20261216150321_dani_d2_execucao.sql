-- Dani D2 · execução · base gpnwmsnayrqjcmhqrtpx (CRM CNA) · escopo: rede
-- Inerte enquanto crm_configs.dani_ativa (unidade) e crm_wa_contas.dani_ativa (número) estiverem false.
-- Fila crm_dani_jobs -> wa-dani-responder (pg_net a cada 10s, só se houver job vencido).
-- Rotina por minuto: job travado, lead parado (30 min), Dani sem responder (5 min), cobranças 5/10 do consultor.

alter table public.crm_wa_conversas add column if not exists dani_teste boolean not null default false;

-- 1. Pega jobs vencidos (skip locked). Reabre 'processando' parado há 3+ min, até 3 tentativas.
create or replace function public.crm_dani_pegar(p_limite integer default 5)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v jsonb;
begin
  with alvo as (
    select j.id from crm_dani_jobs j
     where (j.status = 'pendente' and j.executar_apos <= now())
        or (j.status = 'processando' and j.updated_at < now() - interval '3 minutes' and j.tentativas < 3)
     order by j.executar_apos
     limit greatest(1, least(p_limite, 20))
     for update skip locked
  ), upd as (
    update crm_dani_jobs j set status = 'processando', tentativas = j.tentativas + 1, updated_at = now()
      from alvo where j.id = alvo.id
    returning j.id, j.conversa_id, j.unidade, j.tentativas
  )
  select coalesce(jsonb_agg(to_jsonb(u)), '[]'::jsonb) into v from upd u;
  return v;
end $$;

create or replace function public.crm_dani_job_fim(p_job bigint, p_status text, p_erro text default null)
returns void language sql security definer set search_path to 'public' as $$
  update crm_dani_jobs set status = p_status, erro = left(p_erro, 500), updated_at = now()
   where id = p_job and status = 'processando';
$$;

-- 2. Registra a mensagem da Dani ANTES do envio (origem 'dani', sem wa_message_id).
--    Normal: só com a Dani ativa. Final (mensagem de transferência): logo depois da transferência.
create or replace function public.crm_dani_registrar_saida(p_conversa uuid, p_texto text, p_final boolean default false)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v crm_wa_conversas%rowtype; v_id uuid;
begin
  select * into v from crm_wa_conversas where id = p_conversa for update;
  if not found or coalesce(trim(p_texto), '') = '' then return null; end if;
  if p_final then
    if v.dani_status is null or v.dani_status in ('ativa', 'encerrada_humano', 'erro')
       or v.dani_fim_em < now() - interval '3 minutes' then return null; end if;
  elsif v.dani_status is distinct from 'ativa' then
    return null;
  end if;
  insert into crm_wa_mensagens (conversa_id, direcao, tipo, texto, status, origem, wa_timestamp)
  values (p_conversa, 'saida', 'texto', p_texto, 'pendente', 'dani', now())
  returning id into v_id;
  update crm_wa_conversas set dani_turnos = dani_turnos + 1 where id = p_conversa;
  return v_id;
end $$;

create or replace function public.crm_dani_saida_resultado(p_msg uuid, p_wa_id text, p_ok boolean, p_erro text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  begin
    update crm_wa_mensagens
       set wa_message_id = coalesce(wa_message_id, p_wa_id),
           status   = case when not p_ok then 'falhou' when status = 'pendente' then 'enviado' else status end,
           erro_msg = case when p_ok then erro_msg else left(p_erro, 300) end
     where id = p_msg;
  exception when unique_violation then
    update crm_wa_mensagens set status = case when status = 'pendente' then 'enviado' else status end where id = p_msg;
  end;
end $$;

-- 3. Eco do fromMe (Evolution): a mensagem da Dani volta pelo webhook. Casa pelo texto com a
--    mensagem dela ainda sem wa_message_id; sem isso o eco viraria "humano respondeu" e encerraria a Dani.
create or replace function public.crm_dani_eco(p_conversa uuid, p_wa_id text, p_texto text)
returns boolean language plpgsql security definer set search_path to 'public' as $$
declare v_id uuid;
begin
  if p_wa_id is null or p_conversa is null then return false; end if;
  if exists (select 1 from crm_wa_mensagens where wa_message_id = p_wa_id) then return true; end if;
  select id into v_id from crm_wa_mensagens
   where conversa_id = p_conversa and origem = 'dani' and direcao = 'saida' and wa_message_id is null
     and created_at > now() - interval '10 minutes'
     and coalesce(texto, '') = coalesce(p_texto, '')
   order by created_at limit 1
   for update;
  if v_id is null then
    return exists (select 1 from crm_wa_mensagens where wa_message_id = p_wa_id);
  end if;
  update crm_wa_mensagens set wa_message_id = p_wa_id,
         status = case when status = 'pendente' then 'enviado' else status end
   where id = v_id;
  return true;
exception when unique_violation then
  return true;
end $$;

-- 4. Disparo da Edge Function (cron a cada 10s; só chama se houver job vencido)
create or replace function public.crm_dani_disparar()
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if exists (select 1 from crm_dani_jobs
              where (status = 'pendente' and executar_apos <= now())
                 or (status = 'processando' and updated_at < now() - interval '3 minutes' and tentativas < 3)) then
    begin
      perform net.http_post(url := 'https://gpnwmsnayrqjcmhqrtpx.supabase.co/functions/v1/wa-dani-responder',
                            body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb,
                            timeout_milliseconds := 2000);
    exception when others then
      raise warning 'crm_dani_disparar: %', sqlerrm;
    end;
  end if;
end $$;

-- 5. Rotina por minuto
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

revoke all on function public.crm_dani_pegar(integer), public.crm_dani_job_fim(bigint, text, text),
                       public.crm_dani_registrar_saida(uuid, text, boolean), public.crm_dani_saida_resultado(uuid, text, boolean, text),
                       public.crm_dani_eco(uuid, text, text), public.crm_dani_disparar(), public.crm_dani_rotina()
  from public, anon, authenticated;
grant execute on function public.crm_dani_pegar(integer), public.crm_dani_job_fim(bigint, text, text),
                          public.crm_dani_registrar_saida(uuid, text, boolean), public.crm_dani_saida_resultado(uuid, text, boolean, text),
                          public.crm_dani_eco(uuid, text, text)
  to service_role;

select cron.schedule('crm_dani_disparar', '10 seconds', $c$select public.crm_dani_disparar()$c$);
select cron.schedule('crm_dani_rotina', '* * * * *', $c$select public.crm_dani_rotina()$c$);

notify pgrst, 'reload schema';