-- Rede. Funil do WhatsApp: etapas de fato andam sozinhas, contato do dia vira interação,
-- lead criado pelo WhatsApp ganha a etapa inicial no histórico.
-- Decisão do Pedro em 23/11/2026 (exceção ao modo sugestão só para etapas de fato).

alter table crm_leads_interacoes add column if not exists automatico boolean not null default false;
create unique index if not exists crm_interacoes_wa_auto_dia_uk
  on crm_leads_interacoes (lead_id, data) where automatico;

create or replace function crm_wa_msg_funil() returns trigger
language plpgsql security definer set search_path = public as $f$
declare
  v_conv crm_wa_conversas%rowtype;
  v_etapa text; v_resp text; v_nova text; v_autor text;
  v_dia date; v_ini timestamptz; v_fim timestamptz;
begin
  -- mensagem antiga (importação de histórico) não mexe no funil
  if new.wa_timestamp is null or new.wa_timestamp < now() - interval '2 hours' then return new; end if;
  if new.tipo = 'sistema' or coalesce(new.apagada, false) then return new; end if;
  begin
    select * into v_conv from crm_wa_conversas where id = new.conversa_id;
    if v_conv.lead_id is null then return new; end if;
    select etapa, responsavel into v_etapa, v_resp from crm_leads
      where id = v_conv.lead_id and unidade = v_conv.unidade for update;
    if not found then return new; end if;

    -- 1) etapas de fato, só para a frente
    v_nova := case
      when v_etapa = 'novo' and new.direcao = 'saida' then 'contato_feito'
      when v_etapa = 'contato_feito' and new.direcao = 'entrada' then 'respondeu'
      when v_etapa = 'novo' and new.direcao = 'entrada'
           and exists (select 1 from crm_wa_mensagens m where m.conversa_id = new.conversa_id
                       and m.direcao = 'saida' and m.id <> new.id) then 'respondeu'
    end;
    if v_nova is not null then
      update crm_leads set etapa = v_nova, updated_at = now() where id = v_conv.lead_id;
      insert into crm_leads_etapas (lead_id, etapa, autor, unidade)
        values (v_conv.lead_id, v_nova, 'Automático (WhatsApp)', v_conv.unidade);
    end if;

    -- 2) contato do dia: troca dos dois lados no dia = 1 interação de WhatsApp
    v_dia := (new.wa_timestamp at time zone 'America/Sao_Paulo')::date;
    v_ini := v_dia::timestamp at time zone 'America/Sao_Paulo';
    v_fim := v_ini + interval '1 day';
    if exists (select 1 from crm_wa_mensagens m where m.conversa_id = new.conversa_id and m.direcao = 'entrada'
                 and m.wa_timestamp >= v_ini and m.wa_timestamp < v_fim)
       and exists (select 1 from crm_wa_mensagens m where m.conversa_id = new.conversa_id and m.direcao = 'saida'
                 and m.wa_timestamp >= v_ini and m.wa_timestamp < v_fim)
       and not exists (select 1 from crm_leads_interacoes i where i.lead_id = v_conv.lead_id
                 and i.data = v_dia and i.tipo = 'whatsapp') then
      select nome into v_autor from crm_usuarios where id = v_conv.atendente_id;
      v_autor := coalesce(v_autor, nullif(v_resp, ''));
      if v_autor is not null then
        insert into crm_leads_interacoes (lead_id, data, autor, tipo, nota, efetivo, unidade, automatico)
          values (v_conv.lead_id, v_dia, v_autor, 'whatsapp',
                  'Conversa pelo WhatsApp (registro automático)', true, v_conv.unidade, true)
          on conflict (lead_id, data) where automatico do nothing;
      end if;
    end if;
  exception when others then
    raise warning 'crm_wa_msg_funil falhou (conversa %): %', new.conversa_id, sqlerrm;
  end;
  return new;
end $f$;

drop trigger if exists z_wa_msg_funil_tg on crm_wa_mensagens;
create trigger z_wa_msg_funil_tg after insert on crm_wa_mensagens
  for each row execute function crm_wa_msg_funil();

-- lead criado pelo WhatsApp (webhook ou importação) ganha a etapa inicial no histórico,
-- como o front já faz no cadastro manual
create or replace function crm_wa_lead_hist_inicial() returns trigger
language plpgsql security definer set search_path = public as $f$
begin
  insert into crm_leads_etapas (lead_id, etapa, autor, unidade)
    values (new.id, new.etapa, 'Automático (WhatsApp)', new.unidade);
  return new;
exception when others then
  raise warning 'crm_wa_lead_hist_inicial falhou (lead %): %', new.id, sqlerrm;
  return new;
end $f$;

drop trigger if exists z_wa_lead_hist_inicial_tg on crm_leads;
create trigger z_wa_lead_hist_inicial_tg after insert on crm_leads
  for each row when (new.origem = 'WhatsApp' and new.nome_auto)
  execute function crm_wa_lead_hist_inicial();

notify pgrst, 'reload schema';