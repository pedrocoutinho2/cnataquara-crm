-- PENDENTE (não aplicado). Aplicar pelo Project CNA Sistemas ou com aval do Pedro.
-- 19/12/2026. Front do WhatsApp da secretaria e grupos (index.html 2026.12.19) já lê estes campos.
--
-- 1) crm_wa_painel passa a devolver cria_lead e grupos de cada conta.
--    Sem isso o front não sabe que a conta da secretaria está fora do funil:
--    o botão "Transferir para o comercial" não aparece e "Criar lead" continua visível.
--    (crm_wa_contas tem RLS sem policy; o front não lê a tabela direto.)
-- 2) Módulo wa_grupos em crm_modulos, para aparecer no editor de permissões da Equipe
--    sem depender do fallback MODULOS_FRONT do front.
--
-- Única mudança na função em relação à produção de 19/12/2026: os dois campos no jsonb de 'contas'.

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
    'contas', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'rotulo', c.rotulo, 'numero_e164', c.numero_e164, 'ambiente', c.ambiente, 'provider', c.provider, 'principal', c.principal, 'cria_lead', c.cria_lead, 'grupos', c.grupos) order by c.principal desc, c.rotulo)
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

insert into crm_modulos (modulo, nome, grupo, ordem)
values ('wa_grupos', 'Grupos do WhatsApp', 'Atendimento', 51)
on conflict do nothing;

notify pgrst, 'reload schema';
