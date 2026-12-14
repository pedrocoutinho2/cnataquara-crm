-- Carteira por consultor, Fase B (banco). Pedro, 14/12/2026: banco agora, troca no front em janeiro.
-- Escopo: rede. SÓ ACRESCENTA: nenhuma tela chama estas funções ainda; crm_leads segue como está.
-- Visibilidade: crm_lead_visivel (dono, delegado, coordenação e admin da unidade). Unidade sempre da sessão.

create or replace function public.crm_leads_listar(p_token uuid, p_filtros jsonb default '{}'::jsonb,
  p_limite integer default 1000, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
declare u crm_usuarios; v_un text; f jsonb := coalesce(p_filtros, '{}'::jsonb); v_lim int; v_busca text;
        v_etapas text[]; v_total bigint; v_rows jsonb;
begin
  u := crm_exige(p_token, 'leads', 1);
  v_un := crm_sessao_unidade(p_token);
  v_lim := least(greatest(coalesce(p_limite, 1000), 1), 1000);
  v_busca := nullif(trim(f->>'busca'), '');
  if jsonb_typeof(f->'etapa') = 'array' then select array_agg(x) into v_etapas from jsonb_array_elements_text(f->'etapa') x;
  elsif f ? 'etapa' then v_etapas := array[f->>'etapa']; end if;
  with base as (
    select l.* from crm_leads l
     where l.unidade = v_un
       and crm_lead_visivel(u.id, v_un, l.responsavel_id)
       and (v_etapas is null or l.etapa = any(v_etapas))
       and (not f ? 'responsavel_id' or l.responsavel_id = (f->>'responsavel_id')::uuid)
       and (not f ? 'desde' or l.updated_at >= (f->>'desde')::timestamptz)
       and (v_busca is null or l.nome ilike '%' || v_busca || '%' or l.nome_aluno ilike '%' || v_busca || '%'
            or l.wa_chave = crm_wa_chave(v_busca))
  )
  select (select count(*) from base),
         (select coalesce(jsonb_agg(to_jsonb(b) order by b.created_at desc, b.id), '[]'::jsonb)
            from (select * from base order by created_at desc, id limit v_lim offset greatest(coalesce(p_offset,0),0)) b)
    into v_total, v_rows;
  return jsonb_build_object('total', v_total, 'limite', v_lim, 'offset', greatest(coalesce(p_offset,0),0), 'leads', v_rows);
end $f$;

create or replace function public.crm_lead_obter(p_token uuid, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
declare u crm_usuarios; v_un text; l crm_leads;
begin
  u := crm_exige(p_token, 'leads', 1);
  v_un := crm_sessao_unidade(p_token);
  select * into l from crm_leads where id = p_id and unidade = v_un;
  if not found then raise exception 'nao_encontrado' using errcode = 'P0001'; end if;
  if not crm_lead_visivel(u.id, v_un, l.responsavel_id) then raise exception 'sem_permissao' using errcode = 'P0001'; end if;
  return to_jsonb(l);
end $f$;

-- Só devolve se existe, o dono e a etapa: cobra, não bloqueia, e não expõe o lead de outro consultor.
create or replace function public.crm_lead_duplicado(p_token uuid, p_whatsapp text) returns jsonb
language plpgsql stable security definer set search_path to 'public' as $f$
declare u crm_usuarios; v_un text; k text; l crm_leads;
begin
  u := crm_exige(p_token, 'leads', 1);
  v_un := crm_sessao_unidade(p_token);
  k := crm_wa_chave(p_whatsapp);
  if k is null then return jsonb_build_object('existe', false); end if;
  select * into l from crm_leads where unidade = v_un and wa_chave = k order by created_at limit 1;
  if not found then return jsonb_build_object('existe', false); end if;
  return jsonb_build_object('existe', true, 'dono_nome', l.responsavel, 'etapa', l.etapa,
    'id', case when crm_lead_visivel(u.id, v_un, l.responsavel_id) then l.id end);
end $f$;

-- Cria (sem id) ou altera (com id). Campos fora da lista são ignorados.
-- Troca de dono: só o dono atual, coordenação ou admin. Consultor só altera o que vê.
-- Lead novo sem dono: quem é comercial/consultor fica dono; os demais papéis caem no rodízio.
create or replace function public.crm_lead_salvar(p_token uuid, p_lead jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare u crm_usuarios; v_un text; v_id uuid; atual crm_leads; novo crm_leads; p jsonb := '{}'::jsonb;
        k text; v_papel text; v_dono uuid; v_gestao boolean;
        editaveis text[] := array['data_entrada','nome','whatsapp','origem','responsavel','responsavel_id','curso','etapa',
          'motivo_perda','ultimo_contato','data_fechamento','observacoes','proximo_atendimento','data_inicio_aulas','nivel',
          'turma','proximo_atendimento_hora','idade','responsavel_legal','proximo_canal','wa_optout','wa_optin_em','nome_aluno',
          'acao_id','sem_turma','turno_desejado','espera_desde','ultima_tentativa','tentativas_sem_retorno','email',
          'data_nascimento','sexo','sexo_sugerido','disponibilidade','box_id','box_vinculado_em','box_provisorio',
          'promo_ofertada','promo_fechada','nome_auto','parceiro_id','parceiro_vinculo','para_quem','contato_idioma',
          'escola','curso_anterior'];
begin
  u := crm_exige(p_token, 'leads', 2);
  v_un := crm_sessao_unidade(p_token);
  v_gestao := crm_ve_carteira_toda(u.id, v_un);
  for k in select jsonb_object_keys(coalesce(p_lead, '{}'::jsonb)) loop
    if k = any(editaveis) then p := p || jsonb_build_object(k, p_lead->k); end if;
  end loop;
  if p ? 'responsavel_id' and nullif(p->>'responsavel_id','') is not null and not exists (
       select 1 from crm_usuario_unidades where usuario_id = (p->>'responsavel_id')::uuid and unidade = v_un and ativo) then
    raise exception 'responsavel_fora_da_unidade' using errcode = 'P0001';
  end if;
  v_id := nullif(p_lead->>'id', '')::uuid;

  if v_id is null then
    if coalesce(trim(p->>'nome'), '') = '' then raise exception 'nome_obrigatorio' using errcode = 'P0001'; end if;
    if nullif(p->>'responsavel_id','') is null and nullif(trim(p->>'responsavel'),'') is null then
      select papel into v_papel from crm_usuario_unidades where usuario_id = u.id and unidade = v_un;
      v_dono := case when v_papel in ('comercial','consultor') then u.id else crm_wa_proximo_agente(v_un) end;
      if v_dono is not null then p := p || jsonb_build_object('responsavel_id', v_dono); end if;
    end if;
    novo := jsonb_populate_record(null::crm_leads, p || jsonb_build_object('unidade', v_un));
    insert into crm_leads (unidade, data_entrada, nome, whatsapp, origem, responsavel, responsavel_id, curso, etapa, motivo_perda,
      ultimo_contato, data_fechamento, observacoes, proximo_atendimento, data_inicio_aulas, nivel, turma, proximo_atendimento_hora,
      idade, responsavel_legal, proximo_canal, wa_optout, wa_optin_em, nome_aluno, acao_id, sem_turma, turno_desejado, espera_desde,
      ultima_tentativa, tentativas_sem_retorno, email, data_nascimento, sexo, sexo_sugerido, disponibilidade, box_id, box_vinculado_em,
      box_provisorio, promo_ofertada, promo_fechada, nome_auto, parceiro_id, parceiro_vinculo, para_quem, contato_idioma, escola, curso_anterior)
    values (v_un, coalesce(novo.data_entrada, crm_hoje_br()), novo.nome, novo.whatsapp, coalesce(novo.origem, 'Google'), novo.responsavel,
      novo.responsavel_id, coalesce(novo.curso, 'Inglês'), coalesce(novo.etapa, 'novo'), novo.motivo_perda, novo.ultimo_contato,
      novo.data_fechamento, novo.observacoes, novo.proximo_atendimento, novo.data_inicio_aulas, novo.nivel, novo.turma,
      novo.proximo_atendimento_hora, novo.idade, novo.responsavel_legal, novo.proximo_canal, coalesce(novo.wa_optout, false),
      novo.wa_optin_em, novo.nome_aluno, novo.acao_id, coalesce(novo.sem_turma, false), novo.turno_desejado, novo.espera_desde,
      novo.ultima_tentativa, coalesce(novo.tentativas_sem_retorno, 0), novo.email, novo.data_nascimento, novo.sexo,
      coalesce(novo.sexo_sugerido, false), novo.disponibilidade, novo.box_id, novo.box_vinculado_em, coalesce(novo.box_provisorio, '{}'),
      novo.promo_ofertada, novo.promo_fechada, coalesce(novo.nome_auto, false), novo.parceiro_id, novo.parceiro_vinculo, novo.para_quem,
      novo.contato_idioma, novo.escola, novo.curso_anterior)
    returning * into novo;
    return to_jsonb(novo);
  end if;

  select * into atual from crm_leads where id = v_id and unidade = v_un for update;
  if not found then raise exception 'nao_encontrado' using errcode = 'P0001'; end if;
  if not crm_lead_visivel(u.id, v_un, atual.responsavel_id) then raise exception 'sem_permissao' using errcode = 'P0001'; end if;
  if ((p ? 'responsavel_id' and (p->>'responsavel_id') is distinct from atual.responsavel_id::text)
      or (p ? 'responsavel' and (p->>'responsavel') is distinct from atual.responsavel))
     and not (v_gestao or atual.responsavel_id = u.id) then
    raise exception 'troca_de_dono_sem_permissao' using errcode = 'P0001';
  end if;
  novo := jsonb_populate_record(atual, p);
  update crm_leads set data_entrada = novo.data_entrada, nome = novo.nome, whatsapp = novo.whatsapp, origem = novo.origem,
    responsavel = novo.responsavel, responsavel_id = novo.responsavel_id, curso = novo.curso, etapa = novo.etapa,
    motivo_perda = novo.motivo_perda, ultimo_contato = novo.ultimo_contato, data_fechamento = novo.data_fechamento,
    observacoes = novo.observacoes, proximo_atendimento = novo.proximo_atendimento, data_inicio_aulas = novo.data_inicio_aulas,
    nivel = novo.nivel, turma = novo.turma, proximo_atendimento_hora = novo.proximo_atendimento_hora, idade = novo.idade,
    responsavel_legal = novo.responsavel_legal, proximo_canal = novo.proximo_canal, wa_optout = novo.wa_optout,
    wa_optin_em = novo.wa_optin_em, nome_aluno = novo.nome_aluno, acao_id = novo.acao_id, sem_turma = novo.sem_turma,
    turno_desejado = novo.turno_desejado, espera_desde = novo.espera_desde, ultima_tentativa = novo.ultima_tentativa,
    tentativas_sem_retorno = novo.tentativas_sem_retorno, email = novo.email, data_nascimento = novo.data_nascimento,
    sexo = novo.sexo, sexo_sugerido = novo.sexo_sugerido, disponibilidade = novo.disponibilidade, box_id = novo.box_id,
    box_vinculado_em = novo.box_vinculado_em, box_provisorio = novo.box_provisorio, promo_ofertada = novo.promo_ofertada,
    promo_fechada = novo.promo_fechada, nome_auto = novo.nome_auto, parceiro_id = novo.parceiro_id,
    parceiro_vinculo = novo.parceiro_vinculo, para_quem = novo.para_quem, contato_idioma = novo.contato_idioma,
    escola = novo.escola, curso_anterior = novo.curso_anterior
   where id = v_id
  returning * into novo;
  return to_jsonb(novo);
end $f$;

-- Captação (Escape Room, Teste de Nível): só INSERE, sem sessão. Unidade obrigatória e existente.
-- [CONFIRMAR] na troca de janeiro: campos que cada página grava hoje (o Code confere e pede ajuste aqui).
create or replace function public.crm_lead_captacao(p_unidade text, p_lead jsonb) returns uuid
language plpgsql security definer set search_path to 'public' as $f$
declare v_id uuid; l jsonb := coalesce(p_lead, '{}'::jsonb);
begin
  if not exists (select 1 from crm_unidades where slug = p_unidade) then raise exception 'unidade_invalida' using errcode = 'P0001'; end if;
  if coalesce(trim(l->>'nome'), '') = '' then raise exception 'nome_obrigatorio' using errcode = 'P0001'; end if;
  if crm_wa_chave(l->>'whatsapp') is null then raise exception 'wa_invalido' using errcode = 'P0001'; end if;
  insert into crm_leads (unidade, nome, whatsapp, origem, curso, idade, nome_aluno, responsavel_legal, email, observacoes,
                         data_nascimento, para_quem, escola, turno_desejado, etapa)
  values (p_unidade, left(trim(l->>'nome'), 120), left(l->>'whatsapp', 30), left(coalesce(nullif(l->>'origem',''), 'Google'), 60),
          coalesce(nullif(l->>'curso',''), 'Inglês'), nullif(l->>'idade','')::smallint, left(l->>'nome_aluno', 120),
          left(l->>'responsavel_legal', 120), left(l->>'email', 120), left(l->>'observacoes', 2000),
          nullif(l->>'data_nascimento','')::date, left(l->>'para_quem', 40), left(l->>'escola', 120),
          left(l->>'turno_desejado', 40), 'novo')
  returning id into v_id;
  return v_id;
end $f$;

revoke all on function public.crm_leads_listar(uuid, jsonb, integer, integer) from public;
revoke all on function public.crm_lead_obter(uuid, uuid) from public;
revoke all on function public.crm_lead_duplicado(uuid, text) from public;
revoke all on function public.crm_lead_salvar(uuid, jsonb) from public;
revoke all on function public.crm_lead_captacao(text, jsonb) from public;
grant execute on function public.crm_leads_listar(uuid, jsonb, integer, integer) to anon, authenticated, service_role;
grant execute on function public.crm_lead_obter(uuid, uuid) to anon, authenticated, service_role;
grant execute on function public.crm_lead_duplicado(uuid, text) to anon, authenticated, service_role;
grant execute on function public.crm_lead_salvar(uuid, jsonb) to anon, authenticated, service_role;
grant execute on function public.crm_lead_captacao(text, jsonb) to anon, authenticated, service_role;
notify pgrst, 'reload schema';