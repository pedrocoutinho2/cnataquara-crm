-- Delegação de atendimento no WhatsApp (02/12/2026): o delegado vê e responde as conversas
-- cujo dono (atendente_id) é o titular, na unidade indicada, e pode assinar como ele mesmo ou como o titular.
create table if not exists public.crm_wa_delegacoes (
  unidade     text not null,
  titular_id  uuid not null references public.crm_usuarios(id) on delete cascade,
  delegado_id uuid not null references public.crm_usuarios(id) on delete cascade,
  ativo       boolean not null default true,
  criado_por  uuid references public.crm_usuarios(id),
  criado_em   timestamptz not null default now(),
  observacao  text,
  primary key (unidade, titular_id, delegado_id),
  check (titular_id <> delegado_id)
);
alter table public.crm_wa_delegacoes enable row level security;
-- sem policy para anon: acesso só pelas RPCs security definer

create or replace function public.crm_wa_atende_por(p_usuario uuid, p_titular uuid, p_unidade text)
returns boolean language sql stable security definer set search_path = public as $$
  select p_titular is not null and exists (
    select 1 from crm_wa_delegacoes d
     where d.unidade = p_unidade and d.titular_id = p_titular and d.delegado_id = p_usuario and d.ativo)
$$;

create or replace function public.crm_wa_conversa_do(s jsonb, p_conversa_id uuid)
returns crm_wa_conversas language plpgsql security definer set search_path = public as $$
declare c crm_wa_conversas; uid uuid := (s->>'usuario_id')::uuid;
begin
  select * into c from crm_wa_conversas where id = p_conversa_id and unidade = s->>'unidade';
  if not found then raise exception 'conversa_de_outra_unidade' using errcode = 'P0001'; end if;
  if c.atendente_id is distinct from uid and c.transf_para is distinct from uid
     and not exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid)
     and not crm_wa_atende_por(uid, c.atendente_id, s->>'unidade')
     and not crm_wa_ve_tudo(uid, s->>'unidade') then
    raise exception 'conversa_de_outro_agente' using errcode = 'P0001';
  end if;
  return c;
end $$;

create or replace function public.crm_wa_conversas_listar(p_token uuid, p_conta_id uuid default null, p_limite integer default 300,
  p_atendente uuid default null, p_sem_dono boolean default false, p_acompanho boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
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
             'acompanho', exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid),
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
     where c.unidade = un and (p_conta_id is null or c.conta_id = p_conta_id)
       and case when coalesce(p_acompanho, false) then exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid)
                when not vt then (c.atendente_id = uid or c.transf_para = uid
                                  or exists (select 1 from crm_wa_seguidores f where f.conversa_id = c.id and f.usuario_id = uid)
                                  or crm_wa_atende_por(uid, c.atendente_id, un))
                when p_sem_dono then c.atendente_id is null
                when p_atendente is not null then c.atendente_id = p_atendente
                else true end
     order by c.ultima_mensagem_em desc nulls last
     limit least(greatest(coalesce(p_limite, 300), 1), 500)) x), '[]'::jsonb);
end $$;

create or replace function public.crm_wa_nao_lidas(p_token uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare s jsonb; un text; uid uuid;
begin
  s := crm_wa_sessao(p_token, 0);
  if (s->>'nivel')::int < 1 then return 0; end if;
  un := s->>'unidade'; uid := (s->>'usuario_id')::uuid;
  if crm_wa_ve_tudo(uid, un) then
    return coalesce((select sum(nao_lidas) from crm_wa_conversas where unidade = un and nao_lidas > 0
                       and (atendente_id = uid or atendente_id is null)), 0)::int;
  end if;
  return coalesce((select sum(nao_lidas) from crm_wa_conversas where unidade = un and nao_lidas > 0
                     and (atendente_id = uid or crm_wa_atende_por(uid, atendente_id, un))), 0)::int;
end $$;

create or replace function public.crm_wa_conversa_abrir(p_token uuid, p_conversa_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare s jsonb; c crm_wa_conversas; uid uuid;
begin
  s := crm_wa_sessao(p_token, 1); uid := (s->>'usuario_id')::uuid;
  c := crm_wa_conversa_do(s, p_conversa_id);
  if c.nao_lidas > 0 and (c.atendente_id = uid or c.atendente_id is null
                          or crm_wa_atende_por(uid, c.atendente_id, s->>'unidade')) then
    update crm_wa_conversas set nao_lidas = 0 where id = c.id;
  end if;
end $$;

revoke all on function public.crm_wa_atende_por(uuid, uuid, text) from anon, public;
grant execute on function public.crm_wa_atende_por(uuid, uuid, text) to service_role;

-- Taquara: Roberta Marques atende pelo Patrick Miguez
insert into public.crm_wa_delegacoes (unidade, titular_id, delegado_id, observacao)
values ('taquara', 'ae463dfd-67a6-4eb1-bb71-7012dbf73f1b', 'cb9f9ab9-2684-448e-b6bf-b4b293b4cb58',
        'Pedido do Pedro em 02/12/2026: Roberta vê e responde as conversas do Patrick, assinando como ela ou como ele.')
on conflict do nothing;

notify pgrst, 'reload schema';