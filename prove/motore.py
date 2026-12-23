"""Prove del motore: gioca partite intere via API contro un server locale e controlla
che ogni telefono veda solo quello che gli spetta.
Avvio del server (dalla cartella del repository):
  npx wrangler pages dev site --d1 DB=prove --binding REGIA=anteprima-1926 --binding TEMPI=veloce --port 8788
Poi:  python3 prove/motore.py [partite]"""
import json, random, re, sys, time, urllib.request, urllib.error
B = 'http://127.0.0.1:8788'; CHIAVE = 'anteprima-1926'; fatti = 0
def api(m, p, d=None, t=None):
    r = urllib.request.Request(B + p, method=m, data=None if d is None else json.dumps(d).encode())
    if d is not None: r.add_header('Content-Type', 'application/json')
    if t: r.add_header('Authorization', 'Bearer ' + t)
    try:
        with urllib.request.build_opener(urllib.request.ProxyHandler({})).open(r, timeout=30) as x: return x.status, json.loads(x.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read())
def ok(c, t):
    global fatti
    fatti += 1
    if not c: raise SystemExit('ERRORE: ' + t)
def chiavi(x, giu=''):
    if isinstance(x, dict):
        for k, v in x.items(): yield giu + '.' + k; yield from chiavi(v, giu + '.' + k)
    elif isinstance(x, list):
        for v in x: yield from chiavi(v, giu + '[]')

def controlla(tel, segreti):
    """Quello che un telefono non deve mai ricevere."""
    v = tel['v']; io = v['io']['pg']
    if v['fase'] not in ('finale',):
        for k in chiavi(v):
            ok(not re.search(r'giocatori\[\]\.(punti|totale|pos|segreto)|serata\[\]\.(proprietario|titolare|comp|salva|testo)', k), 'il telefono riceve ' + k)
        ok(not v.get('finale'), 'finale in anticipo')
        noti = {r['pg'] for r in v.get('buste', {}).get('rivelate', [])}
        letti = {m['testo'] for m in v.get('buste', {}).get('mie', []) if m.get('testo')}
        testo = json.dumps(v, ensure_ascii=False)
        for pg, s in segreti.items():
            if pg != io and pg not in noti and s not in letti: ok(s not in testo, 'segreto di %s sul telefono di %s' % (pg, io))
    for b in v.get('serata', []):
        ok(b['stato'] in ('lettura', 'asta', 'venduta', 'svelata'), 'stato busta ' + str(b))
        ok((b['stato'] == 'svelata') == ('pg' in b), 'proprietario noto solo se svelata: ' + str(b))
        ok(set(b) <= {'n', 'etichetta', 'stato', 'prezzo', 'pg'}, 'campi in più: ' + str(b))

def partita(seme):
    R = random.Random(seme); C = '/api/prova/conte'
    s, j = api('POST', C + '/entra', {'chiave': CHIAVE}); ok(s == 200, 'regia'); ct = j['token']
    conte = lambda **d: api('POST', C, d, ct)
    s, c = api('GET', C, t=ct)
    if c['gioco']: conte(azione='chiudi_gioco', conferma='CHIUDI')
    s, c = conte(azione='prova_ospiti'); creati = c['creati']
    s, l = api('GET', '/api/prova/ingresso'); ok(l == {'personaggi': ['p1', 'p2', 'p3', 'p4'], 'senza': 0}, 'elenco ingresso ' + str(l))
    tel = []
    for i, o in enumerate(creati):
        pg = 'p%d' % (i + 1)
        if i == 0:
            s, j = api('POST', '/api/prova/entra', {'personaggio': pg, 'pin': '%04d' % ((int(o['pin']) + 1) % 10000)}); ok(s == 401 and 'token' not in j, 'PIN sbagliato accettato')
            s, j = api('POST', '/api/prova/entra', {'personaggio': 'lulu', 'pin': o['pin']}); ok(s == 401, 'personaggio non in gioco accettato')
        d = {'personaggio': pg, 'pin': o['pin']} if i % 2 == 0 else {'nome': o['nome'].split()[0], 'cognome': o['nome'].split()[1], 'pin': o['pin']}
        s, j = api('POST', '/api/prova/entra', d); ok(s == 200 and j.get('token'), 'ingresso ' + str(j)); tel.append({'t': j['token'], 'pg': pg})
    s, c = conte(azione='apri_gioco'); ok(c['gioco'], 'apertura')
    def guarda():
        for x in tel: x['v'] = api('GET', '/api/prova/gioco', t=x['t'])[1]
        for x in tel: controlla(x, SEG)
    global SEG
    SEG = {}; guarda()
    for x in tel: SEG[x['pg']] = x['v']['io']['segreto']
    visto = set()
    for giro in range(400):
        s, c = api('GET', C + '?pieno=1', t=ct); f = c['fase']; visto.add(f); p = c['prossimo']; guarda()
        if f == 'asta' and c['asta']['st'] == 'aperta':
            for x in R.sample(tel, 3):
                a = x['v'].get('asta') or {}
                if a.get('st') == 'aperta' and not a['inTesta'] and R.random() < .8:
                    s, j = api('POST', '/api/prova/gioco/offri', {'busta': a['n'], 'visto': a['prezzo'], 'passo': R.choice([10, 25, 50])}, x['t'])
                    if s == 200: x['v'] = j; [y.update(v=api('GET', '/api/prova/gioco', t=y['t'])[1]) for y in tel]
            conte(azione='chiudi_ora', busta=c['asta']['n']); time.sleep(.85); continue
        if f in ('asta', 'biglietto', 'processo'):
            for x in tel:
                B_ = x['v'].get('buste') or {'mie': [], 'offerte': []}
                for o in B_['offerte']: api('POST', '/api/prova/gioco/busta', {'cosa': R.choice(['accetta', 'rifiuta']), 'nb': o['n']}, x['t'])
                for m in B_['mie']:
                    if m['stato'] != 'in_mano': continue
                    q = R.random()
                    if q < .4: api('POST', '/api/prova/gioco/busta', {'cosa': 'apri', 'nb': m['n']}, x['t'])
                    elif q < .6: api('POST', '/api/prova/gioco/busta', {'cosa': 'rivela', 'nb': m['n']}, x['t'])
                    elif q < .8: api('POST', '/api/prova/gioco/busta', {'cosa': 'vendi', 'nb': m['n'], 'a': R.choice(B_['giocatori'])['id'], 'prezzo': 50}, x['t'])
                S = x['v'].get('smaschera')
                if S and not S['mia'] and R.random() < .25:
                    g = [b for b in S['bersagli'] if not b['letta']]
                    if g: api('POST', '/api/prova/gioco/smaschera', {'a': R.choice(g)['id'], 'testo': 'una frase di prova'}, x['t'])
            for a in api('GET', C + '?pieno=1', t=ct)[1]['accuse']: conte(azione='giudica', n=a['n'], giusta=R.random() < .4)
            guarda()
        if f == 'brindisi':
            for x in tel: api('POST', '/api/prova/gioco/brindisi', {'volte': c['brindisi']['volte'], 'scelta': R.choice(['brindo', 'verso'])}, x['t'])
        if f == 'morte':
            for x in tel: api('POST', '/api/prova/gioco/messaggio', {}, x['t'])
        if f == 'voto':
            for i, x in enumerate(tel):
                v = api('GET', '/api/prova/gioco', t=x['t'])[1]
                ok(v['voto']['arrivati'] == i and v['voto']['giurati'] == 4, 'conto dei voti'); ok(len(v['processo']['indizi']) > 0, 'indizi al voto')
                api('POST', '/api/prova/gioco/voto', {'round': v['voto']['round'], 'per': R.choice([z for z in v['voto']['tra'] if z != x['pg']])}, x['t'])
        s, c = api('GET', C + '?pieno=1', t=ct); p = c['prossimo']
        if not p:
            if f == 'finale': break
            time.sleep(.2); continue
        if p['codice'] == 'premi': conte(azione='premi', scelte=[g['id'] for g in R.sample(c['giocatori'], 3)]) if R.random() < .7 else conte(azione='passo', codice='salta_premi')
        else: conte(azione='passo', codice=p['codice'], atteso=p['etichetta'])
    guarda(); ok(all(x['v']['finale']['fine'] for x in tel), 'la partita non arriva in fondo: ' + f)
    ok(len(tel[0]['v']['finale']['classifica']) == 4, 'classifica finale')
    conte(azione='chiudi_gioco', conferma='CHIUDI'); return visto

def calendario():
    r = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    c = json.loads(r.open(B + '/serata.json').read())
    try: t = r.open(B + '/api/calendario.ics').read().decode(); ok(c['data'] and 'BEGIN:VEVENT' in t and c['data'][:4] in t, 'calendario')
    except urllib.error.HTTPError as e: ok(e.code == 404 and not c['data'], 'calendario senza data')

if __name__ == '__main__':
    n = int(sys.argv[1]) if len(sys.argv) > 1 else 5; fasi = set()
    calendario()
    for k in range(n): fasi |= partita(k); print('partita', k + 1, 'ok', flush=True)
    print(n, 'partite,', fatti, 'controlli, 0 errori. Fasi:', ', '.join(sorted(fasi)))
