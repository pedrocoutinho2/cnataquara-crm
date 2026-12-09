-- Parcerias: contatos com aniversário, brinde, contrato e portal de benefícios (09/12/2026)
-- Base: gpnwmsnayrqjcmhqrtpx (CRM CNA) · escopo: rede (schema). Dado por unidade via coluna `unidade`.
-- Tabelas novas: RLS ligada, SEM policy para anon. Acesso só por RPC com token (crm_exige).

-- 1. Campos do portal no parceiro ------------------------------------------
alter table crm_parceiros
  add column if not exists portal_publicar  boolean not null default false,
  add column if not exists portal_categoria text,
  add column if not exists portal_beneficio text,
  add column if not exists portal_para_quem text,
  add column if not exists portal_descricao text,
  add column if not exists portal_como_usar text,
  add column if not exists portal_validade  date,
  add column if not exists portal_logo_path text,
  add column if not exists portal_endereco  text,
  add column if not exists portal_whatsapp  text,
  add column if not exists portal_instagram text,
  add column if not exists portal_site      text,
  add column if not exists portal_ordem     integer not null default 0;

-- 2. Contatos do parceiro (vários por parceiro, com aniversário) ------------
create table if not exists crm_parceiros_contatos (
  id            uuid primary key default gen_random_uuid(),
  unidade       text not null references crm_unidades(slug),
  parceiro_id   uuid not null,
  nome          text not null check (length(btrim(nome)) > 0),
  funcao        text,
  telefone      text,
  email         text,
  nasc_dia      smallint check (nasc_dia between 1 and 31),
  nasc_mes      smallint check (nasc_mes between 1 and 12),
  nasc_ano      smallint check (nasc_ano between 1900 and 2100),
  principal     boolean not null default false,
  ordem         smallint not null default 0,
  criado_por    text,
  alterado_por  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint crm_parceiros_contatos_nasc_par check ((nasc_dia is null) = (nasc_mes is null)),
  constraint crm_parceiros_contatos_ano_sem_dia check (nasc_ano is null or nasc_dia is not null),
  constraint crm_parceiros_contatos_id_unidade_uk unique (id, unidade),
  constraint crm_parceiros_contatos_parceiro_fk foreign key (parceiro_id, unidade)
    references crm_parceiros(id, unidade) on delete cascade
);
create index if not exists crm_parceiros_contatos_parc_idx on crm_parceiros_contatos (parceiro_id, ordem);
create index if not exists crm_parceiros_contatos_aniv_idx on crm_parceiros_contatos (unidade, nasc_mes, nasc_dia);
alter table crm_parceiros_contatos enable row level security;
drop trigger if exists a00_herda_unidade on crm_parceiros_contatos;
create trigger a00_herda_unidade before insert or update of parceiro_id on crm_parceiros_contatos
  for each row execute function crm_herda_unidade('crm_parceiros', 'parceiro_id');

-- Contato único de hoje vira o contato principal (não apaga as colunas antigas: lista e busca seguem usando).
insert into crm_parceiros_contatos (unidade, parceiro_id, nome, funcao, telefone, email, principal, criado_por)
select p.unidade, p.id, btrim(p.contato_nome), nullif(btrim(p.contato_funcao),''), nullif(btrim(p.telefone),''),
       nullif(btrim(p.email),''), true, 'migração 09/12/2026'
from crm_parceiros p
where nullif(btrim(p.contato_nome),'') is not null
  and not exists (select 1 from crm_parceiros_contatos c where c.parceiro_id = p.id);

-- 3. Brinde de aniversário (um registro por contato por ano) ----------------
create table if not exists crm_parceiros_brindes (
  id          uuid primary key default gen_random_uuid(),
  unidade     text not null references crm_unidades(slug),
  contato_id  uuid not null references crm_parceiros_contatos(id) on delete cascade,
  ano         smallint not null,
  entregue_em date not null default crm_hoje_br(),
  entregue_por text,
  obs         text,
  created_at  timestamptz not null default now(),
  unique (contato_id, ano)
);
alter table crm_parceiros_brindes enable row level security;
drop trigger if exists a00_herda_unidade on crm_parceiros_brindes;
create trigger a00_herda_unidade before insert or update of contato_id on crm_parceiros_brindes
  for each row execute function crm_herda_unidade('crm_parceiros_contatos', 'contato_id');

-- 4. Contrato e anexos do parceiro ------------------------------------------
create table if not exists crm_parceiros_arquivos (
  id            uuid primary key default gen_random_uuid(),
  unidade       text not null references crm_unidades(slug),
  parceiro_id   uuid not null,
  tipo          text not null default 'contrato' check (tipo in ('contrato','aditivo','outro')),
  nome          text not null,
  path          text not null unique,
  mime          text,
  tamanho       bigint,
  vigencia_fim  date,
  enviado_por   text,
  enviado_em    timestamptz not null default now(),
  removido_em   timestamptz,
  removido_por  text,
  constraint crm_parceiros_arquivos_parceiro_fk foreign key (parceiro_id, unidade)
    references crm_parceiros(id, unidade) on delete cascade
);
create index if not exists crm_parceiros_arquivos_parc_idx on crm_parceiros_arquivos (parceiro_id, enviado_em desc);
alter table crm_parceiros_arquivos enable row level security;
drop trigger if exists a00_herda_unidade on crm_parceiros_arquivos;
create trigger a00_herda_unidade before insert or update of parceiro_id on crm_parceiros_arquivos
  for each row execute function crm_herda_unidade('crm_parceiros', 'parceiro_id');

-- 5. Buckets ------------------------------------------------------------------
-- parceiros: contratos, PRIVADO, sem policy para anon. Upload e download só por URL assinada
--            emitida pela Edge Function parceiros-arquivo-assinar (token de sessão).
-- parceiros-portal: logos do portal público, leitura pública. Escrita também só por URL assinada.
insert into storage.buckets (id, name, public, file_size_limit)
values ('parceiros', 'parceiros', false, 15728640)
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('parceiros-portal', 'parceiros-portal', true, 2097152, array['image/png','image/jpeg','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;
