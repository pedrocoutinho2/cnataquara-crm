-- 16/12/2026 · rede (as três unidades)
-- contatos: cartão de contato compartilhado no WhatsApp, [{nome, numero, numeros[]}] extraído do vCard
-- editada_sem_texto: a edição chegou cifrada (secretEncryptedMessage) e o texto novo não pôde ser lido
alter table public.crm_wa_mensagens add column if not exists contatos jsonb;
alter table public.crm_wa_mensagens add column if not exists editada_sem_texto boolean not null default false;
comment on column public.crm_wa_mensagens.contatos is 'Contato(s) compartilhado(s): [{nome, numero (E.164 sem +, preferindo waid), numeros[]}]. Preenchido pelo wa-evolution-webhook a partir do vCard.';
comment on column public.crm_wa_mensagens.editada_sem_texto is 'true = mensagem editada no WhatsApp, mas a edição veio cifrada e o texto novo só aparece no celular.';
notify pgrst, 'reload schema';