# Ações da mensagem em Conversas (14/12/2026). Rede: o mesmo index.html serve as três unidades.
# Antes: reagir/responder/editar ficavam DENTRO do balão (canto superior, por cima do texto).
# Agora: barra flutuante na LATERAL do balão, como no WhatsApp (entrada: à direita; saída: à esquerda),
# posicionada em absoluto: passar o mouse não mexe em nada da conversa.
#   - Reagir: abre as 6 reações rápidas ali mesmo (sem modal). Clicar na reação atual tira.
#   - Responder: cita a mensagem no compositor (fluxo de 07/12, waCitar).
#   - Encaminhar (novo): escolhe até 5 conversas e reenvia pelo wa-send que já existe
#     (texto como texto; mídia baixada pelo wa-media e reenviada como mídia; figurinha como figurinha).
#     Texto da escola sai sem a assinatura antiga ("*Nome*:"): o wa-send põe a de quem encaminha.
#   - Mais (⌄): modal de antes, com Editar (leva ao compositor) e Apagar para todos.
# Toque (celular/tablet): tocar no balão mostra a barra, embaixo dele.
import sys
P = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(P, encoding='utf-8').read()

def rep(old, new, n=1):
    global s
    assert s.count(old) == n, (s.count(old), old[:90])
    s = s.replace(old, new)

# ---------- CSS (só no <style> principal) ----------
rep(""".wamact{position:absolute;top:2px;right:2px;width:22px;height:22px;border:none;border-radius:50%;background:rgba(255,255,255,.85);color:var(--gray);font-size:13px;line-height:1;cursor:pointer;opacity:0;transition:opacity .12s}
.wam:hover .wamact,.wamact:focus{opacity:1}
.wamresp,.wamed{position:absolute;top:2px;width:22px;height:22px;border:none;border-radius:50%;background:rgba(255,255,255,.85);color:var(--gray);font-size:12px;line-height:1;cursor:pointer;opacity:0;transition:opacity .12s}
.wamresp{right:26px}.wamed{right:50px}
.wam:hover .wamresp,.wam:hover .wamed,.wamresp:focus,.wamed:focus{opacity:1}
@media (hover:none){.wamresp,.wamed{opacity:.75}}
""", """/* ações da mensagem na lateral do balão (14/12/2026): absoluto, não mexe no layout */
.wamtool{position:absolute;top:50%;transform:translateY(-50%);display:flex;gap:4px;padding:0 8px;opacity:0;pointer-events:none;transition:opacity .12s;z-index:3;white-space:nowrap}
.wam.ent .wamtool{left:100%}
.wam.sai .wamtool{right:100%;flex-direction:row-reverse}
.wam:hover .wamtool,.wamtool:focus-within,.wam.tool .wamtool{opacity:1;pointer-events:auto}
.wamtool button{width:30px;height:30px;padding:0;border:1px solid var(--line);border-radius:50%;background:var(--white);color:var(--gray);box-shadow:var(--shadow-2);display:grid;place-items:center;cursor:pointer}
.wamtool button:hover,.wamtool button:focus-visible{color:var(--blue);background:var(--pastelBlue);border-color:var(--pastelBlue)}
.wamtool svg{width:16px;height:16px;display:block}
.wareacpop{position:absolute;bottom:calc(100% + 6px);display:flex;gap:2px;padding:4px;background:var(--white);border:1px solid var(--line);border-radius:var(--r-pill);box-shadow:var(--shadow-2);z-index:5;white-space:nowrap}
.wam.ent .wareacpop{left:0}
.wam.sai .wareacpop{right:0}
.wareacpop.baixo{bottom:auto;top:calc(100% + 6px)}
.wareacpop button{width:36px;height:36px;border:none;background:none;border-radius:50%;font-size:20px;line-height:1;cursor:pointer;padding:0}
.wareacpop button:hover{background:var(--surface)}
.wareacpop button.on{background:var(--pastelBlue)}
@media (hover:none){
  .wamtool{top:calc(100% + 4px);transform:none;padding:0}
  .wam.ent .wamtool{left:0}
  .wam.sai .wamtool{right:0}
  .wam.tool{z-index:4}
}
.wafwdl{max-height:46vh;overflow-y:auto;margin-top:8px;border-top:1px solid var(--line)}
.wafwd input{width:auto;margin:0}
.wafwd .nm{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.wafwd .nr{font-size:12px;color:var(--gray)}
""")
rep("@media (hover:none){.wamact{opacity:.75}.wam:has(.wamact){padding-right:26px}}\n", "")

# ---------- render da mensagem ----------
rep("""    if(waPodeAgir(sel,m))h+='<button class="wamact" data-mact="'+esc(m.id)+'" aria-label="Ações da mensagem">&#8964;</button>';
    if(waPodeCitar(sel,m))h+='<button class="wamresp" data-mresp="'+esc(m.id)+'" title="Responder esta mensagem" aria-label="Responder esta mensagem">&#8617;</button>';
    if(waPodeEditarMsg(sel,m))h+='<button class="wamed" data-med="'+esc(m.id)+'" title="Editar mensagem" aria-label="Editar mensagem">&#9998;</button>';
""", """    h+=waToolHTML(sel,m);
""")

# ---------- ligações ----------
rep("""  document.querySelectorAll('[data-mresp]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waCitar(b.dataset.mresp,false);};});
  document.querySelectorAll('[data-med]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waCitar(b.dataset.med,true);};});
""", """  document.querySelectorAll('[data-mresp]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waCitar(b.dataset.mresp,false);};});
  document.querySelectorAll('[data-mreac]').forEach(function(b){b.onclick=function(e){e.stopPropagation();if(WA.reacPop===b.dataset.mreac)waReacFechar();else waReacAbrir(b.dataset.mreac);};});
  document.querySelectorAll('[data-mfwd]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waEncaminhar(b.dataset.mfwd);};});
""")
rep("""  const bxm=$('wamsgs');
  if(bxm)bxm.onscroll=function(){if(bxm.scrollHeight-bxm.scrollTop-bxm.clientHeight<80)waNovasFechar();};
""", """  const bxm=$('wamsgs');
  if(bxm)bxm.onscroll=function(){if(bxm.scrollHeight-bxm.scrollTop-bxm.clientHeight<80)waNovasFechar();};
  if(bxm)bxm.onclick=waToqueMsg;
  WA.reacPop=null;
""")

# ---------- modal "Mais": editar vai para o compositor ----------
rep("""    +(podeEd?'<div class="wadl">Editar</div><textarea id="waedtxt" class="nort" rows="3" style="width:100%">'+esc(m.texto||'')+'</textarea>':'')""",
    """    +(podeEd?'<div class="wadl">Editar</div><button class="walead" id="waedir">&#9998; Editar no campo de mensagem</button>':'')""")
rep("""    (podeAp?'<button class="btn danger" id="waapag">Apagar para todos</button>':'')+'<span style="flex:1"></span><button class="btn" id="wamx">Fechar</button>'
    +(podeEd?'<button class="btn primary" id="waedok">Salvar edição</button>':''));""",
    """    (podeAp?'<button class="btn danger" id="waapag">Apagar para todos</button>':'')+'<span style="flex:1"></span><button class="btn" id="wamx">Fechar</button>');""")
rep("""  const ed=$('waedok');
  if(ed)ed.onclick=function(){const t=$('waedtxt').value.trim();if(!t){toast('A mensagem não pode ficar vazia.');return;}waAcaoMsg({acao:'editar',mensagem_id:id,texto:t},'Mensagem editada.');};
""", """  const ed=$('waedir');
  if(ed)ed.onclick=function(){uiModalClose();waCitar(id,true);};
""")

# ---------- funções novas ----------
rep("""async function waAcaoMsg(body,ok){""", r"""/* ---- barra de ações na lateral do balão, reação rápida e encaminhar (14/12/2026) ---- */
const WAICOMSG={
  reac:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 14.5s1.3 2 3.5 2 3.5-2 3.5-2"/><path d="M9 9.5h.01M15 9.5h.01"/></svg>',
  resp:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>',
  fwd:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5A5.5 5.5 0 0 0 4 14.5 5.5 5.5 0 0 0 9.5 20H13"/></svg>',
  mais:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'
};
function waPodeEncaminhar(m){
  return !!(m&&waPodeEditar()&&!m.apagada&&m.status!=='falhou'&&m.status!=='pendente'&&(m.texto||m.midia_path));
}
function waToolHTML(sel,m){
  const id=esc(m.id);let b='';
  if(waPodeAgir(sel,m))b+='<button data-mreac="'+id+'" title="Reagir" aria-label="Reagir">'+WAICOMSG.reac+'</button>';
  if(waPodeCitar(sel,m))b+='<button data-mresp="'+id+'" title="Responder" aria-label="Responder">'+WAICOMSG.resp+'</button>';
  if(waPodeEncaminhar(m))b+='<button data-mfwd="'+id+'" title="Encaminhar" aria-label="Encaminhar">'+WAICOMSG.fwd+'</button>';
  if(waPodeAgir(sel,m))b+='<button data-mact="'+id+'" title="Mais opções" aria-label="Mais opções">'+WAICOMSG.mais+'</button>';
  return b?'<div class="wamtool" role="toolbar" aria-label="Ações da mensagem">'+b+'</div>':'';
}
/* toque: sem hover, tocar no balão mostra a barra (embaixo dele) */
function waToqueMsg(e){
  if(!window.matchMedia||!window.matchMedia('(hover:none)').matches)return;
  if(e.target.closest('button,a,audio,video,.waq,.wareacpop'))return;
  const w=e.target.closest('.wam');
  const ja=w&&w.classList.contains('tool');
  waReacFechar();
  document.querySelectorAll('.wam.tool').forEach(function(x){x.classList.remove('tool');});
  if(w&&!ja&&w.querySelector('.wamtool'))w.classList.add('tool');
}
function waReacAbrir(id){
  waReacFechar();
  const w=document.querySelector('.wam[data-m="'+id+'"]');
  const m=WA.msgs.find(function(x){return x.id===id;});
  if(!w||!m)return;
  const atual=(m.reacoes||{}).nos||'';
  const p=document.createElement('div');
  p.className='wareacpop';p.id='wareacpop';p.setAttribute('role','menu');
  p.innerHTML=WAREAC.map(function(e){
    return '<button data-reacq="'+esc(e)+'"'+(e===atual?' class="on" title="Tirar reação"':' title="Reagir"')+'>'+e+'</button>';
  }).join('');
  w.appendChild(p);w.classList.add('tool');
  const box=$('wamsgs');
  if(box&&w.getBoundingClientRect().top-box.getBoundingClientRect().top<56)p.classList.add('baixo');
  WA.reacPop=id;
  p.querySelectorAll('[data-reacq]').forEach(function(b){b.onclick=function(ev){
    ev.stopPropagation();waReacFechar();
    waAcaoMsg({acao:'reagir',mensagem_id:id,emoji:b.dataset.reacq===atual?'':b.dataset.reacq},b.dataset.reacq===atual?'Reação retirada.':'Reação enviada.');
  };});
}
function waReacFechar(){
  const p=$('wareacpop');
  if(p){const w=p.closest('.wam');p.remove();if(w)w.classList.remove('tool');}
  WA.reacPop=null;
}
document.addEventListener('click',function(e){
  if(WA.reacPop&&!e.target.closest('.wareacpop,[data-mreac]'))waReacFechar();
});
document.addEventListener('keydown',function(e){if(e.key==='Escape'&&WA.reacPop)waReacFechar();});

/* encaminhar: até 5 conversas, pelo wa-send (texto, mídia ou figurinha). Mídia só vai para número da Evolution. */
const WAFWDMAX=5;
function waFwdDestinos(m){
  const midia=!!m.midia_path;
  return WA.conversas.filter(function(c){return waPodeResp(c)&&(!midia||waEvo(c));});
}
function waFwdLista(m,q,marc){
  const n=function(t){return String(t||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');};
  const qq=n(q).trim(),qd=String(q||'').replace(/\D/g,'');
  const l=waFwdDestinos(m).filter(function(c){
    if(!qq)return true;
    return n(waNome(c)).indexOf(qq)>=0||(qd.length>=3&&String(c.wa_id||c.numero_e164||'').indexOf(qd)>=0);
  }).slice(0,80);
  if(!l.length)return '<div class="mut" style="padding:12px 4px">Nenhuma conversa encontrada.</div>';
  return l.map(function(c){
    return '<label class="waseg wafwd"><input type="checkbox" data-fwd="'+esc(c.id)+'"'+(marc[c.id]?' checked':'')+'>'
      +'<span class="nm">'+esc(waNome(c))+(c.id===WA.sel?' <span class="mut">(esta conversa)</span>':'')+'</span>'
      +'<span class="nr">'+esc(waFmtNum(c.numero_e164||c.wa_id))+'</span></label>';
  }).join('');
}
function waEncaminhar(id){
  const m=WA.msgs.find(function(x){return x.id===id;});
  if(!m||!waPodeEncaminhar(m))return;
  const marc={};
  uiModal('Encaminhar mensagem',waSemMarca(waTrecho(m)).slice(0,90),
    '<input id="wafwdq" placeholder="Buscar conversa por nome ou número" autocomplete="off">'
    +(m.midia_path?'<div class="mut" style="margin-top:6px">Mídia só pode ser encaminhada para números conectados pela Evolution.</div>':'')
    +'<div class="wafwdl" id="wafwdl">'+waFwdLista(m,'',marc)+'</div>',
    '<span class="mut" id="wafwdn">Escolha até '+WAFWDMAX+' conversas</span><span style="flex:1"></span>'
    +'<button class="btn" id="wafwdx">Cancelar</button><button class="btn primary" id="wafwdok" disabled>Encaminhar</button>');
  function sync(){
    const k=Object.keys(marc).length;
    $('wafwdn').textContent=k?(k+(k>1?' conversas escolhidas':' conversa escolhida')):'Escolha até '+WAFWDMAX+' conversas';
    $('wafwdok').disabled=!k;
  }
  function ligar(){
    document.querySelectorAll('#wafwdl [data-fwd]').forEach(function(cb){cb.onchange=function(){
      if(cb.checked){
        if(Object.keys(marc).length>=WAFWDMAX){cb.checked=false;toast('Dá para encaminhar para até '+WAFWDMAX+' conversas de cada vez.');return;}
        marc[cb.dataset.fwd]=1;
      }else delete marc[cb.dataset.fwd];
      sync();
    };});
  }
  ligar();
  $('wafwdq').oninput=function(){$('wafwdl').innerHTML=waFwdLista(m,this.value,marc);ligar();};
  uiFoco('wafwdq');
  $('wafwdx').onclick=uiModalClose;
  $('wafwdok').onclick=function(){waEncaminharEnviar(m,Object.keys(marc));};
}
async function waEncaminharEnviar(m,ids){
  const b=$('wafwdok');if(b){b.disabled=true;b.textContent='Encaminhando...';}
  const texto=m.texto?(m.direcao==='saida'?waSemAss(m.texto):String(m.texto)).trim():'';
  const scAntes=WA.scFim;
  let midia=null,ok=0;const falhas=[];
  try{
    if(m.midia_path){
      const r=await waFn('wa-media',{mensagem_id:m.id});
      const blob=await fetch(r.url).then(function(x){if(!x.ok)throw new Error('download '+x.status);return x.blob();});
      const mime=r.mime||m.midia_mime||blob.type||'application/octet-stream';
      midia={b64:await waLerB64(blob),mime:mime,stk:m.tipo==='sticker'&&(mime==='image/webp'||mime==='image/png')&&blob.size<=1048576};
    }
  }catch(e){
    toast('Não foi possível baixar a mídia para encaminhar: '+(e.message||e));
    if(b){b.disabled=false;b.textContent='Encaminhar';}
    return;
  }
  for(const cid of ids){
    const c=WA.conversas.find(function(x){return x.id===cid;});
    try{
      if(midia&&midia.stk)await waFn('wa-send',{acao:'figurinha',conversa_id:cid,base64:midia.b64,mime:midia.mime});
      else if(midia)await waFn('wa-send',{acao:'midia',conversa_id:cid,base64:midia.b64,mime:midia.mime,nome:m.midia_nome||undefined,legenda:texto});
      else await waFn('wa-send',{conversa_id:cid,texto:texto});
      ok++;
    }catch(e){
      falhas.push((c?waNome(c):'Conversa')+': '+(e.codigo==='janela_fechada'?'janela de 24 h fechada':e.codigo==='optout'?'contato pediu para não receber':(e.message||e)));
    }
  }
  WA.scFim=scAntes;
  uiModalClose();
  if(!falhas.length)toast(ok>1?'Encaminhada para '+ok+' conversas.':'Mensagem encaminhada.');
  else uiModal('Encaminhar mensagem',ok?('Encaminhada para '+ok+' de '+ids.length+' conversas.'):'Nada foi encaminhado.',
    '<div class="mut">Não foi para:</div><ul style="margin:6px 0 0 18px">'+falhas.map(function(f){return '<li>'+esc(f)+'</li>';}).join('')+'</ul>',
    '<span style="flex:1"></span><button class="btn primary" id="wafwdf">Fechar</button>');
  const ff=$('wafwdf');if(ff)ff.onclick=uiModalClose;
  await waCarregar();
}
async function waAcaoMsg(body,ok){""")

open(P, 'w', encoding='utf-8').write(s)
print('ok')
