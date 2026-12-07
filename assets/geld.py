"""Gera o ícone do Geld: coruja-banqueira de monóculo, estilo ilustração detalhada.

Os detalhes repetitivos (penas, linhas radiais do disco facial) são gerados aqui.
Uso: python3 assets/geld.py  -> assets/geld.svg (depois renderizar para PNG 640x640)
"""
import math
import re
import random
from pathlib import Path

random.seed(11)
CX = 320


def espelha(d: str) -> str:
    """Espelha um path com coordenadas absolutas (M/L/C/Q/Z) em torno de x=320."""
    out, is_x = [], True
    for tok in re.findall(r"[A-Za-z]|-?\d+(?:\.\d+)?", d):
        if tok.isalpha():
            out.append(tok)
            is_x = True
            continue
        v = float(tok)
        out.append(f"{2 * CX - v:g}" if is_x else f"{v:g}")
        is_x = not is_x
    return " ".join(out)


def par(d, **attrs):
    a = " ".join(f'{k.replace("_", "-")}="{v}"' for k, v in attrs.items())
    return f'<path d="{d}" {a}/>\n<path d="{espelha(d)}" {a}/>\n'


svg = []
add = svg.append

add("""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width="640" height="640">
<defs>
  <radialGradient id="fundo" cx="50%" cy="40%" r="70%">
    <stop offset="0" stop-color="#1b5c50"/><stop offset=".6" stop-color="#0d3530"/><stop offset="1" stop-color="#051a17"/>
  </radialGradient>
  <linearGradient id="cabeca" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#8a6647"/><stop offset=".5" stop-color="#6b4c33"/><stop offset="1" stop-color="#4a3322"/>
  </linearGradient>
  <radialGradient id="disco" cx="50%" cy="45%" r="60%">
    <stop offset="0" stop-color="#f3e8d0"/><stop offset=".65" stop-color="#d9c6a0"/><stop offset="1" stop-color="#a88c64"/>
  </radialGradient>
  <radialGradient id="iris" cx="45%" cy="40%" r="60%">
    <stop offset="0" stop-color="#fff1a8"/><stop offset=".45" stop-color="#ffbf2e"/><stop offset=".85" stop-color="#e07a0c"/><stop offset="1" stop-color="#9c4a06"/>
  </radialGradient>
  <linearGradient id="bico" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#f1e2bd"/><stop offset=".5" stop-color="#b8945a"/><stop offset="1" stop-color="#5e4423"/>
  </linearGradient>
  <linearGradient id="peito" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#e8d8b6"/><stop offset="1" stop-color="#b39a72"/>
  </linearGradient>
  <linearGradient id="asa" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6b4c33"/><stop offset="1" stop-color="#33231a"/>
  </linearGradient>
  <linearGradient id="ouro" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#fff3b0"/><stop offset=".4" stop-color="#ffcf4a"/><stop offset="1" stop-color="#b8740f"/>
  </linearGradient>
  <filter id="sombra" x="-20%" y="-20%" width="140%" height="140%">
    <feDropShadow dx="0" dy="12" stdDeviation="14" flood-color="#000" flood-opacity=".5"/>
  </filter>
  <filter id="brilho" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="10"/></filter>
""")

# Formas principais (metade esquerda; a direita é espelhada)
CABECA = ("M320 150 C292 150 266 140 246 122 L198 62 L210 112 L170 92 L194 142 "
          "C160 172 140 222 142 282 C144 342 182 394 242 414 C272 424 300 428 320 430 "
          "C340 428 368 424 398 414 C458 394 496 342 498 282 C500 222 480 172 446 142 "
          "L470 92 L430 112 L442 62 L394 122 C374 140 348 150 320 150 Z")
CORPO = "M96 660 C90 540 130 420 220 372 L420 372 C510 420 550 540 544 660 Z"
PEITO = "M200 660 C196 560 236 460 320 440 C404 460 444 560 440 660 Z"
add(f'<clipPath id="clipPeito"><path d="{PEITO}"/></clipPath>\n')
add(f'<clipPath id="clipCab"><path d="{CABECA}"/></clipPath>\n')
add("</defs>\n")

# Fundo + aro dourado (moeda)
add('<rect width="640" height="640" fill="url(#fundo)"/>\n')
add('<circle cx="320" cy="320" r="296" fill="none" stroke="#e3b649" stroke-width="3" opacity=".45"/>\n')
add('<circle cx="320" cy="320" r="284" fill="none" stroke="#e3b649" stroke-width="1.5" opacity=".25"/>\n')
add('<ellipse cx="320" cy="250" rx="190" ry="150" fill="#3fbf9c" opacity=".18" filter="url(#brilho)"/>\n')

add('<g filter="url(#sombra)">\n')
# Corpo e asas
add(f'<path d="{CORPO}" fill="url(#asa)"/>\n')
for lado in (1, -1):
    for i in range(6):
        x0 = 210 - i * 18
        y0 = 400 + i * 34
        d = (f"M{x0} {y0} C{x0 - 40} {y0 + 30} {x0 - 60} {y0 + 90} {x0 - 54} {y0 + 150} "
             f"C{x0 - 30} {y0 + 110} {x0 - 6} {y0 + 60} {x0 + 14} {y0 + 30} Z")
        if lado == -1:
            d = espelha(d)
        add(f'<path d="{d}" fill="#5a3f2a" stroke="#2a1c12" stroke-width="3" stroke-linejoin="round"/>\n')
        hl = f"M{x0 - 4} {y0 + 12} C{x0 - 34} {y0 + 42} {x0 - 48} {y0 + 90} {x0 - 46} {y0 + 128}"
        if lado == -1:
            hl = espelha(hl)
        add(f'<path d="{hl}" fill="none" stroke="#9a7650" stroke-width="2.5" opacity=".6" stroke-linecap="round"/>\n')

# Peito com escamas de penas
add(f'<path d="{PEITO}" fill="url(#peito)"/>\n<g clip-path="url(#clipPeito)">\n')
for row, y in enumerate(range(452, 680, 22)):
    off = 0 if row % 2 == 0 else 15
    for x in range(170 + off, 480, 30):
        j = random.uniform(-2, 2)
        add(f'<path d="M{x - 13 + j} {y} Q{x + j} {y + 16} {x + 13 + j} {y}" fill="none" stroke="#6e4f33" '
            f'stroke-width="3" stroke-linecap="round" opacity="{0.55 + row * 0.03:.2f}"/>\n')
        add(f'<path d="M{x - 3 + j} {y + 2} L{x + j} {y + 9} L{x + 3 + j} {y + 2}" fill="#5a3f2a" opacity=".55"/>\n')
add("</g>\n")

# Cabeça
add(f'<path d="{CABECA}" fill="url(#cabeca)" stroke="#24180f" stroke-width="5" stroke-linejoin="round"/>\n')
add('</g>\n<g clip-path="url(#clipCab)">\n')
# facetas e mechas de pena na cabeça
add(par("M246 122 L198 62 L210 112 L170 92 L194 142 L232 150 Z", fill="#9c7553", opacity=".55"))
add(par("M320 150 C292 150 266 140 246 122 L258 168 L320 196 Z", fill="#a47d59", opacity=".35"))
for i in range(26):
    x = random.uniform(160, 300)
    y = random.uniform(150, 230)
    L = random.uniform(10, 22)
    add(par(f"M{x:.1f} {y:.1f} L{x - L * 0.4:.1f} {y + L:.1f}", stroke="#3b2818", stroke_width="2",
            stroke_linecap="round", opacity=".45", fill="none"))
add("</g>\n")


# Discos faciais com linhas radiais
def disco(cx, cy, rx, ry, flip):
    d = (f"M{cx} {cy - ry} C{cx + rx * 0.62} {cy - ry} {cx + rx} {cy - ry * 0.5} {cx + rx} {cy + ry * 0.05} "
         f"C{cx + rx} {cy + ry * 0.62} {cx + rx * 0.5} {cy + ry} {cx} {cy + ry} "
         f"C{cx - rx * 0.6} {cy + ry} {cx - rx} {cy + ry * 0.55} {cx - rx} {cy} "
         f"C{cx - rx} {cy - ry * 0.55} {cx - rx * 0.6} {cy - ry} {cx} {cy - ry} Z")
    out = f'<path d="{d}" fill="url(#disco)" stroke="#2a1c12" stroke-width="7"/>\n'
    out += f'<clipPath id="cd{flip}"><path d="{d}"/></clipPath><g clip-path="url(#cd{flip})">\n'
    for k in range(56):
        a = k / 56 * 2 * math.pi
        r1, r2 = 60, max(rx, ry) + 10
        x1, y1 = cx + math.cos(a) * r1, cy + math.sin(a) * r1
        x2, y2 = cx + math.cos(a) * r2, cy + math.sin(a) * r2
        out += (f'<path d="M{x1:.1f} {y1:.1f} L{x2:.1f} {y2:.1f}" stroke="#8a6c48" stroke-width="1.6" '
                f'opacity="{random.uniform(.35, .6):.2f}"/>\n')
    out += "</g>\n"
    return out


add(disco(252, 290, 96, 92, 0))
add(disco(388, 290, 96, 92, 1))

# Olhos
for cx, cy in ((252, 292), (388, 288)):
    add(f'<circle cx="{cx}" cy="{cy}" r="56" fill="#2a1c12"/>\n')
    add(f'<circle cx="{cx}" cy="{cy}" r="50" fill="url(#iris)"/>\n')
    for k in range(36):
        a = k / 36 * 2 * math.pi
        add(f'<path d="M{cx + math.cos(a) * 28:.1f} {cy + math.sin(a) * 28:.1f} L{cx + math.cos(a) * 47:.1f} '
            f'{cy + math.sin(a) * 47:.1f}" stroke="#c9620a" stroke-width="1.4" opacity=".45"/>\n')
    add(f'<circle cx="{cx}" cy="{cy}" r="25" fill="#0b0705"/>\n')
    add(f'<ellipse cx="{cx - 16}" cy="{cy - 18}" rx="12" ry="8" fill="#fff" opacity=".95" transform="rotate(-30 {cx - 16} {cy - 18})"/>\n')
    add(f'<circle cx="{cx + 18}" cy="{cy + 16}" r="4" fill="#fff" opacity=".7"/>\n')

# Pálpebra pesada no olho esquerdo (olhar desconfiado)
add('<path d="M194 286 C200 240 300 236 310 282 C280 268 228 268 194 286 Z" fill="#5e432c" stroke="#24180f" stroke-width="5" stroke-linejoin="round"/>\n')
# Sobrancelhas de penas: esquerda franzida, direita levantada
add('<path d="M168 230 L216 226 L300 262 L318 292 L282 262 L214 240 Z" fill="#3b2818" stroke="#24180f" stroke-width="3" stroke-linejoin="round"/>\n')
add('<path d="M472 206 L424 196 L338 222 L322 270 L352 236 L428 214 Z" fill="#3b2818" stroke="#24180f" stroke-width="3" stroke-linejoin="round"/>\n')

# Monóculo de ouro no olho direito + corrente
add('<circle cx="388" cy="288" r="66" fill="none" stroke="#24180f" stroke-width="14"/>\n')
add('<circle cx="388" cy="288" r="66" fill="none" stroke="url(#ouro)" stroke-width="8"/>\n')
add('<path d="M352 250 A52 52 0 0 1 430 252" fill="none" stroke="#fff" stroke-width="4" opacity=".35" stroke-linecap="round"/>\n')
chain = []
for i in range(14):
    t = i / 13
    x = 440 + 50 * t + 10 * math.sin(t * math.pi)
    y = 336 + 160 * t ** 1.2
    chain.append((x, y))
for x, y in chain:
    add(f'<ellipse cx="{x:.1f}" cy="{y:.1f}" rx="5.5" ry="4" fill="url(#ouro)" stroke="#24180f" stroke-width="2"/>\n')

# Bico
add('<path d="M320 312 C300 326 296 362 308 392 C312 402 316 410 320 416 C324 410 328 402 332 392 C344 362 340 326 320 312 Z" fill="url(#bico)" stroke="#24180f" stroke-width="5" stroke-linejoin="round"/>\n')
add('<path d="M314 326 C306 342 306 366 312 386" fill="none" stroke="#fffaf0" stroke-width="3" opacity=".7" stroke-linecap="round"/>\n')
# cerdas em cima do bico
add(par("M320 312 L304 300 L312 318 Z", fill="#3b2818"))

add("</svg>\n")
Path(__file__).with_name("geld.svg").write_text("".join(svg))
print("ok")
