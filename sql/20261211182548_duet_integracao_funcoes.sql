-- Integração CRM x Claude Duet: funções.
-- Front (token de sessão): crm_duet_conexao_criar/status/revogar, crm_duet_sugestoes_listar, crm_duet_sugestao_decidir.
-- Edge Function crm-duet-mcp (service_role): crm_duet_auth, crm_duet_ler, crm_duet_sugerir.
-- Nada que o Duet pede é gravado no funil sem aprovação de uma pessoa no CRM.

create or replace function public.crm_duet_txt(p text)
returns text language sql immutable as $$
  -- texto do Duet vira texto puro seguro para os campos que o CRM exibe como HTML
  select case when p is null then null
    else replace(replace(replace(btrim(p),'&','&amp;'),'<','&lt;'),'>','&gt;') end
$$;

create or replace function public.crm_duet_plano(p text)
returns text language sql immutable as $$
  -- HTML do editor rico do CRM virando texto para o Duet ler
  select case when p is null then null else btrim(regexp_replace(regexp_replace(
    replace(replace(replace(replace(regexp_replace(p,'<br\s*/?>|</p>|</li>|</div>',E'\n','gi'),
      '&nbsp;',' '),'&lt;','<'),'&gt;','>'),'&amp;','&'),
    '<[^>]+>','','g'),E'\n{3,}',E'\n\n','g')) end
$$;

create or replace function public.crm_duet_mascara(p text)
returns text language sql immutable as $$
  select case when p is null or regexp_replace(p,'\D','','g')='' then null
    else '•••• ' || right(regexp_replace(p,'\D','','g'),4) end
$$;

create or replace function public.crm_duet_eh_admin(p_uid uuid, p_un text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists(select 1 from crm_usuario_unidades
    where usuario_id = p_uid and unidade = p_un and ativo and (admin or papel = 'admin'))
$$;

/* ---------------- front: conexão ---------------- */

create or replace function public.crm_duet_conexao_criar(p_token uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u crm_usuarios; v_un text; v_raw text; v_id uuid;
begin
  u := crm_sessao_user(p_token);
  v_un := crm_sessao_unidade(p_token);
  if not crm_duet_eh_admin(u.id, v_un) then raise exception 'sem_permissao' using errcode = 'P0001'; end if;
  update crm_duet_conexoes set revogado_em = now() where usuario_id = u.id and revogado_em is null;
  v_raw := encode(extensions.gen_random_bytes(32), 'hex');
  insert into crm_duet_conexoes (usuario_id, token_hash, criado_na_unidade)
  values (u.id, encode(extensions.digest(v_raw, 'sha256'), 'hex'), v_un)
  returning id into v_id;
  -- o token em claro só existe nesta resposta: o banco guarda o hash
  return jsonb_build_object('token', v_raw, 'id', v_id, 'criado_em', now());
end $$;

create or replace function public.crm_duet_conexao_status(p_token uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u crm_usuarios; v_un text; c crm_duet_conexoes;
begin
  u := crm_sessao_user(p_token);
  v_un := crm_sessao_unidade(p_token);
  select * into c from crm_duet_conexoes where usuario_id = u.id and revogado_em is null
   order by criado_em desc limit 1;
  return jsonb_build_object(
    'pode', crm_duet_eh_admin(u.id, v_un),
    'ativa', c.id is not null,
    'criado_em', c.criado_em,
    'ultimo_uso', c.ultimo_uso,
    'pendentes', (select count(*) from crm_duet_sugestoes s where s.unidade = v_un and s.status = 'pendente'
                   and (s.usuario_id = u.id or crm_duet_eh_admin(u.id, v_un))));
end $$;

create or replace function public.crm_duet_conexao_revogar(p_token uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare u crm_usuarios;
begin
  u := crm_sessao_user(p_token);
  update crm_duet_conexoes set revogado_em = now() where usuario_id = u.id and revogado_em is null;
end $$;

/* ---------------- front: sugestões ---------------- */

create or replace function public.crm_duet_sugestoes_listar(p_token uuid, p_status text default 'pendente')
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u crm_usuarios; v_un text; v_adm boolean;
begin
  u := crm_sessao_user(p_token);
  v_un := crm_sessao_unidade(p_token);
  v_adm := crm_duet_eh_admin(u.id, v_un);
  return coalesce((select jsonb_agg(x order by x.criado_em desc) from (
    select s.id, s.tipo, s.resumo, s.motivo, s.status, s.criado_em, s.decidido_em, s.decisao_obs, s.payload,
           s.lead_id, l.nome lead_nome, l.etapa lead_etapa, l.responsavel lead_responsavel,
           (select nome from crm_usuarios where id = s.usuario_id) pedido_por,
           (select nome from crm_usuarios where id = s.decidido_por) decidido_por
      from crm_duet_sugestoes s left join crm_leads l on l.id = s.lead_id
     where s.unidade = v_un
       and (p_status is null or s.status = p_status)
       and (s.usuario_id = u.id or v_adm)
     order by s.criado_em desc limit 200) x), '[]'::jsonb);
end $$;

create or replace function public.crm_duet_sugestao_decidir(p_token uuid, p_id uuid, p_aprovar boolean, p_obs text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare u crm_usuarios; v_un text; s crm_duet_sugestoes; l crm_leads; p jsonb;
        v_int uuid; v_dem uuid; v_res jsonb := '{}'::jsonb; v_ordem text[] := array['novo','contato_feito','respondeu'];
        v_prox date; v_hora time; v_canal text; v_etapa text;
begin
  u := crm_sessao_user(p_token);
  v_un := crm_sessao_unidade(p_token);
  select * into s from crm_duet_sugestoes where id = p_id and unidade = v_un for update;
  if not found then raise exception 'nao_encontrado' using errcode = 'P0001'; end if;
  if s.usuario_id <> u.id and not crm_duet_eh_admin(u.id, v_un) then raise exception 'sem_permissao' using errcode = 'P0001'; end if;
  if s.status <> 'pendente' then raise exception 'ja_decidida' using errcode = 'P0001'; end if;

  if not coalesce(p_aprovar, false) then
    update crm_duet_sugestoes set status = 'rejeitada', decidido_em = now(), decidido_por = u.id,
           decisao_obs = nullif(btrim(p_obs), '') where id = s.id;
    return jsonb_build_object('status', 'rejeitada');
  end if;

  p := s.payload;
  if s.lead_id is not null then
    select * into l from crm_leads where id = s.lead_id and unidade = v_un for update;
    if not found then raise exception 'lead_nao_encontrado' using errcode = 'P0001'; end if;
  end if;

  if s.tipo = 'interacao' then
    v_prox := nullif(p->>'proximo_contato', '')::date;
    v_hora := case when v_prox is null then null else nullif(p->>'proximo_contato_hora', '')::time end;
    v_canal := case when v_prox is null then null else nullif(p->>'proximo_canal', '') end;
    insert into crm_leads_interacoes (lead_id, tipo, autor, efetivo, motivo_nao_efetivo, nota,
           proximo_contato, proximo_contato_hora, proximo_canal, motivo_repique, unidade)
    values (l.id, p->>'tipo', u.nome, coalesce((p->>'efetivo')::boolean, true), nullif(p->>'motivo_nao_efetivo', ''),
            p->>'nota', v_prox, v_hora, v_canal, nullif(p->>'motivo_repique', ''), v_un)
    returning id into v_int;
    -- igual ao front (afterContato): o contato registrado define a agenda do lead, inclusive limpando
    update crm_leads set proximo_atendimento = v_prox, proximo_atendimento_hora = v_hora,
           proximo_canal = v_canal, updated_at = now() where id = l.id;
    -- igual ao front (avancaEtapa): contato efetivo que não é nota leva novo/contatado para "respondeu"
    if p->>'tipo' <> 'nota' and coalesce((p->>'efetivo')::boolean, true) and l.etapa = any(v_ordem[1:2]) then
      update crm_leads set etapa = 'respondeu', updated_at = now() where id = l.id;
      insert into crm_leads_etapas (lead_id, etapa, autor, unidade) values (l.id, 'respondeu', u.nome, v_un);
      v_res := v_res || jsonb_build_object('etapa', 'respondeu');
    end if;
    v_res := v_res || jsonb_build_object('interacao_id', v_int);

  elsif s.tipo = 'reagendar' then
    update crm_leads set proximo_atendimento = (p->>'data')::date,
           proximo_atendimento_hora = (p->>'hora')::time,
           proximo_canal = coalesce(nullif(p->>'canal', ''), proximo_canal), updated_at = now()
     where id = l.id;
    v_res := jsonb_build_object('proximo_atendimento', p->>'data', 'hora', p->>'hora');

  elsif s.tipo = 'etapa' then
    v_etapa := p->>'etapa';
    if l.etapa = v_etapa then raise exception 'lead_ja_na_etapa' using errcode = 'P0001'; end if;
    if l.etapa = 'fechado' then raise exception 'lead_fechado_mover_pelo_crm' using errcode = 'P0001'; end if;
    if v_etapa = 'negociacao' and (coalesce(btrim(l.nome_aluno), '') = '' or coalesce(btrim(l.nivel), '') = '') then
      raise exception 'falta_nome_aluno_ou_nivel' using errcode = 'P0001';
    end if;
    update crm_leads set etapa = v_etapa,
           data_fechamento = case when v_etapa = 'perdido' then crm_hoje_br() else null end,
           motivo_perda = case when v_etapa = 'perdido' then p->>'motivo_perda' else null end,
           updated_at = now()
     where id = l.id;
    insert into crm_leads_etapas (lead_id, etapa, autor, unidade) values (l.id, v_etapa, u.nome, v_un);
    v_res := jsonb_build_object('etapa', v_etapa);

  elsif s.tipo = 'demanda' then
    insert into crm_demandas (titulo, descricao, prioridade, prazo, status, origem, criado_por, responsaveis, unidade)
    values (p->>'titulo', p->>'descricao', coalesce(p->>'prioridade', 'media'), nullif(p->>'prazo', '')::date,
            'pendente', 'duet', u.nome,
            coalesce((select array_agg(x) from jsonb_array_elements_text(p->'responsaveis') x), array[u.nome]), v_un)
    returning id into v_dem;
    v_res := jsonb_build_object('demanda_id', v_dem);
  end if;

  update crm_duet_sugestoes set status = 'aprovada', decidido_em = now(), decidido_por = u.id,
         decisao_obs = nullif(btrim(p_obs), ''), resultado = v_res where id = s.id;
  return jsonb_build_object('status', 'aprovada', 'resultado', v_res);
end $$;

/* ---------------- Edge Function (service_role) ---------------- */

create or replace function public.crm_duet_auth(p_hash text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare c crm_duet_conexoes; u crm_usuarios;
begin
  select * into c from crm_duet_conexoes where token_hash = p_hash and revogado_em is null;
  if not found then return null; end if;
  select * into u from crm_usuarios where id = c.usuario_id and ativo;
  if not found then return null; end if;
  update crm_duet_conexoes set ultimo_uso = now() where id = c.id
     and (ultimo_uso is null or ultimo_uso < now() - interval '1 minute');
  return jsonb_build_object('conexao_id', c.id, 'usuario', u.nome);
end $$;

-- contexto de uma chamada: conexão válida + unidade permitida + nível no módulo
create or replace function public.crm_duet_ctx(p_conexao uuid, p_unidade text, p_mod text, p_min int)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v_uid uuid; v_nome text; v_un text; v_lista text[];
begin
  select c.usuario_id, u.nome into v_uid, v_nome from crm_duet_conexoes c join crm_usuarios u on u.id = c.usuario_id and u.ativo
   where c.id = p_conexao and c.revogado_em is null;
  if v_uid is null then raise exception 'conexao_invalida' using errcode = 'P0001'; end if;
  select array_agg(uu.unidade order by un.ordem) into v_lista
    from crm_usuario_unidades uu join crm_unidades un on un.slug = uu.unidade
   where uu.usuario_id = v_uid and uu.ativo and un.status <> 'inativa';
  if coalesce(btrim(p_unidade), '') = '' then
    if coalesce(array_length(v_lista, 1), 0) = 1 then v_un := v_lista[1];
    else raise exception 'informe_unidade: %', array_to_string(v_lista, ', ') using errcode = 'P0001'; end if;
  else
    v_un := btrim(lower(p_unidade));
    if not (v_un = any(coalesce(v_lista, '{}'))) then
      raise exception 'unidade_nao_permitida: use %', array_to_string(v_lista, ', ') using errcode = 'P0001';
    end if;
  end if;
  if p_min > 0 and crm_nivel_num(v_uid, p_mod, v_un) < p_min then
    raise exception 'sem_permissao em % na unidade %', p_mod, v_un using errcode = 'P0001';
  end if;
  return jsonb_build_object('uid', v_uid, 'nome', v_nome, 'un', v_un);
end $$;

create or replace function public.crm_duet_ler(p_conexao uuid, p_ferramenta text, p_args jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare a jsonb := coalesce(p_args, '{}'::jsonb); ctx jsonb; v_un text; v_uid uuid; v_nome text;
        v_hoje date := crm_hoje_br(); v_de date; v_ate date; v_lim int; v_out jsonb; v_q text; v_dig text;
        v_so_meu boolean; v_lead uuid;
begin
  begin
    if p_ferramenta = 'unidades' then
      ctx := crm_duet_ctx(p_conexao, (select uu.unidade from crm_duet_conexoes c join crm_usuario_unidades uu
               on uu.usuario_id = c.usuario_id and uu.ativo where c.id = p_conexao limit 1), 'leads', 0);
      v_uid := (ctx->>'uid')::uuid;
      v_out := jsonb_build_object('hoje', v_hoje, 'usuario', ctx->>'nome', 'unidades', (
        select jsonb_agg(jsonb_build_object('unidade', un.slug, 'nome', 'CNA ' || un.nome, 'status', un.status,
                 'papel', uu.papel) order by un.ordem)
          from crm_usuario_unidades uu join crm_unidades un on un.slug = uu.unidade
         where uu.usuario_id = v_uid and uu.ativo and un.status <> 'inativa'));

    elsif p_ferramenta = 'pendencias' then
      ctx := crm_duet_ctx(p_conexao, a->>'unidade', 'leads', 1);
      v_un := ctx->>'un'; v_uid := (ctx->>'uid')::uuid; v_nome := ctx->>'nome';
      v_ate := coalesce(nullif(a->>'ate', '')::date, v_hoje);
      v_lim := least(greatest(coalesce((a->>'limite')::int, 60), 1), 200);
      v_out := jsonb_build_object('unidade', v_un, 'hoje', v_hoje, 'ate', v_ate,
        'atendimentos', coalesce((select jsonb_agg(x) from (
            select l.id lead_id, l.nome, l.etapa, l.responsavel, l.proximo_atendimento data,
                   to_char(l.proximo_atendimento_hora, 'HH24:MI') hora, l.proximo_canal canal,
                   (l.proximo_atendimento < v_hoje) atrasado
              from crm_leads l
             where l.unidade = v_un and l.etapa not in ('fechado', 'perdido')
               and l.proximo_atendimento <= v_ate
               and (coalesce(a->>'responsavel', '') = '' or l.responsavel ilike a->>'responsavel')
             order by l.proximo_atendimento, l.proximo_atendimento_hora nulls first
             limit v_lim) x), '[]'::jsonb),
        'por_responsavel', coalesce((select jsonb_agg(x) from (
            select coalesce(l.responsavel, '(sem responsável)') responsavel,
                   count(*) filter (where l.proximo_atendimento < v_hoje) atrasados,
                   count(*) filter (where l.proximo_atendimento = v_hoje) hoje
              from crm_leads l
             where l.unidade = v_un and l.etapa not in ('fechado', 'perdido') and l.proximo_atendimento <= v_hoje
             group by 1 order by 2 desc) x), '[]'::jsonb),
        'demandas_minhas', case when crm_nivel_num(v_uid, 'tarefas', v_un) >= 1 then coalesce((select jsonb_agg(x) from (
            select d.id demanda_id, d.titulo, d.status, d.prioridade, d.prazo, (d.prazo < v_hoje) atrasada
              from crm_demandas d
             where d.unidade = v_un and d.status in ('pendente', 'andamento')
               and (v_nome = any(coalesce(d.responsaveis, '{}')) or d.responsavel = v_nome)
             order by d.prazo nulls last limit 30) x), '[]'::jsonb) else null end,
        'sugestoes_duet_pendentes', (select count(*) from crm_duet_sugestoes where unidade = v_un and status = 'pendente'));

    elsif p_ferramenta = 'buscar_leads' then
      ctx := crm_duet_ctx(p_conexao, a->>'unidade', 'leads', 1);
      v_un := ctx->>'un';
      v_q := nullif(btrim(a->>'busca'), '');
      v_dig := regexp_replace(coalesce(v_q, ''), '\D', '', 'g');
      v_lim := least(greatest(coalesce((a->>'limite')::int, 20), 1), 50);
      v_out := jsonb_build_object('unidade', v_un, 'leads', coalesce((select jsonb_agg(x) from (
        select l.id lead_id, l.nome, l.nome_aluno, l.etapa, l.responsavel, l.curso, l.origem, l.data_entrada,
               l.ultimo_contato, l.proximo_atendimento, to_char(l.proximo_atendimento_hora, 'HH24:MI') proximo_hora,
               crm_duet_mascara(l.whatsapp) whatsapp
          from crm_leads l
         where l.unidade = v_un
           and (v_q is null
                or (length(v_dig) >= 8 and l.wa_chave = crm_wa_chave(v_dig))
                or l.nome ilike '%' || v_q || '%' or l.nome_aluno ilike '%' || v_q || '%')
           and (coalesce(a->>'etapa', '') = '' or l.etapa = a->>'etapa')
           and (coalesce(a->>'responsavel', '') = '' or l.responsavel ilike a->>'responsavel')
         order by l.updated_at desc nulls last limit v_lim) x), '[]'::jsonb));

    elsif p_ferramenta = 'lead' then
      ctx := crm_duet_ctx(p_conexao, a->>'unidade', 'leads', 1);
      v_un := ctx->>'un';
      v_lead := nullif(a->>'lead_id', '')::uuid;
      select jsonb_build_object(
        'lead_id', l.id, 'unidade', l.unidade, 'nome', l.nome, 'nome_aluno', l.nome_aluno, 'idade', l.idade,
        'whatsapp', crm_duet_mascara(l.whatsapp), 'curso', l.curso, 'nivel', l.nivel, 'turma', l.turma,
        'etapa', l.etapa, 'motivo_perda', l.motivo_perda, 'responsavel', l.responsavel, 'origem', l.origem,
        'data_entrada', l.data_entrada, 'ultimo_contato', l.ultimo_contato, 'ultima_tentativa', l.ultima_tentativa,
        'tentativas_sem_retorno', l.tentativas_sem_retorno, 'proximo_atendimento', l.proximo_atendimento,
        'proximo_hora', to_char(l.proximo_atendimento_hora, 'HH24:MI'), 'proximo_canal', l.proximo_canal,
        'data_fechamento', l.data_fechamento, 'data_inicio_aulas', l.data_inicio_aulas,
        'sem_turma', l.sem_turma, 'turno_desejado', l.turno_desejado,
        'matricula_validada', l.matricula_validada_em is not null,
        'observacoes', left(crm_duet_plano(l.observacoes), 1500),
        'interacoes', coalesce((select jsonb_agg(x) from (
            select i.data, i.tipo, i.autor, i.efetivo, i.motivo_nao_efetivo, left(crm_duet_plano(i.nota), 800) nota,
                   i.proximo_contato, i.automatico
              from crm_leads_interacoes i where i.lead_id = l.id
             order by i.data desc, i.created_at desc limit 15) x), '[]'::jsonb),
        'etapas', coalesce((select jsonb_agg(x) from (
            select e.etapa, e.autor, e.data from crm_leads_etapas e where e.lead_id = l.id
             order by e.data desc limit 10) x), '[]'::jsonb),
        'tarefas_pendentes', coalesce((select jsonb_agg(x) from (
            select t.tipo, t.data_prevista, to_char(t.hora_prevista, 'HH24:MI') hora, t.responsavel, t.canal
              from crm_tarefas t where t.lead_id = l.id and t.status = 'pendente' order by t.data_prevista) x), '[]'::jsonb),
        'sugestoes_duet_pendentes', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'resumo', s.resumo))
            from crm_duet_sugestoes s where s.lead_id = l.id and s.status = 'pendente'), '[]'::jsonb))
        into v_out
        from crm_leads l where l.id = v_lead and l.unidade = v_un;
      if v_out is null then raise exception 'lead_nao_encontrado nesta unidade' using errcode = 'P0001'; end if;

    elsif p_ferramenta = 'funil' then
      ctx := crm_duet_ctx(p_conexao, a->>'unidade', 'leads', 1);
      v_un := ctx->>'un'; v_uid := (ctx->>'uid')::uuid; v_nome := ctx->>'nome';
      -- regra 9: sem rel_unidade, só a própria carteira
      v_so_meu := crm_nivel_num(v_uid, 'rel_unidade', v_un) < 1;
      v_de := coalesce(nullif(a->>'de', '')::date, date_trunc('month', v_hoje)::date);
      v_ate := coalesce(nullif(a->>'ate', '')::date, v_hoje);
      with base as (select * from crm_leads l where l.unidade = v_un and (not v_so_meu or l.responsavel = v_nome))
      select jsonb_build_object('unidade', v_un, 'de', v_de, 'ate', v_ate, 'so_minha_carteira', v_so_meu,
        'entradas', (select count(*) from base where data_entrada between v_de and v_ate),
        'entradas_por_origem', coalesce((select jsonb_object_agg(o, n) from (select coalesce(origem, '(sem origem)') o, count(*) n
            from base where data_entrada between v_de and v_ate group by 1) x), '{}'::jsonb),
        'matriculas', (select count(*) from base where etapa = 'fechado' and data_fechamento between v_de and v_ate),
        'matriculas_validadas', (select count(*) from base where etapa = 'fechado' and data_fechamento between v_de and v_ate
            and matricula_validada_em is not null),
        'matriculas_por_responsavel', coalesce((select jsonb_object_agg(r, n) from (select coalesce(responsavel, '(sem)') r, count(*) n
            from base where etapa = 'fechado' and data_fechamento between v_de and v_ate group by 1) x), '{}'::jsonb),
        'perdidos_por_motivo', coalesce((select jsonb_object_agg(m, n) from (select coalesce(motivo_perda, '(sem motivo)') m, count(*) n
            from base where etapa = 'perdido' and data_fechamento between v_de and v_ate group by 1) x), '{}'::jsonb),
        'ativos_por_etapa_hoje', coalesce((select jsonb_object_agg(etapa, n) from (select etapa, count(*) n
            from base where etapa not in ('fechado', 'perdido') group by 1) x), '{}'::jsonb),
        'ativos_por_responsavel_hoje', coalesce((select jsonb_agg(x) from (select coalesce(responsavel, '(sem)') responsavel,
            count(*) ativos, count(*) filter (where proximo_atendimento < v_hoje) atrasados,
            count(*) filter (where proximo_atendimento is null) sem_agenda
            from base where etapa not in ('fechado', 'perdido') group by 1 order by 2 desc) x), '[]'::jsonb),
        'observacao', 'Número oficial de meta é o do CNA Box; o CRM acompanha.')
      into v_out;

    elsif p_ferramenta = 'demandas' then
      ctx := crm_duet_ctx(p_conexao, a->>'unidade', 'tarefas', 1);
      v_un := ctx->>'un'; v_uid := (ctx->>'uid')::uuid; v_nome := ctx->>'nome';
      if coalesce(a->>'escopo', 'minhas') = 'todas' and not crm_duet_eh_admin(v_uid, v_un) then
        raise exception 'sem_permissao: escopo todas é só para admin' using errcode = 'P0001';
      end if;
      v_out := jsonb_build_object('unidade', v_un, 'demandas', coalesce((select jsonb_agg(x) from (
        select d.id demanda_id, d.titulo, left(crm_duet_plano(d.descricao), 600) descricao, d.status, d.prioridade,
               d.prazo, (d.prazo < v_hoje and d.status <> 'concluida') atrasada, d.responsaveis, d.origem,
               d.criado_por, d.criado_em, d.concluida_em
          from crm_demandas d
         where d.unidade = v_un
           and (coalesce(a->>'status', '') = '' and d.status in ('pendente', 'andamento') or d.status = a->>'status')
           and (coalesce(a->>'escopo', 'minhas') = 'todas'
                or v_nome = any(coalesce(d.responsaveis, '{}')) or d.responsavel = v_nome or d.criado_por = v_nome)
         order by d.prazo nulls last, d.criado_em desc limit 50) x), '[]'::jsonb));

    elsif p_ferramenta = 'agenda' then
      ctx := crm_duet_ctx(p_conexao, a->>'unidade', 'calendario', 1);
      v_un := ctx->>'un';
      v_de := coalesce(nullif(a->>'de', '')::date, v_hoje);
      v_ate := coalesce(nullif(a->>'ate', '')::date, v_de + 7);
      v_out := jsonb_build_object('unidade', v_un, 'de', v_de, 'ate', v_ate, 'eventos', coalesce((select jsonb_agg(x) from (
        select e.titulo, e.data, to_char(e.hora_inicio, 'HH24:MI') inicio, to_char(e.hora_fim, 'HH24:MI') fim,
               e.responsavel, e.participantes, left(crm_duet_plano(e.descricao), 300) descricao
          from crm_agenda_eventos e where e.unidade = v_un and e.data between v_de and v_ate
         order by e.data, e.hora_inicio nulls first limit 150) x), '[]'::jsonb));

    elsif p_ferramenta = 'sugestoes' then
      ctx := crm_duet_ctx(p_conexao, a->>'unidade', 'leads', 0);
      v_un := ctx->>'un';
      v_out := jsonb_build_object('unidade', v_un, 'sugestoes', coalesce((select jsonb_agg(x) from (
        select s.id, s.tipo, s.resumo, s.status, s.criado_em, s.decidido_em, s.decisao_obs, l.nome lead
          from crm_duet_sugestoes s left join crm_leads l on l.id = s.lead_id
         where s.unidade = v_un and (coalesce(a->>'status', '') = '' or s.status = a->>'status')
         order by s.criado_em desc limit 30) x), '[]'::jsonb));

    else
      raise exception 'ferramenta_desconhecida: %', p_ferramenta using errcode = 'P0001';
    end if;

    insert into crm_duet_chamadas (conexao_id, ferramenta, unidade, ok) values (p_conexao, p_ferramenta, v_un, true);
    return v_out;
  exception when others then
    insert into crm_duet_chamadas (conexao_id, ferramenta, unidade, ok, erro)
    values (case when exists(select 1 from crm_duet_conexoes where id = p_conexao) then p_conexao end,
            p_ferramenta, v_un, false, left(sqlerrm, 500));
    return jsonb_build_object('erro', sqlerrm);
  end;
end $$;

create or replace function public.crm_duet_sugerir(p_conexao uuid, p_args jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare a jsonb := coalesce(p_args, '{}'::jsonb); ctx jsonb; v_un text; v_uid uuid; v_nome text; v_tipo text := a->>'tipo';
        v_hoje date := crm_hoje_br(); l crm_leads; p jsonb; v_resumo text; v_id uuid; v_d date; v_h time; v_aviso text;
        v_resps text[]; v_falta text[];
begin
  begin
    if v_tipo not in ('interacao', 'reagendar', 'etapa', 'demanda') then
      raise exception 'tipo_invalido: use interacao, reagendar, etapa ou demanda' using errcode = 'P0001';
    end if;
    ctx := crm_duet_ctx(p_conexao, a->>'unidade', case when v_tipo = 'demanda' then 'tarefas' else 'leads' end, 2);
    v_un := ctx->>'un'; v_uid := (ctx->>'uid')::uuid; v_nome := ctx->>'nome';

    if v_tipo <> 'demanda' then
      select * into l from crm_leads where id = nullif(a->>'lead_id', '')::uuid and unidade = v_un;
      if not found then raise exception 'lead_nao_encontrado nesta unidade' using errcode = 'P0001'; end if;
    end if;

    if v_tipo = 'interacao' then
      if coalesce(a->>'tipo_contato', '') not in ('whatsapp', 'ligacao', 'email', 'visita', 'reuniao', 'nota') then
        raise exception 'tipo_contato_invalido: whatsapp, ligacao, email, visita, reuniao ou nota' using errcode = 'P0001';
      end if;
      if coalesce(btrim(a->>'nota'), '') = '' then raise exception 'nota_obrigatoria: descreva o contato' using errcode = 'P0001'; end if;
      v_d := nullif(a->>'proximo_contato', '')::date;
      v_h := nullif(a->>'proximo_contato_hora', '')::time;
      if v_d is not null and v_h is null then raise exception 'hora_obrigatoria para o próximo contato' using errcode = 'P0001'; end if;
      if v_d < v_hoje then raise exception 'proximo_contato_no_passado' using errcode = 'P0001'; end if;
      if v_d is not null and coalesce(a->>'proximo_canal', 'whatsapp') not in ('whatsapp','ligacao','email','visita','reuniao','teste_nivel','experimental') then
        raise exception 'proximo_canal_invalido' using errcode = 'P0001';
      end if;
      if coalesce(a->>'motivo_repique', '') not in ('', 'vai_pesquisar', 'sem_tempo', 'desempregado', 'nao_quer_agora') then
        raise exception 'motivo_repique_invalido' using errcode = 'P0001';
      end if;
      p := jsonb_build_object('tipo', a->>'tipo_contato', 'nota', crm_duet_txt(a->>'nota'),
             'efetivo', coalesce((a->>'efetivo')::boolean, true),
             'motivo_nao_efetivo', crm_duet_txt(nullif(a->>'motivo_nao_efetivo', '')),
             'proximo_contato', v_d, 'proximo_contato_hora', to_char(v_h, 'HH24:MI'),
             'proximo_canal', case when v_d is null then null else coalesce(nullif(a->>'proximo_canal', ''), 'whatsapp') end,
             'motivo_repique', nullif(a->>'motivo_repique', ''));
      v_resumo := 'Registrar ' || case when (p->>'efetivo')::boolean then 'contato' else 'tentativa sem retorno' end
        || ' (' || (p->>'tipo') || ') em ' || l.nome
        || case when v_d is null then '. Sem próximo contato: a agenda do lead fica vazia'
                else '. Próximo contato ' || to_char(v_d, 'DD/MM') || ' ' || to_char(v_h, 'HH24:MI') || ' por ' || (p->>'proximo_canal') end;

    elsif v_tipo = 'reagendar' then
      v_d := nullif(a->>'data', '')::date; v_h := nullif(a->>'hora', '')::time;
      if v_d is null or v_h is null then raise exception 'data_e_hora_obrigatorias' using errcode = 'P0001'; end if;
      if v_d < v_hoje then raise exception 'data_no_passado' using errcode = 'P0001'; end if;
      if l.etapa in ('fechado', 'perdido') then v_aviso := 'lead está em ' || l.etapa; end if;
      p := jsonb_build_object('data', v_d, 'hora', to_char(v_h, 'HH24:MI'), 'canal', nullif(a->>'canal', ''));
      v_resumo := 'Reagendar ' || l.nome || ' para ' || to_char(v_d, 'DD/MM') || ' ' || to_char(v_h, 'HH24:MI')
        || coalesce(' por ' || (p->>'canal'), '')
        || coalesce(' (hoje: ' || to_char(l.proximo_atendimento, 'DD/MM') || coalesce(' ' || to_char(l.proximo_atendimento_hora, 'HH24:MI'), '') || ')', '');

    elsif v_tipo = 'etapa' then
      if coalesce(a->>'etapa', '') not in ('contato_feito', 'respondeu', 'negociacao', 'perdido', 'aguardando_271') then
        raise exception 'etapa_invalida: use contato_feito, respondeu, negociacao, perdido ou aguardando_271. Experimental e matrícula fechada só pelo CRM (agendamento de teste e pós-venda).' using errcode = 'P0001';
      end if;
      if l.etapa = a->>'etapa' then raise exception 'lead_ja_na_etapa' using errcode = 'P0001'; end if;
      if l.etapa = 'fechado' then raise exception 'lead_fechado: mover pelo CRM' using errcode = 'P0001'; end if;
      if a->>'etapa' = 'perdido' and coalesce(a->>'motivo_perda', '') not in
         ('Sem retorno', 'Contato inválido', 'Preço', 'Sem turma disponível', 'Fora da região', 'Só robótica', 'Outro') then
        raise exception 'motivo_perda_obrigatorio: Sem retorno, Contato inválido, Preço, Sem turma disponível, Fora da região, Só robótica ou Outro' using errcode = 'P0001';
      end if;
      if a->>'etapa' = 'negociacao' and (coalesce(btrim(l.nome_aluno), '') = '' or coalesce(btrim(l.nivel), '') = '') then
        raise exception 'falta_nome_aluno_ou_nivel: preencha na ficha do CRM antes de negociação' using errcode = 'P0001';
      end if;
      p := jsonb_build_object('etapa', a->>'etapa', 'etapa_atual', l.etapa,
             'motivo_perda', case when a->>'etapa' = 'perdido' then a->>'motivo_perda' end);
      v_resumo := 'Mover ' || l.nome || ' de ' || l.etapa || ' para ' || (a->>'etapa')
        || coalesce(' (motivo: ' || (p->>'motivo_perda') || ')', '');

    elsif v_tipo = 'demanda' then
      if coalesce(btrim(a->>'titulo'), '') = '' then raise exception 'titulo_obrigatorio' using errcode = 'P0001'; end if;
      if coalesce(a->>'prioridade', 'media') not in ('alta', 'media', 'baixa') then raise exception 'prioridade_invalida' using errcode = 'P0001'; end if;
      v_d := nullif(a->>'prazo', '')::date;
      select array_agg(x) into v_resps from jsonb_array_elements_text(coalesce(a->'responsaveis', '[]'::jsonb)) x;
      if v_resps is null then v_resps := array[v_nome]; end if;
      select array_agg(r) into v_falta from unnest(v_resps) r
       where not exists (select 1 from crm_usuarios u join crm_usuario_unidades uu on uu.usuario_id = u.id
                          where u.nome = r and u.ativo and uu.unidade = v_un and uu.ativo);
      if v_falta is not null then
        raise exception 'responsavel_nao_encontrado na unidade: % (use o nome exato da equipe)', array_to_string(v_falta, ', ') using errcode = 'P0001';
      end if;
      p := jsonb_build_object('titulo', crm_duet_txt(a->>'titulo'), 'descricao', crm_duet_txt(nullif(a->>'descricao', '')),
             'prioridade', coalesce(a->>'prioridade', 'media'), 'prazo', v_d, 'responsaveis', to_jsonb(v_resps));
      v_resumo := 'Criar demanda "' || btrim(a->>'titulo') || '" para ' || array_to_string(v_resps, ', ')
        || coalesce(', prazo ' || to_char(v_d, 'DD/MM'), '');
    end if;

    -- mesma sugestão pendente não duplica
    select id into v_id from crm_duet_sugestoes
     where unidade = v_un and tipo = v_tipo and status = 'pendente'
       and lead_id is not distinct from l.id and payload = p limit 1;
    if v_id is null then
      insert into crm_duet_sugestoes (unidade, conexao_id, usuario_id, tipo, lead_id, payload, resumo, motivo)
      values (v_un, p_conexao, v_uid, v_tipo, l.id, p, v_resumo, left(nullif(btrim(a->>'motivo'), ''), 1000))
      returning id into v_id;
    end if;

    insert into crm_duet_chamadas (conexao_id, ferramenta, unidade, ok) values (p_conexao, 'sugerir_' || v_tipo, v_un, true);
    return jsonb_build_object('sugestao_id', v_id, 'status', 'pendente', 'unidade', v_un, 'resumo', v_resumo, 'aviso', v_aviso,
      'proximo_passo', 'Aguardando aprovação no CRM (botão Duet no topo). Nada foi alterado ainda.');
  exception when others then
    insert into crm_duet_chamadas (conexao_id, ferramenta, unidade, ok, erro)
    values (case when exists(select 1 from crm_duet_conexoes where id = p_conexao) then p_conexao end,
            'sugerir_' || coalesce(v_tipo, '?'), v_un, false, left(sqlerrm, 500));
    return jsonb_build_object('erro', sqlerrm);
  end;
end $$;

-- permissões: front só nas RPCs com token; o resto só service_role
revoke all on function public.crm_duet_auth(text), public.crm_duet_ctx(uuid, text, text, int),
  public.crm_duet_ler(uuid, text, jsonb), public.crm_duet_sugerir(uuid, jsonb),
  public.crm_duet_eh_admin(uuid, text) from public, anon, authenticated;
grant execute on function public.crm_duet_auth(text), public.crm_duet_ctx(uuid, text, text, int),
  public.crm_duet_ler(uuid, text, jsonb), public.crm_duet_sugerir(uuid, jsonb),
  public.crm_duet_eh_admin(uuid, text) to service_role;

revoke all on function public.crm_duet_conexao_criar(uuid), public.crm_duet_conexao_status(uuid),
  public.crm_duet_conexao_revogar(uuid), public.crm_duet_sugestoes_listar(uuid, text),
  public.crm_duet_sugestao_decidir(uuid, uuid, boolean, text) from public;
grant execute on function public.crm_duet_conexao_criar(uuid), public.crm_duet_conexao_status(uuid),
  public.crm_duet_conexao_revogar(uuid), public.crm_duet_sugestoes_listar(uuid, text),
  public.crm_duet_sugestao_decidir(uuid, uuid, boolean, text) to anon, authenticated;

notify pgrst, 'reload schema';
