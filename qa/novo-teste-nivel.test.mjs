/* Novo teste de nivel pela tela Testes de nivel (01/12/2026).
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] node --test qa/novo-teste-nivel.test.mjs
   Mocka api(): nada sai para o banco. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;

async function abrir(cfg = {}) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate((cfg) => {
    window.QA = { api: [] };
    const amanha = new Date(Date.now() + 86400000 * 2).toISOString().slice(0, 10);
    window.api = async function (path, opt) {
      const body = opt && opt.body ? JSON.parse(opt.body) : null;
      QA.api.push([path, opt && opt.method, body]);
      if (path.startsWith('/crm_configs?select=chave,valor&chave=in.(tn_aplicadores')) return [
        { chave: 'tn_aplicadores', valor: '["taquara@cna.com.br","izabelle.taquara@cna.com.br","ped.taquara@cna.com.br"]' },
        { chave: 'tn_convidados', valor: '["acompanha@exemplo.com"]' }];
      if (path === '/rpc/crm_tn_disponibilidade') {
        if (body.p_aplicador && body.p_aplicador !== 'Izabelle') return [];
        return [{ data: amanha, hora_inicio: '14:00:00', hora_fim: '14:40:00', duracao_min: 40, modalidade: 'presencial', aplicador: 'Izabelle' }];
      }
      if (path === '/rpc/crm_wa_chave') { const d = body.p_num.replace(/\D/g, ''); return d.slice(0, 2) + d.slice(-8); }
      if (path.startsWith('/crm_leads?wa_chave')) return cfg.lead ? [cfg.lead] : [];
      if (path === '/crm_leads' && opt.method === 'POST') return [Object.assign({ id: 'Lnovo' }, body)];
      if (path.startsWith('/crm_leads?id=eq.') && opt.method === 'PATCH') return [{ id: path.split('eq.')[1], etapa: body.etapa }];
      if (path.startsWith('/crm_tn_agendamentos?select=*&lead_id')) return [];
      if (path.startsWith('/crm_leads?select=id,nome,whatsapp,responsavel&etapa=eq.experimental')) return [   /* fetchTodos acrescenta order/limit/offset */
        { id: 'E1', nome: 'Sem Teste', responsavel: 'Roberta' }, { id: 'E2', nome: 'Com Teste', responsavel: 'Roberta' },
        { id: 'E3', nome: 'De Outra', responsavel: 'Patrick' }];
      if (path.startsWith('/crm_tn_agendamentos?select=lead_id&status=neq.cancelado')) return [{ lead_id: 'E2' }];
      if (path === '/rpc/crm_tn_agendar') return { id: 'A1', lead_id: body.p_lead_id, data: body.p_data, hora_inicio: body.p_hora_inicio,
        hora_fim: '15:00', aplicador: body.p_aplicador, modalidade: body.p_modalidade || 'presencial', email: body.p_email, nome_aluno: 'X' };
      if (path === '/crm_agenda_eventos' && opt.method === 'POST') return [Object.assign({ id: 'E1' }, body)];
      return [];
    };
    window.agdSyncEvento = async () => null;
    window.QA_loadAlerts = window.loadAlerts;
    window.loadAlerts = () => {};
    QA.amanha = amanha;
  }, cfg);
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    currentUser = 'Roberta'; tab = 'testes';
    USERS = [
      { id: 'u1', nome: 'Pedro', email: 'taquara@cna.com.br', papel: 'admin', admin: true },
      { id: 'u2', nome: 'Izabelle', email: 'izabelle.taquara@cna.com.br', email_agenda: 'izabelle.agenda@exemplo.com', papel: 'pedagogico' },
      { id: 'u3', nome: 'Marianna', email: 'ped.taquara@cna.com.br', email_agenda: 'marianna.agenda@exemplo.com', papel: 'coordenacao' },
      { id: 'u4', nome: 'Roberta', email: 'roberta.taquara@cna.com.br', papel: 'comercial' }];
    RESP = USERS.map(u => u.nome);
    window.podeEditar = () => false;
    return openTestes();
  });
  await page.waitForSelector('#tnNovo');
  return { browser, page };
}

async function iniciar(page, num, nome) {
  await page.click('#tnNovo');
  await page.fill('#tnn_wa', num);
  await page.locator('#tnn_wa').blur();
  await page.waitForTimeout(150);
  if (nome) await page.fill('#tnn_nome', nome);
  await page.click('#tnn_ok');
  await page.waitForSelector('.tnchip[data-ap]');
}
const agendar = q => q.api.find(a => a[0] === '/rpc/crm_tn_agendar');
const evento = q => q.api.find(a => a[0] === '/crm_agenda_eventos');

test('botão aparece para quem só vê; quem aplica vem da config', async () => {
  const { browser, page } = await abrir();
  try {
    await iniciar(page, '21 97777-1111', 'Lia');
    const chips = await page.$$eval('.tnchip[data-ap]', b => b.map(x => x.textContent));
    assert.deepEqual(chips, ['Qualquer um da grade', 'Pedro', 'Izabelle', 'Marianna']);
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('lead novo + Pedro em outro horário: cria a ficha em teste e convida Pedro', async () => {
  const { browser, page } = await abrir();
  try {
    await iniciar(page, '21 97777-1111', 'Lia Nova');
    await page.click('.tnchip[data-ap="Pedro"]');
    await page.waitForSelector('#tn_ldata');
    const amanha = await page.evaluate(() => QA.amanha);
    await page.fill('#tn_ldata', amanha);
    await page.fill('#tn_lhora', '18:30');
    await page.click('#tn_ok');
    await page.waitForFunction(() => QA.api.some(a => a[0] === '/crm_agenda_eventos'));
    const q = await page.evaluate(() => QA);
    const post = q.api.find(a => a[0] === '/crm_leads' && a[1] === 'POST');
    assert.equal(post[2].etapa, 'experimental');
    assert.equal(post[2].nome, 'Lia Nova');
    const ag = agendar(q)[2];
    assert.equal(ag.p_origem_tipo, 'manual');
    assert.equal(ag.p_aplicador, 'Pedro');
    assert.equal(ag.p_lead_id, 'Lnovo');
    assert.equal(ag.p_hora_inicio, '18:30');
    assert.ok(!q.api.some(a => a[1] === 'PATCH' && a[0].startsWith('/crm_leads?id=')), 'lead novo já nasce em teste');
    const conv = evento(q)[2].convidados;
    assert.deepEqual(conv, ['taquara@cna.com.br', 'acompanha@exemplo.com']);
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('lead existente em Respondeu: usa a ficha, move para teste, Izabelle pela grade', async () => {
  const { browser, page } = await abrir({ lead: { id: 'L9', nome: 'Ana Antiga', etapa: 'respondeu', responsavel: 'Roberta' } });
  try {
    await iniciar(page, '(21) 98888-2222');
    await page.click('.tnchip[data-ap="Izabelle"]');
    await page.waitForSelector('.tnh');
    await page.click('.tnh');
    await page.click('#tn_ok');
    await page.waitForFunction(() => QA.api.some(a => a[0] === '/crm_agenda_eventos'));
    const q = await page.evaluate(() => QA);
    assert.ok(!q.api.some(a => a[0] === '/crm_leads' && a[1] === 'POST'), 'não duplica o lead');
    const ag = agendar(q)[2];
    assert.equal(ag.p_lead_id, 'L9');
    assert.equal(ag.p_origem_tipo, undefined);
    const patch = q.api.find(a => a[1] === 'PATCH' && a[0] === '/crm_leads?id=eq.L9');
    assert.equal(patch[2].etapa, 'experimental');
    assert.deepEqual(evento(q)[2].convidados, ['izabelle.agenda@exemplo.com', 'acompanha@exemplo.com']);
  } finally { await browser.close(); }
});

test('lead em Negociação não volta de coluna', async () => {
  const { browser, page } = await abrir({ lead: { id: 'L8', nome: 'Bia', etapa: 'negociacao' } });
  try {
    await iniciar(page, '21 96666-3333');
    await page.click('.tnchip[data-ap="Marianna"]');
    await page.waitForSelector('#tn_ldata');
    await page.fill('#tn_ldata', await page.evaluate(() => QA.amanha));
    await page.fill('#tn_lhora', '09:00');
    await page.click('#tn_ok');
    await page.waitForFunction(() => QA.api.some(a => a[0] === '/crm_agenda_eventos'));
    const q = await page.evaluate(() => QA);
    assert.ok(!q.api.some(a => a[1] === 'PATCH' && a[0] === '/crm_leads?id=eq.L8'));
    assert.deepEqual(evento(q)[2].convidados, ['marianna.agenda@exemplo.com', 'acompanha@exemplo.com']);
  } finally { await browser.close(); }
});

test('entrou na coluna: modal obrigatório sem "Agora não"; fechar cobra', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => { window.toast = m => { QA.toast = m; }; return tnAbrirAgendamento({ id: 'L7', nome: 'Caio', etapa: 'experimental' }, { obrig: true }); });
    await page.waitForSelector('#tn_ok');
    assert.equal(await page.$('#tn_cancel'), null);
    assert.match(await page.textContent('#gmbody'), /Teste obrigat/);
    await page.evaluate(() => uiModalClose());
    assert.match(await page.evaluate(() => QA.toast), /cobrando/);
  } finally { await browser.close(); }
});

test('fila e card cobram lead em teste sem teste marcado', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => QA_loadAlerts());
    const r = await page.evaluate(() => ({ sem: TNSEMTESTE, itens: AGITENS.filter(i => i.rot === 'Teste de nível').map(i => i.id) }));
    assert.deepEqual(r.sem, { E1: 1, E3: 1 });
    assert.deepEqual(r.itens, ['E1']);
  } finally { await browser.close(); }
});
