-- Versionado em 14/12/2026 SEM os números de telefone (regra: não versionar dado pessoal).
-- Os números foram tirados e o INSERT de dado inicial ficou comentado: este arquivo NÃO reproduz
-- o md5 do banco. md5(array_to_string(statements,'')) original: a80e03f8ccb3a9ba975290468523ee14.
-- O dado real está só no banco (supabase_migrations.schema_migrations, version 20261204044419).

-- Contatos internos por unidade: nunca viram lead automático do WhatsApp.
-- Números das próprias contas de WhatsApp da unidade também são tratados como internos.
-- Conversa continua visível na caixa; só o lead automático é barrado. Lead manual entra normalmente.
create table if not exists crm_wa_internos (
  unidade text not null references crm_unidades(slug),
  wa_chave text not null check (wa_chave ~ '^\d{10}$'),
  nome text,
  obs text,
  criado_em timestamptz not null default now(),
  primary key (unidade, wa_chave)
);
alter table crm_wa_internos enable row level security;
-- sem policy para anon: gestão por SQL neste Project

create or replace function public.crm_leads_wa_oculto() returns trigger
language plpgsql security definer set search_path to 'public' as $f$
declare k text;
begin
  if coalesce(new.nome_auto, false) and new.origem = 'WhatsApp' then
    k := crm_wa_chave(new.whatsapp);
    if exists (select 1 from crm_wa_ocultos o where o.unidade = new.unidade and o.wa_chave = k)
       or exists (select 1 from crm_wa_internos i where i.unidade = new.unidade and i.wa_chave = k)
       or exists (select 1 from crm_wa_contas c where c.unidade = new.unidade and crm_wa_chave(c.numero_e164) = k) then
      return null;
    end if;
  end if;
  return new;
end $f$;

-- dado inicial (aplicado só no banco): 6 contatos internos de Queimados, números tirados daqui.
-- insert into crm_wa_internos (unidade, wa_chave, nome, obs) values
--   ('queimados','<telefone removido>','Marcus Divulgação','consultor comercial Marcus, outro número'),
--   ('queimados','<telefone removido>','Isaac Coutinho','equipe interna'),
--   ('queimados','<telefone removido>','Eliane da Conceição','equipe interna'),
--   ('queimados','<telefone removido>','Danielle - Coordenação CNA','coordenação'),
--   ('queimados','<telefone removido>','Eu Jéssica','consultora Jessica, número pessoal'),
--   ('queimados','<telefone removido>','Secretaria Cna Queimados','secretaria da unidade')
-- on conflict do nothing;

notify pgrst, 'reload schema';