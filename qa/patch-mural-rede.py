#!/usr/bin/env python3
"""Mural em rede (09/12/2026).

Comunicados e promocoes do Mural podem ser compartilhados entre unidades.
- So ADMIN (admin em cada unidade envolvida). Coordenacao e demais papeis
  seguem editando o mural so da propria unidade, pelo caminho antigo.
- Cada unidade tem a propria linha em crm_avisos; as versoes compartilhadas
  tem o mesmo grupo_id. Ajuste pontual = editar so a versao de uma unidade.
- Modal do aviso ganha o bloco "Outras unidades da rede": versao de cada
  unidade (igual a esta / ajustada), botoes Ajustar e Remover, e o campo
  "Aplicar este conteudo tambem em" (uiPick). Unidade com versao igual vem
  marcada; ajustada fica de fora ate o admin incluir.
- Escrita entre unidades so por RPC com token: crm_avisos_rede,
  crm_avisos_salvar_rede, crm_avisos_remover_versao
  (sql/20261209180851_crm_avisos_mural_rede.sql).
Uso: python3 qa/patch-mural-rede.py index.html
"""
import sys

P = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(P, encoding='utf-8').read()


def troca(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (c, old[:80])
    s = s.replace(old, new)


# ---------- CSS (style principal: ancora unica dentro dele) ----------
troca(
    ".promo .pbtns .btn{padding:4px 10px;font-size:11.5px}\n",
    ".promo .pbtns .btn{padding:4px 10px;font-size:11.5px}\n"
    "/* mural em rede (09/12/2026) */\n"
    ".avrede{border-top:1px solid var(--line);padding-top:12px;margin-top:4px}\n"
    ".avrede .avver{display:flex;flex-direction:column;gap:6px;margin:4px 0 6px}\n"
    ".avrede .avvl{display:flex;align-items:center;gap:8px;flex-wrap:wrap;border:1px solid var(--line);"
    "border-radius:var(--r-sm);padding:7px 10px;background:var(--surface);font-size:12.5px}\n"
    ".avrede .avvm{color:var(--gray);font-size:11.5px}\n"
    ".avrede .avvl .btn{padding:3px 9px;font-size:11.5px}\n"
)
assert s.index('/* mural em rede (09/12/2026) */') < s.index('</style>')

# ---------- card: selo de rede para quem edita ----------
troca(
    "          (a.tipo==='promocao'?'<span class=\"tag red\">Promo\\u00e7\\u00e3o</span>':'<span class=\"tag\">Aviso</span>')+\n",
    "          (a.tipo==='promocao'?'<span class=\"tag red\">Promo\\u00e7\\u00e3o</span>':'<span class=\"tag\">Aviso</span>')+\n"
    "          (adm&&a.grupo_id?'<span class=\"tag\" title=\"Compartilhado com outras unidades\">Rede</span>':'')+\n"
)

# ---------- avisoAbrir: aceita versao de outra unidade + bloco de rede ----------
troca(
    "function avisoAbrir(id){\n"
    "  if(!podeEditar('mural'))return;\n"
    "  mEdit={tipo:'aviso',id:id||null};\n"
    "  const a=id?(MURAL.avisos||[]).find(function(x){return x.id===id;}):null;\n",
    "function avisoAbrir(id,outra){\n"
    "  if(!podeEditar('mural'))return;\n"
    "  mEdit={tipo:'aviso',id:id||null,outra:outra||null};\n"
    "  AVREDE=null;delete UIPICK.av_un;\n"
    "  const a=outra||(id?(MURAL.avisos||[]).find(function(x){return x.id===id;}):null);\n"
)
troca(
    "      '<label style=\"margin:0 0 0 16px\"><input type=\"checkbox\" id=\"av_ativo\"'+(g('ativo',true)?' checked':'')+'> Ativo</label></div>'+\n"
    "  '</div>';\n",
    "      '<label style=\"margin:0 0 0 16px\"><input type=\"checkbox\" id=\"av_ativo\"'+(g('ativo',true)?' checked':'')+'> Ativo</label></div>'+\n"
    "    (avisoRedePode()?'<div class=\"full avrede\" id=\"av_rede\"><div class=\"pkhint\">Carregando unidades da rede...</div></div>':'')+\n"
    "  '</div>';\n"
)
troca(
    "    (id?'<div class=\"spacer\"></div><button class=\"btn danger\" id=\"av_del\">Excluir</button>':'');\n"
    "  uiModal(id?'Editar aviso':'Novo aviso','Mural \\u00b7 promo\\u00e7\\u00f5es e avisos do per\\u00edodo',body,foot,function(){mEdit=null;});\n"
    "  $('av_cancel').onclick=uiModalClose;\n"
    "  if($('av_del'))$('av_del').onclick=function(){avisoExcluir(id);};\n",
    "    (outra?'<div class=\"spacer\"></div><button class=\"btn danger\" id=\"av_del\">Remover desta unidade</button>':\n"
    "     id?'<div class=\"spacer\"></div><button class=\"btn danger\" id=\"av_del\">Excluir</button>':'');\n"
    "  uiModal(outra?'Ajustar aviso \\u00b7 '+(outra.unidade_nome||outra.unidade):(id?'Editar aviso':'Novo aviso'),\n"
    "    outra?'Muda s\\u00f3 a vers\\u00e3o desta unidade, a menos que voc\\u00ea aplique em outras abaixo':'Mural \\u00b7 promo\\u00e7\\u00f5es e avisos do per\\u00edodo',\n"
    "    body,foot,function(){mEdit=null;AVREDE=null;});\n"
    "  $('av_cancel').onclick=uiModalClose;\n"
    "  if($('av_del'))$('av_del').onclick=function(){outra?avisoRemoverVersao(outra):avisoExcluir(id);};\n"
    "  if(avisoRedePode())avisoRedeCarregar(a);\n"
)

# ---------- avisoSalvar: admin salva pela RPC de rede ----------
troca(
    "    if(body.vigencia_fim&&body.vigencia_fim<body.vigencia_inicio){toast('A data final \\u00e9 anterior \\u00e0 inicial.');btn.disabled=false;return;}\n"
    "    if(mEdit&&mEdit.id){\n",
    "    if(body.vigencia_fim&&body.vigencia_fim<body.vigencia_inicio){toast('A data final \\u00e9 anterior \\u00e0 inicial.');btn.disabled=false;return;}\n"
    "    if(mEdit&&(mEdit.outra||(AVREDE&&avisoRedePode()))){\n"
    "      const slugs=uiPickVal('av_un').map(function(n){\n"
    "        const u=((AVREDE&&AVREDE.unidades)||[]).find(function(x){return x.nome===n;});return u?u.slug:null;\n"
    "      }).filter(Boolean);\n"
    "      const dados=Object.assign({},body);delete dados.atualizado_em;\n"
    "      const r=await api('/rpc/crm_avisos_salvar_rede',{method:'POST',body:JSON.stringify(\n"
    "        {p_token:sessTok(),p_id:mEdit.id,p_dados:dados,p_unidades:slugs})});\n"
    "      const onde=mEdit.outra?(mEdit.outra.unidade_nome||mEdit.outra.unidade):'';\n"
    "      const extra=(r&&(r.criadas||r.atualizadas))?' Tamb\\u00e9m em: '+uiPickValNomes(slugs)+'.':'';\n"
    "      uiModalClose();\n"
    "      toast((onde?'Ajuste salvo em '+onde+'.':'Aviso salvo.')+extra);\n"
    "      openMural();\n"
    "      return;\n"
    "    }\n"
    "    if(mEdit&&mEdit.id){\n"
)
troca(
    "  }catch(e){toast('Erro ao salvar: '+(e&&e.message?e.message:e));btn.disabled=false;}\n"
    "}\n"
    "\n"
    "async function avisoExcluir(id){\n",
    "  }catch(e){toast(avisoErro(e));btn.disabled=false;}\n"
    "}\n"
    "\n"
    "async function avisoExcluir(id){\n"
)

# exclusao local de item compartilhado: deixa claro que as outras ficam
troca(
    "  if(!confirm('Excluir este item do mural?'))return;\n",
    "  const ax=(MURAL.avisos||[]).find(function(x){return x.id===id;});\n"
    "  if(!confirm(ax&&ax.grupo_id?'Excluir este item do mural desta unidade? As outras unidades continuam com a vers\\u00e3o delas.':'Excluir este item do mural?'))return;\n"
)

# ---------- funcoes novas (antes de Parcerias) ----------
troca(
    "/* ================= Parcerias (crm_parceiros) =================\n",
    r"""/* ---------- Mural em rede (09/12/2026) ----------
   So admin compartilha entre unidades. Cada unidade tem a propria linha;
   versoes compartilhadas tem o mesmo grupo_id. O servidor confere admin em
   CADA unidade envolvida (crm_avisos_admin_rede). */
let AVREDE=null;   /* {unidades:[{slug,nome}],versoes:[],sem:0,un:slug} */
const AV_CAMPOS=['titulo','tipo','corpo','destaque','ativo','ordem','vigencia_inicio','vigencia_fim'];
function avisoRedePode(){return isAdmin()&&multiUnidade();}
function avisoIgual(a,b){
  return AV_CAMPOS.every(function(k){
    const x=a[k]==null?'':String(a[k]),y=b[k]==null?'':String(b[k]);return x===y;
  });
}
function avisoVig(a){return brDate(a.vigencia_inicio)+(a.vigencia_fim?' até '+brDate(a.vigencia_fim):' · sem prazo');}
function uiPickValNomes(slugs){
  return slugs.map(function(sl){
    const u=((AVREDE&&AVREDE.unidades)||[]).find(function(x){return x.slug===sl;});return u?u.nome:sl;
  }).join(', ');
}
function avisoErro(e){
  const t=String((e&&(e.codigo||e.message))||e||'');
  if(t.indexOf('sessao_invalida')>-1)return 'Sua sessão expirou. Saia e entre de novo.';
  if(t.indexOf('sem_permissao')>-1)return 'Só admin compartilha avisos entre unidades.';
  if(t.indexOf('unidade_nao_permitida')>-1)return 'Você não é admin em uma das unidades escolhidas.';
  if(t.indexOf('nao_encontrado')>-1)return 'Este aviso não existe mais. Recarregue o mural.';
  if(t.indexOf('vigencia_invalida')>-1)return 'A data final é anterior à inicial.';
  if(t.indexOf('titulo_vazio')>-1)return 'Coloque um título.';
  return 'Erro ao salvar: '+t;
}
async function avisoRedeCarregar(a){
  const meu=mEdit;
  let r;
  try{
    r=await api('/rpc/crm_avisos_rede',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_id:a?a.id:null})});
  }catch(e){
    if(mEdit===meu&&$('av_rede'))$('av_rede').innerHTML='<div class="pkhint">'+esc(avisoErro(e))+'</div>';
    return;
  }
  const box=$('av_rede');
  if(mEdit!==meu||!box)return;
  const un=a?a.unidade:UNIDADE;
  AVREDE={unidades:(r&&r.unidades)||[],versoes:(r&&r.versoes)||[],sem:(r&&r.versoes_sem_acesso)||0,un:un};
  const outras=AVREDE.unidades.filter(function(u){return u.slug!==un;});
  if(!outras.length){box.style.display='none';box.innerHTML='';return;}
  const base=a?(AVREDE.versoes.find(function(v){return v.id===a.id;})||a):null;
  const versoes=AVREDE.versoes.filter(function(v){return v.unidade!==un;});
  let h='<label>Outras unidades da rede</label>';
  if(versoes.length){
    h+='<div class="avver">'+versoes.map(function(v){
      const igual=base&&avisoIgual(v,base);
      return '<div class="avvl" data-avun="'+esc(v.unidade)+'"><b>'+esc(v.unidade_nome||v.unidade)+'</b>'+
        (igual?'<span class="tag">Igual a esta</span>':'<span class="tag red">Ajustada</span>')+
        (v.ativo?'':'<span class="tag gray">Inativo</span>')+
        '<span class="avvm">'+esc(v.titulo)+' · '+avisoVig(v)+'</span>'+
        '<div class="spacer"></div>'+
        '<button type="button" class="btn" data-avaj="'+v.id+'">Ajustar</button>'+
        '<button type="button" class="btn danger" data-avrm="'+v.id+'">Remover</button></div>';
    }).join('')+'</div>';
  }else{
    h+='<div class="pkhint">Só nesta unidade por enquanto.</div>';
  }
  if(AVREDE.sem)h+='<div class="pkhint">Existe versão em '+AVREDE.sem+' unidade(s) onde você não é admin.</div>';
  const sel=versoes.filter(function(v){return base&&avisoIgual(v,base);}).map(function(v){return v.unidade_nome||v.unidade;});
  h+='<label style="margin-top:10px">Aplicar este conteúdo também em</label>'+
    uiPickHTML('av_un',{itens:outras.map(function(u){return u.nome;}),sel:sel,
      ph:'Digite a unidade e tecle Enter',vazio:'Só nesta unidade.',
      dica:'Unidade sem este aviso recebe uma cópia. Unidade com versão ajustada fica de fora até você incluir; incluir substitui o ajuste dela.'});
  box.innerHTML=h;
  uiPickBind('av_un');
  box.querySelectorAll('[data-avaj]').forEach(function(b){
    b.onclick=function(){
      const v=AVREDE.versoes.find(function(x){return x.id===b.dataset.avaj;});
      if(v)avisoAbrir(v.id,v);
    };
  });
  box.querySelectorAll('[data-avrm]').forEach(function(b){
    b.onclick=function(){
      const v=AVREDE.versoes.find(function(x){return x.id===b.dataset.avrm;});
      if(v)avisoRemoverVersao(v);
    };
  });
}
async function avisoRemoverVersao(v){
  if(!v||!avisoRedePode())return;
  const nome=v.unidade_nome||v.unidade;
  if(!confirm('Remover este aviso de '+nome+'? As outras unidades continuam com a versão delas.'))return;
  try{
    await api('/rpc/crm_avisos_remover_versao',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_id:v.id})});
  }catch(e){toast(avisoErro(e));return;}
  uiModalClose();
  toast('Aviso removido de '+nome+'.');
  openMural();
}

/* ================= Parcerias (crm_parceiros) =================
""")

open(P, 'w', encoding='utf-8').write(s)
print('ok')
