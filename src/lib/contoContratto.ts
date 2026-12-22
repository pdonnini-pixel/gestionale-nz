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

/**
 * `ferie` = solo i giorni approvati; `fuori` = le ore gia' nei turni dei giorni dell'altro mese.
 * Contano solo i giorni in servizio: quelli in un altro negozio o in assenza non sono nel contratto.
 */
export function contoContratto(
  id: string, oreSett: number, settimana: string[], chiusi: Set<string>,
  ferie: { employee_id: string; data: string; ore: number; tipo: string }[], trasferte: Trasferta[], fuori: { data: string; ore: number }[], regole: RegoleTurni,
  inServizio: (d: string) => boolean = () => true,
): ContoContratto {
  const conta = (d: string) => settimana.includes(d) && inServizio(d);
  // una ferie in un giorno chiuso non si toglie due volte
  const assenze = ferie.filter((x) => x.employee_id === id && conta(x.data) && !chiusi.has(x.data))
    .reduce((a, x) => a + oreFerieGiorno(x.tipo, x.ore, oreSett, regole), 0)
    + trasferte.filter((x) => x.employeeId === id && conta(x.data)).reduce((a, x) => a + oreTrasferta(x), 0);
  const { contratto, chiuse } = contrattoDellaSettimana(oreSett, settimana, chiusi, regole, inServizio);
  const tutte = fuori.reduce((a, x) => a + x.ore, 0);
  const mie = fuori.filter((x) => conta(x.data)).reduce((a, x) => a + x.ore, 0);
  const conto = contoSettimana(contratto, chiuse, assenze + mie, regole);
  // se l'altro mese ha gia' superato il contratto, l'eccedenza resta visibile come straordinario; le ore fatte
  // fuori servizio stanno sia nel totale della pagina sia nelle dovute, quindi non diventano straordinario
  const dovute = (conto.resto > 0 ? conto.resto + mie : contoSettimana(contratto, chiuse, assenze, regole).resto) + (tutte - mie);
  return { ...conto, assenze, dovute, fuoriServizio: oreSett - contratto };
}
