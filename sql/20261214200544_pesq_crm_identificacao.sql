-- Painel da pesquisa: numeros da identificacao (14/12/2026). So leitura, filtra pela unidade da sessao.
-- Conta so respostas medidas (achou_wa preenchido, a partir de 20261214183747).
create or replace function public.pesq_crm_identificacao(p_token uuid, p_rodada uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_un text; v_rod uuid;
begin
  perform crm_exige(p_token, 'pesquisa', 1);
  v_un := crm_sessao_unidade(p_token);
  v_rod := coalesce(p_rodada, (select id from pesq_rodadas where unidade = v_un order by ativa desc, criado_em desc limit 1));
  if v_rod is null or not exists (select 1 from pesq_rodadas where id = v_rod and unidade = v_un) then
    return jsonb_build_object('medidas', 0);
  end if;
  return (select jsonb_build_object(
      'medidas', count(*) filter (where achou_wa is not null),
      'achou', count(*) filter (where achou_wa),
      'nao_achou', count(*) filter (where achou_wa = false),
      'nao_achou_concluiu', count(*) filter (where achou_wa = false and status = 'concluida'),
      'cpf_sem_resultado', count(*) filter (where cpf_falhas > 0),
      'desde', min(iniciada_em) filter (where achou_wa is not null))
    from pesq_respostas where rodada_id = v_rod and unidade = v_un);
end $$;
revoke all on function public.pesq_crm_identificacao(uuid, uuid) from public;
grant execute on function public.pesq_crm_identificacao(uuid, uuid) to anon, authenticated, service_role;
notify pgrst, 'reload schema';