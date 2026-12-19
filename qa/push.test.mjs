/* Notificações push + guia de instalação (17/12/2026).
   Uso:  CRM_DIR=/caminho/do/repo node --test qa/push.test.mjs
   Sobe um servidor http local (SW e PushManager precisam de origem segura). O PostgREST é mockado
   e o PushManager é simulado (o Chromium headless não tem serviço de push): nada sai para o banco. */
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
const PUB = 'BOrVR8n0q7sXxS2PgS6c0R4pCqk2y5S1wqZ8m5T1h8kq1u3p8iQ2lZ0vT2o7fK9n4c6Yw3r1x0s5d2a8b7e9f1g';

async function abrir({ st = {}, perm = 'default', mobile = false, url = '/' } = {}) {
  const ctx = await browser.newContext(mobile
    ? { viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36', isMobile: true, hasTouch: true }
    : { viewport: { width: 1280, height: 900 } });
  await ctx.addInitScript((perm) => {
    /* Notification simulado: o headless responde 'denied' sempre */
    let p = perm;
    try {
      Object.defineProperty(Notification, 'permission', { get: () => p, configurable: true });
      Notification.requestPermission = async () => { if (p === 'default') p = 'granted'; return p; };
    } catch (e) {}
    /* PushManager simulado: guarda a inscrição em memória do navegador */
    const sub = { endpoint: 'https://fcm.googleapis.com/fcm/send/fake', options: { applicationServerKey: null },
      toJSON() { return { endpoint: this.endpoint, keys: { p256dh: 'P256', auth: 'AUTH' } }; }, unsubscribe: async () => true };
    let atual = window.__subInicial ? sub : null;
    if (window.PushManager) {
      PushManager.prototype.getSubscription = async function () { return atual; };
      PushManager.prototype.subscribe = async function (o) { sub.options.applicationServerKey = o.applicationServerKey; atual = sub; window.__inscreveu = o; return sub; };
    }
  }, perm);
  const chamadas = [];
  const estado = Object.assign({ etapas: {}, concluido_em: null, vezes_adiado: 0, push_computador: 0, push_celular: 0, tem_whatsapp: true }, st);
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/evo\.cnataquara|functions\/v1/, r => r.abort());
  await ctx.route('**/rest/v1/**', r => {
    const q = r.request(), u = q.url();
    const nome = (u.split('/rpc/')[1] || '').split('?')[0];
    const b = q.postData() ? JSON.parse(q.postData()) : {};
    chamadas.push({ nome, b, u });
    if (nome === 'crm_guia_status') return json(r, estado);
    if (nome === 'crm_guia_marcar') { estado.etapas[b.p_etapa] = { feito: b.p_feito }; return json(r, estado); }
    if (nome === 'crm_guia_concluir') { if (!estado.etapas.li_e_fiz?.feito) return r.fulfill({ status: 400, body: 'falta_confirmacao' }); estado.concluido_em = '2026-12-17T10:00:00Z'; return json(r, estado); }
    if (nome === 'crm_guia_adiar') { estado.vezes_adiado++; return json(r, { ok: true }); }
    if (nome === 'crm_push_vapid_publica') return json(r, PUB);
    if (nome === 'crm_push_inscrever') { estado[b.p_plataforma === 'celular' ? 'push_celular' : 'push_computador'] = 1; return json(r, { ok: true }); }
    if (nome === 'crm_notif_ler') return json(r, { ok: true, lidas: 1, item: b.p_id ? { tipo: 'retorno_vencido', lead_id: 'l1', conversa_id: null } : null });
    if (nome) return json(r, {});
    return json(r, []);
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page._erros = [];
  page.on('pageerror', e => page._erros.push(String(e)));
  await page.goto(BASE + url);
  await page.evaluate(() => {
    UNIDADE = 'taquara';
    SESS = { v: 2, token: 'tok', id: 'u1', nome: 'QA', unidade: 'taquara', unidades: [{ slug: 'taquara', nome: 'Taquara' }] };
    USERS = [{ id: 'u1', nome: 'QA', admin: true, papel: 'admin', ativo: true, permissoes: {} }];
    currentUser = 'QA';
    $('login').classList.add('off');
  });
  return { ctx, page, chamadas, estado };
}
const rpc = (ch, n) => ch.filter(c => c.nome === n);

test('guia abre no acesso enquanto não concluído e vem antes das novidades', async () => {
  const { ctx, page } = await abrir();
  const abriu = await page.evaluate(() => guiaAuto());
  assert.equal(abriu, true);
  assert.ok(await page.isVisible('#guiaov.open'));
  assert.match(await page.textContent('#guiasub'), /Passo 1 de 6/);
  assert.match(await page.textContent('#guiabody'), /WhatsApp/);
  assert.equal(await page.isVisible('#novov.open'), false);
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('passo a passo: marca leitura, exige "li e fiz" e conclui', async () => {
  const { ctx, page, chamadas, estado } = await abrir({ st: { push_computador: 1, push_celular: 1, etapas: { teste_recebido: { feito: true } } } });
  await page.evaluate(() => { try { localStorage.removeItem('crm_guia_passo'); } catch (e) {} return guiaAuto(); });
  for (let i = 0; i < 5; i++) await page.click('#guiaprox');
  assert.match(await page.textContent('#guiasub'), /Passo 6 de 6/);
  assert.ok(rpc(chamadas, 'crm_guia_marcar').some(c => c.b.p_etapa === 'leu_notificacoes'));
  assert.ok(rpc(chamadas, 'crm_guia_marcar').some(c => c.b.p_etapa === 'leu_offline'));
  assert.equal(await page.isDisabled('#guiaprox'), true, 'Concluir travado sem a confirmação');
  await page.check('[data-getapa="li_e_fiz"]');
  await page.waitForFunction(() => !document.getElementById('guiaprox').disabled);
  await page.click('#guiaprox');
  await page.waitForFunction(() => !document.getElementById('guiaov').classList.contains('open'));
  assert.equal(rpc(chamadas, 'crm_guia_concluir').length, 1);
  assert.ok(estado.concluido_em);
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('guia obrigatório (18/12): fazer depois não fecha nem adia', async () => {
  const { ctx, page, chamadas } = await abrir();
  await page.evaluate(() => guiaAuto());
  await page.evaluate(() => guiaDepois());
  assert.equal(await page.evaluate(() => document.getElementById('guiaov').classList.contains('open')), true);
  assert.equal(rpc(chamadas, 'crm_guia_adiar').length, 0);
  await ctx.close();
});

test('ativar notificações inscreve o aparelho com a chave do banco', async () => {
  const { ctx, page, chamadas } = await abrir({ perm: 'granted' });
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready));
  await page.evaluate(() => { localStorage.setItem('crm_guia_passo', '3'); return guiaAuto(); });
  assert.match(await page.textContent('#guiabody'), /Ativar as notificações/);
  await page.click('#gativar');
  await page.waitForFunction(() => /Notificações ativas/.test(document.getElementById('guiabody').textContent));
  const ins = rpc(chamadas, 'crm_push_inscrever');
  assert.equal(ins.length, 1);
  assert.equal(ins[0].b.p_plataforma, 'computador');
  assert.equal(ins[0].b.p_endpoint, 'https://fcm.googleapis.com/fcm/send/fake');
  assert.ok(rpc(chamadas, 'crm_push_vapid_publica').length >= 1);
  const chave = await page.evaluate(() => Array.from(new Uint8Array(window.__inscreveu.applicationServerKey)).length);
  assert.equal(chave, 65);
  await page.click('#gteste');
  await page.waitForFunction(() => /Enviada/.test(document.getElementById('guiabody').textContent));
  assert.equal(rpc(chamadas, 'crm_push_teste').length, 1);
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('celular Android: instalar e ativar falam do celular', async () => {
  const { ctx, page, chamadas } = await abrir({ perm: 'granted', mobile: true });
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready));
  await page.evaluate(() => { localStorage.setItem('crm_guia_passo', '2'); return guiaAuto(); });
  assert.match(await page.textContent('#guiabody'), /Adicionar à tela inicial/);
  await page.click('#guiaprox');
  await page.click('#gativar');
  await page.waitForFunction(() => /Notificações ativas neste celular/.test(document.getElementById('guiabody').textContent));
  assert.equal(rpc(chamadas, 'crm_push_inscrever')[0].b.p_plataforma, 'celular');
  await ctx.close();
});

test('guia concluído não abre de novo; aparelho sem notificação abre só o passo de ativar', async () => {
  const OK = { concluido_em: '2026-12-17T10:00:00Z', push_computador: 1, push_celular: 1, etapas: { teste_recebido: { feito: true }, li_e_fiz: { feito: true } } };
  const a = await abrir({ st: OK, perm: 'granted' });
  assert.equal(await a.page.evaluate(() => guiaAuto()), false);
  await a.ctx.close();
  const b = await abrir({ st: JSON.parse(JSON.stringify(OK)), perm: 'default' });
  assert.equal(await b.page.evaluate(() => { localStorage.removeItem('crm_guia_aparelho_adiado'); return guiaAuto(); }), true);
  assert.match(await b.page.textContent('#guiatit'), /neste aparelho/);
  await b.page.click('#guiadepois');
  assert.equal(await b.page.evaluate(() => guiaAuto()), false, 'adiado neste aparelho não pergunta de novo');
  assert.equal(rpc(b.chamadas, 'crm_guia_adiar').length, 0, 'adiar no aparelho não conta como adiar o guia');
  await b.ctx.close();
});

test('sair tira o aparelho de quem saiu antes de limpar a sessão', async () => {
  const { ctx, page, chamadas } = await abrir({ perm: 'granted' });
  await page.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready));
  await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: new Uint8Array(65) }); });
  await Promise.all([page.waitForEvent('load'), page.evaluate(() => { setTimeout(sair, 0); })]);
  const rem = rpc(chamadas, 'crm_push_remover');
  assert.equal(rem.length, 1);
  assert.equal(rem[0].b.p_token, 'tok');
  await ctx.close();
});

test('clique na notificação (?notif=) marca como lida e abre o lead', async () => {
  const { ctx, page, chamadas } = await abrir({ url: '/?notif=n1&u=taquara' });
  await page.evaluate(() => { window.__aberto = null; tabLiberada = () => true; goToAlert = (t, id) => { window.__aberto = t + ':' + id; }; notifDaUrl(); });
  await page.waitForFunction(() => window.__aberto === 'leads:l1');
  assert.equal(rpc(chamadas, 'crm_notif_ler')[0].b.p_id, 'n1');
  assert.equal(await page.evaluate(() => location.search), '', 'parâmetros saem da barra');
  await ctx.close();
});

test('aviso de outra unidade não é aberto', async () => {
  const { ctx, page, chamadas } = await abrir();
  await page.evaluate(() => notifAbrir('n9', 'queimados'));
  assert.equal(rpc(chamadas, 'crm_notif_ler').length, 0);
  await ctx.close();
});

test('sw.js trata push e clique', async () => {
  const sw = fs.readFileSync(path.join(DIR, 'sw.js'), 'utf8');
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /showNotification/);
  assert.match(sw, /addEventListener\('notificationclick'/);
  assert.match(sw, /openWindow/);
});
