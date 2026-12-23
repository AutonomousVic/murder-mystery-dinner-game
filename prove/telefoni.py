#!/usr/bin/env python3
"""Gioca una partita di prova intera nel browser: quattro telefoni di ospiti e quello del Conte.

  npx wrangler pages dev site --d1 DB=prove --binding REGIA=anteprima-1926 --binding TEMPI=medio --port 8788
  pip install playwright && playwright install chromium
  python3 prove/telefoni.py [larghezza altezza] [cartella per le schermate]

Controlla che nessuna pagina dia errori, che niente esca dallo schermo in larghezza e che la partita arrivi alla classifica."""
import os, random, sys
from playwright.sync_api import sync_playwright

B, CHIAVE = 'http://127.0.0.1:8788', 'anteprima-1926'
W, H = (int(sys.argv[1]), int(sys.argv[2])) if len(sys.argv) > 2 else (390, 844)
OUT = sys.argv[3] if len(sys.argv) > 3 else None
errori, viste, rifiuti = [], set(), {}

def rifiuto(r):  # 409: il server dice di no a un tocco arrivato tardi (un rilancio già superato, per esempio). È previsto: si conta e basta.
    try: m = r.json().get('messaggio')
    except Exception: m = '?'
    rifiuti[m] = rifiuti.get(m, 0) + 1

def telefono(b, percorso, nome):
    g = b.new_context(viewport={'width': W, 'height': H}, is_mobile=True, has_touch=True, locale='it-IT').new_page()
    g.nome = nome
    g.on('pageerror', lambda e: errori.append(f'{nome}: {e}'))
    g.on('console', lambda m: m.type == 'error' and '409' not in m.text and errori.append(f'{nome}: {m.text}'))
    g.on('response', lambda r: r.status == 409 and rifiuto(r))
    g.goto(B + percorso); g.wait_for_timeout(700)
    return g

def guarda(g, cosa):
    largo = g.evaluate("() => [...document.querySelectorAll('.tavolo,.dentro,body')].filter(e => e.scrollWidth - e.clientWidth > 1).map(e => e.id || e.tagName)")
    if largo: errori.append(f'{g.nome}: {cosa} esce dallo schermo {largo}')
    if cosa not in viste:
        viste.add(cosa)
        if OUT: os.makedirs(OUT, exist_ok=True); g.screenshot(path=f'{OUT}/{len(viste):02d}-{g.nome}-{cosa}.png')

def c_e(g, sel): return g.locator('#app ' + sel).count() > 0
def tocca(g, sel, ms=250):
    try: g.locator('#app ' + sel).first.click(timeout=2500); g.wait_for_timeout(ms); return True
    except Exception: return False
def conferma(g):
    if g.locator('dialog[open]').count(): g.locator('dialog .btn:not(.due)').click(); g.wait_for_timeout(500)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=os.environ.get('CHROME') or None)
    k = telefono(b, '/conte-prova/', 'conte')
    k.fill('#pw', CHIAVE); tocca(k, '[type=submit]', 900)
    if c_e(k, '.arnesi'): tocca(k, '[data-vai=altro]'); tocca(k, '[data-a=chiudi_gioco]'); k.fill('#dom-campo', 'CHIUDI'); conferma(k); k.wait_for_timeout(500)
    tocca(k, '[data-a=prova_ospiti]', 400); conferma(k); k.wait_for_timeout(700)
    pin = [x.strip() for x in k.locator('.pinlista').all_text_contents()]; O = []
    assert len(pin) == 4, 'mancano i PIN degli ospiti finti'
    for i in range(4):
        g = telefono(b, '/prova/', f'ospite{i + 1}'); guarda(g, 'ritratti'); tocca(g, f'[data-id=p{i + 1}]')
        for n in pin[i]: tocca(g, f'[data-n="{n}"]', 60)
        O.append(g)
    tocca(k, '[data-a=apri_gioco]'); conferma(k); fine = False
    for giro in range(400):
        for g in random.sample(O, 4):
            if c_e(g, '[data-a=offri]'):
                guarda(g, 'asta')
                if random.random() < .4: tocca(g, '[data-a=offri]')
            elif c_e(g, '[data-a=apri-biglietto]'): guarda(g, 'biglietto'); tocca(g, '[data-a=apri-biglietto]'); guarda(g, 'biglietto-aperto'); tocca(g, '[data-a=letto]')
            elif c_e(g, '[data-a=brindisi]'):
                guarda(g, 'brindisi')
                if not c_e(g, '[data-tieni=brindisi]'): tocca(g, f'[data-s={random.choice(["verso", "brindo"])}]')
            elif c_e(g, '[data-a=messaggio]') and random.random() < .5: tocca(g, '[data-a=messaggio]'); guarda(g, 'messaggio')
            elif c_e(g, '[data-a=sospetto]') and not c_e(g, '.btn[disabled]:has-text("Hai votato")'): tocca(g, f'[data-a=sospetto] >> nth={random.randrange(2)}'); tocca(g, '[data-a=vota]'); guarda(g, 'voto')
            elif c_e(g, '[data-a=apri]'): tocca(g, '[data-a=apri]', 900); guarda(g, 'busta-letta'); (random.random() < .5 and tocca(g, '[data-a=svela]') and conferma(g)); tocca(g, '[data-vai=adesso]')
            elif random.random() < .12 and c_e(g, '.menu [data-vai=tavolo]'):
                tocca(g, '[data-vai=buste]'); guarda(g, 'buste'); tocca(g, '[data-vai=tavolo]'); guarda(g, 'tavolo'); tocca(g, f'[data-a=chi] >> nth={random.randrange(4)}'); guarda(g, 'persona')
                if tocca(g, '[data-a=accusa]') if c_e(g, '[data-a=accusa]') else False:
                    g.fill('#acc-testo', 'Nasconde qualcosa di grosso alla villa'); guarda(g, 'accusa'); tocca(g, '#acc-manda'); conferma(g); guarda(g, 'accusa-mandata')
                for s in ('[data-vai=tavolo]', '.menu [data-vai=adesso]', '[data-vai=adesso]'):
                    if c_e(g, s): tocca(g, s)
        if c_e(k, '.accusato'):
            tocca(k, '.accusato'); guarda(k, 'accusa-da-giudicare'); tocca(k, f'[data-a=giudica][data-g="{random.randrange(2)}"]' if c_e(k, '[data-g="1"]') else '[data-a=giudica]'); conferma(k)
        if c_e(k, '[data-a=premia]'):
            for i in range(3): tocca(k, f'[data-a=premia] >> nth={i}', 100)
            guarda(k, 'premi'); tocca(k, '.btn[data-a=premi]'); conferma(k)
        elif c_e(k, '.btn[data-a=passo]'): guarda(k, 'regia-' + (k.evaluate('() => SCH.chiave') or '')); tocca(k, '.btn[data-a=passo]', 400); conferma(k)
        elif c_e(k, '[data-a=chiudi_ora]') and random.random() < .3: tocca(k, '[data-a=chiudi_ora]'); conferma(k)
        elif c_e(k, 'h1:has-text("Vince")') or c_e(k, 'h1:has-text("Vincono")') or c_e(k, '.targa:has-text("finita")'): fine = True; break
        k.wait_for_timeout(500)
    O[0].wait_for_timeout(3000); guarda(O[0], 'classifica'); guarda(k, 'fine')
    if not fine: errori.append('la partita non è arrivata alla fine')
    if not c_e(O[0], '.fine li'): errori.append('ospite1: la classifica non si vede')
    b.close()
print(f'{W}x{H}: {len(viste)} schermate viste, {len(errori)} errori, tocchi rifiutati {rifiuti or 0}'); [print(' ', e) for e in errori[:20]]; sys.exit(bool(errori))
