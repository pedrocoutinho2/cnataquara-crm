# Ações da mensagem v2 (14/12/2026, pedido do Pedro). Rede.
# Sai o botão "Mais" (⌄): reagir já está na barra. Entram direto na barra:
#   - Editar (lápis): só mensagem de texto da escola, até 15 min (limite do WhatsApp) -> compositor (waCitar edit)
#   - Apagar (lixeira): só mensagem da escola, até 48 h -> confirmação -> wa-send acao 'apagar'
import sys
P = sys.argv[1] if len(sys.argv) > 1 else 'index.html'
s = open(P, encoding='utf-8').read()
def rep(old, new, n=1):
    global s
    assert s.count(old) == n, (s.count(old), old[:90])
    s = s.replace(old, new)

rep("""  mais:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg>'""",
"""  ed:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
  apag:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>'""")
rep("""  if(waPodeAgir(sel,m))b+='<button data-mact="'+id+'" title="Mais opções" aria-label="Mais opções">'+WAICOMSG.mais+'</button>';""",
"""  if(waPodeEditarMsg(sel,m))b+='<button data-med="'+id+'" title="Editar" aria-label="Editar">'+WAICOMSG.ed+'</button>';
  if(waPodeApagarMsg(sel,m))b+='<button data-mapag="'+id+'" title="Apagar para todos" aria-label="Apagar para todos">'+WAICOMSG.apag+'</button>';""")
rep("""function waPodeEncaminhar(m){""",
"""function waPodeApagarMsg(c,m){
  if(!waPodeAgir(c,m)||m.direcao!=='saida')return false;
  return Date.now()-new Date(m.wa_timestamp||m.created_at).getTime()<48*3600000;
}
function waApagarMsg(id){
  const m=WA.msgs.find(function(x){return x.id===id;});if(!m)return;
  uiModal('Apagar para todos',waSemMarca(waTrecho(m)).slice(0,90),
    '<div>A mensagem some do WhatsApp do contato. No CRM ela continua registrada, marcada como apagada.</div>',
    '<span style="flex:1"></span><button class="btn" id="waapx">Cancelar</button><button class="btn danger" id="waapok">Apagar para todos</button>');
  $('waapx').onclick=uiModalClose;
  $('waapok').onclick=function(){this.disabled=true;waAcaoMsg({acao:'apagar',mensagem_id:id},'Mensagem apagada no WhatsApp. No CRM ela fica registrada.');};
}
function waPodeEncaminhar(m){""")
rep("""  document.querySelectorAll('[data-mact]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waMsgAcoes(b.dataset.mact);};});""",
"""  document.querySelectorAll('[data-med]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waCitar(b.dataset.med,true);};});
  document.querySelectorAll('[data-mapag]').forEach(function(b){b.onclick=function(e){e.stopPropagation();waApagarMsg(b.dataset.mapag);};});""")
open(P, 'w', encoding='utf-8').write(s)
print('ok')
# waMsgAcoes (modal do antigo "Mais") ficou sem chamada e foi removida:
s = open(P, encoding='utf-8').read()
a = s.index('function waMsgAcoes(id){'); b = s.index('/* ---- barra de ações na lateral do balão')
assert s[a:b].count('function ') == 1
open(P, 'w', encoding='utf-8').write(s[:a] + s[b:])
