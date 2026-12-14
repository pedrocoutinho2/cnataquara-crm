-- Versionado em 14/12/2026 SEM os números de telefone (regra: não versionar dado pessoal).
-- Os números foram tirados e o INSERT de dado inicial ficou comentado: este arquivo NÃO reproduz
-- o md5 do banco. md5(array_to_string(statements,'')) original: 36f05da3607c7d0b582486a3fc44ea00.
-- O dado real está só no banco (supabase_migrations.schema_migrations, version 20261203203918).

-- WhatsApp: conversas ocultas por número e conta (03/12/2026, pedido do Pedro).
-- Ocultar NÃO bloqueia: a conversa e as mensagens continuam sendo gravadas normalmente.
-- Só some da caixa de entrada, dos contadores e não vira lead automático.
-- Escopo: rede (schema). Dado inicial: unidade queimados, conta Queimados · Marcus.

create table if not exists public.crm_wa_ocultos (
  conta_id  uuid not null references public.crm_wa_contas(id) on delete cascade,
  wa_chave  text not null,
  unidade   text not null,
  obs       text,
  criado_em timestamptz not null default now(),
  primary key (conta_id, wa_chave)
);
alter table public.crm_wa_ocultos enable row level security;
revoke all on public.crm_wa_ocultos from anon, authenticated;

-- unidade sempre a da conta
create or replace function public.crm_wa_ocultos_unidade() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  select unidade into new.unidade from crm_wa_contas where id = new.conta_id;
  if new.unidade is null then raise exception 'conta_inexistente'; end if;
  new.wa_chave := coalesce(crm_wa_chave(new.wa_chave), new.wa_chave);
  return new;
end $$;
create trigger a00_wa_ocultos_unidade before insert or update on public.crm_wa_ocultos
  for each row execute function public.crm_wa_ocultos_unidade();

alter table public.crm_wa_conversas add column if not exists oculta boolean not null default false;

-- conversa nasce (ou muda de número) já marcada se o número estiver na lista da conta
create or replace function public.crm_wa_conversa_oculta_marca() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  new.oculta := exists (select 1 from crm_wa_ocultos o where o.conta_id = new.conta_id and o.wa_chave = new.wa_chave);
  return new;
end $$;
create trigger a01_wa_conversa_oculta before insert or update of conta_id, wa_chave on public.crm_wa_conversas
  for each row execute function public.crm_wa_conversa_oculta_marca();

-- incluir/tirar da lista atualiza as conversas que já existem
create or replace function public.crm_wa_ocultos_sync() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if tg_op in ('DELETE', 'UPDATE') then
    update crm_wa_conversas c set oculta = false
     where c.conta_id = old.conta_id and c.wa_chave = old.wa_chave and c.oculta;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    update crm_wa_conversas c set oculta = true
     where c.conta_id = new.conta_id and c.wa_chave = new.wa_chave and not c.oculta;
  end if;
  return null;
end $$;
create trigger z_wa_ocultos_sync after insert or update or delete on public.crm_wa_ocultos
  for each row execute function public.crm_wa_ocultos_sync();

-- número oculto não vira lead automático do WhatsApp (webhook ao vivo); o webhook já trata a falha sem perder a conversa
create or replace function public.crm_leads_wa_oculto() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if coalesce(new.nome_auto, false) and new.origem = 'WhatsApp'
     and exists (select 1 from crm_wa_ocultos o where o.unidade = new.unidade and o.wa_chave = crm_wa_chave(new.whatsapp)) then
    return null;
  end if;
  return new;
end $$;
create trigger a00_leads_wa_oculto before insert on public.crm_leads
  for each row execute function public.crm_leads_wa_oculto();

-- histórico importado: conversa oculta não vira lead
CREATE OR REPLACE FUNCTION public.crm_wa_leads_do_historico(p_conta uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c record; lid uuid; n int := 0; resp text; prim timestamptz; ult timestamptz;
        tem_in boolean; tem_out boolean; et text; num text; fmt text;
begin
  for c in select * from crm_wa_conversas where conta_id = p_conta and lead_id is null and not oculta
             and lead_excluido_em is null and coalesce(wa_id, '') not like '%@lid' loop
    lid := null;
    if c.wa_chave is not null then
      select id into lid from crm_leads where unidade = c.unidade and wa_chave = c.wa_chave order by created_at desc limit 1;
    end if;
    if lid is null then
      select min(wa_timestamp), max(wa_timestamp), bool_or(direcao = 'entrada'), bool_or(direcao = 'saida')
        into prim, ult, tem_in, tem_out from crm_wa_mensagens where conversa_id = c.id;
      et := case when tem_in and tem_out then 'respondeu' when tem_out then 'contato_feito' else 'novo' end;
      num := regexp_replace(regexp_replace(coalesce(c.wa_id, ''), '\D', '', 'g'), '^55', '');
      fmt := case length(num)
               when 11 then '(' || substr(num, 1, 2) || ') ' || substr(num, 3, 5) || '-' || substr(num, 8)
               when 10 then '(' || substr(num, 1, 2) || ') ' || substr(num, 3, 4) || '-' || substr(num, 7)
               else num end;
      select nome into resp from crm_usuarios where id = c.atendente_id;
      insert into crm_leads (unidade, nome, nome_auto, whatsapp, etapa, origem, responsavel, data_entrada,
                             proximo_atendimento, proximo_atendimento_hora, proximo_canal)
      values (c.unidade, coalesce(crm_wa_nome_limpo(c.nome_contato), crm_wa_nome_limpo(c.nome_perfil), 'WhatsApp ' || fmt), true,
              fmt, et, 'WhatsApp', resp,
              coalesce((prim at time zone 'America/Sao_Paulo')::date, crm_hoje_br()),
              coalesce((ult at time zone 'America/Sao_Paulo')::date + 1, crm_hoje_br()), '10:00', 'whatsapp')
      returning id into lid;
      n := n + 1;
    end if;
    update crm_wa_conversas set lead_id = lid where id = c.id;
  end loop;
  return n;
end $function$;

-- caixa de entrada: conversa oculta não aparece
CREATE OR REPLACE FUNCTION public.crm_wa_conversas_listar(p_token uuid, p_conta_id uuid DEFAULT NULL::uuid, p_limite integer DEFAULT 300, p_atendente uuid DEFAULT NULL::uuid, p_sem_dono boolean DEFAULT false, p_acompanho boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s jsonb; un text; uid uuid; vt boolean;
begin
  s := crm_wa_sessao(p_token, 1); un := s->>'unidade'; uid := (s->>'usuario_id')::uuid;
  vt := crm_wa_ve_tudo(uid, un);
  return coalesce((select jsonb_agg(x.j order by x.ord desc nulls last) from (
    select c.ultima_mensagem_em ord,
           to_jsonb(c) || jsonb_build_object(
             'conta_rotulo', ct.rotulo, 'conta_numero', ct.numero_e164, 'conta_provider', ct.provider,
             'atendente_nome', au.nome,
             'transf_para_nome', tp.nome, 'transf_de_nome', td.nome,
             'acompanho', exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid)
                          or (c.atendente_id is distinct from uid and crm_wa_atende_por(uid, c.atendente_id, un)),
             'delegada', c.atendente_id is distinct from uid and crm_wa_atende_por(uid, c.atendente_id, un),
             'seguidores', coalesce((select jsonb_agg(jsonb_build_object('usuario_id', f.usuario_id, 'nome', u.nome) order by u.nome)
                                       from crm_wa_seguidores f join crm_usuarios u on u.id = f.usuario_id where f.conversa_id = c.id), '[]'::jsonb),
             'lead', case when l.id is null then null else jsonb_build_object('id', l.id, 'nome', l.nome, 'etapa', l.etapa, 'responsavel', l.responsavel) end) j
      from crm_wa_conversas c
      join crm_wa_contas ct on ct.id = c.conta_id
      left join crm_usuarios au on au.id = c.atendente_id
      left join crm_usuarios tp on tp.id = c.transf_para
      left join crm_usuarios td on td.id = c.transf_de
      left join crm_leads l on l.id = c.lead_id and l.unidade = un
     where c.unidade = un and not c.oculta and (p_conta_id is null or c.conta_id = p_conta_id)
       and case when coalesce(p_acompanho, false) then exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid)
                when not vt then (c.atendente_id = uid or c.transf_para = uid
                                  or exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid)
                                  or crm_wa_atende_por(uid, c.atendente_id, un))
                when p_sem_dono then c.atendente_id is null
                when p_atendente is not null then c.atendente_id = p_atendente
                else true end
     order by c.ultima_mensagem_em desc nulls last
     limit least(greatest(coalesce(p_limite, 300), 1), 500)) x), '[]'::jsonb);
end $function$;

CREATE OR REPLACE FUNCTION public.crm_wa_nao_lidas(p_token uuid)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s jsonb; un text; uid uuid;
begin
  s := crm_wa_sessao(p_token, 0);
  if (s->>'nivel')::int < 1 then return 0; end if;
  un := s->>'unidade'; uid := (s->>'usuario_id')::uuid;
  if crm_wa_ve_tudo(uid, un) then
    return coalesce((select sum(nao_lidas) from crm_wa_conversas where unidade = un and nao_lidas > 0 and not oculta
                       and (atendente_id = uid or atendente_id is null)), 0)::int;
  end if;
  return coalesce((select sum(nao_lidas) from crm_wa_conversas where unidade = un and nao_lidas > 0 and not oculta
                     and (atendente_id = uid or crm_wa_atende_por(uid, atendente_id, un))), 0)::int;
end $function$;

CREATE OR REPLACE FUNCTION public.crm_wa_painel(p_token uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare s jsonb; un text; uid uuid; vt boolean;
begin
  s := crm_wa_sessao(p_token, 1); un := s->>'unidade'; uid := (s->>'usuario_id')::uuid;
  vt := crm_wa_ve_tudo(uid, un);
  return jsonb_build_object(
    'eu', s || jsonb_build_object('ve_tudo', vt),
    'contas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'rotulo', c.rotulo, 'numero_e164', c.numero_e164, 'ambiente', c.ambiente, 'provider', c.provider, 'principal', c.principal) order by c.principal desc, c.rotulo)
                          from crm_wa_contas c where c.unidade = un and c.ativa), '[]'::jsonb),
    'templates', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'nome', t.nome, 'idioma', t.idioma, 'corpo', t.corpo, 'variaveis', t.variaveis, 'conta_id', t.conta_id) order by t.nome)
                          from crm_wa_templates t where t.unidade = un and t.status = 'aprovado'), '[]'::jsonb),
    -- todos os agentes aparecem para todos (transferir e acompanhar); contagens só para a gestão
    'agentes', coalesce((select jsonb_agg(jsonb_build_object(
                  'usuario_id', a.usuario_id, 'nome', a.nome, 'no_rodizio', a.no_rodizio,
                  'abertas', case when vt then (select count(*) from crm_wa_conversas c where c.unidade = un and not c.oculta and c.atendente_id = a.usuario_id and c.status <> 'resolvida') end,
                  'nao_lidas', case when vt then (select coalesce(sum(c.nao_lidas), 0) from crm_wa_conversas c where c.unidade = un and not c.oculta and c.atendente_id = a.usuario_id) end)
                  order by a.nome)
                from crm_wa_agentes(un) a), '[]'::jsonb),
    'sem_dono', case when vt then (select count(*) from crm_wa_conversas c where c.unidade = un and not c.oculta and c.atendente_id is null) else 0 end,
    'transf_para_mim', (select count(*) from crm_wa_conversas c where c.unidade = un and not c.oculta and c.transf_para = uid),
    'acompanho', (select count(*) from crm_wa_seguidores f join crm_wa_conversas c on c.id = f.conversa_id where c.unidade = un and not c.oculta and f.usuario_id = uid));
end $function$;

-- abrir conversa oculta por id também é negado
CREATE OR REPLACE FUNCTION public.crm_wa_conversa_do(s jsonb, p_conversa_id uuid)
 RETURNS crm_wa_conversas
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare c crm_wa_conversas; uid uuid := (s->>'usuario_id')::uuid;
begin
  select * into c from crm_wa_conversas where id = p_conversa_id and unidade = s->>'unidade' and not oculta;
  if not found then raise exception 'conversa_de_outra_unidade' using errcode = 'P0001'; end if;
  if c.atendente_id is distinct from uid and c.transf_para is distinct from uid
     and not exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid)
     and not crm_wa_atende_por(uid, c.atendente_id, s->>'unidade')
     and not crm_wa_ve_tudo(uid, s->>'unidade') then
    raise exception 'conversa_de_outro_agente' using errcode = 'P0001';
  end if;
  return c;
end $function$;

-- dado inicial (aplicado só no banco): Queimados · Marcus oculta 1 número, tirado daqui.
-- insert into public.crm_wa_ocultos (conta_id, wa_chave, unidade, obs)
-- select id, '<telefone removido>', unidade, 'pedido do Pedro em 03/12/2026'
--   from public.crm_wa_contas where evolution_instancia = 'queimados-marcus' and unidade = 'queimados'
-- on conflict do nothing;

notify pgrst, 'reload schema';