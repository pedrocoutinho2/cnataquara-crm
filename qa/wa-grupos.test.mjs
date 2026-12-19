/* WhatsApp da secretaria + grupos (19/12/2026). Rede.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] node --test qa/wa-grupos.test.mjs
   Mocka waRpc, waFn e api: nada sai para o banco. Permissão pelo caminho real (USERS + PAPELPERM + nivelDe). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;

/* cfg: papel, permissoes, grupos (lista), criaLead (da conta k2), msgs (do grupo), falha (codigo do waFn) */
async function abrir(cfg = {}) {
  const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate((cfg) => {
    const ag = Date.now();
    const iso = (min) => new Date(ag - min * 60000).toISOString();
    const grupos = cfg.grupos !== undefined ? cfg.grupos : [
      { id: 'g1', nome: 'Turma Kids 1', descricao: 'Pais da turma', participantes: 18, so_admins_falam: false,
        ultima_mensagem_em: iso(1), ultima_previa: 'Bom dia!', nao_lidas: 3, conta_id: 'k2', conta_rotulo: 'Secretaria' },
      { id: 'g2', nome: 'Turma Teens', participantes: 22, so_admins_falam: true,
        ultima_mensagem_em: iso(60), ultima_previa: 'Aviso', nao_lidas: 0, conta_id: 'k2', conta_rotulo: 'Secretaria' }];
    const msgs = cfg.msgs || [
      { id: 'a1', direcao: 'entrada', tipo: 'texto', texto: 'Oi, *bom dia*', wa_timestamp: iso(30), autor_nome: 'Mãe da Ana', autor_numero: '5521988887777', autor_crm: null },
      { id: 'a2', direcao: 'entrada', tipo: 'texto', texto: 'Só número', wa_timestamp: iso(25), autor_nome: null, autor_numero: '5521977776666', autor_crm: null },
      { id: 'a3', direcao: 'saida', tipo: 'texto', texto: '*Natanny*: Bom dia, pais', wa_timestamp: iso(20), status: 'enviado', autor_crm: 'Natanny' },
      { id: 'a4', direcao: 'saida', tipo: 'texto', texto: 'mandei do celular', wa_timestamp: iso(15), status: 'enviado', autor_crm: null },
      { id: 'a5', direcao: 'entrada', tipo: 'documento', texto: 'Segue o boleto', midia_mime: 'application/pdf', midia_nome: 'boleto.pdf', wa_timestamp: iso(10), autor_nome: 'Pai do Léo' },
      { id: 'a6', direcao: 'entrada', tipo: 'imagem', texto: null, midia_mime: 'image/jpeg', midia_nome: null, wa_timestamp: iso(5), autor_nome: 'Pai do Léo' }];
    window.QA = { rpc: [], fn: [], grupos, msgs, falhas: [] };
    window.waRpc = async function (nome, args) {
      QA.rpc.push([nome, args || {}]);
      switch (nome) {
        case 'crm_wa_painel': return { eu: { usuario_id: 'u1', nivel: 2, ve_tudo: false }, templates: [], agentes: [],
          contas: [{ id: 'k1', provider: 'evolution', rotulo: 'Escola', numero_e164: '5521900000000', principal: true },
                   Object.assign({ id: 'k2', provider: 'evolution', rotulo: 'Secretaria', numero_e164: '5521911110000', principal: false },
                     cfg.criaLead === undefined ? {} : { cria_lead: cfg.criaLead, grupos: !cfg.criaLead })] };
        case 'crm_wa_conversas_listar': return [{ id: 'c1', conta_id: 'k2', conta_provider: 'evolution', conta_rotulo: 'Secretaria',
          numero_e164: '+5521999990000', wa_id: '5521999990000', nome_perfil: 'Perfil Maria', nome_contato: 'Maria Souza',
          atendente_id: 'u1', atendente_nome: 'Natanny', status: 'aberta', nao_lidas: 0, ultima_mensagem_em: iso(2),
          ultima_previa: 'quero matricular', lead: null, lead_id: null, seguidores: [],
          sugestao_status: 'pendente', sugestao_etapa: 'respondeu' }];
        case 'crm_wa_mensagens_listar': return [{ id: 'm1', direcao: 'entrada', tipo: 'texto', texto: 'quero matricular', wa_timestamp: iso(2) }];
        case 'crm_wa_grupos_listar': return QA.grupos.map(g => Object.assign({}, g));
        case 'crm_wa_grupo_mensagens': {
          if (args.p_antes) return QA.anteriores || [];
          if (args.p_antes === null) { const g = QA.grupos.find(x => x.id === args.p_grupo); if (g) g.nao_lidas = 0; }
          return QA.msgs.concat(QA.falhas).map(m => Object.assign({}, m));
        }
        case 'crm_wa_transferir_comercial': return cfg.transf || { ok: true, lead_id: 'L1', consultor_id: 'u9', consultor_nome: 'Patrick Miguez', conversa_comercial_id: 'c9' };
        default: return [];
      }
    };
    window.waFn = async function (nome, body) {
      QA.fn.push([nome, body]);
      if (cfg.falha) {
        if (cfg.falha === 'falha_no_envio') QA.falhas.push({ id: 'f1', direcao: 'saida', tipo: 'texto', texto: '*Natanny*: ' + body.texto,
          status: 'falhou', erro_msg: 'evolution:Connection Closed', wa_timestamp: new Date().toISOString(), autor_crm: 'Natanny' });
        const e = new Error(cfg.falha === 'falha_no_envio' ? 'evolution:Connection Closed' : cfg.falha); e.codigo = cfg.falha; throw e;
      }
      return { ok: true };
    };
    window.api = async function (p) {
      if (String(p).indexOf('/crm_modulos') === 0) return [{ modulo: 'conversas', nome: 'Conversas (WhatsApp)', grupo: 'Atendimento', ordem: 50 },
        { modulo: 'calc', nome: 'Calculadora', grupo: 'Atendimento', ordem: 55 }];
      return [];
    };
    window.waRespCarregar = async function () { };
    window.waFila = async function () { WA.fila = []; };
    PAPELPERM = { secretaria: { conversas: 'editar', wa_grupos: 'editar' }, admin: { conversas: 'total', wa_grupos: 'nenhum' },
      comercial: { conversas: 'editar', wa_grupos: 'nenhum' } };
    USERS = [{ id: 'u1', nome: 'Natanny', papel: cfg.papel || 'secretaria', admin: cfg.papel === 'admin', permissoes: cfg.permissoes || {} }];
  }, cfg);
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    currentUser = 'Natanny'; tab = 'conversas'; window.sessTok = () => 'tok-qa';
    return openConversas();
  });
  await page.waitForSelector('.wai[data-c="c1"]');
  return { browser, page };
}
const chamadas = (page, nome) => page.evaluate(n => QA.rpc.filter(x => x[0] === n), nome);

test('secretaria: aba Grupos com não lidas, lista na ordem do banco, nada de lead/etapa no grupo', async () => {
  const { browser, page } = await abrir();
  try {
    assert.equal(await page.locator('.wavistas [data-vista]').count(), 2);
    assert.match(await page.textContent('.wavistas [data-vista="grupos"]'), /Grupos\s*3/);
    await page.click('.wavistas [data-vista="grupos"]');
    await page.waitForSelector('.wai[data-g="g1"]');
    assert.deepEqual(await page.$$eval('.wai[data-g]', e => e.map(x => x.dataset.g)), ['g1', 'g2']);
    assert.match(await page.textContent('.wai[data-g="g1"]'), /18 participantes/);
    assert.match(await page.textContent('.wai[data-g="g2"]'), /só administradores enviam/);
    await page.click('.wai[data-g="g1"]');
    await page.waitForSelector('#grmsgs .wam');
    const c = await chamadas(page, 'crm_wa_grupo_mensagens');
    assert.deepEqual(c[0][1], { p_grupo: 'g1', p_antes: null, p_limite: 50 });
    const auts = await page.$$eval('#grmsgs .wam .aut', e => e.map(x => x.textContent));
    assert.deepEqual(auts, ['Mãe da Ana', '(21) 97777-6666', 'Natanny', 'Pelo celular', 'Pai do Léo', 'Pai do Léo']);
    assert.equal(await page.locator('#grmsgs .wam b').first().textContent(), 'bom dia', 'marcação do WhatsApp');
    const doc = await page.locator('#grmsgs .wam').nth(4).textContent();
    assert.match(doc, /boleto\.pdf/); assert.match(doc, /Segue o boleto/);
    assert.equal(await page.locator('#grmsgs img, #grmsgs a, #grmsgs video, #grmsgs .mdbtn').count(), 0, 'mídia de grupo não abre na v1');
    assert.match(await page.locator('#grmsgs .wam').nth(5).textContent(), /Foto/);
    assert.equal(await page.locator('.wavistas [data-vista="grupos"] i').count(), 0, 'abrir zera as não lidas');
    assert.equal(await page.locator('#grmais').count(), 0, 'menos de 50: sem "Carregar anteriores"');
    const tela = await page.textContent('#board');
    assert.doesNotMatch(tela, /Criar lead|Transferir|Dani|sugestão|rodízio/i);
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('grupos: "Carregar anteriores" pede p_antes = mensagem mais antiga e mantém as novas', async () => {
  const ag = Date.now();
  const msgs = Array.from({ length: 50 }, (_, i) => ({ id: 'n' + i, direcao: 'entrada', tipo: 'texto', texto: 'msg ' + i,
    wa_timestamp: new Date(ag - (50 - i) * 60000).toISOString(), autor_nome: 'Mãe' }));
  const { browser, page } = await abrir({ msgs });
  try {
    await page.evaluate(() => { QA.anteriores = [{ id: 'old1', direcao: 'entrada', tipo: 'texto', texto: 'antiga', wa_timestamp: '2026-12-01T12:00:00.000Z', autor_nome: 'Mãe' }]; });
    await page.click('.wavistas [data-vista="grupos"]');
    await page.click('.wai[data-g="g1"]');
    await page.waitForSelector('#grmais');
    await page.click('#grmais');
    await page.waitForFunction(() => document.querySelectorAll('#grmsgs .wam').length === 51);
    const c = await chamadas(page, 'crm_wa_grupo_mensagens');
    assert.equal(c[c.length - 1][1].p_antes, msgs[0].wa_timestamp);
    assert.match(await page.textContent('#grmsgs .wam'), /antiga/);
    assert.equal(await page.locator('#grmais').count(), 0, 'veio menos de 50: acabou');
  } finally { await browser.close(); }
});

test('grupos: envio com nome (padrão) e sem nome', async () => {
  const { browser, page } = await abrir();
  try {
    await page.click('.wavistas [data-vista="grupos"]');
    await page.click('.wai[data-g="g1"]');
    await page.waitForSelector('#grtxt');
    await page.fill('#grtxt', 'Reunião amanhã');
    await page.press('#grtxt', 'Enter');
    await page.waitForFunction(() => QA.fn.length === 1);
    await page.check('#grsemnome');
    await page.fill('#grtxt', 'Sem assinatura');
    await page.click('#grsend');
    await page.waitForFunction(() => QA.fn.length === 2);
    const fn = await page.evaluate(() => QA.fn);
    assert.deepEqual(fn[0], ['wa-grupo-enviar', { grupo_id: 'g1', texto: 'Reunião amanhã', assinar: true }]);
    assert.deepEqual(fn[1], ['wa-grupo-enviar', { grupo_id: 'g1', texto: 'Sem assinatura', assinar: false }]);
    await page.waitForFunction(() => document.querySelectorAll('.mkbar').length === 1, null, { timeout: 3000 }).catch(() => {});
    assert.equal(await page.locator('.mkbar').count(), 1, 'barra de marcação do WhatsApp no compositor');
  } finally { await browser.close(); }
});

test('grupos: falha_no_envio mostra o detalhe e a bolha fica como falhou', async () => {
  const { browser, page } = await abrir({ falha: 'falha_no_envio' });
  try {
    await page.click('.wavistas [data-vista="grupos"]');
    await page.click('.wai[data-g="g1"]');
    await page.fill('#grtxt', 'Teste');
    await page.press('#grtxt', 'Enter');
    await page.waitForSelector('#grmsgs .wam.falhou');
    assert.match(await page.textContent('#toast'), /Connection Closed/);
    assert.match(await page.textContent('#grmsgs .wam.falhou'), /Connection Closed/);
    assert.equal(await page.locator('#grmsgs .wam.falhou').count(), 1, 'sem bolha duplicada');
  } finally { await browser.close(); }
});

test('grupos: erro antes de gravar (sem_permissao) mantém a bolha local como falhou', async () => {
  const { browser, page } = await abrir({ falha: 'sem_permissao' });
  try {
    await page.click('.wavistas [data-vista="grupos"]');
    await page.click('.wai[data-g="g1"]');
    await page.fill('#grtxt', 'Teste');
    await page.press('#grtxt', 'Enter');
    await page.waitForSelector('#grmsgs .wam.falhou');
    assert.match(await page.textContent('#grmsgs .wam.falhou'), /não permite/);
  } finally { await browser.close(); }
});

test('grupos: arquivo vai como mídia com legenda', async () => {
  const { browser, page } = await abrir();
  try {
    await page.click('.wavistas [data-vista="grupos"]');
    await page.click('.wai[data-g="g1"]');
    await page.waitForSelector('#grtxt');
    await page.evaluate(() => grArquivo(new File(['%PDF-1.4 teste'], 'calendario.pdf', { type: 'application/pdf' })));
    await page.fill('#grleg', 'Calendário 27.1');
    await page.click('#grfok');
    await page.waitForFunction(() => QA.fn.length === 1);
    const [nome, b] = await page.evaluate(() => QA.fn[0]);
    assert.equal(nome, 'wa-grupo-enviar');
    assert.equal(b.acao, 'midia'); assert.equal(b.mime, 'application/pdf'); assert.equal(b.nome, 'calendario.pdf');
    assert.equal(b.legenda, 'Calendário 27.1'); assert.equal(b.assinar, true); assert.ok(b.base64.length > 10);
  } finally { await browser.close(); }
});

test('admin sem exceção (Eliane/Isaac): não vê a aba Grupos nem chama o banco dos grupos', async () => {
  const { browser, page } = await abrir({ papel: 'admin' });
  try {
    assert.equal(await page.locator('.wavistas').count(), 0);
    assert.equal((await chamadas(page, 'crm_wa_grupos_listar')).length, 0);
  } finally { await browser.close(); }
});

test('exceção individual (admin com wa_grupos = editar) vê a aba', async () => {
  const { browser, page } = await abrir({ papel: 'admin', permissoes: { wa_grupos: 'editar' } });
  try { assert.equal(await page.locator('.wavistas [data-vista="grupos"]').count(), 1); }
  finally { await browser.close(); }
});

test('unidade sem grupos (Queimados/JA): secretaria não vê a aba', async () => {
  const { browser, page } = await abrir({ grupos: [] });
  try {
    assert.equal(await page.locator('.wavistas').count(), 0);
  } finally { await browser.close(); }
});

test('conta fora do funil: sem Criar lead e sem sugestão; Transferir para o comercial', async () => {
  const { browser, page } = await abrir({ criaLead: false });
  try {
    await page.evaluate(() => waAbrir('c1'));
    await page.waitForSelector('#watcom');
    assert.equal(await page.locator('#wanovolead, #wanovolead2').count(), 0);
    assert.equal(await page.locator('#wasugok').count(), 0);
    assert.doesNotMatch(await page.textContent('.wai[data-c="c1"]'), /sugestão/);
    await page.click('#watcom');
    await page.waitForSelector('#wtcnome');
    assert.equal(await page.inputValue('#wtcnome'), 'Maria Souza', 'nome_contato primeiro');
    await page.fill('#wtcnota', 'Quer inglês para o filho de 8 anos');
    await page.click('#wtcok');
    await page.waitForFunction(() => QA.rpc.some(x => x[0] === 'crm_wa_transferir_comercial'));
    const c = await chamadas(page, 'crm_wa_transferir_comercial');
    assert.deepEqual(c[0][1], { p_conversa: 'c1', p_nome: 'Maria Souza', p_nota: 'Quer inglês para o filho de 8 anos' });
    await page.waitForFunction(() => /Transferido para Patrick Miguez/.test(document.getElementById('toast').textContent));
    assert.equal(await page.locator('#gov.open').count(), 0, 'modal fecha');
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('transferência recusada pelo banco: avisa e o modal fica aberto', async () => {
  const { browser, page } = await abrir({ criaLead: false, transf: { ok: false, erro: 'sem_numero_principal' } });
  try {
    await page.evaluate(() => waAbrir('c1'));
    await page.click('#watcom');
    await page.click('#wtcok');
    await page.waitForFunction(() => /número principal/.test(document.getElementById('toast').textContent));
    assert.equal(await page.locator('#gov.open').count(), 1);
    assert.equal(await page.isDisabled('#wtcok'), false);
  } finally { await browser.close(); }
});

test('conta do funil (cria_lead true ou ausente): continua Criar lead e sugestão, sem Transferir para o comercial', async () => {
  for (const criaLead of [true, undefined]) {
    const { browser, page } = await abrir({ criaLead });
    try {
      await page.evaluate(() => waAbrir('c1'));
      await page.waitForSelector('#wanovolead');
      assert.equal(await page.locator('#watcom, #watcom2').count(), 0);
    } finally { await browser.close(); }
  }
});

test('módulo wa_grupos entra na lista do editor de permissões mesmo sem linha em crm_modulos', async () => {
  const { browser, page } = await abrir();
  try {
    const r = await page.evaluate(async () => {
      await loadPerms();
      return { mods: MODULOS.map(m => m.modulo), html: permCorpo(() => '', true) };
    });
    assert.deepEqual(r.mods, ['conversas', 'wa_grupos', 'calc']);
    assert.match(r.html, /Grupos do WhatsApp/);
    assert.match(r.html, /data-m="wa_grupos"/);
  } finally { await browser.close(); }
});
