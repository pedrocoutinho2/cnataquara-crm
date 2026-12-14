-- Dani D1 · schema · base gpnwmsnayrqjcmhqrtpx (CRM CNA) · escopo: rede
-- Tudo nasce desligado (dani_ativa = false): nenhum efeito em operação até ligar por número e por unidade.
-- Tabelas novas: RLS ligada, sem policy, sem grant para anon/authenticated. Acesso só por service_role/RPC.

-- Interruptor por número
alter table public.crm_wa_contas add column if not exists dani_ativa boolean not null default false;

-- Estado da Dani e classificação de número interno na conversa
alter table public.crm_wa_conversas
  add column if not exists dani_status     text,
  add column if not exists dani_inicio_em  timestamptz,
  add column if not exists dani_fim_em     timestamptz,
  add column if not exists dani_turnos     integer not null default 0,
  add column if not exists dani_motivo_fim text,
  add column if not exists dani_destino    text,
  add column if not exists interno_tipo    text;
alter table public.crm_wa_conversas drop constraint if exists crm_wa_conversas_dani_status_chk;
alter table public.crm_wa_conversas add constraint crm_wa_conversas_dani_status_chk check (
  dani_status is null or dani_status in ('ativa','transferida_completa','transferida_pedido','transferida_regra',
                                         'transferida_secretaria','encerrada_humano','erro'));
alter table public.crm_wa_conversas drop constraint if exists crm_wa_conversas_dani_destino_chk;
alter table public.crm_wa_conversas add constraint crm_wa_conversas_dani_destino_chk check (
  dani_destino is null or dani_destino in ('consultor','secretaria'));
alter table public.crm_wa_conversas drop constraint if exists crm_wa_conversas_interno_tipo_chk;
alter table public.crm_wa_conversas add constraint crm_wa_conversas_interno_tipo_chk check (
  interno_tipo is null or interno_tipo in ('conta','equipe','interno','parceiro'));
create index if not exists crm_wa_conversas_dani_idx on public.crm_wa_conversas (unidade, dani_status) where dani_status is not null;

-- Quem escreveu a mensagem de saída (null = legado, tratado como humano)
alter table public.crm_wa_mensagens add column if not exists origem text;
alter table public.crm_wa_mensagens drop constraint if exists crm_wa_mensagens_origem_chk;
alter table public.crm_wa_mensagens add constraint crm_wa_mensagens_origem_chk check (
  origem is null or origem in ('humano','dani','sistema'));

-- Qualificação e marca de pré-atendimento no lead
alter table public.crm_leads
  add column if not exists para_quem                  text,
  add column if not exists contato_idioma             text,
  add column if not exists escola                     text,
  add column if not exists curso_anterior             text,
  add column if not exists dani_atendido_em           timestamptz,
  add column if not exists dani_resumo                text,
  add column if not exists dani_qualificacao_completa boolean;
alter table public.crm_leads drop constraint if exists crm_leads_para_quem_chk;
alter table public.crm_leads add constraint crm_leads_para_quem_chk check (
  para_quem is null or para_quem in ('proprio','filho','outro'));

-- WhatsApp particular da equipe (filtro de interno + destino da notificação). Fora de crm_usuarios (anon_all).
create table if not exists public.crm_usuario_whatsapp (
  usuario_id    uuid primary key references public.crm_usuarios(id) on delete cascade,
  wa_e164       text not null,
  wa_chave      text generated always as (public.crm_wa_chave(wa_e164)) stored,
  atualizado_em timestamptz not null default now()
);
create unique index if not exists crm_usuario_whatsapp_chave_uk on public.crm_usuario_whatsapp (wa_chave);

-- Notificações do CRM (genérica; primeira usuária é a Dani)
create table if not exists public.crm_notificacoes (
  id            uuid primary key default gen_random_uuid(),
  unidade       text not null references public.crm_unidades(slug),
  usuario_id    uuid references public.crm_usuarios(id) on delete cascade,   -- null = destino fora do CRM (ex.: WhatsApp da secretaria)
  wa_destino    text,                                                        -- número de destino quando não há usuário
  tipo          text not null,
  titulo        text not null,
  corpo         text,
  conversa_id   uuid references public.crm_wa_conversas(id) on delete set null,
  lead_id       uuid references public.crm_leads(id) on delete set null,
  lida_em       timestamptz,
  wa_status     text check (wa_status is null or wa_status in ('pendente','enviada','erro','sem_numero')),
  wa_erro       text,
  wa_enviada_em timestamptz,
  created_at    timestamptz not null default now(),
  constraint crm_notificacoes_destino_chk check (usuario_id is not null or wa_destino is not null)
);
create index if not exists crm_notificacoes_usuario_idx on public.crm_notificacoes (usuario_id, unidade, lida_em);
create index if not exists crm_notificacoes_wa_pend_idx on public.crm_notificacoes (created_at) where wa_status = 'pendente';

-- Fila de trabalho da Dani (uma pendente por conversa: rajada agrupa)
create table if not exists public.crm_dani_jobs (
  id            bigserial primary key,
  unidade       text not null references public.crm_unidades(slug),
  conversa_id   uuid not null references public.crm_wa_conversas(id) on delete cascade,
  status        text not null default 'pendente' check (status in ('pendente','processando','feito','erro','descartado')),
  executar_apos timestamptz not null default now(),
  tentativas    integer not null default 0,
  erro          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create unique index if not exists crm_dani_jobs_pendente_uk on public.crm_dani_jobs (conversa_id) where status = 'pendente';
create index if not exists crm_dani_jobs_fila_idx on public.crm_dani_jobs (executar_apos) where status = 'pendente';
drop trigger if exists a00_herda_unidade on public.crm_dani_jobs;
create trigger a00_herda_unidade before insert or update on public.crm_dani_jobs
  for each row execute function public.crm_herda_unidade('crm_wa_conversas','conversa_id');

-- Registro de cada chamada ao modelo (relatório e custo)
create table if not exists public.crm_dani_log (
  id             bigserial primary key,
  unidade        text not null references public.crm_unidades(slug),
  conversa_id    uuid references public.crm_wa_conversas(id) on delete set null,
  job_id         bigint references public.crm_dani_jobs(id) on delete set null,
  modelo         text,
  tokens_entrada integer,
  tokens_saida   integer,
  acao           text,
  motivo         text,
  saida          jsonb,
  erro           text,
  created_at     timestamptz not null default now()
);
create index if not exists crm_dani_log_unidade_idx on public.crm_dani_log (unidade, created_at);
drop trigger if exists a00_herda_unidade on public.crm_dani_log;
create trigger a00_herda_unidade before insert or update on public.crm_dani_log
  for each row execute function public.crm_herda_unidade('crm_wa_conversas','conversa_id');

-- Base de conhecimento por unidade (SEM preço, por decisão de 14/12/2026)
create table if not exists public.crm_dani_conhecimento (
  id             uuid primary key default gen_random_uuid(),
  unidade        text not null references public.crm_unidades(slug),
  topico         text not null,
  conteudo       text not null,
  ativo          boolean not null default true,
  ordem          integer not null default 0,
  atualizado_em  timestamptz not null default now(),
  atualizado_por uuid references public.crm_usuarios(id) on delete set null
);
create index if not exists crm_dani_conhecimento_unidade_idx on public.crm_dani_conhecimento (unidade, ativo, ordem);

-- Referência de alunos (pista, não filtro: a Dani confirma na conversa)
create table if not exists public.crm_alunos_ref (
  unidade      text not null references public.crm_unidades(slug),
  wa_chave     text not null,
  nome         text,
  importado_em timestamptz not null default now(),
  primary key (unidade, wa_chave)
);

do $$
declare t text;
begin
  foreach t in array array['crm_usuario_whatsapp','crm_notificacoes','crm_dani_jobs','crm_dani_log',
                           'crm_dani_conhecimento','crm_alunos_ref'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence public.crm_dani_jobs_id_seq, public.crm_dani_log_id_seq from anon, authenticated;

notify pgrst, 'reload schema';
