import { nomePersona, personaAllaData, type PersonaOggi } from './organico';

export interface PersonaDelFoglio {
  scheda: PersonaOggi['scheda'];
  /** Ore da contratto in quella settimana. */
  ore: number | null;
  /** Perche' un giorno senza turno non e' un riposo: ferie, permesso, malattia, maternita', altro negozio... */
  assenze: Record<string, string>;
}

/**
 * Le persone di un foglio settimanale del PDF del mese (Patrizio, 22/12/2026: «sistema anche la persona che
 * manca dal PDF del mese»). L'elenco si legge per la settimana del foglio, non per quella a schermo: fino ad
 * allora Vanessa De Vittori, assunta a Roma Soratte il 16/12, mancava dal PDF di dicembre stampato da una
 * settimana prima. Chi quella settimana non e' in forza nel negozio e non ha turni non compare; chi e' assente si',
 * con il motivo giorno per giorno (Patrizio, 22/12/2026: «scrivi la motivazione dell'assenza, malattia, ferie,
 * maternità, quel che è»).
 * `motivo` = perche' quel giorno la persona non lavora (`motivoAssenza`, lo stesso del foglio della settimana);
 * `date` = i giorni del foglio che stanno nel mese; `haTurno` = ha un turno salvato qui quel giorno.
 */
export function personeDelFoglio(
  schede: PersonaOggi['scheda'][], eventi: Parameters<typeof personaAllaData>[1], outletId: string, date: string[],
  haTurno: (employeeId: string, data: string) => boolean,
  motivo: (p: PersonaOggi, employeeId: string, data: string) => string | null,
): PersonaDelFoglio[] {
  const out: PersonaDelFoglio[] = [];
  for (const scheda of schede) {
    const perGiorno = date.map((d) => personaAllaData(scheda, eventi, d));
    const qui = perGiorno.find((p) => p.outletId === outletId && p.stato === 'in_servizio');
    if (!perGiorno.some((p) => sulFoglio(p, outletId)) && !date.some((d) => haTurno(scheda.id, d))) continue;
    const assenze: Record<string, string> = {};
    date.forEach((d, i) => {
      const m = motivo(perGiorno[i], scheda.id, d);
      if (m && !haTurno(scheda.id, d)) assenze[d] = m;
    });
    out.push({ scheda, ore: (qui ?? perGiorno[0]).ore, assenze });
  }
  return out.sort((a, b) => nomePersona(a.scheda).localeCompare(nomePersona(b.scheda), 'it'));
}

/** Compare sul foglio stampato: in servizio qui, oppure di questo negozio ma assente (maternita', malattia). */
export const sulFoglio = (p: PersonaOggi, outletId: string): boolean =>
  p.outletId === outletId && (p.stato === 'in_servizio' || p.stato === 'assente');

/**
 * Perche' quel giorno la persona non lavora qui, null se puo' lavorare. Un solo elenco di motivi per la pagina,
 * il foglio della settimana e quello del mese. `giornata` = la giornata intera di ferie o permesso approvata.
 */
export function motivoAssenza(p: PersonaOggi, outletId: string, altro: { giornata?: { voce?: string } | null; trasferta: boolean; puoLavorare: boolean }): string | null {
  if (p.stato === 'assente') {
    const m = p.assenza?.motivo?.trim();
    // «altro» su un foglio non dice niente
    return m && m !== 'altro' ? m : 'assente';
  }
  if (p.stato === 'cessato') return 'non più in forza';
  if (p.stato === 'non_ancora_assunto') return 'non ancora assunta';
  if (p.stato === 'scaduto') return 'contratto scaduto';
  if (p.outletId !== outletId) return 'in un altro negozio';
  if (altro.giornata) return altro.giornata.voce && altro.giornata.voce !== 'F01' ? 'permesso' : 'ferie';
  // lavora fuori dal negozio, quel giorno niente turno qui
  if (altro.trasferta) return 'in trasferta';
  // giorni fuori dagli accordi della scheda (es. solo sabato e domenica)
  if (!altro.puoLavorare) return 'non disponibile quel giorno';
  return null;
}
