-- Dani · base gpnwmsnayrqjcmhqrtpx · rede (Pedro, 17/12/2026)
-- 1. Currículo, vaga, fornecedor, parceria e mensagem de parceiro: Dani passa direto para a COORDENAÇÃO
--    (conversa sem dono, coordenação avisada), sem virar lead.
-- 2. Mais de um aluno na mesma ficha (irmãos): crm_leads.alunos_adicionais (o primeiro aluno segue nos campos de sempre).

alter table public.crm_wa_conversas drop constraint if exists crm_wa_conversas_dani_status_chk;
alter table public.crm_wa_conversas add constraint crm_wa_conversas_dani_status_chk check (
  dani_status is null or dani_status in ('ativa','transferida_completa','transferida_pedido','transferida_regra',
                                         'transferida_secretaria','transferida_coordenacao','encerrada_humano','erro'));
alter table public.crm_wa_conversas drop constraint if exists crm_wa_conversas_dani_destino_chk;
alter table public.crm_wa_conversas add constraint crm_wa_conversas_dani_destino_chk check (
  dani_destino is null or dani_destino in ('consultor','secretaria','coordenacao'));

alter table public.crm_leads add column if not exists alunos_adicionais jsonb;
alter table public.crm_leads drop constraint if exists crm_leads_alunos_adicionais_chk;
alter table public.crm_leads add constraint crm_leads_alunos_adicionais_chk check (
  alunos_adicionais is null or jsonb_typeof(alunos_adicionais) = 'array');
comment on column public.crm_leads.alunos_adicionais is
  'Irmãos na mesma ficha: [{nome, idade, escola, contato_idioma, curso_anterior}]. O primeiro aluno fica em nome_aluno/idade/escola.';

insert into crm_notif_regras (tipo, unidade, modo, escala_min, descricao, ativo)
select 'dani_coordenacao', null, 'escalonado', 60, 'Dani passou contato para a coordenação (currículo, parceria, fornecedor)', true
 where not exists (select 1 from crm_notif_regras where tipo = 'dani_coordenacao');

CREATE OR REPLACE FUNCTION public.crm_dani_transferir(p_conversa uuid, p_motivo text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v crm_wa_conversas%rowtype; v_usr uuid; v_nome text; v_status text; v_dest text; v_sec_wa text; v_titulo text; v_corpo text; v_resumo text;
begin
  if p_motivo not in ('completa','pedido_humano','regra','secretaria','coordenacao') then
    return jsonb_build_object('ok', false, 'erro', 'motivo_invalido');
  end if;
  select * into v from crm_wa_conversas where id = p_conversa for update;
  if not found then return jsonb_build_object('ok', false, 'erro', 'nao_encontrado'); end if;
  if v.dani_status is distinct from 'ativa' then
    return jsonb_build_object('ok', false, 'erro', 'dani_inativa', 'dani_status', v.dani_status, 'atendente_id', v.atendente_id);
  end if;

  v_dest := case p_motivo when 'secretaria' then 'secretaria' when 'coordenacao' then 'coordenacao' else 'consultor' end;
  if v_dest = 'secretaria' then
    select nullif(valor, '') into v_sec_wa from crm_configs where unidade = v.unidade and chave = 'dani_secretaria_wa';
  elsif v_dest = 'coordenacao' then
    null;  -- sem dono: coordenação e admin veem a conversa
  elsif v.dani_teste then
    select a.usuario_id into v_usr from crm_wa_agentes(v.unidade) a where a.no_rodizio order by a.nome limit 1;
  else
    v_usr := crm_wa_proximo_agente(v.unidade);
  end if;

  v_status := case p_motivo when 'completa' then 'transferida_completa' when 'pedido_humano' then 'transferida_pedido'
                            when 'secretaria' then 'transferida_secretaria' when 'coordenacao' then 'transferida_coordenacao'
                            else 'transferida_regra' end;

  update crm_wa_conversas
     set atendente_id = case when v.dani_teste then null else v_usr end,
         atribuicao   = case v_dest when 'secretaria' then 'dani_secretaria' when 'coordenacao' then 'dani_coordenacao' else 'dani_rodizio' end,
         atribuida_em = now(),
         dani_status  = v_status, dani_fim_em = now(), dani_motivo_fim = p_motivo, dani_destino = v_dest
   where id = p_conversa;
  update crm_dani_jobs set status = 'descartado', updated_at = now()
   where conversa_id = p_conversa and status = 'pendente';

  select nome into v_nome from crm_usuarios where id = v_usr;
  if not v.dani_teste then
    select dani_resumo into v_resumo from crm_leads where id = v.lead_id;
    v_corpo := coalesce((select nome from crm_leads where id = v.lead_id), nullif(v.nome_contato, ''), nullif(v.nome_perfil, ''), v.numero_e164);
    if v_dest = 'secretaria' then
      insert into crm_notificacoes (unidade, usuario_id, wa_destino, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
      values (v.unidade, null, coalesce(v_sec_wa, '-'), 'dani_secretaria', 'Dani: contato para a secretaria',
              v_corpo || ' · ' || v.numero_e164, p_conversa, v.lead_id,
              case when v_sec_wa is not null then 'pendente' else 'sem_numero' end);
    elsif v_dest = 'coordenacao' then
      insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
      select v.unidade, uu.usuario_id, 'dani_coordenacao', 'Dani: contato para a coordenação',
             v_corpo || ' · ' || v.numero_e164, p_conversa, v.lead_id,
             case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = uu.usuario_id) then 'pendente' else 'sem_numero' end
        from crm_usuario_unidades uu
       where uu.unidade = v.unidade and uu.papel = 'coordenacao' and coalesce(uu.ativo, true);
    elsif v_usr is not null then
      v_titulo := case when p_motivo = 'pedido_humano' then 'Dani: lead pediu atendimento humano'
                       else 'Dani: novo lead para você' end;
      insert into crm_notificacoes (unidade, usuario_id, tipo, titulo, corpo, conversa_id, lead_id, wa_status)
      values (v.unidade, v_usr, 'dani_consultor', v_titulo,
              v_corpo || coalesce(E'\n' || left(v_resumo, 300), ''), p_conversa, v.lead_id,
              case when exists (select 1 from crm_usuario_whatsapp w where w.usuario_id = v_usr) then 'pendente' else 'sem_numero' end);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'atendente_id', v_usr, 'atendente_nome', v_nome,
                            'primeiro_nome', split_part(coalesce(v_nome, ''), ' ', 1),
                            'destino', v_dest, 'dani_status', v_status);
end $function$;

-- salvar_lead: grava alunos_adicionais (lista de irmãos) na criação e na atualização
do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.crm_dani_salvar_lead(uuid, jsonb)'::regprocedure);
  n := replace(d, $a$                           dani_atendido_em, dani_resumo, dani_qualificacao_completa)$a$,
                  $b$                           dani_atendido_em, dani_resumo, dani_qualificacao_completa, alunos_adicionais)$b$);
  n := replace(n, $a$coalesce((p_dados ->> 'qualificacao_completa')::boolean, false))$a$,
                  $b$coalesce((p_dados ->> 'qualificacao_completa')::boolean, false),
            case when jsonb_typeof(p_dados -> 'alunos_adicionais') = 'array' and jsonb_array_length(p_dados -> 'alunos_adicionais') > 0
                 then p_dados -> 'alunos_adicionais' end)$b$);
  n := replace(n, $a$      updated_at        = now()$a$,
                  $b$      alunos_adicionais = case when jsonb_typeof(p_dados -> 'alunos_adicionais') = 'array' and jsonb_array_length(p_dados -> 'alunos_adicionais') > 0
                               then p_dados -> 'alunos_adicionais' else alunos_adicionais end,
      updated_at        = now()$b$);
  if n = d or position('alunos_adicionais = case' in n) = 0 or position('dani_qualificacao_completa, alunos_adicionais)' in n) = 0 then
    raise exception 'ancoras salvar_lead nao encontradas';
  end if;
  execute n;
end $do$;

revoke all on function public.crm_dani_transferir(uuid, text), public.crm_dani_salvar_lead(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.crm_dani_transferir(uuid, text), public.crm_dani_salvar_lead(uuid, jsonb) to service_role;
notify pgrst, 'reload schema';