/* Coluna "Agendamento presencial" no funil B2C (30/11/2026).
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] node --test qa/agendamento-presencial.test.mjs
   Mocka api: nada sai para o banco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;

function amanha() { const d = new Date(Date.now() + 86400000); return d.toISOString().slice(0, 10); }

async function abrir(lead) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await ctx.route(u => !u.href.startsWith('file:'), r => r.fulfill({ status: 200, body: '' }));
  await page.goto(FILE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((lead) => {
    window.QA = { api: [] };
    window.api = async function (path, opt) {
      const body = opt && opt.body ? JSON.parse(opt.body) : null;
      QA.api.push([path, opt && opt.method, body]);
      if (path.startsWith('/crm_leads?id=eq.') && opt && opt.method === 'PATCH') return [Object.assign({}, DATA.leads[0], body)];
      if (path.startsWith('/crm_agenda_categorias')) return [{ id: 'cat-com', nome: 'Comercial' }, { id: 'cat-ped', nome: 'Pedagógico' }];
      return [];
    };
    window.loadAlerts = function () { };
    window.tnCarregaAtivos = async function () { };
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; tab = 'leads';
    RESP = ['Pedro', 'Roberta', 'Patrick'];
    DATA.leads = [lead];
  }, lead);
  return { browser, page };
}

const LEAD = { id: 'L1', nome: 'Ana Souza', responsavel: 'Roberta', etapa: 'respondeu', curso: 'Inglês', whatsapp: '21999990000',
  proximo_atendimento: null, proximo_atendimento_hora: null, proximo_canal: null };

test('coluna existe entre Respondeu e Experimental e conta como Respondeu no relatório', async () => {
  const { browser, page } = await abrir(LEAD);
  const r = await page.evaluate(() => ({ ids: CFG.leads.stages.map(x => x.id), fidx: FIDX.presencial, funil: FUNIL.map(x => x.id) }));
  assert.deepEqual(r.ids.slice(2, 5), ['respondeu', 'presencial', 'experimental']);
  assert.equal(r.fidx, 2);
  assert.ok(!r.funil.includes('presencial'));
  await browser.close();
});

test('arrastar para a coluna abre o modal com o responsável pré-selecionado e grava a visita', async () => {
  const { browser, page } = await abrir(LEAD);
  await page.evaluate(() => moveTo('L1', 'presencial'));
  await page.waitForSelector('#vp_ok');
  assert.equal(await page.inputValue('#vp_quem'), 'Roberta');
  const d = amanha();
  await page.fill('#vp_d', d);
  await page.fill('#vp_h', '15:00');
  await page.selectOption('#vp_quem', 'Patrick');
  /* textarea vira editor rico (rtAuto); o valor continua no textarea */
  await page.evaluate(() => { document.getElementById('vp_obs').value = 'Vem com a mãe'; });
  await page.click('#vp_ok');
  await page.waitForFunction(() => QA.api.some(x => x[0] === '/crm_agenda_eventos'));
  const calls = await page.evaluate(() => QA.api);
  const etapa = calls.find(x => x[1] === 'PATCH' && x[2] && x[2].etapa === 'presencial');
  assert.ok(etapa, 'etapa gravada');
  const int = calls.find(x => x[0] === '/crm_leads_interacoes' && x[1] === 'POST');
  assert.equal(int[2].proximo_canal, 'visita');
  assert.equal(int[2].proximo_contato, d);
  assert.equal(int[2].proximo_contato_hora, '15:00');
  assert.equal(int[2].tipo, 'whatsapp');
  assert.match(int[2].nota, /Recebe: Patrick/);
  const lead = calls.find(x => x[1] === 'PATCH' && x[2] && x[2].proximo_canal === 'visita');
  assert.equal(lead[2].proximo_atendimento, d);
  const ev = calls.find(x => x[0] === '/crm_agenda_eventos')[2];
  assert.equal(ev.responsavel, 'Patrick');
  assert.deepEqual(ev.participantes, ['Patrick', 'Roberta']);
  assert.equal(ev.categoria_id, 'cat-com');
  assert.equal(ev.hora_fim, '16:00');
  assert.ok(!('unidade' in ev) || ev.unidade, 'unidade fica com o api()');
  assert.equal(await page.isVisible('#gov.open'), false);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('sem data e hora não grava; visita futura já marcada não reabre', async () => {
  const { browser, page } = await abrir(LEAD);
  await page.evaluate(() => vpAbrir(DATA.leads[0]));
  await page.click('#vp_ok');
  const n = await page.evaluate(() => QA.api.filter(x => x[0] === '/crm_leads_interacoes').length);
  assert.equal(n, 0);
  await browser.close();

  const j = await abrir(Object.assign({}, LEAD, { proximo_canal: 'visita', proximo_atendimento: amanha(), proximo_atendimento_hora: '10:00:00' }));
  await j.page.evaluate(() => vpAposEtapa('L1'));
  assert.equal(await j.page.isVisible('#vp_ok'), false);
  await j.browser.close();
});
