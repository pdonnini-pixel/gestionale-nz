// L'orario di una sola persona, da mandare su WhatsApp o da stampare (Patrizio, 23/12/2026).
//
// Finché app e timbrature non sono attive, l'ultimo passo del giro è questo: deciso il piano,
// la referente manda a ogni collega solo il suo orario, della settimana o del mese intero.
// Libreria pura: nessuna lettura dal database.

import { giornoIso, lunediDi, oreLavorate, mezzoraGiu, oreEMinuti } from './turni';
import type { TurnoGiro } from './giroTurni';
import type { OrarioPersonaStampa } from './stampaOrario';

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const BREVI = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

const hhmm = (t: string) => t.slice(0, 5);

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
  // davanti a 1, 8 e 11 l'articolo si elide: «dall'8», «all'11», «l'1»
  const el = (g: number) => g === 1 || g === 8 || g === 11;
  const il = (g: number) => (el(g) ? `l'${g}` : `il ${g}`);
  const da = (g: number) => (el(g) ? `dall'${g}` : `dal ${g}`);
  const a_ = (g: number) => (el(g) ? `all'${g}` : `al ${g}`);
  if (dal === al) return `${il(g1)} ${MESI[m1 - 1]}`;
  return m1 === m2 ? `${da(g1)} ${a_(g2)} ${MESI[m2 - 1]}` : `${da(g1)} ${MESI[m1 - 1]} ${a_(g2)} ${MESI[m2 - 1]}`;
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
    // i giorni a negozio chiuso non si scrivono (Patrizio, 23/12/2026: «si portano solo i giorni che si lavora»)
    if (g.chiusi?.has(d)) return null;
    if (g.fuori?.has(d)) return `${giorno}  nessun turno`;
    return `${giorno}  riposo`;
  }).filter((r): r is string => r !== null);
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

const GIORNI_LUNGHI = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

/**
 * Il foglio di una persona (Patrizio, 23/12/2026: «essendo un unico dipendente deve raggrupparli tutti
 * in modo organizzato»; «si portano solo i giorni che si lavora»): un solo foglio verticale, le settimane
 * una sotto l'altra con il loro totale, e per ogni settimana solo i giorni con un turno, piu' ferie,
 * permessi e trasferte. Riposi, giorni a negozio chiuso e giorni in cui non e' disponibile non ci sono.
 */
export function schedaPersona(a: {
  marchio: OrarioPersonaStampa['marchio']; azienda: string; negozio: string;
  nome: string; cosa: 'settimana' | 'mese';
  /** i giorni da stampare: la settimana intera (anche dell'altro mese) o i giorni del mese */
  date: string[];
  turni: TurnoGiro[]; assenze?: Record<string, string>;
  /** ore di turno dovute per settimana (lunedi' → ore): il totale scrive «di …» */
  dovute?: Record<string, number | null>;
  piede: string;
}): OrarioPersonaStampa {
  const date = [...a.date].sort();
  // il mese del foglio: quello con piu' giorni (le settimane intere portano qualche giorno del mese prima e dopo)
  const conta = new Map<string, number>();
  for (const d of date) conta.set(d.slice(0, 7), (conta.get(d.slice(0, 7)) ?? 0) + 1);
  const meseFoglio = [...conta.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? '2000-01';
  const meseBase = Number(meseFoglio.slice(5, 7));
  const perSettimana = new Map<string, string[]>();
  for (const d of date) {
    const l = lunediDi(d);
    perSettimana.set(l, [...(perSettimana.get(l) ?? []), d]);
  }
  const giornoDi = (d: string) => {
    const m = Number(d.slice(5, 7));
    return `${GIORNI_LUNGHI[giornoIso(d) - 1]} ${Number(d.slice(8))}${m !== meseBase ? ` ${MESI_BREVI[m - 1]}` : ''}`;
  };
  const settimane = [...perSettimana.entries()].map(([lunedi, giorni]) => {
    const righe: OrarioPersonaStampa['settimane'][number]['righe'] = [];
    for (const d of giorni) {
      const suoi = a.turni.filter((t) => t.data === d).sort((x, y) => x.inizio.localeCompare(y.inizio));
      const assenza = a.assenze?.[d];
      if (suoi.length) {
        for (const t of suoi) {
          const ore = oreLavorate({ inizio: hhmm(t.inizio), fine: hhmm(t.fine), pausaMinuti: t.pausa_minuti ?? 0 });
          righe.push({
            giorno: giornoDi(d), orario: `${hhmm(t.inizio)} – ${hhmm(t.fine)}`,
            dettaglio: [oreEMinuti(ore), t.pausa_minuti ? `pausa ${t.pausa_minuti >= 60 && t.pausa_minuti % 60 === 0 ? `${t.pausa_minuti / 60} h` : `${t.pausa_minuti}'`}` : '', assenza ?? ''].filter(Boolean).join(' · '),
            assenza: false, fuori: !d.startsWith(meseFoglio),
          });
        }
      } else if (assenza && assenza !== 'non disponibile') {
        righe.push({ giorno: giornoDi(d), orario: assenza, dettaglio: '', assenza: true, fuori: !d.startsWith(meseFoglio) });
      }
    }
    const fatte = oreDeiGiorni(a.turni, giorni);
    const dovute = a.dovute?.[lunedi];
    // nel mese, la parte della settimana che sta nel mese prima o dopo si dice (regola delle stampe del 27/11/2026)
    const fuoriMese = a.cosa === 'mese' ? giorni.filter((d) => !d.startsWith(meseFoglio)) : [];
    const oreFuori = fuoriMese.length ? oreDeiGiorni(a.turni, fuoriMese) : 0;
    const altro = fuoriMese.length ? MESI_BREVI[Number(fuoriMese[0].slice(5, 7)) - 1] : '';
    return {
      titolo: `Settimana ${periodoInParole(giorni[0], giorni[giorni.length - 1])}`,
      totale: `${dovute != null ? `${oreEMinuti(fatte)} di ${oreEMinuti(dovute)}` : oreEMinuti(fatte)}${oreFuori > 0 ? ` (di cui ${oreEMinuti(oreFuori)} a ${altro})` : ''}`,
      righe,
    };
  });
  const primo = a.cosa === 'mese' ? `${meseFoglio}-01` : (date[0] ?? '2000-01-01');
  const titolo = a.cosa === 'mese'
    ? `${MESI[meseBase - 1].charAt(0).toUpperCase()}${MESI[meseBase - 1].slice(1)} ${primo.slice(0, 4)}`
    : `${periodoInParole(primo, date[date.length - 1]).replace(/^d/, 'D')} ${date[date.length - 1].slice(0, 4)}`;
  return {
    marchio: a.marchio, azienda: a.azienda, negozio: a.negozio, nome: a.nome,
    etichetta: a.cosa === 'mese' ? 'ORARIO DEL MESE' : 'ORARIO DELLA SETTIMANA',
    titolo, settimane,
    // il totale del mese conta solo i giorni del mese, anche se il foglio ha le settimane intere
    totale: a.cosa === 'mese' ? `Totale del mese ${oreEMinuti(oreDeiGiorni(a.turni, date.filter((d) => d.startsWith(meseFoglio))))}` : null,
    piede: a.piede,
  };
}
