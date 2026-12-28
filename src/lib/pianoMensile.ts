// Piano mensile dei turni (Patrizio, 20/10/2026; disegno in ORGANICO_TURNI_NOTES.md).
//
//  1. Ogni giorno ha un tipo: lun-gio, venerdi', sabato, domenica, festivo,
//     Black Friday, weekend del Black Friday, feriali di Natale, vigilie.
//     Il tipo viene dal calendario, non dalla data: anno per anno i giorni
//     speciali si spostano e si riconoscono da soli.
//  2. Il traffico atteso (ingressi per ora) viene dalla storia MODA del
//     negozio: stesso tipo di giorno, stesso mese se c'e', altrimenti tutta
//     la storia di quel tipo. Il Black Friday di Valmontone vale quanto il suo
//     Black Friday 2025 (quasi due domeniche), non quanto un sabato qualsiasi.
//  3. Il fabbisogno non ha obiettivi: le ore disponibili della settimana si
//     distribuiscono fra giorni e mezz'ore come il traffico, con almeno una
//     persona sempre in negozio. «Il massimo con le persone che ci sono».
//  4. Prima del piano si fissano i sabati e le domeniche liberi del mese, a
//     rotazione: prima a chi ne ha avuti meno (storico dei piani scelti).
//  5. Poi le settimane, con la proposta di turni.ts; le persone a chiamata
//     sono la riserva per i buchi che restano.
//
// Funzioni pure, nessuna query. Test in pianoMensile.test.ts.

import { turniUfficio } from './pianoUfficio';
import { eLunediFisso, coperturaDelLunedi, scegliLunedi, chiHaChiuso, eFeriale, LAVORO_VIETATO_FERIALE_MINUTI } from './lunediFisso';
import { aggiornaSaldo } from './preferenzeTurni';
import { festivitaItaliane } from './ferieRichiesta';
import {
  SLOT_MINUTI, REGOLE_DEFAULT, LUNEDI_MAX_PERSONE, RIPOSO_LEGALE, eFestivo, giornoIso, giornoPieno, lunediDi, giorniDellaSettimana, pausaPer, pausaMinimaPerPresenza, proponiSettimana,
  ritoccaScoperture, oreLavorate, lavoroMassimoGiorno, limitiPersona, rispettaFasce, oreScoperte, oreSottoModa, scopertureDelGiorno, coperturaLorda, copertura, minuti, hhmm,
  azzeraChiusura, finestraLavoro, pausaDelTurno, applicaChiusure, oreDaLavorare,
  type GiornoPiano, type PersonaTurni, type RegoleTurni, type Turno, type Scopertura, type Fascia,
} from './turni';
import { weekendOFestivo, ottimizzaSettimana, riequilibraRiposi, nienteRiposoInFerie, senzaRiposoDiLegge, coppieFeriali, coppiaDelGiorno, sceltePerLaSettimana, ripartisciStraordinari, type RegoleNuove, type ContoChiavi } from './ottimizzaTurni';
import { applicaServizi } from './serviziNegozio';

export { giornoPieno };

// ── Tipo di giorno ───────────────────────────────────────────────────────

export type TipoGiorno =
  | 'feriale' | 'venerdi' | 'sabato' | 'domenica'
  | 'festivo' | 'black_friday' | 'bf_weekend' | 'natale_feriale' | 'vigilia';

export const ETICHETTE_TIPO_GIORNO: Record<TipoGiorno, string> = {
  feriale: 'lun-gio', venerdi: 'venerdì', sabato: 'sabato', domenica: 'domenica',
  festivo: 'festivo', black_friday: 'Black Friday', bf_weekend: 'weekend del Black Friday',
  natale_feriale: 'settimane di Natale', vigilia: 'vigilia',
};

/** L'ultimo venerdi' di novembre. */
export function blackFriday(anno: number): string {
  const d = new Date(Date.UTC(anno, 10, 30));
  while (d.getUTCDay() !== 5) d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const cacheFestivi = new Map<number, Record<string, string>>();
function festivi(anno: number): Record<string, string> {
  if (!cacheFestivi.has(anno)) cacheFestivi.set(anno, festivitaItaliane(anno));
  return cacheFestivi.get(anno)!;
}

/** Il tipo del giorno dal calendario, con il nome della festa quando c'e'. */
export function tipoDelGiorno(data: string): { tipo: TipoGiorno; nome: string | null } {
  const anno = Number(data.slice(0, 4));
  const md = data.slice(5);
  const g = giornoIso(data);
  const festa = festivi(anno)[data] ?? null;
  const bf = blackFriday(anno);
  if (data === bf) return { tipo: 'black_friday', nome: 'Black Friday' };
  const giorniDopoBf = (Date.parse(data) - Date.parse(bf)) / 86400000;
  if (giorniDopoBf === 1 || giorniDopoBf === 2) return { tipo: 'bf_weekend', nome: 'weekend del Black Friday' };
  if (festa && g !== 7) return { tipo: 'festivo', nome: festa };
  if (md === '12-24' || md === '12-31') return { tipo: 'vigilia', nome: md === '12-24' ? 'Vigilia di Natale' : 'San Silvestro' };
  if (g <= 5 && md >= '12-22' && md <= '12-30') return { tipo: 'natale_feriale', nome: 'settimane di Natale' };
  if (g === 7) return { tipo: 'domenica', nome: festa };
  if (g === 6) return { tipo: 'sabato', nome: null };
  if (g === 5) return { tipo: 'venerdi', nome: null };
  return { tipo: 'feriale', nome: null };
}

/** Quando un tipo non ha storia, si usa il piu' vicino. */
function ripiegoTipo(tipo: TipoGiorno, data: string): TipoGiorno | null {
  switch (tipo) {
    case 'black_friday': return 'sabato';
    case 'bf_weekend': return giornoIso(data) === 7 ? 'domenica' : 'sabato';
    case 'festivo': return 'domenica';
    case 'natale_feriale': return giornoIso(data) === 5 ? 'venerdi' : 'feriale';
    case 'vigilia': return 'feriale';
    case 'venerdi': return 'feriale';
    default: return null;
  }
}

// ── Traffico atteso ──────────────────────────────────────────────────────

export interface RigaTraffico { data: string; ora: number; ingressi: number }

export interface StoricoTraffico {
  /** per tipo e mese (1-12): media degli ingressi per ora, e quanti giorni */
  perTipoMese: Map<string, { giorni: number; ore: number[] }>;
  perTipo: Map<TipoGiorno, { giorni: number; ore: number[] }>;
  giorni: number;
}

export function storicoTraffico(righe: RigaTraffico[], esclusi: Set<string> = new Set()): StoricoTraffico {
  const perGiorno = new Map<string, number[]>();
  for (const r of righe) {
    if (esclusi.has(r.data) || r.ora < 0 || r.ora > 23) continue;
    if (!perGiorno.has(r.data)) perGiorno.set(r.data, new Array(24).fill(0));
    perGiorno.get(r.data)![r.ora] += Math.max(0, r.ingressi);
  }
  const accum = (m: Map<string, { giorni: number; ore: number[] }>, k: string, ore: number[]) => {
    if (!m.has(k)) m.set(k, { giorni: 0, ore: new Array(24).fill(0) });
    const x = m.get(k)!; x.giorni += 1; ore.forEach((v, i) => { x.ore[i] += v; });
  };
  const perTipoMese = new Map<string, { giorni: number; ore: number[] }>();
  const perTipo = new Map<string, { giorni: number; ore: number[] }>();
  for (const [data, ore] of perGiorno) {
    // un giorno senza ingressi e' un negozio chiuso, non un giorno vuoto
    if (ore.reduce((a, b) => a + b, 0) <= 0) continue;
    const { tipo } = tipoDelGiorno(data);
    accum(perTipoMese, `${tipo}|${Number(data.slice(5, 7))}`, ore);
    accum(perTipo, tipo, ore);
  }
  const media = (m: Map<string, { giorni: number; ore: number[] }>) => {
    for (const x of m.values()) x.ore = x.ore.map((v) => v / x.giorni);
  };
  media(perTipoMese); media(perTipo);
  return { perTipoMese, perTipo: perTipo as Map<TipoGiorno, { giorni: number; ore: number[] }>, giorni: perGiorno.size };
}

/**
 * Ingressi attesi per ora in quella data: stesso tipo e stesso mese se ci sono
 * almeno due giorni (uno per i tipi che capitano una volta l'anno), poi stesso
 * tipo in tutta la storia, poi il tipo piu' vicino. Null se il negozio non ha storia.
 */
export function trafficoAtteso(st: StoricoTraffico, data: string): { ore: number[]; fonte: string } | null {
  if (!st.giorni) return null;
  const mese = Number(data.slice(5, 7));
  let tipo: TipoGiorno | null = tipoDelGiorno(data).tipo;
  while (tipo) {
    const unaVolta = tipo === 'black_friday' || tipo === 'bf_weekend' || tipo === 'festivo' || tipo === 'vigilia';
    const m = st.perTipoMese.get(`${tipo}|${mese}`);
    if (m && m.giorni >= (unaVolta ? 1 : 2)) return { ore: m.ore, fonte: `${ETICHETTE_TIPO_GIORNO[tipo]} di ${NOMI_MESE[mese]}` };
    const t = st.perTipo.get(tipo);
    if (t && t.giorni >= 1) return { ore: t.ore, fonte: `${ETICHETTE_TIPO_GIORNO[tipo]}, tutta la storia` };
    tipo = ripiegoTipo(tipo, data);
  }
  return null;
}

export const NOMI_MESE = ['', 'gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

// ── Fabbisogno dal traffico ──────────────────────────────────────────────

/**
 * La soglia di ingressi per addetto di quel giorno: quella del weekend per
 * sabato, domenica e festivi, quando entrano famiglie e curiosi; quella dei
 * feriali negli altri giorni.
 */
export function sogliaDelGiorno(data: string, regole: RegoleTurni = REGOLE_DEFAULT): number {
  const weekend = giornoIso(data) >= 6 || !!festivi(Number(data.slice(0, 4)))[data];
  return Math.max(1, weekend ? regole.sogliaWeekend : regole.sogliaFeriali);
}

/**
 * Il fabbisogno dal traffico MODA e dalla soglia (Patrizio, 29/10/2026): in
 * ogni mezz'ora servono gli ingressi attesi in quell'ora diviso la soglia di
 * ingressi per addetto, almeno una persona, mai piu' delle persone disponibili
 * quel giorno, piu' le persone in piu' di eventi e giorni speciali. Le ore di
 * contratto non cambiano il fabbisogno: quelle che il traffico non chiede
 * restano da assegnare (ferie, permessi o turni, lo decide l'HR).
 * `esatto` e' lo stesso senza arrotondare; `esigenza` e' senza il tetto delle
 * persone. Senza traffico per un giorno resta il fabbisogno che c'era.
 */
export function fabbisognoDaTraffico(
  giorni: GiornoPiano[],
  atteso: Map<string, number[]>,
  regole: RegoleTurni,
  maxPersone: Map<string, number>,
  extra: Map<string, number> = new Map(),
): GiornoPiano[] {
  // nella chiusura di meta' giornata (migration 446) non serve nessuno, nemmeno per MODA o le due persone
  // scarico merce e pulizie prima dell'apertura (26/11/2026) per ultimi: lo scarico alza le persone sopra tutto il resto
  return giorni.map((g) => applicaServizi(azzeraChiusura(tettoDelLunedi(fabbisognoDelGiorno(g), regole)), regole.servizi));

  function fabbisognoDelGiorno(g: GiornoPiano): GiornoPiano {
    if (g.chiuso) return g;
    const max = Math.max(1, maxPersone.get(g.data) ?? 1);
    // Giorni caldi (Patrizio, 12/11/2026, sostituisce lo schema fisso dell'11/11): le persone le
    // decidono le fasce del giorno (del sabato o della domenica, o quelle scritte nel periodo) e
    // MODA aggiunge sopra, come in ogni altro giorno. Un periodo puo' spegnere MODA: allora
    // comandano solo le sue fasce.
    if (g.senzaModa) {
      const base = g.fabbisogno.map((x, i) => Math.min(max, Math.max(1, g.minimo?.[i] ?? x)));
      return { ...g, minimo: base, fabbisogno: base, esigenza: base, esatto: base };
    }
    if (!atteso.has(g.data)) return g;
    // un giorno caldo che cade in un feriale (evento, giorno speciale) vale come un sabato anche nella soglia
    const soglia = g.caldo ? Math.max(1, regole.sogliaWeekend) : sogliaDelGiorno(g.data, regole);
    const extraG = g.fasceEvento ? 0 : (extra.get(g.data) ?? 0);
    // Il minimo: le fasce confermate in «Orari e fabbisogno» (Patrizio, 30/10/2026:
    // una persona la mattina e la sera, due nel resto, le decide lui giorno per
    // giorno); senza fasce confermate almeno una persona e, con la regola delle due
    // persone, due fuori dalla prima e dall'ultima ora. MODA aggiunge sopra.
    const minimo = (i: number) => g.minimo?.[i]
      ?? (regole.duePersone && g.apre + i * SLOT_MINUTI >= g.apre + 60 && g.apre + (i + 1) * SLOT_MINUTI <= g.chiude - 60 ? 2 : 1);
    const persone = g.fabbisogno.map((_, i) => Math.max(minimo(i), (atteso.get(g.data)![Math.floor((g.apre + i * SLOT_MINUTI) / 60)] ?? 0) / soglia));
    // Il tetto vale sulle persone del traffico; quelle in piu' degli eventi si sommano sopra.
    return {
      ...g,
      minimo: g.fabbisogno.map((_, i) => Math.min(max, minimo(i))),
      fabbisogno: persone.map((x) => Math.min(max, Math.round(x)) + extraG),
      esigenza: persone.map((x) => Math.round(x) + extraG),
      esatto: persone.map((x) => Math.min(max, x) + extraG),
    };
  }
}

/**
 * Il lunedi' a due persone (Patrizio, 12/11/2026): dove il negozio l'ha acceso, il lunedi' non
 * chiede mai piu' di due persone, ne' dalle fasce ne' da MODA. Non vale per un lunedi' festivo,
 * caldo o dentro un evento, che segue le sue regole. Se le fasce salvate chiedevano di piu' il
 * giorno lo porta scritto (`lunediFasceOltre`), cosi' la pagina lo segnala.
 */
export function tettoDelLunedi(g: GiornoPiano, regole: RegoleTurni): GiornoPiano {
  // Il lunedì fisso (Patrizio, 27/11/2026), in tutti i negozi: servono esattamente le due persone dei
  // due turni (una, due dalle 11:30 alle 18:30, una); MODA e fasce non aggiungono nessuno.
  if (eLunediFisso(g, regole)) {
    const fisso = coperturaDelLunedi(g, regole);
    return { ...g, lunediDue: true, fabbisogno: fisso, minimo: fisso, ...(g.esigenza ? { esigenza: fisso } : {}), ...(g.esatto ? { esatto: fisso } : {}) };
  }
  if (!regole.lunediDue || g.chiuso || giornoIso(g.data) !== 1 || g.caldo || g.evento || eFestivo(g.data)) return g;
  const taglia = (v?: number[]) => v?.map((x) => Math.min(LUNEDI_MAX_PERSONE, x));
  const oltre = (g.minimo ?? []).some((x) => x > LUNEDI_MAX_PERSONE);
  return {
    ...g, lunediDue: true, ...(oltre ? { lunediFasceOltre: true } : {}),
    fabbisogno: taglia(g.fabbisogno)!,
    ...(g.minimo ? { minimo: taglia(g.minimo) } : {}),
    ...(g.esigenza ? { esigenza: taglia(g.esigenza) } : {}),
    ...(g.esatto ? { esatto: taglia(g.esatto) } : {}),
  };
}

/**
 * Gli ingressi attesi giorno per giorno e da dove vengono (tipo di giorno e
 * mese). Vuoto se lo storico non ha giorni: allora vale il fabbisogno di
 * «Orari e fabbisogno».
 */
export function attesoDelleDate(st: StoricoTraffico, date: string[]): { atteso: Map<string, number[]>; fonti: string[] } {
  const atteso = new Map<string, number[]>();
  const fonti = new Set<string>();
  for (const d of date) {
    const a = trafficoAtteso(st, d);
    if (a) { atteso.set(d, a.ore); fonti.add(a.fonte); }
  }
  return { atteso, fonti: [...fonti] };
}

// ── Sabati e domeniche liberi ────────────────────────────────────────────

export type RegolaWeekend = 'nessuno' | 'solo_sabati' | 'solo_domeniche' | 'sabato_o_domenica';

export const ETICHETTE_REGOLA: Record<RegolaWeekend, string> = {
  nessuno: 'nessun sabato né domenica liberi',
  solo_sabati: 'un sabato libero a rotazione',
  solo_domeniche: 'una domenica libera a rotazione',
  sabato_o_domenica: 'un sabato o una domenica liberi a rotazione',
};

/** Quante persone servono almeno in quel giorno: il picco, chi apre e chi chiude, le ore. */
export function personeMinime(g: GiornoPiano, regole: RegoleTurni = REGOLE_DEFAULT): number {
  if (g.chiuso || !g.fabbisogno.length) return 0;
  const picco = Math.max(...g.fabbisogno);
  const oreServono = g.fabbisogno.reduce((a, b) => a + b, 0) * SLOT_MINUTI / 60;
  const turnoPieno = regole.turnoMaxOre * 60 + pausaPer(regole.turnoMaxOre * 60, regole);
  const aprireEChiudere = (g.chiude - g.apre) > turnoPieno ? g.fabbisogno[0] + g.fabbisogno[g.fabbisogno.length - 1] : 1;
  return Math.max(picco, aprireEChiudere, Math.ceil(oreServono / regole.turnoMaxOre));
}

export interface PersonaWeekend { id: string; disponibile: (data: string) => boolean }

/**
 * Assegna i sabati e le domeniche liberi del mese: un giorno a testa, quando
 * possibile (Patrizio, 20/10/2026). I giorni liberi si spargono sui weekend
 * validi (persone / giorni validi per giorno, per eccesso), mai scendendo
 * sotto le persone che servono quel giorno, e vanno prima a chi ne ha avuti
 * meno nei mesi scelti prima (storico): l'equita' si misura nel tempo, non
 * nel singolo mese. Nei giorni «senza liberi» (eventi) nessuno.
 */
export function assegnaWeekendLiberi(args: {
  giorni: GiornoPiano[];
  persone: PersonaWeekend[];
  regola: RegolaWeekend;
  storico: Map<string, number>;
  senzaLiberi?: Set<string>;
  regole?: RegoleTurni;
}): Map<string, string[]> {
  const { giorni, persone, regola, storico } = args;
  const regole = args.regole ?? REGOLE_DEFAULT;
  const out = new Map<string, string[]>();
  if (regola === 'nessuno') return out;
  const validi = giorni.filter((g) => {
    const d = giornoIso(g.data);
    if (g.chiuso || args.senzaLiberi?.has(g.data)) return false;
    return (d === 6 && regola !== 'solo_domeniche') || (d === 7 && regola !== 'solo_sabati');
  }).sort((a, b) => a.data.localeCompare(b.data));
  if (!validi.length) return out;
  const perGiorno = Math.ceil(persone.length / validi.length);
  const giaAvuto = new Set<string>();
  for (const g of validi) {
    const disponibili = persone.filter((p) => p.disponibile(g.data));
    const posti = Math.min(perGiorno, disponibili.length - personeMinime(g, regole));
    if (posti <= 0) continue;
    const scelti = disponibili
      .filter((p) => !giaAvuto.has(p.id))
      .sort((a, b) => ((storico.get(a.id) ?? 0) - (storico.get(b.id) ?? 0)) || a.id.localeCompare(b.id))
      .slice(0, posti)
      .map((p) => p.id);
    scelti.forEach((id) => giaAvuto.add(id));
    if (scelti.length) out.set(g.data, scelti);
  }
  return out;
}

// ── Mai il negozio vuoto (Patrizio, 21/10/2026) ───────────────────────────

/**
 * Ripara i buchi di copertura: ogni mezz'ora di apertura deve avere almeno una
 * persona. Per ogni buco, nell'ordine: (1) si allunga un turno che lo tocca, se
 * la persona ha ancora ore; (2) un turno nuovo a chi quel giorno non lavora e ha
 * ore e giorni; (3) si prendono ore dove ci sono gia' due o piu' persone,
 * accorciando turni o togliendo un turno di un altro giorno della settimana che
 * non lascia vuoto nessuno, e con quelle si copre il buco; (4) chi e' a chiamata.
 * Se non basta, il buco resta e la pagina lo segnala come personale mancante.
 */
export function copriOrarioMinimo(
  base: GiornoPiano[], turni: Turno[], titolari: PersonaTurni[], riserva: PersonaTurni[], regole: RegoleTurni = REGOLE_DEFAULT,
): Turno[] {
  let out = [...turni];
  const giorni = base.filter((g) => !g.chiuso);
  // La pausa non toglie nessuno dalla copertura (Patrizio, 11/11/2026): la fa
  // ognuna quando il negozio lo permette.
  const cop = (g: GiornoPiano, lista = out) => copertura(g, lista);
  const ore = (id: string, lista = out) => lista.filter((t) => t.employeeId === id).reduce((a, t) => a + oreLavorate(t), 0);
  const giorniDi = (id: string, lista = out) => new Set(lista.filter((t) => t.employeeId === id).map((t) => t.data));
  const conPausa = (t: Turno, inizio: number, lavoro: number): Turno => {
    // con la chiusura di meta' giornata (446) la chiusura attraversata e' la pausa; senza, come sempre
    const f = finestraLavoro(giorni.find((x) => x.data === t.data), inizio, lavoro, regole);
    return { ...t, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
  };
  const nessunBuco = (lista: Turno[], date: string[]) => giorni.filter((g) => date.includes(g.data)).every((g) => cop(g, lista).every((c) => c >= 1));
  // giorni con un buco che non si e' riusciti a chiudere: si passa ai successivi
  const irrisolti = new Set<string>();
  const primoBuco = () => {
    for (const g of giorni) {
      if (irrisolti.has(g.data)) continue;
      const c = cop(g);
      const i = c.findIndex((x) => x === 0);
      if (i >= 0) { let j = i; while (j < c.length && c[j] === 0) j++; return { g, a: g.apre + i * SLOT_MINUTI, b: g.apre + j * SLOT_MINUTI }; }
    }
    return null;
  };
  // Turno che copre [a, b) (o il pezzo che si puo') con `lavoro` minuti, dentro l'orario.
  // Con gli accordi della scheda il turno sta dentro la fascia della persona.
  const turnoPer = (p: PersonaTurni, g: GiornoPiano, a: number, b: number, lavoro: number): Turno => {
    const l = limitiPersona(p, g);
    const durata = lavoro + pausaPer(lavoro, regole);
    const inizio = Math.max(l.apre, Math.min(a, l.chiude - durata, b - durata < a ? a : b - durata));
    return conPausa({ employeeId: p.id, data: g.data, inizio: '', fine: '', pausaMinuti: 0 }, Math.max(l.apre, Math.min(inizio, l.chiude - durata)), lavoro);
  };
  // 0 se la fascia della persona non tocca il buco [a, b): li' non serve
  const lavoroPer = (a: number, b: number, disponibili: number, g: GiornoPiano, p: PersonaTurni) => {
    const l = limitiPersona(p, g);
    if (l.apre >= b || l.chiude <= a) return 0;
    const serve = Math.max(regole.turnoMinOre * 60, b - a);
    return Math.min(lavoroMassimoGiorno(l, regole), serve, Math.floor(disponibili * 2) / 2 * 60);
  };

  // Il passo (1) su un giorno qualsiasi: restituisce la lista migliorata o null.
  function migliora(lista: Turno[], g: GiornoPiano): Turno[] | null {
    const vuote = (l: Turno[]) => cop(g, l).filter((x) => x === 0).length;
    const prima = vuote(lista);
    if (!prima) return null;
    let meglio: { lista: Turno[]; v: number } | null = null;
    for (const t of lista.filter((x) => x.data === g.data)) {
      const p = titolari.find((x) => x.id === t.employeeId) ?? riserva.find((x) => x.id === t.employeeId);
      if (!p) continue;
      const oraLav = oreLavorate(t) * 60;
      const maxLav = Math.min(regole.turnoMaxOre * 60, oraLav + Math.floor((p.ore - ore(p.id, lista)) * 2) / 2 * 60);
      const l = limitiPersona(p, g);
      for (let lav = oraLav; lav <= maxLav; lav += SLOT_MINUTI) {
        const durata = lav + pausaPer(lav, regole);
        for (let s0 = l.apre; s0 + durata <= l.chiude; s0 += SLOT_MINUTI) {
          const v = conPausa(t, s0, lav);
          const l2 = lista.map((x) => (x === t ? v : x));
          const n = vuote(l2);
          if (n < prima && (!meglio || n < meglio.v)) meglio = { lista: l2, v: n };
        }
      }
    }
    return meglio ? (meglio as { lista: Turno[] }).lista : null;
  }
  // Rimette a posto un giorno spostando chi ci lavora, finche' non resta vuoto nulla.
  function sistemaGiorno(lista: Turno[], g: GiornoPiano): Turno[] | null {
    let l = lista;
    for (let k = 0; k < 20; k++) {
      if (cop(g, l).every((x) => x >= 1)) return l;
      const m = migliora(l, g);
      if (!m) return null;
      l = m;
    }
    return cop(g, l).every((x) => x >= 1) ? l : null;
  }

  // Ore liberate a una persona accorciando di mezz'ora alla volta i suoi turni della
  // settimana dove c'e' anche qualcun altro, senza lasciare vuoto nessuno e senza
  // scendere sotto il turno minimo, finche' le ore libere arrivano a `serve` minuti.
  function liberaOre(lista: Turno[], p: PersonaTurni, serve: number, escludi: string[], settimana: string[]): Turno[] {
    let prova = lista;
    for (let k = 0; k < 40; k++) {
      if ((p.ore - ore(p.id, prova)) * 60 >= serve - 1e-9) break;
      let preso = false;
      for (const t of prova.filter((x) => x.employeeId === p.id && !escludi.includes(x.data) && settimana.includes(x.data))) {
        if (!giorni.some((x) => x.data === t.data)) continue;
        const lav = oreLavorate(t) * 60 - SLOT_MINUTI;
        if (lav < regole.turnoMinOre * 60) continue;
        for (const v of [conPausa(t, minuti(t.inizio) + SLOT_MINUTI, lav), conPausa(t, minuti(t.inizio), lav)]) {
          const l2 = prova.map((x) => (x === t ? v : x));
          if (nessunBuco(l2, [t.data])) { prova = l2; preso = true; break; }
        }
        if (preso) break;
      }
      if (!preso) break;
    }
    return prova;
  }

  for (let giro = 0; giro < 300; giro++) {
    const buco = primoBuco();
    if (!buco) break;
    const { g, a, b } = buco;
    const settimana = giorniDellaSettimana(lunediDi(g.data));
    let fatto = false;

    // (1) chi lavora gia' quel giorno: si prova ogni posizione e durata del suo
    // turno (entro le sue ore e il turno massimo) e si tiene quella che lascia
    // meno mezz'ore vuote nel giorno, senza svuotarne altre.
    const migliorato = migliora(out, g);
    if (migliorato) { out = migliorato; continue; }

    // (2) un turno nuovo a chi quel giorno non lavora e ha ore e giorni
    const liberi = (gruppo: PersonaTurni[]) => gruppo.filter((p) => !p.nonDisponibile.has(g.data) && !giorniDi(p.id).has(g.data)
      && giorniDi(p.id, out.filter((t) => settimana.includes(t.data))).size < regole.giorniLavoroMax);
    for (const p of liberi(titolari).sort((x, y) => (y.ore - ore(y.id)) - (x.ore - ore(x.id)))) {
      const lavoro = lavoroPer(a, b, p.ore - ore(p.id), g, p);
      if (lavoro < regole.turnoMinOre * 60) continue;
      out = [...out, turnoPer(p, g, a, b, lavoro)];
      fatto = true; break;
    }
    if (fatto) continue;

    // (3) prendere ore dove ci sono gia' due o piu' persone
    for (const p of titolari.filter((x) => !x.nonDisponibile.has(g.data))) {
      const haGiorno = giorniDi(p.id).has(g.data);
      const suoGiornoQui = out.find((t) => t.employeeId === p.id && t.data === g.data);
      if (suoGiornoQui && !(minuti(suoGiornoQui.fine) === a || minuti(suoGiornoQui.inizio) === b)) continue;
      // turni di p in altri giorni della settimana, dal meno utile
      const altri = out.filter((t) => t.employeeId === p.id && t.data !== g.data && settimana.includes(t.data));
      let prova = out;
      // (3a) togliere un intero turno che non lascia vuoto nessuno (libera ore e un giorno)
      if (!haGiorno) {
        const togli = altri.find((t) => nessunBuco(prova.filter((x) => x !== t), [t.data]));
        if (togli) {
          const senza = prova.filter((x) => x !== togli);
          const lavoro = lavoroPer(a, b, p.ore - ore(p.id, senza), g, p);
          if (lavoro >= regole.turnoMinOre * 60) { out = [...senza, turnoPer(p, g, a, b, lavoro)]; fatto = true; break; }
        }
      }
      // (3b) accorciare turni dove ci sono altri, mezz'ora alla volta, poi allungare o creare
      prova = liberaOre(prova, p, haGiorno ? SLOT_MINUTI : regole.turnoMinOre * 60, [g.data], settimana);
      const libere = p.ore - ore(p.id, prova);
      if (suoGiornoQui) {
        const t = prova.find((x) => x.employeeId === p.id && x.data === g.data)!;
        const lavoroOra = oreLavorate(t) * 60;
        const aggiunta = Math.min(b - a, Math.floor(libere * 2) / 2 * 60, regole.turnoMaxOre * 60 - lavoroOra);
        if (aggiunta >= SLOT_MINUTI) {
          const nuovo = minuti(t.fine) === a ? conPausa(t, minuti(t.inizio), lavoroOra + aggiunta) : conPausa(t, b - aggiunta - lavoroOra, lavoroOra + aggiunta);
          const l = limitiPersona(p, g);
          if (minuti(nuovo.inizio) >= l.apre && minuti(nuovo.fine) <= l.chiude) { out = prova.map((x) => (x === t ? nuovo : x)); fatto = true; break; }
        }
      } else if (giorniDi(p.id, prova.filter((t) => settimana.includes(t.data))).size < regole.giorniLavoroMax) {
        const lavoro = lavoroPer(a, b, libere, g, p);
        if (lavoro >= regole.turnoMinOre * 60) { out = [...prova, turnoPer(p, g, a, b, lavoro)]; fatto = true; break; }
      }
    }
    if (fatto) continue;

    // (3c) spostare il turno di un'altra giornata: si toglie, si risistema quella
    // giornata con chi ci lavora, e la persona copre il buco qui.
    for (const p of titolari.filter((x) => !x.nonDisponibile.has(g.data) && !giorniDi(x.id).has(g.data))) {
      for (const t of out.filter((x) => x.employeeId === p.id && x.data !== g.data && settimana.includes(x.data))) {
        const g2 = giorni.find((x) => x.data === t.data);
        if (!g2) continue;
        const senza = out.filter((x) => x !== t);
        let sistemata = sistemaGiorno(senza, g2);
        // Se chi lavora in quella giornata non ha ore per allungarsi, le si prendono
        // dai suoi turni degli altri giorni dove c'e' gia' qualcun altro.
        const vuoteG2 = cop(g2, senza).filter((x) => x === 0).length * SLOT_MINUTI;
        for (const q of titolari.filter((x) => x.id !== p.id && senza.some((y) => y.employeeId === x.id && y.data === g2.data))) {
          if (sistemata) break;
          sistemata = sistemaGiorno(liberaOre(senza, q, vuoteG2, [g2.data, g.data], settimana), g2);
        }
        if (!sistemata) continue;
        const lavoro = lavoroPer(a, b, p.ore - ore(p.id, sistemata), g, p);
        if (lavoro < regole.turnoMinOre * 60) continue;
        out = [...sistemata, turnoPer(p, g, a, b, lavoro)];
        fatto = true; break;
      }
      if (fatto) break;
    }
    if (fatto) continue;

    // (4) chi e' a chiamata
    for (const p of liberi(riserva)) {
      const lavoro = lavoroPer(a, b, p.ore - ore(p.id), g, p);
      if (lavoro < regole.turnoMinOre * 60) continue;
      out = [...out, turnoPer(p, g, a, b, lavoro)];
      fatto = true; break;
    }
    if (fatto) continue;

    // Niente da fare: il buco resta e si segnala, e si passa al giorno dopo.
    irrisolti.add(g.data);
  }
  return out;
}

// ── Mai un giorno con una persona sola (Patrizio, 28/10/2026) ────────────

/**
 * Ogni giorno di apertura ha almeno due persone diverse: se una si ammala la
 * mattina il negozio non resta chiuso, e il traffico non si regge su una sola.
 * Per ogni giorno con una persona sola si da' un turno (almeno il turno minimo)
 * a un collega che quel giorno non lavora: se non ha ore libere nella settimana
 * le si prendono accorciando i suoi turni dove ci sono gia' due persone, senza
 * lasciare mai una mezz'ora vuota. Il turno di chi era da sola si accorcia dove
 * ora c'e' il collega; le ore che avanzano restano da assegnare. Se nessuno
 * puo', il giorno resta e la pagina lo segnala («una persona sola»).
 */
export function almenoDuePersone(
  base: GiornoPiano[], turni: Turno[], titolari: PersonaTurni[], riserva: PersonaTurni[], regole: RegoleTurni = REGOLE_DEFAULT,
  /** turni messi a mano o gia' pubblicati: contano, ma non si toccano mai */
  fissi: Turno[] = [],
): Turno[] {
  const intoccabili = new Set(fissi);
  let out = [...turni, ...fissi];
  const giorni = base.filter((g) => !g.chiuso);
  const ore = (id: string, lista: Turno[], date: string[]) => lista.filter((t) => t.employeeId === id && date.includes(t.data)).reduce((a, t) => a + oreLavorate(t), 0);
  const conPausa = (t: Turno, inizio: number, lavoro: number): Turno => {
    // con la chiusura di meta' giornata (446) la chiusura attraversata e' la pausa; senza, come sempre
    const f = finestraLavoro(giorni.find((x) => x.data === t.data), inizio, lavoro, regole);
    return { ...t, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
  };
  const persone = (g: GiornoPiano, lista: Turno[]) => new Set(lista.filter((t) => t.data === g.data).map((t) => t.employeeId));
  const copreTutto = (g: GiornoPiano, lista: Turno[]) => coperturaLorda(g, lista).every((c) => c >= 1);
  const minimo = regole.turnoMinOre * 60;

  for (const g of giorni) {
    const chi = persone(g, out);
    if (chi.size !== 1) continue;
    const [solo] = [...chi];
    const settimana = giorniDellaSettimana(lunediDi(g.data));
    const giorniDi = (id: string, lista: Turno[]) => new Set(lista.filter((t) => t.employeeId === id && settimana.includes(t.data)).map((t) => t.data));
    // Comanda l'orario: nessuna mossa puo' lasciare vuota una mezz'ora della
    // settimana che prima era coperta.
    const giorniSett = giorni.filter((x) => settimana.includes(x.data));
    const copertiPrima = new Set(giorniSett.filter((x) => copreTutto(x, out)).map((x) => x.data));
    const nessunNuovoBuco = (lista: Turno[]) => giorniSett.every((x) => !copertiPrima.has(x.data) || copreTutto(x, lista));
    const candidati = [...titolari, ...riserva].filter((q) => q.id !== solo && !q.nonDisponibile.has(g.data)
      && !out.some((t) => t.employeeId === q.id && t.data === g.data)
      && lavoroMassimoGiorno(limitiPersona(q, g), regole) >= minimo)
      .sort((a, b) => (giorniDi(a.id, out).size - giorniDi(b.id, out).size) || ((b.ore - ore(b.id, out, settimana)) - (a.ore - ore(a.id, out, settimana))));
    for (const q of candidati) {
      let prova = out;
      // ha gia' tutti i giorni di lavoro: gli si toglie il turno di un giorno in cui
      // restano almeno due persone e nessuna mezz'ora vuota, e quel turno viene qui
      const spostaUnTurno = (lista: Turno[]): Turno[] | null => {
        const via = lista.filter((t) => t.employeeId === q.id && t.data !== g.data && settimana.includes(t.data) && !intoccabili.has(t))
          .map((t) => ({ t, g2: giorni.find((x) => x.data === t.data) }))
          .filter((x): x is { t: Turno; g2: GiornoPiano } => !!x.g2)
          .map(({ t, g2 }) => {
            // senza il suo turno quel giorno si ricopre allungando i turni di chi c'e'.
            // La riparazione guarda tutta la settimana: puo' prendere ore da un altro
            // giorno, ma non deve lasciarlo scoperto (Barberino 2/11/2026: il turno
            // 16-20 del lunedi' spariva per riparare un altro giorno).
            let senza = lista.filter((x) => x !== t);
            if (!copreTutto(g2, senza)) {
              const riparato = copriOrarioMinimo(giorniSett, senza, titolari.filter((x) => x.id !== q.id), [], regole);
              // la riparazione non deve aver toccato turni fissi
              senza = fissi.every((f) => riparato.includes(f)) ? riparato : senza;
            }
            return { g2, senza };
          })
          .filter(({ g2, senza }) => persone(g2, senza).size >= 2 && copreTutto(g2, senza) && nessunNuovoBuco(senza))
          .sort((x, y) => persone(y.g2, y.senza).size - persone(x.g2, x.senza).size)[0];
        return via ? via.senza : null;
      };
      let spostato = false;
      if (giorniDi(q.id, prova).size >= regole.giorniLavoroMax) {
        const l2 = spostaUnTurno(prova);
        if (!l2) continue;
        prova = l2; spostato = true;
      }
      // ore libere: se mancano, si accorciano i suoi turni dove ci sono gia' due persone
      for (let k = 0; k < 40 && (q.ore - ore(q.id, prova, settimana)) * 60 < minimo - 1e-9; k++) {
        let preso = false;
        for (const t of prova.filter((x) => x.employeeId === q.id && x.data !== g.data && settimana.includes(x.data) && !intoccabili.has(x))) {
          const g2 = giorni.find((x) => x.data === t.data);
          const lav = oreLavorate(t) * 60 - SLOT_MINUTI;
          if (!g2 || lav < minimo || persone(g2, prova).size < 2) continue;
          for (const v of [conPausa(t, minuti(t.inizio) + SLOT_MINUTI, lav), conPausa(t, minuti(t.inizio), lav)]) {
            const l2 = prova.map((x) => (x === t ? v : x));
            if (copreTutto(g2, l2)) { prova = l2; preso = true; break; }
          }
          if (preso) break;
        }
        if (!preso) break;
      }
      if ((q.ore - ore(q.id, prova, settimana)) * 60 < minimo - 1e-9 && !spostato) {
        // ore finite e turni gia' al minimo: si sposta qui un suo turno da un giorno affollato
        const l2 = spostaUnTurno(prova);
        if (l2) prova = l2;
      }
      if ((q.ore - ore(q.id, prova, settimana)) * 60 < minimo - 1e-9) continue;
      // il turno del collega: alla chiusura se chi e' da sola apre, altrimenti all'apertura
      const l = limitiPersona(q, g);
      const lavoro = Math.min(lavoroMassimoGiorno(l, regole), minimo);
      const durata = lavoro + pausaPer(lavoro, regole);
      const suo = prova.find((t) => t.employeeId === solo && t.data === g.data)!;
      const allaChiusura = minuti(suo.inizio) <= g.apre + SLOT_MINUTI;
      const inizio = allaChiusura ? l.chiude - durata : l.apre;
      if (inizio < l.apre || inizio + durata > l.chiude) continue;
      const nuovo = conPausa({ employeeId: q.id, data: g.data, inizio: '', fine: '', pausaMinuti: 0 }, inizio, lavoro);
      let lista = [...prova, nuovo];
      // chi era da sola lascia al collega la parte che ora copre lui, senza scendere sotto il minimo
      const i0 = minuti(suo.inizio); const lavSuo = oreLavorate(suo) * 60;
      for (let taglio = intoccabili.has(suo) ? 0 : lavSuo - minimo; taglio >= SLOT_MINUTI; taglio -= SLOT_MINUTI) {
        const v = allaChiusura ? conPausa(suo, i0, lavSuo - taglio) : conPausa(suo, i0 + taglio, lavSuo - taglio);
        const l2 = lista.map((x) => (x === suo ? v : x));
        if (copreTutto(g, l2)) { lista = l2; break; }
      }
      if (!nessunNuovoBuco(lista)) continue;
      out = lista;
      break;
    }
  }
  return out.filter((t) => !intoccabili.has(t));
}

// ── Due turni invece di tre (Patrizio, 30/10/2026) ────────────────────────

/**
 * Nei giorni con tre o piu' persone prova a unire due turni in uno solo, della
 * stessa persona, che va dall'inizio del primo alla fine del secondo (con la sua
 * pausa): per esempio Rossini 12-16 e Ruggeri 16-20 diventano Ruggeri 12-20. Lo
 * tiene solo se le ore scoperte della settimana non crescono, se il negozio non
 * resta mai vuoto e se la persona resta nel suo contratto; le ore in piu' le
 * toglie accorciando i suoi turni degli altri giorni dove non servono. Cosi' nei
 * feriali con una persona la mattina e la sera bastano due turni sovrapposti, e
 * chi resta a casa ha un giorno in piu' per il weekend.
 */
export function dueTurniInveceDiTre(
  giorni: GiornoPiano[], turni: Turno[], persone: PersonaTurni[], regole: RegoleTurni = REGOLE_DEFAULT, fissi: Turno[] = [],
): Turno[] {
  const intoccabili = new Set(fissi);
  let out = [...turni];
  const aperti = giorni.filter((g) => !g.chiuso);
  const vuote = (lista: Turno[]) => aperti.reduce((a, g) => a + copertura(g, lista).filter((c) => c < 1).length, 0);
  const ore = (id: string, lista: Turno[]) => lista.filter((t) => t.employeeId === id).reduce((a, t) => a + oreLavorate(t), 0);
  const persona = new Map(persone.map((p) => [p.id, p]));
  const conPausa = (t: Turno, inizio: number, lavoro: number): Turno => {
    // con la chiusura di meta' giornata (446) la chiusura attraversata e' la pausa; senza, come sempre
    const f = finestraLavoro(giorni.find((x) => x.data === t.data), inizio, lavoro, regole);
    return { ...t, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
  };
  // ore in piu' di una persona: si tolgono accorciando i suoi turni degli altri
  // giorni di mezz'ora alla volta, finche' le ore scoperte non crescono
  const rientra = (lista: Turno[], id: string, giorno: string, tetto: number, base: number): Turno[] | null => {
    let l = lista;
    for (let k = 0; k < 40 && ore(id, l) > (persona.get(id)?.ore ?? 0) + 1e-9; k++) {
      let preso = false;
      for (const t of l.filter((x) => x.employeeId === id && x.data !== giorno && !intoccabili.has(x))) {
        const lav = oreLavorate(t) * 60 - SLOT_MINUTI;
        if (lav < regole.turnoMinOre * 60) continue;
        for (const v of [conPausa(t, minuti(t.inizio) + SLOT_MINUTI, lav), conPausa(t, minuti(t.inizio), lav)]) {
          const l2 = l.map((x) => (x === t ? v : x));
          if (oreScoperte(aperti, l2) <= tetto + 1e-9 && vuote(l2) <= base) { l = l2; preso = true; break; }
        }
        if (preso) break;
      }
      if (!preso) return null;
    }
    return l;
  };
  for (let giro = 0; giro < 30; giro++) {
    const scoperteOra = oreScoperte(aperti, out);
    const vuoteOra = vuote(out);
    let fatto = false;
    for (const g of aperti) {
      const delGiorno = out.filter((t) => t.data === g.data && !intoccabili.has(t));
      if (new Set(out.filter((t) => t.data === g.data).map((t) => t.employeeId)).size < 3) continue;
      for (const a of delGiorno) {
        for (const b of delGiorno) {
          if (a === b || a.employeeId === b.employeeId) continue;
          const da = Math.min(minuti(a.inizio), minuti(b.inizio));
          const al = Math.max(minuti(a.fine), minuti(b.fine));
          const pausa = pausaDelTurno(g, da, al, regole);
          const lavoro = al - da - pausa;
          if (lavoro > regole.turnoMaxOre * 60 || lavoro < regole.turnoMinOre * 60) continue;
          const chi = a.employeeId;
          const l = limitiPersona(persona.get(chi), g);
          if (da < l.apre || al > l.chiude) continue;
          const unito: Turno = { ...a, inizio: hhmm(da), fine: hhmm(al), pausaMinuti: pausa };
          let prova = [...out.filter((t) => t !== a && t !== b), unito];
          if (new Set(prova.filter((t) => t.data === g.data).map((t) => t.employeeId)).size < 2) continue;
          if (oreScoperte(aperti, prova) > scoperteOra + 1e-9 || vuote(prova) > vuoteOra) continue;
          const rientrata = rientra(prova, chi, g.data, scoperteOra, vuoteOra);
          if (!rientrata) continue;
          prova = rientrata;
          out = prova; fatto = true; break;
        }
        if (fatto) break;
      }
      if (fatto) break;
    }
    if (!fatto) break;
  }
  return out;
}

// ── Sposta un turno e allunga quello di una collega (Patrizio, 02/11/2026) ──

/**
 * Il ritocco cambia un turno alla volta e tiene la mossa solo se da sola
 * migliora: cosi' resta fermo quando servono due mosse insieme. Brugnato,
 * martedi' 10/11/2026: Buratta 13:30-20 con 4 ore libere, Rossini 10-14,
 * Ruggeri 12-17 e nessuno dalle 17 alle 18 accanto a Buratta. Spostare
 * Ruggeri alla mattina da solo apre un buco alle 12, allungare Buratta da solo
 * non serve; insieme (Ruggeri 10-14, Rossini 14-18, Buratta 12-20) coprono
 * tutto. Qui, nei giorni ancora scoperti, si sposta il turno di una persona
 * (stessa durata, nessuna ora in piu') e insieme si allunga o si sposta quello
 * di una collega che ha ancora ore di contratto; si tiene la coppia che riduce
 * di piu' le ore scoperte senza lasciare il negozio vuoto.
 */
export function spostaEAllunga(
  giorni: GiornoPiano[], turni: Turno[], persone: PersonaTurni[], regole: RegoleTurni = REGOLE_DEFAULT, fissi: Turno[] = [],
): Turno[] {
  const intoccabili = new Set(fissi);
  let out = [...turni];
  const persona = new Map(persone.map((p) => [p.id, p]));
  const ore = (id: string, lista: Turno[]) => lista.filter((t) => t.employeeId === id).reduce((a, t) => a + oreLavorate(t), 0);
  const conPausa = (t: Turno, inizio: number, lavoro: number): Turno => {
    // con la chiusura di meta' giornata (446) la chiusura attraversata e' la pausa; senza, come sempre
    const f = finestraLavoro(giorni.find((x) => x.data === t.data), inizio, lavoro, regole);
    return { ...t, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
  };
  for (const g of giorni.filter((x) => !x.chiuso)) {
    for (let giro = 0; giro < 4; giro++) {
      const scop = (lista: Turno[]) => oreScoperte([g], lista);
      const vuote = (lista: Turno[]) => copertura(g, lista).filter((c) => c < 1).length;
      const base = scop(out);
      if (base <= 1e-9) break;
      // solo dove manca il minimo delle fasce (la seconda persona): dove manca
      // personale per MODA sopra il minimo, spostare non aiuta e costa tempo
      const lorda = coperturaLorda(g, out);
      if (!g.minimo || !g.minimo.some((m, i) => lorda[i] < m)) break;
      const vuoteBase = vuote(out);
      const delGiorno = out.filter((t) => t.data === g.data && !intoccabili.has(t));
      // chi ha ancora ore di contratto nella settimana
      const conOre = delGiorno.filter((t) => ((persona.get(t.employeeId)?.ore ?? 0) - ore(t.employeeId, out)) >= SLOT_MINUTI / 60 - 1e-9);
      if (!conOre.length) break;
      // a parita' di copertura vince la coppia che usa meno ore (Patrizio: Buratta 12-20, non 10-20)
      const oreTot = (lista: Turno[]) => lista.filter((t) => t.data === g.data).reduce((a, t) => a + oreLavorate(t), 0);
      let meglio: { lista: Turno[]; s: number; h: number } | null = null;
      for (const a of delGiorno) {
        const la = limitiPersona(persona.get(a.employeeId), g);
        const lavA0 = oreLavorate(a) * 60;
        // il turno spostato puo' anche accorciarsi, mai sotto il turno minimo e mai allungarsi
        for (let lavA = Math.min(lavA0, regole.turnoMinOre * 60); lavA <= lavA0; lavA += SLOT_MINUTI) {
          const durA = lavA + pausaPer(lavA, regole);
          for (let sa = la.apre; sa + durA <= la.chiude; sa += SLOT_MINUTI) {
            if (sa === minuti(a.inizio) && lavA === lavA0) continue;
            const a2 = conPausa(a, sa, lavA);
            const conA = out.map((x) => (x === a ? a2 : x));
            for (const b of conOre) {
              if (b === a || b.employeeId === a.employeeId) continue;
              const lb = limitiPersona(persona.get(b.employeeId), g);
              const lavB = oreLavorate(b) * 60;
              const libere = Math.floor(((persona.get(b.employeeId)?.ore ?? 0) - ore(b.employeeId, out)) * 2) / 2 * 60;
              for (let lav = lavB; lav <= Math.min(lavB + libere, regole.turnoMaxOre * 60); lav += SLOT_MINUTI) {
                const dur = lav + pausaPer(lav, regole);
                for (let sb = lb.apre; sb + dur <= lb.chiude; sb += SLOT_MINUTI) {
                  const prova = conA.map((x) => (x === b ? conPausa(b, sb, lav) : x));
                  const sc = scop(prova);
                  if (sc >= base - 1e-9) continue;
                  const h = oreTot(prova);
                  if ((!meglio || sc < meglio.s - 1e-9 || (Math.abs(sc - meglio.s) <= 1e-9 && h < meglio.h - 1e-9)) && vuote(prova) <= vuoteBase) meglio = { lista: prova, s: sc, h };
                }
              }
            }
          }
        }
      }
      if (!meglio) break;
      out = meglio.lista;
    }
  }
  return out;
}

// ── Le ore di contratto che avanzano (Patrizio, 20/10/2026) ──────────────

/**
 * Prima si usano tutte le ore: a chi ha ancora ore di contratto nella settimana
 * si allungano i turni di mezz'ora alla volta dove il traffico MODA e' piu' alto
 * e ci sono meno colleghi, entro il turno massimo e gli orari del negozio; se non
 * basta, un turno nuovo (almeno il turno minimo) in un giorno in cui non lavora,
 * senza superare i giorni di lavoro. Quello che resta diventa una proposta di
 * ferie (`proponiFerie`), mai ore pagate senza lavoro.
 * Dal 29/10/2026 il piano del mese non la usa piu': con la soglia di ingressi
 * le ore che il traffico non chiede restano da assegnare, e le decide l'HR.
 */
/**
 * Nessun riposo il sabato e la domenica (Patrizio, 11/11/2026): nella variante
 * «nessun sabato né domenica liberi» chi puo' lavorare quel giorno e non ha un
 * turno ci porta uno dei suoi turni feriali della stessa settimana, con le stesse
 * ore, messo dove mancano piu' persone. Il giorno feriale da cui parte non deve
 * restare scoperto ne' con una persona sola; fra i turni possibili vince quello
 * che lascia meno ore scoperte. I turni fissi non si toccano. Se nessun turno si
 * puo' spostare, la persona resta senza turno quel giorno.
 */
export function weekendSenzaRiposi(
  giorni: GiornoPiano[], turni: Turno[], persone: PersonaTurni[], regole: RegoleTurni = REGOLE_DEFAULT, fissi: Turno[] = [],
): Turno[] {
  let out = [...turni];
  const tutti = () => [...out, ...fissi];
  const perId = new Map(persone.map((p) => [p.id, p]));
  for (const g of giorni) {
    // anche nei festivi (01/12/2026): l'Immacolata vale come un sabato
    if (g.chiuso || !weekendOFestivo(g.data)) continue;
    for (const p of persone) {
      if (p.ore <= 0 || p.nonDisponibile.has(g.data) || tutti().some((t) => t.employeeId === p.id && t.data === g.data)) continue;
      const l = limitiPersona(perId.get(p.id), g);
      let meglio: { lista: Turno[]; ore: number; sotto: boolean } | null = null;
      for (const t of out.filter((x) => x.employeeId === p.id && !weekendOFestivo(x.data))) {
        const da = giorni.find((x) => x.data === t.data);
        if (!da) continue;
        const senza = out.filter((x) => x !== t);
        // il feriale da cui parte resta coperto e con almeno due persone, se le aveva
        const copDa = coperturaLorda(da, [...senza, ...fissi]);
        const personeDa = new Set([...senza, ...fissi].filter((x) => x.data === da.data).map((x) => x.employeeId)).size;
        const personePrima = new Set(tutti().filter((x) => x.data === da.data).map((x) => x.employeeId)).size;
        if (copDa.some((c) => c < 1) || (personePrima >= 2 && personeDa < 2)) continue;
        // meglio uno spostamento che lascia il feriale sopra il minimo delle fasce; se non ce
        // ne sono, vince comunque il weekend senza riposi (Patrizio, 11/11/2026)
        const copPrima = coperturaLorda(da, tutti());
        const sotto = copDa.some((c, k) => da.minimo != null && c < da.minimo[k] && copPrima[k] >= da.minimo[k]);
        const lavoro = Math.min(oreLavorate(t) * 60, lavoroMassimoGiorno(l, regole));
        if (lavoro < regole.turnoMinOre * 60 - 1e-9) continue;
        const durata = lavoro + pausaPer(lavoro, regole);
        const cop = coperturaLorda(g, tutti());
        let inizio: { s: number; v: number } | null = null;
        for (let s0 = l.apre; s0 + durata <= l.chiude; s0 += SLOT_MINUTI) {
          let v = 0;
          for (let k = 0; k < cop.length; k++) {
            const m = g.apre + k * SLOT_MINUTI;
            if (m >= s0 && m < s0 + durata) v += Math.max(0, g.fabbisogno[k] - cop[k]) ** 2;
          }
          if (!inizio || v > inizio.v) inizio = { s: s0, v };
        }
        if (!inizio) continue;
        const fin = finestraLavoro(g, inizio.s, lavoro, regole);
        const nuovo: Turno = { employeeId: p.id, data: g.data, inizio: hhmm(fin.inizio), fine: hhmm(fin.fine), pausaMinuti: fin.pausa };
        const lista = [...senza, nuovo];
        const ore = oreScoperte(giorni, [...lista, ...fissi]);
        if (!meglio || (meglio.sotto && !sotto) || (meglio.sotto === sotto && ore < meglio.ore - 1e-9)) meglio = { lista, ore, sotto };
      }
      if (meglio) out = meglio.lista;
    }
  }
  return out;
}

/**
 * Nel weekend lavorano tutte, e la regola vince sul contratto (Patrizio, 28/12/2026: «nel weekend vince
 * la regola, anche oltre il contratto ma cercando di recuperare le ore nei feriali»). Ultimo passo del
 * piano del mese e della proposta settimanale, dopo l'ottimizzatore, che per non andare oltre il
 * contratto lasciava a casa il sabato chi aveva finito le ore della settimana (gennaio 2027: Brugnato,
 * Palmanova, Franciacorta il 6/1; nella settimana a cavallo i feriali erano nel mese chiuso).
 *
 * Chi può lavorare il sabato, la domenica o un festivo (nessuna ferie, permesso, trasferta o accordo:
 * `nonDisponibile`) e non ha un turno lo riceve: le ore che gli restano, almeno il turno minimo,
 * messe dove mancano più persone. Se ha già 6 giorni nella settimana (contando quelli dell'altro mese,
 * `giorniGia`, con le trasferte della settimana) il riposo di legge vince: si prova a spostare un suo turno feriale, e se non si può la
 * persona resta a casa. Poi le ore oltre il contratto si recuperano nei feriali della stessa settimana,
 * accorciando o togliendo turni suoi dove il negozio resta coperto: mai sotto il turno minimo, mai sotto
 * il minimo delle fasce o MODA, mai una persona sola, mai il turno da 7 ore e mezza pagate nei feriali; chi
 * apre o chiude resta, e un turno intero si toglie solo in un feriale vero (non il lunedì, non nei giorni
 * di ferie di una collega, di evento o speciali). Quello che non si recupera resta straordinario. I turni
 * fissi non si toccano.
 */
export function weekendLavoranoTutte(
  giorni: GiornoPiano[], turni: Turno[], persone: PersonaTurni[], regole: RegoleTurni = REGOLE_DEFAULT, fissi: Turno[] = [],
  giorniGia: Map<string, number> = new Map(), giorniFerie: Set<string> = new Set(),
): Turno[] {
  let out = [...turni];
  const tutti = () => [...out, ...fissi];
  const perData = new Map(giorni.map((g) => [g.data, g]));
  const oreDi = (id: string) => tutti().filter((t) => t.employeeId === id && perData.has(t.data)).reduce((a, t) => a + oreLavorate(t), 0);
  const giorniDi = (id: string) => new Set(tutti().filter((t) => t.employeeId === id).map((t) => t.data)).size + (giorniGia.get(id) ?? 0);
  const minimoTurno = regole.turnoMinOre * 60;
  // il giorno resta a posto senza quel pezzo di turno: nessuna mezz'ora tolta dove si scende sotto una persona,
  // sotto il minimo delle fasce o sotto MODA (anche se lo era gia': non si toglie ancora), due persone se c'erano
  const reggeSenza = (g: GiornoPiano, prima: Turno[], dopo: Turno[]) => {
    const a = coperturaLorda(g, prima);
    const b = coperturaLorda(g, dopo);
    for (let k = 0; k < b.length; k++) {
      if (b[k] >= a[k]) continue;
      if (b[k] < 1 || b[k] < (g.minimo?.[k] ?? 0) || b[k] < g.fabbisogno[k]) return false;
    }
    const pa = new Set(prima.filter((t) => t.data === g.data).map((t) => t.employeeId)).size;
    const pb = new Set(dopo.filter((t) => t.data === g.data).map((t) => t.employeeId)).size;
    return !(pa >= 2 && pb < 2);
  };
  // chi apre e chi chiude resta: le chiavi e la responsabile del lunedi' non si perdono accorciando
  const apreOChiude = (t: Turno, g: GiornoPiano) => minuti(t.inizio) <= g.apre || minuti(t.fine) >= g.chiude;
  // un turno feriale si puo' togliere intero solo in un feriale vero: non il lunedi' (responsabile o vice),
  // non nei giorni di ferie di una collega, di evento, speciali o caldi, dove lavorano tutte
  const siPuoTogliere = (t: Turno, g: GiornoPiano) => eFeriale(g) && !g.tutti && giornoIso(g.data) !== 1 && !giorniFerie.has(g.data) && !apreOChiude(t, g);
  // il turno nel weekend: dove mancano piu' persone, tutto nell'orario del giorno e nella fascia della persona
  const turnoNel = (g: GiornoPiano, p: PersonaTurni, lavoro: number): Turno | null => {
    const l = limitiPersona(p, g);
    const durata = lavoro + pausaPer(lavoro, regole);
    const cop = coperturaLorda(g, tutti());
    let meglio: { s: number; v: number } | null = null;
    for (let s0 = l.apre; s0 + durata <= l.chiude; s0 += SLOT_MINUTI) {
      let v = 0;
      for (let k = 0; k < cop.length; k++) {
        const m = g.apre + k * SLOT_MINUTI;
        if (m >= s0 && m < s0 + durata) v += Math.max(0, g.fabbisogno[k] - cop[k]) ** 2;
      }
      if (!meglio || v > meglio.v) meglio = { s: s0, v };
    }
    if (!meglio) return null;
    const f = finestraLavoro(g, meglio.s, lavoro, regole);
    return { employeeId: p.id, data: g.data, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
  };
  for (const g of giorni) {
    if (g.chiuso || !weekendOFestivo(g.data)) continue;
    for (const p of persone) {
      if (p.nonDisponibile.has(g.data) || tutti().some((t) => t.employeeId === p.id && t.data === g.data)) continue;
      const l = limitiPersona(p, g);
      const massimo = lavoroMassimoGiorno(l, regole);
      if (massimo < minimoTurno - 1e-9) continue;
      // i giorni del weekend (questo compreso) in cui non ha ancora un turno
      const ancora = giorni.filter((x) => x.data >= g.data && !x.chiuso && weekendOFestivo(x.data) && !p.nonDisponibile.has(x.data)
        && !tutti().some((t) => t.employeeId === p.id && t.data === x.data)).length;
      // Riposo di legge: se i giorni del weekend non ci stanno tutti nei 6 della settimana, il turno del
      // weekend si prende da un suo feriale, se quel giorno regge senza; altrimenti, se c'e' ancora posto,
      // si aggiunge, e i giorni del weekend restano coperti (il negozio mai vuoto viene prima).
      if (giorniDi(p.id) + ancora > regole.giorniLavoroMax) {
        let scelta: Turno[] | null = null;
        for (const t of out.filter((x) => x.employeeId === p.id && !weekendOFestivo(x.data))) {
          const da = perData.get(t.data);
          if (!da || !siPuoTogliere(t, da)) continue;
          const senza = out.filter((x) => x !== t);
          if (!reggeSenza(da, tutti(), [...senza, ...fissi])) continue;
          const lavoro = Math.max(minimoTurno, Math.min(oreLavorate(t) * 60, massimo));
          const prima = out;
          out = senza;
          const nuovo = turnoNel(g, p, lavoro);
          out = prima;
          if (nuovo) { scelta = [...senza, nuovo]; break; }
        }
        if (scelta) { out = scelta; continue; }
        if (giorniDi(p.id) >= regole.giorniLavoroMax) continue;
      }
      // l'ultimo giorno che le resta serve a un altro giorno del weekend della settimana ancora vuoto: lo tiene
      // per quello, e il negozio mai vuoto lo copre dopo
      const vuoto = giorniDi(p.id) + 1 >= regole.giorniLavoroMax && giorni.some((x) => x.data !== g.data && !x.chiuso && weekendOFestivo(x.data)
        && !p.nonDisponibile.has(x.data) && !tutti().some((t) => t.employeeId === p.id && t.data === x.data) && coperturaLorda(x, tutti()).some((c) => c < 1));
      if (vuoto) continue;
      // le ore che restano si dividono fra i giorni del weekend ancora senza turno, non tutte sul primo
      const residuo = Math.floor(Math.max(0, p.ore - oreDi(p.id)) / Math.max(1, ancora) * 2) / 2 * 60;
      const lavoro = Math.min(massimo, Math.max(minimoTurno, residuo));
      const nuovo = turnoNel(g, p, lavoro);
      if (!nuovo) continue;
      out = [...out, nuovo];
      // le ore oltre il contratto si recuperano nei feriali della stessa settimana
      for (let giro = 0; giro < 40; giro++) {
        const oltre = oreDi(p.id) - p.ore;
        if (oltre < 0.5 - 1e-9) break;
        let meglio: { lista: Turno[]; tolte: number } | null = null;
        out.forEach((t, idx) => {
          if (t.employeeId !== p.id || weekendOFestivo(t.data)) return;
          const da = perData.get(t.data);
          if (!da || da.chiuso) return;
          const lav = oreLavorate(t) * 60;
          const prova = (lista: Turno[], tolte: number) => {
            if (tolte > oltre * 60 + 1e-9 || (meglio && tolte <= meglio.tolte)) return;
            if (!reggeSenza(da, tutti(), [...lista, ...fissi])) return;
            meglio = { lista, tolte };
          };
          // togliere il turno intero (il giorno diventa un riposo feriale)
          if (siPuoTogliere(t, da)) prova(out.filter((_, k) => k !== idx), lav);
          // accorciarlo di mezz'ora o di un'ora, dall'inizio o dalla fine
          const lp = limitiPersona(p, da);
          for (const passo of [SLOT_MINUTI, 2 * SLOT_MINUTI]) {
            const nuovoLav = lav - passo;
            if (nuovoLav < minimoTurno - 1e-9) continue;
            if (eFeriale(da) && nuovoLav === LAVORO_VIETATO_FERIALE_MINUTI) continue;
            const daFine = finestraLavoro(da, minuti(t.inizio), nuovoLav, regole);
            const inizioTardi = minuti(t.fine) - nuovoLav - pausaPer(nuovoLav, regole);
            const daInizio = finestraLavoro(da, inizioTardi, nuovoLav, regole);
            for (const f of [daFine, daInizio]) {
              if (f.inizio < lp.apre || f.fine > lp.chiude) continue;
              // chi apriva apre ancora, chi chiudeva chiude ancora
              if ((minuti(t.inizio) <= da.apre && f.inizio > minuti(t.inizio)) || (minuti(t.fine) >= da.chiude && f.fine < minuti(t.fine))) continue;
              const v: Turno = { ...t, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
              if (Math.abs(oreLavorate(v) * 60 - nuovoLav) > 1e-6) continue;
              prova(out.map((x, k) => (k === idx ? v : x)), passo);
            }
          }
        });
        if (!meglio) break;
        out = (meglio as { lista: Turno[] }).lista;
      }
    }
  }
  return out;
}

export function usaOreResidue(
  giorni: GiornoPiano[], turni: Turno[], persone: PersonaTurni[], atteso: Map<string, number[]>, regole: RegoleTurni = REGOLE_DEFAULT,
): Turno[] {
  let out = [...turni];
  const giorno = new Map(giorni.filter((g) => !g.chiuso).map((g) => [g.data, g]));
  // Peso di una mezz'ora: ingressi attesi diviso le persone gia' in negozio.
  const peso = (g: GiornoPiano, inizioMin: number, fineMin: number, lista: Turno[]) => {
    const cop = coperturaLorda(g, lista);
    let w = 0;
    for (let t = inizioMin; t < fineMin; t += SLOT_MINUTI) {
      const i = Math.floor((t - g.apre) / SLOT_MINUTI);
      const ingressi = (atteso.get(g.data)?.[Math.floor(t / 60)] ?? 1) + 0.01;
      w += ingressi / (1 + (cop[i] ?? 0));
    }
    return w;
  };
  const conPausa = (t: Turno, inizio: number, lavoro: number): Turno => {
    // con la chiusura di meta' giornata (446) la chiusura attraversata e' la pausa; senza, come sempre
    const f = finestraLavoro(giorni.find((x) => x.data === t.data), inizio, lavoro, regole);
    return { ...t, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
  };
  for (const p of persone) {
    let residuo = p.ore - out.filter((t) => t.employeeId === p.id).reduce((a, t) => a + oreLavorate(t), 0);
    for (let giro = 0; residuo >= 0.5 - 1e-9 && giro < 400; giro++) {
      let meglio: { lista: Turno[]; w: number } | null = null;
      // 1. allungare un turno che c'e' gia'
      out.forEach((t, idx) => {
        if (t.employeeId !== p.id) return;
        const g = giorno.get(t.data);
        if (!g) return;
        const i0 = minuti(t.inizio);
        const lavoro = oreLavorate(t) * 60 + SLOT_MINUTI;
        if (lavoro > regole.turnoMaxOre * 60) return;
        const l = limitiPersona(p, g);
        for (const v of [conPausa(t, i0 - SLOT_MINUTI, lavoro), conPausa(t, i0, lavoro)]) {
          if (minuti(v.inizio) < l.apre || minuti(v.fine) > l.chiude) continue;
          const lista = out.map((x, k) => (k === idx ? v : x));
          const nuovo = minuti(v.inizio) < i0 ? [minuti(v.inizio), i0] : [minuti(t.fine), minuti(v.fine)];
          const w = peso(g, nuovo[0], nuovo[1], out);
          if (!meglio || w > meglio.w) meglio = { lista, w };
        }
      });
      if (meglio) { out = (meglio as { lista: Turno[] }).lista; residuo -= 0.5; continue; }
      // 2. un turno nuovo in un giorno in cui non lavora
      const suoi = new Set(out.filter((t) => t.employeeId === p.id).map((t) => t.data));
      const voluto = Math.min(regole.turnoMaxOre, Math.floor(residuo * 2) / 2) * 60;
      if (suoi.size >= regole.giorniLavoroMax || voluto < regole.turnoMinOre * 60 - 1e-9) break;
      let nuovo: { t: Turno; w: number } | null = null;
      for (const g of giorno.values()) {
        if (suoi.has(g.data) || p.nonDisponibile.has(g.data)) continue;
        // il turno con la sua pausa deve stare nell'orario del giorno e nella fascia della persona
        const l = limitiPersona(p, g);
        const lavoro = Math.min(voluto, lavoroMassimoGiorno(l, regole));
        if (lavoro < regole.turnoMinOre * 60 - 1e-9) continue;
        const durata = lavoro + pausaPer(lavoro, regole);
        for (let s0 = l.apre; s0 + durata <= l.chiude; s0 += SLOT_MINUTI) {
          const t = conPausa({ employeeId: p.id, data: g.data, inizio: '', fine: '', pausaMinuti: 0 }, s0, lavoro);
          const w = peso(g, s0, s0 + durata, out) / (durata / SLOT_MINUTI);
          if (!nuovo || w > nuovo.w) nuovo = { t, w };
        }
      }
      if (!nuovo) break;
      out = [...out, (nuovo as { t: Turno }).t];
      residuo -= oreLavorate((nuovo as { t: Turno }).t);
    }
  }
  return out;
}

/**
 * Ore aggiunte dove MODA chiede una frazione di persona in piu' (Patrizio, 30/11/2026, Barberino
 * domenica 20/12: «sotto MODA 0,46 h» con quattro persone che avevano ancora ore da assegnare).
 * Il motore arrotonda il fabbisogno (25/11/2026) e una frazione sotto la mezza persona per lui e'
 * coperta; qui, a turni fatti, si allunga il turno di chi quel giorno e' gia' in negozio e ha ancora
 * ore di contratto nella settimana, entrando prima o uscendo dopo. Non nasce nessun turno nuovo,
 * quindi il turno minimo non c'entra. Mai oltre il contratto (niente straordinario), mai oltre il
 * turno massimo del giorno e la fascia della persona, mai il turno da 7 ore e mezza pagate nei
 * feriali; il lunedi' fisso resta com'e'. I turni fissi (a mano, pubblicati, trasferte) non si toccano.
 */
export function allungaVersoModa(
  giorni: GiornoPiano[], turni: Turno[], persone: PersonaTurni[], regole: RegoleTurni = REGOLE_DEFAULT, fissi: Turno[] = [],
): Turno[] {
  let out = [...turni];
  const date = new Set(giorni.map((g) => g.data));
  const giorno = new Map(giorni.filter((g) => !g.chiuso && !eLunediFisso(g, regole) && g.esatto).map((g) => [g.data, g]));
  if (!giorno.size) return out;
  const persona = new Map(persone.map((p) => [p.id, p]));
  const fatte = (id: string) => [...out, ...fissi].filter((t) => t.employeeId === id && date.has(t.data)).reduce((a, t) => a + oreLavorate(t), 0);
  const sotto = (g: GiornoPiano, lista: Turno[]) => oreSottoModa([g], [...lista, ...fissi]);
  for (let giro = 0; giro < 200; giro++) {
    let meglio: { lista: Turno[]; resa: number } | null = null;
    out.forEach((t, idx) => {
      const g = giorno.get(t.data);
      const p = persona.get(t.employeeId);
      if (!g || !p) return;
      const prima = sotto(g, out);
      if (prima < 1e-6) return;
      const residuo = p.ore - fatte(p.id);
      const i0 = minuti(t.inizio); const f0 = minuti(t.fine);
      const lavoro0 = Math.round(oreLavorate(t) * 60);
      const l = limitiPersona(p, g);
      const massimo = lavoroMassimoGiorno(l, regole);
      for (const piu of [SLOT_MINUTI, 2 * SLOT_MINUTI]) {
        const lavoro = lavoro0 + piu;
        if (piu / 60 > residuo + 1e-9 || lavoro > massimo) continue;
        if (eFeriale(g) && lavoro === LAVORO_VIETATO_FERIALE_MINUTI) continue;
        for (const inizio of [i0 - piu, i0]) {
          const f = finestraLavoro(g, inizio, lavoro, regole);
          // l'allungamento tiene tutto il turno di prima e resta nell'orario della persona
          if (f.inizio > i0 || f.fine < f0 || f.inizio < l.apre || f.fine > l.chiude) continue;
          const v: Turno = { ...t, inizio: hhmm(f.inizio), fine: hhmm(f.fine), pausaMinuti: f.pausa };
          const lista = out.map((x, k) => (k === idx ? v : x));
          const guadagno = prima - sotto(g, lista);
          if (guadagno < 0.01) continue;
          // a parita' vince l'allungamento che recupera di piu' per ogni ora aggiunta
          const resa = guadagno / (piu / 60);
          if (!meglio || resa > meglio.resa + 1e-9) meglio = { lista, resa };
        }
      }
    });
    if (!meglio) break;
    out = (meglio as { lista: Turno[] }).lista;
  }
  return out;
}

export interface FinestraSuggerita {
  data: string; inizio: string; fine: string; pausaMinuti: number; ore: number;
  /** ingressi attesi per persona gia' presente, in media sulla finestra */
  ingressiPerPersona: number;
}

/**
 * Dove mettere le ore che avanzano a una persona (Patrizio, 21/10/2026): le
 * finestre del mese con piu' ingressi MODA per persona gia' in negozio, una
 * per giorno, nei giorni in cui puo' lavorare e non ha gia' un turno. Il
 * Black Friday e gli altri giorni di punta vincono da soli, perche' hanno piu'
 * traffico. La durata e' quella delle ore che restano, entro turno minimo e
 * massimo. Quando la responsabile HR ne sceglie una decide se sono ore di
 * contratto del mese o straordinario.
 */
export function suggerisciFinestre(args: {
  giorni: GiornoPiano[]; atteso: Map<string, number[]>; turni: Turno[];
  possibile: (data: string) => boolean; ore: number; regole?: RegoleTurni; quante?: number;
  /** accordi della persona: la fascia in cui puo' lavorare, per data */
  fasce?: Map<string, Fascia>;
  /**
   * Ore di contratto che restano nella settimana del giorno (Patrizio, 10/11/2026:
   * «Dove metterle» proponeva domenica 20/12 in una settimana gia' piena, e solo
   * dopo il riepilogo segnava le ore in piu'). Il contratto vale settimana per
   * settimana: la finestra non supera mai quello che resta in quella settimana.
   */
  oreSettimana?: (data: string) => number;
}): FinestraSuggerita[] {
  const regole = args.regole ?? REGOLE_DEFAULT;
  const voluto = Math.min(regole.turnoMaxOre, Math.max(regole.turnoMinOre, Math.round(args.ore * 2) / 2)) * 60;
  const out: FinestraSuggerita[] = [];
  for (const g of args.giorni) {
    if (g.chiuso || !args.possibile(g.data)) continue;
    const l = limitiPersona({ fasce: args.fasce }, g);
    const restaSett = args.oreSettimana ? Math.floor(args.oreSettimana(g.data) * 2 + 1e-9) / 2 * 60 : Infinity;
    const lavoro = Math.min(voluto, lavoroMassimoGiorno(l, regole), restaSett);
    if (lavoro < regole.turnoMinOre * 60) continue;
    const pausa = pausaPer(lavoro, regole);
    const durata = lavoro + pausa;
    const cop = coperturaLorda(g, args.turni);
    let meglio: FinestraSuggerita | null = null;
    for (let s0 = l.apre; s0 + durata <= l.chiude; s0 += SLOT_MINUTI) {
      let w = 0; let n = 0;
      for (let t = s0; t < s0 + durata; t += SLOT_MINUTI) {
        const i = Math.floor((t - g.apre) / SLOT_MINUTI);
        w += (args.atteso.get(g.data)?.[Math.floor(t / 60)] ?? 0) / (1 + (cop[i] ?? 0));
        n++;
      }
      const media = n ? w / n : 0;
      if (!meglio || media > meglio.ingressiPerPersona) {
        meglio = { data: g.data, inizio: hhmm(s0), fine: hhmm(s0 + durata), pausaMinuti: pausa, ore: lavoro / 60, ingressiPerPersona: media };
      }
    }
    if (meglio) out.push(meglio);
  }
  return out.sort((a, b) => b.ingressiPerPersona - a.ingressiPerPersona).slice(0, args.quante ?? 3);
}

export interface FeriaProposta { data: string; voce: 'F01' | 'F02'; tipo: 'giornata' | 'ore'; ore: number }

/**
 * Le ore che restano dopo `usaOreResidue` diventano una proposta di ferie da
 * concordare con la dipendente: giornate intere (ore settimanali / 6, la regola
 * delle ferie proposte da noi in negozio) di ferie nei feriali in cui non lavora,
 * e il resto come permesso a ore. Si propone soltanto: la decide la responsabile HR.
 *
 * Mai sul riposo (Lilian, 22/12/2026: «perché mi propone le ferie proprio il giorno del
 * riposo?»). Una giornata va in un feriale libero solo se nella settimana resta almeno
 * un altro giorno senza turno e senza ferie: chi lavora gia' 6 giorni ha libero solo il
 * riposo, e una ferie li' glielo toglierebbe. I giorni di riposo preferito vengono per
 * ultimi. Con `perSettimana` le ore vanno nella settimana in cui mancano (prima il
 * sistema prendeva il primo feriale libero del mese); il resto diventa un permesso a ore
 * in un feriale libero che non e' il riposo o, se non c'e', in un feriale in cui lavora
 * (il turno resta com'e': sono ore di contratto pagate con il permesso).
 */
export function proponiFerie(args: {
  ore: number; oreSettimana: number; date: string[]; possibile: (data: string) => boolean;
  /** ore che mancano per settimana (lunedi' -> ore): se c'e', le proposte restano nella loro settimana */
  perSettimana?: Record<string, number>;
  /** la persona quel giorno e' libera (niente turno, ferie, trasferta, altro negozio; negozio aperto): conta come riposo */
  liberoIl?: (data: string) => boolean;
  /** la persona quel giorno ha un turno: li' puo' andare un permesso a ore */
  lavoraIl?: (data: string) => boolean;
  /** giorno di riposo preferito: si usa per ultimo */
  preferito?: (data: string) => boolean;
}): FeriaProposta[] {
  const giornata = Math.round(oreGiornata(args.oreSettimana) * 100) / 100;
  if (args.ore < 1 || giornata <= 0) return [];
  const libero = args.liberoIl ?? args.possibile;
  const presi = new Set<string>();
  const settimanaDi = (lun: string) => args.date.filter((d) => lunediDi(d) === lun);
  // la giornata non toglie l'ultimo giorno libero della settimana (il riposo)
  const restaUnRiposo = (d: string) => settimanaDi(lunediDi(d)).some((x) => x !== d && !presi.has(x) && libero(x));
  const ordina = (lista: string[]) => [...lista].sort((x, y) => Number(!!args.preferito?.(x)) - Number(!!args.preferito?.(y)) || x.localeCompare(y));
  const liberiBuoni = (lun: string) => ordina(settimanaDi(lun).filter((d) => giornoIso(d) <= 5 && args.possibile(d)));
  const out: FeriaProposta[] = [];
  // un permesso non supera mai una giornata (revisore, 22/12/2026: 11 ore in un giorno solo):
  // il resto va in altri giorni della stessa settimana
  const tetto = Math.max(0.5, Math.floor(giornata * 2) / 2);
  const permesso = (lun: string, ore: number) => {
    let o = Math.round(ore * 2) / 2;
    while (o >= 0.5) {
      const lavorati = settimanaDi(lun).filter((d) => giornoIso(d) <= 5 && !presi.has(d) && !!args.lavoraIl?.(d));
      const d = liberiBuoni(lun).find((x) => !presi.has(x) && restaUnRiposo(x)) ?? lavorati[0];
      if (!d) return;
      const qui = Math.min(o, tetto);
      presi.add(d);
      out.push({ data: d, voce: 'F02', tipo: 'ore', ore: qui });
      o -= qui;
    }
  };
  const settimane = [...new Set(args.date.map(lunediDi))].sort();
  if (args.perSettimana) {
    for (const lun of settimane) {
      let resto = Math.round((args.perSettimana[lun] ?? 0) * 2) / 2;
      for (const d of liberiBuoni(lun)) {
        if (resto < giornata - 1e-9) break;
        if (presi.has(d) || !restaUnRiposo(d)) continue;
        presi.add(d);
        out.push({ data: d, voce: 'F01', tipo: 'giornata', ore: giornata });
        resto -= giornata;
      }
      permesso(lun, resto);
    }
  } else {
    // senza il conto per settimana: a giro sulle settimane, come prima, ma mai sul riposo
    const code = settimane.map(liberiBuoni);
    const ordine: string[] = [];
    for (let i = 0; code.some((c) => c.length > i); i++) for (const c of code) if (c[i]) ordine.push(c[i]);
    let resto = Math.round(args.ore * 2) / 2;
    for (const d of ordine) {
      if (resto < giornata - 1e-9) break;
      if (!restaUnRiposo(d)) continue;
      presi.add(d);
      out.push({ data: d, voce: 'F01', tipo: 'giornata', ore: giornata });
      resto -= giornata;
    }
    let o = Math.round(resto * 2) / 2;
    while (o >= 0.5) {
      const d = ordine.find((x) => !presi.has(x) && restaUnRiposo(x))
        ?? args.date.find((x) => giornoIso(x) <= 5 && !presi.has(x) && !!args.lavoraIl?.(x));
      if (!d) break;
      const qui = Math.min(o, tetto);
      presi.add(d); out.push({ data: d, voce: 'F02', tipo: 'ore', ore: qui });
      o -= qui;
    }
  }
  return out.sort((a, b) => a.data.localeCompare(b.data));
}

// ── Il piano del mese ────────────────────────────────────────────────────

export interface PersonaPiano {
  id: string;
  /** ore settimanali di contratto; null = a chiamata (riserva) */
  oreSettimana: number | null;
  /** giorni in cui non c'e': assente, fuori contratto, altro negozio, ferie a giornata */
  nonDisponibile: Set<string>;
  /** ore di ferie e permessi approvati per data (si tolgono dalle ore da lavorare) */
  oreFerie: Map<string, number>;
  /** giorni del mese con il contratto in questo negozio (assente = nessuno); vuoto = tutti */
  inServizio?: Set<string>;
  saldoOre?: number;
  /** accordi della scheda: per data, la fascia in cui puo' lavorare */
  fasce?: Map<string, Fascia>;
  /** ore di trasferta per data (lavoro fuori dal negozio): si tolgono dalle ore della settimana */
  oreTrasferta?: Map<string, number>;
}

// ── Ore di contratto a giornata (Patrizio, 21/10/2026) ────────────────────
// Il turno del giorno non dipende dalle ore settimanali divise per i giorni
// (Patrizio, 28/10/2026): le ore della settimana si usano con turni da 4 ore
// al turno massimo. Il /6 resta solo per le ferie che proponiamo noi nei
// negozi (in Sede /5); le ferie approvate valgono le ore scritte nel piano ferie.

/** Ore di una giornata di ferie proposta da noi in negozio: 40 ore su 6 giorni = 6,67. */
export function oreGiornata(oreSettimana: number, regole: RegoleTurni = REGOLE_DEFAULT): number {
  return oreSettimana / regole.giorniLavoroMax;
}

/**
 * Ore che una richiesta di ferie o permesso toglie in quel giorno: quelle
 * scritte nel piano ferie. Solo se mancano, la giornata vale ore settimanali / 6
 * e la mezza giornata la meta'.
 */
export function oreFerieGiorno(tipo: string, oreScritte: number, oreSettimana: number | null, regole: RegoleTurni = REGOLE_DEFAULT): number {
  if (oreScritte > 0 || tipo === 'ore' || !oreSettimana) return oreScritte;
  const g = oreGiornata(oreSettimana, regole);
  return tipo === 'giornata' ? g : g / 2;
}

/**
 * Giorni lavorativi del contratto in una settimana (lunedi'-domenica), contando
 * solo le date `valide` (nel mese, negozio aperto, contratto in corso). Il
 * riposo settimanale si toglie solo dalle settimane intere: una settimana tutta
 * dentro il mese e tutta con il contratto. Novembre 2026: 30 giorni, 4
 * settimane intere, 26 giorni lavorativi.
 */
export function giorniLavorativiSettimana(date: string[], valide: (d: string) => boolean, intera: boolean): number {
  const n = date.filter(valide).length;
  return Math.max(0, n - (intera && n > 0 ? 1 : 0));
}

/**
 * Il contratto di una settimana, esatto, uguale per motore, piano del mese, giro, piano settimanale
 * e stampe (22/12/2026). `contratto` = la parte della settimana in cui la persona e' in servizio qui
 * (assunta o cessata a meta' settimana: solo quei giorni); `chiuse` = quanto ne tolgono i giorni a
 * negozio chiuso. Le ore da lavorare sono contratto - chiuse. In Sede il fine settimana non conta.
 */
export function contrattoDellaSettimana(
  oreSettimana: number, settimana: string[], chiusi: Set<string>, regole: RegoleTurni = REGOLE_DEFAULT, inServizio: (d: string) => boolean = () => true,
): { contratto: number; chiuse: number } {
  const intera = !regole.ufficio && settimana.every(inServizio);
  const ore = (valide: (d: string) => boolean) =>
    oreSettimana * Math.min(1, giorniLavorativiSettimana(settimana, valide, intera) / (regole.giorniLavoroMax || 6));
  const daFare = ore((d) => inServizio(d) && !chiusi.has(d));
  const contratto = Math.max(daFare, ore((d) => inServizio(d) && !(regole.ufficio && giornoIso(d) > 5)));
  return { contratto, chiuse: contratto - daFare };
}

/** In servizio anche nei giorni dell'altro mese di una settimana a cavallo: vale quello del primo o dell'ultimo giorno di `dateMese`. */
export function servizioNellaSettimana(dateMese: string[], inServizio: (d: string) => boolean): (d: string) => boolean {
  const primo = dateMese[0], ultimo = dateMese[dateMese.length - 1];
  return (d) => inServizio(d < primo ? primo : d > ultimo ? ultimo : d);
}

/** Una settimana del mese (solo i giorni del mese): ore necessarie, disponibili, pianificate, scoperte. */
export type SettimanaPiano = {
  lunedi: string; dal: string; al: string;
  /** ore che servono sull'organico pieno (contratto di tutti, senza ferie), distribuite come MODA */
  necessarie: number;
  contratto: number;
  ferie: number;
  /** contratto meno ferie e permessi */
  disponibili: number;
  /** ore di lavoro dei turni del piano (pause escluse) */
  pianificate: number;
  /** ore necessarie coperte dai turni: necessarie = coperte + scoperte */
  coperte?: number;
  /** ore nei turni dove MODA non chiede persone: pianificate = coperte + inPiu */
  inPiu?: number;
  /** ore di contratto (ferie tolte) che i turni non usano, persona per persona */
  nonUsate?: number;
  /** ore necessarie che il piano non copre */
  scoperte: number;
};

export interface EsitoPianoMese {
  /** il mese settimana per settimana */
  settimane: SettimanaPiano[];
  /** i giorni del mese con le persone necessarie a organico pieno, mezz'ora per mezz'ora */
  necessari: GiornoPiano[];
  turni: Turno[];
  weekendLiberi: Map<string, string[]>;
  scoperture: Scopertura[];
  /** ore necessarie (organico pieno) che il piano non copre, nel mese */
  oreScoperte: number;
  giorni: GiornoPiano[];
  /** per persona: ore del mese da contratto (proporzionate), pianificate, straordinario, liberi nel weekend */
  persone: Record<string, {
    contratto: number; pianificate: number; straordinario: number; weekendLiberi: number; riserva: boolean;
    /** ore di ferie e permessi del mese (gia' tolte da `contratto`) */
    ferie?: number;
    /** contratto del mese prima delle ferie: giorni lavorativi del mese x ore settimanali / 6 */
    contrattoMese?: number;
    /** ore messe nelle settimane a cavallo del mese oltre la quota di questo mese, per non lasciare il negozio vuoto: valgono per il mese dopo, non sono straordinario */
    anticipo?: number;
    /** settimane in cui ha gia' il massimo di giorni di lavoro: le ore che restano non si possono usare */
    settimanePiene?: number;
    /** ore di trasferta del mese (lavoro fuori dal negozio, gia' tolte da `contratto`) */
    trasferte?: number;
    /** ore da contratto di ogni settimana (lunedi' -> ore) prima di ferie e trasferte: nelle settimane a cavallo la parte di questo mese */
    settimane?: Record<string, number>;
  }>;
  /** ore fatte dalle persone a chiamata */
  oreRiserva: number;
  /** il giorno libero fisso di ognuno usato nel piano (1-7): quello gia' deciso o quello scelto dal sistema */
  giorniLiberi?: Map<string, number>;
  /** ore di straordinario scritte sui turni dei giorni caldi (stessi oggetti di `turni`), a mezz'ore */
  straordinariTurni?: Map<Turno, number>;
  /** chi resta senza il giorno di riposo di legge in una settimana (lunedi' della settimana), contando
   *  turni a mano, pubblicati e i giorni lavorati nell'altro mese: il motore non aggiunge turni a chi
   *  e' gia' senza riposo, ma se a toglierlo sono i turni fissi va detto a chi guarda (12/11/2026) */
  senzaRiposo?: { employeeId: string; lunedi: string }[];
}

/**
 * Il mese settimana per settimana. `giorni` copre le settimane intere (lunedi'-
 * domenica) che toccano il mese, gia' con orari, chiusure ed eventi; si
 * pianificano solo le date del mese, e le ore settimanali di contratto si
 * proporzionano ai giorni del mese aperti in quella settimana.
 */
/**
 * Il piano del mese con la regola dei weekend liberi scelta. «Nessun sabato né
 * domenica liberi» non obbliga a nessun giorno libero, quindi anche i piani
 * delle rotazioni lo rispettano: si prova con tutte e si tiene quello con meno
 * ore scoperte (Barberino, novembre 2026: la variante con un sabato libero
 * copriva meglio di quella senza, perché il motore non è un ottimizzatore e un
 * vincolo in più a volte lo porta su una distribuzione migliore).
 */
/**
 * Aperture, chiusure e giorni lavorati da ogni abilitata nei giorni di una settimana (16/11/2026):
 * il motore li usa per dividere aperture e chiusure in proporzione ai giorni nel resto del mese.
 */
export function contaChiavi(conti: Map<string, ContoChiavi>, giorni: GiornoPiano[], turni: Turno[], chiavi: { apre: Set<string>; chiude: Set<string> }): void {
  for (const g of giorni) {
    if (g.chiuso) continue;
    const chi = new Set<string>();
    for (const t of turni.filter((x) => x.data === g.data)) {
      if (!chiavi.apre.has(t.employeeId) && !chiavi.chiude.has(t.employeeId)) continue;
      const c = conti.get(t.employeeId) ?? { apre: 0, chiude: 0, giorni: 0 };
      if (!chi.has(t.employeeId)) { c.giorni += 1; chi.add(t.employeeId); }
      if (chiavi.apre.has(t.employeeId) && minuti(t.inizio) <= g.apre && minuti(t.fine) > g.apre) c.apre += 1;
      if (chiavi.chiude.has(t.employeeId) && minuti(t.fine) >= g.chiude && minuti(t.inizio) < g.chiude) c.chiude += 1;
      conti.set(t.employeeId, c);
    }
  }
}

/**
 * Regola 3 come ultima parola (Patrizio, 30/11/2026: «il negozio non può rimanere scoperto [...] quell'errore
 * me lo dai solo se io, operatore, modifico un orario e mi sbaglio, ma non te che mi produci il turno da zero»).
 * Se resta una mezz'ora di apertura senza nessuno la si copre anche oltre il contratto (`oreInPiu`: straordinario).
 * Un giorno con il buco alla volta: prima di ogni giorno si ricontano i giorni di ognuna, cosi' nessuna arriva a
 * 7 su 7 (fissi e altro mese compresi), e chi quel giorno ha gia' un turno fisso non ne riceve un secondo. I fissi
 * contano come presenza ma non si spostano: passano con un id che nessuna persona ha. Ferie e accordi restano
 * (`nonDisponibile`, fasce). Restituisce i turni proposti (senza i fissi).
 */
export function negozioMaiScoperto(args: {
  base: GiornoPiano[]; turni: Turno[]; fissi: Turno[]; persone: PersonaTurni[]; riserva: PersonaTurni[]; regole: RegoleTurni;
  settimana: string[]; oreFuori: (id: string, data: string) => number; oreInPiu: number;
}): Turno[] {
  const FISSO = '§fisso§';
  const fissiCome = args.fissi.map((t) => ({ ...t, employeeId: `${FISSO}${t.employeeId}` }));
  let lista = args.turni;
  const conBuco = args.base.filter((g) => !g.chiuso && copertura(g, [...lista, ...fissiCome]).some((c) => c < 1));
  for (const g of conBuco) {
    if (copertura(g, [...lista, ...fissiCome]).every((c) => c >= 1)) continue;
    const lavoraIl = (id: string, d: string) => [...lista, ...args.fissi].some((t) => t.employeeId === id && t.data === d) || args.oreFuori(id, d) > 0;
    const haFisso = (id: string) => args.fissi.some((t) => t.employeeId === id && t.data === g.data);
    const chiusa = (p: PersonaTurni): PersonaTurni => {
      const piena = args.settimana.filter((d) => lavoraIl(p.id, d)).length >= 7 - RIPOSO_LEGALE && !lavoraIl(p.id, g.data);
      return piena || haFisso(p.id) ? { ...p, nonDisponibile: new Set([...p.nonDisponibile, g.data]) } : p;
    };
    lista = copriOrarioMinimo([g], [...lista, ...fissiCome], args.persone.map((c) => chiusa({ ...c, ore: c.ore + args.oreInPiu })), args.riserva.map(chiusa), args.regole)
      .filter((t) => !t.employeeId.startsWith(FISSO));
  }
  return lista;
}

export function pianificaMese(args: ArgsPianoMese): EsitoPianoMese {
  // «Nessun sabato né domenica liberi» e' davvero senza riposi nel weekend
  // (Patrizio, 11/11/2026, weekendSenzaRiposi): non si sceglie piu' la migliore
  // fra le rotazioni (02/11/2026, Brugnato), che lasciava sabati e domeniche
  // senza turno anche in questa variante.
  return pianificaMeseConRegola(args);
}

export type ArgsPianoMese = Parameters<typeof pianificaMeseConRegola>[0];

function pianificaMeseConRegola(args: {
  mese: string; // 'YYYY-MM'
  giorni: GiornoPiano[];
  persone: PersonaPiano[];
  regola: RegolaWeekend;
  storicoWeekend: Map<string, number>;
  atteso: Map<string, number[]>;
  extra?: Map<string, number>;
  senzaLiberi?: Set<string>;
  regole?: RegoleTurni;
  /**
   * Simulazione: il fabbisogno resta quello di «Orari e fabbisogno» (le ore
   * che servono), invece di seguire le ore che ci sono. Serve per vedere se
   * delle ore di contratto ipotetiche bastano.
   */
  fabbisognoFisso?: boolean;
  /** ore di straordinario ammesse a settimana per persona, solo dove manca copertura */
  straordinariSettimana?: number;
  /** disponibilita' del singolo: ore di straordinario a settimana per persona (0 = non ne fa); prevale sul valore comune */
  straordinariPersona?: Map<string, number>;
  /**
   * Ore gia' nei turni veri (piano scelto, piano settimanale, turni a mano) dei
   * giorni fuori dal mese, per persona e data: nelle settimane a cavallo di due
   * mesi si tolgono dalle ore settimanali.
   */
  oreFuoriMese?: Map<string, Map<string, number>>;
  /**
   * Turni fissi di chi non e' del negozio ma lo copre: le trasferte verso questo
   * negozio segnate «coprono il negozio». Contano come presenza, non si toccano
   * e non entrano nei turni del piano.
   */
  fissi?: Turno[];
  /**
   * Le regole dell'11/11/2026 (Patrizio, Roma Soratte): giorno libero fisso di
   * ognuno (chi non ce l'ha lo riceve dal sistema), responsabile e vice per il
   * lunedi', coppie dei feriali delle settimane prima del mese. Le pesa tutte
   * insieme `ottimizzaSettimana`, come ultimo passo di ogni settimana.
   */
  nuove?: Pick<RegoleNuove, 'giornoLibero' | 'guida' | 'coppiePrima' | 'responsabile' | 'vice' | 'riposi' | 'lunediPrima' | 'chiavi' | 'prefSaldo'>;
  /** chi ha fatto la chiusura nelle domeniche dell'altro mese (data → persone): non apre il lunedì fisso dopo */
  chiusiDomenicaPrima?: Map<string, Set<string>>;
  /** salta l'ultimo passo (confronti veloci fra due calcoli, es. con e senza una ferie) */
  rapido?: boolean;
}): EsitoPianoMese {
  const regole = args.regole ?? REGOLE_DEFAULT;
  const nelMese = (d: string) => d.slice(0, 7) === args.mese;
  const contrattuali = args.persone.filter((p) => (p.oreSettimana ?? 0) > 0);
  const riserva = args.persone.filter((p) => p.oreSettimana == null);
  const settimane = [...new Set(args.giorni.filter((g) => nelMese(g.data)).map((g) => lunediDi(g.data)))].sort();

  // La settimana intera, anche a cavallo di due mesi (Patrizio, 28/10/2026):
  // le ore settimanali valgono da lunedi' a domenica. Si riducono solo per i
  // giorni a negozio chiuso o senza contratto (in proporzione ai giorni di
  // lavoro, tolto il riposo delle settimane intere). Fuori dal mese il
  // contratto e' quello del primo o dell'ultimo giorno del mese.
  const dateDelMese = args.giorni.map((g) => g.data).filter(nelMese).sort();
  // In Sede (ufficio) il riposo è il fine settimana chiuso: i giorni aperti contano tutti, su 5;
  // un festivo chiuso toglie la sua quota, come un giorno di ferie (Patrizio, 18/12/2026)
  const giorniChiusi = new Set(args.giorni.filter((g) => g.chiuso).map((g) => g.data));
  // ferie, trasferte e turni dei giorni in cui la persona non e' in servizio qui (altro negozio, assenza) non si
  // tolgono: quei giorni non sono nel contratto (revisore, 22/12/2026)
  const servizioDi = (p: PersonaPiano) => servizioNellaSettimana(dateDelMese, (d) => !p.inServizio || p.inServizio.has(d));
  const contrattoIntero = (p: PersonaPiano, lun: string) => {
    const c = contrattoDellaSettimana(p.oreSettimana ?? 0, giorniDellaSettimana(lun), giorniChiusi, regole, servizioDi(p));
    return c.contratto - c.chiuse;
  };
  // La parte di questo mese. Se l'altro mese ha gia' i suoi turni: le ore della
  // settimana meno quelle gia' lavorate o in ferie nei suoi giorni. Se non ne ha
  // ancora: la quota dei giorni di questo mese secondo il traffico MODA (il resto
  // resta all'altro mese), invece di ammassare tutte le ore su uno o due giorni.
  const pesoGiorno = (d: string) => {
    const g = args.giorni.find((x) => x.data === d);
    if (g ? g.chiuso : false) return 0;
    const t = args.atteso.get(d);
    const w = t && g ? t.slice(Math.floor(g.apre / 60), Math.ceil(g.chiude / 60)).reduce((a, x) => a + x, 0) : 0;
    return w > 0 ? w : 1;
  };
  const altroMesePianificato = (lun: string) => giorniDellaSettimana(lun).filter((d) => !nelMese(d))
    .some((d) => [...(args.oreFuoriMese?.values() ?? [])].some((m) => (m.get(d) ?? 0) > 0));
  // Pezzi di settimana (Patrizio, 12/11/2026, lunedi' 30/11 a Roma Soratte: quattro turni da
  // 4 ore, uno a testa, solo per «stare in linea» con la quota del pezzo). Il contratto e' quello
  // della settimana intera: nel pezzo il motore puo' usarne quanto i giorni ne reggono, ne mette
  // solo quanto serve, e la quota del pezzo diventa quello che ha messo; il resto resta ai giorni
  // dell'altro mese. Dal 12/11/2026 sera vale in TUTTI i negozi («sistema anche gli altri»).
  // Con «ore fino al contratto» resta la quota in proporzione, altrimenti il pezzo si prenderebbe
  // tutte le ore della settimana.
  const pezzoLibero = !regole.riempiContratto;
  const quotaPezzi = new Map<string, Map<string, number>>();
  const contrattoSett = (p: PersonaPiano, lun: string) => {
    const date = giorniDellaSettimana(lun);
    const fuori = date.filter((d) => !nelMese(d));
    if (!fuori.length) return contrattoIntero(p, lun);
    const inForza = servizioDi(p);
    // un giorno chiuso l'ha gia' tolto contrattoIntero: la ferie registrata li' non si toglie due volte
    const chiuso = (d: string) => !!args.giorni.find((g) => g.data === d)?.chiuso;
    const ferieFuori = fuori.reduce((a, d) => a + (chiuso(d) || !inForza(d) ? 0 : p.oreFerie.get(d) ?? 0), 0);
    if (altroMesePianificato(lun)) {
      const lavorate = fuori.reduce((a, d) => a + (inForza(d) ? args.oreFuoriMese?.get(p.id)?.get(d) ?? 0 : 0), 0);
      return Math.max(0, contrattoIntero(p, lun) - lavorate - ferieFuori);
    }
    const tot = date.reduce((a, d) => a + pesoGiorno(d), 0);
    const qui = date.filter(nelMese).reduce((a, d) => a + pesoGiorno(d), 0);
    const intere = Math.max(0, contrattoIntero(p, lun) - ferieFuori);
    // Mai piu' di quello che i giorni di questo mese possono contenere (un turno
    // al giorno, al massimo il turno massimo): il resto resta all'altro mese.
    // Una domenica sola non regge 12 ore (Maggiori, Franciacorta, 28/10/2026).
    const capienza = date.filter((d) => nelMese(d) && !p.nonDisponibile.has(d))
      .map((d) => args.giorni.find((g) => g.data === d))
      .filter((g): g is GiornoPiano => !!g && !g.chiuso)
      .slice(0, regole.giorniLavoroMax)
      .reduce((a, g) => a + lavoroMassimoGiorno(limitiPersona(p, g), regole) / 60, 0);
    // almeno un turno minimo, se la persona ha ore: una quota da 3 ore non
    // diventerebbe mai un turno (minimo 4 ore) e il giorno resterebbe scoperto
    if (pezzoLibero) return qui > 0 ? (quotaPezzi.get(lun)?.get(p.id) ?? Math.min(intere, capienza)) : 0;
    return qui > 0 ? Math.min(intere, capienza, Math.max(regole.turnoMinOre, intere * qui / tot)) : 0;
  };
  const ferieSett = (p: PersonaPiano, lun: string) => args.giorni
    .filter((g) => giorniDellaSettimana(lun).includes(g.data) && nelMese(g.data) && !g.chiuso && servizioDi(p)(g.data))
    .reduce((a, g) => a + (p.oreFerie.get(g.data) ?? 0), 0);
  // Le trasferte sono lavoro fuori dal negozio: tolgono ore come le ferie.
  const trasfSett = (p: PersonaPiano, lun: string) => giorniDellaSettimana(lun).filter((d) => nelMese(d) && servizioDi(p)(d))
    .reduce((a, d) => a + (p.oreTrasferta?.get(d) ?? 0), 0);
  // Le ferie si tolgono dal mese intero (Patrizio, 21/10/2026): se in una
  // settimana superano il contratto di quei giorni (es. ferie il 30/11, unico
  // giorno del mese in quella settimana), l'eccedenza si toglie dalle altre
  // settimane in proporzione, invece di andare persa.
  const quote = new Map<string, Map<string, number>>();
  const orePersona = (p: PersonaPiano, lun: string) => {
    let q = quote.get(p.id);
    if (!q) {
      const lunedi = [...new Set(args.giorni.filter((g) => nelMese(g.data)).map((g) => lunediDi(g.data)))];
      const grezze = lunedi.map((l) => contrattoSett(p, l) - ferieSett(p, l) - trasfSett(p, l));
      const deficit = grezze.filter((x) => x < 0).reduce((a, x) => a - x, 0);
      const positive = grezze.filter((x) => x > 0).reduce((a, x) => a + x, 0);
      // la quota di un pezzo di settimana gia' pianificato e' quello che c'e' nei turni: non si arrotonda
      q = new Map(lunedi.map((l, i) => {
        const ore = grezze[i] <= 0 ? 0 : Math.max(0, grezze[i] - (positive ? deficit * grezze[i] / positive : 0));
        return [l, quotaPezzi.has(l) ? ore : oreDaLavorare(ore, regole)];
      }));
      quote.set(p.id, q);
    }
    return q.get(lun) ?? 0;
  };

  // 1. Sabati e domeniche liberi del mese, prima del fabbisogno: se il
  // fabbisogno usasse tutte le ore il weekend si riempirebbe fino all'ultima
  // persona e non resterebbe mai un libero. Il minimo di un giorno e' chi
  // apre e chi chiude (una persona in ogni mezz'ora).
  const weekendLiberi = assegnaWeekendLiberi({
    giorni: args.giorni.filter((g) => nelMese(g.data)).map((g) => ({ ...g, fabbisogno: g.fabbisogno.map(() => 1) })),
    persone: contrattuali.map((p) => ({ id: p.id, disponibile: (d: string) => !p.nonDisponibile.has(d) && !(p.oreFerie.get(d)) })),
    regola: args.regola,
    storico: args.storicoWeekend,
    senzaLiberi: args.senzaLiberi,
    regole,
  });
  const libero = (id: string, d: string) => (weekendLiberi.get(d) ?? []).includes(id);

  // 2. Fabbisogno di ogni giorno dal traffico e dalla soglia di ingressi per
  // addetto (Patrizio, 29/10/2026), con le persone davvero disponibili giorno
  // per giorno. Le ore necessarie si calcolano sull'organico pieno (senza
  // togliere ferie e permessi): le ferie fanno la differenza fra necessarie e
  // coperte, e togliendo una ferie le ore scoperte calano.
  const giorniMese: GiornoPiano[] = [];
  const giorniNecessari: GiornoPiano[] = [];
  for (const lun of settimane) {
    const date = giorniDellaSettimana(lun).filter(nelMese);
    const gg = args.giorni.filter((g) => date.includes(g.data));
    // fabbisogno fisso (negozio senza nessun traffico): niente MODA, ma il lunedi' a due vale lo stesso
    if (args.fabbisognoFisso) { const fissi = gg.map((g) => applicaServizi(tettoDelLunedi(g, regole), regole.servizi)); giorniMese.push(...fissi); giorniNecessari.push(...fissi); continue; }
    const maxP = new Map(gg.map((g) => [g.data, contrattuali.filter((p) => !p.nonDisponibile.has(g.data) && !libero(p.id, g.data)).length]));
    giorniMese.push(...fabbisognoDaTraffico(gg, args.atteso, regole, maxP, args.extra));
    const maxPieno = new Map(gg.map((g) => [g.data, contrattuali.filter((p) => !p.nonDisponibile.has(g.data) || p.oreFerie.has(g.data)).length]));
    giorniNecessari.push(...fabbisognoDaTraffico(gg, args.atteso, regole, maxPieno, args.extra));
  }

  // Il giorno libero fisso: chi non ce l'ha lo riceve qui, e il piano lo restituisce.
  const guida = (args.nuove?.guida ?? []).filter((id) => contrattuali.some((p) => p.id === id));
  // Dove il negozio ha scritto i riposi minimi (12/11/2026) il sistema non fissa piu' da solo un
  // giorno: restano quelli decisi a mano, e il riposo lo decide la turnazione settimana per settimana.
  // Dal 01/12/2026 in tutti i negozi (Patrizio: «se non c'è un giorno preferito non devi renderlo fisso, se ti
  // serve muoverlo muovilo»): valgono solo i giorni decisi a mano, il resto lo decide la turnazione.
  const giorniLiberi = new Map(args.nuove?.giornoLibero ?? []);
  const coppieViste = new Map(args.nuove?.coppiePrima ?? []);
  // le coppie dei lunedi' gia' fatti, dalla piu' recente: il lunedi' dopo non devono essere le stesse (12/11/2026)
  const lunediVisti = [...(args.nuove?.lunediPrima ?? [])];
  // i giorni preferiti gia' avuti: chi chiede lo stesso giorno gira (22/12/2026)
  const prefSaldo = new Map(args.nuove?.prefSaldo ?? []);
  // chi puo' aprire e chiudere (16/11/2026): aperture, chiusure e giorni gia' messi nelle settimane del mese
  const chiaviViste = new Map<string, ContoChiavi>();

  // 3. Le settimane.
  const turni: Turno[] = [];
  const straordinariTurni = new Map<Turno, number>();
  for (const lun of settimane) {
    const date = giorniDellaSettimana(lun).filter(nelMese);
    const gg = giorniMese.filter((g) => date.includes(g.data));
    const candidatiBase: PersonaTurni[] = contrattuali.map((p) => ({
      id: p.id,
      ore: orePersona(p, lun),
      nonDisponibile: new Set([...p.nonDisponibile, ...date.filter((d) => libero(p.id, d))]),
      saldoOre: p.saldoOre ?? 0,
      fasce: p.fasce,
    }));
    // Le trasferte verso questo negozio contano come presenza: si aggiungono alla
    // lista come turni fissi (nessun passo li modifica, non sono di chi pianifichiamo)
    // e si tolgono alla fine della settimana.
    const fissiEsterni = (args.fissi ?? []).filter((t) => date.includes(t.data));
    // La Sede è un ufficio (Patrizio, 18/12/2026): niente regole dei negozi. Ognuno lavora tutti i giorni
    // aperti in cui è disponibile, con le ore di contratto divise in parti uguali (`turniUfficio`).
    if (regole.ufficio) {
      turni.push(...turniUfficio({
        giorni: gg, persone: candidatiBase, regole, fissi: fissiEsterni,
        oreSettimana: (id) => contrattuali.find((p) => p.id === id)?.oreSettimana ?? 0,
      }));
      continue;
    }
    // Il lunedì fisso (Patrizio, 27/11/2026): due persone, una apre e fa fino alle 18, l'altra entra alle
    // 12 e chiude; chi apre non ha chiuso la domenica prima. I due turni si scelgono qui e da qui in poi
    // sono turni fissi: nessun altro lavora quel lunedì. Se il lunedì ha già turni fissi (a mano,
    // pubblicati, trasferte) o non ci sono due persone che li possano fare, si pianifica come prima.
    const lunG = gg.find((g) => giornoIso(g.data) === 1);
    let lunFissi: Turno[] = [];
    if (lunG && eLunediFisso(lunG, regole) && !fissiEsterni.some((t) => t.data === lunG.data)) {
      const dom = new Date(Date.parse(`${lunG.data}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);
      // anche i turni fissi della domenica (a mano, pubblicati, trasferte) dicono chi ha chiuso
      const chiusoDomenica = nelMese(dom) ? chiHaChiuso([...turni, ...(args.fissi ?? [])], dom) : (args.chiusiDomenicaPrima?.get(dom) ?? new Set<string>());
      // giorni gia' fissati nella settimana (turni fissi e giorni lavorati nell'altro mese): niente settimo giorno
      const giorniLavorati = new Map(candidatiBase.map((c) => [c.id,
        new Set(fissiEsterni.filter((t) => t.employeeId === c.id).map((t) => t.data)).size
        + giorniDellaSettimana(lun).filter((d) => !nelMese(d) && (args.oreFuoriMese?.get(c.id)?.get(d) ?? 0) > 0).length]));
      lunFissi = scegliLunedi({
        g: lunG, persone: candidatiBase, regole,
        guida: { responsabile: args.nuove?.responsabile ?? null, vice: args.nuove?.vice ?? null },
        chiavi: args.nuove?.chiavi, chiusoDomenica, lunediPrima: lunediVisti, riposi: args.nuove?.riposi, prefSaldo, giornoLibero: giorniLiberi, giorniLavorati,
      }) ?? [];
    }
    // Le ore restano quelle della settimana: tutti i passi contano da soli i turni fissi di una persona
    // contro il suo contratto (revisore, 27/11/2026: togliendole anche qui si contavano due volte).
    // Il lunedì fisso non è disponibile per nessuno: i due turni ci sono già.
    const lunFisso = lunFissi.length && lunG ? lunG.data : null;
    const candidatiOtt: PersonaTurni[] = lunFisso ? candidatiBase.map((c) => ({ ...c, nonDisponibile: new Set([...c.nonDisponibile, lunFisso]) })) : candidatiBase;
    const candidati: PersonaTurni[] = candidatiOtt;
    const fissiSett = [...fissiEsterni, ...lunFissi];
    let esito = [...proponiSettimana({ giorni: gg, persone: candidati, regole, fissi: fissiSett }).turni, ...fissiSett];
    // Le ore di contratto che il traffico non chiede restano da assegnare: ferie,
    // permessi o turni li decide l'HR (Patrizio, 29/10/2026), niente turni in piu' automatici.
    const base = gg.map((g) => ({ ...g, fabbisogno: g.fabbisogno.map(() => 1) }));
    // La riserva a chiamata copre i buchi che restano, fino a 8 ore al giorno.
    const disponibiliRiserva = riserva.filter((p) => date.some((d) => !p.nonDisponibile.has(d)))
      .map((p) => (lunFisso ? { ...p, nonDisponibile: new Set([...p.nonDisponibile, lunFisso]) } : p));
    if (disponibiliRiserva.length && oreScoperte(gg, esito) > 0) {
      const perRitocco: PersonaTurni[] = disponibiliRiserva.map((p) => ({ id: p.id, ore: regole.turnoMaxOre * regole.giorniLavoroMax, nonDisponibile: p.nonDisponibile, fasce: p.fasce }));
      esito = ritoccaScoperture(gg, esito, [], perRitocco, regole, undefined, new Set(disponibiliRiserva.map((p) => p.id)));
    }
    // Regola fissa (Patrizio, 21/10/2026): comanda l'orario del negozio, mai
    // una mezz'ora di apertura senza nessuno. MODA decide dove servono la seconda
    // e la terza persona, ma non a costo di lasciare il negozio vuoto.
    // Settimana a cavallo di due mesi: le ore proporzionate ai pochi giorni di
    // questo mese possono non bastare a coprire l'orario; per la sola copertura
    // minima si arriva fino a un turno pieno al giorno, dentro il contratto della settimana.
    const perCopertura: PersonaTurni[] = date.length >= 7 ? candidati : candidati.map((c) => {
      const p = contrattuali.find((x) => x.id === c.id);
      return { ...c, ore: Math.max(c.ore, Math.min(p?.oreSettimana ?? 0, regole.turnoMaxOre * date.length)) };
    });
    const riservaCopertura = disponibiliRiserva.map((p) => ({ id: p.id, ore: regole.turnoMaxOre * regole.giorniLavoroMax, nonDisponibile: p.nonDisponibile, fasce: p.fasce }));
    esito = copriOrarioMinimo(base, esito, perCopertura, riservaCopertura, regole);
    // Il sabato o la domenica liberi si danno «solo quando possibile»: se il negozio
    // resterebbe vuoto, il libero di questa settimana salta e quelle persone tornano disponibili.
    const liberiSett = date.filter((d) => (weekendLiberi.get(d) ?? []).length);
    if (liberiSett.length && oreScoperte(base, esito) > 0) {
      const senzaLiberi = perCopertura.map((c) => {
        const p = contrattuali.find((x) => x.id === c.id);
        return { ...c, nonDisponibile: new Set([...(p?.nonDisponibile ?? []), ...(lunFisso ? [lunFisso] : [])]) };
      });
      esito = copriOrarioMinimo(base, esito, senzaLiberi, riservaCopertura, regole);
      for (const d of liberiSett) {
        const restano = (weekendLiberi.get(d) ?? []).filter((id) => !esito.some((t) => t.employeeId === id && t.data === d));
        if (restano.length) weekendLiberi.set(d, restano); else weekendLiberi.delete(d);
      }
    }
    // Mai un giorno con una persona sola (Patrizio, 28/10/2026).
    {
      const fissiRefSett = new Set(fissiSett);
      esito = [...almenoDuePersone(base, esito.filter((t) => !fissiRefSett.has(t)), perCopertura, riservaCopertura, regole, fissiSett), ...fissiSett];
    }
    // Rete di sicurezza (regola 3, comanda l'orario): se qualche passo ha lasciato
    // una mezz'ora vuota, la copertura minima ripassa sulla settimana.
    if (oreScoperte(base, esito) > 0) esito = copriOrarioMinimo(base, esito, perCopertura, riservaCopertura, regole);
    // Le ore di contratto ancora libere vanno dove manca qualcuno (Brugnato, novembre
    // 2026: ore da assegnare e una persona sola dalle 17 alle 19 tutti i giorni).
    // Il ritocco allunga o sposta i turni solo se le ore scoperte calano, entro il
    // contratto; poi la copertura minima ricontrolla che non resti vuoto niente.
    if (oreScoperte(gg, esito) > 0) {
      const fissiRefSett = new Set(fissiSett);
      esito = [...ritoccaScoperture(gg, esito.filter((t) => !fissiRefSett.has(t)), fissiSett, candidati, regole), ...fissiSett];
      if (oreScoperte(base, esito) > 0) esito = copriOrarioMinimo(base, esito, perCopertura, riservaCopertura, regole);
    }
    // Due turni invece di tre dove le fasce restano coperte (Patrizio, 30/10/2026).
    {
      const fissiRefSett = new Set(fissiSett);
      esito = [...dueTurniInveceDiTre(gg, esito.filter((t) => !fissiRefSett.has(t)), candidati, regole, fissiSett), ...fissiSett];
    }
    // Sposta un turno e allunga quello di una collega con ore libere (Patrizio, 02/11/2026).
    if (oreScoperte(gg, esito) > 0) {
      const fissiRefSett = new Set(fissiSett);
      esito = [...spostaEAllunga(gg, esito.filter((t) => !fissiRefSett.has(t)), candidati, regole, fissiSett), ...fissiSett];
    }
    // Le ore liberate dai due passi sopra (turni uniti, turni accorciati) tornano
    // dove manca qualcuno (Patrizio, 02/11/2026, Barberino giovedi' 19/11: una
    // persona sola dalle 16 alle 18 con Suzzi a 5 ore e mezza dal contratto).
    if (oreScoperte(gg, esito) > 0) {
      const fissiRefSett = new Set(fissiSett);
      esito = [...ritoccaScoperture(gg, esito.filter((t) => !fissiRefSett.has(t)), fissiSett, candidati, regole), ...fissiSett];
      if (oreScoperte(base, esito) > 0) esito = copriOrarioMinimo(base, esito, perCopertura, riservaCopertura, regole);
    }
    // «Nessun sabato né domenica liberi» vuol dire che nel weekend lavorano tutti
    // (Patrizio, 11/11/2026, Roma Soratte): chi resta senza turno il sabato o la
    // domenica ci porta un suo turno feriale della stessa settimana.
    if (args.regola === 'nessuno') {
      const fissiRefSett = new Set(fissiSett);
      esito = [...weekendSenzaRiposi(gg, esito.filter((t) => !fissiRefSett.has(t)), candidati, regole, fissiSett), ...fissiSett];
    }
    // Poi, se ammessi, gli straordinari di chi ha un contratto: prima la
    // riserva (ore normali), poi le ore in piu' dei titolari.
    const straordDi = (id: string) => args.straordinariPersona?.get(id) ?? args.straordinariSettimana ?? 0;
    if (candidati.some((c) => straordDi(c.id) > 0) && oreScoperte(gg, esito) > 0) {
      const conExtra: PersonaTurni[] = candidati.map((c) => ({ ...c, ore: c.ore + straordDi(c.id) * date.length / 7 }));
      const ids = new Set(conExtra.map((c) => c.id));
      const altri = esito.filter((t) => !ids.has(t.employeeId));
      esito = [...altri, ...ritoccaScoperture(gg, esito.filter((t) => ids.has(t.employeeId)), altri, conExtra, regole)];
    }
    // Ultimo passo (Patrizio, 11/11/2026): tutte le regole pesate insieme. Nel
    // weekend lavorano tutti, ognuno ha il suo giorno libero fisso, le coppie dei
    // feriali cambiano, il lunedi' c'e' la responsabile o la vice; con «ore fino al
    // contratto» le ore libere vanno in turno. Mai peggio di quello che c'era.
    if (!args.rapido) {
      const fissiRefSett = new Set(fissiSett);
      const nuoveSett: RegoleNuove = {
          giornoLibero: giorniLiberi, guida, coppiePrima: coppieViste, riempiContratto: !!regole.riempiContratto,
          lunediPrima: lunediVisti, prefSaldo,
          // giorni caldi, apertura e chiusura fra responsabile e vice, riposi e straordinari pari: le
          // scelte del negozio (12/11/2026). Dove sono spente l'oggetto e' vuoto e resta tutto com'era.
          // In simulazione (fabbisogno fisso o straordinari scelti) gli straordinari li decidono le ipotesi.
          ...sceltePerLaSettimana({
            giorni: gg, regole, responsabile: args.nuove?.responsabile ?? null, vice: args.nuove?.vice ?? null,
            riposi: args.nuove?.riposi, giorniFuori: 7 - date.length,
            simulazione: !!args.fabbisognoFisso || !!args.straordinariPersona || args.straordinariSettimana != null,
          }),
          // i giorni gia' lavorati nei giorni dell'altro mese della stessa settimana contano nel massimo
          giorniGia: new Map(candidati.map((c) => [c.id, giorniDellaSettimana(lun).filter((d) => !nelMese(d) && (args.oreFuoriMese?.get(c.id)?.get(d) ?? 0) > 0).length])),
          ...(args.nuove?.chiavi ? { chiavi: { ...args.nuove.chiavi, prima: chiaviViste } } : {}),
          // giorni in cui una collega e' in ferie a giornata: le altre lavorano tutte (Patrizio, 01/12/2026)
          giorniFerie: new Set(gg.map((g) => g.data).filter((d) => contrattuali.some((p) => p.nonDisponibile.has(d) && (p.oreFerie.get(d) ?? 0) > 0))),
      };
      esito = [...ottimizzaSettimana(gg, esito.filter((t) => !fissiRefSett.has(t)), candidatiOtt, regole, nuoveSett, fissiSett), ...fissiSett];
      // riposi equilibrati (30/11/2026): chi ha meno del minimo passa un turno a chi ne ha di piu', se il conto scende
      esito = [...riequilibraRiposi(gg, esito.filter((t) => !fissiRefSett.has(t)), candidatiOtt, regole, nuoveSett, fissiSett), ...fissiSett];
      // nei giorni di ferie di una collega nessun riposo, se il conto lo regge (Patrizio, 01/12/2026)
      esito = [...nienteRiposoInFerie(gg, esito.filter((t) => !fissiRefSett.has(t)), candidatiOtt, regole, nuoveSett, fissiSett), ...fissiSett];
      for (const [k, n] of coppieFeriali(esito)) coppieViste.set(k, (coppieViste.get(k) ?? 0) + n);
      if (args.nuove?.chiavi) contaChiavi(chiaviViste, gg, esito, args.nuove.chiavi);
      if (date.includes(lun)) { const k = coppiaDelGiorno(esito, lun); if (k) lunediVisti.unshift(k); }
    }
    // Le frazioni di persona che MODA chiede ancora: ore aggiunte ai turni di chi e' gia' in negozio
    // e ha ore di contratto libere (Patrizio, 30/11/2026). Dopo l'ultimo passo, che le toglierebbe.
    if (!args.fabbisognoFisso) {
      const fissiRefSett = new Set(fissiSett);
      esito = [...allungaVersoModa(gg, esito.filter((t) => !fissiRefSett.has(t)), candidatiOtt, regole, fissiSett), ...fissiSett];
    }
    // Nel weekend lavorano tutte, anche oltre il contratto, con le ore recuperate nei feriali (Patrizio, 28/12/2026)
    {
      const fissiRefSett = new Set(fissiSett);
      // i giorni gia' lavorati: quelli dell'altro mese e le trasferte della settimana
      const giorniGia = new Map(candidatiOtt.map((c) => {
        const p = contrattuali.find((x) => x.id === c.id);
        return [c.id, giorniDellaSettimana(lun).filter((d) => (!nelMese(d) && (args.oreFuoriMese?.get(c.id)?.get(d) ?? 0) > 0) || (nelMese(d) && (p?.oreTrasferta?.get(d) ?? 0) > 0)).length];
      }));
      const giorniFerie = new Set(gg.map((g) => g.data).filter((d) => contrattuali.some((p) => p.nonDisponibile.has(d) && (p.oreFerie.get(d) ?? 0) > 0)));
      esito = [...weekendLavoranoTutte(gg, esito.filter((t) => !fissiRefSett.has(t)), candidatiOtt, regole, fissiSett, giorniGia, giorniFerie), ...fissiSett];
    }
    // Rete di sicurezza: nessun turno fuori dagli accordi della scheda.
    const fissiRef = new Set(fissiSett);
    // e nessun turno proposto che cominci o finisca nella chiusura di meta' giornata (446)
    let dellaSettimana = applicaChiusure(gg, rispettaFasce(esito.filter((t) => !fissiRef.has(t)), args.persone, regole), regole);
    // Regola 3 come ultima parola (Patrizio, 30/11/2026: «il negozio non può rimanere scoperto [...] quell'errore
    // me lo dai solo se io, operatore, modifico un orario e mi sbaglio, ma non te che mi produci il turno da zero»).
    // Se dopo tutti i passi resta una mezz'ora di apertura senza nessuno, si copre anche oltre il contratto
    // (straordinario). Limiti: il riposo di legge (chi ha gia' 6 giorni non ne riceve un settimo), ferie e
    // accordi della scheda (nonDisponibile, fasce), e i turni fissi (a mano, pubblicati, lunedi' fisso, altro
    // mese), che contano come presenza ma non si toccano: passano con un id che nessuna persona ha.
    dellaSettimana = negozioMaiScoperto({
      base, turni: dellaSettimana, fissi: fissiSett, persone: perCopertura, riserva: riservaCopertura, regole,
      settimana: giorniDellaSettimana(lun), oreFuori: (id, d) => (!nelMese(d) ? args.oreFuoriMese?.get(id)?.get(d) ?? 0 : 0),
      oreInPiu: regole.turnoMaxOre * date.length,
    });
    dellaSettimana = applicaChiusure(gg, rispettaFasce(dellaSettimana, args.persone, regole), regole);
    turni.push(...dellaSettimana, ...lunFissi);
    aggiornaSaldo(prefSaldo, [...dellaSettimana, ...fissiSett], contrattuali.map((p) => p.id), (id, d) => candidatiBase.find((c) => c.id === id)?.nonDisponibile.has(d) ?? false);
    // pezzo di settimana con l'altro mese ancora da fare: la quota del pezzo e' quello che ci sta dentro
    if (pezzoLibero && date.length < 7 && !altroMesePianificato(lun)) {
      quotaPezzi.set(lun, new Map(contrattuali.map((p) => [p.id,
        [...dellaSettimana, ...fissiSett].filter((t) => t.employeeId === p.id && date.includes(t.data)).reduce((x, t) => x + oreLavorate(t), 0)
          + ferieSett(p, lun) + trasfSett(p, lun)])));
    }
    // Lo straordinario della settimana scritto sui turni dei giorni caldi, a ore e mezz'ore (12/11/2026):
    // nei negozi con i giorni caldi, non in simulazione (li' gli straordinari li decide chi simula).
    const forti = new Set(gg.filter((g) => !g.chiuso && (g.straordinariCaldo || (g.caldo && g.straordinari))).map((g) => g.data));
    if (forti.size && !args.fabbisognoFisso && !args.straordinariPersona && args.straordinariSettimana == null) {
      const contratto = new Map(candidatiOtt.map((c) => [c.id, c.ore - fissiSett.filter((f) => f.employeeId === c.id).reduce((a, f) => a + oreLavorate(f), 0)]));
      for (const [t, ore] of ripartisciStraordinari(dellaSettimana, contratto, forti)) straordinariTurni.set(t, ore);
    }
  }

  quote.clear(); // le quote dei pezzi di settimana ora sono quelle pianificate
  const persone: EsitoPianoMese['persone'] = {};
  for (const p of args.persone) {
    const pianificate = turni.filter((t) => t.employeeId === p.id).reduce((a, t) => a + oreLavorate(t), 0);
    const contratto = p.oreSettimana == null ? 0 : settimane.reduce((a, lun) => a + orePersona(p, lun), 0);
    const contrattoMese = p.oreSettimana == null ? 0 : settimane.reduce((a, lun) => a + contrattoSett(p, lun), 0);
    const ferie = args.giorni.filter((g) => nelMese(g.data) && !g.chiuso && servizioDi(p)(g.data)).reduce((a, g) => a + (p.oreFerie.get(g.data) ?? 0), 0);
    const settimanePiene = settimane.filter((lun) => {
      const date = giorniDellaSettimana(lun).filter(nelMese);
      return new Set(turni.filter((t) => t.employeeId === p.id && date.includes(t.data)).map((t) => t.data)).size >= Math.min(regole.giorniLavoroMax, date.length);
    }).length;
    // Le ore oltre il contratto si contano settimana per settimana (le ore
    // settimanali valgono sulla settimana intera): nelle settimane a cavallo del
    // mese sono «anticipo», nelle altre straordinario.
    const oltre = (lun: string) => {
      const date = giorniDellaSettimana(lun);
      const fatte = turni.filter((t) => t.employeeId === p.id && date.includes(t.data)).reduce((x, t) => x + oreLavorate(t), 0);
      return Math.max(0, fatte - orePersona(p, lun));
    };
    const anticipo = p.oreSettimana == null ? 0 : settimane.filter((l) => !giorniDellaSettimana(l).every(nelMese)).reduce((a, l) => a + oltre(l), 0);
    const straordinario = p.oreSettimana == null ? 0 : settimane.filter((l) => giorniDellaSettimana(l).every(nelMese)).reduce((a, l) => a + oltre(l), 0);
    persone[p.id] = {
      ferie,
      contrattoMese,
      anticipo,
      settimanePiene,
      contratto,
      pianificate,
      straordinario,
      weekendLiberi: [...weekendLiberi.values()].filter((ids) => ids.includes(p.id)).length,
      riserva: p.oreSettimana == null,
      trasferte: [...(p.oreTrasferta ?? new Map<string, number>())].filter(([d]) => nelMese(d) && servizioDi(p)(d)).reduce((a, [, h]) => a + h, 0),
      settimane: p.oreSettimana == null ? undefined : Object.fromEntries(settimane.map((l) => [l, contrattoSett(p, l)])),
    };
  }
  const presenti = [...turni, ...(args.fissi ?? [])];
  const scoperture = giorniMese.flatMap((g) => scopertureDelGiorno(g, presenti));
  // Il mese settimana per settimana: dove mancano le ore e perche'.
  const riepilogoSettimane: SettimanaPiano[] = settimane.map((lun) => {
    const date = giorniDellaSettimana(lun).filter(nelMese);
    const gn = giorniNecessari.filter((g) => date.includes(g.data));
    const contratto = contrattuali.reduce((a, p) => a + contrattoSett(p, lun), 0);
    const ferie = contrattuali.reduce((a, p) => a + ferieSett(p, lun), 0);
    // Necessarie e sotto MODA senza arrotondare (Patrizio, 29/10/2026): 3,53
    // persone con 3 in negozio sono mezza persona che manca, non una.
    const necessarie = gn.reduce((a, g) => a + (g.chiuso ? 0 : (g.esatto ?? g.fabbisogno).reduce((x, y) => x + y, 0)), 0) * SLOT_MINUTI / 60;
    const scoperte = oreSottoModa(gn, presenti);
    const pianificate = turni.filter((t) => date.includes(t.data)).reduce((a, t) => a + oreLavorate(t), 0);
    const coperte = necessarie - scoperte;
    const nonUsate = contrattuali.reduce((a, p) => {
      const fatte = turni.filter((t) => t.employeeId === p.id && date.includes(t.data)).reduce((x, t) => x + oreLavorate(t), 0);
      return a + Math.max(0, orePersona(p, lun) - fatte);
    }, 0);
    return {
      lunedi: lun, dal: date[0], al: date[date.length - 1],
      necessarie, contratto, ferie, disponibili: Math.max(0, contratto - ferie),
      pianificate, coperte, inPiu: Math.max(0, pianificate - coperte), nonUsate, scoperte,
    };
  });
  const senzaRiposo: { employeeId: string; lunedi: string }[] = [];
  for (const lun of settimane) {
    const tutta = giorniDellaSettimana(lun);
    const date = tutta.filter(nelMese);
    for (const p of args.persone) {
      const lavorati = new Set([...turni, ...(args.fissi ?? [])].filter((t) => t.employeeId === p.id && date.includes(t.data)).map((t) => t.data)).size;
      const gia = tutta.filter((d) => !nelMese(d) && (args.oreFuoriMese?.get(p.id)?.get(d) ?? 0) > 0).length;
      if (senzaRiposoDiLegge(date.length, lavorati, gia)) senzaRiposo.push({ employeeId: p.id, lunedi: lun });
    }
  }
  return {
    senzaRiposo,
    turni: turni.sort((a, b) => a.data.localeCompare(b.data) || a.inizio.localeCompare(b.inizio)),
    weekendLiberi,
    scoperture,
    oreScoperte: riepilogoSettimane.reduce((a, x) => a + x.scoperte, 0),
    settimane: riepilogoSettimane,
    necessari: giorniNecessari,
    giorni: giorniMese,
    persone,
    oreRiserva: riserva.reduce((a, p) => a + persone[p.id].pianificate, 0),
    giorniLiberi,
    straordinariTurni,
  };
}
