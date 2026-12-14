-- Rede. Conversa do WhatsApp lembra quando o lead dela foi excluído,
-- para webhook e importação não recriarem lead que a equipe apagou.
alter table crm_wa_conversas add column if not exists lead_excluido_em timestamptz;

create or replace function crm_wa_marca_lead_excluido() returns trigger
language plpgsql security definer set search_path = public as $f$
begin
  update crm_wa_conversas set lead_excluido_em = now() where lead_id = old.id;
  return old;
end $f$;

drop trigger if exists crm_leads_wa_marca_excluido_tg on crm_leads;
create trigger crm_leads_wa_marca_excluido_tg before delete on crm_leads
  for each row execute function crm_wa_marca_lead_excluido();

create or replace function crm_wa_leads_do_historico(p_conta uuid) returns integer
language plpgsql security definer set search_path = public as $f$
declare c record; lid uuid; n int := 0; resp text; prim timestamptz; ult timestamptz;
        tem_in boolean; tem_out boolean; et text; num text; fmt text;
begin
  for c in select * from crm_wa_conversas where conta_id = p_conta and lead_id is null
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
      values (c.unidade, coalesce(crm_wa_nome_limpo(c.nome_contato), crm_wa_nome_limpo(c.nome_perfil), 'WhatsApp ' || fmt), true,
              fmt, et, 'WhatsApp', resp,
              coalesce((prim at time zone 'America/Sao_Paulo')::date, crm_hoje_br()),
              coalesce((ult at time zone 'America/Sao_Paulo')::date + 1, crm_hoje_br()), '10:00', 'whatsapp')
      returning id into lid;
      n := n + 1;
    end if;
    update crm_wa_conversas set lead_id = lid where id = c.id;
  end loop;
  return n;
end $f$;

notify pgrst, 'reload schema';