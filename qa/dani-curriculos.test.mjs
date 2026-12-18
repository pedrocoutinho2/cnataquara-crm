/* Dani D3 + banco de currículos no front (17/12/2026). Rede.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] node --test qa/dani-curriculos.test.mjs
   Mocka waRpc, waFn e api: nada sai para o banco. Patch: qa/patch-dani-d3-curriculos.py */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;

async function pagina() {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page._erros = [];
  page.on('pageerror', e => { page._erros.push(String(e)); });
  await page.goto(FILE);
  return { browser, page };
}

/* ---------------------------------------------------------------- Conversas */
async function conversas(cfg = {}) {
  const { browser, page } = await pagina();
  await page.evaluate((cfg) => {
    const agora = new Date().toISOString();
    window.QA = { rpc: [], conv: [Object.assign({ id: 'c1', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521999990000',
      wa_id: '5521999990000', wa_chave: '2199990000', nome_perfil: 'Maria Souza', atendente_id: 'u1', atendente_nome: 'Pedro',
      status: 'aberta', nao_lidas: 0, ultima_mensagem_em: agora, ultima_previa: 'oi', lead: null, lead_id: null, seguidores: [] }, cfg.conv || {})] };
    window.waRpc = async function (nome) {
      switch (nome) {
        case 'crm_wa_painel': return { eu: { usuario_id: 'u1', nivel: 2, ve_tudo: true }, templates: [], agentes: [{ usuario_id: 'u1', nome: 'Pedro' }],
          contas: [{ id: 'k1', provider: 'evolution', rotulo: 'Principal', numero_e164: '5521900000000', principal: true }] };
        case 'crm_wa_mensagens_listar': return [
          { id: 'm1', conversa_id: 'c1', direcao: 'entrada', tipo: 'texto', texto: 'Oi, quero fazer inglês', status: 'recebido', wa_timestamp: agora },
          { id: 'm2', conversa_id: 'c1', direcao: 'saida', tipo: 'texto', texto: 'Oi! Aqui é a Dani.', origem: 'dani', status: 'enviado', wa_timestamp: agora },
          { id: 'm3', conversa_id: 'c1', direcao: 'entrada', tipo: 'documento', texto: null, midia_path: 'evo:ABC', midia_nome: 'curriculo.pdf', status: 'recebido', wa_timestamp: agora },
          { id: 'm4', conversa_id: 'c1', direcao: 'saida', tipo: 'texto', texto: 'Mensagem da equipe', autor_id: 'u1', origem: 'humano', status: 'enviado', wa_timestamp: agora }];
        case 'crm_wa_conversas_listar': return QA.conv.map(c => Object.assign({}, c));
        default: return [];
      }
    };
    window.waFn = async function () { return { ok: true }; };
    window.api = async function (path, opt) { QA.rpc.push({ path, body: opt && opt.body ? JSON.parse(opt.body) : null }); return []; };
    window.podeEditar = () => true;
    window.waRespCarregar = async function () { };
    USERS = [{ id: 'u1', nome: 'Pedro', papel: cfg.papel || 'coordenacao', admin: false }];
  }, cfg);
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; tab = 'conversas'; window.sessTok = () => 'tok-qa';
    return openConversas();
  });
  await page.waitForSelector('.wai[data-c="c1"]');
  await page.evaluate(() => waAbrir('c1'));
  await page.waitForSelector('.wamodo');
  return { browser, page };
}

test('mensagem da Dani: rótulo "Dani" e balão pastel; humano segue com o nome do autor', async () => {
  const { browser, page } = await conversas();
  try {
    assert.equal(await page.locator('.wam.sai.dani[data-m="m2"]').count(), 1, 'balão com classe dani');
    assert.equal((await page.textContent('.wam[data-m="m2"] .aut')).trim(), 'Dani');
    assert.equal(await page.locator('.wam.dani[data-m="m4"]').count(), 0, 'mensagem humana sem classe dani');
    assert.match(await page.textContent('.wam[data-m="m4"] .aut'), /Pedro/);
    const bg = await page.$eval('.wam[data-m="m2"]', el => getComputedStyle(el).backgroundColor);
    const pastel = await page.evaluate(() => { const d = document.createElement('div'); d.style.background = 'var(--pastelBlue)'; document.body.appendChild(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; });
    assert.equal(bg, pastel, 'cor pastel do token');
    assert.deepEqual(page._erros, []);
  } finally { await browser.close(); }
});

test('Dani ativa: selo na lista e no cabeçalho, aviso no compositor, envio não bloqueado', async () => {
  const { browser, page } = await conversas({ conv: { dani_status: 'ativa' } });
  try {
    assert.match(await page.textContent('.wai[data-c="c1"]'), /Dani atendendo/);
    assert.match(await page.textContent('.wahead'), /Dani atendendo/);
    assert.match(await page.textContent('#wadaniav'), /A Dani está fazendo o pré-atendimento\. Se você responder, ela sai da conversa\./);
    assert.equal(await page.locator('#watxt').count(), 1, 'compositor continua');
    assert.equal(await page.locator('#wasend').isDisabled(), false, 'enviar não fica travado');
  } finally { await browser.close(); }
});

test('selos de dani_status: transferida, coordenação, currículo, encerrada, sem Dani', async () => {
  const { browser, page } = await conversas({ conv: { dani_status: 'transferida_completa', dani_destino: 'consultor' } });
  try {
    assert.match(await page.textContent('.wai[data-c="c1"]'), /Pré-atendido pela Dani/);
    assert.equal(await page.locator('#wadaniav').count(), 0, 'sem aviso fora do pré-atendimento');
    const r = await page.evaluate(() => [
      waDaniSelos({ dani_status: 'transferida_secretaria', dani_destino: 'secretaria' }),
      waDaniSelos({ dani_status: 'transferida_coordenacao', dani_destino: 'coordenacao', dani_motivo_fim: 'coordenacao' }),
      waDaniSelos({ dani_status: 'transferida_coordenacao', dani_destino: 'coordenacao', dani_motivo_fim: 'curriculo' }),
      waDaniSelos({ dani_status: 'encerrada', dani_motivo_fim: 'curriculo_sem_arquivo' }),
      waDaniSelos({ dani_status: null }),
      waDaniSelos({ dani_status: 'encerrada_humano' })]);
    assert.match(r[0], /Pré-atendido pela Dani/);
    assert.match(r[1], />Para a coordenação</);
    assert.match(r[2], />Currículo</);
    assert.doesNotMatch(r[2], /Para a coordenação/);
    assert.match(r[3], />Dani encerrou</);
    assert.equal(r[4], '');
    assert.equal(r[5], '', 'humano assumiu: sem selo');
  } finally { await browser.close(); }
});

test('salvar currículo pela conversa: só admin e coordenação, setor obrigatório, chama crm_curriculo_salvar', async () => {
  const sem = await conversas({ papel: 'comercial' });
  try {
    assert.equal(await sem.page.locator('[data-mcv]').count(), 0, 'comercial não vê a ação');
  } finally { await sem.browser.close(); }

  const { browser, page } = await conversas({ papel: 'coordenacao' });
  try {
    assert.equal(await page.locator('[data-mcv]').count(), 1, 'só no documento recebido');
    assert.equal(await page.locator('.wam[data-m="m3"] [data-mcv]').count(), 1);
    await page.evaluate(() => cvSalvarDaMsg('m3'));
    await page.waitForSelector('#gov.open #cvsSetor');
    assert.equal(await page.inputValue('#cvsNome'), 'Maria Souza', 'nome pré-preenchido com o contato');
    await page.click('#cvsOk');
    assert.equal(await page.evaluate(() => QA.rpc.filter(x => /crm_curriculo_salvar/.test(x.path)).length), 0, 'sem setor não salva');
    assert.equal(await page.locator('#cvsSetor.need').count(), 1);
    await page.selectOption('#cvsSetor', 'professor');
    await page.fill('#cvsCargo', 'Professora de inglês');
    await page.click('#cvsOk');
    await page.waitForFunction(() => !document.getElementById('gov').classList.contains('open'));
    const c = await page.evaluate(() => QA.rpc.find(x => /crm_curriculo_salvar/.test(x.path)).body);
    assert.deepEqual(c, { p_token: 'tok-qa', p_mensagem_id: 'm3', p_setor: 'professor', p_nome: 'Maria Souza', p_cargo: 'Professora de inglês', p_observacao: null });
    assert.deepEqual(page._erros, []);
  } finally { await browser.close(); }
});

/* ---------------------------------------------------------------- Ficha do lead */
const LEAD = {
  id: 'l1', nome: 'Ana Lima', whatsapp: '(21) 99999-0000', etapa: 'novo', responsavel: 'Pedro', curso: 'Inglês',
  nome_aluno: 'Bia Lima', idade: 10, para_quem: 'filho', escola: 'Colégio X', contato_idioma: 'Só na escola', curso_anterior: 'Nunca fez',
  data_entrada: '2026-12-17', created_at: '2026-12-17T17:00:00Z',
};
async function ficha(lead) {
  const { browser, page } = await pagina();
  await page.evaluate((lead) => {
    window.QA = { rpc: [] };
    window.api = async function (path, opt) {
      QA.rpc.push({ path, method: opt && opt.method, body: opt && opt.body ? JSON.parse(opt.body) : null });
      if (opt && (opt.method === 'PATCH' || opt.method === 'POST') && /^\/crm_leads/.test(path)) return [Object.assign({}, lead, JSON.parse(opt.body))];
      return [];
    };
    USERS = [{ id: 'u1', nome: 'Pedro', papel: 'admin', admin: true }];
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; tab = 'leads'; window.sessTok = () => 'tok-qa';
    DATA.leads = [lead];
    openModal('l1');
  }, lead);
  await page.waitForSelector('#ov.open #form');
  return { browser, page };
}

test('ficha: bloco da Dani com resumo e "Qualificação incompleta"; sem Dani, sem bloco', async () => {
  let { browser, page } = await ficha(Object.assign({}, LEAD, { dani_atendido_em: '2026-12-17T17:32:00Z',
    dani_resumo: 'Mãe procurando inglês para a filha de 10 anos.', dani_qualificacao_completa: false }));
  try {
    const t = await page.textContent('#fDani');
    assert.match(t, /Pré-atendido pela Dani · 17\/12\/2026 14:32/);
    assert.match(t, /Mãe procurando inglês/);
    assert.match(t, /Qualificação incompleta/);
    assert.equal(await page.evaluate(() => document.querySelector('#form').firstElementChild.id), 'fDani', 'bloco no topo');
  } finally { await browser.close(); }

  ({ browser, page } = await ficha(Object.assign({}, LEAD, { dani_atendido_em: '2026-12-17T17:32:00Z', dani_resumo: null, dani_qualificacao_completa: true })));
  try {
    const t = await page.textContent('#fDani');
    assert.match(t, /A Dani não deixou resumo/);
    assert.doesNotMatch(t, /Qualificação incompleta/);
  } finally { await browser.close(); }

  ({ browser, page } = await ficha(Object.assign({}, LEAD)));
  try {
    assert.equal(await page.locator('#fDani').count(), 0);
    assert.deepEqual(page._erros, []);
  } finally { await browser.close(); }
});

test('ficha: os 4 campos da qualificação carregam e são editáveis', async () => {
  const { browser, page } = await ficha(Object.assign({}, LEAD));
  try {
    assert.equal(await page.inputValue('#form [data-k=para_quem]'), 'filho');
    assert.deepEqual(await page.$$eval('#form [data-k=para_quem] option', os => os.map(o => [o.value, o.textContent])),
      [['', '—'], ['proprio', 'Próprio aluno'], ['filho', 'Filho(a)'], ['outro', 'Outra pessoa']]);
    assert.equal(await page.inputValue('#form [data-k=escola]'), 'Colégio X');
    assert.equal(await page.inputValue('#form [data-k=contato_idioma]'), 'Só na escola');
    assert.equal(await page.inputValue('#form [data-k=curso_anterior]'), 'Nunca fez');
    const ordem = await page.$$eval('#form [data-k]', els => els.map(e => e.getAttribute('data-k')));
    assert.ok(Math.abs(ordem.indexOf('para_quem') - ordem.indexOf('nome_aluno')) === 1, 'para_quem ao lado de nome_aluno');
  } finally { await browser.close(); }
});

test('ficha: irmãos (adicionar, editar, remover) e gravação como lista jsonb', async () => {
  const { browser, page } = await ficha(Object.assign({}, LEAD, { alunos_adicionais: [{ nome: 'Caio Lima', idade: 7, escola: 'Colégio X' }] }));
  try {
    assert.match(await page.textContent('#alLista'), /Caio Lima/);
    assert.match(await page.textContent('#alLista'), /7 anos · Colégio X/);
    // adicionar
    await page.click('#alAdd');
    await page.waitForSelector('#gov.open #al_nome');
    await page.click('#alOk');
    assert.equal(await page.locator('#al_nome.need').count(), 1, 'nome obrigatório');
    await page.fill('#al_nome', 'Duda Lima');
    await page.fill('#al_idade', '5');
    await page.fill('#al_contato_idioma', 'Desenho em inglês');
    await page.click('#alOk');
    await page.waitForFunction(() => !document.getElementById('gov').classList.contains('open'));
    assert.equal(await page.locator('#alLista .alitem').count(), 2);
    // editar
    await page.click('[data-aled="0"]');
    await page.waitForSelector('#gov.open #al_nome');
    assert.equal(await page.inputValue('#al_nome'), 'Caio Lima');
    await page.fill('#al_curso_anterior', 'Fisk, até 2025');
    await page.click('#alOk');
    await page.waitForFunction(() => !document.getElementById('gov').classList.contains('open'));
    assert.match(await page.textContent('#alLista [data-al="0"]'), /Curso anterior: Fisk, até 2025/);
    // remover em dois toques
    await page.click('[data-alrm="1"]');
    assert.equal(await page.locator('#alLista .alitem').count(), 2, 'primeiro toque só arma');
    await page.click('[data-alrm="1"]');
    assert.equal(await page.locator('#alLista .alitem').count(), 1);
    // salvar manda lista de verdade (não texto)
    await page.click('#save');
    await page.waitForFunction(() => QA.rpc.some(x => x.method === 'PATCH' && /^\/crm_leads/.test(x.path)), null, { timeout: 8000 });
    const b = await page.evaluate(() => QA.rpc.find(x => x.method === 'PATCH' && /^\/crm_leads/.test(x.path)).body);
    assert.deepEqual(b.alunos_adicionais, [{ nome: 'Caio Lima', idade: 7, escola: 'Colégio X', curso_anterior: 'Fisk, até 2025' }]);
    assert.equal(b.para_quem, 'filho');
    assert.equal(b.escola, 'Colégio X');
    assert.deepEqual(page._erros, []);
  } finally { await browser.close(); }
});

test('ficha: lista de irmãos vazia vira null ao salvar; texto de lista vazia aparece', async () => {
  const { browser, page } = await ficha(Object.assign({}, LEAD));
  try {
    assert.match(await page.textContent('#alLista'), /Só um aluno nesta ficha/);
    assert.equal(await page.evaluate(() => alLer('')), null);
    assert.equal(await page.evaluate(() => alLer('[]')), null);
    assert.deepEqual(await page.evaluate(() => alLer('[{"nome":"X"}]')), [{ nome: 'X' }]);
  } finally { await browser.close(); }
});

test('card do funil: selo "Dani" e "+N alunos" só no B2C', async () => {
  const { browser, page } = await pagina();
  try {
    const r = await page.evaluate(() => {
      tab = 'leads';
      const a = daniCardTags({ dani_atendido_em: '2026-12-17T10:00:00Z', alunos_adicionais: [{ nome: 'a' }, { nome: 'b' }] });
      const b = daniCardTags({ alunos_adicionais: [{ nome: 'a' }] });
      const c = daniCardTags({});
      tab = 'escolas';
      const d = daniCardTags({ dani_atendido_em: 'x' });
      return [a, b, c, d];
    });
    assert.match(r[0], />Dani</);
    assert.match(r[0], /\+2 alunos/);
    assert.match(r[1], /\+1 aluno</);
    assert.doesNotMatch(r[1], /Dani/);
    assert.equal(r[2], '');
    assert.equal(r[3], '');
  } finally { await browser.close(); }
});

/* ---------------------------------------------------------------- Tela Currículos */
const ITENS = [
  { id: 'k1', setor: 'professor', status: 'novo', nome: 'Carla Dias', telefone: '+5521988887777', cargo: 'Professora de inglês', resumo: 'Formada em Letras.',
    observacao: null, origem: 'dani', responsavel_id: 'u2', responsavel_nome: 'Marianna', conversa_id: 'c9', mensagem_id: 'm9', tem_arquivo: true,
    arquivo_nome: 'cv.pdf', arquivo_mime: 'application/pdf', created_at: '2026-12-17T15:10:00Z', updated_at: '2026-12-17T15:10:00Z' },
  { id: 'k2', setor: 'secretaria', status: 'banco', nome: 'João Melo', telefone: '+5521977776666', cargo: null, resumo: null,
    observacao: 'Ligar em janeiro', origem: 'manual', responsavel_id: null, responsavel_nome: null, conversa_id: null, mensagem_id: 'm8', tem_arquivo: true,
    arquivo_nome: 'joao.jpg', arquivo_mime: 'image/jpeg', created_at: '2026-12-16T12:00:00Z', updated_at: '2026-12-16T12:00:00Z' },
];
async function curriculos(modo, papel = 'coordenacao') {
  const { browser, page } = await pagina();
  await page.evaluate(({ modo, itens, papel }) => {
    window.QA = { rpc: [] };
    window.api = async function (path, opt) {
      const body = opt && opt.body ? JSON.parse(opt.body) : null;
      QA.rpc.push({ path, body });
      if (/crm_curriculos_listar/.test(path)) {
        if (modo === 'erro') throw new Error('{"code":"P0001","message":"sem_permissao"}');
        return modo === 'vazio' ? [] : itens.filter(k => !body.p_setor || k.setor === body.p_setor);
      }
      if (/crm_curriculo_atualizar/.test(path)) return Object.assign({}, itens[0], body.p_dados);
      return [];
    };
    USERS = [{ id: 'u1', nome: 'Pedro', papel, admin: false }, { id: 'u2', nome: 'Marianna', papel: 'coordenacao' },
      { id: 'u3', nome: 'Jessica Cunha', papel: 'admin' }, { id: 'u4', nome: 'Patrick', papel: 'comercial' }];
    PAPELPERM = { coordenacao: { conversas: 'total' }, admin: { conversas: 'total' } };
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; window.sessTok = () => 'tok-qa';
    setTab('curriculos');
  }, { modo, itens: ITENS, papel });
  return { browser, page };
}

test('menu: Currículos só para admin e coordenação', async () => {
  const { browser, page } = await pagina();
  try {
    const r = await page.evaluate(() => {
      const t = p => { USERS = [{ id: 'u1', nome: 'Pedro', papel: p.papel, admin: !!p.admin }]; currentUser = 'Pedro'; return tabLiberada('curriculos'); };
      return [t({ papel: 'coordenacao' }), t({ papel: 'admin' }), t({ papel: 'comercial', admin: true }), t({ papel: 'comercial' }), t({ papel: 'secretaria' })];
    });
    assert.deepEqual(r, [true, true, true, false, false]);
    assert.equal(await page.locator('#snav a[data-t="curriculos"]').count(), 1);
  } finally { await browser.close(); }
});

test('Currículos: lista vazia', async () => {
  const { browser, page } = await curriculos('vazio');
  try {
    await page.waitForSelector('#cvLista .rempty');
    assert.match(await page.textContent('#cvLista'), /Nenhum currículo ainda/);
    assert.match(await page.textContent('#ptitle'), /Banco de currículos/);
    assert.deepEqual(page._erros, []);
  } finally { await browser.close(); }
});

test('Currículos: erro sem_permissao vira aviso', async () => {
  const { browser, page } = await curriculos('erro', 'admin');
  try {
    await page.waitForSelector('#cvLista .mtban');
    assert.match(await page.textContent('#cvLista'), /Só admin e coordenação da unidade veem o banco de currículos\./);
  } finally { await browser.close(); }
});

test('Currículos: lista com itens, filtro por setor, detalhe e salvar', async () => {
  const { browser, page } = await curriculos('itens');
  try {
    await page.waitForSelector('#cvLista tr[data-cv]');
    assert.equal(await page.locator('#cvLista tr[data-cv]').count(), 2);
    const l1 = await page.textContent('#cvLista tr[data-cv="k1"]');
    for (const t of ['Carla Dias', 'Professor', 'Professora de inglês', 'Novo', 'Marianna', '17/12/2026', 'Dani']) assert.ok(l1.includes(t), t);
    const l2 = await page.textContent('#cvLista tr[data-cv="k2"]');
    for (const t of ['João Melo', 'Secretaria', 'Guardado para depois', 'Manual']) assert.ok(l2.includes(t), t);
    assert.ok(await page.$$eval('#cvLista td', tds => tds.every(td => td.dataset.l)), 'toda célula com data-l');
    assert.equal(await page.locator('#cvMais').count(), 0, 'menos de 100: sem "Carregar mais"');
    // filtro por setor
    await page.click('[data-cvset="professor"]');
    await page.waitForFunction(() => document.querySelectorAll('#cvLista tr[data-cv]').length === 1);
    assert.equal(await page.evaluate(() => QA.rpc.filter(x => /listar/.test(x.path)).at(-1).body.p_setor), 'professor');
    // detalhe
    await page.click('#cvLista tr[data-cv="k1"] td');
    await page.waitForSelector('#gov.open #cvSalvar');
    assert.equal(await page.inputValue('#cvNome'), 'Carla Dias');
    assert.equal(await page.inputValue('#cvSetor'), 'professor');
    assert.equal(await page.inputValue('#cvResp'), 'u2');
    assert.deepEqual(await page.$$eval('#cvResp option', os => os.map(o => o.textContent)), ['— ninguém —', 'Jessica Cunha', 'Marianna', 'Pedro'],
      'responsável: só admin e coordenação');
    assert.match(await page.textContent('#gmbody'), /Formada em Letras/);
    assert.equal(await page.locator('#cvVer').count(), 1);
    assert.equal(await page.locator('#cvConv').count(), 1);
    await page.selectOption('#cvSt', 'entrevista');
    await page.selectOption('#cvResp', 'u3');
    await page.fill('#cvObs', 'Entrevista sexta 10h');
    await page.click('#cvSalvar');
    await page.waitForFunction(() => !document.getElementById('gov').classList.contains('open'));
    const b = await page.evaluate(() => QA.rpc.find(x => /crm_curriculo_atualizar/.test(x.path)).body);
    assert.deepEqual(b, { p_token: 'tok-qa', p_id: 'k1', p_dados: { setor: 'professor', status: 'entrevista', nome: 'Carla Dias',
      cargo: 'Professora de inglês', observacao: 'Entrevista sexta 10h', responsavel_id: 'u3' } });
    const l = await page.textContent('#cvLista tr[data-cv="k1"]');
    assert.ok(l.includes('Entrevista') && l.includes('Jessica Cunha'), 'linha atualizada');
    assert.deepEqual(page._erros, []);
  } finally { await browser.close(); }
});

test('Currículos: "Ver currículo" pede a URL assinada ao wa-media com curriculo_id', async () => {
  const { browser, page } = await curriculos('itens');
  try {
    await page.waitForSelector('#cvLista tr[data-cv]');
    await page.evaluate(() => {
      window.QA.fn = [];
      window.waFn = async (nome, body) => { QA.fn.push([nome, body]); const e = new Error('Só admin e coordenação veem o banco de currículos.'); e.codigo = 'sem_permissao'; throw e; };
      window.open = () => ({ close() { QA.fechou = true; }, location: {} });
    });
    await page.evaluate(() => cvVerArquivo('k1', null));
    assert.deepEqual(await page.evaluate(() => QA.fn), [['wa-media', { curriculo_id: 'k1' }]]);
    assert.equal(await page.evaluate(() => QA.fechou), true, 'aba aberta é fechada no erro');
  } finally { await browser.close(); }
});
