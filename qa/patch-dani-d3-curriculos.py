#!/usr/bin/env python3
"""Dani D3 + banco de curriculos (17/12/2026, rede).

Conversas: selos da Dani na lista e no cabecalho, aviso acima do compositor quando a Dani
esta ativa, mensagem com origem 'dani' com rotulo "Dani" e balao pastel, e a acao
"Salvar no banco de curriculos" em documento/imagem recebido (admin e coordenacao).
Ficha do lead: bloco "Pre-atendido pela Dani", campos para_quem, escola, contato_idioma,
curso_anterior e a lista de irmaos (crm_leads.alunos_adicionais). Card: selo "Dani" e "+N alunos".
Tela nova "Curriculos" (Gestao), so admin e coordenacao; quem decide e o banco (sem_permissao).

Uso: python3 qa/patch-dani-d3-curriculos.py index.html
Cada ancora precisa aparecer o numero exato de vezes; senao, aborta sem gravar.
"""
import sys

ARQ = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(ARQ, encoding='utf-8').read()
orig = s


def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, f'ancora aparece {c}x (esperado {n}): {old[:90]!r}'
    s = s.replace(old, new)


# ---------------------------------------------------------------- CSS
rep(""".watag.sug{background:var(--pastelRed);color:var(--redDark);border-color:transparent;font-weight:600}
""", """.watag.sug{background:var(--pastelRed);color:var(--redDark);border-color:transparent;font-weight:600}
/* Dani e banco de curriculos (17/12/2026, rede): so tokens, nada de cor nova */
.watag.dani{background:var(--pastelBlue);color:var(--blue);border-color:var(--lineBlue);font-weight:600}
.watag.dani.disc{background:var(--surface);color:var(--gray);border-color:var(--line);font-weight:400}
.watag.coord{background:var(--warnBg);color:var(--warn);border-color:transparent;font-weight:600}
.wabanner.dani{background:var(--pastelBlue);color:var(--ink)}
.wam.sai.dani{background:var(--pastelBlue)}
.wam.sai.dani .aut{color:var(--blue)}
.ibox.dani{border-left-color:var(--blue);background:var(--pastelBlue);margin-bottom:0}
.ibox.dani b{color:var(--blue)}
.ibox.dani .agt{display:inline-block;margin-top:6px}
.agt.dani{background:var(--pastelBlue);color:var(--blue)}
.agt.alx{background:var(--surface);color:var(--gray);border:1px solid var(--line)}
.allista{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}
.alitem{display:flex;align-items:flex-start;gap:8px;padding:8px 10px;border:1px solid var(--line);border-radius:var(--r-md);background:var(--surface)}
.alitem .altx{flex:1;min-width:0;font-size:12.5px;line-height:1.4;color:var(--ink)}
.alitem .altx b{font-family:var(--display);font-size:13px}
.alitem .altx span{display:block;color:var(--gray);overflow-wrap:anywhere}
.alvazio{font-size:12px;color:var(--gray);margin-bottom:8px}
#cvWrap{min-width:0;width:100%}
.cvfil .psf input{width:100%;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--white);color:var(--ink);font-size:13px;padding:7px 9px;min-height:36px}
.cvst{display:inline-block;font-size:11.5px;font-weight:600;border-radius:var(--r-pill);padding:2px 9px;white-space:nowrap;background:var(--surface);color:var(--gray)}
.cvst.novo{background:var(--pastelRed);color:var(--redDark)}
.cvst.em_analise{background:var(--warnBg);color:var(--warn)}
.cvst.entrevista{background:var(--pastelBlue);color:var(--blue)}
.cvst.contratado{background:var(--okBg);color:var(--ok)}
.cvst.descartado{color:var(--muted)}
.cvmais{display:flex;justify-content:center;margin-top:12px}
.cvresumo{background:var(--pastelBlue);border-radius:var(--r-md);padding:9px 11px;font-size:12.5px;line-height:1.45;color:var(--ink);white-space:pre-wrap}
""")

# ---------------------------------------------------------------- Conversas: icone e acao
rep("""<path d="M10 11v6M14 11v6"/></svg>'
};""", """<path d="M10 11v6M14 11v6"/></svg>',
  cv:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2"/><path d="M3 13h18"/></svg>'
};""")

rep("""  if(waPodeApagarMsg(sel,m))b+='<button data-mapag="'+id+'" title="Apagar para todos" aria-label="Apagar para todos">'+WAICOMSG.apag+'</button>';
""", """  if(waPodeApagarMsg(sel,m))b+='<button data-mapag="'+id+'" title="Apagar para todos" aria-label="Apagar para todos">'+WAICOMSG.apag+'</button>';
  if(cvPodeSalvarMsg(m))b+='<button data-mcv="'+id+'" title="Salvar no banco de currículos" aria-label="Salvar no banco de currículos">'+WAICOMSG.cv+'</button>';
""")

rep("""  document.querySelectorAll('[data-mfwd]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waEncaminhar(b.dataset.mfwd);};});
""", """  document.querySelectorAll('[data-mfwd]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waEncaminhar(b.dataset.mfwd);};});
  document.querySelectorAll('[data-mcv]').forEach(function(b){b.onclick=function(e){e.stopPropagation();cvSalvarDaMsg(b.dataset.mcv);};});
""")

# selos na lista e no cabecalho
rep("""        +(c.delegada?'<span class="watag deleg" title="Você atende as conversas de '+esc(c.atendente_nome||'')+'">delegada</span>':'')
""", """        +(c.delegada?'<span class="watag deleg" title="Você atende as conversas de '+esc(c.atendente_nome||'')+'">delegada</span>':'')
        +waDaniSelos(c)
""")
rep("""    +(sel.delegada?' <span class="watag deleg" title="Você atende as conversas de '+esc(sel.atendente_nome||'')+'">delegada</span>':'')
""", """    +(sel.delegada?' <span class="watag deleg" title="Você atende as conversas de '+esc(sel.atendente_nome||'')+'">delegada</span>':'')
    +(waDaniSelos(sel)?' '+waDaniSelos(sel):'')
""")

# mensagem da Dani
rep("""    h+='<div class="wam '+(sai?'sai':'ent')+(m.status==='falhou'?' falhou':'')""",
    """    h+='<div class="wam '+(sai?'sai':'ent')+(sai&&m.origem==='dani'?' dani':'')+(m.status==='falhou'?' falhou':'')""")
rep("""    if(sai&&m.autor_id&&vt)h+='<div class="aut">'+esc(waAgNome(m.autor_id)||'')+'</div>';
""", """    if(sai&&m.origem==='dani')h+='<div class="aut" title="Mensagem automática da Dani">Dani</div>';
    else if(sai&&m.autor_id&&vt)h+='<div class="aut">'+esc(waAgNome(m.autor_id)||'')+'</div>';
""")

# aviso acima do compositor (cobra, nao bloqueia)
rep("""  if(!podeResp&&WA.modo!=='nota')WA.modo='nota';
""", """  if(!podeResp&&WA.modo!=='nota')WA.modo='nota';
  if(sel.dani_status==='ativa'&&podeResp)h+='<div class="wabanner dani" id="wadaniav"><span>A Dani está fazendo o pré-atendimento. Se você responder, ela sai da conversa.</span></div>';
""")

# ---------------------------------------------------------------- Ficha do lead
rep("""      {k:'nome_aluno',l:'Nome do aluno',t:'text',full:true},
""", """      {k:'para_quem',l:'Para quem é o curso',t:'select',opts:[['','—'],['proprio','Próprio aluno'],['filho','Filho(a)'],['outro','Outra pessoa']]},
      {k:'nome_aluno',l:'Nome do aluno',t:'text',full:true},
""")
rep("""      {k:'responsavel_legal',l:'Responsável pelo aluno',t:'text'},
""", """      {k:'responsavel_legal',l:'Responsável pelo aluno',t:'text'},
      /* qualificacao da Dani (17/12/2026): editaveis como os outros */
      {k:'escola',l:'Escola do aluno',t:'text'},
      {k:'contato_idioma',l:'Contato com o idioma',t:'text'},
      {k:'curso_anterior',l:'Curso de idioma anterior',t:'text',full:true},
""")
rep("""      {k:'disponibilidade',l:'Disponibilidade de horário do aluno',t:'disp',full:true},
""", """      {k:'disponibilidade',l:'Disponibilidade de horário do aluno',t:'disp',full:true},
      /* irmaos na mesma ficha (17/12/2026): o primeiro aluno segue nos campos acima */
      {k:'alunos_adicionais',l:'Outros alunos nesta ficha',t:'alunos',full:true},
""")
rep("""'turno_desejado','ultimo_contato','proximo_atendimento','proximo_atendimento_hora','proximo_canal','data_fechamento','observacoes']""",
    """'turno_desejado','ultimo_contato','proximo_atendimento','proximo_atendimento_hora','proximo_canal','data_fechamento','observacoes','para_quem','escola','contato_idioma','curso_anterior']""")

rep("""  form.innerHTML='';
  cfg.fields.forEach(function(f){
    if(f.k==='ultimo_contato'&&!s&&tab==='leads'){""", """  form.innerHTML='';
  if(tab==='leads'&&s&&s.dani_atendido_em){
    const db=document.createElement('div');db.className='f full';db.id='fDani';db.innerHTML=daniBlocoHTML(s);
    form.appendChild(db);
  }
  cfg.fields.forEach(function(f){
    if(f.k==='ultimo_contato'&&!s&&tab==='leads'){""")
rep("""    }else if(f.t==='promo'){
      inner+=promoHTML(f.k,v);
""", """    }else if(f.t==='alunos'){
      inner+=alunosHTML(s?s[f.k]:null);
    }else if(f.t==='promo'){
      inner+=promoHTML(f.k,v);
""")
rep("""  boxIntSync();
  if(tab==='leads')boxFichaInit(form,s);
""", """  boxIntSync();
  if(tab==='leads')boxFichaInit(form,s);
  if(tab==='leads')alBind();
""")
rep("""    ['promo_ofertada','promo_fechada'].forEach(function(k){body[k]=promoLer(body[k]);});
""", """    ['promo_ofertada','promo_fechada'].forEach(function(k){body[k]=promoLer(body[k]);});
    if('alunos_adicionais' in body)body.alunos_adicionais=alLer(body.alunos_adicionais);
""")

# card do funil
rep("""      agTag+pvTag+pdTag+
""", """      agTag+pvTag+pdTag+daniCardTags(s)+
""")

# ---------------------------------------------------------------- Menu e navegacao
rep("""<span>Pesquisa</span></a>
""", """<span>Pesquisa</span></a>
      <a data-t="curriculos" title="Banco de currículos"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="3.4" y="7" width="17.2" height="13" rx="2.2"/><path d="M9 7V5.2a1.8 1.8 0 0 1 1.8-1.8h2.4A1.8 1.8 0 0 1 15 5.2V7"/><path d="M3.4 12.6h17.2"/><path d="M10.6 12.6v1.8h2.8v-1.8"/></svg><span>Currículos</span></a>
""")
rep("""function tabLiberada(t){
  var m=NAVMOD[t];
""", """function tabLiberada(t){
  if(t==='curriculos')return cvPode();   /* sem modulo: so admin e coordenacao (o banco confere de novo) */
  var m=NAVMOD[t];
""")
rep("""  if(t==='indicacoes'){openIndicacoes();return;}
""", """  if(t==='indicacoes'){openIndicacoes();return;}
  if(t==='curriculos'){openCurriculos();return;}
""")
rep("""relatorios:'gestao',metas:'gestao',equipe:'gestao',pesquisa:'gestao',indicacoes:'comercial'};""",
    """relatorios:'gestao',metas:'gestao',equipe:'gestao',pesquisa:'gestao',indicacoes:'comercial',curriculos:'gestao'};""")
rep("""pesquisa:'Pesquisa de satisfação',indicacoes:'Indicações'};""",
    """pesquisa:'Pesquisa de satisfação',indicacoes:'Indicações',curriculos:'Banco de currículos'};""")

# ---------------------------------------------------------------- JS novo
JS = r"""
/* ===== Dani D3 + banco de currículos (17/12/2026, rede) =====
   Dani: selos na lista e no cabeçalho de Conversas, aviso no compositor (não bloqueia), rótulo "Dani" na mensagem
   com origem 'dani', bloco de pré-atendimento e irmãos (crm_leads.alunos_adicionais) na ficha.
   Currículos: tela em Gestão para admin e coordenação. O menu é conveniência; quem decide é o banco
   (crm_curriculos_* devolvem sem_permissao). Arquivo pelo wa-media v4 ({curriculo_id}).
   Patch: qa/patch-dani-d3-curriculos.py. Teste: qa/dani-curriculos.test.mjs. */
function waDaniSelos(c){
  if(!c||!c.dani_status)return '';
  const st=String(c.dani_status);
  if(st==='ativa')return '<span class="watag dani" title="A Dani está fazendo o pré-atendimento">Dani atendendo</span>';
  if(c.dani_destino==='coordenacao')return c.dani_motivo_fim==='curriculo'
    ?'<span class="watag coord" title="A Dani recebeu um currículo e passou para quem cuida do setor">Currículo</span>'
    :'<span class="watag coord" title="A Dani passou este contato para a coordenação">Para a coordenação</span>';
  if(st.indexOf('transferida')===0)return '<span class="watag dani disc" title="A Dani fez o primeiro atendimento e passou a conversa">Pré-atendido pela Dani</span>';
  if(st==='encerrada')return '<span class="watag dani disc" title="Disse que ia mandar currículo e não mandou. A conversa fica sem dono e não gera aviso.">Dani encerrou</span>';
  return '';
}
function daniDataHora(ts){
  if(!ts)return '';
  const d=new Date(ts);if(isNaN(d))return '';
  return d.toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'}).replace(',','');
}
function daniBlocoHTML(s){
  return '<div class="ibox dani"><div class="itx"><b>Pré-atendido pela Dani · '+esc(daniDataHora(s.dani_atendido_em))+'</b>'
    +(s.dani_resumo?'<p>'+esc(s.dani_resumo)+'</p>':'<p>A Dani não deixou resumo.</p>')
    +(s.dani_qualificacao_completa===false?'<span class="agt pend" title="A Dani passou o lead antes de ter todas as respostas">Qualificação incompleta</span>':'')
    +'</div></div>';
}
function daniCardTags(s){
  if(tab!=='leads'||!s)return '';
  let h='';
  if(s.dani_atendido_em)h+='<span class="agt dani" title="Pré-atendido pela Dani">Dani</span>';
  const n=Array.isArray(s.alunos_adicionais)?s.alunos_adicionais.length:0;
  if(n)h+='<span class="agt alx" title="Outros alunos nesta ficha">+'+n+(n===1?' aluno':' alunos')+'</span>';
  return h;
}

/* ---- irmãos na mesma ficha: lista em JSON num campo escondido, edição em modal sobre a ficha ---- */
var AL={lista:[]};
const ALCAMPOS=[['nome','Nome do aluno'],['idade','Idade'],['escola','Escola'],['contato_idioma','Contato com o idioma'],['curso_anterior','Curso de idioma anterior']];
function alunosHTML(v){
  let a=v;
  if(typeof a==='string'){try{a=JSON.parse(a);}catch(e){a=[];}}
  AL.lista=Array.isArray(a)?a.filter(function(x){return x&&typeof x==='object';}).map(function(x){return Object.assign({},x);}):[];
  return '<input type="hidden" data-k="alunos_adicionais" id="alJson" value="'+esc(AL.lista.length?JSON.stringify(AL.lista):'')+'">'
    +'<div class="allista" id="alLista">'+alListaHTML()+'</div>'
    +'<button type="button" class="dbtn" id="alAdd">+ Adicionar aluno</button>';
}
function alListaHTML(){
  if(!AL.lista.length)return '<div class="alvazio">Só um aluno nesta ficha. Irmão ou outra pessoa da família que vai estudar entra aqui, sem abrir outra ficha.</div>';
  return AL.lista.map(function(a,i){
    const l1=[a.idade!=null&&a.idade!==''?a.idade+' anos':'',a.escola||''].filter(Boolean).join(' · ');
    const l2=[a.contato_idioma?'Contato: '+a.contato_idioma:'',a.curso_anterior?'Curso anterior: '+a.curso_anterior:''].filter(Boolean).join(' · ');
    return '<div class="alitem" data-al="'+i+'"><div class="altx"><b>'+esc(a.nome||'Sem nome')+'</b>'
      +(l1?'<span>'+esc(l1)+'</span>':'')+(l2?'<span>'+esc(l2)+'</span>':'')+'</div>'
      +'<button type="button" class="dctl" data-aled="'+i+'">Editar</button>'
      +'<button type="button" class="dctl" data-alrm="'+i+'">Remover</button></div>';
  }).join('');
}
function alBind(){
  const add=$('alAdd');if(add)add.onclick=function(){alEditar(-1);};
  document.querySelectorAll('#alLista [data-aled]').forEach(function(b){b.onclick=function(){alEditar(+b.dataset.aled);};});
  document.querySelectorAll('#alLista [data-alrm]').forEach(function(b){b.onclick=function(){
    psDoisToques(b,'Remover mesmo?',function(){AL.lista.splice(+b.dataset.alrm,1);alSync();});
  };});
}
function alSync(){
  const h=$('alJson');if(h)h.value=AL.lista.length?JSON.stringify(AL.lista):'';
  const l=$('alLista');if(l)l.innerHTML=alListaHTML();
  alBind();
  DIRTY=true;if(typeof syncPend==='function')syncPend();
}
function alEditar(i){
  const a=i>=0?(AL.lista[i]||{}):{};
  uiModal(i>=0?'Editar aluno':'Adicionar aluno','Outro aluno desta ficha. Salve a ficha depois para gravar.',
    '<div class="grid">'+ALCAMPOS.map(function(c){
      const v=a[c[0]]==null?'':a[c[0]];
      if(c[0]==='idade')return '<div class="f"><label>'+c[1]+'</label><input type="number" inputmode="numeric" min="1" max="120" id="al_'+c[0]+'" value="'+esc(v)+'"></div>';
      return '<div class="f'+(c[0]==='nome'||c[0]==='curso_anterior'?' full':'')+'"><label>'+c[1]+(c[0]==='nome'?' <b class="req">*</b>':'')+'</label><input id="al_'+c[0]+'" value="'+esc(v)+'"></div>';
    }).join('')+'</div>',
    '<button class="btn primary" id="alOk">'+(i>=0?'Salvar':'Adicionar')+'</button><button class="btn" id="alX">Cancelar</button>');
  uiFoco('al_nome');
  $('alX').onclick=uiModalClose;
  $('alOk').onclick=function(){
    const o={};
    ALCAMPOS.forEach(function(c){const v=($('al_'+c[0]).value||'').trim();if(v)o[c[0]]=v;});
    if(!o.nome){$('al_nome').classList.add('need');$('al_nome').focus();toast('Informe o nome do aluno.');return;}
    if(o.idade!=null){
      const n=parseInt(o.idade,10);
      if(isNaN(n)||n<1||n>120){$('al_idade').classList.add('need');toast('Idade inválida. Informe um número entre 1 e 120.');return;}
      o.idade=n;
    }
    if(i>=0)AL.lista[i]=o;else AL.lista.push(o);
    uiModalClose();alSync();
  };
}
/* valor do campo escondido -> jsonb (lista ou null) */
function alLer(v){
  if(v==null||v==='')return null;
  let a=v;
  if(typeof a==='string'){try{a=JSON.parse(a);}catch(e){return AL.lista.length?AL.lista:null;}}
  return Array.isArray(a)&&a.length?a:null;
}

/* ---- banco de currículos ---- */
const CVSETOR=[['professor','Professor'],['secretaria','Secretaria'],['comercial','Comercial'],['administrativo','Administrativo'],['outro','Outro']];
const CVSTATUS=[['novo','Novo'],['em_analise','Em análise'],['entrevista','Entrevista'],['contratado','Contratado'],['banco','Guardado para depois'],['descartado','Descartado']];
const CVPAG=100;
var CV={setor:'',status:'',busca:'',itens:[],fim:false,carregando:false,tBusca:null};
function cvPode(){
  const u=meuUser();
  return !!(u&&(u.admin||u.papel==='admin'||u.papel==='coordenacao'));
}
function cvPodeSalvarMsg(m){
  return !!(m&&m.direcao==='entrada'&&(m.tipo==='documento'||m.tipo==='imagem')&&m.midia_path&&cvPode());
}
function cvRot(lista,v){const x=lista.find(function(o){return o[0]===v;});return x?x[1]:(v||'');}
function cvRpc(fn,args){
  return api('/rpc/'+fn,{method:'POST',body:JSON.stringify(Object.assign({p_token:sessTok()},args||{}))});
}
function cvErro(e){
  const m=String((e&&(e.codigo||e.message))||e||'');
  if(m.indexOf('sem_permissao')>-1)return 'Só admin e coordenação da unidade veem o banco de currículos.';
  if(m.indexOf('sessao_invalida')>-1||m.indexOf('unidade_nao_escolhida')>-1)return 'Sua sessão expirou. Saia e entre de novo.';
  if(m.indexOf('nao_encontrado')>-1)return 'Esse currículo não está mais nesta unidade. Atualize a lista.';
  if(m.indexOf('mensagem_sem_arquivo')>-1)return 'Essa mensagem não tem arquivo para salvar.';
  if(m.indexOf('arquivo_indisponivel')>-1)return 'O arquivo deste currículo não está mais disponível.';
  if(m.indexOf('PGRST202')>-1||m.indexOf('Could not find the function')>-1)return 'O banco de currículos ainda não está disponível.';
  return 'Não foi possível concluir: '+(e&&e.message||e);
}
function cvResponsaveis(){
  return (USERS||[]).filter(function(u){return u&&u.id&&(u.admin||u.papel==='admin'||u.papel==='coordenacao')&&u.ativo!==false;})
    .sort(function(a,b){return String(a.nome).localeCompare(String(b.nome),'pt-BR');});
}
async function openCurriculos(){
  $('stats').innerHTML='';
  if(!sessTok()){$('board').innerHTML='<div class="pswrap"><div class="mtban red"><div>'+esc(cvErro('sessao_invalida'))+'</div></div></div>';return;}
  CV.itens=[];CV.fim=false;
  $('board').innerHTML=cvMolduraHTML();
  cvLigarMoldura();
  await cvCarregar(true);
}
function cvMolduraHTML(){
  const abas=[['','Todos']].concat(CVSETOR);
  return '<div class="pswrap" id="cvWrap"><div class="pshead"><div><h2>Banco de currículos</h2>'
    +'<p class="pssub">Currículos que chegam pelo WhatsApp, separados por setor. A Dani salva sozinha; arquivo que ela não pegou entra pela conversa.</p></div></div>'
    +'<div class="pstabs" role="tablist">'+abas.map(function(o){
      return '<button type="button" role="tab" data-cvset="'+o[0]+'"'+(CV.setor===o[0]?' class="on"':'')+'>'+esc(o[1])+'</button>';
    }).join('')+'</div>'
    +'<div class="psfil cvfil"><label class="psf"><span>Status</span><select id="cvStatus"><option value="">Todos</option>'
    +CVSTATUS.map(function(o){return '<option value="'+o[0]+'"'+(CV.status===o[0]?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select></label>'
    +'<label class="psf"><span>Buscar</span><input type="search" id="cvBusca" placeholder="Nome, cargo ou telefone" value="'+esc(CV.busca)+'"></label>'
    +'<div class="psfilr"><button type="button" class="dctl" id="cvAtual" title="Atualizar" aria-label="Atualizar">&#8635;</button></div></div>'
    +'<div id="cvLista"><div class="loading">Juntando os currículos...</div></div></div>';
}
function cvLigarMoldura(){
  document.querySelectorAll('[data-cvset]').forEach(function(b){b.onclick=function(){
    CV.setor=b.dataset.cvset;
    document.querySelectorAll('[data-cvset]').forEach(function(x){x.classList.toggle('on',x===b);});
    cvCarregar(true);
  };});
  $('cvStatus').onchange=function(){CV.status=this.value;cvCarregar(true);};
  $('cvAtual').onclick=function(){cvCarregar(true);};
  $('cvBusca').oninput=function(){
    const v=this.value;clearTimeout(CV.tBusca);
    CV.tBusca=setTimeout(function(){CV.busca=v.trim();cvCarregar(true);},350);
  };
}
async function cvCarregar(reset){
  if(CV.carregando&&!reset)return;
  CV.carregando=true;
  const pedido=CV.pedido=(CV.pedido||0)+1;
  if(reset){CV.itens=[];CV.fim=false;const l=$('cvLista');if(l)l.innerHTML='<div class="loading">Juntando os currículos...</div>';}
  let r;
  try{
    r=await cvRpc('crm_curriculos_listar',{p_setor:CV.setor||null,p_status:CV.status||null,p_busca:CV.busca||null,
      p_limite:CVPAG,p_offset:reset?0:CV.itens.length});
  }catch(e){
    if(pedido!==CV.pedido)return;
    CV.carregando=false;
    const l=$('cvLista');if(l&&tab==='curriculos')l.innerHTML='<div class="mtban red"><div>'+esc(cvErro(e))+'</div></div>';
    return;
  }
  if(pedido!==CV.pedido)return;
  CV.carregando=false;
  const novos=Array.isArray(r)?r:[];
  CV.itens=(reset?[]:CV.itens).concat(novos);
  CV.fim=novos.length<CVPAG;
  if(tab==='curriculos')cvRenderLista();
}
function cvRenderLista(){
  const l=$('cvLista');if(!l)return;
  if(!CV.itens.length){
    const filtro=CV.setor||CV.status||CV.busca;
    l.innerHTML='<div class="rcard"><div class="rempty">'+(filtro?'Nenhum currículo com esse filtro.'
      :'Nenhum currículo ainda. Quando alguém mandar currículo pelo WhatsApp, a Dani salva aqui; arquivo que chegou sem ela entra pela conversa, no botão da maleta.')+'</div></div>';
    return;
  }
  l.innerHTML='<div class="rcard"><div class="rtabw"><table class="rtab pstab"><tr class="hd"><th>Nome</th><th>Setor</th><th>Cargo</th><th>Status</th><th>Responsável</th><th>Recebido</th><th>Origem</th></tr>'
    +CV.itens.map(function(k){
      return '<tr class="pslink" tabindex="0" data-cv="'+esc(k.id)+'" title="Abrir o currículo">'
        +'<td data-l="Nome">'+esc(k.nome||'Sem nome')+(k.telefone?'<br><span class="pstag">'+esc(psFone(k.telefone))+'</span>':'')+'</td>'
        +'<td data-l="Setor">'+esc(cvRot(CVSETOR,k.setor))+'</td>'
        +'<td data-l="Cargo">'+esc(k.cargo||'')+'</td>'
        +'<td data-l="Status"><span class="cvst '+esc(k.status||'')+'">'+esc(cvRot(CVSTATUS,k.status))+'</span></td>'
        +'<td data-l="Responsável">'+esc(k.responsavel_nome||'')+'</td>'
        +'<td data-l="Recebido">'+esc(daniDataHora(k.created_at).slice(0,10))+'</td>'
        +'<td data-l="Origem">'+(k.origem==='dani'?'<span class="agt dani">Dani</span>':'<span class="pstag">Manual</span>')+'</td></tr>';
    }).join('')+'</table></div>'
    +(CV.fim?'':'<div class="cvmais"><button type="button" class="btn" id="cvMais">Carregar mais</button></div>')+'</div>';
  l.querySelectorAll('[data-cv]').forEach(function(tr){psLinhaClicavel(tr,function(){cvAbrir(tr.dataset.cv);});});
  const mais=$('cvMais');
  if(mais)mais.onclick=function(){mais.disabled=true;mais.textContent='Carregando...';cvCarregar(false);};
}
function cvAbrir(id){
  const k=CV.itens.find(function(x){return x.id===id;});
  if(!k)return;
  const resp=cvResponsaveis();
  if(k.responsavel_id&&!resp.some(function(u){return u.id===k.responsavel_id;}))resp.push({id:k.responsavel_id,nome:k.responsavel_nome||'(fora da equipe)'});
  const sel=function(id,lista,v){return '<select id="'+id+'">'+lista.map(function(o){return '<option value="'+esc(o[0])+'"'+(String(v||'')===String(o[0])?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select>';};
  const wa=k.telefone?psWa(k.telefone):'';
  uiModal(k.nome||'Currículo',(k.origem==='dani'?'Recebido pela Dani':'Salvo manualmente')+' em '+daniDataHora(k.created_at),
    '<div class="grid">'
    +'<div class="f"><label>Nome</label><input id="cvNome" value="'+esc(k.nome||'')+'"></div>'
    +'<div class="f"><label>Telefone</label><div style="display:flex;gap:6px;align-items:center"><input readonly tabindex="-1" value="'+esc(k.telefone?psFone(k.telefone):'—')+'">'+wa+'</div></div>'
    +'<div class="f"><label>Setor</label>'+sel('cvSetor',CVSETOR,k.setor)+'</div>'
    +'<div class="f"><label>Cargo</label><input id="cvCargo" value="'+esc(k.cargo||'')+'"></div>'
    +'<div class="f"><label>Status</label>'+sel('cvSt',CVSTATUS,k.status)+'</div>'
    +'<div class="f"><label>Responsável</label>'+sel('cvResp',[['','— ninguém —']].concat(resp.map(function(u){return [u.id,u.nome];})),k.responsavel_id)+'</div>'
    +'<div class="f full"><label>Observação</label><textarea id="cvObs" class="nort">'+esc(k.observacao||'')+'</textarea></div>'
    +(k.resumo?'<div class="f full"><label>Resumo da Dani</label><div class="cvresumo">'+esc(k.resumo)+'</div></div>':'')
    +'</div>',
    '<button class="btn primary" id="cvSalvar">Salvar</button><button class="btn" id="cvFechar">Fechar</button><span style="flex:1"></span>'
    +(k.tem_arquivo?'<button class="btn" id="cvVer">Ver currículo</button>':'')
    +(k.conversa_id&&tabLiberada('conversas')?'<button class="btn" id="cvConv">Abrir conversa</button>':''));
  $('cvFechar').onclick=uiModalClose;
  if($('cvVer'))$('cvVer').onclick=function(){cvVerArquivo(k.id,$('cvVer'));};
  if($('cvConv'))$('cvConv').onclick=function(){cvAbrirConversa(k.conversa_id);};
  $('cvSalvar').onclick=async function(){
    const b=$('cvSalvar');if(b.disabled)return;
    const dados={setor:$('cvSetor').value,status:$('cvSt').value,nome:$('cvNome').value.trim(),cargo:$('cvCargo').value.trim(),
      observacao:$('cvObs').value.trim(),responsavel_id:$('cvResp').value||null};
    b.disabled=true;b.textContent='Salvando...';
    try{
      await cvRpc('crm_curriculo_atualizar',{p_id:k.id,p_dados:dados});
    }catch(e){b.disabled=false;b.textContent='Salvar';toast(cvErro(e));return;}
    const r=resp.find(function(u){return u.id===dados.responsavel_id;});
    Object.assign(k,dados,{nome:dados.nome||null,cargo:dados.cargo||null,observacao:dados.observacao||null,
      responsavel_nome:r?r.nome:null,updated_at:new Date().toISOString()});
    uiModalClose();toast('Currículo salvo.');
    if(tab==='curriculos')cvRenderLista();
  };
}
/* a aba abre antes da resposta: navegador nenhum bloqueia janela aberta no próprio clique */
async function cvVerArquivo(id,btn){
  const w=window.open('','_blank');
  if(btn){btn.disabled=true;btn.textContent='Abrindo...';}
  try{
    const r=await waFn('wa-media',{curriculo_id:id});
    if(!r||!r.url)throw new Error('arquivo_indisponivel');
    if(w)w.location.href=r.url;else window.open(r.url,'_blank','noopener');
  }catch(e){
    if(w)w.close();
    toast(e&&e.codigo?(e.message||cvErro(e)):cvErro(e));
  }
  if(btn){btn.disabled=false;btn.textContent='Ver currículo';}
}
async function cvAbrirConversa(cid){
  uiModalClose();
  if(tab!=='conversas')setTab('conversas');
  await notifEsperar(function(){return (WA.conversas||[]).some(function(c){return c.id===cid;});},8000);
  waAbrir(cid);
}
/* "Salvar no banco de currículos" na mensagem recebida (documento ou imagem). Mesma mensagem = atualiza. */
function cvSalvarDaMsg(mid){
  const m=(WA.msgs||[]).find(function(x){return x.id===mid;});
  if(!cvPodeSalvarMsg(m))return;
  const c=(WA.conversas||[]).find(function(x){return x.id===m.conversa_id||x.id===WA.sel;});
  const nome=c?waNome(c):'';
  uiModal('Salvar no banco de currículos',m.midia_nome||(m.tipo==='imagem'?'Imagem recebida':'Documento recebido'),
    '<div class="grid">'
    +'<div class="f"><label>Setor <b class="req">*</b></label><select id="cvsSetor"><option value="">— escolha —</option>'
    +CVSETOR.map(function(o){return '<option value="'+o[0]+'">'+esc(o[1])+'</option>';}).join('')+'</select></div>'
    +'<div class="f"><label>Nome</label><input id="cvsNome" value="'+esc(nome)+'"></div>'
    +'<div class="f full"><label>Cargo</label><input id="cvsCargo" placeholder="Como a pessoa disse (ex.: professora de inglês)"></div>'
    +'<div class="f full"><label>Observação</label><textarea id="cvsObs" class="nort"></textarea></div>'
    +'</div>',
    '<button class="btn primary" id="cvsOk">Salvar</button><button class="btn" id="cvsX">Cancelar</button>');
  uiFoco('cvsSetor');
  $('cvsX').onclick=uiModalClose;
  $('cvsOk').onclick=async function(){
    const b=$('cvsOk');if(b.disabled)return;
    const setor=$('cvsSetor').value;
    if(!setor){$('cvsSetor').classList.add('need');toast('Escolha o setor do currículo.');return;}
    b.disabled=true;b.textContent='Salvando...';
    try{
      await cvRpc('crm_curriculo_salvar',{p_mensagem_id:m.id,p_setor:setor,p_nome:$('cvsNome').value.trim()||null,
        p_cargo:$('cvsCargo').value.trim()||null,p_observacao:$('cvsObs').value.trim()||null});
    }catch(e){b.disabled=false;b.textContent='Salvar';toast(cvErro(e));return;}
    uiModalClose();toast('Currículo salvo no banco.');
  };
}
"""
rep("""
</script>
</body>""", JS + """
</script>
</body>""")

assert s != orig
open(ARQ, 'w', encoding='utf-8').write(s)
print('ok', ARQ)
