-- Contato salvo como "Nome (Consultor)" no WhatsApp: a marca do consultor sai do nome do lead.
-- Só remove "(Palavra)" no fim quando a palavra é o primeiro nome de alguém vinculado à unidade.
create or replace function public.crm_wa_nome_sem_tag(p text, p_unidade text) returns text
language plpgsql stable security definer set search_path to 'public' as $f$
declare tag text;
begin
  if p is null then return null; end if;
  tag := lower(substring(p from '\(\s*([[:alpha:]]+)\s*\)\s*$'));
  if tag is not null and exists (
      select 1 from crm_usuario_unidades uu join crm_usuarios u on u.id = uu.usuario_id
      where uu.unidade = p_unidade and lower(split_part(btrim(u.nome), ' ', 1)) = tag) then
    return btrim(regexp_replace(p, '\s*\(\s*[[:alpha:]]+\s*\)\s*$', ''));
  end if;
  return p;
end $f$;

create or replace function public.crm_wa_lead_nome_sync(p_conversa uuid) returns text
language plpgsql security definer set search_path to 'public' as $function$
declare c record; novo text; atual text; num text;
begin
  select id, lead_id, unidade, wa_id, nome_ia, nome_contato, nome_perfil into c from crm_wa_conversas where id = p_conversa;
  if c.lead_id is null then return null; end if;
  novo := coalesce(crm_wa_nome_limpo(c.nome_ia),
                   crm_wa_nome_limpo(crm_wa_nome_sem_tag(c.nome_contato, c.unidade)),
                   crm_wa_nome_limpo(crm_wa_nome_sem_tag(c.nome_perfil, c.unidade)));
  if novo is null then
    -- sem nome bom: se o atual é lixo (".", e-mail, "WhatsApp Business"), mostra o número até aparecer nome
    select nome into atual from crm_leads where id = c.lead_id;
    if atual like 'WhatsApp (%' or crm_wa_nome_limpo(atual) is not null then return null; end if;
    num := regexp_replace(regexp_replace(coalesce(c.wa_id, ''), '\D', '', 'g'), '^55', '');
    novo := 'WhatsApp ' || case length(num)
               when 11 then '(' || substr(num, 1, 2) || ') ' || substr(num, 3, 5) || '-' || substr(num, 8)
               when 10 then '(' || substr(num, 1, 2) || ') ' || substr(num, 3, 4) || '-' || substr(num, 7)
               else num end;
  end if;
  perform set_config('crm.nome_auto', '1', true);
  update crm_leads set nome = novo where id = c.lead_id and unidade = c.unidade and nome_auto and nome is distinct from novo;
  perform set_config('crm.nome_auto', '', true);
  return novo;
end $function$;

create or replace function public.crm_wa_leads_do_historico(p_conta uuid) returns integer
language plpgsql security definer set search_path to 'public' as $function$
declare c record; lid uuid; n int := 0; resp text; prim timestamptz; ult timestamptz;
        tem_in boolean; tem_out boolean; et text; num text; fmt text;
begin
  for c in select * from crm_wa_conversas where conta_id = p_conta and lead_id is null and not oculta
             and lead_excluido_em is null and coalesce(wa_id, '') not like '%@lid' loop
    lid := null;
    if c.wa_chave is not null then
      select id into lid from crm_leads where unidade = c.unidade and wa_chave = c.wa_chave order by created_at desc limit 1;
    end if;
    if lid is null then
      select min(wa_timestamp), max(wa_timestamp), bool_or(direcao = 'entrada'), bool_or(direcao = 'saida')
        into prim, ult, tem_in, tem_out from crm_wa_mensagens where conversa_id = c.id;
      et := case when tem_in and tem_out then 'respondeu' when tem_out then 'contato_feito' else 'novo' end;
      num := regexp_replace(regexp_replace(coalesce(c.wa_id, ''), '\D', '', 'g'), '^55', '');
      fmt := case length(num)
               when 11 then '(' || substr(num, 1, 2) || ') ' || substr(num, 3, 5) || '-' || substr(num, 8)
               when 10 then '(' || substr(num, 1, 2) || ') ' || substr(num, 3, 4) || '-' || substr(num, 7)
               else num end;
      select nome into resp from crm_usuarios where id = c.atendente_id;
      insert into crm_leads (unidade, nome, nome_auto, whatsapp, etapa, origem, responsavel, data_entrada,
                             proximo_atendimento, proximo_atendimento_hora, proximo_canal)
      values (c.unidade, coalesce(crm_wa_nome_limpo(crm_wa_nome_sem_tag(c.nome_contato, c.unidade)),
                                  crm_wa_nome_limpo(crm_wa_nome_sem_tag(c.nome_perfil, c.unidade)), 'WhatsApp ' || fmt), true,
              fmt, et, 'WhatsApp', resp,
              coalesce((prim at time zone 'America/Sao_Paulo')::date, crm_hoje_br()),
              coalesce((ult at time zone 'America/Sao_Paulo')::date + 1, crm_hoje_br()), '10:00', 'whatsapp')
      returning id into lid;
      n := n + 1;
    end if;
    update crm_wa_conversas set lead_id = lid where id = c.id;
  end loop;
  return n;
end $function$;

notify pgrst, 'reload schema';