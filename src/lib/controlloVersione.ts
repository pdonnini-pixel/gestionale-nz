/**
 * Controllo della versione prima di ogni tasto (Patrizio, 01/12/2026).
 *
 * Brugnato, 01/12/2026: la correzione di «Blocca la settimana» era online dalle 12:02, ma la pagina
 * aperta prima continuava a far girare il codice vecchio, e alle 12:04 «Togli il piano» e «Crea il
 * piano del mese» hanno lavorato come se la correzione non ci fosse. L'avviso di AvvisoNuovaVersione
 * parte solo quando una schermata non si apre: qui invece il gestionale chiede da solo al sito
 * quale versione serve (il commit nel `<meta name="app-commit">` di index.html, scritto dal build)
 * e, se è diversa da quella aperta, non lascia premere nessun tasto finché non si ricarica.
 */

/** Il commit scritto nel `<meta name="app-commit">` di una pagina HTML, oppure null. */
export function commitDaHtml(html: string): string | null {
  const tag = html.match(/<meta[^>]*name=["']app-commit["'][^>]*>/i)?.[0]
  const valore = tag?.match(/content=["']([^"']*)["']/i)?.[1]?.trim()
  return valore ? valore : null
}

/** Vero quando il sito serve un commit diverso da quello della pagina aperta. In locale («dev») mai. */
export function eVersioneNuova(aperta: string | null, servita: string | null): boolean {
  if (!aperta || !servita || aperta === 'dev' || servita === 'dev') return false
  return aperta !== servita
}

/** Ogni quanto si chiede al sito la versione mentre la pagina è aperta. */
export const OGNI_MS = 30_000;
/**
 * Un controllo più vecchio di così si rifà prima di lasciar passare il tasto. Più largo del giro dei 30
 * secondi: con la scheda in primo piano il controllo è sempre fresco e il tasto parte subito; si ferma
 * solo dopo una pausa (scheda in secondo piano, il browser rallenta i timer, computer in stop).
 */
export const CONTROLLO_VALIDO_MS = 75_000;
/** Il controllo al momento del tasto non aspetta più di così: poi il tasto parte lo stesso. */
export const ATTESA_MAX_MS = 3_000;

/** Vero quando il controllo va rifatto prima di lasciar passare un tasto. */
export function controlloScaduto(ultimo: number | null, adesso: number): boolean {
  return ultimo == null || adesso - ultimo > CONTROLLO_VALIDO_MS
}

/** Selettore degli elementi che fanno un'azione: pulsanti, link, invii di modulo. */
export const SELETTORE_AZIONI = 'button, a[href], [role="button"], input[type="submit"], input[type="button"]';
