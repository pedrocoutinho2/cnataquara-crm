-- CRM CNA · rede · arquivo de leads retirados do funil (sem anon, acesso só por SQL/RPC futura)
create table if not exists public.crm_leads_arquivo (
  id uuid primary key,
  unidade text not null,
  lead jsonb not null,
  filhos jsonb not null default '{}'::jsonb,
  conversas uuid[] not null default '{}',
  escape_jogadores uuid[] not null default '{}',
  motivo text not null,
  arquivado_em timestamptz not null default now()
);
create index if not exists crm_leads_arquivo_unidade on public.crm_leads_arquivo (unidade, arquivado_em);
alter table public.crm_leads_arquivo enable row level security;
revoke all on public.crm_leads_arquivo from anon, authenticated;
notify pgrst, 'reload schema';