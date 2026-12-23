// Edge Function: closing-checks-run
//
// L'istruttoria serale dei controlli. Il report delle chiusure elenca le cose
// «da controllare»; qui ognuna viene presa in carico: il gestionale cerca la
// prova nei dati che ha già, sistema quello che può dimostrare, e dice il
// resto in chiaro a chi guida e all'amministrazione. Dove c'è qualcosa da
// imparare, scrive al negozio.
//
// Nata dal report del 3 novembre 2026 (quattro righe): due erano un difetto
// del controllo, che confrontava una per una le due ricevute di versamento di
// Brugnato invece di sommarle (1.270 + 2.485 = 3.755, il campo era giusto);
// una era vera e la cassiera l'aveva già spiegata in nota (Palmanova, 75,84 €
// di una fattura pagata in contanti il 28 ottobre e non scritta); la quarta
// era quella stessa nota, segnalata come se fosse un problema a sé.
//
// Il confine, non negoziabile: il gestionale NON riscrive mai i numeri
// contati a mano (fondo cassa, contanti da versare). Quelli li sa solo chi è
// in negozio. Può aggiungere una riga che un documento dimostra, correggere
// un campo che è la copia di un documento, e spegnere una segnalazione falsa.
// Ogni cosa che scrive lascia la prova e si può annullare.
//
// Chi la chiama:
// - pg_cron → closing_checks_tick() → closing_checks_dispatch() con il
//   segreto condiviso x-autofix-cron: body { run_id, company_id, closing_date }
// - a mano, con il service role o da super_advisor/contabile, per una prova:
//   body { company_id?, closing_date, dry_run: true } non scrive e non manda
//   niente, restituisce solo cosa farebbe.
//
// Sicurezza: service role solo qui dentro, RESEND_API_KEY nei secret delle
// function, nessun valore di tenant nel codice (destinatari, tolleranza e
// instradamento stanno in daily_report_settings; gli indirizzi dei negozi in
// anagrafica outlet).

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-autofix-cron",
};

const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const NON_SELLING = ["sede", "magazzino", "warehouse", "hq", "ufficio"];
/** Quanti giorni indietro si cerca una fattura pagata in contanti e non scritta. */
const GIORNI_FATTURA = 25;
/**
 * Quanti giorni, prima e dopo, si guardano per trovare la differenza opposta che
 * compensa quella di una giornata. Prima del 24/11/2026 si guardava solo
 * indietro: Palmanova aveva +34,75 il 18/11 e -34,75 il 21, e il 21 si chiudeva
 * da solo mentre il 18 restava rosso per una settimana, pur essendo spiegato.
 */
const GIORNI_VICINI = 3;
/**
 * Quanti giorni indietro il ripasso rilegge le segnalazioni ancora da fare.
 * Serve perche' ogni giornata viene istruita una volta sola (closing_check_runs
 * ha un vincolo unico su azienda e data): senza il ripasso, una spiegazione che
 * arriva dopo non la vedrebbe nessuno.
 */
const GIORNI_RIPASSO = 10;

function jsonError(status: number, message: string, code = "CLOSING_CHECKS_ERROR") {
  return new Response(JSON.stringify({ error: message, code, timestamp: new Date().toISOString() }),
    { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function jsonOk(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

function eur(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : "";
  const abs = Math.round(Math.abs(n) * 100);
  const int = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${int},${String(abs % 100).padStart(2, "0")} €`;
}
function dataIt(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MESI[m - 1]} ${y}`;
}
function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}
const r2 = (n: number) => Math.round(n * 100) / 100;
function romeToday(): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}
function giorniPrima(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}
function giorniDopo(iso: string, n: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Quanti giorni ci sono fra due date (negativo se la prima viene prima). */
function giorniFra(a: string, b: string): number {
  return Math.round((Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) / 86_400_000);
}
/**
 * Nome di battesimo di chi ha chiuso, per il saluto. Nelle chiusure si trova
 * sia «Marina Astuti» sia «Astuti Marina», quindi non si indovina: si cerca
 * quale parola è un nome vero nell'anagrafica dipendenti. Se nessuna lo è, si
 * saluta senza nome: meglio «Ciao,» che chiamare qualcuno col cognome.
 */
function nomeDiSaluto(closedBy: string | null, nomiVeri: Set<string>): string | null {
  const parti = (closedBy ?? "").trim().split(/[\s,]+/).filter(Boolean);
  for (const p of parti) {
    const chiave = p.toLowerCase();
    if (nomiVeri.has(chiave)) return p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
  }
  return null;
}

/** Un testo scritto a mano dal negozio, tagliato prima di finire in una mail. */
function corto(s: string | null, max = 120): string {
  const t = (s ?? "").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/**
 * La nota come l'ha scritta la cassiera, senza le righe che il gestionale
 * aggiunge dopo (cominciano con «[gg/mm/aaaa»): citarle nel messaggio al
 * negozio lo renderebbe illeggibile.
 */
function notaDellaCassiera(notes: string | null): string {
  const pulita = (notes ?? "").split(/\[\d{2}\/\d{2}\/\d{4}/)[0].trim();
  return pulita.length > 220 ? `${pulita.slice(0, 217)}…` : pulita;
}

// ─── Tipi ───
interface Settings {
  company_id: string; timezone: string | null; app_url: string | null;
  checks_recipients: string[]; checks_store_messages: boolean; checks_tolerance: number;
  checks_store_reply_to: string | null; checks_store_bcc: string[];
}
interface Outlet { id: string; name: string; email: string | null }
interface Closing {
  id: string; outlet_id: string; closing_date: string; status: string; is_closed_day: boolean;
  total_receipts: number; channels_total: number; invoices_total: number; receipts_difference: number;
  cash_expenses: number; customer_refunds: number; cash_deposit: number;
  cash_float_declared: number | null; cash_pending_declared: number | null;
  cash_float_expected: number | null; cash_difference: number | null;
  closed_by_name: string | null; notes: string | null;
  /** Vendite pagate ma senza scontrino fiscale, segnate dalla cassiera (migration 600). */
  unreceipted_sales?: number | null;
}
interface Line { id: string; closing_id: string; channel_id: string; amount: number }
interface Channel { id: string; kind: string; label: string }
interface Att {
  id: string; closing_id: string; target: string; line_id: string | null; expense_id: string | null;
  extraction_status: string | null; extracted: Record<string, unknown> | null;
}
interface Expense { id: string; closing_id: string; kind: string; amount: number; description: string | null }

type Outcome = "falso_allarme" | "sistemato" | "da_fare" | "informazione";
type Kind = "differenza_cassa" | "differenza_corrispettivi" | "foto_diversa" | "foto_mancante" | "bozza" | "nota";
/** Che lezione mandare al negozio: una per tipo di errore, testo fisso. */
type Lezione = "spesa_in_ritardo" | "annullo_nel_totale" | "campo_diverso_dalla_foto" | "chiusura_in_bozza" | "foto_mancante" | "serve_il_conteggio" | "conferma_ipotesi" | "presa_in_carico" | null;

interface Check {
  outlet: Outlet; closing: Closing | null;
  kind: Kind; amount: number | null; detail: string; fingerprint: string;
  outcome: Outcome; reason: string | null; action: string | null;
  /** Versione corta e senza tecnicismi, per il messaggio al negozio. */
  reasonBreve?: string | null;
  /** Solo per i numeri diversi dalla foto: quale campo, cosa è scritto, cosa dice la foto. */
  campo?: string; scritto?: number; letto?: string;
  undo_kind: "expense_row" | "fields" | null; undo_data: Record<string, unknown> | null;
  lezione: Lezione;
}

function numEstratto(e: Record<string, unknown> | null, key: string): number | null {
  if (!e) return null;
  const v = e[key];
  return typeof v === "number" && Number.isFinite(v) ? r2(v) : null;
}

/**
 * Il corrispettivo della foto dello scontrino di chiusura: quello stampato
 * (fiscal_total) se c'è, altrimenti le vendite meno annulli e resi. Stessa
 * regola di corrispettivoDaFoto in src/lib/cashClosings.ts e del report.
 */
function corrispettivoFoto(e: Record<string, unknown> | null): number | null {
  const fiscale = numEstratto(e, "fiscal_total");
  if (fiscale != null) return fiscale;
  const vendite = numEstratto(e, "amount");
  if (vendite == null) return null;
  const annulli = Math.max(numEstratto(e, "cancellations_total") ?? 0, 0);
  const resi = Math.max(numEstratto(e, "returns_total") ?? 0, 0);
  return r2(vendite - annulli - resi);
}

/**
 * Prima e seconda chiusura del registratore nella stessa giornata (22/12/2026):
 * una foto per numero di chiusura (l'ultima), numeri consecutivi, corrispettivi
 * sommati. Stessa regola di chiusureCheValgono nella pagina. null se non è il caso.
 */
function sommaDueChiusure(lette: { extracted: unknown }[]): number | null {
  const perNumero = new Map<number, number>();
  for (const a of lette) {
    const e = (a.extracted && typeof a.extracted === "object" ? a.extracted : null) as Record<string, unknown> | null;
    const n = e && typeof e.closure_number === "number" ? e.closure_number : null;
    const v = corrispettivoFoto(e);
    if (n == null || v == null) continue;
    perNumero.set(n, v);
  }
  if (perNumero.size < 2) return null;
  const numeri = [...perNumero.keys()].sort((x, y) => x - y);
  for (let k = 1; k < numeri.length; k++) if (numeri[k] - numeri[k - 1] !== 1) return null;
  return Math.round(numeri.reduce((s, n) => s + (perNumero.get(n) ?? 0), 0) * 100) / 100;
}

// ─── Testi per il negozio ───
// Patrizio, 20/11/2026: una sola mail per negozio, un saluto e una firma, e per
// ogni problema cosa non va e cosa fare, con parole da cassiera. Niente parole
// da gestionale («bozza», «corrispettivi», «la giornata non esiste»), niente colpe.
function giornoBreve(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${MESI[m - 1]}`;
}
/**
 * Alcune cause che la cassiera scrive in nota il gestionale non sa registrare:
 * non c'e' nessun campo dove metterle, quindi la differenza resta nei conti
 * anche quando la spiegazione e' giusta e completa. In quei casi chiederle di
 * ricontrollare gli scontrini e' sbagliato due volte: ha gia' guardato, e
 * guardando di nuovo non troverebbe niente. La giornata la prende in carico
 * l'amministrazione.
 *
 * L'elenco e' corto di proposito: ogni voce e' un caso visto davvero, e un
 * riconoscimento sbagliato cambia solo il tono del messaggio, mai l'esito
 * della segnalazione, che resta «da fare» per l'amministrazione.
 *
 * Roma Soratte, 14/11/2026: «Scontrino POS comprende 34,95 € di vendite di un
 * giorno precedente (POS non chiuso quel giorno): tolti dalla riga POS, sono
 * già nei corrispettivi di quel giorno». Spiegazione completa e corretta, e il
 * gestionale non ha un posto dove metterla: la differenza di 35,00 € resta.
 */
function causaNellaNota(nota: string): string | null {
  const t = nota.toLowerCase();
  const altroGiorno = /giorno precedente|giorni precedenti|giornata precedente|giorno prima|altro giorno|altra giornata|pos non chiuso|non chiuso quel giorno/.test(t);
  // Deve parlare di un incasso, non di qualunque cosa sia capitata un altro
  // giorno: «l'altro giorno ho chiamato l'assistenza» non c'entra niente.
  const diUnIncasso = /pos|scontrin|vendit|incass|corrispettiv/.test(t);
  // E non deve negarla: «non viene da un altro giorno» dice il contrario.
  const negata = /non (viene|dipende|c'entra|si tratta|sono|è|e')/.test(t);
  if (altroGiorno && diUnIncasso && !negata) {
    return "un incasso di un altro giorno è finito sulla chiusura di questa giornata";
  }
  return null;
}

/** «ROMA SORATTE» → «Roma Soratte», per l'oggetto della mail. */
function nomeNegozio(n: string): string {
  return n.toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_m, sep: string, l: string) => sep + l.toUpperCase());
}
/**
 * Una voce della mail: cosa non va e cosa fare. Tre strade: `daFare` (tocca al
 * negozio), `inCarico` (la prende l'amministrazione, il negozio non fa niente)
 * e nessuna delle due (l'abbiamo gia' sistemata noi).
 */
type VoceMail = { testo: string; daFare: boolean; inCarico?: boolean };
function voceLezione(c: Check): VoceMail | null {
  if (!c.lezione || !c.closing) return null;
  const aperta = c.closing.status === "bozza";
  switch (c.lezione) {
    case "chiusura_in_bozza":
      return { daFare: true, testo: "La chiusura non è stata confermata. Apri la chiusura e premi «Conferma chiusura» in fondo alla pagina: finché non è confermata, la sera dopo la cassa non torna." };
    case "campo_diverso_dalla_foto": {
      // Totale incassato diverso dalla somma dei pagamenti: non è un problema di foto.
      if (c.kind === "differenza_corrispettivi") {
        const totale = num(c.closing.total_receipts) + num(c.closing.invoices_total);
        const pagamenti = num(c.closing.channels_total);
        const dove = aperta ? "correggilo prima di confermare la chiusura." : "chiedi all'amministrazione di riaprire la chiusura e correggilo.";
        return { daFare: true, testo: `Il totale dell'incasso (${eur(totale)}) non è uguale alla somma di contanti, POS e altri pagamenti (${eur(pagamenti)}): la differenza è ${eur(Math.abs(totale - pagamenti))}. Controlla i numeri con gli scontrini: se ne trovi uno sbagliato, ${dove}` };
      }
      const come = aperta ? "correggi il numero prima di confermare la chiusura." : "chiedi all'amministrazione di riaprire la chiusura e correggi il numero.";
      return { daFare: true, testo: (c.campo && c.scritto != null && c.letto
        ? `Hai scritto ${eur(c.scritto)} come ${c.campo}, ma sulla foto c'è ${c.letto}. Controlla con il foglio in mano e, se è giusta la foto, ${come}`
        : `Un numero scritto non è uguale a quello della foto. Controlla con il foglio in mano e, se è giusta la foto, ${come}`) };
    }
    case "foto_mancante":
      return { daFare: true, testo: "Manca la foto dello scontrino di chiusura della cassa. Se ce l'hai ancora, apri la chiusura e caricala." };
    case "serve_il_conteggio": {
      // La differenza di cassa che nessun documento spiega. I due numeri
      // contati li abbiamo gia' (li ha scritti lei nella chiusura), quindi non
      // si richiedono: si rileggono, perche' l'unica cosa che puo' dire solo
      // lei e' se ricontando le tornano. Regola: niente liste da compilare a
      // mano, un dato che il documento ha non si chiede.
      if (aperta) return null;  // in bozza basta la voce «conferma la chiusura»
      const contato = num(c.closing.cash_float_declared) + num(c.closing.cash_pending_declared);
      const ammanco = num(c.amount) < 0;
      const quanto = eur(Math.abs(num(c.amount)));
      // Si nomina solo quello che il codice guarda davvero: le fatture pagate
      // in contanti si cercano solo quando manca qualcosa, e la sera i giorni
      // dopo non ci sono ancora.
      const guardato = ammanco
        ? "Abbiamo già guardato le spese e i versamenti di quella giornata, le fatture pagate in contanti e i tre giorni prima"
        : "Abbiamo già guardato le spese e i versamenti di quella giornata e i tre giorni prima";
      return { daFare: true, testo: `Nella cassa del ${giornoBreve(c.closing.closing_date)} ${ammanco ? `mancano ${quanto}` : `ci sono ${quanto} in più`}. Hai scritto ${eur(num(c.closing.cash_float_declared))} di fondo cassa e ${eur(num(c.closing.cash_pending_declared))} da versare, in tutto ${eur(contato)}; con gli incassi, le spese e il versamento di quel giorno a noi risulta che nel cassetto dovrebbero essere ${eur(num(c.closing.cash_float_expected))}. ${guardato}, e non abbiamo trovato niente che spieghi la cifra. Ci dici se, ricontando, ti torna ${eur(contato)} o un numero diverso? Se ti viene in mente cos'è stato (una spesa pagata con i contanti, soldi usciti o entrati in un altro giorno), scrivilo nella risposta: la chiusura la sistemiamo noi. Se invece nei prossimi giorni la cifra si spiega da sé, per esempio perché si compensa con un'altra giornata, ce ne accorgiamo noi e lasciamo perdere.` };
    }
    case "conferma_ipotesi": {
      // Qui il gestionale ha un'ipotesi e le manca solo il «sì» di chi era in
      // negozio. Non si chiede un conteggio: si chiede una conferma.
      if (aperta) return null;  // in bozza basta la voce «conferma la chiusura»
      const quanto = eur(Math.abs(num(c.amount)));
      const verso = num(c.amount) < 0 ? `mancavano ${quanto}` : `c'erano ${quanto} in più`;
      return { daFare: true, testo: `Nella cassa del ${giornoBreve(c.closing.closing_date)} ${verso}. Secondo noi ${c.reasonBreve ?? "i soldi sono stati contati in un altro giorno"}. Ci confermi che è andata così? Se è così rispondi solo «confermo» e sistemiamo noi la chiusura; se non ti torna, scrivici cosa ricordi.` };
    }
    case "presa_in_carico": {
      // La nota spiega la causa, e il gestionale non ha un campo dove
      // registrarla: non si chiede niente al negozio, si dice che la
      // prendiamo in carico noi. Non si promette che e' sistemata: la
      // segnalazione resta aperta per l'amministrazione.
      const quanto = eur(Math.abs(num(c.amount)));
      return { daFare: false, inCarico: true, testo: `Abbiamo letto quello che hai scritto, e ci basta: ci hai spiegato che ${c.reasonBreve ?? "la differenza viene da un'altra giornata"}. Il gestionale non ha un posto dove registrarlo, quindi nei nostri conti la differenza di ${quanto} resta lì: la prende in carico l'amministrazione. Per questa non devi fare niente.` };
    }
    case "spesa_in_ritardo":
      return { daFare: false, testo: `In cassa mancavano ${eur(Math.abs(num(c.amount)))}. ${c.reasonBreve ?? ""} L'abbiamo segnata noi, non devi fare niente. La prossima volta: quando paghi qualcosa con i soldi della cassa, segnalo nella chiusura della stessa sera e fai la foto della fattura o dello scontrino.`.replace(/\s+/g, " ") };
    case "annullo_nel_totale":
      return { daFare: false, testo: `C'era una differenza di ${eur(Math.abs(num(c.amount)))}, uguale agli scontrini annullati. ${c.reasonBreve ?? ""} L'abbiamo corretto noi, non devi fare niente. La prossima volta: se annulli uno scontrino, nel totale e nei contanti scrivi solo i soldi entrati davvero e spiega nella nota cosa è successo.`.replace(/\s+/g, " ") };
    default:
      return null;
  }
}
/** La mail al negozio: tutte le voci di una chiusura in un solo messaggio. */
function mailAlNegozio(lista: Check[], nome: string | null, azienda: string | null): { subject: string; text: string } | null {
  // Un annullo può far scattare due controlli (totale e cassa): nella mail basta una voce.
  const viste = new Set<string>();
  const voci = lista.filter((c) => {
    if (c.lezione !== "annullo_nel_totale") return true;
    if (viste.has("annullo")) return false;
    viste.add("annullo"); return true;
  }).map(voceLezione).filter((v): v is VoceMail => v != null);
  const primo = lista[0];
  if (voci.length === 0 || !primo.closing) return null;
  const giorno = giornoBreve(primo.closing.closing_date);
  const daSistemare = voci.filter((v) => v.daFare).length;
  const inCarico = voci.filter((v) => v.inCarico).length;
  const n = voci.length;
  // Tre aperture diverse, perche' «abbiamo già sistemato noi» su una cosa che
  // prendiamo in carico e non abbiamo sistemato sarebbe una bugia.
  const apertura = n === 1
    ? (daSistemare ? `nella chiusura del ${giorno} c'è una cosa da sistemare:`
      : inCarico ? `nella chiusura del ${giorno} c'è una cosa che prendiamo in carico noi:`
      : `nella chiusura del ${giorno} c'era una cosa che abbiamo già sistemato noi. Te la scriviamo così la prossima volta lo sai:`)
    : daSistemare === n ? `nella chiusura del ${giorno} ci sono ${n} cose da sistemare:`
    : daSistemare === 0 && inCarico === n ? `nella chiusura del ${giorno} ci sono ${n} cose che prendiamo in carico noi:`
    : daSistemare === 0 && inCarico > 0 ? `nella chiusura del ${giorno} ci sono ${n} cose: qualcuna l'abbiamo già sistemata noi, le altre le prendiamo in carico. Te le scriviamo così le sai:`
    : daSistemare === 0 ? `nella chiusura del ${giorno} c'erano ${n} cose che abbiamo già sistemato noi. Te le scriviamo così la prossima volta lo sai:`
    : `nella chiusura del ${giorno} ci sono ${n} cose:`;
  const corpo = n === 1 ? voci[0].testo : voci.map((v, i) => `${i + 1}. ${v.testo}`).join("\n\n");
  // La nota della cassiera si cita una volta sola, in apertura, e solo se le
  // resta qualcosa da fare: ripeterla in ogni voce (come faceva la prima
  // versione del 24/11/2026) la fa uscire due o tre volte nella stessa mail,
  // anche accanto a voci che con la nota non c'entrano.
  const notaScritta = notaDellaCassiera(primo.closing.notes);
  const apre = notaScritta && daSistemare > 0
    ? `abbiamo letto quello che hai scritto («${notaScritta}»), ma il conto non torna ancora. ${apertura.charAt(0).toUpperCase()}${apertura.slice(1)}`
    : apertura;
  const text = `${nome ? `Ciao ${nome},` : "Ciao,"}\n\n${apre}\n\n${corpo}\n\nSe qualcosa non ti torna, rispondi a questa mail.\n\nGrazie,\n${azienda ? `Amministrazione ${azienda}` : "L'amministrazione"}`;
  const esito = daSistemare === 0 && inCarico > 0 ? "ci pensiamo noi"
    : daSistemare === 0 ? "abbiamo sistemato noi"
    : daSistemare === 1 ? "una cosa da sistemare" : `${daSistemare} cose da sistemare`;
  return { subject: `${nomeNegozio(primo.outlet.name)}, chiusura del ${giorno}: ${esito}`, text };
}

// ─── L'istruttoria ───
/** Una segnalazione vecchia chiusa dal ripasso, per la mail di esito. */
interface Ripassata { outlet: string; closing_date: string; detail: string; reason: string }

/**
 * Il ripasso delle segnalazioni vecchie.
 *
 * Ogni giornata viene istruita una volta sola: `closing_checks_dispatch` ha un
 * vincolo unico su azienda e data e non riparte mai per una data gia' vista.
 * Quindi una segnalazione che il tempo spiega (la differenza opposta che arriva
 * due giorni dopo, i numeri corretti dall'amministrazione, la cassa attesa
 * ricalcolata) restava rossa per sempre, anche quando non c'era piu' niente da
 * fare: Palmanova, 18 novembre 2026, rossa una settimana con la spiegazione
 * scritta nella giornata del 21.
 *
 * Il ripasso rilegge le segnalazioni ancora «da fare» dei GIORNI_RIPASSO giorni
 * prima e le chiude quando non c'e' piu' niente da fare. Chiude soltanto: non
 * apre segnalazioni nuove, non manda messaggi ai negozi e non cancella niente
 * (la riga resta, con scritto perche' e' stata chiusa). Non tocca le righe
 * decise da una persona (`resolved_by` scritto).
 */
async function ripassaVecchie(
  admin: SupabaseClient, s: Settings, date: string, dryRun: boolean,
): Promise<Ripassata[]> {
  const tol = num(s.checks_tolerance);
  const tolV = Math.max(tol, 0.005);
  const dal = giorniPrima(date, GIORNI_RIPASSO);

  const { data: aperteRows, error: eAperte } = await admin.from("closing_checks")
    .select("id, closing_id, closing_date, outlet_id, kind, detail")
    .eq("company_id", s.company_id).eq("outcome", "da_fare").is("resolved_by", null)
    .in("kind", ["differenza_cassa", "differenza_corrispettivi"])
    .gte("closing_date", dal).lt("closing_date", date)
    .order("closing_date");
  if (eAperte) { console.error("[closing-checks-run] ripasso, segnalazioni:", eAperte.message); return []; }
  type Aperta = { id: string; closing_id: string | null; closing_date: string; outlet_id: string | null; kind: string; detail: string };
  const aperte = ((aperteRows ?? []) as Aperta[]).filter((a) => a.closing_id && a.outlet_id);
  if (aperte.length === 0) return [];

  const closingIds = [...new Set(aperte.map((a) => a.closing_id as string))];
  const outletIds = [...new Set(aperte.map((a) => a.outlet_id as string))];

  const { data: chRows } = await admin.from("outlet_daily_closings")
    .select("id, outlet_id, closing_date, status, cash_difference, receipts_difference, notes")
    .in("id", closingIds);
  type Ch = { id: string; outlet_id: string; closing_date: string; status: string; cash_difference: number | null; receipts_difference: number | null; notes: string | null };
  const perId = new Map(((chRows ?? []) as Ch[]).map((c) => [c.id, c]));

  // I giorni vicini di quei negozi, per la differenza opposta: dal piu' vecchio
  // meno GIORNI_VICINI fino a oggi piu' GIORNI_VICINI.
  const { data: viciniRows } = await admin.from("outlet_daily_closings")
    .select("id, outlet_id, closing_date, status, cash_difference")
    .in("outlet_id", outletIds)
    .gte("closing_date", giorniPrima(dal, GIORNI_VICINI)).lte("closing_date", giorniDopo(date, GIORNI_VICINI));
  type Vicino = { id: string; outlet_id: string; closing_date: string; status: string; cash_difference: number | null };
  const vicini = (viciniRows ?? []) as Vicino[];

  const { data: oRows } = await admin.from("outlets").select("id, name").in("id", outletIds);
  const nomeOutlet = new Map(((oRows ?? []) as Array<{ id: string; name: string }>).map((o) => [o.id, o.name]));

  const fatte: Ripassata[] = [];
  // Una differenza opposta spiega UNA giornata sola: senza questo, +10 il 18 e
  // +10 il 19 con -10 il 21 si chiuderebbero tutte e due con lo stesso -10.
  const oppostaUsata = new Set<string>();
  for (const a of aperte) {
    const ch = perId.get(a.closing_id as string);
    if (!ch) continue;                     // chiusura non piu' trovata: la guarda una persona
    if (ch.status === "bozza") continue;   // giornata riaperta: non e' ancora assestata
    const diff = a.kind === "differenza_cassa" ? ch.cash_difference : ch.receipts_difference;
    // Differenza che non si legge piu' (fondo contato cancellato): non e' una
    // differenza spiegata, e il ripasso non la chiude. La guarda una persona.
    if (diff == null) continue;
    let reason: string | null = null;

    if (Math.abs(num(diff)) <= tol) {
      reason = `La differenza non c'è più: oggi quella giornata è a ${eur(num(diff))}, dentro la tolleranza di ${eur(tol)}. Chiusa dal ripasso del ${dataIt(date)}.`;
    } else if (a.kind === "differenza_cassa") {
      const d = num(diff);
      const nota = notaDellaCassiera(ch.notes);
      const opposta = vicini
        .filter((v) => v.outlet_id === ch.outlet_id && v.id !== ch.id && v.status !== "bozza"
          && !oppostaUsata.has(v.id)
          && v.cash_difference != null && Math.abs(num(v.cash_difference)) >= 0.005
          && Math.abs(num(v.cash_difference) + d) <= tolV
          && Math.abs(giorniFra(v.closing_date, ch.closing_date)) <= GIORNI_VICINI)
        .sort((x, y) => Math.abs(giorniFra(x.closing_date, ch.closing_date)) - Math.abs(giorniFra(y.closing_date, ch.closing_date)))[0];
      // Senza la nota della cassiera la compensazione resta un indizio: la riga
      // resta da fare, come fa l'istruttoria del giorno.
      if (opposta && nota) {
        reason = `Il ${dataIt(opposta.closing_date)} c'era la differenza opposta di ${eur(num(opposta.cash_difference))}: si compensano (soldi usciti o entrati un giorno e registrati in un altro). La cassiera ha scritto: «${nota}». Visto dal ripasso del ${dataIt(date)}.`;
        oppostaUsata.add(opposta.id);
      }
    }
    if (!reason) continue;

    if (!dryRun) {
      const { error } = await admin.from("closing_checks")
        .update({ outcome: "falso_allarme", reason, resolved_at: new Date().toISOString() })
        .eq("id", a.id).eq("outcome", "da_fare").is("resolved_by", null);
      if (error) { console.error("[closing-checks-run] ripasso, chiusura riga:", error.message); continue; }
    }
    fatte.push({ outlet: nomeOutlet.get(a.outlet_id as string) ?? "", closing_date: a.closing_date, detail: a.detail, reason });
  }
  return fatte;
}

async function istruisci(
  admin: SupabaseClient, s: Settings, date: string, dryRun: boolean,
): Promise<{ checks: Check[]; outlets: number; chiusure: number; nomiVeri: Set<string> }> {
  const [{ data: outletRows }, { data: closingRows }, { data: channelRows }] = await Promise.all([
    admin.from("outlets").select("id, name, email").eq("company_id", s.company_id),
    admin.from("outlet_daily_closings")
      .select("id, outlet_id, closing_date, status, is_closed_day, total_receipts, channels_total, invoices_total, receipts_difference, cash_expenses, customer_refunds, cash_deposit, cash_float_declared, cash_pending_declared, cash_float_expected, cash_difference, closed_by_name, notes, unreceipted_sales")
      .eq("company_id", s.company_id).eq("closing_date", date),
    admin.from("outlet_payment_channels").select("id, kind, label").eq("company_id", s.company_id),
  ]);

  const outlets = ((outletRows ?? []) as Outlet[]).filter((o) => !NON_SELLING.some((w) => o.name.toLowerCase().includes(w)));
  const closings = (closingRows ?? []) as Closing[];
  const channels = new Map(((channelRows ?? []) as Channel[]).map((c) => [c.id, c]));
  const ids = closings.map((c) => c.id);

  const [{ data: lineRows }, { data: attRows }, { data: expRows }] = ids.length > 0
    ? await Promise.all([
      admin.from("outlet_daily_closing_lines").select("id, closing_id, channel_id, amount").in("closing_id", ids),
      admin.from("outlet_daily_closing_attachments").select("id, closing_id, target, line_id, expense_id, extraction_status, extracted").in("closing_id", ids),
      admin.from("outlet_daily_closing_expenses").select("id, closing_id, kind, amount, description").in("closing_id", ids),
    ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const lines = (lineRows ?? []) as Line[];
  const atts = (attRows ?? []) as Att[];
  const expenses = (expRows ?? []) as Expense[];

  // I nomi di battesimo veri, per salutare chi ha chiuso col suo nome e non
  // col cognome: «Astuti Marina» → Marina.
  const { data: nomiRows } = await admin.from("employees").select("nome, first_name").eq("company_id", s.company_id);
  const nomiVeri = new Set(((nomiRows ?? []) as Array<{ nome: string | null; first_name: string | null }>)
    .flatMap((r) => [r.nome, r.first_name])
    .filter((n): n is string => !!n && n.trim().length > 1)
    .map((n) => n.trim().toLowerCase()));

  const checks: Check[] = [];

  for (const outlet of outlets) {
    const c = closings.find((x) => x.outlet_id === outlet.id);
    if (!c || c.is_closed_day) continue;

    const mieLinee = lines.filter((l) => l.closing_id === c.id);
    const mieFoto = atts.filter((a) => a.closing_id === c.id);
    const mieSpese = expenses.filter((e) => e.closing_id === c.id);
    const letteDi = (target: string) => mieFoto.filter((a) => a.target === target && ["letta", "da_rivedere"].includes(a.extraction_status ?? ""));
    const rigaContanti = mieLinee.find((l) => channels.get(l.channel_id)?.kind === "contanti");
    const nota = notaDellaCassiera(c.notes);
    // Se la nota nomina una causa che il gestionale non sa registrare, al
    // negozio non si chiede di ricontrollare: la giornata la prende in carico
    // l'amministrazione (Patrizio, 24/11/2026, dal caso di Roma Soratte del 14).
    const causaNota = nota ? causaNellaNota(nota) : null;
    // La tolleranza vale per OGNI confronto di soldi, non solo per la cassa
    // (Patrizio, 18/11/2026: «fino a un euro si puo' sbagliare»). Roma Soratte
    // del 17/11 mandava due righe da controllare per 20 centesimi: la
    // differenza e la nota che la spiegava. Una giornata dentro la tolleranza
    // «quadra», quindi la nota torna a essere informazione e non un problema.
    const tolG = num(s.checks_tolerance);
    const quadra = Math.abs(num(c.receipts_difference)) <= tolG && (c.cash_difference == null || Math.abs(num(c.cash_difference)) <= tolG);
    void mieSpese;
    // La nota della cassiera entra nel motivo della segnalazione, e dal
    // 24/11/2026 anche nel messaggio al negozio: prima la nota spegneva il
    // messaggio del tutto, cioe' proprio quando la sua spiegazione non bastava
    // il negozio non lo sapeva. Ora la mail la cita una volta («abbiamo letto,
    // ma il conto non torna ancora») e chiede solo quello che puo' sapere solo
    // chi era in negozio.
    const notaReason = nota ? `La cassiera ha scritto: «${nota}»` : null;

    const base = { outlet, closing: c } as const;

    // 1. Chiusura ancora in bozza
    if (c.status === "bozza") {
      checks.push({
        ...base, kind: "bozza", amount: null, fingerprint: "bozza",
        detail: "chiusura ancora in bozza, non confermata",
        outcome: "da_fare", reason: null, action: null, undo_kind: null, undo_data: null,
        lezione: "chiusura_in_bozza",
      });
    }

    // 2. Manca la foto dello scontrino di chiusura
    if (!mieFoto.some((a) => a.target === "totale")) {
      checks.push({
        ...base, kind: "foto_mancante", amount: null, fingerprint: "totale",
        detail: "manca la foto dello scontrino di chiusura",
        outcome: "da_fare", reason: null, action: null, undo_kind: null, undo_data: null,
        lezione: "foto_mancante",
      });
    }

    // 3. Foto diverse da quanto scritto.
    //    Il versamento può avere più ricevute: lì conta la SOMMA (Brugnato,
    //    3 novembre). Il totale può avere più foto che sono documenti diversi
    //    (chiusura del registratore e scontrini POS): basta che una combaci.
    const versFoto = letteDi("versamento").map((a) => numEstratto(a.extracted, "amount")).filter((v): v is number => v != null);
    if (versFoto.length > 0) {
      const somma = r2(versFoto.reduce((a, b) => a + b, 0));
      const scritto = num(c.cash_deposit);
      // Arrotondato al centesimo prima di confrontare: in virgola mobile
      // 101,2 - 100,2 fa 1,0000000000000142 e una differenza di un euro tondo
      // finirebbe segnalata contro la regola «fino a un euro».
      const unaCombacia = versFoto.some((v) => r2(Math.abs(v - scritto)) <= tolG);
      if (Math.abs(somma - scritto) < 0.005 && versFoto.length > 1) {
        checks.push({
          ...base, kind: "foto_diversa", amount: scritto, fingerprint: "versamento",
          detail: `versamento scritto ${eur(scritto)}`,
          outcome: "falso_allarme",
          reason: `Le ricevute sono ${versFoto.length} e sommano a ${eur(somma)}: ${versFoto.map((v) => eur(v)).join(" + ")}. Il campo è giusto.`,
          action: null, undo_kind: null, undo_data: null, lezione: null,
        });
      } else if (!unaCombacia && r2(Math.abs(somma - scritto)) > tolG) {
        checks.push({
          ...base, kind: "foto_diversa", amount: scritto, fingerprint: "versamento",
          detail: `versamento scritto ${eur(scritto)} ma dalle ricevute risulta ${eur(somma)}${versFoto.length > 1 ? ` (${versFoto.map((v) => eur(v)).join(" + ")})` : ""}`,
          campo: "versamento in banca", scritto, letto: eur(somma),
          outcome: "da_fare", reason: notaReason, action: null, undo_kind: null, undo_data: null,
          lezione: "campo_diverso_dalla_foto",
        });
      }
    }

    // Il totale si confronta con la foto DOPO i passi 4 e 5, perché un annullo
    // sistemato lì cambia il totale scritto (vedi totScritto, sotto).
    let totScritto = num(c.total_receipts);

    for (const a of letteDi("canale")) {
      const letto = numEstratto(a.extracted, "amount");
      const l = mieLinee.find((x) => x.id === a.line_id);
      if (letto == null || !l) continue;
      const etichetta = channels.get(l.channel_id)?.label ?? "canale";
      if (r2(Math.abs(num(l.amount) - letto)) > tolG) {
        checks.push({
          ...base, kind: "foto_diversa", amount: num(l.amount), fingerprint: `canale:${l.id}`,
          detail: `${etichetta} scritto ${eur(num(l.amount))} ma dalla foto risulta ${eur(letto)}`,
          campo: `importo di ${etichetta}`, scritto: num(l.amount), letto: eur(letto),
          outcome: "da_fare", reason: notaReason, action: null, undo_kind: null, undo_data: null,
          lezione: "campo_diverso_dalla_foto",
        });
      }
    }

    // 4. Corrispettivi e mezzi di pagamento che non tornano
    const diffCorr = num(c.receipts_difference);
    if (Math.abs(diffCorr) >= 0.005) {
      const annulli = letteDi("totale").map((a) => numEstratto(a.extracted, "cancellations_total")).find((v) => v != null && v > 0) ?? null;
      if (Math.abs(diffCorr) <= tolG) {
        // Centesimi: un mezzo di pagamento battuto per 0,20 in piu' o in meno
        // non e' un problema da girare a nessuno (Roma Soratte, 17 novembre).
        checks.push({
          ...base, kind: "differenza_corrispettivi", amount: diffCorr, fingerprint: "arrotondamento",
          detail: `totale incassato e somma dei mezzi di pagamento non quadrano (differenza ${eur(diffCorr)})`,
          outcome: "falso_allarme",
          reason: `Differenza sotto la tolleranza di ${eur(tolG)}.`,
          action: null, undo_kind: null, undo_data: null, lezione: null,
        });
      } else if (annulli != null && Math.abs(diffCorr - annulli) < 0.005) {
        const prima = num(c.total_receipts);
        const dopo = r2(prima - annulli);
        const action = `Totale corrispettivi riportato al netto dell'annullo: da ${eur(prima)} a ${eur(dopo)}.`;
        if (!dryRun) {
          await admin.from("outlet_daily_closings").update({ total_receipts: dopo }).eq("id", c.id);
        }
        totScritto = dopo;
        checks.push({
          ...base, kind: "differenza_corrispettivi", amount: diffCorr, fingerprint: "annullo",
          detail: `totale incassato e somma dei mezzi di pagamento non quadrano (differenza ${eur(diffCorr)})`,
          outcome: "sistemato",
          reason: `Lo scontrino di chiusura segna ${eur(annulli)} di annulli, esattamente la differenza: il totale era scritto lordo.`,
          reasonBreve: "Il totale era scritto compresi gli annulli, che invece non sono soldi incassati.",
          action, undo_kind: "fields", undo_data: { total_receipts: prima },
          lezione: "annullo_nel_totale",
        });
      } else {
        checks.push({
          ...base, kind: "differenza_corrispettivi", amount: diffCorr, fingerprint: "diff",
          detail: `totale incassato e somma dei mezzi di pagamento non quadrano (differenza ${eur(diffCorr)})`,
          outcome: "da_fare", reason: notaReason, reasonBreve: causaNota,
          action: null, undo_kind: null, undo_data: null,
          // Solo qui: `amount` e' la differenza vera (diffCorr), e questo e' il
          // caso visto (Roma Soratte, 14/11/2026). Nei controlli «foto diversa»
          // `amount` e' l'importo scritto, non la differenza: scriverlo in una
          // mail come «la differenza» sarebbe una cifra falsa.
          lezione: causaNota && c.status !== "bozza" ? "presa_in_carico" : "campo_diverso_dalla_foto",
        });
      }
    }

    // 5. Il contante in cassa
    const diffCassa = c.cash_difference == null ? null : num(c.cash_difference);
    if (diffCassa != null && Math.abs(diffCassa) >= 0.005) {
      const tol = num(s.checks_tolerance);
      const annulli = letteDi("totale").map((a) => numEstratto(a.extracted, "cancellations_total")).find((v) => v != null && v > 0) ?? null;

      if (Math.abs(diffCassa) <= tol) {
        // Arrotondamento. Spesso il giorno vicino ha l'opposto: Franciacorta
        // +0,16 il 15 e -0,16 il 16, -0,20 il 24 e +0,20 il 25 di ottobre.
        // Si guarda nei tre giorni prima e nei tre dopo: la differenza opposta
        // puo' arrivare anche dopo (vedi GIORNI_VICINI).
        const { data: vicini } = await admin.from("outlet_daily_closings")
          .select("closing_date, cash_difference")
          .eq("outlet_id", outlet.id)
          .gte("closing_date", giorniPrima(date, GIORNI_VICINI)).lte("closing_date", giorniDopo(date, GIORNI_VICINI))
          .neq("id", c.id);
        const compensa = ((vicini ?? []) as Array<{ closing_date: string; cash_difference: number | null }>)
          .find((v) => v.cash_difference != null && Math.abs(num(v.cash_difference) + diffCassa) < 0.005);
        checks.push({
          ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "arrotondamento",
          detail: `contante in cassa ${diffCassa > 0 ? "in eccedenza" : "in ammanco"} di ${eur(Math.abs(diffCassa))}`,
          outcome: "falso_allarme",
          reason: compensa
            ? `Arrotondamento sotto la tolleranza di ${eur(tol)}, e il ${dataIt(compensa.closing_date)} c'era la differenza opposta: si compensano.`
            : `Arrotondamento sotto la tolleranza di ${eur(tol)}.`,
          action: null, undo_kind: null, undo_data: null, lezione: null,
        });
      } else if (annulli != null && diffCassa < 0 && Math.abs(diffCassa + annulli) < 0.005 && rigaContanti && num(rigaContanti.amount) >= annulli) {
        // L'annullo era in contanti: quei soldi non sono entrati, ma nei
        // totali del registratore ci sono ancora (Franciacorta, 12 ottobre).
        const totPrima = num(c.total_receipts);
        const cashPrima = num(rigaContanti.amount);
        const totDopo = r2(totPrima - annulli);
        const cashDopo = r2(cashPrima - annulli);
        const action = `Totale e contanti riportati al netto dell'annullo: ${eur(totPrima)} → ${eur(totDopo)} e ${eur(cashPrima)} → ${eur(cashDopo)}.`;
        if (!dryRun) {
          await admin.from("outlet_daily_closing_lines").update({ amount: cashDopo }).eq("id", rigaContanti.id);
          await admin.from("outlet_daily_closings").update({ total_receipts: totDopo }).eq("id", c.id);
        }
        totScritto = totDopo;
        checks.push({
          ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "annullo_contanti",
          detail: `contante in cassa in ammanco di ${eur(Math.abs(diffCassa))}`,
          outcome: "sistemato",
          reason: `Lo scontrino di chiusura segna ${eur(annulli)} di annulli, esattamente la cifra che manca: lo scontrino annullato era in contanti, quindi quei soldi non sono mai entrati.`,
          reasonBreve: "Lo scontrino annullato era in contanti, quindi quei soldi non sono mai entrati in cassa.",
          action, undo_kind: "fields", undo_data: { total_receipts: totPrima, line_id: rigaContanti.id, line_amount: cashPrima },
          lezione: "annullo_nel_totale",
        });
      } else {
        // Una fattura pagata con i contanti della cassa e non scritta?
        // (Palmanova, 3 novembre: RICA GEST del 28 ottobre, 75,84 €.)
        let sistemata = false;
        if (diffCassa < 0) {
          const importo = r2(Math.abs(diffCassa));
          const { data: cand } = await admin.from("payables")
            .select("id, supplier_name, invoice_number, invoice_date, gross_amount, payment_method")
            .eq("company_id", s.company_id).eq("gross_amount", importo)
            .gte("invoice_date", giorniPrima(date, GIORNI_FATTURA)).lte("invoice_date", date);
          const fatture = ((cand ?? []) as Array<{ id: string; supplier_name: string | null; invoice_number: string | null; invoice_date: string; gross_amount: number; payment_method: string | null }>)
            .filter((f) => (f.payment_method ?? "") === "contanti");
          // Già scritta in una chiusura? Si cerca il numero nelle righe.
          const giaScritte = new Set(expenses.filter((e) => e.kind === "pagamento_fattura").map((e) => (e.description ?? "").toLowerCase()));
          const libere = fatture.filter((f) => !Array.from(giaScritte).some((d) => f.invoice_number && d.includes(f.invoice_number.toLowerCase())));
          if (libere.length === 1) {
            const f = libere[0];
            const descr = `Fattura ${f.supplier_name ?? "fornitore"} ${f.invoice_number ?? ""} del ${dataIt(f.invoice_date)}, pagata con i contanti della cassa`.replace(/\s+/g, " ").trim();
            if (!dryRun) {
              await admin.from("outlet_daily_closing_expenses").insert({
                closing_id: c.id, company_id: s.company_id, outlet_id: outlet.id,
                kind: "pagamento_fattura", amount: importo, description: descr, sort_order: 0,
              });
            }
            checks.push({
              ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "fattura_in_contanti",
              detail: `contante in cassa in ammanco di ${eur(Math.abs(diffCassa))}`,
              outcome: "sistemato",
              reason: `È la fattura ${f.supplier_name ?? ""} ${f.invoice_number ?? ""} del ${dataIt(f.invoice_date)}, ${eur(num(f.gross_amount))}, pagata in contanti e già segnata come pagata ai fornitori${nota ? `; la cassiera l'aveva scritto in nota: «${nota}»` : ""}.`.replace(/\s+/g, " "),
              reasonBreve: `Avevi ragione: era la fattura ${f.supplier_name ?? "del fornitore"} ${f.invoice_number ?? ""} del ${dataIt(f.invoice_date)}, pagata con i contanti della cassa.`.replace(/\s+/g, " "),
              action: "L'abbiamo registrata noi come fattura pagata in contanti.",
              undo_kind: "expense_row", undo_data: { payable_id: f.id, amount: importo, description: descr },
              lezione: "spesa_in_ritardo",
            });
            sistemata = true;
          } else if (libere.length > 1) {
            checks.push({
              ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "fatture_possibili",
              detail: `contante in cassa in ammanco di ${eur(Math.abs(diffCassa))}`,
              outcome: "da_fare",
              reason: `Ci sono ${libere.length} fatture pagate in contanti da ${eur(importo)} che potrebbero essere questa: ${libere.map((f) => `${f.supplier_name ?? ""} ${f.invoice_number ?? ""} del ${dataIt(f.invoice_date)}`).join("; ")}. Serve una persona per scegliere.`,
              action: null, undo_kind: null, undo_data: null, lezione: null,
            });
            sistemata = true;
          }
        }
        // I giorni prima spiegano la cifra? (Roma Soratte, 10 e 11 novembre 2026.)
        // a) una giornata precedente ancora in bozza: la cassa attesa di oggi parte
        //    dall'ultima chiusura confermata, saltando la bozza;
        // b) un'uscita registrata nei giorni prima con lo stesso importo
        //    dell'eccedenza: i soldi sono rimasti nel cassetto;
        // c) una differenza opposta in un giorno vicino, di qualunque importo.
        if (!sistemata) {
          const tolV = Math.max(tol, 0.005);
          const { data: primaRows } = await admin.from("outlet_daily_closings")
            .select("id, closing_date, status, cash_difference, cash_float_declared, cash_pending_declared")
            .eq("outlet_id", outlet.id)
            .gte("closing_date", giorniPrima(date, 3)).lt("closing_date", date)
            .order("closing_date", { ascending: false });
          type Prima = { id: string; closing_date: string; status: string; cash_difference: number | null; cash_float_declared: number | null; cash_pending_declared: number | null };
          const prima = (primaRows ?? []) as Prima[];
          const contato = (p: Prima) => num(p.cash_float_declared) + num(p.cash_pending_declared);
          const confermata = prima.find((p) => p.status !== "bozza" && p.cash_float_declared != null);
          const bozzaDopo = prima.find((p) => p.status === "bozza" && p.cash_float_declared != null
            && (!confermata || p.closing_date > confermata.closing_date));

          if (bozzaDopo && confermata && Math.abs(diffCassa - (contato(bozzaDopo) - contato(confermata))) <= tolV) {
            // Alla conferma della bozza il database ricalcola solo le chiusure successive
            // ancora in bozza: se oggi è già confermata, la differenza resta finché qualcuno
            // non la ritocca. In quel caso c'è davvero qualcosa da fare.
            const oggiBozza = c.status === "bozza";
            checks.push({
              ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "bozza_prima",
              detail: `contante in cassa ${diffCassa > 0 ? "in eccedenza" : "in ammanco"} di ${eur(Math.abs(diffCassa))}`,
              outcome: oggiBozza ? "falso_allarme" : "da_fare",
              reason: `La chiusura del ${dataIt(bozzaDopo.closing_date)} è ancora in bozza, quindi la cassa attesa di oggi parte dal ${dataIt(confermata.closing_date)}: la differenza è tutta lì. ${oggiBozza
                ? "Confermata la bozza, oggi torna a zero."
                : `Dopo aver confermato il ${dataIt(bozzaDopo.closing_date)}, questa giornata va riaperta e riconfermata (o ritoccata dall'amministrazione) perché la cassa attesa si ricalcoli.`}`,
              action: null, undo_kind: null, undo_data: null, lezione: null,
            });
            sistemata = true;
          }

          if (!sistemata && diffCassa > 0) {
            const idsPrima = prima.filter((p) => p.status !== "bozza").map((p) => p.id);
            const { data: uscRows } = idsPrima.length > 0
              ? await admin.from("outlet_daily_closing_expenses").select("closing_id, kind, amount, description").in("closing_id", idsPrima)
              : { data: [] };
            const uscita = ((uscRows ?? []) as Array<{ closing_id: string; kind: string; amount: number; description: string | null }>)
              .filter((e) => e.kind !== "rimborso_cliente")
              .sort((a, b) => Math.abs(num(a.amount) - diffCassa) - Math.abs(num(b.amount) - diffCassa))
              .find((e) => Math.abs(num(e.amount) - diffCassa) <= tolV);
            if (uscita) {
              const quando = prima.find((p) => p.id === uscita.closing_id)?.closing_date ?? date;
              const resto = r2(diffCassa - num(uscita.amount));
              // Senza la nota della cassiera la coincidenza di importo è un indizio, non una prova.
              checks.push({
                ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "uscita_prima",
                detail: `contante in cassa in eccedenza di ${eur(diffCassa)}`,
                outcome: nota ? "falso_allarme" : "da_fare",
                reason: `${nota ? "" : "Probabile: "}il ${dataIt(quando)} è stata registrata l'uscita «${(uscita.description ?? "").trim() || "senza descrizione"}» di ${eur(num(uscita.amount))}, ma i soldi sono rimasti nel cassetto. L'uscita va registrata il giorno in cui i soldi escono davvero.${Math.abs(resto) >= 0.005 ? ` Resta uno scarto di ${eur(resto)}.` : ""}${nota ? ` La cassiera ha scritto: «${nota}».` : " Da confermare con il negozio."}`,
                reasonBreve: `il ${dataIt(quando)} è stata segnata un'uscita di ${eur(num(uscita.amount))} («${corto(uscita.description) || "senza descrizione"}»), ma quei soldi sono rimasti nel cassetto`,
                action: null, undo_kind: null, undo_data: null, lezione: nota ? null : "conferma_ipotesi",
              });
              sistemata = true;
            }
          }

          if (!sistemata) {
            // La differenza opposta puo' stare anche nei giorni DOPO, non solo
            // prima: i soldi di un giorno vengono versati o contati in un altro.
            // Palmanova, +34,75 il 18/11/2026 e -34,75 il 21.
            const { data: viciniRows } = await admin.from("outlet_daily_closings")
              .select("id, closing_date, status, cash_difference")
              .eq("outlet_id", outlet.id)
              .gte("closing_date", giorniPrima(date, GIORNI_VICINI)).lte("closing_date", giorniDopo(date, GIORNI_VICINI))
              .neq("id", c.id)
              .order("closing_date");
            const opposta = ((viciniRows ?? []) as Array<{ id: string; closing_date: string; status: string; cash_difference: number | null }>)
              .find((p) => p.status !== "bozza" && p.cash_difference != null
                && Math.abs(num(p.cash_difference)) >= 0.005 && Math.abs(num(p.cash_difference) + diffCassa) <= tolV);
            if (opposta) {
              checks.push({
                ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "compensa",
                detail: `contante in cassa ${diffCassa > 0 ? "in eccedenza" : "in ammanco"} di ${eur(Math.abs(diffCassa))}`,
                outcome: nota ? "falso_allarme" : "da_fare",
                reason: `Il ${dataIt(opposta.closing_date)} c'era la differenza opposta di ${eur(num(opposta.cash_difference))}: ${nota ? "si compensano" : "probabilmente si compensano"} (soldi usciti o entrati un giorno e registrati in un altro).${nota ? ` La cassiera ha scritto: «${nota}».` : " Da confermare con il negozio."}`,
                reasonBreve: `il ${dataIt(opposta.closing_date)} c'era la differenza opposta di ${eur(num(opposta.cash_difference))}, quindi quei soldi sono stati contati o versati in un altro giorno`,
                action: null, undo_kind: null, undo_data: null, lezione: nota ? null : "conferma_ipotesi",
              });
              sistemata = true;
            }
          }
        }
        if (!sistemata) {
          checks.push({
            ...base, kind: "differenza_cassa", amount: diffCassa, fingerprint: "da_capire",
            detail: `contante in cassa ${diffCassa > 0 ? "in eccedenza" : "in ammanco"} di ${eur(Math.abs(diffCassa))}`,
            outcome: "da_fare",
            reason: nota
              ? `La cassiera ha scritto: «${nota}». Nei documenti non si trova niente che spieghi la cifra.`
              : "Nessuna nota della cassiera e nessun documento che spieghi la cifra.",
            action: null, undo_kind: null, undo_data: null, lezione: "serve_il_conteggio",
          });
        }
      }
    }

    // 5b. Il totale scritto e la foto dello scontrino di chiusura.
    //     Si confronta con il CORRISPETTIVO, non con le vendite: Roma Soratte,
    //     19/11/2026, vendite 2.034,65, annulli 111,90, corrispettivo 1.922,75.
    //     La cassiera aveva scritto 1.922,75, il numero giusto, e il controllo
    //     le diceva di scrivere 2.034,65. Più foto (registratore e POS): basta
    //     che una combaci.
    const totFoto = letteDi("totale").map((a) => corrispettivoFoto(a.extracted)).filter((v): v is number => v != null);
    // Seconda chiusura del registratore dopo uno scontrino battuto in ritardo
    // (22/12/2026): il corrispettivo è la somma delle chiusure, vale anche quella.
    const dueChiusure = sommaDueChiusure(letteDi("totale"));
    if (dueChiusure != null) totFoto.push(dueChiusure);
    // Vendita pagata ma senza scontrino fiscale, segnata dalla cassiera
    // (Valdichiana, 20/12/2026): se spiega la differenza col corrispettivo, non è
    // un errore del negozio ma una cosa da regolarizzare con lo studio. Niente
    // mail al negozio (lezione null): i soldi ci sono e i numeri sono giusti.
    const senzaScontrino = num(c.unreceipted_sales);
    const fotoSpiegata = senzaScontrino > 0
      ? totFoto.find((v) => r2(Math.abs(v + senzaScontrino - totScritto)) <= tolG)
      : undefined;
    if (fotoSpiegata != null) {
      checks.push({
        ...base, kind: "foto_diversa", amount: senzaScontrino, fingerprint: "senza_scontrino",
        detail: `vendita da ${eur(senzaScontrino)} pagata ma senza scontrino fiscale, segnata dalla cassiera: incasso ${eur(totScritto)}, corrispettivo fiscale ${eur(fotoSpiegata)}`,
        outcome: "da_fare",
        reason: "POS e cassa tornano: i soldi ci sono. La vendita non è nei corrispettivi trasmessi, va regolarizzata con lo studio.",
        action: null, undo_kind: null, undo_data: null, lezione: null,
      });
    } else if (totFoto.length > 0 && !totFoto.some((v) => r2(Math.abs(v - totScritto)) <= tolG)) {
      checks.push({
        ...base, kind: "foto_diversa", amount: totScritto, fingerprint: "totale",
        detail: `totale corrispettivi scritto ${eur(totScritto)} ma dalla foto il corrispettivo è ${totFoto.map((v) => eur(v)).join(" oppure ")}`,
        campo: "totale dell'incasso", scritto: totScritto, letto: totFoto.map((v) => eur(v)).join(" oppure "),
        outcome: "da_fare", reason: notaReason, action: null, undo_kind: null, undo_data: null,
        lezione: "campo_diverso_dalla_foto",
      });
    }

    // 6. La nota della cassiera su una giornata che quadra: è informazione,
    //    non un problema. Prima finiva fra le cose «da controllare».
    if (nota && quadra) {
      checks.push({
        ...base, kind: "nota", amount: null, fingerprint: "nota",
        detail: `nota della cassiera «${nota}»`,
        outcome: "informazione", reason: "La giornata quadra: la nota è una spiegazione, non un problema.",
        action: null, undo_kind: null, undo_data: null, lezione: null,
      });
    }
  }

  return { checks, outlets: outlets.length, chiusure: closings.filter((c) => !c.is_closed_day).length, nomiVeri };
}

// ─── La mail di esito ───
// Giro ripreso la mattina dopo (migration 609): la sera la chiamata non era
// arrivata alla funzione nemmeno dopo due nuovi tentativi.
const AVVISO_RECUPERO = "Il controllo non era partito quando doveva: il collegamento con il gestionale non ha risposto nemmeno dopo due nuovi tentativi. Questo è il giro di recupero.";

function renderEsito(date: string, checks: Check[], messaggi: Array<{ outlet: string; to: string; subject: string; text: string; error?: string | null }>, appUrl: string | null, ripassate: Ripassata[] = [], recupero = false) {
  const perEsito = (o: Outcome) => checks.filter((c) => c.outcome === o);
  const daFare = perEsito("da_fare");
  const sistemati = perEsito("sistemato");
  const falsi = perEsito("falso_allarme");
  const note = perEsito("informazione");

  const titolo = `Chiusure ${dataIt(date)}: ${daFare.length === 0 ? "niente da fare" : daFare.length === 1 ? "1 cosa da fare" : `${daFare.length} cose da fare`}${sistemati.length > 0 ? `, ${sistemati.length} sistemat${sistemati.length === 1 ? "a" : "e"}` : ""}`;

  const blocco = (nome: string, colore: string, righe: string[]) => righe.length === 0 ? "" :
    `<h3 style="margin:18px 0 6px;font-size:14px;color:${colore}">${esc(nome)}</h3><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.55;color:#0f172a">${righe.map((r) => `<li style="margin-bottom:6px">${r}</li>`).join("")}</ul>`;

  const rigaDaFare = (c: Check) => `<strong>${esc(c.outlet.name)}</strong>: ${esc(c.detail)}${c.reason ? `<br><span style="color:#475569">${esc(c.reason)}</span>` : ""}`;
  const rigaSistemato = (c: Check) => `<strong>${esc(c.outlet.name)}</strong>: ${esc(c.detail)}<br><span style="color:#475569">${esc(c.reason ?? "")}</span><br><span style="color:#047857">${esc(c.action ?? "")}</span>`;
  const rigaFalso = (c: Check) => `<strong>${esc(c.outlet.name)}</strong>: ${esc(c.reason ?? c.detail)}`;
  const rigaNota = (c: Check) => `<strong>${esc(c.outlet.name)}</strong>: ${esc(c.detail)}`;

  const ripassoHtml = ripassate.length === 0 ? "" :
    blocco("Segnalazioni vecchie chiuse da sole", "#475569", ripassate.map((r) => `<strong>${esc(r.outlet)}</strong>, ${esc(dataIt(r.closing_date))}: ${esc(r.detail)}<br><span style="color:#475569">${esc(r.reason)}</span>`));

  const messaggiHtml = messaggi.length === 0 ? "" :
    `<h3 style="margin:18px 0 6px;font-size:14px;color:#334155">Detto al negozio</h3>${messaggi.map((m) => `<div style="margin:0 0 10px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;font-size:13px"><div style="color:#64748b;margin-bottom:4px">${esc(m.outlet)} · ${esc(m.to)}${m.error ? ` · <span style="color:#b91c1c">non inviata: ${esc(m.error)}</span>` : ""}</div><div style="white-space:pre-wrap;color:#0f172a">${esc(m.text)}</div></div>`).join("")}`;

  const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="max-width:720px;margin:0 auto;padding:20px">
<div style="background:#fff;border-radius:12px;padding:20px">
<h2 style="margin:0 0 4px;font-size:17px;color:#0f172a">${esc(titolo)}</h2>
<p style="margin:0 0 14px;font-size:12px;color:#64748b">Controlli delle chiusure di cassa, ${esc(dataIt(date))}. Il gestionale ha guardato ogni segnalazione e qui sotto c'è come è finita.</p>
${recupero ? `<p style="margin:0 0 14px;padding:10px 12px;background:#fffbeb;border:1px solid #f59e0b;border-radius:8px;font-size:13px;color:#92400e">${esc(AVVISO_RECUPERO)}</p>` : ""}
${blocco("Da fare", "#b91c1c", daFare.map(rigaDaFare))}
${daFare.length === 0 ? `<p style="margin:14px 0 0;font-size:13px;color:#047857"><strong>Da fare: niente.</strong></p>` : ""}
${blocco("Sistemato dal gestionale", "#047857", sistemati.map(rigaSistemato))}
${sistemati.length > 0 ? `<p style="margin:6px 0 0;font-size:12px;color:#64748b">Se una correzione non è giusta, apri la giornata nel gestionale e annullala.</p>` : ""}
${blocco("Niente da fare", "#475569", falsi.map(rigaFalso))}
${blocco("Note dai negozi", "#475569", note.map(rigaNota))}
${ripassoHtml}
${messaggiHtml}
${appUrl ? `<p style="margin:16px 0 0"><a href="${esc(appUrl)}/incassi-giornalieri" style="display:inline-block;background:#0f172a;color:#fff;text-decoration:none;padding:9px 14px;border-radius:8px;font-size:13px">Apri gli incassi giornalieri</a></p>` : ""}
<p style="margin:16px 0 0;font-size:11px;color:#94a3b8">Mail automatica del gestionale. Ogni esito è scritto accanto alla giornata, con la prova e chi l'ha deciso.</p>
</div></div></body></html>`;

  const text = [
    titolo, "",
    ...(recupero ? [AVVISO_RECUPERO, ""] : []),
    daFare.length ? `DA FARE:\n${daFare.map((c) => `- ${c.outlet.name}: ${c.detail}${c.reason ? ` (${c.reason})` : ""}`).join("\n")}` : "DA FARE: niente.",
    sistemati.length ? `\nSISTEMATO:\n${sistemati.map((c) => `- ${c.outlet.name}: ${c.detail}. ${c.reason ?? ""} ${c.action ?? ""}`).join("\n")}` : "",
    falsi.length ? `\nNIENTE DA FARE:\n${falsi.map((c) => `- ${c.outlet.name}: ${c.reason ?? c.detail}`).join("\n")}` : "",
    note.length ? `\nNOTE DAI NEGOZI:\n${note.map((c) => `- ${c.outlet.name}: ${c.detail}`).join("\n")}` : "",
    ripassate.length ? `\nSEGNALAZIONI VECCHIE CHIUSE DA SOLE:\n${ripassate.map((r) => `- ${r.outlet}, ${dataIt(r.closing_date)}: ${r.detail}. ${r.reason}`).join("\n")}` : "",
    messaggi.length ? `\nDETTO AL NEGOZIO:\n${messaggi.map((m) => `- ${m.outlet} (${m.to})${m.error ? ` NON INVIATA: ${m.error}` : ""}\n${m.text}`).join("\n\n")}` : "",
  ].filter(Boolean).join("\n");

  return { subject: titolo, html, text };
}

async function inviaMail(to: string[], subject: string, html: string, text: string, replyTo?: string | null, bcc?: string[]): Promise<string | null> {
  const key = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("DISTINTA_EMAIL_FROM");
  if (!key || !from) return "RESEND_API_KEY o DISTINTA_EMAIL_FROM assenti";
  const body: Record<string, unknown> = { from, to, subject, html, text };
  if (replyTo) body.reply_to = replyTo;
  if (bcc && bcc.length > 0) body.bcc = bcc;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { "Authorization": `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const err = (await r.text()).slice(0, 400);
    console.error(`[closing-checks-run] Resend ${r.status}:`, err);
    return `Resend ${r.status}: ${err}`;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonError(405, "Metodo non consentito", "METHOD_NOT_ALLOWED");

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !serviceKey) return jsonError(500, "Ambiente incompleto", "ENV_MISSING");
  const admin = createClient(supabaseUrl, serviceKey);

  let runId: string | null = null;
  try {
    const token = (req.headers.get("Authorization") ?? "").replace("Bearer ", "");
    const body = await req.json().catch(() => ({}));

    let trusted = token === serviceKey;
    const cronHeader = req.headers.get("x-autofix-cron") ?? "";
    if (!trusted && cronHeader) {
      const { data: cronSecret } = await admin.rpc("get_autofix_cron_secret");
      const expected = Array.isArray(cronSecret) ? String((cronSecret[0] as { secret?: string } | undefined)?.secret ?? "") : "";
      trusted = expected.length > 0 && cronHeader === expected;
      if (!trusted) return jsonError(403, "Segreto x-autofix-cron non valido", "FORBIDDEN");
    }

    let companyId = String(body.company_id ?? "");
    const date = String(body.closing_date ?? romeToday());
    const dryRun = body.dry_run === true;
    const recupero = body.recupero === true;
    runId = body.run_id ? String(body.run_id) : null;

    if (!trusted) {
      // Utente loggato: solo chi amministra, e solo per vedere cosa farebbe.
      const asUser = createClient(supabaseUrl, anonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
      const { data: me } = await asUser.auth.getUser();
      if (!me?.user) return jsonError(401, "Non autenticato", "UNAUTHORIZED");
      const { data: prof } = await admin.from("user_profiles").select("company_id, role").eq("id", me.user.id).single();
      const ruolo = String((prof as { role?: string } | null)?.role ?? "");
      if (!["super_advisor", "contabile"].includes(ruolo)) return jsonError(403, "Serve il ruolo super advisor o contabile", "FORBIDDEN");
      companyId = String((prof as { company_id?: string } | null)?.company_id ?? "");
      if (!dryRun) return jsonError(403, "Da qui si può solo chiedere una prova (dry_run)", "DRY_RUN_ONLY");
    }
    if (!companyId) return jsonError(400, "company_id mancante", "BAD_REQUEST");

    const { data: setRow } = await admin.from("daily_report_settings")
      .select("company_id, timezone, app_url, checks_recipients, checks_store_messages, checks_tolerance, checks_store_reply_to, checks_store_bcc")
      .eq("company_id", companyId).single();
    if (!setRow) return jsonError(404, "Impostazioni del report non trovate", "NO_SETTINGS");
    const s = setRow as Settings;

    const { checks, outlets, chiusure, nomiVeri } = await istruisci(admin, s, date, dryRun);

    // Le segnalazioni restano scritte accanto alla giornata, con la prova.
    if (!dryRun && checks.length > 0) {
      const rows = checks.map((c) => ({
        company_id: s.company_id, outlet_id: c.outlet.id, closing_id: c.closing?.id ?? null,
        closing_date: date, kind: c.kind, amount: c.amount, detail: c.detail,
        outcome: c.outcome, reason: c.reason, action: c.action,
        undo_kind: c.undo_kind, undo_data: c.undo_data, fingerprint: c.fingerprint,
        resolved_at: c.outcome === "da_fare" ? null : new Date().toISOString(),
      }));
      const { error } = await admin.from("closing_checks").upsert(rows, { onConflict: "closing_id,kind,fingerprint" });
      if (error) console.error("[closing-checks-run] closing_checks:", error.message);
    }

    // Una segnalazione che l'istruttoria di oggi non ritrova piu' non resta
    // rossa. Succede quando i numeri della giornata sono cambiati (la foto
    // caricata, la bozza confermata) o quando la differenza ora rientra nella
    // tolleranza e viene scritta con un altro fingerprint: la riga vecchia
    // restava «da fare» accanto al nuovo «niente da fare». Si chiude, non si
    // cancella, e solo per le chiusure di questa giornata e di questa azienda.
    let chiuse = 0;
    if (!dryRun) {
      const vive = new Set(checks.map((c) => `${c.closing?.id ?? ""}|${c.kind}|${c.fingerprint}`));
      // `resolved_by` oggi non lo scrive nessuno, ma il giorno in cui una
      // persona rimettera' una riga fra le cose da fare, questa non la chiude.
      const { data: aperte, error: eAperte } = await admin.from("closing_checks")
        .select("id, closing_id, kind, fingerprint")
        .eq("company_id", s.company_id).eq("closing_date", date).eq("outcome", "da_fare")
        .is("resolved_by", null);
      if (eAperte) console.error("[closing-checks-run] segnalazioni aperte:", eAperte.message);
      const spente = ((aperte ?? []) as Array<{ id: string; closing_id: string | null; kind: string; fingerprint: string }>)
        .filter((r) => !vive.has(`${r.closing_id ?? ""}|${r.kind}|${r.fingerprint}`));
      if (spente.length > 0) {
        const { error: eChiudi } = await admin.from("closing_checks").update({
          outcome: "falso_allarme",
          reason: "L'istruttoria di oggi non ha più trovato questa differenza: i numeri della giornata sono cambiati, oppure rientra nella tolleranza.",
          resolved_at: new Date().toISOString(),
        }).in("id", spente.map((r) => r.id));
        if (eChiudi) console.error("[closing-checks-run] chiusura segnalazioni:", eChiudi.message);
        else chiuse = spente.length;
      }
    }

    // Il ripasso delle giornate prima: una segnalazione che il tempo ha
    // spiegato si chiude da sola, perche' nessuna data viene istruita due volte.
    const ripassate = await ripassaVecchie(admin, s, date, dryRun);

    // Nome dell'azienda per la firma delle mail ai negozi (ogni azienda la sua).
    const { data: aziendaRow } = await admin.from("companies").select("name").eq("id", s.company_id).maybeSingle();
    const azienda = ((aziendaRow as { name?: string | null } | null)?.name ?? "").trim() || null;

    // Messaggi ai negozi: uno per negozio, con tutte le righe che lo riguardano.
    const messaggi: Array<{ outlet: string; to: string; subject: string; text: string; error?: string | null }> = [];
    if (s.checks_store_messages) {
      const conLezione = checks.filter((c) => c.lezione != null);
      const perOutlet = new Map<string, Check[]>();
      for (const c of conLezione) {
        const l = perOutlet.get(c.outlet.id) ?? [];
        l.push(c);
        perOutlet.set(c.outlet.id, l);
      }
      // Lo stesso messaggio non si rimanda. L'istruttoria gira una volta per
      // data (closing_check_runs ha un vincolo unico), ma chi la richiamasse a
      // mano con il segreto del cron rimanderebbe tutto a tutti: si guarda se
      // per quella chiusura un messaggio e' gia' partito.
      const closingIds = [...new Set(Array.from(perOutlet.values()).map((l) => l[0].closing?.id).filter((id): id is string => !!id))];
      const giaScritto = new Set<string>();
      if (closingIds.length > 0) {
        const { data: giaRows, error: eGia } = await admin.from("closing_checks")
          .select("closing_id")
          .eq("company_id", s.company_id).in("closing_id", closingIds)
          .not("message_sent_at", "is", null);
        if (eGia) console.error("[closing-checks-run] messaggi gia' partiti:", eGia.message);
        for (const r of (giaRows ?? []) as Array<{ closing_id: string | null }>) {
          if (r.closing_id) giaScritto.add(r.closing_id);
        }
      }

      for (const [outletId, lista] of perOutlet) {
        const outlet = lista[0].outlet;
        const idChiusura = lista[0].closing?.id ?? "";
        if (giaScritto.has(idChiusura)) {
          console.log(`[closing-checks-run] ${outlet.name}: messaggio gia' partito per questa chiusura, non lo rimando`);
          continue;
        }
        if (!outlet.email) {
          messaggi.push({ outlet: outlet.name, to: "(indirizzo mancante in anagrafica)", subject: "", text: "", error: "il negozio non ha un indirizzo mail in anagrafica" });
          continue;
        }
        const nome = nomeDiSaluto(lista[0].closing?.closed_by_name ?? null, nomiVeri);
        const mail = mailAlNegozio(lista, nome, azienda);
        if (!mail) continue;
        const { subject, text } = mail;
        const html = `<!doctype html><html><body style="margin:0;background:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"><div style="max-width:620px;margin:0 auto;padding:20px"><div style="background:#fff;border-radius:12px;padding:20px;font-size:14px;line-height:1.6;color:#0f172a;white-space:pre-wrap">${esc(text)}</div><p style="margin:12px 0 0;font-size:11px;color:#94a3b8;text-align:center">Messaggio automatico, dal controllo delle chiusure della sera.</p></div></body></html>`;
        let err: string | null = null;
        if (!dryRun) {
          err = await inviaMail([outlet.email], subject, html, text, s.checks_store_reply_to, s.checks_store_bcc);
          for (const c of lista) {
            await admin.from("closing_checks").update({
              message_to: outlet.email, message_text: text,
              message_sent_at: err ? null : new Date().toISOString(), message_error: err,
            }).eq("closing_id", c.closing?.id ?? "").eq("kind", c.kind).eq("fingerprint", c.fingerprint);
          }
        }
        messaggi.push({ outlet: outlet.name, to: outlet.email, subject, text, error: err });
        void outletId;
      }
    }

    // La mail di esito parte solo se c'è qualcosa da dire.
    // Un giro di recupero si dice sempre: chi riceve la mail deve sapere che la sera non era partito.
    const daDire = recupero || checks.some((c) => c.outcome !== "informazione") || messaggi.length > 0 || ripassate.length > 0;
    const { subject, html, text } = renderEsito(date, checks, messaggi, s.app_url, ripassate, recupero);
    let mailError: string | null = null;
    // Un giro richiamato (migration 609) non rimanda la mail di esito se una
    // chiamata precedente l'aveva già mandata: mail_sent_at si scrive subito.
    let giaMandata = false;
    if (!dryRun && runId) {
      const { data: run } = await admin.from("closing_check_runs").select("mail_sent_at").eq("id", runId).maybeSingle();
      giaMandata = !!(run as { mail_sent_at?: string | null } | null)?.mail_sent_at;
    }
    if (!dryRun && daDire && !giaMandata && s.checks_recipients.length > 0) {
      mailError = await inviaMail(s.checks_recipients, subject, html, text);
      if (!mailError && runId) {
        await admin.from("closing_check_runs").update({ mail_sent_at: new Date().toISOString() }).eq("id", runId);
      }
    }

    const summary = {
      outlets, chiusure, checks: checks.length,
      da_fare: checks.filter((c) => c.outcome === "da_fare").length,
      sistemati: checks.filter((c) => c.outcome === "sistemato").length,
      falsi_allarmi: checks.filter((c) => c.outcome === "falso_allarme").length,
      note: checks.filter((c) => c.outcome === "informazione").length,
      chiuse,
      ripassate: ripassate.length,
      messaggi: messaggi.length,
      mail_error: mailError,
    };

    if (!dryRun && runId) {
      await admin.from("closing_check_runs").update({
        status: mailError ? "error" : "done", finished_at: new Date().toISOString(),
        summary, error: mailError,
        ...(giaMandata ? {} : { mail_sent_at: mailError || !daDire ? null : new Date().toISOString() }),
      }).eq("id", runId);
    }

    console.log(`[closing-checks-run] company=${companyId} date=${date} dry=${dryRun} checks=${checks.length} da_fare=${summary.da_fare} sistemati=${summary.sistemati} chiuse=${chiuse} messaggi=${messaggi.length}`);
    return jsonOk({ data: { date, dry_run: dryRun, summary, subject, checks: checks.map((c) => ({ outlet: c.outlet.name, kind: c.kind, outcome: c.outcome, detail: c.detail, reason: c.reason, action: c.action })), messaggi } });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error("[closing-checks-run] Error:", message);
    if (runId) {
      await admin.from("closing_check_runs").update({ status: "error", finished_at: new Date().toISOString(), error: message.slice(0, 500) }).eq("id", runId);
    }
    return jsonError(500, message);
  }
});
