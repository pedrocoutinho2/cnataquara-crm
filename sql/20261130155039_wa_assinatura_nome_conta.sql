-- rede: cada número pode ligar/desligar a assinatura "*Nome*:" nas mensagens enviadas pelo CRM (padrão ligado)
alter table public.crm_wa_contas add column if not exists assinar_nome boolean not null default true;
comment on column public.crm_wa_contas.assinar_nome is 'wa-send prefixa o primeiro nome de quem envia (*Nome*:) em texto e legenda. 30/11/2026.';
notify pgrst, 'reload schema';
