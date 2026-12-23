'use strict';
/* La parte pubblica dei personaggi, uguale per tutte le pagine. Nessun segreto qui: chiunque può leggere questo file.
   legami: solo quello che al tavolo si può sapere già dalle storie. */
const PERSONAGGI = {
 "lapo": {
  "nome": "Lapo Ardenghi",
  "corto": "Lapo",
  "ruolo": "Nipote ed erede del Conte",
  "eta": 27,
  "storia": "Unico nipote del Conte e, sulla carta, futuro padrone di Villa Ardenghi. Racconta volentieri le sue imprese da ufficiale di Marina e vive dell’assegno che gli passa col contagocce l’odiato Avv. Moretti.",
  "abito": "Elegante ma spaccone: papillon bianco, spilla marinaresca, bicchiere sempre pieno.",
  "legami": [
   [
    "moretti",
    "Gli passa l’assegno col contagocce"
   ]
  ]
 },
 "lulu": {
  "nome": "Lulù Delacroix",
  "corto": "Lulù",
  "ruolo": "Cantante jazz parigina",
  "eta": 28,
  "storia": "Arrivata sei mesi fa nei caffè di Firenze con le valigie piene di etichette di Montmartre, canta jazz con un accento parigino irresistibile. È la compagna del Cap. Rinaldi, che ha conosciuto a Parigi.",
  "abito": "Diva anni ’20: caschetto mosso, rossetto scuro, paillettes, risata brillante.",
  "legami": [
   [
    "rinaldi",
    "Stanno insieme, si sono conosciuti a Parigi"
   ]
  ]
 },
 "bruni": {
  "nome": "Dott. Ettore Bruni",
  "corto": "Bruni",
  "ruolo": "Medico di famiglia degli Ardenghi",
  "eta": 48,
  "storia": "Da dieci anni è l’uomo più rispettabile di San Miniato: cura il cuore del Conte, calma i nervi di Donna Beatrice e visita gratis i cani di Beppe. Fa coppia con Matilde Corsini. La sua vecchia borsa medica non lo lascia mai.",
  "abito": "Gentiluomo posato ma stanco: occhiali sottili, orologio da taschino, aria da medico di provincia.",
  "legami": [
   [
    "corsini",
    "Stanno insieme"
   ],
   [
    "beatrice",
    "Le calma i nervi"
   ],
   [
    "beppe",
    "Gli ha salvato il cane"
   ]
  ]
 },
 "corsini": {
  "nome": "Matilde Corsini",
  "corto": "Corsini",
  "ruolo": "Giornalista de «La Nazione»",
  "eta": 31,
  "storia": "Cronista ambiziosa de «La Nazione», annota sul taccuino ogni pettegolezzo di San Miniato. È la compagna del Dott. Bruni. Odia le droghe con tutta se stessa: l’oppio le ha portato via mezza famiglia.",
  "abito": "Elegante e graffiante: abito chic, perle, taccuino sempre pronto, sguardo curioso.",
  "legami": [
   [
    "bruni",
    "Stanno insieme"
   ]
  ]
 },
 "moretti": {
  "nome": "Avv. Giacomo Moretti",
  "corto": "Moretti",
  "ruolo": "Amministratore dei beni del Conte",
  "eta": 42,
  "storia": "Giurista severo laureato a Bologna, da cinque anni tiene i conti di Villa Ardenghi ed è inflessibile con tutti. Ha sposato Assunta Ferraro con un matrimonio riparatore. Con Ludovico Bellini non si parla da anni.",
  "abito": "Impeccabile, freddo e severo: abito scuro perfetto, cravatta austera, aria da notaio.",
  "legami": [
   [
    "ferraro",
    "L’ha sposata, un matrimonio riparatore"
   ],
   [
    "bellini",
    "Non si parlano da anni"
   ],
   [
    "beppe",
    "Litigano sui conti"
   ]
  ]
 },
 "beatrice": {
  "nome": "Donna Beatrice Ardenghi",
  "corto": "Beatrice",
  "ruolo": "Sorella del Conte",
  "eta": 34,
  "storia": "Sorella del Conte, l’unica che tiene testa al suo sarcasmo, anche se l’eredità paterna è andata quasi tutta a lui. Ha conosciuto il marito Corrado al casinò di Sanremo e non esce mai senza gli smeraldi di famiglia.",
  "abito": "Aristocratica magnetica: velluto scuro, collana verde ben visibile, portamento fiero.",
  "legami": [
   [
    "corrado",
    "È suo marito, conosciuto al casinò di Sanremo"
   ],
   [
    "ferraro",
    "La ama come una figlia"
   ],
   [
    "bellini",
    "La consiglia sui quadri"
   ]
  ]
 },
 "corrado": {
  "nome": "Ing. Corrado Valli",
  "corto": "Valli",
  "ruolo": "Marito di Beatrice, direttore della fabbrica",
  "eta": 36,
  "storia": "Laureato al Politecnico di Milano, dirige la fabbrica meccanica degli Ardenghi e sopporta a fatica i no del cognato Ottavio. Ha vissuto a Parigi per affari, poi ha conosciuto Beatrice al casinò di Sanremo e l’ha sposata.",
  "abito": "Uomo moderno degli anni ’20: abito scuro ben tagliato, aria concreta, mente analitica.",
  "legami": [
   [
    "beatrice",
    "È sua moglie, conosciuta al casinò di Sanremo"
   ]
  ]
 },
 "bellini": {
  "nome": "Ludovico Bellini",
  "corto": "Bellini",
  "ruolo": "Mercante d’arte fiorentino",
  "eta": 45,
  "storia": "Ha una galleria nel cuore di Firenze e consiglia quadri al Conte e a Donna Beatrice. Esteta raffinato, è il compagno della Marchesa Della Torre. Non rivolge la parola all’Avv. Moretti, e la cosa è reciproca.",
  "abito": "Esteta eccentrico: velluto, fazzoletto di seta al collo, monocolo o lente, modi teatrali.",
  "legami": [
   [
    "marchesa",
    "Stanno insieme"
   ],
   [
    "moretti",
    "Non si parlano da anni"
   ],
   [
    "beatrice",
    "Le consiglia i quadri"
   ]
  ]
 },
 "rinaldi": {
  "nome": "Cap. Leone Rinaldi",
  "corto": "Rinaldi",
  "ruolo": "Aviatore ed eroe di guerra",
  "eta": 35,
  "storia": "Baffi fieri e medaglia sul petto, incanta i salotti con i racconti dei suoi duelli aerei nella Grande Guerra, finita per lui in un campo di prigionia. A Parigi ha conosciuto Lulù, e non l’ha più lasciata.",
  "abito": "Teatrale e galante: giacca taglio militare blu navy, medaglia lucida, baffi curati.",
  "legami": [
   [
    "lulu",
    "Stanno insieme, si sono conosciuti a Parigi"
   ]
  ]
 },
 "ferraro": {
  "nome": "Assunta Ferraro",
  "corto": "Ferraro",
  "ruolo": "Governante storica della villa",
  "eta": 56,
  "storia": "Da trent’anni governa Villa Ardenghi e ne conosce ogni corridoio. Ama Donna Beatrice come una figlia e non sopporta l’arroganza del Conte. È la moglie dell’Avv. Moretti: un matrimonio riparatore, non d’amore.",
  "abito": "Severa e impeccabile: abito nero con dettaglio bianco, postura dritta, occhi ovunque.",
  "legami": [
   [
    "moretti",
    "È suo marito, non per amore"
   ],
   [
    "beatrice",
    "La ama come una figlia"
   ],
   [
    "beppe",
    "Litigano in cucina"
   ]
  ]
 },
 "beppe": {
  "nome": "Beppe «il Trifolao»",
  "corto": "Beppe",
  "ruolo": "Cercatore di tartufi",
  "eta": 52,
  "storia": "Da vent’anni porta i tartufi nelle cucine della villa e della Marchesa. Deve un favore al Dott. Bruni, che gli ha salvato il cane, e litiga con Assunta in cucina e con Moretti sui conti. Stasera è venuto da solo.",
  "abito": "Rustico vestito a festa: tweed marrone, coppola o bretelle, parlata colorita e furba.",
  "legami": [
   [
    "bruni",
    "Gli ha salvato il cane"
   ],
   [
    "ferraro",
    "Litigano in cucina"
   ],
   [
    "moretti",
    "Litigano sui conti"
   ],
   [
    "marchesa",
    "Le porta i tartufi"
   ]
  ]
 },
 "marchesa": {
  "nome": "Marchesa Margherita Della Torre",
  "corto": "La Marchesa",
  "ruolo": "Vicina di tenuta",
  "eta": 46,
  "storia": "Vedova brillante e regina del galateo di San Miniato, frequenta la villa da vent’anni ma non ha mai perdonato agli Ardenghi una vecchia lite sui confini. È la compagna di Ludovico Bellini.",
  "abito": "Gran dama di provincia: raso argento, stola sulle spalle, perle, ironia tagliente.",
  "legami": [
   [
    "bellini",
    "Stanno insieme"
   ],
   [
    "beppe",
    "Le porta i tartufi"
   ]
  ]
 },
 "p1": {
  "nome": "Contessa Prova",
  "corto": "Contessa",
  "ruolo": "Personaggio di prova",
  "eta": 28,
  "storia": "Un personaggio inventato per provare il gioco.",
  "abito": "",
  "legami": [
   [
    "p2",
    "Dubita del suo titolo"
   ]
  ]
 },
 "p2": {
  "nome": "Barone Esempio",
  "corto": "Barone",
  "ruolo": "Personaggio di prova",
  "eta": 31,
  "storia": "Un personaggio inventato per provare il gioco.",
  "abito": "",
  "legami": []
 },
 "p3": {
  "nome": "Dottor Collaudo",
  "corto": "Collaudo",
  "ruolo": "Personaggio di prova",
  "eta": 40,
  "storia": "Un personaggio inventato per provare il gioco.",
  "abito": "",
  "legami": [
   [
    "p4",
    "Le ha controllato i conti"
   ]
  ]
 },
 "p4": {
  "nome": "Signora Verifica",
  "corto": "Verifica",
  "ruolo": "Personaggio di prova",
  "eta": 42,
  "storia": "Un personaggio inventato per provare il gioco.",
  "abito": "",
  "legami": []
 }
};
