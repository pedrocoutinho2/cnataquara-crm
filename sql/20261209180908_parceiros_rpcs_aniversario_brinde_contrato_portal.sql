-- Parcerias: RPCs de contatos, aniversários, brinde, contrato e portal (09/12/2026)
-- Base: gpnwmsnayrqjcmhqrtpx (CRM CNA) · escopo: rede. Unidade sempre da sessão (crm_sessao_unidade).

-- Lista do módulo: agora com contatos, arquivos (sem path) e campos do portal.
create or replace function parceiros_lista(p_token uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text;
begin
  u  := crm_exige(p_token, 'parceiros', 1);
  un := crm_sessao_unidade(p_token);
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id',p.id,'tipo',p.tipo,'nome',p.nome,'endereco',p.endereco,
      'contato_nome',p.contato_nome,'contato_funcao',p.contato_funcao,
      'telefone',p.telefone,'email',p.email,'divulgacao',p.divulgacao,'obs',p.obs,
      'status',p.status,'responsavel_id',p.responsavel_id,'responsavel',r.nome,
      'alterado_por',p.alterado_por,'updated_at',p.updated_at,
      'contatos', coalesce((select jsonb_agg(jsonb_build_object(
          'id',c.id,'nome',c.nome,'funcao',c.funcao,'telefone',c.telefone,'email',c.email,
          'nasc_dia',c.nasc_dia,'nasc_mes',c.nasc_mes,'nasc_ano',c.nasc_ano,'principal',c.principal)
          order by c.principal desc, c.ordem, c.created_at)
        from crm_parceiros_contatos c where c.parceiro_id = p.id), '[]'::jsonb),
      'arquivos', coalesce((select jsonb_agg(jsonb_build_object(
          'id',a.id,'tipo',a.tipo,'nome',a.nome,'mime',a.mime,'tamanho',a.tamanho,
          'vigencia_fim',a.vigencia_fim,'enviado_por',a.enviado_por,'enviado_em',a.enviado_em)
          order by a.enviado_em desc)
        from crm_parceiros_arquivos a where a.parceiro_id = p.id and a.removido_em is null), '[]'::jsonb),
      'portal', jsonb_build_object(
          'publicar',p.portal_publicar,'categoria',p.portal_categoria,'beneficio',p.portal_beneficio,
          'para_quem',p.portal_para_quem,'descricao',p.portal_descricao,'como_usar',p.portal_como_usar,
          'validade',p.portal_validade,'logo_path',p.portal_logo_path,'endereco',p.portal_endereco,
          'whatsapp',p.portal_whatsapp,'instagram',p.portal_instagram,'site',p.portal_site,'ordem',p.portal_ordem))
    order by p.status, p.tipo, p.nome)
    from crm_parceiros p left join crm_usuarios r on r.id = p.responsavel_id
    where p.unidade = un), '[]'::jsonb);
end $$;

-- Salvar: mesmo contrato de antes + `contatos` (array) e `portal` (objeto), ambos opcionais.
-- O primeiro contato do array é o principal e é espelhado em contato_nome/funcao/telefone/email.
create or replace function parceiros_salvar(p_token uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text; v_id uuid; c jsonb; i int := 0; v_cid uuid; v_ids uuid[] := '{}';
        v_d smallint; v_m smallint; v_a smallint; pt jsonb; v_logo text;
begin
  u  := crm_exige(p_token, 'parceiros', 2);
  un := crm_sessao_unidade(p_token);
  v_id := nullif(p->>'id','')::uuid;
  if v_id is null then
    insert into crm_parceiros (unidade, tipo, nome, endereco, contato_nome, contato_funcao,
      telefone, email, divulgacao, obs, status, responsavel_id, criado_por, alterado_por)
    values (un, p->>'tipo', btrim(p->>'nome'), nullif(p->>'endereco',''), nullif(p->>'contato_nome',''),
      nullif(p->>'contato_funcao',''), nullif(p->>'telefone',''), nullif(p->>'email',''),
      nullif(p->>'divulgacao',''), nullif(p->>'obs',''), coalesce(nullif(p->>'status',''),'ativo'),
      nullif(p->>'responsavel_id','')::uuid, u.nome, u.nome)
    returning id into v_id;
  else
    update crm_parceiros set
      tipo = p->>'tipo', nome = btrim(p->>'nome'),
      endereco = nullif(p->>'endereco',''), contato_nome = nullif(p->>'contato_nome',''),
      contato_funcao = nullif(p->>'contato_funcao',''), telefone = nullif(p->>'telefone',''),
      email = nullif(p->>'email',''), divulgacao = nullif(p->>'divulgacao',''),
      obs = nullif(p->>'obs',''), status = coalesce(nullif(p->>'status',''),'ativo'),
      responsavel_id = nullif(p->>'responsavel_id','')::uuid,
      alterado_por = u.nome, updated_at = now()
    where id = v_id and unidade = un;
    if not found then raise exception 'parceiro_nao_encontrado' using errcode = 'P0001'; end if;
  end if;

  if jsonb_typeof(p->'contatos') = 'array' then
    for c in select * from jsonb_array_elements(p->'contatos') loop
      if nullif(btrim(c->>'nome'),'') is null then continue; end if;
      i := i + 1;
      v_d := nullif(c->>'nasc_dia','')::smallint; v_m := nullif(c->>'nasc_mes','')::smallint;
      v_a := nullif(c->>'nasc_ano','')::smallint;
      if (v_d is null) <> (v_m is null) then raise exception 'nascimento_incompleto' using errcode = 'P0001'; end if;
      if v_d is not null then
        begin perform make_date(coalesce(v_a, 2000), v_m, v_d);
        exception when others then raise exception 'nascimento_invalido' using errcode = 'P0001'; end;
      end if;
      if v_d is null then v_a := null; end if;
      v_cid := nullif(c->>'id','')::uuid;
      if v_cid is not null then
        update crm_parceiros_contatos set nome = btrim(c->>'nome'), funcao = nullif(btrim(c->>'funcao'),''),
          telefone = nullif(btrim(c->>'telefone'),''), email = nullif(btrim(c->>'email'),''),
          nasc_dia = v_d, nasc_mes = v_m, nasc_ano = v_a, principal = (i = 1), ordem = i,
          alterado_por = u.nome, updated_at = now()
        where id = v_cid and parceiro_id = v_id and unidade = un;
        if not found then v_cid := null; end if;
      end if;
      if v_cid is null then
        insert into crm_parceiros_contatos (unidade, parceiro_id, nome, funcao, telefone, email,
          nasc_dia, nasc_mes, nasc_ano, principal, ordem, criado_por, alterado_por)
        values (un, v_id, btrim(c->>'nome'), nullif(btrim(c->>'funcao'),''), nullif(btrim(c->>'telefone'),''),
          nullif(btrim(c->>'email'),''), v_d, v_m, v_a, i = 1, i, u.nome, u.nome)
        returning id into v_cid;
      end if;
      v_ids := v_ids || v_cid;
    end loop;
    delete from crm_parceiros_contatos where parceiro_id = v_id and unidade = un and not (id = any(v_ids));
    update crm_parceiros set (contato_nome, contato_funcao, telefone, email) =
      (select nome, funcao, telefone, email from crm_parceiros_contatos
        where parceiro_id = v_id and principal limit 1)
     where id = v_id;
  end if;

  if jsonb_typeof(p->'portal') = 'object' then
    pt := p->'portal';
    v_logo := nullif(pt->>'logo_path','');
    if v_logo is not null then
      if left(v_logo, length(un || '/' || v_id || '/')) <> un || '/' || v_id || '/'
         or not exists (select 1 from storage.objects where bucket_id = 'parceiros-portal' and name = v_logo) then
        raise exception 'logo_invalida' using errcode = 'P0001';
      end if;
    end if;
    update crm_parceiros set
      portal_publicar  = coalesce((pt->>'publicar')::boolean, false),
      portal_categoria = nullif(btrim(pt->>'categoria'),''),
      portal_beneficio = nullif(btrim(pt->>'beneficio'),''),
      portal_para_quem = nullif(btrim(pt->>'para_quem'),''),
      portal_descricao = nullif(btrim(pt->>'descricao'),''),
      portal_como_usar = nullif(btrim(pt->>'como_usar'),''),
      portal_validade  = nullif(pt->>'validade','')::date,
      portal_logo_path = v_logo,
      portal_endereco  = nullif(btrim(pt->>'endereco'),''),
      portal_whatsapp  = nullif(btrim(pt->>'whatsapp'),''),
      portal_instagram = nullif(btrim(pt->>'instagram'),''),
      portal_site      = nullif(btrim(pt->>'site'),''),
      portal_ordem     = coalesce(nullif(pt->>'ordem','')::int, 0)
    where id = v_id and unidade = un;
  end if;
  return v_id;
end $$;

-- Aniversários dos contatos de parceiros ATIVOS da unidade, de hoje - p_atras até hoje + p_dias.
-- 29/02 em ano não bissexto cai em 28/02. `brinde` = registro do ano daquela ocorrência.
create or replace function parceiros_aniversarios(p_token uuid, p_atras int default 7, p_dias int default 7)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text; hoje date := crm_hoje_br();
begin
  u  := crm_exige(p_token, 'parceiros', 1);
  un := crm_sessao_unidade(p_token);
  return coalesce((
    with base as (
      select c.*, p.nome parceiro_nome, p.tipo parceiro_tipo, y.ano,
             make_date(y.ano, c.nasc_mes,
               least(c.nasc_dia::int, extract(day from (make_date(y.ano, c.nasc_mes, 1) + interval '1 month - 1 day'))::int)) dt
      from crm_parceiros_contatos c
      join crm_parceiros p on p.id = c.parceiro_id and p.unidade = c.unidade
      cross join lateral (values (extract(year from hoje)::int - 1), (extract(year from hoje)::int), (extract(year from hoje)::int + 1)) y(ano)
      where c.unidade = un and p.status = 'ativo' and c.nasc_mes is not null
    )
    select jsonb_agg(jsonb_build_object(
        'contato_id',b.id,'nome',b.nome,'funcao',b.funcao,'telefone',b.telefone,
        'parceiro_id',b.parceiro_id,'parceiro',b.parceiro_nome,'tipo',b.parceiro_tipo,
        'data',b.dt,'dias',b.dt - hoje,'ano',b.ano,
        'idade', case when b.nasc_ano is not null then b.ano - b.nasc_ano end,
        'brinde', (select jsonb_build_object('entregue_em',g.entregue_em,'entregue_por',g.entregue_por,'obs',g.obs)
                     from crm_parceiros_brindes g where g.contato_id = b.id and g.ano = b.ano))
      order by b.dt, b.nome)
    from base b
    where b.dt between hoje - greatest(p_atras,0) and hoje + least(greatest(p_dias,0), 365)
  ), '[]'::jsonb);
end $$;

-- Marca ou desmarca o brinde de um contato num ano.
create or replace function parceiros_brinde_marcar(p_token uuid, p_contato_id uuid, p_ano int, p_entregue boolean, p_obs text default null)
returns void language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text;
begin
  u  := crm_exige(p_token, 'parceiros', 2);
  un := crm_sessao_unidade(p_token);
  if not exists (select 1 from crm_parceiros_contatos where id = p_contato_id and unidade = un) then
    raise exception 'contato_nao_encontrado' using errcode = 'P0001';
  end if;
  if p_entregue then
    insert into crm_parceiros_brindes (unidade, contato_id, ano, entregue_por, obs)
    values (un, p_contato_id, p_ano, u.nome, nullif(btrim(p_obs),''))
    on conflict (contato_id, ano) do update set obs = coalesce(excluded.obs, crm_parceiros_brindes.obs);
  else
    delete from crm_parceiros_brindes where contato_id = p_contato_id and ano = p_ano and unidade = un;
  end if;
end $$;

-- Arquivos: só a Edge Function (service role) prepara caminho e lê path.
create or replace function parceiros_arquivo_preparar(p_token uuid, p_parceiro_id uuid, p_min int default 2)
returns jsonb language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text;
begin
  u  := crm_exige(p_token, 'parceiros', greatest(p_min, 2));
  un := crm_sessao_unidade(p_token);
  if not exists (select 1 from crm_parceiros where id = p_parceiro_id and unidade = un) then
    raise exception 'parceiro_nao_encontrado' using errcode = 'P0001';
  end if;
  return jsonb_build_object('unidade', un, 'prefixo', un || '/' || p_parceiro_id || '/', 'usuario', u.nome);
end $$;

create or replace function parceiros_arquivo_caminho(p_token uuid, p_id uuid)
returns text language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text; v text;
begin
  u  := crm_exige(p_token, 'parceiros', 1);
  un := crm_sessao_unidade(p_token);
  select path into v from crm_parceiros_arquivos where id = p_id and unidade = un and removido_em is null;
  if v is null then raise exception 'arquivo_nao_encontrado' using errcode = 'P0001'; end if;
  return v;
end $$;

-- Front registra o arquivo depois do upload pela URL assinada.
create or replace function parceiros_arquivo_registrar(p_token uuid, p_parceiro_id uuid, p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text; v_pre text; v_path text := p->>'path'; v_id uuid;
begin
  u  := crm_exige(p_token, 'parceiros', 2);
  un := crm_sessao_unidade(p_token);
  if not exists (select 1 from crm_parceiros where id = p_parceiro_id and unidade = un) then
    raise exception 'parceiro_nao_encontrado' using errcode = 'P0001';
  end if;
  v_pre := un || '/' || p_parceiro_id || '/';
  if v_path is null or left(v_path, length(v_pre)) <> v_pre
     or not exists (select 1 from storage.objects where bucket_id = 'parceiros' and name = v_path) then
    raise exception 'arquivo_invalido' using errcode = 'P0001';
  end if;
  insert into crm_parceiros_arquivos (unidade, parceiro_id, tipo, nome, path, mime, tamanho, vigencia_fim, enviado_por)
  values (un, p_parceiro_id, coalesce(nullif(p->>'tipo',''),'contrato'), coalesce(nullif(btrim(p->>'nome'),''),'arquivo'),
          v_path, nullif(p->>'mime',''), nullif(p->>'tamanho','')::bigint, nullif(p->>'vigencia_fim','')::date, u.nome)
  returning id into v_id;
  return v_id;
end $$;

-- Remoção lógica: o arquivo fica no bucket, sai da lista.
create or replace function parceiros_arquivo_remover(p_token uuid, p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare u crm_usuarios; un text;
begin
  u  := crm_exige(p_token, 'parceiros', 2);
  un := crm_sessao_unidade(p_token);
  update crm_parceiros_arquivos set removido_em = now(), removido_por = u.nome
   where id = p_id and unidade = un and removido_em is null;
  if not found then raise exception 'arquivo_nao_encontrado' using errcode = 'P0001'; end if;
end $$;

-- Portal público (clube de benefícios): só parceiro ativo, publicado e dentro da validade.
-- Nunca devolve contato, telefone pessoal, e-mail, observação ou contrato.
create or replace function portal_parceiros(p_unidade text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare un crm_unidades;
begin
  select * into un from crm_unidades where slug = p_unidade;
  if un.slug is null then return jsonb_build_object('ok', false); end if;
  return jsonb_build_object('ok', true,
    'unidade', jsonb_build_object('slug', un.slug, 'nome', un.nome),
    'parceiros', coalesce((select jsonb_agg(jsonb_build_object(
        'id',p.id,'nome',p.nome,'tipo',p.tipo,'categoria',p.portal_categoria,'beneficio',p.portal_beneficio,
        'para_quem',p.portal_para_quem,'descricao',p.portal_descricao,'como_usar',p.portal_como_usar,
        'validade',p.portal_validade,'logo_path',p.portal_logo_path,'endereco',p.portal_endereco,
        'whatsapp',p.portal_whatsapp,'instagram',p.portal_instagram,'site',p.portal_site)
      order by p.portal_ordem, p.nome)
      from crm_parceiros p
      where p.unidade = un.slug and p.status = 'ativo' and p.portal_publicar
        and nullif(btrim(p.portal_beneficio),'') is not null
        and (p.portal_validade is null or p.portal_validade >= crm_hoje_br())), '[]'::jsonb));
end $$;

revoke all on function parceiros_aniversarios(uuid,int,int), parceiros_brinde_marcar(uuid,uuid,int,boolean,text),
  parceiros_arquivo_preparar(uuid,uuid,int), parceiros_arquivo_caminho(uuid,uuid),
  parceiros_arquivo_registrar(uuid,uuid,jsonb), parceiros_arquivo_remover(uuid,uuid), portal_parceiros(text) from public;
grant execute on function parceiros_aniversarios(uuid,int,int), parceiros_brinde_marcar(uuid,uuid,int,boolean,text),
  parceiros_arquivo_registrar(uuid,uuid,jsonb), parceiros_arquivo_remover(uuid,uuid), portal_parceiros(text) to anon, authenticated;
-- Default privileges do Supabase dão execute direto a anon/authenticated: tirar explicitamente.
revoke execute on function parceiros_arquivo_preparar(uuid,uuid,int), parceiros_arquivo_caminho(uuid,uuid) from anon, authenticated;
grant execute on function parceiros_arquivo_preparar(uuid,uuid,int), parceiros_arquivo_caminho(uuid,uuid) to service_role;

notify pgrst, 'reload schema';
