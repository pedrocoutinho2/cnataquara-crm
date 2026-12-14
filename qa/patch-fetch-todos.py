# Paginação das leituras de lista (14/12/2026). Rede.
# O PostgREST corta em 1.000 linhas por resposta; leitura de lista de crm_leads e filhas passa por fetchTodos.
P='index.html'
s=open(P,encoding='utf-8').read()
def rep(old,new,n=1):
    global s
    assert s.count(old)==n,(s.count(old),old[:90])
    s=s.replace(old,new)

rep("""  const t=await r.text();
  return t?JSON.parse(t):null;
}
""","""  const t=await r.text();
  return t?JSON.parse(t):null;
}
/* Leitura de lista paginada (14/12/2026). O PostgREST corta em 1.000 linhas por resposta e corta calado:
   toda leitura de lista (crm_leads e filhas: crm_leads_interacoes, crm_leads_etapas, crm_tarefas...) passa
   por aqui. Pagina com limit/offset em ordem estável (o order do path + id) até vir página incompleta.
   Cada página passa pelo api(), que põe o filtro de unidade. limit= no path vira teto do total. */
async function fetchTodos(path,pagina){
  pagina=pagina||1000;
  const q=path.indexOf('?'),base=q<0?path:path.slice(0,q);
  let teto=Infinity,ordem='';
  const partes=(q<0?[]:path.slice(q+1).split('&')).filter(function(p){
    if(!p)return false;
    if(p.indexOf('limit=')===0){teto=Number(p.slice(6))||Infinity;return false;}
    if(p.indexOf('offset=')===0)return false;
    if(p.indexOf('order=')===0){ordem=p.slice(6);return false;}
    return true;
  });
  if(!/(^|,)id(\\.|,|$)/.test(ordem))ordem=(ordem?ordem+',':'')+'id.asc';
  partes.push('order='+ordem);
  let out=[],off=0;
  while(out.length<teto){
    const n=Math.min(pagina,teto-out.length);
    const r=(await api(base+'?'+partes.join('&')+'&limit='+n+'&offset='+off))||[];
    out=out.concat(r);
    if(r.length<n)break;
    off+=r.length;
  }
  return out;
}
""")
R=[
 "DATA[tab]=await api('/'+cfg.table+'?select=*&order=nome.asc');",
 "const rows=await api('/crm_tarefas?select=*&order=data_prevista.asc');",
 "const rows=await api('/'+ac.table+'?select=id,nome,whatsapp,",
 "try{ tr=await api('/crm_tarefas?select=*,crm_leads(nome,whatsapp,etapa)&'+qs); }",
 "tr=await api('/crm_tarefas?select=*&'+qs);",
 "const exp=await api('/crm_leads?select=id,nome,whatsapp,responsavel&etapa=eq.experimental');",
 "api('/crm_leads?select='+RELCOLS+'&order=data_entrada.desc'),",
 "api('/crm_leads_etapas?select=lead_id,etapa,data'),",
 "api('/crm_leads_interacoes?select=lead_id,data,autor,tipo,efetivo,motivo_nao_efetivo&order=data.desc&limit=6000'),",
 "api('/crm_interacoes?select=escola_id,empresa_id,data,autor,tipo,efetivo,motivo_nao_efetivo&order=data.desc&limit=6000')",
 "var ns=await api('/crm_leads_interacoes?select=lead_id,nota&order=data.desc&limit=8000');",
 "const rows=await api('/crm_leads?select=id,nome,whatsapp,responsavel,curso,etapa,proximo_atendimento,",
 "api('/crm_leads?select=acao_id&acao_id=not.is.null'),",
 "MX.rows=(await api('/crm_leads?select=id,nome,nome_aluno,",
]
for a in R:
    rep(a,a.replace("api(","fetchTodos(",1))
open(P,'w',encoding='utf-8').write(s)
print('ok',len(R))
