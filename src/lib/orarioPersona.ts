// L'orario di una sola persona, da mandare su WhatsApp o da stampare (Patrizio, 23/12/2026).
//
// Finché app e timbrature non sono attive, l'ultimo passo del giro è questo: deciso il piano,
// la referente manda a ogni collega solo il suo orario, della settimana o del mese intero.
// Libreria pura: nessuna lettura dal database.

import { giorniDellaSettimana, giornoIso, lunediDi, oreLavorate, mezzoraGiu, oreEMinuti } from './turni';
import { festivitaItaliane } from './ferieRichiesta';
import type { GiornoPiano } from './turni';
import type { TurnoGiro } from './giroTurni';
import type { OrarioStampa } from './stampaOrario';

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const BREVI = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

const hhmm = (t: string) => t.slice(0, 5);
const minutiInOra = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

const PARTICELLE = new Set(['de', 'di', 'da', 'del', 'della', 'dei', 'degli', 'dal', 'dalla', 'dalle', 'lo', 'la', 'li', 'le', 'van', 'von', "d'"]);

/** «Clementi Claudia» → «Claudia», «Rossi Anna Maria» → «Anna Maria»: nelle schede il nome viene dopo il cognome. */
export function nomeProprio(nome: string): string {
  const parti = nome.trim().split(/\s+/);
  // cognomi con la particella: «De Luca Maria» → «Maria»
  const cognome = parti.length > 2 && PARTICELLE.has(parti[0].toLowerCase()) ? 2 : 1;
  return parti.length > cognome ? parti.slice(cognome).join(' ') : nome.trim();
}

/** «dal 18 al 24 gennaio», «dal 28 dicembre al 3 gennaio». */
export function periodoInParole(dal: string, al: string): string {
  const [, m1, g1] = dal.split('-').map(Number);
  const [, m2, g2] = al.split('-').map(Number);
  if (dal === al) return `il ${g1} ${MESI[m1 - 1]}`;
  return m1 === m2 ? `dal ${g1} al ${g2} ${MESI[m2 - 1]}` : `dal ${g1} ${MESI[m1 - 1]} al ${g2} ${MESI[m2 - 1]}`;
}

export interface GiorniPersona {
  /** le date da scrivere, in ordine */
  date: string[];
  turni: TurnoGiro[];
  /** motivo dell'assenza per data (ferie, permesso…): al posto di «riposo» */
  assenze?: Record<string, string>;
  /** giorni a negozio chiuso */
  chiusi?: Set<string>;
  /** giorni dell'altro mese: senza turno si scrive «nessun turno», non «riposo» (ferie e riposi di la' non si sanno) */
  fuori?: Set<string>;
}

/** Una riga per giorno: «lun 18  11:30-20:00 (pausa 30')», «mer 20  riposo». */
export function righeDeiGiorni(g: GiorniPersona): string[] {
  return g.date.map((d) => {
    const giorno = `${BREVI[giornoIso(d) - 1]} ${Number(d.slice(8))}`;
    const suoi = g.turni.filter((t) => t.data === d).sort((a, b) => a.inizio.localeCompare(b.inizio));
    // una mezza giornata di ferie o un permesso accanto al turno si scrive dopo l'orario
    if (suoi.length) return `${giorno}  ${suoi.map((t) => `${hhmm(t.inizio)}-${hhmm(t.fine)}${t.pausa_minuti ? ` (pausa ${t.pausa_minuti}')` : ''}`).join(', ')}${g.assenze?.[d] ? `, ${g.assenze[d]}` : ''}`;
    if (g.assenze?.[d]) return `${giorno}  ${g.assenze[d]}`;
    if (g.fuori?.has(d)) return `${giorno}  nessun turno`;
    if (g.chiusi?.has(d)) return `${giorno}  ${festivitaItaliane(Number(d.slice(0, 4)))[d] ? 'festivo, negozio chiuso' : 'negozio chiuso'}`;
    return `${giorno}  riposo`;
  });
}

/** Le ore lavorate nei turni dei giorni dati, alla mezz'ora per difetto. */
export function oreDeiGiorni(turni: TurnoGiro[], date: string[]): number {
  return mezzoraGiu(turni.filter((t) => date.includes(t.data)).reduce((a, t) => a + oreLavorate({ inizio: hhmm(t.inizio), fine: hhmm(t.fine), pausaMinuti: t.pausa_minuti ?? 0 }), 0));
}

/**
 * Il messaggio per WhatsApp con l'orario di una persona: della settimana (una lista di giorni) o
 * del mese (le settimane una sotto l'altra, ognuna con il suo totale). Solo i turni suoi.
 */
export function messaggioOrario(a: {
  nome: string; negozio: string; azienda: string;
  cosa: 'settimana' | 'mese'; date: string[];
  turni: TurnoGiro[]; assenze?: Record<string, string>; chiusi?: Set<string>; fuori?: Set<string>;
  /** a chi chiedere (la referente), senza la frase se manca */
  chiedereA?: string | null;
}): string {
  const date = [...a.date].sort();
  if (!date.length) return '';
  const dove = `${a.azienda} ${a.negozio}`.trim();
  const ciao = `Ciao ${nomeProprio(a.nome)}`;
  const turni = a.turni.filter((t) => date.includes(t.data));
  const chiudi = a.chiedereA ? ` Per qualsiasi cosa chiedi a ${nomeProprio(a.chiedereA)}.` : '';
  if (a.cosa === 'settimana') {
    const righe = righeDeiGiorni({ date, turni, assenze: a.assenze, chiusi: a.chiusi, fuori: a.fuori });
    return `${ciao}, ecco il tuo orario della settimana ${periodoInParole(date[0], date[date.length - 1])} (${dove}):\n\n${righe.join('\n')}\n\nTotale ${oreEMinuti(oreDeiGiorni(turni, date))}.${chiudi}`;
  }
  const mese = MESI[Number(date[0].slice(5, 7)) - 1];
  const perSettimana = new Map<string, string[]>();
  for (const d of date) {
    const l = lunediDi(d);
    perSettimana.set(l, [...(perSettimana.get(l) ?? []), d]);
  }
  const blocchi = [...perSettimana.values()].map((giorni) =>
    `Settimana ${periodoInParole(giorni[0], giorni[giorni.length - 1])} (${oreEMinuti(oreDeiGiorni(turni, giorni))}):\n${righeDeiGiorni({ date: giorni, turni, assenze: a.assenze, chiusi: a.chiusi, fuori: a.fuori }).join('\n')}`);
  return `${ciao}, ecco il tuo orario di ${mese} (${dove}):\n\n${blocchi.join('\n\n')}\n\nTotale del mese ${oreEMinuti(oreDeiGiorni(turni, date))}.${chiudi}`;
}

/** Il link di WhatsApp con il messaggio pronto: il contatto lo sceglie chi manda. */
export function linkWhatsApp(testo: string, numero?: string | null): string {
  const n = (numero ?? '').replace(/[^\d]/g, '');
  return `https://wa.me/${n}?text=${encodeURIComponent(testo)}`;
}

/**
 * Il foglio da stampare per una persona e una settimana, con la grafica dell'orario del negozio
 * (stampaOrario): la sua riga, i sette giorni, in grigio quelli dell'altro mese.
 */
export function foglioPersona(a: {
  marchio: OrarioStampa['marchio']; azienda: string; negozio: string;
  lunedi: string; giorni: GiornoPiano[];
  persona: { nome: string; oreSett: number | null; oreDovute?: number | null };
  turni: TurnoGiro[]; assenze?: Record<string, string>;
  pubblicatoIl?: string | null; oggi: string;
}): OrarioStampa {
  const settimana = giorniDellaSettimana(a.lunedi);
  return {
    marchio: a.marchio,
    azienda: a.azienda,
    negozio: a.negozio,
    giorni: settimana.map((d) => {
      const g = a.giorni.find((x) => x.data === d);
      const vendita = g ? ((g as GiornoPiano & { apreVendita?: number }).apreVendita ?? g.apre) : 0;
      return {
        data: d, nelMese: !!g, chiuso: g ? g.chiuso : false,
        apre: g && !g.chiuso ? minutiInOra(vendita) : null,
        primoIngresso: g && !g.chiuso && g.pulizie ? minutiInOra(g.apre) : null,
        chiude: g && !g.chiuso ? minutiInOra(g.chiude) : null,
        evento: g?.evento ?? null,
      };
    }),
    persone: [{
      nome: a.persona.nome,
      oreSettimana: a.persona.oreSett,
      oreDovute: a.persona.oreDovute ?? null,
      turni: Object.fromEntries(settimana.map((d) => [d, a.turni.filter((t) => t.data === d)
        .map((t) => ({ inizio: hhmm(t.inizio), fine: hhmm(t.fine), pausaMinuti: t.pausa_minuti ?? 0 }))])),
      assenze: a.assenze,
    }],
    pubblicatoIl: a.pubblicatoIl ?? null,
    oggi: a.oggi,
    senzaApreChiude: true,
  };
}
