-- Figurinhas do WhatsApp: biblioteca ÚNICA DA REDE (decisão do Pedro em 30/11/2026).
-- Sem coluna unidade de propósito: a mesma figurinha serve às três unidades. unidade_origem é só rastro.
-- Chave = eTag (md5) do objeto no bucket wa-media: a mesma figurinha recebida várias vezes vira uma linha.
-- A biblioteca se alimenta sozinha a cada listagem, a partir das mensagens tipo 'sticker' já guardadas no bucket.
-- RLS ligada e SEM policy: acesso só pelas RPCs abaixo, que validam o token de sessão do CRM.

create table if not exists public.crm_wa_figurinhas (
  etag text primary key,
  midia_path text not null,
  mime text not null default 'image/webp',
  bytes integer,
  unidade_origem text,
  favorita boolean not null default false,
  oculta boolean not null default false,
  usos integer not null default 0,
  ultimo_uso timestamptz,
  criado_em timestamptz not null default now()
);
alter table public.crm_wa_figurinhas enable row level security;
revoke all on public.crm_wa_figurinhas from anon, authenticated;

-- Lista (e sincroniza) a biblioteca. Nível 1 em Conversas.
create or replace function public.crm_wa_figurinhas_listar(p_token uuid)
returns table (etag text, midia_path text, mime text, favorita boolean, usos integer, ultimo_uso timestamptz)
language plpgsql security definer set search_path = public, storage
as $$
#variable_conflict use_column
declare s jsonb;
begin
  s := crm_wa_sessao(p_token, 1);
  insert into crm_wa_figurinhas (etag, midia_path, mime, bytes, unidade_origem, criado_em)
  select distinct on (trim(both '"' from o.metadata->>'eTag'))
         trim(both '"' from o.metadata->>'eTag'), m.midia_path,
         coalesce(o.metadata->>'mimetype', m.midia_mime, 'image/webp'),
         (o.metadata->>'size')::int, m.unidade, m.created_at
    from crm_wa_mensagens m
    join storage.objects o on o.bucket_id = 'wa-media' and o.name = m.midia_path
   where m.tipo = 'sticker' and not m.apagada
     and coalesce(o.metadata->>'eTag', '') <> ''
     and coalesce((o.metadata->>'size')::int, 0) between 1 and 1048576
   order by trim(both '"' from o.metadata->>'eTag'), m.created_at
  on conflict (etag) do nothing;
  return query
    select f.etag, f.midia_path, f.mime, f.favorita, f.usos, f.ultimo_uso
      from crm_wa_figurinhas f
     where not f.oculta
     order by f.favorita desc, f.ultimo_uso desc nulls last, f.criado_em desc
     limit 300;
end $$;

-- Favoritar (nível 2) ou tirar da biblioteca (só gestão da unidade da sessão; o arquivo não é apagado).
create or replace function public.crm_wa_figurinha_marcar(p_token uuid, p_etag text, p_favorita boolean default null, p_oculta boolean default null)
returns void
language plpgsql security definer set search_path = public
as $$
declare s jsonb;
begin
  s := crm_wa_sessao(p_token, 2);
  if p_oculta is not null and not crm_wa_ve_tudo((s->>'usuario_id')::uuid, s->>'unidade') then
    raise exception 'sem_permissao' using errcode = 'P0001';
  end if;
  update crm_wa_figurinhas
     set favorita = coalesce(p_favorita, favorita),
         oculta   = coalesce(p_oculta, oculta)
   where etag = p_etag;
  if not found then raise exception 'figurinha_nao_encontrada' using errcode = 'P0001'; end if;
end $$;

revoke all on function public.crm_wa_figurinhas_listar(uuid) from public;
revoke all on function public.crm_wa_figurinha_marcar(uuid, text, boolean, boolean) from public;
grant execute on function public.crm_wa_figurinhas_listar(uuid) to anon, authenticated, service_role;
grant execute on function public.crm_wa_figurinha_marcar(uuid, text, boolean, boolean) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
