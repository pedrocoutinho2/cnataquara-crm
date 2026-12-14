-- Funções da fila do WhatsApp e do vigia (blindagem 01/12/2026). Só service_role executa as da fila.

create or replace function public.crm_wa_fila_cron_valida(p_segredo text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from vault.decrypted_secrets where name = 'crm_wa_fila_cron' and decrypted_secret = p_segredo);
$$;

-- entra como worker único por p_seg segundos; false = já tem outro rodando
create or replace function public.crm_wa_fila_entrar(p_seg int default 25)
returns boolean language plpgsql security definer set search_path to 'public' as $$
begin
  update crm_wa_fila_worker set ate = now() + make_interval(secs => p_seg), ultima_execucao = now()
   where id = 1 and (ate is null or ate < now());
  return found;
end $$;

create or replace function public.crm_wa_fila_sair(p_lote int, p_erro text default null)
returns void language sql security definer set search_path to 'public' as $$
  update crm_wa_fila_worker set ate = null, ultimo_lote = p_lote, ultimo_erro = p_erro where id = 1;
$$;

-- pega o próximo lote, na ordem de chegada, com arrendamento de 90s (reentrega se o worker morrer)
create or replace function public.crm_wa_fila_pegar(p_limite int default 25)
returns table (id bigint, tipo text, payload jsonb, conta_id uuid, tentativas smallint)
language plpgsql security definer set search_path to 'public' as $$
begin
  return query
  with c as (
    select e.id from crm_wa_eventos e
     where e.fila and not e.processado and e.tentativas < 5
       and (e.em_processo_ate is null or e.em_processo_ate < now())
     order by e.recebido_em, e.id
     limit least(greatest(p_limite, 1), 100)
     for update skip locked
  )
  update crm_wa_eventos e set em_processo_ate = now() + interval '90 seconds', tentativas = e.tentativas + 1
    from c where e.id = c.id
  returning e.id, e.tipo, e.payload, e.conta_id, e.tentativas;
end $$;

-- conclui um lote de uma vez: [{id, ok, erro}]. ok=false mantém na fila até 5 tentativas.
create or replace function public.crm_wa_fila_concluir(p_res jsonb)
returns int language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  update crm_wa_eventos e
     set processado = coalesce((r->>'ok')::boolean, false),
         processado_em = case when coalesce((r->>'ok')::boolean, false) then now() end,
         erro = left(r->>'erro', 500),
         em_processo_ate = null
    from jsonb_array_elements(coalesce(p_res, '[]'::jsonb)) r
   where e.id = (r->>'id')::bigint;
  get diagnostics n = row_count;
  return n;
end $$;

-- vigia: mede a fila por unidade e abre/fecha alertas
create or replace function public.crm_wa_fila_vigiar()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record; w crm_wa_fila_worker;
begin
  for r in
    select u.slug as unidade,
           count(e.id) filter (where e.tentativas < 5) as pendentes,
           min(e.recebido_em) filter (where e.tentativas < 5) as mais_antigo,
           count(e.id) filter (where e.tentativas >= 5 and e.recebido_em > now() - interval '24 hours') as falhos
      from crm_unidades u
      left join crm_wa_eventos e on e.unidade = u.slug and e.fila and not e.processado
     group by u.slug
  loop
    if r.pendentes >= 100 or r.mais_antigo < now() - interval '3 minutes' then
      insert into crm_sistema_alertas (unidade, chave, nivel, mensagem, dados)
      values (r.unidade, 'wa_fila_atrasada', 'alto',
              'Mensagens de WhatsApp chegando com atraso: ' || r.pendentes || ' na fila, a mais antiga de '
                || to_char(r.mais_antigo at time zone 'America/Sao_Paulo', 'HH24:MI')
                || '. O CRM continua funcionando; as conversas entram assim que a fila andar.',
              jsonb_build_object('pendentes', r.pendentes, 'mais_antigo', r.mais_antigo))
      on conflict (coalesce(unidade,''), chave) where resolvido_em is null
      do update set mensagem = excluded.mensagem, dados = excluded.dados, atualizado_em = now();
    else
      update crm_sistema_alertas set resolvido_em = now()
       where unidade = r.unidade and chave = 'wa_fila_atrasada' and resolvido_em is null;
    end if;

    if r.falhos > 0 then
      insert into crm_sistema_alertas (unidade, chave, nivel, mensagem, dados)
      values (r.unidade, 'wa_fila_falhas', 'medio',
              r.falhos || ' evento(s) de WhatsApp não puderam ser processados nas últimas 24h. Avise o suporte do sistema.',
              jsonb_build_object('falhos', r.falhos))
      on conflict (coalesce(unidade,''), chave) where resolvido_em is null
      do update set mensagem = excluded.mensagem, dados = excluded.dados, atualizado_em = now();
    else
      update crm_sistema_alertas set resolvido_em = now()
       where unidade = r.unidade and chave = 'wa_fila_falhas' and resolvido_em is null;
    end if;
  end loop;

  -- worker preso (trava vencida há muito sem sair) é rede
  select * into w from crm_wa_fila_worker where id = 1;
  if w.ultimo_erro is not null and w.ultima_execucao > now() - interval '5 minutes' then
    insert into crm_sistema_alertas (unidade, chave, nivel, mensagem, dados)
    values (null, 'wa_worker_erro', 'medio', 'O processador de WhatsApp está falhando: ' || left(w.ultimo_erro, 200),
            jsonb_build_object('ultima_execucao', w.ultima_execucao))
    on conflict (coalesce(unidade,''), chave) where resolvido_em is null
    do update set mensagem = excluded.mensagem, dados = excluded.dados, atualizado_em = now();
  else
    update crm_sistema_alertas set resolvido_em = now() where unidade is null and chave = 'wa_worker_erro' and resolvido_em is null;
  end if;
end $$;

-- front: alertas abertos da unidade da sessão (e da rede). Só gestão (crm_wa_ve_tudo) vê.
create or replace function public.crm_sistema_alertas_ativos(p_token uuid)
returns table (chave text, nivel text, mensagem text, desde timestamptz)
language plpgsql stable security definer set search_path to 'public' as $$
declare s jsonb; un text; uid uuid;
begin
  s := crm_wa_sessao(p_token, 0);
  un := s->>'unidade'; uid := (s->>'usuario_id')::uuid;
  if not crm_wa_ve_tudo(uid, un) then return; end if;
  return query select a.chave, a.nivel, a.mensagem, a.desde from crm_sistema_alertas a
    where a.resolvido_em is null and (a.unidade = un or a.unidade is null)
    order by case a.nivel when 'alto' then 0 when 'medio' then 1 else 2 end, a.desde;
end $$;

revoke all on function public.crm_wa_fila_cron_valida(text), public.crm_wa_fila_entrar(int), public.crm_wa_fila_sair(int, text),
  public.crm_wa_fila_pegar(int), public.crm_wa_fila_concluir(jsonb), public.crm_wa_fila_vigiar() from public, anon, authenticated;
grant execute on function public.crm_wa_fila_cron_valida(text), public.crm_wa_fila_entrar(int), public.crm_wa_fila_sair(int, text),
  public.crm_wa_fila_pegar(int), public.crm_wa_fila_concluir(jsonb), public.crm_wa_fila_vigiar() to service_role;
revoke all on function public.crm_sistema_alertas_ativos(uuid) from public;
grant execute on function public.crm_sistema_alertas_ativos(uuid) to anon, authenticated, service_role;

notify pgrst, 'reload schema';