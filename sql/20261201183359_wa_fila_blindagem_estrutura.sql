-- Blindagem pós-incidente 01/12/2026: webhook da Evolution grava em fila, worker processa em lote.
create extension if not exists pg_net;

alter table public.crm_wa_eventos
  add column if not exists fila boolean not null default false,
  add column if not exists tentativas smallint not null default 0,
  add column if not exists em_processo_ate timestamptz,
  add column if not exists processado_em timestamptz;

comment on column public.crm_wa_eventos.fila is 'true = gravado pelo webhook v8 para o worker wa-evolution-processar. Eventos antigos (false) nunca são reprocessados.';

create index if not exists crm_wa_eventos_fila_idx on public.crm_wa_eventos (recebido_em, id)
  where fila and not processado;

-- trava de worker único (uma linha só)
create table if not exists public.crm_wa_fila_worker (
  id smallint primary key default 1 check (id = 1),
  ate timestamptz,
  ultima_execucao timestamptz,
  ultimo_lote int,
  ultimo_erro text
);
insert into public.crm_wa_fila_worker (id) values (1) on conflict do nothing;
alter table public.crm_wa_fila_worker enable row level security;

-- alertas de saúde do sistema (vigia). unidade null = rede.
create table if not exists public.crm_sistema_alertas (
  id bigint generated always as identity primary key,
  unidade text,
  chave text not null,
  nivel text not null default 'medio' check (nivel in ('baixo','medio','alto')),
  mensagem text not null,
  dados jsonb,
  desde timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  resolvido_em timestamptz
);
create unique index if not exists crm_sistema_alertas_aberto_uk
  on public.crm_sistema_alertas (coalesce(unidade,''), chave) where resolvido_em is null;
alter table public.crm_sistema_alertas enable row level security;

-- segredo do cron do worker: nasce dentro do Vault e nunca sai do banco
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'crm_wa_fila_cron') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'crm_wa_fila_cron',
      'Header x-cna-cron do pg_cron para a Edge Function wa-evolution-processar');
  end if;
end $$;

notify pgrst, 'reload schema';