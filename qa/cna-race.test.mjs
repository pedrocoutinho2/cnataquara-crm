/* CNA Race (02/12/2026): tela, desafios e validacao na ficha.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] [SHOTS=/tmp] node --test qa/cna-race.test.mjs
   Mocka api: nada sai para o banco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;
const SHOTS = process.env.SHOTS;

const PAINEL = {
  mes: '2026-12-01', dia_corte: 2, pode_editar: true,
  desafios: [
    { id: 'd1', tipo: 'duelo_escolas', titulo: 'Taquara x Queimados', descricao: 'A escola que fizer mais matrículas no mês: cada consultor ganha o bônus', unidades: ['taquara', 'queimados'], premio_rs: 50, premio_base: 'por_consultor', ordem: 1 },
    { id: 'd2', tipo: 'melhor_por_escola', titulo: 'Melhor de cada escola', descricao: 'O consultor com mais matrículas em cada escola ganha o bônus', unidades: ['taquara', 'queimados', 'jardim-america'], premio_rs: 100, premio_base: 'vencedor', ordem: 2 }],
  consultores: [
    { unidade: 'taquara', nome: 'Ana', mes: 11, ant: 9, chegou_em: '2026-12-02' },
    { unidade: 'taquara', nome: 'Bruno', mes: 11, ant: 10, chegou_em: '2026-12-01' },
    { unidade: 'taquara', nome: 'Carla', mes: 4, ant: 7, chegou_em: '2026-12-01' },
    { unidade: 'queimados', nome: 'Diego', mes: 9, ant: 6, chegou_em: '2026-12-02' },
    { unidade: 'queimados', nome: 'Elisa', mes: 2, ant: 0, chegou_em: '2026-12-02' },
    { unidade: 'jardim-america', nome: 'Gabi', mes: 0, ant: 0, chegou_em: null }],
  escolas: [{ unidade: 'taquara', total: 26, chegou_em: '2026-12-02', pendentes: 3 }, { unidade: 'queimados', total: 11, chegou_em: '2026-12-02', pendentes: 0 }, { unidade: 'jardim-america', total: 0, chegou_em: null, pendentes: 0 }],
  diario: [{ unidade: 'taquara', dia: '2026-12-01', n: 12 }, { unidade: 'taquara', dia: '2026-12-02', n: 14 }, { unidade: 'queimados', dia: '2026-12-01', n: 5 }, { unidade: 'queimados', dia: '2026-12-02', n: 6 }]
};

async function abrir(w = 1440) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate((P) => {
    window.QA = { api: [] };
    window.api = async function (path, opt) {
      const b = opt && opt.body ? JSON.parse(opt.body) : null;
      QA.api.push([path, b]);
      if (path.startsWith('/crm_unidades')) return [{ slug: 'taquara', nome: 'Taquara' }, { slug: 'queimados', nome: 'Queimados' }, { slug: 'jardim-america', nome: 'Jardim América' }];
      if (path === '/rpc/race_painel') return JSON.parse(JSON.stringify(P));
      if (path === '/rpc/race_desafio_salvar') return 'novo';
      if (path === '/rpc/matricula_validar') return { id: b.p_lead, validada_em: b.p_validar ? new Date().toISOString() : null };
      return [];
    };
    document.getElementById('login').classList.add('off');
    UNIDADE = 'taquara'; currentUser = 'Pedro'; window.sessTok = () => 'tok-qa';
    USERS = [{ id: 'u1', nome: 'Pedro', admin: true, papel: 'admin', permissoes: {} }];
    tab = 'race';
  }, PAINEL);
  await page.evaluate(() => setTab('race'));
  await page.waitForSelector('.rcwrap');
  return { browser, page };
}

test('tela monta podio, duelo e cada um contra si', async () => {
  const { browser, page } = await abrir();
  const t = await page.textContent('#board');
  assert.match(t, /Desafio 2 · Melhor de cada escola/);
  assert.match(t, /Desafio 1 · Taquara x Queimados/);
  assert.match(t, /Taquara na frente por 15/);
  assert.match(t, /\+ R\$ 50 por consultor/);
  assert.match(t, /1º lugar: \+ R\$ 100/);
  assert.match(t, /empate, decide a data/);          /* Ana e Bruno com 11 */
  /* desempate por data: Bruno chegou antes, fica em 1º */
  const top = await page.$$eval('.rcpod', ps => ps[0].querySelector('.rcdeg.top .rcdn').textContent);
  assert.match(top, /Bruno/);
  assert.match(t, /Ninguém pontuou ainda/);           /* Jardim América */
  assert.match(t, /aguardando validação/);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/race-desktop.png', fullPage: true });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('podio tem um degrau por consultor da escola (ate 3)', async () => {
  const { browser, page } = await abrir();
  /* d2 lista taquara (3 consultores), queimados (2) e jardim-america (1) */
  const n = await page.$$eval('.rcpodiocard .rcpod', ps => ps.map(p => p.querySelectorAll('.rcdeg').length));
  assert.deepEqual(n.slice(0, 2), [3, 2]);
  /* com 2, o 1o lugar fica a direita e nao sobra coluna escondida */
  const q = await page.$$eval('.rcpodiocard .rcpod', ps => [...ps[1].querySelectorAll('.rcdeg')].map(d => (d.classList.contains('top') ? 'top' : '') + (d.classList.contains('vazio') ? 'vazio' : '')));
  assert.deepEqual(q, ['', 'top']);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/race-podio-2.png' });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('celular 380px sem erro', async () => {
  const { browser, page } = await abrir(380);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/race-380.png', fullPage: true });
  const larg = await page.evaluate(() => document.querySelector('.rcwrap').scrollWidth <= document.querySelector('.rcwrap').clientWidth + 2);
  assert.ok(larg, 'estoura a largura no celular');
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('novo desafio manda unidades por slug', async () => {
  const { browser, page } = await abrir();
  await page.evaluate(() => { rcDesafios(); rcDesafioForm(null); });
  await page.fill('#rcfTit', 'Teste');
  await page.fill('#rcfUn_in', 'Queimados'); await page.press('#rcfUn_in', 'Enter');
  await page.fill('#rcfUn_in', 'Taquara'); await page.press('#rcfUn_in', 'Enter');
  await page.selectOption('#rcfTipo', 'duelo_escolas');
  await page.fill('#rcfRs', '50');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/race-desafio.png' });
  await page.click('#rcfSalvar');
  await page.waitForTimeout(300);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/race_desafio_salvar'));
  assert.deepEqual(call[1].p_d.unidades, ['queimados', 'taquara']);
  assert.equal(call[1].p_d.competencia, '2026-12-01');
  assert.equal(call[1].p_token, 'tok-qa');
  await browser.close();
});

test('ficha do lead fechado mostra e grava a validacao', async () => {
  const { browser, page } = await abrir();
  await page.evaluate(() => {
    tab = 'leads';
    DATA.leads = [{ id: 'L1', nome: 'Aluno Teste', etapa: 'fechado', responsavel: 'Pedro', data_fechamento: '2026-12-01', matricula_validada_em: null }];
    openModal('L1');
  });
  assert.equal(await page.isVisible('#fValida'), true);
  assert.match(await page.textContent('#fValida'), /Validar matrícula/);
  await page.click('#fValida .dbtn');
  await page.waitForTimeout(200);
  assert.match(await page.textContent('#fValida'), /validada em/);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/matricula_validar'));
  assert.deepEqual([call[1].p_lead, call[1].p_validar], ['L1', true]);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/race-ficha.png' });
  /* trocar a etapa para outra esconde o bloco */
  await page.selectOption('#form [data-k=etapa]', 'negociacao');
  assert.equal(await page.isVisible('#fValida'), false);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});
