// Contesto dell'assistente AI per la pagina ESATTA (Patrizio, 01/12/2026: «ogni chiedi all'AI deve
// guardare precisamente la pagina, quindi l'URL preciso, e rispondere precisamente», su tutto il sito,
// New Zago e Zago).
//
// Prima l'assistente riceveva la guida di tutta la sezione (per /dipendenti/turni/orari quella di
// /dipendenti, 44 parti) e il server la tagliava a 6.000 caratteri: leggeva solo l'inizio e rispondeva
// sulla sezione. Ora riceve:
//  - l'indirizzo esatto (percorso e parametri come ?view=costi);
//  - il nome della sottopagina, quando l'indirizzo la dice;
//  - cosa c'è a video adesso: titoli e schede attive (solo etichette, mai i dati delle tabelle);
//  - per prime le parti della guida che riguardano quella sottopagina; le altre solo come elenco di
//    titoli, per dire dove andare.

import { eIndirizzoScheda, posizioneDa, type Posizione } from './indirizziDipendenti';

export interface SezioneGuida { heading: string; body: string; steps?: string[] }
export interface FaqGuida { q: string; a: string }
export interface GuidaPagina { path: string; title: string; description: string; sections: SezioneGuida[]; faq: FaqGuida[] }

/** Quello che si vede a video: titoli e schede attive, senza dati. */
export interface AVideo { titoli: string[]; schedeAttive: string[] }

export interface Sottopagina {
  /** nome umano della sottopagina, come lo vede chi la usa */
  titolo: string;
  /** cosa ci si fa, in una riga */
  cosa?: string;
  /** parole che riconoscono le parti della guida che la riguardano (nei titoli delle sezioni) */
  parole: string[];
  /** dove una sezione descrive più sottopagine, il marcatore in maiuscolo della parte che riguarda questa */
  marcatore?: string;
}

/** I pulsanti dei Turni: /dipendenti/turni/<parola>. Le parole di prima portano allo stesso pulsante. */
const PASSO1 = ['passo 1', 'prepara il mese', 'si prepara il mese', 'ferie proposte', 'lunedì in due'];
const ORARI: Sottopagina = { titolo: 'Turni: Orari e calendario', cosa: 'Orario del negozio, giorni chiusi, eventi e giorni speciali.', parole: ['sei impostazioni', 'giorni speciali', 'eventi per più negozi'], marcatore: 'ORARI E CALENDARIO.' };
const FABBISOGNO: Sottopagina = { titolo: 'Turni: Fabbisogno e traffico', cosa: 'Quante persone servono e gli ingressi MODA.', parole: ['sei impostazioni', 'traffico moda', 'regole di come si distribuiscono'], marcatore: 'FABBISOGNO E TRAFFICO.' };
const SERVIZI: Sottopagina = { titolo: 'Turni: Servizi e trasferte', cosa: 'Scarico merce, pulizie prima dell’apertura, trasferte.', parole: ['servizi negozi', 'trasferte'] };
const TURNI: Record<string, Sottopagina> = {
  mese: { titolo: 'Turni, passo 1: Prepara il mese', cosa: 'Il sistema propone i turni di tutto il mese con le regole del negozio.', parole: PASSO1 },
  settimana: { titolo: 'Turni, passo 2: Sistema la settimana', cosa: 'Si guarda la settimana e si sposta quello che serve; le regole che saltano sono segnate.', parole: ['passo 2', 'sistema la settimana', 'lunedì in due'] },
  pubblica: { titolo: 'Turni, passo 3: Pubblica e invia', cosa: 'Le persone vedono i turni nell’app; si stampa o si condivide il foglio.', parole: ['si pubblica la settimana', 'passo 2'] },
  orari: ORARI, eventi: ORARI,
  fabbisogno: FABBISOGNO, traffico: FABBISOGNO,
  regole: { titolo: 'Turni: Regole dei turni', cosa: 'Durata dei turni, pause, riposi, lunedì, giorni caldi.', parole: ['sei impostazioni', 'regole di come si distribuiscono', 'giorno libero', 'vice referente'], marcatore: 'REGOLE DEI TURNI.' },
  persone: { titolo: 'Turni: Persone', cosa: 'Referente, vice, quando lavora ognuno e giorni liberi.', parole: ['persone (quando lavora', 'vice referente', 'referente del negozio'] },
  ferie: { titolo: 'Turni: Ferie del negozio', cosa: 'Chi approva, quando si chiedono, stagioni delle ferie proposte.', parole: ['sei impostazioni', 'ferie e permessi del negozio', 'ferie proposte'], marcatore: 'FERIE DEL NEGOZIO.' },
  servizi: SERVIZI, trasferte: SERVIZI,
};

/** Le schede di /dipendenti?view=<scheda>. */
const DIPENDENTI: Record<string, Sottopagina> = {
  oggi: { titolo: 'Dipendenti: Organico', parole: ['organico'] },
  organico: { titolo: 'Dipendenti: Organico', parole: ['organico'] },
  panoramica: { titolo: 'Dipendenti: Panoramica', parole: ['panoramica'] },
  per_outlet: { titolo: 'Dipendenti: Per negozio', parole: ['per outlet'] },
  costi: { titolo: 'Dipendenti: Costi & cedolini', parole: ['costi & cedolini', 'carica i file dello studio paghe', 'pagamenti in banca'] },
  lordi: { titolo: 'Dipendenti: Costo lordo', parole: ['costo lordo'] },
  presenze: { titolo: 'Dipendenti: Presenze', parole: ['presenze'] },
  ferie: { titolo: 'Dipendenti: Ferie e permessi', parole: ['ferie e permessi'] },
};

/** Le sotto-schede con l'indirizzo loro (indirizziDipendenti.ts). */
const SOTTO: Record<string, Sottopagina> = {
  'oggi/organico': { titolo: 'Dipendenti: Organico', parole: ['organico: chi lavora oggi', 'organico: segnare', 'organico: modificare', 'organico: la scheda'] },
  'oggi/confronto': { titolo: 'Dipendenti: Organico, confronto con lo studio', parole: ['il confronto con lo studio'] },
  'presenze/giornata': { titolo: 'Dipendenti: Presenze, la giornata', parole: ['timbrature dal cellulare', 'presenze: da confermare'] },
  'presenze/conferme': { titolo: 'Dipendenti: Presenze, da confermare', parole: ['da confermare'] },
  'presenze/riepilogo': { titolo: 'Dipendenti: Presenze, riepilogo del mese', parole: ['riepilogo del mese'] },
  'presenze/studio': { titolo: 'Dipendenti: Presenze, il file per lo studio', parole: ['il file del mese per lo studio'] },
  'presenze/regole': { titolo: 'Dipendenti: Presenze, regole e avvisi', parole: ['pausa pagata', 'timbrature dal cellulare'] },
  'ferie/richieste': { titolo: 'Dipendenti: Ferie e permessi, le richieste', parole: ['ferie e permessi: le richieste'] },
  'ferie/piano': { titolo: 'Dipendenti: Ferie e permessi, il piano ferie', parole: ['il piano ferie'] },
  'ferie/approvazioni': { titolo: 'Dipendenti: Ferie e permessi, le approvazioni', parole: ['ferie e permessi: le approvazioni'] },
  'ferie/ratei': { titolo: 'Dipendenti: Ferie e permessi, i saldi', parole: ['i saldi dalle paghe'] },
};

function schedaDaPosizione(p: Posizione): Sottopagina | null {
  const sotto = p.organico ?? p.presenze ?? p.ferie;
  return (sotto && SOTTO[`${p.scheda}/${sotto}`]) || DIPENDENTI[p.scheda] || null;
}

const SCHEDA_DIPENDENTE: Sottopagina = {
  titolo: 'Scheda del dipendente',
  parole: ['scheda dipendente', 'la scheda del dipendente', 'documenti del rapporto', 'apertura e chiusura del negozio', 'quando lavora e riposi', 'divise e acquisti'],
};

/** Toglie accenti e maiuscole, per confrontare parole. */
export const normalizza = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

/** La sottopagina indicata dall'indirizzo, o null se l'indirizzo è la pagina intera. */
export function sottopaginaDa(percorso: string, ricerca: string, guidaPath: string | null): Sottopagina | null {
  const path = '/' + percorso.split('/').filter(Boolean).join('/');
  const qs = new URLSearchParams(ricerca);
  const turni = path.match(/^\/dipendenti\/turni(?:\/([^/]+))?$/i);
  if (turni) return TURNI[(turni[1] ?? 'mese').toLowerCase()] ?? TURNI.mese;
  if (path === '/dipendenti') {
    const v = qs.get('view');
    if (v && DIPENDENTI[v]) return DIPENDENTI[v];
    return null;
  }
  // Dal 01/12/2026 (#973) ogni scheda di Dipendenti ha il suo indirizzo (/dipendenti/organico,
  // /dipendenti/ferie/approvazioni...): si riconosce con la stessa funzione della pagina, prima
  // della scheda di una persona (/dipendenti/nome-cognome).
  const pos = posizioneDa(path);
  if (pos) return schedaDaPosizione(pos);
  if (eIndirizzoScheda(path)) return DIPENDENTI[path.split('/')[2]?.toLowerCase() === 'organico' ? 'oggi' : (path.split('/')[2] ?? '').toLowerCase()] ?? null;
  if (/^\/dipendenti\/[^/]+/.test(path)) return SCHEDA_DIPENDENTE;
  // Altre pagine: una scheda nell'indirizzo (?tab= / ?view= / ?section=) o un pezzo di percorso
  // oltre quello della guida diventa la parola da cercare nei titoli delle sezioni.
  const parole: string[] = [];
  for (const k of ['tab', 'view', 'section', 'scheda']) { const v = qs.get(k); if (v) parole.push(v.replace(/[-_]/g, ' ')); }
  if (guidaPath && path.length > guidaPath.length && path.startsWith(guidaPath)) {
    const resto = path.slice(guidaPath.length).split('/').filter(Boolean).filter((x) => !/^[0-9a-f-]{8,}$/i.test(x));
    parole.push(...resto.map((x) => x.replace(/[-_]/g, ' ')));
  }
  return parole.length ? { titolo: parole.join(' · '), parole } : null;
}

/** Quanto una sezione riguarda le parole date (0 = per niente): conta i titoli, poi il testo. */
function punteggio(s: SezioneGuida, parole: string[]): number {
  const h = normalizza(s.heading);
  const b = normalizza(s.body.slice(0, 600));
  let p = 0;
  for (const w of parole.map(normalizza).filter((x) => x.length >= 3)) {
    if (h.includes(w)) p += 10;
    else if (b.includes(w)) p += 1;
  }
  return p;
}

/** Le sezioni della guida che riguardano la sottopagina, dalla più pertinente; vuoto se nessuna. */
export function sezioniPertinenti(guida: GuidaPagina, parole: string[]): SezioneGuida[] {
  return guida.sections
    .map((s, i) => ({ s, i, p: punteggio(s, parole) }))
    .filter((x) => x.p >= 10)
    .sort((a, b) => b.p - a.p || a.i - b.i)
    .map((x) => x.s);
}

/** Di una sezione che descrive più sottopagine, solo la parte del marcatore (fino al marcatore dopo). */
export function parteDelMarcatore(body: string, marcatore: string): string | null {
  const i = body.indexOf(marcatore);
  if (i < 0) return null;
  const dopo = body.slice(i + marcatore.length);
  const m = dopo.match(/ [A-ZÀÈÉÌÒÙ][A-ZÀÈÉÌÒÙ ,']{6,}\./);
  return (marcatore + (m ? dopo.slice(0, m.index) : dopo)).trim();
}

const testoSezione = (s: SezioneGuida): string => {
  const passi = s.steps?.length ? '\n' + s.steps.map((t) => `  - ${t}`).join('\n') : '';
  return `## ${s.heading}\n${s.body}${passi}`;
};

/** Righe di «a video adesso», solo etichette brevi (niente numeri lunghi, niente importi). */
export function righeAVideo(a: AVideo | null, ammessi?: string): string {
  if (!a) return '';
  // Revisore sicurezza 01/12/2026: i titoli possono portare nomi propri (dipendente, fornitore, piano).
  // Passano solo le etichette che compaiono già nel testo della guida della pagina (testi statici).
  const nota = ammessi != null ? normalizza(ammessi) : null;
  const pulite = (xs: string[]) => [...new Set(xs.map((x) => x.replace(/\s+/g, ' ').trim()).filter((x) =>
    x.length >= 2 && x.length <= 80 && !/\d{3,}|€/.test(x) && (nota == null || nota.includes(normalizza(x)))))].slice(0, 30);
  const t = pulite(a.titoli);
  const s = pulite(a.schedeAttive);
  return [s.length ? `Schede o pulsanti attivi: ${s.join(' · ')}` : '', t.length ? `Titoli a video: ${t.join(' · ')}` : ''].filter(Boolean).join('\n');
}

/** Limite del contesto (il server taglia allo stesso valore). */
export const LIMITE_CONTESTO = 20000;

/** Della ricerca restano solo i parametri che dicono la scheda (view, tab, section, scheda): niente id o filtri. */
export function ricercaUtile(ricerca: string): string {
  const p = new URLSearchParams(ricerca);
  const tenuti = ['view', 'tab', 'section', 'scheda'].filter((k) => p.get(k)).map((k) => `${k}=${encodeURIComponent(p.get(k)!.slice(0, 40))}`);
  return tenuti.length ? `?${tenuti.join('&')}` : '';
}

/**
 * Il contesto per l'assistente: pagina esatta, sottopagina, cosa c'è a video, poi la guida di quella
 * sottopagina e, dopo, i soli titoli delle altre parti della sezione. Senza sottopagina: tutta la guida.
 */
export function contestoPerAssistente(args: {
  guida: GuidaPagina | null; percorso: string; ricerca: string; aVideo: AVideo | null; extra?: string;
}): { titolo: string; testo: string } {
  const { guida, percorso, ricerca } = args;
  const indirizzo = percorso + ricercaUtile(ricerca);
  const sotto = sottopaginaDa(percorso, ricerca, guida?.path ?? null);
  const testoGuida = guida ? [guida.title, guida.description ?? '', ...guida.sections.flatMap((x) => [x.heading, x.body]), ...(guida.faq ?? []).flatMap((f) => [f.q, f.a])].join(' ') : '';
  const video = righeAVideo(args.aVideo, testoGuida);
  // parole per scegliere le sezioni: quelle della sottopagina e le schede attive a video
  const parole = [...(sotto?.parole ?? []), ...(args.aVideo?.schedeAttive ?? []).filter((x) => normalizza(testoGuida).includes(normalizza(x)))];
  const scelte = guida && sotto ? sezioniPertinenti(guida, parole) : [];
  const titolo = sotto?.titolo ?? guida?.title ?? '';
  const testa = [
    `PAGINA ESATTA: ${indirizzo}`,
    `NOME DELLA PAGINA: ${titolo}${guida && sotto ? ` (dentro la sezione «${guida.title}»)` : ''}`,
    sotto?.cosa ? `A COSA SERVE: ${sotto.cosa}` : '',
    video ? `A VIDEO ADESSO:\n${video}` : '',
  ].filter(Boolean).join('\n');
  if (!guida) return { titolo, testo: testa };
  let corpo: string;
  if (scelte.length) {
    const altre = guida.sections.filter((s) => !scelte.includes(s)).map((s) => `- ${s.heading}`).join('\n');
    const parolaFaq = parole.map(normalizza).filter((x) => x.length >= 4);
    const faq = guida.faq.filter((f) => parolaFaq.some((w) => normalizza(f.q).includes(w))).slice(0, 8);
    corpo = [
      `GUIDA DI QUESTA PAGINA (rispondi su questa):\n${scelte.map((x) => {
        const parte = sotto?.marcatore ? parteDelMarcatore(x.body, sotto.marcatore) : null;
        return parte ? `## ${x.heading} (solo la parte di questa pagina)\n${parte}` : testoSezione(x);
      }).join('\n\n')}`,
      faq.length ? `DOMANDE FREQUENTI DI QUESTA PAGINA:\n${faq.map((f) => `D: ${f.q}\nR: ${f.a}`).join('\n')}` : '',
      `ALTRE PARTI DELLA SEZIONE «${guida.title}» (non sono in questa pagina: citale solo per dire dove andare):\n${altre}`,
    ].filter(Boolean).join('\n\n');
    // Le altre domande frequenti della sezione, finché c'è spazio (02/12/2026: a «Come importo i
    // dati?» da Organico l'assistente inventava funzioni perché la risposta stava in un'altra FAQ).
    const resto = guida.faq.filter((f) => !faq.includes(f));
    let spazio = LIMITE_CONTESTO - testa.length - corpo.length - 200;
    const prese: string[] = [];
    for (const f of resto) {
      const r = `D: ${f.q}\nR: ${f.a}`;
      if (r.length > spazio) break;
      prese.push(r); spazio -= r.length + 1;
    }
    if (prese.length) corpo += `\n\nALTRE DOMANDE FREQUENTI DELLA SEZIONE (per dire dove andare):\n${prese.join('\n')}`;
  } else {
    corpo = [
      `GUIDA DELLA PAGINA:\n${guida.description}`,
      guida.sections.map(testoSezione).join('\n\n'),
      guida.faq.length ? `Domande frequenti:\n${guida.faq.map((f) => `D: ${f.q}\nR: ${f.a}`).join('\n')}` : '',
    ].filter(Boolean).join('\n\n');
  }
  const extra = args.extra ? `\n\n${args.extra}` : '';
  return { titolo, testo: `${testa}\n\n${corpo}${extra}`.slice(0, LIMITE_CONTESTO) };
}

/** Legge dal DOM titoli e schede attive della pagina (non del pannello d'aiuto), solo etichette. */
export function leggiAVideo(doc: Document, escludi?: Element | null): AVideo {
  const fuori = (el: Element) => !escludi || !escludi.contains(el);
  const testo = (el: Element) => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const titoli = [...doc.querySelectorAll('main h1, main h2, main h3, h1, h2')].filter(fuori).map(testo);
  const schedeAttive = [...doc.querySelectorAll('[role="tab"][aria-selected="true"], [aria-current="page"], [aria-current="true"], [aria-pressed="true"]')]
    .filter(fuori).map(testo);
  return { titoli, schedeAttive };
}
