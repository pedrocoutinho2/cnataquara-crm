-- Banco de currículos (rede) · CRM CNA gpnwmsnayrqjcmhqrtpx · 17/12/2026
-- Acesso só admin e coordenação da unidade da sessão (RPC com token). Tabela sem policy para anon.
-- A Dani salva o currículo recebido no WhatsApp e passa a conversa para o responsável do setor
-- (crm_configs curriculo_resp_professor / curriculo_resp_outros; sem config, toda a coordenação).

create table if not exists public.crm_curriculos (
  id             uuid primary key default gen_random_uuid(),
  unidade        text not null,
  setor          text not null default 'outro'
                 check (setor in ('professor','secretaria','comercial','administrativo','outro')),
  nome           text,
  telefone       text,
  cargo          text,
  resumo         text,
  conversa_id    uuid references public.crm_wa_conversas(id) on delete set null,
  mensagem_id    uuid references public.crm_wa_mensagens(id) on delete set null,
  arquivo_path   text,
  arquivo_mime   text,
  arquivo_nome   text,
  responsavel_id uuid references public.crm_usuarios(id) on delete set null,
  status         text not null default 'novo'
                 check (status in ('novo','em_analise','entrevista','contratado','banco','descartado')),
  observacao     text,
  origem         text not null default 'dani' check (origem in ('dani','manual')),
  criado_por     uuid references public.crm_usuarios(id) on delete set null,
  atualizado_por uuid references public.crm_usuarios(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists crm_curriculos_unidade_idx on public.crm_curriculos (unidade, setor, status, created_at desc);
create unique index if not exists crm_curriculos_mensagem_uq on public.crm_curriculos (mensagem_id) where mensagem_id is not null;
comment on table public.crm_curriculos is 'Banco de currículos por unidade e setor. Acesso só por RPC (admin e coordenação).';

alter table public.crm_curriculos enable row level security;
revoke all on public.crm_curriculos from anon, authenticated;

insert into public.crm_notif_regras (tipo, modo, ativo, unidade, descricao, escala_min)
select 'dani_curriculo', 'escalonado', true, null, 'Dani recebeu um currículo e passou a conversa para o responsável do setor', 60
where not exists (select 1 from public.crm_notif_regras where tipo = 'dani_curriculo' and unidade is null);

-- responsável do setor pela config da unidade (só se for usuário ativo da unidade)
create or replace function public.crm_curriculo_responsavel(p_unidade text, p_setor text)
returns uuid language sql stable security definer set search_path to 'public' as $$
  select u.id from crm_configs c
    join crm_usuarios u on u.id::text = nullif(c.valor, '') and u.ativo
    join crm_usuario_unidades uu on uu.usuario_id = u.id and uu.unidade = p_unidade and coalesce(uu.ativo, true)
   where c.unidade = p_unidade
     and c.chave = case when p_setor = 'professor' then 'curriculo_resp_professor' else 'curriculo_resp_outros' end
   limit 1
$$;

-- sessão com acesso ao banco: admin ou coordenação na unidade da sessão
create or replace function public.crm_curriculos_sessao(p_token uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare uid uuid; un text; ok boolean;
begin
  select usuario_id, unidade into uid, un from crm_sessoes where token = p_token and expira_em > now();
  if uid is null then raise exception 'sessao_invalida' using errcode = 'P0001'; end if;
  if un is null then raise exception 'unidade_nao_escolhida' using errcode = 'P0001'; end if;
  select coalesce(u.admin, false) or exists (
           select 1 from crm_usuario_unidades uu where uu.usuario_id = u.id and uu.unidade = un
              and coalesce(uu.ativo, true) and uu.papel in ('admin','coordenacao'))
    into ok from crm_usuarios u where u.id = uid and u.ativo;
  if ok is null then raise exception 'sessao_invalida' using errcode = 'P0001'; end if;
  if not ok then raise exception 'sem_permissao' using errcode = 'P0001'; end if;
  return jsonb_build_object('usuario_id', uid, 'unidade', un);
end $$;

create or replace function public.crm_curriculos_listar(p_token uuid, p_setor text default null, p_status text default null,
                                                        p_busca text default null, p_limite int default 100, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare s jsonb := crm_curriculos_sessao(p_token);
begin
  return coalesce((
    select jsonb_agg(x order by x.created_at desc) from (
      select k.id, k.setor, k.status, k.nome, k.telefone, k.cargo, k.resumo, k.observacao, k.origem,
             k.responsavel_id, r.nome as responsavel_nome, k.conversa_id, k.mensagem_id,
             (k.arquivo_path is not null or k.mensagem_id is not null) as tem_arquivo, k.arquivo_nome, k.arquivo_mime,
             k.created_at, k.updated_at
        from crm_curriculos k left join crm_usuarios r on r.id = k.responsavel_id
       where k.unidade = s->>'unidade'
         and (p_setor is null or k.setor = p_setor)
         and (p_status is null or k.status = p_status)
         and (p_busca is null or k.nome ilike '%' || p_busca || '%' or k.cargo ilike '%' || p_busca || '%'
              or k.telefone like '%' || regexp_replace(p_busca, '\D', '', 'g') || '%')
       order by k.created_at desc
       limit least(greatest(coalesce(p_limite, 100), 1), 500) offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb);
end $$;

create or replace function public.crm_curriculo_atualizar(p_token uuid, p_id uuid, p_dados jsonb)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb := crm_curriculos_sessao(p_token); v crm_curriculos;
begin
  update crm_curriculos k set
     setor = coalesce(p_dados->>'setor', k.setor),
     status = coalesce(p_dados->>'status', k.status),
     nome = case when p_dados ? 'nome' then nullif(trim(p_dados->>'nome'), '') else k.nome end,
     cargo = case when p_dados ? 'cargo' then nullif(trim(p_dados->>'cargo'), '') else k.cargo end,
     observacao = case when p_dados ? 'observacao' then nullif(trim(p_dados->>'observacao'), '') else k.observacao end,
     responsavel_id = case when p_dados ? 'responsavel_id' then nullif(p_dados->>'responsavel_id', '')::uuid else k.responsavel_id end,
     atualizado_por = (s->>'usuario_id')::uuid, updated_at = now()
   where k.id = p_id and k.unidade = s->>'unidade'
  returning * into v;
  if not found then raise exception 'nao_encontrado' using errcode = 'P0001'; end if;
  return to_jsonb(v);
end $$;

-- salvar manualmente a partir de uma mensagem com arquivo na conversa (quando a Dani não pegou)
create or replace function public.crm_curriculo_salvar(p_token uuid, p_mensagem_id uuid, p_setor text default 'outro',
                                                       p_nome text default null, p_cargo text default null, p_observacao text default null)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare s jsonb := crm_curriculos_sessao(p_token); m crm_wa_mensagens; c crm_wa_conversas; v_id uuid; v_setor text;
begin
  select * into m from crm_wa_mensagens where id = p_mensagem_id and unidade = s->>'unidade';
  if not found or m.midia_path is null then raise exception 'mensagem_sem_arquivo' using errcode = 'P0001'; end if;
  select * into c from crm_wa_conversas where id = m.conversa_id;
  v_setor := case when p_setor in ('professor','secretaria','comercial','administrativo','outro') then p_setor else 'outro' end;
  insert into crm_curriculos (unidade, setor, nome, telefone, cargo, observacao, conversa_id, mensagem_id,
                              arquivo_path, arquivo_mime, arquivo_nome, responsavel_id, origem, criado_por, atualizado_por)
  values (s->>'unidade', v_setor, coalesce(nullif(trim(p_nome), ''), nullif(c.nome_contato, ''), nullif(c.nome_perfil, '')),
          c.numero_e164, nullif(trim(p_cargo), ''), nullif(trim(p_observacao), ''), m.conversa_id, m.id,
          m.midia_path, m.midia_mime, m.midia_nome, crm_curriculo_responsavel(s->>'unidade', v_setor), 'manual',
          (s->>'usuario_id')::uuid, (s->>'usuario_id')::uuid)
  on conflict (mensagem_id) where mensagem_id is not null do update set updated_at = now()
  returning id into v_id;
  return jsonb_build_object('ok', true, 'id', v_id);
end $$;

-- caminho do arquivo para a wa-media assinar (checa acesso ao banco)
create or replace function public.crm_curriculo_arquivo(p_token uuid, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
declare s jsonb := crm_curriculos_sessao(p_token); r jsonb;
begin
  select jsonb_build_object('id', k.id, 'unidade', k.unidade, 'arquivo_path', k.arquivo_path, 'arquivo_mime', k.arquivo_mime,
                            'mensagem_id', k.mensagem_id, 'conversa_id', k.conversa_id)
    into r from crm_curriculos k where k.id = p_id and k.unidade = s->>'unidade';
  if r is null then raise exception 'nao_encontrado' using errcode = 'P0001'; end if;
  return r;
end $$;

-- Dani: salva o currículo, passa a conversa para o responsável do setor e notifica. Não cria lead.
create or replace function public.crm_dani_curriculo(p_conversa uuid, p_mensagem uuid, p_setor text, p_nome text, p_cargo text,
                                                     p_resumo text, p_path text, p_mime text, p_arquivo_nome text)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare v crm_wa_conversas%rowtype; v_setor text; v_resp uuid; v_id uuid; v_nome text; v_quem text; v_rotulo text;
begin
  select * into v from crm_wa_conversas where id = p_conversa for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  if v.dani_status is distinct from 'ativa' then
    return jsonb_build_object('ok', false, 'erro', 'dani_inativa', 'dani_status', v.dani_status);
  end if;
  v_setor := case when p_setor in ('professor','secretaria','comercial','administrativo','outro') then p_setor else 'outro' end;
  v_resp := crm_curriculo_responsavel(v.unidade, v_setor);
  v_nome := coalesce(nullif(trim(p_nome), ''), nullif(v.nome_contato, ''), nullif(v.nome_perfil, ''));

  insert into crm_curriculos (unidade, setor, nome, telefone, cargo, resumo, conversa_id, mensagem_id,
                              arquivo_path, arquivo_mime, arquivo_nome, responsavel_id, origem)
  values (v.unidade, v_setor, v_nome, v.numero_e164, nullif(trim(p_cargo), ''), nullif(trim(p_resumo), ''), p_conversa, p_mensagem,
          p_path, p_mime, p_arquivo_nome, v_resp, 'dani')
  on conflict (mensagem_id) where mensagem_id is not null do update
     set setor = excluded.setor, cargo = coalesce(excluded.cargo, crm_curriculos.cargo), updated_at = now()
  returning id into v_id;

  update crm_wa_conversas
     set atendente_id = case when v.dani_teste then null else v_resp end,
         atribuicao = 'dani_curriculo', atribuida_em = now(),
         dani_status = 'transferida_coordenacao', dani_destino = 'coordenacao',
         dani_fim_em = now(), dani_motivo_fim = 'curriculo'
   where id = p_conversa;
  update crm_dani_jobs set status = 'descartado', updated_at = now() where conversa_id = p_conversa and status = 'pendente';

  if not v.dani_teste then
    v_rotulo := case v_setor when 'professor' then 'professor' when 'secretaria' then 'secretaria' when 'comercial' then 'comercial'
                             when 'administrativo' then 'administrativo' else 'outra área' end;
    v_quem := coalesce(v_nome, v.numero_e164) || ' · ' || v_rotulo || coalesce(' · ' || nullif(trim(p_cargo), ''), '');
    insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, wa_status)
    select v.unidade, x.uid, 'dani_curriculo', 'Dani: currículo recebido', v_quem, p_conversa,
           case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = x.uid) then 'pendente' else 'sem_numero' end
      from (select v_resp as uid where v_resp is not null
            union
            select uu.usuario_id from crm_usuario_unidades uu
             where v_resp is null and uu.unidade = v.unidade and uu.papel = 'coordenacao' and coalesce(uu.ativo, true)) x;
  end if;

  return jsonb_build_object('ok', true, 'curriculo_id', v_id, 'setor', v_setor, 'responsavel_id', v_resp,
                            'responsavel_nome', (select nome from crm_usuarios where id = v_resp));
end $$;

revoke all on function public.crm_curriculo_responsavel(text, text) from public, anon, authenticated;
revoke all on function public.crm_dani_curriculo(uuid, uuid, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.crm_curriculo_responsavel(text, text) to service_role;
grant execute on function public.crm_dani_curriculo(uuid, uuid, text, text, text, text, text, text, text) to service_role;
revoke all on function public.crm_curriculos_sessao(uuid) from public;
revoke all on function public.crm_curriculos_listar(uuid, text, text, text, int, int) from public;
revoke all on function public.crm_curriculo_atualizar(uuid, uuid, jsonb) from public;
revoke all on function public.crm_curriculo_salvar(uuid, uuid, text, text, text, text) from public;
revoke all on function public.crm_curriculo_arquivo(uuid, uuid) from public;
grant execute on function public.crm_curriculos_sessao(uuid) to anon, authenticated, service_role;
grant execute on function public.crm_curriculos_listar(uuid, text, text, text, int, int) to anon, authenticated, service_role;
grant execute on function public.crm_curriculo_atualizar(uuid, uuid, jsonb) to anon, authenticated, service_role;
grant execute on function public.crm_curriculo_salvar(uuid, uuid, text, text, text, text) to anon, authenticated, service_role;
grant execute on function public.crm_curriculo_arquivo(uuid, uuid) to anon, authenticated, service_role;

-- rotina: quem pediu para mandar currículo e sumiu vai para a coordenação, sem virar lead
do $$
declare d text; a1 text := 'perform crm_dani_salvar_lead(r.id, coalesce(v_campos, ''{}''::jsonb));';
        a2 text := 'v_res := crm_dani_transferir(r.id, ''regra'');';
begin
  select pg_get_functiondef('public.crm_dani_rotina()'::regprocedure) into d;
  if (length(d) - length(replace(d, a1, ''))) / length(a1) <> 1 then raise exception 'ancora a1'; end if;
  if (length(d) - length(replace(d, a2, ''))) / length(a2) <> 1 then raise exception 'ancora a2'; end if;
  d := replace(d, a1, 'if coalesce(v_campos ->> ''assunto'', '''') <> ''curriculo'' then ' || a1 || ' end if;');
  d := replace(d, a2, 'v_res := crm_dani_transferir(r.id, case when v_campos ->> ''assunto'' = ''curriculo'' then ''coordenacao'' else ''regra'' end);');
  execute d;
end $$;

notify pgrst, 'reload schema';
