alter table public.crm_leads
  add column if not exists matricula_validada_em timestamptz,
  add column if not exists matricula_validada_por uuid references public.crm_usuarios(id);
create or replace function public.crm_leads_guarda_validacao()
returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('crm.libera_validacao', true), '') = 'on' then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.matricula_validada_em := null;
    new.matricula_validada_por := null;
  else
    new.matricula_validada_em := old.matricula_validada_em;
    new.matricula_validada_por := old.matricula_validada_por;
  end if;
  return new;
end $$;
drop trigger if exists a01_leads_guarda_validacao on public.crm_leads;
create trigger a01_leads_guarda_validacao
  before insert or update on public.crm_leads
  for each row execute function public.crm_leads_guarda_validacao();
create index if not exists crm_leads_race_idx
  on public.crm_leads (unidade, data_fechamento)
  where etapa = 'fechado' and matricula_validada_em is not null;
create or replace function public.matricula_validar(p_token uuid, p_lead uuid, p_validar boolean)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u crm_usuarios; un text; l crm_leads;
begin
  u := crm_exige(p_token, 'metas', 2);
  un := crm_sessao_unidade(p_token);
  select * into l from crm_leads where id = p_lead and unidade = un;
  if not found then raise exception 'lead_nao_encontrado' using errcode = 'P0001'; end if;
  if p_validar and l.etapa <> 'fechado' then
    raise exception 'lead_nao_fechado' using errcode = 'P0001';
  end if;
  perform set_config('crm.libera_validacao', 'on', true);
  update crm_leads set
    matricula_validada_em  = case when p_validar then now() else null end,
    matricula_validada_por = case when p_validar then u.id else null end
  where id = p_lead and unidade = un
  returning * into l;
  perform set_config('crm.libera_validacao', '', true);
  return jsonb_build_object('id', l.id, 'validada_em', l.matricula_validada_em, 'validada_por', u.nome);
end $$;
create table if not exists public.crm_race_desafios (
  id uuid primary key default gen_random_uuid(),
  competencia date not null check (competencia = date_trunc('month', competencia)::date),
  tipo text not null check (tipo in ('duelo_escolas', 'melhor_por_escola')),
  titulo text not null,
  descricao text,
  unidades text[] not null check (cardinality(unidades) >= 1),
  premio_rs numeric(10,2),
  premio_base text not null default 'vencedor' check (premio_base in ('vencedor', 'por_consultor')),
  ordem int not null default 1,
  ativo boolean not null default true,
  criado_por uuid references public.crm_usuarios(id),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.crm_race_desafios enable row level security;
revoke all on public.crm_race_desafios from anon, authenticated;
create or replace function public.race_desafio_salvar(p_token uuid, p_d jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare u crm_usuarios; v_id uuid; v_un text[];
begin
  u := crm_exige(p_token, 'metas', 2);
  select array_agg(x) into v_un from jsonb_array_elements_text(p_d->'unidades') x
   where x in ('taquara', 'queimados', 'jardim-america');
  if v_un is null then raise exception 'unidades_invalidas' using errcode = 'P0001'; end if;
  v_id := nullif(p_d->>'id', '')::uuid;
  if v_id is null then
    insert into crm_race_desafios (competencia, tipo, titulo, descricao, unidades, premio_rs, premio_base, ordem, criado_por)
    values (date_trunc('month', (p_d->>'competencia')::date)::date, p_d->>'tipo', p_d->>'titulo', nullif(p_d->>'descricao', ''),
            v_un, nullif(p_d->>'premio_rs', '')::numeric, coalesce(nullif(p_d->>'premio_base', ''), 'vencedor'),
            coalesce(nullif(p_d->>'ordem', '')::int, 1), u.id)
    returning id into v_id;
  else
    update crm_race_desafios set
      competencia = date_trunc('month', (p_d->>'competencia')::date)::date,
      tipo = p_d->>'tipo', titulo = p_d->>'titulo', descricao = nullif(p_d->>'descricao', ''),
      unidades = v_un, premio_rs = nullif(p_d->>'premio_rs', '')::numeric,
      premio_base = coalesce(nullif(p_d->>'premio_base', ''), 'vencedor'),
      ordem = coalesce(nullif(p_d->>'ordem', '')::int, 1), atualizado_em = now()
    where id = v_id;
    if not found then raise exception 'desafio_nao_encontrado' using errcode = 'P0001'; end if;
  end if;
  return v_id;
end $$;
create or replace function public.race_desafio_excluir(p_token uuid, p_id uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  perform crm_exige(p_token, 'metas', 2);
  update crm_race_desafios set ativo = false, atualizado_em = now() where id = p_id;
end $$;
create or replace function public.race_painel(p_token uuid, p_mes date default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare
  u crm_usuarios; un text;
  v_ini date := date_trunc('month', coalesce(p_mes, current_date))::date;
  v_fim date := (date_trunc('month', coalesce(p_mes, current_date)) + interval '1 month')::date;
  v_ant date := (date_trunc('month', coalesce(p_mes, current_date)) - interval '1 month')::date;
  v_dia int; v_ant_corte date; r jsonb; v_pode_editar boolean;
begin
  u := crm_exige(p_token, 'race', 1);
  un := crm_sessao_unidade(p_token);
  v_pode_editar := crm_nivel_num(u.id, 'metas', un) >= 2;
  v_dia := case when current_date >= v_ini and current_date < v_fim
                then extract(day from current_date)::int else 31 end;
  v_ant_corte := least(v_ant + (v_dia - 1), v_ini - 1);
  with mat as (
    select l.unidade, l.responsavel, l.data_fechamento
      from crm_leads l
     where l.etapa = 'fechado' and l.matricula_validada_em is not null
       and l.data_fechamento >= v_ant and l.data_fechamento < v_fim
  ),
  part as (
    select distinct uu.unidade, cu.nome
      from crm_usuario_unidades uu join crm_usuarios cu on cu.id = uu.usuario_id
     where uu.ativo and cu.ativo and (uu.consultor or uu.papel = 'comercial')
  ),
  cons as (
    select p.unidade, p.nome,
           count(m.*) filter (where m.data_fechamento >= v_ini) as mes,
           count(m.*) filter (where m.data_fechamento < v_ini and m.data_fechamento <= v_ant_corte) as ant,
           max(m.data_fechamento) filter (where m.data_fechamento >= v_ini) as chegou_em
      from part p left join mat m on m.unidade = p.unidade and m.responsavel = p.nome
     group by 1, 2
  )
  select jsonb_build_object(
    'mes', v_ini, 'dia_corte', v_dia, 'pode_editar', v_pode_editar,
    'desafios', coalesce((select jsonb_agg(jsonb_build_object(
        'id', d.id, 'tipo', d.tipo, 'titulo', d.titulo, 'descricao', d.descricao, 'unidades', d.unidades,
        'premio_rs', d.premio_rs, 'premio_base', d.premio_base, 'ordem', d.ordem) order by d.ordem, d.criado_em)
      from crm_race_desafios d where d.competencia = v_ini and d.ativo), '[]'::jsonb),
    'consultores', coalesce((select jsonb_agg(jsonb_build_object(
        'unidade', c.unidade, 'nome', c.nome, 'mes', c.mes, 'ant', c.ant, 'chegou_em', c.chegou_em)
        order by c.unidade, c.mes desc, c.chegou_em nulls last, c.nome) from cons c), '[]'::jsonb),
    'escolas', coalesce((select jsonb_agg(jsonb_build_object('unidade', e.unidade, 'total', e.total,
        'chegou_em', e.chegou_em, 'pendentes', case when v_pode_editar then e.pend end))
      from (select x.unidade,
                   (select count(*) from mat m where m.unidade = x.unidade and m.data_fechamento >= v_ini) total,
                   (select max(m.data_fechamento) from mat m where m.unidade = x.unidade and m.data_fechamento >= v_ini) chegou_em,
                   (select count(*) from crm_leads l where l.unidade = x.unidade and l.etapa = 'fechado'
                       and l.matricula_validada_em is null and l.data_fechamento >= v_ini and l.data_fechamento < v_fim) pend
              from unnest(array['taquara', 'queimados', 'jardim-america']) x(unidade)) e), '[]'::jsonb),
    'diario', coalesce((select jsonb_agg(jsonb_build_object('unidade', m.unidade, 'dia', m.data_fechamento, 'n', m.n)
        order by m.data_fechamento)
      from (select unidade, data_fechamento, count(*) n from mat where data_fechamento >= v_ini group by 1, 2) m), '[]'::jsonb)
  ) into r;
  return r;
end $$;
insert into public.crm_papel_permissoes (papel, modulo, nivel)
select p, 'race', case when p = 'admin' then 'total' else 'ver' end
  from unnest(array['admin', 'coordenacao', 'comercial', 'pedagogico', 'secretaria']) p
 where not exists (select 1 from public.crm_papel_permissoes x where x.papel = p and x.modulo = 'race');
revoke all on function public.matricula_validar(uuid, uuid, boolean) from public;
revoke all on function public.race_desafio_salvar(uuid, jsonb) from public;
revoke all on function public.race_desafio_excluir(uuid, uuid) from public;
revoke all on function public.race_painel(uuid, date) from public;
grant execute on function public.matricula_validar(uuid, uuid, boolean) to anon, authenticated;
grant execute on function public.race_desafio_salvar(uuid, jsonb) to anon, authenticated;
grant execute on function public.race_desafio_excluir(uuid, uuid) to anon, authenticated;
grant execute on function public.race_painel(uuid, date) to anon, authenticated;
notify pgrst, 'reload schema';