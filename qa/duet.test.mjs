/* Claude Duet (11/12/2026): botão no cabeçalho, conexão e aprovação de sugestões.
   Uso:  CRM_HTML=/caminho/index.html node --test qa/duet.test.mjs
   (PW_CHROME=<executável> se o Chromium do Playwright estiver em outro lugar)
   Mocka o PostgREST: nada sai para o banco. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;
const TOKEN = 'a'.repeat(64);

const SUG = [
  { id: 's1', tipo: 'interacao', resumo: 'Registrar contato (whatsapp) em Ana. Próximo contato 13/12 10:00 por whatsapp',
    motivo: 'Ela respondeu no fim de semana', status: 'pendente', criado_em: '2026-12-11T18:00:00Z',
    payload: { nota: 'Disse &lt;b&gt;sim&lt;/b&gt; &amp; pediu horário', tipo: 'whatsapp' },
    lead_id: 'l1', lead_nome: 'Ana', lead_responsavel: 'Roberta', pedido_por: 'QA' },
  { id: 's2', tipo: 'demanda', resumo: 'Criar demanda "Rever turma" para QA', status: 'pendente',
    criado_em: '2026-12-11T18:01:00Z', payload: { titulo: 'Rever turma' }, pedido_por: 'QA' },
];

async function abrir(status) {
  const browser = await chromium.launch(process.env.PW_CHROME ? { executablePath: process.env.PW_CHROME } : {});
  ABERTOS.push(browser);
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const chamadas = [];
  const json = (r, b) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(b) });
  await ctx.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort());
  await ctx.route('**/rest/v1/**', r => {
    const q = r.request();
    if (q.method() !== 'GET') chamadas.push({ t: 'rest', m: q.method(), url: q.url() });
    return json(r, []);
  });
  let lista = SUG.map(x => Object.assign({}, x));
  await ctx.route('**/rest/v1/rpc/crm_duet_*', r => {
    const q = r.request(); const nome = q.url().split('/rpc/')[1]; const b = JSON.parse(q.postData() || '{}');
    chamadas.push({ t: 'rpc', nome, b });
    if (nome === 'crm_duet_conexao_status') return json(r, Object.assign({ pendentes: lista.filter(x => x.status === 'pendente').length }, status));
    if (nome === 'crm_duet_sugestoes_listar') return json(r, lista.filter(x => b.p_status == null || x.status === b.p_status));
    if (nome === 'crm_duet_conexao_criar') { status.ativa = true; status.criado_em = '2026-12-11T18:30:00Z'; return json(r, { token: TOKEN, id: 'c1' }); }
    if (nome === 'crm_duet_conexao_revogar') { status.ativa = false; return json(r, null); }
    if (nome === 'crm_duet_sugestao_decidir') {
      lista = lista.map(x => x.id === b.p_id ? Object.assign({}, x, { status: b.p_aprovar ? 'aprovada' : 'rejeitada' }) : x);
      return json(r, { status: b.p_aprovar ? 'aprovada' : 'rejeitada' });
    }
    return json(r, {});
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page._erros = [];
  page.on('pageerror', e => page._erros.push(String(e)));
  await page.goto(FILE, { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => {
    UNIDADE = 'taquara';
    SESS = { v: 2, token: 'tok', id: 'u1', nome: 'QA', unidade: 'taquara', unidades: [{ slug: 'taquara', nome: 'Taquara' }] };
    USERS = [{ id: 'u1', nome: 'QA', admin: true, papel: 'admin', ativo: true, permissoes: {} }];
    currentUser = 'QA';
    const lg = document.getElementById('login'); if (lg) lg.style.display = 'none';
  });
  return { browser, page, chamadas };
}
const ABERTOS = [];
after(async () => { for (const b of ABERTOS) await b.close().catch(() => {}); });

test('botão aparece para admin com contador de pendentes; some para quem não pode e não tem nada', async () => {
  let { page } = await abrir({ pode: true, ativa: false });
  await page.evaluate(() => duBadge());
  await page.waitForFunction(() => document.getElementById('duetBtn').style.display === '');
  assert.equal(await page.textContent('#duetCount'), '2');
  assert.equal(await page.$eval('#duetCount', e => e.style.display), 'inline');
  ({ page } = await abrir({ pode: false, ativa: false }));
  await page.evaluate(() => { DU.st = null; });
  await page.route('**/rest/v1/rpc/crm_duet_conexao_status', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{"pode":false,"ativa":false,"pendentes":0}' }));
  await page.evaluate(() => duBadge());
  await page.waitForTimeout(300);
  assert.equal(await page.$eval('#duetBtn', e => e.style.display), 'none');
  assert.deepEqual(page._erros, []);
});

test('lista escapa HTML e mostra motivo; aprovar chama a RPC e some da fila de pendentes', async () => {
  const { page, chamadas } = await abrir({ pode: true, ativa: true, criado_em: '2026-12-10T12:00:00Z' });
  await page.evaluate(() => openDuet());
  await page.waitForSelector('#duetbody .duok');
  const txt = await page.textContent('#duetbody');
  assert.match(txt, /Ela respondeu no fim de semana/);
  assert.match(txt, /Disse <b>sim<\/b> & pediu horário/); // texto, não HTML
  assert.equal(await page.$$eval('#duetbody .dutxt b', x => x.length), 0);
  await page.click('.duok[data-id="s1"]');
  await page.waitForFunction(() => document.querySelectorAll('#duetbody .duok').length === 1);
  const d = chamadas.filter(x => x.nome === 'crm_duet_sugestao_decidir');
  assert.equal(d.length, 1);
  assert.deepEqual([d[0].b.p_id, d[0].b.p_aprovar, d[0].b.p_token], ['s1', true, 'tok']);
  assert.equal(chamadas.filter(x => x.t === 'rest' && !/\/rpc\//.test(x.url)).length, 0, 'nada de escrita direta em tabela');
  assert.deepEqual(page._erros, []);
});

test('rejeitar manda p_aprovar=false', async () => {
  const { page, chamadas } = await abrir({ pode: true, ativa: true });
  await page.evaluate(() => openDuet());
  await page.click('.duno[data-id="s2"]');
  await page.waitForFunction(() => !document.querySelector('.duno[data-id="s2"]'));
  const d = chamadas.filter(x => x.nome === 'crm_duet_sugestao_decidir');
  assert.equal(d[0].b.p_aprovar, false);
});

test('conectar mostra o link uma vez; gerar de novo pede confirmação; fechar apaga o link da tela', async () => {
  const { page, chamadas } = await abrir({ pode: true, ativa: false });
  await page.evaluate(() => openDuet());
  await page.click('#dugerar');
  await page.waitForSelector('#duurl');
  const url = await page.inputValue('#duurl');
  assert.match(url, new RegExp('/functions/v1/crm-duet-mcp/' + TOKEN + '$'));
  await page.click('#dugerar');
  assert.match(await page.textContent('#dugerar'), /Confirmar/);
  assert.equal(chamadas.filter(x => x.nome === 'crm_duet_conexao_criar').length, 1);
  await page.evaluate(() => closeDuet());
  await page.evaluate(() => openDuet());
  await page.waitForSelector('#dugerar');
  assert.equal(await page.$('#duurl'), null);
  await page.click('#durevogar');
  await page.click('#durevogar');
  await page.waitForFunction(() => !document.getElementById('durevogar'));
  assert.equal(chamadas.filter(x => x.nome === 'crm_duet_conexao_revogar').length, 1);
  assert.deepEqual(page._erros, []);
});

test('quem não é admin não vê a seção de conexão', async () => {
  const { page } = await abrir({ pode: false, ativa: false });
  await page.evaluate(() => openDuet());
  await page.waitForSelector('#duetbody .duok');
  assert.equal(await page.$('#dugerar'), null);
});
