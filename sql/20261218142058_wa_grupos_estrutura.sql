-- wa_grupos_estrutura · rede (todas as unidades). 18/12/2026.
-- Grupos do WhatsApp (Evolution) da conta da secretaria. Tabelas próprias: grupo não passa por lead, Dani,
-- rodízio, funil nem pela caixa de conversas. RLS sem policy para anon; acesso só por RPC com token (módulo wa_grupos).

-- chave de uso único para a função de administração da Evolution (wa-evolution-admin)
create table if not exists public.crm_admin_chaves (
  id uuid primary key default gen_random_uuid(),
  acao text,
  criado_em timestamptz not null default now(),
  usado_em timestamptz
);
alter table public.crm_admin_chaves enable row level security;
revoke all on public.crm_admin_chaves from anon, authenticated;

alter table public.crm_wa_contas add column if not exists grupos boolean not null default false;
comment on column public.crm_wa_contas.grupos is 'true = grupos do WhatsApp em que o número é admin entram no CRM (crm_wa_grupos).';

create table if not exists public.crm_wa_grupos (
  id uuid primary key default gen_random_uuid(),
  conta_id uuid not null references public.crm_wa_contas(id) on delete cascade,
  unidade text not null,
  jid text not null,
  nome text,
  descricao text,
  sou_admin boolean not null default false,
  so_admins_falam boolean,
  participantes integer,
  ativo boolean not null default true,
  ultima_mensagem_em timestamptz,
  ultima_previa text,
  nao_lidas integer not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  unique (conta_id, jid)
);
create index if not exists crm_wa_grupos_unidade_idx on public.crm_wa_grupos (unidade, ultima_mensagem_em desc);
create trigger a00_herda_unidade before insert or update of conta_id on public.crm_wa_grupos
  for each row execute function public.crm_herda_unidade('crm_wa_contas', 'conta_id');
alter table public.crm_wa_grupos enable row level security;
revoke all on public.crm_wa_grupos from anon, authenticated;

create table if not exists public.crm_wa_grupo_mensagens (
  id uuid primary key default gen_random_uuid(),
  grupo_id uuid not null references public.crm_wa_grupos(id) on delete cascade,
  unidade text not null,
  wa_message_id text,
  direcao text not null check (direcao in ('entrada', 'saida')),
  autor_id uuid,
  autor_numero text,
  autor_nome text,
  tipo text not null,
  texto text,
  midia_path text,
  midia_mime text,
  midia_nome text,
  responde_a text,
  status text,
  erro_msg text,
  editada boolean not null default false,
  apagada boolean not null default false,
  wa_timestamp timestamptz,
  created_at timestamptz not null default now(),
  unique (grupo_id, wa_message_id)
);
create index if not exists crm_wa_grupo_mensagens_grupo_idx on public.crm_wa_grupo_mensagens (grupo_id, wa_timestamp desc);
create trigger a00_herda_unidade before insert or update of grupo_id on public.crm_wa_grupo_mensagens
  for each row execute function public.crm_herda_unidade('crm_wa_grupos', 'grupo_id');
alter table public.crm_wa_grupo_mensagens enable row level security;
revoke all on public.crm_wa_grupo_mensagens from anon, authenticated;

-- módulo de permissão: por padrão só a secretaria; os demais papéis (admin incluído) ficam sem acesso.
-- Exceções individuais em crm_usuario_unidades.permissoes ->> 'wa_grupos'.
insert into public.crm_papel_permissoes (papel, modulo, nivel)
select p, 'wa_grupos', case when p = 'secretaria' then 'editar' else 'nenhum' end
  from unnest(array['admin','comercial','coordenacao','observador','pedagogico','secretaria','social_media']) p
on conflict do nothing;

notify pgrst, 'reload schema';
