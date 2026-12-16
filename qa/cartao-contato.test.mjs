/* Cartão de contato compartilhado + edição cifrada (16/12/2026, wa-evolution-webhook v9).
   Prova: cartão com nome/número/chips/botões; Conversar passa pelo fluxo da Nova conversa (wa-send acao 'abrir');
   Criar lead avisa duplicidade e abre o modal de lead preenchido; permissões; contato sem número; contato antigo;
   selo "editada · texto novo só no celular"; bolha e prévia "[secretEncryptedMessage]" escondidas; botão de 44px no celular.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/caminho/do/chrome] node --test qa/cartao-contato.test.mjs
   Mocka waRpc, waFn e api: nada sai para o banco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
test.after(() => browser.close());

async function abrir(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.vp || { width: 1440, height: 900 }, hasTouch: !!opts.touch, isMobile: !!opts.touch });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page._erros = []; page.on('pageerror', e => page._erros.push(String(e)));
  await page.goto(FILE);
  await page.evaluate((o) => {
    const agora = new Date().toISOString();
    window.QA = { fn: [], api: [] };
    const msgs = [
      { id: 'm1', direcao: 'entrada', tipo: 'contato', texto: 'Ana Lima', wa_message_id: 'W1', status: 'entregue', wa_timestamp: agora,
        contatos: [{ nome: 'Ana Lima', numero: '5521999998888', numeros: ['5521999998888', '552133334444'] }] },
      { id: 'm2', direcao: 'entrada', tipo: 'contato', texto: 'Sem Fone', wa_message_id: 'W2', status: 'entregue', wa_timestamp: agora,
        contatos: [{ nome: 'Sem Fone', numero: null, numeros: [] }] },
      { id: 'm3', direcao: 'entrada', tipo: 'contato', texto: 'Contato Antigo', wa_message_id: 'W3', status: 'entregue', wa_timestamp: agora },
      { id: 'm4', direcao: 'entrada', tipo: 'texto', texto: 'texto original', editada: true, editada_sem_texto: true, wa_message_id: 'W4', status: 'entregue', wa_timestamp: agora },
      { id: 'm5', direcao: 'entrada', tipo: 'texto', texto: 'editada normal', editada: true, wa_message_id: 'W5', status: 'entregue', wa_timestamp: agora },
      { id: 'm6', direcao: 'entrada', tipo: 'sistema', texto: '[secretEncryptedMessage]', wa_message_id: 'W6', status: 'entregue', wa_timestamp: agora },
    ];
    const conv = [
      { id: 'c1', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521999990000', wa_id: '5521999990000', wa_chave: '2199990000', nome_perfil: 'Fernando', atendente_id: 'u1', atendente_nome: 'Pedro', status: 'aberta', ultima_mensagem_em: agora, ultima_previa: 'oi', lead: null, lead_id: null, seguidores: [] },
      { id: 'c2', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521977776666', wa_id: '5521977776666', wa_chave: '2177776666', nome_perfil: 'Cifrada', atendente_id: 'u1', status: 'aberta', ultima_mensagem_em: agora, ultima_previa: '[secretEncryptedMessage]', lead: null, seguidores: [] },
      { id: 'c9', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521999998888', wa_id: '5521999998888', wa_chave: '2199998888', nome_perfil: 'Ana Lima', atendente_id: 'u9', status: 'aberta', ultima_mensagem_em: agora, ultima_previa: 'x', lead: null, seguidores: [], _oculta: true },
    ];
    window.waRpc = async function (nome, args) {
      switch (nome) {
        case 'crm_wa_painel': return { eu: { usuario_id: 'u1', nivel: 2, ve_tudo: false }, contas: [{ id: 'k1', provider: 'evolution', rotulo: 'Principal', numero_e164: '5521900000000', principal: true, ativa: true }], templates: [], agentes: [] };
        case 'crm_wa_mensagens_listar': return args.p_conversa_id === 'c1' ? msgs.map(m => Object.assign({ conversa_id: 'c1' }, m)) : [];
        /* c9 é de outro consultor: só aparece na lista depois que o wa-send devolve existente */
        case 'crm_wa_conversas_listar': return conv.filter(c => !c._oculta || QA.abriu).map(c => Object.assign({}, c));
        default: return [];
      }
    };
    window.waFn = async function (n, b) {
      QA.fn.push([n, JSON.parse(JSON.stringify(b))]);
      if (n === 'wa-send' && b.acao === 'abrir') { QA.abriu = true; return { ok: true, conversa_id: 'c9', existente: true, atendente_id: 'u9' }; }
      return { ok: true };
    };
    window.api = async function (p, opt) {
      QA.api.push(p);
      if (p.indexOf('/rpc/crm_wa_chave') === 0) return '2199998888';
      if (p.indexOf('/crm_leads?wa_chave=eq.') === 0) return o.dup ? [{ id: 'L1', nome: 'Ana (já cadastrada)', etapa: 'novo', responsavel: 'Bia' }] : [];
      return [];
    };
    const perm = o.perm || { conversas: true, leads: true };
    window.podeEditar = (m) => !!perm[m];
    window.waRespCarregar = async () => {};
    window.tabLiberada = () => true;
  }, opts);
  await page.evaluate(() => { document.getElementById('login').classList.add('off'); currentUser = 'Pedro'; tab = 'conversas'; window.sessTok = () => 't'; return openConversas(); });
  await page.waitForTimeout(400);
  await page.click('.wai[data-c="c1"]');
  await page.waitForSelector('.wam[data-m="m5"]');
  await page.waitForTimeout(300);
  return { ctx, page };
}

test('cartão com nome, número, chips e dois botões', async () => {
  const { ctx, page } = await abrir();
  const r = await page.evaluate(() => {
    const c = document.querySelector('.wam[data-m="m1"] .wactt');
    return { nome: c.querySelector('.cn').textContent, num: c.querySelector('.cnum').textContent,
      chips: [...c.querySelectorAll('.cchip')].map(b => b.textContent), on: c.querySelector('.cchip.on').textContent,
      btns: [...c.querySelectorAll('.cacts button')].map(b => b.textContent), tx: !!document.querySelector('.wam[data-m="m1"] .tx') };
  });
  assert.match(r.nome, /Ana Lima/);
  assert.equal(r.num, '(21) 99999-8888');
  assert.deepEqual(r.chips, ['(21) 99999-8888', '(21) 3333-4444']);
  assert.equal(r.on, '(21) 99999-8888');
  assert.deepEqual(r.btns, ['Conversar', 'Criar lead']);
  assert.equal(r.tx, false, 'com cartão, não repete o nome como texto');
  await page.click('.wam[data-m="m1"] [data-cchip="552133334444"]');
  const r2 = await page.evaluate(() => { const c = document.querySelector('.wam[data-m="m1"] .wactt'); return [c.dataset.cnum, c.querySelector('.cnum').textContent, c.querySelector('.cchip.on').textContent]; });
  assert.deepEqual(r2, ['552133334444', '(21) 3333-4444', '(21) 3333-4444']);
  /* redesenho da conversa mantém o número escolhido */
  await page.evaluate(() => renderConversas());
  assert.equal(await page.evaluate(() => document.querySelector('.wam[data-m="m1"] .wactt').dataset.cnum), '552133334444');
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('contato sem número e contato antigo', async () => {
  const { ctx, page } = await abrir();
  const r = await page.evaluate(() => ({
    sem: document.querySelector('.wam[data-m="m2"] .wactt .csem')?.textContent,
    semBtn: document.querySelectorAll('.wam[data-m="m2"] .wactt button').length,
    antigo: document.querySelector('.wam[data-m="m3"] .tx')?.textContent,
    antigoCard: !!document.querySelector('.wam[data-m="m3"] .wactt'),
  }));
  assert.equal(r.sem, 'Contato sem número de telefone');
  assert.equal(r.semBtn, 0);
  assert.equal(r.antigo, 'Contato Antigo');
  assert.equal(r.antigoCard, false);
  await ctx.close();
});

test('Conversar usa o fluxo da Nova conversa (wa-send abrir) e abre a conversa devolvida, mesmo de outro dono', async () => {
  const { ctx, page } = await abrir();
  await page.click('.wam[data-m="m1"] [data-cconv]');
  await page.waitForSelector('#wanovook');
  await page.click('#wanovook');
  await page.waitForTimeout(500);
  const r = await page.evaluate(() => ({ fn: QA.fn, sel: WA.sel }));
  const ab = r.fn.find(x => x[0] === 'wa-send' && x[1].acao === 'abrir');
  assert.ok(ab, 'chamou wa-send abrir');
  assert.equal(ab[1].numero, '5521999998888');
  assert.equal(r.sel, 'c9');
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('Criar lead sem duplicidade abre o modal de lead preenchido', async () => {
  const { ctx, page } = await abrir();
  await page.click('.wam[data-m="m1"] [data-clead]');
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => ({ open: document.getElementById('ov').classList.contains('open'), tab,
    nome: document.querySelector('#form [data-k=nome]').value, wa: document.querySelector('#form [data-k=whatsapp]').value,
    or: document.querySelector('#form [data-k=origem]').value, api: QA.api }));
  assert.equal(r.open, true);
  assert.equal(r.tab, 'leads');
  assert.equal(r.nome, 'Ana Lima');
  assert.equal(r.wa, '(21) 99999-8888');
  assert.equal(r.or, 'WhatsApp');
  assert.ok(r.api.some(p => p.indexOf('/crm_leads?wa_chave=eq.2199998888') === 0), 'conferiu duplicidade pela chave (api() aplica a unidade)');
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('Criar lead com duplicidade avisa e deixa abrir o existente ou criar mesmo assim', async () => {
  const { ctx, page } = await abrir({ dup: true });
  await page.click('.wam[data-m="m1"] [data-clead]');
  await page.waitForSelector('#wacttnovo');
  const av = await page.evaluate(() => document.getElementById('gov').textContent);
  assert.match(av, /Ana \(já cadastrada\)/);
  assert.ok(await page.$('#wacttabre'));
  await page.click('#wacttnovo');
  await page.waitForTimeout(600);
  const r = await page.evaluate(() => ({ open: document.getElementById('ov').classList.contains('open'), nome: document.querySelector('#form [data-k=nome]').value, gov: document.getElementById('gov').classList.contains('open') }));
  assert.equal(r.open, true);
  assert.equal(r.gov, false);
  assert.equal(r.nome, 'Ana Lima');
  await ctx.close();
});

test('permissões: sem envio em Conversas some Conversar; sem editar Leads some Criar lead', async () => {
  for (const [perm, esp] of [[{ conversas: false, leads: true }, ['Criar lead']], [{ conversas: true, leads: false }, ['Conversar']], [{}, []]]) {
    const { ctx, page } = await abrir({ perm });
    const b = await page.evaluate(() => [...document.querySelectorAll('.wam[data-m="m1"] .wactt .cacts button')].map(x => x.textContent));
    assert.deepEqual(b, esp, JSON.stringify(perm));
    await ctx.close();
  }
});

test('edição cifrada: selo novo, bolha e prévia "[secretEncryptedMessage]" escondidas', async () => {
  const { ctx, page } = await abrir();
  const r = await page.evaluate(() => ({
    sec: document.querySelector('.wam[data-m="m4"] .meta .waedsec')?.textContent,
    title: document.querySelector('.wam[data-m="m4"] .meta .waedsec')?.title,
    normal: [...document.querySelectorAll('.wam[data-m="m5"] .meta span')].map(s => s.textContent).includes('editada'),
    oculta: !!document.querySelector('.wam[data-m="m6"]'),
    previa: document.querySelector('.wai[data-c="c2"] .p')?.textContent,
    algum: document.getElementById('board').innerHTML.includes('[secretEncryptedMessage]'),
  }));
  assert.equal(r.sec, 'editada · texto novo só no celular');
  assert.match(r.title, /ainda não consegue ler/);
  assert.equal(r.normal, true);
  assert.equal(r.oculta, false);
  assert.equal(r.previa, '');
  assert.equal(r.algum, false);
  await ctx.close();
});

test('celular (380px): botões do cartão com 44px de altura', async () => {
  const { ctx, page } = await abrir({ vp: { width: 380, height: 800 }, touch: true });
  const h = await page.evaluate(() => [...document.querySelectorAll('.wam[data-m="m1"] .wactt .cacts button')].map(b => Math.round(b.getBoundingClientRect().height)));
  assert.ok(h.length === 2 && h.every(x => x >= 44), JSON.stringify(h));
  await page.screenshot({ path: process.env.SHOT || '/dev/null' }).catch(() => {});
  await ctx.close();
});
