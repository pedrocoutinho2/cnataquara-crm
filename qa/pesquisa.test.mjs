/* Pesquisa de satisfação no CRM (08/12/2026): painel, modal de demanda, descarte, respostas e menu (Telefones saiu em 14/12/2026).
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

const IDENT = { medidas: 12, achou: 8, nao_achou: 3, nao_achou_concluiu: 2, cpf_sem_resultado: 1, desde: '2026-12-14T21:05:44+00:00' };

async function abrir({ w = 1440, tema = 'light', painel = PAINEL, user, perms, ident = IDENT } = {}) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  ABERTOS.push(browser);
  const ctx = await browser.newContext({ viewport: { width: w, height: 1000 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate(({ P, O, T, tema, user, perms, I }) => {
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
      if (path === '/rpc/pesq_crm_identificacao') { if (I === 'erro') throw new Error('PGRST202'); return JSON.parse(JSON.stringify(I)); }
      if (path === '/rpc/pesq_crm_respostas') return JSON.parse(JSON.stringify(window.QA_RESP || { vazio: true, respostas: [] }));
      return [];
    };
    document.getElementById('login').classList.add('off');
    UNIDADE = 'taquara'; currentUser = 'Pedro'; window.sessTok = () => 'tok-qa';
    USERS = [user || { id: 'u1', nome: 'Pedro', admin: true, papel: 'admin', permissoes: {} }, { id: 'u2', nome: 'Marianna', papel: 'coordenacao', permissoes: {} }];
    RESP = USERS.map(u => u.nome);
    PAPELPERM = perms || {};
    aplicarPermsNav();
  }, { P: painel, O: OBS, T: TELS, tema, user, perms, I: ident });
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
  assert.match(t, /Novos cursos/);
  assert.match(t, /3 das 4 incompletas pararam depois desta parte/);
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
  assert.deepEqual(ordem, ['Notas baixas para retorno', 'Nota por pergunta', 'Por professor', 'Interesse em novos cursos', 'Onde as pessoas param', 'Comentários e observações']);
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

test('Telefones do Box saiu do menu e do código (14/12/2026)', async () => {
  for (const o of [{}, { user: { id: 'u3', nome: 'Pedro', papel: 'secretaria', permissoes: {} }, perms: { secretaria: { pesquisa_tel: 'editar' } } }]) {
    const { browser, page } = await abrir(o);
    assert.equal(await page.$('#snav a[data-t="telefones"]'), null, 'item de menu');
    assert.equal(await page.$('#nbTelefones'), null, 'badge');
    assert.equal(await page.evaluate(() => typeof openTelefones), 'undefined');
    assert.equal(await page.evaluate(() => QA.api.filter(x => /pesq_crm_telefone/.test(x[0])).length), 0, 'nenhuma chamada às RPCs de telefone');
    assert.doesNotMatch(await page.textContent('#snav'), /Telefones/);
    await browser.close();
  }
});

test('menu escondido para quem não tem o módulo', async () => {
  /* secretaria com pesquisa_tel: pesquisa e indicações não aparecem */
  let r = await abrir({ user: { id: 'u3', nome: 'Pedro', papel: 'secretaria', permissoes: {} }, perms: { secretaria: { pesquisa_tel: 'editar' } } });
  let vis = await r.page.evaluate(() => ['pesquisa', 'indicacoes'].map(t => document.querySelector('#snav a[data-t="' + t + '"]').style.display !== 'none'));
  assert.deepEqual(vis, [false, false]);
  await r.page.evaluate(() => setTab('pesquisa'));
  assert.notEqual(await r.page.evaluate(() => tab), 'pesquisa');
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
  test(`painel em ${w}px, tema ${tema}`, async () => {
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
    assert.deepEqual(page._erros || [], []);
    await browser.close();
  });
}

/* ---------- comentários: "Comentou em:" e etiqueta "sem nota" (14/12/2026) ---------- */
const SEM_NOTA = JSON.parse(JSON.stringify(PAINEL));
SEM_NOTA.comentarios.push({ texto: 'Parei no meio, mas gosto da escola.', nps: null, publico: 'responsavel', anonimo: false, em: '2026-12-18T12:00:00+00:00' });
SEM_NOTA.professores[0].comentarios.push({ texto: 'Professora paciente.', nps: null });
for (const [w, tema] of [[380, 'light'], [380, 'dark'], [1440, 'light'], [1440, 'dark']]) {
  test(`comentários com e sem nota em ${w}px, tema ${tema}`, async () => {
    const { browser, page } = await painel({ w, tema, painel: SEM_NOTA });
    const card = page.locator('.rcard', { hasText: 'Comentários e observações' });
    const t = await card.textContent();
    assert.match(t, /Comentou em: Comentário final · Responsável/);
    assert.match(t, /Comentou em: A escola e o material · Responsável · Ana/);
    /* com nota: chip de sempre; sem nota: etiqueta cinza com title */
    const chips = await card.locator('.pscom .psnt').evaluateAll(els => els.map(e => [e.className, e.textContent, e.title]));
    assert.ok(chips.some(c => c[0] === 'psnt mid' && c[1] === '8'));
    assert.deepEqual(chips.filter(c => c[0].includes('sem')), [['psnt sem', 'sem nota', 'Não terminou a pesquisa']]);
    const sem = await card.locator('.psnt.sem').evaluate(e => { const cs = getComputedStyle(e), r = e.getBoundingClientRect();
      const g = getComputedStyle(document.documentElement); const tmp = document.createElement('i'); document.body.appendChild(tmp);
      tmp.style.color = 'var(--gray)'; const gray = getComputedStyle(tmp).color; tmp.style.color = 'var(--grayLine)'; const line = getComputedStyle(tmp).color; tmp.remove();
      return { cor: cs.color, borda: cs.borderTopColor, gray, line, w: r.width, h: r.height, sw: e.scrollWidth }; });
    assert.equal(sem.cor, sem.gray);
    assert.equal(sem.borda, sem.line);
    assert.ok(sem.sw <= Math.ceil(sem.w) + 1, 'texto da etiqueta estoura');
    const cabe = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2);
    assert.ok(cabe, 'painel estoura a largura');
    if (SHOTS) await card.screenshot({ path: `${SHOTS}/pesquisa-comentarios-${w}-${tema}.png` });
    /* notas baixas seguem com psChip, sem etiqueta nova */
    assert.equal(await page.locator('.rcard', { hasText: 'Notas baixas para retorno' }).locator('.psnt.sem').count(), 0);
    /* detalhe do professor: lista .pscoms também ganha a etiqueta */
    await page.click('tr[data-psprof="0"]');
    await page.waitForSelector('#gov.open');
    const m = await page.$$eval('#gov .pscom .psnt', els => els.map(e => [e.className, e.textContent]));
    assert.deepEqual(m, [['psnt good', '10'], ['psnt sem', 'sem nota']]);
    assert.doesNotMatch(await page.textContent('#board'), /[—–]/);
    assert.deepEqual(page._erros || [], []);
    await browser.close();
  });
}

/* ---------- aba Respostas (14/12/2026) ---------- */
const ESCALA = [{ v: 5, rotulo: 'Excelente' }, { v: 4, rotulo: 'Muito bom' }, { v: 3, rotulo: 'Bom' }, { v: 2, rotulo: 'Regular' }, { v: 1, rotulo: 'Ruim' }];
const POR_ALUNO = [
  { id: 'aulas', tipo: 'escala', parte: 1, texto_outro: 'Como você avalia as aulas do {nome} neste semestre?', texto_proprio: 'Como você avalia suas aulas neste semestre?' },
  { id: 'professor', tipo: 'escala', parte: 1, texto: 'Como você avalia o desempenho do professor?' },
  { id: 'fala_idioma', tipo: 'sim_nao', parte: 1, texto: 'O professor fala {idioma} durante toda a aula?' },
  { id: 'evolucao', tipo: 'escala', parte: 2, texto_outro: 'Como você vê a evolução do {nome} desde que começou?', texto_proprio: 'Como você vê sua evolução desde que começou?' },
  { id: 'usa_fora', tipo: 'sim_nao_texto', parte: 2, texto_outro: 'O {nome} usa o idioma fora da escola?', texto_proprio: 'Você usa o idioma fora da escola?' }];
const POR_PESSOA = [
  { id: 'estrutura', tipo: 'escala', parte: 3, texto: 'Como você avalia a estrutura e a limpeza da escola?' },
  { id: 'recepcao', tipo: 'escala', parte: 3, texto: 'E o atendimento da recepção e da secretaria?' },
  { id: 'portal', tipo: 'escala', parte: 4, texto: 'Como você avalia o portal do aluno?' },
  { id: 'prof_online', tipo: 'escala_nunca', parte: 4, texto: 'Como você avalia o professor online para tirar dúvida?' },
  { id: 'nps', tipo: 'nps', parte: 5, texto: 'De 0 a 10, o quanto você indicaria o CNA?' },
  { id: 'comentario', tipo: 'texto_opcional', parte: 5, texto: 'Quer deixar algum comentário, elogio ou sugestão?' },
  { id: 'cursos_interesse', tipo: 'multipla', parte: 6, texto: 'Quais desses cursos você teria interesse?', opcoes: ['robotica', 'coreano', 'soft_skills', 'nenhum'] },
  { id: 'cursos_idade', tipo: 'numero', parte: 6, texto: 'Qual a idade do seu filho?' }];
const Q = { escala: ESCALA, por_aluno: POR_ALUNO, por_pessoa: POR_PESSOA };
const RESP = {
  rodada: { id: 'r1', nome: '2026.2' }, questionarios: { responsavel: Q, aluno: Q },
  respostas: [
    { id: 'n1', status: 'concluida', publico: 'responsavel', anonimo: false, nome: 'Maria Teste', nps: 3, pede_retorno: true, ultima_tela: 'cursos',
      iniciada_em: '2026-12-15T14:00:00+00:00', concluida_em: '2026-12-15T15:00:00+00:00', demanda_status: 'pendente', demanda_id: null,
      pessoa: { estrutura: 4, recepcao: 2, portal: 5, prof_online: 'nunca', comentario: '<img src=x onerror="window.XSS2=1">Meu filho não está acompanhando.',
        obs_escola: 'Ar fraco na sala 3.', cursos_interesse: ['robotica', 'coreano'] },
      alunos: [{ aluno: 'João', turma: 'KIDS3-0101', professor: 'Professora A', nivel: 'KIDS', estagio: 'KIDS 3', formato: 'presencial', idioma: 'inglês',
        respostas: { aulas: 2, professor: 4, fala_idioma: true, evolucao: 3, usa_fora: true, usa_fora_texto: 'Jogos', obs_p1: 'Turma barulhenta.' } }] },
    { id: 'a1', status: 'concluida', publico: 'aluno', anonimo: true, nome: null, nps: 9, pede_retorno: false, ultima_tela: 'cursos',
      iniciada_em: '2026-12-16T09:00:00+00:00', concluida_em: '2026-12-16T09:30:00+00:00', demanda_status: null, demanda_id: null,
      pessoa: { estrutura: 5, comentario: 'Gosto muito.' },
      alunos: [{ aluno: null, turma: null, professor: null, nivel: 'TEEN', estagio: 'TEEN UP 2', formato: 'presencial', idioma: 'inglês',
        respostas: { aulas: 5, professor: 5, fala_idioma: false } }] },
    { id: 'p1', status: 'parcial', publico: null, anonimo: false, nome: null, nps: null, pede_retorno: null, ultima_tela: 'main',
      iniciada_em: '2026-12-17T10:00:00+00:00', concluida_em: null, demanda_status: null, demanda_id: null, pessoa: {}, alunos: [] }]
};
async function respostas(o) {
  const r = await painel(o);
  await r.page.evaluate(R => { window.QA_RESP = R; }, RESP);
  await r.page.click('[data-psaba="respostas"]');
  await r.page.waitForSelector('#psrLista');
  return r;
}

test('respostas: lista com data, quem, público, alunos, NPS, status e retorno', async () => {
  const { browser, page } = await respostas();
  const linhas = await page.$$eval('#psrLista tr[data-psr]', trs => trs.map(tr => [tr.dataset.psr, Array.from(tr.cells).map(c => c.textContent)]));
  assert.deepEqual(linhas.map(l => l[0]), ['p1', 'a1', 'n1'], 'mais recentes primeiro');
  assert.deepEqual(linhas[2][1], ['15/12', 'Maria Teste', 'Responsável', 'João', '3', 'Concluída', 'Pediu retorno']);
  assert.deepEqual(linhas[1][1], ['16/12', 'Anônimo', 'Aluno', '1 aluno', '9', 'Concluída', '']);
  assert.equal(linhas[0][1][1], 'Anônimo');
  assert.equal(linhas[0][1][5], 'Parou em Identificação (antes de conferir o aluno)');
  assert.equal(linhas[0][1][4], '', 'aba Respostas não ganha a etiqueta sem nota');
  assert.equal(await page.$('#psrLista .psnt.sem'), null);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/pesq_crm_respostas'));
  assert.equal(call[1].p_token, 'tok-qa');
  assert.equal(call[1].p_unidade, undefined);
  assert.doesNotMatch(await page.textContent('#board'), /[—–]/);
  if (SHOTS) await page.screenshot({ path: SHOTS + '/pesquisa-respostas.png', fullPage: true });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('respostas: filtros de status, público, NPS e nome', async () => {
  const { browser, page } = await respostas();
  const ids = () => page.$$eval('#psrLista tr[data-psr]', trs => trs.map(tr => tr.dataset.psr));
  await page.selectOption('#psrSt', 'parcial'); assert.deepEqual(await ids(), ['p1']);
  await page.selectOption('#psrSt', 'concluida'); assert.deepEqual(await ids(), ['a1', 'n1']);
  await page.selectOption('#psrPub', 'aluno'); assert.deepEqual(await ids(), ['a1']);
  await page.selectOption('#psrPub', ''); await page.selectOption('#psrNps', 'baixa'); assert.deepEqual(await ids(), ['n1']);
  await page.selectOption('#psrNps', ''); await page.selectOption('#psrSt', '');
  await page.fill('#psrQ', 'maria'); assert.deepEqual(await ids(), ['n1']);
  await page.fill('#psrQ', 'zzz'); assert.match(await page.textContent('#psrLista'), /Nenhuma resposta com esses filtros/);
  /* só uma chamada ao servidor: filtro é local */
  assert.equal(await page.evaluate(() => QA.api.filter(x => x[0] === '/rpc/pesq_crm_respostas').length), 1);
  await browser.close();
});

test('respostas: modal identificado mostra tudo na ordem, com rótulo e observações', async () => {
  const { browser, page } = await respostas();
  await page.click('tr[data-psr="n1"]');
  await page.waitForSelector('#gov.open');
  assert.equal(await page.textContent('#gmtitle'), 'Maria Teste');
  assert.match(await page.textContent('#gmsub'), /Responsável · Concluída · 15\/12 · NPS 3 · pediu retorno/);
  const q = await page.$$eval('#gmbody .psrq', rs => rs.map(r => r.innerText.replace(/\s*\n\s*/g, ' = ')));
  assert.deepEqual(q.slice(0, 7), [
    'Como você avalia as aulas do João neste semestre? = 2 · Regular',
    'Como você avalia o desempenho do professor? = 4 · Muito bom',
    'O professor fala inglês durante toda a aula? = Sim',
    'Observação sobre a aula e o professor = Turma barulhenta.',
    'Como você vê a evolução do João desde que começou? = 3 · Bom',
    'O João usa o idioma fora da escola? = Sim',
    'Onde usa = Jogos']);
  const t = await page.textContent('#gmbody');
  assert.match(t, /João · KIDS3-0101 · Professora A/);
  assert.match(t, /E o atendimento da recepção e da secretaria\?2 · Regular/);
  assert.match(t, /Observação sobre a escola e o material/);
  assert.match(t, /Como você avalia o portal do aluno\?5 · Excelente/);
  assert.match(t, /tirar dúvida\?Nunca usei/);
  assert.match(t, /indicaria o CNA\?3 de 10/);
  assert.match(t, /Programação e robótica, Coreano/);
  assert.doesNotMatch(t, /idade do seu filho/, 'pergunta condicional sem resposta fica fora');
  assert.equal(await page.$('#gmbody img'), null);
  assert.equal(await page.evaluate(() => window.XSS2), undefined);
  assert.doesNotMatch(t, /[—–]/);
  /* nota baixa: Criar demanda reaproveita o modal do painel */
  await page.click('#psrDem');
  await page.waitForSelector('#psdTit');
  assert.equal(await page.inputValue('#psdTit'), 'Retorno da pesquisa: Maria Teste');
  assert.equal(await page.inputValue('#psdPrio'), 'alta');
  await page.click('#psdOk');
  await page.waitForTimeout(200);
  const call = await page.evaluate(() => QA.api.find(x => x[0] === '/rpc/pesq_crm_demanda_criar'));
  assert.equal(call[1].p_resposta, 'n1');
  assert.ok(await page.$('#psrLista'), 'continua na aba Respostas');
  if (SHOTS) await page.screenshot({ path: SHOTS + '/pesquisa-resposta-modal.png' });
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

test('respostas: modal anônimo não mostra nem tenta deduzir identificação', async () => {
  const { browser, page } = await respostas();
  await page.click('tr[data-psr="a1"]');
  await page.waitForSelector('#gov.open');
  assert.equal(await page.textContent('#gmtitle'), 'Anônimo');
  const t = await page.textContent('#gov');
  assert.match(t, /Aluno 1/);
  assert.doesNotMatch(t, /TEEN UP 2|KIDS3|Professora/, 'nem estágio, turma ou professor');
  assert.match(t, /as aulas do aluno neste semestre|Como você avalia suas aulas/);
  assert.equal(await page.$('#psrDem'), null, 'anônimo não vira demanda');
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

for (const [w, tema] of [[380, 'light'], [380, 'dark'], [1440, 'light'], [1440, 'dark']]) {
  test(`respostas em ${w}px, tema ${tema}`, async () => {
    const { browser, page } = await respostas({ w, tema });
    const cabe = () => page.evaluate(() => { const b = document.querySelector('.pswrap'); return b.scrollWidth <= b.clientWidth + 2 && document.documentElement.scrollWidth <= window.innerWidth + 2; });
    assert.ok(await cabe(), 'lista estoura a largura');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/pesquisa-respostas-${w}-${tema}.png`, fullPage: true });
    await page.click('tr[data-psr="n1"]');
    await page.waitForSelector('#gov.open');
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/pesquisa-resposta-modal-${w}-${tema}.png` });
    assert.deepEqual(page._erros || [], []);
    await browser.close();
  });
}

/* Onde as pessoas param (14/12/2026) */
async function cardParam(page) {
  return page.$eval('.rgrid > .rcard:nth-child(5)', c => ({ h: c.querySelector('h3').textContent, t: c.textContent,
    linhas: [...c.querySelectorAll('.psrow')].map(r => [r.querySelector('.psrl').textContent, r.querySelector('b').textContent]) }));
}

test('onde as pessoas param: identificação com números e incompletas na ordem da pesquisa', async () => {
  const P = JSON.parse(JSON.stringify(PAINEL));
  P.resumo.parciais = 15;
  /* vem do banco por quantidade; a tela tem que seguir a ordem da pesquisa */
  P.abandono = [{ tela: 'cursos', n: 4 }, { tela: 'main', n: 3 }, { tela: 'aula-2-1', n: 2 }, { tela: 'escola', n: 2 }, { tela: 'aula-1-2', n: 1 },
    { tela: 'naoachou', n: 1 }, { tela: '?', n: 1 }, { tela: 'xyz', n: 1 }, { tela: 'aula-1-1', n: 1 }, { tela: 'nps', n: 1 },
    { tela: 'portal', n: 1 }, { tela: 'turma', n: 1 }, { tela: 'confirma', n: 1 }];
  const { browser, page } = await painel({ painel: P });
  const c = await cardParam(page);
  assert.equal(c.h, 'Onde as pessoas param');
  assert.match(c.t, /Medido desde 14\/12 às 18:05/);
  assert.deepEqual(c.linhas.slice(0, 3), [['Número encontrado no cadastro', '8'], ['Número não encontrado', '3'], ['CPF buscado sem resultado', '1']]);
  assert.match(c.t, /2 terminaram escolhendo a turma/);
  assert.deepEqual(c.linhas.slice(3), [['Só digitou o WhatsApp', '3'], ['Número não encontrado', '1'], ['Confirmação do aluno', '1'],
    ['Escolheu a turma', '1'], ['Aula e professor', '1'], ['Aprendizado', '1'], ['Aula e professor · aluno 2', '2'],
    ['A escola e o material', '2'], ['Portal e comunicação', '1'], ['Nota de recomendação', '1'], ['Novos cursos', '4'], ['Tela não registrada', '2']]);
  assert.match(c.t, /Mostra a última parte que a pessoa respondeu antes de sair\. A identificação não segue os filtros de público, curso e professor\./);
  const t = await page.textContent('#board');
  assert.match(t, /Novos cursosOnde mais desistem4 das 15 incompletas pararam depois desta parte/);
  assert.doesNotMatch(t, /[—–]/);
  /* identificação pede a mesma rodada do painel */
  const q = await page.evaluate(() => QA.api.filter(a => a[0] === '/rpc/pesq_crm_identificacao').map(a => Object.keys(a[1]).sort()));
  assert.deepEqual(q[0], ['p_rodada', 'p_token']);
  assert.deepEqual(page._erros || [], []);
  await browser.close();
});

for (const [nome, ident] of [['ident null', null], ['medidas 0', { medidas: 0 }], ['rpc ausente', 'erro']]) {
  test('onde as pessoas param: texto de espera com ' + nome, async () => {
    const { browser, page } = await painel({ ident });
    const c = await cardParam(page);
    assert.match(c.t, /A medição começou em 14\/12\. Os números aparecem com as próximas respostas\./);
    assert.doesNotMatch(c.t, /Medido desde/);
    assert.deepEqual(c.linhas, [['Aprendizado', '1'], ['Novos cursos', '3']]);
    assert.deepEqual(page._erros || [], []);
    await browser.close();
  });
}

test('onde as pessoas param: sem incompletas', async () => {
  const P = JSON.parse(JSON.stringify(PAINEL)); P.abandono = []; P.resumo.parciais = 0;
  const { browser, page } = await painel({ painel: P });
  const c = await cardParam(page);
  assert.match(c.t, /Respostas incompletas: última parte respondidaNenhuma resposta parada no meio\./);
  assert.match(await page.textContent('#board'), /NinguémOnde mais desistemNenhuma resposta parada no meio\./);
  await browser.close();
});

test('onde as pessoas param: card ao lado de novos cursos (1440) e empilhado (380), claro e escuro', async () => {
  for (const tema of ['light', 'dark']) {
    for (const w of [1440, 380]) {
      const { browser, page } = await painel({ w, tema });
      const [cur, par] = await page.$$eval('.rgrid > .rcard', cs => [cs[3], cs[4]].map(c => { const r = c.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }));
      if (w === 1440) {
        assert.equal(Math.round(cur.y), Math.round(par.y), 'mesma linha');
        assert.ok(par.x > cur.x + cur.w - 1, 'à direita');
      } else {
        assert.ok(par.y >= cur.y + cur.h - 1, 'empilhado');
        const sw = await page.evaluate(() => document.documentElement.scrollWidth);
        assert.ok(sw <= 380, 'sem rolagem lateral: ' + sw);
      }
      if (SHOTS) {
        const el = await page.$('.rgrid > .rcard:nth-child(5)');
        await el.scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${SHOTS}/pesquisa-param-${w}-${tema}.png`, fullPage: w === 380 });
      }
      assert.deepEqual(page._erros || [], []);
      await browser.close();
    }
  }
});
