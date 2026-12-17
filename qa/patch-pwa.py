#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""CRM instalavel (PWA) + consulta sem internet, 16/12/2026. Rede (as tres unidades).

Parte 1, app instalavel
- <head>: manifest, favicon, apple-touch-icon, metas do iOS. Nome fixo "CRM CNA".
- Registro do sw.js so em https ou localhost (em file:// dos testes, nao registra).

Parte 2, consulta offline (decisao do Pedro, 16/12/2026)
- Toda LEITURA bem-sucedida que passa por api() (GET de tabela e RPC de leitura
  da lista OFF_RPC) e' guardada no IndexedDB 'crm_offline', com a chave
  sessao + unidade + caminho + corpo (sem o token).
- Sem internet, api() devolve a ultima copia guardada daquela mesma leitura.
  Escrita sem internet falha com "Sem internet" (nada e' enfileirado: nao ha
  sincronizacao depois, de proposito).
- Faixa fixa no topo "Sem internet. Consulta com dados de DD/MM HH:MM".
- Preparo em segundo plano (online, aba visivel, no maximo a cada 30 min), so
  dos modulos que a pessoa pode ver: funil (lista de leads), turmas, precos e
  materiais, lista de conversas e mensagens das 20 conversas mais recentes.
- Protecoes: copia por sessao e por unidade; apagada ao sair, quando a sessao
  expira (sessLimpar) e quando passa de 7 dias. Midia do WhatsApp nao e' guardada.

Uso: python3 qa/patch-pwa.py index.html
"""
import io, sys

SRC = sys.argv[1]
s = io.open(SRC, encoding='utf-8').read()
assert 'manifest.webmanifest' not in s, 'patch ja aplicado'


def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (old[:70], c)
    s = s.replace(old, new)


# ---------- 1. <head> ----------
rep('<title>CRM CNA · Escolas, Empresas e Clientes</title>\n',
    '<title>CRM CNA · Escolas, Empresas e Clientes</title>\n'
    '<link rel="manifest" href="/manifest.webmanifest">\n'
    '<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">\n'
    '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">\n'
    '<meta name="theme-color" content="#FFFFFF" media="(prefers-color-scheme: light)">\n'
    '<meta name="theme-color" content="#121419" media="(prefers-color-scheme: dark)">\n'
    '<meta name="apple-mobile-web-app-capable" content="yes">\n'
    '<meta name="mobile-web-app-capable" content="yes">\n'
    '<meta name="apple-mobile-web-app-title" content="CRM CNA">\n'
    '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n')

# ---------- 2. CSS da faixa offline (so dentro do <style>) ----------
rep('\n</style>\n',
    '\n/* ===== Faixa "sem internet" (PWA, 16/12/2026) ===== */\n'
    '.offbar{position:fixed;top:0;left:0;right:0;z-index:310;background:var(--warnBg);color:var(--warn);'
    'border-bottom:1px solid var(--warn);font:600 13px/1.3 var(--body);text-align:center;'
    'padding:calc(6px + env(safe-area-inset-top)) 12px 6px;display:none}\n'
    '.offbar.on{display:block}\n'
    '</style>\n')

# ---------- 3. camada offline, antes do api() ----------
rep('\nasync function api(path,opt){\n',
    r'''
/* ===== Consulta sem internet (PWA, 16/12/2026) =====
   Guarda a ultima resposta de cada LEITURA no IndexedDB e devolve essa copia
   quando nao ha rede. So leitura: escrita sem rede falha e nada e' enfileirado.
   Chave = sessao | unidade | caminho | corpo sem token. Apagado ao sair, com a
   sessao expirada e depois de OFF_DIAS. Ver sw.js e qa/pwa.test.mjs. */
const OFF_DB='crm_offline',OFF_DIAS=7,OFF_PREP_MIN=30,OFF_CONV_MSGS=20;
const OFF_RPC={crm_sessao_escolher_unidade:1,crm_usuarios_unidade:1,crm_painel:1,crm_painel_equipe:1,
  crm_relatorio_dia:1,crm_avisos_rede:1,crm_equipe_listar:1,parceiros_opcoes:1,crm_wa_painel:1,
  crm_wa_conversas_listar:1,crm_wa_mensagens_listar:1,crm_wa_notas_listar:1,crm_wa_notas_pessoas:1,
  crm_wa_nao_lidas:1,crm_wa_mencoes_pendentes:1,crm_wa_fila_listar:1};
const OFF={db:null,de:null};
function offDb(){
  if(OFF.db)return OFF.db;
  OFF.db=new Promise(function(ok,nok){
    if(!window.indexedDB)return nok(new Error('sem_indexeddb'));
    const r=indexedDB.open(OFF_DB,1);
    r.onupgradeneeded=function(){r.result.createObjectStore('r',{keyPath:'k'});};
    r.onsuccess=function(){ok(r.result);};
    r.onerror=function(){nok(r.error);};
  });
  OFF.db.catch(function(){OFF.db=null;});
  return OFF.db;
}
function offChave(path,opt){
  if(!SESS||!SESS.id)return null;
  const m=String(opt.method||'GET').toUpperCase();
  let corpo='';
  if(m!=='GET'){
    const rp=/^\/rpc\/([a-z0-9_]+)/.exec(path);
    if(m!=='POST'||!rp||!OFF_RPC[rp[1]])return null;
    let b={};try{b=typeof opt.body==='string'?JSON.parse(opt.body||'{}'):(opt.body||{});}catch(e){return null;}
    delete b.p_token;delete b.token;
    corpo=JSON.stringify(Object.keys(b).sort().reduce(function(o,k){o[k]=b[k];return o;},{}));
  }
  return SESS.id+'|'+(UNIDADE||'-')+'|'+m+' '+path+' '+corpo;
}
async function offLer(k){
  try{
    const db=await offDb();
    const v=await new Promise(function(ok){
      const q=db.transaction('r').objectStore('r').get(k);
      q.onsuccess=function(){ok(q.result||null);};q.onerror=function(){ok(null);};
    });
    if(!v||Date.now()-v.t>OFF_DIAS*864e5)return null;
    return v;
  }catch(e){return null;}
}
function offGravar(k,v){
  offDb().then(function(db){
    db.transaction('r','readwrite').objectStore('r').put({k:k,sid:SESS&&SESS.id,t:Date.now(),v:v});
  }).catch(function(){});
}
function offLimpar(){
  OFF.de=null;
  return new Promise(function(ok){
    const fim=function(){OFF.db=null;ok();};
    const zera=function(){try{const r=indexedDB.deleteDatabase(OFF_DB);r.onsuccess=r.onerror=r.onblocked=fim;}catch(e){fim();}};
    if(OFF.db)OFF.db.then(function(db){db.close();zera();}).catch(zera);else zera();
  });
}
/* apaga copias velhas ou de outra sessao (computador compartilhado) */
function offPodar(){
  offDb().then(function(db){
    const st=db.transaction('r','readwrite').objectStore('r');
    st.openCursor().onsuccess=function(e){
      const c=e.target.result;if(!c)return;
      const v=c.value;
      if(!SESS||v.sid!==SESS.id||Date.now()-v.t>OFF_DIAS*864e5)c.delete();
      c.continue();
    };
  }).catch(function(){});
}
function offServir(v){
  if(!OFF.de||v.t<OFF.de)OFF.de=v.t;
  offFaixa();
  return v.v==null?null:JSON.parse(JSON.stringify(v.v));
}
function offFaixa(){
  let b=document.getElementById('offbar');
  if(!b){b=document.createElement('div');b.id='offbar';b.className='offbar';b.setAttribute('role','status');document.body.appendChild(b);}
  const off=navigator.onLine===false;
  if(off){
    const d=OFF.de?new Date(OFF.de):null;
    const p=function(n){return String(n).padStart(2,'0');};
    b.textContent='Sem internet. '+(d?'Consulta com dados de '+p(d.getDate())+'/'+p(d.getMonth()+1)+' '+p(d.getHours())+':'+p(d.getMinutes())+'. ':'')+
      'O que for salvo agora não chega ao sistema.';
  }else OFF.de=null;
  b.classList.toggle('on',off);
}
function offErro(){const e=new Error('Sem internet. Nada foi salvo.');e.code='sem_internet';return e;}
/* preparo em segundo plano: so o que a pessoa pode ver, so online */
async function offPreparar(){
  if(navigator.onLine===false||document.hidden||!SESS||!UNIDADE)return;
  const k='crmOffPrep',u=SESS.id+'|'+UNIDADE,ult=JSON.parse(safeGet(k)||'{}');
  if(ult.u===u&&Date.now()-ult.t<OFF_PREP_MIN*6e4)return;
  safeSet(k,JSON.stringify({u:u,t:Date.now()}));
  const pausa=function(){return new Promise(function(r){setTimeout(r,250);});};
  const tenta=async function(f){try{await f();}catch(e){}await pausa();};
  if(tabLiberada('leads'))await tenta(function(){return fetchTodos('/'+CFG.leads.table+'?select=*&order=nome.asc');});
  if(tabLiberada('turmas')){
    await tenta(function(){return tSemMatCarrega(true);});
    await tenta(function(){return api('/crm_turmas?select=*&ativa=eq.true&order=dias.asc,horario.asc,sala.asc');});
  }
  if(tabLiberada('calc'))['niveis','materiais','certificacoes'].forEach(function(t){
    tenta(function(){return api('/crm_precos_'+t+'?select=*&ativo=eq.true&ano=eq.'+ANO_PRECOS+'&order=ordem.asc');});
  });
  if(tabLiberada('conversas')){
    await tenta(function(){return waRpc('crm_wa_painel');});
    let cs=[];
    await tenta(async function(){cs=(await waRpc('crm_wa_conversas_listar',{p_conta_id:null,p_limite:500}))||[];});
    for(const c of cs.slice(0,OFF_CONV_MSGS)){
      if(navigator.onLine===false)break;
      await tenta(function(){return waRpc('crm_wa_mensagens_listar',{p_conversa_id:c.id,p_limite:400});});
    }
  }
}

async function api(path,opt){
''')

# ---------- 4. api(): serve da copia sem rede, grava a copia com rede ----------
rep("""  const r=await fetch(SUPA+path,Object.assign({},opt,{headers:headers}));
  if(!r.ok){""",
    """  const offK=offChave(path,opt);
  if(navigator.onLine===false){
    if(offK){const c=await offLer(offK);if(c)return offServir(c);}
    throw offErro();
  }
  let r;
  try{r=await fetch(SUPA+path,Object.assign({},opt,{headers:headers}));}
  catch(e){
    if(offK){const c=await offLer(offK);if(c)return offServir(c);}
    throw e&&e.name==='TypeError'?offErro():e;
  }
  if(!r.ok){""")
rep("""  const t=await r.text();
  return t?JSON.parse(t):null;
}
/* Leitura de lista paginada""",
    """  const t=await r.text();
  const out=t?JSON.parse(t):null;
  if(offK)offGravar(offK,out);
  return out;
}
/* Leitura de lista paginada""")

# ---------- 5. sessao: apagar a copia junto ----------
rep("function sessLimpar(){SESS=null;UNIDADE=null;safeDel('crmSessao');}",
    "function sessLimpar(){SESS=null;UNIDADE=null;safeDel('crmSessao');safeDel('crmOffPrep');offLimpar();}")
rep("""function sair(){
  sessLimpar();
  location.reload();
}""",
    """function sair(){
  sessLimpar();
  offLimpar().then(function(){location.reload();});
}""")

# ---------- 6. BOOT sem internet e sem copia ----------
rep("    showLogin();\n"
    "    $('lerr').textContent='Não foi possível conectar. Verifique a conexão e recarregue a página.';\n",
    "    showLogin();\n"
    "    if(navigator.onLine===false){\n"
    "      $('lerr').textContent='Sem internet e sem dados guardados neste aparelho. O CRM abre sozinho quando a conexão voltar.';\n"
    "      window.addEventListener('online',function(){location.reload();},{once:true});\n"
    "    }else{\n"
    "      $('lerr').textContent='Não foi possível conectar. Verifique a conexão e recarregue a página.';\n"
    "    }\n")

# ---------- 7. registro do SW, faixa, poda e preparo ----------
rep("\nBOOT();\n",
    "\nBOOT();\n"
    "\n/* ===== PWA (16/12/2026): sw.js + consulta sem internet. Ver \"Consulta sem internet\". ===== */\n"
    "(function(){\n"
    "  var seguro=location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1';\n"
    "  if(seguro&&'serviceWorker' in navigator){\n"
    "    window.addEventListener('load',function(){navigator.serviceWorker.register('/sw.js').catch(function(){});});\n"
    "  }\n"
    "  window.addEventListener('offline',function(){offFaixa();});\n"
    "  window.addEventListener('online',function(){offFaixa();toast('Conexão de volta. Toque em ↻ para atualizar a tela.');});\n"
    "  offFaixa();\n"
    "  setTimeout(offPodar,3000);\n"
    "  setTimeout(offPreparar,8000);\n"
    "  setInterval(offPreparar,5*60000);\n"
    "})();\n")

io.open(SRC, 'w', encoding='utf-8').write(s)
print('ok')
