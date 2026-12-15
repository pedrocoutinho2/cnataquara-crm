# Versão do sistema no rodapé do menu + janela de Novidades (15/12/2026, rede)
import sys
p='index.html'; s=open(p,encoding='utf-8').read()
def rep(a,b):
    global s
    assert s.count(a)==1,('ancora',s.count(a),a[:80])
    s=s.replace(a,b)

# 1) CSS dentro do <style> principal (antes do 1o </style> do body)
rep(""".sfoot .unidSw{order:5;flex:1 1 100%;max-width:none;width:100%}""",
""".sfoot .unidSw{order:5;flex:1 1 100%;max-width:none;width:100%}
/* versao do sistema (15/12/2026) */
.sfoot .sver{order:6;flex:1 1 100%;background:none;border:0;padding:2px 0 0;text-align:left;font-size:10.5px;color:var(--gray);cursor:pointer;font-family:inherit}
.sfoot .sver:hover{color:var(--blue);text-decoration:underline}
body.sideMin .sfoot .sver{text-align:center;font-size:9.5px}
body.sideMin .sfoot .sver .svl{display:none}
#novov .novv{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin-bottom:10px}
#novov .novv.atual{border-color:var(--blue);background:var(--surface)}
#novov .novv h3{font-family:'Poppins';font-size:14px;color:var(--blue);margin:0 0 2px}
#novov .novv .novd{font-size:11.5px;color:var(--gray);margin-bottom:8px}
#novov .novv ul{margin:0;padding-left:18px}
#novov .novv li{font-size:13px;color:var(--ink);margin:4px 0;line-height:1.45}
#novov .novant{font-size:11px;font-weight:600;color:var(--gray);text-transform:uppercase;letter-spacing:.4px;margin:16px 0 8px}""")

# 2) HTML: texto da versao no rodape do menu
rep("""    <button class="btn" id="slogout" type="button">Sair</button>
  </div>
</aside>""",
"""    <button class="btn" id="slogout" type="button">Sair</button>
    <button class="sver" id="sver" type="button" title="Ver novidades do sistema"></button>
  </div>
</aside>""")

# 3) HTML: modal de novidades (shell .ov + .modal)
rep("""<div class="ov" id="duetov">""",
"""<div class="ov" id="novov">
  <div class="modal" style="max-width:560px">
    <div class="mhead">
      <h2>Novidades do CRM</h2>
      <div class="msub" id="novsub"></div>
      <button class="mx" id="novx" aria-label="Fechar">&#10005;</button>
    </div>
    <div class="mbody" id="novbody"></div>
    <div class="mfoot"><div class="spacer"></div><button class="btn primary" id="novok">Entendi</button></div>
  </div>
</div>

<div class="ov" id="duetov">""")

# 4) JS: lista de versoes + abrir/fechar
rep("""function entrar(){
  somUnlock();pedeNotif();""",
"""/* ===== Versao e Novidades (15/12/2026, rede) =====
   CRM_VERSOES[0] e a versao atual (formato AAAA.MM.DD, sufixo .2 se sair
   mais de uma no mesmo dia). Mudanca SIGNIFICATIVA: adicionar uma entrada no
   TOPO com aviso:true, e a janela abre sozinha uma vez por navegador
   (localStorage 'crm_novidades_vista'). Ajuste pequeno: aviso:false, so
   aparece no historico. Texto para a equipe, sem termo tecnico. */
var CRM_VERSOES=[
  {v:'2026.12.15',data:'15/12/2026',aviso:true,itens:[
    'Conversas: as ações de cada mensagem (responder, encaminhar, editar e apagar) ficam ao lado do balão, sem precisar abrir menu.',
    'Conversas: dá para encaminhar uma mensagem para outra conversa.',
    'Pesquisa de satisfação: o painel mostra em que parte as pessoas desistem de responder e marca os comentários que vieram sem nota.',
    'Clientes B2C: a lista carrega em partes, então nenhum lead fica de fora mesmo com a base grande.',
    'Demandas ganhou contador no menu.',
    'Saiu a tela Operação › Telefones do Box.',
    'A versão do sistema aparece no rodapé do menu. Clique nela para rever as novidades quando quiser.'
  ]},
  {v:'2026.12.09',data:'09/12/2026',aviso:false,itens:[
    'Mural de avisos: comunicados e promoções podem ser publicados para a rede toda, com ajuste por unidade (só admin).',
    'Parcerias: contatos com aniversário, alerta de brinde, contrato e portal de benefícios.'
  ]},
  {v:'2026.12.04',data:'04/12/2026',aviso:false,itens:[
    'Tema escuro, com botão para alternar no cabeçalho.',
    'Formatação de texto (negrito, itálico, listas) em todas as caixas de texto.'
  ]}
];
var CRM_VERSAO=CRM_VERSOES[0].v;
var NOVPEND=false;
function novidadesHTML(){
  return CRM_VERSOES.map(function(x,i){
    return (i===1?'<div class="novant">Versões anteriores</div>':'')+
      '<div class="novv'+(i===0?' atual':'')+'"><h3>Versão '+esc(x.v)+'</h3><div class="novd">'+esc(x.data)+'</div>'+
      '<ul>'+x.itens.map(function(t){return '<li>'+esc(t)+'</li>';}).join('')+'</ul></div>';
  }).join('');
}
function abrirNovidades(){
  $('novsub').textContent='Você está na versão '+CRM_VERSAO+'.';
  $('novbody').innerHTML=novidadesHTML();
  $('novov').classList.add('open');lockScroll();
}
function fecharNovidades(){
  $('novov').classList.remove('open');
  try{localStorage.setItem('crm_novidades_vista',CRM_VERSAO);}catch(e){}
  if(!$('ov').classList.contains('open')&&!$('aov').classList.contains('open'))unlockScroll();
}
/* ultima versao com aviso que este navegador ainda nao viu */
function novidadeNova(){
  var vista=null;try{vista=localStorage.getItem('crm_novidades_vista');}catch(e){}
  for(var i=0;i<CRM_VERSOES.length;i++){
    if(CRM_VERSOES[i].v===vista)return false;
    if(CRM_VERSOES[i].aviso)return true;
  }
  return false;
}
function novidadesAuto(){
  if(!novidadeNova())return;
  if($('aov').classList.contains('open')||$('ov').classList.contains('open')){NOVPEND=true;return;}
  abrirNovidades();
}
$('sver').innerHTML='<span class="svl">Versão </span>'+esc(CRM_VERSAO);
$('sver').onclick=function(){closeDrawer();abrirNovidades();};
$('novx').onclick=fecharNovidades;
$('novok').onclick=fecharNovidades;

function entrar(){
  somUnlock();pedeNotif();""")

# 5) abre sozinha depois dos alertas do login
rep("""  loadAlerts().then(function(){
    if(tab==='inicio')renderInicio();
  });""",
"""  loadAlerts().then(function(){
    if(tab==='inicio')renderInicio();
    setTimeout(novidadesAuto,500);
  });""")
rep("""function closeAlerts(){
  $('aov').classList.remove('open');""",
"""function closeAlerts(){
  $('aov').classList.remove('open');
  if(NOVPEND){NOVPEND=false;setTimeout(abrirNovidades,250);}""")

open(p,'w',encoding='utf-8').write(s); print('ok')
