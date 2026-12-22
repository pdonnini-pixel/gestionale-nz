import { nomePersona, personaAllaData, type PersonaOggi } from './organico';

export interface PersonaDelFoglio {
  scheda: PersonaOggi['scheda'];
  /** Ore da contratto in quella settimana. */
  ore: number | null;
  /** Perche' un giorno senza turno non e' un riposo: non ancora assunta, contratto finito, altro negozio. */
  assenze: Record<string, string>;
}

/**
 * Le persone di un foglio settimanale del PDF del mese (Patrizio, 22/12/2026: «sistema anche la persona che
 * manca dal PDF del mese»). L'elenco si legge per la settimana del foglio, non per quella a schermo: fino ad
 * allora Vanessa De Vittori, assunta a Roma Soratte il 16/12, mancava dal PDF di dicembre stampato da una
 * settimana prima. Chi quella settimana non e' in servizio nel negozio e non ha turni non compare.
 * `date` = i giorni del foglio che stanno nel mese; `haTurno` = ha un turno salvato qui quel giorno.
 */
export function personeDelFoglio(
  schede: PersonaOggi['scheda'][], eventi: Parameters<typeof personaAllaData>[1], outletId: string, date: string[],
  haTurno: (employeeId: string, data: string) => boolean,
): PersonaDelFoglio[] {
  const out: PersonaDelFoglio[] = [];
  for (const scheda of schede) {
    const perGiorno = date.map((d) => personaAllaData(scheda, eventi, d));
    const qui = perGiorno.find((p) => p.outletId === outletId && p.stato === 'in_servizio');
    if (!qui && !date.some((d) => haTurno(scheda.id, d))) continue;
    const assenze: Record<string, string> = {};
    date.forEach((d, i) => {
      const m = motivoFuoriServizio(perGiorno[i], outletId);
      if (m && !haTurno(scheda.id, d)) assenze[d] = m;
    });
    out.push({ scheda, ore: (qui ?? perGiorno[0]).ore, assenze });
  }
  return out.sort((a, b) => nomePersona(a.scheda).localeCompare(nomePersona(b.scheda), 'it'));
}

/** Perche' quel giorno la persona non e' in forza nel negozio, null se lo e' (le assenze non contano qui). */
export function motivoFuoriServizio(p: PersonaOggi, outletId: string): string | null {
  if (p.stato === 'cessato') return 'non più in forza';
  if (p.stato === 'non_ancora_assunto') return 'non ancora assunta';
  if (p.stato === 'scaduto') return 'contratto scaduto';
  if (p.stato !== 'assente' && p.outletId !== outletId) return 'in un altro negozio';
  return null;
}
