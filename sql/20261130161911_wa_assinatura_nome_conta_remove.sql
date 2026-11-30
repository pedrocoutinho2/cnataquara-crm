-- rede: assinatura é por quem envia, não por número (decisão do Pedro, 30/11/2026). Remove a coluna criada hoje, sem uso.
alter table public.crm_wa_contas drop column if exists assinar_nome;
notify pgrst, 'reload schema';
