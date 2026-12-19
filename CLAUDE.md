# CLAUDE.md · cnataquara-crm

Instruções permanentes para sessões do Claude neste repo.
Última verificação contra o `index.html` e contra `sql/`: 31/08/2026 (seções novas até 14/12/2026).

## O que é

CRM comercial do CNA Taquara. Funil B2C, escolas e empresas, ações comerciais,
conversas de WhatsApp, calculadora de preços, mapa de turmas, calendário, mural,
atas de reunião, demandas e relatórios por consultor.

Usuários reais: duas consultoras comerciais, duas pessoas na secretaria e a
coordenação pedagógica. É sistema em produção, usado todo dia.

- Produção: https://crm.cnataquara.com.br
- Supabase: projeto "CRM CNA", ref `gpnwmsnayrqjcmhqrtpx`, base única da rede
  (coluna `unidade`), compartilhado com o Escape Room e o Teste de Nível
- Nome do repo segue o padrão da unidade: `cnataquara-{subdomínio}`

## Stack

Decidida em 06/2026, não sugira trocar: HTML single-file + Supabase com RLS +
GitHub Pages. Sem build, sem framework, sem `package.json`.

## Arquitetura

Monólito de arquivo único. `index.html` com ~17.300 linhas, **dois blocos
`<script>`** e dois blocos `<style>`. HTML, CSS e JS vanilla inline. O
primeiro `<script>`, no `<head>`, só aplica o tema antes de pintar (ver Tema
claro/escuro); toda a aplicação está no segundo. CSS novo entra só dentro do
`<style>` principal.

### Tema claro/escuro (desde 04/12/2026)

- Botão `#temaBtn` no cabeçalho. Preferência por navegador em
  `localStorage.crm_tema` (`light` | `dark`); sem escolha salva, segue o
  sistema operacional. Atributo `data-theme` no `<html>`.
- O bloco CNA-DS do `:root` não muda. Os tokens escuros ficam em
  `html[data-theme="dark"]`, dentro de `@media screen` (impressão sai clara).
- **Fundo sólido com texto branco usa token `*Solid`**: `--blueSolid`,
  `--redSolid`, `--redDarkSolid`, `--okSolid`, `--warnSolid`, `--graySolid`,
  `--solid` (no lugar de `--ink` como fundo). `--blue`, `--red` etc. são cor
  de texto e borda; no escuro ficam mais claros e branco em cima deles não
  passa contraste.
- Texto branco sobre cor é `var(--onColor)`, nunca `var(--white)` (no escuro
  `--white` é o fundo do card).
- Hex fixo em CSS novo quebra o tema escuro. Cor de gráfico passada como
  atributo SVG (`fill`/`stroke`) com `#19408B`, `#A30E2A` ou `#EDEDF1` é
  corrigida por seletor de atributo no bloco escuro; cor nova de série precisa
  ser legível nos dois fundos.
- Cores de série dos gráficos, legendas, ranking e régua de metas continuam
  como dado no JS. No escuro, o CSS troca as escuras demais por uma versão
  clara (mapa `SERIE`/`FAIXA` no patch), igual no gráfico e na legenda. Cor
  nova de série: incluir no mapa se tiver contraste < 3:1 sobre `#1B1E25`.
- Nome na interface (17/12/2026): "APP CNA" (título da aba, manifest, rótulo ao lado da logo "APP · <unidade>"). Texto para a equipe diz "APP", nunca "CRM". Repo, tabelas `crm_*`, comentários e identificadores continuam CRM.
- Logo CNA (17/12/2026): SVG inline só "CNA", sem "idiomas" (`LOGO_SVG`, `fill=currentColor`), injetado em `.logoImg`. Cor pelo CSS: #E91D3C no claro, branca no escuro, fundo transparente. Nada de selo branco nem PNG.
- Patch de origem e critérios: `qa/patch-tema-escuro.py`.

Arquivos do repo: `CLAUDE.md`, `CNAME`, `index.html`, `sql/`, `supabase/`,
`apps-script/` e `qa/`.

### Base única multiunidade (desde 30/09/2026)

Uma base só para a rede inteira: projeto `gpnwmsnayrqjcmhqrtpx` ("CRM CNA").
O projeto antigo de Queimados não é mais usado pelo front. Cada tabela de dado
de unidade tem a coluna `unidade` (slug de `crm_unidades`: `taquara`,
`queimados`, `jardim-america`...).

**Globais, sem coluna `unidade`:** `crm_unidades`, `crm_modulos`,
`crm_papel_permissoes`, `crm_usuarios`, `crm_sessoes`. O vínculo pessoa ×
unidade (papel, admin, consultor, permissões, ativo) mora em
`crm_usuario_unidades`.

Acesso a dados via REST direto no PostgREST, sem `supabase-js`:

```js
const SUPA_URL='https://gpnwmsnayrqjcmhqrtpx.supabase.co';
const KEY='eyJhbGciOi...';      // chave anon
const TAB_UNIDADE={...}         // as 54 tabelas com coluna unidade
const ON_CONFLICT_UNIDADE={...} // alvo de conflito dos upserts
const RPC_UNIDADE={...}         // RPCs que recebem p_unidade
async function api(path,opt)    // helper único de request REST
function waFn(nome,body)        // helper das Edge Functions
```

**A unidade é aplicada num ponto só, dentro do `api()`** (`apiUnidade`):
leitura, PATCH e DELETE numa tabela de `TAB_UNIDADE` ganham
`unidade=eq.<ativa>`; POST leva `unidade` no corpo; upsert com
`merge-duplicates` ganha o `on_conflict` de `ON_CONFLICT_UNIDADE`; as RPCs de
`RPC_UNIDADE` recebem `p_unidade`. Sem unidade escolhida, a chamada nem sai
(`unidade_nao_escolhida`). Não monte filtro de unidade na mão nem use `fetch`
solto para tabela: passe pelo `api()`. Tabela nova com `unidade` entra em
`TAB_UNIDADE`.

RPCs com token (`metas_*`, `rema_*`, `crm_equipe_*`, `crm_usuarios_unidade`,
`crm_meu_perfil_salvar`) pegam a unidade da sessão no servidor.

**Proibido `if` por nome ou slug de unidade.** Comportamento por unidade vem do
banco: `crm_unidades` (nome, status) e configs com coluna `unidade`
(`crm_configs`: `regiao_anuncio`, `email_contato`, `whatsapp_contato`...).
Nome exibido vem de `crm_unidades.nome` (`UN().nome` = "CNA " + nome).
Endereço e telefone da unidade não entram fixos no código.

Upload no bucket `demandas` grava em `<unidade>/<demanda>/...`; caminho antigo
continua válido.

`api()` derruba o cache dos relatórios (`REL.ts=0`) em qualquer escrita que
toque `/crm_leads` ou `/crm_interacoes`. Escrita nova no funil que precise
invalidar relatório deve passar por ele, não por `fetch` solto.

### Navegação

Abas em `NAVMOD` (4422), agrupadas no menu lateral:

- **Comercial**: Clientes B2C (`leads`), Escolas, Empresas, Ações comerciais,
  CNA Race, Indicações (`indicacoes`)
- **Atendimento**: Conversas (WhatsApp), Calculadora
- **Operação**: Turmas, Calendário, Mural de avisos, Dúvidas frequentes,
  Atas de reunião, Demandas
- **Gestão**: Relatórios, Metas, Pesquisa (`pesquisa`), Equipe

Mais a tela de Início. Cada aba mapeia para um módulo de permissão; a aba
`relatorios` é liberada por qualquer um entre `rel_meudia`, `rel_funil` e
`rel_unidade` (`tabLiberada`, 4459).

## Login e permissões

**Login é por e-mail e senha**, com bcrypt server-side. O front manda as duas
coisas para a RPC e não faz hash nenhum no cliente:

```js
await api('/rpc/crm_login',{method:'POST',
  body:JSON.stringify({p_email:email,p_senha:senha})});
```

**Login por vínculo.** `crm_login` devolve `token`, `unidades` (`{slug, nome,
status}` das unidades em que a pessoa tem vínculo ativo), `unidade` (só se
houver 1) e `escolher_unidade`. `null` = credencial inválida ou sem vínculo.
Depois o front chama `crm_sessao_escolher_unidade(p_token, p_unidade)`, que
grava a unidade na sessão e devolve papel, admin, consultor e permissões **do
vínculo daquela unidade**.

- 1 unidade: entra direto; a escolha é feita por baixo, sem tela.
- 2+ unidades: tela "Escolha a unidade" (`mostrarEscolhaUnidade`), com
  "Em implantação" para `status = implantacao`. "Trocar unidade" só aparece
  para quem tem 2+ e recarrega a página inteira na unidade nova.
- Sessão em `localStorage.crmSessao` (`{v:2, token, id, nome, email,
  unidades, unidade, vinculo}`). `BOOT()` revalida com
  `crm_sessao_escolher_unidade`; `sessao_invalida` ou `unidade_nao_permitida`
  volta ao login. O formato antigo (`crmTokens`, `crmUnidade`, `crmAuth`) é
  apagado.
- `USERS` vem de `crm_usuarios_unidade(p_token)`: pessoas ativas da unidade,
  com papel e permissões do vínculo. Troca obrigatória de senha acontece antes
  da escolha de unidade.

Usuário sem e-mail não entra, e isso é proposital. Se `r.senha_temporaria`, o
sistema força a troca antes de deixar entrar (`abrirTrocaObrigatoria`).
Regra de senha em `SENHAREGRA`: mínimo 8 caracteres, com pelo menos uma letra
e um número. Troca da própria senha: `crm_trocar_senha`.

**Equipe** usa só RPC com token: `crm_equipe_listar`, `crm_equipe_salvar`
(manda só o que mudou; e-mail já existente **vincula** a pessoa à unidade
ativa, não duplica; `{id, ativo:false}` desativa só nesta unidade) e
`crm_equipe_definir_senha`. Horário, e-mail de agenda e cor da própria pessoa:
`crm_meu_perfil_salvar`. Dados pessoais e senha de quem está em unidade que o
editor não tem são recusados pelo servidor (`usuario_com_outras_unidades`).
O front não escreve direto em `crm_usuarios`.

**`crm_definir_senha` está depreciada.** Não chame: use
`crm_equipe_definir_senha`.

**Não existe mais login por PIN.** `sha256()` (3987) e `sha256js()` (3945)
sobraram da versão antiga e são **código morto**: nenhuma chamada no arquivo.
O `id="pin"` do campo de senha (1551) também é resíduo de nome, não de
mecanismo. Não reintroduza hash no cliente.

### Três camadas de permissão

`nivelDe(mod,user)` (4441) resolve nesta ordem, parando na primeira que responde:

1. **Exceção individual** — `u.permissoes[mod]`, JSON na linha do usuário
2. **Padrão do papel** — `PAPELPERM[papelDe(u)][mod]`, de `crm_papel_permissoes`
3. **Fallback** — `total` se `u.admin`, senão `nenhum`

Papéis (`PAPEIS`, 4417): `secretaria`, `comercial`, `pedagogico`, `coordenacao`,
`admin`. Níveis (`PERMNIVEIS`, 4418): `nenhum`, `ver`, `editar`, `total`,
ordenados por `NIVORD` (4419).

Nunca compare nível por string. Use `pode(mod,min)`, `podeVer`, `podeEditar`,
`podeTotal` (4450-4453), que comparam pela ordem.

Módulos vêm de `crm_modulos`, não estão hardcoded. Módulo novo é linha no banco.

## Tabelas

Todas com prefixo `crm_`. As 35 que o `index.html` consulta hoje:

**Funil** — `crm_leads`, `crm_leads_interacoes`, `crm_leads_etapas`,
`crm_escolas`, `crm_empresas`, `crm_interacoes`, `crm_acoes`,
`crm_acoes_materiais`

**Operação** — `crm_turmas`, `crm_tarefas`, `crm_avisos`, `crm_faq`,
`crm_agenda_eventos`, `crm_agenda_categorias`, `crm_agenda_config`

**Demandas** — `crm_demandas`, `crm_demanda_itens`, `crm_demanda_anexos`

**Atas de reunião** — `crm_reunioes`, `crm_reuniao_participantes`,
`crm_reuniao_assinaturas`

**WhatsApp** — `crm_wa_contas`, `crm_wa_conversas`, `crm_wa_mensagens`,
`crm_wa_fila`, `crm_wa_templates`, `crm_wa_regras`

**Preços** — `crm_precos_niveis`, `crm_precos_materiais`,
`crm_precos_certificacoes`

**Sistema** — `crm_usuarios`, `crm_modulos`, `crm_papel_permissoes`,
`crm_configs`, `crm_relatorio_diario`

Não existe tabela `crm_atas`: ata de reunião mora em `crm_reunioes` e nas duas
tabelas irmãs.

### Backend sem consumo no front

`crm_metas` **existe no banco** e não aparece na lista acima porque o
`index.html` não a consulta. Não é tabela morta: é backend pronto cuja onda de
front se perdeu em 28/08.

Criada em `sql/20260827151755_create_crm_metas.sql`: 9 colunas, uma linha por
`competencia` + `escopo`, com `escopo` em `unidade` ou `consultor`, unique index
em `(competencia, escopo, coalesce(consultor,''))` e RLS com as policies
`anon all crm_metas` e `auth all crm_metas`. Tem uma linha semente da
competência corrente com `obs = 'definir'`. Alimenta o painel Cockpit Taquara.

Consumida pela RPC `crm_painel()`
(`sql/20260827152258_create_crm_painel_rpc.sql`), que também não é chamada pelo
front. Não confundir com `crm_painel_equipe()`, essa sim em uso (6657).

Antes de "criar metas do zero", leia essas duas migrations: o modelo já está de pé.

### RPCs chamadas pelo front

Sessão e equipe: `crm_login`, `crm_sessao_escolher_unidade`,
`crm_usuarios_unidade`, `crm_trocar_senha`, `crm_equipe_listar`,
`crm_equipe_salvar`, `crm_equipe_definir_senha`, `crm_meu_perfil_salvar`.

Com `p_unidade` (posto pelo `api()`): `crm_relatorio_dia`, `crm_fechar_dia`,
`crm_painel_equipe`, `crm_tn_disponibilidade`.

Outras: `crm_ata_congelar`, `crm_ata_assinar`, `crm_tn_agendar`,
`crm_wa_chave`, `metas_*`, `rema_*` e `pesq_crm_*` (token).

## Padrão de interface

**Todo cadastro, edição e detalhe abre em modal.** Nunca formulário inline.
Shell fixo: `.ov` (overlay, 253) > `.modal` (257) > `.mhead` (258) +
`.mbody` (259) + `.mfoot` (269). Tela nova de cadastro reaproveita esse shell.

## Regras de negócio que não são óbvias

### Etapa "Aguardando 27.1" é lateral

Definida em `stages` (1782) com `side:true`, cor `#0E7490`. Não é perda
(`off`) nem fechamento (`ok`): o lead segue contando como ativo e continua
entrando na fila de alertas. Não entra na progressão por seta.

O agendamento é carimbado pelo **banco**, não pelo front, via trigger
`crm_leads_aguarda_271_tg` em `BEFORE INSERT OR UPDATE ON crm_leads`.

A função foi refeita em 27/08 (`sql/20260827181315_a12_...`). A versão antiga
carimbava 01/10 09:00 por cima de qualquer coisa e deixava o carimbo residual
quando o lead saía da etapa. **A versão em produção é seletiva**, e é ela que
vale:

- **INSERT** já na etapa — carimba sempre. É obrigatório, porque
  `crm_leads_agenda_novo_tg` roda antes (ordem alfabetica de trigger) e já
  preencheu `proximo_atendimento` com agora + 10 minutos.
- **UPDATE entrando** na etapa — só carimba se **não houver agendamento útil**,
  isto é, campo nulo ou data no passado. Compromisso futuro já combinado com o
  lead vence a data padrão do semestre.
- **UPDATE saindo** da etapa — se o agendamento ainda for exatamente o carimbo
  do trigger (01/10 às 09:00), devolve o lead para a fila com agora + 10
  minutos. Se a pessoa remarcou, respeita.

Entrar na etapa também zera `data_fechamento` e `motivo_perda`, e preenche
`proximo_canal` com `whatsapp` quando nulo.

Para mudar a data do semestre seguinte, altere `v_data` e `v_hora` na função.
Estão hardcoded, de propósito e com comentário.

**Cuidado em UPDATE em massa que mexa em `etapa`.** Quem não toca em `etapa`
não dispara nada, porque as duas guardas exigem mudança de etapa. Mas um lote
que jogue leads para dentro ou para fora da 27.1 vai reescrever agendamento
linha a linha.

### Nível do aluno

No CRM, `teste_nivel` é um **canal de contato** (`CANAIS`, 1689), ao lado de
WhatsApp, ligação, e-mail, visita, reunião e aula experimental.

A partir das etapas `experimental`, `negociacao` e `fechado`
(`ETAPAS_NIVEL`, 2769), nome do aluno e nível viram obrigatórios: é quando o
nível deixa de ser chute. **Desde 18/12/2026 o filtro de nível por curso deixou de valer na ficha do lead:**
`syncNivel` mostra sempre inglês e espanhol em `<optgroup>`, com o idioma do curso primeiro (Turbo uma vez só,
no primeiro grupo), e trocar o curso não apaga o nível. `niveisDoCurso` ficou sem uso na ficha. Com curso
Espanhol, a Turma vira texto livre (`syncTurmaCurso`; espanhol não tem turma presencial no mapa); nos outros
cursos volta o select do mapa (`fillTurmas`), mantendo o valor digitado.

O comportamento de esconder o nível e mostrar só a pontuação é do **app do
Teste de Nível**, repo `cnataquara-testedenivel`, não deste aqui.

### O sistema cobra, mas nem sempre deixa passar

A regra geral é cobrar sem impedir: fechamento de dia é convite, não trava
(`dfechar`, 5822 e 5869); alertas e sugestões geram aviso (`buildSugestoes`, 5330).

Mas há **bloqueios reais** no salvamento de lead, que não são bugs:

- **Nome e nível obrigatórios** a partir de `experimental` (3107 e 3114).
- **Hora do agendamento** faltando (3147).
- **Motivo da perda** ausente quando a etapa é `perdido` (3122).

Se for mexer nisso, saiba que está mexendo em trava, não em aviso.

## Armadilhas conhecidas

### Normalização de telefone está fragmentada

Existem **três** normalizações diferentes no arquivo e elas não concordam:

- `phone()` (2008) — só `replace(/\D/g,'')`
- `dig()` (3152), usada na checagem de duplicidade — só `replace(/\D/g,'')`
- `waFmtNum()` (3404) — `replace(/\D/g,'')` **e** `replace(/^55/,'')`

Consequência real: um lead salvo com DDI 55 não colide com o mesmo número
salvo sem DDI, porque a checagem de duplicidade não remove o 55.

**O banco já resolveu isso e o front ignora.** `crm_wa_chave()`
(`sql/20260811194815_...`) colapsa `5521982288009`, `21982288009`,
`552182288009` e `2182288009` na mesma chave (DDD + últimos 8 dígitos), e
`crm_leads` tem a coluna **gerada e indexada**:

```sql
wa_chave text generated always as (crm_wa_chave(whatsapp)) stored
```

A checagem de duplicidade na criação de lead já usa isso: pega a chave em
`rpc/crm_wa_chave` e consulta `/crm_leads?wa_chave=eq.<chave>` na unidade
ativa (o mesmo telefone pode ser lead em outra unidade). Só avisa, não impede.
Antes de escrever qualquer normalização nova, use a coluna.

### Data

`CURRENT_DATE` no Supabase vira o dia às 21h de Brasília, porque o servidor
está em UTC. Isso quebra o turno que vai até 22h. Em query sensível a data use
`crm_hoje_br()` (`sql/20260811214654_...`), que é
`(now() at time zone 'America/Sao_Paulo')::date`.

Já é o default de `crm_leads.data_entrada` e de `crm_leads_interacoes.data`.

### Snapshot vs consulta ao vivo

`proximo_atendimento` é sobrescrito de forma destrutiva no reagendamento: não
dá para reconstruir o histórico a partir dele. Número histórico de relatório
diário sai de `crm_relatorio_diario`, nunca de recontagem ao vivo.

### RLS

Padrão atual é policy permissiva para `anon`
(`for all to anon using (true) with check (true)`). O nome **não é uniforme**:
em `sql/` há 17 `create policy anon_all`, 11 com nome entre aspas no formato
`"anon all <tabela>"`, e casos avulsos (`anon_sel`, `anon_ins`, `wa_media_anon`,
`demandas_anon`). Não presuma o nome ao escrever `drop policy if exists`;
confira na migration que criou a tabela.

Tabela nova precisa de `enable row level security` + policy explícita. RPC nova
precisa de `grant execute ... to anon` e `notify pgrst, 'reload schema'`.

**UPDATE exige SELECT no RLS.** Se `anon` não tem SELECT na tabela, o UPDATE
falha em silêncio: retorna sucesso e não altera linha nenhuma. A saída é RPC
`security definer`, **não** abrir policy pública de UPDATE.

**`auth.uid()` é NULL no SQL Editor.** Função que dependa dele não dá para
testar por lá; teste pelo PostgREST.

**DDL junto com CREATE FUNCTION no mesmo SQL às vezes executa só o DDL.**
Separe em dois envios e confirme que a função existe depois.

### Patch de CSS em arquivo único

Substituição de hex roda **só dentro do bloco `<style>`** (linhas 9 a 1376).
Rodar contra o arquivo inteiro atinge string de JS: há hex literais em
`PALETA` (1685), em `<input type="color">` (7968, 8784) e um `<style>` inteiro
montado dentro de string na impressão do mapa de turmas (8433). Substituição
global já quebrou um `<input type="color">` neste repositório.

## SQL versionado

**SQL aplicado no SQL Editor vira arquivo em `sql/` no mesmo ciclo.**
Versionar faz parte do "done"; não é etapa separada para depois.

Nome do arquivo: `<version>_<name>.sql`, com a version completa do Supabase
(`YYYYMMDDHHMMSS`), igual à linha em `supabase_migrations.schema_migrations`.

`sql/` tem as migrations aplicadas desde `20260730162750`, incluindo as 20 da
consolidação multiunidade (`*_consolidacao_*`, de `20260929155916` a
`20260930182135`). Cobrem os três sistemas que gravam neste banco, porque a
convenção é versionar o SQL deles aqui: CRM, Escape Room e Teste de Nível.

Versionadas em 14/12/2026 (commit `26f7930`, md5 de `statements` conferido 18/18): `20261124014255`,
`20261124030840`, `20261201183359`, `20261201183430`, `20261202201643`, `20261202203435`, `20261203235922`,
`20261203235941`, `20261204044936`, `20261204045014`, `20261204192029`, `20261214160137`, `20261214160432`,
`20261214162351`, `20261214165510`, `20261214165831`, `20261214170250`, `20261214170617`.
**Versionadas sem os telefones** (decisão do Pedro, 14/12/2026): `20261203203918_wa_conversas_ocultas` e
`20261204044419_wa_contatos_internos`. Os números saíram e o INSERT de dado inicial ficou comentado; o cabeçalho
traz o md5 original. Esses dois arquivos **não** reproduzem o md5 do banco, de propósito: o dado só existe no banco. `sql/20261203-dml-arquivo-queimados.sql`
é só comentário (DML de 03/12 por `execute_sql`, fora do `schema_migrations`).

Para reextrair ou conferir, use `../extrair-migrations.sh`, que
confere o md5 de cada arquivo contra o banco e aborta o lote se algum divergir.
A connection string mora em `~/.config/cna/pguri.env`, fora do repositório, e
nunca entra em commit, log ou chat.

## Edge Functions

Versionadas em `supabase/functions/<nome>/index.ts`, mesmo padrão do repo
`cnataquara-ponto`. Baixadas em 31/08/2026 com
`supabase functions download <nome> --project-ref gpnwmsnayrqjcmhqrtpx`.

| função | `verify_jwt` | quem chama |
|---|---|---|
| `wa-webhook` | **false** | Meta Cloud API |
| `wa-evolution-webhook` | **false** | Evolution (header `x-cna-token` ou `apikey` do corpo = secret `EVO_TOKEN_*` da conta; falha fechado) |
| `wa-send` | true | front (`waEnviar`, `waFilaEnviar`); v2 exige `token` de sessão no corpo |
| `wa-media` | true | front (`waMidia`); v2 exige `token` de sessão no corpo |

Desde 03/11/2026 (W3) `waFn` manda o token de sessão (`sessTok()`) no corpo e as Edge Functions
validam com `crm_wa_sessao` (service role): unidade e autor vêm da sessão, nunca do cliente.
A caixa de entrada não lê mais as `crm_wa_*` pelo PostgREST: tudo passa por `waRpc` (RPCs do W1b).
Transporte por conta em `crm_wa_contas.provider`: `evolution` (sem janela de 24h e sem template)
ou `cloud`. Secrets: `EVO_URL` (opcional, padrão `https://evo.cnataquara.com.br`), `EVO_TOKEN_*`
e `WA_TOKEN_*` apontados por `token_ref`.
| `ata-analisar` | **false** | front, 9270 |
| `wa-evolution-importar` | true | front (gestão, botão "Importar histórico" em Conversas); token de sessão com `crm_wa_ve_tudo`; importa N dias da Evolution sem duplicar |

### Conversas multiagente (16/11/2026)

Cada consultor vê só as conversas com `atendente_id` = ele; gestão (`crm_wa_ve_tudo`: nível total em
Conversas, papel coordenação ou admin) vê a unidade inteira, filtra por agente, transfere e distribui.
Conversa nova é atribuída no banco pelo trigger `b10_wa_atribuir`: lead com responsável agente → ele;
senão rodízio (`crm_wa_proximo_agente`, estado em `crm_wa_rodizio`). Rodízio por pessoa em
`crm_usuario_unidades.wa_rodizio` (null = papel comercial ou consultor). Abrir conversa não troca o dono;
`wa-send` v3 não troca o dono e barra consultor em conversa de outro. Tela em `openConversas` (tela cheia,
`body.waFull`). SQL: `20261116203217_wa_w4_*` e `20261116205643_wa_w4b_*`.

**W5 (16/11/2026, `20261116231723_wa_w5_*`):**
- Transferência: gestão troca na hora; consultor (só o dono) deixa **pendente** (`transf_para/de/em`)
  até o destino aceitar (`crm_wa_transferencia_decidir`). Aceite leva o lead junto
  (`crm_leads.responsavel`). Trocar o responsável na ficha do lead troca o dono da conversa
  (trigger `z_wa_lead_responsavel_sync`, casa por nome do agente).
- Acompanhar: `crm_wa_seguidores` (RLS sem policy). Quem acompanha vê e responde (wa-send v4), não vira dono.
  Dono ou gestão adicionam; quem acompanha pode sair (`crm_wa_seguir`).
- Celular sem perda: `crm_wa_mensagens.editada/apagada/reacoes`. Apagar no WhatsApp **não apaga o texto
  no CRM**, só marca. Edição e exclusão chegam pelos eventos `MESSAGES_EDITED` e `MESSAGES_DELETE` da
  Evolution, que precisam estar assinados no webhook (o `wa-evolution-importar` com `acao:'finalizar'` garante).
- Sugestão de etapa por IA: o webhook espera ~40s sem mensagem nova e pede ao modelo
  (`WA_SUGESTAO_MODELO`, padrão `claude-haiku-5-5`, `ANTHROPIC_API_KEY` do projeto). Grava só
  `sugestao_*` na conversa; o consultor aceita ou ignora (`crm_wa_sugestao_decidir`). Nada move sozinho.
  Sugestão ignorada não é repetida para a mesma etapa.
- Histórico vira lead: `crm_wa_leads_do_historico(conta)` liga ao lead do mesmo `wa_chave` ou cria um com
  data de entrada = primeira mensagem, etapa pela conversa (só entrada = novo, só saída = contato_feito,
  os dois = respondeu) e próximo atendimento no dia seguinte à última mensagem, 10h.
- wa-send v4 também reage, edita (até 15 min), apaga (até 48h) e envia mídia/áudio, só Evolution.

**W6 (17/11/2026, `20261117024614_wa_w6_nome_do_lead`): nome do lead.** `crm_leads.nome_auto = true` quando o
nome veio da automação; o banco troca por um melhor (`crm_wa_lead_nome_sync`, trigger `z_wa_conversa_nome`) na
ordem nome dito na conversa (`nome_ia`, IA da sugestão) > agenda do celular (`nome_contato`, contatos da
Evolution) > perfil (`nome_perfil`), tudo limpo por `crm_wa_nome_limpo` (tira emoji, número, e-mail, "WhatsApp
Business"). Sem nome bom, fica "WhatsApp (DDD) número". Qualquer edição de nome fora da automação zera
`nome_auto` (trigger `a05_leads_nome_manual`, GUC `crm.nome_auto`): correção humana nunca é sobrescrita.
Número com menos de 10 dígitos (ex.: `0@s.whatsapp.net`, conta oficial do WhatsApp) é ignorado.

**W7 (17-18/11/2026, `20261117215641_wa_w7_*` e `20261117221117_wa_w7b_*`): etiqueta do WhatsApp decide o dono.**
O CRM só LÊ etiqueta; nunca cria, tira ou troca etiqueta no WhatsApp. Eventos `labels.edit` e `labels.association`
(assinar LABELS_EDIT e LABELS_ASSOCIATION no webhook ANTES da primeira leitura do QR, senão o estado inicial se perde).
Os eventos vêm com o código interno do WhatsApp (`@lid`), não com o número: `crm_wa_lids` liga LID → conversa/número,
`crm_wa_etiquetas` guarda as etiquetas da conta e qual consultor cada uma representa (`usuario_id`, configurado no banco),
`crm_wa_lid_etiquetas` o estado atual. `crm_wa_etiqueta_aplicar` (trigger `z_wa_lids_aplicar`): exatamente uma etiqueta
de consultor = dono da conversa e responsável do lead; nenhuma ou duas = não mexe; tirar etiqueta não troca o dono.
Histórico: a Evolution 2.3.7 não guarda o mapa LID → telefone; só ~100 de ~440 conversas antigas de JA têm número
recuperável (`wa-evolution-importar` v6, `acao:'mapear'`). As outras entram quando a pessoa escreve de novo.

**W8 (18/11/2026, `20261118234340_wa_w8_rodizio_por_horario`):** o rodízio só entrega conversa nova a quem está
no horário agora (`crm_usuarios.hora_inicio/hora_fim`, hora de Brasília, `crm_wa_no_horario`); fora do expediente de
todos, rodízio entre todos. Sem horário cadastrado = sempre disponível. Lead com responsável continua indo para o
responsável, a qualquer hora. Quem não entra no rodízio fica com `crm_usuario_unidades.wa_rodizio = false`; quem nem aparece como atendente (lista, transferência) fica com `wa_atende = false` (W8b, `20261118235135`).

**Notas internas (25/11/2026, `20261125153046_wa_notas_internas` e `20261125154409_wa_notas_editar`):**
nota da equipe dentro da conversa, com menção por `@Nome`. Mora em `crm_wa_notas` e `crm_wa_notas_mencoes`
(RLS sem policy, só RPC com token), **nunca** em `crm_wa_mensagens`: não passa pelo `wa-send`, não mexe no funil,
na prévia nem em `nao_lidas`. Quem abre a conversa (nível ≥ ver) escreve; só o autor edita ou apaga (exclusão lógica).
Mencionado sem acesso vira seguidor da conversa. As menções saem do texto (`waMencoesDoTexto`). Badge da aba soma as
menções pendentes (`crm_wa_mencoes_pendentes`); abrir a conversa marca como lidas. No compositor, aba
"Nota interna" ou `/nota` no início da mensagem. Teste: `qa/notas-internas.test.mjs`.

**Delegação de conversas (02/12/2026 no banco, 14/12/2026 no front):** `crm_wa_delegacoes` (titular, delegado,
unidade, ativo). O delegado vê e responde as conversas do titular e assina como ele mesmo ou como o titular.
`crm_wa_conversas_listar` devolve `delegada: true` nessas conversas; `wa-send` v10+ confere no servidor
(`crm_wa_atende_por`) e aceita `assinatura:'consultor'` do delegado. O front:
- `waPodeResp` aceita `c.delegada`; o seletor de assinatura (`waAssPode(sel)`) aparece em conversa delegada com
  "Com meu nome" e "Nome do consultor (titular)", padrão o titular. "Sem nome" só `isAdmin()`; modo `nenhum`
  guardado em quem não é admin vira `eu` (`waAssModo`).
- Selo **delegada** na lista e no cabeçalho, no lugar de "acompanhando". `waSigo(c)` diz se a pessoa segue de
  verdade (`crm_wa_seguidores`): sem `delegada`, é `acompanho`; com `delegada`, é a lista `seguidores`. Filtro
  "Acompanhando" e "Deixar de acompanhar" usam `waSigo`.
- **Ponte temporária** `20261202203435_crm_wa_delegacao_acompanho_ponte`: o banco ainda manda conversa delegada
  também com `acompanho: true` (o front antigo só respondia assim). O front funciona com e sem a ponte. Depois
  do push, a ponte sai por mudança de banco no Project CNA Sistemas (não daqui).
Patch: `qa/patch-delegacao.py`. Teste: `qa/delegacao.test.mjs` (12 casos, com e sem a ponte).

**Ações da mensagem (14/12/2026):** barra `.wamtool` (`waToolHTML`) na LATERAL do balão, como no WhatsApp
(entrada: à direita; saída: à esquerda), em `position:absolute`: hover não mexe no layout. Botões: Reagir
(`waReacAbrir`, 6 reações rápidas em `#wareacpop`, sem modal), Responder (`waCitar`), **Encaminhar**
(`waEncaminhar`, até 5 conversas que a pessoa pode responder; texto vai sem a assinatura antiga, o `wa-send` põe a
de quem encaminha; mídia é baixada pelo `wa-media` e reenviada como `acao:'midia'`/`'figurinha'`, só para conta
Evolution), Editar (lápis, só texto da escola até 15 min → compositor, `waCitar(id,true)`) e Apagar para todos
(lixeira, só mensagem da escola até 48 h, com confirmação, `waApagarMsg`). Não há botão "Mais" (saiu na v2, mesmo
dia; `waMsgAcoes` removida). Sem `wa-send` novo: encaminhar não marca "Encaminhada" no WhatsApp. Toque
(`hover:none`): tocar no balão mostra a barra embaixo (`waToqueMsg`).
Patches: `qa/patch-acoes-mensagem.py` e `qa/patch-acoes-mensagem-v2.py`. Teste: `qa/acoes-mensagem.test.mjs`.

**Nova conversa (25/11/2026):** botão "+ Nova conversa" no topo da lista (`waNovaConversa`, quem tem
nível ≥ editar em Conversas). Número + mensagem (+ nome opcional). Conversa nova sai **sempre pelo número principal** da unidade
(`crm_wa_contas.principal`, uma por unidade, `20261125185257_wa_conta_principal` + `20261125185300_wa_painel_principal`; `wa-send` v5 ignora `conta_id`); os
outros números só continuam conversas já existentes. Marcados em 25/11: JA (único), Taquara escola (Roberta),
Queimados (único cadastrado, inativo).
Número que já tem conversa visível oferece abrir em vez de enviar. Envia pelo `wa-send` (conversa fica com quem
envia) e depois `waLeadDaConversa`: liga ao lead do mesmo `wa_chave` na unidade ou cria a ficha (etapa
`contato_feito`, origem WhatsApp, responsável = quem enviou, próximo atendimento no dia útil seguinte 10h,
`nome_auto` quando não digitaram nome). O atalho do botão WhatsApp do lead usa o mesmo modal. Não registra
interação no funil (não enfileira no CNA Box). Teste: `qa/nova-conversa.test.mjs`.

**WhatsApp da secretaria e grupos de turma (18/12/2026 no banco, 19/12/2026 no front):** vale para a rede, nada
por nome de unidade. `crm_wa_contas.cria_lead` (false = número fora do funil, ex.: secretaria) e `grupos` (true =
a conta recebe grupos). SQL: `20261217160137_wa_contas_cria_lead`, `20261218142058_wa_grupos_estrutura`,
`20261218142613_wa_secretaria_grupos_regras`.
- **Fora do funil** (`waForaFunil(c)` = conta da conversa com `cria_lead === false`): sem "Criar lead" e sem
  sugestão de etapa; botão "Transferir para o comercial" (`waTransfComercial`, modal nome + observação) →
  `crm_wa_transferir_comercial(p_conversa,p_nome,p_nota)`, que cria ou usa o lead e manda a conversa pelo número
  principal para o consultor. **Depende de `crm_wa_painel` devolver `cria_lead` e `grupos` nas contas**: em
  19/12/2026 não devolve (`sql/PENDENTE_wa_painel_cria_lead_grupos.sql`); sem isso o front age como antes.
- **Aba Grupos** na tela de Conversas (`GR`, prefixo `gr*`), módulo `wa_grupos` (secretaria editar; demais
  papéis nenhum; exceção individual em `crm_usuario_unidades.permissoes`). Aparece com nível ≥ ver e
  (algum grupo listado ou conta com `grupos`). `crm_wa_grupos_listar`, `crm_wa_grupo_mensagens(p_grupo,p_antes,
  p_limite)` (abrir zera não lidas; "Carregar anteriores" por `wa_timestamp`), envio pela Edge Function
  `wa-grupo-enviar` (texto ou `acao:'midia'` até 16 MB, `assinar:false` = "Enviar sem meu nome"). Sem realtime:
  polling de 10 s só com a aba visível. Mídia recebida só mostra tipo, legenda e nome (v1). Grupo nunca mostra
  lead, etapa, Dani, rodízio ou transferência. `wa_grupos` ainda não está em `crm_modulos`: o front completa
  pela lista `MODULOS_FRONT` (sai quando a linha entrar no banco).
- Delegado (Raphaela → Natanny) já vê as conversas da titular por `crm_wa_atende_por`; nada novo no front.
Patch: `qa/patch-wa-grupos.py`. Teste: `qa/wa-grupos.test.mjs` (13 casos).

| `wa-grupo-enviar` | true | front (aba Grupos); token de sessão no corpo, módulo `wa_grupos` editar |
| `wa-evolution-admin` | **false** | operação (Project CNA Sistemas); header `x-cna-chave` conferido em `crm_admin_chaves`; falha fechado |
| `crm-duet-mcp` | **false** | Claude Duet (conector MCP personalizado). Autentica pelo token na URL (`/functions/v1/crm-duet-mcp/<token>`), conferido por hash em `crm_duet_conexoes`; falha fechado (401). Ver "Claude Duet" |
| `crm-notificacoes-enviar` | **false** | pg_net (trigger `z_notif_disparar`) e cron `crm_notif_rotina` (1/min). Sem entrada: só esvazia a fila de `crm_notificacoes` (push e WhatsApp). Ver "Notificações push" |
| `box-prospect-sync` | **false** | front (`bxRodar`, gestão) e agendamento; checagem própria: token de sessão com nível total em `leads`, ou header `x-box-cron` = segredo `crm_box_cron` do Vault. Falha fechada (401). Simula por padrão; só envia com `enviar:true` |

`wa-webhook` **não pode ser renomeada**: a URL está registrada na Meta Cloud
API e renomear derruba o webhook do WhatsApp em produção. Ela valida
`x-hub-signature-256` por HMAC com `WA_APP_SECRET`, mas **passa direto se o
secret não estiver setado** (`if (!APP_SECRET) return true`), para não travar o
setup inicial. Em produção o secret precisa estar setado.

Nenhum segredo está no código: tudo sai de `Deno.env.get()`. Os secrets em uso
são `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WA_TOKEN`,
`WA_GRAPH_VERSION`, `WA_VERIFY_TOKEN`, `WA_APP_SECRET`, `ANTHROPIC_API_KEY` e
`ATA_MODELO`. Eles vivem nos secrets do projeto, nunca aqui.

`supabase/.temp/` está no `.gitignore`: o `pooler-url` que o CLI grava ali
carrega credencial.

Existe uma quinta função ativa no projeto, `avaliar-respostas`, que **não** é
deste repo: está versionada em `cnataquara-testedenivel`.

## Dívida de segurança nº 1

A chave anon está no HTML (1666) e a RLS é permissiva (`anon_all`). Quem tiver
a URL e a chave **lê e escreve as tabelas direto pelo PostgREST**, sem passar
pelo app e sem respeitar as três camadas de permissão, que são checagem de
front. Login e senha estão protegidos por bcrypt dentro de RPC; o resto não.

Toda permissão descrita acima é **conveniência de interface, não fronteira de
segurança**. Não trate como controle de acesso.

## Dívida de segurança nº 2

`ata-analisar` está publicada com `verify_jwt: false`, CORS `*` e **nenhuma
checagem de autorização no handler**: aceita qualquer POST com um
`reuniao_id`. Por dentro ela lê e escreve `crm_reunioes` com a
`SUPABASE_SERVICE_ROLE_KEY`, que ignora RLS, e chama a API da Anthropic na
chave do projeto.

Ou seja: quem descobrir a URL dispara custo de IA e escrita com privilégio de
service role, sem credencial nenhuma. `wa-webhook` também é `verify_jwt: false`,
mas essa tem motivo (a Meta chama de fora) e valida assinatura HMAC.

Não corrigido: mexer nisso é mudança de comportamento em produção, decisão do
Pedro.

## Domínios por unidade (19/12/2026)

O APP é o mesmo `index.html` servido em mais de um endereço:

| Endereço | Unidade | Como chega |
|---|---|---|
| `crm.cnataquara.com.br` | taquara (e rede) | GitHub Pages direto (`CNAME`) |
| `app.cnaqueimados.com.br` | queimados | Worker `cna-dominios` (Cloudflare, conta do Pedro) faz proxy para o Pages |
| `app.cnajardimamerica.com.br` | jardim-america | mesmo Worker (pendente de ativação em 19/12) |

Só `app.` vai para o sistema; raiz e `www` de cada domínio ficam como estão.
`testedenivel.`, `escape.` e `pesquisa.` por unidade **não estão ligados**.

- Endereço do próprio APP: sempre `location.origin` / `location.host`, nunca
  `crm.cnataquara.com.br` fixo. Sessão, `localStorage`, IndexedDB, service
  worker e inscrição de push são **por origem**: quem passa a usar `app.` entra
  de novo, instala de novo e refaz o push naquele endereço.
- Link público por unidade (clube, pesquisa, teste de nível): fica em
  `*.cnataquara.com.br` com `?u=<unidade>` (`URL_PUBLICA_REDE` para o clube).
- `sw.js`: o clique na notificação abre sempre no próprio endereço do APP
  (o push de `crm-notificacoes-enviar` traz URL absoluta de crm.cnataquara).
- `manifest.webmanifest`: `start_url`, `scope` e ícones são caminhos da raiz,
  valem em qualquer domínio. Não ponha host neles.
- CORS: só `_pesq/comum.ts` (`ORIGENS`) restringe origem; inclui os dois `app.`.
  As demais funções usam `*`.
- Google Agenda não usa OAuth no navegador (POST `text/plain` para o web app do
  Apps Script com token): domínio novo não exige cadastro no Google Cloud.
- Páginas públicas (testedenivel, escape, pesquisa) resolvem a unidade por
  `?u=` válido > `dominio` da config `UNIDADES` que casa com
  `location.hostname` > taquara. Sem `if` por hostname: unidade nova entra na
  config com `dominio`.

## Deploy

Nunca entregue arquivo para upload manual. Sempre via API do GitHub.

1. Extraia o `<script>` com `re.findall`, salve no scratchpad e rode `node --check`
2. `GET` do arquivo para pegar o `sha`
3. `PUT` em `contents` com `sha` + conteúdo em base64
4. Poll em `pages/builds/latest` até `built` (~60 a 90s)
5. Confirme lendo via API com `Accept: application/vnd.github.raw`.
   A URL do Pages pode servir cache.

Em substituição com regex use `re.subn` com lambda, para não quebrar em escapes
de barra invertida. Antes de escrever, garanta a contagem esperada
(`assert s.count(old) == n`).

## Regras

- Busque o arquivo atual antes de editar. Nunca escreva de memória.
- `index.html` é gravado por substituição do arquivo inteiro. Outra sessão pode
  estar editando o mesmo arquivo: releia antes de gravar.
- Confirme com o Pedro antes de qualquer operação destrutiva no banco.
- Não commite segredo: senha, API key, token, connection string ou dado pessoal
  de aluno.
- Padrão visual compartilhado com adm e ponto: ver `assets/PADRAO.md` no repo
  `cnataquara-ponto`. Este repo é a referência de origem dos tokens.

## Mapa de turmas (26/11/2026)

`crm_turmas` ganhou `situacao`, `inicio` e `fim` (`20261126162834_crm_turmas_situacao_inicio_fim`), vindos do CNA Box.
Aparecem **só no modal** de edição (`tFormHTML`), nunca no card (`tCelula`, `tCard`) nem na impressão: no semestre
em formação todas as turmas têm a mesma situação e datas, e no card isso só polui. O `obs` do card fica curto:
`Rema X/Y` (reservas no Box / alunos da turma de referência em 26.2), `+N novas`, `Turma nova`.
Carga 27.1 de Taquara: `sql/20261126160000_turmas_2027_1_box_taquara.sql` (só DML).

## Teste de nível: novo teste e quem aplica (01/12/2026)

Tela Testes de nível tem **"+ Novo teste"** para qualquer pessoa com acesso à tela (`tnNovoTeste`).
Começa pelo WhatsApp: `crm_wa_chave` + `/crm_leads?wa_chave=` na unidade. Lead existente → o teste fica na
ficha dele; lead novo → a ficha nasce em `experimental` só quando o teste é marcado (`tnCriaLead`).
Marcar teste por qualquer caminho move o lead para `experimental` (`tnMoverParaTeste`), exceto quem já está em
`experimental`, `negociacao` ou `fechado`. Arrastar para a coluna continua abrindo o mesmo modal.

No modal: **Quem aplica** (chips) vem de `crm_configs.tn_aplicadores` da unidade (JSON de e-mails de login,
casamento por e-mail; vazio = pedagógico e coordenação). "Qualquer um da grade" = comportamento antigo.
Pessoa escolhida mostra os horários dela na grade ou **Outro horário** (data, hora, duração, modalidade), que
chama `crm_tn_agendar` com `p_origem_tipo:'manual'`: sem validar slot, só futuro e choque com teste da mesma
pessoa (`20261201135609_tn_agendar_horario_livre`). `crm_configs.tn_convidados` entra como convidado em todo
teste da unidade. Edição pela gestão em Grade semanal > "Quem aplica e quem acompanha". Teste:
`qa/novo-teste-nivel.test.mjs`.

**Entrar na coluna Experimental / Teste** (arrasto ou ficha) abre o agendamento em modo obrigatório
(`tnAbrirAgendamento(lead,{obrig:true})`): sem botão "Agora não". Fechar não desfaz a etapa (decisão do
Pedro, 01/12/2026: fica e cobra). A cobrança sai de `loadAlerts`: lead em `experimental` sem nenhum teste
não cancelado vira `TNSEMTESTE` (etiqueta "sem teste marcado" no card, para todos) e item na fila do
responsável. Horário livre tem 30 min por padrão.

**Grade da rede (01/12/2026, `sql/20261201170000_tn_grade_rede_9a20_sab10a14.sql`):** todo mundo de
`tn_aplicadores` tem seg a sex 09h-20h e sáb 10h-14h, blocos de 30 min, `ambas`. O horário vai sendo preso
por pessoa conforme os testes são marcados. Pessoa nova em `tn_aplicadores` (ex.: Matheus, Queimados) precisa
das 6 faixas na grade também.

## Integração CRM → CNA Box (05/11/2026)

Cada contato registrado no B2C (fora notas) entra em `crm_box_fila` pelo trigger
`z_box_enfileirar` (só em unidade com `crm_box_config.ativo`; falha nunca impede
salvar o contato). Modo sugestão: item nasce `pendente`, o consultor aprova no
modal "CNA Box" da aba B2C (`openBox`), e `box-prospect-sync` envia com o login
do Box do consultor dono do lead (`POST /Prospect/Save` do Box, JSON).

- Senha do Box: o próprio consultor grava pelo modal (`crm_box_credencial_salvar`),
  direto no Vault. O front nunca lê de volta; só a Edge Function (service role)
  lê por `crm_box_credencial_ler`.
  Desde 16/11/2026 a gestão (nível total em `leads`) também grava o login de
  cada consultor da unidade pela seção "Login do Box da equipe" do mesmo modal
  (`crm_box_equipe_listar`, `crm_box_credencial_salvar_de`); `definido_por`
  registra quem gravou. Ninguém lê a senha de volta, nem a gestão.
- Campos novos: `crm_leads.data_nascimento`, `sexo` (+`sexo_sugerido`, sugerido
  pelo primeiro nome em `sexoPorNome`), `disponibilidade smallint[]` (ids do Box:
  manhã 1–6, tarde 7–12, noite 13–18, seg→sáb), `box_id`;
  `crm_leads_interacoes.motivo_repique`, `lead_procurou`, `box_enviado_em`.
- Ativo/receptivo: `crm_box_receptivo(interacao_id)` (primeiro contato de origem
  de campanha = receptivo; demais ativo; `lead_procurou` força receptivo).
- Pendências: `crm_box_pendencias` (cobra, não bloqueia: item fica
  `aguardando_dados`). Desde 16/11/2026 nascimento e disponibilidade **não** são
  pendência: faltando, `box-prospect-sync` (v3) manda 01/01/2000 e todos os 18
  horários, grava o que foi provisório em `crm_leads.box_provisorio` e o card do
  lead mostra "Box: falta …" (`boxFaltaLead`, só com `BOXON`, que vem de
  `crm_box_credencial_status.box_ativo`). Dado real preenchido na ficha substitui
  o provisório no Box no próximo atendimento enviado; fora isso, o que o Box já
  tem prevalece.
- Agenda vencida: o Box recusa agendamento no passado. Atendimento cujo próximo
  contato já passou na hora do envio vai sem agenda (ação 6) e a descrição diz
  para quando estava marcado (v5, 16/11/2026).
- Login recusado não é repetido: com `ultimo_erro` começando por `login_`, a função
  pula o consultor até alguém gravar senha nova (o Box passa a pedir CAPTCHA
  depois de erros seguidos). O resultado do envio aparece no topo do modal.
- Prospect que já existe no Box: a ficha atual do Box é lida e reenviada inteira,
  só com o atendimento novo. Nunca apaga dado do Box.
- No JSON do Box, `Receptivo:true` = receptivo (o rádio da tela é invertido).

Spec completa no vault: `10-cna/sistemas/integracao-crm-box.md`.

## CNA Race (02/12/2026)

Aba **CNA Race** (Comercial, módulo `race`, todos os papéis `ver`): desafios mensais de matrícula entre
consultores das unidades. Tela em `openRace` (prefixo `rc*`): pódio por escola (desafio `melhor_por_escola`),
duelo entre escolas (`duelo_escolas`, placar + acumulado diário em SVG) e "cada um contra si mesmo"
(mês atual até hoje × mês anterior até o mesmo dia).

- **Só conta matrícula validada:** `crm_leads.matricula_validada_em/_por`. O check fica na ficha do lead
  fechado (`#fValida`, `rcSyncValida`) e grava por `matricula_validar` (módulo `metas` nível editar:
  Pedro, Isaac, Eliane). O trigger `a01_leads_guarda_validacao` desfaz qualquer escrita nessas colunas
  fora da RPC (`crm_leads` ainda tem `anon_all`).
- **Ranking da rede inteira** é exceção aprovada pelo Pedro em 02/12/2026: `race_painel` devolve só nome
  e total, nunca lead. Consultor = vínculo ativo com `consultor` ou papel `comercial`, casado por nome
  com `crm_leads.responsavel`. Matrícula de responsável fora dessa lista conta só no total da escola.
- **Desempate:** quem chegou primeiro ao número (`chegou_em` = data da última matrícula do total).
- **Pódio**: um degrau por consultor da escola, até 3 (`nCons` em `rcPodio`). Com 2 consultores são 2 degraus
  ocupando a largura toda; entrou o terceiro, volta a ter 3 sozinho. Vale para todas as unidades (Pedro, 11/12/2026).
- Desafios em `crm_race_desafios` (rede, `unidades text[]`, RLS sem policy), cadastrados pelo modal
  "Desafios do mês" (`race_desafio_salvar`, `race_desafio_excluir`, módulo `metas` editar).
- Cores de série por unidade vêm da ordem em que as unidades aparecem nos desafios (`RCCOR`), nunca de `if`.
- SQL: `sql/20261202183028_race_validacao_matricula.sql`, carga `sql/20261202183500_race_modulo_e_desafios_dez2026.sql`.
  Teste: `qa/cna-race.test.mjs`.

## Matrículas do mês e papel Social Media (02/12/2026)

- Botão **Matrículas** na barra da aba B2C (`matbtn`, `openMatriculas`, prefixo `mx*`): modal com leads em
  `fechado` pela `data_fechamento` do mês escolhido, filtro por consultor e por validação, totais, CSV e
  botão "Validar" por linha (`matricula_validar`, módulo `metas` editar). Busca no servidor com
  `etapa=eq.fechado` e intervalo de `data_fechamento`, sem depender de `DATA.leads`.
- **Leitura de lista sempre por `fetchTodos`** (14/12/2026). O PostgREST corta em 1.000 linhas por resposta,
  calado, e um `limit=6000` no path não passa disso. `fetchTodos(path, pagina=1000)` pagina com
  `limit`/`offset` em ordem estável (o `order` do path + `id`) até vir página incompleta; cada página passa pelo
  `api()` (filtro de unidade); `limit=` no path vira teto do total. Usado em `loadTab`, `loadTarefas`, fila de
  repiques (`AGCFG` e tarefas), leads em experimental, `relLoad` (leads, etapas, interações B2C e B2B),
  notas da demanda de turma, `uniRepLoad`, ações comerciais e Matrículas do mês. Leitura por id ou `wa_chave`
  continua no `api()`. Provisório até a Fase B da carteira (RPCs com token no lugar de `.from('crm_leads')`).
  Patch: `qa/patch-fetch-todos.py`. Teste: `qa/paginacao-leads.test.mjs` (2.350 leads, 3 páginas).
- Papel **`social_media`** (`20261202200520_papel_social_media`): entra nos checks de `crm_usuarios` e
  `crm_papel_permissoes`, nasce com as mesmas permissões do comercial e está em `PAPEIS`. Não entra no
  CNA Race nem no rodízio do WhatsApp (que olham papel `comercial` ou `consultor`). Erickson (Taquara)
  foi movido para ele (`sql/20261202200600_erickson_social_media_taquara.sql`).
  Teste: `qa/matriculas-mes.test.mjs`.

## Papel Observador e avisos do teste de nível (03/12/2026)

- Papel **`observador`** ("Observador (só leitura)", `20261203030115_papel_observador`): `ver` em todos os
  módulos, `nenhum` em `fila`. Para quem acompanha o sistema sem função operacional (gestão da rede).
  Não entra em nenhuma lista operacional (avisos de teste, aplicadores, rodízio, Race). Gabriel Moreira e
  Lucas Oliveira saíram de `coordenacao` para ele nas três unidades (`20261203030131_*`).
  Não está em `crm_wa_ve_tudo`: observador não vê as conversas dos outros, porque ve_tudo também libera
  transferir e distribuir.
- `tnAvisados(aplicador, quemMarcou)`: participantes do evento do teste (sino + linha "Equipe") =
  quem aplica + quem marcou + coordenação da unidade. Pedagógico deixou de entrar automaticamente.

## Formatação de texto (04/12/2026)

Dois mecanismos, conforme o destino do texto. Patch: `qa/patch-formatacao-texto.py`. Teste:
`qa/formatacao-texto.test.mjs`.

- **Campo que vai para o banco como HTML** (ficha, demandas, ações, avisos, FAQ, agenda...): editor rico
  (`rtUp`, bloco "Texto rico nos campos longos"). Ganhou tachado e os atalhos do WhatsApp ao digitar
  (`rtAtalho`): `*x*` negrito, `_x_` itálico, `~x~` tachado, `- `/`* `/`1. ` no início da linha abre lista.
  O atalho usa um zero-width (`​`) para o cursor sair do negrito; `grava()` tira antes de salvar.
- **Campo que vira WhatsApp ou texto puro** (`MKIDS`: `watxt`, `wantxt`, `wanted`, `waedtxt`, `wrcorpo`,
  `wanovotxt`, `c_txt`, `c_tpl`, `ata_txt`; templates `ft*`; classe `nort`): barra de marcação (`mkUp`) que
  escreve a marcação do próprio WhatsApp no textarea (`*`, `_`, `~`, ```` ``` ````, `- `, `1. `, `> `).
  Ctrl/Cmd+B, Ctrl/Cmd+I, Ctrl/Cmd+Shift+X. O valor continua texto puro. No compositor e na nota interna a
  barra fica na linha das abas (`.wamodo`). HTML nunca entra nesses campos.
- **Exibição**: `waFmt(textoCru)` escapa e converte a marcação (mensagens, notas, "Ata completa"; aceita
  `**x**` também). `waSemMarca` tira marcadores na prévia da lista. `waNegrito` ficou só por compatibilidade.
- Fora de propósito: `imp_txt` (importação colada) e `rev_dec`/`rev_pend` (uma linha = um item).

## Parcerias: contatos, aniversário, brinde, contrato e portal (09/12/2026)

- **Contatos**: `crm_parceiros_contatos` (vários por parceiro; `nasc_dia`, `nasc_mes`, `nasc_ano` opcional;
  `principal`). `parceiros_salvar` aceita `contatos` (array, o primeiro é o principal; quem não vier é apagado)
  e espelha o principal em `crm_parceiros.contato_nome/contato_funcao/telefone/email`, que a lista, a busca
  e o vínculo do lead continuam usando. RLS sem policy, só RPC com token.
- **Aniversário e brinde**: `parceiros_aniversarios(p_token, p_atras, p_dias)` (só parceiro ativo; 29/02 cai
  em 28/02 no ano não bissexto) e `parceiros_brinde_marcar` (`crm_parceiros_brindes`, um por contato por
  ano). Alerta no Início, nas duas vistas (`#anivHome`, `anivHomeFill`, cache de 5 min em `ANIV`): de 7 dias
  antes a 7 depois, só sem brinde. Lista anual no botão "Aniversários" da tela Parcerias.
- **Contrato**: bucket **privado** `parceiros`, sem policy para anon. Upload e leitura só por URL assinada da
  Edge Function `parceiros-arquivo-assinar` (`verify_jwt` true, token de sessão; RPCs
  `parceiros_arquivo_preparar` e `parceiros_arquivo_caminho` só para service_role). Depois do upload o front
  chama `parceiros_arquivo_registrar`, que confere prefixo `<unidade>/<parceiro>/` e se o objeto existe.
  Remoção é lógica (`removido_em`). Selo "Contrato vencido" / "vence dd/mm" (30 dias) na lista.
- **Portal de benefícios**: campos `portal_*` em `crm_parceiros` (aba Portal do modal). Logo no bucket
  público `parceiros-portal` (PNG/JPG/WEBP, 2 MB), também por URL assinada. Página pública
  `clube/index.html` → `crm.cnataquara.com.br/clube/?u=<slug>`, lê só `portal_parceiros(p_unidade)` (anon):
  parceiro ativo + `portal_publicar` + benefício escrito + dentro da validade, sem contato pessoal.
  A página não mostra endereço nem telefone da unidade.
- SQL: `sql/20261209180808_*` e `sql/20261209180908_*`. Teste: `qa/parcerias-aniversario-portal.test.mjs`.

## Mural em rede (09/12/2026)

- Comunicados e promoções do Mural (`crm_avisos`) podem ser compartilhados entre
  unidades. **Só admin**, e admin em CADA unidade envolvida (checado no servidor
  por `crm_avisos_admin_rede`). Coordenação e demais papéis seguem editando só o
  mural da própria unidade, pelo REST de sempre.
- Cada unidade tem a própria linha; versões compartilhadas têm o mesmo
  `grupo_id` (único por `grupo_id, unidade`). Ajuste pontual = editar só a versão
  de uma unidade. Sobrou uma versão no grupo, o trigger `z_avisos_grupo_limpa`
  zera o `grupo_id`.
- Escrita entre unidades só por RPC com token: `crm_avisos_rede`,
  `crm_avisos_salvar_rede` (salva e aplica nas unidades de `p_unidades`, cria
  cópia onde não existe), `crm_avisos_remover_versao`. Unidade fora de
  `p_unidades` não é tocada.
- No modal, "Aplicar este conteúdo também em" vem com as unidades cuja versão é
  igual; versão ajustada fica de fora até o admin incluir.
- SQL: `sql/20261209180851_crm_avisos_mural_rede.sql`. Patch:
  `qa/patch-mural-rede.py`. Teste: `qa/mural-rede.test.mjs` (7 casos).
- `crm_avisos` continua com `anon_all` (dívida nº 1); nada novo nasceu aberto.

## Claude Duet (11/12/2026)

Conector MCP que dá ao Claude Duet do Pedro leitura do CRM e escrita **só em modo sugestão**.

- **Conexão**: botão **Duet** no cabeçalho (`#duetBtn`, aparece para admin da unidade ou para quem tem
  sugestão pendente). "Conectar Duet" chama `crm_duet_conexao_criar`, que devolve o token **uma vez**; o banco
  guarda só o sha256 (`crm_duet_conexoes`). Gerar de novo revoga o anterior; "Desconectar" revoga
  (`crm_duet_conexao_revogar`). Um link ativo por pessoa. O link vale para todas as unidades em que a pessoa
  tem vínculo ativo.
- **Edge Function `crm-duet-mcp`** (`verify_jwt` false): MCP Streamable HTTP com respostas JSON, sem sessão.
  Ferramentas de leitura (`crm_unidades`, `crm_pendencias`, `crm_buscar_leads`, `crm_lead`, `crm_funil`,
  `crm_demandas`, `crm_agenda`, `crm_sugestoes`) chamam `crm_duet_ler`; as de escrita (`crm_sugerir_contato`,
  `crm_sugerir_reagendamento`, `crm_sugerir_etapa`, `crm_sugerir_demanda`) chamam `crm_duet_sugerir`.
  Essas duas RPCs, `crm_duet_auth` e `crm_duet_ctx` são **só service_role**.
- **Escopo**: toda chamada (menos `crm_unidades`) exige `unidade`; `crm_duet_ctx` confere vínculo ativo e
  nível do módulo (`leads`, `tarefas`, `calendario`; escrita exige editar). `crm_funil` sem `rel_unidade`
  mostra só a própria carteira (regra 9). Demandas: as do usuário; `escopo=todas` só admin. Telefone sai
  mascarado (`crm_duet_mascara`). Toda chamada fica em `crm_duet_chamadas` (ok/erro).
- **Sugestões** (`crm_duet_sugestoes`, RLS sem policy): nascem `pendente`, com `resumo` montado no servidor;
  repetida idêntica não duplica. Texto do Duet entra escapado (`crm_duet_txt`): o CRM exibe nota como HTML.
  Aprovação no modal Duet → `crm_duet_sugestao_decidir`, que aplica no servidor com as regras do front:
  contato registrado define a agenda do lead (sem próximo contato, limpa, igual `afterContato`), contato
  efetivo que não é nota leva novo/contatado a `respondeu` (`avancaEtapa`) e entra no CNA Box pelo trigger;
  etapa grava `crm_leads_etapas` e `data_fechamento`/`motivo_perda` como `moveTo`. Etapas permitidas ao
  Duet: `contato_feito`, `respondeu`, `negociacao` (exige nome do aluno e nível), `perdido` (motivo
  tipificado), `aguardando_271`. **Experimental e fechado só pelo CRM** (agendamento de teste e pós-venda).
  Demanda nasce com `origem = 'duet'` e responsáveis com nome exato da equipe da unidade.
- SQL: `sql/20261211182401_duet_integracao_tabelas.sql`, `sql/20261211182548_duet_integracao_funcoes.sql`.
  Patch: `qa/patch-duet.py`. Teste: `qa/duet.test.mjs` (5 casos).

## Pesquisa de satisfação e Indicações (08/12/2026)

Front das telas sobre o banco montado no Project CNA Sistemas. Formulário público é outro repo
(`cnataquara-pesquisa`, `pesquisa.cnataquara.com.br`); o SQL e as Edge Functions dele estão versionados
aqui também (`sql/20261208*_pesq_*`, `supabase/functions/_pesq` e `pesq-*`). Patch de origem:
`qa/patch-pesquisa.py`. Testes: `qa/pesquisa.test.mjs` e `qa/indicacoes.test.mjs`.

**Tudo por RPC com token** (`mtRpc`, que põe `p_token: sessTok()`). A unidade vem da sessão no servidor:
o front nunca manda `p_unidade`, e nenhuma dessas RPCs está em `RPC_UNIDADE`. As tabelas `pesq_*` têm RLS
**sem policy**: não se lê nada delas pelo PostgREST, só pelas RPCs. Cada RPC checa o módulo com
`crm_exige` (erro `sem_permissao`, `sessao_invalida`, `nao_encontrado`, `titulo_obrigatorio`; mensagens em `psErro`).

| Módulo | Grupo / ordem | Padrão |
|---|---|---|
| `pesquisa` | Gestão, 139 | admin e coordenação total |
| `pesquisa_tel` | Operação, 112 | sem uso desde 14/12/2026 (a tela Telefones saiu); fica no banco |
| `indicacoes` | Comercial, 47 | admin e coordenação total; secretaria e comercial editar |

Os módulos vêm de `crm_modulos` (a tela de Equipe já lista sozinha). Menu por `NAVMOD`/`aplicarPermsNav`.

- **Gestão › Pesquisa** (`openPesquisa`, prefixo `ps*`): `pesq_crm_painel(p_rodada, p_publico, p_nivel,
  p_professor)` a cada mudança de filtro + `pesq_crm_observacoes(p_rodada)`. Blocos: KPIs, notas baixas
  (Criar demanda / Descartar em dois toques), nota por pergunta, por professor (CNA Conecta separado;
  `oculto` = menos de 3 avaliações, sem nota e sem modal), novos cursos, comentários + observações (rolagem
  interna). CSV por `pesq_crm_export`, achatando `pessoa.*` e `aluno.*`; texto que começa com `= + - @` ganha
  apóstrofo para não virar fórmula. Rótulos de tela (`PSTELA`) e de pergunta (`PSPERG`) ficam no JS.
- **Modal "Nova demanda da pesquisa"** (`psDemanda`, `uiModal` + `uiPickHTML`): título, responsáveis, prazo
  e prioridade sugeridos pelo banco, contato mascarado com `waLink`/`WAICO`. `pesq_crm_demanda_criar` grava
  em `crm_demandas` com `origem='pesquisa'` e a descrição em HTML escapado (inclui o número completo para o retorno).
- **Operação › Telefones saiu (14/12/2026, decisão do Pedro).** Cada número novo da pesquisa vira demanda
  da secretaria com o número dentro, e concluir a demanda dá a baixa (migração `20261214172713`, no banco).
  `pesq_crm_telefones` e `pesq_crm_telefone_feito` continuam no banco, sem chamada do front. Patch:
  `qa/patch-remove-telefones.py`; teste prova que o item de menu, o badge e as chamadas sumiram.
- **Comercial › Indicações** (`openIndicacoes`, `pi*`): `pesq_crm_indicacoes` e
  `pesq_crm_desconto_aplicado(p_ids)`. Indicado abre a ficha (`goToAlert('leads', lead_id)`) só para quem vê
  `leads`. "Já era lead" e "indicação repetida" não geram desconto. O desconto nasce no banco
  (`z_pesq_indicacao_desconto_tg`, quando a matrícula do indicado é validada): 10%, a 5ª vale 100%.
- **Badge** `#nbIndicacoes` (descontos a aplicar): `psBadges()`, chamado em
  `loadAlerts`, no máximo a cada 5 minutos. Contador `#nbDemandas` (`renderDemBadge`) segue o mesmo padrão:
  `.nb` só aparece com a classe `on` (corrigido em 14/12/2026, `qa/contador-demandas.test.mjs`).
- **Respostas individuais (14/12/2026):** Gestão › Pesquisa tem abas Painel | Respostas (`PS.aba`,
  `psAbasHTML`). `pesq_crm_respostas(p_rodada)` (módulo `pesquisa` ver) → lista `.rtab` (`psr*`, filtros locais
  de status, público, faixa de NPS e nome; mais recentes primeiro) e modal com a resposta inteira, na ordem de
  `questionarios[publico]` (`por_aluno` por aluno, `por_pessoa` uma vez), resposta com `escala[].rotulo` e
  observação da parte (`obs_p1`, `obs_p2`, `obs_escola`, `obs_portal`, `obs_cursos`). Anônimo: "Anônimo", sem
  estágio, turma ou professor. Nota baixa identificada com `demanda_status = 'pendente'` ganha "Criar demanda",
  que reaproveita `psDemanda` com a nota de `pesq_crm_painel` (contato, prazo e prioridade sugeridos).
  Rótulo de `main` no painel: "Identificação (antes de conferir o aluno)". Patch: `qa/patch-pesquisa-respostas.py`.
- **Tipo de quem indicou (14/12/2026):** `indicados[].indicante_publico` e `indicantes[].publico` (`aluno`,
  `responsavel` ou `null` = "Não informado", `piTipo`) nas duas abas de Indicações e no CSV ("Quem indicou é").
  Lead criado por indicação já nasce com "(aluno)" ou "(responsável)" nas observações (`pesq_srv_indicar`).

Edge Functions da pesquisa (`verify_jwt` off, autenticação própria, CORS só `pesquisa.cnataquara.com.br`):
`pesq-identificar`, `pesq-resposta-salvar`, `pesq-indicacao-criar`, `pesq-base-importar` (ticket de uso único
ou sessão do CRM com `pesquisa` total). Secret `PESQ_SALT` só em `supabase secrets`.

### Versão e Novidades (desde 15/12/2026)

- `CRM_VERSOES` no script principal (bloco "Versao e Novidades"). A primeira
  entrada é a versão atual (`CRM_VERSAO`), formato `AAAA.MM.DD` (sufixo `.2`
  se sair mais de uma no mesmo dia). Aparece no rodapé do menu (`#sver`);
  o clique abre o histórico (`#novov`).
- **Toda mudança significativa** entra no TOPO de `CRM_VERSOES` com
  `aviso:true`, no mesmo commit, com texto para a equipe (sem termo técnico,
  sem travessão). A janela abre sozinha uma vez por navegador
  (`localStorage.crm_novidades_vista`), depois dos alertas de contato.
  Ajuste pequeno: `aviso:false` (só histórico) ou não registra.
- Patch de origem: `qa/patch-versao-novidades.py`; teste:
  `qa/versao-novidades.test.mjs`.

### PWA e consulta sem internet (16/12/2026)

**PWA e consulta sem internet (16/12/2026).** O `sw.js` serve a tela pela rede primeiro. O `api()` guarda cópia das leituras no IndexedDB `crm_offline` (pessoa + unidade, 7 dias, apagada ao sair) e devolve a cópia sem rede. Escrita sem rede falha, sem fila. RPC de leitura nova que deve funcionar offline entra em `OFF_RPC`. Path de leitura que muda (ex.: o `select` do funil) precisa mudar também em `offPreparar`. Patch: `qa/patch-pwa.py`. Teste: `qa/pwa.test.mjs` (`CRM_DIR=$(pwd)`; os outros testes de `qa/` usam `CRM_HTML=$(pwd)/index.html`).

### Notificações push e guia de instalação (17/12/2026)

Decisão do Pedro: **push é o canal principal; WhatsApp é reforço.** Tudo vale para as três unidades.

- **Fila única** `crm_notificacoes`. Quem gera notificação só faz `insert` (tipo, título, corpo,
  `usuario_id` ou `wa_destino`, lead/conversa). O trigger `a00_notif_rotear` decide o caminho pela regra do
  tipo em `crm_notif_regras` (`unidade` null = padrão da rede; linha com unidade sobrescreve):
  `ambos` (push e WhatsApp juntos, ex.: `dani_consultor`), `escalonado` (push; WhatsApp só se não for
  reconhecido em `escala_min`, ex.: `duet_sugestao` 60), `push` (só push) e `whatsapp` (sem usuário no CRM,
  ex.: `dani_secretaria`). Sem push ativo no aparelho da pessoa, o escalonado vai direto para o WhatsApp.
- **Reconhecer** = clicar na notificação ou abrir o lead/conversa no APP (`crm_notif_ler`, chamada em
  `openModal` de leads, `waAbrir` e no clique). Cancela o reforço (`wa_status = 'cancelada'`).
- **Domingo** (horário de Brasília): WhatsApp fica `aguardando` até segunda 08:00; push sai normal.
  **Teto**: 10 WhatsApps por destino por dia (`crm_configs.notif_wa_teto_dia` por unidade); `ambos` é isento.
  Pendências do mesmo destino no mesmo ciclo viram uma mensagem só.
- **Edge Function** `crm-notificacoes-enviar` v3 (`supabase/functions/crm-notificacoes-enviar/`): push
  primeiro (`crm_notif_pegar_push`, `crm_notif_push_resultado`; 404/410 desativa a inscrição), depois
  WhatsApp (`crm_notif_pegar`, `crm_notif_resultado`). Web Push implementado só com WebCrypto (`webpush.ts`).
- **VAPID**: o par mora no Vault (`crm_push_vapid`), gerado pela própria função na primeira execução. A
  privada nunca sai do servidor; o front lê só a pública (`crm_push_vapid_publica`). Trocar o par invalida
  todas as inscrições: não apague o segredo.
- **Aparelho**: `crm_push_inscricoes` (RLS sem policy; `crm_push_inscrever`/`crm_push_remover` com token).
  Em todo acesso a inscrição do aparelho passa para quem está logado (`pushSincronizar`); `sair()` desativa
  a do aparelho antes de limpar a sessão. `sw.js` trata `push` (notificação com som do sistema +
  `postMessage` para a aba, que toca o `bipe`) e `notificationclick` (foca a janela ou abre `?notif=&u=`).
- **Guia** `pwa_notificacoes_2026_12` (`#guiaov`, `guia*`; `crm_usuario_guias`, `crm_guia_*`): abre no acesso
  até a pessoa marcar "Li e fiz" e concluir (6 passos: o que muda, instalar no computador, no celular,
  ativar + teste com `crm_push_teste`, uso sem internet, confirmação). Concluído, reabre só no aparelho com
  permissão ainda não respondida (adiar ali = 7 dias). Gestão (`rel_unidade`) vê quem fez
  (`crm_guia_relatorio`). Reabre pelo botão "Notificações e instalação" na janela de Novidades.
  O passo 1 tem o bloco **"O que já avisa hoje"** (`guiaPassoNotif`), só com tipos que têm gerador: Dani, Duet e
  teste. Tipo novo que ganhar gerador entra nesse bloco e nas Novidades no mesmo commit.
- Tipos previstos sem gerador ainda (fase 2): `wa_mensagem_carteira`, `retorno_vencido`,
  `teste_nivel_lembrete`, `demanda_hoje`, `lead_novo`, `demanda_atualizada`, `social_aprovar`, `mural_novo`,
  `matricula_fechada`, `fila_espera`, `indicacao_nova`, `desconto_aplicar`, `resumo_dia`.
- SQL: `sql/20261217034024_*`, `sql/20261217034157_*`, `sql/20261217034802_*`, `sql/20261217034830_*`.
  Patch: `qa/patch-push.py`. Teste: `qa/push.test.mjs` (`CRM_DIR=$(pwd)`, 10 casos; PushManager e
  Notification simulados porque o headless não tem serviço de push).
- **Guia de notificações obrigatório (18/12/2026).** `guiaCompleto()` = `concluido_em` + push computador e
  celular + `teste_recebido`. Sem fechar enquanto `GUIA.obrig`; saída só por "Sair da conta". Reconfere ao
  trazer a aba para frente e a cada 10 min; offline não abre. Aparelho novo de quem já está completo segue no
  modo "Agora não". Exceção explícita do Pedro à regra "o sistema cobra, não bloqueia".
  `crm_guia_concluir` no banco exige o mesmo (`sql/PENDENTE_guia_obrigatorio.sql`, aplicar depois do front).
  Patch `qa/patch-guia-obrigatorio.py`, teste `qa/guia-obrigatorio.test.mjs`.
