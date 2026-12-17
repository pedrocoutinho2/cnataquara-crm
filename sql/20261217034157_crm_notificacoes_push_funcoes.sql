-- crm_notificacoes_push_funcoes (17/12/2026) · rede (gpnwmsnayrqjcmhqrtpx).

-- Domingo (horário de Brasília): WhatsApp fica retido até segunda 08:00.
create or replace function public.crm_notif_domingo(p_ts timestamptz)
returns timestamptz language sql immutable set search_path = public as $$
  select case when extract(dow from p_ts at time zone 'America/Sao_Paulo') = 0
              then (date_trunc('day', p_ts at time zone 'America/Sao_Paulo') + interval '1 day 8 hours') at time zone 'America/Sao_Paulo'
              else p_ts end;
$$;

-- Roteia toda notificação nova pela regra do tipo. Os geradores atuais não precisam mudar.
create or replace function public.crm_notif_rotear()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_modo text; v_esc int; v_push boolean := false; v_num boolean;
begin
  select r.modo, r.escala_min into v_modo, v_esc
    from crm_notif_regras r
   where r.tipo = new.tipo and r.ativo and (r.unidade = new.unidade or r.unidade is null)
   order by r.unidade nulls last limit 1;
  if v_modo is null then
    v_modo := case when new.usuario_id is null then 'whatsapp' else 'escalonado' end;
    v_esc := 30;
  end if;
  if new.usuario_id is null then v_modo := 'whatsapp'; end if;
  new.modo := v_modo;

  if new.usuario_id is not null then
    v_push := exists (select 1 from crm_push_inscricoes i where i.usuario_id = new.usuario_id and i.ativa);
    v_num  := exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = new.usuario_id);
  else
    v_num  := coalesce(new.wa_destino, '-') <> '-';
  end if;

  new.push_status := case when v_modo = 'whatsapp' then null when v_push then 'pendente' else 'sem_inscricao' end;
  new.wa_agendada_para := null;
  new.wa_status := case
    when v_modo = 'push' then null
    when not v_num then 'sem_numero'
    when v_modo = 'escalonado' and v_push then 'aguardando'
    else 'pendente' end;
  if new.wa_status = 'aguardando' then
    new.wa_agendada_para := now() + make_interval(mins => coalesce(v_esc, 30));
  end if;

  -- Domingo: WhatsApp segura até segunda 08:00 (push continua).
  if new.wa_status = 'pendente' and crm_notif_domingo(now()) <> now() then
    new.wa_status := 'aguardando';
    new.wa_agendada_para := crm_notif_domingo(now());
  elsif new.wa_status = 'aguardando' then
    new.wa_agendada_para := crm_notif_domingo(new.wa_agendada_para);
  end if;
  return new;
end $$;

drop trigger if exists a00_notif_rotear on public.crm_notificacoes;
create trigger a00_notif_rotear before insert on public.crm_notificacoes
  for each row execute function public.crm_notif_rotear();

-- Disparo imediato: push pendente ou WhatsApp pendente.
create or replace function public.crm_notif_disparar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.wa_status = 'pendente' or new.push_status = 'pendente' then
    begin
      perform net.http_post(url := 'https://gpnwmsnayrqjcmhqrtpx.supabase.co/functions/v1/crm-notificacoes-enviar',
                            body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb);
    exception when others then
      raise warning 'crm_notif_disparar: %', sqlerrm;
    end;
  end if;
  return null;
end $$;

-- Fila de WhatsApp, agora com teto diário por destino (modo 'ambos' é isento).
create or replace function public.crm_notif_pegar(p_limite integer default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  update crm_notificacoes n
     set wa_status = 'teto', wa_erro = 'teto diário de WhatsApp atingido'
   where n.wa_status = 'pendente' and coalesce(n.modo, '') <> 'ambos'
     and (select count(*) from crm_notificacoes x
           where x.wa_status in ('enviada','enviando')
             and coalesce(x.wa_enviada_em, x.created_at) >= (date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')
             and coalesce((select w.wa_e164 from crm_usuario_whatsapp w where w.usuario_id = x.usuario_id), x.wa_destino)
               = coalesce((select w.wa_e164 from crm_usuario_whatsapp w where w.usuario_id = n.usuario_id), n.wa_destino))
         >= coalesce((select case when c.valor ~ '^\d+$' then c.valor::int end from crm_configs c
                       where c.chave = 'notif_wa_teto_dia' and c.unidade = n.unidade), 10);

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
           'modo', u.modo, 'conversa_id', u.conversa_id, 'lead_id', u.lead_id,
           'destino', coalesce((select w.wa_e164 from crm_usuario_whatsapp w where w.usuario_id = u.usuario_id), u.wa_destino),
           'conta', (select jsonb_build_object('id', c.id, 'provider', c.provider, 'evolution_instancia', c.evolution_instancia,
                                              'token_ref', c.token_ref, 'phone_number_id', c.phone_number_id)
                       from crm_wa_contas c where c.unidade = u.unidade and c.ativa and c.principal limit 1))), '[]'::jsonb)
    into v from upd u;
  return v;
end $$;

-- Fila de push.
create or replace function public.crm_notif_pegar_push(p_limite integer default 20)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v jsonb;
begin
  with alvo as (
    select n.id from crm_notificacoes n
     where n.push_status = 'pendente'
        or (n.push_status = 'enviando' and n.created_at < now() - interval '10 minutes' and n.push_tentativas < 3)
     order by n.created_at
     limit greatest(1, least(p_limite, 50))
     for update skip locked
  ), upd as (
    update crm_notificacoes n set push_status = 'enviando', push_tentativas = n.push_tentativas + 1
      from alvo where n.id = alvo.id
    returning n.*
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', u.id, 'unidade', u.unidade, 'tipo', u.tipo, 'titulo', u.titulo, 'corpo', u.corpo,
           'modo', u.modo, 'conversa_id', u.conversa_id, 'lead_id', u.lead_id,
           'inscricoes', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'endpoint', i.endpoint, 'p256dh', i.p256dh, 'auth', i.auth))
                                     from crm_push_inscricoes i where i.usuario_id = u.usuario_id and i.ativa), '[]'::jsonb))), '[]'::jsonb)
    into v from upd u;
  return v;
end $$;

-- Resultado do push. Sem nenhum aparelho entregue: escalonado vai para o WhatsApp na hora.
create or replace function public.crm_notif_push_resultado(p_id uuid, p_ok uuid[], p_mortas uuid[], p_falhas uuid[], p_erro text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_ok int := coalesce(array_length(p_ok, 1), 0);
begin
  update crm_push_inscricoes set ultimo_ok_em = now(), falhas = 0, atualizado_em = now() where id = any(coalesce(p_ok, '{}'));
  update crm_push_inscricoes set ativa = false, atualizado_em = now() where id = any(coalesce(p_mortas, '{}'));
  update crm_push_inscricoes set falhas = falhas + 1, ativa = (falhas + 1) < 5, atualizado_em = now()
   where id = any(coalesce(p_falhas, '{}'));

  update crm_notificacoes n
     set push_status = case when v_ok > 0 then 'enviada'
                            when coalesce(array_length(p_mortas,1),0) + coalesce(array_length(p_falhas,1),0) = 0 and p_erro is null then 'sem_inscricao'
                            else 'erro' end,
         push_enviada_em = case when v_ok > 0 then now() else n.push_enviada_em end,
         push_erro = case when v_ok > 0 then null else left(coalesce(p_erro, 'nenhum aparelho recebeu'), 300) end,
         wa_status = case when v_ok = 0 and n.wa_status = 'aguardando' and n.lida_em is null
                          then case when crm_notif_domingo(now()) <> now() then 'aguardando' else 'pendente' end
                          else n.wa_status end,
         wa_agendada_para = case when v_ok = 0 and n.wa_status = 'aguardando' and n.lida_em is null
                                 then crm_notif_domingo(now()) else n.wa_agendada_para end
   where n.id = p_id;
end $$;

-- Rotina de 1 em 1 minuto: escala o que não foi reconhecido e chama o envio.
create or replace function public.crm_notif_rotina()
returns void language plpgsql security definer set search_path = public as $$
begin
  update crm_notificacoes set wa_status = 'cancelada'
   where wa_status = 'aguardando' and lida_em is not null;
  update crm_notificacoes
     set wa_status = case when crm_notif_domingo(now()) <> now() then 'aguardando' else 'pendente' end,
         wa_agendada_para = crm_notif_domingo(now())
   where wa_status = 'aguardando' and lida_em is null and wa_agendada_para <= now();
  if exists (select 1 from crm_notificacoes where wa_status in ('pendente','enviando') or push_status in ('pendente','enviando')) then
    perform net.http_post(url := 'https://gpnwmsnayrqjcmhqrtpx.supabase.co/functions/v1/crm-notificacoes-enviar',
                          body := '{}'::jsonb, headers := '{"Content-Type":"application/json"}'::jsonb);
  end if;
end $$;

-- Sessão: qualquer usuário logado com unidade escolhida.
create or replace function public.crm_notif_sessao(p_token uuid, out uid uuid, out unidade text)
language plpgsql stable security definer set search_path = public as $$
begin
  select s.usuario_id, s.unidade into uid, unidade from crm_sessoes s
   where s.token = p_token and s.expira_em > now();
  if uid is null then raise exception 'sessao_invalida' using errcode = 'P0001'; end if;
  if unidade is null then raise exception 'unidade_nao_escolhida' using errcode = 'P0001'; end if;
  if not exists (select 1 from crm_usuarios u where u.id = uid and u.ativo) then
    raise exception 'sessao_invalida' using errcode = 'P0001';
  end if;
end $$;

-- Inscrever / remover aparelho
create or replace function public.crm_push_inscrever(p_token uuid, p_endpoint text, p_p256dh text, p_auth text,
                                                     p_plataforma text default 'desconhecida', p_dispositivo text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from crm_notif_sessao(p_token);
  if p_endpoint !~ '^https://' or length(p_endpoint) > 1000 or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = '' then
    raise exception 'inscricao_invalida' using errcode = 'P0001';
  end if;
  insert into crm_push_inscricoes (usuario_id, endpoint, p256dh, auth, plataforma, dispositivo)
  values (s.uid, p_endpoint, p_p256dh, p_auth,
          case when p_plataforma in ('computador','celular') then p_plataforma else 'desconhecida' end,
          left(p_dispositivo, 120))
  on conflict (endpoint) do update
     set usuario_id = excluded.usuario_id, p256dh = excluded.p256dh, auth = excluded.auth,
         plataforma = excluded.plataforma, dispositivo = excluded.dispositivo,
         ativa = true, falhas = 0, atualizado_em = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.crm_push_remover(p_token uuid, p_endpoint text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from crm_notif_sessao(p_token);
  update crm_push_inscricoes set ativa = false, atualizado_em = now()
   where endpoint = p_endpoint and usuario_id = s.uid;
  return jsonb_build_object('ok', true);
end $$;

-- Notificação de teste (guia). Uma a cada 30 s.
create or replace function public.crm_push_teste(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; v_n int;
begin
  select * into s from crm_notif_sessao(p_token);
  if exists (select 1 from crm_notificacoes where usuario_id = s.uid and tipo = 'push_teste' and created_at > now() - interval '30 seconds') then
    raise exception 'aguarde' using errcode = 'P0001';
  end if;
  select count(*) into v_n from crm_push_inscricoes where usuario_id = s.uid and ativa;
  insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo)
  values (s.unidade, s.uid, 'push_teste', 'Teste do CRM', 'Se você ouviu o som e viu este aviso, está tudo certo.');
  return jsonb_build_object('ok', true, 'aparelhos', v_n);
end $$;

-- Sino: últimas notificações da pessoa na unidade da sessão.
create or replace function public.crm_notif_listar(p_token uuid, p_limite integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; v jsonb;
begin
  select * into s from crm_notif_sessao(p_token);
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]'::jsonb) into v from (
    select n.id, n.tipo, n.titulo, n.corpo, n.lead_id, n.conversa_id, n.lida_em, n.created_at
      from crm_notificacoes n
     where n.usuario_id = s.uid and n.unidade = s.unidade and n.tipo <> 'push_teste'
     order by n.created_at desc limit greatest(1, least(p_limite, 200))) x;
  return jsonb_build_object('itens', v,
    'nao_lidas', (select count(*) from crm_notificacoes n where n.usuario_id = s.uid and n.unidade = s.unidade
                    and n.lida_em is null and n.tipo <> 'push_teste'));
end $$;

-- Guias (onboarding)
create or replace function public.crm_guia_gravar(p_uid uuid, p_guia text, p_etapa text, p_feito boolean)
returns void language sql security definer set search_path = public as $$
  insert into crm_usuario_guias (usuario_id, guia, etapas)
  values (p_uid, p_guia, jsonb_build_object(p_etapa, jsonb_build_object('feito', p_feito, 'em', now())))
  on conflict (usuario_id, guia) do update
     set etapas = crm_usuario_guias.etapas || jsonb_build_object(p_etapa, jsonb_build_object('feito', p_feito, 'em', now())),
         atualizado_em = now();
$$;

-- Reconhecer: clique na notificação, abertura do lead/conversa, ou "marcar todas".
create or replace function public.crm_notif_ler(p_token uuid, p_id uuid default null, p_lead uuid default null,
                                                p_conversa uuid default null, p_todas boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record; v int;
begin
  select * into s from crm_notif_sessao(p_token);
  if p_id is null and p_lead is null and p_conversa is null and not p_todas then
    return jsonb_build_object('ok', true, 'lidas', 0);
  end if;
  update crm_notificacoes n
     set lida_em = coalesce(n.lida_em, now()),
         wa_status = case when n.wa_status = 'aguardando' then 'cancelada' else n.wa_status end
   where n.usuario_id = s.uid and n.unidade = s.unidade and n.lida_em is null
     and (p_todas or n.id = p_id or n.lead_id = p_lead or n.conversa_id = p_conversa);
  get diagnostics v = row_count;
  -- push_teste aberto: marca a etapa do guia
  if p_id is not null and exists (select 1 from crm_notificacoes where id = p_id and usuario_id = s.uid and tipo = 'push_teste') then
    perform crm_guia_gravar(s.uid, 'pwa_notificacoes_2026_12', 'teste_recebido', true);
  end if;
  return jsonb_build_object('ok', true, 'lidas', v);
end $$;

create or replace function public.crm_guia_status(p_token uuid, p_guia text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare s record; g crm_usuario_guias;
begin
  select * into s from crm_notif_sessao(p_token);
  select * into g from crm_usuario_guias where usuario_id = s.uid and guia = p_guia;
  return jsonb_build_object(
    'etapas', coalesce(g.etapas, '{}'::jsonb), 'concluido_em', g.concluido_em, 'vezes_adiado', coalesce(g.vezes_adiado, 0),
    'push_computador', (select count(*) from crm_push_inscricoes where usuario_id = s.uid and ativa and plataforma = 'computador'),
    'push_celular',    (select count(*) from crm_push_inscricoes where usuario_id = s.uid and ativa and plataforma = 'celular'),
    'tem_whatsapp',    exists (select 1 from crm_usuario_whatsapp where usuario_id = s.uid));
end $$;

create or replace function public.crm_guia_marcar(p_token uuid, p_guia text, p_etapa text, p_feito boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from crm_notif_sessao(p_token);
  if p_guia <> 'pwa_notificacoes_2026_12' or p_etapa not in
     ('leu_notificacoes','instalou_computador','instalou_celular','ativou_computador','ativou_celular',
      'teste_recebido','leu_offline','li_e_fiz') then
    raise exception 'etapa_invalida' using errcode = 'P0001';
  end if;
  perform crm_guia_gravar(s.uid, p_guia, p_etapa, coalesce(p_feito, false));
  return crm_guia_status(p_token, p_guia);
end $$;

create or replace function public.crm_guia_adiar(p_token uuid, p_guia text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from crm_notif_sessao(p_token);
  insert into crm_usuario_guias (usuario_id, guia, vezes_adiado) values (s.uid, p_guia, 1)
  on conflict (usuario_id, guia) do update
     set vezes_adiado = crm_usuario_guias.vezes_adiado + 1, atualizado_em = now();
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.crm_guia_concluir(p_token uuid, p_guia text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from crm_notif_sessao(p_token);
  if not coalesce((select (etapas -> 'li_e_fiz' ->> 'feito')::boolean from crm_usuario_guias
                    where usuario_id = s.uid and guia = p_guia), false) then
    raise exception 'falta_confirmacao' using errcode = 'P0001';
  end if;
  update crm_usuario_guias set concluido_em = coalesce(concluido_em, now()), atualizado_em = now()
   where usuario_id = s.uid and guia = p_guia;
  return crm_guia_status(p_token, p_guia);
end $$;

-- Gestão: quem fez o guia na unidade da sessão.
create or replace function public.crm_guia_relatorio(p_token uuid, p_guia text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare u crm_usuarios; v_un text; v jsonb;
begin
  u := crm_exige(p_token, 'rel_unidade', 1);
  select unidade into v_un from crm_sessoes where token = p_token;
  select coalesce(jsonb_agg(x order by x.nome), '[]'::jsonb) into v from (
    select cu.id, cu.nome, g.etapas, g.concluido_em, coalesce(g.vezes_adiado, 0) as vezes_adiado,
           (select count(*) from crm_push_inscricoes i where i.usuario_id = cu.id and i.ativa and i.plataforma = 'computador') as push_computador,
           (select count(*) from crm_push_inscricoes i where i.usuario_id = cu.id and i.ativa and i.plataforma = 'celular') as push_celular
      from crm_usuario_unidades uu
      join crm_usuarios cu on cu.id = uu.usuario_id and cu.ativo
      left join crm_usuario_guias g on g.usuario_id = cu.id and g.guia = p_guia
     where uu.unidade = v_un and uu.ativo) x;
  return v;
end $$;

-- Permissões: só RPC.
revoke all on function public.crm_notif_rotear(), public.crm_notif_pegar_push(integer),
  public.crm_notif_push_resultado(uuid, uuid[], uuid[], uuid[], text), public.crm_notif_rotina(),
  public.crm_notif_sessao(uuid), public.crm_guia_gravar(uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.crm_notif_pegar_push(integer),
  public.crm_notif_push_resultado(uuid, uuid[], uuid[], uuid[], text) to service_role;
revoke all on function public.crm_push_inscrever(uuid, text, text, text, text, text), public.crm_push_remover(uuid, text),
  public.crm_push_teste(uuid), public.crm_notif_listar(uuid, integer), public.crm_notif_ler(uuid, uuid, uuid, uuid, boolean),
  public.crm_guia_status(uuid, text), public.crm_guia_marcar(uuid, text, text, boolean), public.crm_guia_adiar(uuid, text),
  public.crm_guia_concluir(uuid, text), public.crm_guia_relatorio(uuid, text) from public;
grant execute on function public.crm_push_inscrever(uuid, text, text, text, text, text), public.crm_push_remover(uuid, text),
  public.crm_push_teste(uuid), public.crm_notif_listar(uuid, integer), public.crm_notif_ler(uuid, uuid, uuid, uuid, boolean),
  public.crm_guia_status(uuid, text), public.crm_guia_marcar(uuid, text, text, boolean), public.crm_guia_adiar(uuid, text),
  public.crm_guia_concluir(uuid, text), public.crm_guia_relatorio(uuid, text) to anon;

-- Cron: de 5 em 5 min para 1 em 1 min, agora escalando.
select cron.unschedule('crm_notif_enviar') where exists (select 1 from cron.job where jobname = 'crm_notif_enviar');
select cron.schedule('crm_notif_rotina', '* * * * *', 'select public.crm_notif_rotina()');

notify pgrst, 'reload schema';