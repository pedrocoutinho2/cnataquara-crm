-- Correção (14/12/2026): responsáveis da demanda de telefone só entre vínculos ATIVOS na unidade
-- (crm_usuario_unidades.ativo), não só crm_usuarios.ativo. Pessoa que saiu (vínculo desligado) entrava.
-- Escopo: rede.
create or replace function public.pesq_tel_demanda_criar(p_tel uuid) returns uuid
language plpgsql security definer set search_path = public as $f$
declare t pesq_telefones; b pesq_base; v_resp text[]; did uuid;
begin
  select * into t from pesq_telefones where id = p_tel;
  if not found or t.atualizado_em is not null then return null; end if;
  select * into b from pesq_base where id = t.base_id;
  select coalesce(array_agg(u.nome order by u.nome), '{}') into v_resp
    from crm_usuario_unidades uu join crm_usuarios u on u.id = uu.usuario_id
   where uu.unidade = t.unidade and uu.papel = 'secretaria' and uu.ativo and coalesce(u.ativo, true);
  if cardinality(v_resp) = 0 then
    select coalesce(array_agg(u.nome order by u.nome), '{}') into v_resp
      from crm_usuario_unidades uu join crm_usuarios u on u.id = uu.usuario_id
     where uu.unidade = t.unidade and uu.papel = 'coordenacao' and uu.ativo and coalesce(u.ativo, true);
  end if;
  insert into crm_demandas (titulo, descricao, prioridade, prazo, status, origem, criado_por, responsaveis, unidade)
  values ('Atualizar telefone no CNA Box: ' || coalesce(b.aluno_nome, 'aluno'), pesq_tel_demanda_texto(t.id),
          'media', pesq_dias_uteis(current_date, 2), 'pendente', 'pesquisa', 'Pesquisa de satisfação', v_resp, t.unidade)
  returning id into did;
  update pesq_telefones set demanda_id = did where id = t.id;
  return did;
end $f$;
revoke all on function public.pesq_tel_demanda_criar(uuid) from public, anon, authenticated;
notify pgrst, 'reload schema';