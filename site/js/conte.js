'use strict';
/* La regia del Conte. Lo stesso file serve la serata vera (/conte/) e la partita di prova (/conte-prova/). */
(function () {
const PROVA = /^\/conte-prova(\/|$)/.test(location.pathname), API = PROVA ? '/api/prova/conte' : '/api/conte', CH_T = PROVA ? 'busta-nera-conte-prova' : 'busta-nera-conte', CH_CREATI = 'busta-nera-prova-creati', app = SCH.app;
let token = null, V = null, ver = '', scarto = 0, timer = null, inVolo = false, creati = null;
let vista = 'regia', P = {}, premi = [], banca = {}, errIngresso = '';
if (PROVA) try { creati = JSON.parse(localStorage.getItem(CH_CREATI) || 'null'); } catch (e) { /* niente */ }
try { token = localStorage.getItem(CH_T) || null; } catch (e) { /* niente */ }
const ora = () => Date.now() + scarto; ORA = ora;
function tieni(t) { token = t || null; try { if (token) localStorage.setItem(CH_T, token); else localStorage.removeItem(CH_T); } catch (e) { /* niente */ } }

/* ---------- Rete ----------
   Le letture precedenti a un tocco non possono sostituirne la risposta.
   Un errore di rete richiede una nuova lettura, mai il reinvio automatico. */
let revisione = 0, invio = false; const rete = $('rete');
function api(metodo, percorso, dati) {
  const controllo = new AbortController(), limite = setTimeout(() => controllo.abort(), 8000), o = { method: metodo, headers: {}, signal: controllo.signal, cache: 'no-store' };
  if (token) o.headers.Authorization = 'Bearer ' + token;
  if (dati) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(dati); }
  return fetch(percorso, o).then((r) => r.json().then((j) => { if (!j || typeof j !== 'object' || (r.status >= 500 && !j.errore)) throw new Error('Risposta non valida'); j._s = r.status; return j; })).finally(() => clearTimeout(limite));
}
const queryStato = () => '?v=' + encodeURIComponent(ver) + (V && V.partita != null ? '&partita=' + encodeURIComponent(V.partita) : '');
function orologio(j, partenza) { if (typeof j.ora !== 'number') return; const arrivo = Date.now(); scarto = j.ora - arrivo + Math.min(500, Math.max(0, arrivo - partenza) / 2); }
function connessione(ok) { rete.hidden = ok; if (!ok) ver = ''; }
$('ritenta').onclick = () => { ver = ''; aggiorna(); };
function occupato(on) { invio = on; if (on) { revisione++; inVolo = false; clearTimeout(timer); } app.setAttribute('aria-busy', String(on)); document.body.classList.toggle('invio', on); }
function intervallo() { if (!V || !V.gioco) return 5000; if (V.pausa) return 2500; if (V.asta && V.asta.st === 'aperta') return 1000; if (V.brindisi && V.brindisi.aperto) return 1500; return V.finale && !V.prossimo ? 10000 : 2500; }
function giro(ms) { clearTimeout(timer); if (token && !invio && !document.hidden) timer = setTimeout(aggiorna, ms == null ? intervallo() : ms); }
ALLO_SCADERE = () => { if (V && V.fase !== 'processo' && rete.hidden && !inVolo && !invio) giro(100); };
function esci() {
  revisione++; inVolo = false; tieni(null); V = null; ver = ''; vista = 'regia'; P = {}; premi = []; banca = {}; clearTimeout(timer); chiudiDomande(); zittoToast();
  if (PROVA) { creati = null; try { localStorage.removeItem(CH_CREATI); } catch (e) { /* niente */ } }
  connessione(true); sveglia(); disegna();
}
function aggiorna() {
  if (!token || document.hidden || invio || inVolo) return;
  const id = ++revisione, partenza = Date.now(); inVolo = true;
  api('GET', API + queryStato()).then((j) => {
    if (id !== revisione) return; if (j._s === 401) { esci(); return; }
    if (j.errore || typeof j.gioco !== 'boolean') throw new Error('Partita non disponibile');
    orologio(j, partenza); connessione(true);
    if (!j.uguale) ricevi(j);
    else if (V && V.gioco && typeof j.connessi === 'number') { V.connessi = j.connessi; if (Array.isArray(j.connessiId)) V.giocatori.forEach((g) => { g.connesso = j.connessiId.includes(g.id); }); disegna(); }
  }).catch(() => { if (id === revisione) connessione(false); }).finally(() => { if (id !== revisione) return; inVolo = false; giro(rete.hidden ? null : 2000); });
}
function ricevi(j) {
  const cambio = !V || V.partita !== j.partita || V.fase !== j.fase || V.gioco !== j.gioco, prima = V && V.accuse ? V.accuse.map((x) => x.n) : [], nuove = (j.accuse || []).filter((x) => !prima.includes(x.n));
  if (V && nuove.length && !j.errore && !document.hidden) { if (vista !== 'regia') toast(nuove.length === 1 ? 'Nuova accusa: ' + nuove[0].da + ' su ' + nuove[0].a + '.' : nuove.length + ' nuove accuse.'); try { if (navigator.vibrate) navigator.vibrate([120, 80, 120]); } catch (e) { /* niente */ } }
  // I segreti si richiudono e si torna alla regia quando cambia il momento della serata. Un'accusa aperta resta aperta.
  if ((cambio || j.pausa) && vista !== 'accusa' && vista !== 'banca') { vista = 'regia'; P = {}; ricopri(); }
  if (cambio && (!V || V.partita !== j.partita)) { premi = []; banca = {}; }
  V = j; ver = j.gioco ? String(j.v) : '';
  if (j.errore) toast(j.messaggio, 'male');
  disegna(); sveglia();
}
function scarica(csv) {
  const u = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv' })), l = document.createElement('a');
  l.href = u; l.download = (PROVA ? 'busta-nera-prova' : 'busta-nera-situazione') + '-' + Date.now() + '.csv'; document.body.append(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(u), 30000);
}
let ultimoPasso = 0;
function azione(dati) {
  if (invio || !token) return Promise.resolve();
  const partenza = Date.now(); if (dati.azione === 'passo' && partenza - ultimoPasso < 400) return Promise.resolve();
  if (V && V.partita != null) dati.partita = V.partita; occupato(true);
  return api('POST', API, dati).then((j) => {
    if (j._s === 401 || dati.azione === 'esci') { esci(); return; }
    if (dati.azione === 'esporta') { if (j.csv) scarica(j.csv); else toast(j.messaggio || 'Niente da scaricare.', 'male'); return j; }
    if (typeof j.gioco !== 'boolean') { ver = ''; toast(j.messaggio || 'Operazione non confermata. Controlla lo stato.', 'male'); return; }
    orologio(j, partenza); connessione(true);
    if (j.pin && creati && PROVA) creati.forEach((c) => { if (c.nome === j.per) c.pin = j.pin; });
    if (j.creati) creati = j.creati;
    if ((j.creati || j.pin) && PROVA) try { localStorage.setItem(CH_CREATI, JSON.stringify(creati)); } catch (e) { /* niente */ }
    if (dati.azione === 'passo') { ultimoPasso = Date.now(); if (!j.errore) { vista = 'regia'; P = {}; } }
    if (j.pin) P = { ...P, pin: j.pin, per: j.per };
    ricevi(j); return j;
  }).catch(() => { if (dati.azione === 'esci') { esci(); toast('Uscito da questo telefono. Il server non ha confermato.'); return; } connessione(false); toast('Invio non confermato. Controlla lo stato prima di riprovare.', 'male'); }).finally(() => { occupato(false); giro(ver ? null : 0); });
}
const bene = (j) => j && !j.errore;

/* ---------- Pezzi ---------- */
const TAPPE = ['Ingresso', 'Aste', 'Brindisi', 'Processo', 'Finale'], DOVE = { attesa: 0, regole: 0, asta: 1, biglietto: 1, brindisi: 2, nessuno: 2, morte: 2, processo: 3, voto: 3, scrutinio: 3, verdetto: 3, finale: 4 };
const chi = (id) => V.giocatori.find((g) => g.id === id) || { nome: '', pg: '', personaggio: '' }, perNome = (n) => V.giocatori.find((g) => g.nome === n) || {}, ordinati = () => V.giocatori.slice().sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
/* Il nome da solo quando basta, altrimenti anche il cognome. */
const breve = (g) => { const p = (x) => String(x).split(' ')[0]; return V.giocatori.filter((x) => p(x.nome) === p(g.nome)).length > 1 ? g.nome : p(g.nome); };
const REGOLE = () => V.regoleAccuse || { penale: 1500, premio: 500, errore: 100 };
function testa() {
  const n = V.connessi || 0, t = V.giocatori.length, agire = ['asta', 'brindisi', 'voto'].includes(V.fase), q = DOVE[V.fase] || 0, A = V.accuse || [];
  return '<header class="testa conteggio"><div><b>Regia del Conte</b><small>' + (V.prova ? 'Partita di prova, ' : '') + '<span class="' + (n >= t ? 'verdino' : agire ? 'rosina' : '') + '">' + (n === 1 ? '1 telefono su ' : n + ' telefoni su ') + t + '</span></small></div><button type="button" class="testo" data-a="pausa">' + (V.pausa ? 'Riprendi' : 'Pausa') + '</button></header>' +
    '<ol class="tappe" aria-label="A che punto siamo">' + TAPPE.map((x, i) => '<li class="' + (i < q ? 'ok' : i === q ? 'qui' : '') + '"' + (i === q ? ' aria-current="step"' : '') + '>' + x + '</li>').join('') + '</ol>' +
    (A.length && vista !== 'accusa' ? '<button type="button" class="corso accusato" data-a="accusa" data-n="' + A[0].n + '">' + sig(A.length) + '<span>' + (A[0].gia ? 'Un’accusa da archiviare' : esc(A[0].da) + ' accusa ' + esc(A[0].a)) + '</span><span>Giudica</span></button>' : '');
}
const ARNESI = [['ospiti', 'gente', 'Ospiti'], ['banca', 'banca', 'Banca'], ['segreti', 'occhio', 'Segreti'], ['altro', 'altro', 'Altro']];
const arnesi = () => '<nav class="arnesi" aria-label="Strumenti del Conte">' + ARNESI.map(([v, i, t]) => '<button type="button" data-vai="' + v + '">' + ic(i) + t + '</button>').join('') + '</nav>';
/* La battuta: tra « » quello che si dice (grande), il resto è un'indicazione di scena (piccolo). */
function battuta(testo) {
  const L = []; let x = '', dentro = 0;
  const chiudi = (v) => { const t = x.trim(); if (t) L.push([v, t]); x = ''; };
  for (const c of String(testo)) { if (c === '«') { if (!dentro++) { chiudi(0); continue; } } else if (c === '»' && dentro) { if (!--dentro) { chiudi(1); continue; } } x += c; }
  chiudi(0); const n = L.filter(([v]) => v).reduce((a, [, t]) => a + t.length, 0), g = n > 260 ? ' lunghissima' : n > 120 ? ' lunga' : '';
  return '<div class="copione">' + L.map(([v, t]) => (v ? '<p class="parla' + g + '">«' + esc(t) + '»</p>' : '<p class="gesto' + (t.length > 38 ? ' largo' : '') + '"><span>' + esc(t) + '</span></p>')).join('') + '</div>';
}
const mancano = (L, frase) => (L && L.length ? '<p class="nomi">' + frase + ' ' + esc(L.join(', ')) + '</p>' : '');
const conto = (a, b, sotto) => '<p class="quanti">' + a + '<small> su ' + b + '</small></p><p class="sotto">' + sotto + '</p>';
const daLeggere = (t) => '<p class="parla' + (t.length > 260 ? ' lunghissima' : t.length > 120 ? ' lunga' : '') + '">«' + esc(t) + '»</p>';

/* ---------- La regia, un momento alla volta ---------- */
function adesso() {
  const p = V.prossimo, a = V.asta, f = V.fase, o = { tc: 'scena', targa: 'Il prossimo passo' }; let t = '', m = '';
  if (V.pausa) return { tc: 'centro', t: '<h1>Pausa</h1><p class="sotto giu8">I telefoni degli ospiti sono fermi. Il tempo non scorre.</p>', targa: 'Quando vuoi', m: btn('Riprendi', 'data-a="pausa"') };
  if (a && a.st === 'aperta') {
    return { tc: 'centro', t: '<p class="riga1">Busta ' + a.n + ' di ' + a.tot + ', offerte aperte</p><p class="detto giu8" style="font-size:24px">«' + esc(a.etichetta) + '»</p><p class="prezzo">' + pt(a.prezzo) + '</p><p class="sotto">' + (a.offerte === 1 ? 'una offerta' : a.offerte ? a.offerte + ' offerte' : 'nessuna offerta, per ora') + '</p>', timer: { scade: a.scade, max: a.durata, fermo: V.pausa },
      m: '<p class="al">Si chiude da sola. Un rilancio all’ultimo la allunga.</p>' + btn('Chiudi tra 3 secondi', 'data-a="chiudi_ora"', 'due') };
  }
  if (p) t = battuta(p.battuta);
  if (f === 'biglietto' && V.biglietti) t = conto(V.biglietti.letti, V.biglietti.tot, 'hanno letto il biglietto') + mancano(V.biglietti.mancano, 'Mancano') + t;
  if (f === 'brindisi' && V.brindisi) { t = conto(V.brindisi.scelte, V.brindisi.tot, V.brindisi.volte > 1 ? 'hanno scelto, al secondo brindisi' : 'hanno scelto') + t; if (V.brindisi.aperto) o.timer = { scade: V.brindisi.scade, max: 60000, fermo: V.pausa }; }
  if (f === 'morte' && V.messaggi) t = conto(V.messaggi.aperti, V.messaggi.tot, 'hanno aperto il messaggio') + mancano(V.messaggi.mancano, 'Non ancora') + t;
  if (f === 'processo' && V.processo) {
    const x = V.processo; if (x.mostrati && (x.fino || p.codice === 'indizio')) t += '<h2 style="margin-top:20px">Indizi già detti</h2><ul class="indizi">' + x.indizi.slice(0, x.mostrati).map((y, i) => '<li>' + sig(i + 1) + '<span>' + esc(y) + '</span></li>').join('') + '</ul>';
    if (x.fino) o.timer = { scade: x.fino, max: 180000, corre: 30000, fine: 'Tempo scaduto' };
    else if (p.codice === 'indizio') t += '<p class="nomi">Sospettati: ' + esc(x.sospettati.join(', ')) + '</p>';
  }
  if (f === 'voto' && V.voto) t = conto(V.voto.voti, V.voto.giurati, V.voto.round > 1 ? 'hanno rivotato' : 'hanno votato') + mancano(V.voto.mancano, 'Mancano') + t;
  if (f === 'scrutinio' && V.voto) {
    const v = V.voto, ul = v.rivelati[v.rivelati.length - 1], c = {}; v.tra.forEach((n) => { c[n] = 0; }); v.rivelati.forEach((x) => { c[x.per]++; });
    t = (ul && v.prossimo ? daLeggere(ul.da + ' ha votato ' + ul.per + '.') : ul ? daLeggere(ul.da + ' ha votato ' + ul.per + '.') + battuta(p.battuta) : battuta(p.battuta)) +
      '<ul class="conta">' + v.tra.map((n) => '<li>' + foto(perNome(n).pg) + '<b>' + esc(n) + '</b><span class="n">' + c[n] + '</span></li>').join('') + '</ul>' + (v.prossimo ? '' : v.condannato ? '<p class="nomi">Condannato: ' + esc(v.condannato) + (v.sorteggio ? ', per sorteggio' : '') + '</p>' : '');
    if (v.prossimo) o.sotto = esc(v.prossimo.da) + ' ha votato ' + esc(v.prossimo.per);
  }
  if (f === 'verdetto' && V.verdetto) t = '<p class="riga1">Condannato' + (V.verdetto.sorteggio ? ' per sorteggio' : '') + '</p><h1>' + esc(V.verdetto.condannato) + '</h1>' + t;
  if (V.finale) {
    const z = V.finale;
    if (z.passo === 1 && V.epilogo) t = '<p class="riga1">La confessione, la legge l’assassino</p>' + daLeggere(V.epilogo) + '<p class="gesto"><span>Poi tocca a te</span></p>' + t;
    if (z.passo === 4 && z.premi.length) t = '<ul class="conta premiati">' + z.premi.map((x, i) => '<li>' + foto(x.pg) + '<b>' + esc(x.nome) + '</b><span class="n">+' + x.punti + '</span>' + '</li>').reverse().join('') + '</ul>' + t;
    if (z.passo >= 5) {
      const C = z.classifica, s = z.svelati, r = C[s], u = C[s - 1];
      o.tc = 'scena classifica'; t = (p ? (r && !(r.vince && p.battuta.includes('vince')) ? daLeggere(r.nome + ', ' + pt(r.totale) + ' punti.') : battuta(p.battuta)) : '<h1>Vince ' + esc(C.filter((x) => x.vince).map((x) => x.nome).join(' e ')) + '</h1><p class="sotto giu8">Fine della serata. Grazie, Conte.</p>') +
        '<ol class="fine">' + C.slice().reverse().map((x, k) => { const i = C.length - 1 - k; return '<li class="' + (i >= s ? 'poi' : x === u ? 'io' : '') + '"><span class="p">' + x.pos + '</span>' + ovale(x.pg) + '<span>' + esc(x.nome) + '</span><span class="n">' + pt(x.totale) + '</span></li>'; }).join('') + '</ol>';
    }
    if (z.passo <= 4 && V.chiuse && V.chiuse.length && !(p && p.codice === 'premi')) t += '<button type="button" class="testo" data-vai="chiuse">Le ' + V.chiuse.length + ' buste rimaste chiuse</button>';
  }
  if (p && p.codice === 'premi') return premiazione(p);
  if (p) {
    m = btn(esc(p.etichetta), 'data-a="passo" data-codice="' + esc(p.codice) + '" data-atteso="' + esc(p.etichetta) + '"', '', o.sotto || (p.avviso ? esc(p.avviso.replace(/\.$/, '')) : '')) + (p.altro ? btn(esc(p.altro.etichetta), 'data-a="passo" data-altro="1" data-codice="' + esc(p.altro.codice) + '" data-atteso="' + esc(p.altro.etichetta) + '"', 'due') : '');
  } else { o.targa = 'La partita è finita'; m = btn('Salva i punteggi', 'data-a="esporta"', 'due') + btn('Chiudi il gioco', 'data-a="chiudi_gioco"', 'due'); }
  return { ...o, k: 'regia' + f + (a ? a.n + a.st : '') + (V.finale ? V.finale.passo : ''), t, m };
}
/* I premi: ospiti in ordine alfabetico e senza punti, così il Conte sceglie senza farsi guidare dalla classifica. */
function premiazione(p) {
  const n = p.premi.length, manca = n - premi.length;
  return { k: 'premi', tc: 'scena stretto', t: battuta(p.battuta.split('»')[0] + '»'), targa: 'I premi del Conte', mc: 'foglio',
    m: '<p class="al">Tocca ' + (n === 3 ? 'tre' : n) + ' ospiti, dal primo all’ultimo premio.</p><div class="g tutti" style="--col:4;margin-top:2px;gap:11px 10px;--ar:1/1">' + ordinati().map((g) => { const i = premi.indexOf(g.id); return '<button type="button" data-a="premia" data-id="' + g.id + '" aria-pressed="' + (i >= 0) + '">' + (i >= 0 ? sig(i + 1) : '') + foto(g.pg) + '<b>' + esc(breve(g)) + '</b></button>'; }).join('') + '</div><div class="spinta"></div>' +
      '<div class="fisso">' + btn(manca ? (manca === 1 ? 'Ne manca uno' : 'Ne mancano ' + manca) : 'Assegna i premi', manca ? 'disabled' : 'data-a="premi"', '', manca ? '' : premi.map((id, i) => esc(breve(chi(id))) + ' +' + p.premi[i]).join(', ')) + '</div>' + (p.altro ? '<button type="button" class="testo" data-a="passo" data-altro="1" data-codice="' + esc(p.altro.codice) + '" data-atteso="' + esc(p.altro.etichetta) + '">' + esc(p.altro.etichetta) + '</button>' : '') };
}

/* ---------- Gli strumenti ---------- */
const indietro = (v, t) => torna(t || 'Regia', 'data-vai="' + (v || 'regia') + '"');
const VISTE = {
  accusa() {
    const x = (V.accuse || []).find((y) => y.n === P.n); if (!x) return null; const R = REGOLE(), a = V.asta && V.asta.st === 'aperta' ? V.asta : null;
    return { k: 'accusa' + x.n, tc: 'stretto', testa: '', t: indietro('regia', 'Decidi dopo') + '<div class="chi" style="--f:84px">' + foto(x.pg) + '<div><h1>' + esc(x.da) + ' accusa ' + esc(x.a) + '</h1><p>' + esc(x.personaggio) + '</p></div></div>' + (a ? '<p class="sotto giu8">Intanto la busta ' + a.n + ' è a ' + pt(a.prezzo) + ' punti.</p>' : ''), targa: 'Da giudicare', mc: 'foglio',
      m: '<div class="confronto"><div><small>' + esc(x.da) + ' ha scritto</small><p>«' + esc(x.testo) + '»</p></div>' + (x.gia ? '' : '<div><small>Il segreto vero</small><p>' + esc(x.segreto) + '</p></div>') + '</div>' +
        (x.gia ? '<p>Questo segreto è già stato svelato: nessuna penale.</p><div class="spinta"></div>' + btn('Archivia', 'data-a="giudica" data-n="' + x.n + '" data-g="0"')
          : (x.chiavi.length ? '<div class="dl"><h3>Per dire Giusto basta che abbia capito</h3><ul class="chiavi">' + x.chiavi.map((c) => '<li>' + esc(c) + '</li>').join('') + '</ul><p>Conta il senso, non le parole.</p></div>' : '') + '<div class="spinta"></div><div class="coppia fisso">' + btn('Sbagliato', 'data-a="giudica" data-n="' + x.n + '" data-g="0"', 'due', esc(x.da) + ' −' + R.errore + '<br>' + esc(x.a) + ' non cambia') + btn('Giusto', 'data-a="giudica" data-n="' + x.n + '" data-g="1"', '', esc(x.da) + ' +' + R.premio + '<br>' + esc(x.a) + ' −' + pt(R.penale)) + '</div>') };
  },
  ospiti() {
    return { tc: 'persona lista-ospiti', t: indietro() + '<h1>Gli ospiti</h1><p class="sotto">Tocca un nome per agire al suo posto o dargli un nuovo PIN.</p><ul class="lista">' + ordinati().map((g) => '<li><button type="button" data-a="ospite" data-id="' + g.id + '">' + ovale(g.pg) + '<div><b>' + esc(g.nome) + '</b><small>' + esc(g.personaggio) + '</small></div><span class="' + (g.connesso ? 'verdino' : 'rosina') + '">' + (g.connesso ? 'connesso' : 'telefono spento') + '</span></button></li>').join('') + '</ul>' };
  },
  ospite() {
    const g = V.giocatori.find((x) => x.id === P.id); if (!g) return null; const f = V.fase, a = V.asta; let h = '';
    const per = (t, cosa, extra, c, off) => btn(t, 'data-a="per" data-id="' + g.id + '" data-cosa="' + cosa + '"' + (extra || '') + (off ? ' disabled' : ''), c == null ? 'due' : c);
    if (f === 'asta' && a && a.st === 'aperta') { const n = a.prezzo + (a.passo || 10), testa1 = a.segreti && a.segreti.inTestaId === g.id, tetto = a.tetto || 1500; h += per(testa1 ? 'È già in testa' : n > tetto ? 'Prezzo massimo raggiunto' : g.punti < n ? 'Punti insufficienti' : 'Offri ' + pt(n) + ' punti', 'offri', '', '', testa1 || n > tetto || g.punti < n); }
    if (f === 'biglietto') h += per('Segna che ha letto il biglietto', 'letto');
    if (f === 'brindisi') h += '<div class="coppia">' + per('Brinda', 'brindo') + per('Versa', 'verso') + '</div>';
    if (f === 'voto' && V.voto) h += '<h2>Vota al suo posto</h2><div class="fila">' + V.voto.traId.filter((t) => t !== g.id).map((t) => per(esc(chi(t).nome), 'vota', ' data-per="' + esc(chi(t).pg) + '"')).join('') + '</div>';
    if (V.busteAttive && V.buste) V.buste.filter((b) => b.stato === 'in_mano' && b.titolareId === g.id).forEach((b) => { h += per('Svela la busta ' + b.n + ', che ha in mano', 'rivela', ' data-nb="' + b.n + '"'); });
    if ((f === 'morte' || f === 'processo') && V.messaggi && !V.messaggi.mancanoId.includes(g.id)) h += btn('Fagli riaprire il messaggio', 'data-a="riabilita_messaggio" data-id="' + g.id + '"', 'due');
    return { k: 'ospite' + g.id, tc: 'stretto', t: indietro('ospiti', 'Ospiti') + '<div class="chi" style="--f:92px">' + foto(g.pg) + '<div><h1>' + esc(g.nome) + '</h1><p>' + esc(g.personaggio) + '</p><p class="' + (g.connesso ? 'verdino' : 'rosina') + '">' + (g.connesso ? 'Telefono connesso' : 'Telefono spento o senza rete') + '</p></div></div>', targa: 'Al suo posto', mc: 'foglio',
      m: (P.pin ? '<div class="nuovopin"><small>Nuovo PIN di ' + esc(P.per) + '</small><b>' + esc(P.pin) + '</b></div>' : '') + (h || '<p class="al">In questo momento non c’è niente da fare al suo posto.</p>') + '<div class="spinta"></div><div class="coppia">' + btn('Nuovo PIN', 'data-a="pin" data-id="' + g.id + '"', 'due') + btn('Correggi nome', 'data-a="nome" data-id="' + g.id + '"', 'due') + '</div>' };
  },
  banca() {
    const b = banca, tes = (lato, titolo) => { const id = b[lato], g = id ? chi(id) : null; return '<label class="tessera">' + (id == null ? '<span class="foto vuota"><span>' + ic('gente') + '</span></span>' : g ? foto(g.pg) : '<span class="foto"><span><img src="/img/conte.webp" alt=""></span></span>') + '<b>' + (id == null ? titolo : g ? esc(g.nome) : 'Il Conte') + '</b><small>' + (id == null ? 'tocca per scegliere' : (lato === 'da' ? 'paga' : 'riceve') + (g ? ', ha ' + pt(g.punti) : '')) + '</small><select data-lato="' + lato + '" aria-label="' + titolo + '"><option value="">' + titolo + '</option><option value="0"' + (id === 0 ? ' selected' : '') + '>Il Conte (la cassa)</option>' + ordinati().map((x) => '<option value="' + x.id + '"' + (id === x.id ? ' selected' : '') + '>' + esc(x.nome) + '</option>').join('') + '</select></label>'; };
    const n = b.punti || 100, ok = b.da != null && b.a != null && b.da !== b.a;
    return { tc: 'stretto', t: indietro() + '<h1>Banca</h1><p class="sotto">Per gli accordi presi a voce. Nessuno scende sotto zero.</p>', targa: 'Sposta punti', mc: 'foglio',
      m: '<div class="tra">' + tes('da', 'Chi paga') + ic('fr') + tes('a', 'Chi riceve') + '</div><div class="passo largo stacco">' + [-100, -10].map((d) => '<button type="button" data-a="somma" data-d="' + d + '">−' + -d + '</button>').join('') + '<b>' + pt(n) + '</b>' + [10, 100].map((d) => '<button type="button" data-a="somma" data-d="' + d + '">+' + d + '</button>').join('') + '</div><div><label for="b-nota">Motivo, lo leggono tutti e due</label><input id="b-nota" maxlength="60" autocomplete="off" placeholder="Per esempio: busta 3 venduta a voce"></div><div class="spinta"></div>' +
        btn(b.da != null && b.da === b.a ? 'Scegli due persone diverse' : ok ? 'Sposta ' + pt(n) + ' punti' : 'Scegli chi paga e chi riceve', ok ? 'data-a="banca"' : 'disabled') };
  },
  segreti() {
    const a = V.asta && V.asta.segreti, st = (b) => (b.stato === 'salva' ? 'al sicuro, la tiene ' + esc(b.titolare) : b.stato === 'in_mano' ? 'in mano a ' + esc(b.titolare) + (b.vendita ? ', in vendita a ' + esc(b.vendita.a) + ' per ' + pt(b.vendita.prezzo) : '') : b.stato === 'rivelata' ? 'svelata da' + (b.rivelataDa === 'il Conte' ? 'l Conte' : ' ' + esc(b.rivelataDa)) : esc(b.stato || 'da battere')) + (b.prezzo ? ', pagata ' + pt(b.prezzo) : '') + (b.letta && b.letta.length ? ', letta da ' + esc(b.letta.join(', ')) : ''), voce = (x, y) => '<span class="voce2"><b>' + x + '</b>' + y + '</span>'; let h = '';
    if (a) h += copri('sa', V.asta.n, 'La busta ' + V.asta.n, 'Di chi è, chi è in testa', voce('Parla di ' + esc(a.proprietario), '') + voce('Il sosia', esc(a.sosia)) + (V.asta.esito && V.asta.esito.compratore ? voce('Comprata da', esc(V.asta.esito.compratore)) : voce('In testa', esc(a.inTesta || 'nessuno'))));
    if (V.buste) h += copri('sb', V.buste.length, 'Tutte le buste', 'Chi le ha in mano', V.buste.map((b) => voce(b.n + '. ' + esc(b.proprietario), st(b))).join(''));
    if (V.accuseFatte && V.accuseFatte.length) h += copri('sc', '!', 'Le accuse decise', 'Chi ha accusato chi', V.accuseFatte.map((x) => voce(esc(x.da) + ' su ' + esc(x.a), (x.esito === 'giusta' ? 'giusta' : x.esito === 'sbagliata' ? 'sbagliata' : 'era già svelato') + ': «' + esc(x.testo) + '»')).join(''));
    if (V.brindisi && V.brindisi.segreti) h += copri('sd', '?', 'Il brindisi', 'Chi versa e chi manca', voce('Versano', esc(V.brindisi.segreti.versano.join(', ') || 'nessuno')) + (V.brindisi.aperto ? voce('Non hanno scelto', esc(V.brindisi.segreti.mancano.join(', ') || 'nessuno')) : ''));
    if (V.assassino || V.processo) h += copri('se', '✕', 'Il delitto', 'Assassino, indizi, sospettati', (V.assassino ? voce('Assassino', esc(V.assassino.nome) + ', ' + esc(V.assassino.personaggio)) + voce('Hanno versato', V.assassino.versati) : '') + (V.processo ? voce('Indizi preparati', V.processo.indizi.map(esc).join('<br>')) + voce('Sospettati', esc(V.processo.sospettati.join(', '))) + voce('Con i vizi restano', esc((V.processo.restano || []).join(' e '))) : '') + (V.verdetto ? voce('Esito', V.verdetto.preso ? 'preso' : 'l’ha fatta franca') : ''));
    h += copri('sp', '#', 'I punti adesso', 'La classifica che nessuno vede', V.giocatori.slice().sort((x, y) => y.punti - x.punti).map((g) => '<span class="mov"><span>' + esc(g.nome) + '</span><b>' + pt(g.punti) + '</b></span>').join(''));
    return { tc: 'stretto', t: indietro() + '<h1>I segreti della serata</h1><p class="sotto">Si aprono solo finché tieni premuto.</p>', targa: 'Solo per il Conte', mc: 'foglio segreti', m: h };
  },
  chiuse: () => (V.chiuse ? { tc: 'stretto', t: indietro() + '<h1>Rimaste chiuse</h1><p class="sotto">Da leggere per divertimento, se vuoi.</p>', targa: 'Buste mai svelate', mc: 'foglio', m: V.chiuse.map((c, i) => '<div class="' + (i ? 'stacco' : '') + '"><h3>' + esc(c.proprietario) + '</h3><p class="dito">' + esc(c.testo.replace(/^[^a-z:]{3,60}: /, '').replace(/^./, (x) => x.toUpperCase())) + '</p></div>').join('') } : null),
  altro: () => ({ tc: 'centro', testa: '', t: indietro() + '<div style="margin:auto"><h1>Altro</h1><p class="sotto giu8">Quello che serve di rado.</p></div>', targa: 'Strumenti', m: '<div class="scelte">' + riga('salva', 'Salva la situazione', 'Un file CSV con punti, buste e accuse, da tenere come riserva', 'data-a="esporta"') + riga('tieni', PROVA ? 'Chiudi la prova' : 'Chiudi il gioco', 'Chiede una conferma scritta, poi cancella la partita. Gli ospiti restano', 'data-a="chiudi_gioco"') + riga('fr', 'Esci dalla regia', 'La partita resta aperta', 'data-a="esci"') + '</div>' })
};

/* ---------- Prima del gioco ---------- */
function prima() {
  const O = V.ospiti || [], senza = O.filter((o) => !o.personaggio).length, con = O.length - senza;
  const link = '<div class="legami"><a class="testo" href="' + (PROVA ? '/conte/' : '/conte-prova/') + '">' + (PROVA ? 'La serata vera' : 'La partita di prova') + '</a><button type="button" class="testo" data-a="esci">Esci</button></div>';
  if (PROVA) return { k: 'prima', tc: 'persona lista-ospiti', t: '<h1 class="testapiena">Partita di prova</h1><p class="sotto">Ospiti finti, personaggi e segreti inventati. La serata vera non viene toccata.</p>' + (O.length ? '<ul class="lista">' + O.map((o) => { const c = (creati || []).find((x) => x.nome === o.nome); return '<li><button type="button" data-a="pin" data-id="' + o.id + '" aria-label="' + esc(o.nome) + ': dai un nuovo PIN">' + ovale(o.pg || '') + '<div><b>' + esc(o.nome) + '</b><small>' + esc(o.personaggio || '') + '</small></div>' + (c ? '<span class="pinlista">' + esc(c.pin) + '</span>' : '<span>nuovo PIN</span>') + '</button></li>'; }).join('') + '</ul><p class="nomi">Ogni telefono apre ' + esc(location.host) + '/prova/, tocca un ritratto e scrive il PIN.</p>' : ''),
    targa: O.length ? 'Quando sono tutti dentro' : 'Comincia da qui', m: (O.length ? btn('Apri la prova', 'data-a="apri_gioco"') + btn('Rifai gli ospiti finti', 'data-a="prova_ospiti"', 'due', 'Cambiano tutti i PIN') : btn('Crea quattro ospiti finti', 'data-a="prova_ospiti"')) + link };
  return { k: 'prima', tc: 'persona lista-ospiti', t: '<h1 class="testapiena">Prima del gioco</h1><p class="sotto">' + con + ' con personaggio su ' + O.length + ' prenotati</p>' + (senza ? '<p class="nomi">' + (senza === 1 ? 'Un ospite è ancora senza personaggio e resterebbe spettatore.' : senza + ' ospiti sono ancora senza personaggio e resterebbero spettatori.') + '</p>' : '') + '<ul class="lista">' + O.map((o) => '<li>' + (o.pg ? ovale(o.pg) : '<span class="ovale vuoto">?</span>') + '<div><b>' + esc(o.nome) + '</b><small' + (o.personaggio ? '' : ' class="rosina"') + '>' + esc(o.personaggio || 'senza personaggio') + '</small></div></li>').join('') + '</ul>',
    targa: 'Quando sono tutti a tavola', m: btn('Apri il gioco', 'data-a="apri_gioco"', '', 'Si chiudono le prenotazioni, i telefoni passano al gioco') + link };
}
const ingresso = () => ({ k: 'ingresso', tc: 'centro', t: raggi(conte()) + '<h1>' + (PROVA ? 'Regia della prova' : 'Buonasera, Conte') + '</h1>', targa: 'Solo per il Conte', m: '<form id="f" class="campi" style="grid-template-columns:1fr"><div><label for="pw">Password della regia</label><input id="pw" type="password" autocomplete="current-password" required></div>' + (errIngresso ? '<p class="errore" role="alert">' + esc(errIngresso) + '</p>' : '') + '<button class="btn" type="submit">Entra</button></form>' });

function disegna() {
  if (!token) { scena(ingresso()); return; }
  if (!V) { scena({ k: 'attendi', tc: 'centro', t: logo(230) + '<p class="sotto" style="margin-top:14px">Un momento…</p>' }); return; }
  if (!V.gioco) { scena(prima()); return; }
  premi = premi.filter((id) => V.giocatori.some((g) => g.id === id));
  let o = vista !== 'regia' && VISTE[vista] ? VISTE[vista]() : null;
  if (!o) { vista = 'regia'; P = {}; o = adesso(); o.testa = testa(); o.menu = arnesi(); } else { o.k = o.k || vista; o.testa = ''; }
  scena(o);
  const q = V.finale && V.finale.passo >= 5 && vista === 'regia' && V.finale.svelati !== disegna.svelati && app.querySelector('.fine .io, .fine li:last-child'); if (q) q.parentNode.scrollTop = q.offsetTop - q.parentNode.clientHeight / 2 + 20; disegna.svelati = V.finale ? V.finale.svelati : null;
  const n = $('b-nota'); if (n && document.activeElement !== n) n.value = banca.nota || '';
}

/* ---------- Tocchi ---------- */
function vai(v, p) { if (invio || !V || !V.gioco) return; vista = v; P = p || {}; if (v === 'banca' && banca.da === undefined) banca = { da: null, a: null, punti: 100, nota: '' }; ricopri(); zittoToast(); disegna(); $('z-tavolo').focus({ preventScroll: true }); }
const AZIONI = {
  pausa() { azione({ azione: V.pausa ? 'riprendi' : 'pausa' }); },
  async passo(b) {
    const c = b.dataset.codice, p = V.prossimo; let avviso = !b.dataset.altro && p && p.avviso; const m = V.brindisi ? V.brindisi.tot - V.brindisi.scelte : 0;
    if (c === 'voto' && V.processo && V.processo.fino > ora()) avviso = 'Restano ' + mmss(V.processo.fino - ora()) + ' di discussione.';
    if (c === 'chiudi_voto' && V.accuse && V.accuse.length) avviso = (V.accuse.length === 1 ? 'C’è un’accusa da giudicare. ' : 'Ci sono ' + V.accuse.length + ' accuse da giudicare. ') + (avviso || '');
    if (c === 'chiudi_brindisi' && m > 0) avviso = (m === 1 ? 'Manca una scelta.' : 'Mancano ' + m + ' scelte.') + ' Chi non ha risposto brinda.';
    if (c === 'al_finale' && b.dataset.altro) avviso = 'Il gioco finirà senza processo.';
    if (c === 'salta_premi') avviso = 'Nessun premio del Conte: si passa alla classifica e non si torna indietro.';
    const d = { azione: 'passo', codice: c, atteso: b.dataset.atteso }; if (V.asta) d.busta = V.asta.n; if (V.voto) d.round = V.voto.round; if (V.brindisi) d.volte = V.brindisi.volte;
    if (avviso && !(await chiedi(d.atteso + '?', avviso, 'Vai avanti'))) return; azione(d);
  },
  async chiudi_ora() { const n = V.asta.n; if (await chiedi('Chiudi tra 3 secondi?', 'Il tempo rimasto si accorcia per tutti.', 'Chiudi')) azione({ azione: 'chiudi_ora', busta: n }); },
  accusa(b) { vai('accusa', { n: Number(b.dataset.n) }); },
  async giudica(b) {
    const n = Number(b.dataset.n), g = b.dataset.g === '1', x = (V.accuse || []).find((y) => y.n === n), R = REGOLE(); if (!x) return;
    if (!x.gia && !(await chiedi(g ? 'L’accusa è giusta?' : 'L’accusa è sbagliata?', g ? x.a + ' perde fino a ' + pt(R.penale) + ' punti, ' + x.da + ' ne prende fino a ' + R.premio + '. Il segreto diventa pubblico.' : x.da + ' perde ' + R.errore + ' punti.', g ? 'Giusta' : 'Sbagliata'))) return;
    azione({ azione: 'giudica', n, giusta: g }).then((j) => { if (bene(j)) { const y = (V.accuse || [])[0]; if (y) vai('accusa', { n: y.n }); else vai('regia'); } });
  },
  ospite(b) { vai('ospite', { id: Number(b.dataset.id) }); },
  per(b) {
    const d = { azione: 'per_conto', id: Number(b.dataset.id), cosa: b.dataset.cosa, per: b.dataset.per }, nome = chi(d.id).nome; if (b.dataset.nb) d.nb = Number(b.dataset.nb); if (V.asta) { d.busta = V.asta.n; d.visto = V.asta.prezzo; } if (V.voto) d.round = V.voto.round; if (V.brindisi) d.volte = V.brindisi.volte;
    const fai = () => azione(d).then((j) => { if (bene(j)) toast('Fatto, per ' + nome + '.', 'bene'); });
    if (d.cosa === 'rivela') chiedi('Svelare la busta ' + d.nb + '?', 'Lo leggono tutti e non si torna indietro.', 'Svela').then((s) => { if (s) fai(); }); else fai();
  },
  async riabilita_messaggio(b) { const id = Number(b.dataset.id); if (await chiedi('Fai riaprire il messaggio a ' + chi(id).nome + '?', 'Lo rilegge sul suo telefono, per cinque secondi.', 'Sì')) azione({ azione: 'riabilita_messaggio', id }).then((j) => { if (bene(j)) toast('Ora può riaprirlo dal suo telefono.', 'bene'); }); },
  async pin(b) { const id = Number(b.dataset.id); if (await chiedi('Nuovo PIN?', 'Quello vecchio smette di funzionare.', 'Dammi il PIN')) azione({ azione: 'pin', id }).then((j) => { if (bene(j) && !V.gioco) toast('Nuovo PIN di ' + j.per + ': ' + j.pin, 'bene'); }); },
  async nome(b) { const id = Number(b.dataset.id), n = await chiedi('Nome da mostrare nel gioco', '', 'Salva', { valore: chi(id).nome }); if (n) azione({ azione: 'nome', id, nome: n }); },
  somma(b) { banca.punti = Math.max(10, Math.min(5000, (banca.punti || 100) + Number(b.dataset.d))); disegna(); },
  async banca() {
    const d = { azione: 'banca', da: banca.da, a: banca.a, punti: banca.punti || 100, nota: banca.nota || '' }, n = (id, pr) => (id ? pr + ' ' + chi(id).nome : pr + 'l Conte');
    if (await chiedi('Sposti ' + pt(d.punti) + ' punti?', n(d.da, 'Da') + ' ' + n(d.a, 'a') + '.', 'Sposta')) azione(d).then((j) => { if (bene(j)) { banca = { da: null, a: null, punti: 100, nota: '' }; if ($('b-nota')) $('b-nota').value = ''; vai('regia'); toast('Punti spostati.', 'bene'); } });
  },
  premia(b) { const id = Number(b.dataset.id), i = premi.indexOf(id), n = V.prossimo && V.prossimo.premi ? V.prossimo.premi.length : 0; if (i >= 0) premi.splice(i, 1); else if (premi.length < n) premi.push(id); else { toast('Ne hai già scelti ' + n + '. Tocca uno di loro per toglierlo.'); return; } disegna(); },
  async premi() { const p = V.prossimo; if (!p || p.codice !== 'premi' || premi.length !== p.premi.length) return; if (await chiedi('Assegni i premi?', premi.map((id, i) => (i + 1) + '. ' + chi(id).nome + ', +' + p.premi[i]).join('\n') + '\nDopo non si cambia più.', 'Assegna')) azione({ azione: 'premi', scelte: premi.slice() }); },
  async apri_gioco() { const s = !PROVA ? V.ospiti.filter((o) => !o.personaggio).length : 0; if (await chiedi(PROVA ? 'Parte la prova?' : 'Apri il gioco?', PROVA ? 'Prenotazioni e ospiti veri non cambiano.' : (s ? (s === 1 ? 'Un ospite non ha un personaggio e resta spettatore. ' : s + ' ospiti non hanno un personaggio e restano spettatori. ') : '') + 'Si chiudono le prenotazioni.', 'Apri')) azione({ azione: 'apri_gioco' }); },
  async prova_ospiti() { if (V.ospiti && V.ospiti.length && !(await chiedi('Rifai gli ospiti finti?', 'I PIN di prima smettono di funzionare.', 'Rifai'))) return; azione({ azione: 'prova_ospiti' }); },
  esporta() { azione({ azione: 'esporta' }); },
  async chiudi_gioco() { const c = await chiedi('Scrivi CHIUDI per confermare', PROVA ? 'Si cancella la partita di prova. Gli ospiti finti restano.' : 'Si cancella la partita, non gli ospiti.', 'Chiudi la partita', { valore: '' }); if (c) azione({ azione: 'chiudi_gioco', conferma: c.toUpperCase() }); },
  esci() { azione({ azione: 'esci' }); }
};
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-vai],[data-a]'); if (!b || b.disabled || invio || !V) return; sveglia();
  if (b.dataset.vai) vai(b.dataset.vai); else if (AZIONI[b.dataset.a]) AZIONI[b.dataset.a](b);
});
app.addEventListener('change', (e) => { const l = e.target.dataset && e.target.dataset.lato; if (!l) return; banca[l] = e.target.value === '' ? null : Number(e.target.value); disegna(); });
app.addEventListener('input', (e) => { if (e.target.id === 'b-nota') banca.nota = e.target.value; });
app.addEventListener('submit', (e) => {
  if (e.target.id !== 'f') return; e.preventDefault(); const b = e.target.querySelector('button'); if (b.disabled) return; b.disabled = true;
  api('POST', API + '/entra', { chiave: $('pw').value }).then((j) => { if (j.token) { errIngresso = ''; tieni(j.token); ver = ''; V = null; disegna(); aggiorna(); sveglia(); } else { errIngresso = j.messaggio || 'Non riesco a entrare.'; SCH.firme['z-dentro'] = null; disegna(); } }).catch(() => { errIngresso = 'Rete assente. Riprova.'; SCH.firme['z-dentro'] = null; disegna(); });
});

let blocco = null, chiede = false;
function sveglia() {
  if (!('wakeLock' in navigator)) return;
  if (!token || document.hidden) { if (blocco) { const b = blocco; blocco = null; b.release().catch(() => {}); } return; }
  if (blocco || chiede) return; chiede = true;
  navigator.wakeLock.request('screen').then((l) => { chiede = false; blocco = l; l.addEventListener('release', () => { if (blocco === l) blocco = null; }); if (!token || document.hidden) sveglia(); }).catch(() => { chiede = false; });
}
/* Se il telefono passa ad altro, segreti e accuse aperte si richiudono. */
function copriRegia() { ricopri(); if (V && V.gioco && ['segreti', 'accusa', 'chiuse'].includes(vista)) { vista = 'regia'; P = {}; disegna(); } }
document.addEventListener('visibilitychange', () => { if (document.hidden) { clearTimeout(timer); zittoToast(); copriRegia(); } else if (token) { sveglia(); aggiorna(); } });
window.addEventListener('pagehide', copriRegia);
window.addEventListener('online', aggiorna); window.addEventListener('offline', () => { if (token) connessione(false); });
window.addEventListener('storage', (e) => { if ((e.key === CH_T && token !== e.newValue) || e.key === null) location.reload(); });
disegna(); if (token) aggiorna();
})();
