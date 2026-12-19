-- Guia de notificações obrigatório (18/12/2026). Base: CRM CNA gpnwmsnayrqjcmhqrtpx. Escopo: rede.
-- Aplicar DEPOIS do front (qa/patch-guia-obrigatorio.py) estar no ar: com o front antigo,
-- quem tentar concluir sem os dois aparelhos veria "verifique a internet".
-- Ao aplicar, renomear para sql/<version>_guia_obrigatorio.sql e registrar version + md5.

create or replace function public.crm_guia_concluir(p_token uuid, p_guia text)
 returns jsonb
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare s record; g crm_usuario_guias;
begin
  select * into s from crm_notif_sessao(p_token);
  select * into g from crm_usuario_guias where usuario_id = s.uid and guia = p_guia;
  if not coalesce((g.etapas -> 'li_e_fiz' ->> 'feito')::boolean, false) then
    raise exception 'falta_confirmacao' using errcode = 'P0001';
  end if;
  if p_guia = 'pwa_notificacoes_2026_12' then
    if not exists (select 1 from crm_push_inscricoes where usuario_id = s.uid and ativa and plataforma = 'computador') then
      raise exception 'falta_computador' using errcode = 'P0001';
    end if;
    if not exists (select 1 from crm_push_inscricoes where usuario_id = s.uid and ativa and plataforma = 'celular') then
      raise exception 'falta_celular' using errcode = 'P0001';
    end if;
    if not coalesce((g.etapas -> 'teste_recebido' ->> 'feito')::boolean, false) then
      raise exception 'falta_teste' using errcode = 'P0001';
    end if;
  end if;
  update crm_usuario_guias set concluido_em = coalesce(concluido_em, now()), atualizado_em = now()
   where usuario_id = s.uid and guia = p_guia;
  return crm_guia_status(p_token, p_guia);
end $function$;

notify pgrst, 'reload schema';
