-- Notificações por WhatsApp · base gpnwmsnayrqjcmhqrtpx (CRM CNA) · escopo: rede
-- Primeira usuária: sugestão nova do Duet avisa quem conectou o Duet (Pedro, 14/12/2026).
-- Envio: Edge Function crm-notificacoes-enviar, sem entrada e idempotente (só esvazia a fila de pendentes),
-- chamada por pg_net no insert e por cron a cada 5 min como rede de segurança.
-- Sai pelo número principal ativo da unidade da notificação, para o WhatsApp particular (crm_usuario_whatsapp)
-- ou para crm_notificacoes.wa_destino.

alter table public.crm_notificacoes drop constraint if exists crm_notificacoes_wa_status_check;
alter table public.crm_notificacoes add constraint crm_notificacoes_wa_status_check check (
  wa_status is null or wa_status in ('pendente','enviando','enviada','erro','sem_numero'));
alter table public.crm_notificacoes add column if not exists wa_tentativas integer not null default 0;

-- Pega um lote de pendentes (trava a linha; quem chamar de novo não pega a mesma)
create or replace function public.crm_notif_pegar(p_limite integer default 20)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v jsonb;
begin
  with alvo as (
    select n.id from crm_notificacoes n
     where n.wa_status = 'pendente'
        or (n.wa_status = 'enviando' and n.created_at < now() - interval '10 minutes' and n.wa_tentativas < 3)
     order by n.created_at
     limit greatest(1, least(p_limite, 50))
     for update skip locked
  ), upd as (
    update crm_notificacoes n set wa_status = 'enviando', wa_tentativas = n.wa_tentativas + 1
      from alvo where n.id = alvo.id
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id, 'unidade', u.unidade, 'tipo', u.tipo, 'titulo', u.titulo, 'corpo', u.corpo,
           'conversa_id', u.conversa_id, 'lead_id', u.lead_id,
           'destino', coalesce((select w.wa_e164 from crm_usuario_whatsapp w where w.usuario_id = u.usuario_id), u.wa_destino),
           'conta', (select jsonb_build_object('id', c.id, 'provider', c.provider, 'evolution_instancia', c.evolution_instancia,
                                              'token_ref', c.token_ref, 'phone_number_id', c.phone_number_id)
                       from crm_wa_contas c where c.unidade = u.unidade and c.ativa and c.principal limit 1))), '[]'::jsonb)
    into v from upd u;
  return v;
end $$;

create or replace function public.crm_notif_resultado(p_id uuid, p_ok boolean, p_erro text default null)
returns void language sql security definer set search_path to 'public' as $$
  update crm_notificacoes
     set wa_status = case when p_ok then 'enviada' when p_erro = 'sem_numero' then 'sem_numero' else 'erro' end,
         wa_enviada_em = case when p_ok then now() else wa_enviada_em end,
         wa_erro = case when p_ok then null else left(p_erro, 300) end
   where id = p_id;
$$;

revoke all on function public.crm_notif_pegar(integer), public.crm_notif_resultado(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.crm_notif_pegar(integer), public.crm_notif_resultado(uuid, boolean, text) to service_role;

-- Dispara o envio na hora (assíncrono; falha aqui nunca impede o insert)
create or replace function public.crm_notif_disparar()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.wa_status = 'pendente' then
    begin
      perform net.http_post(url := 'https://gpnwmsnayrqjcmhqrtpx.supabase.co/functions/v1/crm-notificacoes-enviar',
                            body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then
      raise warning 'crm_notif_disparar: %', sqlerrm;
    end;
  end if;
  return null;
end $$;
drop trigger if exists z_notif_disparar on public.crm_notificacoes;
create trigger z_notif_disparar after insert on public.crm_notificacoes
  for each row execute function public.crm_notif_disparar();

-- Sugestão nova do Duet -> notificação para quem conectou o Duet
create or replace function public.crm_duet_sugestao_notificar()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status = 'pendente' and new.usuario_id is not null then
    begin
      insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, lead_id, wa_status)
      values (new.unidade, new.usuario_id, 'duet_sugestao', 'Duet: sugestão para aprovar',
              coalesce(new.resumo, new.tipo), new.lead_id,
              case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = new.usuario_id) then 'pendente' else 'sem_numero' end);
    exception when others then
      raise warning 'crm_duet_sugestao_notificar: %', sqlerrm;
    end;
  end if;
  return null;
end $$;
drop trigger if exists z_duet_notificar on public.crm_duet_sugestoes;
create trigger z_duet_notificar after insert on public.crm_duet_sugestoes
  for each row execute function public.crm_duet_sugestao_notificar();

-- Rede de segurança: a cada 5 min esvazia o que ficou pendente
select cron.unschedule('crm_notif_enviar') where exists (select 1 from cron.job where jobname = 'crm_notif_enviar');
select cron.schedule('crm_notif_enviar', '*/5 * * * *',
  $c$select net.http_post(url := 'https://gpnwmsnayrqjcmhqrtpx.supabase.co/functions/v1/crm-notificacoes-enviar', body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb)
     where exists (select 1 from public.crm_notificacoes where wa_status in ('pendente','enviando'))$c$);

notify pgrst, 'reload schema';
