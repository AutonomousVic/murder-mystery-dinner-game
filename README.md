# La Busta Nera · a murder mystery dinner party game

*The Black Envelope.* A murder mystery dinner party game that runs on the guests' phones. Set at Villa Ardenghi on 18 December 1926, it was played for real on 18 December 2026 by eleven friends around a pizza oven in Tuscany: about three hours, one pot, winner takes all.

**Showcase page:** https://autonomousvic.github.io/murder-mystery-dinner-game/

Guests bid at auction for envelopes that hold each other's secrets, unmask one another, and at the last toast someone poisons the Count. His ghost then gives three clues and the table votes on the killer. One host plays the Count and runs everything from a console on his own phone.

> This public copy has **no real secrets and no guest data**. The twelve characters keep their public profiles and portraits, but every secret, clue, crime and confession is a `[da scrivere]` placeholder for you to fill in. The built-in test game (four invented characters) is complete and playable as is.

The game's interface is in Italian.

## What's inside

| Path | What it is |
|---|---|
| `site/` | The whole website, ready for Cloudflare Pages |
| `site/_worker.js` | Game engine and API (Cloudflare Pages advanced mode, about 1,950 lines) |
| `site/serata.json` | Date, time, place and invitation texts, in one file |
| `site/index.html` | Takes each guest where they need to be: invitation, own seat, login (tap your portrait, type your PIN) or game |
| `site/invito/` | Invitation and RSVP: pick a character, choose a PIN |
| `site/regia/` | Host console for bookings (password protected) |
| `site/gioco/`, `site/conte/` | The evening: guest phone and the Count's console |
| `site/prova/`, `site/conte-prova/` | Test game with four invented characters, separate from the real one |
| `site/stile.css`, `site/js/` | One stylesheet and the page scripts (`comune.js` is shared, `personaggi.js` holds the public side of the characters) |
| `site/img/`, `site/fonts/` | Character portraits, decorations, fonts |
| `prove/` | Automatic tests: `motore.py` plays full games through the API and checks that no phone receives other people's secrets or points, `telefoni.py` plays one in the browser with five phones |
| `docs/` | The showcase page (GitHub Pages) |

## Run your own evening

You need a free Cloudflare account. No build step.

1. **Write your scenario** (see below).
2. **Create a D1 database** in Cloudflare (Storage & Databases > D1). Tables are created automatically on first use.
3. **Create a Pages project** by uploading the `site/` folder (Workers & Pages > Create > Pages > Upload assets).
4. In the Pages project settings:
   - Bindings: add the D1 database with the variable name `DB`.
   - Variables and secrets: add a secret `REGIA` (at least 8 characters). It is the host password for `/regia` and `/conte`.
   - Optional: `REGIA_PROVA` for a separate test-game password; `TEMPI=medio` or `TEMPI=veloce` for shorter timers while testing.
5. Upload `site/` again so the settings take effect.
6. Send guests the link to `/invito/`. On the night, guests open `/` and tap their portrait, the host opens `/conte`.

To try it locally: `npx wrangler pages dev site --d1 DB=local-db --binding REGIA=choose-a-password --binding TEMPI=medio`, then open `/conte-prova/` and four phones (or browser windows) on `/prova/`. The automatic tests start from the same command: see the first lines of each file in `prove/`.

## Write your own scenario

Everything secret lives in `site/_worker.js`:

| Object | What to write |
|---|---|
| `PG` | For each character: `etichetta` (the envelope title read at auction), `testo` (the envelope content), `segreto` (what the player reads), `reato` (what they risk), `epilogo` (the confession if they are the killer), `vizi` (two vices, used for the ghost's clues), `v`/`z`/`e` (poison, area, age band) |
| `CHIAVI` | For each secret, the gist the Count accepts as a right accusation |
| `LETTERE` | Who knows what about whom: each character's clue (`info`) about another (`su`) and the warning (`minaccia`) they receive |
| `BASE`, `EXTRA` | Which characters exist |

The public side of each character (name, role, age, story, how to dress, ties with the others) is in `site/js/personaggi.js`. Portraits go in `site/img/<id>.webp`. Date, time and place are in `site/serata.json`: until you fill them in, the invitation says "Data da decidere", and the calendar link appears by itself once there is a date. The stake is `EURO_A_TESTA` in `site/_worker.js`. For link previews, replace `https://example.com/` in `site/index.html` and `site/invito/index.html` with your address.

The test characters (`PG_PROVA`, `p1` to `p4`) show what a finished entry looks like.

## Rules in one table

| Phase | What happens |
|---|---|
| Start | Everyone has 5,000 points, one secret and two notes (a clue about someone, a warning about yourself) |
| Auctions | Three rounds. Anonymous raises of 10, 25 or 50 up to 1,500, one-minute timer extended by late bids. Unsold envelopes are read by the Count |
| Envelopes | Keep, reveal (+500 to you, up to −1,500 to them) or sell, even sealed. Buying back your own blocks its reveal. Read one and you can no longer accuse that person |
| Unmask | Write what someone hides; the Count judges. Right: up to +500 / −1,500. Wrong: −100 |
| Lazy tax | 500 points per round unless you made three bids, an accusation, or bought, sold or revealed an envelope |
| Last toast | Toast or pour the poison. If several pour, the site draws one. Killer: +1,500 if not caught, −2,000 if caught |
| Trial | Three clues leave at least two suspects. Everyone votes; a right vote is +50 |
| Finale | Confession, the Count's three prizes (750, 500, 250), leaderboard from last to first. Most points takes the pot |

## What we would change

See the "What we learned" section of the [showcase page](https://autonomousvic.github.io/murder-mystery-dinner-game/): more links between characters, getting unmasked should knock you out of the race, a visible leaderboard, shorter stories, a practice auction.

## Credits

## License

[MIT](LICENSE), covering everything in this repository: code, texts, character stories and images. The bundled fonts keep their own license (below).

Fonts under the SIL Open Font License: Forum (Denis Masharov), Jost (Indestructible Type), Cormorant Garamond (Christian Thalmann), Mrs Saint Delafield (Alejandro Paul).
