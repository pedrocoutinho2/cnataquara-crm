/* Paginação das leituras de lista (fetchTodos, 14/12/2026). Rede.
   O PostgREST simulado aqui corta em 1.000 linhas por resposta, como o de produção.
   Uso:  CRM_HTML=/caminho/index.html node --test qa/paginacao-leads.test.mjs
   Só o fetch é simulado; o api() real roda (filtro de unidade incluído). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const N = 2350, MAX = 1000;
const etapas = ['novo', 'contato_feito', 'respondeu', 'negociacao'];
const LEADS = Array.from({ length: N }, (_, i) => ({ id: 'L' + String(i).padStart(5, '0'), nome: 'Lead ' + i, etapa: etapas[i % 4],
  responsavel: 'Pedro', curso: 'Inglês', origem: 'Google', data_entrada: '2026-11-01', proximo_atendimento: null, unidade: 'taquara' }));

async function abrir() {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const pedidos = [];
  await ctx.route('**/rest/v1/**', r => {
    const u = new URL(r.request().url());
    pedidos.push(u.pathname + u.search);
    if (u.pathname.endsWith('/crm_leads') && !u.searchParams.get('id')) {
      const off = Number(u.searchParams.get('offset') || 0);
      const lim = Math.min(Number(u.searchParams.get('limit') || MAX), MAX);
      return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(LEADS.slice(off, off + lim)) });
    }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(pathToFileURL(HTML).href);
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    UNIDADE = 'taquara'; currentUser = 'Pedro'; window.sessTok = () => 'tok-qa';
    USERS = [{ id: 'u1', nome: 'Pedro', admin: true, papel: 'admin', permissoes: {} }];
  });
  return { browser, page, pedidos };
}

test('fetchTodos junta as páginas em ordem estável e respeita a unidade', async () => {
  const { browser, page, pedidos } = await abrir();
  try {
    const n = await page.evaluate(async () => (await fetchTodos('/crm_leads?select=*&order=nome.asc')).length);
    assert.equal(n, N);
    const ls = pedidos.filter(p => p.startsWith('/rest/v1/crm_leads'));
    assert.equal(ls.length, 3, '1000 + 1000 + 350');
    for (const p of ls) {
      assert.match(p, /order=nome\.asc,id\.asc/);
      assert.match(p, /unidade=eq\.taquara/);
    }
    assert.deepEqual(ls.map(p => new URL('http://x' + p).searchParams.get('offset')), ['0', '1000', '2000']);
  } finally { await browser.close(); }
});

test('limit no path vira teto do total', async () => {
  const { browser, page } = await abrir();
  try {
    assert.equal(await page.evaluate(async () => (await fetchTodos('/crm_leads?select=id&order=data.desc&limit=1500')).length), 1500);
    assert.equal(await page.evaluate(async () => (await fetchTodos('/crm_leads?select=id&limit=40')).length), 40);
  } finally { await browser.close(); }
});

test('kanban de Clientes B2C mostra os 2.350 leads', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => setTab('leads'));
    await page.waitForFunction(() => DATA.leads && DATA.leads.length > 0, null, { timeout: 15000 });
    assert.equal(await page.evaluate(() => DATA.leads.length), N);
    assert.equal(await page.evaluate(() => DATA.leads.filter(matches).length), N, 'nenhum filtro some com lead');
    await page.waitForSelector('#board .colh .n');
    const soma = await page.$$eval('#board .colh .n', ns => ns.reduce((t, n) => t + Number(n.textContent), 0));
    assert.equal(soma, N, 'soma das colunas do kanban');
    assert.equal(await page.locator('#board .card').count(), N, 'um card por lead');
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});
