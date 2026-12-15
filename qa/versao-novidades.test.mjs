/* Versão no rodapé do menu + janela de Novidades (15/12/2026). Rede.
   Uso:  CRM_HTML=/caminho/index.html node --test qa/versao-novidades.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');

async function abrir(vista) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const page = await browser.newPage();
  await page.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  if (vista) await page.addInitScript(v => localStorage.setItem('crm_novidades_vista', v), vista);
  await page.goto(pathToFileURL(HTML).href);
  return { browser, page };
}
const aberta = page => page.$eval('#novov', e => e.classList.contains('open'));

test('rodapé do menu mostra a versão atual', async () => {
  const { browser, page } = await abrir();
  try {
    const v = await page.evaluate(() => CRM_VERSAO);
    assert.match(v, /^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/);
    assert.equal((await page.textContent('#sver')).trim(), 'Versão ' + v);
  } finally { await browser.close(); }
});

test('versão nova com aviso abre sozinha uma vez e fica marcada como vista', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => novidadesAuto());
    assert.equal(await aberta(page), true);
    assert.ok((await page.textContent('#novbody')).includes('Versão ' + await page.evaluate(() => CRM_VERSAO)));
    await page.evaluate(() => document.getElementById('novok').click()); // login fica por cima no teste
    assert.equal(await aberta(page), false);
    assert.equal(await page.evaluate(() => localStorage.getItem('crm_novidades_vista')), await page.evaluate(() => CRM_VERSAO));
    await page.evaluate(() => novidadesAuto());
    assert.equal(await aberta(page), false);
  } finally { await browser.close(); }
});

test('versão já vista não abre; clicar na versão abre o histórico', async () => {
  const { browser, page } = await abrir('9999.99.99');
  try {
    await page.evaluate(v => { localStorage.setItem('crm_novidades_vista', v); }, await page.evaluate(() => CRM_VERSAO));
    await page.evaluate(() => novidadesAuto());
    assert.equal(await aberta(page), false);
    await page.evaluate(() => document.getElementById('sver').click());
    assert.equal(await aberta(page), true);
    assert.ok((await page.textContent('#novbody')).includes('Versões anteriores'));
  } finally { await browser.close(); }
});

test('com o alerta de contatos aberto, a janela espera ele fechar', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => { document.getElementById('aov').classList.add('open'); novidadesAuto(); });
    assert.equal(await aberta(page), false);
    await page.evaluate(() => closeAlerts());
    await page.waitForTimeout(400);
    assert.equal(await aberta(page), true);
  } finally { await browser.close(); }
});
