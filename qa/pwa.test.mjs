/* PWA do CRM (16/12/2026): app instalável + consulta sem internet.
   Uso:  CRM_DIR=/caminho/do/repo node --test qa/pwa.test.mjs
   Sobe um servidor http local (SW e IndexedDB precisam de origem http/localhost).
   O PostgREST é mockado: nada sai para o banco. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const DIR = process.env.CRM_DIR;
if (!DIR) throw new Error('defina CRM_DIR com a pasta do repo (index.html, sw.js, manifest, icons/)');

const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.png': 'image/png',
  '.webmanifest': 'application/manifest+json' };
let marca = '';
const srv = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const f = path.join(DIR, p);
  if (!f.startsWith(path.resolve(DIR)) || !fs.existsSync(f)) { res.writeHead(404); return res.end('404'); }
  let corpo = fs.readFileSync(f);
  if (p === '/index.html' && marca) {
    const t = corpo.toString('utf8'), i = t.lastIndexOf('</body>');
    corpo = Buffer.from(t.slice(0, i) + `<i id="marca">${marca}</i>` + t.slice(i));
  }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(f)] || 'application/octet-stream' });
  res.end(corpo);
});
await new Promise(r => srv.listen(0, '127.0.0.1', r));
const BASE = `http://localhost:${srv.address().port}`;
const browser = await chromium.launch();
after(async () => { await browser.close(); srv.close(); });

const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
const LEADS = [{ id: 'l1', nome: 'Ana', etapa: 'novo', unidade: 'taquara' }, { id: 'l2', nome: 'Bia', etapa: 'respondeu', unidade: 'taquara' }];
const CONVS = Array.from({ length: 25 }, (_, i) => ({ id: 'c' + i, nome: 'Contato ' + i }));

async function abrir({ comSW = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const chamadas = [];
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route(/evo\.cnataquara|functions\/v1/, r => r.abort());
  await ctx.route('**/rest/v1/**', r => {
    const q = r.request(), u = q.url();
    chamadas.push({ m: q.method(), u, b: q.postData() });
    if (/\/rpc\/crm_wa_conversas_listar/.test(u)) return json(r, CONVS);
    if (/\/rpc\/crm_wa_mensagens_listar/.test(u)) { const b = JSON.parse(q.postData()); return json(r, [{ id: 'm-' + b.p_conversa_id, texto: 'oi' }]); }
    if (/\/rpc\//.test(u)) return json(r, { ok: true });
    if (/\/crm_leads\?/.test(u) && q.method() === 'GET') return json(r, /offset=0/.test(u) ? LEADS : []);
    if (q.method() !== 'GET') return json(r, [{}]);
    return json(r, []);
  });
  const page = await ctx.newPage();
  page._erros = [];
  page.on('pageerror', e => page._erros.push(String(e)));
  await page.goto(BASE + '/');
  if (comSW) {
    await page.evaluate(() => navigator.serviceWorker.ready);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) await page.reload();
  }
  return { ctx, page, chamadas };
}
/* sessão fake, sem passar pelo login */
const logar = (page, id = 'u1', unid = 'taquara') => page.evaluate(([id, unid]) => {
  SESS = { v: 2, token: 'tok-' + id, id, nome: 'QA', email: 'qa@x', unidade: unid, unidades: [{ slug: unid, nome: unid }] };
  UNIDADE = unid;
}, [id, unid]);

/* ---------------- app instalável ---------------- */
test('manifest válido e ícones respondem', async () => {
  const { ctx, page } = await abrir();
  const href = await page.getAttribute('link[rel="manifest"]', 'href');
  const m = await (await page.request.get(BASE + href)).json();
  assert.equal(m.display, 'standalone');
  assert.equal(m.start_url, '/');
  assert.ok(m.icons.some(i => i.sizes === '512x512' && i.purpose === 'maskable'));
  for (const i of m.icons) assert.equal((await page.request.get(BASE + i.src)).status(), 200, i.src);
  for (const sel of ['link[rel="apple-touch-icon"]', 'link[rel="icon"]'])
    assert.equal((await page.request.get(BASE + await page.getAttribute(sel, 'href'))).status(), 200, sel);
  await ctx.close();
});

test('SW controla a página e a tela vem da rede (deploy novo no primeiro reload)', async () => {
  const { ctx, page } = await abrir();
  assert.ok(await page.evaluate(() => !!navigator.serviceWorker.controller));
  marca = 'v2-' + Date.now();
  await page.reload();
  assert.equal(await page.textContent('#marca'), marca);
  marca = '';
  await ctx.close();
});

test('cache do SW só tem casca, fontes e ícones; nada do Supabase', async () => {
  const { ctx, page } = await abrir();
  const urls = await page.evaluate(async () => {
    const out = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(r.url);
    return out;
  });
  assert.ok(urls.length > 0);
  for (const u of urls) assert.ok(u.startsWith(BASE) && !/supabase/.test(u), 'origem inesperada: ' + u);
  await ctx.close();
});

test('/clube/ não é atendido pelo SW', async () => {
  const { ctx, page } = await abrir();
  await ctx.setOffline(true);
  await assert.rejects(page.goto(BASE + '/clube/'));
  await ctx.close();
});

test('sem internet e sem cópia: casca abre e avisa', async () => {
  const { ctx, page } = await abrir();
  await page.evaluate(() => localStorage.setItem('crmSessao', JSON.stringify({ v: 2, token: 't', id: 'u9', nome: 'X', unidade: 'taquara', unidades: [] })));
  await ctx.setOffline(true);
  await page.reload();
  await page.waitForFunction(() => /Sem internet e sem dados guardados/.test(document.getElementById('lerr').textContent));
  await ctx.close();
});

/* ---------------- consulta sem internet ---------------- */
test('leitura online fica guardada e volta sem internet, com a faixa no topo', async () => {
  const { ctx, page } = await abrir();
  await logar(page);
  const on = await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc'));
  assert.equal(on.length, 2);
  await page.waitForTimeout(300);
  await ctx.setOffline(true);
  const off = await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc'));
  assert.deepEqual(off, on);
  assert.ok(await page.evaluate(() => document.getElementById('offbar').classList.contains('on')));
  assert.match(await page.textContent('#offbar'), /Sem internet\. Consulta com dados de \d\d\/\d\d \d\d:\d\d/);
  await ctx.setOffline(false);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  assert.ok(!(await page.evaluate(() => document.getElementById('offbar').classList.contains('on'))));
  assert.deepEqual(page._erros, []);
  await ctx.close();
});

test('escrita sem internet falha com "Sem internet" e nada é enfileirado', async () => {
  const { ctx, page, chamadas } = await abrir();
  await logar(page);
  await ctx.setOffline(true);
  const e = await page.evaluate(() => api('/crm_leads?id=eq.l1', { method: 'PATCH', body: JSON.stringify({ etapa: 'fechado' }) }).then(() => null, x => x.code));
  assert.equal(e, 'sem_internet');
  await ctx.setOffline(false);
  await page.waitForTimeout(500);
  assert.equal(chamadas.filter(c => c.m === 'PATCH').length, 0);
  await ctx.close();
});

test('RPC de leitura guarda sem o token; RPC fora da lista não é guardada', async () => {
  const { ctx, page } = await abrir();
  await logar(page);
  await page.evaluate(() => waRpc('crm_wa_mensagens_listar', { p_conversa_id: 'c1', p_limite: 400 }));
  await page.evaluate(() => api('/rpc/crm_fechar_dia', { method: 'POST', body: JSON.stringify({ p_unidade: 'taquara' }) }));
  await page.waitForTimeout(300);
  const chaves = await page.evaluate(() => offDb().then(db => new Promise(ok => { const q = db.transaction('r').objectStore('r').getAllKeys(); q.onsuccess = () => ok(q.result); })));
  assert.equal(chaves.length, 1);
  assert.ok(chaves[0].includes('crm_wa_mensagens_listar') && !chaves[0].includes('tok-'));
  /* outro token da mesma pessoa (login novo) ainda encontra a cópia */
  await page.evaluate(() => { SESS.token = 'outro'; });
  await ctx.setOffline(true);
  const r = await page.evaluate(() => waRpc('crm_wa_mensagens_listar', { p_conversa_id: 'c1', p_limite: 400 }));
  assert.equal(r[0].id, 'm-c1');
  await ctx.close();
});

test('cópia é separada por pessoa e por unidade', async () => {
  const { ctx, page } = await abrir();
  await logar(page, 'u1', 'taquara');
  await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc'));
  await page.waitForTimeout(300);
  await ctx.setOffline(true);
  await logar(page, 'u2', 'taquara');
  assert.equal(await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc').then(() => 'veio', e => e.code)), 'sem_internet');
  await logar(page, 'u1', 'queimados');
  assert.equal(await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc').then(() => 'veio', e => e.code)), 'sem_internet');
  await ctx.close();
});

test('cópia com mais de 7 dias é ignorada', async () => {
  const { ctx, page } = await abrir();
  await logar(page);
  await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc'));
  await page.waitForTimeout(300);
  await page.evaluate(() => offDb().then(db => new Promise(ok => {
    const st = db.transaction('r', 'readwrite').objectStore('r');
    st.getAll().onsuccess = e => { e.target.result.forEach(v => { v.t -= 8 * 864e5; st.put(v); }); ok(); };
  })));
  await ctx.setOffline(true);
  assert.equal(await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc').then(() => 'veio', e => e.code)), 'sem_internet');
  await ctx.close();
});

test('sessão encerrada apaga a cópia do aparelho', async () => {
  const { ctx, page } = await abrir();
  await logar(page);
  await page.evaluate(() => fetchTodos('/crm_leads?select=*&order=nome.asc'));
  await page.waitForTimeout(300);
  await page.evaluate(() => { sessLimpar(); return new Promise(r => setTimeout(r, 300)); });
  const bancos = await page.evaluate(() => indexedDB.databases().then(l => l.map(d => d.name)));
  assert.ok(!bancos.includes('crm_offline'));
  await ctx.close();
});

test('preparo: só módulos liberados; funil, conversas e mensagens das 20 mais recentes', async () => {
  const { ctx, page, chamadas } = await abrir();
  await logar(page);
  await page.evaluate(() => {
    safeDel('crmOffPrep');
    window.tabLiberada = t => t === 'leads' || t === 'conversas';
  });
  await page.evaluate(() => offPreparar());
  await page.waitForTimeout(300);
  const msgs = chamadas.filter(c => /crm_wa_mensagens_listar/.test(c.u)).map(c => JSON.parse(c.b).p_conversa_id);
  assert.deepEqual(msgs, CONVS.slice(0, 20).map(c => c.id));
  assert.ok(chamadas.some(c => /\/crm_leads\?/.test(c.u)));
  assert.ok(!chamadas.some(c => /crm_turmas|crm_precos/.test(c.u)), 'baixou módulo não liberado');
  /* segunda chamada dentro de 30 min não baixa de novo */
  const n = chamadas.length;
  await page.evaluate(() => offPreparar());
  assert.equal(chamadas.length, n);
  /* sem internet, conversa preparada abre */
  await ctx.setOffline(true);
  const r = await page.evaluate(() => waRpc('crm_wa_mensagens_listar', { p_conversa_id: 'c7', p_limite: 400 }));
  assert.equal(r[0].id, 'm-c7');
  await ctx.close();
});
