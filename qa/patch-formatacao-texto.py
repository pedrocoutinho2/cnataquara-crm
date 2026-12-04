#!/usr/bin/env python3
"""Formatacao de texto em todas as caixas (04/12/2026).

- Campos que viram WhatsApp ou texto puro (compositor, nota interna, edicao de
  mensagem, mensagens salvas, nova conversa, fila de disparo, calculadora, ata
  bruta) ganham barra de marcacao do WhatsApp: *negrito*, _italico_, ~tachado~,
  ```mono```, lista "- ", lista "1. ", citacao "> ". Ctrl/Cmd+B, Ctrl/Cmd+I,
  Ctrl/Cmd+Shift+X. O dado continua texto puro: e' o que o celular mostra.
- Mensagens e notas da conversa renderizam a marcacao (waFmt). Previa da lista
  tira os marcadores. "Ata completa" tambem renderiza.
- Editor rico (campos HTML) ganha tachado e os atalhos do WhatsApp ao digitar:
  *x* vira negrito, _x_ italico, ~x~ tachado, "- " / "1. " no inicio da linha
  abre lista.
Fica de fora de proposito: imp_txt (importacao colada) e rev_dec/rev_pend
(uma linha = um item).
"""
import sys

P = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(P, encoding='utf-8').read()


def troca(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (c, old[:80])
    s = s.replace(old, new)


# ---------- CSS (so no <style> principal: ancora unica dentro dele) ----------
troca(
    ".rted ul,.rted ol{margin:4px 0 4px 20px}",
    ".rted ul,.rted ol{margin:4px 0 4px 20px}\n"
    "/* barra de marcacao do WhatsApp (04/12/2026) */\n"
    ".mkbar{display:flex;gap:2px;flex-wrap:wrap;align-items:center;margin:0 0 4px}\n"
    ".mkbar button{border:0;background:transparent;border-radius:6px;min-width:26px;height:24px;padding:0 5px;cursor:pointer;color:var(--gray);font-size:13px;line-height:1}\n"
    ".mkbar button:hover{background:var(--surface);color:var(--ink)}\n"
    ".mkbar .sep{width:1px;height:16px;background:var(--grayLine);margin:0 3px}\n"
    ".wamodo .mkbar{margin:0 0 0 auto}\n"
    ".wamodo .waass+.mkbar{margin-left:6px}\n"
    ".wafmt-q{display:block;border-left:3px solid var(--grayLine);padding-left:8px;color:var(--gray)}\n"
    ".wafmt-li{display:block;padding-left:14px;text-indent:-12px}\n"
    ".wafmt-m{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:.92em;background:rgba(127,127,127,.12);border-radius:4px;padding:0 3px}\n"
    "pre.wafmt-m,.wafmt-mb{display:block;padding:6px 8px;margin:2px 0;white-space:pre-wrap}\n"
)

# ---------- render da marcacao ----------
troca(
    "function waNegrito(t){return String(t).replace(/\\*([^*\\n]+)\\*/g,'<b>$1</b>');}",
    r"""/* Marcacao do WhatsApp -> HTML. Recebe texto CRU (escapa aqui dentro).
   *negrito* (aceita **x**), _italico_, ~tachado~, ```mono```, `codigo`,
   "> " citacao, "- " / "* " lista, "1. " lista numerada. Usado em container
   com white-space:pre-wrap: linha comum mantem o \n; linha em bloco engole. */
function waFmt(t){
  t=String(t==null?'':t);
  var guard=[];
  function guarda(h){guard.push(h);return '\u0000'+(guard.length-1)+'\u0000';}
  t=t.replace(/```([\s\S]+?)```/g,function(_,c){return guarda('<span class="wafmt-m wafmt-mb">'+esc(c.replace(/^\n|\n$/g,''))+'</span>');});
  t=t.replace(/`([^`\n]+)`/g,function(_,c){return guarda('<span class="wafmt-m">'+esc(c)+'</span>');});
  t=esc(t);
  var B='(^|[^0-9A-Za-zÀ-ɏ])';
  var A='(?![0-9A-Za-zÀ-ɏ])';
  function inl(x){
    x=x.replace(new RegExp(B+'\\*\\*?([^\\s*](?:[^*\\n]*?[^\\s*])?)\\*\\*?'+A,'g'),'$1<b>$2</b>');
    x=x.replace(new RegExp(B+'_([^\\s_](?:[^_\\n]*?[^\\s_])?)_'+A,'g'),'$1<i>$2</i>');
    x=x.replace(new RegExp(B+'~([^\\s~](?:[^~\\n]*?[^\\s~])?)~'+A,'g'),'$1<s>$2</s>');
    return x;
  }
  var L=t.split('\n'),out='';
  L.forEach(function(l,i){
    var bloco=false,m;
    if((m=l.match(/^&gt; ?(.*)$/))){l='<span class="wafmt-q">'+inl(m[1])+'</span>';bloco=true;}
    else if((m=l.match(/^[-*•] (.+)$/))){l='<span class="wafmt-li">• '+inl(m[1])+'</span>';bloco=true;}
    else if((m=l.match(/^(\d{1,3})[.)] (.+)$/))){l='<span class="wafmt-li">'+m[1]+'. '+inl(m[2])+'</span>';bloco=true;}
    else l=inl(l);
    out+=l+(bloco||i===L.length-1?'':'\n');
  });
  return out.replace(/\u0000(\d+)\u0000/g,function(_,n){return guard[+n];});
}
/* texto puro sem os marcadores (previa da lista de conversas) */
function waSemMarca(t){
  return String(t==null?'':t).replace(/```/g,'').replace(/(^|\s)[*_~]{1,2}(?=\S)/g,'$1').replace(/(\S)[*_~]{1,2}(?=\s|$|[.,;:!?)])/g,'$1');
}
/* compatibilidade: recebia texto ja escapado */
function waNegrito(t){return String(t).replace(/\*([^*\n]+)\*/g,'<b>$1</b>');}"""
)

troca(
    "h+='<div class=\"tx\">'+waNegrito(esc(m.texto||'['+m.tipo+']'))+'</div>';",
    "h+='<div class=\"tx\">'+(m.texto?waFmt(m.texto):esc('['+m.tipo+']'))+'</div>';"
)
troca(
    "esc(String(c.ultima_previa||'Sem mensagens').replace(/\\*([^*\\n]+)\\*/g,'$1'))",
    "esc(waSemMarca(c.ultima_previa||'Sem mensagens'))"
)
troca(
    "function waNotaTexto(n){\n  let h=esc(n.texto||'');",
    "function waNotaTexto(n){\n  let h=waFmt(n.texto||'');"
)
troca(
    "'<h4>Ata completa</h4><pre class=\"atapre\">'+esc(r.ata_bruta||'')+'</pre>'",
    "'<h4>Ata completa</h4><pre class=\"atapre\">'+waFmt(r.ata_bruta||'')+'</pre>'"
)

# ---------- editor rico: tachado + dica de atalho ----------
troca(
    "var RTBOTOES=[['bold','<b>B</b>','Negrito'],['italic','<i>I</i>','It\\u00e1lico'],['underline','<u>U</u>','Sublinhado'],",
    "var RTBOTOES=[['bold','<b>B</b>','Negrito (Ctrl+B ou *texto*)'],['italic','<i>I</i>','It\\u00e1lico (Ctrl+I ou _texto_)'],['underline','<u>U</u>','Sublinhado (Ctrl+U)'],\n"
    "  ['strikeThrough','<s>S</s>','Tachado (~texto~)'],"
)
troca(
    "    if(c==='bold'||c==='italic'||c==='underline'){",
    "    if(c==='bold'||c==='italic'||c==='underline'||c==='strikeThrough'){"
)
# zero-width usado pelo atalho nao vai para o banco
troca(
    "  function grava(){\n    var h=rtSan(ed.innerHTML);",
    "  function grava(){\n    var h=rtSan(ed.innerHTML).replace(/\\u200B/g,'');"
)
troca(
    "    ed.addEventListener('input',grava);\n    ed.addEventListener('blur',grava);",
    "    ed.addEventListener('input',function(e){try{rtAtalho(ed,e);}catch(_){}});\n"
    "    ed.addEventListener('input',grava);\n    ed.addEventListener('blur',grava);"
)

# ---------- campos de texto puro: barra de marcacao ----------
troca(
    "function rtUp(ta){\n  if(!ta||ta._rt)return;\n",
    "function rtUp(ta){\n  if(!ta||ta._rt)return;\n  if(mkAlvo(ta)){mkUp(ta);return;}\n"
)

troca(
    "function rtEstado(bar){",
    r"""/* Atalhos do WhatsApp no editor rico: ao fechar o marcador, vira formatacao.
   "- ", "* " ou "1. " no comeco da linha abre lista. */
function rtAtalho(ed,e){
  if(!e||e.inputType!=='insertText'||!e.data)return;
  var sel=window.getSelection();
  if(!sel||!sel.rangeCount||!sel.isCollapsed)return;
  var no=sel.anchorNode,off=sel.anchorOffset;
  if(!no||no.nodeType!==3||!ed.contains(no))return;
  var antes=no.data.slice(0,off),c=e.data;
  if(c==='*'||c==='_'||c==='~'){
    var m=antes.match(/(^|[\s ​(\[{"'])(\*\*|\*|_|~)([^\s *_~](?:[^*_~\n]*?[^\s *_~])?)\2$/);
    if(!m||m[2].charAt(0)!==c)return;
    var ini=off-m[0].length+m[1].length;
    var el=document.createElement(c==='*'?'b':c==='_'?'i':'s');
    el.textContent=m[3];
    var r=document.createRange();r.setStart(no,ini);r.setEnd(no,off);r.deleteContents();
    r.insertNode(el);
    /* sem o zero-width o navegador continua escrevendo dentro do <b> */
    var zw=document.createTextNode('​');
    el.parentNode.insertBefore(zw,el.nextSibling);
    var r2=document.createRange();r2.setStart(zw,1);r2.collapse(true);
    sel.removeAllRanges();sel.addRange(r2);
    return;
  }
  if(c===' '){
    var mm=antes.match(/^​?([-*•]|1[.)])[  ]$/);
    if(!mm)return;
    var pai=no.parentNode,ant=no.previousSibling;
    if(ant&&!(ant.nodeType===1&&ant.tagName==='BR'))return;
    if(pai!==ed&&!/^(DIV|P)$/.test(pai.tagName))return;
    if(pai.closest&&pai.closest('li'))return;
    var r3=document.createRange();r3.setStart(no,0);r3.setEnd(no,off);r3.deleteContents();
    document.execCommand(mm[1].charAt(0)==='1'?'insertOrderedList':'insertUnorderedList',false,null);
  }
}

/* ================= Marcacao do WhatsApp em campo de texto puro =================
   Campos que viram mensagem de WhatsApp (ou texto puro, como a ata bruta que a
   IA le) nao podem receber HTML. Ganham uma barra que escreve a marcacao do
   proprio WhatsApp no textarea. O valor salvo continua texto puro. */
var MKIDS={watxt:1,wantxt:1,wanted:1,waedtxt:1,wrcorpo:1,wanovotxt:1,c_txt:1,c_tpl:1,ata_txt:1};
function mkAlvo(ta){
  return !!((ta.id&&(MKIDS[ta.id]||/^ft[0-9a-f-]/i.test(ta.id)))||ta.classList.contains('nort'));
}
var MKBOTOES=[['*','<b>B</b>','Negrito: *texto* (Ctrl+B)'],['_','<i>I</i>','Itálico: _texto_ (Ctrl+I)'],
  ['~','<s>S</s>','Tachado: ~texto~ (Ctrl+Shift+X)'],['```','<span style="font-family:monospace;font-size:11px">&lt;/&gt;</span>','Monoespaçado: ```texto```'],
  ['sep'],['- ','•','Lista com marcadores: - item'],['1. ','1.','Lista numerada: 1. item'],['> ','❝','Citação: > texto']];

/* troca o trecho [a,b) por txt mantendo o desfazer (Ctrl+Z) quando o navegador deixa */
function mkPoe(ta,a,b,txt,sa,sb){
  ta.focus();
  ta.setSelectionRange(a,b);
  var ok=false;
  if(txt){try{ok=document.execCommand('insertText',false,txt);}catch(e){ok=false;}}
  if(!ok||ta.value.slice(a,a+txt.length)!==txt){
    ta.setRangeText(txt,a,b,'end');
    ta.dispatchEvent(new Event('input',{bubbles:true}));
  }
  ta.setSelectionRange(sa,sb);
}
function mkWrap(ta,mk){
  var v=ta.value,s=ta.selectionStart,e=ta.selectionEnd,n=mk.length;
  /* WhatsApp nao formata "* texto *": tira espaco das pontas da selecao */
  while(s<e&&/\s/.test(v[s]))s++;
  while(e>s&&/\s/.test(v[e-1]))e--;
  if(s===e){mkPoe(ta,s,e,mk+mk,s+n,s+n);return;}
  if(s>=n&&v.substr(s-n,n)===mk&&v.substr(e,n)===mk){
    var d=v.slice(s,e);mkPoe(ta,s-n,e+n,d,s-n,s-n+d.length);return;
  }
  if(e-s>2*n&&v.substr(s,n)===mk&&v.substr(e-n,n)===mk){
    var d2=v.slice(s+n,e-n);mkPoe(ta,s,e,d2,s,s+d2.length);return;
  }
  var sel=v.slice(s,e),out;
  if(mk==='```'||sel.indexOf('\n')<0)out=mk+sel+mk;
  else out=sel.split('\n').map(function(l){
    var t=l.trim();if(!t)return l;
    var i=l.indexOf(t);return l.slice(0,i)+mk+t+mk+l.slice(i+t.length);
  }).join('\n');
  mkPoe(ta,s,e,out,s,s+out.length);
}
function mkLinhas(ta,pre){
  var v=ta.value,s=ta.selectionStart,e=ta.selectionEnd;
  if(e>s&&v[e-1]==='\n')e--;
  var a=v.lastIndexOf('\n',s-1)+1,b=v.indexOf('\n',e);if(b<0)b=v.length;
  var L=v.slice(a,b).split('\n');
  var re=pre==='1. '?/^\d{1,3}[.)] /:pre==='- '?/^[-*•] /:/^> ?/;
  var cheias=L.filter(function(l){return l.trim();});
  var tira=cheias.length&&cheias.every(function(l){return re.test(l);});
  var k=0;
  var out=L.map(function(l){
    if(tira)return l.replace(re,'');
    if(!l.trim()&&L.length>1)return l;
    k++;
    return (pre==='1. '?k+'. ':pre)+l.replace(/^(\d{1,3}[.)] |[-*•] |> ?)/,'');
  }).join('\n');
  /* com selecao, o bloco continua selecionado (o segundo clique desfaz) */
  mkPoe(ta,a,b,out,s===e?a+out.length:a,a+out.length);
}
function mkUp(ta){
  if(ta._mk)return;
  ta._mk=true;
  if(ta.readOnly||ta.disabled)return;
  var bar=document.createElement('div');
  bar.className='mkbar';
  MKBOTOES.forEach(function(b){
    if(b[0]==='sep'){var sp=document.createElement('span');sp.className='sep';bar.appendChild(sp);return;}
    var bt=document.createElement('button');
    bt.type='button';bt.innerHTML=b[1];bt.title=b[2];
    bt.onmousedown=function(e){e.preventDefault();};
    bt.onclick=function(){
      if(b[0]==='- '||b[0]==='1. '||b[0]==='> ')mkLinhas(ta,b[0]);else mkWrap(ta,b[0]);
    };
    bar.appendChild(bt);
  });
  /* compositor e nota da conversa: a barra vai na linha das abas, sem roubar altura */
  var col=ta.closest('.wacol');
  var modo=col&&(ta.id==='watxt'||ta.id==='wantxt')?col.querySelector('.wamodo'):null;
  if(modo)modo.appendChild(bar);
  else{var anc=ta.closest('.wamentwrap')||ta;anc.parentNode.insertBefore(bar,anc);}
  ta.addEventListener('keydown',function(ev){
    if(!(ev.ctrlKey||ev.metaKey)||ev.altKey)return;
    var k=String(ev.key||'').toLowerCase(),mk=null;
    if(k==='b'&&!ev.shiftKey)mk='*';
    else if(k==='i'&&!ev.shiftKey)mk='_';
    else if(k==='x'&&ev.shiftKey)mk='~';
    if(!mk)return;
    ev.preventDefault();
    mkWrap(ta,mk);
  });
}

function rtEstado(bar){"""
)

open(P, 'w', encoding='utf-8').write(s)
print('ok')
