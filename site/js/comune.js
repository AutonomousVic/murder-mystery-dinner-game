'use strict';
/* Attrezzi comuni a tutte le pagine: disegni, busta, sigilli, schermata a zone, ingresso con ritratto e PIN. */
const $ = (i) => document.getElementById(i);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pt = (n) => (n < 0 ? '−' : '') + String(Math.abs(n)).replace(/\B(?=(\d{3})+$)/g, '.');
const seg = (n) => (n > 0 ? '+' : '') + pt(n);
const PGN = (id) => PERSONAGGI[id] || { nome: id, corto: id, ruolo: '', storia: '', abito: '', legami: [] };
const IC = {
  martello: '<path d="M13 10l7.4 7.4a2 2 0 0 1-2.8 2.8L10 13"/><path d="M6 9l4 4M13 10l-4-4M3 21h7M6.8 15.6l8.8-8.8-3.2-3.2-8.8 8.8z"/>', busta: '<rect x="3" y="5" width="18" height="14" rx="1"/><path d="M3 6.5l9 7 9-7"/>',
  tavolo: '<ellipse cx="12" cy="13" rx="6" ry="4"/><circle cx="12" cy="4.5" r="2"/><circle cx="3.6" cy="9" r="1.9"/><circle cx="20.4" cy="9" r="1.9"/><circle cx="5" cy="19" r="1.9"/><circle cx="19" cy="19" r="1.9"/>',
  apri: '<path d="M3 10l9-6 9 6v10H3z"/><path d="M3 10l9 6 9-6"/>', vendi: '<path d="M3.5 12.2V4h8.2L21 13.3 13 21z"/><circle cx="7.8" cy="8.2" r="1.4"/>', tieni: '<rect x="5" y="10" width="14" height="10" rx="1"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v2.5"/>',
  av: '<path d="M9 5l7 7-7 7"/>', ind: '<path d="M15 5l-7 7 7 7"/>', fr: '<path d="M4 12h16M14 6l6 6-6 6"/>', calice: '<path d="M7 3h10c0 6-1 10-5 10S7 9 7 3zM12 13v7M8.5 21h7M7.3 7h9.4"/>',
  veleno: '<path d="M10 3h4M10.7 3v5.5L6 17.5A2.3 2.3 0 0 0 8 21h8a2.3 2.3 0 0 0 2-3.5l-4.7-9V3"/><path d="M8 15h8"/>', gente: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-4 2.6-6 6-6s6 2 6 6M16 5.2a3 3 0 0 1 0 5.6M17.5 14.4c2.2.8 3.5 2.8 3.5 5.6"/>',
  occhio: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', altro: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  banca: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>', corona: '<path d="M4 18h16M4 15l-1-8 5 4 4-7 4 7 5-4-1 8z"/>', mano: '<path d="M7 12V6.5a1.5 1.5 0 0 1 3 0V11M10 10V4.5a1.5 1.5 0 0 1 3 0V11M13 10.5V6a1.5 1.5 0 0 1 3 0v6M16 11V8.5a1.5 1.5 0 0 1 3 0V15c0 4-2.5 6.5-6 6.5S8 20 6.5 17L4.3 13.3a1.5 1.5 0 0 1 2.5-1.6L8 13.5"/>',
  foto: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.5"/>', salva: '<path d="M12 4v11M7.5 11l4.5 4.5 4.5-4.5M5 20h14"/>'
};
const ic = (k) => '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>';

document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false"><defs>
<linearGradient id="rilievo" x2=".4" y2="1"><stop stop-color="#f89774"/><stop offset=".2" stop-color="#b23833"/><stop offset=".45" stop-color="#78131e"/><stop offset=".74" stop-color="#a62527"/><stop offset="1" stop-color="#4c0c14"/></linearGradient>
<radialGradient id="cera" cx="47%" cy="59%" r="54%"><stop stop-color="#a02a2e"/><stop offset=".59" stop-color="#831220"/><stop offset=".69" stop-color="#4c0610"/><stop offset=".75" stop-color="#ad2729"/><stop offset=".85" stop-color="#d3483a"/><stop offset="1" stop-color="#6e1119"/></radialGradient>
<linearGradient id="lato" x2=".8" y2="1"><stop stop-color="#363634"/><stop offset=".45" stop-color="#181919"/><stop offset="1" stop-color="#080809"/></linearGradient>
<linearGradient id="lembo" x2=".15" y2="1"><stop stop-color="#3a3b3c"/><stop offset=".58" stop-color="#1c1d1d"/><stop offset="1" stop-color="#080809"/></linearGradient>
<linearGradient id="oro" x1="0" x2="1" y2=".65"><stop stop-color="#aa7d3e"/><stop offset=".42" stop-color="#f8dfa2"/><stop offset=".7" stop-color="#a57e48"/><stop offset="1" stop-color="#edc575"/></linearGradient>
<symbol id="s-sig" viewBox="0 0 48 48"><path d="M24 2C29 1 32 4 35 5S43 11 43 14Q47 21 45 26C46 29 43 37 39 38C36 43 30 44 26 45C21 47 17 44 13 43C6 41 6 36 4 32C2 30 1 22 3 19C3 13 8 8 11 7C15 3 18 2 24 2Z" fill="url(#cera)" stroke="url(#rilievo)" stroke-width="2"/><circle cx="24" cy="24" r="16" stroke="#f59a69" stroke-width=".6" fill="none"/></symbol>
<symbol id="s-fronte" viewBox="0 0 204 132"><path d="M.5 .5 102 78 203.5 .5V131.5H.5Z" fill="url(#lato)" stroke="url(#oro)"/><path d="M1 131 103 41 203 131Z" fill="url(#lembo)" stroke="#4c4031" stroke-width=".6"/></symbol>
<symbol id="s-lembo" viewBox="0 0 204 78" preserveAspectRatio="none"><path d="M.5 .5H203.5L107 75Q102 79 97 75Z" fill="url(#lembo)" stroke="url(#oro)"/><path d="M11 4H193L102 72Z" stroke="url(#oro)" stroke-width=".7" fill="none"/><path d="M20 6h20C19 7 47 24 48 18c1-5-7-5-5-1m-23-11 38 29M184 6h-20c21 1-7 18-8 12-1-5 7-5 5-1m23-11-38 29" stroke="#bd9b5b" stroke-width=".7" fill="none"/></symbol>
</defs></svg>`);

/* ---------- Pezzi ---------- */
let FOTO_OSPITI = () => null; // il gioco la sostituisce: foto dell'ospite, se l'ha messa
const imgPg = (id) => { const f = FOTO_OSPITI(id); return f ? '<img class="epoca" src="' + esc(f) + '" alt="">' : '<img data-foto="' + esc(id) + '" src="/img/' + esc(id) + '.webp" alt="">'; };
const foto = (id, stile) => '<span class="foto"' + (stile ? ' style="' + stile + '"' : '') + '><span>' + imgPg(id) + '</span></span>';
const grande = (id, extra) => '<div class="fotona">' + foto(id, '--k:9px') + (extra || '') + '</div>';
const ovale = (id) => '<span class="ovale">' + imgPg(id) + '</span>';
const cera = '<svg class="a" aria-hidden="true"><use href="#s-sig"/></svg><svg class="b" aria-hidden="true"><use href="#s-sig"/></svg>';
const sig = (n, c) => '<span class="sig ' + (c || '') + '">' + (c === 'vuoto' ? '' : cera) + '<b>' + n + '</b></span>';
const bu = (n, w) => '<span class="bu"' + (w ? ' style="--w:' + w + 'px"' : '') + ' aria-hidden="true"><span class="in"></span><svg><use href="#s-fronte"/></svg><span class="bl"><svg viewBox="0 0 204 78" preserveAspectRatio="none"><use href="#s-lembo"/></svg></span>' + sig(n) + '</span>';
const raggi = (h, op) => '<div class="raggi"' + (op ? ' style="--op:' + op + '"' : '') + '>' + h + '</div>';
const conte = () => '<span class="ovale conte"><img src="/img/conte.webp" alt="Il Conte Ottavio Ardenghi"></span>';
/* Un tasto. a = attributi già pronti; i testi arrivano già ripuliti da chi chiama. */
const btn = (t, a, c, s) => '<button type="button" class="btn ' + (c || '') + '" ' + (a || '') + '>' + t + (s ? '<small>' + s + '</small>' : '') + '</button>';
const torna = (t, a) => '<button type="button" class="torna" ' + a + '>' + ic('ind') + t + '</button>';
/* Testo riservato: si legge solo finché il dito resta sopra (o il tasto della tastiera resta giù). */
const copri = (k, n, t, s, l) => '<button type="button" class="coperto" data-tieni="' + esc(k) + '">' + sig(n) + '<span class="chiuso"><b class="k">' + t + '</b><small>' + s + '</small></span><span class="leggi">' + l + '</span></button>';
const riga = (i, t, s, a) => '<' + (a ? 'button type="button" ' + a : 'div') + '>' + ic(i) + '<span><b>' + t + '</b>' + (s ? '<small>' + s + '</small>' : '') + '</span></' + (a ? 'button' : 'div') + '>';
const voceMov = (t, n, c) => '<p class="mov"><span>' + t + '</span><b class="' + (c != null ? c : n < 0 ? 'giu' : 'su') + '">' + (typeof n === 'number' ? seg(n) : n) + '</b></p>';
const logo = (l) => '<span class="logo" role="img" aria-label="La Busta Nera" style="--l:' + l + 'px"></span>';

/* ---------- La schermata a zone ----------
   testa, tavolo (quello che si guarda), targa, mano (quello che si tocca), barra dell'asta, menu.
   Ogni zona si ridisegna solo se cambia: un tocco non trova mai il tasto spostato o rifatto sotto il dito senza motivo. */
const SCH = { app: $('app'), firme: {}, chiave: null, tenuto: null, timer: null };
SCH.app.innerHTML = '<div id="z-testa"></div><main id="z-tavolo" class="tavolo" tabindex="-1"></main><div id="z-giunto" class="giunto" hidden></div><section id="z-mano" class="mano" hidden><div id="z-dentro" class="dentro"></div></section><div id="z-corso"></div><div id="z-menu"></div>';
SCH.app.insertAdjacentHTML('afterend', '<div id="annuncio" class="sr" role="status"></div><div id="toast" class="avviso" role="status" hidden></div>');
function zona(id, h, poi) {
  if (SCH.firme[id] === h) return false;
  const el = $(id), a = document.activeElement, dati = a && el.contains(a) ? Object.assign({}, a.dataset) : null, idA = dati && a.id;
  SCH.firme[id] = h; el.innerHTML = h;
  if (dati) { const s = idA ? $(idA) : [...el.querySelectorAll('button')].find((x) => Object.keys(dati).length && Object.keys(dati).every((k) => x.dataset[k] === dati[k])); if (s && !s.disabled) s.focus({ preventScroll: true }); }
  if (SCH.tenuto) el.querySelectorAll('[data-tieni]').forEach((x) => { if (x.dataset.tieni === SCH.tenuto) x.classList.add('aperto'); });
  if (poi) poi(el);
  return true;
}
/* o: {k: chiave della schermata, testa, t, tc, targa, timer:{scade,max,fine}, m, mc, corso, menu} */
function scena(o) {
  const nuova = SCH.chiave !== o.k; SCH.chiave = o.k; SCH.timer = o.timer || null;
  zona('z-testa', o.testa || ''); zona('z-corso', o.corso || ''); zona('z-menu', o.menu || '');
  const t = $('z-tavolo'), m = $('z-mano'), d = $('z-dentro'), g = $('z-giunto');
  t.className = 'tavolo ' + (o.tc || ''); zona('z-tavolo', o.t || '');
  g.hidden = !(o.m && (o.targa || o.timer)); zona('z-giunto', o.timer ? '<i id="ln"></i><span class="targa ora" id="tg" role="timer" aria-live="off"></span>' : '<span class="targa">' + (o.targa || '') + '</span>');
  m.hidden = !o.m; m.className = 'mano ' + (g.hidden ? 'senza ' : '') + (o.mc || ''); zona('z-dentro', o.m || '');
  if (nuova) { t.scrollTop = 0; d.scrollTop = 0; }
  tic(); return nuova;
}
let ORA = () => Date.now(), ALLO_SCADERE = null; // le pagine del gioco usano l'orologio del server
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
function tic() {
  const T = SCH.timer, g = $('tg'); if (!T || !g) return;
  const r = T.scade - ORA(), corre = r <= (T.corre || 10000);
  const x = T.fermo ? 'Pausa' : r <= 0 && T.fine ? T.fine : mmss(r); if (g.textContent !== x) g.textContent = x;
  g.classList.toggle('corre', corre && !T.fermo); const l = $('ln'); l.classList.toggle('corre', corre); l.style.setProperty('--q', Math.max(0, Math.min(1, r / (T.max || 60000))));
  document.querySelectorAll('[data-tempo]').forEach((e) => { e.textContent = mmss(r); });
  if (r <= 0 && !T.fatto && !T.fermo) { T.fatto = true; if (ALLO_SCADERE) ALLO_SCADERE(); }
}
setInterval(() => { if (!document.hidden) tic(); }, 200);

/* ---------- Messaggi e domande ---------- */
let tToast = 0;
function toast(m, c) { const t = $('toast'); t.className = 'avviso ' + (c || ''); t.textContent = m; t.hidden = false; clearTimeout(tToast); tToast = setTimeout(() => { t.hidden = true; }, 4200); }
function zittoToast() { $('toast').hidden = true; }
/* Una domanda prima dei gesti che non tornano indietro. Con "campo" fa scrivere una risposta. */
function chiedi(titolo, testo, si, campo) {
  return new Promise((ok) => {
    const d = document.createElement('dialog'); d.className = 'domanda';
    d.innerHTML = '<form method="dialog"><h2>' + esc(titolo) + '</h2>' + (testo ? '<p>' + esc(testo) + '</p>' : '') + (campo ? '<input id="dom-campo" aria-label="' + esc(titolo) + '" autocomplete="off" maxlength="60" value="' + esc(campo.valore || '') + '">' : '') +
      '<div class="coppia"><button class="btn due" value="no" formnovalidate>Annulla</button><button class="btn" value="si">' + esc(si) + '</button></div></form>';
    document.body.append(d);
    d.addEventListener('close', () => { const v = d.returnValue === 'si' ? (campo ? d.querySelector('input').value.trim() : true) : false; d.remove(); ok(v); });
    d.addEventListener('click', (e) => { if (e.target === d) d.close('no'); });
    d.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); d.close(e.submitter ? e.submitter.value : 'si'); });
    d.showModal(); (campo ? d.querySelector('input') : d.querySelector('.btn:not(.due)')).focus();
  });
}
const chiudiDomande = () => document.querySelectorAll('dialog.domanda[open]').forEach((d) => d.close('no'));

/* ---------- Tieni premuto per leggere ---------- */
function scopri(e) { const c = e.target.closest && e.target.closest('[data-tieni]'); if (!c || (e.type === 'keydown' && e.key !== ' ' && e.key !== 'Enter')) return; if (e.type === 'keydown') e.preventDefault(); SCH.tenuto = c.dataset.tieni; c.classList.add('aperto'); }
function ricopri() { SCH.tenuto = null; document.querySelectorAll('.coperto.aperto').forEach((x) => x.classList.remove('aperto')); }
['pointerdown', 'keydown'].forEach((t) => SCH.app.addEventListener(t, scopri));
['pointerup', 'pointercancel', 'keyup', 'blur', 'pagehide'].forEach((t) => window.addEventListener(t, ricopri));
document.addEventListener('visibilitychange', () => { if (document.hidden) ricopri(); });
SCH.app.addEventListener('contextmenu', (e) => { if (e.target.closest('[data-tieni]')) e.preventDefault(); });

/* ---------- Ingresso: tocchi il tuo ritratto, quattro cifre e sei dentro ----------
   c: {api: prefisso, titolo, sotto, entrato(json), indietro} */
function creaIngresso(c) {
  const st = { lista: null, senza: 0, pg: null, pin: '', nome: false, errore: '', attesa: false, rete: false };
  const manda = async (d) => {
    st.attesa = true; st.errore = ''; mostra();
    let j; try { const r = await fetch(c.api + '/entra', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d), cache: 'no-store' }); j = await r.json(); } catch (e) { j = { messaggio: 'Rete assente. Riprova.' }; }
    st.attesa = false; st.pin = '';
    if (j.token) { c.entrato(j); return; }
    st.errore = j.messaggio || 'Non riesco a farti entrare.'; mostra(); if (navigator.vibrate) try { navigator.vibrate(120); } catch (e) { /* niente */ }
  };
  async function carica() {
    try { const j = await (await fetch(c.api + '/ingresso', { cache: 'no-store' })).json(); st.lista = j.personaggi || []; st.senza = j.senza || 0; st.rete = false; } catch (e) { st.rete = true; if (!st.lista) st.lista = []; }
    if (c.attivo()) mostra();
  }
  function mostra() {
    if (st.nome) {
      scena({ k: 'nome', mc: 'foglio', targa: 'Entra con il nome', t: torna('I ritratti', 'data-ing="ritratti"') + '<h1>Come ti sei prenotato?</h1>', tc: 'stretto',
        m: '<form id="ing-form" class="campi" novalidate><div><label for="ing-n">Nome</label><input id="ing-n" autocomplete="given-name" autocapitalize="words" maxlength="40"></div><div><label for="ing-c">Cognome</label><input id="ing-c" autocomplete="family-name" autocapitalize="words" maxlength="40"></div><div class="tutta"><label for="ing-p">Il tuo PIN</label><input id="ing-p" type="password" inputmode="numeric" maxlength="4" autocomplete="off"></div>' +
          (st.errore ? '<p class="errore tutta" role="alert">' + esc(st.errore) + '</p>' : '') + '<button class="btn tutta" type="submit"' + (st.attesa ? ' disabled' : '') + '>' + (st.attesa ? 'Un momento…' : 'Entra') + '</button></form><p class="al">PIN dimenticato? Chiedine uno nuovo al Conte.</p>' });
      return;
    }
    if (st.pg) {
      scena({ k: 'pin', targa: 'Il tuo PIN', tc: 'pinna', t: torna('Non sono io', 'data-ing="ritratti"') + grande(st.pg) + '<h1>' + esc(PGN(st.pg).nome) + '</h1><div class="pin" role="status" aria-label="' + st.pin.length + ' cifre su 4">' + [0, 1, 2, 3].map((i) => '<i' + (i < st.pin.length || st.attesa ? ' class="si"' : '') + '></i>').join('') + '</div>' + (st.errore ? '<p class="errore" role="alert">' + esc(st.errore) + '</p>' : ''),
        m: '<div class="tasti">' + [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => '<button type="button" data-ing="cifra" data-n="' + n + '">' + n + '</button>').join('') + '<button type="button" class="no" data-ing="perso">PIN dimenticato</button><button type="button" data-ing="cifra" data-n="0">0</button><button type="button" class="no" data-ing="cancella">Cancella</button></div>' });
      return;
    }
    const L = st.lista;
    scena({ k: 'ritratti', tc: 'ingresso', t: (c.indietro ? torna(c.indietro.testo, 'data-ing="indietro"') : '') + logo(196) + '<h1>' + c.titolo + '</h1>' + (c.sotto ? '<p class="sotto">' + c.sotto + '</p>' : '') +
      (st.rete ? '<p class="sotto">Connessione assente.</p><button type="button" class="testo" data-ing="riprova">Riprova</button>' : !L ? '<p class="sotto">Un momento…</p>' : L.length ? '<div class="g g3">' + L.map((id) => '<button type="button" data-ing="pg" data-id="' + id + '">' + foto(id) + '<b>' + esc(PGN(id).corto) + '</b></button>').join('') + '</div>' : '<p class="sotto" style="margin-top:18px">Nessun ritratto, per ora.</p>') +
      (L ? '<button type="button" class="testo" data-ing="nome">Non trovi il tuo ritratto?</button>' : '') });
  }
  SCH.app.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ing]'); if (!b || !c.attivo() || st.attesa) return; const a = b.dataset.ing;
    if (a === 'pg') { st.pg = b.dataset.id; st.pin = ''; st.errore = ''; }
    else if (a === 'ritratti') { st.pg = null; st.nome = false; st.errore = ''; st.pin = ''; }
    else if (a === 'nome') { st.nome = true; st.errore = ''; }
    else if (a === 'riprova') { carica(); return; }
    else if (a === 'indietro') { c.indietro.fai(); return; }
    else if (a === 'perso') { toast('Chiedi al Conte: te ne dà uno nuovo in un attimo.'); return; }
    else if (a === 'cancella') st.pin = st.pin.slice(0, -1);
    else if (a === 'cifra' && st.pin.length < 4) { st.pin += b.dataset.n; if (st.pin.length === 4) { manda({ personaggio: st.pg, pin: st.pin }); return; } }
    mostra();
  });
  document.addEventListener('keydown', (e) => { if (!c.attivo() || !st.pg || st.attesa || e.ctrlKey || e.metaKey) return; if (/^\d$/.test(e.key) && st.pin.length < 4) { st.pin += e.key; if (st.pin.length === 4) manda({ personaggio: st.pg, pin: st.pin }); else mostra(); } else if (e.key === 'Backspace') { st.pin = st.pin.slice(0, -1); mostra(); } });
  SCH.app.addEventListener('submit', (e) => { if (e.target.id !== 'ing-form') return; e.preventDefault(); if (st.attesa) return; const d = { nome: $('ing-n').value.trim(), cognome: $('ing-c').value.trim(), pin: $('ing-p').value.trim() }; if (!d.nome || !d.cognome || !/^\d{4}$/.test(d.pin)) { st.errore = 'Scrivi nome, cognome e le quattro cifre del PIN.'; mostra(); return; } const tieni = [d.nome, d.cognome]; manda(d).then(() => { if ($('ing-n') && !$('ing-n').value) { $('ing-n').value = tieni[0]; $('ing-c').value = tieni[1]; } }); });
  return { apri() { st.pg = null; st.nome = false; st.pin = ''; st.errore = ''; st.attesa = false; mostra(); carica(); } };
}

/* ---------- Telefoni bassi e data della serata ---------- */
function misura() { document.documentElement.classList.toggle('basso', innerHeight < 740); document.documentElement.classList.toggle('tastiera', innerHeight < 500); }
addEventListener('resize', misura); misura();
/* Mentre si scrive, con la tastiera aperta, resta solo il foglio. Il ritardo in uscita evita che il tasto si sposti sotto il dito. */
let tScrive = 0; const siScrive = () => { const e = document.activeElement; return !!(e && e.closest('.mano') && (e.tagName === 'TEXTAREA' || (e.tagName === 'INPUT' && !['checkbox', 'file'].includes(e.type)))); };
document.addEventListener('focusin', () => { if (siScrive()) { clearTimeout(tScrive); document.documentElement.classList.add('scrive'); } });
document.addEventListener('focusout', () => { clearTimeout(tScrive); tScrive = setTimeout(() => { if (!siScrive()) document.documentElement.classList.remove('scrive'); }, 400); });
const quandoSerata = (s) => { if (!s || !s.data) return 'Data da decidere'; const g = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(s.data + 'T12:00:00Z')); return g.charAt(0).toUpperCase() + g.slice(1) + (s.ora ? ', ' + s.ora : ''); };
const mappaSerata = (s) => s && (s.mappa || (s.indirizzo ? 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(s.indirizzo) : ''));
const leggiSerata = () => fetch('/serata.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({}));

/* ---------- Foto: rimpicciolita sul telefono prima di partire ---------- */
function rimpicciolisci(file, lato) {
  return new Promise((ok, no) => {
    const u = URL.createObjectURL(file), im = new Image();
    im.onerror = () => { URL.revokeObjectURL(u); no(); };
    im.onload = () => {
      try {
        let q = 0.84, max = lato || 720, out = '';
        for (let i = 0; i < 4; i++) {
          const k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
          c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); out = c.toDataURL('image/jpeg', q);
          if (out.length < 360000) break; max = Math.round(max * 0.8); q -= 0.08;
        }
        URL.revokeObjectURL(u); if (!out.startsWith('data:image/jpeg;base64,') || out.length >= 400000) no(); else ok(out);
      } catch (e) { URL.revokeObjectURL(u); no(); }
    };
    im.src = u;
  });
}
