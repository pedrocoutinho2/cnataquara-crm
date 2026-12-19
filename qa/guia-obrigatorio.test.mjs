/* Guia de notificações obrigatório (18/12/2026).
   Uso:  CRM_DIR=/caminho/do/repo node --test qa/guia-obrigatorio.test.mjs
   PostgREST mockado; nada sai para o banco. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const DIR = process.env.CRM_DIR;
if (!DIR) throw new Error('defina CRM_DIR com a pasta do repo');
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIR, p);
  if (!f.startsWith(path.resolve(DIR)) || !fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  res.end(fs.readFileSync(f));
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${srv.address().port}`;
const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
after(async () => { await browser.close(); srv.close(); });
const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });

async function abrir(st = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const chamadas = [];
  const estado = Object.assign({ etapas: {}, concluido_em: null, vezes_adiado: 0, push_computador: 0, push_celular: 0, tem_whatsapp: true }, st);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/evo\.cnataquara|functions\/v1/, r => r.abort());
  await ctx.route('**/rest/v1/**', r => {
    const q = r.request(), u = q.url();
    const nome = (u.split('/rpc/')[1] || '').split('?')[0];
    const b = q.postData() ? JSON.parse(q.postData()) : {};
    chamadas.push({ nome, b });
    if (nome === 'crm_guia_status') return json(r, estado);
    if (nome === 'crm_guia_marcar') { estado.etapas[b.p_etapa] = { feito: b.p_feito }; return json(r, estado); }
    if (nome === 'crm_guia_concluir') { estado.concluido_em = '2026-12-18T10:00:00Z'; return json(r, estado); }
    if (nome === 'crm_guia_adiar') { estado.vezes_adiado++; return json(r, { ok: true }); }
    if (nome) return json(r, {});
    return json(r, []);
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page._erros = [];
  page.on('pageerror', e => page._erros.push(String(e)));
  await page.goto(BASE + '/');
  await page.evaluate(() => {
    UNIDADE = 'taquara';
    SESS = { v: 2, token: 'tok', id: 'u1', nome: 'QA', unidade: 'taquara', unidades: [{ slug: 'taquara', nome: 'Taquara' }] };
    USERS = [{ id: 'u1', nome: 'QA', admin: true, papel: 'admin', ativo: true, permissoes: {} }];
    currentUser = 'QA';
    $('login').classList.add('off');
    try { localStorage.removeItem('crm_guia_passo'); } catch (e) {}
  });
  return { ctx, page, chamadas, estado };
}
const rpc = (ch, n) => ch.filter(c => c.nome === n);
const aberto = page => page.evaluate(() => document.getElementById('guiaov').classList.contains('open'));

test('sem "Fazer depois" nem X: o guia não fecha e não adia', async () => {
  const { ctx, page, chamadas } = await abrir();
  assert.equal(await page.evaluate(() => guiaAuto()), true);
  assert.equal(await page.isVisible('#guiax'), false, 'X escondido');
  assert.equal((await page.textContent('#guiadepois')).trim(), 'Sair da conta');
  await page.evaluate(() => guiaDepois());
  await page.keyboard.press('Escape');
  assert.equal(await aberto(page), true);
  assert.equal(rpc(chamadas, 'crm_guia_adiar').length, 0);
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('"Sair da conta" chama sair()', async () => {
  const { ctx, page } = await abrir();
  await page.evaluate(() => { window.__saiu = 0; sair = () => { window.__saiu++; }; return guiaAuto(); });
  await page.click('#guiadepois');
  assert.equal(await page.evaluate(() => window.__saiu), 1);
  await ctx.close();
});

test('Concluir travado sem notificação nos dois aparelhos, mesmo com "li e fiz"', async () => {
  const { ctx, page, chamadas } = await abrir({ push_computador: 1, etapas: { teste_recebido: { feito: true } } });
  await page.evaluate(() => guiaAuto());
  for (let i = 0; i < 5; i++) await page.click('#guiaprox');
  await page.check('[data-getapa="li_e_fiz"]');
  await page.waitForTimeout(300);
  assert.equal(await page.isDisabled('#guiaprox'), true);
  assert.match(await page.textContent('#guiabody'), /Ativar as notificações no celular/);
  await page.evaluate(() => guiaConcluir());
  assert.equal(rpc(chamadas, 'crm_guia_concluir').length, 0);
  assert.equal(await aberto(page), true);
  await ctx.close();
});

test('com computador, celular, teste e "li e fiz": conclui e libera', async () => {
  const { ctx, page, chamadas } = await abrir({ push_computador: 1, push_celular: 1, etapas: { teste_recebido: { feito: true } } });
  await page.evaluate(() => guiaAuto());
  for (let i = 0; i < 5; i++) await page.click('#guiaprox');
  await page.check('[data-getapa="li_e_fiz"]');
  await page.waitForFunction(() => !document.getElementById('guiaprox').disabled);
  await page.click('#guiaprox');
  await page.waitForFunction(() => !document.getElementById('guiaov').classList.contains('open'));
  assert.equal(rpc(chamadas, 'crm_guia_concluir').length, 1);
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('quem concluiu sem ativar as notificações vê o guia de novo, obrigatório', async () => {
  const { ctx, page } = await abrir({ concluido_em: '2026-12-17T10:00:00Z', push_computador: 1, etapas: { li_e_fiz: { feito: true } } });
  assert.equal(await page.evaluate(() => guiaAuto()), true);
  assert.equal(await page.evaluate(() => GUIA.obrig), true);
  assert.equal(await page.isVisible('#guiax'), false);
  await ctx.close();
});

test('completo: não abre', async () => {
  const { ctx, page } = await abrir({ concluido_em: '2026-12-17T10:00:00Z', push_computador: 1, push_celular: 1, etapas: { teste_recebido: { feito: true }, li_e_fiz: { feito: true } } });
  await page.evaluate(() => { Notification.requestPermission; });
  const abriu = await page.evaluate(() => { GUIA.st = null; return guiaAuto(); });
  /* pode abrir só o modo aparelho se a permissão deste navegador estiver em 'default'; nunca o obrigatório */
  assert.equal(await page.evaluate(() => GUIA.obrig), false);
  if (abriu) assert.match(await page.textContent('#guiatit'), /neste aparelho/);
  await ctx.close();
});

test('com o APP aberto, volta ao reconferir se deixou de estar completo', async () => {
  const { ctx, page, estado } = await abrir({ concluido_em: '2026-12-17T10:00:00Z', push_computador: 1, push_celular: 1, etapas: { teste_recebido: { feito: true }, li_e_fiz: { feito: true } } });
  await page.evaluate(() => guiaAuto());
  await page.evaluate(() => { if (GUIA.aberto) guiaFechar(); });
  estado.push_celular = 0;
  await page.evaluate(() => guiaReconferir());
  await page.waitForFunction(() => document.getElementById('guiaov').classList.contains('open'));
  assert.equal(await page.evaluate(() => GUIA.obrig), true);
  await ctx.close();
});

test('sem internet o guia não abre', async () => {
  const { ctx, page } = await abrir();
  await ctx.setOffline(true);
  assert.equal(await page.evaluate(() => guiaAuto()), false);
  await ctx.close();
});
