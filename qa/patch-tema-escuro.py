#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Tema escuro no CRM, com botao de alternar no cabecalho (04/12/2026).

Como funciona
- O bloco CNA-DS do :root NAO e' tocado. O tema escuro e' um segundo conjunto
  de tokens em html[data-theme="dark"], dentro de @media screen (impressao
  continua clara).
- Tokens novos so do CRM (fora do bloco DS): --blueSolid, --redSolid,
  --redDarkSolid, --okSolid, --warnSolid, --graySolid, --solid, --lineBlue,
  --lineOk. No claro valem exatamente o que valiam antes. No escuro separam
  "cor de texto" (mais clara, para ler sobre fundo escuro) de "cor de fundo
  com texto branco" (mais escura, para o branco continuar legivel).
- Hex fixo dentro do <style> virou token (so dentro do <style>, regra do
  padrao-ui-crm). Tons pasteis quase iguais foram unificados no token mais
  proximo: no claro a diferenca e' de 1 a 3 pontos de RGB.
- Preferencia salva no navegador (localStorage 'crm_tema'). Sem escolha
  salva, segue o tema do sistema operacional. Um <script> curto no <head>
  aplica o tema antes de pintar, para nao piscar branco.

Uso: python3 qa/patch-tema-escuro.py index.html
"""
import io, re, sys

SRC = sys.argv[1]
s = io.open(SRC, encoding='utf-8').read()
assert 'data-theme' not in s, 'patch ja aplicado'


def rep(old, new, n=1):
    global s
    c = s.count(old)
    assert c == n, (old[:60], c)
    s = s.replace(old, new)


# ---------- 1. tokens do CRM (fora do bloco DS) ----------
rep("--off:#8A8A8E; --colBg:#EFEFF2; --tintRed:#FFF7F9; --grayLine:#E4E4E7;\n}",
    "--off:#8A8A8E; --colBg:#EFEFF2; --tintRed:#FFF7F9; --grayLine:#E4E4E7;\n"
    "  /* fundo solido com texto branco: no claro = a propria cor; no escuro, mais fechado */\n"
    "  --blueSolid:var(--blue); --redSolid:var(--red); --redDarkSolid:var(--redDark);\n"
    "  --okSolid:var(--ok); --warnSolid:var(--warn); --graySolid:var(--gray); --solid:var(--ink);\n"
    "  --lineBlue:#C9D6EE; --lineOk:#BFE3CC;\n"
    "}\n"
    "/* ===== Tema escuro (04/12/2026). So tela: a impressao continua clara. ===== */\n"
    "@media screen{\n"
    "html[data-theme=\"dark\"]{\n"
    "  color-scheme:dark;\n"
    "  --red:#FF4D6D; --redDark:#FF8FA3; --blue:#7AA2F7; --blueDark:#5B88E8;\n"
    "  --white:#1B1E25; --ink:#E9EAEE; --gray:#AEB3BD; --line:#2E333D; --surface:#121419;\n"
    "  --pastelRed:#3A1822; --pastelBlue:#1C2944;\n"
    "  --ok:#4CC47E; --okBg:#14301F; --warn:#F0A04B; --warnBg:#35250F;\n"
    "  --danger:#FF8FA3; --dangerBg:#3A1822; --dangerLine:#6A2A3A; --muted:#8C919B;\n"
    "  --onColorHover:rgba(0,0,0,.18); --onColorActive:rgba(0,0,0,.30);\n"
    "  --shadow-1:0 1px 2px rgba(0,0,0,.35); --shadow-2:0 2px 10px rgba(0,0,0,.40);\n"
    "  --shadow-3:0 8px 30px rgba(0,0,0,.50); --shadow-drawer:4px 0 24px rgba(0,0,0,.55);\n"
    "  --focus:#7AA2F7;\n"
    "  --off:#80858F; --colBg:#171A20; --tintRed:#241A1E; --grayLine:#2E333D;\n"
    "  --blueSolid:#2F5FC4; --redSolid:#D41A42; --redDarkSolid:#A30E2A;\n"
    "  --okSolid:#1F7F47; --warnSolid:#A85A0C; --graySolid:#5A606B; --solid:#3A404C;\n"
    "  --lineBlue:#2E3B57; --lineOk:#245238;\n"
    "}\n"
    "/* logo da franquia nao se recolore: ganha um selo claro */\n"
    "html[data-theme=\"dark\"] .logoImg{background:#FFFFFF;border-radius:var(--r-sm);padding:4px 7px;box-sizing:content-box}\n"
    "/* cores fixas que os graficos SVG passam como atributo */\n"
    "html[data-theme=\"dark\"] svg [stroke=\"#19408B\" i]{stroke:#7AA2F7}\n"
    "html[data-theme=\"dark\"] svg [fill=\"#19408B\" i]{fill:#7AA2F7}\n"
    "html[data-theme=\"dark\"] svg [stroke=\"#A30E2A\" i]{stroke:#FF8FA3}\n"
    "html[data-theme=\"dark\"] svg [fill=\"#A30E2A\" i]{fill:#FF8FA3}\n"
    "html[data-theme=\"dark\"] svg [stroke=\"#EDEDF1\" i]{stroke:#2E333D}\n"
    "html[data-theme=\"dark\"] svg [fill=\"#EDEDF1\" i]{fill:#2E333D}\n"
    "html[data-theme=\"dark\"] svg [style*=\"fill:#19408B\" i]{fill:#7AA2F7 !important}\n"
    "html[data-theme=\"dark\"] svg [style*=\"fill:#1B7A3D\" i]{fill:#4CC47E !important}\n"
    "html[data-theme=\"dark\"] svg [style*=\"fill:#A30E2A\" i]{fill:#FF8FA3 !important}\n"
    "/* campo sem fundo proprio: sem isto pega o cinza padrao do navegador. :where() = especificidade zero,\n"
    "   entao qualquer regra do CRM que ja define fundo continua valendo */\n"
    ":where(html[data-theme=\"dark\"]) :where(input:not([type=checkbox]):not([type=radio]):not([type=color]):not([type=range]),select,textarea){background-color:var(--white);color:var(--ink)}\n"
    "html[data-theme=\"dark\"] img{color-scheme:light}\n"
    "}\n"
    "/* botao de alternar tema */\n"
    ".temaBtn{width:34px;height:34px;flex:none;display:inline-grid;place-items:center;padding:0;cursor:pointer;"
    "border:1px solid var(--line);border-radius:var(--r-pill);background:var(--white);color:var(--gray)}\n"
    ".temaBtn:hover{color:var(--ink);border-color:var(--gray)}\n"
    ".temaBtn:focus-visible{outline:2px solid var(--focus);outline-offset:2px}\n"
    ".temaBtn svg{width:17px;height:17px;display:block}\n"
    ".temaBtn .ic-sol{display:none}\n"
    "html[data-theme=\"dark\"] .temaBtn .ic-sol{display:block}\n"
    "html[data-theme=\"dark\"] .temaBtn .ic-lua{display:none}")

# ---------- 1b. cores de dado (graficos, legendas, ranking, metas) no escuro ----------
# As cores de serie vem do JS (GPAL, RAMPA, FUNIL, CANAL_INFO, RCCOR...) e sao dado,
# nao estilo: o JS nao muda. No escuro, CSS troca as que ficariam escuras demais
# sobre o card (contraste < 3:1), sempre igual no grafico e na legenda.
SERIE = {'#19408B': '#7AA2F7', '#1B7A3D': '#4CC47E', '#1E7A46': '#4CC47E', '#A30E2A': '#FF8FA3',
         '#2C5AB5': '#6B93E6', '#7A3E9D': '#B07BD6', '#0E7490': '#2BA3C4', '#C2410C': '#F06A2E',
         '#5A5A5A': '#9AA0AA', '#B45309': '#E08A3C', '#8A6D3B': '#B8955A', '#E6143C': '#FF4D6D',
         '#D6D6DB': '#6E7480',
         # RAMPA do ranking: no escuro o lider continua sendo o mais visivel
         '#3F63A6': '#6A8FDC', '#6883BF': '#5A7CC0', '#93A7D4': '#4B68A3', '#B9C6E4': '#3E5686',
         '#D3DBEB': '#33466B', '#E2E7F2': '#2B3953'}
# faixas da regua de metas (fundo claro -> forte); no escuro, escuro -> forte
FAIXA = {'#E4E4E7': '#262A33', '#EAF0FA': '#1C2944', '#D3DFF3': '#22355A', '#B7CBEC': '#2B4677',
         '#8FADDE': '#375A99', '#6F94D2': '#4670BD'}
D = 'html[data-theme="dark"] '
css_dado = ['/* cores de dado: ver qa/patch-tema-escuro.py (SERIE, FAIXA) */']
for a, b in SERIE.items():
    css_dado.append(D + 'svg [fill="%s" i]{fill:%s}' % (a, b))
    css_dado.append(D + 'svg [stroke="%s" i]{stroke:%s}' % (a, b))
    css_dado.append(D + 'svg [style*="fill:%s" i]{fill:%s !important}' % (a, b))
    css_dado.append(D + ':is(i,.chdot,.ldot2,.mthbar>div)[style*="background:%s" i]{background:%s !important}' % (a, b))
    css_dado.append(D + ':is([style^="color:%s" i],[style*=";color:%s" i],[style*=" color:%s" i]){color:%s !important}' % (a, a, a, b))
for a, b in FAIXA.items():
    css_dado.append(D + '.mttrack .bd[style*="background:%s" i]{background:%s !important}' % (a, b))
css_dado.append(D + '.mthbar>div[style*="background:#B7CBEC" i]{background:#5B7FC4 !important}')
CSS_DADO = '\n'.join(css_dado) + '\n'
rep("/* logo da franquia nao se recolore: ganha um selo claro */",
    CSS_DADO + "/* logo da franquia nao se recolore: ganha um selo claro */")

# rosca com 100% num item so: .carc pintava o anel de branco por cima do atributo
# stroke (bug antigo: no claro o anel sumia). O contorno branco e' so para separar
# fatias (path); o circulo cheio usa a propria cor.
rep(".carc{stroke:#fff;stroke-width:2;cursor:pointer}",
    ".carc{cursor:pointer}\npath.carc{stroke:var(--white);stroke-width:2}")
rep(".cpt{stroke:#fff;stroke-width:1.4}", ".cpt{stroke:var(--white);stroke-width:1.4}")

# ---------- 2. hex fixo e fundos solidos dentro do <style> principal ----------
st0 = s.find('<style>') + len('<style>')
st1 = s.find('</style>', st0)
css = s[st0:st1]
marca = '/* ===== Tema escuro'
i_dark = css.find(marca)
i_fim = css.find('html[data-theme="dark"] .temaBtn .ic-lua{display:none}') + 60
head_css, bloco_tema, resto = css[:i_dark], css[i_dark:i_fim], css[i_fim:]

BG = {'#fff': 'white', '#ffffff': 'white',
      '#f7f7f9': 'surface', '#fcfcfd': 'surface', '#f4f4f6': 'surface', '#f2efea': 'surface',
      '#fdecef': 'pastelRed', '#fdeef2': 'pastelRed', '#fff4f7': 'tintRed', '#fdf6f7': 'tintRed',
      '#eaf0fa': 'pastelBlue', '#edf2fb': 'pastelBlue', '#efeff2': 'colBg',
      '#e9f5ee': 'okBg', '#f0faf4': 'okBg', '#e8f7ee': 'okBg', '#f4fbf7': 'okBg', '#f1faf5': 'okBg',
      '#dcf3e4': 'okBg', '#effaf6': 'okBg', '#f3faf6': 'okBg', '#e4f4ea': 'okBg',
      '#fff3d6': 'warnBg', '#a30e2a': 'redDarkSolid'}
FG = {'#5a5a5a': 'gray', '#8a8a8e': 'muted', '#19408b': 'blue', '#a30e2a': 'redDark',
      '#1a1a1a': 'ink', '#1e7a46': 'ok'}
BD = {'#e4e4e7': 'line', '#c9d6ee': 'lineBlue', '#c9d3e8': 'lineBlue',
      '#bfe3cc': 'lineOk', '#b7e4d6': 'lineOk'}
OUTRO = {('stroke', '#ededf1'): 'line', ('fill', '#8a8a8e'): 'muted'}
SOLID = {'blue': 'blueSolid', 'red': 'redSolid', 'redDark': 'redDarkSolid', 'ok': 'okSolid',
         'warn': 'warnSolid', 'gray': 'graySolid'}
cont = {'hex': 0, 'solid': 0, 'onColor': 0}
HEX = re.compile(r'#[0-9A-Fa-f]{6}\b|#[0-9A-Fa-f]{3}\b')


def troca_hex(prop, val):
    def f(m):
        h = m.group(0).lower()
        if prop in ('background', 'background-color'):
            t = BG.get(h)
        elif prop == 'color':
            t = FG.get(h)
        elif prop.startswith('border'):
            t = BD.get(h)
        else:
            t = OUTRO.get((prop, h))
        if t:
            cont['hex'] += 1
            return 'var(--%s)' % t
        return m.group(0)
    return HEX.sub(f, val)


def regra(m):
    sel, body = m.group(1), m.group(2)
    if ':root' in sel:
        return m.group(0)
    decls = re.findall(r'([a-z-]+)(\s*:\s*)([^;]*)', body)
    texto_branco = bool(re.search(r'(?<![-\w])color\s*:\s*(var\(--white\)|var\(--onColor\)|#fff\b|#ffffff)', body, re.I))
    # tokens usados como fundo solido nesta regra
    usados = set()
    for p, _, v in decls:
        if p in ('background', 'background-color'):
            for t in re.findall(r'var\(--(blue|red|redDark|ok|warn|gray|ink)\)', v):
                usados.add(t)

    def d(mm):
        p, sep, v = mm.group(1), mm.group(2), mm.group(3)
        v2 = troca_hex(p, v)
        if p == 'color' and re.fullmatch(r'\s*var\(--white\)\s*(!important)?\s*', v2):
            v2 = v2.replace('var(--white)', 'var(--onColor)'); cont['onColor'] += 1
        if p in ('background', 'background-color') or (p in ('border-color', 'border') and usados):
            for t in list(usados):
                if t == 'ink':
                    if not texto_branco or p not in ('background', 'background-color', 'border-color'):
                        continue
                    alvo = 'solid'
                else:
                    alvo = SOLID[t]
                n = v2.count('var(--%s)' % t)
                if n:
                    v2 = v2.replace('var(--%s)' % t, 'var(--%s)' % alvo); cont['solid'] += n
        return p + sep + v2
    body2 = re.sub(r'([a-z-]+)(\s*:\s*)([^;]*)', d, body)
    return sel + '{' + body2 + '}'


def processa(txt):
    return re.sub(r'([^{}]*)\{([^{}]*)\}', regra, txt)

css2 = processa(head_css) + bloco_tema + processa(resto)
s = s[:st0] + css2 + s[st1:]
print('CSS:', cont)

# ---------- 3. cor de texto inline no JS (so dentro de style="...") ----------
js0 = s.find('<script>')
js = s[js0:]
n_js = [0]
def inl(m):
    t = re.sub(r'color:#(A30E2A|19408B)\b',
               lambda k: 'color:var(--%s)' % ('redDark' if k.group(1).upper() == 'A30E2A' else 'blue'), m.group(0))
    if t != m.group(0): n_js[0] += 1
    return t
js = re.sub(r'style="[^"]*"', inl, js)
s = s[:js0] + js
print('JS inline:', n_js[0])

# ---------- 4. aplica o tema antes de pintar ----------
rep('<meta name="viewport" content="width=device-width, initial-scale=1.0">\n',
    '<meta name="viewport" content="width=device-width, initial-scale=1.0">\n'
    '<script>/* tema claro/escuro: aplica antes de pintar. Ver "Tema claro/escuro" no script principal. */'
    '(function(){var t=null;try{t=localStorage.getItem(\'crm_tema\');}catch(e){}'
    'if(t!==\'dark\'&&t!==\'light\'){t=(window.matchMedia&&matchMedia(\'(prefers-color-scheme: dark)\').matches)?\'dark\':\'light\';}'
    'document.documentElement.setAttribute(\'data-theme\',t);})();</script>\n')

# ---------- 5. botao no cabecalho ----------
ICONES = ('<svg class="ic-lua" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20.2 14.6A8.4 8.4 0 0 1 9.4 3.8a8.4 8.4 0 1 0 10.8 10.8Z"/></svg>'
          '<svg class="ic-sol" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.6v2.2M12 19.2v2.2M2.6 12h2.2M19.2 12h2.2M5.4 5.4l1.6 1.6M17 17l1.6 1.6M5.4 18.6 7 17M17 7l1.6-1.6"/></svg>')
rep('  <div class="hright">\n    <button class="abtn" id="abtn"',
    '  <div class="hright">\n    <button class="temaBtn" id="temaBtn" type="button" aria-pressed="false" title="Usar tema escuro" aria-label="Usar tema escuro">'
    + ICONES + '</button>\n    <button class="abtn" id="abtn"')

# ---------- 6. comportamento ----------
rep("$('logout').onclick=sair;",
    "$('logout').onclick=sair;\n"
    "/* ===== Tema claro/escuro (04/12/2026) =====\n"
    "   Preferencia por navegador, em localStorage 'crm_tema' ('light' | 'dark').\n"
    "   Sem escolha salva, segue o sistema operacional e acompanha a troca dele.\n"
    "   O <script> do <head> aplica o tema antes de pintar; aqui ficam o botao e a escuta. */\n"
    "function temaAtual(){return document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light';}\n"
    "function aplicarTema(t,salvar){\n"
    "  document.documentElement.setAttribute('data-theme',t);\n"
    "  if(salvar){try{localStorage.setItem('crm_tema',t);}catch(e){}}\n"
    "  var b=$('temaBtn');if(!b)return;\n"
    "  var esc=t==='dark';b.setAttribute('aria-pressed',esc?'true':'false');\n"
    "  b.title=esc?'Usar tema claro':'Usar tema escuro';b.setAttribute('aria-label',b.title);\n"
    "}\n"
    "$('temaBtn').onclick=function(){aplicarTema(temaAtual()==='dark'?'light':'dark',true);};\n"
    "try{(function(){var mq=matchMedia('(prefers-color-scheme: dark)');\n"
    "  var f=function(e){var g=null;try{g=localStorage.getItem('crm_tema');}catch(_){}\n"
    "    if(g!=='dark'&&g!=='light')aplicarTema(e.matches?'dark':'light',false);};\n"
    "  if(mq.addEventListener)mq.addEventListener('change',f);else if(mq.addListener)mq.addListener(f);})();}catch(e){}\n"
    "aplicarTema(temaAtual(),false);")

io.open(SRC, 'w', encoding='utf-8').write(s)
print('ok')
