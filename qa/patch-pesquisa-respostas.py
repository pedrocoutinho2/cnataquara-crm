# Pesquisa no CRM (14/12/2026). Rede.
# (a) Gestão › Pesquisa ganha a aba "Respostas" (pesq_crm_respostas): lista + modal com a resposta inteira.
# (b) Comercial › Indicações mostra se quem indicou é aluno ou responsável (indicante_publico / publico).
# (c) Rótulo da tela main no painel: "Identificação (antes de conferir o aluno)".
P = 'index.html'
s = open(P, encoding='utf-8').read()


def rep(old, new, n=1):
    global s
    assert s.count(old) == n, (s.count(old), old[:90])
    s = s.replace(old, new)


# ---------- CSS (bloco <style> principal, junto do resto da pesquisa)
rep(".pstabs button b{font-size:11px;background:var(--surface);border-radius:var(--r-pill);padding:1px 7px;margin-left:3px}\n",
    ".pstabs button b{font-size:11px;background:var(--surface);border-radius:var(--r-pill);padding:1px 7px;margin-left:3px}\n"
    "/* respostas individuais (14/12/2026) */\n"
    ".psrfil .psf input{width:100%;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--white);color:var(--ink);font-size:13px;padding:7px 9px;min-height:34px}\n"
    ".psrst{display:inline-block;font-size:11.5px;font-weight:600;border-radius:var(--r-pill);padding:2px 9px;line-height:1.35;background:var(--surface);color:var(--gray);border:1px solid var(--line)}\n"
    ".psrst.ok{background:var(--okBg);color:var(--ok);border-color:transparent}\n"
    ".psrsec{margin-top:4px}\n"
    ".psrq{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:12px;padding:8px 0;border-bottom:1px solid var(--line);font-size:12.5px;line-height:1.45}\n"
    ".psrq:last-child{border-bottom:0}\n"
    ".psrq .psrqe{color:var(--gray)}\n"
    ".psrq .psrqv{color:var(--ink);font-weight:600;overflow-wrap:anywhere;white-space:pre-wrap}\n"
    ".psrq .psrqv.nr{color:var(--gray);font-weight:400;font-style:italic}\n"
    ".psrq.obs .psrqv{font-weight:400;font-style:italic}\n"
    "@media (max-width:640px){.psrq{grid-template-columns:1fr;gap:2px}}\n")

# ---------- (c) rótulo da tela main
rep("var PSTELA={main:'Abertura',", "var PSTELA={main:'Identificação (antes de conferir o aluno)',")

# ---------- abas do módulo Pesquisa
rep("var PS={f:{rodada:'',publico:'',nivel:'',professor:''},d:null,obs:[],profs:[]};",
    "var PS={f:{rodada:'',publico:'',nivel:'',professor:''},d:null,obs:[],profs:[],aba:'painel',r:null,rf:{status:'',publico:'',nps:'',q:''},rl:[]};")

rep("""  $('board').innerHTML='<div class="loading">Somando as respostas da pesquisa...</div>';
  await psCarregar();
}""", """  if(PS.aba==='respostas'){$('board').innerHTML='<div class="loading">Buscando as respostas da pesquisa...</div>';await psrCarregar();return;}
  $('board').innerHTML='<div class="loading">Somando as respostas da pesquisa...</div>';
  await psCarregar();
}
/* abas Painel | Respostas (14/12/2026) */
function psAbasHTML(){
  return '<div class="pstabs" role="tablist">'+
    '<button type="button" role="tab" data-psaba="painel"'+(PS.aba!=='respostas'?' class="on" aria-selected="true"':'')+'>Painel</button>'+
    '<button type="button" role="tab" data-psaba="respostas"'+(PS.aba==='respostas'?' class="on" aria-selected="true"':'')+'>Respostas</button></div>';
}
function psAbasLigar(){
  document.querySelectorAll('[data-psaba]').forEach(function(b){b.onclick=function(){
    if(PS.aba===b.dataset.psaba)return;
    PS.aba=b.dataset.psaba;openPesquisa();
  };});
}
function psRenderAba(){if(PS.aba==='respostas')psrRender();else psRender();}""")

rep("""  if(d.vazio||!d.rodada){
    $('board').innerHTML='<div class="pswrap"><div class="psvazio"><b>Nenhuma rodada de pesquisa nesta unidade.</b><br>'+
      'Quando a rodada for aberta e a primeira pessoa responder, o resultado aparece aqui.</div></div>';
    return;
  }
  $('board').innerHTML='<div class="pswrap">'+psFiltrosHTML(d)+psKpisHTML(d)+""",
    """  if(d.vazio||!d.rodada){
    $('board').innerHTML='<div class="pswrap">'+psAbasHTML()+'<div class="psvazio"><b>Nenhuma rodada de pesquisa nesta unidade.</b><br>'+
      'Quando a rodada for aberta e a primeira pessoa responder, o resultado aparece aqui.</div></div>';
    psAbasLigar();
    return;
  }
  $('board').innerHTML='<div class="pswrap">'+psAbasHTML()+psFiltrosHTML(d)+psKpisHTML(d)+""")

rep("""  ch('psRod','rodada');ch('psPub','publico');ch('psNiv','nivel');ch('psProf','professor');
  $('psCsv').onclick=psCsv;""", """  ch('psRod','rodada');ch('psPub','publico');ch('psNiv','nivel');ch('psProf','professor');
  psAbasLigar();
  $('psCsv').onclick=psCsv;""")

# criar demanda: aceita a nota já resolvida (vinda da aba Respostas) e redesenha a aba certa
rep("""function psDemanda(id){
  var b=((PS.d&&PS.d.notas_baixas)||[]).find(function(x){return x.id===id;});""",
    """function psDemanda(id,b0){
  var b=b0||((PS.d&&PS.d.notas_baixas)||[]).find(function(x){return x.id===id;});""")
rep("""  PS.d.notas_baixas=(PS.d.notas_baixas||[]).filter(function(x){return x.id!==b.id;});
  uiModalClose();
  toast('Demanda criada. Ela está em Operação › Demandas.');
  if(tab==='pesquisa')psRender();""", """  if(PS.d)PS.d.notas_baixas=(PS.d.notas_baixas||[]).filter(function(x){return x.id!==b.id;});
  ((PS.r&&PS.r.respostas)||[]).forEach(function(x){if(x.id===b.id)x.demanda_status='criada';});
  uiModalClose();
  toast('Demanda criada. Ela está em Operação › Demandas.');
  if(tab==='pesquisa')psRenderAba();""")

# ---------- (a) aba Respostas: entra antes do modal de demanda
rep("""/* ---------- modal "Nova demanda da pesquisa" ---------- */""",
r"""/* ---------- aba Respostas: uma linha por pessoa, modal com a resposta inteira (14/12/2026) ----------
   pesq_crm_respostas(p_rodada). Anônimo já vem do banco sem nome, aluno, turma e professor: a tela mostra
   "Anônimo" e não tenta deduzir nada (nem estágio). Texto livre de pai e aluno sempre por esc(). */
var PSRNPS=[['','Todas'],['baixa','0 a 6'],['media','7 e 8'],['alta','9 e 10'],['sem','Sem nota']];
async function psrCarregar(){
  var r;
  try{r=await mtRpc('pesq_crm_respostas',{p_rodada:PS.f.rodada||null,p_status:null});}
  catch(e){if(tab==='pesquisa'&&PS.aba==='respostas')$('board').innerHTML='<div class="pswrap">'+psAbasHTML()+'</div>'+psFalha(e);psAbasLigar();return;}
  if(tab!=='pesquisa'||PS.aba!=='respostas')return;
  PS.r=r||{};
  psrRender();
}
function psrNome(x){return x.anonimo||!x.nome?'Anônimo':x.nome;}
function psrQuando(x){return x.concluida_em||x.iniciada_em||'';}
function psrStatus(x){return x.status==='concluida'?'Concluída':'Parou em '+psTela(x.ultima_tela||'?');}
function psrFaixa(n){if(n==null||n==='')return 'sem';n=+n;return n<=6?'baixa':(n<=8?'media':'alta');}
function psrAlunos(x){
  var al=x.alunos||[];
  if(!al.length)return '';
  if(x.anonimo)return al.length+' aluno'+(al.length>1?'s':'');
  return psUniq(al.map(function(a){return a.aluno||a.estagio||'Aluno';})).join(', ');
}
function psrFiltradas(){
  var f=PS.rf,q=String(f.q||'').trim().toLowerCase();
  return ((PS.r&&PS.r.respostas)||[]).filter(function(x){
    if(f.status==='concluida'&&x.status!=='concluida')return false;
    if(f.status==='parcial'&&x.status==='concluida')return false;
    if(f.publico&&x.publico!==f.publico)return false;
    if(f.nps&&psrFaixa(x.nps)!==f.nps)return false;
    if(q&&psrNome(x).toLowerCase().indexOf(q)<0)return false;
    return true;
  }).sort(function(a,b){return (Date.parse(psrQuando(b))||0)-(Date.parse(psrQuando(a))||0);});
}
function psrRender(){
  var d=PS.r||{};
  if(d.vazio||!d.rodada){
    $('board').innerHTML='<div class="pswrap">'+psAbasHTML()+'<div class="psvazio"><b>Nenhuma rodada de pesquisa nesta unidade.</b><br>'+
      'Quando a rodada for aberta e a primeira pessoa responder, as respostas aparecem aqui.</div></div>';
    psAbasLigar();
    return;
  }
  var f=PS.rf;
  function sel(id,rot,opts,v){
    return '<label class="psf"><span>'+rot+'</span><select id="'+id+'">'+opts.map(function(o){
      return '<option value="'+esc(o[0])+'"'+(String(v||'')===String(o[0])?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select></label>';
  }
  var h='<div class="pswrap">'+psAbasHTML()+'<div class="psfil psrfil">'+
    sel('psrSt','Status',[['','Todas'],['concluida','Concluídas'],['parcial','Paradas no meio']],f.status)+
    sel('psrPub','Público',[['','Todos'],['responsavel','Responsável'],['aluno','Aluno']],f.publico)+
    sel('psrNps','NPS',PSRNPS,f.nps)+
    '<label class="psf"><span>Nome</span><input id="psrQ" type="search" placeholder="Buscar por nome" value="'+esc(f.q||'')+'"></label>'+
    '<div class="psfilr"><button type="button" class="dctl" id="psrAtual" title="Atualizar" aria-label="Atualizar">&#8635;</button></div></div>'+
    '<p class="pssub">'+esc(d.rodada.nome||'')+' · mais recentes primeiro. Clique na linha para ver a resposta inteira.</p>'+
    '<div class="rcard" id="psrLista">'+psrListaHTML()+'</div></div>';
  $('board').innerHTML=h;
  psAbasLigar();
  function ch(id,k){var el=$(id);if(el)el.onchange=function(){PS.rf[k]=el.value;psrListaAtualiza();};}
  ch('psrSt','status');ch('psrPub','publico');ch('psrNps','nps');
  $('psrQ').oninput=function(){PS.rf.q=this.value;psrListaAtualiza();};
  $('psrAtual').onclick=function(){var w=document.querySelector('.pswrap');if(w)w.classList.add('psload');psrCarregar();};
  psrListaLigar();
}
function psrListaAtualiza(){var el=$('psrLista');if(!el)return;el.innerHTML=psrListaHTML();psrListaLigar();}
function psrListaLigar(){
  document.querySelectorAll('[data-psr]').forEach(function(tr){psLinhaClicavel(tr,function(){psrModal(tr.dataset.psr);});});
}
function psrListaHTML(){
  var L=psrFiltradas();PS.rl=L;
  var tot=((PS.r&&PS.r.respostas)||[]).length;
  if(!tot)return '<div class="rempty">Ninguém respondeu nesta rodada ainda.</div>';
  if(!L.length)return '<div class="rempty">Nenhuma resposta com esses filtros.</div>';
  return '<div class="rtabw"><table class="rtab pstab"><tr class="hd"><th>Data</th><th>Quem respondeu</th><th>Público</th><th>Alunos avaliados</th>'+
    '<th class="num">NPS</th><th>Status</th><th>Retorno</th></tr>'+
    L.map(function(x){
      return '<tr class="pslink" tabindex="0" data-psr="'+esc(x.id)+'" title="Abrir a resposta">'+
        '<td data-l="Data">'+psDia(psrQuando(x))+'</td>'+
        '<td data-l="Quem">'+esc(psrNome(x))+'</td>'+
        '<td data-l="Público">'+esc(PSPUB[x.publico]||'')+'</td>'+
        '<td data-l="Alunos">'+esc(psrAlunos(x))+'</td>'+
        '<td class="num" data-l="NPS">'+psChip(x.nps)+'</td>'+
        '<td data-l="Status"><span class="psrst'+(x.status==='concluida'?' ok':'')+'">'+esc(psrStatus(x))+'</span></td>'+
        '<td data-l="Retorno">'+(x.pede_retorno?'Pediu retorno':'')+'</td></tr>';
    }).join('')+'</table></div>'+
    '<p class="psnota">'+L.length+' de '+tot+' resposta'+(tot>1?'s':'')+'. Anônimo aparece sem nome, aluno, turma e professor.</p>';
}
/* texto da pergunta para esta pessoa e este aluno */
function psrEnun(p,x,a){
  var t=p.texto||(x.publico==='aluno'?p.texto_proprio:p.texto_outro)||p.texto_outro||p.texto_proprio||p.id;
  var nome=a&&a.aluno&&!x.anonimo?a.aluno:'aluno';
  return String(t).replace(/\{nome\}/g,nome).replace(/\{idioma\}/g,a&&a.idioma?a.idioma:'o idioma');
}
function psrValor(p,v,esc5,x){
  if(p.tipo==='nps')v=x.nps;
  if(v==null||v===''||(Array.isArray(v)&&!v.length))return null;
  if(p.tipo==='escala'||p.tipo==='escala_nunca'){
    if(v==='nunca')return 'Nunca usei';
    return v+(esc5[v]?' · '+esc5[v]:'');
  }
  if(p.tipo==='sim_nao'||p.tipo==='sim_nao_texto')return v===true?'Sim':(v===false?'Não':String(v));
  if(p.tipo==='nps')return v+' de 10';
  var rot=p.id==='cursos_interesse'?PSCURSO.reduce(function(o,c){o[c[0]]=c[1];return o;},{}):(p.id==='cursos_turno'?PSTURNO:(p.id==='cursos_para_quem'?PSPARA:null));
  if(Array.isArray(v))return v.map(function(k){return rot&&rot[k]?rot[k]:k;}).join(', ');
  if(rot&&rot[v])return rot[v];
  return String(v);
}
function psrLinha(enun,val,cls){
  return '<div class="psrq'+(cls?' '+cls:'')+'"><span class="psrqe">'+esc(enun)+'</span>'+
    (val==null?'<span class="psrqv nr">Sem resposta</span>':'<span class="psrqv">'+esc(val)+'</span>')+'</div>';
}
var PSROBS={1:['obs_p1','Observação sobre a aula e o professor'],2:['obs_p2','Observação sobre o aprendizado'],
  3:['obs_escola','Observação sobre a escola e o material'],4:['obs_portal','Observação sobre o portal e a comunicação'],
  6:['obs_cursos','Observação sobre novos cursos']};
/* perguntas na ordem do questionário; a observação da parte entra quando a parte acaba */
function psrBloco(perg,resp,x,a,esc5){
  var h='',parte=null;
  function fecha(){var o=PSROBS[parte];if(o&&resp[o[0]]!=null&&String(resp[o[0]]).trim())h+=psrLinha(o[1],String(resp[o[0]]).trim(),'obs');}
  (perg||[]).forEach(function(p){
    if(parte!==null&&p.parte!==parte)fecha();
    parte=p.parte;
    var v=psrValor(p,resp[p.id],esc5,x);
    if(v==null&&p.parte===6&&p.id!=='cursos_interesse')return;   /* perguntas que só aparecem conforme o interesse */
    h+=psrLinha(psrEnun(p,x,a),v);
    if(p.tipo==='sim_nao_texto'&&resp[p.id]===true&&resp[p.id+'_texto'])h+=psrLinha('Onde usa',String(resp[p.id+'_texto']),'obs');
  });
  if(parte!==null)fecha();
  return h;
}
function psrModal(id){
  var x=((PS.r&&PS.r.respostas)||[]).find(function(r){return r.id===id;});
  if(!x)return;
  var qs=(PS.r.questionarios||{}),Q=qs[x.publico]||qs.responsavel||qs.aluno||{};
  var esc5={};(Q.escala||[]).forEach(function(e){esc5[e.v]=e.rotulo;});
  var b='';
  (x.alunos||[]).forEach(function(a,i){
    var tit=x.anonimo?'Aluno '+(i+1):[a.aluno||('Aluno '+(i+1)),a.turma,a.professor].filter(Boolean).join(' · ');
    b+='<h4 class="psh4">'+esc(tit)+'</h4><div class="psrsec">'+psrBloco(Q.por_aluno,a.respostas||{},x,a,esc5)+'</div>';
  });
  if(!(x.alunos||[]).length)b+='<p class="psnota" style="margin-top:0">Parou antes de avaliar algum aluno.</p>';
  b+='<h4 class="psh4">Escola, portal e recomendação</h4><div class="psrsec">'+psrBloco(Q.por_pessoa,x.pessoa||{},x,null,esc5)+'</div>';
  var baixa=x.nps!=null&&+x.nps<=6&&!x.anonimo;
  var foot='<button type="button" class="btn" id="psrOk">Fechar</button>';
  if(baixa&&x.demanda_status==='pendente'&&podeEditar('pesquisa'))foot+='<button type="button" class="btn primary" id="psrDem">Criar demanda</button>';
  else if(baixa&&x.demanda_status==='criada')b+='<p class="psnota">Esta nota já virou demanda.</p>';
  var sub=[PSPUB[x.publico]||'',psrStatus(x),psDia(psrQuando(x)),x.nps!=null?'NPS '+x.nps:'',x.pede_retorno?'pediu retorno':''].filter(Boolean).join(' · ');
  uiModal(psrNome(x),sub,b,foot);
  $('psrOk').onclick=uiModalClose;
  if($('psrDem'))$('psrDem').onclick=function(){psrDemanda(x.id,this);};
}
/* Criar demanda reaproveita o modal do painel: os dados da nota baixa (contato, prazo e prioridade sugeridos)
   vêm de pesq_crm_painel. Sem filtro de público/curso/professor para a nota não sumir. */
async function psrDemanda(id,btn){
  var b=((PS.d&&PS.d.notas_baixas)||[]).find(function(x){return x.id===id;});
  if(!b){
    btn.disabled=true;btn.textContent='Abrindo…';
    try{
      var d=await mtRpc('pesq_crm_painel',{p_rodada:(PS.r&&PS.r.rodada&&PS.r.rodada.id)||null,p_publico:null,p_nivel:null,p_professor:null});
      b=((d&&d.notas_baixas)||[]).find(function(x){return x.id===id;});
    }catch(e){btn.disabled=false;btn.textContent='Criar demanda';toast(psErro(e));return;}
  }
  if(!b){btn.disabled=false;btn.textContent='Criar demanda';toast('Essa nota já virou demanda ou foi descartada. Atualize a lista.');return;}
  psDemanda(id,b);
}

/* ---------- modal "Nova demanda da pesquisa" ---------- */""")

# ---------- (b) Indicações: tipo de quem indicou
rep("function piEtapa(e){",
    "/* quem indicou: aluno ou responsável (14/12/2026). null = indicação antiga, sem como saber */\n"
    "function piTipo(v){return PSPUB[v]||'Não informado';}\n"
    "function piEtapa(e){")
rep("""        '<td data-l="Indicado por">'+esc(x.indicante||'')+'</td>'+""",
    """        '<td data-l="Indicado por"><span>'+esc(x.indicante||'')+'<br><span class="pstag" title="Quem indicou">'+esc(piTipo(x.indicante_publico))+'</span></span></td>'+""")
rep("""    return '<div class="pipe"><div class="pipq"><b>'+esc(p.nome||'Sem nome')+'</b><span>'+(p.indicacoes||0)+' indicado'""",
    """    return '<div class="pipe"><div class="pipq"><b>'+esc(p.nome||'Sem nome')+'</b><span>'+esc(piTipo(p.publico))+' · '+(p.indicacoes||0)+' indicado'""")
rep("""  var head=['Indicado','WhatsApp','Indicado por','Etapa no funil',""",
    """  var head=['Indicado','WhatsApp','Indicado por','Quem indicou é','Etapa no funil',""")
rep("""    return [x.nome,psFone(x.whatsapp),x.indicante,x.lead_id?piEtapa(x.etapa):'Sem ficha',""",
    """    return [x.nome,psFone(x.whatsapp),x.indicante,piTipo(x.indicante_publico),x.lead_id?piEtapa(x.etapa):'Sem ficha',""")

open(P, 'w', encoding='utf-8').write(s)
print('ok')
