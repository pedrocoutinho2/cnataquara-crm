"""Patch: integração com o Claude Duet (11/12/2026).
Botão "Duet" no cabeçalho (admin da unidade ou quem tem sugestão pendente), modal com
conexão (gera/revoga o link do conector MCP) e fila de sugestões para aprovar ou rejeitar.
Backend: sql/20261211182401_duet_integracao_tabelas.sql e sql/20261211182548_duet_integracao_funcoes.sql,
Edge Function supabase/functions/crm-duet-mcp.
"""
import sys

ARQ = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(ARQ, encoding='utf-8').read()

def troca(velho, novo, n=1):
    global s
    assert s.count(velho) == n, (velho[:80], s.count(velho))
    s = s.replace(velho, novo)

assert 'id="duetBtn"' not in s, 'patch já aplicado'

# 1) CSS (dentro do <style> principal, antes do bloco de Parcerias)
troca("/* Parcerias: contatos, contrato, portal e aniversários (09/12/2026) */",
"""/* Claude Duet: conexão e sugestões (11/12/2026) */
#duetbody input[type=text],#duetbody select{box-sizing:border-box;padding:8px 10px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:13px;background:var(--white);color:var(--ink)}
#duetbody input[type=text]{width:100%;font-size:12px}
.duurl{display:grid;grid-template-columns:1fr auto;gap:8px;align-items:center;margin-top:8px}
.dutxt{font-size:12px;white-space:pre-wrap;margin-top:4px;color:var(--ink)}
.duacts{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}
.bxrow.durow{grid-template-columns:1fr auto}
@media (max-width:640px){.bxrow.durow{grid-template-columns:1fr}.duacts{justify-content:flex-start}}
/* Parcerias: contatos, contrato, portal e aniversários (09/12/2026) */""")

# 2) Botão no cabeçalho, ao lado do sino de agendamentos
troca("""    <button class="abtn" id="abtn" title="Meus agendamentos" style="display:none">&#128276;<b id="acount">0</b></button>""",
"""    <button class="abtn" id="abtn" title="Meus agendamentos" style="display:none">&#128276;<b id="acount">0</b></button>
    <button class="abtn" id="duetBtn" type="button" title="Sugestões do Claude Duet para aprovar" style="display:none">Duet<b id="duetCount" style="display:none">0</b></button>""")

# 3) Modal (shell .ov > .modal > mhead/mbody/mfoot)
troca("""<div class="ov" id="bxov">""",
"""<div class="ov" id="duetov">
  <div class="modal" style="max-width:760px">
    <div class="mhead">
      <h2>Claude Duet</h2>
      <div class="msub">O Duet lê o CRM e sugere ações. Nada muda no funil sem a sua aprovação aqui.</div>
      <button class="mx" id="duetx" aria-label="Fechar">&#10005;</button>
    </div>
    <div class="mbody" id="duetbody"></div>
    <div class="mfoot" id="duetfoot"></div>
  </div>
</div>
<div class="ov" id="bxov">""")

# 4) Badge atualizado junto com o das demandas (loadAlerts)
troca("""  loadDemBadge();
  loadAcoesRef();""", """  loadDemBadge();
  duBadge();
  loadAcoesRef();""")

# 5) JS
troca("""$('matbtn').onclick=openMatriculas;""", r"""$('matbtn').onclick=openMatriculas;

/* ===== Claude Duet (11/12/2026) =====
   O Duet conversa com a Edge Function crm-duet-mcp pelo link gerado aqui (só admin da unidade).
   O link carrega um token que o banco guarda só como hash: aparece uma vez, na hora de gerar.
   Tudo que o Duet quer mudar chega como sugestão pendente (crm_duet_sugestoes) e só vale depois de
   aprovado aqui. A aprovação roda no servidor (crm_duet_sugestao_decidir), com as mesmas regras do front:
   contato registrado define a agenda do lead e leva novo/contatado para "respondeu"; entra no CNA Box. */
var DU={st:null,lista:[],filtro:'pendente',url:null,conf:null};
var DUTIPO={interacao:'Contato',reagendar:'Reagendamento',etapa:'Etapa',demanda:'Demanda'};
function duRpc(n,a){return api('/rpc/'+n,{method:'POST',body:JSON.stringify(Object.assign({p_token:sessTok()},a||{}))});}
function duErro(e){
  const m=String((e&&e.message)||e||'');
  if(m.indexOf('sessao_invalida')>-1)return 'Sua sessão expirou. Entre de novo.';
  if(m.indexOf('sem_permissao')>-1)return 'Você não tem permissão para isso.';
  if(m.indexOf('ja_decidida')>-1)return 'Essa sugestão já foi decidida.';
  if(m.indexOf('lead_nao_encontrado')>-1)return 'O lead não existe mais nesta unidade.';
  if(m.indexOf('lead_ja_na_etapa')>-1)return 'O lead já está nessa etapa.';
  if(m.indexOf('falta_nome_aluno_ou_nivel')>-1)return 'Preencha nome do aluno e nível na ficha antes de aprovar.';
  if(m.indexOf('lead_fechado')>-1)return 'Lead com matrícula fechada: mova pela ficha.';
  return 'Não foi possível concluir. Tente de novo.';
}
function duTexto(t){return esc(String(t==null?'':t).replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&'));}
function duQuando(x){if(!x)return '';try{return new Date(x).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'});}catch(e){return '';}}
async function duBadge(){
  if(!sessTok())return;
  try{
    const s=await duRpc('crm_duet_conexao_status');
    DU.st=s;
    const n=(s&&s.pendentes)||0;
    $('duetBtn').style.display=(s&&(s.pode||s.ativa||n))?'':'none';
    $('duetCount').textContent=n;
    $('duetCount').style.display=n?'inline':'none';
  }catch(e){}
}
async function openDuet(){
  $('duetov').classList.add('open');
  $('duetbody').innerHTML='<div class="loading">Carregando...</div>';
  $('duetfoot').innerHTML='';
  DU.conf=null;
  await duCarregar();
}
async function duCarregar(){
  try{
    const r=await Promise.all([duRpc('crm_duet_conexao_status'),
      duRpc('crm_duet_sugestoes_listar',{p_status:DU.filtro==='todas'?null:DU.filtro})]);
    DU.st=r[0]||{};DU.lista=r[1]||[];
  }catch(e){$('duetbody').innerHTML='<div class="ibox warn"><div class="itx">'+esc(duErro(e))+'</div></div>';return;}
  renderDuet();
  duBadge();
}
function closeDuet(){$('duetov').classList.remove('open');DU.url=null;DU.conf=null;}
function renderDuet(){
  const st=DU.st||{};
  let h='';
  if(DU.url){
    h+='<div class="ibox ok"><div class="itx"><b>Link do conector gerado</b>'
      +'<p>No Duet, adicione um conector personalizado e cole este endereço. Ele aparece só agora: se perder, gere outro (o anterior para de funcionar).</p>'
      +'<div class="duurl"><input type="text" id="duurl" readonly value="'+esc(DU.url)+'"><button class="btn primary" id="ducopy">Copiar</button></div></div></div>';
  }
  if(st.pode){
    h+='<div class="bxsec"><h4>Conexão com o Claude Duet</h4><p>'
      +(st.ativa?('Conectado desde '+esc(duQuando(st.criado_em))+(st.ultimo_uso?' · último acesso '+esc(duQuando(st.ultimo_uso)):' · ainda não acessou'))
               :'Não conectado. O link dá ao Duet leitura das suas unidades e permite que ele crie sugestões.')
      +'</p><div class="bxbar">'
      +'<button class="btn'+(DU.conf==='gerar'?' danger confirm':'')+'" id="dugerar">'
      +(DU.conf==='gerar'?'Confirmar: o link atual para de funcionar':(st.ativa?'Gerar novo link':'Conectar Duet'))+'</button>'
      +(st.ativa?'<button class="btn danger'+(DU.conf==='revogar'?' confirm':'')+'" id="durevogar">'
        +(DU.conf==='revogar'?'Confirmar desconexão':'Desconectar')+'</button>':'')
      +'</div></div>';
  }
  h+='<div class="bxbar"><select id="dufiltro">'
    +[['pendente','Pendentes'],['aprovada','Aprovadas'],['rejeitada','Rejeitadas'],['todas','Todas']].map(function(o){
      return '<option value="'+o[0]+'"'+(DU.filtro===o[0]?' selected':'')+'>'+o[1]+'</option>';}).join('')
    +'</select><span class="bxmeta">'+DU.lista.length+' sugest'+(DU.lista.length===1?'ão':'ões')+'</span></div>';
  if(!DU.lista.length){
    h+='<div class="empty">'+(DU.filtro==='pendente'?'Nenhuma sugestão esperando aprovação.':'Nada por aqui.')+'</div>';
  }else{
    h+='<div>'+DU.lista.map(function(x){
      const p=x.payload||{};
      let det='';
      if(x.tipo==='interacao'&&p.nota)det=p.nota;
      if(x.tipo==='demanda'&&p.descricao)det=p.descricao;
      const meta=[DUTIPO[x.tipo]||x.tipo];
      if(x.lead_nome)meta.push(esc(x.lead_nome)+(x.lead_responsavel?' ('+esc(x.lead_responsavel)+')':''));
      meta.push('pedido em '+esc(duQuando(x.criado_em))+(x.pedido_por?' por '+esc(x.pedido_por)+' via Duet':''));
      let acao;
      if(x.status==='pendente'){
        acao='<div class="duacts"><button class="btn primary duok" data-id="'+esc(x.id)+'">Aprovar</button>'
          +'<button class="btn danger duno" data-id="'+esc(x.id)+'">Rejeitar</button></div>';
      }else{
        acao='<span class="bxst '+(x.status==='aprovada'?'enviado':'ignorado')+'">'+(x.status==='aprovada'?'Aprovada':'Rejeitada')+'</span>';
      }
      return '<div class="bxrow durow"><div><div style="font-weight:600">'+esc(x.resumo)+'</div>'
        +'<div class="bxmeta">'+meta.join(' · ')+'</div>'
        +(x.motivo?'<div class="bxmeta">Por quê: '+esc(x.motivo)+'</div>':'')
        +(det?'<div class="dutxt">'+duTexto(det)+'</div>':'')
        +(x.decidido_em?'<div class="bxmeta">'+(x.status==='aprovada'?'Aprovada':'Rejeitada')+' em '+esc(duQuando(x.decidido_em))
          +(x.decidido_por?' por '+esc(x.decidido_por):'')+(x.decisao_obs?' · '+esc(x.decisao_obs):'')+'</div>':'')
        +'</div>'+acao+'</div>';
    }).join('')+'</div>';
  }
  $('duetbody').innerHTML=h;
  $('duetfoot').innerHTML='<button class="btn" id="dufechar">Fechar</button>';
  $('dufechar').onclick=closeDuet;
  $('dufiltro').onchange=function(){DU.filtro=this.value;duCarregar();};
  if($('ducopy'))$('ducopy').onclick=function(){
    const v=$('duurl').value;
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(v).then(function(){toast('Link copiado.');},function(){fallbackCopy(v);toast('Link copiado.');});
    else{fallbackCopy(v);toast('Link copiado.');}
  };
  if($('dugerar'))$('dugerar').onclick=async function(){
    if((DU.st||{}).ativa&&DU.conf!=='gerar'){DU.conf='gerar';renderDuet();return;}
    this.disabled=true;
    try{
      const r=await duRpc('crm_duet_conexao_criar');
      DU.url=SUPA_URL+'/functions/v1/crm-duet-mcp/'+r.token;DU.conf=null;
      await duCarregar();
    }catch(e){toast(duErro(e));this.disabled=false;}
  };
  if($('durevogar'))$('durevogar').onclick=async function(){
    if(DU.conf!=='revogar'){DU.conf='revogar';renderDuet();return;}
    this.disabled=true;
    try{await duRpc('crm_duet_conexao_revogar');DU.url=null;DU.conf=null;toast('Duet desconectado.');await duCarregar();}
    catch(e){toast(duErro(e));this.disabled=false;}
  };
  $('duetbody').querySelectorAll('.duok,.duno').forEach(function(b){
    b.onclick=async function(){
      const aprovar=b.classList.contains('duok');
      b.disabled=true;
      try{
        await duRpc('crm_duet_sugestao_decidir',{p_id:b.dataset.id,p_aprovar:aprovar,p_obs:null});
        toast(aprovar?'Sugestão aprovada e aplicada.':'Sugestão rejeitada.');
        if(aprovar){REL.ts=0;if(tab==='leads')loadTab(true);loadAlerts();}
        await duCarregar();
      }catch(e){toast(duErro(e));b.disabled=false;}
    };
  });
}
$('duetBtn').onclick=openDuet;
$('duetx').onclick=closeDuet;
$('duetov').onclick=function(e){if(e.target===$('duetov'))closeDuet();};""")

open(ARQ, 'w', encoding='utf-8').write(s)
print('ok')
