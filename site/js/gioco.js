'use strict';
/* Il telefono dell'ospite durante la serata. Lo stesso file serve la partita vera (/gioco/) e quella di prova (/prova/). */
(function () {
const PROVA = /^\/prova(\/|$)/.test(location.pathname), API = PROVA ? '/api/prova' : '/api', CH_T = PROVA ? 'busta-nera-prova' : 'busta-nera-token', app = SCH.app;
let token = null, V = null, ver = '', scarto = 0, ultimoVisto = 0, timer = null, inVolo = false;
let vista = 'adesso', P = {}, ui = {}, bozze = {}, coperto = false, prese = {};
try { token = localStorage.getItem(CH_T) || null; } catch (e) { /* niente memoria: si resta fuori */ }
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

/* ---------- Foto degli ospiti: se qualcuno l'ha messa, prende il posto del ritratto ---------- */
FOTO_OSPITI = (pg) => {
  if (PROVA || !token) return null;
  if (prese[pg] !== undefined) return prese[pg];
  prese[pg] = null; const sessione = token;
  fetch('/api/foto?p=' + encodeURIComponent(pg), { headers: { Authorization: 'Bearer ' + token } }).then((r) => { if (r.status === 404) return null; if (!r.ok) throw new Error('foto'); return r.blob(); }).then((b) => {
    if (sessione !== token || !b) return;
    prese[pg] = URL.createObjectURL(b);
    app.querySelectorAll('img[data-foto]').forEach((i) => { if (i.dataset.foto === pg) { i.className = 'epoca'; i.src = prese[pg]; } });
  }).catch(() => { if (sessione === token && prese[pg] === null) delete prese[pg]; });
  return null;
};

/* ---------- Ciclo di aggiornamento ---------- */
function intervallo() {
  if (!V || !V.gioco) return 5000; if (V.pausa) return 2500; const f = V.fase, a = V.asta;
  if (f === 'asta') return a && a.st === 'aperta' ? 1000 : 2000; if (f === 'brindisi' || f === 'scrutinio') return 1500; if (f === 'finale' && V.finale.fine) return 10000; return 2500;
}
function prossimoGiro(ms) { clearTimeout(timer); if (token && !invio && !document.hidden) timer = setTimeout(aggiorna, ms == null ? intervallo() : ms); }
ALLO_SCADERE = () => { if (V && V.fase !== 'processo' && rete.hidden && !inVolo && !invio) prossimoGiro(100); };
function esci() {
  revisione++; inVolo = false; tieni(null); V = null; ver = ''; ultimoVisto = 0; vista = 'adesso'; P = {}; ui = {}; bozze = {}; clearTimeout(timer); chiudiDomande(); zittoToast();
  Object.values(prese).forEach((u) => { if (u) URL.revokeObjectURL(u); }); prese = {}; $('velo').hidden = true; app.inert = false; connessione(true); sveglia(); ingresso.apri();
}
function aggiorna() {
  if (!token || document.hidden || invio || inVolo) return;
  const id = ++revisione, partenza = Date.now(), visto = partenza - ultimoVisto > 15000; inVolo = true;
  api('GET', API + '/gioco' + queryStato() + (visto ? '&visto=1' : '')).then((j) => {
    if (id !== revisione) return; if (j._s === 401) { esci(); return; }
    if (j.errore || typeof j.gioco !== 'boolean') throw new Error('Partita non disponibile');
    if (visto) ultimoVisto = Date.now(); orologio(j, partenza); connessione(true); if (!j.uguale) ricevi(j); else controllaMessaggio();
  }).catch(() => { if (id === revisione) connessione(false); }).finally(() => { if (id !== revisione) return; inVolo = false; prossimoGiro(rete.hidden ? null : 2000); });
}
function ricevi(j) {
  const prec = V, nuova = !prec || prec.partita !== j.partita || prec.gioco !== j.gioco, fase = nuova || prec.fase !== j.fase, passo = j.finale && (!prec || !prec.finale || prec.finale.passo !== j.finale.passo);
  // Si torna ad Adesso solo quando cambia il momento della serata o arriva il messaggio del Conte, non a ogni busta.
  const salto = fase || passo || (j.messaggio && j.messaggio.daAprire && !(prec && prec.messaggio));
  if (nuova) { bozze = {}; }
  if (nuova || !prec || !prec.asta || !j.asta || prec.asta.n !== j.asta.n) ui.asta = {};
  if (salto || j.pausa) { ui = { asta: ui.asta || {} }; chiudiDomande(); if (salto) { vista = 'adesso'; P = {}; } }
  if (j.pausa || document.hidden) coperto = true; else if (!j.messaggio || !j.messaggio.fino) coperto = false;
  V = j; ver = j.gioco ? String(j.v) : '';
  if (!nuova && !document.hidden && !j.pausa) novita(prec, j);
  if (prec && prec.asta && j.asta && prec.asta.n === j.asta.n && prec.asta.prezzo !== j.asta.prezzo) ui.asta.su = j.asta.prezzo;
  disegna(); sveglia();
  // Sui telefoni bassi l'ultimo indizio deve restare in vista.
  if (vista === 'adesso' && j.processo && (fase || !prec.processo || prec.processo.indizi.length !== j.processo.indizi.length)) $('z-tavolo').scrollTop = 9999;
}
/* Le cose da dire subito, dovunque si trovi l'ospite. */
function novita(a, b) {
  if (vista !== 'adesso' && b.asta && b.asta.st === 'aperta' && !(a.asta && a.asta.n === b.asta.n && a.asta.st === 'aperta')) toast('Si apre l’asta della busta ' + b.asta.n + '.');
  if (a.asta && a.asta.inTesta && b.asta && b.asta.n === a.asta.n && b.asta.st === 'aperta' && !b.asta.inTesta) toast('Ti hanno superato: ora siamo a ' + pt(b.asta.prezzo) + '.', 'male');
  if (a.buste && b.buste) {
    const o = b.buste.offerte.find((x) => !a.buste.offerte.some((y) => y.n === x.n && y.prezzo === x.prezzo)); if (o) toast(o.da + ' ti offre la busta ' + o.n + (vista === 'buste' ? '.' : '. Guarda in Buste.'));
    const v = b.buste.rivelate.find((x) => !a.buste.rivelate.some((y) => y.pg === x.pg)); if (v && !v.mia && v.premio == null) toast('Svelato il segreto di ' + v.nome + '.');
  }
  if (a.io && b.io && !a.io.smascherato && b.io.smascherato) toast('Il tuo segreto è diventato pubblico.', 'male');
  if (a.smaschera && a.smaschera.mia && b.smaschera && !b.smaschera.mia) {
    const e = b.smaschera.esiti.find((x) => !a.smaschera.esiti.some((y) => y.n === x.n)); if (!e) return;
    delete bozze[e.id];
    if (vista === 'attesa' || vista === 'accusa') { vista = 'verdetto'; P = { e }; } else toast(e.esito === 'giusta' ? 'Avevi ragione su ' + e.a + ': +' + b.smaschera.premio + '.' : e.esito === 'sbagliata' ? 'Accusa sbagliata su ' + e.a + ': −' + b.smaschera.errore + '.' : 'Il segreto di ' + e.a + ' era già pubblico: nessuna penale.', e.esito === 'giusta' ? 'bene' : e.esito === 'sbagliata' ? 'male' : '');
  }
}
function manda(percorso, dati) {
  if (invio || !V || V.pausa) return Promise.resolve();
  const partenza = Date.now(); dati = dati || {}; if (V.partita != null) dati.partita = V.partita; occupato(true);
  return api('POST', API + '/gioco/' + percorso, dati).then((j) => {
    if (j._s === 401) { esci(); return; }
    if (j.errore) { if (typeof j.gioco === 'boolean') { orologio(j, partenza); connessione(true); const m = j.messaggio; ricevi({ ...j, messaggio: null }); toast(m || 'Richiesta non accettata.', 'male'); } else toast(j.messaggio || 'Richiesta non accettata.', 'male'); ver = ''; return j; }
    if (typeof j.gioco !== 'boolean') throw new Error('Risposta incompleta');
    orologio(j, partenza); connessione(true); ricevi(j); return j;
  }).catch(() => { connessione(false); toast('Invio non confermato. Controlla appena torna la connessione.', 'male'); }).finally(() => { occupato(false); prossimoGiro(ver ? null : 0); });
}
const bene = (j) => j && !j.errore;

/* ---------- Pezzi di schermata ---------- */
/* Il segreto senza il nome davanti, quando la schermata dice già di chi parla. */
const nudo = (t) => { const x = String(t).replace(/^[^a-z:]{3,60}: /, ''); return x.charAt(0).toUpperCase() + x.slice(1); };
const ospite = (pg) => V.giocatori.find((x) => x.pg === pg) || { pg, nome: '', personaggio: PGN(pg).nome };
const primo = (n) => String(n).split(' ')[0];
const breve = (n) => { const u = primo(n); return V.giocatori.filter((x) => primo(x.nome) === u).length > 1 ? n : u; };
const daFare = () => (V.buste && V.buste.attive ? V.buste.offerte.length + V.buste.mie.filter((m) => m.stato === 'in_mano' && !m.aperta).length : 0);
const fascia = () => { const f = V.io.fascia; return !f ? 'punti' : f.top >= f.su ? 'punti' : 'tra i primi ' + f.top; };
function testa() {
  const nascosti = V.fase === 'verdetto' || (V.fase === 'finale' && !V.finale.fine);
  return '<header class="testa"><button type="button" data-vai="io" aria-label="La tua pagina: segreto, storia e regole">' + ovale(V.io.pg) + '<span><b>' + esc(V.io.personaggio) + '</b><small>' + (V.prova ? 'Partita di prova' : 'Segreto, storia e regole') + '</small></span></button>' + (nascosti ? '' : '<div class="pt"><b>' + pt(V.io.punti) + '</b><small>' + fascia() + '</small></div>') + '</header>';
}
function menu(q) {
  if (V.fase === 'finale') return ''; const n = daFare();
  return '<nav class="menu" aria-label="Sezioni">' + [['adesso', 'martello', 'Adesso'], ['buste', 'busta', 'Buste'], ['tavolo', 'tavolo', 'Tavolo']].map(([v, i, t]) => '<button type="button" data-vai="' + v + '"' + (v === q ? ' aria-current="page"' : '') + '>' + ic(i) + t + (v === 'buste' && n ? '<i aria-label="' + n + ' da guardare">' + n + '</i>' : '') + '</button>').join('') + '</nav>';
}
/* La barra che riporta al momento in corso, quando si è altrove. */
function corso() {
  const a = V.asta, f = V.fase; let h = null;
  if (a && a.st === 'aperta') h = sig(a.n) + '<span><b>' + pt(a.prezzo) + '</b> punti, <span data-tempo></span></span><span>' + (a.inTesta ? 'Sei in testa' : 'Torna all’asta') + '</span>';
  else if (f === 'brindisi') h = '<span>Brindisi, <span data-tempo></span></span><span>Scegli</span>';
  else if (f === 'voto') h = '<span>Si vota</span><span>' + (V.voto.mio ? 'Rivedi il voto' : 'Vota') + '</span>';
  else if (f === 'biglietto' && !V.biglietto.letto) h = '<span>Il Conte ti ha scritto</span><span>Leggi</span>';
  return h ? '<button type="button" class="corso" data-vai="adesso">' + h + '</button>' : '';
}
function orario() {
  if (V.asta && V.asta.st === 'aperta') return { scade: V.asta.scade, max: V.asta.durata, fermo: V.pausa };
  if (V.brindisi) return { scade: V.brindisi.scade, max: 60000, fermo: V.pausa };
  if (V.processo && V.processo.fino) return { scade: V.processo.fino, max: 180000, corre: 30000, fine: 'Tempo scaduto', fermo: V.pausa };
  return null;
}
function tassa() {
  const p = V.io.pigrizia; if (!p) return ''; const n = p.servono || 3, k = Math.min(n, p.offerte || 0);
  return '<div class="punti3"><span>' + (p.fatto ? 'Giro a posto, niente tassa' : 'Fai ' + n + ' offerte per evitare la tassa di ' + p.tassa) + '</span>' + Array.from({ length: n }, (_, i) => '<i class="' + (p.fatto || i < k ? 'si' : '') + '"></i>').join('') + '</div>';
}
const segreto = () => esc(V.io.segreto) + (V.io.vizi && V.io.vizi.length ? '<br><small style="font:400 15px/1.3 var(--ui);color:var(--seppia)">I tuoi vizi: ' + esc(V.io.vizi.join(', ')) + '</small>' : '');
const bigliettini = () => { const l = V.io.lettere; return [l && l.informazione && 'Una cosa che sai: ' + esc(l.informazione.testo), l && l.minaccia && 'Una cosa che ti preoccupa: ' + esc(l.minaccia)].filter(Boolean).join('<br><br>'); };
const nBig = () => { const l = V.io.lettere; return (l && l.informazione ? 1 : 0) + (l && l.minaccia ? 1 : 0); };
const copriBig = () => (nBig() ? copri('big', nBig(), nBig() > 1 ? 'I tuoi due bigliettini' : 'Il tuo bigliettino', 'Tieni premuto per leggere', bigliettini()) : '');
const vizi = (v) => (v && v.length ? '<p style="font-size:15.5px">Vizi: <b>' + esc(v.join(', ')) + '</b></p>' : '');

/* ---------- Adesso: quello che comanda il Conte ---------- */
const ADESSO = {
  attesa: () => ({ tc: 'centro', t: '<p class="riga1">Buonasera, ' + esc(primo(V.io.nome)) + '. Stasera sei</p>' + raggi(grande(V.io.pg), 1) + '<h1>' + esc(V.io.personaggio) + '</h1><p class="sotto giu8">' + esc(V.io.ruolo) + '</p>',
    targa: 'Aspetta il via del Conte', m: '<div class="due2"><span>Parti con <b>5.000 punti</b></span><span>In palio <b>' + V.montepremi + ' €' + (V.prova ? ' finti' : '') + '</b></span></div>' + btn('Leggi il tuo segreto', 'data-vai="io"') }),
  regole: () => ({ tc: 'stretto', t: '<h1>Vince chi ha più punti</h1><p class="sotto giu8">Si parte da 5.000. A pari merito si divide il premio.</p>', targa: 'Come si gioca', mc: 'foglio', m: regole() }),
  asta() {
    const a = V.asta, mia = V.buste && V.buste.mie.find((m) => m.n === a.n), lbl = '<p class="detto lbl' + (a.etichetta.length > 66 ? ' fitto' : '') + '">«' + esc(a.etichetta) + '»</p>', avv = a.avviso ? 'Questa busta <b>potrebbe parlare di te</b>.' : 'Questa busta <b>non parla di te</b>.';
    if (a.st === 'lettura') return { tc: 'centro', t: '<p class="riga1">Busta ' + a.n + ' di ' + V.busteTot + ', giro ' + a.giro + '</p>' + raggi(bu(a.n, 212)) + lbl, targa: 'Ascolta il Conte', m: '<p class="al">' + avv + ' Tra poco si offre.</p>' + tassa() };
    if (a.st === 'aperta') {
      const tetto = a.tetto || 1500, visti = new Set(); let m;
      if (a.inTesta) m = '<div class="testaa">' + ic('corona') + '<span><b>Sei in testa</b><small>Se vinci ti restano ' + pt(V.io.punti - a.prezzo) + ' punti</small></span></div>';
      else if (V.io.punti <= a.prezzo) m = '<p class="al" style="padding:26px 0">Non hai abbastanza punti per rilanciare.</p>';
      else m = '<p>' + avv + (a.avviso ? '' : ' Quanto offri?') + '</p><div class="rilanci">' + (a.passi || [10, 25, 50]).map((p) => { const n = Math.min(tetto, a.prezzo + p); if (visti.has(n)) return ''; visti.add(n); return '<button type="button" class="btn" data-a="offri" data-passo="' + p + '" data-visto="' + a.prezzo + '" aria-label="Offri ' + n + ' punti"' + (n > V.io.punti ? ' disabled' : '') + '>' + pt(n) + '<small>+' + (n - a.prezzo) + '</small></button>'; }).join('') + '</div>';
      return { tc: 'centro', t: '<div class="giubusta">' + raggi(bu(a.n, a.etichetta.length > 66 ? 168 : a.etichetta.length > 52 ? 180 : 200)) + '</div>' + lbl + '<p class="prezzo' + (ui.asta && ui.asta.su === a.prezzo ? ' su' : '') + '">' + pt(a.prezzo) + '</p><p class="sotto">' + (a.inTesta ? 'la tua offerta' : a.prezzo ? 'offerta attuale' : 'base d’asta') + '</p>', timer: orario(), m: m + tassa() };
    }
    if (a.haComprato && mia && mia.stato === 'salva') return { tc: 'centro', t: raggi(bu(a.n, 212), 1) + '<h1>Era la tua busta</h1><p class="sotto giu8">Ripresa per ' + pt(a.esito.prezzo) + ' punti</p>', targa: 'Al sicuro, quasi', m: '<p class="al">Nessuno può più svelarla dalla busta. Chi indovina il tuo segreto può ancora accusarti.</p>' + copri('mia' + a.n, a.n, 'Cosa c’era scritto', 'Tieni premuto per leggere', esc(nudo(mia.testo))) + tassa() };
    if (a.haComprato && mia) return { tc: 'centro', t: raggi(bu(a.n, 212), 1) + '<h1>È tua per ' + pt(a.esito.prezzo) + ' punti</h1><p class="detto giu8" style="font-size:24px">«' + esc(a.etichetta) + '»</p>', targa: mia.aperta ? 'L’hai già letta' : 'Cosa ne fai?',
      m: mia.aperta ? btn('Vai alla busta', 'data-vai="buste"') : '<div class="scelte">' + riga('apri', 'Aprila', 'Scopri di chi parla, poi puoi svelarla: +' + V.smaschera.premio, 'data-a="apri" data-n="' + a.n + '"') + riga('vendi', 'Vendila chiusa', 'Scegli a chi e a quanto', 'data-a="vendi" data-n="' + a.n + '"') + riga('tieni', 'Tienila per dopo', 'Finché resta chiusa non ti dà punti', 'data-vai="buste"') + '</div>' };
    if (a.esito.venduta) return { tc: 'centro', t: raggi(bu(a.n, 212)) + '<h1>Venduta a ' + pt(a.esito.prezzo) + ' punti</h1><p class="detto giu8" style="font-size:24px">«' + esc(a.etichetta) + '»</p>', targa: 'Asta chiusa', m: '<p class="al">' + (a.haComprato ? 'La busta non è più tra le tue.' : 'Qualcuno al tavolo adesso ha un segreto in mano. Fallo parlare.') + '</p>' + tassa() };
    return { tc: 'centro', t: raggi(bu(a.n, 212)) + '<h1>' + (a.esito.gia ? 'Un segreto già noto' : 'Nessuna offerta') + '</h1><p class="sotto giu8">' + (a.esito.gia ? 'Questa busta non va all’asta.' : 'La legge il Conte, a voce alta.') + '</p>', targa: 'Ora lo sanno tutti', m: '<p class="dito al">«' + esc(a.esito.testo) + '»</p>' + tassa() };
  },
  biglietto() {
    const b = V.biglietto, t = '<p class="lungo">' + esc(b.testo) + '</p><p class="lettera" style="margin:0"><span class="fi" style="display:block">Ottavio</span></p>';
    if (ui.biglietto && !b.letto) return { tc: 'stretto', t: '<h1>Un biglietto per te</h1>', targa: 'Leggi da solo', mc: 'foglio', m: t + '<div class="spinta"></div><div class="fisso">' + btn('Ho letto', 'data-a="letto"') + '</div>' };
    return { tc: 'centro', t: raggi(bu('O', 230), 1) + '<h1>Il Conte ti ha scritto</h1>', targa: 'Solo per te', m: b.letto ? copri('biglietto', 'O', 'Il biglietto', 'Tieni premuto per rileggerlo', esc(b.testo)) + '<p class="al">Tienilo per te. Tra poco si riparte.</p>' : btn('Aprilo, senza farlo vedere', 'data-a="apri-biglietto"') };
  },
  brindisi() {
    const b = V.brindisi;
    return { tc: 'centro brinda', t: raggi('<svg width="172" height="218" viewBox="0 0 150 190" fill="none" stroke="#f0d195" stroke-width="3" stroke-linecap="round" aria-hidden="true"><path d="M14 22h122c0 42-26 66-61 66S14 64 14 22z" fill="#113633"/><path d="M22 44h106c-6 26-26 38-53 38S28 70 22 44z" fill="#7b2028" stroke="none"/><path d="M75 88v74M42 172c8-8 20-10 33-10s25 2 33 10z" fill="#0c2826"/><path d="M52 22c2 24 8 42 23 58M98 22c-2 24-8 42-23 58M75 22v58" stroke-width="1.2"/></svg>', .26) + '<h1 style="font-size:38px;margin-top:-6px">' + (b.volte > 1 ? 'Un’altra possibilità' : 'L’ultimo brindisi') + '</h1>' + (b.scelta ? '' : '<p class="sotto giu8" style="max-width:19em">Scegli senza farti vedere. Se versano in tanti, si estrae chi l’ha fatto davvero.</p>'), timer: orario(),
      m: '<div class="calici"><button type="button" data-a="brindisi" data-s="brindo">' + ic('calice') + '<b>Brindo</b><small>Non rischi niente</small></button><button type="button" data-a="brindisi" data-s="verso">' + ic('veleno') + '<b>Verso il veleno</b><small>Ti va bene: +1.500<br>Ti prendono: −2.000</small></button></div>' + (b.scelta ? copri('brindisi', '✓', 'Scelta registrata', 'Tieni premuto per controllarla. Puoi cambiarla.', b.scelta === 'verso' ? 'Verso il veleno.' : 'Brindo.') : '<p class="al">Se non scegli, brindi.</p>') };
  },
  nessuno: () => ({ tc: 'centro', t: raggi(conte()) + '<h1>Il Conte vi guarda</h1><p class="sotto giu8">Nessuno ha versato il veleno.</p>', targa: 'Silenzio', m: '<p class="al">Ascolta cosa dice adesso.</p>' }),
  morte: () => ({ tc: 'centro', t: raggi(conte(), .26) + '<h1>Il Conte è morto</h1><p class="sotto giu8">Il suo fantasma sta per tornare.</p>', targa: 'Silenzio', m: '<p class="al">Metti il telefono a faccia in giù.</p>' }),
  processo() {
    const p = V.processo, n = p.indizi.length;
    return { t: '<h1>Chi ha ucciso il Conte?</h1>' + (n ? indizi(p) + '<button type="button" class="testo" style="align-self:flex-start;padding:0" data-vai="buste">Rileggi i segreti svelati</button>' : '<p class="sotto giu8">Il Conte Fantasma sta per dare gli indizi.</p>'), targa: p.finalisti ? 'I sospettati' : 'Ascolta gli indizi', timer: p.fino ? orario() : null,
      m: sospettati(p.finalisti || p.ritratti.map((x) => x.pg)) + '<p class="al" style="font-size:15.5px">' + (p.fino ? 'Difese, domande, accuse. Le buste valgono ancora. Poi si vota.' : 'Ognuno ha uno o due vizi tra ' + esc(p.vizi.join(', ').toLowerCase()) + '.') + '</p>' };
  },
  voto() {
    const v = V.voto, io = V.io.pg, tra = v.tra.filter((x) => x !== io), s = ui.voto || v.mio, sono = v.tra.includes(io);
    if (!v.giurato) return { t: '<h1>Il tavolo decide</h1>' + indizi(V.processo), targa: v.arrivati + ' voti su ' + v.giurati, m: sospettati(v.tra) + '<p class="al">Se sei innocente e il tavolo ti assolve, guadagni 50 punti.</p>' };
    return { t: '<h1>' + (v.round > 1 ? 'Parità: si rivota' : 'Chi ha ucciso il Conte?') + '</h1>' + indizi(V.processo) + '<button type="button" class="testo" style="align-self:flex-start;padding:0" data-vai="buste">Rileggi i segreti svelati</button>', targa: v.arrivati + ' voti su ' + v.giurati,
      m: '<div class="g g3" style="margin-top:0' + (tra.length > 3 ? ';grid-template-columns:repeat(' + Math.min(5, tra.length) + ',1fr)' : tra.length < 3 ? ';grid-template-columns:repeat(' + tra.length + ',minmax(0,118px));justify-content:center' : '') + '">' + tra.map((pg) => { const o = ospite(pg); return '<button type="button" data-a="sospetto" data-pg="' + esc(pg) + '" aria-pressed="' + (s === pg) + '">' + foto(pg) + '<b>' + esc(PGN(pg).corto) + '</b><small>' + esc(breve(o.nome)) + '</small></button>'; }).join('') + '</div>' +
        (v.mio && s === v.mio ? btn('Hai votato ' + esc(breve(ospite(v.mio).nome)), 'disabled') : btn(s ? 'Vota ' + esc(breve(ospite(s).nome)) : 'Tocca un ritratto', s ? 'data-a="vota" data-pg="' + esc(s) + '"' : 'disabled')) + '<p class="al" style="font-size:15px;margin:-3px 0">' + (v.mio ? 'Puoi cambiare finché il Conte non chiude. ' : 'Se indovini +50. ' + (sono ? 'Non puoi votare te. ' : '')) + 'Allo scrutinio il voto è pubblico.</p>' };
  },
  scrutinio() {
    const s = V.scrutinio, fatti = s.voti.length;
    return { t: '<h1>Lo scrutinio</h1><p class="sotto" style="margin-top:3px">Un sigillo per ogni voto</p><ul class="conta">' + s.tra.map((pg) => { const da = s.voti.map((x, i) => ({ ...x, i })).filter((x) => x.per === pg), o = ospite(pg); return '<li>' + foto(pg) + '<div><b>' + esc(o.nome) + '</b><span class="cere">' + da.map((x) => '<span' + (x.i === fatti - 1 ? ' class="cade"' : '') + '>' + sig('') + '</span>').join('') + '</span><small>' + esc(da.map((x) => breve(x.da)).join(', ')) + '</small></div><span class="n">' + (s.conteggio[pg] || 0) + '</span></li>'; }).join('') + '</ul>',
      targa: fatti + (fatti === 1 ? ' voto su ' : ' voti su ') + s.totale, m: s.pari ? '<h2 class="al">Parità</h2><p class="al">Si rivota, una volta sola.</p>' : fatti ? '<p class="dito al">' + esc(s.voti[fatti - 1].da) + ' ha votato ' + esc(ospite(s.voti[fatti - 1].per).nome) + '</p>' : '<p class="al">Il Conte legge i voti, uno alla volta.</p>' };
  },
  verdetto() { const o = ospite(V.verdetto.condannato); return { tc: 'centro', t: '<p class="riga1">Il tavolo ha condannato</p>' + raggi(grande(o.pg)) + '<h1>' + esc(o.nome) + '</h1><p class="sotto giu8">' + esc(o.personaggio) + '</p>', targa: 'La sentenza', m: '<h2 class="al">Avrà ragione?</h2>' + (V.verdetto.sorteggio ? '<p class="al">Dopo due parità ha deciso la sorte.</p>' : '') }; },
  finale() {
    const f = V.finale;
    if (f.passo === 1 && !f.delitto) return { tc: 'centro', t: raggi(conte(), 1) + '<h1>Il Conte è vivo</h1><p class="sotto giu8">Nessuno ha versato il veleno.</p>', targa: 'Il finale', m: '<p class="al">' + (V.prova ? 'Ascoltate il suo annuncio.' : 'E la Busta Nera sta per aprirsi.') + '</p>' };
    if (f.passo === 1) { const k = f.assassino, sono = k.pg === V.io.pg; return { tc: 'centro', t: '<p class="riga1">L’assassino era</p>' + raggi(grande(k.pg, '<span class="fascetta cade banda">' + (k.preso ? 'Preso' : 'L’ha fatta franca') + '</span>'), 1) + '<h1>' + esc(k.nome) + '</h1><p class="sotto giu8">' + esc(k.personaggio) + '</p>', targa: sono ? 'Leggila ad alta voce' : 'La confessione', m: '<p class="dito al">«' + esc(k.epilogo) + '»</p>' }; }
    if (f.passo === 4 && f.premi) return { tc: 'centro', t: '<h1>I più astuti della serata</h1><div class="g podio" style="align-self:stretch;margin-top:18px">' + [1, 0, 2].filter((i) => f.premi[i]).map((i) => { const x = f.premi[i]; return '<div>' + foto(x.pg) + '<span class="targa">' + (i + 1) + '°</span><b style="display:block;font-weight:500">' + esc(breve(x.nome)) + '</b><span class="num">+' + x.punti + '</span></div>'; }).join('') + '</div>', targa: 'I premi del Conte', m: '<p class="al">I punti entrano in classifica. Ora i conti.</p>' };
    if (f.passo >= 2 && f.passo <= 4) return { tc: 'centro', t: raggi(f.passo === 4 ? bu('✕', 230) : '<span style="color:var(--oro)" class="manona">' + ic('mano') + '</span>', f.passo === 4 ? 1 : .26) + '<h1>' + esc(f.titolo) + '</h1>', targa: f.passo === 4 ? 'La Busta Nera' : 'Ascolta il Conte', m: '<p class="dito al">' + esc(f.testo) + '</p>' };
    const nomi = f.vincitori || [], el = nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi[0], euro = (n) => n.toLocaleString('it-IT', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
    const io = f.classifica.find((r) => r.pg === (ui.conti || V.io.pg)), righe = f.classifica.slice().reverse();
    return { k: 'classifica' + (f.fine ? 'f' : ''), tc: 'fina', t: (f.fine ? raggi(grande(righe[0].pg), 1) + '<h1>' + (nomi.length > 1 ? 'Vincono ' : 'Vince ') + esc(el) + '</h1><p class="sotto" style="margin-top:3px">' + (nomi.length > 1 ? euro(f.premio) + ' € a testa' : euro(V.montepremi) + ' €' + (V.prova ? ' finti' : '') + ', tutto il montepremi') + (f.restoCentesimi ? '. Resto da dividere: ' + f.restoCentesimi + ' centesimi' : '') + '</p>' : '<h1>Dall’ultimo al primo</h1><p class="sotto" style="margin-top:3px">' + (f.mancano === 1 ? 'Ne manca uno' : 'Ne mancano ' + f.mancano) + '</p>') +
      '<ol class="fine">' + righe.map((r) => '<li class="' + (r.pg === V.io.pg ? 'io' : '') + '"><button type="button" data-a="conti" data-pg="' + esc(r.pg) + '" aria-label="' + esc(r.pos + '. ' + r.nome + ', ' + pt(r.totale) + ' punti. Vedi i conti') + '"><span class="p">' + r.pos + '</span>' + ovale(r.pg) + '<span>' + (r.pg === V.io.pg ? 'Tu' : esc(r.nome)) + '</span><span class="n">' + pt(r.totale) + '</span></button></li>').join('') + '</ol>',
      targa: !io ? null : (io.pg === V.io.pg ? 'Tu' : esc(breve(io.nome))) + ', ' + io.pos + '° posto', m: io ? '<div class="leggenda"><span>Buste e segreti <b>' + pt(io.asta) + '</b></span><span>Veleno <b>' + seg(io.delitto) + '</b></span><span>Voto <b>' + seg(io.processo) + '</b></span>' + (io.premio ? '<span>Premio <b>' + seg(io.premio) + '</b></span>' : '') + '</div>' : null };
  }
};
const indizi = (p) => '<ul class="indizi" style="margin-top:8px">' + p.indizi.map((t, i) => '<li>' + sig(i + 1) + '<span>' + esc(t) + '</span></li>').join('') + '</ul>';
const sospettati = (L) => '<div class="g g5" style="grid-template-columns:repeat(' + Math.max(3, Math.min(5, L.length)) + ',1fr)">' + L.map((pg) => { const o = ospite(pg), f = ((V.processo && V.processo.ritratti) || []).find((x) => x.pg === pg); return '<div' + (f && f.fuori ? ' style="opacity:.45"' : '') + '>' + foto(pg) + '<b style="display:block;margin-top:5px;font-weight:500">' + esc(PGN(pg).corto) + '</b><small>' + esc(breve(o.nome)) + '</small></div>'; }).join('') + '</div>';
/* Il messaggio dopo il brindisi: si apre una volta sola e resta pochi secondi. */
function messaggio(o) {
  const m = V.messaggio; if (!m) return o;
  if (m.fino > ora() && coperto) return { ...o, targa: 'Solo per te', timer: null, m: btn('Riprendi la lettura', 'data-a="scopri-msg"'), mc: '' };
  if (m.testo && m.fino > ora()) return { ...o, targa: null, timer: { scade: m.fino, max: 5000, corre: 0 }, m: '<p class="dito al">' + esc(m.testo) + '</p><p class="al">Tra poco si cancella.</p>', mc: '' };
  if (!m.daAprire) return o;
  const b = btn('Il Conte ti ha lasciato un messaggio', 'data-a="messaggio"', V.fase === 'morte' ? '' : 'due', 'Resta 5 secondi: leggilo senza farlo vedere');
  return V.fase === 'morte' ? { ...o, targa: 'Solo per te', m: b } : { ...o, m: b + (o.m || '') };
}
let fineMsg = 0;
function controllaMessaggio() { clearTimeout(fineMsg); if (!V || !V.messaggio || !V.messaggio.fino || V.pausa) return; const r = V.messaggio.fino - ora(); if (r <= 0) { V.messaggio = null; disegna(); sveglia(); } else fineMsg = setTimeout(controllaMessaggio, Math.min(r + 20, 1000)); }

function regole() {
  const S = V.smaschera || { premio: 500, penale: 1500, errore: 100 };
  return '<div class="scelte">' + riga('martello', 'Compra le buste', 'Ognuna nasconde il segreto di qualcuno. Rilanci anonimi, al massimo 1.500. Quelle invendute le legge il Conte.') + riga('apri', 'Usale', 'Svela, vendi o tieni. Se la leggi non puoi più accusare quella persona. Ricomprare la tua ti protegge dalla busta, non dalle accuse.') + riga('occhio', 'Smaschera a parole', 'Scrivi al Conte cosa nasconde qualcuno. Basta il succo.') + '</div><div class="dl"><h3>Quanto vale</h3>' +
    voceMov('Sveli o indovini un segreto', S.premio) + voceMov('Ti smascherano', -S.penale) + voceMov('Accusa sbagliata', -S.errore) + voceMov('Un giro senza muoverti', -500) + voceMov('I premi del Conte, alla fine', '+750 +500 +250', 'su') + '</div><p class="dl">Per non pagare il giro bastano tre offerte, oppure un’accusa, o una busta comprata, venduta o svelata.</p><p class="dl">' + (V.prova ? 'Dopo l’ultimo giro ascolta il Conte.' : 'Dopo l’ultimo giro il Conte aprirà la Busta Nera. Chi c’è dentro perde tutto. Solo il brindisi può fermarlo.') + '</p>';
}

/* ---------- Le altre pagine ---------- */
const VISTE = {
  io: () => ({ tc: 'stretto', t: torna('Torna al gioco', 'data-vai="adesso"') + '<div class="chi" style="--f:104px">' + foto(V.io.pg) + '<div><h1>' + esc(V.io.personaggio) + '</h1><p>' + esc(V.io.ruolo) + '</p></div></div>', targa: 'Solo per te', mc: 'foglio', corso: 1,
    m: copri('segreto', '✦', 'Il tuo segreto', V.io.smascherato ? 'Ormai è pubblico' : 'Tieni premuto per leggerlo', segreto()) + copriBig() + '<div class="dl"><h3>La tua storia</h3><p style="color:var(--inch)">' + esc(PGN(V.io.pg).storia) + '</p></div><div class="dl"><h3>I tuoi punti: ' + pt(V.io.punti) + '</h3>' + (V.io.fascia ? '<p style="margin-bottom:4px">' + (V.io.fascia.top >= V.io.fascia.su ? 'In questo momento sei nella parte bassa.' : 'In questo momento sei tra i primi ' + V.io.fascia.top + ' su ' + V.io.fascia.su + '.') + ' Nessuno vede i punti degli altri fino al finale.</p>' : '') + ((V.io.movimenti || []).map((m) => voceMov(esc(m.m), m.d)).join('') || '<p>Ancora nessun movimento.</p>') + '</div><button type="button" class="apri" data-vai="regole">Come si gioca' + ic('av') + '</button><button type="button" class="testo" data-a="esci">Esci da questo telefono</button>' }),
  regole: () => ({ tc: 'stretto', t: torna('La tua pagina', 'data-vai="io"') + '<h1>Vince chi ha più punti</h1><p class="sotto giu8">Si parte da 5.000. A pari merito si divide il premio.</p>', targa: 'Come si gioca', mc: 'foglio', m: regole(), corso: 1 }),
  buste() {
    const L = (V.serata || []).slice().reverse(), B = V.buste, mie = B ? B.mie : [], restano = V.busteTot - L.length, att = B && B.attive; let h = '';
    const t = '<h1>Le buste della serata</h1>' + (L.length ? '<ul class="elenco giu8">' + L.map((b) => { const mia = mie.find((m) => m.n === b.n), r = b.pg && B.rivelate.find((x) => x.pg === b.pg);
      return '<li>' + sig(b.n, b.stato === 'svelata' ? 'rotto' : '') + '<div><p class="t">' + esc(b.etichetta) + '</p><small>' + (r ? 'Svelata, ' + esc(PGN(b.pg).corto) + ': ' + esc(nudo(r.testo)) : b.stato === 'asta' ? 'All’asta adesso' : b.stato === 'lettura' ? 'Sta per andare all’asta' : mia ? (mia.stato === 'salva' ? 'È la tua, l’hai ripresa' : 'È nella tua mano') : 'Venduta a ' + pt(b.prezzo) + ', ancora segreta') + '</small></div></li>'; }).join('') + (restano > 0 && V.fase !== 'brindisi' ? '<li>' + sig(restano, 'vuoto') + '<small style="font-size:16px;margin:0">' + (restano === 1 ? 'Ancora una da battere' : 'Ancora ' + restano + ' da battere') + '</small></li>' : '') + '</ul>' : '<p class="sotto giu8">Compaiono qui dalla prima asta.</p>') + altriSvelati(L);
    if (B) {
      B.offerte.forEach((o) => { const da = V.giocatori.find((x) => x.nome === o.da), poco = V.io.punti < o.prezzo; h += '<div class="' + (h ? 'stacco' : '') + '"><div class="inmano">' + ovale(da ? da.pg : '') + '<div><h2>' + esc(breve(o.da)) + ' ti offre la busta ' + o.n + '</h2><p>' + (o.prezzo ? 'Per ' + pt(o.prezzo) + ' punti, ' : 'In regalo, ') + (o.aperta ? 'già letta da chi vende' : 'ancora chiusa') + '</p></div></div>' + (att ? '<div class="coppia giu8">' + btn(poco ? 'Punti insufficienti' : 'Compra', 'data-a="accetta" data-n="' + o.n + '"' + (poco ? ' disabled' : '')) + btn('No, grazie', 'data-a="rifiuta" data-n="' + o.n + '"', 'due') + '</div>' : '') + '</div>'; });
      mie.forEach((m) => {
        const due = B.offerte.length ? 'due' : '';
        h += '<div class="' + (h ? 'stacco' : '') + '"><div class="inmano">' + bu(m.n) + '<div><p class="t">«' + esc(m.etichetta) + '»</p><p>' + (m.stato === 'salva' ? 'È la tua: da qui nessuno può svelarla' : m.vendita ? 'In vendita a ' + esc(breve(m.vendita.a)) + ' per ' + pt(m.vendita.prezzo) : m.aperta ? 'Parla di ' + esc(PGN(m.chi.pg).corto) + ', cioè ' + esc(breve(m.chi.nome)) : 'Ancora chiusa: non ti dà punti') + '</p></div></div>' +
          (m.testo ? '<div class="giu8">' + copri('b' + m.n, m.n, 'Cosa c’è scritto', 'Tieni premuto per leggere', esc(m.testo)) + '</div>' : '') +
          (m.stato === 'salva' || !att ? '' : '<div class="coppia giu8">' + (m.aperta ? btn('Svela, +' + V.smaschera.premio, 'data-a="svela" data-n="' + m.n + '"', due) : btn('Aprila', 'data-a="apri" data-n="' + m.n + '"', due)) + (m.vendita ? btn('Ritira', 'data-a="ritira" data-n="' + m.n + '"', 'due') : btn('Vendi', 'data-a="vendi" data-n="' + m.n + '"', 'due')) + '</div>') + '</div>';
      });
    }
    return { t, targa: 'Nella tua mano', m: h || '<p class="al">' + (B ? 'Nessuna busta. Vinci un’asta o comprane una da un altro ospite.' : 'Qui terrai le buste che compri.') + '</p>', corso: 1, menu: 'buste' };
  },
  letta() {
    const m = V.buste && V.buste.mie.find((x) => x.n === P.n); if (!m || !m.aperta) return null; const o = m.chi;
    return { k: 'letta' + P.n, tc: 'centro', t: (P.scena ? '<div class="scena1">' + raggi(bu(m.n, 232), 1) + '</div>' : '') + '<div class="' + (P.scena ? 'scena2 ' : '') + 'pila"><p class="riga1">La busta ' + m.n + ' parla di</p>' + grande(o.pg) + '<h1>' + esc(o.personaggio) + '</h1><p class="sotto" style="margin-top:3px">' + esc(o.nome) + ', al tavolo con te</p></div>', targa: 'Lo sai solo tu',
      m: '<p class="dito">' + esc(nudo(m.testo)) + '</p>' + vizi(m.vizi) + '<p style="font-size:15.5px">Avendola letta, non puoi più accusare ' + esc(breve(o.nome)) + ' a parole.</p>' + (V.buste.attive ? btn('Svela a tutti', 'data-a="svela" data-n="' + m.n + '"', '', '+' + V.smaschera.premio + ' a te, fino a −' + pt(V.smaschera.penale) + ' a ' + esc(breve(o.nome))) + '<div class="coppia">' + btn('Vendi', 'data-a="vendi" data-n="' + m.n + '"', 'due') + btn('Tieni il segreto', 'data-vai="buste"', 'due') + '</div>' : ''), corso: 1, menu: 'buste' };
  },
  vendi() {
    const m = V.buste && V.buste.mie.find((x) => x.n === P.n && x.stato === 'in_mano'); if (!m || !V.buste.attive) return null; const a = V.giocatori.find((x) => x.id === P.a);
    return { k: 'vendi' + P.n, tc: 'stretto', t: torna('Buste', 'data-vai="buste"') + '<div class="inmano" style="--w:104px">' + bu(m.n) + '<p class="detto" style="font-size:24px">«' + esc(m.etichetta) + '»</p></div>', targa: 'Vendi la busta ' + m.n, mc: 'foglio', corso: 1,
      m: '<h2>A chi la vendi?</h2><div class="g g5">' + V.giocatori.filter((x) => x.pg !== V.io.pg).map((x) => '<button type="button" data-a="achi" data-id="' + x.id + '" aria-pressed="' + (P.a === x.id) + '">' + foto(x.pg) + '<b>' + esc(breve(x.nome)) + '</b></button>').join('') + '</div><div class="stacco"><h2 style="margin-bottom:8px">A quanto?</h2><div class="passo largo">' + [-100, -10].map((d) => '<button type="button" data-a="prezzo" data-d="' + d + '">−' + -d + '</button>').join('') + '<b>' + pt(P.prezzo) + '</b>' + [10, 100].map((d) => '<button type="button" data-a="prezzo" data-d="' + d + '">+' + d + '</button>').join('') + '</div></div><p class="al" style="font-size:15.5px">' + (m.aperta ? 'Chi compra saprà che l’hai già letta.' : 'Nemmeno tu sai di chi parla.') + '</p><div class="spinta"></div>' + btn(!a ? 'Scegli a chi' : P.prezzo ? 'Proponi a ' + esc(breve(a.nome)) + ' per ' + pt(P.prezzo) : 'Regala a ' + esc(breve(a.nome)), a ? 'data-a="proponi" data-n="' + m.n + '"' : 'disabled') };
  },
  tavolo() {
    const n = V.giocatori.length, S = V.smaschera, col = n <= 4 ? 2 : n <= 9 ? 3 : 4;
    return { t: '<h1>Il tavolo</h1><p class="sotto" style="margin-top:2px">Tocca un ritratto: storia, legami, accusa.</p>' + (S && S.mia ? '<div class="stato"><span>Il Conte sta leggendo la tua accusa a <b>' + esc(breve(S.mia.a)) + '</b></span><button type="button" class="testo" data-a="ritira-accusa">Ritira</button></div>' : '') + '<div class="g tutti" style="--col:' + col + '">' + V.giocatori.map((x) => '<button type="button" data-a="chi" data-pg="' + esc(x.pg) + '" class="' + (x.svelato ? 'sv ' : '') + (x.pg === V.io.pg ? 'tu' : '') + '">' + foto(x.pg) + (x.svelato ? '<span class="fascetta" style="top:34%">Svelato</span>' : '') + '<b>' + (x.pg === V.io.pg ? 'Tu' : esc(PGN(x.pg).corto)) + '</b><small>' + esc(breve(x.nome)) + '</small></button>').join('') + '</div>', corso: 1, menu: 'tavolo' };
  },
  persona() {
    const o = ospite(P.pg), p = PGN(P.pg), S = V.smaschera, r = V.buste && V.buste.rivelate.find((x) => x.pg === P.pg), b = S && S.bersagli.find((x) => x.id === o.id), inGioco = (k) => V.giocatori.some((x) => x.pg === k); let targa, m;
    if (r) { targa = 'Segreto svelato'; m = '<p class="dito">' + esc(nudo(r.testo)) + '</p>' + vizi(r.vizi) + '<p style="font-size:15.5px">' + (r.come === 'accusa' ? 'Smascherato da ' : r.come === 'conte' ? 'Letto dal Conte' : 'Svelato da ') + (r.come === 'conte' ? '' : esc(r.da)) + '.</p>'; }
    else if (!S) { targa = 'Il gioco non è ancora partito'; m = '<p class="al">Si può accusare dalla prima busta fino al voto.</p>'; }
    else if (S.mia && S.mia.id === o.id) { targa = 'Il Conte sta leggendo'; m = copri('acc', '?', 'La tua accusa', 'Tieni premuto per rileggerla', esc(S.mia.testo)) + btn('Ritira l’accusa', 'data-a="ritira-accusa"', 'due'); }
    else if (b && b.letta) { targa = 'Lo sai già'; m = '<p class="al">Hai letto la sua busta: niente accuse. Se ce l’hai ancora, puoi svelarla.</p>' + btn('Vai alle buste', 'data-vai="buste"', 'due'); }
    else if (S.mia) { targa = 'Una alla volta'; m = '<p class="al">Il Conte sta ancora leggendo la tua accusa a ' + esc(breve(S.mia.a)) + '.</p>'; }
    else if (!S.attive) { targa = 'Troppo tardi'; m = '<p class="al">Ormai non si può più accusare.</p>'; }
    else { targa = 'Sai cosa nasconde?'; m = '<div class="due2"><span>Se indovini <b>+' + S.premio + '</b></span><span>Se sbagli <b>−' + S.errore + '</b></span></div>' + btn(bozze[o.id] ? 'Riprendi l’accusa' : 'Accusa ' + esc(breve(o.nome)), 'data-a="accusa" data-pg="' + esc(P.pg) + '"'); }
    return { k: 'persona' + P.pg, tc: 'persona', t: torna('Tavolo', 'data-vai="tavolo"') + raggi(r ? '<div class="sv">' + grande(P.pg, '<span class="fascetta banda alta">Svelato</span>') + '</div>' : grande(P.pg)) + '<h1>' + esc(o.personaggio) + '</h1><p class="sotto">' + esc(o.nome) + ', ' + esc(p.ruolo.charAt(0).toLowerCase() + p.ruolo.slice(1)) + '</p><p class="storia">' + esc(p.storia) + '</p><ul class="elenco">' + p.legami.filter(([k]) => inGioco(k)).map(([k, t]) => '<li>' + ovale(k) + '<div>' + esc(t) + '<small>' + esc(PGN(k).nome) + ', ' + esc(breve(ospite(k).nome)) + '</small></div></li>').join('') + '</ul>', targa, m, corso: 1 };
  },
  accusa() {
    const o = ospite(P.pg), S = V.smaschera, b = S && S.attive && !S.mia && S.bersagli.find((x) => x.id === o.id && !x.letta); if (!b) return null;
    return { k: 'accusa' + P.pg, tc: 'stretto', t: torna(esc(PGN(P.pg).corto), 'data-a="chi" data-pg="' + esc(P.pg) + '"') + '<div class="chi" style="--f:70px">' + foto(P.pg) + '<h1 style="font-size:28px">Cosa nasconde ' + esc(breve(o.nome)) + '?</h1></div>', targa: 'La legge solo il Conte', mc: 'foglio', corso: 1,
      m: '<div><label for="acc-testo">Scrivilo in poche parole, basta il succo</label><textarea id="acc-testo" maxlength="' + S.max + '" autocomplete="off"></textarea></div>' + btn('Manda al Conte', 'data-a="manda" id="acc-manda" data-id="' + o.id + '"') + '<div class="due2"><span>Se indovini <b>+' + S.premio + '</b></span><span>Se sbagli <b>−' + S.errore + '</b></span></div>' + (nBig() ? '<div class="stacco">' + copriBig() + '</div>' : '') };
  },
  attesa() { const m = V.smaschera && V.smaschera.mia; if (!m) return null; return { tc: 'centro', t: raggi(conte()) + '<h1>Il Conte sta leggendo</h1><p class="sotto giu8">Intanto puoi continuare a giocare.</p>', targa: 'Accusa a ' + esc(breve(m.a)), m: '<p class="dito al">«' + esc(m.testo) + '»</p><button type="button" class="testo" data-a="ritira-accusa">Ritira l’accusa</button>', corso: 1, menu: 'tavolo' }; },
  verdetto() {
    const e = P.e, g = e.esito === 'giusta', o = V.giocatori.find((x) => x.id === e.id) || {}, r = V.buste && V.buste.rivelate.find((x) => x.pg === o.pg);
    return { k: 'verdetto' + e.n, tc: 'centro', t: '<div class="' + (g ? 'sv' : '') + '">' + grande(o.pg, g ? '<span class="fascetta cade banda alta">Smascherato</span>' : '') + '</div><h1 style="margin-top:18px">' + (g ? 'Avevi ragione' : e.esito === 'sbagliata' ? 'Non è questo' : 'Era già pubblico') + '</h1><p class="sotto giu8" style="max-width:18em">' + (g ? 'Il segreto di ' + esc(breve(e.a)) + ' adesso è di tutti.' : e.esito === 'sbagliata' ? 'Lo sapete solo tu e il Conte.' : 'Nessuna penale.') + '</p>', targa: g ? '+' + (r && r.premio != null ? r.premio : V.smaschera.premio) + ' punti' : e.esito === 'sbagliata' ? '−' + V.smaschera.errore + ' punti' : 'Zero punti', m: (g && r ? '<p class="dito al">' + esc(nudo(r.testo)) + '</p>' : e.esito === 'sbagliata' ? '<p class="al">Fai parlare ' + esc(breve(e.a)) + ' ancora, poi riprova.</p>' : '') + btn('Torna al tavolo', 'data-vai="tavolo"', 'due'), corso: 1 };
  }
};
/* Segreti svelati la cui busta non è ancora passata all'asta. */
function altriSvelati(L) { const B = V.buste; if (!B) return ''; const a = B.rivelate.filter((r) => !L.some((b) => b.pg === r.pg)); return a.length ? '<h2 style="margin-top:18px">Svelati prima dell’asta</h2><ul class="elenco">' + a.map((r) => '<li>' + ovale(r.pg) + '<div>' + esc(breve(r.nome)) + '<small>' + esc(nudo(r.testo)) + '</small></div></li>').join('') + '</ul>' : ''; }

function disegna() {
  if (!token) return;
  if (!V) { scena({ k: 'attendi', tc: 'centro', t: logo(230) + '<p class="sotto" style="margin-top:14px">Un momento…</p>' }); return; }
  $('velo').hidden = !(V.gioco && V.pausa); app.inert = !!(V.gioco && V.pausa);
  if (!V.gioco || V.spettatore) {
    scena({ k: 'fuori', tc: 'centro', t: logo(230) + '<h1 style="margin-top:22px">' + (V.spettatore ? 'Goditi lo spettacolo' : PROVA ? 'La prova non è ancora partita' : 'Il gioco sta per cominciare') + '</h1><p class="sotto giu8" style="max-width:19em">' + (V.spettatore ? 'Stasera non hai un personaggio in gioco.' : 'Tieni aperta questa pagina: quando il Conte dà il via, compare tutto qui.') + '</p><button type="button" class="testo" data-a="esci">Cambia ospite</button>' }); return;
  }
  if (V.fase === 'finale' && !['adesso', 'io', 'regole'].includes(vista)) vista = 'adesso';
  let o = vista !== 'adesso' && VISTE[vista] ? VISTE[vista]() : null;
  if (!o) { if (vista !== 'adesso') { const da = vista; vista = ['vendi', 'letta'].includes(da) ? 'buste' : ['accusa', 'attesa'].includes(da) ? 'tavolo' : 'adesso'; P = {}; o = VISTE[vista] ? VISTE[vista]() : null; } if (!o) o = null; }
  if (!o) { o = messaggio(ADESSO[V.fase] ? ADESSO[V.fase]() : { tc: 'centro', t: '<h1>Ascolta il Conte</h1>' }); o.k = o.k || 'adesso' + V.fase + (V.asta ? V.asta.n + V.asta.st : '') + (V.finale ? V.finale.passo : '') + (ui.biglietto ? 'b' : ''); o.testa = V.fase === 'finale' && V.finale.passo < 5 ? '' : testa(); o.menu = menu('adesso'); }
  else { o.k = o.k || vista; o.testa = ['buste', 'tavolo', 'letta', 'attesa', 'verdetto'].includes(vista) ? testa() : ''; o.menu = o.menu ? menu(o.menu) : ''; if (o.corso) { o.corso = corso(); } }
  const t = orario(); if (!o.timer && o.corso && t) o.timerCorso = t;
  scena(o); if (o.timerCorso) { SCH.timer = null; SCH.corso = t; } else SCH.corso = null; ticCorso();
  const a = $('acc-testo'); if (a) { const id = Number($('acc-manda').dataset.id); if (a.dataset.di !== String(id)) { a.dataset.di = id; a.value = bozze[id] || ''; } $('acc-manda').disabled = a.value.trim().length < 5; }
  const ann = V.pausa ? 'Pausa' : V.asta && V.asta.st === 'aperta' ? 'Busta ' + V.asta.n + ', ' + V.asta.prezzo + ' punti' + (V.asta.inTesta ? ', sei in testa' : '') : ''; if ($('annuncio').textContent !== ann) $('annuncio').textContent = ann;
  controllaMessaggio();
}
/* Il conto alla rovescia nella barra, quando l'asta va avanti mentre si guarda altro. */
function ticCorso() { const t = SCH.corso; if (!t) return; const r = t.scade - ora(); document.querySelectorAll('#z-corso [data-tempo]').forEach((e) => { e.textContent = t.fermo ? 'pausa' : mmss(r); }); if (r <= 0 && !t.fatto && !t.fermo) { t.fatto = true; ALLO_SCADERE(); } }
setInterval(() => { if (!document.hidden) ticCorso(); }, 250);

/* ---------- Tocchi ---------- */
function vai(v, p) { if (invio || !V || !V.io || V.pausa) return; if (V.messaggio && V.messaggio.fino) coperto = true; vista = v; P = p || {}; ui.biglietto = false; zittoToast(); disegna(); $('z-tavolo').focus({ preventScroll: true }); }
const AZIONI = {
  async esci() { if (V && V.gioco && !V.spettatore && !(await chiedi('Esci da questo telefono?', 'Per rientrare tocchi il tuo ritratto e scrivi il PIN.', 'Esci'))) return; api('POST', API + '/esci', {}).catch(() => {}).finally(esci); },
  'scopri-msg'() { coperto = false; disegna(); }, messaggio() { manda('messaggio'); }, 'apri-biglietto'() { ui.biglietto = true; disegna(); }, letto() { manda('letto').then((j) => { if (bene(j)) { ui.biglietto = false; disegna(); } }); },
  offri(b) { if (!V.asta || V.asta.scade == null || ora() >= V.asta.scade) return; manda('offri', { busta: V.asta.n, visto: Number(b.dataset.visto), passo: Number(b.dataset.passo) }); },
  brindisi(b) { if (ora() >= V.brindisi.scade) return; manda('brindisi', { volte: V.brindisi.volte, scelta: b.dataset.s }).then((j) => { if (bene(j) && !document.hidden) toast('Scelta registrata.'); }); },
  conti(b) { ui.conti = b.dataset.pg; disegna(); },
  sospetto(b) { ui.voto = b.dataset.pg; disegna(); }, vota(b) { manda('voto', { round: V.voto.round, per: b.dataset.pg }).then((j) => { if (bene(j)) { ui.voto = null; disegna(); } }); },
  apri(b) { const n = Number(b.dataset.n); manda('busta', { cosa: 'apri', nb: n }).then((j) => { if (bene(j) && !document.hidden) vai('letta', { n, scena: true }); }); },
  async svela(b) { const n = Number(b.dataset.n), m = V.buste.mie.find((x) => x.n === n); if (!m || !m.chi) return; if (!(await chiedi('Svelare il segreto di ' + breve(m.chi.nome) + '?', 'Lo leggeranno tutti. Tu guadagni fino a ' + V.smaschera.premio + ' punti, ' + breve(m.chi.nome) + ' ne perde fino a ' + pt(V.smaschera.penale) + '. Non si torna indietro.', 'Sì, svela'))) return; manda('busta', { cosa: 'rivela', nb: n }).then((j) => { if (bene(j)) { vai('buste'); toast('Ora lo sanno tutti.', 'bene'); } }); },
  vendi(b) { const n = Number(b.dataset.n), s = (V.serata || []).find((x) => x.n === n); vai('vendi', { n, a: null, prezzo: (s && s.prezzo) || 100 }); },
  achi(b) { P.a = Number(b.dataset.id); disegna(); }, prezzo(b) { P.prezzo = Math.max(0, Math.min(5000, P.prezzo + Number(b.dataset.d))); disegna(); },
  async proponi(b) { const n = Number(b.dataset.n), a = V.giocatori.find((x) => x.id === P.a), prezzo = P.prezzo; if (!a) return; if (!prezzo && !(await chiedi('Regali la busta ' + n + ' a ' + breve(a.nome) + '?', 'Zero punti per te.', 'Regala'))) return; manda('busta', { cosa: 'vendi', nb: n, a: a.id, prezzo }).then((j) => { if (bene(j)) { vai('buste'); toast('Proposta mandata a ' + breve(a.nome) + '.', 'bene'); } }); },
  ritira(b) { manda('busta', { cosa: 'ritira', nb: Number(b.dataset.n) }).then((j) => { if (bene(j)) toast('Proposta ritirata.'); }); },
  async accetta(b) { const n = Number(b.dataset.n), o = V.buste.offerte.find((x) => x.n === n); if (!o) return; if (!(await chiedi('Compri la busta ' + n + '?', (o.prezzo ? 'La paghi ' + pt(o.prezzo) + ' punti a ' + o.da + '. Te ne restano ' + pt(V.io.punti - o.prezzo) + '.' : o.da + ' te la regala.'), 'Compra'))) return; const x = V.buste.offerte.find((y) => y.n === n); if (!x || x.prezzo !== o.prezzo || x.da !== o.da) { toast('La proposta è cambiata: ricontrolla.', 'male'); return; } manda('busta', { cosa: 'accetta', nb: n }).then((j) => { if (bene(j)) toast('La busta ' + n + ' è tua.', 'bene'); }); },
  rifiuta(b) { manda('busta', { cosa: 'rifiuta', nb: Number(b.dataset.n) }); },
  chi(b) { if (b.dataset.pg === V.io.pg) vai('io'); else vai('persona', { pg: b.dataset.pg }); }, accusa(b) { vai('accusa', { pg: b.dataset.pg }); const a = $('acc-testo'); if (a) a.focus({ preventScroll: true }); },
  async manda(b) { const id = Number(b.dataset.id), t = $('acc-testo').value.trim(), o = V.giocatori.find((x) => x.id === id); if (t.length < 5 || !o) return; if (!(await chiedi('Mandi l’accusa a ' + breve(o.nome) + '?', 'Se il Conte dice che è sbagliata perdi ' + V.smaschera.errore + ' punti.', 'Manda'))) return; manda('smaschera', { a: id, testo: t }).then((j) => { if (bene(j)) { delete bozze[id]; vai('attesa'); } }); },
  async 'ritira-accusa'() { if (await chiedi('Ritiri l’accusa?', 'Non perdi punti.', 'Ritira')) manda('smaschera', { ritira: true }).then((j) => { if (bene(j)) { if (vista === 'attesa') vai('tavolo'); toast('Accusa ritirata.'); } }); }
};
app.addEventListener('click', (e) => {
  const b = e.target.closest('[data-vai],[data-a]'); if (!b || b.disabled || invio || !V || V.pausa) return; sveglia();
  if (b.dataset.vai) vai(b.dataset.vai); else if (AZIONI[b.dataset.a]) AZIONI[b.dataset.a](b);
});
app.addEventListener('input', (e) => { if (e.target.id !== 'acc-testo') return; bozze[$('acc-manda').dataset.id] = e.target.value; $('acc-manda').disabled = e.target.value.trim().length < 5; });

/* Schermo acceso solo nei momenti di gioco. Tra un giro e l'altro può spegnersi: si risparmia batteria. */
let blocco = null, chiede = false;
function serveAcceso() { if (!V || !V.gioco || V.spettatore || V.pausa || (V.finale && V.finale.fine)) return false; if (V.messaggio) return true; const f = V.fase; return ['asta', 'brindisi', 'processo', 'voto', 'scrutinio', 'verdetto', 'finale'].includes(f) || (f === 'biglietto' && !V.biglietto.letto); }
function sveglia() {
  if (!('wakeLock' in navigator)) return;
  if (!serveAcceso()) { if (blocco) { const b = blocco; blocco = null; b.release().catch(() => {}); } return; }
  if (blocco || chiede || document.hidden) return; chiede = true;
  navigator.wakeLock.request('screen').then((l) => { chiede = false; blocco = l; l.addEventListener('release', () => { if (blocco === l) blocco = null; }); if (!serveAcceso()) sveglia(); }).catch(() => { chiede = false; });
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearTimeout(timer); clearTimeout(fineMsg); zittoToast(); coperto = true; if (vista === 'letta') { vista = 'buste'; P = {}; } if (V && V.gioco) { ui.biglietto = false; disegna(); } }
  else if (token) { ultimoVisto = 0; ver = ''; disegna(); sveglia(); aggiorna(); }
});
window.addEventListener('online', aggiorna); window.addEventListener('offline', () => { if (token) connessione(false); });
window.addEventListener('storage', (e) => { if ((e.key === CH_T && token !== e.newValue) || e.key === null) location.reload(); });

const ingresso = creaIngresso({ api: API, titolo: PROVA ? 'Chi sei nella prova?' : 'Chi sei stasera?', sotto: PROVA ? 'Personaggi e segreti qui sono inventati' : 'Tocca il tuo ritratto', attivo: () => !token, entrato(j) { tieni(j.token); ver = ''; V = null; disegna(); aggiorna(); } });
if (token) { disegna(); aggiorna(); } else ingresso.apri();
})();
