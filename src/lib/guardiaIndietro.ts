// Guardia del tasto «indietro» del browser (01/12/2026). Ogni pulsante dei Turni ha il suo
// indirizzo, quindi «indietro» cambia pulsante dentro la pagina: senza questa guardia le
// modifiche non salvate di «Regole e orari» sparirebbero senza la domanda salva / lascia / resta.
// L'ascolto si installa all'avvio (main.tsx), PRIMA del router: alla finestra gli ascolti
// partono nell'ordine in cui sono stati messi, quindi fermandolo qui il router non vede niente.
// Provato in Chromium: con il blocco si resta sull'indirizzo di prima, senza si torna indietro.

let blocco: (() => void) | null = null;
/** se dice si', l'«indietro» passa senza domanda (per esempio fra impostazioni che tengono le modifiche) */
let passa: (() => boolean) | null = null;
let ritorno = false;
let installata = false;

export function installaGuardiaIndietro(): void {
  if (installata || typeof window === 'undefined') return;
  installata = true;
  window.addEventListener('popstate', (e) => {
    // il passo avanti fatto qui sotto: il router non deve vederlo, per lui non ci si è mai mossi
    if (ritorno) { ritorno = false; e.stopImmediatePropagation(); return; }
    if (!blocco || passa?.()) return;
    e.stopImmediatePropagation();
    ritorno = true;
    const chiedi = blocco;
    window.history.go(1);
    chiedi();
  });
}

/** Ferma il tasto «indietro» finché non si chiama la funzione restituita; `chiedi` parte quando lo si preme. */
export function bloccaIndietro(chiedi: () => void, lasciaPassare?: () => boolean): () => void {
  blocco = chiedi;
  passa = lasciaPassare ?? null;
  return () => { if (blocco === chiedi) { blocco = null; passa = null; } };
}
