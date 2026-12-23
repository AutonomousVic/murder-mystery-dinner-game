/* La Busta Nera: prenotazioni e gioco della serata.
   Cloudflare Pages in modalità avanzata (_worker.js). Serve un database D1 collegato con il nome DB
   e, per la pagina regia, un segreto di nome REGIA con la password scelta dal Conte.
   Tutto ciò che non comincia con /api/ viene servito così com'è dai file del sito. */

const BASE = ['lapo', 'bruni', 'lulu', 'moretti', 'beatrice', 'corrado', 'bellini', 'corsini', 'rinaldi', 'ferraro'];
const EXTRA = ['beppe', 'marchesa'];
const TUTTI = BASE.concat(EXTRA);
const RISERVATI_INIZIO = []; // tutti liberi; la regia può ancora riservare
const MAX_OSPITI = 24;
const MAX_ERRORI = 5, BLOCCO_MS = 10 * 60 * 1000;
const REGIA_MIN = 8, REGIA_ATTESA_MS = 700;
const MAX_SESSIONI = 5;
const MAX_FOTO = 400000;

const SCHEMA = [
  'CREATE TABLE IF NOT EXISTS ospiti (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, cognome TEXT NOT NULL, chiave TEXT NOT NULL UNIQUE, pin_hash TEXT NOT NULL, pin_sale TEXT NOT NULL, personaggio TEXT UNIQUE, errori INTEGER NOT NULL DEFAULT 0, blocco INTEGER NOT NULL DEFAULT 0, creato INTEGER NOT NULL, scelto INTEGER)',
  'CREATE TABLE IF NOT EXISTS sessioni (token_hash TEXT PRIMARY KEY, ospite INTEGER NOT NULL, creato INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS foto (ospite INTEGER PRIMARY KEY, aggiornata INTEGER NOT NULL, dati TEXT NOT NULL)',
  'CREATE TABLE IF NOT EXISTS stato (k TEXT PRIMARY KEY, v TEXT NOT NULL)'
];

let pronto = false;
async function prepara(db) {
  if (pronto) return;
  await db.batch(SCHEMA.concat(SCHEMA_GIOCO).map((s) => db.prepare(s)));
  pronto = true;
}

/* ---------- Attrezzi ---------- */
const json = (dati, status = 200) => new Response(JSON.stringify(dati), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-robots-tag': 'noindex, nofollow' } });
const no = (status, errore, messaggio, extra) => json(Object.assign({ errore, messaggio }, extra || {}), status);
const enc = new TextEncoder();
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const casuale = (n) => { const a = new Uint8Array(n); crypto.getRandomValues(a); return hex(a); };
const pinCasuale = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return String(a[0] % 10000).padStart(4, '0'); };
const hashPin = (pin, sale) => sha('busta-nera:' + sale + ':' + pin);
const uguali = (a, b) => { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };
const pulisci = (s) => String(s == null ? '' : s).replace(/\s+/g, ' ').trim().slice(0, 60);
const NOME = /^[\p{L}][\p{L}\p{M}'’. -]{0,39}$/u;
const chiaveDi = (nome, cognome) => (nome + ' ' + cognome).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const breve = (o) => o.nome + ' ' + o.cognome.charAt(0).toUpperCase() + '.';
const doppio = (e) => /UNIQUE/i.test(String((e && e.message) || e));
const FOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/;

async function corpo(request, max) {
  if (!(request.headers.get('content-type') || '').includes('application/json')) return null;
  try {
    const t = await request.text();
    if (t.length > (max || 4000)) return null;
    const j = JSON.parse(t);
    return j && typeof j === 'object' && !Array.isArray(j) ? j : null;
  } catch (e) { return null; }
}

/* ---------- Stato e quadro dei personaggi ---------- */
async function leggiStato(db) {
  const r = await db.prepare('SELECT k, v FROM stato').all(), m = {};
  (r.results || []).forEach((x) => { m[x.k] = x.v; });
  let riservati = RISERVATI_INIZIO;
  if (m.riservati !== undefined) {
    try { const a = JSON.parse(m.riservati); if (Array.isArray(a)) riservati = a.filter((x) => TUTTI.includes(x)); } catch (e) { /* resta il valore di partenza */ }
  }
  return { aperte: m.aperte !== '0', riservati, m };
}
const scrivi = (db, k, v) => db.prepare('INSERT INTO stato (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v').bind(k, String(v)).run();

async function quadro(db, io, regia) {
  const st = await leggiStato(db);
  const os = (await db.prepare('SELECT o.id, o.nome, o.cognome, o.personaggio, o.creato, o.scelto, f.aggiornata AS foto FROM ospiti o LEFT JOIN foto f ON f.ospite = o.id ORDER BY o.creato, o.id').all()).results || [];
  const presi = {};
  os.forEach((o) => { if (o.personaggio) presi[o.personaggio] = o; });
  const ris = new Set(st.riservati);
  const personaggi = TUTTI.map((c) => {
    const o = presi[c];
    if (o) {
      const p = { id: c, stato: 'preso' };
      if (io || regia) { p.da = breve(o); if (o.foto) p.foto = o.foto; }
      if (io && o.id === io.id) p.mio = true;
      return p;
    }
    if (ris.has(c)) return { id: c, stato: 'riservato' };
    return { id: c, stato: 'libero' };
  });
  return { st, os, personaggi };
}
function pubblico(q, io) {
  const me = io && q.os.find((o) => o.id === io.id);
  return {
    aperte: q.st.aperte, prenotati: q.os.length, personaggi: q.personaggi,
    io: me ? Object.assign({ nome: me.nome, cognome: me.cognome, personaggio: me.personaggio || null, foto: me.foto || null },
      !q.st.aperte && me.personaggio && PG[me.personaggio] ? { segreto: PG[me.personaggio].segreto, vizi: nomiVizi(me.personaggio),
        lettere: lettereDi(me.personaggio, q.os.map((o) => o.personaggio).filter(Boolean)) } : {}) : null
  };
}
function perRegia(q) {
  return {
    aperte: q.st.aperte, riservati: q.st.riservati, personaggi: q.personaggi,
    ospiti: q.os.map((o) => ({ id: o.id, nome: o.nome, cognome: o.cognome, personaggio: o.personaggio || null, creato: o.creato, scelto: o.scelto || null, foto: o.foto || null }))
  };
}

/* ---------- Sessioni ---------- */
async function chi(request, db) {
  const m = /^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  const h = await sha(m[1]);
  const o = await db.prepare('SELECT o.* FROM sessioni s JOIN ospiti o ON o.id = s.ospite WHERE s.token_hash = ?1').bind(h).first();
  return o ? Object.assign(o, { sessione: h }) : null;
}
async function nuovaSessione(db, id) {
  const t = casuale(24);
  await db.prepare('INSERT INTO sessioni (token_hash, ospite, creato) VALUES (?1, ?2, ?3)').bind(await sha(t), id, Date.now()).run();
  await db.prepare('DELETE FROM sessioni WHERE ospite = ?1 AND token_hash NOT IN (SELECT token_hash FROM sessioni WHERE ospite = ?1 ORDER BY creato DESC LIMIT ' + MAX_SESSIONI + ')').bind(id).run();
  return t;
}

/* ---------- Scelta del personaggio ---------- */
// Ritorna null se la scelta è andata a buon fine, altrimenti [status, codice, messaggio].
async function assegna(db, ospite, c, st) {
  if (!TUTTI.includes(c)) return [400, 'personaggio', 'Personaggio sconosciuto.'];
  if (st.riservati.includes(c)) return [403, 'riservato', 'Questo personaggio è riservato dal Conte.'];
  try {
    await db.prepare('UPDATE ospiti SET personaggio = ?1, scelto = ?2 WHERE id = ?3').bind(c, Date.now(), ospite.id).run();
  } catch (e) {
    if (doppio(e)) return [409, 'preso', 'Qualcuno è stato più veloce: questo personaggio è appena stato scelto.'];
    throw e;
  }
  return null;
}

/* ---------- Ospiti ---------- */
async function stato(request, env) {
  const io = await chi(request, env.DB);
  const dati = pubblico(await quadro(env.DB, io), io);
  dati.giocoAttivo = await giocoAttivo(env.DB); dati.quota = EURO_A_TESTA;
  return json(dati);
}

async function prenota(request, env) {
  const db = env.DB, b = await corpo(request);
  if (!b) return no(400, 'richiesta', 'Richiesta non valida.');
  const nome = pulisci(b.nome), cognome = pulisci(b.cognome), pin = String(b.pin == null ? '' : b.pin);
  if (!NOME.test(nome) || !NOME.test(cognome)) return no(400, 'nome', 'Scrivi nome e cognome.');
  if (!/^\d{4}$/.test(pin)) return no(400, 'pin', 'Il PIN deve avere quattro cifre.');
  if (b.quota !== true) return no(400, 'quota', 'Per partecipare serve accettare i 10 euro di montepremi.');
  const st = await leggiStato(db);
  if (!st.aperte) return no(403, 'chiuse', 'Le prenotazioni sono chiuse.');
  const n = (await db.prepare('SELECT COUNT(*) AS n FROM ospiti').first()).n;
  if (n >= MAX_OSPITI) return no(409, 'pieno', 'I posti sono finiti. Scrivi al Conte.');
  const sale = casuale(8), chiave = chiaveDi(nome, cognome);
  try {
    await db.prepare('INSERT INTO ospiti (nome, cognome, chiave, pin_hash, pin_sale, creato) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(nome, cognome, chiave, await hashPin(pin, sale), sale, Date.now()).run();
  } catch (e) {
    if (doppio(e)) return no(409, 'esiste', 'C’è già un ospite con questo nome. Se sei tu, entra con il tuo PIN.');
    throw e;
  }
  const io = await db.prepare('SELECT * FROM ospiti WHERE chiave = ?1').bind(chiave).first();
  const token = await nuovaSessione(db, io.id);
  let scelta = null;
  if (b.personaggio) { const k = await assegna(db, io, String(b.personaggio), st); scelta = k ? { errore: k[1], messaggio: k[2] } : { ok: true }; }
  return json(Object.assign({ token, scelta }, pubblico(await quadro(db, io), io)));
}

/* Si entra toccando il proprio ritratto (personaggio + PIN). Nome e cognome restano per chi non ha ancora un personaggio. */
async function cercaOspite(db, M, b) {
  if (b.personaggio) return db.prepare('SELECT * FROM ' + M.ospiti + ' WHERE personaggio = ?1').bind(String(b.personaggio)).first();
  const chiave = chiaveDi(pulisci(b.nome), pulisci(b.cognome));
  return chiave ? db.prepare('SELECT * FROM ' + M.ospiti + ' WHERE chiave = ?1').bind(chiave).first() : null;
}
/* I ritratti da toccare per entrare: solo i personaggi presi, mai i nomi di chi li ha. */
async function ingresso(db, M) {
  const os = (await db.prepare('SELECT personaggio FROM ' + M.ospiti).all()).results || [], presi = new Set(os.map((o) => o.personaggio));
  return json({ personaggi: (M.prova ? PROVA_PG : TUTTI).filter((c) => presi.has(c)), senza: os.filter((o) => !o.personaggio).length });
}

async function entra(request, env) {
  const db = env.DB, b = await corpo(request);
  if (!b) return no(400, 'richiesta', 'Richiesta non valida.');
  const pin = String(b.pin == null ? '' : b.pin);
  const sbagliato = () => no(401, 'credenziali', b.personaggio ? 'Il PIN non è giusto.' : 'Nome o PIN non corrispondono. Controlla come ti sei prenotato.');
  const o = await cercaOspite(db, MONDO_VERO, b);
  if (!o) return sbagliato();
  const ora = Date.now();
  if (o.blocco > ora) return no(429, 'blocco', 'Troppi tentativi. Riprova tra qualche minuto, oppure chiedi un PIN nuovo al Conte.');
  if (!/^\d{4}$/.test(pin) || !uguali(await hashPin(pin, o.pin_sale), o.pin_hash)) {
    const e = o.errori + 1, pieno = e >= MAX_ERRORI;
    await db.prepare('UPDATE ospiti SET errori = ?1, blocco = ?2 WHERE id = ?3').bind(pieno ? 0 : e, pieno ? ora + BLOCCO_MS : 0, o.id).run();
    return sbagliato();
  }
  if (o.errori || o.blocco) await db.prepare('UPDATE ospiti SET errori = 0, blocco = 0 WHERE id = ?1').bind(o.id).run();
  const token = await nuovaSessione(db, o.id);
  return json(Object.assign({ token }, pubblico(await quadro(db, o), o)));
}

async function scegli(request, env, io) {
  const db = env.DB, b = await corpo(request);
  if (!b || !b.personaggio) return no(400, 'richiesta', 'Richiesta non valida.');
  const st = await leggiStato(db);
  if (!st.aperte) return no(403, 'chiuse', 'Le prenotazioni sono chiuse: il personaggio non si cambia più.');
  const k = await assegna(db, io, String(b.personaggio), st);
  if (k) return no(k[0], k[1], k[2], pubblico(await quadro(db, io), io));
  return json(pubblico(await quadro(db, io), io));
}

async function mettiFoto(request, env, io) {
  const db = env.DB, b = await corpo(request, MAX_FOTO + 2000);
  if (!b) return no(400, 'foto', 'La foto è troppo pesante. Provane un’altra.');
  if (b.foto == null) await db.prepare('DELETE FROM foto WHERE ospite = ?1').bind(io.id).run();
  else {
    const f = String(b.foto);
    if (f.length > MAX_FOTO || !FOTO.test(f)) return no(400, 'foto', 'Non riesco a leggere questa foto. Provane un’altra.');
    await db.prepare('INSERT INTO foto (ospite, dati, aggiornata) VALUES (?1, ?2, ?3) ON CONFLICT(ospite) DO UPDATE SET dati = excluded.dati, aggiornata = excluded.aggiornata').bind(io.id, f, Date.now()).run();
  }
  return json(pubblico(await quadro(db, io), io));
}

async function leggiFoto(url, env) {
  const p = url.searchParams.get('p') || '';
  const r = TUTTI.includes(p) ? await env.DB.prepare('SELECT f.dati FROM foto f JOIN ospiti o ON o.id = f.ospite WHERE o.personaggio = ?1').bind(p).first() : null;
  if (!r) return no(404, 'foto', 'Nessuna foto.');
  const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(r.dati), bin = atob(m[2]), a = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i);
  return new Response(a, { headers: { 'content-type': m[1], 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff' } });
}

async function annulla(env, io) {
  const db = env.DB;
  await db.batch([
    db.prepare('DELETE FROM sessioni WHERE ospite = ?1').bind(io.id),
    db.prepare('DELETE FROM foto WHERE ospite = ?1').bind(io.id),
    db.prepare('DELETE FROM ospiti WHERE id = ?1').bind(io.id)
  ]);
  return json(pubblico(await quadro(db, null), null));
}

async function esci(env, io) {
  await env.DB.prepare('DELETE FROM sessioni WHERE token_hash = ?1').bind(io.sessione).run();
  return json(pubblico(await quadro(env.DB, null), null));
}

/* ---------- Regia ---------- */
async function regia(request, env) {
  const db = env.DB, segreto = String(env.REGIA || '');
  const b = await corpo(request, MAX_FOTO + 2000);
  if (!b) return no(400, 'richiesta', 'Richiesta non valida.');
  if (segreto.length < REGIA_MIN) return no(503, 'regia_assente', 'La password della regia non è ancora impostata su Cloudflare (servono almeno ' + REGIA_MIN + ' caratteri).');
  if (!uguali(await sha('regia:' + String(b.chiave == null ? '' : b.chiave)), await sha('regia:' + segreto))) {
    await new Promise((r) => setTimeout(r, REGIA_ATTESA_MS));
    return no(401, 'password', 'Password sbagliata.');
  }
  const st = await leggiStato(db), ora = Date.now();

  const a = String(b.azione || 'leggi'), extra = {};
  if (['togli', 'assegna', 'aggiungi', 'apri'].includes(a) && await giocoAttivo(db)) return no(409, 'gioco', 'Il gioco è iniziato: ospiti e personaggi non si cambiano più. Usa la regia del gioco.', perRegia(await quadro(db, null, true)));
  const ospite = async () => (Number.isInteger(b.id) ? await db.prepare('SELECT * FROM ospiti WHERE id = ?1').bind(b.id).first() : null);
  const fuori = async (status, codice, messaggio) => no(status, codice, messaggio, perRegia(await quadro(db, null, true)));

  if (a === 'apri' || a === 'chiudi') await scrivi(db, 'aperte', a === 'apri' ? '1' : '0');
  else if (a === 'riserva' || a === 'libera') {
    const c = String(b.personaggio || '');
    if (!TUTTI.includes(c)) return fuori(400, 'personaggio', 'Personaggio sconosciuto.');
    if (a === 'riserva' && await db.prepare('SELECT id FROM ospiti WHERE personaggio = ?1').bind(c).first()) return fuori(409, 'preso', 'Questo personaggio è già di un ospite: prima toglilo a lui.');
    const lista = st.riservati.filter((x) => x !== c);
    if (a === 'riserva') lista.push(c);
    await scrivi(db, 'riservati', JSON.stringify(lista));
  } else if (a === 'togli') {
    const o = await ospite();
    if (!o) return fuori(404, 'ospite', 'Ospite non trovato.');
    await db.batch([
      db.prepare('DELETE FROM sessioni WHERE ospite = ?1').bind(o.id),
      db.prepare('DELETE FROM foto WHERE ospite = ?1').bind(o.id),
      db.prepare('DELETE FROM ospiti WHERE id = ?1').bind(o.id)
    ]);
  } else if (a === 'pin') {
    const o = await ospite();
    if (!o) return fuori(404, 'ospite', 'Ospite non trovato.');
    const pin = pinCasuale(), sale = casuale(8);
    await db.batch([
      db.prepare('UPDATE ospiti SET pin_hash = ?1, pin_sale = ?2, errori = 0, blocco = 0 WHERE id = ?3').bind(await hashPin(pin, sale), sale, o.id),
      db.prepare('DELETE FROM sessioni WHERE ospite = ?1').bind(o.id)
    ]);
    extra.pin = pin; extra.per = o.nome + ' ' + o.cognome;
  } else if (a === 'assegna') {
    const o = await ospite(), c = b.personaggio == null || b.personaggio === '' ? null : String(b.personaggio);
    if (!o) return fuori(404, 'ospite', 'Ospite non trovato.');
    if (c && !TUTTI.includes(c)) return fuori(400, 'personaggio', 'Personaggio sconosciuto.');
    try {
      await db.prepare('UPDATE ospiti SET personaggio = ?1, scelto = ?2 WHERE id = ?3').bind(c, c ? ora : null, o.id).run();
    } catch (e) {
      if (doppio(e)) return fuori(409, 'preso', 'Questo personaggio è già di un altro ospite.');
      throw e;
    }
  } else if (a === 'aggiungi') {
    const nome = pulisci(b.nome), cognome = pulisci(b.cognome), c = b.personaggio ? String(b.personaggio) : null;
    if (!NOME.test(nome) || !NOME.test(cognome)) return fuori(400, 'nome', 'Scrivi nome e cognome.');
    if (c && !TUTTI.includes(c)) return fuori(400, 'personaggio', 'Personaggio sconosciuto.');
    if (c && await db.prepare('SELECT id FROM ospiti WHERE personaggio = ?1').bind(c).first()) return fuori(409, 'preso', 'Questo personaggio è già di un altro ospite.');
    const pin = pinCasuale(), sale = casuale(8);
    try {
      await db.prepare('INSERT INTO ospiti (nome, cognome, chiave, pin_hash, pin_sale, personaggio, creato, scelto) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)').bind(nome, cognome, chiaveDi(nome, cognome), await hashPin(pin, sale), sale, c, ora, c ? ora : null).run();
    } catch (e) {
      if (doppio(e)) return fuori(409, 'esiste', 'C’è già un ospite con questo nome, oppure il personaggio è appena stato scelto.');
      throw e;
    }
    extra.pin = pin; extra.per = nome + ' ' + cognome;
  } else if (a === 'foto') {
    const r = Number.isInteger(b.id) ? await db.prepare('SELECT dati FROM foto WHERE ospite = ?1').bind(b.id).first() : null;
    if (!r) return fuori(404, 'foto', 'Nessuna foto.');
    return json({ foto: r.dati });
  } else if (a === 'metti_foto') {
    const o = await ospite(), f = String(b.foto || '');
    if (!o) return fuori(404, 'ospite', 'Ospite non trovato.');
    if (f.length > MAX_FOTO || !FOTO.test(f)) return fuori(400, 'foto', 'Non riesco a leggere questa foto. Provane un’altra.');
    await db.prepare('INSERT INTO foto (ospite, dati, aggiornata) VALUES (?1, ?2, ?3) ON CONFLICT(ospite) DO UPDATE SET dati = excluded.dati, aggiornata = excluded.aggiornata').bind(o.id, f, ora).run();
  } else if (a === 'togli_foto') {
    if (Number.isInteger(b.id)) await db.prepare('DELETE FROM foto WHERE ospite = ?1').bind(b.id).run();
  } else if (a !== 'leggi') return fuori(400, 'azione', 'Azione sconosciuta.');

  return json(Object.assign(perRegia(await quadro(db, null, true)), extra));
}

/* ======================================================================
   IL GIOCO DELLA SERATA (regolamento v3 con classifica a valore)
   Tutto lo stato della partita sta in una riga della tabella "partita"
   (JSON + numero di versione). Ogni scrittura controlla la versione:
   due tocchi nello stesso istante non possono passare entrambi.
   Le prenotazioni (ospiti, foto, sessioni) non vengono mai toccate.
   ====================================================================== */

const PG = {
 "lapo": {
  "nome": "Lapo Ardenghi",
  "ruolo": "Nipote ed erede del Conte",
  "eta": 27,
  "v": "ars",
  "z": "villa",
  "e": "u35",
  "etichetta": "[Titolo della busta di Lapo Ardenghi: da scrivere.]",
  "testo": "LAPO ARDENGHI: [segreto da scrivere].",
  "segreto": "[Il segreto di Lapo Ardenghi: da scrivere.]",
  "reato": "[Cosa rischia Lapo Ardenghi se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Lapo Ardenghi, se è l’assassino: da scrivere.]",
  "falsi": [
   "rinaldi",
   "moretti",
   "lulu"
  ],
  "vizi": [
   "gioco",
   "droghe"
  ]
 },
 "bruni": {
  "nome": "Dott. Ettore Bruni",
  "ruolo": "Medico di famiglia degli Ardenghi",
  "eta": 48,
  "v": "dig",
  "z": "sanmin",
  "e": "o45",
  "etichetta": "[Titolo della busta di Dott. Ettore Bruni: da scrivere.]",
  "testo": "DOTT. ETTORE BRUNI: [segreto da scrivere].",
  "segreto": "[Il segreto di Dott. Ettore Bruni: da scrivere.]",
  "reato": "[Cosa rischia Dott. Ettore Bruni se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Dott. Ettore Bruni, se è l’assassino: da scrivere.]",
  "falsi": [
   "lapo",
   "beatrice",
   "bellini"
  ],
  "vizi": [
   "droghe",
   "truffa"
  ]
 },
 "lulu": {
  "nome": "Lulù Delacroix",
  "ruolo": "Cantante jazz parigina",
  "eta": 28,
  "v": "dig",
  "z": "fi",
  "e": "u35",
  "etichetta": "[Titolo della busta di Lulù Delacroix: da scrivere.]",
  "testo": "LULÙ DELACROIX: [segreto da scrivere].",
  "segreto": "[Il segreto di Lulù Delacroix: da scrivere.]",
  "reato": "[Cosa rischia Lulù Delacroix se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Lulù Delacroix, se è l’assassino: da scrivere.]",
  "falsi": [
   "corsini",
   "rinaldi",
   "corrado"
  ],
  "vizi": [
   "lussuria",
   "ricatto"
  ]
 },
 "moretti": {
  "nome": "Avv. Giacomo Moretti",
  "ruolo": "Amministratore dei beni del Conte",
  "eta": 42,
  "v": "ars",
  "z": "sanmin",
  "e": "mid",
  "etichetta": "[Titolo della busta di Avv. Giacomo Moretti: da scrivere.]",
  "testo": "AVV. GIACOMO MORETTI: [segreto da scrivere].",
  "segreto": "[Il segreto di Avv. Giacomo Moretti: da scrivere.]",
  "reato": "[Cosa rischia Avv. Giacomo Moretti se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Avv. Giacomo Moretti, se è l’assassino: da scrivere.]",
  "falsi": [
   "rinaldi",
   "bruni",
   "lapo"
  ],
  "vizi": [
   "gioco",
   "truffa"
  ]
 },
 "beatrice": {
  "nome": "Donna Beatrice Ardenghi",
  "ruolo": "Sorella del Conte",
  "eta": 34,
  "v": "str",
  "z": "villa",
  "e": "u35",
  "etichetta": "[Titolo della busta di Donna Beatrice Ardenghi: da scrivere.]",
  "testo": "DONNA BEATRICE ARDENGHI: [segreto da scrivere].",
  "segreto": "[Il segreto di Donna Beatrice Ardenghi: da scrivere.]",
  "reato": "[Cosa rischia Donna Beatrice Ardenghi se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Donna Beatrice Ardenghi, se è l’assassino: da scrivere.]",
  "falsi": [
   "bellini",
   "beppe",
   "lulu"
  ],
  "vizi": [
   "gioco",
   "truffa"
  ]
 },
 "corrado": {
  "nome": "Ing. Corrado Valli",
  "ruolo": "Marito di Beatrice, direttore della fabbrica",
  "eta": 36,
  "v": "ars",
  "z": "villa",
  "e": "mid",
  "etichetta": "[Titolo della busta di Ing. Corrado Valli: da scrivere.]",
  "testo": "ING. CORRADO VALLI: [segreto da scrivere].",
  "segreto": "[Il segreto di Ing. Corrado Valli: da scrivere.]",
  "reato": "[Cosa rischia Ing. Corrado Valli se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Ing. Corrado Valli, se è l’assassino: da scrivere.]",
  "falsi": [
   "moretti",
   "bellini",
   "lulu"
  ],
  "vizi": [
   "gioco",
   "ricatto"
  ]
 },
 "bellini": {
  "nome": "Ludovico Bellini",
  "ruolo": "Mercante d’arte fiorentino",
  "eta": 45,
  "v": "str",
  "z": "fi",
  "e": "mid",
  "etichetta": "[Titolo della busta di Ludovico Bellini: da scrivere.]",
  "testo": "LUDOVICO BELLINI: [segreto da scrivere].",
  "segreto": "[Il segreto di Ludovico Bellini: da scrivere.]",
  "reato": "[Cosa rischia Ludovico Bellini se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Ludovico Bellini, se è l’assassino: da scrivere.]",
  "falsi": [
   "beppe",
   "moretti",
   "lulu"
  ],
  "vizi": [
   "lussuria",
   "truffa"
  ]
 },
 "corsini": {
  "nome": "Matilde Corsini",
  "ruolo": "Giornalista de «La Nazione»",
  "eta": 31,
  "v": "dig",
  "z": "fi",
  "e": "u35",
  "etichetta": "[Titolo della busta di Matilde Corsini: da scrivere.]",
  "testo": "MATILDE CORSINI: [segreto da scrivere].",
  "segreto": "[Il segreto di Matilde Corsini: da scrivere.]",
  "reato": "[Cosa rischia Matilde Corsini se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Matilde Corsini, se è l’assassino: da scrivere.]",
  "falsi": [
   "ferraro",
   "marchesa",
   "lapo"
  ],
  "vizi": [
   "lussuria",
   "truffa"
  ]
 },
 "rinaldi": {
  "nome": "Cap. Leone Rinaldi",
  "ruolo": "Aviatore ed eroe di guerra",
  "eta": 35,
  "v": "str",
  "z": "fi",
  "e": "mid",
  "etichetta": "[Titolo della busta di Cap. Leone Rinaldi: da scrivere.]",
  "testo": "CAP. LEONE RINALDI: [segreto da scrivere].",
  "segreto": "[Il segreto di Cap. Leone Rinaldi: da scrivere.]",
  "reato": "[Cosa rischia Cap. Leone Rinaldi se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Cap. Leone Rinaldi, se è l’assassino: da scrivere.]",
  "falsi": [
   "beatrice",
   "lapo",
   "bellini"
  ],
  "vizi": [
   "truffa",
   "ricatto"
  ]
 },
 "ferraro": {
  "nome": "Assunta Ferraro",
  "ruolo": "Governante storica della villa",
  "eta": 56,
  "v": "ars",
  "z": "villa",
  "e": "o45",
  "etichetta": "[Titolo della busta di Assunta Ferraro: da scrivere.]",
  "testo": "ASSUNTA FERRARO: [segreto da scrivere].",
  "segreto": "[Il segreto di Assunta Ferraro: da scrivere.]",
  "reato": "[Cosa rischia Assunta Ferraro se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Assunta Ferraro, se è l’assassino: da scrivere.]",
  "falsi": [
   "marchesa",
   "corsini",
   "corrado"
  ],
  "vizi": [
   "lussuria"
  ]
 },
 "beppe": {
  "nome": "Beppe «il Trifolao»",
  "ruolo": "Cercatore di tartufi",
  "eta": 52,
  "v": "str",
  "z": "sanmin",
  "e": "o45",
  "etichetta": "[Titolo della busta di Beppe «il Trifolao»: da scrivere.]",
  "testo": "BEPPE «IL TRIFOLAO»: [segreto da scrivere].",
  "segreto": "[Il segreto di Beppe «il Trifolao»: da scrivere.]",
  "reato": "[Cosa rischia Beppe «il Trifolao» se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Beppe «il Trifolao», se è l’assassino: da scrivere.]",
  "falsi": [
   "bellini",
   "corrado",
   "lulu"
  ],
  "vizi": [
   "truffa"
  ]
 },
 "marchesa": {
  "nome": "Marchesa Margherita Della Torre",
  "ruolo": "Vicina di tenuta",
  "eta": 46,
  "v": "dig",
  "z": "sanmin",
  "e": "o45",
  "etichetta": "[Titolo della busta di Marchesa Margherita Della Torre: da scrivere.]",
  "testo": "MARCHESA MARGHERITA DELLA TORRE: [segreto da scrivere].",
  "segreto": "[Il segreto di Marchesa Margherita Della Torre: da scrivere.]",
  "reato": "[Cosa rischia Marchesa Margherita Della Torre se il segreto viene fuori: da scrivere.]",
  "epilogo": "[La confessione di Marchesa Margherita Della Torre, se è l’assassino: da scrivere.]",
  "falsi": [
   "corrado",
   "ferraro",
   "beatrice"
  ],
  "vizi": [
   "lussuria",
   "ricatto"
  ]
 }
};;;


// Smascherare (con un'accusa giusta o rivelando una busta): chi è smascherato perde 1500, chi smaschera ne prende 500.
// Un'accusa sbagliata costa 100. Il tetto dell'asta è il danno massimo.
const PUNTI_INIZIO = 5000, PENALE = 1500, PREMIO = 500, ERRORE_ACCUSA = 100, PASSO = 10, PASSI = [10, 25, 50], TETTO = 1500, PREZZO_MAX_VENDITA = 5000;
const ACCUSA_MAX = 300;
const DELITTO_FRANCA = 1500, DELITTO_PRESO = 2000, BONUS_VOTO = 50, BONUS_INNOCENTE = 50;
const EURO_A_TESTA = 10;
const VISTO_OGNI_MS = 15000, CONNESSO_MS = 45000;
/* Personaggi inventati per la partita di prova: nessun segreto vero, così chi prova non scopre niente della serata.
   Stessa struttura dei personaggi veri (due coppie con tratti uguali), così i 4 indizi lasciano sempre due sospettati. */
const PG_PROVA = {
 p1: { vizi: ['gioco', 'lussuria'], nome: 'Contessa Prova', ruolo: 'Personaggio di prova', eta: 28, v: 'dig', z: 'fi', e: 'u35', falsi: ['p2', 'p3', 'p4'],
  etichetta: 'Un cucchiaino d’argento sparito e una borsetta che tintinna.', testo: 'CONTESSA PROVA: ha intascato il servizio da tè della villa. (Segreto di prova.)',
  segreto: 'Hai intascato il servizio da tè della villa. È un segreto di prova.', reato: 'Ha rubato il servizio da tè d’argento della villa: rischia la vergogna eterna.',
  epilogo: 'Era solo una prova, ma il tè lo bevevo nelle tazze del Conte. Una goccia, e la partita finiva qui.' },
 p2: { vizi: ['gioco', 'lussuria'], nome: 'Barone Esempio', ruolo: 'Personaggio di prova', eta: 31, v: 'dig', z: 'fi', e: 'u35', falsi: ['p3', 'p4', 'p1'],
  etichetta: 'Un titolo nobiliare che nessuno ha mai visto scritto da nessuna parte.', testo: 'BARONE ESEMPIO: il titolo se l’è inventato ieri sera. (Segreto di prova.)',
  segreto: 'Il tuo titolo di barone è inventato. È un segreto di prova.', reato: 'Si è inventato un titolo nobiliare: rischia di tornare il signor Esempio.',
  epilogo: 'Barone, conte, marchese: era tutto un esempio. Come questo veleno.' },
 p3: { vizi: ['droghe', 'truffa'], nome: 'Dottor Collaudo', ruolo: 'Personaggio di prova', eta: 40, v: 'str', z: 'fi', e: 'mid', falsi: ['p4', 'p1', 'p2'],
  etichetta: 'Una laurea appesa storta e troppe ricette firmate in fretta.', testo: 'DOTTOR COLLAUDO: non ha mai finito gli studi di medicina. (Segreto di prova.)',
  segreto: 'Non hai mai finito medicina. È un segreto di prova.', reato: 'Fa il medico senza laurea: rischia il processo.',
  epilogo: 'Ho collaudato tutto, tranne la pazienza. Il Conte doveva fermarsi prima.' },
 p4: { vizi: ['droghe', 'truffa'], nome: 'Signora Verifica', ruolo: 'Personaggio di prova', eta: 42, v: 'str', z: 'fi', e: 'mid', falsi: ['p1', 'p2', 'p3'],
  etichetta: 'Un registro dei conti che torna sempre, anche quando non dovrebbe.', testo: 'SIGNORA VERIFICA: ritocca i conti della villa da anni. (Segreto di prova.)',
  segreto: 'Ritocchi i conti della villa da anni. È un segreto di prova.', reato: 'Ha ritoccato i conti della villa: rischia la cella.',
  epilogo: 'Ogni conto deve tornare. Quello del Conte, stasera, è tornato a zero.' }
};
Object.assign(PG, PG_PROVA);
const PROVA_PG = Object.keys(PG_PROVA);

/* ---------- I bigliettini: ognuno ha un indizio sul segreto di un altro, e una minaccia sul proprio ----------
   Giro chiuso: ogni personaggio ha un indizio vago sul segreto di un altro e una minaccia sul proprio.
   Un segreto solo a testa: per smascherare basta averne capito il succo (CHIAVI). Giudica il Conte. */
const CHIAVI = {
  lapo: ['[il succo del segreto di Lapo Ardenghi]'],
  bruni: ['[il succo del segreto di Dott. Ettore Bruni]'],
  corsini: ['[il succo del segreto di Matilde Corsini]'],
  rinaldi: ['[il succo del segreto di Cap. Leone Rinaldi]'],
  lulu: ['[il succo del segreto di Lulù Delacroix]'],
  corrado: ['[il succo del segreto di Ing. Corrado Valli]'],
  beatrice: ['[il succo del segreto di Donna Beatrice Ardenghi]'],
  bellini: ['[il succo del segreto di Ludovico Bellini]'],
  marchesa: ['[il succo del segreto di Marchesa Margherita Della Torre]'],
  moretti: ['[il succo del segreto di Avv. Giacomo Moretti]'],
  ferraro: ['[il succo del segreto di Assunta Ferraro]'],
  beppe: ['[il succo del segreto di Beppe «il Trifolao»]'],
  p1: ['ha rubato il servizio da tè della villa'],
  p2: ['il titolo di barone se l’è inventato'],
  p3: ['fa il medico senza aver finito gli studi'],
  p4: ['ritocca i conti della villa']
};
// Per ogni personaggio: su chi ha un indizio (su), l'indizio (info) e la minaccia che riceve sul proprio segreto.
const LETTERE = {
  corsini: { su: 'bruni', info: '[Un indizio vago sul segreto di Dott. Ettore Bruni: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  bruni: { su: 'rinaldi', info: '[Un indizio vago sul segreto di Cap. Leone Rinaldi: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  rinaldi: { su: 'corrado', info: '[Un indizio vago sul segreto di Ing. Corrado Valli: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  corrado: { su: 'lulu', info: '[Un indizio vago sul segreto di Lulù Delacroix: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  lulu: { su: 'bellini', info: '[Un indizio vago sul segreto di Ludovico Bellini: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  bellini: { su: 'marchesa', info: '[Un indizio vago sul segreto di Marchesa Margherita Della Torre: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  marchesa: { su: 'moretti', info: '[Un indizio vago sul segreto di Avv. Giacomo Moretti: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  moretti: { su: 'ferraro', info: '[Un indizio vago sul segreto di Assunta Ferraro: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  ferraro: { su: 'beatrice', info: '[Un indizio vago sul segreto di Donna Beatrice Ardenghi: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  beatrice: { su: 'beppe', info: '[Un indizio vago sul segreto di Beppe «il Trifolao»: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  beppe: { su: 'corsini', info: '[Un indizio vago sul segreto di Matilde Corsini: da scrivere.]',
    minaccia: '[Una minaccia: qualcuno sa qualcosa del tuo segreto. Da scrivere.]' },
  p1: { su: 'p2', info: 'Nell’albo della nobiltà non c’è nessun Barone Esempio. (Bigliettino di prova.)', minaccia: 'Qualcuno ha sentito tintinnare la tua borsetta. (Bigliettino di prova.)' },
  p2: { su: 'p3', info: 'All’università nessuno si ricorda del Dottor Collaudo. (Bigliettino di prova.)', minaccia: 'Qualcuno ha cercato il tuo titolo nell’albo della nobiltà. (Bigliettino di prova.)' },
  p3: { su: 'p4', info: 'Il registro della Signora Verifica ha cancellature fresche ogni settimana. (Bigliettino di prova.)', minaccia: 'Qualcuno sa che all’università non ti hanno mai visto. (Bigliettino di prova.)' },
  p4: { su: 'p1', info: 'Hai visto la Contessa Prova uscire dalla dispensa con la borsetta che tintinnava. (Bigliettino di prova.)', minaccia: 'Qualcuno ha visto le cancellature sul tuo registro. (Bigliettino di prova.)' }
};
const informatoreDi = (pg) => Object.keys(LETTERE).find((k) => LETTERE[k].su === pg) || null;
/* Le lettere di un personaggio, solo se l'altro personaggio della lettera è davvero in gioco stasera. */
function lettereDi(pg, inGioco) {
  const l = LETTERE[pg];
  if (!l) return null;
  const inf = informatoreDi(pg), out = {};
  if (inf && inGioco.includes(inf)) out.minaccia = l.minaccia;
  if (inGioco.includes(l.su)) out.informazione = { su: PG[l.su].nome, testo: l.info };
  return out.minaccia || out.informazione ? out : null;
}
const CORREZIONI_NOMI = { niccolo: 'Niccolò' }; // grafie da correggere nei nomi mostrati

function tempiDi(env) {
  if (env && env.TEMPI === 'veloce') return { asta: 3000, ultimi: 1500, estendi: 1500, astaMax: 9000, chiudiOra: 800, brindisi: 3000, riapri: 2000, messaggio: 1200, discussione: 2000 };
  if (env && env.TEMPI === 'medio') return { asta: 12000, ultimi: 4000, estendi: 4000, astaMax: 30000, chiudiOra: 1500, brindisi: 12000, riapri: 8000, messaggio: 3000, discussione: 15000 };
  // Asta: 1 minuto, +10 secondi se arriva un'offerta negli ultimi 10, al massimo 3 minuti. La regia può chiudere prima.
  return { asta: 60000, ultimi: 10000, estendi: 10000, astaMax: 180000, chiudiOra: 3000, brindisi: 60000, riapri: 30000, messaggio: 5000, discussione: 180000 };
}

const VELENI = { ars: 'l’arsenico', dig: 'la digitale', str: 'la stricnina' };
const VELENO_NOME = { ars: 'Arsenico', dig: 'Digitale', str: 'Stricnina' };
const ZONE = { villa: 'Villa Ardenghi', sanmin: 'San Miniato', fi: 'Firenze e fuori' };
const FASCE = { u35: 'Sotto i 35', mid: 'Tra 35 e 45', o45: 'Oltre i 45' };

function testoIndizio(t, x, primo) {
  if (t === 'v') return primo ? 'Il referto del medico: nel calice non c’era ' + VELENI[x] + '.' : 'Il colpevole non ha usato ' + VELENI[x] + '.';
  if (t === 'z') return x === 'fi' ? 'Il colpevole non viene da Firenze né da fuori.' : 'Il colpevole non viene da ' + ZONE[x] + '.';
  if (x === 'u35') return 'Il colpevole non ha meno di 35 anni.';
  if (x === 'mid') return 'Il colpevole non ha tra i 35 e i 45 anni.';
  return 'Il colpevole non ha più di 45 anni.';
}

const BIGLIETTI = [
  (r) => 'Ho scommesso su tre persone per la vittoria di questa sera. Lei è una di quelle. Purtroppo per lei, so anche qualcosa che gli altri ignorano: «' + r + '» È scritto nella Busta Nera. Se la apro, lei perde tutto. Se fossi in lei, farei in modo che non venga mai aperta.',
  (r) => 'Stasera ho scommesso su tre dei miei ospiti, e lei è fra questi. Peccato che nella Busta Nera ci sia anche il suo nome: «' + r + '» Se la apro, lei perde tutto. Tenga questo biglietto per sé.',
  (r) => 'Ho puntato su tre di voi per la vittoria, e lei è una delle tre persone. Ma la Busta Nera parla di lei: «' + r + '» Se la apro, lei perde tutto. Chi è in testa diventa un bersaglio: non lo dica a nessuno.'
];

const MESSAGGI = {
  brindato: 'Hai brindato. Il Conte è morto, ma non per mano tua.',
  torbido: 'Hai versato il veleno, ma il vino era già torbido: qualcuno è stato più svelto. Per la legge sei innocente.',
  assassino: 'Il Conte è morto per mano tua. Nessuno deve saperlo.'
};

/* ---------- Attrezzi puri ---------- */
const casoCrypto = () => { const a = new Uint32Array(1); crypto.getRandomValues(a); return a[0] / 4294967296; };
const pesca = (a, rnd) => a[Math.floor(rnd() * a.length)];
function mescola(a, rnd) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
const errore = (codice, messaggio) => ({ errore: codice, messaggio });

function nomeMostrato(nome, cognome) {
  const parola = (w) => {
    const corr = CORREZIONI_NOMI[w.toLowerCase()];
    if (corr) return corr;
    return w.split(/([-'’])/).map((p) => (/^[-'’]$/.test(p) ? p : p.charAt(0).toLocaleUpperCase('it') + p.slice(1).toLocaleLowerCase('it'))).join('');
  };
  const bello = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).map(parola).join(' ');
  return (bello(nome) + ' ' + bello(cognome)).trim();
}

function giriPer(n) {
  if (n >= 12) return [4, 4, n - 8];
  if (n === 11) return [4, 4, 3];
  if (n === 10) return [4, 3, 3];
  const b = Math.floor(n / 3), r = n % 3;
  return [b + (r > 0 ? 1 : 0), b + (r > 1 ? 1 : 0), b].filter((x) => x > 0);
}

/* Ordine delle buste a catena: il sosia di ogni busta è il proprietario della busta
   successiva, sempre preso tra i "falsi bersagli". L'ultima ha per sosia un altro
   proprietario dell'ultimo giro. Così nessuno riceve un avviso dopo che la sua busta è uscita. */
function ordineBuste(pgs, giri, rnd) {
  const n = pgs.length, dentro = new Set(pgs), ult = giri[giri.length - 1], sol = [];
  function dfs(path, visti) {
    if (sol.length >= 3000) return;
    if (path.length === n) {
      const cand = path.slice(n - ult, n - 1).filter((x) => PG[path[n - 1]].falsi.includes(x));
      if (cand.length || n === 1) sol.push([path.slice(), cand]);
      return;
    }
    for (const d of PG[path[path.length - 1]].falsi) {
      if (dentro.has(d) && !visti.has(d)) { visti.add(d); path.push(d); dfs(path, visti); path.pop(); visti.delete(d); }
    }
  }
  for (const s of pgs) dfs([s], new Set([s]));
  let seq, ultimo = null;
  if (sol.length) { const [p, c] = pesca(sol, rnd); seq = p; ultimo = c.length ? pesca(c, rnd) : null; }
  else {
    seq = mescola(pgs, rnd);
    const c = seq.slice(n - ult, n - 1);
    ultimo = c.length ? pesca(c, rnd) : null;
  }
  const sosia = {};
  for (let i = 0; i < n - 1; i++) sosia[seq[i]] = seq[i + 1];
  sosia[seq[n - 1]] = ultimo;
  return { seq, sosia };
}

/* 4 indizi veri ("il colpevole non...") che lasciano due sospettati. Il primo è sempre sul veleno. */
function sceltaIndizi(pgs, killer, rnd) {
  const K = PG[killer], ex = [];
  ['ars', 'dig', 'str'].forEach((x) => { if (x !== K.v) ex.push(['v', x]); });
  ['villa', 'sanmin', 'fi'].forEach((x) => { if (x !== K.z) ex.push(['z', x]); });
  ['u35', 'mid', 'o45'].forEach((x) => { if (x !== K.e) ex.push(['e', x]); });
  const restano = (c) => pgs.filter((p) => !c.some(([t, x]) => PG[p][t] === x));
  // Una buona sequenza elimina almeno una persona per volta. Si provano
  // solo 6*5*4*3 permutazioni al massimo, una volta per partita.
  const utili = [];
  function cerca(scelti, vivi) {
    if (vivi.length < 2 + 4 - scelti.length) return;
    if (scelti.length === 4) {
      if (vivi.length === 2) utili.push({ scelti, vivi });
      return;
    }
    for (const passo of ex) {
      const [t, x] = passo;
      if ((!scelti.length && t !== 'v') || scelti.includes(passo)) continue;
      const nuovi = vivi.filter((pg) => PG[pg][t] !== x);
      if (nuovi.length < vivi.length) cerca([...scelti, passo], nuovi);
    }
  }
  cerca([], pgs);
  if (utili.length) {
    const { scelti, vivi } = pesca(utili, rnd);
    return { indizi: scelti.map(([t, x], i) => ({ t, x, testo: testoIndizio(t, x, i === 0) })), finalisti: vivi };
  }
  // Con quattro giocatori di prova non si possono escludere quattro persone.
  // Si conservano i quattro passaggi per provare la regia.
  for (const k of [4, 3, 2, 1]) {
    const tutte = [];
    (function combina(da, scelte) {
      if (scelte.length === k) { tutte.push(scelte.slice()); return; }
      for (let i = da; i < ex.length; i++) { scelte.push(ex[i]); combina(i + 1, scelte); scelte.pop(); }
    })(0, []);
    let migliore = Infinity, buone = [];
    for (const c of tutte) {
      if (!c.some(([t]) => t === 'v')) continue;
      const r = restano(c);
      if (r.length < 2) continue;
      const d = r.length - 2;
      if (d < migliore) { migliore = d; buone = [c]; } else if (d === migliore) buone.push(c);
    }
    if (buone.length) {
      const c = pesca(buone, rnd), v = mescola(c.filter(([t]) => t === 'v'), rnd), resto = mescola(c.filter((x) => !v.includes(x)), rnd);
      const ordine = [v[0]].concat(v.slice(1), resto);
      const ordineFinale = [ordine[0]].concat(mescola(ordine.slice(1), rnd));
      return {
        indizi: ordineFinale.map(([t, x], i) => ({ t, x, testo: testoIndizio(t, x, i === 0) })),
        finalisti: restano(c)
      };
    }
  }
  return { indizi: [], finalisti: pgs.slice() };
}

/* ---------- Stato della partita ---------- */
function nuovaPartita(giocatori, rnd, ora, prova) {
  const pgs = giocatori.map((g) => g.pg), giri = giriPer(pgs.length), { seq, sosia } = ordineBuste(pgs, giri, rnd);
  const s = {
    creata: ora, prova: !!prova, fase: 'attesa',
    g: giocatori.map((x) => ({ id: x.id, pg: x.pg, nome: x.nome })),
    punti: {}, reg: [], cassa: 0,
    giri, seq, sosia,
    aste: seq.map((pg) => ({ pg, st: 'attesa', prezzo: 0, off: null, apre: 0, scade: 0, n: 0, esito: null, tit: null, stato: null, vendita: null, riv: null })),
    vendite: [], smasch: {}, accuse: [],
    cur: -1, giro: 0, rivelate: 0,
    big: {}, letti: {},
    br: null, ass: null, versati: 0, msg: {},
    pro: null, voto: null, ver: null,
    fin: { passo: 0, svelati: 0 },
    pausa: null
  };
  s.g.forEach((x) => { s.punti[x.id] = PUNTI_INIZIO; });
  const vers = mescola(s.g.map((_, i) => i % BIGLIETTI.length), rnd);
  s.g.forEach((x, i) => { s.big[x.id] = vers[i]; });
  return s;
}

const giocatore = (s, id) => s.g.find((x) => x.id === id) || null;
const perPg = (s, pg) => s.g.find((x) => x.pg === pg) || null;
const inizioGiro = (s, r) => s.giri.slice(0, r).reduce((a, b) => a + b, 0);
const giroDi = (s, i) => { let t = 0; for (let r = 0; r < s.giri.length; r++) { t += s.giri[r]; if (i < t) return r; } return s.giri.length - 1; };

function muovi(s, id, d, cat, motivo, ora) {
  if (!(id in s.punti)) return 0;
  const vero = d < 0 ? -Math.min(-d, s.punti[id]) : d;
  s.punti[id] += vero;
  s.reg.push({ t: ora, id, d: vero, c: cat, m: motivo });
  return vero;
}

function chiudiAsta(s, a, ora) {
  a.st = 'chiusa'; a.scade = Math.min(a.scade, ora);
  if (a.off != null) {
    const pagato = -muovi(s, a.off, -a.prezzo, 'asta', 'Asta: busta ' + (s.seq.indexOf(a.pg) + 1) + ' comprata a ' + a.prezzo, ora);
    s.cassa += pagato;
    a.esito = { venduta: true, prezzo: a.prezzo, comp: a.off }; mossa(s, a.off);
    a.tit = a.off;
    a.stato = a.off === perPg(s, a.pg).id ? 'salva' : 'in_mano';
  } else {
    // Nessuno l'ha comprata: il Conte la legge subito a tutti, ed è uno smascheramento.
    a.esito = { venduta: false, prezzo: 0, comp: null };
    smaschera(s, a.pg, null, 'conte', ora);
  }
}

/* ---------- Smascherare: busta rivelata, busta invenduta o accusa giusta. Ogni segreto una volta sola. ---------- */
const smascherati = (s) => s.smasch || (s.smasch = {});
const accuse = (s) => s.accuse || (s.accuse = []);
function smaschera(s, pg, da, come, ora) {
  const S = smascherati(s);
  if (S[pg]) return S[pg];
  const vittima = perPg(s, pg).id;
  const motivo = come === 'accusa' ? 'Sei stato smascherato' : come === 'conte' ? 'Busta invenduta, letta dal Conte' : 'Il tuo segreto è stato rivelato';
  const pagato = -muovi(s, vittima, -PENALE, 'asta', motivo, ora);
  const premio = da != null ? Math.min(PREMIO, pagato) : 0;
  if (premio) muovi(s, da, premio, 'asta', come === 'accusa' ? 'Hai smascherato qualcuno' : 'Hai rivelato un segreto', ora);
  s.cassa += pagato - premio;
  S[pg] = { da, come, t: ora, pagato, premio };
  // La busta di quel segreto non vale più niente, ovunque sia.
  const a = s.aste.find((x) => x.pg === pg);
  if (a) {
    if (a.st === 'lettura' || a.st === 'aperta') { a.st = 'chiusa'; a.scade = Math.min(a.scade || ora, ora); a.off = null; a.esito = { venduta: false, prezzo: 0, comp: null, gia: true }; }
    a.stato = 'rivelata'; a.vendita = null; a.riv = { da, t: ora, pagato, premio, come };
  }
  // Le altre accuse su questo segreto non servono più: nessuna penale.
  accuse(s).forEach((x) => { if (x.esito == null && giocatore(s, x.a).pg === pg) { x.esito = 'superata'; x.te = ora; } });
  return S[pg];
}

/* ---------- Le buste dopo l'asta: tenerle, rivelarle, venderle ---------- */
const FASI_BUSTE = ['asta', 'biglietto', 'brindisi', 'nessuno', 'morte', 'processo', 'voto'];
const busteAttive = (s) => FASI_BUSTE.includes(s.fase);
function bustaN(s, n) { const i = Number(n) - 1; return Number.isInteger(i) && i >= 0 && i < s.aste.length ? s.aste[i] : null; }
function controllaBusta(s, id, n) {
  if (s.pausa) return [null, errore('pausa', 'Il gioco è in pausa.')];
  if (!busteAttive(s)) return [null, errore('fase', 'Le buste ormai sono chiuse: si va verso la sentenza.')];
  const a = bustaN(s, n);
  if (!a || a.tit !== id) return [null, errore('busta', 'Questa busta non è tua.')];
  if (a.stato !== 'in_mano') return [null, errore('busta', a.stato === 'salva' ? 'È il tuo segreto: nessun altro può rivelarlo dalla busta.' : 'Questo segreto è già stato svelato.')];
  return [a, null];
}
/* Chi apre una busta lo fa sapere al server: così chi compra vede se è ancora chiusa,
   e chi l'ha letta non può più accusare quella persona (o la rivela, o vende il suo silenzio). */
const lettaDa = (a) => a.letta || (a.letta = []);
const haLetto = (s, id, pg) => s.aste.some((a) => a.pg === pg && (a.letta || []).includes(id));
function apriBusta(s, id, n) {
  const a = bustaN(s, n);
  if (!a || a.tit !== id) return errore('busta', 'Questa busta non è tua.');
  if (a.stato !== 'in_mano') return errore('busta', a.stato === 'salva' ? 'È la tua busta: sai già cosa c’è dentro.' : 'Questo segreto è già stato svelato.');
  if (lettaDa(a).includes(id)) return { ok: true, nienteDaScrivere: true };
  a.letta.push(id);
  return { ok: true };
}
function rivelaBusta(s, id, n, ora) {
  const [a, e] = controllaBusta(s, id, n);
  if (e) return e;
  smaschera(s, a.pg, id, 'busta', ora); mossa(s, id);
  return { ok: true };
}
function vendiBusta(s, id, n, aId, prezzo, ora) {
  const [a, e] = controllaBusta(s, id, n);
  if (e) return e;
  const b = giocatore(s, aId);
  if (!b || aId === id) return errore('scelta', 'Scegli a chi venderla.');
  if (!Number.isInteger(prezzo) || prezzo < 0 || prezzo > PREZZO_MAX_VENDITA) return errore('prezzo', 'Prezzo non valido.');
  a.vendita = { a: aId, prezzo, t: ora };
  return { ok: true };
}
function ritiraVendita(s, id, n) {
  const [a, e] = controllaBusta(s, id, n);
  if (e) return e;
  a.vendita = null;
  return { ok: true };
}
function rispondiVendita(s, id, n, si, ora) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  const a = bustaN(s, n);
  if (!a || !a.vendita || a.vendita.a !== id || a.stato !== 'in_mano') return errore('vendita', 'Questa offerta non c’è più.');
  if (!busteAttive(s)) return errore('fase', 'Le buste ormai sono chiuse.');
  if (!si) { a.vendita = null; return { ok: true }; }
  const prezzo = a.vendita.prezzo, da = a.tit;
  if (s.punti[id] < prezzo) return errore('punti', 'Non hai abbastanza punti per comprarla.');
  if (prezzo) { muovi(s, id, -prezzo, 'asta', 'Busta comprata da un altro giocatore', ora); muovi(s, da, prezzo, 'asta', 'Busta venduta a un altro giocatore', ora); }
  s.vendite.push({ n: Number(n), da, a: id, prezzo, t: ora }); mossa(s, id); mossa(s, da);
  a.tit = id; a.vendita = null;
  a.stato = id === perPg(s, a.pg).id ? 'salva' : 'in_mano';
  return { ok: true };
}

/* ---------- La banca del Conte: dare, togliere o spostare punti a mano (accordi presi a voce a tavola) ----------
   da / a: id di un giocatore, oppure 0 per la cassa del Conte. Chi paga non scende mai sotto zero. */
const BANCA_MAX = 5000;
// Premi del Conte: i tre ospiti più astuti, scelti dalla regia subito prima della classifica.
const PREMI_ASTUZIA = [750, 500, 250];
/* La tassa del Conte: a fine giro paga chi nel giro è rimasto a guardare. Per non pagarla servono almeno 3 offerte
   all'asta nel giro (una sola da 10 non basta), oppure un'accusa, oppure una busta comprata, rivelata o venduta.
   Serve perché chi resta fermo non vinca conservando i punti di partenza. */
const TASSA_PIGRIZIA = 500, OFFERTE_PER_GIRO = 3;
const offerteNelGiro = (s, id) => (s.rilanci || {})[id] || 0;
const mossa = (s, id) => { (s.attivi || (s.attivi = {}))[id] = 1; };
const pigri = (s) => s.g.filter((x) => !(s.attivi || {})[x.id]);
function tassaFineGiro(s, ora) {
  const fatti = s.tassati || (s.tassati = []);
  if (s.cur < 0 || fatti.some((x) => x.giro === s.giro)) return;
  const chi = pigri(s).map((x) => { const pagato = -muovi(s, x.id, -TASSA_PIGRIZIA, 'asta', 'Tassa del Conte: in questo giro sei rimasto a guardare', ora); s.cassa += pagato; return x.id; });
  fatti.push({ giro: s.giro, chi, t: ora });
  s.attivi = {}; s.rilanci = {};
}
function banca(s, da, a, punti, nota, ora) {
  if (s.fase === 'finale') return errore('fase', 'Il gioco è finito: i punti non si toccano più.');
  da = Number(da) || 0; a = Number(a) || 0; punti = Number(punti);
  const gDa = da ? giocatore(s, da) : null, gA = a ? giocatore(s, a) : null;
  if ((da && !gDa) || (a && !gA) || da === a) return errore('scelta', 'Scegli da chi a chi.');
  if (!Number.isInteger(punti) || punti < 1 || punti > BANCA_MAX) return errore('punti', 'Scrivi un numero di punti tra 1 e ' + BANCA_MAX + '.');
  const n = String(nota == null ? '' : nota).replace(/\s+/g, ' ').trim().slice(0, 60), coda = n ? ': ' + n : '';
  let mossi = punti;
  if (gDa) {
    if (s.punti[da] <= 0) return errore('punti', gDa.nome + ' non ha più punti.');
    mossi = -muovi(s, da, -punti, 'asta', (gA ? 'Punti dati a ' + gA.nome : 'Punti tolti dal Conte') + coda, ora);
  } else s.cassa -= mossi;
  if (gA) muovi(s, a, mossi, 'asta', (gDa ? 'Punti ricevuti da ' + gDa.nome : 'Punti dati dal Conte') + coda, ora);
  else s.cassa += mossi;
  return { ok: true, mossi };
}

/* ---------- Le accuse: l'ospite scrive, il Conte giudica ---------- */
function accusa(s, id, aId, testo, ora) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  if (!busteAttive(s)) return errore('fase', s.cur < 0 ? 'Gli smascheramenti si aprono con la prima busta.' : 'Ormai è tardi per smascherare: si va verso la sentenza.');
  const b = giocatore(s, Number(aId));
  if (!b || b.id === id) return errore('scelta', 'Scegli chi vuoi smascherare.');
  const t = String(testo == null ? '' : testo).replace(/\s+/g, ' ').trim().slice(0, ACCUSA_MAX);
  if (t.length < 5) return errore('testo', 'Scrivi cosa nasconde.');
  if (smascherati(s)[b.pg]) return errore('gia', 'Il segreto di ' + b.nome + ' è già stato svelato.');
  if (haLetto(s, id, b.pg)) return errore('letta', 'Hai letto la sua busta: non puoi accusare ' + b.nome + '. Se la busta è ancora tua, puoi rivelarla.');
  if (accuse(s).some((x) => x.da === id && x.esito == null)) return errore('attesa', 'Hai già un’accusa in mano al Conte: aspetta il suo verdetto.');
  const L = accuse(s);
  L.push({ n: L.length + 1, da: id, a: b.id, testo: t, t: ora, esito: null, te: 0 }); mossa(s, id);
  return { ok: true };
}
function ritiraAccusa(s, id, ora) {
  const x = accuse(s).find((y) => y.da === id && y.esito == null);
  if (!x) return errore('accusa', 'Il Conte ha già deciso.');
  x.esito = 'ritirata'; x.te = ora;
  return { ok: true };
}
function giudica(s, n, giusta, ora) {
  if (s.fase === 'finale') return errore('fase', 'Il gioco è finito: le accuse non contano più.');
  const x = accuse(s).find((y) => y.n === Number(n));
  if (!x || x.esito != null) return errore('accusa', 'Questa accusa è già stata decisa.');
  const pg = giocatore(s, x.a).pg;
  if (smascherati(s)[pg]) { x.esito = 'superata'; x.te = ora; return { ok: true }; }
  if (giusta) { x.esito = 'giusta'; x.te = ora; smaschera(s, pg, x.da, 'accusa', ora); }
  else {
    x.esito = 'sbagliata'; x.te = ora;
    const pagato = -muovi(s, x.da, -ERRORE_ACCUSA, 'asta', 'Accusa sbagliata', ora);
    s.cassa += pagato; x.pagato = pagato;
  }
  return { ok: true };
}

/* ---------- I vizi: due a testa, le coppie con gli stessi vizi fanno restare due nomi ---------- */
const VIZI = { gioco: 'Gioco d’azzardo', droghe: 'Droghe', lussuria: 'Lussuria', truffa: 'Furto e truffa', ricatto: 'Tradimento e ricatto' };
const FRASI_VIZI = {
  gioco: ['L’assassino gioca d’azzardo.', 'L’assassino non gioca d’azzardo.'],
  droghe: ['L’assassino si droga.', 'L’assassino non tocca droghe.'],
  lussuria: ['L’assassino ha un segreto di letto.', 'L’assassino non ha segreti di letto.'],
  truffa: ['L’assassino ruba o truffa.', 'L’assassino non ruba e non truffa.'],
  ricatto: ['L’assassino ha tradito o ricattato qualcuno.', 'L’assassino non ha tradito né ricattato nessuno.']
};
const viziDi = (s, id) => PG[giocatore(s, id).pg].vizi || [];
const nomiVizi = (pg) => (PG[pg].vizi || []).map((v) => VIZI[v]);
/* Due indizi sui vizi, scelti perché tra i sospettati restino il meno possibile di nomi (almeno due),
   più un fatto di buste e asta che non risolve da solo. Il sito non cancella nessuno: ragionano gli ospiti. */
function indiziVizi(s, pool, killer, rnd) {
  const kv = viziDi(s, killer), cand = [];
  Object.keys(VIZI).forEach((v) => {
    const ha = kv.includes(v);
    cand.push({ testo: FRASI_VIZI[v][ha ? 0 : 1], ok: (id) => viziDi(s, id).includes(v) === ha });
  });
  let migliori = [], best = Infinity;
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
    const restano = pool.filter((id) => cand[i].ok(id) && cand[j].ok(id)).length;
    const voto = restano < 2 ? 100 + restano : restano;
    if (voto < best) { best = voto; migliori = []; }
    if (voto === best) migliori.push([cand[i], cand[j]]);
  }
  let coppia = migliori.length && best < 100 ? pesca(migliori, rnd) : [];
  if (!coppia.length) {
    // Nessuna coppia lascia due nomi: basta un indizio sui vizi, quello che ne lascia meno (almeno due).
    const singoli = cand.map((c) => ({ c, r: pool.filter((id) => c.ok(id)).length })).filter((x) => x.r >= 2);
    const min = Math.min.apply(null, singoli.map((x) => x.r));
    const scelti = singoli.filter((x) => x.r === min);
    coppia = scelti.length ? [pesca(scelti, rnd).c] : [];
  }
  const restano = pool.filter((id) => coppia.every((c) => c.ok(id)));
  const indizi = coppia.map((c) => ({ testo: c.testo, fuori: [] }));
  // Un fatto di buste o asta vero per tutti quelli che restano coi vizi: aiuta a scartare gli altri, non sceglie tra i due.
  const F = {}; pool.forEach((id) => { F[id] = fattiDi(s, id); });
  const extra = Object.keys(FRASI_FATTI).filter((c) => restano.every((id) => F[id][c] === F[killer][c]))
    .map((c) => ({ testo: FRASI_FATTI[c][F[killer][c] ? 0 : 1], utile: pool.some((id) => F[id][c] !== F[killer][c]) }));
  const utili = extra.filter((x) => x.utile), scelta = utili.length ? pesca(utili, rnd) : extra.length ? pesca(extra, rnd) : null;
  if (scelta) indizi.push({ testo: scelta.testo, fuori: [] });
  return { indizi: mescola(indizi, rnd), restano };
}

/* ---------- Gli indizi del processo: fatti della serata, su buste e asta ---------- */
function fattiDi(s, id) {
  const mia = s.aste.find((a) => perPg(s, a.pg).id === id);
  const comprate = s.aste.filter((a) => a.esito && a.esito.venduta && a.esito.comp === id);
  return {
    compra: comprate.length > 0,
    salva: !!mia && mia.tit === id,
    svelato: !!mia && !!smascherati(s)[mia.pg],
    rivelatore: s.aste.some((a) => a.stato === 'rivelata' && a.riv && a.riv.da === id),
    inMano: s.aste.some((a) => a.stato === 'in_mano' && a.tit === id),
    altri: !!(mia && mia.esito && mia.esito.venduta && mia.esito.comp !== id),
    venduto: (s.vendite || []).some((v) => v.da === id),
    spesa: comprate.reduce((t, a) => t + a.esito.prezzo, 0),
    punti: s.punti[id]
  };
}
const FRASI_FATTI = {
  compra: ['L’assassino si è aggiudicato almeno una busta all’asta.', 'L’assassino non si è aggiudicato nessuna busta all’asta.'],
  salva: ['L’assassino teneva in mano la propria busta.', 'L’assassino non teneva in mano la propria busta.'],
  svelato: ['Il segreto dell’assassino era già stato svelato a tutti.', 'Il segreto dell’assassino non era ancora stato svelato.'],
  rivelatore: ['L’assassino aveva smascherato qualcuno.', 'L’assassino non aveva smascherato nessuno.'],
  inMano: ['Al brindisi l’assassino teneva in mano il segreto di qualcun altro.', 'Al brindisi l’assassino non teneva in mano segreti altrui.'],
  altri: ['La busta dell’assassino era stata comprata all’asta da un altro.', 'Nessun altro aveva comprato all’asta la busta dell’assassino.'],
  venduto: ['L’assassino aveva venduto una busta a qualcuno.', 'L’assassino non aveva venduto nessuna busta.']
};
function sceltaIndiziBuste(s, pool, killer, rnd) {
  const F = {}; pool.forEach((id) => { F[id] = fattiDi(s, id); });
  const k = F[killer], cand = [];
  Object.keys(FRASI_FATTI).forEach((c) => {
    const fuori = pool.filter((id) => F[id][c] !== k[c]);
    if (fuori.length) cand.push({ testo: FRASI_FATTI[c][k[c] ? 0 : 1], fuori });
  });
  ['spesa', 'punti'].forEach((c) => {
    const valori = Array.from(new Set(pool.map((id) => F[id][c]))).sort((x, y) => x - y);
    for (let i = 1; i < valori.length; i++) {
      const x = valori[i], sopra = k[c] >= x;
      const fuori = pool.filter((id) => (F[id][c] >= x) !== sopra);
      const testo = c === 'spesa'
        ? (sopra ? 'All’asta l’assassino ha speso almeno ' + x + ' punti.' : 'All’asta l’assassino ha speso meno di ' + x + ' punti.')
        : (sopra ? 'Al brindisi l’assassino aveva almeno ' + x + ' punti.' : 'Al brindisi l’assassino aveva meno di ' + x + ' punti.');
      if (fuori.length) cand.push({ testo, fuori });
    }
  });
  if (pool.length <= 2 || !cand.length) return { indizi: [], finalisti: pool.slice() };
  // Combinazioni da 1 a 4 indizi: ognuno deve togliere qualcuno di nuovo, e restano almeno due nomi.
  let migliori = [], punteggio = -1;
  const prova = (scelti) => {
    const fuori = new Set(); scelti.forEach((c) => c.fuori.forEach((x) => fuori.add(x)));
    const restano = pool.filter((id) => !fuori.has(id));
    if (restano.length < 2) return;
    for (const c of scelti) { const altri = new Set(); scelti.forEach((d) => { if (d !== c) d.fuori.forEach((x) => altri.add(x)); }); if (c.fuori.every((x) => altri.has(x))) return; }
    const p = (restano.length === 2 ? 100 : 50 - restano.length) + (scelti.length === 3 ? 3 : scelti.length === 4 ? 2 : scelti.length === 2 ? 1 : 0);
    if (p > punteggio) { punteggio = p; migliori = []; }
    if (p === punteggio) migliori.push({ scelti, restano });
  };
  const n = cand.length;
  for (let a = 0; a < n; a++) { prova([cand[a]]);
    for (let b = a + 1; b < n; b++) { prova([cand[a], cand[b]]);
      for (let c = b + 1; c < n; c++) { prova([cand[a], cand[b], cand[c]]);
        for (let d = c + 1; d < n; d++) prova([cand[a], cand[b], cand[c], cand[d]]); } } }
  if (!migliori.length) return { indizi: [], finalisti: pool.slice() };
  const { scelti, restano } = pesca(migliori, rnd);
  // Ordine di lettura: ogni indizio toglie almeno una persona in più.
  const ordine = [], via = new Set(), resto = mescola(scelti, rnd);
  while (resto.length) {
    const i = resto.findIndex((c) => c.fuori.some((x) => !via.has(x)));
    const c = resto.splice(i < 0 ? 0 : i, 1)[0]; c.fuori.forEach((x) => via.add(x)); ordine.push(c);
  }
  return { indizi: ordine.map((c) => ({ testo: c.testo, fuori: c.fuori })), finalisti: restano };
}

function chiudiBrindisi(s, ora, rnd) {
  const b = s.br;
  b.chiuso = true; b.scade = Math.min(b.scade, ora);
  const versano = s.g.filter((x) => b.scelte[x.id] === 'verso').map((x) => x.id);
  s.versati = versano.length;
  if (!versano.length) { s.fase = 'nessuno'; return; }
  s.ass = pesca(versano, rnd);
  s.g.forEach((x) => { s.msg[x.id] = { tipo: x.id === s.ass ? 'assassino' : versano.includes(x.id) ? 'torbido' : 'brindato', aperto: 0 }; });
  // Sospettati: chi ha versato (al massimo 5, l'assassino sempre dentro), più innocenti fino ad arrivare a 3.
  const innocenti = mescola(s.g.map((x) => x.id).filter((id) => !versano.includes(id)), rnd);
  const pool = [s.ass].concat(mescola(versano.filter((id) => id !== s.ass), rnd).slice(0, 4));
  while (pool.length < 3 && innocenti.length) pool.push(innocenti.shift());
  const ordinePool = mescola(pool, rnd);
  const scelta = indiziVizi(s, ordinePool, s.ass, rnd);
  s.pro = { pool: ordinePool, indizi: scelta.indizi, mostrati: 0, finalisti: ordinePool.slice(), restano: scelta.restano, fino: 0 };
  s.fase = 'morte';
}

/* Fa avanzare il tempo: chiude l'asta o il brindisi scaduti. Ritorna true se ha cambiato qualcosa. */
function avanza(s, ora, rnd) {
  if (!s || s.pausa) return false;
  if (s.fase === 'asta' && s.cur >= 0) {
    const a = s.aste[s.cur];
    if (a.st === 'aperta' && ora >= a.scade) { chiudiAsta(s, a, ora); return true; }
  }
  if (s.fase === 'brindisi' && s.br && !s.br.chiuso && ora >= s.br.scade) { chiudiBrindisi(s, ora, rnd); return true; }
  return false;
}
function serveAvanzare(s, ora) {
  if (!s || s.pausa) return false;
  if (s.fase === 'asta' && s.cur >= 0 && s.aste[s.cur].st === 'aperta' && ora >= s.aste[s.cur].scade) return true;
  return s.fase === 'brindisi' && s.br && !s.br.chiuso && ora >= s.br.scade;
}

/* ---------- Azioni degli ospiti ---------- */
function offri(s, id, visto, ora, T, passo) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  if (s.fase !== 'asta' || s.cur < 0) return errore('fase', 'Adesso non c’è un’asta aperta.');
  const a = s.aste[s.cur];
  if (a.st !== 'aperta' || ora >= a.scade) return errore('chiusa', 'L’asta è chiusa.');
  if (a.off === id) return errore('tua', 'Sei già in testa.');
  if (visto !== a.prezzo) return errore('superato', 'Qualcuno ha offerto prima di te: il prezzo è salito.');
  // Rilancio a scelta: +10, +25 o +50. L'ultimo rilancio si ferma al tetto.
  const p = PASSI.includes(Number(passo)) ? Number(passo) : PASSO;
  if (a.prezzo >= TETTO) return errore('tetto', 'Il prezzo è già al massimo.');
  const nuovo = Math.min(a.prezzo + p, TETTO);
  if (s.punti[id] < nuovo) return errore('punti', 'Non hai abbastanza punti per offrire ' + nuovo + '.');
  a.prezzo = nuovo; a.off = id; a.n += 1;
  const R = s.rilanci || (s.rilanci = {}); R[id] = (R[id] || 0) + 1; if (R[id] >= OFFERTE_PER_GIRO) mossa(s, id);
  if (a.scade - ora < T.ultimi) a.scade = Math.max(a.scade, Math.min(ora + T.estendi, a.apre + T.astaMax));
  if (nuovo >= TETTO) chiudiAsta(s, a, ora);
  return { ok: true };
}

function sceltaBrindisi(s, id, scelta, ora) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  if (s.fase !== 'brindisi' || !s.br || s.br.chiuso || ora >= s.br.scade) return errore('fase', 'Il brindisi è chiuso.');
  if (scelta !== 'brindo' && scelta !== 'verso') return errore('scelta', 'Scelta non valida.');
  s.br.scelte[id] = scelta;
  return { ok: true };
}

function apriMessaggio(s, id, ora) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  const m = s.msg[id];
  if (!m) return errore('messaggio', 'Nessun messaggio per te.');
  if (!m.aperto) m.aperto = ora;
  return { ok: true };
}

function giurati(s) {
  // Votano tutti, sospettati compresi (senza i loro voti si rischia lo stallo).
  return s.g.map((x) => x.id);
}

function vota(s, id, per) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  if (s.fase !== 'voto' || !s.voto || s.voto.chiuso) return errore('fase', 'Il voto non è aperto.');
  if (!giurati(s).includes(id)) return errore('giurato', 'I sospettati non votano.');
  if (!s.voto.tra.includes(per)) return errore('scelta', 'Puoi votare solo uno dei sospettati.');
  if (per === id) return errore('scelta', 'Non puoi votare te stesso.');
  s.voto.voti[id] = per;
  return { ok: true };
}

function segnaLetto(s, id) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  if (s.fase !== 'biglietto') return errore('fase', 'Non c’è un biglietto da leggere.');
  s.letti[id] = true;
  return { ok: true };
}

/* ---------- Processo, verdetto, finale ---------- */
function ordineScrutinio(s, rnd) {
  const gruppi = s.voto.tra.map((f) => mescola(Object.keys(s.voto.voti).filter((v) => s.voto.voti[v] === f).map(Number), rnd)).filter((g) => g.length);
  const giri = mescola(gruppi, rnd), out = [];
  while (giri.some((g) => g.length)) giri.forEach((g) => { if (g.length) out.push(g.shift()); });
  return out;
}

function conteggio(s, fino) {
  const c = {};
  s.voto.tra.forEach((f) => { c[f] = 0; });
  s.voto.ordine.slice(0, fino).forEach((v) => { c[s.voto.voti[v]] += 1; });
  return c;
}

function verdetto(s, cond, ora, sorteggio) {
  const preso = cond === s.ass;
  s.ver = { cond, preso, sorteggio: !!sorteggio };
  if (preso) {
    muovi(s, s.ass, -DELITTO_PRESO, 'delitto', 'Assassino preso', ora);
    s.pro.finalisti.forEach((f) => { if (f !== s.ass) muovi(s, f, BONUS_INNOCENTE, 'processo', 'Sospettato innocente, assolto', ora); });
  } else muovi(s, s.ass, DELITTO_FRANCA, 'delitto', 'Assassino che l’ha fatta franca', ora);
  Object.keys(s.voto.voti).forEach((v) => { if (s.voto.voti[v] === s.ass) muovi(s, Number(v), BONUS_VOTO, 'processo', 'Voto all’assassino', ora); });
  s.fase = 'verdetto';
}

function premiConte(s, scelte, ora) {
  if (s.fase !== 'finale' || s.fin.passo !== 4 || s.fin.premi != null) return errore('passo', 'Il passo è già cambiato: guarda di nuovo lo schermo.');
  if (s.pausa) return errore('pausa', 'Prima togli la pausa.');
  const quanti = Math.min(PREMI_ASTUZIA.length, s.g.length);
  const ids = Array.isArray(scelte) ? scelte.map(Number) : [];
  if (ids.length !== quanti || ids.some((id) => !giocatore(s, id)) || new Set(ids).size !== ids.length) return errore('scelta', 'Scegli ' + quanti + ' ospiti diversi.');
  s.fin.premi = ids.map((id, i) => {
    muovi(s, id, PREMI_ASTUZIA[i], 'premio', 'Premio del Conte: ' + (i + 1) + '° tra i più astuti', ora);
    s.cassa -= PREMI_ASTUZIA[i];
    return { id, punti: PREMI_ASTUZIA[i] };
  });
  return { ok: true };
}

function classifica(s) {
  const righe = s.g.map((x) => {
    const somma = (c) => s.reg.filter((r) => r.id === x.id && r.c === c).reduce((a, r) => a + r.d, 0);
    return { id: x.id, pg: x.pg, nome: x.nome, asta: PUNTI_INIZIO + somma('asta'), delitto: somma('delitto'), processo: somma('processo'), premio: somma('premio'), totale: s.punti[x.id] };
  });
  righe.sort((a, b) => a.totale - b.totale || a.nome.localeCompare(b.nome, 'it'));
  const max = righe.length ? righe[righe.length - 1].totale : 0;
  righe.forEach((r) => { r.pos = 1 + righe.filter((q) => q.totale > r.totale).length; r.vince = r.totale === max; });
  return righe;
}

/* ---------- Il prossimo passo della regia, con la battuta del Conte ---------- */
function prossimo(s, ora) {
  const N = s.g.length, euro = N * EURO_A_TESTA;
  if (s.prova && s.fase === 'attesa') return { codice: 'regole', etichetta: 'Premio e tre regole', battuta: 'Prova con quattro ospiti fittizi. Verifica che abbiano aperto il gioco. Il montepremi è simulato.' };
  if (s.fase === 'attesa') return { codice: 'regole', etichetta: 'Premio e tre regole', battuta: 'Raccogli ' + EURO_A_TESTA + ' euro a testa. «Sul tavolo ci sono ' + euro + ' euro. A fine serata uno solo di voi li porta a casa.»' };
  if (s.prova && s.fase === 'regole') return { codice: 'busta', etichetta: 'Prima busta', battuta: '«Proviamo l’asta, le buste e le accuse. Chi compra una busta la apre sul telefono e decide: tenerla, rivelarla o venderla. Chi pensa di conoscere un segreto preme Smaschera e lo scrive: decido io. Poi il brindisi di prova.»' };
  if (s.fase === 'regole') return { codice: 'busta', etichetta: 'Prima busta', battuta: '«Primo: vince chi ha più punti, e vince tutto. Secondo: metto all’asta i vostri segreti, una busta alla volta. Chi la compra la apre sul telefono e decide: la tiene, la rivela a tutti quando vuole, oppure la rivende, chiusa o aperta. Chi la legge e poi la vende, vende anche il suo silenzio. E chi crede di conoscere il segreto di qualcuno può smascherarlo: preme Smaschera, scrive cosa nasconde, e giudico io. Chi viene smascherato perde 1500 punti, chi smaschera ne prende 500. Chi accusa a vuoto ne perde 100. Nessuno è al sicuro, nemmeno chi ricompra la propria busta. Trattate pure tra voi: se vi accordate su un prezzo, i punti li sposto io. E attenti: chi in un giro resta a guardare a fine giro mi paga ' + TASSA_PIGRIZIA + ' punti. Per salvarvi servono almeno tre offerte nel giro, oppure un’accusa, oppure una busta comprata o rivelata. Avete tutti due bigliettini anonimi: leggeteli. Terzo: dopo l’ultimo giro apro questa.» Mostra la Busta Nera. «Chi c’è dentro perde tutto. Per fermarmi avete un solo modo e un solo momento: l’ultimo brindisi.»' };
  if (s.fase === 'asta') {
    const a = s.aste[s.cur], fine = inizioGiro(s, s.giro) + s.giri[s.giro] - 1;
    if (a.st === 'lettura') return { codice: 'offerte', etichetta: 'Apri le offerte', battuta: '«Busta ' + (s.cur + 1) + '.» Leggi l’etichetta con calma: «' + PG[a.pg].etichetta + '» Pausa. «Offerte aperte.»' };
    if (a.st === 'aperta') return null;
    const esito = a.esito && a.esito.gia ? '«Busta ' + (s.cur + 1) + ': questo segreto ormai lo conoscete tutti. Niente asta.» '
      : a.esito && a.esito.venduta ? '«Venduta a ' + a.esito.prezzo + '.» ' : '«Nessuna offerta: la leggo io.» Leggi a voce alta: «' + PG[a.pg].testo + '» ';
    if (s.cur < fine) return { codice: 'busta', etichetta: 'Busta successiva', battuta: esito };
    const lista = pigri(s).map((x) => x.nome), tassa = (s.tassati || []).some((x) => x.giro === s.giro) ? '' : lista.length ? '«Chi in questo giro è rimasto a guardare paga ' + TASSA_PIGRIZIA + ' punti.» Pagano: ' + lista.join(', ') + '. ' : '«In questo giro vi siete mossi tutti: nessuna tassa.» ';
    if (s.giro === 0) return { codice: 'biglietto', etichetta: 'Manda il biglietto del Conte', battuta: esito + tassa + '«Ho lasciato un biglietto a ciascuno di voi. Leggetelo da soli.»' };
    if (s.giro < s.giri.length - 1) return { codice: 'busta', etichetta: 'Giro ' + (s.giro + 2) + ': prima busta', battuta: esito + tassa + '«Fine del giro. Chi ha una busta può tenerla, rivelarla o venderla. Trattate pure.» Quando vuoi, si riparte.' };
    return { codice: 'brindisi', etichetta: 'L’ultimo brindisi', battuta: esito + tassa + 'Lascia qualche minuto per trattare. Poi alza il calice: «Al mio ospedale, ai vostri peccati e alla busta che sto per aprire.» Aspetta le scelte, poi bevi.' };
  }
  if (s.fase === 'biglietto') return { codice: 'busta', etichetta: 'Giro 2: prima busta', battuta: '«Chi ha una busta può tenerla, rivelarla o venderla. Trattate pure.» Quando vuoi, si riparte.', avviso: Object.keys(s.letti).length < N ? (N - Object.keys(s.letti).length) + ' non hanno ancora letto il biglietto.' : null };
  if (s.fase === 'brindisi') return { codice: 'chiudi_brindisi', avviso: Object.keys(s.br.scelte).length < N ? 'Non tutti hanno scelto. Chi manca brinderà.' : null, etichetta: 'Chiudi il brindisi', battuta: 'Quando tutti hanno scelto, chiudi e bevi. Se c’è veleno: mano alla gola, crolli, cinque secondi di silenzio.' };
  if (s.fase === 'nessuno' && s.br.volte >= 2) return { codice: 'al_finale', etichetta: 'Vai al finale senza delitto', battuta: '«Due brindisi, e sono ancora qui. È il momento della verità.»' };
  if (s.fase === 'nessuno') return { codice: 'riapri', etichetta: 'Riapri il brindisi', battuta: s.prova ? '«Facciamo un secondo brindisi di prova?»' : '«Davvero nessuno? Sto per aprire la Busta Nera...»', altro: { codice: 'al_finale', etichetta: 'Nessuno ha versato: vai al finale' } };
  if (s.fase === 'morte') {
    const non = s.g.filter((x) => s.msg[x.id] && !s.msg[x.id].aperto).length;
    return { codice: 'processo', etichetta: 'Il ritorno del Conte Fantasma', battuta: '«Complimenti. Qualcuno aveva troppa paura della mia busta. Ecco i sospettati. Vi darò tre indizi: due sui vizi, uno sulle buste. Tocca a voi capire chi ha quei vizi. Poi discutete, poi si vota. Chi vota l’assassino guadagna 50 punti.»', avviso: non ? non + ' non hanno ancora aperto il messaggio dopo il brindisi.' : null };
  }
  if (s.fase === 'processo') {
    const m = s.pro.mostrati, tot = s.pro.indizi.length;
    if (m < tot) return { codice: 'indizio', etichetta: 'Indizio ' + (m + 1) + ' di ' + tot, battuta: (m === 0 ? '' : 'Lascia discutere un momento. ') + '«' + s.pro.indizi[m].testo + '»' };
    const nomi = s.pro.finalisti.map((f) => giocatore(s, f).nome), elenco = nomi.length > 1 ? nomi.slice(0, -1).join(', ') + ' e ' + nomi[nomi.length - 1] : nomi[0];
    if (!s.pro.fino) return { codice: 'discussione', etichetta: 'Fai partire la discussione', battuta: 'Sospettati: ' + elenco + '. A ciascuno: «Per quale motivo dovremmo credere che lei, fra tutti i presenti, desiderasse che io restassi vivo?» Sui telefoni parte il conto alla rovescia: difese, domande, accuse. Si possono ancora rivelare buste e smascherare.' };
    return { codice: 'voto', etichetta: 'Apri il voto', battuta: (ora < s.pro.fino ? 'Puoi chiudere prima la discussione. ' : '') + '«Tempo scaduto. Votate tutti, anche i sospettati: nessuno può votare sé stesso.»' };
  }
  if (s.fase === 'voto') return { codice: 'chiudi_voto', etichetta: 'Chiudi il voto', battuta: '«Votate tutti, anche i sospettati. Telefoni in mano.»', avviso: Object.keys(s.voto.voti).length < giurati(s).length ? (giurati(s).length - Object.keys(s.voto.voti).length) + ' ospiti non hanno ancora votato.' : null };
  if (s.fase === 'scrutinio') {
    const v = s.voto;
    if (v.scoperti < v.ordine.length) return { codice: 'scopri', etichetta: 'Scopri il voto ' + (v.scoperti + 1) + ' di ' + v.ordine.length, battuta: 'Leggi il nome di chi ha votato e per chi.' };
    if (v.pari && v.round === 1) return { codice: 'rivota', etichetta: 'Parità: si rivota', battuta: '«Parità. Si rivota, una volta sola.»' };
    return { codice: 'sentenza', etichetta: 'Leggi la sentenza', battuta: 'Annuncia chi è stato condannato.' };
  }
  if (s.fase === 'verdetto') return { codice: 'finale', etichetta: 'Finale: la confessione', battuta: s.ver.preso ? 'Fai leggere all’assassino la sua confessione (compare sul suo telefono e su tutti gli altri).' : '«Avete sbagliato.» Fai alzare il vero assassino e fagli leggere la sua confessione.' };
  if (s.fase === 'finale') {
    const p = s.fin.passo;
    if (s.prova && p >= 1 && p <= 3) {
      const scena = scenaFinale(s, p + 1);
      return { codice: 'finale', etichetta: scena.titolo, battuta: scena.testo };
    }
    if (p === 1) return { codice: 'finale', etichetta: 'Prima rivelazione', battuta: '«Prima di proseguire, vorrei che alzassero la mano le tre persone alle quali ho confidato di aver scommesso sulla loro vittoria.»' };
    if (p === 2) return { codice: 'finale', etichetta: 'Seconda rivelazione', battuta: '«Adesso tengano la mano alzata soltanto coloro ai quali ho confidato che la Busta Nera parlava di loro.»' };
    if (p === 3) return { codice: 'finale', etichetta: 'Apri la Busta Nera', battuta: 'Rompi il sigillo e mostra il cartoncino bianco: «Non avevo una sola prova in mano. Ma sapevo che nessuno di voi dormiva la notte. ' + fraseBusta(s.versati) + '»' };
    if (p === 4 && s.fin.premi == null) {
      const quanti = Math.min(PREMI_ASTUZIA.length, N);
      return { codice: 'premi', etichetta: 'Assegna i premi del Conte', premi: PREMI_ASTUZIA.slice(0, quanti),
        battuta: '«Prima dei conti, voglio premiare i ' + (quanti === 3 ? 'tre' : quanti) + ' ospiti più astuti della serata.» Scegli chi li merita: i punti entrano subito in classifica.',
        altro: { codice: 'salta_premi', etichetta: 'Nessun premio, vai alla classifica' } };
    }
    if (p === 4) return { codice: 'finale', etichetta: 'La classifica', battuta: (s.fin.premi.length ? 'Leggi i premi a voce alta, dal terzo al primo. Poi: ' : '') + '«E adesso, i conti.» La classifica esce dall’ultimo al primo.' };
    if (p === 5 && s.fin.svelati < N) {
      const c = classifica(s), i = s.fin.svelati, r = c[i];
      const pari = c.filter(x => x.pos === r.pos).length > 1;
      const etichetta = r.vince && !pari ? 'Svela il vincitore' :
        'Svela il ' + r.pos + '° posto' + (pari ? ' a pari merito' : '') + ' (' + (i + 1) + '/' + N + ')';
      return { codice: 'svela', etichetta, battuta: r.vince && !pari ? '«E stasera vince...»' : 'Leggi nome e punti.' };
    }
    return null;
  }
  return null;
}

/* Esegue il passo della regia. "atteso" evita i doppi tocchi: se il passo è già cambiato, non fa niente. */
function passoRegia(s, codice, atteso, ora, T, rnd) {
  const p = prossimo(s, ora);
  const ammessi = p ? [p.codice].concat(p.altro ? [p.altro.codice] : []) : [];
  if (!ammessi.includes(codice) || (atteso && p && atteso !== p.etichetta && !(p.altro && atteso === p.altro.etichetta))) return errore('passo', 'Il passo è già cambiato: guarda di nuovo lo schermo.');
  if (s.pausa) return errore('pausa', 'Prima togli la pausa.');
  switch (codice) {
    case 'regole': s.fase = 'regole'; break;
    case 'busta': {
      if (s.cur >= 0 && s.cur + 1 < s.aste.length && giroDi(s, s.cur + 1) !== s.giro) tassaFineGiro(s, ora);
      s.fase = 'asta'; s.cur += 1; s.giro = giroDi(s, s.cur);
      const a = s.aste[s.cur];
      // Segreto già smascherato prima della sua asta: la busta non si vende, si passa oltre.
      if (smascherati(s)[a.pg]) { a.st = 'chiusa'; a.apre = ora; a.scade = ora; a.esito = { venduta: false, prezzo: 0, comp: null, gia: true }; }
      else a.st = 'lettura';
      break;
    }
    case 'offerte': { const a = s.aste[s.cur]; a.st = 'aperta'; a.apre = ora; a.scade = ora + T.asta; break; }
    case 'biglietto': tassaFineGiro(s, ora); s.fase = 'biglietto'; break;
    case 'brindisi': case 'riapri': {
      if (codice === 'brindisi') tassaFineGiro(s, ora);
      s.fase = 'brindisi';
      s.br = { apre: ora, scade: ora + (codice === 'riapri' ? T.riapri : T.brindisi), scelte: {}, chiuso: false, volte: s.br ? s.br.volte + 1 : 1 };
      break;
    }
    case 'chiudi_brindisi': chiudiBrindisi(s, ora, rnd); break;
    case 'al_finale': s.fase = 'finale'; s.fin = { passo: 1, svelati: 0 }; break;
    case 'processo': s.fase = 'processo'; break;
    case 'indizio': s.pro.mostrati += 1; break;
    case 'discussione': s.pro.fino = ora + T.discussione; break;
    case 'voto': s.fase = 'voto'; s.voto = { round: 1, tra: s.pro.finalisti.slice(), voti: {}, chiuso: false, ordine: [], scoperti: 0, pari: false }; break;
    case 'chiudi_voto': s.voto.chiuso = true; s.voto.ordine = ordineScrutinio(s, rnd); s.voto.scoperti = 0; s.fase = 'scrutinio'; if (!s.voto.ordine.length) calcolaEsito(s, ora, rnd); break;
    case 'scopri': s.voto.scoperti += 1; if (s.voto.scoperti >= s.voto.ordine.length) calcolaEsito(s, ora, rnd); break;
    case 'rivota': { const pari = s.voto.pariTra; s.fase = 'voto'; s.voto = { round: 2, tra: pari, voti: {}, chiuso: false, ordine: [], scoperti: 0, pari: false }; break; }
    case 'sentenza': verdetto(s, s.voto.condannato, ora, s.voto.sorteggio); break;
    case 'finale': s.fase = 'finale'; s.fin.passo += 1; if (s.fin.passo > 4) s.fin.passo = 5; break;
    case 'svela': s.fin.svelati += 1; break;
    case 'premi': return errore('scelta', 'Scegli gli ospiti da premiare.');
    case 'salta_premi': s.fin.premi = []; break;
    default: return errore('passo', 'Passo sconosciuto.');
  }
  return { ok: true };
}

function calcolaEsito(s, ora, rnd) {
  const c = conteggio(s, s.voto.ordine.length), max = Math.max.apply(null, Object.values(c)), primi = s.voto.tra.filter((f) => c[f] === max);
  if (primi.length === 1) { s.voto.condannato = primi[0]; s.voto.sorteggio = false; return; }
  if (s.voto.round === 1) { s.voto.pari = true; s.voto.pariTra = primi; return; }
  s.voto.condannato = pesca(primi, rnd); s.voto.sorteggio = true;
}

function pausa(s, ora, on, T) {
  if (on) { if (!s.pausa) s.pausa = { da: ora }; return { ok: true }; }
  if (!s.pausa) return { ok: true };
  const d = ora - s.pausa.da, lim = (T || tempiDi({})).messaggio;
  if (s.fase === 'asta' && s.cur >= 0 && s.aste[s.cur].st === 'aperta') { s.aste[s.cur].scade += d; s.aste[s.cur].apre += d; }
  if (s.fase === 'brindisi' && s.br && !s.br.chiuso) s.br.scade += d;
  if (s.pro && s.pro.fino && s.pro.fino > s.pausa.da) s.pro.fino += d;
  Object.values(s.msg || {}).forEach((m) => { if (m && m.aperto && s.pausa.da < m.aperto + lim) m.aperto += d; });
  s.pausa = null;
  return { ok: true };
}

function chiudiOra(s, ora, T) {
  if (s.pausa) return errore('pausa', 'Il gioco è in pausa.');
  if (s.fase !== 'asta' || s.cur < 0 || s.aste[s.cur].st !== 'aperta') return errore('fase', 'Non c’è un’asta aperta.');
  const a = s.aste[s.cur];
  a.scade = Math.min(a.scade, ora + T.chiudiOra);
  return { ok: true };
}

/* ---------- Cosa vede ogni ospite: solo il pubblico e il suo ---------- */
function tratti(pg) { const p = PG[pg]; return { veleno: VELENO_NOME[p.v], zona: ZONE[p.z], fascia: FASCE[p.e], eta: p.eta }; }

function fraseBusta(n) {
  if (!n) return 'Nessuno di voi ha avuto il coraggio.';
  return (n === 1 ? 'Una sola persona ha versato' : 'In ' + n + ' avete versato') + ' il veleno. Per un foglio bianco.';
}

// Il colpo di scena non è nel codice pubblico. Il collaudo ha un epilogo distinto.
function scenaFinale(s, passo) {
  if (s.prova) {
    if (passo === 2) return { titolo: 'Prima domanda di prova', testo: 'Alzi la mano chi ha fatto almeno un’offerta.' };
    if (passo === 3) return { titolo: 'Seconda domanda di prova', testo: 'Tenga la mano alzata chi si è aggiudicato una busta.' };
    if (passo === 4) return { titolo: 'Il brindisi di prova', testo: 'Voti per il veleno nella prova: ' + s.versati + ' su ' + s.g.length + '. Ora scopriamo il punteggio.' };
  }
  if (passo === 2) return { titolo: 'Una domanda del Conte', testo: '«Alzi la mano chi ha ricevuto il mio biglietto in cui scommettevo sulla sua vittoria.»' };
  if (passo === 3) return { titolo: 'Un’altra domanda', testo: '«Tenga la mano alzata chi sa che la Busta Nera parla di lui.»' };
  if (passo === 4) return { titolo: 'Era vuota', testo: fraseBusta(s.versati) };
  return {};
}

function vistaOspite(s, id, ora, T) {
  const me = giocatore(s, id), N = s.g.length;
  const v = { partita: s.creata, fase: s.fase, pausa: !!s.pausa, prova: s.prova, montepremi: N * EURO_A_TESTA, giocatori: s.g.map((x) => ({ id: x.id, pg: x.pg, nome: x.nome, personaggio: PG[x.pg].nome, svelato: !!smascherati(s)[x.pg] })) };
  if (!me) { v.spettatore = true; return v; }
  const p = PG[me.pg];
  // Il bonus di voto tradirebbe la soluzione già al momento della sentenza.
  const differiti = s.ver && s.fin.passo < 5
    ? s.reg.filter(r => r.id === id && r.c !== 'asta').reduce((n, r) => n + r.d, 0) : 0;
  v.io = { pg: me.pg, nome: me.nome, personaggio: p.nome, ruolo: p.ruolo, segreto: p.segreto, vizi: nomiVizi(me.pg), punti: s.punti[id] - differiti,
    lettere: lettereDi(me.pg, s.g.map((x) => x.pg)), smascherato: !!smascherati(s)[me.pg] };
  // Classifica muta: solo la fascia (primi 3, 5, 7, tutti), mai i nomi. Sparisce dalla sentenza in poi.
  if (!s.ver && s.fase !== 'finale' && s.fase !== 'attesa') {
    const pos = 1 + s.g.filter((x) => s.punti[x.id] > s.punti[id]).length;
    const fasce = [3, 5, 7].filter((k) => k < N).concat([N]);
    v.io.fascia = { top: fasce.find((k) => pos <= k), su: N };
  }
  if (s.fase === 'asta' && !(s.tassati || []).some((x) => x.giro === s.giro)) v.io.pigrizia = { fatto: !!(s.attivi || {})[id], tassa: TASSA_PIGRIZIA, offerte: offerteNelGiro(s, id), servono: OFFERTE_PER_GIRO };
  v.io.movimenti = s.reg.filter((r) => r.id === id && r.c === 'asta').slice(-12).reverse().map((r) => ({ d: r.d, m: r.m }));
  v.busteTot = s.aste.length; v.giri = s.giri;
  if (s.fase === 'asta' && s.cur >= 0) {
    const a = s.aste[s.cur];
    v.asta = { durata: T.asta, n: s.cur + 1, giro: s.giro + 1, etichetta: PG[a.pg].etichetta, st: a.st, prezzo: a.prezzo, scade: a.st === 'aperta' ? a.scade : null, offerte: a.n,
      avviso: a.pg === me.pg || s.sosia[a.pg] === me.pg, inTesta: a.off === id, passo: PASSO, passi: PASSI, tetto: TETTO, esito: a.st === 'chiusa' ? { venduta: a.esito.venduta, gia: !!a.esito.gia, prezzo: a.esito.prezzo, testo: a.esito.venduta ? null : PG[a.pg].testo } : null,
      haComprato: a.st === 'chiusa' && a.esito.comp === id };
  }
  if (s.fase === 'biglietto') v.biglietto = { testo: s.prova ? 'Prova riservata. Legga questa nota in silenzio e poi la riponga. «' + p.reato + '»' : BIGLIETTI[s.big[id]](p.reato), letto: !!s.letti[id] };
  // Le buste già passate: titolo, stato e prezzo, che tutti hanno già visto. Di chi parla solo se il segreto è pubblico.
  // Chi ha comprato e chi ha ripreso la propria busta restano nascosti: per tutti è solo "venduta".
  if (s.cur >= 0 && s.fase !== 'finale') {
    v.serata = s.aste.slice(0, s.cur + 1).map((a, i) => Object.assign({ n: i + 1, etichetta: PG[a.pg].etichetta },
      smascherati(s)[a.pg] ? { stato: 'svelata', pg: a.pg } : a.st === 'chiusa' ? { stato: 'venduta', prezzo: a.esito.prezzo } : { stato: a.st === 'aperta' ? 'asta' : 'lettura' }));
  }
  if (s.cur >= 0 && s.fase !== 'finale') {
    const nome = (x) => giocatore(s, x).nome;
    v.buste = {
      attive: busteAttive(s) && !s.pausa,
      mie: s.aste.map((a, i) => ({ a, n: i + 1 })).filter((x) => x.a.tit === id && (x.a.stato === 'in_mano' || x.a.stato === 'salva')).map(({ a, n }) => {
        const p2 = perPg(s, a.pg);
        const aperta = a.stato === 'in_mano' && (a.letta || []).includes(id);
        return Object.assign({ n, etichetta: PG[a.pg].etichetta, stato: a.stato, aperta },
          aperta ? { chi: { pg: a.pg, nome: p2.nome, personaggio: PG[a.pg].nome }, testo: PG[a.pg].testo, vizi: nomiVizi(a.pg) } : a.stato === 'salva' ? { testo: PG[a.pg].testo, vizi: nomiVizi(a.pg) } : {}, {
          vendita: a.vendita ? { a: nome(a.vendita.a), aId: a.vendita.a, prezzo: a.vendita.prezzo } : null });
      }),
      offerte: s.aste.map((a, i) => ({ a, n: i + 1 })).filter((x) => x.a.vendita && x.a.vendita.a === id && x.a.stato === 'in_mano').map(({ a, n }) => ({ n, etichetta: PG[a.pg].etichetta, da: nome(a.tit), prezzo: a.vendita.prezzo, aperta: (a.letta || []).includes(a.tit) })),
      rivelate: Object.entries(smascherati(s)).sort((x, y) => y[1].t - x[1].t).map(([pg, r]) => {
        const p2 = perPg(s, pg);
        return { pg, nome: p2.nome, personaggio: PG[pg].nome, testo: PG[pg].testo, vizi: nomiVizi(pg), come: r.come,
          da: r.da != null ? nome(r.da) : 'il Conte (busta invenduta)', mia: p2.id === id, perdita: p2.id === id ? r.pagato : null, premio: r.da === id ? r.premio : null };
      }),
      giocatori: s.g.filter((x) => x.id !== id).map((x) => ({ id: x.id, nome: x.nome }))
    };
    const S = smascherati(s), L = accuse(s), mia = L.find((x) => x.da === id && x.esito == null);
    v.smaschera = {
      attive: busteAttive(s) && !s.pausa, penale: PENALE, premio: PREMIO, errore: ERRORE_ACCUSA, max: ACCUSA_MAX,
      mia: mia ? { id: mia.a, a: nome(mia.a), testo: mia.testo } : null,
      esiti: L.filter((x) => x.da === id && x.esito && x.esito !== 'ritirata').slice(-3).reverse().map((x) => ({ n: x.n, id: x.a, a: nome(x.a), esito: x.esito, testo: x.testo })),
      bersagli: s.g.filter((x) => x.id !== id && !S[x.pg]).map((x) => ({ id: x.id, nome: x.nome, personaggio: PG[x.pg].nome, letta: haLetto(s, id, x.pg) }))
    };
  }
  if (s.fase === 'brindisi') v.brindisi = { scade: s.br.scade, scelta: s.br.scelte[id] || null, volte: s.br.volte };
  if (s.fase === 'morte' || s.fase === 'processo' || s.fase === 'voto' || s.fase === 'scrutinio' || s.fase === 'verdetto') {
    const m = s.msg[id], ref = s.pausa ? s.pausa.da : ora;
    if (m && !m.aperto) v.messaggio = { daAprire: true };
    else if (m && ref < m.aperto + T.messaggio) v.messaggio = { testo: MESSAGGI[m.tipo], fino: s.pausa ? ora + (m.aperto + T.messaggio - s.pausa.da) : m.aperto + T.messaggio };
  }
  if (s.pro && ['processo', 'voto', 'scrutinio', 'verdetto'].includes(s.fase)) {
    const mostrati = s.pro.indizi.slice(0, s.pro.mostrati);
    const fuori = (x) => mostrati.some((c) => c.fuori.includes(x));
    v.processo = {
      indizi: mostrati.map((c) => c.testo), totIndizi: s.pro.indizi.length, vizi: Object.values(VIZI),
      ritratti: s.pro.pool.map((x) => { const g = giocatore(s, x); return { pg: g.pg, nome: g.nome, personaggio: PG[g.pg].nome, fuori: fuori(x) }; }),
      finalisti: s.pro.mostrati >= s.pro.indizi.length ? s.pro.finalisti.map((f) => giocatore(s, f).pg) : null,
      fino: s.fase === 'processo' && s.pro.fino ? (s.pausa ? ora + (s.pro.fino - s.pausa.da) : s.pro.fino) : null
    };
  }
  if (s.fase === 'voto') v.voto = { giurato: giurati(s).includes(id), tra: s.voto.tra.map((f) => giocatore(s, f).pg), mio: s.voto.voti[id] ? giocatore(s, s.voto.voti[id]).pg : null, round: s.voto.round, arrivati: Object.keys(s.voto.voti).length, giurati: giurati(s).length };
  if (s.fase === 'scrutinio' || s.fase === 'verdetto') {
    const vv = s.voto;
    v.scrutinio = {
      tra: vv.tra.map((f) => giocatore(s, f).pg), round: vv.round, totale: vv.ordine.length,
      voti: vv.ordine.slice(0, vv.scoperti).map((x) => ({ da: giocatore(s, x).nome, per: giocatore(s, vv.voti[x]).pg })),
      conteggio: Object.fromEntries(Object.entries(conteggio(s, vv.scoperti)).map(([f, n]) => [giocatore(s, Number(f)).pg, n])),
      pari: !!vv.pari && vv.scoperti >= vv.ordine.length
    };
  }
  if (s.fase === 'verdetto' || s.fase === 'finale') {
    if (s.ver) v.verdetto = { condannato: giocatore(s, s.ver.cond).pg, sorteggio: s.ver.sorteggio };
  }
  if (s.fase === 'finale') {
    const f = { passo: s.fin.passo, delitto: !!s.ass, ...scenaFinale(s, s.fin.passo) };
    if (s.fin.passo >= 4) f.versati = s.versati;
    if (s.fin.passo === 4 && s.fin.premi && s.fin.premi.length) f.premi = s.fin.premi.map((x) => { const g = giocatore(s, x.id); return { nome: g.nome, pg: g.pg, personaggio: PG[g.pg].nome, punti: x.punti }; });
    if (s.ass) { const k = giocatore(s, s.ass); f.assassino = { pg: k.pg, nome: k.nome, personaggio: PG[k.pg].nome, epilogo: PG[k.pg].epilogo, preso: !!(s.ver && s.ver.preso) }; }
    if (s.fin.passo >= 5) {
      const c = classifica(s);
      f.classifica = c.slice(0, s.fin.svelati).map((r) => ({ pg: r.pg, nome: r.nome, asta: r.asta, delitto: r.delitto, processo: r.processo, premio: r.premio, totale: r.totale, pos: r.pos, vince: r.vince }));
      f.mancano = c.length - s.fin.svelati;
      f.fine = s.fin.svelati >= c.length;
      if (f.fine) {
        const w = c.filter(r => r.vince), totaleCent = N * EURO_A_TESTA * 100;
        f.vincitori = w.map(r => r.nome);
        f.premio = Math.floor(totaleCent / w.length) / 100;
        f.restoCentesimi = totaleCent % w.length;
      }
    }
    v.finale = f;
  }
  return v;
}

/* ---------- Cosa vede la regia: tutto, con i segreti in un cassetto a parte ---------- */
function vistaConte(s, ora, T, visti) {
  const N = s.g.length, P = prossimo(s, ora);
  const v = { partita: s.creata, fase: s.fase, pausa: !!s.pausa, prova: s.prova, montepremi: N * EURO_A_TESTA, prossimo: P, ora };
  v.giocatori = s.g.map((x) => ({ id: x.id, pg: x.pg, nome: x.nome, personaggio: PG[x.pg].nome, punti: s.punti[x.id], connesso: !!(visti && visti[x.id] && ora - visti[x.id] < CONNESSO_MS) }));
  v.connessi = v.giocatori.filter((x) => x.connesso).length;
  if (s.fase === 'asta' && s.cur >= 0) {
    const a = s.aste[s.cur], off = a.off != null ? giocatore(s, a.off) : null;
    v.asta = { durata: T.asta, n: s.cur + 1, tot: s.aste.length, giro: s.giro + 1, etichetta: PG[a.pg].etichetta, st: a.st, prezzo: a.prezzo, scade: a.scade, offerte: a.n,
      segreti: { proprietario: perPg(s, a.pg).nome, sosia: s.sosia[a.pg] ? perPg(s, s.sosia[a.pg]).nome : '(nessuno)', inTesta: off ? off.nome : null, inTestaId: a.off },
      passo: PASSO, tetto: TETTO,
      esito: a.st === 'chiusa' ? { venduta: a.esito.venduta, gia: !!a.esito.gia, prezzo: a.esito.prezzo, compratore: a.esito.comp != null ? giocatore(s, a.esito.comp).nome : null, testo: a.esito.venduta ? null : PG[a.pg].testo } : null };
  }
  if (s.fase === 'biglietto') v.biglietti = { letti: Object.keys(s.letti).length, tot: N, mancano: s.g.filter((x) => !s.letti[x.id]).map((x) => x.nome) };
  if (s.cur >= 0) v.buste = s.aste.slice(0, s.cur + 1).map((a, i) => ({ n: i + 1, etichetta: PG[a.pg].etichetta, proprietario: perPg(s, a.pg).nome, stato: a.stato || (a.st === 'chiusa' ? '' : 'all’asta'),
    titolare: a.tit != null ? giocatore(s, a.tit).nome : null, titolareId: a.tit, prezzo: a.esito ? a.esito.prezzo : 0,
    vendita: a.vendita ? { a: giocatore(s, a.vendita.a).nome, prezzo: a.vendita.prezzo } : null,
    rivelataDa: a.stato === 'rivelata' ? (a.riv.da != null ? giocatore(s, a.riv.da).nome : 'il Conte') : null,
    letta: (a.letta || []).map((x) => giocatore(s, x).nome) }));
  v.busteAttive = busteAttive(s);
  {
    const L = accuse(s), nome = (x) => giocatore(s, x).nome;
    v.accuse = L.filter((x) => x.esito == null).map((x) => {
      const b = giocatore(s, x.a);
      return { n: x.n, da: nome(x.da), a: b.nome, pg: b.pg, personaggio: PG[b.pg].nome, testo: x.testo, t: x.t, segreto: PG[b.pg].segreto, chiavi: CHIAVI[b.pg] || [], gia: !!smascherati(s)[b.pg] };
    });
    v.accuseFatte = L.filter((x) => x.esito && x.esito !== 'ritirata').slice(-12).reverse().map((x) => ({ n: x.n, da: nome(x.da), a: nome(x.a), esito: x.esito, testo: x.testo }));
    v.regoleAccuse = { penale: PENALE, premio: PREMIO, errore: ERRORE_ACCUSA };
  }
  if (s.br) v.brindisi = { aperto: s.fase === 'brindisi' && !s.br.chiuso, scade: s.br.scade, scelte: Object.keys(s.br.scelte).length, tot: N, volte: s.br.volte,
    segreti: { versano: s.g.filter((x) => s.br.scelte[x.id] === 'verso').map((x) => x.nome), mancano: s.g.filter((x) => !s.br.scelte[x.id]).map((x) => x.nome) } };
  if (s.ass) v.assassino = { nome: giocatore(s, s.ass).nome, personaggio: PG[giocatore(s, s.ass).pg].nome, versati: s.versati };
  if (Object.keys(s.msg).length) v.messaggi = { aperti: s.g.filter((x) => s.msg[x.id] && s.msg[x.id].aperto).length, tot: N, mancano: s.g.filter((x) => s.msg[x.id] && !s.msg[x.id].aperto).map((x) => x.nome), mancanoId: s.g.filter((x) => s.msg[x.id] && !s.msg[x.id].aperto).map((x) => x.id) };
  if (s.pro) v.processo = { indizi: s.pro.indizi.map((c) => c.testo), mostrati: s.pro.mostrati, finalisti: s.pro.finalisti.map((f) => giocatore(s, f).nome), sospettati: s.pro.pool.map((f) => giocatore(s, f).nome), restano: (s.pro.restano || []).map((f) => giocatore(s, f).nome),
    fino: s.pro.fino ? (s.pausa ? ora + (s.pro.fino - s.pausa.da) : s.pro.fino) : null };
  if (s.voto) {
    const vv = s.voto;
    v.voto = { round: vv.round, aperto: s.fase === 'voto', voti: Object.keys(vv.voti).length, giurati: giurati(s).length, scoperti: vv.scoperti, totale: vv.ordine.length,
      tra: vv.tra.map((f) => giocatore(s, f).nome), traId: vv.tra.slice(),
      rivelati: vv.ordine.slice(0, vv.scoperti).map((x) => ({ da: giocatore(s, x).nome, per: giocatore(s, vv.voti[x]).nome })),
      prossimo: vv.scoperti < vv.ordine.length ? { da: giocatore(s, vv.ordine[vv.scoperti]).nome, per: giocatore(s, vv.voti[vv.ordine[vv.scoperti]]).nome } : null,
      mancano: s.fase === 'voto' ? giurati(s).filter((g) => !vv.voti[g]).map((g) => giocatore(s, g).nome) : [],
      condannato: vv.condannato != null ? giocatore(s, vv.condannato).nome : null, sorteggio: !!vv.sorteggio, pari: !!vv.pari };
  }
  if (s.ver) v.verdetto = { condannato: giocatore(s, s.ver.cond).nome, preso: s.ver.preso, sorteggio: s.ver.sorteggio };
  if (s.fase === 'finale') {
    v.finale = { passo: s.fin.passo, svelati: s.fin.svelati, classifica: classifica(s),
      premiDaDare: s.fin.passo === 4 && s.fin.premi == null,
      premi: (s.fin.premi || []).map((x) => ({ nome: giocatore(s, x.id).nome, pg: giocatore(s, x.id).pg, punti: x.punti })) };
    v.chiuse = s.aste.filter((a) => a.stato !== 'rivelata').map((a) => ({ proprietario: perPg(s, a.pg).nome, testo: PG[a.pg].testo }));
    if (s.ass) v.epilogo = PG[giocatore(s, s.ass).pg].epilogo;
  }
  return v;
}

function esportaCsv(s, ora = Date.now()) {
  const q = (x) => '"' + (/^\s*[=+@-]/.test(String(x)) ? "'" : '') + String(x).replace(/"/g, '""') + '"';
  const righe = [['Nome', 'Personaggio', 'Asta', 'Delitto', 'Processo', 'Premi', 'Totale'].join(';')];
  classifica(s).slice().reverse().forEach((r) => righe.push([q(r.nome), q(PG[r.pg].nome), r.asta, r.delitto, r.processo, r.premio, r.totale].join(';')));
  righe.push('', ['Ora', 'Nome', 'Punti', 'Tipo', 'Motivo'].join(';'));
  s.reg.forEach((r) => righe.push([new Date(r.t).toISOString(), q(giocatore(s, r.id).nome), r.d, r.c, q(r.m)].join(';')));
  // L'ordine estratto dal sito può differire dalla numerazione del kit cartaceo.
  righe.push('', ['Salvataggio riservato', 'Fase', 'Giro', 'In pausa'].join(';'),
    [new Date(ora).toISOString(), s.fase, s.giro + 1, s.pausa ? 'Sì' : 'No'].join(';'), '',
    ['Busta', 'Giro', 'Proprietario', 'Etichetta', 'Asta', 'Acquirente', 'Prezzo', 'Stato', 'In mano a', 'Rivelata da'].join(';'));
  s.aste.forEach((a, i) => righe.push([i + 1, giroDi(s, i) + 1, q(perPg(s, a.pg).nome), q(PG[a.pg].etichetta), a.st,
    a.esito && a.esito.comp != null ? q(giocatore(s, a.esito.comp).nome) : '', a.esito ? a.esito.prezzo : '', a.stato || '',
    a.tit != null ? q(giocatore(s, a.tit).nome) : '', a.stato === 'rivelata' ? (a.riv.da != null ? q(giocatore(s, a.riv.da).nome) : 'Conte') : ''].join(';')));
  righe.push('', ['Accusa', 'Ora', 'Chi accusa', 'Chi', 'Testo', 'Esito'].join(';'));
  accuse(s).forEach((x) => righe.push([x.n, new Date(x.t).toISOString(), q(giocatore(s, x.da).nome), q(giocatore(s, x.a).nome), q(x.testo), x.esito || 'in attesa'].join(';')));
  return righe.join('\r\n');
}

/* ---------- Database ----------
   Due "mondi" nello stesso database, che non si toccano mai:
   - vero: gli ospiti delle prenotazioni e la partita del 18 dicembre;
   - prova: ospiti finti con personaggi inventati, in tabelle loro (prova_*), per provare con pochi telefoni. */
const MONDO_VERO = { partita: 'vera', ospiti: 'ospiti', sessioni: 'sessioni', visti: 'visti', prova: false };
const MONDO_PROVA = { partita: 'prova', ospiti: 'prova_ospiti', sessioni: 'prova_sessioni', visti: 'prova_visti', prova: true };
const SCHEMA_GIOCO = [
  'CREATE TABLE IF NOT EXISTS partita (id TEXT PRIMARY KEY, versione INTEGER NOT NULL, dati TEXT NOT NULL, aggiornata INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS conte_sessioni (token_hash TEXT PRIMARY KEY, creato INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS visti (ospite INTEGER PRIMARY KEY, t INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS prova_ospiti (id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, cognome TEXT NOT NULL, chiave TEXT NOT NULL UNIQUE, pin_hash TEXT NOT NULL, pin_sale TEXT NOT NULL, personaggio TEXT UNIQUE, errori INTEGER NOT NULL DEFAULT 0, blocco INTEGER NOT NULL DEFAULT 0, creato INTEGER NOT NULL, scelto INTEGER)',
  'CREATE TABLE IF NOT EXISTS prova_sessioni (token_hash TEXT PRIMARY KEY, ospite INTEGER NOT NULL, creato INTEGER NOT NULL)',
  'CREATE TABLE IF NOT EXISTS prova_visti (ospite INTEGER PRIMARY KEY, t INTEGER NOT NULL)'
];
const CONTE_DURATA = 36 * 3600 * 1000;

async function caricaPartita(db, M) {
  const r = await db.prepare('SELECT versione, dati FROM partita WHERE id = ?1').bind(M.partita).first();
  return r ? { s: JSON.parse(r.dati), v: r.versione } : null;
}
async function giocoAttivo(db, M) { return !!(await db.prepare('SELECT 1 AS x FROM partita WHERE id = ?1').bind((M || MONDO_VERO).partita).first()); }

/* Legge, applica fn, scrive solo se la versione non è cambiata nel frattempo; altrimenti riprova. */
async function cambiaPartita(db, M, fn) {
  for (let i = 0; i < 12; i++) {
    const cur = await caricaPartita(db, M);
    if (!cur) return { esito: errore('gioco', 'Il gioco non è ancora iniziato.'), cur: null };
    const esito = fn(cur.s);
    if (!esito || esito.errore || esito.nienteDaScrivere) return { esito: esito || { ok: true }, cur };
    const r = await db.prepare("UPDATE partita SET dati = ?1, versione = versione + 1, aggiornata = ?2 WHERE id = ?3 AND versione = ?4 AND json_extract(dati, '$.creata') = ?5").bind(JSON.stringify(cur.s), Date.now(), M.partita, cur.v, cur.s.creata).run();
    if (r && r.meta && r.meta.changes === 1) return { esito, cur: { s: cur.s, v: cur.v + 1 } };
    await new Promise((ok) => setTimeout(ok, 15 + Math.floor(casoCrypto() * 40)));
  }
  return { esito: errore('occupato', 'Troppi tocchi insieme: riprova.'), cur: await caricaPartita(db, M) };
}

/* Se un'asta o il brindisi sono scaduti, li chiude prima di rispondere. */
async function partitaAggiornata(db, M) {
  let cur = await caricaPartita(db, M);
  if (cur && serveAvanzare(cur.s, Date.now())) {
    const r = await cambiaPartita(db, M, (s) => (avanza(s, Date.now(), casoCrypto) ? { ok: true } : { nienteDaScrivere: true }));
    cur = r.cur;
  }
  return cur;
}

async function vistiDa(db, M) {
  const r = await db.prepare('SELECT ospite, t FROM ' + M.visti).all(), m = {};
  (r.results || []).forEach((x) => { m[x.ospite] = x.t; });
  return m;
}

async function chiNelMondo(request, db, M) {
  if (!M.prova) return chi(request, db);
  const m = /^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  const h = await sha('prova:' + m[1]);
  const o = await db.prepare('SELECT o.* FROM prova_sessioni s JOIN prova_ospiti o ON o.id = s.ospite WHERE s.token_hash = ?1').bind(h).first();
  return o ? Object.assign(o, { sessione: h }) : null;
}

/* Ingresso degli ospiti finti (nome, cognome e PIN), solo nel mondo di prova. */
async function entraProva(request, env) {
  const db = env.DB, b = await corpo(request);
  if (!b) return no(400, 'richiesta', 'Richiesta non valida.');
  const pin = String(b.pin == null ? '' : b.pin);
  const sbagliato = () => no(401, 'credenziali', b.personaggio ? 'Il PIN non è giusto.' : 'Nome o PIN non corrispondono.');
  const o = await cercaOspite(db, MONDO_PROVA, b);
  if (!o) return sbagliato();
  const ora = Date.now();
  if (o.blocco > ora) return no(429, 'blocco', 'Troppi tentativi. Riprova tra qualche minuto.');
  if (!/^\d{4}$/.test(pin) || !uguali(await hashPin(pin, o.pin_sale), o.pin_hash)) {
    const e = o.errori + 1, pieno = e >= MAX_ERRORI;
    await db.prepare('UPDATE prova_ospiti SET errori = ?1, blocco = ?2 WHERE id = ?3').bind(pieno ? 0 : e, pieno ? ora + BLOCCO_MS : 0, o.id).run();
    return sbagliato();
  }
  if (o.errori || o.blocco) await db.prepare('UPDATE prova_ospiti SET errori = 0, blocco = 0 WHERE id = ?1').bind(o.id).run();
  const t = casuale(24);
  await db.prepare('INSERT INTO prova_sessioni (token_hash, ospite, creato) VALUES (?1, ?2, ?3)').bind(await sha('prova:' + t), o.id, ora).run();
  await db.prepare('DELETE FROM prova_sessioni WHERE ospite = ?1 AND token_hash NOT IN (SELECT token_hash FROM prova_sessioni WHERE ospite = ?1 ORDER BY creato DESC LIMIT ' + MAX_SESSIONI + ')').bind(o.id).run();
  return json({ token: t });
}

async function esciProva(request, env) {
  const io = await chiNelMondo(request, env.DB, MONDO_PROVA);
  if (io) await env.DB.prepare('DELETE FROM prova_sessioni WHERE token_hash = ?1').bind(io.sessione).run();
  return json({ ok: true });
}

// La versione può ricominciare da 1 dopo una nuova partita. Una vecchia
// risposta o un tocco in ritardo non devono valere per il turno successivo.
function stessaVista(cur, url) {
  const q = url.searchParams;
  return String(cur.v) === q.get('v') && (!q.has('partita') || q.get('partita') === String(cur.s.creata));
}
function controlloTurno(s, b) {
  if ((b.partita != null && b.partita !== s.creata) ||
      (b.busta != null && b.busta !== s.cur + 1) ||
      (b.round != null && b.round !== s.voto?.round) ||
      (b.volte != null && b.volte !== s.br?.volte)) {
    return errore('turno', 'Il gioco è andato avanti. Controlla la schermata aggiornata.');
  }
  return null;
}

/* ---------- Rotte degli ospiti ---------- */
async function apiGioco(request, env, url, M) {
  const db = env.DB, T = tempiDi(env), p = url.pathname.replace('/api/prova/', '/api/'), ora = () => Date.now();
  if (p === '/api/gioco/attivo') return json({ attivo: await giocoAttivo(db, M) });
  const io = await chiNelMondo(request, db, M);
  if (!io) return no(401, 'accesso', 'Entra con il tuo nome e il tuo PIN.');
  if (p === '/api/gioco' && request.method === 'GET') {
    if (url.searchParams.get('visto') === '1') await db.prepare('INSERT INTO ' + M.visti + ' (ospite, t) VALUES (?1, ?2) ON CONFLICT(ospite) DO UPDATE SET t = excluded.t').bind(io.id, ora()).run();
    const cur = await partitaAggiornata(db, M);
    if (!cur) return json({ gioco: false, prova: M.prova, ora: ora() });
    if (stessaVista(cur, url)) return json({ gioco: true, uguale: true, v: cur.v, ora: ora() });
    return json(Object.assign({ gioco: true, v: cur.v, ora: ora() }, vistaOspite(cur.s, io.id, ora(), T)));
  }
  if (request.method !== 'POST') return no(405, 'metodo', 'Metodo non valido.');
  const b = (await corpo(request)) || {};
  const azioni = {
    '/api/gioco/offri': (s) => offri(s, io.id, b.visto, ora(), T, b.passo),
    '/api/gioco/brindisi': (s) => sceltaBrindisi(s, io.id, String(b.scelta || ''), ora()),
    '/api/gioco/messaggio': (s) => apriMessaggio(s, io.id, ora()),
    '/api/gioco/voto': (s) => { const f = s.g.find((x) => x.pg === b.per); return f ? vota(s, io.id, f.id) : errore('scelta', 'Scelta non valida.'); },
    '/api/gioco/letto': (s) => segnaLetto(s, io.id),
    '/api/gioco/smaschera': (s) => (b.ritira ? ritiraAccusa(s, io.id, ora()) : accusa(s, io.id, b.a, b.testo, ora())),
    '/api/gioco/busta': (s) => {
      const c = String(b.cosa || '');
      if (c === 'apri') return apriBusta(s, io.id, b.nb);
      if (c === 'rivela') return rivelaBusta(s, io.id, b.nb, ora());
      if (c === 'vendi') return vendiBusta(s, io.id, b.nb, Number(b.a), Number(b.prezzo), ora());
      if (c === 'ritira') return ritiraVendita(s, io.id, b.nb);
      if (c === 'accetta' || c === 'rifiuta') return rispondiVendita(s, io.id, b.nb, c === 'accetta', ora());
      return errore('azione', 'Azione sconosciuta.');
    }
  };
  if (!azioni[p]) return no(404, 'rotta', 'Indirizzo sconosciuto.');
  await partitaAggiornata(db, M);
  const r = await cambiaPartita(db, M, (s) => {
    if (!giocatore(s, io.id)) return errore('giocatore', 'Non sei tra i giocatori di questa partita.');
    return controlloTurno(s, b) || azioni[p](s);
  });
  let cur = r.cur;
  if (r.esito && r.esito.errore && cur && serveAvanzare(cur.s, ora())) cur = await partitaAggiornata(db, M);
  const base = cur ? Object.assign({ gioco: true, v: cur.v, ora: ora() }, vistaOspite(cur.s, io.id, ora(), T)) : { gioco: false, ora: ora() };
  if (r.esito && r.esito.errore) return json(Object.assign(base, { errore: r.esito.errore, messaggio: r.esito.messaggio }), 409);
  return json(base);
}

/* ---------- Rotte della regia del gioco ---------- */
// Autorizzazioni distinte anche se la regia usa la stessa password.
const hashConte = (M, token) => sha('conte:' + M.partita + ':' + token);
async function conteChi(request, db, M) {
  const m = /^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('authorization') || '');
  if (!m) return false;
  const r = await db.prepare('SELECT creato FROM conte_sessioni WHERE token_hash = ?1').bind(await hashConte(M, m[1])).first();
  return !!(r && Date.now() - r.creato < CONTE_DURATA);
}

async function apiConte(request, env, url, M) {
  const db = env.DB, T = tempiDi(env), ora = () => Date.now(), p = url.pathname.replace('/api/prova/', '/api/');
  if (request.method === 'POST' && p === '/api/conte/entra') {
    const b = (await corpo(request)) || {}, segreto = String((M.prova && env.REGIA_PROVA) || env.REGIA || '');
    if (segreto.length < REGIA_MIN) return no(503, 'regia_assente', 'La password della regia non è ancora impostata su Cloudflare.');
    if (!uguali(await sha('regia:' + String(b.chiave == null ? '' : b.chiave)), await sha('regia:' + segreto))) {
      await new Promise((r) => setTimeout(r, REGIA_ATTESA_MS));
      return no(401, 'password', 'Password sbagliata.');
    }
    const t = casuale(24);
    await db.prepare('INSERT INTO conte_sessioni (token_hash, creato) VALUES (?1, ?2)').bind(await hashConte(M, t), ora()).run();
    await db.prepare('DELETE FROM conte_sessioni WHERE creato < ?1').bind(ora() - CONTE_DURATA).run();
    return json({ token: t });
  }
  if (!(await conteChi(request, db, M))) return no(401, 'accesso', 'Entra con la password della regia.');
  const vista = async (cur, extra) => {
    if (!cur) {
      const os = ((await db.prepare('SELECT id, nome, cognome, personaggio FROM ' + M.ospiti + ' ORDER BY creato, id').all()).results || []);
      return json(Object.assign({ gioco: false, prova: M.prova, ora: ora(), ospiti: os.map((o) => ({ id: o.id, pg: o.personaggio || null, nome: nomeMostrato(o.nome, o.cognome), personaggio: o.personaggio && PG[o.personaggio] ? PG[o.personaggio].nome : null })) }, extra || {}));
    }
    return json(Object.assign({ gioco: true, v: cur.v }, vistaConte(cur.s, ora(), T, await vistiDa(db, M)), extra || {}));
  };
  if (request.method === 'GET') {
    const cur = await partitaAggiornata(db, M);
    if (cur && stessaVista(cur, url) && url.searchParams.get('pieno') !== '1') {
      const visti = await vistiDa(db, M), t = ora();
      const connessiId = cur.s.g.filter(g => visti[g.id] && t - visti[g.id] < CONNESSO_MS).map(g => g.id);
      return json({ gioco: true, uguale: true, v: cur.v, ora: t, connessi: connessiId.length, connessiId });
    }
    return vista(cur);
  }
  if (request.method !== 'POST') return no(405, 'metodo', 'Metodo non valido.');
  const b = (await corpo(request)) || {}, a = String(b.azione || '');

  if (a === 'apri_gioco') {
    if (await giocoAttivo(db, M)) return vista(await caricaPartita(db, M), { errore: 'gioco', messaggio: 'Il gioco è già aperto.' });
    const os = ((await db.prepare('SELECT id, nome, cognome, personaggio FROM ' + M.ospiti + ' WHERE personaggio IS NOT NULL ORDER BY creato, id').all()).results || []).filter((o) => PG[o.personaggio] && (M.prova ? PROVA_PG.includes(o.personaggio) : !PROVA_PG.includes(o.personaggio)));
    if (os.length < 2) return vista(null, { errore: 'pochi', messaggio: 'Servono almeno due ospiti con un personaggio.' });
    const s = nuovaPartita(os.map((o) => ({ id: o.id, pg: o.personaggio, nome: nomeMostrato(o.nome, o.cognome) })), casoCrypto, ora(), M.prova);
    try {
      await db.prepare('INSERT INTO partita (id, versione, dati, aggiornata) VALUES (?1, 1, ?2, ?3)').bind(M.partita, JSON.stringify(s), ora()).run();
    } catch (e) { if (!doppio(e)) throw e; }
    if (!M.prova) await scrivi(db, 'aperte', '0');
    return vista(await caricaPartita(db, M));
  }
  if (a === 'chiudi_gioco') {
    if (b.conferma !== 'CHIUDI') return vista(await caricaPartita(db, M), { errore: 'conferma', messaggio: 'Per chiudere il gioco scrivi CHIUDI.' });
    const esito = await db.batch([
      db.prepare("DELETE FROM partita WHERE id = ?1 AND (?2 IS NULL OR json_extract(dati, '$.creata') = ?2)").bind(M.partita, b.partita ?? null),
      db.prepare('DELETE FROM ' + M.visti + ' WHERE NOT EXISTS (SELECT 1 FROM partita WHERE id = ?1)').bind(M.partita)
    ]);
    if (!esito[0].meta.changes) return vista(await caricaPartita(db, M), errore('turno', 'Questa partita è già terminata.'));
    return vista(null);
  }
  if (a === 'prova_ospiti') {
    if (!M.prova) return no(403, 'prova', 'Gli ospiti finti esistono solo nella partita di prova.');
    if (await giocoAttivo(db, M)) return vista(await caricaPartita(db, M), { errore: 'gioco', messaggio: 'Prima chiudi la partita di prova.' });
    const nomi = [['Ospite', 'Uno'], ['Ospite', 'Due'], ['Ospite', 'Tre'], ['Ospite', 'Quattro']], creati = [];
    await db.batch([db.prepare('DELETE FROM prova_sessioni'), db.prepare('DELETE FROM prova_visti'), db.prepare('DELETE FROM prova_ospiti')]);
    for (let i = 0; i < PROVA_PG.length; i++) {
      const [nome, cognome] = nomi[i], pin = pinCasuale(), sale = casuale(8), pg = PROVA_PG[i];
      await db.prepare('INSERT INTO prova_ospiti (nome, cognome, chiave, pin_hash, pin_sale, personaggio, creato, scelto) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)').bind(nome, cognome, chiaveDi(nome, cognome), await hashPin(pin, sale), sale, pg, ora() + i).run();
      creati.push({ nome: nome + ' ' + cognome, pin, personaggio: PG[pg].nome });
    }
    return vista(null, { creati });
  }
  if (a === 'pin') {
    const o = Number.isInteger(b.id) ? await db.prepare('SELECT * FROM ' + M.ospiti + ' WHERE id = ?1').bind(b.id).first() : null;
    if (!o) return no(404, 'ospite', 'Ospite non trovato.');
    const pin = pinCasuale(), sale = casuale(8);
    await db.batch([
      db.prepare('UPDATE ' + M.ospiti + ' SET pin_hash = ?1, pin_sale = ?2, errori = 0, blocco = 0 WHERE id = ?3').bind(await hashPin(pin, sale), sale, o.id),
      db.prepare('DELETE FROM ' + M.sessioni + ' WHERE ospite = ?1').bind(o.id)
    ]);
    return vista(await caricaPartita(db, M), { pin, per: nomeMostrato(o.nome, o.cognome) });
  }
  if (a === 'esci') {
    const m = /^Bearer ([a-f0-9]{48})$/.exec(request.headers.get('authorization') || '');
    if (m) await db.prepare('DELETE FROM conte_sessioni WHERE token_hash = ?1').bind(await hashConte(M, m[1])).run();
    return json({ ok: true });
  }
  if (a === 'esporta') {
    const cur = await partitaAggiornata(db, M);
    if (!cur) return no(404, 'gioco', 'Nessuna partita.');
    return json({ csv: esportaCsv(cur.s), json: JSON.stringify(cur.s) });
  }
  await partitaAggiornata(db, M);
  const r = await cambiaPartita(db, M, (s) => {
    const t = ora(), vecchio = controlloTurno(s, b);
    if (vecchio) return vecchio;
    if (a === 'passo') return passoRegia(s, String(b.codice || ''), b.atteso ? String(b.atteso) : null, t, T, casoCrypto);
    if (a === 'chiudi_ora') return chiudiOra(s, t, T);
    if (a === 'giudica') return giudica(s, b.n, b.giusta === true, t);
    if (a === 'banca') return banca(s, b.da, b.a, b.punti, b.nota, t);
    if (a === 'premi') return premiConte(s, b.scelte, t);
    if (a === 'pausa') return pausa(s, t, true, T);
    if (a === 'riprendi') return pausa(s, t, false, T);
    if (a === 'nome') {
      const g = giocatore(s, b.id), n = pulisci(b.nome);
      if (!g || !n) return errore('nome', 'Nome non valido.');
      if (s.g.some(x => x.id !== g.id && x.nome.toLowerCase() === n.toLowerCase())) return errore('nome', 'Questo nome è già in uso. Aggiungi il cognome.');
      g.nome = n;
      return { ok: true };
    }
    if (a === 'riabilita_messaggio') {
      if (s.pausa) return errore('pausa', 'Prima togli la pausa.');
      const m = giocatore(s, b.id) && s.msg[b.id];
      if (!m || !['morte', 'processo'].includes(s.fase)) return errore('fase', 'Il messaggio non è disponibile.');
      if (!m.aperto || t < m.aperto + T.messaggio) return errore('lettura', 'Il messaggio è ancora disponibile sul suo telefono.');
      m.aperto = 0;
      return { ok: true };
    }
    if (a === 'per_conto') {
      const g = giocatore(s, b.id);
      if (!g) return errore('giocatore', 'Giocatore non trovato.');
      if (b.cosa === 'offri') return offri(s, g.id, b.visto, t, T, b.passo);
      if (b.cosa === 'brindo' || b.cosa === 'verso') return sceltaBrindisi(s, g.id, b.cosa, t);
      if (b.cosa === 'vota') { const f = s.g.find((x) => x.pg === b.per); return f ? vota(s, g.id, f.id) : errore('scelta', 'Scelta non valida.'); }
      if (b.cosa === 'letto') return segnaLetto(s, g.id);
      if (b.cosa === 'rivela') return rivelaBusta(s, g.id, b.nb, t);
      if (b.cosa === 'accusa') return accusa(s, g.id, b.a, b.testo, t);
      return errore('azione', 'Azione sconosciuta.');
    }
    return errore('azione', 'Azione sconosciuta.');
  });
  return vista(r.cur, r.esito && r.esito.errore ? { errore: r.esito.errore, messaggio: r.esito.messaggio } : {});
}

/* ---------- L'evento per il calendario, da serata.json ---------- */
function oraItaliana(data, ora) { // "2026-12-18" + "19:30" in Italia -> istante UTC
  const t = Date.parse(data + 'T' + ora + ':00Z'), p = {};
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Rome', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(t)).forEach((x) => { p[x.type] = x.value; });
  return t - (Date.parse(p.year + '-' + p.month + '-' + p.day + 'T' + p.hour + ':' + p.minute + ':00Z') - t);
}
async function calendario(url, env) {
  const c = await env.ASSETS.fetch(new Request(new URL('/serata.json', url))).then((r) => r.json());
  if (!/^\d{4}-\d\d-\d\d$/.test(c.data || '')) return no(404, 'data', 'La data non è ancora decisa.');
  const da = oraItaliana(c.data, /^\d\d:\d\d$/.test(c.ora || '') ? c.ora : '20:00');
  const utc = (t) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, ''), riga = (s) => String(s || '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
  const t = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//La Busta Nera//IT', 'METHOD:PUBLISH', 'BEGIN:VEVENT', 'UID:busta-nera-' + c.data + '@' + url.hostname, 'DTSTAMP:' + utc(Date.now()),
    'DTSTART:' + utc(da), 'DTEND:' + utc(da + 5 * 3600 * 1000), 'SUMMARY:La Busta Nera', 'LOCATION:' + riga([c.luogo, c.indirizzo].filter(Boolean).join(', ')),
    'DESCRIPTION:' + riga('Il Gran Ballo d’Inverno del Conte Ottavio Ardenghi. Porta il telefono carico e ' + EURO_A_TESTA + ' euro. ' + url.origin), 'URL:' + url.origin, 'END:VEVENT', 'END:VCALENDAR'];
  return new Response(t.join('\r\n') + '\r\n', { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="busta-nera.ics"', 'cache-control': 'no-store' } });
}

/* ---------- Ingresso ---------- */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      if (!env.DB) return no(503, 'database', 'Le prenotazioni non sono ancora attive.');
      await prepara(env.DB);
      const p = url.pathname, m = request.method;
      if (p === '/api/gioco' || p.startsWith('/api/gioco/')) return await apiGioco(request, env, url, MONDO_VERO);
      if (p === '/api/conte' || p.startsWith('/api/conte/')) return await apiConte(request, env, url, MONDO_VERO);
      if (p === '/api/ingresso' && m === 'GET') return await ingresso(env.DB, MONDO_VERO);
      if (p === '/api/prova/ingresso' && m === 'GET') return await ingresso(env.DB, MONDO_PROVA);
      if (p === '/api/calendario.ics' && m === 'GET') return await calendario(url, env);
      if (p === '/api/prova/entra') return m === 'POST' ? await entraProva(request, env) : no(405, 'metodo', 'Metodo non valido.');
      if (p === '/api/prova/esci') return m === 'POST' ? await esciProva(request, env) : no(405, 'metodo', 'Metodo non valido.');
      if (p === '/api/prova/gioco' || p.startsWith('/api/prova/gioco/')) return await apiGioco(request, env, url, MONDO_PROVA);
      if (p === '/api/prova/conte' || p.startsWith('/api/prova/conte/')) return await apiConte(request, env, url, MONDO_PROVA);
      if (p.startsWith('/api/prova/')) return no(404, 'rotta', 'Indirizzo sconosciuto.');
      if ((p === '/api/prenota' || p === '/api/scegli' || p === '/api/annulla') && await giocoAttivo(env.DB)) return no(409, 'gioco', 'Il gioco è iniziato: prenotazioni e personaggi non si cambiano più.');
      if (p === '/api/stato' && m === 'GET') return await stato(request, env);
      if (p === '/api/foto' && m === 'GET') {
        if (!(await chi(request, env.DB))) return no(401, 'accesso', 'Entra con il tuo PIN.');
        return await leggiFoto(url, env);
      }
      const rotte = { '/api/prenota': 1, '/api/entra': 1, '/api/regia': 1, '/api/scegli': 2, '/api/foto': 2, '/api/annulla': 2, '/api/esci': 2 };
      if (!rotte[p]) return no(404, 'rotta', 'Indirizzo sconosciuto.');
      if (m !== 'POST') return no(405, 'metodo', 'Metodo non valido.');
      if (p === '/api/prenota') return await prenota(request, env);
      if (p === '/api/entra') return await entra(request, env);
      if (p === '/api/regia') return await regia(request, env);
      const io = await chi(request, env.DB);
      if (!io) return no(401, 'accesso', 'Entra con il tuo PIN.');
      if (p === '/api/scegli') return await scegli(request, env, io);
      if (p === '/api/foto') return await mettiFoto(request, env, io);
      if (p === '/api/annulla') return await annulla(env, io);
      return await esci(env, io);
    } catch (e) {
      console.error((e && e.stack) || e);
      return no(500, 'server', 'Qualcosa non ha funzionato. Riprova tra poco.');
    }
  }
};
