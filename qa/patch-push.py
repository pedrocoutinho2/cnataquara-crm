#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Notificacoes push + guia de instalacao e notificacoes, 17/12/2026. Rede (as tres unidades).

Decisao do Pedro (17/12/2026): push vira o canal principal das notificacoes do APP;
WhatsApp vira reforco (escala no banco quando a notificacao nao e' aberta a tempo).
O roteamento todo mora no banco (crm_notif_rotear, crm_notif_rotina, crm_notif_pegar)
e na Edge Function crm-notificacoes-enviar (v3). Este patch so faz o lado do aparelho:

- sw.js: eventos push (mostra a notificacao com som do sistema; avisa a aba aberta),
  notificationclick (foca a janela do APP ou abre no lugar certo).
- index.html:
  * inscricao do aparelho (crm_push_inscrever), chave VAPID publica lida do banco
    (crm_push_vapid_publica: a privada fica no Vault e nunca vem ao front);
  * em todo acesso a inscricao deste aparelho passa a ser de quem esta logado;
    ao sair, o aparelho para de receber os avisos de quem saiu (crm_push_remover);
  * com a aba aberta, push recebido toca o bipe do APP e mostra toast;
  * clique na notificacao ou abrir o lead/conversa marca como lida (crm_notif_ler),
    o que cancela o reforco por WhatsApp;
  * GUIA de instalacao e notificacoes (crm_usuario_guias, guia 'pwa_notificacoes_2026_12'):
    abre em todo acesso ate a pessoa marcar "Li e fiz" e concluir; passo a passo guiado
    (o que muda, instalar no computador, instalar no celular, ativar notificacoes +
    teste, uso sem internet, confirmacao). Depois de concluido, reabre so no aparelho
    que ainda nao ativou as notificacoes (no maximo 1x por semana se adiar).
    Gestao (rel_unidade) ve quem ja fez (crm_guia_relatorio). Reabre pelo botao
    "Notificacoes e instalacao" na janela de Novidades.

Uso: python3 qa/patch-push.py index.html sw.js
"""
import io, sys

SRC, SW = sys.argv[1], sys.argv[2]
s = io.open(SRC, encoding='utf-8').read()
w = io.open(SW, encoding='utf-8').read()
assert 'crm_push_inscrever' not in s, 'patch ja aplicado no index.html'
assert "addEventListener('push'" not in w, 'patch ja aplicado no sw.js'


def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (old[:80], c)
    s = s.replace(old, new)


# ---------- 1. CSS (dentro do <style> principal) ----------
rep('.offbar.on{display:block}\n</style>', '''.offbar.on{display:block}
/* ===== Guia de notificacoes e instalacao (17/12/2026) ===== */
.gpassos{display:flex;gap:4px;margin:0 0 14px}
.gpassos i{flex:1;height:4px;border-radius:4px;background:var(--grayLine)}
.gpassos i.on{background:var(--redSolid)}
.gbody p{margin:0 0 10px;line-height:1.5}
.gbody ol,.gbody ul{margin:6px 0 10px 20px;padding:0;line-height:1.5}
.gbody li{margin:4px 0}
.gbody h3{font-size:16px;margin:0 0 10px}
.gbloco{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:12px 0;background:var(--surface)}
.gbloco h4{margin:0 0 6px;font-size:13.5px}
.gch{display:inline-block;font-size:11px;font-weight:700;border-radius:var(--r-pill);padding:2px 9px;background:var(--surface);border:1px solid var(--line);color:var(--gray);white-space:nowrap}
.gch.ok{background:var(--okBg);color:var(--ok);border-color:var(--ok)}
.gchk{display:flex;gap:10px;align-items:flex-start;padding:10px 0;cursor:pointer;line-height:1.4}
.gchk input{width:19px;height:19px;flex:0 0 auto;margin-top:1px;accent-color:var(--blue)}
.glin{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--line)}
.glin:last-child{border-bottom:0}
.gacao{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
.gdica{font-size:12.5px;color:var(--gray);line-height:1.45}
.gdica summary{cursor:pointer;font-weight:600;color:var(--ink);margin:6px 0}
.gtab{width:100%;border-collapse:collapse;font-size:12.5px;margin-top:8px}
.gtab th,.gtab td{text-align:left;padding:6px 4px;border-bottom:1px solid var(--line)}
#guiaprox:disabled{opacity:.45;cursor:not-allowed}
</style>''')

# ---------- 2. Modal do guia + botao na janela de Novidades ----------
rep('<div class="ov" id="novov">', '''<div class="ov" id="guiaov">
  <div class="modal" style="max-width:600px">
    <div class="mhead">
      <h2 id="guiatit">Notificações e APP instalado</h2>
      <div class="msub" id="guiasub"></div>
      <button class="mx" id="guiax" aria-label="Fechar">&#10005;</button>
    </div>
    <div class="mbody gbody" id="guiabody"></div>
    <div class="mfoot"><button class="btn" id="guiadepois">Fazer depois</button><div class="spacer"></div><button class="btn" id="guiavolta">Voltar</button><button class="btn primary" id="guiaprox">Próximo</button></div>
  </div>
</div>

<div class="ov" id="novov">''')
rep('<div class="mfoot"><div class="spacer"></div><button class="btn primary" id="novok">Entendi</button></div>',
    '<div class="mfoot"><button class="btn" id="novguia">Notificações e instalação</button><div class="spacer"></div><button class="btn primary" id="novok">Entendi</button></div>')

# ---------- 3. Entrar: guia antes das novidades; clique de notificacao pela URL ----------
rep('    setTimeout(novidadesAuto,500);\n',
    '    setTimeout(function(){notifDaUrl();guiaAuto().then(function(abriu){if(!abriu)novidadesAuto();});},500);\n')

# ---------- 4. Sair: o aparelho para de receber os avisos de quem saiu ----------
rep('''function sair(){
  sessLimpar();
  offLimpar().then(function(){location.reload();});
}''', '''function sair(){
  var feito=false;
  var seguir=function(){if(feito)return;feito=true;sessLimpar();offLimpar().then(function(){location.reload();});};
  pushSairAparelho().then(seguir,seguir);
  setTimeout(seguir,2500);
}''')

# ---------- 5. Abrir conversa ou lead reconhece a notificacao (cancela o reforco) ----------
rep('''async function waAbrir(id){
''', '''async function waAbrir(id){
  notifLerItem({p_conversa:id});
''')
rep('''function openModal(id){
  const cfg=CFG[tab];
  editing=id;
''', '''function openModal(id){
  const cfg=CFG[tab];
  editing=id;
  if(id&&tab==='leads')notifLerItem({p_lead:id});
''')

# ---------- 6. Novidades 2026.12.17.2 (o guia explica; aviso:false para nao abrir duas janelas) ----------
rep("var CRM_VERSOES=[\n", """var CRM_VERSOES=[
  {v:'2026.12.17.2',data:'17/12/2026',aviso:false,itens:[
    'Os avisos do APP agora chegam como notificação no computador e no celular, com som, mesmo com o APP fechado.',
    'O WhatsApp virou reforço: se a notificação não for aberta a tempo, o mesmo aviso chega no seu WhatsApp. Abriu a notificação ou o item no APP, o reforço é cancelado. Aos domingos o reforço fica para segunda de manhã.',
    'Um guia passo a passo abre no acesso para instalar o APP e ativar as notificações em cada aparelho. Para rever, use o botão Notificações e instalação nesta janela.'
  ]},
""")

# ---------- 7. Modulo (antes do BOOT) ----------
MOD = r'''/* ===== Notificacoes push + guia de instalacao (17/12/2026, rede) =====
   Push e' o canal principal; WhatsApp e' reforco. A escala (quando o reforco sai) mora no banco:
   crm_notif_rotear, crm_notif_rotina, crm_notif_pegar e a Edge Function crm-notificacoes-enviar.
   A chave VAPID publica vem do banco (crm_push_vapid_publica); a privada fica no Vault.
   Guia 'pwa_notificacoes_2026_12' (crm_usuario_guias): abre em todo acesso ate concluir. Depois,
   so no aparelho que ainda nao ativou as notificacoes (adiado aqui = 7 dias sem perguntar).
   Patch: qa/patch-push.py. Teste: qa/push.test.mjs. */
var GUIA_ID='pwa_notificacoes_2026_12';
var GUIA={st:null,passo:0,passos:[],modoAparelho:false,instEvt:null,aberto:false,sub:null,testeEm:0,rel:null,ocupado:false};
var VAPIDPUB=null;

function apIOS(){var u=navigator.userAgent||'';return /iPhone|iPad|iPod/i.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1);}
function apAndroid(){return /Android/i.test(navigator.userAgent||'');}
function apCelular(){return apIOS()||apAndroid()||/Mobile/i.test(navigator.userAgent||'');}
function apInstalado(){try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;}catch(e){return false;}}
function apDispositivo(){
  var u=navigator.userAgent||'';
  var so=apIOS()?'iPhone/iPad':apAndroid()?'Android':/Windows/.test(u)?'Windows':/Macintosh/.test(u)?'Mac':'Outro';
  var nav=/Edg\//.test(u)?'Edge':/CriOS|Chrome\//.test(u)?'Chrome':/Firefox|FxiOS/.test(u)?'Firefox':/Safari\//.test(u)?'Safari':'Navegador';
  return so+' · '+nav+(apInstalado()?' · app':'');
}
function pushSuportado(){return 'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;}
function pushPermissao(){try{return ('Notification' in window)?Notification.permission:'indisponivel';}catch(e){return 'indisponivel';}}
function b64uBytes(t){t=String(t).replace(/-/g,'+').replace(/_/g,'/');while(t.length%4)t+='=';var b=atob(t),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u;}

window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();GUIA.instEvt=e;if(GUIA.aberto)guiaRender();});
window.addEventListener('appinstalled',function(){GUIA.instEvt=null;if(sessTok())guiaMarcar(apCelular()?'instalou_celular':'instalou_computador',true);});

async function pushInscricaoAtual(){
  if(!pushSuportado())return null;
  try{var reg=await navigator.serviceWorker.getRegistration('/');if(!reg)return null;return await reg.pushManager.getSubscription();}catch(e){return null;}
}
async function pushRegistrar(sub){
  var j=sub.toJSON();
  await api('/rpc/crm_push_inscrever',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_endpoint:j.endpoint,
    p_p256dh:j.keys.p256dh,p_auth:j.keys.auth,p_plataforma:apCelular()?'celular':'computador',p_dispositivo:apDispositivo()})});
}
async function pushChave(){
  if(VAPIDPUB)return VAPIDPUB;
  var k=await api('/rpc/crm_push_vapid_publica',{method:'POST',body:'{}'});
  if(!k||typeof k!=='string')throw new Error('sem_chave');
  return (VAPIDPUB=k);
}
/* Pede permissao (precisa de clique), inscreve o aparelho e registra no servidor. */
async function pushAtivar(){
  if(!pushSuportado())throw new Error(apIOS()&&!apInstalado()?'ios_sem_app':'sem_suporte');
  var p=await Notification.requestPermission();
  if(p!=='granted')throw new Error(p==='denied'?'negado':'sem_resposta');
  var chave=b64uBytes(await pushChave());
  await navigator.serviceWorker.register('/sw.js');
  var reg=await navigator.serviceWorker.ready;
  var sub=await reg.pushManager.getSubscription();
  if(sub&&sub.options&&sub.options.applicationServerKey){
    var atual=new Uint8Array(sub.options.applicationServerKey);
    var igual=atual.length===chave.length&&atual.every(function(b,i){return b===chave[i];});
    if(!igual){await sub.unsubscribe();sub=null;}
  }
  if(!sub)sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:chave});
  await pushRegistrar(sub);
  GUIA.sub=sub;
  return sub;
}
/* Em todo acesso: a inscricao deste aparelho passa a ser de quem esta logado agora. */
async function pushSincronizar(){
  if(!sessTok()||pushPermissao()!=='granted')return;
  var sub=await pushInscricaoAtual();
  GUIA.sub=sub;
  if(sub)try{await pushRegistrar(sub);}catch(e){}
}
/* Ao sair: este aparelho para de receber os avisos de quem saiu. */
async function pushSairAparelho(){
  var sub=await pushInscricaoAtual();
  if(!sub||!sessTok())return;
  try{await api('/rpc/crm_push_remover',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_endpoint:sub.endpoint})});}catch(e){}
}

/* Reconhecer a notificacao: cancela o reforco por WhatsApp. Sem rede, nao insiste. */
function notifLerItem(o){
  if(!sessTok()||navigator.onLine===false)return;
  api('/rpc/crm_notif_ler',{method:'POST',body:JSON.stringify(Object.assign({p_token:sessTok()},o))}).catch(function(){});
}
function notifEsperar(f,ms){
  return new Promise(function(res){var t0=Date.now();(function v(){var ok=false;try{ok=!!f();}catch(e){}
    if(ok)return res(true);if(Date.now()-t0>(ms||12000))return res(false);setTimeout(v,300);})();});
}
async function notifAbrir(id,un){
  if(!id||!sessTok())return;
  if(un&&UNIDADE&&un!==UNIDADE){toast('Esse aviso é de outra unidade. Troque de unidade para abrir.');return;}
  var r=null;
  try{r=await api('/rpc/crm_notif_ler',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_id:id})});}catch(e){return;}
  var it=r&&r.item;if(!it)return;
  if(it.tipo==='push_teste'){guiaMarcar('teste_recebido',true);toast('Notificação de teste recebida.');return;}
  if(it.tipo==='duet_sugestao'&&typeof openDuet==='function'){openDuet();return;}
  if(it.conversa_id&&tabLiberada('conversas')){
    if(tab!=='conversas')setTab('conversas');
    if(await notifEsperar(function(){return (WA.conversas||[]).some(function(c){return c.id===it.conversa_id;});}))waAbrir(it.conversa_id);
    return;
  }
  if(it.lead_id&&tabLiberada('leads'))goToAlert('leads',it.lead_id);
}
function notifDaUrl(){
  try{
    var q=new URLSearchParams(location.search),id=q.get('notif'),un=q.get('u');
    if(!id)return;
    q.delete('notif');q.delete('u');
    history.replaceState(null,'',location.pathname+(q.toString()?'?'+q.toString():'')+location.hash);
    notifAbrir(id,un);
  }catch(e){}
}
if('serviceWorker' in navigator){
  navigator.serviceWorker.addEventListener('message',function(e){
    var m=e.data||{};
    if(m.tipo==='crm-push'){
      var d=m.dados||{};
      if(d.tipo==='push_teste'&&sessTok())guiaMarcar('teste_recebido',true);
      if(d.unidade&&UNIDADE&&d.unidade!==UNIDADE)return;
      if(!document.hidden){bipe(2);toast((d.titulo||'Aviso')+(d.corpo?': '+d.corpo:''));}
    }else if(m.tipo==='crm-notif-click'){
      try{var u=new URL(m.url,location.origin);notifAbrir(u.searchParams.get('notif'),u.searchParams.get('u'));}catch(_){}
    }
  });
}

/* ---------- Guia ---------- */
function guiaFeito(k){var e=GUIA.st&&GUIA.st.etapas&&GUIA.st.etapas[k];return !!(e&&e.feito);}
function guiaAparelhoAtivo(){return pushPermissao()==='granted'&&!!GUIA.sub;}
function guiaAdiadoAqui(){var t=0;try{t=+localStorage.getItem('crm_guia_aparelho_adiado')||0;}catch(e){}return Date.now()-t<7*86400000;}
async function guiaCarregar(){
  GUIA.st=await api('/rpc/crm_guia_status',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_guia:GUIA_ID})});
  return GUIA.st;
}
async function guiaMarcar(etapa,feito){
  if(!sessTok())return;
  if(GUIA.st&&GUIA.st.etapas){var e=GUIA.st.etapas[etapa];if(e&&!!e.feito===!!feito)return;}
  try{
    GUIA.st=await api('/rpc/crm_guia_marcar',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_guia:GUIA_ID,p_etapa:etapa,p_feito:!!feito})});
  }catch(e){toast('Não foi possível salvar agora. Verifique a internet.');}
  if(GUIA.aberto)guiaRender();
}
/* Chamado ao entrar. Devolve true se abriu o guia (as novidades esperam). */
async function guiaAuto(){
  if(!sessTok()||navigator.onLine===false)return false;
  try{await guiaCarregar();}catch(e){return false;}
  await pushSincronizar();
  if(!GUIA.st.concluido_em){guiaAbrir(false);return true;}
  if(pushSuportado()&&pushPermissao()==='default'&&!guiaAdiadoAqui()){guiaAbrir(true);return true;}
  return false;
}
function guiaAbrir(modoAparelho){
  GUIA.modoAparelho=!!modoAparelho;
  GUIA.passos=GUIA.modoAparelho?['ativar']:['notif','pc','cel','ativar','offline','fim'];
  var salvo=0;try{salvo=+localStorage.getItem('crm_guia_passo')||0;}catch(e){}
  GUIA.passo=GUIA.modoAparelho?0:Math.min(Math.max(0,salvo),GUIA.passos.length-1);
  GUIA.aberto=true;GUIA.rel=null;
  $('guiaov').classList.add('open');lockScroll();
  pushInscricaoAtual().then(function(s){GUIA.sub=s;guiaRender();});
  guiaRender();
}
function guiaFechar(){
  GUIA.aberto=false;
  $('guiaov').classList.remove('open');
  unlockScroll();
  setTimeout(novidadesAuto,300);
}
async function guiaDepois(){
  if(GUIA.modoAparelho){try{localStorage.setItem('crm_guia_aparelho_adiado',String(Date.now()));}catch(e){}}
  else if(!(GUIA.st&&GUIA.st.concluido_em)){try{await api('/rpc/crm_guia_adiar',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_guia:GUIA_ID})});}catch(e){}}
  guiaFechar();
  if(!(GUIA.st&&GUIA.st.concluido_em))toast('Tudo bem. O guia volta no próximo acesso.');
}
function guiaIr(d){
  var p=GUIA.passos[GUIA.passo];
  if(d>0&&p==='notif')guiaMarcar('leu_notificacoes',true);
  if(d>0&&p==='offline')guiaMarcar('leu_offline',true);
  GUIA.passo=Math.min(Math.max(0,GUIA.passo+d),GUIA.passos.length-1);
  if(!GUIA.modoAparelho){try{localStorage.setItem('crm_guia_passo',String(GUIA.passo));}catch(e){}}
  guiaRender();
  var b=$('guiabody');if(b)b.scrollTop=0;
}
async function guiaConcluir(){
  if(GUIA.modoAparelho){guiaFechar();return;}
  if(!guiaFeito('li_e_fiz')){toast('Marque a confirmação para concluir.');return;}
  try{
    GUIA.st=await api('/rpc/crm_guia_concluir',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_guia:GUIA_ID})});
  }catch(e){toast('Não foi possível concluir agora. Verifique a internet.');return;}
  try{localStorage.removeItem('crm_guia_passo');}catch(e){}
  guiaFechar();
  toast('Tudo certo. Obrigado!');
}
function gChip(ok,txtOk,txtNao){return '<span class="gch'+(ok?' ok':'')+'">'+(ok?(txtOk||'Feito'):(txtNao||'Pendente'))+'</span>';}
function gChk(etapa,texto){
  return '<label class="gchk"><input type="checkbox" data-getapa="'+etapa+'"'+(guiaFeito(etapa)?' checked':'')+'><span>'+texto+'</span></label>';
}

function guiaPassoNotif(){
  return '<h3>Os avisos do APP agora chegam como notificação</h3>'+
    '<p>O APP CNA passa a avisar você por notificação no computador e no celular, <b>com som</b>, mesmo com o APP fechado.</p>'+
    '<div class="gbloco"><h4>E o WhatsApp?</h4>'+
    '<p style="margin:0">Vira reforço. Se você não abrir a notificação a tempo, o mesmo aviso chega no seu WhatsApp. Abriu a notificação ou o item no APP, o reforço é cancelado.</p></div>'+
    '<ul>'+
    '<li><b>Urgente</b>, como lead que a Dani passou para você: chega por notificação e WhatsApp ao mesmo tempo.</li>'+
    '<li><b>Os demais</b>: primeiro a notificação. Se ficar sem abrir, vai também para o WhatsApp.</li>'+
    '<li><b>Avisos só informativos</b> ficam só na notificação.</li>'+
    '<li>Aos domingos o reforço por WhatsApp fica para segunda de manhã. A notificação chega normalmente.</li>'+
    '</ul>'+
    '<p>Para funcionar, você vai <b>instalar o APP e ativar as notificações em cada aparelho</b> que usa no trabalho: o computador e o celular. Leva uns 3 minutos. Vamos juntos, um passo de cada vez.</p>';
}
function guiaPassoPC(){
  var h='<h3>Passo 1. Instalar o APP no computador</h3>';
  if(apCelular()){
    return h+'<p>Este passo é feito no computador do trabalho. Se já fez lá, marque abaixo. Se não usa computador no trabalho, pode seguir.</p>'+
      gChk('instalou_computador','Já instalei o APP no computador');
  }
  if(apInstalado()){
    if(!guiaFeito('instalou_computador'))guiaMarcar('instalou_computador',true);
    return h+'<div class="glin"><span>Você já está usando o APP instalado neste computador.</span>'+gChip(true)+'</div>';
  }
  return h+
    (GUIA.instEvt?'<div class="gacao"><button class="btn primary" id="ginstalar">Instalar o APP neste computador</button></div><p class="gdica">Clique no botão e confirme em Instalar. O APP abre numa janela própria e este guia continua lá.</p>':'')+
    '<ol>'+
    '<li><b>Chrome:</b> clique no ícone de instalar no fim da barra de endereço (um monitor com uma seta) e depois em <b>Instalar</b>. Se não aparecer, abra o menu <b>⋮</b> › <b>Transmitir, salvar e compartilhar</b> › <b>Instalar página como app</b>.</li>'+
    '<li><b>Edge:</b> menu <b>···</b> › <b>Aplicativos</b> › <b>Instalar este site como um aplicativo</b>.</li>'+
    '<li><b>Safari no Mac:</b> menu <b>Arquivo</b> › <b>Adicionar ao Dock</b>.</li>'+
    '</ol>'+
    '<p>Depois de instalar, o APP abre numa janela própria, com o ícone do CNA. Fixe na barra de tarefas (ou no Dock) e use sempre por ele. Este guia continua na janela nova.</p>'+
    gChk('instalou_computador','Já instalei o APP no computador');
}
function guiaPassoCel(){
  var h='<h3>Passo 2. Instalar o APP no celular</h3>';
  if(!apCelular()){
    return h+'<p>Pegue o celular, abra <b>crm.cnataquara.com.br</b> e entre com o mesmo e-mail e senha. O guia aparece lá também e mostra o jeito certo para o seu celular.</p>'+
      '<div class="gbloco"><h4>No iPhone</h4><p style="margin:0">Use o <b>Safari</b>. Nos outros navegadores do iPhone não dá para instalar.</p></div>'+
      gChk('instalou_celular','Já instalei o APP no celular');
  }
  if(apInstalado()){
    if(!guiaFeito('instalou_celular'))guiaMarcar('instalou_celular',true);
    return h+'<div class="glin"><span>Você já está usando o APP instalado neste celular.</span>'+gChip(true)+'</div>';
  }
  if(apIOS()){
    return h+'<ol>'+
      '<li>Confira se este endereço está aberto no <b>Safari</b>. Se estiver em outro navegador, abra o Safari e entre em <b>crm.cnataquara.com.br</b>.</li>'+
      '<li>Toque em <b>Compartilhar</b> (o quadrado com a seta para cima). Se não aparecer, toque em <b>···</b> primeiro.</li>'+
      '<li>Role e toque em <b>Adicionar à Tela de Início</b>, depois em <b>Adicionar</b>.</li>'+
      '<li>Feche o Safari e abra o <b>APP CNA</b> pelo ícone novo na tela de início. O guia continua de lá.</li>'+
      '</ol>'+
      '<div class="gbloco"><h4>Importante no iPhone</h4><p style="margin:0">As notificações só funcionam no APP aberto pelo ícone. Pelo Safari elas não chegam.</p></div>'+
      gChk('instalou_celular','Já instalei o APP no celular');
  }
  return h+
    (GUIA.instEvt?'<div class="gacao"><button class="btn primary" id="ginstalar">Instalar o APP neste celular</button></div>':'')+
    '<ol>'+
    '<li>No <b>Chrome</b>, toque no menu <b>⋮</b> (canto de cima).</li>'+
    '<li>Toque em <b>Adicionar à tela inicial</b> (ou <b>Instalar app</b>) e confirme em <b>Instalar</b>.</li>'+
    '<li>Abra o <b>APP CNA</b> pelo ícone novo. O guia continua de lá.</li>'+
    '</ol>'+
    gChk('instalou_celular','Já instalei o APP no celular');
}
function guiaPassoAtivar(){
  var cel=apCelular(),st=GUIA.st||{},perm=pushPermissao();
  var h='<h3>'+(GUIA.modoAparelho?'Ative as notificações neste aparelho':'Passo 3. Ativar as notificações')+'</h3>';
  if(GUIA.modoAparelho)h+='<p>Este '+(cel?'celular':'computador')+' ainda não recebe as notificações do APP. Leva 10 segundos.</p>';
  else h+='<p>Faça este passo <b>em cada aparelho</b>: aqui agora e depois no '+(cel?'computador':'celular')+'.</p>';
  h+='<div class="gbloco">'+
    '<div class="glin"><span>Computador</span>'+gChip((st.push_computador||0)>0,'Ativo','Falta ativar')+'</div>'+
    '<div class="glin"><span>Celular</span>'+gChip((st.push_celular||0)>0,'Ativo','Falta ativar')+'</div></div>';
  if(!pushSuportado()){
    if(apIOS()&&!apInstalado())return h+'<p><b>No iPhone, primeiro instale o APP</b> (passo anterior) e abra pelo ícone. Depois este passo aparece de novo lá.</p>';
    return h+'<p>Este navegador não recebe notificações. Use o <b>Chrome</b> ou o <b>Edge</b> no computador e, no celular, o APP instalado.</p>';
  }
  if(perm==='denied'){
    return h+'<p><b>As notificações estão bloqueadas neste '+(cel?'celular':'navegador')+'.</b> Para liberar:</p><ul>'+
      (cel?(apIOS()?'<li>Abra <b>Ajustes</b> › <b>Notificações</b> › <b>APP CNA</b> e ligue <b>Permitir Notificações</b> e <b>Sons</b>.</li>'
                  :'<li>Toque e segure o ícone do <b>APP CNA</b> › <b>Informações do app</b> › <b>Notificações</b> › ligue <b>Permitir</b>.</li>')
          :'<li>Clique no cadeado (ou no ícone de ajustes) à esquerda do endereço › <b>Notificações</b> › <b>Permitir</b>.</li>')+
      '<li>Volte aqui e toque em <b>Já liberei</b>.</li></ul>'+
      '<div class="gacao"><button class="btn primary" id="grecarregar">Já liberei</button></div>';
  }
  if(!guiaAparelhoAtivo()){
    return h+'<div class="gacao"><button class="btn primary" id="gativar">Ativar notificações neste '+(cel?'celular':'computador')+'</button></div>'+
      '<p class="gdica">O '+(cel?'celular':'navegador')+' vai perguntar se pode mostrar notificações. Toque em <b>Permitir</b>.</p>';
  }
  if(!guiaFeito(cel?'ativou_celular':'ativou_computador'))guiaMarcar(cel?'ativou_celular':'ativou_computador',true);
  var aguarde=GUIA.testeEm&&Date.now()-GUIA.testeEm<30000;
  return h+'<div class="glin"><span><b>Notificações ativas neste '+(cel?'celular':'computador')+'.</b></span>'+gChip(true,'Ativo')+'</div>'+
    '<h4 style="margin:14px 0 6px">Agora o teste</h4>'+
    '<p>Deixe o som ligado e toque no botão. Em alguns segundos chega uma notificação com som. Toque nela.</p>'+
    '<div class="gacao"><button class="btn" id="gteste"'+(aguarde?' disabled':'')+'>'+(aguarde?'Enviada. Aguarde...':'Enviar notificação de teste')+'</button></div>'+
    gChk('teste_recebido','Recebi a notificação de teste e ouvi o som')+
    '<details class="gdica"><summary>Não chegou ou não tocou?</summary><ul>'+
    (cel?'<li>Aumente o volume de notificação e desligue o modo silencioso, o <b>Não perturbe</b> ou o <b>Foco</b>.</li>'+
         (apIOS()?'<li>Em <b>Ajustes</b> › <b>Notificações</b> › <b>APP CNA</b>, ligue <b>Sons</b>.</li>':'<li>Em <b>Configurações</b> › <b>Apps</b> › <b>APP CNA</b> › <b>Notificações</b>, deixe ligado e com som.</li>')
        :'<li><b>Windows:</b> Configurações › Sistema › Notificações. Deixe o Chrome (ou Edge) ligado, com som, e o <b>Não incomodar</b> desligado.</li>'+
         '<li><b>Mac:</b> Ajustes do Sistema › Notificações › Google Chrome (ou APP CNA): Permitir, estilo <b>Alertas</b> e som ligado. Desligue o <b>Foco</b>.</li>')+
    '<li>Ainda nada? Avise a coordenação: o WhatsApp continua de reforço enquanto isso.</li></ul></details>';
}
function guiaPassoOffline(){
  return '<h3>Passo 4. Usar o APP sem internet</h3>'+
    '<p>Sem internet, o APP instalado continua abrindo <b>para consulta</b>, com os dados da última vez que você usou com internet:</p>'+
    '<ul><li>funil de clientes;</li><li>conversas do WhatsApp (só o texto, sem fotos e áudios);</li><li>turmas, preços e materiais.</li></ul>'+
    '<p>Uma faixa no topo mostra de quando são os dados.</p>'+
    '<div class="gbloco"><h4>Sem internet não salva nada</h4><p style="margin:0">O APP avisa e nada fica guardado para enviar depois. Anote e registre quando a conexão voltar.</p></div>'+
    '<ul><li>Os dados ficam só no seu aparelho e somem ao sair do APP ou depois de 7 dias.</li>'+
    '<li>Para estarem lá quando precisar, abra o APP com internet pelo menos uma vez por dia.</li></ul>';
}
function guiaPassoFim(){
  var st=GUIA.st||{};
  var itens=[
    ['Li como funcionam as notificações',guiaFeito('leu_notificacoes')],
    ['Instalei o APP no computador',guiaFeito('instalou_computador')],
    ['Instalei o APP no celular',guiaFeito('instalou_celular')],
    ['Ativei as notificações no computador',(st.push_computador||0)>0||guiaFeito('ativou_computador')],
    ['Ativei as notificações no celular',(st.push_celular||0)>0||guiaFeito('ativou_celular')],
    ['Recebi a notificação de teste',guiaFeito('teste_recebido')],
    ['Li como usar sem internet',guiaFeito('leu_offline')]
  ];
  var falta=itens.filter(function(x){return !x[1];}).length;
  var h='<h3>Pronto. Confira e confirme</h3><div class="gbloco">'+
    itens.map(function(x){return '<div class="glin"><span>'+x[0]+'</span>'+gChip(x[1])+'</div>';}).join('')+'</div>';
  if(falta)h+='<p class="gdica">Ficou algum passo pendente? Pode voltar agora ou concluir e fazer depois pelo botão <b>Notificações e instalação</b>, na janela de Novidades (clique na versão no rodapé do menu).</p>';
  h+=gChk('li_e_fiz','<b>Li as explicações e fiz o passo a passo</b> nos aparelhos que uso no trabalho.');
  if(podeVer('rel_unidade')){
    h+='<div class="gacao"><button class="btn" id="grel">'+(GUIA.rel?'Esconder quem já fez':'Ver quem da unidade já fez')+'</button></div>';
    if(GUIA.rel)h+='<table class="gtab"><thead><tr><th>Pessoa</th><th>Guia</th><th>Computador</th><th>Celular</th></tr></thead><tbody>'+
      GUIA.rel.map(function(p){return '<tr><td>'+esc(p.nome)+'</td><td>'+gChip(!!p.concluido_em,'Concluído','Não')+'</td><td>'+gChip(p.push_computador>0,'Ativo','Não')+'</td><td>'+gChip(p.push_celular>0,'Ativo','Não')+'</td></tr>';}).join('')+
      '</tbody></table>';
  }
  return h;
}
function guiaRender(){
  if(!GUIA.aberto)return;
  var p=GUIA.passos[GUIA.passo],ult=GUIA.passo===GUIA.passos.length-1;
  var corpo={notif:guiaPassoNotif,pc:guiaPassoPC,cel:guiaPassoCel,ativar:guiaPassoAtivar,offline:guiaPassoOffline,fim:guiaPassoFim}[p]();
  $('guiatit').textContent=GUIA.modoAparelho?'Notificações neste aparelho':'Notificações e APP instalado';
  $('guiasub').textContent=GUIA.modoAparelho?'':('Passo '+(GUIA.passo+1)+' de '+GUIA.passos.length);
  $('guiabody').innerHTML=(GUIA.passos.length>1?'<div class="gpassos">'+GUIA.passos.map(function(_,i){return '<i'+(i<=GUIA.passo?' class="on"':'')+'></i>';}).join('')+'</div>':'')+corpo;
  $('guiavolta').style.display=GUIA.passo>0?'':'none';
  $('guiadepois').textContent=GUIA.modoAparelho?'Agora não':'Fazer depois';
  var bp=$('guiaprox');
  bp.textContent=ult?'Concluir':'Próximo';
  bp.disabled=ult&&!GUIA.modoAparelho&&!guiaFeito('li_e_fiz');
  $('guiabody').querySelectorAll('[data-getapa]').forEach(function(c){c.onchange=function(){guiaMarcar(c.dataset.getapa,c.checked);};});
  var bi=$('ginstalar');
  if(bi)bi.onclick=async function(){
    var ev=GUIA.instEvt;if(!ev)return;GUIA.instEvt=null;
    try{ev.prompt();var r=await ev.userChoice;if(r&&r.outcome==='accepted')guiaMarcar(apCelular()?'instalou_celular':'instalou_computador',true);}catch(e){}
    guiaRender();
  };
  var ba=$('gativar');
  if(ba)ba.onclick=async function(){
    if(GUIA.ocupado)return;GUIA.ocupado=true;ba.disabled=true;ba.textContent='Ativando...';
    try{await pushAtivar();await guiaCarregar();toast('Notificações ativadas neste aparelho.');}
    catch(e){
      var m=String(e&&e.message||'');
      toast(m==='negado'?'As notificações foram bloqueadas. Veja como liberar.':m==='sem_resposta'?'Você não respondeu à pergunta do navegador. Tente de novo.':
        m==='ios_sem_app'?'No iPhone, abra o APP pelo ícone instalado.':'Não foi possível ativar agora. Tente de novo.');
    }
    GUIA.ocupado=false;guiaRender();
  };
  var bt=$('gteste');
  if(bt)bt.onclick=async function(){
    bt.disabled=true;
    try{await api('/rpc/crm_push_teste',{method:'POST',body:JSON.stringify({p_token:sessTok()})});GUIA.testeEm=Date.now();
      setTimeout(guiaRender,30500);}
    catch(e){toast(String(e&&e.message||'').indexOf('aguarde')>-1?'Aguarde alguns segundos para enviar de novo.':'Não foi possível enviar o teste agora.');}
    guiaRender();
  };
  var br=$('grecarregar');
  if(br)br.onclick=function(){location.reload();};
  var bl=$('grel');
  if(bl)bl.onclick=async function(){
    if(GUIA.rel){GUIA.rel=null;guiaRender();return;}
    try{GUIA.rel=await api('/rpc/crm_guia_relatorio',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_guia:GUIA_ID})})||[];}
    catch(e){toast('Não foi possível carregar a lista.');}
    guiaRender();
  };
}
$('guiaprox').onclick=function(){if(GUIA.passo===GUIA.passos.length-1)guiaConcluir();else guiaIr(1);};
$('guiavolta').onclick=function(){guiaIr(-1);};
$('guiadepois').onclick=guiaDepois;
$('guiax').onclick=guiaDepois;
$('novguia').onclick=async function(){
  fecharNovidades();
  if(!sessTok())return;
  try{await guiaCarregar();}catch(e){toast('Sem conexão para abrir o guia agora.');return;}
  try{localStorage.setItem('crm_guia_passo','0');}catch(e){}
  guiaAbrir(false);
};
document.addEventListener('visibilitychange',function(){
  if(!document.hidden&&GUIA.aberto&&sessTok())guiaCarregar().then(guiaRender).catch(function(){});
});

'''
rep('\nBOOT();\n', '\n' + MOD + 'BOOT();\n')

io.open(SRC, 'w', encoding='utf-8').write(s)

# ---------- 8. sw.js: push e clique ----------
w = w.replace("""   Ao mudar a lista de arquivos, suba VERSAO para limpar o cache antigo. */""",
"""   5. Notificacoes push (17/12/2026): mostra com o som do sistema, avisa a aba
      aberta (o APP toca o bipe proprio) e, no clique, foca a janela do APP ou
      abre no lugar certo (?notif=<id>&u=<unidade>). O conteudo vem cifrado da
      Edge Function crm-notificacoes-enviar; nada e' guardado aqui.
   Ao mudar a lista de arquivos, suba VERSAO para limpar o cache antigo. */""", 1)
assert 'Notificacoes push (17/12/2026)' in w
w += """
/* ===== Notificacoes push (17/12/2026) ===== */
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { titulo: 'APP CNA', corpo: e.data ? e.data.text() : '' }; }
  e.waitUntil((async function () {
    var cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    cs.forEach(function (c) { c.postMessage({ tipo: 'crm-push', dados: d }); });
    await self.registration.showNotification(d.titulo || 'APP CNA', {
      body: d.corpo || '',
      icon: '/icons/icon-192.png',
      badge: '/icons/favicon-32.png',
      tag: d.tag || d.id || 'crm',
      renotify: true,
      requireInteraction: !!d.critico,
      silent: false,
      vibrate: [120, 70, 120],
      timestamp: Date.now(),
      data: { url: d.url || '/', id: d.id || null }
    });
  })());
});

self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async function () {
    var cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
        await c.focus();
        c.postMessage({ tipo: 'crm-notif-click', url: url });
        return;
      }
    }
    await self.clients.openWindow(url);
  })());
});
"""
io.open(SW, 'w', encoding='utf-8').write(w)
print('ok: index.html e sw.js')
