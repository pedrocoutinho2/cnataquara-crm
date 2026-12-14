/* Indicações no CRM (08/12/2026): indicados, quem indicou e descontos, badge e menu.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/caminho/do/chrome] [SHOTS=/tmp] node --test qa/indicacoes.test.mjs
   Mocka api: nada sai para o banco. */
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;
const SHOTS = process.env.SHOTS;
/* teste que falha antes do close nao pode deixar o Chrome aberto e o processo pendurado */
const ABERTOS = [];
after(() => Promise.all(ABERTOS.map(b => b.close().catch(() => {}))));

const IND = {
  indicados: [
    { id: 'i1', nome: 'Indicado A', whatsapp: '21911112222', indicante: 'Resp Um', indicante_publico: 'responsavel', criado_em: '2026-12-16T10:00:00+00:00', lead_id: 'L1', etapa: 'novo', consultor: 'Camila', matricula_validada_em: null, lead_preexistente: false, duplicada: false },
    { id: 'i2', nome: 'Indicado <b>B</b>', whatsapp: '21933334444', indicante: 'Resp Um', indicante_publico: null, criado_em: '2026-12-15T10:00:00+00:00', lead_id: 'L2', etapa: 'fechado', consultor: 'Marlon', matricula_validada_em: '2026-12-18T10:00:00+00:00', lead_preexistente: true, duplicada: false },
    { id: 'i3', nome: 'Indicado C', whatsapp: '21955556666', indicante: 'Aluno Dois', indicante_publico: 'aluno', criado_em: '2026-12-14T10:00:00+00:00', lead_id: 'L3', etapa: 'experimental', consultor: 'Camila', matricula_validada_em: null, lead_preexistente: false, duplicada: true }],
  indicantes: [
    { chave: '21-1', nome: 'Resp Um', publico: 'responsavel', whatsapp: '21900000001', indicacoes: 5, matriculas: 5, no_ciclo: 0,
      a_aplicar: [{ id: 'd1', percentual: 10, n_no_ciclo: 4, lead: 'Indicado X', criado_em: '2026-12-10T10:00:00+00:00' }, { id: 'd2', percentual: 100, n_no_ciclo: 5, lead: 'Indicado B', criado_em: '2026-12-18T10:00:00+00:00' }],
      percentual_proxima: 100 },
    { chave: '21-2', nome: 'Aluno Dois', publico: 'aluno', whatsapp: '21900000002', indicacoes: 1, matriculas: 1, no_ciclo: 1,
      a_aplicar: [{ id: 'd3', percentual: 10, n_no_ciclo: 1, lead: 'Indicado Y', criado_em: '2026-12-12T10:00:00+00:00' }], percentual_proxima: 10 },
    { chave: '21-3', nome: 'Resp Três', publico: null, whatsapp: '21900000003', indicacoes: 2, matriculas: 0, no_ciclo: 0, a_aplicar: [], percentual_proxima: 0 }]
};

async function abrir({ w = 1440, tema = 'light', user, perms } = {}) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  ABERTOS.push(browser);
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate(({ D, tema, user, perms }) => {
    document.documentElement.setAttribute('data-theme', tema);
    window.QA = { api: [], lead: null };
    window.api = async function (path, opt) {
      const b = opt && opt.body ? JSON.parse(opt.body) : null;
      QA.api.push([path, b]);
      if (path === '/rpc/pesq_crm_indicacoes') return JSON.parse(JSON.stringify(D));
      if (path === '/rpc/pesq_crm_desconto_aplicado') return b.p_ids.length;
      if (path === '/rpc/pesq_crm_telefones') return [];
      return [];
    };
    window.goToAlert = (t, id) => { QA.lead = [t, id]; };
    document.getElementById('login').classList.add('off');
    UNIDADE = 'taquara'; currentUser = 'Pedro'; window.sessTok = () => 'tok-qa';
    USERS = [user || { id: 'u1', nome: 'Pedro', admin: true, papel: 'admin', permissoes: {} }];
    RESP = USERS.map(u => u.nome);
    PAPELPERM = perms || {};
    aplicarPermsNav();
  }, { D: IND, tema, user, perms });
  return { browser, page };
}
async function tela(o) {
  const r = await abrir(o);
  await r.page.evaluate(() => setTab('indicacoes'));
  await r.page.waitForSelector('.pswrap');
  return r;
}

test('aba Indicados: etapa, marcas e ficha do lead', async () => {
  const { browser, page } = await tela();
  const t = await page.textContent('#board');
  assert.match(t, /3Indicados/);
  assert.match(t, /vindos de 3 pessoas/);
  assert.match(t, /1Em atendimento/);
  assert.match(t, /1Matriculados/);
  assert.match(t, /3Descontos a aplicar/);
  assert.match(t, /Novo lead/);
  assert.match(t, /Matriculado/);
  assert.match(t, /Experimental \/ Teste/);
  assert.match(t, /já era lead/);
  assert.match(t, /indicação repetida/);
  assert.match(t, /Indicado <b>B<\/b>/);                       /* nome escapado */
  assert.equal(await page.$('#board td b'), null);
  assert.doesNotMatch(t, /[—–]/);
  await page.click('tr[data-pilead="L3"]');
  assert.deepEqual(await page.evaluate(() => QA.lead), ['leads', 'L3']);
  /* badge do menu com os descontos a aplicar */
  assert.equal(await page.textContent('#nbIndicacoes'), '3');
  assert.equal(await page.evaluate(() => document.getElementById('nbIndicacoes').classList.contains('on')), true);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/indicacoes-indicados.png', fullPage: true });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('aba Quem indicou: ciclo, desconto e Aplicado no Box', async () => {
  const { browser, page } = await tela();
  await page.click('[data-pia="descontos"]');
  const t = await page.textContent('#board');
  assert.match(t, /5 de 5 matrículas · 1 ciclo completo/);
  assert.match(t, /100% na próxima parcela/);
  assert.match(t, /1 de 5 matrículas/);
  assert.match(t, /10% na próxima parcela/);
  assert.match(t, /Nada a aplicar/);
  assert.match(t, /100% pela matrícula de Indicado B \(5ª do ciclo/);
  /* quem tem desconto vem primeiro; quem não tem não ganha botão */
  const nomes = await page.$$eval('.pipe .pipq b', bs => bs.map(b => b.textContent));
  assert.deepEqual(nomes, ['Resp Um', 'Aluno Dois', 'Resp Três']);
  assert.equal(await page.$$eval('[data-piap]', bs => bs.length), 2);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/indicacoes-descontos.png', fullPage: true });
  const bt = await page.$('.pipe [data-piap]');
  await bt.click();
  await page.waitForTimeout(200);
  const calls = await page.evaluate(() => QA.api.filter(x => x[0] === '/rpc/pesq_crm_desconto_aplicado'));
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0][1].p_ids, ['d1', 'd2']);
  assert.equal(calls[0][1].p_token, 'tok-qa');
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('sem módulo de leads o indicado não abre ficha; ver não aplica desconto', async () => {
  const { browser, page } = await tela({ user: { id: 'u2', nome: 'Pedro', papel: 'secretaria', permissoes: { indicacoes: 'ver' } }, perms: {} });
  assert.equal(await page.$('tr[data-pilead]'), null);
  await page.click('[data-pia="descontos"]');
  assert.equal(await page.$('[data-piap]'), null);
  await browser.close();
});

test('menu escondido para quem não tem indicações', async () => {
  const { browser, page } = await abrir({ user: { id: 'u3', nome: 'Pedro', papel: 'pedagogico', permissoes: {} }, perms: { pedagogico: { leads: 'ver' } } });
  const vis = await page.evaluate(() => document.querySelector('#snav a[data-t="indicacoes"]').style.display !== 'none');
  assert.equal(vis, false);
  await page.evaluate(() => setTab('indicacoes'));
  assert.notEqual(await page.evaluate(() => tab), 'indicacoes');
  await browser.close();
});

test('CSV das indicações', async () => {
  const { browser, page } = await tela();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#piCsv')]);
  const fs = await import('node:fs');
  const txt = fs.readFileSync(await dl.path(), 'utf8');
  assert.match(txt, /Indicado;WhatsApp;Indicado por;Quem indicou é;Etapa no funil/);
  assert.match(txt, /"Indicado C";"\(21\) 9 5555-6666";"Aluno Dois";"Aluno";"Experimental \/ Teste"/);
  assert.match(txt, /"Indicado A";"[^"]*";"Resp Um";"Responsável";/);
  assert.match(txt, /"Indicado <b>B<\/b>";"[^"]*";"Resp Um";"Não informado";/);
  assert.match(txt, /"sim"/);
  await browser.close();
});

for (const [w, tema] of [[380, 'light'], [380, 'dark'], [1440, 'dark']]) {
  test(`indicações em ${w}px, tema ${tema}`, async () => {
    const { browser, page } = await tela({ w, tema });
    const cabe = () => page.evaluate(() => { const b = document.querySelector('.pswrap'); return b.scrollWidth <= b.clientWidth + 2 && document.documentElement.scrollWidth <= window.innerWidth + 2; });
    assert.ok(await cabe(), 'indicados estoura a largura');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/indicacoes-${w}-${tema}.png`, fullPage: true });
    await page.click('[data-pia="descontos"]');
    assert.ok(await cabe(), 'descontos estoura a largura');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/indicacoes-descontos-${w}-${tema}.png`, fullPage: true });
    assert.deepEqual(page._erros || [], []);
    await browser.close();
  });
}

test('tipo de quem indicou nas duas abas (14/12/2026)', async () => {
  const { browser, page } = await tela();
  const tipos = await page.$$eval('tr[data-pilead]', trs => trs.map(tr => tr.querySelector('td[data-l="Indicado por"]').textContent));
  assert.deepEqual(tipos, ['Resp UmResponsável', 'Resp UmNão informado', 'Aluno DoisAluno']);
  await page.click('[data-pia="descontos"]');
  const q = await page.$$eval('.pipe .pipq span', ss => ss.map(s => s.textContent));
  assert.match(q[0], /^Responsável · 5 indicados/);
  assert.match(q[1], /^Aluno · 1 indicado/);
  assert.match(q[2], /^Não informado · 2 indicados/);
  assert.doesNotMatch(await page.textContent('#board'), /[—–]/);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});
