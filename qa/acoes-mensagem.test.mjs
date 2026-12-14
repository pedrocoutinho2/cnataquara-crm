/* Ações da mensagem na lateral do balão (14/12/2026): reagir, responder, encaminhar, mais.
   Prova que hover/toque não mexem no layout, que a barra fica fora do balão e o que cada botão manda.
   Uso:  CRM_HTML=/caminho/index.html [CHROME=/usr/bin/google-chrome] [THEME=dark] node qa/acoes-mensagem.test.mjs
   Mocka waRpc, waFn e api: nada sai para o banco. Sai com código 1 se algo falhar. */
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
const FILE = pathToFileURL(process.env.CRM_HTML).href;
const browser = await chromium.launch(process.env.CHROME?{executablePath:process.env.CHROME}:{});
async function abrir(opts={}){
const ctx = await browser.newContext({ viewport: opts.vp||{ width: 1440, height: 900 }, hasTouch:!!opts.touch, isMobile:!!opts.touch });
await ctx.route('**/rest/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '[]' }));
await ctx.route('**/functions/v1/**', r => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
await ctx.route('https://arquivo.test/**', r => r.fulfill({ status: 200, contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==','base64') }));
const page = await ctx.newPage();
page._erros=[];page.on('pageerror', e => page._erros.push(String(e)));
await page.goto(FILE);
await page.evaluate(() => {
  const agora = new Date().toISOString(); const antes=new Date(Date.now()-3600e3).toISOString();
  window.QA={send:[]};
  const msgs=[
    { id: 'm1', direcao: 'entrada', tipo: 'texto', texto: 'Oi, quero saber o preço do curso de inglês para adolescente, tem turma à noite?', wa_message_id: 'W1', status: 'recebido', wa_timestamp: antes },
    { id: 'm2', direcao: 'saida', tipo: 'texto', texto: '*Pedro*: Fala, Fernando', wa_message_id: 'W2', status: 'lido', autor_id: 'u1', wa_timestamp: agora },
    { id: 'm3', direcao: 'saida', tipo: 'texto', texto: '*Pedro*: Implementei algumas coisas novas', wa_message_id: 'W3', status: 'lido', autor_id: 'u1', wa_timestamp: agora, reacoes:{contato:'👍'} },
    { id: 'm4', direcao: 'entrada', tipo: 'imagem', texto: 'olha', midia_path:'x/y.png', midia_mime:'image/png', wa_message_id: 'W4', status: 'recebido', wa_timestamp: agora },
    { id: 'm5', direcao: 'entrada', tipo: 'texto', texto: 'Ok', wa_message_id: 'W5', status: 'recebido', wa_timestamp: agora }];
  const conv=[{ id: 'c1', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521999990000', wa_id: '5521999990000', wa_chave: '2199990000', nome_perfil: 'Fernando', atendente_id: 'u1', atendente_nome: 'Pedro', status: 'aberta', nao_lidas: 0, ultima_mensagem_em: agora, ultima_previa: 'oi', lead: null, lead_id: null, seguidores: [] },
   { id: 'c2', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521988887777', wa_id: '5521988887777', nome_perfil: 'Ana Souza', atendente_id: 'u1', status: 'aberta', ultima_mensagem_em: antes, lead:null, seguidores:[] },
   { id: 'c3', conta_id: 'k2', conta_provider: 'cloud', numero_e164: '+5521977776666', wa_id: '5521977776666', nome_perfil: 'Bruno Cloud', atendente_id: 'u1', status: 'aberta', ultima_mensagem_em: antes, lead:null, seguidores:[] },
   { id: 'c4', conta_id: 'k1', conta_provider: 'evolution', numero_e164: '+5521966665555', wa_id: '5521966665555', nome_perfil: 'Outra Pessoa', atendente_id: 'u9', status: 'aberta', ultima_mensagem_em: antes, lead:null, seguidores:[] }];
  window.waRpc = async function (nome, args) {
    switch (nome) {
      case 'crm_wa_painel': return { eu: { usuario_id: 'u1', nivel: 2, ve_tudo: false }, contas:[{ id: 'k1', provider: 'evolution', rotulo: 'Principal', numero_e164: '5521900000000', principal: true }], templates: [], agentes: [] };
      case 'crm_wa_mensagens_listar': return args.p_conversa_id==='c1'?msgs.map(m=>Object.assign({conversa_id:'c1'},m)):[];
      case 'crm_wa_conversas_listar': return conv.map(c=>Object.assign({},c));
      default: return [];
    }};
  window.waFn = async function(n,b){QA.send.push([n,JSON.parse(JSON.stringify(b))]); if(n==='wa-media')return {url:'https://arquivo.test/a.png',mime:'image/png'}; if(b.conversa_id==='c2'&&QA.falhaC2){const e=new Error('x');e.codigo='optout';throw e;} return {ok:true};};
  window.api = async()=>[]; window.podeEditar=()=>true; window.waRespCarregar=async()=>{};
});
await page.evaluate(() => { document.getElementById('login').classList.add('off'); currentUser='Pedro'; tab='conversas'; window.sessTok=()=>'t'; return openConversas(); });
await page.waitForTimeout(400);
await page.click('.wai[data-c="c1"]');
await page.waitForSelector('.wam[data-m="m5"]');
await page.waitForTimeout(400);
return {ctx,page};
}
const pos=p=>p.evaluate(()=>JSON.stringify([...document.querySelectorAll('.wam')].map(e=>{const b=e.getBoundingClientRect();return [b.left|0,b.top|0,b.width|0,b.height|0];})));
const assert=(c,m)=>{ if(!c){console.log('FALHOU:',m);process.exitCode=1;} else console.log('ok:',m); };
// 1 desktop
{ const {page}=await abrir();
  if(process.env.THEME)await page.evaluate(t=>document.documentElement.setAttribute('data-theme',t),process.env.THEME);
  const p0=await pos(page);
  for (const id of ['m1','m3','m4']){
    await page.hover(`.wam[data-m="${id}"]`); await page.waitForTimeout(200);
    assert(await pos(page)===p0, 'hover em '+id+' não mexe nas mensagens');
    const r=await page.evaluate(id=>{const w=document.querySelector(`.wam[data-m="${id}"]`),t=w.querySelector('.wamtool');const a=w.getBoundingClientRect(),b=t.getBoundingClientRect();return {op:getComputedStyle(t).opacity,bl:a.left,br:a.right,tl:b.left,tr:b.right,n:t.querySelectorAll('button').length};},id);
    assert(r.op==='1','barra visível no hover '+id);
    assert(id==='m3'? r.tr<=r.bl+1 : r.tl>=r.br-1, 'barra fora do balão, na lateral ('+id+')');
    const esp={m1:3,m3:5,m4:3}[id];
    assert(r.n===esp,esp+' botões em '+id+' ('+r.n+')');
  }
  // mover do balão até a barra sem perder o hover
  const tb=await page.locator('.wam[data-m="m1"] .wamtool button[data-mfwd]').boundingBox();
  await page.hover('.wam[data-m="m1"]'); await page.mouse.move(tb.x+tb.width/2,tb.y+tb.height/2,{steps:8});
  assert(await page.evaluate(()=>getComputedStyle(document.querySelector('.wam[data-m="m1"] .wamtool')).opacity)==='1','barra continua ao levar o mouse até ela');
  // reação
  await page.click('.wam[data-m="m1"] [data-mreac]');
  assert(await page.locator('#wareacpop button').count()===6,'reações rápidas abertas');
  assert(await pos(page)===p0,'popover de reação não mexe nas mensagens');
  await page.click('#wareacpop button >> nth=1');
  await page.waitForTimeout(200);
  let q=await page.evaluate(()=>QA.send);
  assert(JSON.stringify(q.at(-1))===JSON.stringify(['wa-send',{acao:'reagir',mensagem_id:'m1',emoji:'❤️'}]),'reagir manda acao reagir');
  // responder
  await page.hover('.wam[data-m="m1"]');await page.click('.wam[data-m="m1"] [data-mresp]');
  assert(await page.locator('.wacit').count()===1,'responder cita no compositor');
  await page.click('#wacitx');
  // sem botão Mais; editar e apagar direto na barra (só mensagem da escola)
  assert(await page.locator('[data-mact]').count()===0,'sem botão Mais');
  assert(await page.locator('.wam[data-m="m1"] [data-med], .wam[data-m="m1"] [data-mapag]').count()===0,'mensagem do contato não tem editar/apagar');
  await page.hover('.wam[data-m="m3"]');await page.click('.wam[data-m="m3"] [data-med]');
  assert(await page.inputValue('#watxt')==='Implementei algumas coisas novas','editar leva texto sem assinatura ao compositor');
  await page.click('#wacitx');
  await page.hover('.wam[data-m="m3"]');await page.click('.wam[data-m="m3"] [data-mapag]');
  await page.evaluate(()=>QA.send=[]);
  await page.click('#waapok');await page.waitForTimeout(200);
  q=await page.evaluate(()=>QA.send);
  assert(JSON.stringify(q[0])===JSON.stringify(['wa-send',{acao:'apagar',mensagem_id:'m3'}]),'apagar pede confirmação e manda acao apagar');
  // encaminhar texto
  await page.hover('.wam[data-m="m3"]');await page.click('.wam[data-m="m3"] [data-mfwd]');
  const nomes=await page.locator('#wafwdl .nm').allTextContents();
  assert(nomes.length===3 && !nomes.join().includes('Outra Pessoa'),'destinos só conversas que posso responder: '+nomes.join(' | '));
  await page.fill('#wafwdq','ana'); assert(await page.locator('#wafwdl .nm').count()===1,'busca por nome');
  await page.check('[data-fwd="c2"]'); await page.fill('#wafwdq','');
  assert(await page.isChecked('[data-fwd="c2"]'),'marcação sobrevive à busca');
  await page.check('[data-fwd="c3"]');
  await page.evaluate(()=>QA.send=[]);
  await page.click('#wafwdok'); await page.waitForTimeout(300);
  q=await page.evaluate(()=>QA.send);
  assert(JSON.stringify(q)===JSON.stringify([['wa-send',{conversa_id:'c2',texto:'Implementei algumas coisas novas'}],['wa-send',{conversa_id:'c3',texto:'Implementei algumas coisas novas'}]]),'encaminha texto sem assinatura antiga '+JSON.stringify(q));
  // encaminhar imagem
  await page.hover('.wam[data-m="m4"]');await page.click('.wam[data-m="m4"] [data-mfwd]');
  const n2=await page.locator('#wafwdl .nm').allTextContents();
  assert(!n2.join().includes('Bruno'),'mídia não oferece número da Cloud API');
  await page.evaluate(()=>{QA.send=[];QA.falhaC2=true;});
  await page.check('[data-fwd="c2"]');await page.check('[data-fwd="c1"]');
  await page.click('#wafwdok'); await page.waitForTimeout(500);
  q=await page.evaluate(()=>QA.send.map(x=>[x[0],x[1].acao,x[1].conversa_id,x[1].mime,x[1].legenda,(x[1].base64||'').slice(0,22)]));
  console.log(JSON.stringify(q));
  assert(q[0][0]==='wa-media'&&q[1][1]==='midia'&&q[1][5].startsWith('data:image/png;base64'),'mídia baixada e reenviada');
  assert(await page.locator('#gmbody li').count()===1,'falha (opt-out) listada');
  assert(page._erros.length===0,'sem erro de JS '+page._erros);
}
// 2 toque
{ const {page}=await abrir({touch:true,vp:{width:390,height:800}});
  const p0=await pos(page);
  await page.tap('.wam[data-m="m1"] .tx');
  assert(await page.evaluate(()=>document.querySelector('.wam[data-m="m1"]').classList.contains('tool')),'toque mostra barra');
  assert(await pos(page)===p0,'toque não mexe nas mensagens');
  await page.tap('.wam[data-m="m5"] .tx');
  assert(await page.locator('.wam.tool').count()===1,'só uma barra aberta');
  assert(page._erros.length===0,'sem erro de JS (toque)');
}
await browser.close();
