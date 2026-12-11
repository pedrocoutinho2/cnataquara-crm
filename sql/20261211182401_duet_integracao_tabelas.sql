-- Integração CRM x Claude Duet (fase 2: leitura + escrita em modo sugestão)
-- Rede. Tabelas novas com RLS ligada e SEM policy: acesso só por RPC.

create table if not exists public.crm_duet_conexoes (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.crm_usuarios(id) on delete cascade,
  token_hash text not null unique,
  criado_em timestamptz not null default now(),
  criado_na_unidade text references public.crm_unidades(slug),
  ultimo_uso timestamptz,
  revogado_em timestamptz
);
create index if not exists crm_duet_conexoes_usuario_idx on public.crm_duet_conexoes(usuario_id) where revogado_em is null;

create table if not exists public.crm_duet_sugestoes (
  id uuid primary key default gen_random_uuid(),
  unidade text not null references public.crm_unidades(slug),
  conexao_id uuid references public.crm_duet_conexoes(id) on delete set null,
  usuario_id uuid not null references public.crm_usuarios(id),
  tipo text not null check (tipo in ('interacao','reagendar','etapa','demanda')),
  lead_id uuid references public.crm_leads(id) on delete cascade,
  payload jsonb not null default '{}'::jsonb,
  resumo text not null,
  motivo text,
  status text not null default 'pendente' check (status in ('pendente','aprovada','rejeitada')),
  criado_em timestamptz not null default now(),
  decidido_em timestamptz,
  decidido_por uuid references public.crm_usuarios(id),
  decisao_obs text,
  resultado jsonb
);
create index if not exists crm_duet_sugestoes_un_status_idx on public.crm_duet_sugestoes(unidade, status, criado_em desc);

create table if not exists public.crm_duet_chamadas (
  id bigint generated always as identity primary key,
  conexao_id uuid references public.crm_duet_conexoes(id) on delete set null,
  ferramenta text not null,
  unidade text,
  ok boolean not null,
  erro text,
  em timestamptz not null default now()
);
create index if not exists crm_duet_chamadas_em_idx on public.crm_duet_chamadas(em desc);

alter table public.crm_duet_conexoes enable row level security;
alter table public.crm_duet_sugestoes enable row level security;
alter table public.crm_duet_chamadas enable row level security;

revoke all on public.crm_duet_conexoes, public.crm_duet_sugestoes, public.crm_duet_chamadas from anon, authenticated;

notify pgrst, 'reload schema';
