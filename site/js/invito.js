'use strict';
/* L'invito, la prenotazione e il posto di ogni ospite. Lo stesso file serve / e /invito/.
   / porta subito dove serve (il tuo posto, l'ingresso, il gioco); /invito/ comincia sempre dalla busta.
   Il server dice chi è libero e chi è preso: qui si disegna soltanto. */
(function () {
const INVITO = /^\/invito(\/|$)/.test(location.pathname), CH_T = 'busta-nera-token', app = SCH.app, ORDINE = Object.keys(PERSONAGGI).filter((k) => !/^p\d$/.test(k));
let token = null, Q = null, S = {}, vista = null, P = {}, errore = '', occupato = false, giu = false, numero = 0, bozza = { nome: '', cognome: '', pin: '', quota: false }, prese = {};
try { token = localStorage.getItem(CH_T) || null; } catch (e) { /* niente */ }
function tieni(t) { token = t || null; try { if (token) localStorage.setItem(CH_T, token); else localStorage.removeItem(CH_T); } catch (e) { /* niente */ } }
function api(percorso, dati) {
  const o = { method: dati === undefined ? 'GET' : 'POST', headers: {}, cache: 'no-store' }, c = new AbortController(), t = setTimeout(() => c.abort(), 18000); o.signal = c.signal;
  if (token) o.headers.Authorization = 'Bearer ' + token;
  if (dati !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(dati); }
  return fetch('/api/' + percorso, o).then((r) => r.json().then((j) => { if (!j || typeof j !== 'object') throw new Error('risposta'); j._s = r.status; return j; })).finally(() => clearTimeout(t));
}
const pg = (id) => (Q ? Q.personaggi.find((x) => x.id === id) : null), libero = (id) => !!(Q && Q.aperte && pg(id) && pg(id).stato === 'libero'), io = () => Q && Q.io, quota = () => (Q && Q.quota) || 10;
const soloGioco = () => location.replace('/gioco/');

/* Le foto degli ospiti si vedono solo dopo essere entrati. */
FOTO_OSPITI = (id) => {
  const p = pg(id), v = p && p.foto; if (!token || !v) return null; const k = id + ':' + v; if (prese[k] !== undefined) return prese[k];
  prese[k] = null; const s = token;
  fetch('/api/foto?p=' + encodeURIComponent(id) + '&v=' + v, { headers: { Authorization: 'Bearer ' + token } }).then((r) => (r.ok ? r.blob() : null)).then((b) => { if (!b || s !== token) return; prese[k] = URL.createObjectURL(b); app.querySelectorAll('img[data-foto]').forEach((i) => { if (i.dataset.foto === id) { i.className = 'epoca'; i.src = prese[k]; } }); SCH.firme = {}; disegna(); }).catch(() => { delete prese[k]; });
  return null;
};
function prendi(j) { if (j.token) tieni(j.token); if (Array.isArray(j.personaggi)) { Q = { aperte: j.aperte, prenotati: j.prenotati, personaggi: j.personaggi, io: j.io || null, quota: j.quota || (Q && Q.quota) }; giu = false; if (!Q.io && token && !j.token) tieni(null); } }
async function aggiorna() {
  const n = ++numero;
  try { const j = await api('stato'); if (n !== numero) return; if (j.giocoAttivo && (!INVITO || j.io)) { soloGioco(); return; } if (!Array.isArray(j.personaggi)) throw new Error('stato'); prendi(j); } catch (e) { if (n !== numero) return; if (!Q) giu = true; }
  if (!vista && Q) { vista = INVITO ? 'invito' : io() ? 'posto' : Q.aperte ? 'invito' : 'accesso'; if (vista === 'accesso') ingresso.apri(); }
  if (vista === 'posto' && Q && !io()) { vista = 'accesso'; ingresso.apri(); }
  disegna();
}
async function manda(percorso, dati, poi) {
  if (occupato) return; ++numero; occupato = true; errore = ''; disegna(); let j;
  try { j = await api(percorso, dati); } catch (e) { j = { errore: 'rete', messaggio: 'Non riesco a raggiungere il Conte. Controlla la connessione e riprova.' }; }
  occupato = false; if (j.personaggi) prendi(j);
  if (j.errore) {
    if (j.errore === 'gioco') { soloGioco(); return; }
    if (j.errore === 'accesso') { tieni(null); Q = null; vai('accesso'); toast('Rientra con il tuo PIN.', 'male'); aggiorna(); return; }
    errore = j.messaggio || 'Qualcosa non ha funzionato. Riprova tra poco.'; if (j.errore === 'chiuse') aggiorna();
    disegna(); const e = app.querySelector('.errore'); if (e) e.scrollIntoView({ block: 'center' }); return;
  }
  if (poi) poi(j); disegna();
}

/* ---------- Pezzi ---------- */
const dove = () => [S.luogo, S.indirizzo].filter(Boolean).join(', ') || 'Luogo da decidere';
function quandoDove() {
  const m = mappaSerata(S);
  return '<div><span>Quando</span><b>' + esc(quandoSerata(S)) + '</b>' + (S.data ? '<a href="/api/calendario.ics">Salva</a>' : '') + '</div><div><span>Dove</span><b>' + esc(dove()) + '</b>' + (m ? '<a href="' + esc(m) + '" target="_blank" rel="noopener noreferrer">Mappa</a>' : '') + '</div>';
}
const err = () => (errore ? '<p class="errore" role="alert">' + esc(errore) + '</p>' : '');
const testaPg = (id) => { const c = PGN(id); return '<div class="chi" style="--f:100px">' + foto(id) + '<div><h1 style="font-size:28px">' + esc(c.nome) + '</h1><p>' + esc(c.ruolo) + (c.eta ? '<br>' + c.eta + ' anni' : '') + '</p></div></div>'; };
const racconto = (id) => '<p class="storia2">' + esc(PGN(id).storia) + '</p><p class="abito">' + esc(PGN(id).abito) + '</p>';
function modulo(id) {
  return '<form id="prenota" class="campi" novalidate><div><label for="n">Nome</label><input id="n" autocomplete="given-name" autocapitalize="words" maxlength="40"></div><div><label for="c">Cognome</label><input id="c" autocomplete="family-name" autocapitalize="words" maxlength="40"></div><div class="tutta"><label for="p">PIN di 4 cifre, ti serve quella sera</label><input id="p" inputmode="numeric" maxlength="4" autocomplete="off"></div>' +
    '<label class="spunta tutta"><input type="checkbox" id="q"><span>Porto ' + quota() + ' € per il montepremi: chi vince prende tutto</span></label>' + err().replace('errore"', 'errore tutta"') + '<button type="submit" class="btn tutta"' + (occupato ? ' disabled' : '') + '>' + (occupato ? 'Un momento…' : id ? 'Sarò ' + esc(PGN(id).corto) : 'Prenota il mio posto') + '</button></form>';
}

/* ---------- Schermate ---------- */
const VISTE = {
  invito() {
    const u = io(), chiuse = Q && !Q.aperte, tasto = u ? btn('Il tuo posto', 'data-vai="posto"') : chiuse ? btn('Entra', 'data-vai="accesso"') : btn('Scegli chi sarai', 'data-vai="personaggi"');
    return { tc: 'centro', t: logo(292) + '<p class="detto" style="font-size:24px;max-width:none;margin-top:10px">' + esc(S.sottotitolo || '') + '</p><button type="button" class="raggi" style="--op:1;--r:322px" data-vai="lettera" aria-label="Apri la busta e leggi la lettera del Conte">' + bu('A', 246) + '</button>', targa: 'Tocca la busta',
      m: '<div class="dati">' + quandoDove() + '<div><span>Cosa</span><b>' + esc(S.cosa || 'Una cena e un delitto, dal telefono') + '</b><button type="button" data-vai="serata">Come va</button></div><div><span>Porta</span><b>' + quota() + ' € per il montepremi</b></div></div>' + tasto + (u || chiuse ? '' : '<button type="button" class="testo stretto" data-vai="accesso">Ho già prenotato</button>') };
  },
  lettera: () => ({ tc: 'stretto', t: torna('Invito', 'data-vai="invito"') + '<div style="align-self:center;margin-top:-30px"><span class="ovale conte" style="display:block;width:92px;height:112px"><img src="/img/conte.webp" alt="Il Conte Ottavio Ardenghi"></span></div>', targa: 'Villa Ardenghi', mc: 'foglio',
    m: '<div class="lettera"><p class="luogo">' + esc(S.lettera || '') + '</p><p>Caro ospite,</p><p>ho il piacere di invitarla al mio Gran Ballo d’Inverno. Per l’ospedale di San Miniato metterò all’asta alcune buste del mio archivio.</p><p>Ogni busta custodisce una verità che qualcuno, in questa sala, preferirebbe lasciare al buio.</p><p>Chi non verrà vedrà la sua busta aperta per prima.</p><p class="fi">Ottavio Ardenghi</p></div><div class="spinta"></div>' + (io() ? btn('Il tuo posto', 'data-vai="posto"') : Q && !Q.aperte ? btn('Entra', 'data-vai="accesso"') : btn('Scegli chi sarai', 'data-vai="personaggi"')) }),
  serata: () => ({ tc: 'stretto', t: torna('Invito', 'data-vai="invito"') + '<h1>Come va la serata</h1><p class="sotto">Si cena e si gioca, circa 90 minuti dal tuo telefono.</p>', targa: 'Tre atti', mc: 'foglio',
    m: '<ol class="atti">' + [['I', 'Il segreto', 'Per una sera sei un ospite del Conte. In una delle sue buste c’è qualcosa che ti riguarda.'], ['II', 'L’asta', 'Il Conte mette in vendita i segreti dei presenti. Quanto pagherai per difendere il tuo?'], ['III', 'L’ultimo brindisi', 'Rimane una sola busta sul tavolo. È nera. E il Conte ha in serbo un’ultima sorpresa.']].map((x) => '<li>' + sig(x[0]) + '<div><h2>' + x[1] + '</h2><p>' + x[2] + '</p></div></li>').join('') + '</ol><div class="dati stacco"><div><span>Abito</span><b>Elegante, anni ’20. Ogni personaggio ha un’idea per te</b></div><div><span>Porta</span><b>Telefono carico e ' + quota() + ' €. Vince chi ha più punti</b></div></div>' }),
  personaggi() {
    if (!Q) return attesa(); const n = ORDINE.filter(libero).length, u = io();
    return { tc: 'galleria', t: torna(u ? 'Il tuo posto' : 'Invito', 'data-vai="' + (u ? 'posto' : 'invito') + '"') + '<h1>Chi sarai al ballo?</h1><p class="sotto">' + (n === 1 ? 'Un personaggio ancora libero' : n ? n + ' personaggi ancora liberi' : 'Sono tutti presi') + '</p><div class="g g3">' + ORDINE.map((id) => { const p = pg(id) || { stato: 'libero' }, no = p.stato !== 'libero'; return '<button type="button" data-a="scheda" data-id="' + id + '" class="' + (no && !p.mio ? 'preso' : '') + '">' + foto(id) + (p.mio ? '<span class="fascetta">Sei tu</span>' : no ? '<span class="fascetta">' + (p.stato === 'preso' ? 'Preso' : 'Riservato') + '</span>' : '') + '<b>' + esc(PGN(id).corto) + '</b>' + (p.da && !p.mio ? '<small>' + esc(p.da) + '</small>' : '') + '</button>'; }).join('') + '</div>' + (u ? '' : '<button type="button" class="testo" data-vai="prenota">Prenoto adesso, scelgo dopo</button>') };
  },
  scheda() {
    const id = P.id, p = pg(id), u = io(), c = PGN(id); if (!p) return attesa(); let m, targa, mc = '';
    if (p.mio) { targa = 'Sei tu'; m = btn('Il tuo posto', 'data-vai="posto"', 'due'); }
    else if (!libero(id)) { targa = p.stato === 'riservato' ? 'Riservato dal Conte' : 'Già preso'; m = '<p class="al">' + (p.da ? 'Sarà ' + esc(p.da) + '.' : 'Scegline un altro tra i ritratti.') + '</p>' + btn('Torna ai ritratti', 'data-vai="personaggi"', 'due'); }
    else if (!u) { targa = 'Il tuo posto'; mc = 'foglio'; m = modulo(id); }
    else { targa = u.personaggio ? 'Vuoi cambiare?' : 'Sarai tu?'; m = (u.personaggio ? '<p class="al">' + esc(PGN(u.personaggio).nome) + ' torna libero per gli altri.</p>' : '') + err() + btn(occupato ? 'Un momento…' : 'Sarò ' + esc(c.corto), 'data-a="conferma" data-id="' + id + '"' + (occupato ? ' disabled' : '')); }
    return { k: 'scheda' + id, tc: mc ? 'stretto' : 'galleria', t: torna('Personaggi', 'data-vai="personaggi"') + testaPg(id) + racconto(id), targa, mc, m };
  },
  prenota: () => ({ tc: 'stretto', t: torna('Personaggi', 'data-vai="personaggi"') + '<h1>Prenota il tuo posto</h1><p class="sotto">Il personaggio lo scegli quando vuoi, finché ce n’è.</p>', targa: 'Conte, sarò dei vostri', mc: 'foglio', m: modulo(null) }),
  presto() {
    const u = io(); if (!u) return null; const id = u.personaggio;
    return { tc: 'centro', t: raggi(id ? grande(id) : bu('A', 230), 0.9) + '<h1>' + (id ? 'A presto, ' + esc(PGN(id).corto) : 'A presto, ' + esc(u.nome)) + '</h1><p class="sotto giu8">Il tuo posto è prenotato. Ricordati il PIN.</p>', targa: 'Ci vediamo lì', m: '<div class="dati">' + quandoDove() + '</div>' + (id ? btn('Il tuo posto', 'data-vai="posto"') : btn('Scegli il personaggio', 'data-vai="personaggi"') + '<button type="button" class="testo stretto" data-vai="posto">Lo faccio dopo</button>') };
  },
  posto() {
    const u = io(); if (!u) return null; const id = u.personaggio, L = u.lettere, big = [L && L.informazione && 'Una cosa che sai: ' + esc(L.informazione.testo), L && L.minaccia && 'Una cosa che ti preoccupa: ' + esc(L.minaccia)].filter(Boolean);
    const coda = '<div class="spinta"></div><div class="legami fitti">' + (id && Q.aperte ? '<button type="button" class="testo" data-vai="personaggi">Cambia personaggio</button>' : '') + '<button type="button" class="testo" data-a="annulla">Non posso più venire</button><button type="button" class="testo" data-vai="invito">Rivedi l’invito</button><button type="button" class="testo" data-a="esci">Esci da questo telefono</button></div>';
    if (!id) return { k: 'posto0', tc: 'stretto', t: '<h1 class="testapiena">' + esc(u.nome) + ', il Conte ti aspetta</h1><p class="sotto">Il tuo posto è prenotato.</p>', targa: 'Ti manca un personaggio', mc: 'foglio', m: err() + (Q.aperte ? btn('Scegli chi sarai', 'data-vai="personaggi"') : '<p class="al">Le prenotazioni sono chiuse: il personaggio te lo assegna il Conte.</p>') + '<div class="dati stacco">' + quandoDove() + '</div>' + coda };
    return { tc: 'stretto', t: '<div class="chi testapiena" style="--f:118px">' + foto(id) + '<div><p style="margin:0">' + esc(u.nome) + ', quella sera sarai</p><h1 style="font-size:29px">' + esc(PGN(id).nome) + '</h1><p>' + esc(PGN(id).ruolo) + '</p></div></div>', targa: 'Il tuo posto', mc: 'foglio',
      m: err() + (u.segreto ? '<p class="al" id="via">Quando il Conte dà il via, il gioco si apre qui.</p>' + copri('segreto', '✦', 'Il tuo segreto', 'Tieni premuto per leggerlo', esc(u.segreto) + (u.vizi && u.vizi.length ? '<br><small style="font:400 15px/1.3 var(--ui);color:var(--seppia)">I tuoi vizi: ' + esc(u.vizi.join(', ')) + '. Al processo gli indizi parleranno di vizi.</small>' : '')) + (big.length ? copri('big', big.length, big.length > 1 ? 'I tuoi due bigliettini' : 'Il tuo bigliettino', 'Tieni premuto per leggere', big.join('<br><br>')) : '') : '') +
        '<div class="dati">' + quandoDove() + '<div><span>Abito</span><b>' + esc(PGN(id).abito) + '</b></div><div><span>Porta</span><b>Telefono carico e ' + quota() + ' €</b></div></div><div class="dl"><h3>La tua storia</h3><p style="color:var(--inch)">' + esc(PGN(id).storia) + '</p>' + (u.segreto ? '' : '<p>Il segreto arriva quando il Conte chiude le prenotazioni.</p>') + '</div><div class="dl"><h3>La tua foto</h3><p>' + (occupato ? 'Un momento…' : u.foto ? 'Fatto: a tavola si capirà chi interpreta chi.' : 'Facoltativa. Diventa un ritratto del 1926 e la vede solo chi ha prenotato.') + '</p><div class="' + (u.foto ? 'coppia' : '') + ' giu8"><label class="btn due" for="f-foto">' + ic('foto') + (u.foto ? 'Cambia' : 'Scatta o scegli una foto') + '</label>' + (u.foto ? btn('Togli', 'data-a="togliFoto"', 'due') : '') + '</div><input type="file" id="f-foto" accept="image/*"></div>' + coda };
  }
};
const attesa = () => (giu ? { k: 'giu', tc: 'centro', t: logo(250) + '<h1 style="margin-top:22px">Il Conte non risponde</h1><p class="sotto giu8">Controlla la connessione.</p>', targa: 'Riprova', m: btn('Riprova', 'data-a="riprova"') } : { k: 'attendi', tc: 'centro', t: logo(250) + '<p class="sotto" style="margin-top:14px">Un momento…</p>' });
function disegna() {
  if (vista === 'accesso') return; // la disegna l'ingresso con i ritratti
  let o = vista && VISTE[vista] ? VISTE[vista]() : attesa(); if (!o) { vista = 'invito'; o = VISTE.invito(); } o.k = o.k || vista; scena(o);
  if ($('prenota')) { [['n', 'nome'], ['c', 'cognome'], ['p', 'pin']].forEach(([i, k]) => { if (document.activeElement !== $(i)) $(i).value = bozza[k]; }); $('q').checked = bozza.quota; }
}
/* Il tasto Indietro del telefono torna alla schermata prima, non fuori dal sito. */
function vai(v, p, dietro) {
  if (v === 'invito' && !INVITO && Q && !Q.aperte && !io()) v = 'accesso';
  errore = ''; vista = v; P = p || {}; zittoToast(); if (!dietro) try { history.pushState({ v, p: P }, ''); } catch (e) { /* niente */ }
  if (v === 'accesso') { if (io()) { vista = 'posto'; disegna(); return; } ingresso.apri(); } else disegna(); $('z-tavolo').focus({ preventScroll: true });
}
addEventListener('popstate', (e) => { chiudiDomande(); if (e.state && e.state.v) vai(e.state.v, e.state.p, true); else { vista = null; aggiorna(); } });

function uscito() { tieni(null); Object.values(prese).forEach((u) => { if (u) URL.revokeObjectURL(u); }); prese = {}; SCH.firme = {}; bozza = { nome: '', cognome: '', pin: '', quota: false }; vista = null; Q = null; disegna(); aggiorna(); }
const AZIONI = {
  scheda(b) { vai('scheda', { id: b.dataset.id }); },
  conferma(b) { manda('scegli', { personaggio: b.dataset.id }, () => vai('presto')); },
  riprova() { giu = false; disegna(); aggiorna(); },
  togliFoto() { manda('foto', { foto: null }); },
  async annulla() { if (await chiedi('Non vieni più?', 'Il tuo posto' + (io().personaggio ? ' e il tuo personaggio tornano liberi' : ' torna libero') + ' per gli altri.', 'Sì, rinuncio')) manda('annulla', {}, uscito); },
  async esci() { if (await chiedi('Esci da questo telefono?', 'Il posto resta tuo. Per rientrare serve il PIN.', 'Esci')) manda('esci', {}, uscito); }
};
app.addEventListener('click', (e) => { const b = e.target.closest('[data-vai],[data-a]'); if (!b || b.disabled || occupato || vista === 'accesso') return; if (b.dataset.vai) vai(b.dataset.vai); else if (AZIONI[b.dataset.a]) AZIONI[b.dataset.a](b); });
app.addEventListener('input', (e) => { const k = { n: 'nome', c: 'cognome', p: 'pin' }[e.target.id]; if (!k) return; if (k === 'pin') { const v = e.target.value.replace(/\D/g, '').slice(0, 4); if (v !== e.target.value) e.target.value = v; } bozza[k] = e.target.value; });
app.addEventListener('change', (e) => {
  if (e.target.id === 'q') { bozza.quota = e.target.checked; return; } if (e.target.id !== 'f-foto' || !e.target.files || !e.target.files[0] || occupato) return;
  const f = e.target.files[0]; e.target.value = '';
  rimpicciolisci(f).then((u) => manda('foto', { foto: u }, () => toast('Bel ritratto.', 'bene'))).catch(() => { errore = 'Non riesco a leggere questa foto. Provane un’altra.'; disegna(); });
});
app.addEventListener('submit', (e) => {
  if (e.target.id !== 'prenota') return; e.preventDefault(); if (occupato) return;
  bozza = { nome: $('n').value, cognome: $('c').value, pin: $('p').value, quota: $('q').checked }; const nome = bozza.nome.trim(), cognome = bozza.cognome.trim();
  const no = !nome || !cognome ? ['Scrivi nome e cognome.', nome ? 'c' : 'n'] : !/^\d{4}$/.test(bozza.pin) ? ['Il PIN deve avere quattro cifre.', 'p'] : !bozza.quota ? ['Per partecipare servono i ' + quota() + ' € del montepremi: spunta la casella.', 'q'] : null;
  if (no) { errore = no[0]; disegna(); $(no[1]).focus(); return; }
  const d = { nome, cognome, pin: bozza.pin, quota: true }; if (vista === 'scheda') d.personaggio = P.id;
  manda('prenota', d, (j) => { bozza = { nome: '', cognome: '', pin: '', quota: false }; vai(j.scelta && j.scelta.errore ? 'personaggi' : 'presto'); if (j.scelta && j.scelta.errore) toast('Posto prenotato. ' + j.scelta.messaggio, 'male'); });
});

const ingresso = creaIngresso({ api: '/api', titolo: 'Chi sei?', sotto: 'Tocca il ritratto del tuo personaggio', attivo: () => vista === 'accesso', indietro: { testo: 'Invito', fai: () => { if (INVITO || (Q && Q.aperte)) vai('invito'); else location.href = '/invito/'; } }, entrato(j) { tieni(j.token); prendi(j); vai('posto'); aggiorna(); } });

/* Il gioco si apre da solo quando il Conte dà il via. */
let verifica = false;
async function controlla() {
  if (verifica || document.hidden || occupato || !token || !io() || (INVITO && vista === 'invito')) return; verifica = true;
  try { const j = await (await fetch('/api/gioco/attivo', { cache: 'no-store' })).json(); if (j.attivo) soloGioco(); } catch (e) { /* si riprova tra poco */ } finally { verifica = false; }
}
setInterval(controlla, 7000);
setInterval(() => { if (!document.hidden && !occupato && vista && vista !== 'accesso' && !document.querySelector('dialog[open]')) aggiorna(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && !occupato && vista !== 'accesso') { aggiorna(); controlla(); } });
addEventListener('online', () => { if (vista !== 'accesso') aggiorna(); });

disegna();
leggiSerata().then((s) => { S = s; aggiorna(); });
})();
