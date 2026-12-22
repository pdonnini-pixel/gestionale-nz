// Le ore di contratto di una persona in una settimana intera (piano settimanale e stampe), con lo
// stesso conto del motore, del piano del mese e del giro della referente (Patrizio, 22/12/2026).
import { contoSettimana, type ContoSettimana, type RegoleTurni } from './turni';
import { contrattoDellaSettimana, oreFerieGiorno } from './pianoMensile';
import { oreTrasferta, type Trasferta } from './trasferte';

export interface ContoContratto extends ContoSettimana {
  /** ferie, permessi e trasferte della settimana */
  assenze: number;
  /** ore di turno dovute in tutta la settimana, giorni dell'altro mese compresi */
  dovute: number;
  /** ore di contratto dei giorni in cui la persona non e' in servizio qui (assunta o cessata a meta' settimana) */
  fuoriServizio: number;
}

/** `ferie` = solo i giorni approvati; `fuori` = ore gia' nei turni dei giorni dell'altro mese. */
export function contoContratto(
  id: string, oreSett: number, settimana: string[], chiusi: Set<string>,
  ferie: { employee_id: string; data: string; ore: number; tipo: string }[], trasferte: Trasferta[], fuori: number, regole: RegoleTurni,
  inServizio?: (d: string) => boolean,
): ContoContratto {
  // una ferie in un giorno chiuso non si toglie due volte
  const assenze = ferie.filter((x) => x.employee_id === id && settimana.includes(x.data) && !chiusi.has(x.data))
    .reduce((a, x) => a + oreFerieGiorno(x.tipo, x.ore, oreSett, regole), 0)
    + trasferte.filter((x) => x.employeeId === id && settimana.includes(x.data)).reduce((a, x) => a + oreTrasferta(x), 0);
  const { contratto, chiuse } = contrattoDellaSettimana(oreSett, settimana, chiusi, regole, inServizio);
  const conto = contoSettimana(contratto, chiuse, assenze + fuori, regole);
  // se l'altro mese ha gia' superato il contratto, l'eccedenza resta visibile come straordinario
  const dovute = conto.resto > 0 ? conto.resto + fuori : contoSettimana(contratto, chiuse, assenze, regole).resto;
  return { ...conto, assenze, dovute, fuoriServizio: oreSett - contratto };
}
