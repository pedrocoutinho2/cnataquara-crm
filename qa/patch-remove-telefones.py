# Remove Operação › Telefones do Box (decisão do Pedro, 14/12/2026). Rede.
# O número novo da pesquisa já vira demanda da secretaria com o número dentro, e concluir a demanda
# dá a baixa no banco (migração 20261214172713). As RPCs pesq_crm_telefones e pesq_crm_telefone_feito
# ficam no banco, sem chamada do front. O módulo pesquisa_tel fica sem uso.
import re
P = 'index.html'
s = open(P, encoding='utf-8').read()


def rep(old, new, n=1):
    global s
    assert s.count(old) == n, (s.count(old), old[:90])
    s = s.replace(old, new)


# menu
i = s.index('      <a data-t="telefones" ')
j = s.index('</a>\n', i) + len('</a>\n')
assert s.count('<a data-t="telefones"') == 1
s = s[:i] + s[j:]

# roteamento, grupos, títulos, permissão e ordem
rep("  if(t==='telefones'){openTelefones();return;}\n", "")
rep("pesquisa:'gestao',telefones:'operacao',indicacoes:'comercial'};", "pesquisa:'gestao',indicacoes:'comercial'};")
rep("pesquisa:'Pesquisa de satisfação',telefones:'Telefones para atualizar',indicacoes:'Indicações'};",
    "pesquisa:'Pesquisa de satisfação',indicacoes:'Indicações'};")
rep("pesquisa:'pesquisa',telefones:'pesquisa_tel',indicacoes:'indicacoes'};", "pesquisa:'pesquisa',indicacoes:'indicacoes'};")
rep("'race','indicacoes','telefones','relatorios',", "'race','indicacoes','relatorios',")

# comentários de cabeçalho
rep("/* ===== Pesquisa de satisfacao, Telefones e Indicacoes (08/12/2026) ===== */",
    "/* ===== Pesquisa de satisfacao e Indicacoes (08/12/2026) ===== */")
rep("   Gestão › Pesquisa (pesquisa) · Operação › Telefones (pesquisa_tel) · Comercial › Indicações (indicacoes).\n"
    "   Prefixos: ps* painel, pt* telefones, pi* indicações. Patch de origem: qa/patch-pesquisa.py. */",
    "   Gestão › Pesquisa (pesquisa) · Comercial › Indicações (indicacoes).\n"
    "   Prefixos: ps* painel, psr* respostas, pi* indicações. Patch de origem: qa/patch-pesquisa.py.\n"
    "   Operação › Telefones saiu em 14/12/2026: o número novo vai dentro da demanda da secretaria. */")

# badge
rep("/* ---------- badges do menu: descontos a aplicar e telefones pendentes ---------- */",
    "/* ---------- badge do menu: descontos a aplicar ---------- */")
rep("function psBadgeTel(L){psNb('nbTelefones',(L||[]).filter(function(x){return !x.atualizado_em;}).length);}\n", "")
rep("  if(podeVer('pesquisa_tel')){try{psBadgeTel(await mtRpc('pesq_crm_telefones',{p_pendentes:true}));}catch(e){}}\n", "")

# a tela inteira
i = s.index("/* =============================== Operação › Telefones =============================== */\n")
j = s.index("/* =============================== Comercial › Indicações =============================== */")
assert s.count("Operação › Telefones ====") == 1
s = s[:i] + s[j:]

for resto in ('pesq_crm_telefone', 'openTelefones', 'ptRender', 'ptMarcar', 'psBadgeTel', 'nbTelefones', "data-t=\"telefones\"", "'telefones'"):
    assert resto not in s, resto

open(P, 'w', encoding='utf-8').write(s)
print('ok')
