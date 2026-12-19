-- Rede (todas as unidades). Conta com cria_lead = false (número da secretaria) não gera lead automático no wa-evolution-webhook v10.
alter table public.crm_wa_contas add column if not exists cria_lead boolean not null default true;
comment on column public.crm_wa_contas.cria_lead is 'false = número que não alimenta o funil (ex.: secretaria). Conversa nova não vira lead; vira lead só na transferência para o comercial.';
notify pgrst, 'reload schema';
