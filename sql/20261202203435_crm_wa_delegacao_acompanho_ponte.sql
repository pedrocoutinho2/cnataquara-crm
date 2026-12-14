-- Ponte (02/12/2026): enquanto o front não lê `delegada`, conversa delegada sai também com acompanho=true,
-- que o front publicado já trata como "pode responder". Remover o "or" quando o front novo subir.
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
notify pgrst, 'reload schema';