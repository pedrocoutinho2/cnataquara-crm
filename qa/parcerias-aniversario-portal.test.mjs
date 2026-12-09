/* Parcerias: contatos com aniversário, brinde, contrato e portal de benefícios (09/12/2026).
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] [SHOTS=/tmp] node --test qa/parcerias-aniversario-portal.test.mjs
   Mocka parcRpc e waFn: nada sai para o banco. A página /clube/ é testada com a RPC interceptada. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;
const CLUBE = pathToFileURL(path.join(path.dirname(HTML), 'clube', 'index.html')).href;
const SHOTS = process.env.SHOTS || '';
const hoje = new Date().toISOString().slice(0, 10);

const PARC = [{
  id: 'p1', tipo: 'empresa', nome: 'Padaria Bom Dia', endereco: 'Rua A, 10', contato_nome: 'Carla', contato_funcao: 'Gerente',
  telefone: '21999990000', email: '', divulgacao: 'digital', obs: '', status: 'ativo', responsavel_id: null, responsavel: null,
  contatos: [
    { id: 'c1', nome: 'Carla', funcao: 'Gerente', telefone: '21999990000', email: '', nasc_dia: 10, nasc_mes: 12, nasc_ano: 1980, principal: true },
    { id: 'c2', nome: 'Rui', funcao: 'Dono', telefone: '', email: '', nasc_dia: null, nasc_mes: null, nasc_ano: null, principal: false }],
  arquivos: [{ id: 'a1', tipo: 'contrato', nome: 'contrato.pdf', tamanho: 120000, vigencia_fim: '2020-01-01', enviado_por: 'Pedro', enviado_em: '2026-12-01T10:00:00Z' }],
  portal: { publicar: true, beneficio: '10% no café da manhã', para_quem: 'Alunos CNA', categoria: 'Alimentação', descricao: '', como_usar: '',
    validade: null, logo_path: null, endereco: '', whatsapp: '', instagram: '', site: '', ordem: 0 },
}];

async function abrir() {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate(({ PARC, hoje }) => {
    window.QA = { rpc: [] };
    window.parcRpc = async function (nome, args) {
      QA.rpc.push([nome, args ? JSON.parse(JSON.stringify(args)) : null]);
      if (nome === 'parceiros_lista') return JSON.parse(JSON.stringify(PARC));
      if (nome === 'parceiros_aniversarios') return [{ contato_id: 'c1', nome: 'Carla', funcao: 'Gerente', telefone: '21999990000',
        parceiro_id: 'p1', parceiro: 'Padaria Bom Dia', tipo: 'empresa', data: hoje, dias: 0, ano: +hoje.slice(0, 4), idade: 46, brinde: null }];
      if (nome === 'parceiros_salvar') return 'p1';
      return null;
    };
    window.loadParcOpcoes = async function () { };
    window.podeEditar = () => true; window.podeVer = () => true;
    UNIDADE = 'taquara';
  }, { PARC, hoje });
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; tab = 'parceiros'; window.sessTok = () => 'tok-qa';
    return openParceiros();
  });
  await page.waitForSelector('[data-pc="p1"]');
  return { browser, page };
}

test('lista mostra contatos extras, contrato vencido, portal e selo de aniversários', async () => {
  const { browser, page } = await abrir();
  try {
    const row = await page.textContent('[data-pc="p1"]');
    assert.match(row, /\+1 contato/);
    assert.match(row, /Contrato vencido/);
    assert.match(row, /Portal/);
    assert.match(await page.textContent('#pcAniv'), /Aniversários\s*1/);
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('modal: contatos com aniversário, novo contato e portal vão no parceiros_salvar', async () => {
  const { browser, page } = await abrir();
  try {
    await page.click('[data-pc="p1"]');
    await page.click('[data-pca="contatos"]');
    assert.equal(await page.locator('#pcContList [data-ci]').count(), 2);
    assert.equal(await page.inputValue('[data-ci="0"] [data-cf="nasc_dia"]'), '10');
    assert.equal(await page.inputValue('[data-ci="0"] [data-cf="nasc_mes"]'), '12');
    if (SHOTS) await page.screenshot({ path: SHOTS + '/parc-contatos.png' });
    await page.click('#pcContAdd');
    await page.fill('[data-ci="2"] [data-cf="nome"]', 'Bia');
    await page.selectOption('[data-ci="2"] [data-cf="nasc_dia"]', '5');
    await page.selectOption('[data-ci="2"] [data-cf="nasc_mes"]', '3');
    await page.click('[data-cprin="2"]');
    assert.equal(await page.inputValue('[data-ci="0"] [data-cf="nome"]'), 'Bia', 'Bia virou principal');
    await page.click('[data-pca="portal"]');
    await page.fill('#pc_ben', '15% no café');
    if (SHOTS) await page.screenshot({ path: SHOTS + '/parc-portal.png' });
    await page.click('[data-pca="contrato"]');
    assert.match(await page.textContent('#pcArqBox'), /contrato\.pdf/);
    assert.match(await page.textContent('#pcArqBox'), /Vencido/);
    if (SHOTS) await page.screenshot({ path: SHOTS + '/parc-contrato.png' });
    await page.click('#pc_save');
    await page.waitForFunction(() => QA.rpc.some(r => r[0] === 'parceiros_salvar'));
    const p = await page.evaluate(() => QA.rpc.find(r => r[0] === 'parceiros_salvar')[1].p);
    assert.equal(p.contatos.length, 3);
    assert.deepEqual(p.contatos.map(c => c.nome), ['Bia', 'Carla', 'Rui']);
    assert.equal(p.contatos[0].nasc_dia, 5); assert.equal(p.contatos[0].nasc_mes, 3); assert.equal(p.contatos[0].nasc_ano, '');
    assert.equal(p.contatos[1].id, 'c1'); assert.equal(p.contatos[1].nasc_ano, 1980);
    assert.equal(p.contato_nome, 'Bia');
    assert.equal(p.portal.beneficio, '15% no café');
    assert.equal(p.portal.publicar, true);
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('aniversário com dia sem mês não salva e avisa', async () => {
  const { browser, page } = await abrir();
  try {
    await page.click('[data-pc="p1"]');
    await page.click('[data-pca="contatos"]');
    await page.selectOption('[data-ci="1"] [data-cf="nasc_dia"]', '7');
    await page.click('#pc_save');
    await page.waitForTimeout(200);
    assert.match(await page.textContent('#toast'), /Rui: escolha dia e mês/);
    assert.equal(await page.evaluate(() => QA.rpc.filter(r => r[0] === 'parceiros_salvar').length), 0);
  } finally { await browser.close(); }
});

test('Início: alerta de aniversário e botão de brinde', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => { document.getElementById('board').innerHTML = '<div id="anivHome"></div>'; return anivHomeFill(); });
    assert.match(await page.textContent('#anivHome'), /1 aniversário de parceiro \(1 hoje\)/);
    assert.match(await page.textContent('#anivHome'), /Carla/);
    assert.match(await page.textContent('#anivHome'), /faz 46 anos/);
    if (SHOTS) await page.screenshot({ path: SHOTS + '/parc-inicio.png', clip: { x: 0, y: 0, width: 1280, height: 400 } });
    await page.click('#anivHome [data-brk="c1"]');
    await page.waitForFunction(() => QA.rpc.some(r => r[0] === 'parceiros_brinde_marcar'));
    const a = await page.evaluate(() => QA.rpc.find(r => r[0] === 'parceiros_brinde_marcar')[1]);
    assert.equal(a.p_contato_id, 'c1'); assert.equal(a.p_entregue, true); assert.equal(a.p_ano, +hoje.slice(0, 4));
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('portal público: só o que a RPC devolve, com busca e categorias', async () => {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  try {
    const ctx = await browser.newContext({ viewport: { width: 1200, height: 900 } });
    let pedido = null;
    await ctx.route('**/rest/v1/rpc/portal_parceiros', r => { pedido = r.request().postDataJSON(); r.fulfill({ status: 200, contentType: 'application/json',
      body: JSON.stringify({ ok: true, unidade: { slug: 'taquara', nome: 'Taquara' }, parceiros: [
        { id: 'p1', nome: 'Padaria Bom Dia', categoria: 'Alimentação', beneficio: '10% no *café da manhã*', para_quem: 'Alunos CNA e familiares',
          descricao: 'Pães artesanais e café.', como_usar: 'Mostre a carteirinha CNA no caixa.', validade: '2027-06-30', endereco: 'Rua A, 10, Taquara',
          whatsapp: '21999990000', instagram: '@padariabomdia', site: '' },
        { id: 'p2', nome: 'Academia Forte', categoria: 'Esporte e lazer', beneficio: 'Isenção da matrícula', para_quem: 'Alunos CNA' }] }) }); });
    await ctx.route('**/fonts.googleapis.com/**', r => r.abort());
    const page = await ctx.newPage();
    const erros = []; page.on('pageerror', e => erros.push(String(e)));
    await page.goto(CLUBE + '?u=taquara');
    await page.waitForSelector('.card');
    assert.deepEqual(pedido, { p_unidade: 'taquara' });
    assert.equal(await page.locator('.card').count(), 2);
    assert.match(await page.textContent('h1'), /CNA Taquara/);
    assert.equal(await page.locator('.ben b').first().textContent(), 'café da manhã');
    if (SHOTS) await page.screenshot({ path: SHOTS + '/clube-desktop.png', fullPage: true });
    await page.click('[data-c="Esporte e lazer"]');
    assert.equal(await page.locator('.card').count(), 1);
    await page.click('[data-c=""]');
    await page.fill('#q', 'padaria');
    assert.equal(await page.locator('.card').count(), 1);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.fill('#q', '');
    if (SHOTS) await page.screenshot({ path: SHOTS + '/clube-celular.png', fullPage: true });
    await page.goto(CLUBE);
    assert.match(await page.textContent('#lista'), /Link incompleto/);
    assert.deepEqual(erros, []);
  } finally { await browser.close(); }
});
