/* Contador de Demandas no menu (14/12/2026). Rede.
   .nb só aparece com a classe "on" (padrão setNavBadge); renderDemBadge usava style.display e nunca aparecia.
   Uso:  CRM_HTML=/caminho/index.html node --test qa/contador-demandas.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');

async function abrir(pendentes) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage();
  await page.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await page.goto(pathToFileURL(HTML).href);
  await page.evaluate((n) => {
    window.QA = { n };
    window.api = async (path) => path.startsWith('/crm_demandas') ? Array.from({ length: QA.n }, (_, i) => ({ id: 'd' + i })) : [];
    window.podeVer = () => true;
    currentUser = 'Pedro';
  }, pendentes);
  return { browser, page };
}
const visivel = page => page.$eval('#nbDemandas', b => getComputedStyle(b).display !== 'none');

test('com demanda pendente o contador aparece com o número', async () => {
  const { browser, page } = await abrir(3);
  try {
    await page.evaluate(() => loadDemBadge());
    assert.equal(await visivel(page), true);
    assert.equal(await page.textContent('#nbDemandas'), '3');
  } finally { await browser.close(); }
});

test('sem demanda pendente o contador some (e some de novo depois de aparecer)', async () => {
  const { browser, page } = await abrir(0);
  try {
    await page.evaluate(() => loadDemBadge());
    assert.equal(await visivel(page), false);
    await page.evaluate(async () => { QA.n = 2; await loadDemBadge(); });
    assert.equal(await visivel(page), true);
    await page.evaluate(async () => { QA.n = 0; await loadDemBadge(); });
    assert.equal(await visivel(page), false);
  } finally { await browser.close(); }
});
