#!/usr/bin/env python3
"""Pesquisa de satisfacao no CRM (08/12/2026).

Telas sobre as RPCs pesq_crm_* (banco pronto no Project CNA Sistemas):
  Gestao > Pesquisa            modulo pesquisa       (painel, modal de demanda, CSV)
  Operacao > Telefones          modulo pesquisa_tel   (numeros para trocar no CNA Box)
  Comercial > Indicacoes        modulo indicacoes     (indicados, descontos, badge)

Uso: python3 qa/patch-pesquisa.py index.html
Cada ancora precisa aparecer exatamente uma vez; o script aborta antes de gravar se nao.
"""
import sys

ARQ = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(ARQ, encoding='utf-8').read()
assert 'function openPesquisa' not in s, 'patch ja aplicado'


def troca(anchor, novo, onde='depois'):
    global s
    n = s.count(anchor)
    assert n == 1, (n, anchor[:80])
    if onde == 'depois':
        s = s.replace(anchor, anchor + novo)
    elif onde == 'antes':
        s = s.replace(anchor, novo + anchor)
    else:
        s = s.replace(anchor, novo)


SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'

# ------------------------------------------------------------------ menu
troca('<span>CNA Race</span></a>',
      '\n      <a data-t="indicacoes" title="Indica&ccedil;&otilde;es">' + SVG +
      '<circle cx="9" cy="8.2" r="3.2"/><path d="M3 19.6c.5-3.3 3-5.1 6-5.1s5.5 1.8 6 5.1"/><path d="M18.2 8v6M15.2 11h6"/></svg>'
      '<span>Indica&ccedil;&otilde;es</span><b class="nb" id="nbIndicacoes">0</b></a>')
troca('<span>Demandas</span><b class="nb" id="nbDemandas">0</b></a>',
      '\n      <a data-t="telefones" title="Telefones para atualizar no CNA Box">' + SVG +
      '<rect x="6.6" y="2.8" width="10.8" height="18.4" rx="2.4"/><path d="M10.6 18h2.8"/></svg>'
      '<span>Telefones</span><b class="nb" id="nbTelefones">0</b></a>')
troca('<span>Metas</span></a>',
      '\n      <a data-t="pesquisa" title="Pesquisa de satisfa&ccedil;&atilde;o">' + SVG +
      '<rect x="4.6" y="3.8" width="14.8" height="17.4" rx="2.4"/><path d="M9 3.8V2.6h6v1.2"/><path d="m8.6 12.4 2.2 2.2 4.6-4.8"/></svg>'
      '<span>Pesquisa</span></a>')

# ------------------------------------------------------------------ navegacao
troca("equipe:'equipe',race:'race'};",
      "equipe:'equipe',race:'race',pesquisa:'pesquisa',telefones:'pesquisa_tel',indicacoes:'indicacoes'};", 'troca')
troca("relatorios:'gestao',metas:'gestao',equipe:'gestao'};",
      "relatorios:'gestao',metas:'gestao',equipe:'gestao',pesquisa:'gestao',telefones:'operacao',indicacoes:'comercial'};", 'troca')
troca("equipe:'Equipe',race:'CNA Race'};",
      "equipe:'Equipe',race:'CNA Race',pesquisa:'Pesquisa de satisfação',telefones:'Telefones para atualizar',indicacoes:'Indicações'};", 'troca')
troca("  if(t==='race'){openRace();return;}\n",
      "  if(t==='pesquisa'){openPesquisa();return;}\n"
      "  if(t==='telefones'){openTelefones();return;}\n"
      "  if(t==='indicacoes'){openIndicacoes();return;}\n")
troca("'conversas','calc','race','relatorios','escolas','empresas','parceiros','equipe'];",
      "'conversas','calc','race','indicacoes','telefones','relatorios','pesquisa','escolas','empresas','parceiros','equipe'];", 'troca')
troca("  loadDemBadge();\n  loadAcoesRef();\n", "  psBadges();\n")

# ------------------------------------------------------------------ CSS
CSS = r'''
/* ===== Pesquisa de satisfacao, Telefones e Indicacoes (08/12/2026) ===== */
.pswrap{max-width:1180px;margin:0 auto;padding:4px 2px 30px;transition:opacity .15s}
.pswrap.psload{opacity:.55;pointer-events:none}
.psfil{display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end;margin-bottom:12px}
.psf{display:flex;flex-direction:column;gap:3px;min-width:0;flex:1 1 150px;max-width:230px}
.psf span{font-size:10.5px;font-weight:700;color:var(--gray);text-transform:uppercase;letter-spacing:.4px}
.psf select{width:100%;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--white);color:var(--ink);font-size:13px;padding:7px 9px;min-height:36px}
.psfilr{display:flex;gap:6px;align-items:center;margin-left:auto}
.pssub{font-size:12.5px;color:var(--gray);margin:-6px 0 12px;line-height:1.45}
.psnota{font-size:12px;color:var(--gray);margin-top:10px;line-height:1.45}
.psmuted{color:var(--gray)}
.psh4{font-family:'Poppins';font-size:12px;font-weight:600;color:var(--blue);text-transform:uppercase;letter-spacing:.4px;margin:16px 0 8px}
.rcard>h3 small{font-family:var(--body,'Inter');font-size:11px;color:var(--gray);text-transform:none;letter-spacing:0;font-weight:500;margin-left:6px}
.psvazio{background:var(--white);border:1px dashed var(--line);border-radius:var(--r-lg);padding:28px 18px;text-align:center;color:var(--gray);font-size:13px;line-height:1.55}
.psvazio b{color:var(--ink)}
.rkpi b.pskt{font-size:15px;letter-spacing:0;line-height:1.25}
/* nota de 0 a 10: cor e numero, nunca so cor */
.psnt{flex:none;width:30px;height:30px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-family:'Poppins';font-weight:700;font-size:14px;font-variant-numeric:tabular-nums}
.psnt.bad{background:var(--pastelRed);color:var(--redDark)}
.psnt.mid{background:var(--surface);color:var(--gray);border:1px solid var(--line)}
.psnt.good{background:var(--pastelBlue);color:var(--blue)}
.psbx{display:flex;flex-direction:column}
.psbxi{display:grid;grid-template-columns:30px 1fr auto;gap:12px;align-items:start;padding:12px 0;border-bottom:1px solid var(--line)}
.psbxi:last-child{border-bottom:0}
.psbxq{min-width:0}
.psbxq b{display:block;font-size:13px;color:var(--ink)}
.psbxq p{font-size:12.5px;color:var(--ink);margin-top:3px;line-height:1.45;overflow-wrap:anywhere}
.psbxq .psped{display:inline-block;margin-top:5px;font-size:11px;font-weight:600;border-radius:var(--r-pill);padding:2px 9px;background:var(--surface);color:var(--gray)}
.psbxq .psped.on{background:var(--pastelRed);color:var(--redDark)}
.psbxa{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.psrow{display:grid;grid-template-columns:minmax(110px,170px) 1fr 34px;gap:10px;align-items:center;padding:5px 0;font-size:12.5px}
.psrow .psrl{color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.psrow b{text-align:right;font-variant-numeric:tabular-nums;color:var(--ink)}
.psrt{height:10px;border-radius:var(--r-pill);background:var(--surface);border:1px solid var(--line);overflow:hidden}
.psrt i{display:block;height:100%;border-radius:var(--r-pill);background:var(--blueSolid)}
.psrt i.red{background:var(--redSolid)}
.psrt i.gray{background:var(--graySolid)}
.psline{font-size:12.5px;color:var(--ink);margin-top:10px;line-height:1.6}
.psline b{font-variant-numeric:tabular-nums}
.pstab tr.pslink{cursor:pointer}
.rtab.pstab{min-width:0}
.rtab.pstab td:first-child{min-width:0;overflow-wrap:anywhere}
.rtab.pstab th,.rtab.pstab td{padding-left:6px;padding-right:6px}
.rtab.pstab th{letter-spacing:.2px}
.pstab tr.pslink:hover td{background:var(--pastelBlue)}
.pstab td.psocu{color:var(--gray);font-style:italic;text-align:center}
.pscoms{max-height:520px;overflow-y:auto;-webkit-overflow-scrolling:touch;margin-right:-6px;padding-right:6px}
.pscom{display:grid;grid-template-columns:30px 1fr;gap:10px;padding:10px 0;border-bottom:1px solid var(--line)}
.pscom:last-child{border-bottom:0}
.pscomt{font-size:12.5px;color:var(--ink);line-height:1.45;overflow-wrap:anywhere;white-space:pre-wrap}
.pscomm{display:block;font-size:11px;color:var(--gray);margin-top:3px;white-space:normal}
.psresp{background:var(--surface);border:1px solid var(--line);border-radius:var(--r-md);padding:10px 12px;font-size:12.5px;line-height:1.5}
.psresp .psq{font-style:italic;color:var(--ink);margin-bottom:6px;overflow-wrap:anywhere;white-space:pre-wrap}
.psresp ul{margin:4px 0 0 18px}
.pscont{display:flex;align-items:center;gap:10px;font-variant-numeric:tabular-nums}
.pswa{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:var(--r-sm);border:1px solid var(--line);color:var(--ok);background:var(--white)}
.pswa .waico{width:16px;height:16px}
.pshead{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:12px}
.pshead h2{font-family:'Poppins';font-size:17px;color:var(--ink)}
.pshead .pssub{margin:3px 0 0}
.pspill{font-size:11.5px;font-weight:700;border-radius:var(--r-pill);padding:3px 10px;background:var(--pastelRed);color:var(--redDark);white-space:nowrap}
.pspill.ok{background:var(--okBg);color:var(--ok)}
.psseg{display:inline-flex;border:1px solid var(--line);border-radius:var(--r-sm);overflow:hidden}
.psseg button{border:0;background:var(--white);color:var(--gray);font-size:12px;font-weight:600;padding:6px 11px}
.psseg button.on{background:var(--blueSolid);color:var(--onColor)}
.pstag{display:inline-block;font-size:10.5px;font-weight:600;border-radius:var(--r-pill);padding:1px 8px;margin:3px 4px 0 0;background:var(--surface);border:1px solid var(--line);color:var(--gray);white-space:nowrap}
.psetp{display:inline-block;font-size:11.5px;font-weight:600;border-radius:var(--r-pill);padding:3px 10px;white-space:nowrap;background:var(--surface);color:var(--gray)}
.psetp.novo{background:var(--pastelRed);color:var(--redDark)}
.psetp.fechado{background:var(--pastelBlue);color:var(--blue)}
.pstabs{display:flex;gap:2px;border-bottom:1px solid var(--line);margin-bottom:14px;overflow-x:auto}
.pstabs button{border:0;background:none;padding:9px 12px;font-size:13px;font-weight:600;color:var(--gray);border-bottom:2px solid transparent;white-space:nowrap}
.pstabs button.on{color:var(--red);border-bottom-color:var(--red)}
.pstabs button b{font-size:11px;background:var(--surface);border-radius:var(--r-pill);padding:1px 7px;margin-left:3px}
.pipe{display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.3fr) auto;gap:14px;align-items:center;padding:12px 0;border-bottom:1px solid var(--line)}
.pipe:last-child{border-bottom:0}
.pipe .pipq b{display:block;font-size:13px;color:var(--ink)}
.pipe .pipq span,.pipe .pipc span{display:block;font-size:11.5px;color:var(--gray);margin-top:2px}
.pipass{display:flex;gap:4px}
.pipass i{width:22px;height:8px;border-radius:var(--r-pill);background:var(--line)}
.pipass i.on{background:var(--blueSolid)}
.pipass.cheio i.on{background:var(--redDarkSolid)}
.pipdesc{display:inline-block;font-size:12.5px;font-weight:600;border-radius:var(--r-pill);padding:4px 11px;background:var(--surface);color:var(--gray)}
.pipdesc.on{background:var(--pastelRed);color:var(--redDark)}
.pipd ul{margin:6px 0 0 16px;font-size:11.5px;color:var(--gray);line-height:1.5}
@media(max-width:760px){
  .psf{max-width:none;flex-basis:calc(50% - 5px)}
  .psfilr{margin-left:0;width:100%;justify-content:flex-end}
  .psbxi{grid-template-columns:30px 1fr}
  .psbxa{grid-column:1/-1;justify-content:flex-start}
  .psrow{grid-template-columns:minmax(90px,120px) 1fr 30px}
  .pipe{grid-template-columns:1fr;gap:8px}
}
'''
troca('</style>\n</head>', CSS, 'antes')

# ------------------------------------------------------------------ JS
JS = r'''/* ================= Pesquisa de satisfação (08/12/2026) =================
   Telas sobre as RPCs pesq_crm_* do banco (token de sessão; a unidade vem da sessão no servidor,
   o front nunca manda). Permissão de verdade é do servidor (crm_exige); aqui só se esconde botão.
   Gestão › Pesquisa (pesquisa) · Operação › Telefones (pesquisa_tel) · Comercial › Indicações (indicacoes).
   Prefixos: ps* painel, pt* telefones, pi* indicações. Patch de origem: qa/patch-pesquisa.py. */
var PS={f:{rodada:'',publico:'',nivel:'',professor:''},d:null,obs:[],profs:[]};
var PSTELA={main:'Abertura',confirma:'Confirmação dos alunos',naoachou:'Número não achado',turma:'Escolha da turma',
  escola:'Parte 3 · escola e material',portal:'Parte 4 · portal e comunicação',nps:'Parte 5 · recomendação',cursos:'Parte 6 · novos cursos'};
var PSPERG={aulas:'Aulas',professor:'Professor',evolucao:'Evolução',fala_idioma:'Fala o idioma a aula toda',usa_fora:'Usa o idioma fora',
  estrutura:'Estrutura e limpeza',recepcao:'Recepção e secretaria',material:'Material didático',portal:'Portal do aluno',
  prof_online:'Professor online',comunicacao:'Comunicação'};
var PSPERGORD=['aulas','professor','evolucao','estrutura','recepcao','material','portal','prof_online','comunicacao'];
var PSCURSO=[['robotica','Programação e robótica'],['coreano','Coreano'],['soft_skills','Soft skills'],['nenhum','Nenhum']];
var PSPARA={mim:'Para mim',filho:'Meu filho',ambos:'Os dois'};
var PSTURNO={manha:'Manhã',tarde:'Tarde',noite:'Noite',sabado:'Sábado'};
var PSIDADES=['até 6','7 a 9','10 a 12','13 a 15','16+'];
var PSPUB={responsavel:'Responsável',aluno:'Aluno'};

function psTela(id){
  if(PSTELA[id])return PSTELA[id];
  var m=/^aula-(\d+)-([12])$/.exec(id||'');
  if(m)return 'Aluno '+m[1]+' · '+(m[2]==='1'?'aula e professor':'aprendizado');
  return id==='?'||!id?'Tela não registrada':String(id);
}
function psErro(e){
  var m=String(e&&e.message||e);
  if(m.indexOf('nao_encontrado')>-1)return 'Esse registro não está mais na lista. Atualize a tela.';
  if(m.indexOf('titulo_obrigatorio')>-1)return 'Preencha o título.';
  var k=mtErro(e);
  if(k==='indisponivel')return 'A pesquisa ainda não está disponível nesta unidade.';
  if(k==='sessao')return 'Sua sessão expirou para esta tela. Saia e entre de novo.';
  return mtMsgErro(k);
}
function psFalha(e){return '<div class="pswrap"><div class="mtban red"><div>'+esc(psErro(e))+'</div></div></div>';}
function psDig(v){var d=String(v==null?'':v).replace(/\D/g,'');if((d.length===12||d.length===13)&&d.slice(0,2)==='55')d=d.slice(2);return d;}
function psFone(v){
  var d=psDig(v);
  if(d.length===11)return '('+d.slice(0,2)+') '+d.charAt(2)+' '+d.slice(3,7)+'-'+d.slice(7);
  if(d.length===10)return '('+d.slice(0,2)+') '+d.slice(2,6)+'-'+d.slice(6);
  return d;
}
function psFoneMasc(v){
  var d=psDig(v);
  if(d.length<10)return d?'••••'+d.slice(-3):'';
  return '('+d.slice(0,2)+') '+(d.length===11?d.charAt(2)+' ':'')+'••••-•'+d.slice(-3);
}
function psWa(v){
  var l=waLink(v);
  return l?'<a class="pswa" href="'+esc(l)+'" target="_blank" rel="noopener" aria-label="WhatsApp" title="Abrir no WhatsApp">'+WAICO+'</a>':'';
}
function psDia(ts){if(!ts)return '';var d=new Date(ts);if(isNaN(d))return '';return ('0'+d.getDate()).slice(-2)+'/'+('0'+(d.getMonth()+1)).slice(-2);}
function psDec(v){return v==null||v===''||isNaN(+v)?'':(+v).toFixed(1).replace('.',',');}
function psPct(n,t){return t?Math.round((n||0)*100/t)+'%':'0%';}
function psCmp(a,b){return String(a).localeCompare(String(b),'pt-BR');}
function psUniq(a){var o=[];(a||[]).forEach(function(x){if(x&&o.indexOf(x)<0)o.push(x);});return o;}
function psChip(n){
  if(n==null||n==='')return '<span></span>';
  var c=+n<=6?'bad':(+n<=8?'mid':'good');
  return '<span class="psnt '+c+'" title="Nota de recomendação, de 0 a 10">'+esc(n)+'</span>';
}
/* Descartar e afins: o primeiro toque arma, o segundo executa. Nunca confirm() do navegador. */
function psDoisToques(btn,rot,fn){
  if(!btn.classList.contains('confirm')){
    btn.classList.add('confirm');btn.dataset.rot=btn.textContent;btn.textContent=rot;
    clearTimeout(btn._t);btn._t=setTimeout(function(){btn.classList.remove('confirm');btn.textContent=btn.dataset.rot;},4000);
    return;
  }
  clearTimeout(btn._t);fn();
}
function psBaixar(nome,head,rows){
  var a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['﻿'+head.join(';')+'\n'+rows.join('\n')],{type:'text/csv;charset=utf-8'}));
  a.download=nome;a.click();
}
function psCsvVal(v){
  if(v==null)return '""';
  if(Array.isArray(v))v=v.join(', ');
  else if(typeof v==='object')v=JSON.stringify(v);
  else if(v===true)v='sim';
  else if(v===false)v='não';
  v=String(v).replace(/\r?\n/g,' ');
  if(/^[=+\-@]/.test(v)&&isNaN(+v))v="'"+v;          /* texto livre nao vira formula na planilha */
  return '"'+v.replace(/"/g,'""')+'"';
}
function psSlug(t){return String(t||'rodada').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');}
function psLinhaClicavel(el,fn){
  el.onclick=function(e){if(e.target.closest('a,button'))return;fn();};
  el.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();fn();}};
}

/* ---------- badges do menu: descontos a aplicar e telefones pendentes ---------- */
var PSBADGE={ts:0};
function psNb(id,n){var b=$(id);if(!b)return;b.textContent=n||0;b.classList.toggle('on',!!n);}
function psBadgeInd(d){var n=0;((d&&d.indicantes)||[]).forEach(function(p){n+=(p.a_aplicar||[]).length;});psNb('nbIndicacoes',n);return n;}
function psBadgeTel(L){psNb('nbTelefones',(L||[]).filter(function(x){return !x.atualizado_em;}).length);}
async function psBadges(forca){
  if(!currentUser||!sessTok())return;
  if(!forca&&Date.now()-PSBADGE.ts<300000)return;
  PSBADGE.ts=Date.now();
  if(podeVer('indicacoes')){try{psBadgeInd(await mtRpc('pesq_crm_indicacoes'));}catch(e){}}
  if(podeVer('pesquisa_tel')){try{psBadgeTel(await mtRpc('pesq_crm_telefones',{p_pendentes:true}));}catch(e){}}
}

/* =============================== Gestão › Pesquisa =============================== */
async function openPesquisa(){
  $('stats').innerHTML='';
  if(!sessTok()){$('board').innerHTML=psFalha('sessao_invalida');return;}
  $('board').innerHTML='<div class="loading">Somando as respostas da pesquisa...</div>';
  await psCarregar();
}
async function psCarregar(){
  var f=PS.f,args={p_rodada:f.rodada||null,p_publico:f.publico||null,p_nivel:f.nivel||null,p_professor:f.professor||null};
  var r;
  try{
    r=await Promise.all([mtRpc('pesq_crm_painel',args),
      mtRpc('pesq_crm_observacoes',{p_rodada:f.rodada||null}).catch(function(){return [];})]);
  }catch(e){if(tab==='pesquisa')$('board').innerHTML=psFalha(e);return;}
  if(tab!=='pesquisa')return;
  PS.d=r[0]||{};PS.obs=r[1]||[];
  psRender();
}
function psAtualizar(){var w=document.querySelector('.pswrap');if(w)w.classList.add('psload');psCarregar();}

function psRender(){
  var d=PS.d||{};
  if(d.vazio||!d.rodada){
    $('board').innerHTML='<div class="pswrap"><div class="psvazio"><b>Nenhuma rodada de pesquisa nesta unidade.</b><br>'+
      'Quando a rodada for aberta e a primeira pessoa responder, o resultado aparece aqui.</div></div>';
    return;
  }
  $('board').innerHTML='<div class="pswrap">'+psFiltrosHTML(d)+psKpisHTML(d)+
    '<div class="rgrid">'+psBaixasHTML(d)+psPergHTML(d)+psProfsHTML(d)+psCursosHTML(d)+psComentHTML(d)+'</div></div>';
  psLigar();
}

function psFiltrosHTML(d){
  var f=PS.f,fl=d.filtros||{};
  function sel(id,rot,opts,v){
    return '<label class="psf"><span>'+rot+'</span><select id="'+id+'">'+opts.map(function(o){
      return '<option value="'+esc(o[0])+'"'+(String(v||'')===String(o[0])?' selected':'')+'>'+esc(o[1])+'</option>';}).join('')+'</select></label>';
  }
  var rods=(d.rodadas||[]).map(function(r){return [r.id,r.nome+(r.ativa?' · ativa':'')];});
  var nivs=psUniq(fl.niveis).sort(psCmp).map(function(n){return [n,n];});
  var profs=psUniq(fl.professores).sort(psCmp).map(function(n){return [n,n];});
  var rd=d.rodada||{};
  return '<div class="psfil">'+
    sel('psRod','Rodada',rods,f.rodada||rd.id)+
    sel('psPub','Público',[['','Todos'],['responsavel','Responsável'],['aluno','Aluno']],f.publico)+
    sel('psNiv','Curso',[['','Todos']].concat(nivs),f.nivel)+
    sel('psProf','Professor',[['','Todos']].concat(profs),f.professor)+
    '<div class="psfilr"><button type="button" class="dctl" id="psCsv">CSV</button>'+
    '<button type="button" class="dctl" id="psAtual" title="Atualizar" aria-label="Atualizar">&#8635;</button></div></div>'+
    '<p class="pssub">'+esc(rd.nome||'')+(rd.inicio?' · de '+brDate(rd.inicio)+' a '+brDate(rd.fim):'')+
    (rd.ativa?' · rodada aberta':' · rodada encerrada')+'. Visível para quem tem o módulo Pesquisa.</p>';
}

function psKpisHTML(d){
  var r=d.resumo||{},cn=r.com_nps||0;
  var nps=r.nps==null?'':String(r.nps);
  var tom=r.nps==null?'':(r.nps>=50?' ok':(r.nps<0?' bad':''));
  var h='<div class="rkpis">'+
    '<div class="rkpi lead'+tom+'"><b>'+(nps||'sem nota')+'</b><span>NPS</span><span class="kctx">'+
      (cn?psPct(r.promotores,cn)+' indicariam · '+psPct(r.neutros,cn)+' talvez · '+psPct(r.detratores,cn)+' nota 0 a 6'
         :'Ninguém deu nota de recomendação ainda.')+'</span></div>'+
    '<div class="rkpi"><b>'+(r.concluidas||0)+'</b><span>Respostas</span><span class="kctx">pessoas · '+(r.avaliacoes||0)+
      ' avaliações de turma'+(r.parciais?' · mais '+r.parciais+' parcia'+(r.parciais>1?'is':'l'):'')+'</span></div>';
  var tb=r.turmas_base||0,tc=r.turmas_com_resposta||0,falta=Math.max(0,tb-tc);
  h+='<div class="rkpi"><b>'+tc+' de '+tb+'</b><span>Turmas com resposta</span><span class="kctx">'+
    (tb?(falta?falta+' turma'+(falta>1?'s':'')+' presencia'+(falta>1?'is':'l')+' ainda sem nenhuma resposta':'Todas as turmas presenciais responderam.'):'Sem turmas presenciais na base.')+'</span></div>';
  var ab=(d.abandono||[])[0];
  h+='<div class="rkpi"><b class="pskt">'+(ab?esc(psTela(ab.tela)):'Ninguém')+'</b><span>Onde mais desistem</span><span class="kctx">'+
    (ab?ab.n+' das '+(r.parciais||0)+' parciais pararam nela':'Nenhuma resposta parada no meio.')+'</span></div>';
  return h+'</div>';
}

function psBaixasHTML(d){
  var L=d.notas_baixas||[],r=d.resumo||{},pode=podeEditar('pesquisa');
  var h='<div class="rcard wide"><h3>Notas baixas para retorno</h3>'+
    '<p class="pssub">Nota 0 a 6 com WhatsApp. Vira demanda só quando alguém aprova.</p>';
  if(!L.length)h+='<div class="rempty">Nenhuma nota baixa esperando retorno.</div>';
  else h+='<div class="psbx">'+L.map(function(b){
    var al=b.alunos||[];
    var quem=[b.nome||'Sem nome',PSPUB[b.publico]||'',psUniq(al.map(function(a){return a.turma;})).join(', '),
      psUniq(al.map(function(a){return a.professor;})).join(', ')].filter(Boolean).join(' · ');
    var tr=b.comentario?'"'+esc(String(b.comentario).length>220?String(b.comentario).slice(0,217)+'...':b.comentario)+'"'
      :'Sem comentário.'+psBaixasAlunos(al,true);
    return '<div class="psbxi">'+psChip(b.nps)+'<div class="psbxq"><b>'+esc(quem)+'</b><p>'+tr+'</p>'+
      '<span class="psped'+(b.pede_retorno?' on':'')+'">'+(b.pede_retorno?'Pediu retorno':'Não pediu retorno')+'</span></div>'+
      (pode?'<div class="psbxa"><button type="button" class="btn primary" data-psdem="'+esc(b.id)+'">Criar demanda</button>'+
        '<button type="button" class="btn danger" data-psdesc="'+esc(b.id)+'">Descartar</button></div>':'<div></div>')+'</div>';
  }).join('')+'</div>';
  if(r.detratores_anonimos)h+='<p class="psnota">Mais '+r.detratores_anonimos+' nota'+(r.detratores_anonimos>1?'s':'')+' baixa'+
    (r.detratores_anonimos>1?'s':'')+' anônima'+(r.detratores_anonimos>1?'s':'')+': aparece'+(r.detratores_anonimos>1?'m':'')+
    ' nas médias e nos comentários, sem retorno possível.</p>';
  return h+'</div>';
}
/* notas do aluno abaixo de 3 (aula e professor), em texto curto */
function psBaixasAlunos(al,curto){
  var p=[];
  (al||[]).forEach(function(a){
    var n=[];
    if(a.aulas!=null&&+a.aulas<3)n.push('aulas ('+a.aulas+')');
    if(a.professor_nota!=null&&+a.professor_nota<3)n.push('professor ('+a.professor_nota+')');
    if(n.length)p.push((a.nome&&!curto?a.nome+': ':'')+n.join(', '));
  });
  return p.length?' Notas abaixo de 3: '+esc(p.join('; '))+'.':'';
}

function psPergHTML(d){
  var P={};(d.perguntas||[]).forEach(function(p){P[p.id]=p;});
  var rows=PSPERGORD.filter(function(k){return P[k]&&P[k].tipo==='escala'&&P[k].media!=null;});
  var h='<div class="rcard"><h3>Nota por pergunta<small>média de 1 a 5</small></h3>';
  if(!rows.length)h+='<div class="rempty">Nenhuma nota ainda nesta seleção.</div>';
  h+=rows.map(function(k){
    var m=+P[k].media;
    return '<div class="psrow"><span class="psrl" title="'+esc(PSPERG[k])+' · '+P[k].n+' notas">'+esc(PSPERG[k])+'</span>'+
      '<span class="psrt"><i style="width:'+Math.max(2,Math.min(100,m/5*100)).toFixed(1)+'%"></i></span><b>'+psDec(m)+'</b></div>';
  }).join('');
  var ex=[];
  if(P.fala_idioma&&P.fala_idioma.media!=null)ex.push('Fala o idioma a aula toda: <b>'+Math.round(P.fala_idioma.media)+'%</b>');
  if(P.usa_fora&&P.usa_fora.media!=null)ex.push('Usa o idioma fora: <b>'+Math.round(P.usa_fora.media)+'%</b>');
  var nunca=d.prof_online_nunca||0,base=nunca+(P.prof_online?P.prof_online.n:0);
  if(base)ex.push('Nunca usou professor online: <b>'+psPct(nunca,base)+'</b>');
  if(ex.length)h+='<p class="psline">'+ex.join(' · ')+'</p>';
  return h+'</div>';
}

function psProfsHTML(d){
  PS.profs=d.professores||[];
  var pres=[],con=[];
  PS.profs.forEach(function(p,i){(p.formato==='conecta'?con:pres).push(i);});
  function tabela(idx){
    if(!idx.length)return '<div class="rempty">Nenhuma avaliação de professor nesta seleção.</div>';
    return '<div class="rtabw"><table class="rtab pstab"><tr class="hd"><th>Professor</th><th class="num">Turmas</th><th class="num">Resp.</th>'+
      '<th class="num">NPS</th><th class="num">Aula</th><th class="num">Prof.</th><th class="num">Idioma</th></tr>'+
      idx.map(function(i){
        var p=PS.profs[i];
        var a='<td data-l="Professor">'+esc(p.professor)+'</td><td class="num" data-l="Turmas">'+(p.turmas||0)+
          '</td><td class="num" data-l="Resp.">'+(p.n||0)+'</td>';
        if(p.oculto)return '<tr>'+a+'<td colspan="4" class="psocu" data-l="Notas">menos de 3 avaliações</td></tr>';
        return '<tr class="pslink" data-psprof="'+i+'" tabindex="0" title="Abrir turmas e comentários">'+a+
          '<td class="num" data-l="NPS">'+(p.nps==null?'':esc(p.nps))+'</td><td class="num" data-l="Aula">'+psDec(p.aulas)+
          '</td><td class="num" data-l="Prof.">'+psDec(p.professor_nota)+'</td><td class="num" data-l="Idioma">'+
          (p.fala_idioma_pct==null?'':esc(p.fala_idioma_pct)+'%')+'</td></tr>';
      }).join('')+'</table></div>';
  }
  return '<div class="rcard"><h3>Por professor</h3>'+tabela(pres)+
    (con.length?'<h4 class="psh4">CNA Conecta (online, separado)</h4>'+tabela(con):'')+
    '<p class="psnota">Clique no professor para abrir as turmas e os comentários dele. Com menos de 3 avaliações, as notas ficam ocultas para não identificar quem respondeu.</p></div>';
}
function psProfModal(i){
  var p=PS.profs[i];if(!p||p.oculto)return;
  var dt=p.detalhe_turmas||[],cm=p.comentarios||[];
  function k(rot,v){return '<div class="rkpi"><b>'+(v===''||v==null?'·':v)+'</b><span>'+rot+'</span></div>';}
  var b='<div class="rkpis">'+k('NPS',p.nps==null?'':esc(p.nps))+k('Aula',psDec(p.aulas))+k('Professor',psDec(p.professor_nota))+
    k('Evolução',psDec(p.evolucao))+k('Fala o idioma',p.fala_idioma_pct==null?'':esc(p.fala_idioma_pct)+'%')+'</div>';
  b+='<h4 class="psh4">Turmas</h4>';
  b+=dt.length?'<div class="rtabw"><table class="rtab"><tr class="hd"><th>Turma</th><th>Estágio</th><th class="num">Resp.</th><th class="num">Aula</th><th class="num">Prof.</th></tr>'+
    dt.map(function(t){return '<tr><td data-l="Turma">'+esc(t.turma)+'</td><td data-l="Estágio">'+esc(t.estagio||'')+'</td><td class="num" data-l="Resp.">'+
      (t.n||0)+'</td><td class="num" data-l="Aula">'+psDec(t.aulas)+'</td><td class="num" data-l="Prof.">'+psDec(t.professor_nota)+'</td></tr>';}).join('')+
    '</table></div>':'<div class="rempty">Nenhuma turma com 3 ou mais avaliações.</div>';
  if(dt.length<(p.turmas||0))b+='<p class="psnota">Turma com menos de 3 avaliações fica fora do detalhe.</p>';
  b+='<h4 class="psh4">Comentários ('+cm.length+')</h4>';
  b+=cm.length?'<div class="pscoms">'+cm.map(function(c){return '<div class="pscom">'+psChip(c.nps)+'<div class="pscomt">'+esc(c.texto)+'</div></div>';}).join('')+'</div>'
    :'<div class="rempty">Ninguém escreveu comentário nas respostas deste professor.</div>';
  uiModal(p.professor,(p.n||0)+' avaliações · '+(p.turmas||0)+' turma'+((p.turmas||0)===1?'':'s')+(p.formato==='conecta'?' · CNA Conecta':''),
    b,'<button type="button" class="btn" id="psPfOk">Fechar</button>');
  $('psPfOk').onclick=uiModalClose;
}

function psCursosHTML(d){
  var c=d.cursos||{},n=c.respostas||0,it=c.interesse||{};
  var h='<div class="rcard"><h3>Interesse em novos cursos</h3>';
  if(!n)return h+'<div class="rempty">Ninguém chegou à parte de novos cursos nesta seleção.</div></div>';
  h+='<p class="pssub">Quem marcou, sobre '+n+' resposta'+(n>1?'s':'')+' a essa parte</p>';
  h+=PSCURSO.map(function(x){
    var v=it[x[0]]||0;
    return '<div class="psrow"><span class="psrl">'+x[1]+'</span><span class="psrt"><i class="'+(x[0]==='nenhum'?'gray':'red')+
      '" style="width:'+(v?Math.max(2,v/n*100).toFixed(1):0)+'%"></i></span><b>'+v+'</b></div>';
  }).join('');
  var id=c.idades_robotica||{},mx=0;
  PSIDADES.forEach(function(f){mx=Math.max(mx,id[f]||0);});
  h+='<h4 class="psh4">Robótica · idade informada</h4>';
  h+=mx?PSIDADES.map(function(f){var v=id[f]||0;
      return '<div class="psrow"><span class="psrl">'+f+'</span><span class="psrt"><i style="width:'+(v?Math.max(2,v/mx*100).toFixed(1):0)+'%"></i></span><b>'+v+'</b></div>';}).join('')
    :'<div class="rempty">Ninguém informou idade para robótica ainda.</div>';
  function lista(o,rot){
    var tot=0,ks=Object.keys(o||{});ks.forEach(function(k){tot+=o[k]||0;});
    if(!tot)return '';
    return ks.sort(function(a,b){return (o[b]||0)-(o[a]||0);}).map(function(k){return esc(rot[k]||k)+' <b>'+psPct(o[k],tot)+'</b>';}).join(' · ');
  }
  var pq=lista(c.para_quem,PSPARA),tn=lista(c.turnos,PSTURNO);
  if(pq)h+='<h4 class="psh4">Para quem</h4><p class="psline">'+pq+'</p>';
  if(tn)h+='<h4 class="psh4">Turno preferido</h4><p class="psline">'+tn+'</p>';
  return h+'</div>';
}

function psComentHTML(d){
  var L=(d.comentarios||[]).map(function(c){return {parte:'Comentário final',texto:c.texto,nps:c.nps,publico:c.publico,anonimo:c.anonimo,em:c.em};})
    .concat(PS.obs||[]);
  L.sort(function(a,b){return (Date.parse(b.em)||0)-(Date.parse(a.em)||0);});
  var h='<div class="rcard wide"><h3>Comentários e observações'+(L.length?'<small>'+L.length+', mais recentes primeiro</small>':'')+'</h3>';
  if(!L.length)return h+'<div class="rempty">Ninguém escreveu comentário ou observação ainda.</div></div>';
  return h+'<div class="pscoms">'+L.map(function(c){
    var meta=[c.parte,PSPUB[c.publico]||'',c.turma||'',c.professor||'',c.anonimo?'anônimo':(c.nome||''),psDia(c.em)].filter(Boolean).join(' · ');
    return '<div class="pscom">'+psChip(c.nps)+'<div class="pscomt">'+esc(c.texto)+'<span class="pscomm">'+esc(meta)+'</span></div></div>';
  }).join('')+'</div><p class="psnota">Observações das telas não seguem os filtros de público, curso e professor.</p></div>';
}

function psLigar(){
  function ch(id,k){var el=$(id);if(el)el.onchange=function(){PS.f[k]=el.value;if(k==='rodada'){PS.f.nivel='';PS.f.professor='';}psAtualizar();};}
  ch('psRod','rodada');ch('psPub','publico');ch('psNiv','nivel');ch('psProf','professor');
  $('psCsv').onclick=psCsv;
  $('psAtual').onclick=psAtualizar;
  document.querySelectorAll('[data-psdem]').forEach(function(b){b.onclick=function(){psDemanda(b.dataset.psdem);};});
  document.querySelectorAll('[data-psdesc]').forEach(function(b){
    b.onclick=function(){psDoisToques(b,'Confirmar descarte',function(){psDescartar(b.dataset.psdesc,b);});};
  });
  document.querySelectorAll('[data-psprof]').forEach(function(tr){psLinhaClicavel(tr,function(){psProfModal(+tr.dataset.psprof);});});
}

async function psDescartar(id,btn){
  btn.disabled=true;btn.textContent='Descartando…';
  try{await mtRpc('pesq_crm_demanda_descartar',{p_resposta:id});}
  catch(e){btn.disabled=false;btn.classList.remove('confirm');btn.textContent='Descartar';toast(psErro(e));return;}
  PS.d.notas_baixas=(PS.d.notas_baixas||[]).filter(function(x){return x.id!==id;});
  toast('Nota descartada. Ela continua nas médias e nos comentários.');
  psRender();
}

async function psCsv(){
  var d=PS.d,bt=$('psCsv');
  if(!d||!d.rodada||bt.disabled)return;
  bt.disabled=true;bt.textContent='Gerando…';
  var L;
  try{L=await mtRpc('pesq_crm_export',{p_rodada:d.rodada.id})||[];}
  catch(e){bt.disabled=false;bt.textContent='CSV';toast(psErro(e));return;}
  bt.disabled=false;bt.textContent='CSV';
  if(!L.length){toast('Nenhuma resposta nesta rodada ainda.');return;}
  var base=['resposta','status','publico','anonimo','conferida','respondente','nps','ultima_tela','iniciada_em','concluida_em',
    'aluno','turma','nivel','estagio','professor','formato'];
  var kp=[],ka=[];
  L.forEach(function(r){
    Object.keys(r.pessoa||{}).forEach(function(k){if(kp.indexOf(k)<0)kp.push(k);});
    Object.keys(r.aluno_respostas||{}).forEach(function(k){if(ka.indexOf(k)<0)ka.push(k);});
  });
  kp.sort();ka.sort();
  var head=base.concat(kp.map(function(k){return 'pessoa.'+k;}),ka.map(function(k){return 'aluno.'+k;}));
  var rows=L.map(function(r){
    var p=r.pessoa||{},a=r.aluno_respostas||{};
    return base.map(function(k){return psCsvVal(r[k]);})
      .concat(kp.map(function(k){return psCsvVal(p[k]);}),ka.map(function(k){return psCsvVal(a[k]);})).join(';');
  });
  psBaixar('pesquisa-'+psSlug(d.rodada.nome)+'.csv',head,rows);
}

/* ---------- modal "Nova demanda da pesquisa" ---------- */
function psDemanda(id){
  var b=((PS.d&&PS.d.notas_baixas)||[]).find(function(x){return x.id===id;});
  if(!b){toast('Essa nota já saiu da lista.');return;}
  var al=b.alunos||[];
  var sub=['Nota '+b.nps,PSPUB[b.publico]||'',psUniq(al.map(function(a){return a.turma;})).join(', '),
    psUniq(al.map(function(a){return a.professor;})).join(', '),b.concluida_em?'respondeu em '+psDia(b.concluida_em):''].filter(Boolean).join(' · ');
  var nomes=psUniq((RESP&&RESP.length?RESP:USERS.map(function(u){return u.nome;})).slice());
  var prio=b.prioridade_sugerida||'media';
  var body='<div class="grid">'+
    '<div class="f full"><label>Título <b class="req">*</b></label><input id="psdTit" maxlength="120" value="'+esc('Retorno da pesquisa: '+(b.nome||'sem nome'))+'"></div>'+
    '<div class="f full"><label>O que a pessoa respondeu</label><div class="psresp">'+
      '<p class="psq">'+(b.comentario?'"'+esc(b.comentario)+'"':'Sem comentário.')+'</p>'+
      '<div>'+(psBaixasAlunos(al,false)||'Nenhuma nota abaixo de 3 nas aulas ou no professor.')+' '+
        (b.pede_retorno?'Pediu retorno pelo WhatsApp.':'Não pediu retorno.')+'</div></div></div>'+
    '<div class="f full" id="psdRespF"><label>Responsáveis <b class="req">*</b></label>'+
      uiPickHTML('psdResp',{itens:nomes,sel:nomes.indexOf(currentUser)>-1?[currentUser]:[],ph:'Digite o nome e tecle Enter',vazio:'Ninguém escolhido ainda.'})+'</div>'+
    '<div class="f"><label>Prazo</label><input type="date" id="psdPrazo" value="'+esc(b.prazo_sugerido||'')+'"></div>'+
    '<div class="f"><label>Prioridade</label><select id="psdPrio">'+ATAPRIO.map(function(p){
      return '<option value="'+p[0]+'"'+(p[0]===prio?' selected':'')+'>'+p[1]+'</option>';}).join('')+'</select></div>'+
    '<div class="f full"><label>Contato</label><div class="pscont">'+(b.contato_wa?'<span>'+esc(psFoneMasc(b.contato_wa))+'</span>'+psWa(b.contato_wa)
      :'<span class="psmuted">Sem WhatsApp informado.</span>')+'</div></div>'+
    '<div class="f full"><p class="psnota" style="margin-top:0">Prioridade e prazo sugeridos pela nota: 0 a 3 alta com prazo de 2 dias úteis, 4 a 6 média com 5. Tudo editável.</p></div>'+
  '</div>';
  uiModal('Nova demanda da pesquisa',sub,body,
    '<button type="button" class="btn" id="psdNao">Cancelar</button><button type="button" class="btn primary" id="psdOk">Criar demanda</button>');
  uiPickBind('psdResp');
  $('psdNao').onclick=uiModalClose;
  $('psdOk').onclick=function(){psDemandaCriar(b);};
  uiFoco('psdTit');
}
function psDemDesc(b){
  var al=b.alunos||[],rd=(PS.d&&PS.d.rodada)||{};
  var h='<p>Nota '+esc(b.nps)+' de 10 na pesquisa de satisfação'+(rd.nome?' ('+esc(rd.nome)+')':'')+
    (b.publico?', respondida por '+esc((PSPUB[b.publico]||'').toLowerCase()):'')+(b.nome?': '+esc(b.nome):'')+'.</p>';
  h+=b.comentario?'<p>Comentário: "'+esc(b.comentario)+'"</p>':'<p>Sem comentário.</p>';
  if(al.length)h+='<ul>'+al.map(function(a){
    return '<li>'+esc([a.nome,a.turma,a.professor].filter(Boolean).join(' · '))+': aulas '+(a.aulas==null?'sem nota':esc(a.aulas))+
      ', professor '+(a.professor_nota==null?'sem nota':esc(a.professor_nota))+'</li>';}).join('')+'</ul>';
  h+='<p>'+(b.pede_retorno?'Pediu retorno pelo WhatsApp':'Não pediu retorno')+(b.contato_wa?': '+esc(psFone(b.contato_wa)):'')+'.</p>';
  return h;
}
async function psDemandaCriar(b){
  var bt=$('psdOk');
  if(!bt||bt.disabled)return;
  var tit=$('psdTit').value.trim(),rs=uiPickVal('psdResp');
  $('psdTit').classList.toggle('need',!tit);
  $('psdRespF').classList.toggle('need',!rs.length);
  if(!tit){toast('Preencha o título.');return;}
  if(!rs.length){toast('Escolha pelo menos um responsável.');return;}
  bt.disabled=true;bt.textContent='Criando…';
  try{
    await mtRpc('pesq_crm_demanda_criar',{p_resposta:b.id,p_titulo:tit,p_descricao:psDemDesc(b),
      p_prioridade:$('psdPrio').value,p_prazo:$('psdPrazo').value||null,p_responsaveis:rs});
  }catch(e){bt.disabled=false;bt.textContent='Criar demanda';toast(psErro(e));return;}
  PS.d.notas_baixas=(PS.d.notas_baixas||[]).filter(function(x){return x.id!==b.id;});
  uiModalClose();
  toast('Demanda criada. Ela está em Operação › Demandas.');
  if(tab==='pesquisa')psRender();
  loadDemBadge();
}

/* =============================== Operação › Telefones =============================== */
var PT={pend:true,L:[]};
async function openTelefones(){
  $('stats').innerHTML='';
  if(!sessTok()){$('board').innerHTML=psFalha('sessao_invalida');return;}
  $('board').innerHTML='<div class="loading">Buscando os números para atualizar...</div>';
  try{PT.L=await mtRpc('pesq_crm_telefones',{p_pendentes:PT.pend})||[];}
  catch(e){if(tab==='telefones')$('board').innerHTML=psFalha(e);return;}
  if(tab!=='telefones')return;
  if(PT.pend)psBadgeTel(PT.L);
  ptRender();
}
function ptRender(){
  var pode=podeEditar('pesquisa_tel'),L=PT.L,n=L.filter(function(x){return !x.atualizado_em;}).length;
  var h='<div class="pswrap"><div class="pshead"><div><h2>Telefones para atualizar no CNA Box</h2>'+
    '<p class="pssub">Quem não foi achado pelo WhatsApp, achou pelo CPF e pediu para trocar o número.</p></div>'+
    '<div class="psfilr"><span class="pspill'+(n?'':' ok')+'">'+(n?n+' pendente'+(n>1?'s':''):'Nada pendente')+'</span>'+
    '<span class="psseg" role="group" aria-label="Mostrar"><button type="button" data-ptv="1"'+(PT.pend?' class="on"':'')+'>Pendentes</button>'+
    '<button type="button" data-ptv="0"'+(PT.pend?'':' class="on"')+'>Todos</button></span>'+
    '<button type="button" class="dctl" id="ptAtual" title="Atualizar" aria-label="Atualizar">&#8635;</button></div></div><div class="rcard">';
  if(!L.length)h+='<div class="rempty">'+(PT.pend?'Nenhum número esperando atualização. Quando alguém pedir troca de número na pesquisa, ele aparece aqui.'
    :'Ninguém pediu troca de número na pesquisa ainda.')+'</div>';
  else h+='<div class="rtabw"><table class="rtab"><tr class="hd"><th>Aluno · turma</th><th>Responsável</th><th>Número novo</th><th></th></tr>'+
    L.map(function(x){
      var feito=!!x.atualizado_em;
      var acao=feito?'<span class="psmuted">Atualizado em '+psDia(x.atualizado_em)+(x.atualizado_por?' por '+esc(x.atualizado_por):'')+'</span>'+
          (pode?' <button type="button" class="dctl" data-ptdes="'+esc(x.id)+'">Desfazer</button>':'')
        :(pode?'<button type="button" class="dbtn" data-ptok="'+esc(x.id)+'">Atualizado no Box</button>':'<span class="psmuted">Pendente</span>');
      return '<tr><td data-l="Aluno">'+esc(x.aluno||'')+'<span class="sub">'+esc([x.turma,x.pedido_em?'pedido em '+psDia(x.pedido_em):''].filter(Boolean).join(' · '))+'</span></td>'+
        '<td data-l="Responsável">'+esc(x.responsavel||'')+'</td>'+
        '<td data-l="Número novo"><span class="pscont">'+esc(psFone(x.wa_novo))+psWa(x.wa_novo)+'</span></td>'+
        '<td data-l="Box">'+acao+'</td></tr>';
    }).join('')+'</table></div>';
  h+='<p class="psnota">O CNA Box não tem integração: a secretaria troca o número lá e marca aqui. A troca também vale para o WhatsApp do lead no CRM.</p></div></div>';
  $('board').innerHTML=h;
  document.querySelectorAll('[data-ptv]').forEach(function(b){b.onclick=function(){PT.pend=b.dataset.ptv==='1';openTelefones();};});
  $('ptAtual').onclick=openTelefones;
  document.querySelectorAll('[data-ptok]').forEach(function(b){b.onclick=function(){ptMarcar(b.dataset.ptok,true,b);};});
  document.querySelectorAll('[data-ptdes]').forEach(function(b){b.onclick=function(){ptMarcar(b.dataset.ptdes,false,b);};});
}
async function ptMarcar(id,feito,btn){
  if(btn.disabled)return;
  var rot=btn.textContent;
  btn.disabled=true;btn.textContent='Salvando…';
  try{await mtRpc('pesq_crm_telefone_feito',{p_id:id,p_feito:feito});}
  catch(e){btn.disabled=false;btn.textContent=rot;toast(psErro(e));return;}
  toast(feito?'Marcado como atualizado no Box.':'Voltou para pendente.');
  PSBADGE.ts=0;
  openTelefones();
}

/* =============================== Comercial › Indicações =============================== */
var PI={aba:'indicados',d:null};
async function openIndicacoes(){
  $('stats').innerHTML='';
  if(!sessTok()){$('board').innerHTML=psFalha('sessao_invalida');return;}
  $('board').innerHTML='<div class="loading">Juntando as indicações...</div>';
  try{PI.d=await mtRpc('pesq_crm_indicacoes')||{};}
  catch(e){if(tab==='indicacoes')$('board').innerHTML=psFalha(e);return;}
  if(tab!=='indicacoes')return;
  psBadgeInd(PI.d);
  piRender();
}
function piEtapa(e){
  var st=(CFG.leads&&CFG.leads.stages)||[],s=st.find(function(x){return x.id===e;});
  return s?s.n:(e||'');
}
function piRender(){
  var d=PI.d||{},I=d.indicados||[],P=d.indicantes||[],nApl=0;
  P.forEach(function(p){nApl+=(p.a_aplicar||[]).length;});
  var emAt=I.filter(function(x){return x.lead_id&&x.etapa&&['novo','fechado','perdido'].indexOf(x.etapa)<0;}).length;
  var mat=I.filter(function(x){return x.matricula_validada_em;}).length;
  function k(rot,v,ctx,cls){return '<div class="rkpi'+(cls||'')+'"><b>'+v+'</b><span>'+rot+'</span><span class="kctx">'+ctx+'</span></div>';}
  var h='<div class="pswrap"><div class="rkpis">'+
    k('Indicados',I.length,'vindos de '+P.length+' pessoa'+(P.length===1?'':'s'))+
    k('Em atendimento',emAt,'com ficha andando no funil')+
    k('Matriculados',mat,'validados no CNA Race',mat?' ok':'')+
    k('Descontos a aplicar',nApl,'na próxima parcela',nApl?' bad':'')+'</div>'+
    '<div class="pshead" style="margin-bottom:0"><div class="pstabs" role="tablist">'+
      '<button type="button" role="tab" data-pia="indicados"'+(PI.aba==='indicados'?' class="on"':'')+'>Indicados <b>'+I.length+'</b></button>'+
      '<button type="button" role="tab" data-pia="descontos"'+(PI.aba==='descontos'?' class="on"':'')+'>Quem indicou e descontos'+(nApl?' <b>'+nApl+'</b>':'')+'</button></div>'+
    '<div class="psfilr"><button type="button" class="dctl" id="piCsv">CSV</button>'+
    '<button type="button" class="dctl" id="piAtual" title="Atualizar" aria-label="Atualizar">&#8635;</button></div></div>';
  h+=PI.aba==='descontos'?piDescontosHTML(P):piIndicadosHTML(I);
  $('board').innerHTML=h+'</div>';
  document.querySelectorAll('[data-pia]').forEach(function(b){b.onclick=function(){PI.aba=b.dataset.pia;piRender();};});
  $('piAtual').onclick=openIndicacoes;
  $('piCsv').onclick=piCsv;
  document.querySelectorAll('[data-pilead]').forEach(function(tr){psLinhaClicavel(tr,function(){goToAlert('leads',tr.dataset.pilead);});});
  document.querySelectorAll('[data-piap]').forEach(function(b){b.onclick=function(){piAplicar(+b.dataset.piap,b);};});
}
function piIndicadosHTML(I){
  var h='<div class="rcard">';
  if(!I.length)return h+'<div class="rempty">Ninguém foi indicado ainda. As indicações chegam pelo fim da pesquisa, de quem deu nota 8 ou mais.</div></div>';
  var abre=podeVer('leads');
  h+='<div class="rtabw"><table class="rtab pstab"><tr class="hd"><th>Indicado</th><th>Indicado por</th><th>Etapa no funil</th><th>Consultor</th><th>Desde</th></tr>'+
    I.map(function(x){
      var tags=(x.lead_preexistente?'<span class="pstag" title="Não gera desconto">já era lead</span>':'')+
        (x.duplicada?'<span class="pstag" title="Vale a primeira indicação; esta não gera desconto">indicação repetida</span>':'');
      var et=x.lead_id?(x.matricula_validada_em?'fechado':x.etapa):'';
      var lk=abre&&x.lead_id;
      return '<tr'+(lk?' class="pslink" tabindex="0" data-pilead="'+esc(x.lead_id)+'" title="Abrir a ficha do lead"':'')+'>'+
        '<td data-l="Indicado">'+esc(x.nome||'')+(tags?'<br>'+tags:'')+'</td>'+
        '<td data-l="Indicado por">'+esc(x.indicante||'')+'</td>'+
        '<td data-l="Etapa"><span class="psetp '+esc(et||'')+'">'+(x.lead_id?esc(x.matricula_validada_em?'Matriculado':piEtapa(x.etapa)):'Sem ficha')+'</span></td>'+
        '<td data-l="Consultor">'+esc(x.consultor||'')+'</td>'+
        '<td data-l="Desde">'+psDia(x.criado_em)+'</td></tr>';
    }).join('')+'</table></div>';
  return h+'<p class="psnota">'+(abre?'Clique no indicado para abrir a ficha do lead. ':'')+'Indicado que já era lead mantém a ficha e ganha o vínculo com quem indicou; se dois indicarem a mesma pessoa, vale a primeira indicação. Nenhum dos dois casos gera desconto.</p></div>';
}
function piDescontosHTML(P){
  var pode=podeEditar('indicacoes');
  var h='<div class="rcard"><p class="pssub" style="margin-top:0">10% por matrícula; a 5ª vale 100% no lugar dos 10%. Tudo na próxima parcela.</p>';
  if(!P.length)return h+'<div class="rempty">Ninguém indicou ainda.</div></div>';
  PI.ord=P.map(function(p,i){return i;}).sort(function(a,b){
    var x=(P[b].a_aplicar||[]).length-(P[a].a_aplicar||[]).length;return x||psCmp(P[a].nome,P[b].nome);});
  h+=PI.ord.map(function(i){
    var p=P[i],apl=p.a_aplicar||[],mt=p.matriculas||0,nc=p.no_ciclo||0,cheio=mt>0&&nc===0,n=cheio?5:nc;
    var pass='';for(var j=1;j<=5;j++)pass+='<i'+(j<=n?' class="on"':'')+'></i>';
    var ciclo=n+' de 5 matrículas'+(mt>=5?' · '+Math.floor(mt/5)+' ciclo'+(mt>=10?'s':'')+' completo'+(mt>=10?'s':''):'');
    var desc=(p.percentual_proxima||0)>0?p.percentual_proxima+'% na próxima parcela':'Nada a aplicar';
    return '<div class="pipe"><div class="pipq"><b>'+esc(p.nome||'Sem nome')+'</b><span>'+(p.indicacoes||0)+' indicado'+((p.indicacoes||0)===1?'':'s')+
        ' · '+mt+' matrícula'+(mt===1?'':'s')+'</span></div>'+
      '<div class="pipc"><div class="pipass'+(cheio?' cheio':'')+'" role="img" aria-label="'+esc(ciclo)+'">'+pass+'</div><span>'+esc(ciclo)+'</span></div>'+
      '<div class="pipd"><span class="pipdesc'+(apl.length?' on':'')+'">'+esc(desc)+'</span>'+
        (apl.length?'<ul>'+apl.map(function(a){return '<li>'+esc(a.percentual)+'% pela matrícula de '+esc(a.lead||'indicado')+
          ' ('+esc(a.n_no_ciclo)+'ª do ciclo, '+psDia(a.criado_em)+')</li>';}).join('')+'</ul>':'')+'</div>'+
      (pode&&apl.length?'<button type="button" class="dbtn" data-piap="'+i+'">Aplicado no Box</button>':'<span></span>')+'</div>';
  }).join('');
  return h+'<p class="psnota">A matrícula conta quando é validada no CNA Race. O CNA Box não tem integração: a secretaria aplica o desconto lá e marca aqui.</p></div>';
}
async function piAplicar(i,btn){
  var p=((PI.d&&PI.d.indicantes)||[])[i];
  if(!p||btn.disabled)return;
  var ids=(p.a_aplicar||[]).map(function(a){return a.id;});
  if(!ids.length)return;
  btn.disabled=true;btn.textContent='Salvando…';
  var n;
  try{n=await mtRpc('pesq_crm_desconto_aplicado',{p_ids:ids});}
  catch(e){btn.disabled=false;btn.textContent='Aplicado no Box';toast(psErro(e));return;}
  toast((n||0)===1?'1 desconto marcado como aplicado.':(n||0)+' descontos marcados como aplicados.');
  openIndicacoes();
}
function piCsv(){
  var I=(PI.d&&PI.d.indicados)||[];
  if(!I.length){toast('Nenhuma indicação para exportar.');return;}
  var head=['Indicado','WhatsApp','Indicado por','Etapa no funil','Consultor','Desde','Matrícula validada em','Já era lead','Indicação repetida'];
  var rows=I.map(function(x){
    return [x.nome,psFone(x.whatsapp),x.indicante,x.lead_id?piEtapa(x.etapa):'Sem ficha',x.consultor,psDia(x.criado_em),
      x.matricula_validada_em?new Date(x.matricula_validada_em).toLocaleDateString('pt-BR'):'',!!x.lead_preexistente,!!x.duplicada].map(psCsvVal).join(';');
  });
  psBaixar('indicacoes-'+hojeISO()+'.csv',head,rows);
}

'''
troca('/* ================= CNA Race (02/12/2026) =================', JS, 'antes')

open(ARQ, 'w', encoding='utf-8').write(s)
print('ok: pesquisa, telefones e indicacoes')
