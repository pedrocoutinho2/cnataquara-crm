/* Delegação de conversas no front (14/12/2026). Rede.
   Conversa c1 é da Roberta (u2); quem abre o CRM é o Pedro (u1).
   Cobre o front com e sem a ponte crm_wa_delegacao_acompanho_ponte (delegada saindo também com acompanho=true).
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] node --test qa/delegacao.test.mjs
   Mocka waRpc, waFn e api: nada sai para o banco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;

/* cfg: delegada, ponte, seguidor (u1 em seguidores), admin, papel, assModo */
async function abrir(cfg = {}) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate((cfg) => {
    const agora = new Date().toISOString();
    const segs = cfg.seguidor ? [{ usuario_id: 'u1', nome: 'Pedro' }] : [];
    window.QA = { send: [], conv: [{ id: 'c1', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521999990000',
      wa_id: '5521999990000', wa_chave: '2199990000', nome_perfil: 'Maria', atendente_id: 'u2', atendente_nome: 'Roberta Lima',
      status: 'aberta', nao_lidas: 0, ultima_mensagem_em: agora, ultima_previa: 'oi', lead: null, lead_id: null, seguidores: segs,
      delegada: !!cfg.delegada, acompanho: !!cfg.seguidor || !!(cfg.delegada && cfg.ponte) }] };
    window.waRpc = async function (nome, args) {
      switch (nome) {
        case 'crm_wa_painel': return { eu: { usuario_id: 'u1', nivel: 2, ve_tudo: !!cfg.veTudo }, templates: [], agentes: [],
          contas: [{ id: 'k1', provider: 'evolution', rotulo: 'Principal', numero_e164: '5521900000000', principal: true }] };
        case 'crm_wa_mensagens_listar': return [{ id: 'm1', conversa_id: 'c1', direcao: 'entrada', tipo: 'texto', texto: 'Oi',
          wa_message_id: 'W1', status: 'recebido', wa_timestamp: new Date().toISOString() }];
        case 'crm_wa_conversas_listar': return QA.conv.map(c => Object.assign({}, c));
        default: return [];
      }
    };
    window.waFn = async function (nome, body) { QA.send.push(body); return { ok: true }; };
    window.api = async function () { return []; };
    window.podeEditar = () => true;
    window.waRespCarregar = async function () { };
    USERS = [{ nome: 'Pedro', papel: cfg.papel || 'comercial', admin: !!cfg.admin }];
  }, cfg);
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; tab = 'conversas'; window.sessTok = () => 'tok-qa';
    return openConversas();
  });
  await page.waitForSelector('.wai[data-c="c1"]');
  await page.evaluate(() => waAbrir('c1'));
  await page.waitForSelector('.wamodo');
  if (cfg.assModo) await page.evaluate(m => { WA.assModo = m; WA.html = ''; renderConversas(); }, cfg.assModo);
  return { browser, page };
}
const opcoes = page => page.$$eval('#waass option', os => os.map(o => [o.value, o.textContent, o.selected]));
const textoLista = page => page.textContent('.wai[data-c="c1"]');
async function enviar(page, txt) {
  await page.fill('#watxt', txt);
  await page.press('#watxt', 'Enter');
  await page.waitForFunction(() => QA.send.length === 1 && !WA.enviando);
  return page.evaluate(() => QA.send[0]);
}

for (const ponte of [false, true]) {
  const nome = ponte ? 'com a ponte' : 'sem a ponte';

  test(`delegado ${nome}: responde, escolhe assinatura e vê "delegada"`, async () => {
    const { browser, page } = await abrir({ delegada: true, ponte });
    try {
      assert.equal(await page.locator('#watxt').count(), 1, 'tem compositor de resposta');
      assert.deepEqual(await opcoes(page), [['eu', 'Com meu nome', false], ['consultor', 'Nome do consultor (Roberta)', true]],
        'padrão é o nome do titular; sem "Sem nome"');
      assert.match(await textoLista(page), /delegada/);
      assert.doesNotMatch(await textoLista(page), /acompanhando/, 'sem "acompanhando" duplicado');
      assert.match(await page.textContent('.wahead'), /delegada/);
      assert.equal(await page.locator('#wasairseg').count(), 0, 'sem "Deixar de acompanhar" em conversa só delegada');
      assert.equal((await enviar(page, 'Oi, aqui é da escola')).assinatura, 'consultor');
      assert.deepEqual(page._erros || [], []);
    } finally { await browser.close(); }
  });

  test(`delegado ${nome}: "Com meu nome" vai como eu`, async () => {
    const { browser, page } = await abrir({ delegada: true, ponte });
    try {
      await page.selectOption('#waass', 'eu');
      assert.equal((await enviar(page, 'Oi')).assinatura, 'eu');
    } finally { await browser.close(); }
  });

  test(`delegado ${nome}: modo "nenhum" guardado cai para "eu"`, async () => {
    const { browser, page } = await abrir({ delegada: true, ponte, assModo: 'nenhum' });
    try {
      assert.ok(!(await opcoes(page)).some(o => o[0] === 'nenhum'), 'não admin não vê "Sem nome"');
      assert.equal(await page.inputValue('#waass'), 'eu');
      assert.equal((await enviar(page, 'Oi')).assinatura, 'eu');
    } finally { await browser.close(); }
  });

  test(`delegado que também acompanha ${nome}: um selo de cada e pode sair do acompanhamento`, async () => {
    const { browser, page } = await abrir({ delegada: true, ponte, seguidor: true });
    try {
      const t = await textoLista(page);
      assert.equal((t.match(/acompanhando/g) || []).length, 1);
      assert.match(t, /delegada/);
      assert.equal(await page.locator('#wasairseg').count(), 1);
    } finally { await browser.close(); }
  });
}

test('seguidor comum (sem delegação): continua "acompanhando", responde e não ganha seletor', async () => {
  const { browser, page } = await abrir({ seguidor: true });
  try {
    assert.match(await textoLista(page), /acompanhando/);
    assert.doesNotMatch(await textoLista(page), /delegada/);
    assert.equal(await page.locator('#watxt').count(), 1);
    assert.equal(await page.locator('#waass').count(), 0);
    assert.equal(await page.locator('#wasairseg').count(), 1);
    assert.equal((await enviar(page, 'Oi')).assinatura, 'eu');
  } finally { await browser.close(); }
});

test('consultor sem delegação nem acompanhamento: sem seletor e sem resposta', async () => {
  const { browser, page } = await abrir({});
  try {
    assert.equal(await page.locator('#waass').count(), 0);
    assert.equal(await page.locator('#watxt').count(), 0, 'só nota interna');
    assert.doesNotMatch(await textoLista(page), /delegada|acompanhando/);
  } finally { await browser.close(); }
});

test('admin continua igual: três opções, padrão nome do consultor', async () => {
  const { browser, page } = await abrir({ admin: true, papel: 'admin', veTudo: true });
  try {
    assert.deepEqual(await opcoes(page), [['eu', 'Com meu nome', false], ['consultor', 'Nome do consultor (Roberta)', true], ['nenhum', 'Sem nome', false]]);
    await page.selectOption('#waass', 'nenhum');
    assert.equal((await enviar(page, 'Oi')).assinatura, 'nenhum');
  } finally { await browser.close(); }
});

test('coordenação continua igual: meu nome ou do consultor, sem "Sem nome"', async () => {
  const { browser, page } = await abrir({ papel: 'coordenacao', veTudo: true });
  try {
    assert.deepEqual((await opcoes(page)).map(o => o[0]), ['eu', 'consultor']);
  } finally { await browser.close(); }
});
