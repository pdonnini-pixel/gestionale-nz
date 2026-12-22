// Il giro del piano turni fra l'azienda e la referente del negozio (Patrizio, 03/12/2026,
// migration 531). L'azienda manda il piano scelto del mese; la referente lo cambia su una
// copia dal telefono del negozio, con il suo PIN, e lo rinvia vedendo le regole non
// rispettate; l'azienda approva o rifiuta ogni modifica; la referente pubblica.
//
// Il telefono del negozio non legge orari, traffico MODA, ferie e regole del negozio (le
// tabelle sono chiuse all'account di cassa). Per questo, quando l'azienda manda il piano, il
// gestionale fotografa qui il CONTESTO del mese: i giorni con il fabbisogno MODA gia'
// calcolato, le persone con le ore di contratto e i giorni in cui non possono lavorare, le
// regole del negozio. Con il contesto la pagina della referente calcola gli stessi avvisi
// del piano settimanale (derogheSettimana, ore sotto MODA, straordinario), senza leggere
// altro. Tutto qui dentro deve stare in JSON: niente Map e niente Set nel contesto.

import {
  copertura, coperturaLorda, giornoIso, giorniDellaSettimana, lunediDi, mancanza, oreLavorate, contoSettimana, oreEMinuti, pausaMinimaPerPresenza, minuti, hhmm,
  REGOLE_DEFAULT, type GiornoPiano, type PersonaTurni, type RegoleTurni, type Turno,
} from './turni';
import { applicaServizi } from './serviziNegozio';
import { contrattoDellaSettimana, fabbisognoDaTraffico, servizioNellaSettimana, tettoDelLunedi } from './pianoMensile';
import { derogheSettimana, sceltePerLaSettimana, coppieDeiLunedi, type Deroga } from './ottimizzaTurni';

/** Una persona del piano, come la vede il giro. */
export interface PersonaGiro {
  id: string;
  nome: string;
  /** ore settimanali di contratto (null = a chiamata) */
  oreSett: number | null;
  /** giorni del mese in cui non puo' lavorare qui (fuori servizio, altro negozio, ferie a giornata, trasferta, accordi) */
  nonDisponibile: string[];
  /** ore di ferie e permessi approvati, per giorno */
  ferieOre: Record<string, number>;
  /** ore di trasferta, per giorno */
  trasfOre: Record<string, number>;
  /** ore gia' nei turni dei giorni dell'altro mese delle settimane a cavallo, per giorno */
  oreFuori: Record<string, number>;
  /** giorni del mese in cui la persona non e' in servizio in questo negozio (22/12/2026; i giri di prima non li hanno) */
  fuoriServizio?: string[];
  /** solo nei giri della Sede spediti fino al 22/12/2026: i festivi chiusi dei feriali. Ora si leggono dai giorni chiusi */
  festeOre?: Record<string, number>;
}

/** Il contesto del mese, fotografato all'invio. */
export interface ContestoGiro {
  versione: 1;
  mese: string; // YYYY-MM
  /** i giorni del mese, con il fabbisogno (MODA o fasce) gia' calcolato */
  giorni: GiornoPiano[];
  regole: RegoleTurni;
  persone: PersonaGiro[];
  guida: { responsabile: string | null; vice: string | null };
  /** giorno libero deciso a mano (1-7) */
  giornoLibero: Record<string, number>;
  riposi?: { preferiti: Record<string, number[]>; mai: Record<string, number[]> };
  /** coppie dei lunedi' prima del mese, dalla piu' recente (lunedi' a due) */
  lunediPrima: string[];
  chiavi?: { apre: string[]; chiude: string[] };
  /** i giorni a negozio chiuso dell'altro mese nelle settimane a cavallo (22/12/2026; i giri di prima non li hanno) */
  chiusiFuori?: string[];
  /** i turni che valgono nei giorni dell'altro mese delle settimane a cavallo, per vederli in grigio
   * come nel piano del mese (Patrizio, 22/12/2026; i giri di prima hanno solo le ore, in oreFuori) */
  turniFuori?: TurnoGiro[];
  /** da dove viene il fabbisogno, in parole */
  fonte: string;
}

/** Un turno del giro: come in shifts, con gli orari HH:MM. */
export interface TurnoGiro {
  employee_id: string;
  data: string;
  inizio: string;
  fine: string;
  pausa_minuti: number;
  stato?: string;
}

/**
 * Quanto pesa un avviso (Patrizio, 04/12/2026): «grave» va sistemato (negozio vuoto, ore della
 * settimana diverse dal contratto, nessun riposo...), «avviso» e' una regola del negozio non
 * rispettata, «facoltativo» e' una preferenza che l'azienda puo' non concedere (il riposo
 * preferito quando la persona ha gia' un altro riposo nella settimana).
 */
export type LivelloAvviso = 'grave' | 'avviso' | 'facoltativo';

/** Un avviso del giro: una regola non rispettata, con il giorno e la persona se ci sono. */
export interface AvvisoGiro {
  regola: Deroga['regola'] | 'sotto_moda' | 'straordinario' | 'scoperto' | 'ferie' | 'ore_contratto';
  data: string | null;
  employeeId: string | null;
  /** lunedi' della settimana dell'avviso */
  settimana: string;
  testo: string;
  /** assente negli avvisi salvati prima del 04/12/2026: vale quello della regola (livelloDi) */
  livello?: LivelloAvviso;
}

const GRAVI = new Set<AvvisoGiro['regola']>(['scoperto', 'vuoto', 'una_sola', 'troppi_giorni', 'ore_contratto', 'ferie']);
export const livelloDi = (a: AvvisoGiro): LivelloAvviso => a.livello ?? (GRAVI.has(a.regola) ? 'grave' : 'avviso');
const PESO: Record<LivelloAvviso, number> = { grave: 0, avviso: 1, facoltativo: 2 };
/** Prima i gravi, poi gli avvisi, poi i facoltativi; dentro, per giorno. */
export function inOrdine(avvisi: AvvisoGiro[]): AvvisoGiro[] {
  return [...avvisi].sort((a, b) => PESO[livelloDi(a)] - PESO[livelloDi(b)] || (a.data ?? a.settimana).localeCompare(b.data ?? b.settimana));
}

const mappa = <T>(r: Record<string, T> | undefined): Map<string, T> => new Map(Object.entries(r ?? {}));
const oggetto = <T>(m: Map<string, T> | undefined): Record<string, T> => Object.fromEntries(m ?? []);
const somma = (r: Record<string, number>, date: string[]) => date.reduce((a, d) => a + Number(r[d] ?? 0), 0);

export const chiaveGiorno = (employeeId: string, data: string) => `${employeeId}|${data}`;

export function versoTurno(t: TurnoGiro): Turno {
  return { employeeId: t.employee_id, data: t.data, inizio: t.inizio.slice(0, 5), fine: t.fine.slice(0, 5), pausaMinuti: Number(t.pausa_minuti ?? 0) };
}

/**
 * Costruisce il contesto del mese da mandare con il piano. Il fabbisogno si calcola come nel
 * piano settimanale: settimana per settimana, con al massimo le persone disponibili quel giorno.
 */
export function costruisciContesto(args: {
  mese: string;
  dateMese: string[];
  /** giorni di orari e fasce (costruisciGiorni) che coprono almeno il mese */
  giorniBase: GiornoPiano[];
  /** traffico MODA atteso per giorno (vuoto = negozio senza traffico: comandano le fasce) */
  atteso: Map<string, number[]>;
  extra: Map<string, number>;
  regole: RegoleTurni;
  persone: { id: string; nome: string; oreSett: number | null; nonDisponibile: Set<string>; ferieOre: Map<string, number>; trasfOre: Map<string, number>; fuoriServizio?: string[] }[];
  oreFuoriMese: Map<string, Map<string, number>>;
  guida: { responsabile: string | null; vice: string | null };
  giornoLibero: Map<string, number>;
  riposi?: { preferiti: Map<string, number[]>; mai: Map<string, number[]> };
  lunediPrima: string[];
  chiavi?: { apre: Set<string>; chiude: Set<string> };
  fonte: string;
  turniFuori?: TurnoGiro[];
}): ContestoGiro {
  const nelMese = new Set(args.dateMese);
  const base = args.giorniBase.filter((g) => nelMese.has(g.data));
  const settimane = [...new Set(args.dateMese.map(lunediDi))];
  // i giorni delle settimane intere del mese: le ferie e i festivi dell'altro mese contano nelle
  // ore della settimana a cavallo, come nel piano del mese dell'HR (22/12/2026)
  const nelleSettimane = new Set(settimane.flatMap(giorniDellaSettimana));
  const giorni: GiornoPiano[] = [];
  for (const lun of settimane) {
    const date = giorniDellaSettimana(lun).filter((d) => nelMese.has(d));
    const gg = base.filter((g) => date.includes(g.data));
    if (!args.atteso.size) { giorni.push(...gg.map((g) => applicaServizi(tettoDelLunedi(g, args.regole), args.regole.servizi))); continue; }
    const maxP = new Map(date.map((d) => [d, args.persone.filter((p) => (p.oreSett ?? 0) > 0 && !p.nonDisponibile.has(d)).length]));
    giorni.push(...fabbisognoDaTraffico(gg, args.atteso, args.regole, maxP, args.extra));
  }
  return {
    versione: 1,
    mese: args.mese,
    giorni,
    regole: args.regole,
    persone: args.persone.map((p) => ({
      id: p.id, nome: p.nome, oreSett: p.oreSett,
      nonDisponibile: [...p.nonDisponibile].filter((d) => nelMese.has(d)).sort(),
      ferieOre: oggetto(new Map([...p.ferieOre].filter(([d]) => nelleSettimane.has(d)))),
      trasfOre: oggetto(new Map([...p.trasfOre].filter(([d]) => nelMese.has(d)))),
      oreFuori: oggetto(args.oreFuoriMese.get(p.id)),
      ...(p.fuoriServizio?.length ? { fuoriServizio: p.fuoriServizio } : {}),
    })),
    guida: args.guida,
    giornoLibero: oggetto(args.giornoLibero),
    ...(args.riposi ? { riposi: { preferiti: oggetto(args.riposi.preferiti), mai: oggetto(args.riposi.mai) } } : {}),
    lunediPrima: args.lunediPrima,
    ...(args.chiavi ? { chiavi: { apre: [...args.chiavi.apre], chiude: [...args.chiavi.chiude] } } : {}),
    chiusiFuori: (() => {
      return args.giorniBase.filter((g) => g.chiuso && !nelMese.has(g.data) && nelleSettimane.has(g.data)).map((g) => g.data).sort();
    })(),
    ...(args.turniFuori ? { turniFuori: (() => {
      const chi = new Set(args.persone.map((p) => p.id));
      return args.turniFuori.filter((t) => nelleSettimane.has(t.data) && !nelMese.has(t.data) && chi.has(t.employee_id))
        .map((t) => ({ employee_id: t.employee_id, data: t.data, inizio: t.inizio.slice(0, 5), fine: t.fine.slice(0, 5), pausa_minuti: t.pausa_minuti ?? 0 }));
    })() } : {}),
    fonte: args.fonte,
  };
}

/** Le settimane del mese (lunedi' e giorni del mese di quella settimana). */
export function settimaneDelMese(ctx: ContestoGiro): { lunedi: string; date: string[] }[] {
  const date = ctx.giorni.map((g) => g.data).sort();
  const lunedi = [...new Set(date.map(lunediDi))];
  return lunedi.map((l) => ({ lunedi: l, date: giorniDellaSettimana(l).filter((d) => date.includes(d)) }));
}

type ContestoOre = Pick<ContestoGiro, 'giorni' | 'regole' | 'chiusiFuori'>;

/** I giorni a negozio chiuso, anche quelli dell'altro mese nelle settimane a cavallo. */
function giorniChiusi(p: PersonaGiro, ctx?: ContestoOre): Set<string> {
  return new Set([...(ctx?.giorni.filter((g) => g.chiuso).map((g) => g.data) ?? []), ...(ctx?.chiusiFuori ?? []), ...Object.keys(p.festeOre ?? {})]);
}

const servizioDelGiro = (p: PersonaGiro, dateMese: string[]) => servizioNellaSettimana([...dateMese].sort(), (d) => !p.fuoriServizio?.includes(d));

/** Ferie e permessi della settimana, senza quelli che cadono in un giorno chiuso (lo toglie gia' il contratto). */
function oreFerieSettimana(p: PersonaGiro, settimana: string[], ctx?: ContestoOre): number {
  const chiusi = giorniChiusi(p, ctx);
  return somma(p.ferieOre ?? {}, settimana.filter((d) => !chiusi.has(d)));
}

/**
 * Il conto della settimana di una persona, lo stesso del piano del mese (`contrattoDellaSettimana`,
 * `contoSettimana`): contratto meno giorni chiusi e fuori servizio, ferie, trasferte e ore gia' fatte
 * nell'altro mese. Il 1° gennaio 2027 a Barberino 35 ore ne lasciano 29 e mezza (Lilian, 22/12/2026).
 */
function contoDellaPersona(p: PersonaGiro, lunedi: string, dateMese: string[], ctx?: ContestoOre) {
  const settimana = giorniDellaSettimana(lunedi);
  const qui = settimana.filter((d) => dateMese.includes(d));
  const fuori = settimana.filter((d) => !dateMese.includes(d));
  const regole = { ...REGOLE_DEFAULT, ...(ctx?.regole ?? {}) };
  const inServizio = servizioDelGiro(p, dateMese);
  const { contratto, chiuse } = contrattoDellaSettimana(p.oreSett ?? 0, settimana, giorniChiusi(p, ctx), regole, inServizio);
  // solo i giorni in servizio: gli altri non sono nel contratto
  const tolte = oreFerieSettimana(p, settimana.filter(inServizio), ctx) + somma(p.trasfOre ?? {}, qui.filter(inServizio)) + somma(p.oreFuori ?? {}, fuori.filter(inServizio));
  return { ...contoSettimana(contratto, chiuse, tolte, regole), fuoriServizio: (p.oreSett ?? 0) - contratto };
}

/** Ore di contratto che restano da lavorare nella settimana, alla mezz'ora. */
export function oreDisponibiliSettimana(p: PersonaGiro, lunedi: string, dateMese: string[], ctx?: ContestoOre): number {
  return p.oreSett == null ? 0 : contoDellaPersona(p, lunedi, dateMese, ctx).resto;
}

/** La pausa per un turno scritto a mano: la piu' corta che rispetta le regole del negozio. */
export function pausaDelTurno(inizio: string, fine: string, regole: RegoleTurni = REGOLE_DEFAULT): number {
  return pausaMinimaPerPresenza(minuti(fine) - minuti(inizio), regole);
}

const NOMI_GIORNO = ['', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
export const giornoInParole = (d: string) => `${NOMI_GIORNO[giornoIso(d)]} ${Number(d.slice(8))}`;

/** Le mezz'ore di apertura senza nessuno, come fasce «10:00-11:30». */
function buchi(g: GiornoPiano, turni: Turno[]): string[] {
  if (g.chiuso) return [];
  const c = copertura(g, turni);
  const out: string[] = [];
  let da: number | null = null;
  for (let i = 0; i <= c.length; i++) {
    const vuota = i < c.length && c[i] === 0 && !(g.chiusura && g.apre + i * 30 >= g.chiusura.dalle && g.apre + i * 30 < g.chiusura.alle);
    if (vuota && da == null) da = i;
    if (!vuota && da != null) { out.push(`${hhmm(g.apre + da * 30)}-${hhmm(g.apre + i * 30)}`); da = null; }
  }
  return out;
}

const oraCorta = (m: number) => `${Math.floor(m / 60)}${m % 60 ? `:${String(m % 60).padStart(2, '0')}` : ''}`;

/**
 * Le ore sotto MODA di un giorno come le scrive il piano del mese per l'HR (riga «In negozio»):
 * le ore, quante persone mancano al massimo e in quali orari. Stesso conto di oreSottoModa.
 */
export function sottoModaDelGiorno(g: GiornoPiano, turni: Turno[]): { ore: number; quanto: string; fasce: string[] } {
  const serve = g.esatto ?? g.fabbisogno;
  const lorda = coperturaLorda(g, turni);
  const manca = copertura(g, turni).map((c, i) => mancanza(serve[i] ?? 0, g.minimo?.[i], lorda[i], c));
  const ore = manca.reduce((a, x) => a + x, 0) / 2;
  const massimo = Math.max(0, ...manca);
  const mancano = Math.round(massimo);
  const quanto = massimo < 0.1 ? 'meno di 0,1 persone in più'
    : massimo < 0.95 ? `${massimo.toLocaleString('it-IT', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} persone in più`
    : `fino a ${mancano === 1 ? '1 persona' : `${mancano} persone`} in più`;
  const fasce: string[] = [];
  for (let i = 0; i < manca.length; i++) {
    if (manca[i] <= 0.01) continue;
    let j = i;
    while (j < manca.length && manca[j] > 0.01) j++;
    fasce.push(`${oraCorta(g.apre + i * 30)}-${oraCorta(g.apre + j * 30)}`);
    i = j;
  }
  return { ore, quanto, fasce };
}

/**
 * Le fasce del giorno in cui, rispetto a MODA, manca almeno una persona intera (da 0,95 in su, come
 * «fino a 1 persona» di sottoModaDelGiorno), e quante ne mancano al massimo, in parole.
 */
export function personeMancanti(g: GiornoPiano, turni: Turno[]): { quanto: string; fasce: string[] } {
  const serve = g.esatto ?? g.fabbisogno;
  const lorda = coperturaLorda(g, turni);
  const manca = copertura(g, turni).map((c, i) => mancanza(serve[i] ?? 0, g.minimo?.[i], lorda[i], c));
  const intera = (x: number) => x >= 0.95;
  const fasce: string[] = [];
  for (let i = 0; i < manca.length; i++) {
    if (!intera(manca[i])) continue;
    let j = i;
    while (j < manca.length && intera(manca[j])) j++;
    fasce.push(`${oraCorta(g.apre + i * 30)}-${oraCorta(g.apre + j * 30)}`);
    i = j;
  }
  // solo persone intere: 1,5 persone che mancano sono 1 persona (revisore, 22/12/2026)
  const n = Math.max(1, Math.floor(Math.max(0, ...manca) + 0.05));
  return { quanto: n === 1 ? 'manca 1 persona' : `mancano fino a ${n} persone`, fasce };
}

/**
 * Le ore della settimana di una persona rispetto al contratto (Patrizio, 04/12/2026): un 40 ore
 * non chiude a 39 e mezza; la mezz'ora che manca va in un turno o diventa un permesso che
 * l'azienda propone alla dipendente. Nei pezzi di settimana a cavallo di due mesi si giudica
 * solo se l'altro mese ha gia' turni di quella persona: se no il resto e' dei giorni dell'altro mese.
 */
export function oreMancantiSettimana(p: PersonaGiro, turni: Turno[], lunedi: string, dateMese: string[], ctx?: Pick<ContestoGiro, 'giorni' | 'regole' | 'chiusiFuori'>): number {
  if (p.oreSett == null || p.oreSett <= 0) return 0;
  const settimana = giorniDellaSettimana(lunedi);
  const qui = settimana.filter((d) => dateMese.includes(d));
  const fuori = settimana.filter((d) => !dateMese.includes(d));
  if (fuori.length && !fuori.some((d) => Number(p.oreFuori[d] ?? 0) > 0)) return 0;
  const fatte = turni.filter((t) => t.employeeId === p.id && qui.includes(t.data)).reduce((a, t) => a + oreLavorate(t), 0);
  // chi non e' in servizio per tutta la settimana (non ancora assunta, cessata, altro negozio) non ha ore da fare qui
  if (fatte <= 0 && qui.every((d) => p.nonDisponibile.includes(d) && !Number(p.ferieOre[d] ?? 0))) return 0;
  const manca = oreDisponibiliSettimana(p, lunedi, dateMese, ctx) - fatte;
  // stesso margine della pagina dell'HR: sotto il quarto d'ora e' «in linea»
  return manca > 0.25 ? manca : 0;
}

/**
 * Gli avvisi di una lista di turni sul contesto del mese: le regole del piano settimanale
 * (derogheSettimana), le mezz'ore senza nessuno, le ore sotto MODA giorno per giorno e lo
 * straordinario della settimana per persona. Le ferie approvate durante il giro si
 * aggiungono da fuori (avvisiFerie).
 */
export function avvisiDelGiro(ctx: ContestoGiro, turniGiro: TurnoGiro[], opz?: { sottoModaPersoneIntere?: boolean }): AvvisoGiro[] {
  const turni = turniGiro.map(versoTurno);
  const dateMese = ctx.giorni.map((g) => g.data);
  const regole = ctx.regole ?? REGOLE_DEFAULT;
  const preferiti = mappa(ctx.riposi?.preferiti);
  const mai = mappa(ctx.riposi?.mai);
  const riposiMotore = preferiti.size || mai.size ? { preferiti, mai } : undefined;
  const out: AvvisoGiro[] = [];
  for (const { lunedi, date } of settimaneDelMese(ctx)) {
    const giorni = ctx.giorni.filter((g) => date.includes(g.data));
    const delle = turni.filter((t) => date.includes(t.data));
    const fuori = giorniDellaSettimana(lunedi).filter((d) => !dateMese.includes(d));
    const persone: (PersonaTurni & { nome: string })[] = ctx.persone.filter((p) => (p.oreSett ?? 0) > 0).map((p) => ({
      id: p.id, nome: p.nome, ore: oreDisponibiliSettimana(p, lunedi, dateMese, ctx), nonDisponibile: new Set(p.nonDisponibile),
    }));
    // le coppie dei lunedi' prima di questa settimana: quelle del giro, poi quelle prima del mese
    const lunediPrima = [...coppieDeiLunedi(turni.filter((t) => t.data < lunedi)), ...ctx.lunediPrima];
    const giorniGia = new Map(ctx.persone.map((p) => [p.id, fuori.filter((d) => Number(p.oreFuori?.[d] ?? 0) > 0).length]));
    const deroghe = delle.length ? derogheSettimana({
      giorni, turni: delle, persone, regole,
      giornoLibero: regole.riposiMinSettimana != null ? undefined : mappa(ctx.giornoLibero),
      guida: ctx.guida,
      riposi: sceltePerLaSettimana({ giorni, regole, riposi: riposiMotore, giorniFuori: 7 - date.length }).riposi,
      lunediPrima,
      giorniGia,
      chiavi: ctx.chiavi ? { apre: new Set(ctx.chiavi.apre), chiude: new Set(ctx.chiavi.chiude) } : undefined,
    }) : [];
    for (const d of deroghe) {
      if (d.regola === 'vuoto') continue;
      // Il riposo preferito e' una facolta' dell'azienda, non un obbligo (Patrizio, 04/12/2026):
      // se la persona ha gia' un altro riposo nella settimana l'avviso e' solo facoltativo.
      const preferito = d.regola === 'giorno_libero' && d.data != null && d.employeeId != null
        && (preferiti.get(d.employeeId) ?? []).includes(giornoIso(d.data));
      const riposa = preferito && date.some((x) => !delle.some((t) => t.employeeId === d.employeeId && t.data === x));
      out.push({ regola: d.regola, data: d.data, employeeId: d.employeeId, settimana: lunedi, testo: d.testo, ...(riposa ? { livello: 'facoltativo' as const } : {}) });
    }
    for (const g of giorni) {
      if (g.chiuso) continue;
      const delGiorno = delle.filter((t) => t.data === g.data);
      const b = buchi(g, delGiorno);
      if (b.length) out.push({ regola: 'scoperto', data: g.data, employeeId: null, settimana: lunedi, testo: `${giornoInParole(g.data)}: negozio senza nessuno ${b.join(', ')}` });
      // alla referente il sotto MODA si segnala solo dove manca almeno una persona intera: le frazioni
      // («0,3 persone in più») non si possono coprire e la confondono (Patrizio, 22/12/2026); l'HR le vede tutte
      if (opz?.sottoModaPersoneIntere) {
        const pi = personeMancanti(g, delGiorno);
        if (pi.fasce.length) out.push({ regola: 'sotto_moda', data: g.data, employeeId: null, settimana: lunedi, testo: `${giornoInParole(g.data)}: sotto MODA, ${pi.quanto} ${pi.fasce.join(', ')}` });
        continue;
      }
      const sm = sottoModaDelGiorno(g, delGiorno);
      if (sm.ore > 0.25 + 1e-9) out.push({ regola: 'sotto_moda', data: g.data, employeeId: null, settimana: lunedi, testo: `${giornoInParole(g.data)}: sotto MODA ${oreEMinuti(sm.ore)} (${sm.quanto}) ${sm.fasce.join(', ')}` });
    }
    for (const p of ctx.persone) {
      if (p.oreSett == null) continue;
      const fatte = delle.filter((t) => t.employeeId === p.id).reduce((a, t) => a + oreLavorate(t), 0);
      // lo straordinario si conta a mezz'ore per difetto, come quello salvato sui turni e mostrato
      // nel piano del mese dell'HR; i minuti che avanzano sono «in più» (Patrizio, 22/12/2026)
      const straord = straordinarioAMezzore(fatte - oreDisponibiliSettimana(p, lunedi, dateMese, ctx));
      if (fatte > 0 && straord > 0) {
        out.push({ regola: 'straordinario', data: null, employeeId: p.id, settimana: lunedi, testo: `${p.nome}: settimana del ${Number(lunedi.slice(8))}/${Number(lunedi.slice(5, 7))}, ${oreEMinuti(straord)} di straordinario` });
      }
      const manca = oreMancantiSettimana(p, delle, lunedi, dateMese, ctx);
      // i conti si scrivono sulla settimana intera, come nel piano del mese dell'HR (22/12/2026)
      const fuoriP = somma(p.oreFuori ?? {}, giorniDellaSettimana(lunedi).filter((d) => !dateMese.includes(d)));
      if (manca > 0) {
        out.push({ regola: 'ore_contratto', data: null, employeeId: p.id, settimana: lunedi, testo: `${p.nome}: settimana del ${Number(lunedi.slice(8))}/${Number(lunedi.slice(5, 7))}, ${oreEMinuti(fatte + fuoriP)} su ${oreEMinuti(oreDisponibiliSettimana(p, lunedi, dateMese, ctx) + fuoriP)} da fare nella settimana: mancano ${oreEMinuti(manca)}, da mettere in un turno o da proporre come permesso` });
      }
    }
  }
  return out;
}

/** Le ferie approvate che cadono su un turno della lista, e quelle entrate nella copia durante il giro. */
export function avvisiFerie(ctx: ContestoGiro, turni: TurnoGiro[], ferie: { employee_id: string; data: string; tipo: string; ore?: number; proposta?: boolean }[], entrate: TurnoGiro[] = []): AvvisoGiro[] {
  const nome = (id: string) => ctx.persone.find((p) => p.id === id)?.nome ?? 'Una persona';
  const out: AvvisoGiro[] = [];
  for (const t of entrate) {
    out.push({ regola: 'ferie', data: t.data, employeeId: t.employee_id, settimana: lunediDi(t.data), testo: `${nome(t.employee_id)} ${giornoInParole(t.data)}: ferie approvate durante il giro, il turno ${t.inizio.slice(0, 5)}-${t.fine.slice(0, 5)} è stato tolto` });
  }
  for (const f of ferie) {
    if (f.tipo !== 'giornata' || f.proposta) continue;
    if (turni.some((t) => t.employee_id === f.employee_id && t.data === f.data)) {
      out.push({ regola: 'ferie', data: f.data, employeeId: f.employee_id, settimana: lunediDi(f.data), testo: `${nome(f.employee_id)} ${giornoInParole(f.data)}: è in ferie ma ha un turno` });
    }
  }
  return out;
}

/** Due turni dello stesso giorno sono uguali? (orari e pausa) */
export function stessoTurno(a: Pick<TurnoGiro, 'inizio' | 'fine' | 'pausa_minuti'> | null | undefined, b: Pick<TurnoGiro, 'inizio' | 'fine' | 'pausa_minuti'> | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  return a.inizio.slice(0, 5) === b.inizio.slice(0, 5) && a.fine.slice(0, 5) === b.fine.slice(0, 5) && Number(a.pausa_minuti ?? 0) === Number(b.pausa_minuti ?? 0);
}

/** I giorni (persona e data) in cui la copia della referente e' diversa dai turni dell'azienda. */
export function differenze(azienda: TurnoGiro[], copia: TurnoGiro[]): { employee_id: string; data: string; prima: TurnoGiro | null; dopo: TurnoGiro | null }[] {
  const per = (lista: TurnoGiro[]) => {
    const m = new Map<string, TurnoGiro[]>();
    for (const t of lista) m.set(chiaveGiorno(t.employee_id, t.data), [...(m.get(chiaveGiorno(t.employee_id, t.data)) ?? []), t]);
    for (const v of m.values()) v.sort((a, b) => a.inizio.localeCompare(b.inizio));
    return m;
  };
  const a = per(azienda); const c = per(copia);
  const out: { employee_id: string; data: string; prima: TurnoGiro | null; dopo: TurnoGiro | null }[] = [];
  for (const k of new Set([...a.keys(), ...c.keys()])) {
    const pa = a.get(k) ?? []; const pc = c.get(k) ?? [];
    if (pa.length === pc.length && stessoTurno(pa[0], pc[0])) continue;
    const [employee_id, data] = k.split('|');
    out.push({ employee_id, data, prima: pa[0] ?? null, dopo: pc[0] ?? null });
  }
  return out.sort((x, y) => x.data.localeCompare(y.data) || x.employee_id.localeCompare(y.employee_id));
}

/** I turni dell'azienda con le modifiche approvate applicate (per vedere come diventa il piano). */
export function conModifiche(azienda: TurnoGiro[], modifiche: { employee_id: string; data: string; dopo: Omit<TurnoGiro, 'employee_id' | 'data'> | null }[]): TurnoGiro[] {
  const tocchi = new Set(modifiche.map((m) => chiaveGiorno(m.employee_id, m.data)));
  const resto = azienda.filter((t) => !tocchi.has(chiaveGiorno(t.employee_id, t.data)));
  const nuovi = modifiche.filter((m) => m.dopo).map((m) => ({ employee_id: m.employee_id, data: m.data, inizio: m.dopo!.inizio, fine: m.dopo!.fine, pausa_minuti: Number(m.dopo!.pausa_minuti ?? 0) }));
  return [...resto, ...nuovi];
}

/** «Ore lavorate in settimana / contratto» per persona, per la colonna Ore. */
export function oreSettimanaPersona(ctx: ContestoGiro, turni: TurnoGiro[], lunedi: string, employeeId: string): { fatte: number; disponibili: number; contratto: number | null } {
  const p = ctx.persone.find((x) => x.id === employeeId);
  const settimana = giorniDellaSettimana(lunedi);
  const fatte = turni.filter((t) => t.employee_id === employeeId && settimana.includes(t.data)).reduce((a, t) => a + oreLavorate(versoTurno(t)), 0);
  const dateMese = ctx.giorni.map((g) => g.data);
  return { fatte, disponibili: p ? oreDisponibiliSettimana(p, lunedi, dateMese, ctx) : 0, contratto: p?.oreSett ?? null };
}

/** Lo straordinario a mezz'ore per difetto (5 h 40' oltre il contratto = 5 h 30'), come nel piano del mese. */
export function straordinarioAMezzore(oltre: number): number {
  return oltre > 0 ? Math.floor(oltre * 2 + 1e-6) / 2 : 0;
}

/**
 * Le ore della settimana intera di una persona, giorni dell'altro mese compresi, con gli stessi
 * conti del piano del mese per l'HR (Patrizio, 22/12/2026: «la referente vede numeri diversi»):
 * fatte = turni del giro + ore gia' nei turni dell'altro mese; contratto = ore settimanali;
 * chiuse = la quota dei giorni a negozio chiuso (il festivo e' gia' pagato); dovute = contratto
 * meno chiuse, ferie e trasferte. Lo scarto fatte - dovute e' lo straordinario (o le ore che mancano).
 */
export function oreSettimanaIntera(ctx: ContestoGiro, turni: TurnoGiro[], lunedi: string, employeeId: string): { fatte: number; fuori: number; assenze: number; dovute: number; chiuse: number; arrotondamento: number; fuoriServizio: number; contratto: number | null } {
  const p = ctx.persone.find((x) => x.id === employeeId);
  const settimana = giorniDellaSettimana(lunedi);
  const dateMese = ctx.giorni.map((g) => g.data);
  const qui = settimana.filter((d) => dateMese.includes(d));
  const fuoriDate = settimana.filter((d) => !dateMese.includes(d));
  const nelMese = turni.filter((t) => t.employee_id === employeeId && qui.includes(t.data)).reduce((a, t) => a + oreLavorate(versoTurno(t)), 0);
  // il computer del negozio senza PIN ha solo id e nome: niente ore (revisore, 22/12/2026)
  if (!p || p.oreSett == null) return { fatte: nelMese, fuori: 0, assenze: 0, dovute: 0, chiuse: 0, arrotondamento: 0, fuoriServizio: 0, contratto: null };
  const fuori = somma(p.oreFuori ?? {}, fuoriDate);
  // ferie, permessi e trasferte stanno dentro il totale, come nel piano del mese dell'HR
  const inServizio = servizioDelGiro(p, dateMese);
  const assenze = oreFerieSettimana(p, settimana.filter(inServizio), ctx) + somma(p.trasfOre ?? {}, qui.filter(inServizio));
  const conto = contoDellaPersona(p, lunedi, dateMese, ctx);
  return { fatte: nelMese + fuori + assenze, fuori, assenze, dovute: conto.resto + fuori + assenze, chiuse: conto.chiuse, arrotondamento: conto.arrotondamento, fuoriServizio: conto.fuoriServizio, contratto: p.oreSett };
}

/** Gli orari sulle mezz'ore fra apertura e chiusura del giorno, per le tendine dell'editor. */
export function orariDelGiorno(g: GiornoPiano | undefined): string[] {
  const da = g ? Math.min(g.apre, g.apreVendita ?? g.apre) : 8 * 60;
  const a = g ? g.chiude : 22 * 60;
  const out: string[] = [];
  for (let m = Math.max(0, da - 60); m <= Math.min(23 * 60 + 30, a + 60); m += 30) out.push(hhmm(m));
  return out;
}

// ── Ferie e permessi proposti dalla referente (Patrizio, 21/12/2026, migration 600) ──

/** Una proposta di ferie o permesso del giro, come la legge la pagina. */
export interface PropostaAssenza { employee_id: string; data: string; tipo: 'giornata' | 'mezza_giornata' | 'ore'; ore: number; decisione?: 'approvata' | 'rifiutata' | null }

/**
 * Il contesto con le proposte dentro: le ore proposte si tolgono dal contratto della settimana
 * (come le ferie approvate), e con la giornata intera la persona quel giorno non e' disponibile.
 * Le proposte rifiutate non contano.
 */
export function contestoConProposte(ctx: ContestoGiro, proposte: PropostaAssenza[]): ContestoGiro {
  const valide = proposte.filter((a) => a.decisione !== 'rifiutata');
  if (!valide.length) return ctx;
  return {
    ...ctx,
    persone: ctx.persone.map((p) => {
      const sue = valide.filter((a) => a.employee_id === p.id);
      if (!sue.length) return p;
      const ferieOre = { ...p.ferieOre };
      const nonDisponibile = [...p.nonDisponibile];
      for (const a of sue) {
        ferieOre[a.data] = Number(ferieOre[a.data] ?? 0) + a.ore;
        if (a.tipo === 'giornata' && !nonDisponibile.includes(a.data)) nonDisponibile.push(a.data);
      }
      return { ...p, ferieOre, nonDisponibile };
    }),
  };
}

/** I turni senza quelli dei giorni con una giornata di ferie proposta: se l'HR la approva il turno si toglie. */
export function senzaTurniInFerie(turni: TurnoGiro[], proposte: PropostaAssenza[]): TurnoGiro[] {
  const giorni = new Set(proposte.filter((a) => a.tipo === 'giornata' && a.decisione !== 'rifiutata').map((a) => chiaveGiorno(a.employee_id, a.data)));
  return giorni.size ? turni.filter((t) => !giorni.has(chiaveGiorno(t.employee_id, t.data))) : turni;
}

/** Ore di ferie (giornata e mezza) e di permesso proposte per una persona. */
export function oreProposte(proposte: PropostaAssenza[], employeeId: string): { ferie: number; permessi: number } {
  let ferie = 0; let permessi = 0;
  for (const a of proposte) {
    if (a.employee_id !== employeeId || a.decisione === 'rifiutata') continue;
    if (a.tipo === 'ore') permessi += a.ore; else ferie += a.ore;
  }
  return { ferie, permessi };
}

/**
 * Avviso rosso quando le proposte superano il saldo (Patrizio: la proposta passa lo stesso, decide l'HR).
 * Il saldo e' quello di oggi (tabulato delle paghe meno quanto gia' chiesto), prima delle proposte.
 */
export function avvisiSaldo(ctx: ContestoGiro, proposte: PropostaAssenza[], saldi: { employee_id: string; ferie: number | null; permessi: number | null }[]): AvvisoGiro[] {
  const out: AvvisoGiro[] = [];
  for (const p of ctx.persone) {
    const sue = proposte.filter((a) => a.employee_id === p.id && a.decisione !== 'rifiutata');
    if (!sue.length) continue;
    const { ferie, permessi } = oreProposte(proposte, p.id);
    const s = saldi.find((x) => x.employee_id === p.id);
    const prima = sue.map((a) => a.data).sort()[0];
    const conta = (ore: number, saldo: number | null | undefined, cosa: string) => {
      if (ore <= 0) return;
      if (saldo == null) {
        out.push({ regola: 'ferie', data: prima, employeeId: p.id, settimana: lunediDi(prima), testo: `${p.nome}: ${cosa} ${oreEMinuti(ore)}, ma il saldo non è nel tabulato delle paghe: lo controlla l'azienda` });
      } else if (ore > saldo + 0.01) {
        out.push({ regola: 'ferie', data: prima, employeeId: p.id, settimana: lunediDi(prima), testo: `${p.nome}: ${cosa} ${oreEMinuti(ore)} su un saldo di ${oreEMinuti(Math.max(0, saldo))}, mancano ${oreEMinuti(ore - Math.max(0, saldo))}: decide l'azienda` });
      }
    };
    conta(ferie, s?.ferie, 'ferie proposte');
    conta(permessi, s?.permessi, 'permessi proposti');
  }
  return out;
}

/** Come si legge una proposta: «ferie», «mezza giornata di ferie», «permesso 2 h». */
export function propostaInParole(a: Pick<PropostaAssenza, 'tipo' | 'ore'>): string {
  return a.tipo === 'giornata' ? `ferie (${oreEMinuti(a.ore)})` : a.tipo === 'mezza_giornata' ? `mezza giornata di ferie (${oreEMinuti(a.ore)})` : `permesso ${oreEMinuti(a.ore)}`;
}
