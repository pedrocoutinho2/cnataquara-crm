-- Mural em rede: comunicados e promoções compartilhados entre unidades (09/12/2026)
-- Base: CRM CNA gpnwmsnayrqjcmhqrtpx · escopo: rede (schema)
-- Cada unidade continua com a própria linha em crm_avisos; linhas compartilhadas têm o mesmo grupo_id.
-- Ajuste pontual = editar só a versão de uma unidade. Escrita entre unidades só por RPC com token,
-- e só para quem é admin em CADA unidade envolvida (decisão do Pedro, 09/12/2026).

alter table crm_avisos add column if not exists grupo_id uuid;
alter table crm_avisos add column if not exists atualizado_por text;
comment on column crm_avisos.grupo_id is
  'Mesmo valor nas versões de um comunicado/promoção compartilhado entre unidades. Null = só desta unidade.';
create unique index if not exists crm_avisos_grupo_unidade
  on crm_avisos (grupo_id, unidade) where grupo_id is not null;

-- admin com vínculo ativo na unidade (coordenação fica de fora: decisão de 09/12/2026)
create or replace function crm_avisos_admin_rede(p_usuario uuid, p_unidade text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
      from crm_usuario_unidades uu
      join crm_usuarios u on u.id = uu.usuario_id and u.ativo
      join crm_unidades un on un.slug = uu.unidade and un.status = 'ativa'
     where uu.usuario_id = p_usuario and uu.unidade = p_unidade and uu.ativo
       and (uu.admin or uu.papel = 'admin'));
$$;
revoke all on function crm_avisos_admin_rede(uuid, text) from public, anon, authenticated;

-- sessão válida + admin na unidade da sessão
create or replace function crm_avisos_ctx(p_token uuid)
returns table (uid uuid, nome text, un text)
language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid; v_un text; v_nome text;
begin
  select s.usuario_id, s.unidade into v_uid, v_un
    from crm_sessoes s where s.token = p_token and s.expira_em > now();
  if v_uid is null then raise exception 'sessao_invalida' using errcode = 'P0001'; end if;
  if v_un is null then raise exception 'unidade_nao_escolhida' using errcode = 'P0001'; end if;
  select u.nome into v_nome from crm_usuarios u where u.id = v_uid and u.ativo;
  if v_nome is null then raise exception 'sessao_invalida' using errcode = 'P0001'; end if;
  if not crm_avisos_admin_rede(v_uid, v_un) then raise exception 'sem_permissao' using errcode = 'P0001'; end if;
  return query select v_uid, v_nome, v_un;
end $$;
revoke all on function crm_avisos_ctx(uuid) from public, anon, authenticated;

-- Unidades onde quem está logado pode compartilhar e as versões do grupo do aviso.
-- p_id null = aviso novo (só a lista de unidades).
create or replace function crm_avisos_rede(p_token uuid, p_id uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; a crm_avisos;
begin
  select * into c from crm_avisos_ctx(p_token);
  if p_id is not null then
    select * into a from crm_avisos where id = p_id;
    if a.id is null or not crm_avisos_admin_rede(c.uid, a.unidade) then
      raise exception 'nao_encontrado' using errcode = 'P0001';
    end if;
  end if;
  return jsonb_build_object(
    'unidades', coalesce((
      select jsonb_agg(jsonb_build_object('slug', un.slug, 'nome', un.nome) order by un.ordem)
        from crm_unidades un
       where un.status = 'ativa' and crm_avisos_admin_rede(c.uid, un.slug)), '[]'::jsonb),
    'versoes', case when a.grupo_id is null then '[]'::jsonb else coalesce((
      select jsonb_agg(to_jsonb(v) || jsonb_build_object('unidade_nome', un.nome) order by un.ordem)
        from crm_avisos v join crm_unidades un on un.slug = v.unidade
       where v.grupo_id = a.grupo_id and crm_avisos_admin_rede(c.uid, v.unidade)), '[]'::jsonb) end,
    'versoes_sem_acesso', case when a.grupo_id is null then 0 else (
      select count(*) from crm_avisos v
       where v.grupo_id = a.grupo_id and not crm_avisos_admin_rede(c.uid, v.unidade)) end);
end $$;

-- Salva um aviso (novo na unidade da sessão, ou a versão p_id de qualquer unidade onde é admin)
-- e aplica o mesmo conteúdo nas unidades de p_unidades: atualiza a versão que já existe
-- ou cria uma cópia. Unidade que não está em p_unidades não é tocada (ajuste pontual preservado).
create or replace function crm_avisos_salvar_rede(p_token uuid, p_id uuid, p_dados jsonb, p_unidades text[] default '{}')
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  c record; a crm_avisos; r crm_avisos; v_un text; v_grupo uuid; x text; alvos text[];
  v_tit text; v_tipo text; v_corpo text; v_dest boolean; v_ativo boolean; v_ordem int; v_ini date; v_fim date;
  n_upd int := 0; n_new int := 0;
begin
  select * into c from crm_avisos_ctx(p_token);

  v_tit := trim(coalesce(p_dados->>'titulo',''));
  if v_tit = '' then raise exception 'titulo_vazio' using errcode = 'P0001'; end if;
  v_tipo := coalesce(nullif(p_dados->>'tipo',''), 'promocao');
  if v_tipo not in ('promocao','aviso') then raise exception 'tipo_invalido' using errcode = 'P0001'; end if;
  v_corpo := coalesce(p_dados->>'corpo','');
  v_dest  := coalesce((p_dados->>'destaque')::boolean, false);
  v_ativo := coalesce((p_dados->>'ativo')::boolean, true);
  v_ordem := coalesce(nullif(p_dados->>'ordem','')::int, 0);
  v_ini   := coalesce(nullif(p_dados->>'vigencia_inicio','')::date, current_date);
  v_fim   := nullif(p_dados->>'vigencia_fim','')::date;
  if v_fim is not null and v_fim < v_ini then raise exception 'vigencia_invalida' using errcode = 'P0001'; end if;

  if p_id is not null then
    select * into a from crm_avisos where id = p_id for update;
    if a.id is null or not crm_avisos_admin_rede(c.uid, a.unidade) then
      raise exception 'nao_encontrado' using errcode = 'P0001';
    end if;
    v_un := a.unidade; v_grupo := a.grupo_id;
  else
    v_un := c.un;
  end if;

  select coalesce(array_agg(distinct u), '{}') into alvos
    from unnest(coalesce(p_unidades, '{}')) u where u is not null and u <> v_un;
  foreach x in array alvos loop
    if not crm_avisos_admin_rede(c.uid, x) then raise exception 'unidade_nao_permitida' using errcode = 'P0001'; end if;
  end loop;
  if v_grupo is null and cardinality(alvos) > 0 then v_grupo := gen_random_uuid(); end if;

  if p_id is not null then
    update crm_avisos set titulo = v_tit, tipo = v_tipo, corpo = v_corpo, destaque = v_dest, ativo = v_ativo,
           ordem = v_ordem, vigencia_inicio = v_ini, vigencia_fim = v_fim, grupo_id = v_grupo,
           atualizado_em = now(), atualizado_por = c.nome
     where id = p_id returning * into r;
  else
    insert into crm_avisos (unidade, titulo, tipo, corpo, destaque, ativo, ordem, vigencia_inicio, vigencia_fim,
                            grupo_id, criado_por, atualizado_por)
    values (v_un, v_tit, v_tipo, v_corpo, v_dest, v_ativo, v_ordem, v_ini, v_fim, v_grupo, c.nome, c.nome)
    returning * into r;
  end if;

  foreach x in array alvos loop
    update crm_avisos set titulo = v_tit, tipo = v_tipo, corpo = v_corpo, destaque = v_dest, ativo = v_ativo,
           ordem = v_ordem, vigencia_inicio = v_ini, vigencia_fim = v_fim,
           atualizado_em = now(), atualizado_por = c.nome
     where grupo_id = v_grupo and unidade = x;
    if found then n_upd := n_upd + 1;
    else
      insert into crm_avisos (unidade, titulo, tipo, corpo, destaque, ativo, ordem, vigencia_inicio, vigencia_fim,
                              grupo_id, criado_por, atualizado_por)
      values (x, v_tit, v_tipo, v_corpo, v_dest, v_ativo, v_ordem, v_ini, v_fim, v_grupo, c.nome, c.nome);
      n_new := n_new + 1;
    end if;
  end loop;

  return jsonb_build_object('aviso', to_jsonb(r), 'atualizadas', n_upd, 'criadas', n_new);
end $$;

-- Remove a versão de UMA unidade (as outras continuam).
create or replace function crm_avisos_remover_versao(p_token uuid, p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c record; a crm_avisos;
begin
  select * into c from crm_avisos_ctx(p_token);
  select * into a from crm_avisos where id = p_id;
  if a.id is null or not crm_avisos_admin_rede(c.uid, a.unidade) then
    raise exception 'nao_encontrado' using errcode = 'P0001';
  end if;
  delete from crm_avisos where id = p_id;
  return jsonb_build_object('ok', true, 'unidade', a.unidade);
end $$;

-- Sobrou uma versão só no grupo: deixa de ser compartilhado.
create or replace function crm_avisos_grupo_limpa()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.grupo_id is not null
     and (select count(*) from crm_avisos where grupo_id = old.grupo_id) = 1 then
    update crm_avisos set grupo_id = null where grupo_id = old.grupo_id;
  end if;
  return null;
end $$;
create or replace trigger z_avisos_grupo_limpa after delete on crm_avisos
  for each row execute function crm_avisos_grupo_limpa();

notify pgrst, 'reload schema';
