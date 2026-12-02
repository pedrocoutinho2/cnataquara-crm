/* Matriculas do mes na aba B2C (02/12/2026).
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] [SHOTS=/tmp] node --test qa/matriculas-mes.test.mjs
   Mocka api: nada sai para o banco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const FILE = pathToFileURL(process.env.CRM_HTML).href;
const SHOTS = process.env.SHOTS;
const ROWS = [
  { id: 'L1', nome: 'Mãe da Ana', nome_aluno: 'Ana', responsavel: 'Patrick Miguez', curso: 'Inglês', nivel: 'Kids 1', turma: 'K1-SAB', data_fechamento: '2026-12-02', matricula_validada_em: null },
  { id: 'L2', nome: 'Bruno', nome_aluno: 'Bruno', responsavel: 'Roberta Marques', curso: 'Espanhol', nivel: 'Básico', turma: '', data_fechamento: '2026-12-01', matricula_validada_em: '2026-12-02T15:00:00Z' }];

async function abrir(w = 1440) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate((R) => {
    window.QA = { api: [] };
    window.api = async function (path, opt) {
      const b = opt && opt.body ? JSON.parse(opt.body) : null;
      QA.api.push([path, b]);
      if (path.startsWith('/crm_leads?select=id,nome,nome_aluno')) return JSON.parse(JSON.stringify(R));
      if (path.startsWith('/crm_leads?select=*')) return JSON.parse(JSON.stringify(R)).map(x => Object.assign(x, { etapa: 'fechado' }));
      if (path === '/rpc/matricula_validar') return { id: b.p_lead, validada_em: new Date().toISOString() };
      return [];
    };
    document.getElementById('login').classList.add('off');
    UNIDADE = 'taquara'; currentUser = 'Pedro'; window.sessTok = () => 'tok-qa';
    USERS = [{ id: 'u1', nome: 'Pedro', admin: true, papel: 'admin', permissoes: {} }];
  }, ROWS);
  await page.evaluate(() => setTab('leads'));
  await page.waitForTimeout(300);
  return { browser, page };
}

test('botao Matriculas abre a lista do mes com filtro e validacao', async () => {
  const { browser, page } = await abrir();
  assert.equal(await page.isVisible('#matbtn'), true);
  await page.click('#matbtn');
  await page.waitForSelector('.mxtab');
  const t = await page.textContent('.mxkpis');
  assert.match(t, /2\s*matrículas no mês/);
  assert.match(t, /1\s*validadas/);
  const q = await page.evaluate(() => QA.api.map(x => x[0]).find(p => p.indexOf('etapa=eq.fechado') > -1));
  assert.match(q, /data_fechamento=gte\.\d{4}-\d{2}-01&data_fechamento=lt\./);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/matriculas.png' });
  await page.selectOption('select[aria-label="Validação"]', 'pend');
  assert.equal(await page.locator('.mxtab tbody tr').count(), 1);
  await page.click('.mxtab .dbtn');
  await page.waitForTimeout(200);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/matricula_validar'));
  assert.deepEqual([call[1].p_lead, call[1].p_validar], ['L1', true]);
  assert.match(await page.textContent('.mxkpis'), /2\s*validadas/);
  /* linha abre a ficha */
  await page.selectOption('select[aria-label="Validação"]', '');
  await page.click('.mxtab tbody tr >> nth=0');
  assert.equal(await page.isVisible('#ov'), true);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('papel Social Media existe na lista de papeis', async () => {
  const { browser, page } = await abrir();
  assert.equal(await page.evaluate(() => labelPapel('social_media')), 'Social Media');
  await browser.close();
});

test('celular 380px', async () => {
  const { browser, page } = await abrir(380);
  await page.evaluate(() => openMatriculas());
  await page.waitForSelector('.mxtab');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/matriculas-380.png' });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});
