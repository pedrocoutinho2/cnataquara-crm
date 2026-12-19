# WhatsApp da secretaria + grupos de turma (front). 19/12/2026. Rede (sem if por unidade).
# Spec: 10-cna/sistemas/whatsapp-secretaria-grupos.md. Backend no ar desde 18/12/2026:
#   crm_wa_grupos_listar, crm_wa_grupo_mensagens, crm_wa_transferir_comercial, wa-grupo-enviar.
# 1) módulo wa_grupos no front (reserva enquanto crm_modulos não tiver a linha)
# 2) aba Grupos na tela de Conversas (só com wa_grupos >= ver e grupo/conta com grupos na unidade)
# 3) conversa de conta com cria_lead = false: sem "Criar lead" e sem sugestão de etapa;
#    botão "Transferir para o comercial" (modal) -> crm_wa_transferir_comercial
import sys
P = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(P, encoding='utf-8').read()


def rep(old, new, n=1):
    global s
    assert s.count(old) == n, (s.count(old), old[:90])
    s = s.replace(old, new)


# ---------------------------------------------------------------- CSS
rep(".wacomp .btn{border-radius:20px;height:42px}\n",
    ".wacomp .btn{border-radius:20px;height:42px}\n"
    "/* grupos do WhatsApp (19/12/2026): troca Conversas | Grupos no topo da lista */\n"
    ".wavistas{display:flex;gap:4px;padding:10px 12px 0;flex:none}\n"
    ".wavistas button{flex:1;border:1px solid var(--line);background:var(--white);border-radius:var(--r-pill);padding:6px 10px;font:600 12.5px var(--body,inherit);color:var(--gray);cursor:pointer}\n"
    ".wavistas button.on{background:var(--solid);border-color:var(--solid);color:var(--onColor)}\n"
    ".wavistas button i{font-style:normal;font-weight:700;margin-left:5px;background:var(--redSolid);color:var(--onColor);border-radius:var(--r-pill);padding:0 6px;font-size:11px}\n"
    ".grmd{display:inline-flex;gap:6px;align-items:center;max-width:100%;padding:6px 10px;margin-top:2px;border:1px solid var(--line);border-radius:var(--r-sm);background:var(--surface);font-size:12.5px;color:var(--gray);white-space:normal;cursor:help}\n"
    ".grmais{align-self:center;margin:4px 0 8px}\n"
    ".grsemnome{display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:var(--gray);cursor:pointer}\n"
    ".grsemnome input{accent-color:var(--warnSolid)}\n")

# ---------------------------------------------------------------- módulo wa_grupos
rep("var MODULOS=[];\n",
    "var MODULOS=[];\n"
    "/* módulo que o banco já confere (crm_papel_permissoes, crm_exige) e ainda pode não ter linha em\n"
    "   crm_modulos: entra na lista do front para o editor de permissões da Equipe. 19/12/2026 */\n"
    "var MODULOS_FRONT=[{modulo:'wa_grupos',nome:'Grupos do WhatsApp',grupo:'Atendimento',ordem:51}];\n")
rep("    MODULOS=m||[];\n",
    "    MODULOS=m||[];\n"
    "    MODULOS_FRONT.forEach(function(f){if(!MODULOS.some(function(x){return x.modulo===f.modulo;}))MODULOS.push(f);});\n"
    "    MODULOS.sort(function(a,b){return (Number(a.ordem)||0)-(Number(b.ordem)||0);});\n")

# ---------------------------------------------------------------- estado e polling
rep("WA.notas=[];WA.modo='msg';WA.pessoas=null;WA.mencoes=[];WA.mentAberto=false;\n",
    "WA.notas=[];WA.modo='msg';WA.pessoas=null;WA.mencoes=[];WA.mentAberto=false;WA.vista='conversas';\n")
rep("""    if(WA.emoAberto||WA.respAberto||WA.mentAberto||WA.gravando||(typeof GMODAL==='object'&&GMODAL.aberto))return;
    waCarregar();""",
    """    if(WA.emoAberto||WA.respAberto||WA.mentAberto||WA.gravando||(typeof GMODAL==='object'&&GMODAL.aberto))return;
    if(WA.vista==='grupos'){grCarregar();return;}
    waCarregar();""")
rep("""  if(!waVeTudo())WA.agente='';
  await waRespCarregar();""",
    """  if(!waVeTudo())WA.agente='';
  await grListar();
  await waRespCarregar();""")
rep("""  await waMencoes();
  waBadge();
  await waFila();""",
    """  await waMencoes();
  await grListar();
  waBadge();
  await waFila();""")
rep("  setNavBadge(n+WA.transfMim+WA.mencoes.length);\n",
    "  setNavBadge(n+WA.transfMim+WA.mencoes.length+grNaoLidas());\n")

# ---------------------------------------------------------------- lista: troca Conversas | Grupos
rep("""  let h='<div class="wacol lista">';
  h+='<div class="walhead"><div class="wat">'+esc(titulo)+'</div>'""",
    """  let h='<div class="wacol lista">'+waVistasHTML();
  h+='<div class="walhead"><div class="wat">'+esc(titulo)+'</div>'""")
rep("""function renderConversas(){
  const lista=waFiltradas();""",
    """function renderConversas(){
  if(WA.vista==='grupos'){if(grTem()){grRender();return;}WA.vista='conversas';}
  const lista=waFiltradas();""")
rep("""function waLigar(){
  const trb=$('watrbar');""",
    """function waLigar(){
  waLigarVistas();
  const trb=$('watrbar');""")

# ---------------------------------------------------------------- conta fora do funil
rep("""  const n=waNome(sel),j=waJanela(sel);
  const meu=WA.eu&&sel.atendente_id===WA.eu.usuario_id;""",
    """  const n=waNome(sel),j=waJanela(sel);
  const foraFunil=waForaFunil(sel);
  const meu=WA.eu&&sel.atendente_id===WA.eu.usuario_id;""")
rep("""    +(sel.lead_id?'<button class="walead" id="wafichabtn">Abrir ficha</button>':'<button class="walead pri" id="wanovolead">Criar lead</button>')""",
    """    +(foraFunil&&waPodeEditar()?'<button class="walead pri" id="watcom" title="Cria ou usa o lead e passa o contato para um consultor no número principal">Transferir para o comercial</button>':'')
    +(sel.lead_id?'<button class="walead" id="wafichabtn">Abrir ficha</button>':(foraFunil?'':'<button class="walead pri" id="wanovolead">Criar lead</button>'))""")
rep("""  }else{
    h+='<div class="wadl">Lead</div><div class="wadv mut">Este contato ainda não é lead.</div>'
      +'<button class="btn primary" id="wanovolead2" style="width:100%">Criar lead com este contato</button>';
  }""",
    """  }else if(waForaFunil(sel)){
    h+='<div class="wadl">Lead</div><div class="wadv mut">Este número não alimenta o funil. Para o comercial atender, use Transferir para o comercial.</div>'
      +(waPodeEditar()?'<button class="btn primary" id="watcom2" style="width:100%">Transferir para o comercial</button>':'');
  }else{
    h+='<div class="wadl">Lead</div><div class="wadv mut">Este contato ainda não é lead.</div>'
      +'<button class="btn primary" id="wanovolead2" style="width:100%">Criar lead com este contato</button>';
  }""")
rep("""  ['wanovolead','wanovolead2'].forEach(function(id){const b=$(id);if(b)b.onclick=waCriarLead;});""",
    """  ['wanovolead','wanovolead2'].forEach(function(id){const b=$(id);if(b)b.onclick=waCriarLead;});
  ['watcom','watcom2'].forEach(function(id){const b=$(id);if(b)b.onclick=waTransfComercial;});""")
# sugestão de etapa some na conversa fora do funil (banner e selo da lista)
rep("function waSugPend(c){return !!(c&&c.lead&&c.sugestao_status==='pendente'",
    "function waSugPend(c){return !!(c&&c.lead&&!waForaFunil(c)&&c.sugestao_status==='pendente'")

# ---------------------------------------------------------------- barra de marcação no compositor do grupo
rep("var MKIDS={watxt:1,wantxt:1,",
    "var MKIDS={watxt:1,wantxt:1,grtxt:1,")
rep("var modo=col&&(ta.id==='watxt'||ta.id==='wantxt')?col.querySelector('.wamodo'):null;",
    "var modo=col&&(ta.id==='watxt'||ta.id==='wantxt'||ta.id==='grtxt')?col.querySelector('.wamodo'):null;")

# ---------------------------------------------------------------- bloco novo
BLOCO = r'''/* ================= Número fora do funil e grupos do WhatsApp (19/12/2026, rede) =================
   Spec 10-cna/sistemas/whatsapp-secretaria-grupos.md. Nada aqui olha nome de unidade: vale onde o banco
   tiver conta com cria_lead = false ou com grupos ligados.
   - Conta com cria_lead = false (ex.: secretaria): conversa não vira lead nem recebe sugestão de etapa.
     "Transferir para o comercial" chama crm_wa_transferir_comercial: o banco cria (ou usa) o lead, escolhe
     o consultor (dono do lead ou rodízio), abre a conversa no número principal, grava nota interna aqui e
     avisa o consultor.
   - Grupos: módulo wa_grupos (padrão só secretaria; exceção por pessoa). Grupo não é conversa: sem lead,
     etapa, Dani, rodízio, transferência nem sugestão. Leitura por RPC com token, envio pelo wa-grupo-enviar.
     Sem realtime (tabelas sem acesso para anon): polling de 10 s com a aba visível (waStartPoll). */
function waConta(c){return c?(WA.contas.find(function(x){return x.id===c.conta_id;})||null):null;}
function waForaFunil(c){const ct=waConta(c);return !!(ct&&ct.cria_lead===false);}
const WATCERRO={
  conversa_nao_encontrada:'Conversa não encontrada nesta unidade.',
  conta_do_funil:'Este número já é do comercial. Use Transferir para.',
  sem_numero_principal:'A unidade não tem número principal ativo para o comercial chamar o contato.'
};
function waTransfComercial(){
  const sel=WA.conversas.find(function(x){return x.id===WA.sel;});
  if(!sel)return;
  const nome=String(sel.nome_contato||sel.nome_perfil||'').trim();
  uiModal('Transferir para o comercial',waNome(sel)+' · '+waFmtNum(sel.numero_e164||sel.wa_id),
    '<div class="grid">'
    +'<div class="f full"><label for="wtcnome">Nome (opcional)</label><input id="wtcnome" maxlength="120" value="'+esc(nome)+'" placeholder="Como o lead vai aparecer no funil"></div>'
    +'<div class="f full"><label for="wtcnota">Observação para o consultor (opcional)</label><textarea id="wtcnota" class="nort" rows="4" maxlength="1000" placeholder="O que a pessoa procura, curso, melhor horário..."></textarea></div>'
    +'</div>'
    +'<div class="wanota" style="margin-top:10px">O lead é criado, ou o que já existe é usado. O consultor recebe a conversa no número principal da unidade e um aviso. Esta conversa ganha uma nota interna com a transferência.</div>',
    '<button class="btn" id="wtcx">Cancelar</button><button class="btn primary" id="wtcok">Transferir</button>');
  uiFoco('wtcnome');
  $('wtcx').onclick=uiModalClose;
  $('wtcok').onclick=async function(){
    const b=$('wtcok');
    b.disabled=true;b.textContent='Transferindo...';
    const volta=function(){b.disabled=false;b.textContent='Transferir';};
    try{
      const r=await waRpc('crm_wa_transferir_comercial',{p_conversa:sel.id,
        p_nome:$('wtcnome').value.trim()||null,p_nota:$('wtcnota').value.trim()||null});
      if(!r||r.ok===false){toast(WATCERRO[r&&r.erro]||'Não foi possível transferir.');volta();return;}
      uiModalClose();
      toast(r.consultor_nome?'Transferido para '+r.consultor_nome+'.'
        :'Transferido para o comercial. Ninguém estava no rodízio agora: a conversa ficou sem consultor.');
      if(WA.sel===sel.id)await waMsgs(sel.id);
      await waCarregar(true);
    }catch(e){toast(waErro(e,'Não foi possível transferir: '+(e.message||e)));volta();}
  };
}

/* ---- grupos ---- */
const GR={lista:[],ok:false,sel:null,msgs:[],local:[],mais:false,carregando:false,carregandoAnt:false,
  enviando:false,semNome:false,busca:'',html:'',trocou:false,fim:false,ant:false};
function grPode(){return podeVer('wa_grupos');}
function grPodeEnviar(){return podeEditar('wa_grupos');}
/* a aba só aparece com permissão e com grupo (ou conta com grupos ligados) na unidade da sessão */
function grTem(){return grPode()&&(GR.lista.length>0||WA.contas.some(function(c){return c.grupos===true;}));}
function grNaoLidas(){return grPode()?GR.lista.reduce(function(a,g){return a+(Number(g.nao_lidas)||0);},0):0;}
function grErro(e,padrao){
  const t=String((e&&(e.codigo||e.message))||e||'');
  if(t.indexOf('sessao_invalida')>-1)return 'Sua sessão expirou. Saia e entre de novo.';
  if(t.indexOf('sem_permissao')>-1)return 'Seu acesso aos grupos não permite esta ação.';
  if(t.indexOf('grupo_nao_encontrado')>-1)return 'Este grupo não está mais disponível no APP.';
  if(t.indexOf('midia_grande_demais')>-1)return 'Arquivo acima de 16 MB. O WhatsApp não aceita.';
  if(t.indexOf('texto_longo')>-1)return 'Mensagem longa demais para o WhatsApp.';
  return padrao;
}
async function grListar(){
  if(!grPode()){GR.lista=[];GR.ok=false;return;}
  try{GR.lista=(await waRpc('crm_wa_grupos_listar'))||[];GR.ok=true;}
  catch(e){GR.ok=false;}
}
function grTs(m){const t=new Date(m.wa_timestamp||m.created_at||0).getTime();return isNaN(t)?0:t;}
function grMescla(novas){
  const m={};
  GR.msgs.forEach(function(x){m[x.id]=x;});
  (novas||[]).forEach(function(x){m[x.id]=x;});
  GR.msgs=Object.keys(m).map(function(k){return m[k];}).sort(function(a,b){return grTs(a)-grTs(b);});
}
/* p_antes null = mensagens mais novas (o banco zera as não lidas do grupo) */
async function grMsgs(id){
  const r=(await waRpc('crm_wa_grupo_mensagens',{p_grupo:id,p_antes:null,p_limite:50}))||[];
  if(GR.sel!==id)return;
  if(!GR.msgs.length)GR.mais=r.length>=50;
  grMescla(r);
  const g=GR.lista.find(function(x){return x.id===id;});
  if(g)g.nao_lidas=0;
}
async function grCarregar(){
  await grListar();
  if(GR.sel&&!GR.lista.some(function(g){return g.id===GR.sel;})){GR.sel=null;GR.msgs=[];}
  if(GR.sel){try{await grMsgs(GR.sel);}catch(e){}}
  waBadge();
  if(WA.vista==='grupos'&&tab==='conversas')renderConversas();
}
async function grAbrir(id){
  if(GR.sel!==id){GR.msgs=[];GR.mais=false;}
  GR.sel=id;GR.carregando=true;GR.trocou=true;
  renderConversas();
  try{await grMsgs(id);}catch(e){toast(grErro(e,'Não foi possível abrir o grupo.'));}
  GR.carregando=false;GR.trocou=true;
  waBadge();
  renderConversas();
}
async function grAnteriores(){
  const id=GR.sel;
  if(!id||!GR.msgs.length||GR.carregandoAnt)return;
  GR.carregandoAnt=true;renderConversas();
  try{
    const r=(await waRpc('crm_wa_grupo_mensagens',{p_grupo:id,p_antes:GR.msgs[0].wa_timestamp,p_limite:50}))||[];
    if(GR.sel===id){GR.mais=r.length>=50;grMescla(r);GR.ant=true;}
  }catch(e){toast(grErro(e,'Não foi possível carregar as mensagens anteriores.'));}
  GR.carregandoAnt=false;
  renderConversas();
}
function waVista(v){
  if(v===WA.vista)return;
  WA.vista=v;WA.html='';GR.html='';
  if(v==='grupos'){renderConversas();grCarregar();}
  else waCarregar(true);
}
function waVistasHTML(){
  if(!grTem())return '';
  const g=WA.vista==='grupos',n=grNaoLidas();
  return '<div class="wavistas" role="tablist" aria-label="Conversas ou grupos">'
    +'<button role="tab" data-vista="conversas" aria-selected="'+(!g)+'"'+(!g?' class="on"':'')+'>Conversas</button>'
    +'<button role="tab" data-vista="grupos" aria-selected="'+g+'"'+(g?' class="on"':'')+'>Grupos'+(n?'<i>'+(n>99?'99+':n)+'</i>':'')+'</button>'
    +'</div>';
}
function waLigarVistas(){
  document.querySelectorAll('[data-vista]').forEach(function(b){b.onclick=function(){waVista(b.dataset.vista);};});
}
/* autor: quem mandou pelo APP > nome no WhatsApp > número. Saída sem autor do APP = mandada pelo celular */
function grAutor(m){
  if(m.autor_crm)return m.autor_crm;
  if(m.direcao==='saida')return 'Pelo celular';
  if(m.autor_nome)return m.autor_nome;
  if(m.autor_numero)return waFmtNum(m.autor_numero);
  return 'Participante';
}
/* v1: mídia de grupo ainda não baixa pelo wa-media. Só ícone do tipo + nome do arquivo; legenda vai no texto */
const GRMIDIA={imagem:['&#128444;','Foto'],video:['&#127916;','Vídeo'],audio:['&#127908;','Áudio'],documento:['&#128196;','Documento'],sticker:['&#128578;','Figurinha']};
function grMidiaHTML(m){
  const t=GRMIDIA[m.tipo];
  if(!t)return '';
  return '<div class="grmd" title="Arquivo de grupo ainda não abre pelo APP. Veja no celular."><span aria-hidden="true">'+t[0]+'</span>'
    +'<span>'+esc(m.midia_nome||t[1])+'</span></div>';
}
function grTodas(id){
  return GR.msgs.concat(GR.local.filter(function(x){return x._grupo===id;})).sort(function(a,b){return grTs(a)-grTs(b);});
}
function grListaHTML(){
  const q=GR.busca.trim().toLowerCase();
  const lista=GR.lista.filter(function(g){return !q||String(g.nome||'').toLowerCase().indexOf(q)>-1;});
  const contas={};GR.lista.forEach(function(g){contas[g.conta_id]=1;});
  const varias=Object.keys(contas).length>1;
  let h='<div class="wacol lista">'+waVistasHTML();
  h+='<div class="walhead"><div class="wat">Grupos</div></div>';
  h+='<div class="wabusca"><input type="search" id="grbusca" placeholder="Buscar grupo" value="'+esc(GR.busca)+'"></div>';
  h+='<div class="wascroll" id="grlista">';
  if(!GR.ok&&!GR.lista.length)h+='<div class="wavazio">Não foi possível carregar os grupos. O APP tenta de novo em alguns segundos.</div>';
  else if(!lista.length)h+='<div class="wavazio">'+(q?'Nenhum grupo com esse nome.':'Nenhum grupo ainda. Aparecem aqui os grupos em que o número da secretaria é administrador.')+'</div>';
  else lista.forEach(function(g){
    const n=g.nome||'Grupo sem nome';
    h+='<div class="wai'+(g.id===GR.sel?' on':'')+(g.nao_lidas?' unread':'')+'" data-g="'+esc(g.id)+'" role="button" tabindex="0">'
      +'<span class="av" style="background:'+waCor(n)+'">'+esc(waIni(n))+'</span>'
      +'<span class="mid"><span class="row1"><span class="n">'+esc(n)+'</span><span class="t">'+esc(waQuando(g.ultima_mensagem_em))+'</span></span>'
      +'<span class="row2"><span class="p">'+esc(waSemMarca(g.ultima_previa||'Sem mensagens'))+'</span>'
      +(g.nao_lidas?'<span class="nl">'+g.nao_lidas+'</span>':'')+'</span>'
      +'<span class="row3">'
      +(g.participantes!=null?'<span class="watag">'+Number(g.participantes)+' participantes</span>':'')
      +(g.so_admins_falam?'<span class="watag">só administradores enviam</span>':'')
      +(varias?'<span class="waselo">'+esc(g.conta_rotulo||'')+'</span>':'')
      +'</span></span></div>';
  });
  h+='</div></div>';
  return h;
}
function grThreadHTML(g){
  let h='<div class="wacol thread">';
  if(!g){
    h+='<div class="wavazio"><div><div class="waicone">&#128101;</div>Escolha um grupo para ler as mensagens e escrever.</div></div></div>';
    return h;
  }
  const n=g.nome||'Grupo sem nome';
  h+='<div class="wahead">'
    +'<button class="waback" id="grvolta" aria-label="Voltar">&#8592;</button>'
    +'<span class="av" style="background:'+waCor(n)+'">'+esc(waIni(n))+'</span>'
    +'<div class="who"'+(g.descricao?' title="'+esc(g.descricao)+'"':'')+'><b>'+esc(n)+'</b>'
    +'<div class="sub">'+(g.participantes!=null?Number(g.participantes)+' participantes':'Grupo')
    +(g.so_admins_falam?' · só administradores enviam':'')
    +(g.conta_rotulo?' · '+esc(g.conta_rotulo):'')+'</div></div>'
    +'</div>';
  h+='<div class="wamsgs" id="grmsgs">';
  if(GR.mais)h+='<button class="walead grmais" id="grmais"'+(GR.carregandoAnt?' disabled':'')+'>'+(GR.carregandoAnt?'Carregando...':'Carregar anteriores')+'</button>';
  const todas=grTodas(g.id);
  if(!todas.length)h+='<div class="wavazio">'+(GR.carregando?'Carregando mensagens...':'Nenhuma mensagem neste grupo ainda.')+'</div>';
  let ultimoDia='';
  todas.forEach(function(m){
    const d=waDia(m.wa_timestamp||m.created_at);
    if(d!==ultimoDia){h+='<div class="wadia">'+esc(d)+'</div>';ultimoDia=d;}
    const sai=m.direcao==='saida',md=grMidiaHTML(m);
    h+='<div class="wam '+(sai?'sai':'ent')+(m.status==='falhou'?' falhou':'')+(m.apagada?' apag':'')+'">';
    h+='<div class="aut">'+esc(grAutor(m))+'</div>';
    h+=md;
    if(m.texto)h+='<div class="tx">'+waFmt(m.texto)+'</div>';
    else if(!md)h+='<div class="tx">'+esc('['+(m.tipo||'mensagem')+']')+'</div>';
    h+='<div class="meta">'
      +(m.apagada?'<span class="apg">&#128683; apagada no WhatsApp</span>':'')
      +(m.editada?'<span>editada</span>':'')
      +'<span>'+esc(waHora(m.wa_timestamp||m.created_at))+'</span>'
      +(sai?'<span class="st '+esc(m.status||'')+'">'+esc(WASTATUS[m.status]||m.status||'')+'</span>':'')
      +'</div>';
    if(m.status==='falhou'&&m.erro_msg)h+='<div class="meta" style="justify-content:flex-start">'+esc(m.erro_msg)+'</div>';
    h+='</div>';
  });
  h+='</div>';
  if(grPodeEnviar()){
    h+='<div class="wamodo"><label class="grsemnome" title="Sem marcar, a mensagem sai com o seu nome na frente, como nas conversas">'
      +'<input type="checkbox" id="grsemnome"'+(GR.semNome?' checked':'')+'> Enviar sem meu nome</label></div>';
    h+='<div class="wacomp">'
      +'<button class="warespbtn waclip" id="grclip" title="Enviar foto, vídeo ou documento" aria-label="Enviar foto, vídeo ou documento">&#128206;</button>'
      +'<input type="file" id="grfile" hidden accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt">'
      +'<textarea id="grtxt" rows="1" placeholder="Mensagem para o grupo" title="Enter envia, Shift+Enter quebra a linha."></textarea>'
      +'<button class="btn primary wasendb" id="grsend" aria-label="Enviar"'+(GR.enviando?' disabled':'')+'><span class="lb">Enviar</span><span class="ic">&#10148;</span></button></div>';
  }else{
    h+='<div class="wafechada">Você pode ler este grupo, mas não escrever nele.</div>';
  }
  h+='</div>';
  return h;
}
function grRender(){
  const ae=document.activeElement;
  const txFoco=ae&&ae.id==='grtxt',cur=txFoco?ae.selectionStart:0;
  const buFoco=ae&&ae.id==='grbusca',bcur=buFoco?ae.selectionStart:0;
  const txt=$('grtxt')?$('grtxt').value:null;
  const lst=$('grlista'),scl=lst?lst.scrollTop:0;
  const bx=$('grmsgs'),topo=bx?bx.scrollTop:0,altA=bx?bx.scrollHeight:0;
  const perto=bx?(bx.scrollHeight-bx.scrollTop-bx.clientHeight<80):true;
  const g=GR.sel?GR.lista.find(function(x){return x.id===GR.sel;}):null;
  const h='<div class="wawrap'+(g?' thread':'')+'">'+grListaHTML()+grThreadHTML(g)+'</div>';
  if(h===GR.html&&$('grlista')){GR.trocou=GR.fim=GR.ant=false;return;}
  GR.html=h;WA.html='';
  $('board').innerHTML=h;
  grLigar();
  if($('grlista'))$('grlista').scrollTop=scl;
  if(buFoco&&$('grbusca')){$('grbusca').focus();try{$('grbusca').setSelectionRange(bcur,bcur);}catch(_){}}
  const ta=$('grtxt');
  if(ta){
    if(txt!==null)ta.value=txt;
    if(txFoco||GR.trocou){ta.focus();if(txFoco)try{ta.setSelectionRange(cur,cur);}catch(_){}}
  }
  const box=$('grmsgs');
  if(box){
    if(GR.ant&&bx)box.scrollTop=box.scrollHeight-altA+topo;
    else if(GR.trocou||GR.fim||!bx||perto)box.scrollTop=box.scrollHeight;
    else box.scrollTop=topo;
  }
  GR.trocou=GR.fim=GR.ant=false;
}
function grLigar(){
  waLigarVistas();
  const bu=$('grbusca');
  if(bu)bu.oninput=function(){GR.busca=bu.value;renderConversas();};
  document.querySelectorAll('[data-g]').forEach(function(el){
    el.onclick=function(){grAbrir(el.dataset.g);};
    el.onkeydown=function(e){if(e.key==='Enter'||e.key===' '){e.preventDefault();grAbrir(el.dataset.g);}};
  });
  const vo=$('grvolta');if(vo)vo.onclick=function(){GR.sel=null;GR.msgs=[];renderConversas();};
  const ma=$('grmais');if(ma)ma.onclick=grAnteriores;
  const sn=$('grsemnome');if(sn)sn.onchange=function(){GR.semNome=sn.checked;};
  const clip=$('grclip'),fl=$('grfile');
  if(clip&&fl){clip.onclick=function(){fl.value='';fl.click();};fl.onchange=function(){if(fl.files&&fl.files[0])grArquivo(fl.files[0]);};}
  const se=$('grsend');if(se)se.onclick=grEnviar;
  const ta=$('grtxt');
  if(ta){
    ta.oninput=function(){ta.style.height='auto';ta.style.height=Math.min(160,ta.scrollHeight)+'px';};
    ta.onkeydown=function(e){if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();grEnviar();}};
  }
}
function grLocal(grupo,o){
  const m=Object.assign({id:'tmp'+Date.now()+Math.random().toString(36).slice(2,7),_grupo:grupo,direcao:'saida',
    status:'pendente',wa_timestamp:new Date().toISOString(),autor_crm:currentUser},o);
  GR.local.push(m);
  return m;
}
function grLocalTira(m){GR.local=GR.local.filter(function(x){return x!==m;});}
/* falha_no_envio: o wa-grupo-enviar já gravou a mensagem como falhou, com o motivo; a bolha volta do banco.
   Erro antes de gravar (sessão, permissão, grupo): a bolha local fica como falhou. */
function grFalhou(m,e){
  if(e&&e.codigo==='falha_no_envio'){grLocalTira(m);toast('Não foi enviada: '+(e.message||'falha no envio'));return;}
  m.status='falhou';m.erro_msg=grErro(e,'Não foi possível enviar: '+((e&&e.message)||e));
  toast(m.erro_msg);
}
async function grEnviar(){
  const ta=$('grtxt');
  if(!ta||GR.enviando||!GR.sel)return;
  const t=ta.value.trim();
  if(!t)return;
  const id=GR.sel,tmp=grLocal(id,{tipo:'texto',texto:t});
  ta.value='';ta.style.height='';
  GR.enviando=true;GR.fim=true;renderConversas();
  try{
    await waFn('wa-grupo-enviar',{grupo_id:id,texto:t,assinar:!GR.semNome});
    grLocalTira(tmp);
  }catch(e){grFalhou(tmp,e);}
  GR.enviando=false;
  try{await grMsgs(id);}catch(_){}
  GR.fim=true;renderConversas();
}
function grArquivo(f){
  if(f.size>16*1024*1024){toast('Arquivo acima de 16 MB. O WhatsApp não aceita.');return;}
  const id=GR.sel;
  if(!id)return;
  const mime=f.type||'application/octet-stream';
  const img=mime.indexOf('image/')===0,vid=mime.indexOf('video/')===0;
  const url=(img||vid)?URL.createObjectURL(f):'';
  uiModal('Enviar arquivo no grupo',f.name+' · '+(f.size/1048576).toFixed(1)+' MB',
    (img?'<img src="'+url+'" alt="" style="max-width:100%;max-height:300px;border-radius:8px;display:block;margin:0 auto 10px">':'')
    +(vid?'<video src="'+url+'" controls style="max-width:100%;max-height:300px;display:block;margin:0 auto 10px"></video>':'')
    +'<div class="f"><label for="grleg">Legenda (opcional)</label><input id="grleg" maxlength="1000"></div>',
    '<button class="btn" id="grfx">Cancelar</button><button class="btn primary" id="grfok">Enviar</button>',
    function(){if(url)URL.revokeObjectURL(url);});
  $('grfx').onclick=uiModalClose;
  $('grfok').onclick=async function(){
    const b=$('grfok');b.disabled=true;b.textContent='Enviando...';
    try{
      const b64=await waLerB64(f);
      await waFn('wa-grupo-enviar',{grupo_id:id,acao:'midia',base64:b64,mime:mime,nome:f.name,
        legenda:$('grleg')?$('grleg').value:'',assinar:!GR.semNome});
      uiModalClose();toast('Arquivo enviado.');
    }catch(e){
      if(!(e&&e.codigo==='falha_no_envio')){toast(grErro(e,'Não foi possível enviar: '+((e&&e.message)||e)));b.disabled=false;b.textContent='Enviar';return;}
      uiModalClose();toast('Não foi enviado: '+(e.message||'falha no envio'));
    }
    try{await grMsgs(id);}catch(_){}
    GR.fim=true;renderConversas();
  };
}

/* ---- transferência com aceite, acompanhar, sugestão de etapa (W5, 16/11/2026) ---- */
'''
rep("/* ---- transferência com aceite, acompanhar, sugestão de etapa (W5, 16/11/2026) ---- */\n", BLOCO)

# ---------------------------------------------------------------- Novidades
rep("var CRM_VERSOES=[\n",
    "var CRM_VERSOES=[\n"
    "  {v:'2026.12.19',data:'19/12/2026',aviso:false,itens:[\n"
    "    'Conversas: quem cuida dos grupos do WhatsApp da escola ganhou a aba Grupos, ao lado de Conversas. Dá para ler e escrever nos grupos em que o número da secretaria é administrador, com ou sem o seu nome. Foto, vídeo e documento recebidos aparecem com o nome do arquivo; para abrir, use o celular por enquanto.',\n"
    "    'Conversas do número da secretaria não viram lead sozinhas. Quando o contato for para o comercial, use Transferir para o comercial: o consultor recebe a conversa no número da escola e um aviso.'\n"
    "  ]},\n")

open(P, 'w', encoding='utf-8').write(s)
print('ok')
