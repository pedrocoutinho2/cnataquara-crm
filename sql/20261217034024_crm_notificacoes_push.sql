-- crm_notificacoes_push (17/12/2026) · rede (gpnwmsnayrqjcmhqrtpx), vale para as três unidades.
-- Push vira canal principal; WhatsApp vira reserva (decisão do Pedro, 17/12/2026).
-- Regras: modo por tipo (ambos | escalonado | push | whatsapp), escala em minutos,
-- WhatsApp retido no domingo até segunda 08:00, teto diário de WhatsApp por destino (crítico isento).

-- 1. Inscrições de push (um registro por navegador/aparelho). Sem policy para anon: só RPC.
create table if not exists public.crm_push_inscricoes (
  id                uuid primary key default gen_random_uuid(),
  usuario_id        uuid not null references public.crm_usuarios(id) on delete cascade,
  endpoint          text not null unique,
  p256dh            text not null,
  auth              text not null,
  plataforma        text not null default 'desconhecida' check (plataforma in ('computador','celular','desconhecida')),
  dispositivo       text,
  ativa             boolean not null default true,
  falhas            integer not null default 0,
  ultimo_ok_em      timestamptz,
  criado_em         timestamptz not null default now(),
  atualizado_em     timestamptz not null default now()
);
create index if not exists crm_push_inscricoes_usuario_idx on public.crm_push_inscricoes (usuario_id) where ativa;
alter table public.crm_push_inscricoes enable row level security;
revoke all on public.crm_push_inscricoes from anon, authenticated;

-- 2. Regras por tipo. unidade null = padrão da rede; linha com unidade sobrescreve.
create table if not exists public.crm_notif_regras (
  id          bigserial primary key,
  tipo        text not null,
  unidade     text references public.crm_unidades(slug),
  modo        text not null check (modo in ('ambos','escalonado','push','whatsapp')),
  escala_min  integer not null default 0 check (escala_min >= 0),
  descricao   text,
  ativo       boolean not null default true
);
create unique index if not exists crm_notif_regras_uk on public.crm_notif_regras (tipo, coalesce(unidade, '*'));
alter table public.crm_notif_regras enable row level security;
revoke all on public.crm_notif_regras from anon, authenticated;

insert into public.crm_notif_regras (tipo, modo, escala_min, descricao) values
  ('dani_consultor',       'ambos',      0,  'Dani passou lead / lead pediu humano'),
  ('dani_cobranca2',       'ambos',      0,  '2ª cobrança da Dani (avisa coordenação)'),
  ('dani_cobranca1',       'escalonado', 5,  '1ª cobrança da Dani'),
  ('dani_secretaria',      'whatsapp',   0,  'Dani passou contato para a secretaria (fora do CRM)'),
  ('duet_sugestao',        'escalonado', 60, 'Sugestão do Duet para aprovar'),
  ('push_teste',           'push',       0,  'Teste do guia de instalação'),
  -- Tipos previstos (fase 2: ainda sem gerador)
  ('wa_mensagem_carteira', 'escalonado', 15, 'Mensagem nova de lead da carteira'),
  ('retorno_vencido',      'escalonado', 30, 'Retorno agendado vencido'),
  ('teste_nivel_lembrete', 'escalonado', 20, 'Teste de nível com a pessoa como aplicadora, 1h antes'),
  ('demanda_hoje',         'escalonado', 60, 'Demanda atribuída com prazo hoje'),
  ('lead_novo',            'push',       0,  'Lead novo na unidade (gestão)'),
  ('demanda_atualizada',   'push',       0,  'Demanda comentada ou concluída'),
  ('social_aprovar',       'push',       0,  'Post do Social Media para aprovar'),
  ('mural_novo',           'push',       0,  'Mural novo'),
  ('matricula_fechada',    'push',       0,  'Matrícula fechada'),
  ('fila_espera',          'push',       0,  'Lead foi para a fila de espera'),
  ('indicacao_nova',       'push',       0,  'Indicação nova'),
  ('desconto_aplicar',     'push',       0,  'Desconto de indicação a aplicar'),
  ('resumo_dia',           'whatsapp',   0,  'Resumo do dia (manhã)')
on conflict do nothing;

-- 3. Colunas novas na fila
alter table public.crm_notificacoes
  add column if not exists modo             text,
  add column if not exists push_status      text,
  add column if not exists push_enviada_em  timestamptz,
  add column if not exists push_erro        text,
  add column if not exists push_tentativas  integer not null default 0,
  add column if not exists wa_agendada_para timestamptz;
alter table public.crm_notificacoes drop constraint if exists crm_notificacoes_wa_status_check;
alter table public.crm_notificacoes add constraint crm_notificacoes_wa_status_check
  check (wa_status is null or wa_status in ('pendente','aguardando','enviando','enviada','erro','sem_numero','cancelada','teto'));
alter table public.crm_notificacoes drop constraint if exists crm_notificacoes_push_status_check;
alter table public.crm_notificacoes add constraint crm_notificacoes_push_status_check
  check (push_status is null or push_status in ('pendente','enviando','enviada','sem_inscricao','erro'));
create index if not exists crm_notificacoes_wa_aguard_idx on public.crm_notificacoes (wa_agendada_para) where wa_status = 'aguardando';
create index if not exists crm_notificacoes_push_pend_idx on public.crm_notificacoes (created_at) where push_status = 'pendente';

-- 4. Onboarding / guias por usuário
create table if not exists public.crm_usuario_guias (
  usuario_id    uuid not null references public.crm_usuarios(id) on delete cascade,
  guia          text not null,
  etapas        jsonb not null default '{}'::jsonb,
  vezes_adiado  integer not null default 0,
  concluido_em  timestamptz,
  atualizado_em timestamptz not null default now(),
  primary key (usuario_id, guia)
);
alter table public.crm_usuario_guias enable row level security;
revoke all on public.crm_usuario_guias from anon, authenticated;

notify pgrst, 'reload schema';