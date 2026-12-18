-- Rede · CRM CNA gpnwmsnayrqjcmhqrtpx · 17/12/2026
-- Decisão do Pedro: quem diz que vai mandar currículo e some é ignorado. A Dani encerra a conversa
-- (dani_status 'encerrada', motivo 'curriculo_sem_arquivo'), sem transferir, sem notificar e sem lead.
alter table public.crm_wa_conversas drop constraint crm_wa_conversas_dani_status_chk;
alter table public.crm_wa_conversas add constraint crm_wa_conversas_dani_status_chk check (
  dani_status is null or dani_status = any (array['ativa','transferida_completa','transferida_pedido','transferida_regra',
    'transferida_secretaria','transferida_coordenacao','encerrada_humano','encerrada','erro']));

do $$
declare d text;
        a text := 'v_res := crm_dani_transferir(r.id, case when v_campos ->> ''assunto'' = ''curriculo'' then ''coordenacao'' else ''regra'' end);';
begin
  select pg_get_functiondef('public.crm_dani_rotina()'::regprocedure) into d;
  if (length(d) - length(replace(d, a, ''))) / length(a) <> 1 then raise exception 'ancora'; end if;
  d := replace(d, a,
    'if coalesce(v_campos ->> ''assunto'', '''') = ''curriculo'' and r.direcao = ''saida'' then
        update crm_wa_conversas set dani_status = ''encerrada'', dani_fim_em = now(), dani_motivo_fim = ''curriculo_sem_arquivo''
         where id = r.id and dani_status = ''ativa'';
        update crm_dani_jobs set status = ''descartado'', updated_at = now() where conversa_id = r.id and status = ''pendente'';
        continue;
      end if;
      ' || a);
  execute d;
end $$;

notify pgrst, 'reload schema';