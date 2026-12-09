/* Mural em rede (09/12/2026): admin compartilha comunicado/promoção entre unidades
   e ajusta a versão de cada uma. Coordenação segue no caminho antigo (só a unidade).
   Uso:  CRM_HTML=/caminho/index.html node --test qa/mural-rede.test.mjs
   Mocka o PostgREST: nada sai para o banco. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;

const G = 'g-1';
const base = { tipo: 'promocao', corpo: 'Taxa zero', destaque: false, ativo: true, ordem: 0,
  vigencia_inicio: '2026-12-01', vigencia_fim: '2026-12-31', grupo_id: G };
const A_TAQ = Object.assign({}, base, { id: 'a-taq', unidade: 'taquara', titulo: 'Matrícula taxa zero', unidade_nome: 'Taquara' });
const A_QUE = Object.assign({}, base, { id: 'a-que', unidade: 'queimados', titulo: 'Matrícula taxa zero', unidade_nome: 'Queimados' });
const A_JA = Object.assign({}, base, { id: 'a-ja', unidade: 'jardim-america', titulo: 'Matrícula taxa zero JA',
  vigencia_fim: '2027-01-15', unidade_nome: 'Jardim América' });
const A_SOLO = Object.assign({}, base, { id: 'a-solo', unidade: 'taquara', titulo: 'Só Taquara', grupo_id: null });
const UNIDS = [{ slug: 'taquara', nome: 'Taquara' }, { slug: 'queimados', nome: 'Queimados' }, { slug: 'jardim-america', nome: 'Jardim América' }];

async function abrir(papel = 'admin') {
  const browser = await chromium.launch();
  ABERTOS.push(browser);
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const chamadas = [];
  const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route('**/rest/v1/**', r => json(r, []));
  await ctx.route('**/rest/v1/crm_avisos*', r => {
    const q = r.request();
    chamadas.push({ t: 'tabela', m: q.method(), url: q.url(), body: q.postData() });
    if (q.method() === 'GET') return json(r, [A_TAQ, A_SOLO].map(x => { const y = Object.assign({}, x); delete y.unidade_nome; return y; }));
    return json(r, [Object.assign({}, A_TAQ, JSON.parse(q.postData() || '{}'))]);
  });
  await ctx.route('**/rest/v1/rpc/crm_avisos_*', r => {
    const q = r.request(); const nome = q.url().split('/rpc/')[1]; const b = JSON.parse(q.postData() || '{}');
    chamadas.push({ t: 'rpc', nome, b });
    if (nome === 'crm_avisos_rede') {
      if (b.p_id === 'a-solo' || b.p_id == null) return json(r, { unidades: UNIDS, versoes: [], versoes_sem_acesso: 0 });
      return json(r, { unidades: UNIDS, versoes: [A_TAQ, A_QUE, A_JA], versoes_sem_acesso: 0 });
    }
    if (nome === 'crm_avisos_salvar_rede') return json(r, { aviso: A_TAQ, atualizadas: b.p_unidades.length, criadas: 0 });
    if (nome === 'crm_avisos_remover_versao') return json(r, { ok: true });
    return json(r, {});
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page._erros = [];
  page.on('pageerror', e => page._erros.push(String(e)));
  page.on('dialog', d => d.accept());
  await page.goto(FILE, { waitUntil: 'domcontentloaded' });
  await page.evaluate((papel) => {
    UNIDADE = 'taquara';
    SESS = { v: 2, token: 'tok', id: 'u1', nome: 'QA', unidade: 'taquara',
      unidades: [{ slug: 'taquara', nome: 'Taquara' }, { slug: 'queimados', nome: 'Queimados' }, { slug: 'jardim-america', nome: 'Jardim América' }] };
    USERS = [{ id: 'u1', nome: 'QA', admin: papel === 'admin', papel, ativo: true, permissoes: {} }];
    currentUser = 'QA';
    window.podeEditar = function () { return true; };
    window.pode = function () { return true; };
    const lg = document.getElementById('login'); if (lg) lg.style.display = 'none';
  }, papel);
  await page.evaluate(() => openMural());
  await page.waitForSelector('.promo');
  return { browser, page, chamadas };
}
const ABERTOS = [];
after(async () => { for (const b of ABERTOS) await b.close().catch(() => {}); });
const rpcs = (c, nome) => c.filter(x => x.t === 'rpc' && x.nome === nome);

test('admin: card compartilhado tem selo Rede; o local não', async () => {
  const { browser, page } = await abrir();
  const tags = await page.$$eval('.promo', ps => ps.map(p => /\bRede\b/i.test(p.innerText)));
  assert.deepEqual(tags, [true, false]);
  assert.deepEqual(page._erros, []);
  await browser.close();
});

test('admin: modal mostra versões das outras unidades (igual / ajustada) e pré-marca só a igual', async () => {
  const { browser, page } = await abrir();
  await page.click('[data-ea="a-taq"]');
  await page.waitForSelector('#av_rede .avvl');
  const linhas = await page.$$eval('#av_rede .avvl', ls => ls.map(l => l.innerText));
  assert.equal(linhas.length, 2);
  assert.match(linhas[0], /Queimados[\s\S]*Igual a esta/i);
  assert.match(linhas[1], /Jardim América[\s\S]*Ajustada/i);
  assert.deepEqual(await page.evaluate(() => uiPickVal('av_un')), ['Queimados']);
  await browser.close();
});

test('admin: salvar replica só nas unidades escolhidas, pela RPC, sem PATCH direto', async () => {
  const { browser, page, chamadas } = await abrir();
  await page.click('[data-ea="a-taq"]');
  await page.waitForSelector('#av_rede .avvl');
  await page.fill('#av_titulo', 'Matrícula taxa zero até sexta');
  await page.click('#av_save');
  await page.waitForFunction(() => !GMODAL.aberto);
  const s = rpcs(chamadas, 'crm_avisos_salvar_rede');
  assert.equal(s.length, 1);
  assert.equal(s[0].b.p_id, 'a-taq');
  assert.deepEqual(s[0].b.p_unidades, ['queimados']);
  assert.equal(s[0].b.p_dados.titulo, 'Matrícula taxa zero até sexta');
  assert.equal(s[0].b.p_dados.atualizado_em, undefined);
  assert.equal(chamadas.filter(x => x.t === 'tabela' && x.m !== 'GET').length, 0);
  await browser.close();
});

test('admin: compartilhar aviso local com nova unidade', async () => {
  const { browser, page, chamadas } = await abrir();
  await page.click('[data-ea="a-solo"]');
  await page.waitForSelector('#av_un_in');
  await page.fill('#av_un_in', 'Jardim');
  await page.press('#av_un_in', 'Enter');
  await page.click('#av_save');
  await page.waitForFunction(() => !GMODAL.aberto);
  const s = rpcs(chamadas, 'crm_avisos_salvar_rede');
  assert.deepEqual(s[0].b.p_unidades, ['jardim-america']);
  assert.equal(s[0].b.p_id, 'a-solo');
  await browser.close();
});

test('admin: Ajustar abre a versão da outra unidade e salva só ela', async () => {
  const { browser, page, chamadas } = await abrir();
  await page.click('[data-ea="a-taq"]');
  await page.waitForSelector('[data-avaj="a-ja"]');
  await page.click('[data-avaj="a-ja"]');
  await page.waitForFunction(() => document.getElementById('gmtitle').textContent.includes('Jardim América'));
  assert.equal(await page.inputValue('#av_titulo'), 'Matrícula taxa zero JA');
  assert.equal(await page.inputValue('#av_fim'), '2027-01-15');
  await page.waitForSelector('#av_rede .avvl');
  assert.deepEqual(await page.evaluate(() => uiPickVal('av_un')), []);
  await page.fill('#av_titulo', 'JA: taxa zero na inauguração');
  await page.click('#av_save');
  await page.waitForFunction(() => !GMODAL.aberto);
  const s = rpcs(chamadas, 'crm_avisos_salvar_rede');
  assert.equal(s[0].b.p_id, 'a-ja');
  assert.deepEqual(s[0].b.p_unidades, []);
  assert.deepEqual(page._erros, []);
  await browser.close();
});

test('admin: Remover tira só a versão daquela unidade', async () => {
  const { browser, page, chamadas } = await abrir();
  await page.click('[data-ea="a-taq"]');
  await page.waitForSelector('[data-avrm="a-que"]');
  await page.click('[data-avrm="a-que"]');
  await page.waitForFunction(() => !GMODAL.aberto);
  const r = rpcs(chamadas, 'crm_avisos_remover_versao');
  assert.equal(r.length, 1);
  assert.equal(r[0].b.p_id, 'a-que');
  await browser.close();
});

test('coordenação: sem bloco de rede, salva pelo caminho antigo da própria unidade', async () => {
  const { browser, page, chamadas } = await abrir('coordenacao');
  await page.click('[data-ea="a-taq"]');
  await page.waitForSelector('#av_titulo');
  await page.waitForTimeout(150);
  assert.equal(await page.$('#av_rede'), null);
  await page.fill('#av_titulo', 'Ajuste local');
  await page.click('#av_save');
  await page.waitForFunction(() => !GMODAL.aberto);
  assert.equal(chamadas.filter(x => x.t === 'rpc').length, 0);
  const p = chamadas.filter(x => x.t === 'tabela' && x.m === 'PATCH');
  assert.equal(p.length, 1);
  assert.match(p[0].url, /unidade=eq\.taquara/);
  await browser.close();
});
