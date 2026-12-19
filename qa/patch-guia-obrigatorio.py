#!/usr/bin/env python3
"""Guia de notificações obrigatório (18/12/2026, decisão do Pedro: bloqueio total).

O guia 'pwa_notificacoes_2026_12' não fecha até a pessoa ter:
  - notificação ativa no computador E no celular (crm_push_inscricoes ativa, por plataforma);
  - a notificação de teste recebida;
  - a confirmação "Li as explicações e fiz o passo a passo".
Sem "Fazer depois" e sem X enquanto faltar algo. A única saída é "Sair da conta".
Quem já tinha concluído sem cumprir isso vê o guia de novo no próximo acesso.
Com o APP aberto, o guia também volta ao trazer a aba para frente e a cada 10 minutos.
Sem internet o guia não abre (consulta offline segue liberada).

Uso: python3 qa/patch-guia-obrigatorio.py index.html
Base: commit 4c29e4f. Exceção aprovada à regra "o sistema cobra, não bloqueia".
"""
import sys

f = sys.argv[1]
s = open(f, encoding='utf-8').read()


def troca(antes, depois):
    global s
    assert s.count(antes) == 1, ('ancora', s.count(antes), antes[:80])
    s = s.replace(antes, depois)


# 1. Estado: guia obrigatório
troca("var GUIA={st:null,passo:0,passos:[],modoAparelho:false,instEvt:null,aberto:false,sub:null,testeEm:0,rel:null,ocupado:false};",
      "var GUIA={st:null,passo:0,passos:[],modoAparelho:false,instEvt:null,aberto:false,sub:null,testeEm:0,rel:null,ocupado:false,obrig:false,autoOk:false};")

# 2. Critério de conclusão (o mesmo que crm_guia_concluir confere no banco)
troca("function guiaFeito(k){var e=GUIA.st&&GUIA.st.etapas&&GUIA.st.etapas[k];return !!(e&&e.feito);}",
      "function guiaFeito(k){var e=GUIA.st&&GUIA.st.etapas&&GUIA.st.etapas[k];return !!(e&&e.feito);}\n"
      "/* Guia obrigatório (18/12/2026): só libera o APP com notificação ativa no computador E no celular,\n"
      "   teste recebido e confirmação. Patch: qa/patch-guia-obrigatorio.py. Teste: qa/guia-obrigatorio.test.mjs. */\n"
      "function guiaFaltas(){\n"
      "  var st=GUIA.st||{},f=[];\n"
      "  if(!((st.push_computador||0)>0))f.push('ativar as notificações no computador');\n"
      "  if(!((st.push_celular||0)>0))f.push('ativar as notificações no celular');\n"
      "  if(!guiaFeito('teste_recebido'))f.push('receber a notificação de teste');\n"
      "  return f;\n"
      "}\n"
      "function guiaCompleto(){return !!(GUIA.st&&GUIA.st.concluido_em)&&guiaFaltas().length===0;}")

# 3. Abre no acesso enquanto não estiver completo (inclui quem concluiu sem ativar)
troca("  if(!GUIA.st.concluido_em){guiaAbrir(false);return true;}",
      "  GUIA.autoOk=true;\n  if(!guiaCompleto()){guiaAbrir(false);return true;}")

# 4. Ao abrir, marca se é obrigatório
troca("  GUIA.modoAparelho=!!modoAparelho;\n",
      "  GUIA.modoAparelho=!!modoAparelho;\n  GUIA.obrig=!GUIA.modoAparelho&&!guiaCompleto();\n")

# 5. Fazer depois / X não fecham enquanto obrigatório
troca("async function guiaDepois(){\n",
      "async function guiaDepois(){\n"
      "  if(GUIA.obrig){toast('Conclua o passo a passo para usar o APP.');return;}\n")

# 6. Concluir confere o que falta antes de chamar o banco
troca("  if(!guiaFeito('li_e_fiz')){toast('Marque a confirmação para concluir.');return;}\n"
      "  try{\n"
      "    GUIA.st=await api('/rpc/crm_guia_concluir',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_guia:GUIA_ID})});\n"
      "  }catch(e){toast('Não foi possível concluir agora. Verifique a internet.');return;}\n",
      "  if(!guiaFeito('li_e_fiz')){toast('Marque a confirmação para concluir.');return;}\n"
      "  var falta=guiaFaltas();\n"
      "  if(falta.length){toast('Para liberar o APP, falta '+falta[0]+'.');return;}\n"
      "  try{\n"
      "    GUIA.st=await api('/rpc/crm_guia_concluir',{method:'POST',body:JSON.stringify({p_token:sessTok(),p_guia:GUIA_ID})});\n"
      "  }catch(e){\n"
      "    var m=String(e&&e.message||'');\n"
      "    if(m.indexOf('falta_')>-1){try{await guiaCarregar();}catch(x){}guiaRender();toast('Ainda falta um passo. Confira a lista.');}\n"
      "    else toast('Não foi possível concluir agora. Verifique a internet.');\n"
      "    return;\n"
      "  }\n"
      "  GUIA.obrig=false;\n")

# 7. Passo do computador visto no celular: não dá mais para pular
troca("    return h+'<p>Este passo é feito no computador do trabalho. Se já fez lá, marque abaixo. Se não usa computador no trabalho, pode seguir.</p>'+",
      "    return h+'<p>Este passo é feito no computador do trabalho. Se já fez lá, marque abaixo.'+(GUIA.obrig?' Para liberar o APP, o computador também precisa estar com as notificações ativas.':' Se não usa computador no trabalho, pode seguir.')+'</p>'+")

# 8. Tela final: diz o que falta em vez de "concluir e fazer depois"
troca("  if(falta)h+='<p class=\"gdica\">Ficou algum passo pendente? Pode voltar agora ou concluir e fazer depois pelo botão <b>Notificações e instalação</b>, na janela de Novidades (clique na versão no rodapé do menu).</p>';",
      "  var faltaObrig=GUIA.obrig?guiaFaltas():[];\n"
      "  if(faltaObrig.length)h+='<div class=\"gbloco\"><h4>Para liberar o APP, falta</h4><ul style=\"margin-bottom:0\">'+faltaObrig.map(function(x){return '<li>'+x.charAt(0).toUpperCase()+x.slice(1)+'</li>';}).join('')+'</ul>'+\n"
      "    '<p class=\"gdica\" style=\"margin:8px 0 0\">Volte ao passo 3 neste aparelho. No outro aparelho, abra o APP e o guia mostra o que fazer lá. Se não conseguir, peça ajuda à coordenação.</p></div>';\n"
      "  else if(falta&&!GUIA.obrig)h+='<p class=\"gdica\">Ficou algum passo pendente? Pode voltar agora ou concluir e fazer depois pelo botão <b>Notificações e instalação</b>, na janela de Novidades (clique na versão no rodapé do menu).</p>';")

# 9. Rodapé: sem X, "Fazer depois" vira "Sair da conta"; Concluir só com tudo feito
troca("  $('guiadepois').textContent=GUIA.modoAparelho?'Agora não':'Fazer depois';",
      "  $('guiadepois').textContent=GUIA.modoAparelho?'Agora não':GUIA.obrig?'Sair da conta':'Fazer depois';\n"
      "  $('guiax').style.display=GUIA.obrig?'none':'';")
troca("  bp.disabled=ult&&!GUIA.modoAparelho&&!guiaFeito('li_e_fiz');",
      "  bp.disabled=ult&&!GUIA.modoAparelho&&(!guiaFeito('li_e_fiz')||(GUIA.obrig&&guiaFaltas().length>0));")
troca("$('guiadepois').onclick=guiaDepois;\n$('guiax').onclick=guiaDepois;",
      "$('guiadepois').onclick=function(){if(GUIA.obrig&&!GUIA.modoAparelho){sair();return;}guiaDepois();};\n"
      "$('guiax').onclick=guiaDepois;")

# 10. Com o APP aberto: volta ao trazer a aba para frente e a cada 10 min
troca("document.addEventListener('visibilitychange',function(){\n"
      "  if(!document.hidden&&GUIA.aberto&&sessTok())guiaCarregar().then(guiaRender).catch(function(){});\n"
      "});",
      "document.addEventListener('visibilitychange',function(){\n"
      "  if(!document.hidden&&GUIA.aberto&&sessTok())guiaCarregar().then(guiaRender).catch(function(){});\n"
      "  if(!document.hidden)guiaReconferir();\n"
      "});\n"
      "function guiaReconferir(){\n"
      "  if(!GUIA.autoOk||GUIA.aberto||!sessTok()||navigator.onLine===false||document.hidden)return;\n"
      "  guiaCarregar().then(function(){if(!GUIA.aberto&&!guiaCompleto())guiaAbrir(false);}).catch(function(){});\n"
      "}\n"
      "setInterval(guiaReconferir,600000);")

open(f, 'w', encoding='utf-8').write(s)
print('ok: guia obrigatório aplicado')
