# Delegação de conversas no front (14/12/2026). Rede.
# O front lê `delegada` de crm_wa_conversas_listar e funciona com e sem a ponte
# (conversa delegada saindo também com acompanho=true).
import sys
P='index.html'
s=open(P,encoding='utf-8').read()
def rep(old,new,n=1):
    global s
    assert s.count(old)==n,(s.count(old),old[:80])
    s=s.replace(old,new)

# CSS
rep(".watag.acomp{background:var(--pastelBlue);color:var(--blue);border-color:transparent}\n",
    ".watag.acomp{background:var(--pastelBlue);color:var(--blue);border-color:transparent}\n"
    "/* delegação (14/12/2026): conversa de um titular que eu atendo */\n"
    ".watag.deleg{background:var(--pastelBlue);color:var(--blue);border-color:var(--blue);font-weight:600}\n")

# filtro "Acompanhando": só seguidor de verdade
rep("if(WA.status==='acomp'&&!c.acompanho)return false;",
    "if(WA.status==='acomp'&&!waSigo(c))return false;")

# lista: selo
rep("+(c.acompanho?'<span class=\"watag acomp\">acompanhando</span>':'')",
    "+(c.delegada?'<span class=\"watag deleg\" title=\"Você atende as conversas de '+esc(c.atendente_nome||'')+'\">delegada</span>':'')\n"
    "        +(waSigo(c)?'<span class=\"watag acomp\">acompanhando</span>':'')")

# assinatura
rep("""function waAssPode(){
  if(isAdmin())return true;""",
"""function waAssPode(sel){
  if(isAdmin())return true;
  if(sel&&sel.delegada)return true;   /* delegado: meu nome ou nome do titular (wa-send v10) */""")
rep("""  if(!waAssPode())return 'eu';
  const sel=WA.conversas.find(function(x){return x.id===WA.sel;});
  return WA.assModo||(waAssDono(sel)?'consultor':'eu');""",
"""  const sel=WA.conversas.find(function(x){return x.id===WA.sel;});
  if(!waAssPode(sel))return 'eu';
  const m=WA.assModo||(waAssDono(sel)?'consultor':'eu');
  if(m==='nenhum'&&!isAdmin())return 'eu';
  if(m==='consultor'&&!waAssDono(sel))return 'eu';
  return m;""")
rep("+(podeResp&&WA.modo!=='nota'&&waAssPode()?waAssSelect(sel):'')",
    "+(podeResp&&WA.modo!=='nota'&&waAssPode(sel)?waAssSelect(sel):'')")

# cabeçalho: selo e "Deixar de acompanhar" só para seguidor de verdade
rep("+(sel.atendente_id?' · com <b class=\"ag\">'+esc(sel.atendente_nome||'')+'</b>':' · <span class=\"semd\">sem dono</span>')",
    "+(sel.atendente_id?' · com <b class=\"ag\">'+esc(sel.atendente_nome||'')+'</b>':' · <span class=\"semd\">sem dono</span>')\n"
    "    +(sel.delegada?' <span class=\"watag deleg\" title=\"Você atende as conversas de '+esc(sel.atendente_nome||'')+'\">delegada</span>':'')")
rep("+(sel.acompanho&&!meu&&!vt?'<button class=\"walead\" id=\"wasairseg\">Deixar de acompanhar</button>':'')",
    "+(waSigo(sel)&&!meu&&!vt?'<button class=\"walead\" id=\"wasairseg\">Deixar de acompanhar</button>':'')")

# pode responder + seguidor de verdade
rep("""  return waVeTudo()||c.atendente_id===eu||!c.atendente_id||!!c.acompanho;
}""",
"""  return waVeTudo()||c.atendente_id===eu||!c.atendente_id||!!c.acompanho||!!c.delegada;
}
/* seguidor de verdade (crm_wa_seguidores). Enquanto a ponte crm_wa_delegacao_acompanho_ponte existir, conversa
   delegada sai com acompanho=true sem eu seguir: nesse caso quem decide é a lista de seguidores. 14/12/2026 */
function waSigo(c){
  if(!c)return false;
  if(!c.delegada)return !!c.acompanho;
  const eu=WA.eu&&WA.eu.usuario_id;
  return (c.seguidores||[]).some(function(x){return x.usuario_id===eu;});
}""")
open(P,'w',encoding='utf-8').write(s)
print('ok')
