-- Pedro, 14/12/2026: o número novo vai DENTRO da demanda; a tela Telefones do Box deixa de ser usada.
-- Risco aceito: crm_demandas ainda tem anon_all (dívida nº 1), como crm_leads, que já guarda telefone.
-- Escopo: rede. Dado: as demandas abertas de telefone (hoje 4, taquara) são reescritas com o número.
create or replace function public.pesq_tel_demanda_texto(p_tel uuid) returns text
language sql stable security definer set search_path = public as $f$
  select 'Pedido na pesquisa de satisfação em ' || to_char(t.pedido_em at time zone 'America/Sao_Paulo', 'DD/MM/YYYY') || '.' || chr(10) || chr(10) ||
         'Número novo: ' || t.wa_novo || chr(10) ||
         'Aluno: ' || coalesce(b.aluno_nome, '-') || chr(10) ||
         'Turma: ' || coalesce(b.turma_codigo, '-') || chr(10) ||
         'Responsável: ' || coalesce(b.responsavel_nome, '-') || chr(10) || chr(10) ||
         'Troque o telefone no CNA Box e conclua esta demanda.'
    from pesq_telefones t left join pesq_base b on b.id = t.base_id where t.id = p_tel
$f$;

create or replace function public.pesq_tel_demanda_criar(p_tel uuid) returns uuid
language plpgsql security definer set search_path = public as $f$
declare t pesq_telefones; b pesq_base; v_resp text[]; did uuid;
begin
  select * into t from pesq_telefones where id = p_tel;
  if not found or t.atualizado_em is not null then return null; end if;
  select * into b from pesq_base where id = t.base_id;
  select coalesce(array_agg(u.nome order by u.nome), '{}') into v_resp
    from crm_usuario_unidades uu join crm_usuarios u on u.id = uu.usuario_id
   where uu.unidade = t.unidade and uu.papel = 'secretaria' and coalesce(u.ativo, true);
  if cardinality(v_resp) = 0 then
    select coalesce(array_agg(u.nome order by u.nome), '{}') into v_resp
      from crm_usuario_unidades uu join crm_usuarios u on u.id = uu.usuario_id
     where uu.unidade = t.unidade and uu.papel = 'coordenacao' and coalesce(u.ativo, true);
  end if;
  insert into crm_demandas (titulo, descricao, prioridade, prazo, status, origem, criado_por, responsaveis, unidade)
  values ('Atualizar telefone no CNA Box: ' || coalesce(b.aluno_nome, 'aluno'), pesq_tel_demanda_texto(t.id),
          'media', pesq_dias_uteis(current_date, 2), 'pendente', 'pesquisa', 'Pesquisa de satisfação', v_resp, t.unidade)
  returning id into did;
  update pesq_telefones set demanda_id = did where id = t.id;
  return did;
end $f$;

-- número trocado com a demanda ainda aberta: reescreve a descrição com o número novo
create or replace function public.pesq_tel_demanda_tg() returns trigger
language plpgsql security definer set search_path = public as $f$
declare st text;
begin
  if new.demanda_id is not null then select status into st from crm_demandas where id = new.demanda_id; end if;
  if tg_op = 'INSERT' or (new.wa_novo is distinct from old.wa_novo and new.atualizado_em is null) then
    if new.demanda_id is null or st is null or st = 'concluida' then
      perform pesq_tel_demanda_criar(new.id);
    else
      update crm_demandas set descricao = pesq_tel_demanda_texto(new.id) where id = new.demanda_id;
    end if;
    return null;
  end if;
  if old.atualizado_em is null and new.atualizado_em is not null and st is not null and st <> 'concluida' then
    update crm_demandas set status = 'concluida', concluida_em = now(), concluida_por = coalesce(new.atualizado_por, 'Telefones do Box')
     where id = new.demanda_id;
  elsif old.atualizado_em is not null and new.atualizado_em is null and st = 'concluida' then
    update crm_demandas set status = 'pendente', concluida_em = null, concluida_por = null where id = new.demanda_id;
  end if;
  return null;
end $f$;

revoke all on function public.pesq_tel_demanda_texto(uuid) from public, anon, authenticated;
revoke all on function public.pesq_tel_demanda_criar(uuid) from public, anon, authenticated;
revoke all on function public.pesq_tel_demanda_tg() from public, anon, authenticated;

-- demandas abertas que já existem: entram com o número
update public.crm_demandas d set descricao = public.pesq_tel_demanda_texto(t.id)
  from public.pesq_telefones t where t.demanda_id = d.id and d.status <> 'concluida';

notify pgrst, 'reload schema';