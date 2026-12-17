-- Chaves VAPID do push no Vault (rede). A Edge Function crm-notificacoes-enviar gera o par na primeira
-- execução e grava aqui: a chave privada nunca passa por chat, arquivo ou commit.
-- Só a pública sai para o front (crm_push_vapid_publica, anon).

create or replace function public.crm_push_vapid_ler()
returns jsonb language sql stable security definer set search_path = public, vault as $$
  select decrypted_secret::jsonb from vault.decrypted_secrets where name = 'crm_push_vapid' limit 1;
$$;

-- Grava só se ainda não existir; devolve o par que ficou valendo (duas execuções simultâneas ficam com o mesmo).
create or replace function public.crm_push_vapid_gravar(p_publico text, p_privado text)
returns jsonb language plpgsql security definer set search_path = public, vault as $$
declare v jsonb;
begin
  perform pg_advisory_xact_lock(hashtext('crm_push_vapid'));
  select decrypted_secret::jsonb into v from vault.decrypted_secrets where name = 'crm_push_vapid' limit 1;
  if v is not null then return v; end if;
  if p_publico !~ '^[A-Za-z0-9_-]{80,100}$' or p_privado !~ '^[A-Za-z0-9_-]{40,50}$' then
    raise exception 'vapid_invalida' using errcode = 'P0001';
  end if;
  v := jsonb_build_object('publico', p_publico, 'privado', p_privado, 'criado_em', now());
  perform vault.create_secret(v::text, 'crm_push_vapid', 'Par VAPID do Web Push do CRM (rede). Gerado pela Edge Function crm-notificacoes-enviar.');
  return v;
end $$;

create or replace function public.crm_push_vapid_publica()
returns text language sql stable security definer set search_path = public, vault as $$
  select decrypted_secret::jsonb ->> 'publico' from vault.decrypted_secrets where name = 'crm_push_vapid' limit 1;
$$;

revoke all on function public.crm_push_vapid_ler(), public.crm_push_vapid_gravar(text, text), public.crm_push_vapid_publica()
  from public, anon, authenticated;
grant execute on function public.crm_push_vapid_ler(), public.crm_push_vapid_gravar(text, text) to service_role;
grant execute on function public.crm_push_vapid_publica() to anon, service_role;
notify pgrst, 'reload schema';