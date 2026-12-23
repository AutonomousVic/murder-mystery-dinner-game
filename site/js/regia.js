'use strict';
/* La regia delle prenotazioni: chi viene, chi interpreta chi, PIN, foto. La password resta solo in memoria e la controlla il server. */
(function () {
const app = SCH.app, ORDINE = Object.keys(PERSONAGGI).filter((k) => !/^p\d$/.test(k));
let D = null, S = {}, chiave = '', vista = 'ospiti', P = {}, errore = '', occupato = false, nuovo = { nome: '', cognome: '', pg: '' }, prese = {};
function api(azione, extra) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 18000);
  return fetch('/api/regia', { method: 'POST', headers: { 'Content-Type': 'application/json' }, cache: 'no-store', signal: c.signal, body: JSON.stringify({ chiave, azione, ...extra }) }).then((r) => r.json()).finally(() => clearTimeout(t));
}
async function manda(azione, extra, poi) {
  if (occupato) return; occupato = true; errore = ''; document.body.classList.add('invio'); let j;
  try { j = await api(azione, extra); } catch (e) { j = { errore: 'rete', messaggio: 'Il server non risponde. Riprova tra poco.' }; }
  occupato = false; document.body.classList.remove('invio'); if (j.ospiti) D = j;
  if (j.errore) { if (['password', 'regia_assente', 'database'].includes(j.errore)) { D = null; chiave = ''; } errore = j.messaggio || 'Qualcosa non ha funzionato. Riprova tra poco.'; if (D) { toast(errore, 'male'); errore = ''; } } else if (poi) poi(j);
  SCH.firme['z-dentro'] = null; disegna();
}
const quando = (t) => { try { return new Date(t).toLocaleString('it-IT', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); } catch (e) { return ''; } };
const pg = (id) => D.personaggi.find((x) => x.id === id), intero = (o) => o.nome + ' ' + o.cognome;
const scelta = (id, attuale, vuoto) => '<select id="' + id + '" aria-label="Personaggio"><option value="">' + vuoto + '</option>' + ORDINE.map((k) => { const p = pg(k), preso = p.stato === 'preso' && attuale !== k; return '<option value="' + k + '"' + (attuale === k ? ' selected' : '') + (preso ? ' disabled' : '') + '>' + esc(PGN(k).nome) + (preso ? ' (preso)' : p.stato === 'riservato' ? ' (riservato)' : '') + '</option>'; }).join('') + '</select>';
/* La foto vera dell'ospite, caricata una volta sola. */
function volto(o) {
  if (o.foto) { const k = o.id + ':' + o.foto; if (prese[k]) return '<span class="ovale"><img class="epoca" src="' + prese[k] + '" alt=""></span>'; if (prese[k] === undefined) { prese[k] = null; api('foto', { id: o.id }).then((j) => { if (j && j.foto) { prese[k] = j.foto; disegna(); } }).catch(() => { delete prese[k]; }); } }
  return o.personaggio ? ovale(o.personaggio) : '<span class="ovale vuoto">' + esc(o.nome.charAt(0).toUpperCase()) + '</span>';
}
const pinNuovo = () => (P.pin ? '<div class="nuovopin"><small>PIN di ' + esc(P.per) + '</small><b>' + esc(P.pin) + '</b><small>Diglielo tu: qui non lo rivedi.</small></div>' : '');
const menu = (q) => '<nav class="arnesi" aria-label="Sezioni">' + [['ospiti', 'gente', 'Ospiti'], ['ruoli', 'tavolo', 'Personaggi'], ['aggiungi', 'busta', 'Aggiungi'], ['altro', 'altro', 'Altro']].map(([v, i, t]) => '<button type="button" data-vai="' + v + '"' + (v === q ? ' aria-current="page"' : '') + '>' + ic(i) + t + '</button>').join('') + '</nav>';
const VISTE = {
  ospiti() {
    const O = D.ospiti, con = O.filter((o) => o.personaggio).length, f = O.filter((o) => o.foto).length;
    return { tc: 'persona lista-ospiti', t: '<h1 class="testapiena">Chi viene a cena</h1><p class="sotto">' + esc(quandoSerata(S)) + '</p><div class="numeri"><div><b>' + O.length + '</b>prenotati</div><div><b>' + con + '</b>con personaggio</div><div><b>' + f + '</b>con foto</div></div>' + (O.length ? '<ul class="lista">' + O.map((o) => '<li><button type="button" data-a="ospite" data-id="' + o.id + '">' + volto(o) + '<div><b>' + esc(intero(o)) + '</b><small' + (o.personaggio ? '' : ' class="rosina"') + '>' + (o.personaggio ? esc(PGN(o.personaggio).nome) : 'senza personaggio') + '</small></div>' + ic('av') + '</button></li>').join('') + '</ul>' : '<p class="nomi">Ancora nessuna prenotazione.</p>'),
      targa: D.aperte ? 'Prenotazioni aperte' : 'Prenotazioni chiuse', m: '<p class="al">' + (D.aperte ? 'Gli ospiti possono iscriversi e cambiare personaggio.' : 'Nessuno può iscriversi o cambiare. Chi è iscritto entra e legge il suo segreto.') + '</p>' + btn(D.aperte ? 'Chiudi le prenotazioni' : 'Riapri le prenotazioni', 'data-a="' + (D.aperte ? 'chiudi' : 'apri') + '"', D.aperte ? '' : 'due'), menu: menu('ospiti') };
  },
  ospite() {
    const o = D.ospiti.find((x) => x.id === P.id); if (!o) return null; const k = o.id + ':' + o.foto;
    return { k: 'ospite' + o.id, tc: 'stretto', t: torna('Ospiti', 'data-vai="ospiti"') + '<div class="chi" style="--f:100px">' + (o.foto && prese[k] ? '<span class="foto"><span><img class="epoca" src="' + prese[k] + '" alt=""></span></span>' : o.personaggio ? foto(o.personaggio) : '<span class="foto vuota"><span>' + ic('gente') + '</span></span>') + '<div><h1 style="font-size:29px">' + esc(intero(o)) + '</h1><p>Prenotato il ' + esc(quando(o.creato)) + '</p></div></div>', targa: 'Il suo posto', mc: 'foglio',
      m: pinNuovo() + '<div><label for="r-pg">Personaggio</label>' + scelta('r-pg', o.personaggio, 'Nessun personaggio') + '</div><div class="stacco"><h2 style="margin-bottom:8px">Foto</h2><div class="fila"><label class="btn due" for="f-foto">' + ic('foto') + (o.foto ? 'Sostituisci' : 'Carica') + '</label>' + (o.foto ? btn('Scarica', 'data-a="scarica" data-id="' + o.id + '"', 'due') + btn('Togli', 'data-a="togli_foto" data-id="' + o.id + '"', 'due') : '') + '</div><input type="file" id="f-foto" accept="image/*"></div><div class="spinta"></div>' + btn('Nuovo PIN', 'data-a="pin" data-id="' + o.id + '"', 'due') + '<button type="button" class="testo" data-a="togli" data-id="' + o.id + '">Togli ' + esc(o.nome) + ' dalla lista</button>' };
  },
  ruoli: () => ({ tc: 'galleria', t: '<h1 class="testapiena">I personaggi</h1><p class="sotto">Tocca un ritratto libero per riservarlo: gli ospiti non potranno sceglierlo.</p><div class="g g3">' + ORDINE.map((id) => { const p = pg(id); return '<button type="button" data-a="ruolo" data-id="' + id + '" class="' + (p.stato === 'libero' ? '' : 'preso') + '">' + foto(id) + (p.stato === 'libero' ? '' : '<span class="fascetta">' + (p.stato === 'preso' ? 'Preso' : 'Riservato') + '</span>') + '<b>' + esc(PGN(id).corto) + '</b><small>' + (p.stato === 'preso' ? esc(p.da || '') : p.stato === 'riservato' ? 'tocca per liberarlo' : 'libero') + '</small></button>'; }).join('') + '</div>', menu: menu('ruoli') }),
  aggiungi: () => ({ tc: 'stretto', t: '<h1 class="testapiena">Aggiungi a mano</h1><p class="sotto">Per chi non riesce da solo, o per dare un personaggio riservato.</p>', targa: 'Un nuovo ospite', mc: 'foglio', m: pinNuovo() + '<form id="agg" class="campi" novalidate><div><label for="a-n">Nome</label><input id="a-n" autocapitalize="words" autocomplete="off" maxlength="40"></div><div><label for="a-c">Cognome</label><input id="a-c" autocapitalize="words" autocomplete="off" maxlength="40"></div><div class="tutta"><label for="a-pg">Personaggio</label>' + scelta('a-pg', nuovo.pg, 'Lo sceglie lui') + '</div><button class="btn tutta" type="submit">Aggiungi</button></form><p class="al">Il PIN lo crea il sito e te lo mostra una volta sola.</p>', menu: menu('aggiungi') }),
  altro: () => ({ tc: 'centro', t: '<h1>Regia prenotazioni</h1><p class="sotto giu8">Solo per il Conte.</p>', targa: 'Strumenti', m: '<div class="scelte"><a href="/conte/">' + ic('martello') + '<span><b>Regia della serata</b><small>Quando siete a tavola</small></span></a><a href="/conte-prova/">' + ic('tavolo') + '<span><b>Partita di prova</b><small>Quattro ospiti finti, segreti inventati</small></span></a>' + riga('salva', 'Copia l’elenco', 'Da incollare in un foglio di calcolo', 'data-a="copia"') + '<a href="/invito/">' + ic('busta') + '<span><b>L’invito</b><small>Quello che vedono gli ospiti</small></span></a>' + riga('fr', 'Esci', '', 'data-a="esci"') + '</div>', menu: menu('altro') })
};
function disegna() {
  if (!D) { scena({ k: 'porta', tc: 'centro', t: raggi(conte()) + '<h1>Regia prenotazioni</h1>', targa: 'Solo per il Conte', m: '<form id="f" class="campi" style="grid-template-columns:1fr"><div><label for="pw">Password della regia</label><input id="pw" type="password" autocomplete="current-password"></div>' + (errore ? '<p class="errore" role="alert">' + esc(errore) + '</p>' : '') + '<button class="btn" type="submit">Entra</button></form><a class="testo stretto" href="/">Torna all’invito</a>' }); return; }
  let o = VISTE[vista](); if (!o) { vista = 'ospiti'; P = {}; o = VISTE.ospiti(); } o.k = o.k || vista; scena(o);
  if ($('agg')) [['a-n', 'nome'], ['a-c', 'cognome']].forEach(([i, k]) => { if (document.activeElement !== $(i)) $(i).value = nuovo[k]; });
}
function vai(v, p) { vista = v; P = p || {}; zittoToast(); disegna(); $('z-tavolo').focus({ preventScroll: true }); }
const osp = (b) => D.ospiti.find((o) => o.id === Number(b.dataset.id));
const AZIONI = {
  ospite(b) { vai('ospite', { id: Number(b.dataset.id) }); },
  async chiudi() { if (await chiedi('Chiudi le prenotazioni?', 'Gli ospiti non possono più iscriversi né cambiare personaggio, e ognuno può leggere il proprio segreto.', 'Chiudi')) manda('chiudi'); },
  async apri() { if (await chiedi('Riapri le prenotazioni?', 'Gli ospiti possono di nuovo iscriversi e cambiare personaggio.', 'Riapri')) manda('apri'); },
  async pin(b) { const o = osp(b); if (await chiedi('Nuovo PIN per ' + o.nome + '?', 'Quello vecchio smette di funzionare.', 'Dammi il PIN')) manda('pin', { id: o.id }, (j) => { P = { id: o.id, pin: j.pin, per: j.per }; }); },
  async togli(b) { const o = osp(b); if (await chiedi('Togli ' + intero(o) + '?', 'Si cancella la sua prenotazione' + (o.foto ? ' con la foto' : '') + '. Il personaggio torna libero.', 'Togli')) manda('togli', { id: o.id }, () => { vista = 'ospiti'; P = {}; toast(o.nome + ' non è più in lista.'); }); },
  async togli_foto(b) { const o = osp(b); if (await chiedi('Togli la foto di ' + o.nome + '?', '', 'Togli')) manda('togli_foto', { id: o.id }); },
  scarica(b) { const o = osp(b); api('foto', { id: o.id }).then((j) => { if (!j || !j.foto) return; const l = document.createElement('a'); l.href = j.foto; l.download = (o.nome + '-' + o.cognome).toLowerCase().replace(/\s+/g, '-') + (j.foto.includes('image/png') ? '.png' : j.foto.includes('image/webp') ? '.webp' : '.jpg'); document.body.append(l); l.click(); l.remove(); }).catch(() => toast('Il server non risponde. Riprova tra poco.', 'male')); },
  ruolo(b) { const id = b.dataset.id, p = pg(id); if (p.stato === 'preso') { const o = D.ospiti.find((x) => x.personaggio === id); if (o) vai('ospite', { id: o.id }); } else manda(p.stato === 'riservato' ? 'libera' : 'riserva', { personaggio: id }, () => toast((p.stato === 'riservato' ? 'Di nuovo libero: ' : 'Riservato: ') + PGN(id).corto + '.', 'bene')); },
  copia() {
    const righe = [['Nome', 'Cognome', 'Personaggio', 'Prenotato il', 'Foto'].join('\t')].concat(D.ospiti.map((o) => [o.nome, o.cognome, o.personaggio ? PGN(o.personaggio).nome : '', quando(o.creato), o.foto ? 'sì' : 'no'].join('\t'))).join('\n'), fatto = () => toast('Elenco copiato.', 'bene');
    const aMano = () => { const t = document.createElement('textarea'); t.value = righe; document.body.append(t); t.select(); try { document.execCommand('copy'); fatto(); } catch (e) { toast('Non riesco a copiare da qui.', 'male'); } t.remove(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(righe).then(fatto, aMano); else aMano();
  },
  esci() { D = null; chiave = ''; errore = ''; prese = {}; vista = 'ospiti'; P = {}; SCH.firme = {}; disegna(); }
};
app.addEventListener('click', (e) => { const b = e.target.closest('[data-vai],[data-a]'); if (!b || b.disabled || occupato) return; if (b.dataset.vai) vai(b.dataset.vai); else if (AZIONI[b.dataset.a]) AZIONI[b.dataset.a](b); });
app.addEventListener('input', (e) => { if (e.target.id === 'a-n') nuovo.nome = e.target.value; else if (e.target.id === 'a-c') nuovo.cognome = e.target.value; });
app.addEventListener('change', (e) => {
  const t = e.target; if (t.id === 'a-pg') { nuovo.pg = t.value; return; }
  if (t.id === 'r-pg') { manda('assegna', { id: P.id, personaggio: t.value || null }, () => toast('Fatto.', 'bene')); return; }
  if (t.id === 'f-foto' && t.files && t.files[0]) { const id = P.id, f = t.files[0]; t.value = ''; rimpicciolisci(f, 900).then((u) => manda('metti_foto', { id, foto: u }, () => toast('Foto caricata.', 'bene'))).catch(() => toast('Non riesco a leggere questa foto. Provane un’altra.', 'male')); }
});
app.addEventListener('submit', (e) => {
  e.preventDefault(); if (occupato) return;
  if (e.target.id === 'f') { chiave = $('pw').value; manda('leggi'); }
  else if (e.target.id === 'agg') { const n = nuovo.nome.trim(), c = nuovo.cognome.trim(); if (!n || !c) { toast('Scrivi nome e cognome.', 'male'); return; } manda('aggiungi', { nome: n, cognome: c, personaggio: nuovo.pg || null }, (j) => { nuovo = { nome: '', cognome: '', pg: '' }; P = { pin: j.pin, per: j.per }; }); }
});
setInterval(() => { if (!D || occupato || document.hidden || document.querySelector('dialog[open]')) return; const a = document.activeElement; if (a && /^(INPUT|SELECT)$/.test(a.tagName)) return; api('leggi').then((j) => { if (j && j.ospiti && D && !occupato) { D = j; disegna(); } }).catch(() => {}); }, 15000);
disegna(); leggiSerata().then((s) => { S = s; disegna(); });
})();
