-- Dani · base gpnwmsnayrqjcmhqrtpx · rede
-- 17/12: simulação da Dani transferiu conversas de teste para o consultor real (Patrick), que viu e respondeu.
-- Conversa com dani_teste agora fica isolada: oculta nas listas, não ganha atendente e não vira lead.
create or replace function public.crm_wa_conversa_oculta_marca()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  new.oculta := coalesce(new.dani_teste, false)
             or exists (select 1 from crm_wa_ocultos o where o.conta_id = new.conta_id and o.wa_chave = new.wa_chave);
  return new;
end $function$;

do $do$
declare d text; n text;
begin
  d := pg_get_functiondef('public.crm_dani_salvar_lead(uuid, jsonb)'::regprocedure);
  n := replace(d, $a$  if not found then raise exception 'nao_encontrado'; end if;
$a$, $b$  if not found then raise exception 'nao_encontrado'; end if;
  if v.dani_teste then return null; end if;  -- teste não vira lead (campos ficam em crm_dani_log)
$b$);
  if n = d then raise exception 'ancora salvar_lead nao encontrada'; end if;
  execute n;

  d := pg_get_functiondef('public.crm_dani_transferir(uuid, text)'::regprocedure);
  n := replace(d, 'set atendente_id = v_usr,', 'set atendente_id = case when v.dani_teste then null else v_usr end,');
  if n = d then raise exception 'ancora transferir nao encontrada'; end if;
  execute n;
end $do$;

revoke all on function public.crm_dani_salvar_lead(uuid, jsonb), public.crm_dani_transferir(uuid, text) from public, anon, authenticated;
grant execute on function public.crm_dani_salvar_lead(uuid, jsonb), public.crm_dani_transferir(uuid, text) to service_role;
notify pgrst, 'reload schema';