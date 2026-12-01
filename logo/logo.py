# Genera il logo "due pattini da corsa" come SVG. Ogni chiamata usa un prefisso diverso per gli id.
TEMI = {
  'notte': dict(f1='#1B2B48', f2='#0B1220', f3='#060A13', bordo='#2B3D5E', luce='#3DDC84',
                s1='#A6F7C8', s2='#3DDC84', s3='#0E8F4D', s4='#075C31', suola='#0A1322',
                t1='#EEF3FB', t2='#9AA7BD', t3='#4B5874', g1='#FFFFFF', g2='#B4C0D4', m1='#22314D', m2='#070B14', razza='#3DDC84', r2='#0A101C', mozzo1='#F4F8FF', mozzo2='#7C8AA6', scia='#3DDC84', ombra='#000000'),
  'giorno': dict(f1='#FFFFFF', f2='#EEF3F9', f3='#D5DEEA', bordo='#FFFFFF', luce='#3DDC84',
                s1='#7DEFB0', s2='#22C76E', s3='#0B8A49', s4='#06552D', suola='#0B1220',
                t1='#6C7A96', t2='#3A4865', t3='#18233A', g1='#34466A', g2='#0B1220', m1='#FFFFFF', m2='#C9D3E2', razza='#22C76E', r2='#0B1220', mozzo1='#FFFFFF', mozzo2='#93A0B8', scia='#22C76E', ombra='#1B2B48'),
  'verde': dict(f1='#74F0AC', f2='#2FCB78', f3='#12894A', bordo='#B7FAD3', luce='#FFFFFF',
                s1='#3A4E75', s2='#16233B', s3='#0B1220', s4='#05080F', suola='#05080F',
                t1='#FFFFFF', t2='#D7E0EE', t3='#8A97B3', g1='#FFFFFF', g2='#C3D0E0', m1='#22314D', m2='#070B14', razza='#FFFFFF', r2='#070B14', mozzo1='#FFFFFF', mozzo2='#9AA7BD', scia='#FFFFFF', ombra='#063D21'),
}

def pattino(p, t, vicino=True):
    """Un pattino da corsa stilizzato visto di lato, punta a destra: quattro ruote grandi e vicine,
    telaio sottile a traliccio, scarpa con collo, fibbia e lacci. Coordinate locali circa 8..338 x 24..204."""
    import math
    assi = (50, 132, 214, 296)
    razze = ' '.join(f'M0 0 L{22 * math.cos(math.radians(a)):.1f} {22 * math.sin(math.radians(a)):.1f}' for a in range(-90, 270, 60))
    ruote = ''.join(f"""
    <g transform="translate({x} 160)">
      <circle r="40" fill="url(#{p}gomma)"/>
      <circle r="38.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.5" stroke-width="1.5"/>
      <path d="M-33 14 A36 36 0 0 0 -9 34.7" fill="none" stroke="{t['m2']}" stroke-opacity="0.16" stroke-width="5" stroke-linecap="round"/>
      <circle r="25.5" fill="url(#{p}mozzoruota)"/>
      <path d="{razze}" stroke="{t['razza']}" stroke-width="4.4" stroke-linecap="round"/>
      <circle r="22.5" fill="none" stroke="{t['razza']}" stroke-width="2.6"/>
    </g>""" for x in assi)
    bulloni = ''.join(f'<circle cx="{x}" cy="160" r="9" fill="url(#{p}mozzo)"/><circle cx="{x}" cy="160" r="3.4" fill="{t["r2"]}"/>' for x in assi)
    lacci = ''.join(f'<path d="M{x} {y} l14 -11" stroke="#FFFFFF" stroke-opacity="0.9" stroke-width="3.4" stroke-linecap="round"/>' for x, y in ((184, 70), (203, 76), (222, 81), (241, 86)))
    return f"""
  <g>
    <ellipse cx="173" cy="203" rx="170" ry="8.5" fill="{t['ombra']}" opacity="{0.38 if vicino else 0.24}"/>
    {ruote}
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="M50 160 L296 160" stroke="{t['t3']}" stroke-width="7"/>
      <path d="M50 160 L88 122 L258 122 L296 160 M132 160 L118 122 M214 160 L228 122" stroke="url(#{p}telaio)" stroke-width="11"/>
      <path d="M90 119 L256 119" stroke="#FFFFFF" stroke-opacity="0.8" stroke-width="2.2"/>
    </g>
    {bulloni}
    <path d="M92 110 L136 110 L130 122 L98 122 Z M212 110 L260 110 L254 122 L218 122 Z" fill="{t['suola']}"/>
    <path d="M66 100 L296 100 Q307 101 304 109 Q302 113 295 113 L72 113 Q62 108 66 100 Z" fill="{t['suola']}"/>
    <path d="M72 104 C58 88 58 66 66 48 C70 34 72 22 78 12 C94 2 116 2 130 12 C134 26 140 40 150 50 C170 66 204 76 240 84 C266 90 288 94 298 99 C304 102 302 104 296 104 Z" fill="url(#{p}scarpa)"/>
    <path d="M72 104 C58 88 58 66 66 48 C70 34 72 22 78 12 C86 8 94 5 102 5 C90 30 86 72 100 104 Z" fill="{t['s4']}" opacity="0.5"/>
    <path d="M232 104 C240 94 256 89 274 90 C288 92 296 96 298 99 C304 102 302 104 296 104 Z" fill="{t['suola']}" opacity="0.92"/>
    <path d="M150 104 C186 95 220 95 234 104 Z" fill="{t['s4']}" opacity="0.35"/>
    <path d="M74 14 C90 1 118 1 134 13 L129 23 C114 14 92 14 79 24 Z" fill="{t['suola']}"/>
    <path d="M80 15 C94 6 114 6 128 15" fill="none" stroke="#FFFFFF" stroke-opacity="0.45" stroke-width="2" stroke-linecap="round"/>
    <path d="M68 70 C70 52 74 40 82 30" fill="none" stroke="#FFFFFF" stroke-opacity="0.6" stroke-width="5" stroke-linecap="round"/>
    <path d="M100 82 C124 76 146 64 162 48 L175 60 C156 78 130 92 105 97 Z" fill="{t['suola']}"/>
    <rect x="144" y="52" width="25" height="16" rx="3.5" transform="rotate(-38 156.5 60)" fill="url(#{p}mozzo)"/>
    <path d="M104 86 C126 81 144 71 158 58" fill="none" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1.8" stroke-linecap="round"/>
    {lacci}
  </g>"""

def logo(prefisso='a', tema='notte', lato=512, raggio=112, pieno=False):
    t = TEMI[tema]; p = prefisso
    sc = pattino(p, t)
    if pieno:
        return logo_pieno(p, t, lato)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{lato}" height="{lato}" role="img" aria-label="Neos Skate: due pattini da corsa">
  <defs>
    <linearGradient id="{p}fondo" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="{t['f1']}"/><stop offset="0.62" stop-color="{t['f2']}"/><stop offset="1" stop-color="{t['f3']}"/></linearGradient>
    <radialGradient id="{p}alone" cx="0.62" cy="0.42" r="0.6"><stop offset="0" stop-color="{t['luce']}" stop-opacity="0.34"/><stop offset="1" stop-color="{t['luce']}" stop-opacity="0"/></radialGradient>
    <linearGradient id="{p}lucido" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF" stop-opacity="0.22"/><stop offset="0.42" stop-color="#FFFFFF" stop-opacity="0"/></linearGradient>
    <linearGradient id="{p}scarpa" x1="0.1" y1="0" x2="0.55" y2="1"><stop offset="0" stop-color="{t['s1']}"/><stop offset="0.42" stop-color="{t['s2']}"/><stop offset="1" stop-color="{t['s3']}"/></linearGradient>
    <linearGradient id="{p}telaio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="{t['t1']}"/><stop offset="0.5" stop-color="{t['t2']}"/><stop offset="1" stop-color="{t['t3']}"/></linearGradient>
    <radialGradient id="{p}gomma" cx="0.34" cy="0.28" r="0.85"><stop offset="0" stop-color="{t['g1']}"/><stop offset="1" stop-color="{t['g2']}"/></radialGradient>
    <radialGradient id="{p}mozzoruota" cx="0.36" cy="0.3" r="0.8"><stop offset="0" stop-color="{t['m1']}"/><stop offset="1" stop-color="{t['m2']}"/></radialGradient>
    <radialGradient id="{p}mozzo" cx="0.35" cy="0.3" r="0.8"><stop offset="0" stop-color="{t['mozzo1']}"/><stop offset="1" stop-color="{t['mozzo2']}"/></radialGradient>
    <linearGradient id="{p}scia" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="{t['scia']}" stop-opacity="0"/><stop offset="1" stop-color="{t['scia']}" stop-opacity="0.9"/></linearGradient>
    <clipPath id="{p}taglio"><rect x="16" y="12" width="480" height="480" rx="{raggio}"/></clipPath>
  </defs>
  <rect x="16" y="24" width="480" height="480" rx="{raggio}" fill="{t['f3']}"/>
  <rect x="16" y="24" width="480" height="480" rx="{raggio}" fill="#000000" opacity="0.28"/>
  <rect x="16" y="12" width="480" height="480" rx="{raggio}" fill="url(#{p}fondo)"/>
  <g clip-path="url(#{p}taglio)">
    <rect x="16" y="12" width="480" height="480" fill="url(#{p}alone)"/>
    <g transform="translate(44 104) rotate(-11) scale(0.74)" opacity="0.5">
      <rect x="-190" y="92" width="230" height="7" rx="3.5" fill="url(#{p}scia)"/>
      <rect x="-130" y="118" width="170" height="5" rx="2.5" fill="url(#{p}scia)"/>
    </g>
    <g transform="translate(60 266) rotate(-17) scale(1.05)" opacity="0.75">
      <rect x="-170" y="88" width="215" height="8" rx="4" fill="url(#{p}scia)"/>
      <rect x="-120" y="112" width="160" height="6" rx="3" fill="url(#{p}scia)"/>
      <rect x="-80" y="66" width="110" height="5" rx="2.5" fill="url(#{p}scia)"/>
    </g>
    <g transform="translate(44 104) rotate(-11) scale(0.74)" opacity="0.94">{pattino(p, t, False)}</g>
    <g transform="translate(60 266) rotate(-17) scale(1.05)">{sc}</g>
    <rect x="16" y="12" width="480" height="240" fill="url(#{p}lucido)"/>
  </g>
  <rect x="17.5" y="13.5" width="477" height="477" rx="{raggio - 1.5}" fill="none" stroke="{t['bordo']}" stroke-opacity="0.9" stroke-width="3"/>
</svg>'''

def logo_pieno(p, t, lato):
    intero = logo(p, [k for k, v in TEMI.items() if v is t][0], lato, 112)
    defs = intero[intero.index('<defs>'):intero.index('</defs>') + 7].replace('<rect x="16" y="12" width="480" height="480" rx="112"/>', '<rect x="0" y="0" width="512" height="512"/>')
    dentro = intero[intero.index('<g clip-path'):intero.rindex('<rect x="17.5"')]
    dentro = dentro.replace('<rect x="16" y="12" width="480" height="480" fill="url(#' + p + 'alone)"/>', '').replace('<rect x="16" y="12" width="480" height="240" fill="url(#' + p + 'lucido)"/>', '')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{lato}" height="{lato}" role="img" aria-label="Neos Skate">
  {defs}
  <rect width="512" height="512" fill="url(#{p}fondo)"/>
  <rect width="512" height="512" fill="url(#{p}alone)"/>
  <g transform="translate(256 262) scale(0.78) translate(-268 -262)">{dentro}</g>
</svg>'''

if __name__ == '__main__':
    import sys
    for tema in TEMI:
        open(f'logo-{tema}.svg', 'w', encoding='utf-8').write(logo(tema[0], tema))
    open('logo-notte-pieno.svg', 'w', encoding='utf-8').write(logo('m', 'notte', 512, pieno=True))
    html = '<!doctype html><meta charset="utf-8"><body style="margin:0;background:#3a3f4a;display:flex;gap:24px;padding:24px;align-items:flex-end">' + ''.join(logo(f'{tm[0]}{i}', tm, lato) for i, (tm, lato) in enumerate([('notte', 512), ('giorno', 300), ('verde', 300), ('notte', 96), ('notte', 48)])) + '</body>'
    open('prova.html', 'w', encoding='utf-8').write(html)
