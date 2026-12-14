-- Remove a fila de blindagem de 01/12/2026 (20261201183359 e 20261201183430), nunca ativada:
-- o worker wa-evolution-processar não foi publicado e o webhook (v30) processa direto.
-- Aprovado pelo Pedro em 14/12/2026. Escopo: rede. NÃO toca a fila do disparador (crm_wa_fila,
-- crm_wa_fila_listar, crm_wa_fila_decidir) nem o cron crm_wa_varrer.
drop function if exists public.crm_wa_fila_vigiar();
drop function if exists public.crm_wa_fila_pegar(integer);
drop function if exists public.crm_wa_fila_concluir(jsonb);
drop function if exists public.crm_wa_fila_sair(integer, text);
drop function if exists public.crm_wa_fila_entrar(integer);
drop function if exists public.crm_wa_fila_cron_valida(text);
drop table if exists public.crm_wa_fila_worker;
drop index if exists public.crm_wa_eventos_fila_idx;
alter table public.crm_wa_eventos
  drop column if exists fila,
  drop column if exists tentativas,
  drop column if exists em_processo_ate,
  drop column if exists processado_em;
delete from vault.secrets where name = 'crm_wa_fila_cron';
notify pgrst, 'reload schema';