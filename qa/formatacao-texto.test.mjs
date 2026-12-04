/* Formatacao de texto (04/12/2026): marcacao do WhatsApp nas conversas e no
   compositor, atalhos no editor rico.
   Uso:  CRM_HTML=/caminho/index.html node --test qa/formatacao-texto.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';

const HTML = process.env.CRM_HTML;
if (!HTML) throw new Error('defina CRM_HTML com o caminho do index.html');
const FILE = pathToFileURL(HTML).href;
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

async function abrir(viewport = { width: 1440, height: 900 }, eu = 'u1') {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport });
  await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
  await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => { page._erros = (page._erros || []).concat(String(e)); });
  await page.goto(FILE);
  await page.evaluate((eu) => {
    const agora = Date.now();
    window.QA = { chamadas: [], waSend: 0, notas: [], mencoes: [] };
    const iso = (m) => new Date(agora - m * 60000).toISOString();
    QA.notas = [{ id: 'n0', conversa_id: 'c1', autor_id: 'u2', autor_nome: 'Roberta Marques', texto: '@Pedro já liguei, sem resposta', apagada: false,
      created_at: iso(30), editada_em: null, mencoes: [{ usuario_id: 'u1', nome: 'Pedro', lida_em: null }] }];
    QA.mencoes = [{ nota_id: 'n0', conversa_id: 'c1', autor_nome: 'Roberta Marques', texto: '@Pedro já liguei', contato: 'Maria' }];
    const PESSOAS = [{ usuario_id: 'u1', nome: 'Pedro' }, { usuario_id: 'u2', nome: 'Roberta Marques' }, { usuario_id: 'u3', nome: 'Patrick Miguez' }];
    const conv = { id: 'c1', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '5521999990000', nome_perfil: 'Maria',
      atendente_id: 'u2', atendente_nome: 'Roberta Marques', status: 'aberta', nao_lidas: 0, ultima_mensagem_em: iso(5),
      ultima_previa: 'oi', lead: null, lead_id: null, seguidores: [] };
    const msgs = [
      { id: 'm1', conversa_id: 'c1', direcao: 'entrada', tipo: 'texto', texto: 'Oi, *quero* saber do _curso_ ~ontem~\n- um\n- dois', wa_timestamp: iso(60), status: 'recebido' },
      { id: 'm2', conversa_id: 'c1', direcao: 'saida', tipo: 'texto', texto: 'Olá! Claro', wa_timestamp: iso(10), status: 'lido', autor_id: 'u2' }
    ];
    window.waRpc = async function (nome, args) {
      QA.chamadas.push([nome, args]);
      switch (nome) {
        case 'crm_wa_painel': return { eu: { usuario_id: eu, nivel: eu === 'u1' ? 3 : 2, ve_tudo: eu === 'u1' },
          contas: [{ id: 'k1', provider: 'evolution', rotulo: 'Taquara', numero_e164: '5521900000000' }], templates: [],
          agentes: [{ usuario_id: 'u2', nome: 'Roberta Marques', abertas: 1 }, { usuario_id: 'u3', nome: 'Patrick Miguez', abertas: 0 }] };
        case 'crm_wa_conversas_listar': return [Object.assign({}, conv)];
        case 'crm_wa_mensagens_listar': return msgs;
        case 'crm_wa_notas_listar': return QA.notas.slice();
        case 'crm_wa_notas_pessoas': return PESSOAS;
        case 'crm_wa_mencoes_pendentes': return QA.mencoes.slice();
        case 'crm_wa_mencoes_marcar_lidas': QA.mencoes = []; return 1;
        case 'crm_wa_nota_criar': {
          const ment = PESSOAS.filter(p => args.p_mencoes.includes(p.usuario_id)).map(p => ({ usuario_id: p.usuario_id, nome: p.nome, lida_em: null }));
          QA.notas.push({ id: 'n' + QA.notas.length, conversa_id: args.p_conversa_id, autor_id: eu, autor_nome: 'Pedro', texto: args.p_texto,
            apagada: false, created_at: new Date().toISOString(), editada_em: null, mencoes: ment });
          return { id: 'nx', mencoes: args.p_mencoes };
        }
        case 'crm_wa_nota_editar': {
          const n = QA.notas.find(x => x.id === args.p_nota_id); n.texto = args.p_texto; n.editada_em = new Date().toISOString();
          n.mencoes = PESSOAS.filter(p => args.p_mencoes.includes(p.usuario_id)).map(p => ({ usuario_id: p.usuario_id, nome: p.nome }));
          return { id: n.id, mencoes: args.p_mencoes };
        }
        case 'crm_wa_nota_apagar': { const n = QA.notas.find(x => x.id === args.p_nota_id); n.apagada = true; n.texto = null; return null; }
        case 'crm_wa_fila_listar': return [];
        case 'crm_respostas_rapidas': return [];
        default: return [];
      }
    };
    window.waFn = async function (nome) { if (nome === 'wa-send') QA.waSend++; return {}; };
    window.waRespCarregar = async function () { };
  }, eu);
  await page.evaluate(() => {
    document.getElementById('login').classList.add('off');
    currentUser = 'Pedro'; tab = 'conversas'; window.sessTok = () => 'tok-qa';
    return openConversas();
  });
  await page.waitForSelector('.wai[data-c="c1"]');
  return { browser, page };
}


test('mensagem recebida renderiza a marcação do WhatsApp', async () => {
  const { browser, page } = await abrir();
  try {
    await page.click('.wai[data-c="c1"]');
    await page.waitForSelector('.wam[data-m="m1"]');
    const h = await page.locator('.wam[data-m="m1"] .tx').innerHTML();
    assert.match(h, /<b>quero<\/b>/);
    assert.match(h, /<i>curso<\/i>/);
    assert.match(h, /<s>ontem<\/s>/);
    assert.equal(await page.locator('.wam[data-m="m1"] .wafmt-li').count(), 2);
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('compositor: barra na linha das abas, botões e atalhos escrevem a marcação', async () => {
  const { browser, page } = await abrir();
  try {
    await page.click('.wai[data-c="c1"]');
    await page.waitForSelector('#watxt');
    await page.waitForSelector('.wamodo .mkbar');
    const ta = page.locator('#watxt');
    await ta.click();
    await ta.pressSequentially('ola mundo');
    await page.evaluate(() => { const t = document.getElementById('watxt'); t.setSelectionRange(4, 9); });
    await page.click('.wamodo .mkbar button[title^="Negrito"]');
    assert.equal(await ta.inputValue(), 'ola *mundo*');
    await page.evaluate(() => { const t = document.getElementById('watxt'); t.setSelectionRange(0, 3); });
    await page.keyboard.press(MOD + '+i');
    assert.equal(await ta.inputValue(), '_ola_ *mundo*');
    await page.click('.wamodo .mkbar button[title^="Lista com"]');
    assert.equal(await ta.inputValue(), '- _ola_ *mundo*');
    assert.equal(await page.evaluate(() => QA.waSend), 0, 'formatar não envia');
    /* nota interna também tem a barra */
    await page.click('.wamodo [data-modo="nota"]');
    await page.waitForSelector('#wantxt');
    await page.waitForSelector('.wamodo .mkbar');
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});

test('editor rico: *x* vira negrito, "- " abre lista, nada de zero-width no valor', async () => {
  const { browser, page } = await abrir();
  try {
    await page.evaluate(() => {
      const d = document.createElement('div'); d.id = 'qaBox';
      d.innerHTML = '<textarea id="qa_rt"></textarea>'; document.body.appendChild(d);
    });
    await page.waitForSelector('#qaBox .rted');
    assert.equal(await page.locator('#qaBox .rtbar button[title^="Tachado"]').count(), 1);
    const ed = page.locator('#qaBox .rted');
    await ed.click();
    await ed.pressSequentially('isso é *forte* e _leve_ ok');
    let v = await page.locator('#qa_rt').inputValue();
    assert.match(v, /<b>forte<\/b>/);
    assert.match(v, /<i>leve<\/i>/);
    assert.ok(!v.includes('​'));
    assert.ok(!/<b>[^<]*ok/.test(v), 'texto depois do negrito não fica negrito');
    await page.keyboard.press('Enter');
    await ed.pressSequentially('- item um');
    v = await page.locator('#qa_rt').inputValue();
    assert.match(v, /<ul><li>item um/);
    assert.deepEqual(page._erros || [], []);
  } finally { await browser.close(); }
});
