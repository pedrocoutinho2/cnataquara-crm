/* Nova conversa pela tela de Conversas + ficha do lead no funil (25/11/2026).
   07/12/2026: a conversa abre SEM mensagem (wa-send v11, acao 'abrir'), gestão escolhe o consultor;
   compositor: campo limpa mesmo com redesenho no meio do envio, responder citando e editar.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] node --test qa/nova-conversa.test.mjs
   Mocka waRpc, waFn e api: nada sai para o banco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;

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
    window.QA = { rpc: [], send: [], api: [], msgs: { c1: [
      { id: 'm1', conversa_id: 'c1', direcao: 'entrada', tipo: 'texto', texto: 'Quero saber o preço', wa_message_id: 'W1', status: 'recebido', wa_timestamp: agora },
      { id: 'm2', conversa_id: 'c1', direcao: 'saida', tipo: 'texto', texto: '*Pedro*: Oi Maria', wa_message_id: 'W2', status: 'enviado', autor_id: 'u1', wa_timestamp: agora }] }, conv: [{ id: 'c1', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521999990000',
      wa_id: '5521999990000', wa_chave: '2199990000', nome_perfil: 'Maria', atendente_id: 'u1', atendente_nome: 'Pedro', status: 'aberta',
      nao_lidas: 0, ultima_mensagem_em: agora, ultima_previa: 'oi', lead: null, lead_id: null, seguidores: [] }] };
    const contas = [{ id: 'k1', provider: 'evolution', rotulo: 'Principal', numero_e164: '5521900000000', principal: true }];
    if (cfg.duasContas) contas.push({ id: 'k2', provider: 'evolution', rotulo: 'Patrick', numero_e164: '5521900000001' });
    window.waRpc = async function (nome, args) {
      QA.rpc.push([nome, args]);
      switch (nome) {
        case 'crm_wa_painel': return { eu: { usuario_id: 'u1', nivel: 2, ve_tudo: !!cfg.gestao }, contas, templates: [],
          agentes: cfg.gestao ? [{ usuario_id: 'u1', nome: 'Pedro' }, { usuario_id: 'u2', nome: 'Roberta Lima' }] : [] };
        case 'crm_wa_mensagens_listar': return (QA.msgs[args.p_conversa_id] || []).map(m => Object.assign({}, m));
        case 'crm_wa_conversas_listar': return QA.conv.map(c => Object.assign({}, c));
        case 'crm_wa_conversa_vincular_lead': { const c = QA.conv.find(x => x.id === args.p_conversa_id); c.lead_id = args.p_lead_id; c.lead = { nome: 'x', etapa: 'contato_feito' }; return null; }
        default: return [];
      }
    };
    window.waFn = async function (nome, body) {
      QA.send.push(body);
      if (QA.atraso) { const a = QA.atraso; QA.atraso = 0; await a(); }
      if (body.conversa_id || body.mensagem_id) return { ok: true };
      const id = 'c' + (QA.conv.length + 1);
      QA.conv.push({ id, conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+' + body.numero, wa_id: body.numero,
        wa_chave: body.numero.slice(2, 4) + body.numero.slice(-8), atendente_id: 'u1', atendente_nome: 'Pedro', status: 'aberta',
        nao_lidas: 0, ultima_mensagem_em: new Date().toISOString(), ultima_previa: body.texto,
        atendente_id: body.atendente_id, lead: null, lead_id: null, seguidores: [] });
      return { ok: true, conversa_id: id, existente: false, atendente_id: body.atendente_id };
    };
    window.api = async function (path, opt) {
      QA.api.push([path, opt && opt.method, opt && opt.body ? JSON.parse(opt.body) : null]);
      if (path === '/rpc/crm_wa_chave') { const d = JSON.parse(opt.body).p_num.replace(/\D/g, '').replace(/^55/, ''); return d.slice(0, 2) + d.slice(-8); }
      if (path.startsWith('/crm_leads?wa_chave')) return cfg.leadExistente ? [{ id: 'L9', nome: 'Ana Antiga', responsavel: 'Roberta' }] : [];
      if (path === '/crm_leads' && opt.method === 'POST') return [{ id: 'Lnovo' }];
      return [];
    };
    window.podeEditar = () => true;
    window.waRespCarregar = async function () { };
  }, cfg);
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; tab = 'conversas'; window.sessTok = () => 'tok-qa';
    return openConversas();
  });
  await page.waitForSelector('#wanova');
  return { browser, page };
}

async function preencher(page, num, nome) {
  await page.click('#wanova');
  await page.fill('#wanovonum', num);
  await page.locator('#wanovonum').blur();
  await page.waitForTimeout(150);
  if (nome) await page.fill('#wanovonome', nome);
}

test('número novo: abre a conversa sem mensagem e cria a ficha como contatado', async () => {
  const { browser, page } = await abrir();
  try {
    await preencher(page, '21 98888-7777', 'Ana  Souza');
    assert.equal(await page.locator('#wanovotxt').count(), 0, 'modal sem campo de mensagem');
    assert.equal(await page.locator('#wanovoag').count(), 0, 'consultor não escolhe dono');
    assert.match(await page.textContent('#wanovoaviso'), /lead é criado/);
    await page.click('#wanovook');
    await page.waitForFunction(() => QA.rpc.some(r => r[0] === 'crm_wa_conversa_vincular_lead'));
    const q = await page.evaluate(() => QA);
    assert.deepEqual(q.send[0], { acao: 'abrir', numero: '5521988887777', atendente_id: 'u1' });
    const post = q.api.find(a => a[0] === '/crm_leads' && a[1] === 'POST');
    assert.ok(post, 'POST do lead');
    assert.equal(post[2].nome, 'Ana Souza');
    assert.equal(post[2].nome_auto, false);
    assert.equal(post[2].etapa, 'contato_feito');
    assert.equal(post[2].responsavel, 'Pedro');
    assert.equal(post[2].proximo_atendimento_hora, '10:00');
    assert.equal(post[2].whatsapp, '(21) 98888-7777');
    assert.equal(post[2].proximo_canal, 'whatsapp');
    assert.deepEqual(q.rpc.find(r => r[0] === 'crm_wa_conversa_vincular_lead')[1], { p_conversa_id: 'c2', p_lead_id: 'Lnovo' });
    await page.waitForFunction(() => WA.sel === 'c2' && document.getElementById('watxt'));
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('gestão abre a conversa no nome de outro consultor', async () => {
  const { browser, page } = await abrir({ gestao: true });
  try {
    await preencher(page, '21955554444', '');
    assert.equal(await page.inputValue('#wanovoag'), 'u1', 'sugere quem está abrindo');
    await page.selectOption('#wanovoag', 'u2');
    await page.click('#wanovook');
    await page.waitForFunction(() => QA.api.some(a => a[0] === '/crm_leads' && a[1] === 'POST'));
    const q = await page.evaluate(() => QA);
    assert.equal(q.send[0].atendente_id, 'u2');
    assert.equal(q.api.find(a => a[0] === '/crm_leads' && a[1] === 'POST')[2].responsavel, 'Roberta Lima');
  } finally { await browser.close(); }
});

test('gestão: lead existente sugere o responsável dele', async () => {
  const { browser, page } = await abrir({ gestao: true, leadExistente: true });
  try {
    await page.evaluate(() => { WA.agentes.push({ usuario_id: 'u3', nome: 'Roberta' }); });
    await preencher(page, '21977776666', '');
    assert.match(await page.textContent('#wanovoaviso'), /Já é lead: Ana Antiga/);
    assert.equal(await page.inputValue('#wanovoag'), 'u3');
  } finally { await browser.close(); }
});

test('sem nome: lead nasce com nome automático', async () => {
  const { browser, page } = await abrir();
  try {
    await preencher(page, '2133334444', '');
    await page.click('#wanovook');
    await page.waitForFunction(() => QA.api.some(a => a[0] === '/crm_leads' && a[1] === 'POST'));
    const post = await page.evaluate(() => QA.api.find(a => a[0] === '/crm_leads' && a[1] === 'POST')[2]);
    assert.equal(post.nome, 'WhatsApp (21) 3333-4444');
    assert.equal(post.nome_auto, true);
  } finally { await browser.close(); }
});

test('número que já é lead: não cria outro, liga à ficha existente', async () => {
  const { browser, page } = await abrir({ leadExistente: true });
  try {
    await preencher(page, '21977776666', '');
    assert.match(await page.textContent('#wanovoaviso'), /Já é lead: Ana Antiga/);
    await page.click('#wanovook');
    await page.waitForFunction(() => QA.rpc.some(r => r[0] === 'crm_wa_conversa_vincular_lead'));
    const q = await page.evaluate(() => QA);
    assert.ok(!q.api.some(a => a[0] === '/crm_leads' && a[1] === 'POST'), 'não pode criar lead duplicado');
    assert.equal(q.rpc.find(r => r[0] === 'crm_wa_conversa_vincular_lead')[1].p_lead_id, 'L9');
  } finally { await browser.close(); }
});

test('número que já tem conversa: oferece abrir, sem chamar o servidor', async () => {
  const { browser, page } = await abrir();
  try {
    await preencher(page, '(21) 99999-0000', '');
    assert.match(await page.textContent('#wanovoaviso'), /Já existe conversa/);
    await page.click('#wanovoabre');
    assert.equal(await page.evaluate(() => WA.sel), 'c1');
    assert.equal(await page.evaluate(() => QA.send.length), 0);
  } finally { await browser.close(); }
});

test('unidade com dois números: sai sempre pelo principal, sem escolha', async () => {
  const { browser, page } = await abrir({ duasContas: true });
  try {
    await preencher(page, '21966665555', '');
    assert.equal(await page.locator('#wanovoconta').count(), 0, 'sem seletor de número');
    assert.match(await page.locator('#wanovonum').locator('xpath=ancestor::*[contains(@class,"mbody")][1]').textContent(), /Sai pelo número principal: Principal/);
    await page.click('#wanovook');
    await page.waitForFunction(() => QA.send.length === 1);
    assert.equal(await page.evaluate(() => QA.send[0].conta_id), undefined);
  } finally { await browser.close(); }
});

test('número inválido não abre', async () => {
  const { browser, page } = await abrir();
  try {
    await preencher(page, '12345', '');
    assert.match(await page.textContent('#wanovoaviso'), /inválido/);
    await page.click('#wanovook');
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => QA.send.length), 0);
  } finally { await browser.close(); }
});

async function abrirConversa(page) {
  await page.evaluate(() => waAbrir('c1'));
  await page.waitForSelector('#watxt');
  await page.waitForSelector('[data-mresp="m1"]', { state: 'attached' });
}

test('compositor: campo fica vazio mesmo com o polling redesenhando durante o envio', async () => {
  const { browser, page } = await abrir();
  try {
    await abrirConversa(page);
    await page.evaluate(() => {
      QA.atraso = async () => { await new Promise(r => setTimeout(r, 200)); WA.html = ''; renderConversas(); };
    });
    await page.fill('#watxt', 'Oi, tudo bem?');
    await page.press('#watxt', 'Enter');
    await page.waitForFunction(() => QA.send.length === 1 && !WA.enviando);
    assert.equal(await page.inputValue('#watxt'), '');
    assert.equal(await page.evaluate(() => QA.send[0].texto), 'Oi, tudo bem?');
  } finally { await browser.close(); }
});

test('compositor: falha no envio devolve o texto ao campo', async () => {
  const { browser, page } = await abrir();
  try {
    await abrirConversa(page);
    await page.evaluate(() => { QA.atraso = async () => { throw Object.assign(new Error('x'), { codigo: 'falha_no_envio' }); }; });
    await page.fill('#watxt', 'Não pode sumir');
    await page.press('#watxt', 'Enter');
    await page.waitForFunction(() => QA.send.length === 1 && !WA.enviando);
    assert.equal(await page.inputValue('#watxt'), 'Não pode sumir');
  } finally { await browser.close(); }
});

test('responder: cita a mensagem e manda responder_a', async () => {
  const { browser, page } = await abrir();
  try {
    await abrirConversa(page);
    await page.hover('.wam[data-m="m1"]');
    await page.click('[data-mresp="m1"]');
    assert.match(await page.textContent('.wacit'), /Respondendo a Maria/);
    await page.fill('#watxt', 'Te mando agora');
    await page.press('#watxt', 'Enter');
    await page.waitForFunction(() => QA.send.length === 1);
    const b = await page.evaluate(() => QA.send[0]);
    assert.equal(b.responder_a, 'm1');
    assert.equal(b.texto, 'Te mando agora');
    assert.equal(await page.locator('.wacit').count(), 0, 'barra some depois do envio');
  } finally { await browser.close(); }
});

test('responder: Esc cancela a citação', async () => {
  const { browser, page } = await abrir();
  try {
    await abrirConversa(page);
    await page.hover('.wam[data-m="m1"]');
    await page.click('[data-mresp="m1"]');
    await page.press('#watxt', 'Escape');
    assert.equal(await page.locator('.wacit').count(), 0);
  } finally { await browser.close(); }
});

test('editar: leva o texto sem assinatura ao compositor e manda acao editar', async () => {
  const { browser, page } = await abrir();
  try {
    await abrirConversa(page);
    /* 14/12/2026: editar saiu da barra e foi para o menu Mais (⌄) da lateral do balão */
    await page.hover('.wam[data-m="m1"]');
    await page.click('[data-mact="m1"]');
    assert.equal(await page.locator('#waedir').count(), 0, 'não edita mensagem do contato');
    await page.click('#wamx');
    await page.hover('.wam[data-m="m2"]');
    await page.click('[data-mact="m2"]');
    await page.click('#waedir');
    assert.equal(await page.inputValue('#watxt'), 'Oi Maria');
    assert.match(await page.textContent('.wacit'), /Editando mensagem/);
    await page.fill('#watxt', 'Oi Maria, tudo bem?');
    await page.press('#watxt', 'Enter');
    await page.waitForFunction(() => QA.send.length === 1);
    assert.deepEqual(await page.evaluate(() => QA.send[0]), { acao: 'editar', mensagem_id: 'm2', texto: 'Oi Maria, tudo bem?' });
    assert.equal(await page.inputValue('#watxt'), '');
  } finally { await browser.close(); }
});

test('mensagem com responde_a mostra o trecho citado', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => { QA.msgs.c1.push({ id: 'm3', conversa_id: 'c1', direcao: 'saida', tipo: 'texto', texto: 'R$ 500', responde_a: 'W1', wa_message_id: 'W3', status: 'enviado', wa_timestamp: new Date().toISOString() }); });
    await abrirConversa(page);
    assert.match(await page.textContent('.wam[data-m="m3"] .waq'), /Quero saber o preço/);
  } finally { await browser.close(); }
});
