/* Pesquisa de satisfação no CRM (08/12/2026): painel, modal de demanda, descarte, telefones e menu.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/caminho/do/chrome] [SHOTS=/tmp] node --test qa/pesquisa.test.mjs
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

const PAINEL = {
  rodada: { id: 'r1', nome: '2026.2', ativa: true, inicio: '2026-12-16', fim: '2027-01-31' },
  rodadas: [{ id: 'r1', nome: '2026.2', ativa: true }, { id: 'r0', nome: '2026.1', ativa: false }],
  resumo: { total: 30, concluidas: 26, parciais: 4, anonimas: 3, nao_conferidas: 1, com_nps: 28, promotores: 18, neutros: 6, detratores: 4,
    nps: 50, alunos_base: 495, alunos_avaliados: 31, avaliacoes: 33, detratores_anonimos: 2, turmas_base: 48, turmas_com_resposta: 21 },
  abandono: [{ tela: 'cursos', n: 3 }, { tela: 'aula-1-2', n: 1 }],
  perguntas: [{ id: 'aulas', media: 4.5, n: 30, tipo: 'escala' }, { id: 'professor', media: 4.62, n: 30, tipo: 'escala' },
    { id: 'portal', media: 3.4, n: 25, tipo: 'escala' }, { id: 'fala_idioma', media: 88, n: 30, tipo: 'pct_sim' },
    { id: 'usa_fora', media: 54, n: 30, tipo: 'pct_sim' }, { id: 'prof_online', media: 3.8, n: 10, tipo: 'escala' }],
  prof_online_nunca: 15,
  professores: [
    { professor: 'Professora A', formato: 'presencial', n: 12, turmas: 3, oculto: false, nps: 71, aulas: 4.7, professor_nota: 4.8, evolucao: 4.4, fala_idioma_pct: 94,
      detalhe_turmas: [{ turma: 'KIDS3-0101', estagio: 'KIDS 3', n: 5, aulas: 4.6, professor_nota: 4.8 }, { turma: 'TEEN2-0202', estagio: 'TEEN UP 2', n: 4, aulas: 4.5, professor_nota: 4.7 }],
      comentarios: [{ texto: 'A professora é incrível.', nps: 10 }] },
    { professor: 'Professor B', formato: 'presencial', n: 2, turmas: 1, oculto: true },
    { professor: 'Professor C', formato: 'conecta', n: 4, turmas: 2, oculto: false, nps: 25, aulas: 4.1, professor_nota: 4.2, evolucao: 4, fala_idioma_pct: null, detalhe_turmas: [], comentarios: [] }],
  cursos: { respostas: 20, interesse: { robotica: 9, coreano: 4, soft_skills: 5, nenhum: 6 }, para_quem: { filho: 8, mim: 4, ambos: 2 },
    turnos: { sabado: 7, tarde: 5 }, idades_robotica: { '7 a 9': 3, '10 a 12': 2 } },
  comentarios: [{ texto: '<img src=x onerror="window.XSS=1">Gosto das aulas', nps: 8, publico: 'aluno', anonimo: true, em: '2026-12-16T12:00:00+00:00' }],
  notas_baixas: [
    { id: 'n1', nome: 'Maria Teste', nps: 3, comentario: 'Meu filho não está acompanhando.', pede_retorno: true, contato_wa: '21987654321', publico: 'responsavel',
      concluida_em: '2026-12-15T15:00:00+00:00', alunos: [{ nome: 'João', turma: 'KIDS3-0101', professor: 'Professora A', aulas: 2, professor_nota: 4 }],
      prioridade_sugerida: 'alta', prazo_sugerido: '2026-12-17' },
    { id: 'n2', nome: 'Carlos Teste', nps: 6, comentario: null, pede_retorno: false, contato_wa: null, publico: 'aluno',
      concluida_em: '2026-12-15T16:00:00+00:00', alunos: [], prioridade_sugerida: 'media', prazo_sugerido: '2026-12-22' }],
  filtros: { niveis: ['KIDS 3', 'TEEN UP 2'], professores: ['Professora A', 'Professor B', 'Professor C'] }
};
const OBS = [{ parte: 'A escola e o material', texto: 'Ar-condicionado fraco.', nps: 7, anonimo: false, publico: 'responsavel', nome: 'Ana', turma: null, professor: null, em: '2026-12-17T10:00:00+00:00' }];
const TELS = [
  { id: 't1', aluno: 'Aluno Um', responsavel: 'Resp Um', turma: 'KIDS2-0303', wa_novo: '21912345678', pedido_em: '2026-12-14T10:00:00+00:00', atualizado_em: null, atualizado_por: null },
  { id: 't2', aluno: 'Aluno Dois', responsavel: 'Resp Dois', turma: 'MASTER1', wa_novo: '2133334444', pedido_em: '2026-12-15T10:00:00+00:00', atualizado_em: null, atualizado_por: null }];

async function abrir({ w = 1440, tema = 'light', painel = PAINEL, user, perms } = {}) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  ABERTOS.push(browser);
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate(({ P, O, T, tema, user, perms }) => {
    document.documentElement.setAttribute('data-theme', tema);
    window.QA = { api: [] };
    window.api = async function (path, opt) {
      const b = opt && opt.body ? JSON.parse(opt.body) : null;
      QA.api.push([path, b]);
      if (path === '/rpc/pesq_crm_painel') return JSON.parse(JSON.stringify(P));
      if (path === '/rpc/pesq_crm_observacoes') return JSON.parse(JSON.stringify(O));
      if (path === '/rpc/pesq_crm_demanda_criar') return 'dem-1';
      if (path === '/rpc/pesq_crm_demanda_descartar') return null;
      if (path === '/rpc/pesq_crm_export') return [{ resposta: 'n1', status: 'concluida', publico: 'responsavel', anonimo: false, nps: 3, aluno: 'João',
        pessoa: { comentario: '=1+1', cursos_turno: ['sabado', 'tarde'] }, aluno_respostas: { aulas: 2, fala_idioma: true } }];
      if (path === '/rpc/pesq_crm_telefones') return JSON.parse(JSON.stringify(T)).filter(x => !b.p_pendentes || !x.atualizado_em);
      if (path === '/rpc/pesq_crm_telefone_feito') return null;
      if (path === '/rpc/pesq_crm_indicacoes') return { indicados: [], indicantes: [] };
      return [];
    };
    document.getElementById('login').classList.add('off');
    UNIDADE = 'taquara'; currentUser = 'Pedro'; window.sessTok = () => 'tok-qa';
    USERS = [user || { id: 'u1', nome: 'Pedro', admin: true, papel: 'admin', permissoes: {} }, { id: 'u2', nome: 'Marianna', papel: 'coordenacao', permissoes: {} }];
    RESP = USERS.map(u => u.nome);
    PAPELPERM = perms || {};
    aplicarPermsNav();
  }, { P: painel, O: OBS, T: TELS, tema, user, perms });
  return { browser, page };
}
async function painel(o) {
  const r = await abrir(o);
  await r.page.evaluate(() => setTab('pesquisa'));
  await r.page.waitForSelector('.pswrap');
  return r;
}

test('painel com dados monta os seis blocos na ordem', async () => {
  const { browser, page } = await painel();
  const t = await page.textContent('#board');
  assert.match(t, /50NPS/);
  assert.match(t, /64% indicariam · 21% talvez · 14% nota 0 a 6/);
  assert.match(t, /pessoas · 33 avaliações de turma · mais 4 parciais/);
  assert.match(t, /21 de 48/);
  assert.match(t, /27 turmas presenciais ainda sem nenhuma resposta/);
  assert.match(t, /Parte 6 · novos cursos/);
  assert.match(t, /3 das 4 parciais pararam nela/);
  assert.match(t, /Maria Teste · Responsável · KIDS3-0101 · Professora A/);
  assert.match(t, /Sem comentário\./);
  assert.match(t, /Mais 2 notas baixas anônimas/);
  assert.match(t, /Fala o idioma a aula toda: 88% · Usa o idioma fora: 54% · Nunca usou professor online: 60%/);
  assert.match(t, /CNA Conecta \(online, separado\)/);
  assert.match(t, /Programação e robótica9/);
  assert.match(t, /Meu filho 57%/);
  assert.match(t, /Ar-condicionado fraco\./);
  assert.match(t, /A escola e o material · Responsável · Ana/);
  /* ordem dos blocos */
  const ordem = await page.$$eval('.rgrid > .rcard > h3', hs => hs.map(h => h.firstChild.textContent));
  assert.deepEqual(ordem, ['Notas baixas para retorno', 'Nota por pergunta', 'Por professor', 'Interesse em novos cursos', 'Comentários e observações']);
  /* texto livre do banco entra escapado */
  assert.equal(await page.$('#board img'), null);
  assert.equal(await page.evaluate(() => window.XSS), undefined);
  assert.match(t, /<img src=x/);
  /* sem travessão na interface */
  assert.doesNotMatch(t, /[—–]/);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('professor com menos de 3 avaliações fica oculto e não abre modal', async () => {
  const { browser, page } = await painel();
  const linhas = await page.$$eval('.pstab tr', trs => trs.map(tr => [tr.textContent, tr.hasAttribute('data-psprof')]));
  const b = linhas.find(l => l[0].includes('Professor B'));
  assert.match(b[0], /menos de 3 avaliações/);
  assert.equal(b[1], false);
  await page.click('tr[data-psprof="0"]');
  await page.waitForSelector('#gov.open');
  const m = await page.textContent('#gov');
  assert.match(m, /Professora A/);
  assert.match(m, /KIDS3-0101/);
  assert.match(m, /A professora é incrível/);
  assert.match(m, /Turma com menos de 3 avaliações fica fora do detalhe/);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/pesquisa-professor.png' });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('painel vazio sem rodada', async () => {
  const { browser, page } = await painel({ painel: { rodadas: [], vazio: true } });
  assert.match(await page.textContent('#board'), /Nenhuma rodada de pesquisa nesta unidade/);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('filtro de público chama o painel de novo', async () => {
  const { browser, page } = await painel();
  await page.selectOption('#psPub', 'aluno');
  await page.waitForTimeout(200);
  const calls = await page.evaluate(() => QA.api.filter(x => x[0] === '/rpc/pesq_crm_painel').map(x => x[1]));
  assert.equal(calls.length, 2);
  assert.equal(calls[1].p_publico, 'aluno');
  assert.equal(calls[1].p_token, 'tok-qa');
  assert.equal(calls[1].p_unidade, undefined);
  await browser.close();
});

test('criar demanda a partir da nota baixa', async () => {
  const { browser, page } = await painel();
  await page.click('[data-psdem="n1"]');
  await page.waitForSelector('#gov.open');
  assert.match(await page.textContent('#gmsub'), /Nota 3 · Responsável · KIDS3-0101 · Professora A · respondeu em 15\/12/);
  assert.equal(await page.inputValue('#psdTit'), 'Retorno da pesquisa: Maria Teste');
  assert.equal(await page.inputValue('#psdPrazo'), '2026-12-17');
  assert.equal(await page.inputValue('#psdPrio'), 'alta');
  const corpo = await page.textContent('#gmbody');
  assert.match(corpo, /\(21\) 9 ••••-•321/);
  assert.match(corpo, /aulas \(2\)/);
  assert.doesNotMatch(corpo, /98765/);
  assert.equal(await page.getAttribute('#gmbody a.pswa', 'href'), 'https://wa.me/5521987654321');
  await page.fill('#psdResp_in', 'Marianna'); await page.press('#psdResp_in', 'Enter');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/pesquisa-demanda.png' });
  /* título vazio não sai */
  await page.fill('#psdTit', '');
  await page.click('#psdOk');
  assert.equal(await page.evaluate(() => QA.api.filter(x => x[0] === '/rpc/pesq_crm_demanda_criar').length), 0);
  await page.fill('#psdTit', 'Retorno da pesquisa: Maria');
  await page.click('#psdOk');
  await page.waitForTimeout(200);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/pesq_crm_demanda_criar'));
  assert.equal(call[1].p_resposta, 'n1');
  assert.equal(call[1].p_titulo, 'Retorno da pesquisa: Maria');
  assert.equal(call[1].p_prioridade, 'alta');
  assert.equal(call[1].p_prazo, '2026-12-17');
  assert.deepEqual(call[1].p_responsaveis, ['Pedro', 'Marianna']);
  assert.match(call[1].p_descricao, /Meu filho não está acompanhando/);
  assert.equal(await page.isVisible('#gov.open'), false);
  assert.equal(await page.$('[data-psdem="n1"]'), null);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('descartar pede dois toques', async () => {
  const { browser, page } = await painel();
  await page.click('[data-psdesc="n2"]');
  assert.equal(await page.textContent('[data-psdesc="n2"]'), 'Confirmar descarte');
  assert.equal(await page.evaluate(() => QA.api.filter(x => x[0] === '/rpc/pesq_crm_demanda_descartar').length), 0);
  await page.click('[data-psdesc="n2"]');
  await page.waitForTimeout(200);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/pesq_crm_demanda_descartar'));
  assert.equal(call[1].p_resposta, 'n2');
  assert.equal(await page.$('[data-psdesc="n2"]'), null);
  await browser.close();
});

test('CSV achata pessoa e aluno e neutraliza fórmula', async () => {
  const { browser, page } = await painel();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#psCsv')]);
  const fs = await import('node:fs');
  const txt = fs.readFileSync(await dl.path(), 'utf8');
  assert.equal(dl.suggestedFilename(), 'pesquisa-2026-2.csv');
  assert.match(txt.split('\n')[0], /pessoa\.comentario;"?pessoa\.cursos_turno|pessoa\.comentario;pessoa\.cursos_turno/);
  assert.match(txt, /aluno\.aulas;aluno\.fala_idioma/);
  assert.match(txt, /"'=1\+1"/);
  assert.match(txt, /"sabado, tarde"/);
  await browser.close();
});

test('telefones: marcar atualizado no Box', async () => {
  const { browser, page } = await abrir({ user: { id: 'u3', nome: 'Pedro', papel: 'secretaria', permissoes: {} }, perms: { secretaria: { pesquisa_tel: 'editar' } } });
  await page.evaluate(() => setTab('telefones'));
  await page.waitForSelector('.pswrap');
  const t = await page.textContent('#board');
  assert.match(t, /Telefones para atualizar no CNA Box/);
  assert.match(t, /2 pendentes/);
  assert.match(t, /\(21\) 9 1234-5678/);
  assert.match(t, /\(21\) 3333-4444/);
  assert.doesNotMatch(t, /No cadastro/);
  assert.match(t, /A troca também vale para o WhatsApp do lead no CRM/);
  await page.click('[data-ptok="t1"]');
  await page.waitForTimeout(200);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/pesq_crm_telefone_feito'));
  assert.deepEqual([call[1].p_id, call[1].p_feito], ['t1', true]);
  await page.click('[data-ptv="0"]');
  await page.waitForTimeout(200);
  const ult = await page.evaluate(() => QA.api.filter(x => x[0] === '/rpc/pesq_crm_telefones').pop()[1]);
  assert.equal(ult.p_pendentes, false);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/telefones-desktop.png', fullPage: true });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('menu escondido para quem não tem o módulo', async () => {
  /* secretaria: telefones sim, pesquisa e indicações não */
  let r = await abrir({ user: { id: 'u3', nome: 'Pedro', papel: 'secretaria', permissoes: {} }, perms: { secretaria: { pesquisa_tel: 'editar' } } });
  let vis = await r.page.evaluate(() => ['pesquisa', 'telefones', 'indicacoes'].map(t => document.querySelector('#snav a[data-t="' + t + '"]').style.display !== 'none'));
  assert.deepEqual(vis, [false, true, false]);
  await r.page.evaluate(() => setTab('pesquisa'));
  assert.notEqual(await r.page.evaluate(() => tab), 'pesquisa');
  await r.browser.close();
  /* pedagógico sem nada: nenhuma das três; ver telefones não mostra o botão de marcar */
  r = await abrir({ user: { id: 'u4', nome: 'Pedro', papel: 'pedagogico', permissoes: { pesquisa_tel: 'ver' } }, perms: {} });
  vis = await r.page.evaluate(() => ['pesquisa', 'telefones', 'indicacoes'].map(t => document.querySelector('#snav a[data-t="' + t + '"]').style.display !== 'none'));
  assert.deepEqual(vis, [false, true, false]);
  await r.page.evaluate(() => setTab('telefones'));
  await r.page.waitForSelector('.pswrap');
  assert.equal(await r.page.$('[data-ptok]'), null);
  await r.browser.close();
  /* coordenação com pesquisa ver: painel abre, sem botões de demanda */
  r = await abrir({ user: { id: 'u5', nome: 'Pedro', papel: 'coordenacao', permissoes: {} }, perms: { coordenacao: { pesquisa: 'ver' } } });
  await r.page.evaluate(() => setTab('pesquisa'));
  await r.page.waitForSelector('.pswrap');
  assert.equal(await r.page.$('[data-psdem]'), null);
  assert.equal(await r.page.$('[data-psdesc]'), null);
  await r.browser.close();
});

for (const [w, tema] of [[380, 'light'], [380, 'dark'], [1440, 'light'], [1440, 'dark']]) {
  test(`painel e telefones em ${w}px, tema ${tema}`, async () => {
    const { browser, page } = await painel({ w, tema });
    const cabe = () => page.evaluate(() => { const b = document.querySelector('.pswrap'); return b.scrollWidth <= b.clientWidth + 2 && document.documentElement.scrollWidth <= window.innerWidth + 2; });
    assert.ok(await cabe(), 'painel estoura a largura');
    /* fundo do card segue o tema */
    const bg = await page.$eval('.rcard', el => getComputedStyle(el).backgroundColor);
    assert.equal(bg, tema === 'dark' ? 'rgb(27, 30, 37)' : 'rgb(255, 255, 255)');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/pesquisa-${w}-${tema}.png`, fullPage: true });
    await page.click('[data-psdem="n1"]');
    await page.waitForSelector('#gov.open');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/pesquisa-demanda-${w}-${tema}.png` });
    await page.evaluate(() => { uiModalClose(); setTab('telefones'); });
    await page.waitForSelector('.pshead');
    assert.ok(await cabe(), 'telefones estoura a largura');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/telefones-${w}-${tema}.png`, fullPage: true });
    assert.deepEqual(page._erros || [], []);
    await browser.close();
  });
}
