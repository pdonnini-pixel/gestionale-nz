// Edge Function: daily-cash-report-send
//
// Fase 2 dello specchietto incassi: compone e invia via mail (Resend) il
// riepilogo serale delle chiusure di cassa di un giorno per tutti i punti
// vendita dell'azienda: una riga per outlet, mancanti in evidenza, anomalie
// (giornate che non quadrano, foto mancanti, letture automatiche diverse da
// quanto scritto), totale azienda e progressivo del mese, confronto con
// l'obiettivo del budget ricavi (Inserimento rapido): obiettivo del giorno,
// scostamento +/- e andamento del mese.
//
// Chi la chiama:
// - pg_cron → daily_cash_report_tick() (migration 176/204) con il segreto
//   condiviso x-autofix-cron: body { log_id, company_id, report_date, kind }
// - trigger alla conferma di una chiusura (migration 204), stesso segreto:
//   kind 'report' quando tutti i negozi hanno confermato (modalità a
//   completamento) oppure kind 'followup' (integrazione) se il report del
//   giorno era già partito: body aggiunge closing_id e outlet_name.
//   L'integrazione parte SOLO se il negozio mancava dall'ultimo messaggio
//   inviato o se il suo incasso è cambiato: una chiusura riaperta e
//   riconfermata uguale non manda niente (log «saltato»). Quando parte, mail
//   e WhatsApp dicono che è un secondo messaggio, quale sostituisce e cosa
//   è cambiato (Patrizio, 10/11/2026).
// - Impostazioni → «Invia una prova a me»: JWT di super_advisor/contabile,
//   body { kind: 'test' }: la mail va SOLO all'indirizzo di chi la chiede.
//
// Sicurezza: service role solo qui dentro; la RESEND_API_KEY sta nei secret
// delle function (come send-distinta-email); nessun valore di tenant nel
// codice: l'URL dell'app arriva da daily_report_settings.app_url.
//
// WhatsApp (opzionale, daily_report_settings.whatsapp_enabled): lo stesso
// report in versione breve ai numeri in whatsapp_recipients, via Twilio con
// un modello approvato da Meta (fuori dalla finestra di 24 ore è l'unico modo).
// Credenziali nel Vault del tenant, lette con get_twilio_whatsapp_config()
// (migration 201). body.channel = 'whatsapp' nella prova manda solo WhatsApp.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-autofix-cron",
};

const NON_SELLING = ["sede", "magazzino", "warehouse", "hq", "ufficio"];
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const GIORNI = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];

function jsonError(status: number, message: string, code = "DAILY_REPORT_ERROR") {
  return new Response(JSON.stringify({ error: message, code, timestamp: new Date().toISOString() }),
    { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function jsonOk(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// ─── Formattazione it-IT senza dipendere dai dati ICU del runtime ───
function eur(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  const sign = n < 0 ? "-" : "";
  const abs = Math.round(Math.abs(n) * 100);
  const int = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${int},${String(abs % 100).padStart(2, "0")} €`;
}
function dateIt(iso: string, weekday = true): string {
  const [y, m, d] = iso.split("-").map(Number);
  const base = `${d} ${MESI[m - 1]} ${y}`;
  return weekday ? `${GIORNI[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]} ${base}` : base;
}
function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function romeToday(): string {
  // Data di oggi nel fuso italiano (il report parte la sera stessa).
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

interface Outlet { id: string; name: string; cost_center_key: string | null }
interface Channel { id: string; outlet_id: string; label: string; kind: string; counts_in_total: boolean }
interface Closing {
  id: string; outlet_id: string; status: string; is_closed_day: boolean; total_receipts: number; channels_total: number;
  receipts_difference: number; cash_expenses: number; customer_refunds: number; cash_deposit: number;
  cash_float_declared: number | null; cash_float_expected: number | null; cash_difference: number | null;
  invoices_total: number | null; cash_pending_declared: number | null;
  closed_by_name: string | null; notes: string | null; confirmed_at: string | null;
}
interface Line { closing_id: string; channel_id: string; amount: number; id: string }
interface Expense { id: string; closing_id: string; kind: string; amount: number; description: string | null }
interface Attachment { closing_id: string; target: string; line_id: string | null; expense_id: string | null; extraction_status: string; extracted: Record<string, unknown> | null }

const num = (v: unknown) => (v == null ? 0 : Number(v));
const extractedAmount = (e: Record<string, unknown> | null): number | null => {
  const v = e?.amount; return typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
};
const extractedKey = (e: Record<string, unknown> | null, k: string): number | null => {
  const v = e?.[k]; return typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
};
/**
 * Il corrispettivo della foto dello scontrino di chiusura: quello stampato
 * (fiscal_total) se c'e', altrimenti le vendite meno annulli e resi. Le vendite
 * da sole sono lorde: Roma Soratte, 19/11/2026, vendite 2.034,65, annulli
 * 111,90, corrispettivo 1.922,75; la cassiera aveva scritto il numero giusto e
 * il report la segnalava. Stessa regola di corrispettivoDaFoto in
 * src/lib/cashClosings.ts e di closing-checks-run.
 */
const corrispettivoFoto = (e: Record<string, unknown> | null): number | null => {
  const fiscale = extractedKey(e, "fiscal_total");
  if (fiscale != null) return fiscale;
  const vendite = extractedAmount(e);
  if (vendite == null) return null;
  const annulli = Math.max(extractedKey(e, "cancellations_total") ?? 0, 0);
  const resi = Math.max(extractedKey(e, "returns_total") ?? 0, 0);
  return Math.round((vendite - annulli - resi) * 100) / 100;
};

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

interface Budget {
  // Obiettivo dal budget ricavi mensile dell'Inserimento rapido (netto IVA → lordo con l'aliquota impostata)
  monthNet: number; monthGross: number; dayTarget: number; toDateTarget: number;
  mtd: number;          // incassato nel mese fino a oggi (chiusure non in bozza, giornata di oggi compresa)
  mtdDays: number;      // giorni con chiusura (non bozza, non chiuso) nel mese
  projection: number;   // proiezione fine mese: media giornaliera sui giorni trascorsi × giorni del mese
}
interface ReportData {
  companyName: string; date: string; outlets: Outlet[]; rows: RowData[]; missing: Outlet[]; anomalies: string[]; storeNotes: string[]; tol: number;
  // done = chiusure confermate; pending = nomi di chi manca o è ancora in bozza; closed = negozi chiusi quel giorno
  done: number; pending: string[]; closed: string[];
  totals: { total: number; cash: number; pos: number; other: number; expenses: number; refunds: number; deposit: number };
  monthToDate: number; monthLabel: string; appUrl: string | null;
  budget: {
    vatRate: number; dayOfMonth: number; daysInMonth: number; withBudget: number;
    dayTarget: number; toDateTarget: number; monthGross: number; mtd: number; projection: number;
  };
}
interface RowData {
  outlet: Outlet; closing: Closing | null; cash: number; pos: number; other: number; status: string; budget: Budget | null;
}

// `tol` e' la tolleranza in euro sotto la quale una differenza non si segnala
// (daily_report_settings.checks_tolerance, 1,00 €). Deciso da Patrizio il
// 04/11/2026 per l'istruttoria e il 18/11/2026 anche per il report serale:
// «fino a un euro si puo' sbagliare». Roma Soratte del 17/11 arrivava con due
// righe da controllare per 20 centesimi, la differenza e la nota che la
// spiegava: rumore, non lavoro.
async function buildReport(admin: SupabaseClient, companyId: string, date: string, appUrl: string | null, vatRate: number, tol: number): Promise<ReportData> {
  const [{ data: company }, { data: outletsRaw }, { data: channelsRaw }] = await Promise.all([
    admin.from("companies").select("name").eq("id", companyId).maybeSingle(),
    admin.from("outlets").select("id, name, outlet_type, is_active, cost_center_key").eq("company_id", companyId).order("name"),
    admin.from("outlet_payment_channels").select("id, outlet_id, label, kind, counts_in_total").eq("company_id", companyId).eq("is_active", true),
  ]);
  // Punti vendita che partecipano alle chiusure (migration 205): attivi, non sede/magazzino,
  // con un operatore cassa o una chiusura recente. Stessa regola di daily_report_is_complete():
  // un negozio appena creato in anagrafica non compare tra i mancanti e non blocca il report.
  const { data: partRaw, error: partErr } = await admin.rpc("daily_report_outlets", { p_company_id: companyId });
  if (partErr) console.error(`[daily-cash-report-send] daily_report_outlets:`, partErr.message);
  const participating = new Set(((partRaw ?? []) as Array<{ outlet_id: string }>).map((x) => x.outlet_id));
  const outlets: Outlet[] = (outletsRaw ?? [])
    .filter((o) => (o.is_active ?? true) && !NON_SELLING.includes(String(o.outlet_type ?? "outlet").toLowerCase()))
    .filter((o) => partErr || participating.size === 0 || participating.has(o.id))
    .map((o) => ({ id: o.id, name: o.name, cost_center_key: (o.cost_center_key as string | null) ?? null }));
  // Negozi chiusi quel giorno (migration 613): dal calendario «Orari e calendario» o da una
  // chiusura confermata come «negozio chiuso». Non mancano: accanto al nome c'è «chiuso».
  const { data: closedRaw, error: closedErr } = await admin.rpc("daily_report_closed_outlets", { p_company_id: companyId, p_date: date });
  if (closedErr) console.error(`[daily-cash-report-send] daily_report_closed_outlets:`, closedErr.message);
  const closedToday = new Set(((closedRaw ?? []) as Array<{ outlet_id: string }>).map((x) => x.outlet_id));
  const channels = (channelsRaw ?? []) as Channel[];
  const outletIds = outlets.map((o) => o.id);

  // Budget ricavi del mese per outlet (Inserimento rapido → budget_confronto.rev_monthly, netto IVA),
  // sommato sui conti ricavo del centro di costo dell'outlet.
  const [y, m, d] = date.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const { data: budgetRaw } = await admin.from("budget_confronto").select("cost_center, amount")
    .eq("company_id", companyId).eq("year", y).eq("month", m).eq("entry_type", "rev_monthly");
  const budgetNetByCc = new Map<string, number>();
  for (const b of (budgetRaw ?? []) as Array<{ cost_center: string; amount: number }>) {
    budgetNetByCc.set(b.cost_center, (budgetNetByCc.get(b.cost_center) ?? 0) + num(b.amount));
  }
  const grossFactor = 1 + Math.max(0, vatRate) / 100;
  // Obiettivi giornalieri pesati per giorno della settimana (migration 203): il budget
  // del mese e' distribuito con i pesi ricavati dagli ultimi 12 mesi di incassi.
  const monthStart = `${y}-${String(m).padStart(2, "0")}-01`;
  const monthEnd = `${y}-${String(m).padStart(2, "0")}-${String(daysInMonth).padStart(2, "0")}`;
  const { data: tgtRaw, error: tgtErr } = await admin.rpc("get_outlet_day_targets", { p_company_id: companyId, p_from: monthStart, p_to: monthEnd });
  if (tgtErr) console.error(`[daily-cash-report-send] get_outlet_day_targets:`, tgtErr.message);
  const targetsByOutlet = new Map<string, Map<string, number>>();
  for (const t of (tgtRaw ?? []) as Array<{ outlet_id: string; day: string; target: number | null }>) {
    if (t.target == null) continue;
    const mm = targetsByOutlet.get(t.outlet_id) ?? new Map<string, number>();
    mm.set(t.day, num(t.target)); targetsByOutlet.set(t.outlet_id, mm);
  }

  const { data: closingsRaw } = outletIds.length
    ? await admin.from("outlet_daily_closings")
      .select("id, outlet_id, closing_date, status, is_closed_day, total_receipts, channels_total, receipts_difference, cash_expenses, customer_refunds, cash_deposit, cash_float_declared, cash_float_expected, cash_difference, invoices_total, cash_pending_declared, closed_by_name, notes, confirmed_at")
      .eq("company_id", companyId).in("outlet_id", outletIds).gte("closing_date", monthStart).lte("closing_date", date)
    : { data: [] };
  const allClosings = (closingsRaw ?? []) as Array<Closing & { closing_date: string }>;
  const todays = allClosings.filter((c) => c.closing_date === date);
  const monthToDate = allClosings.filter((c) => c.status !== "bozza").reduce((s, c) => s + num(c.total_receipts), 0);
  const closingIds = todays.map((c) => c.id);

  const [{ data: linesRaw }, { data: expRaw }, { data: attRaw }] = closingIds.length
    ? await Promise.all([
      admin.from("outlet_daily_closing_lines").select("id, closing_id, channel_id, amount").in("closing_id", closingIds),
      admin.from("outlet_daily_closing_expenses").select("id, closing_id, kind, amount, description").in("closing_id", closingIds),
      admin.from("outlet_daily_closing_attachments").select("closing_id, target, line_id, expense_id, extraction_status, extracted").in("closing_id", closingIds),
    ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const lines = (linesRaw ?? []) as Line[];
  const expenses = (expRaw ?? []) as Expense[];
  const atts = (attRaw ?? []) as Attachment[];
  const chById = new Map(channels.map((c) => [c.id, c]));

  const rows: RowData[] = [];
  const missing: Outlet[] = [];
  const anomalies: string[] = [];
  const storeNotes: string[] = [];
  const totals = { total: 0, cash: 0, pos: 0, other: 0, expenses: 0, refunds: 0, deposit: 0 };
  const bTot = { withBudget: 0, dayTarget: 0, toDateTarget: 0, monthGross: 0, mtd: 0, projection: 0 };

  for (const o of outlets) {
    const c = todays.find((x) => x.outlet_id === o.id) ?? null;
    const isClosed = closedToday.has(o.id) || c?.is_closed_day === true;
    // Obiettivo dell'outlet: solo se ha un budget ricavi per il mese
    let budget: Budget | null = null;
    const net = o.cost_center_key ? budgetNetByCc.get(o.cost_center_key) : undefined;
    if (net != null && net > 0) {
      const monthGross = net * grossFactor;
      const tg = targetsByOutlet.get(o.id);
      // Un negozio chiuso quel giorno non ha obiettivo, anche se non ha ancora confermato la chiusura.
      const plannedTarget = tg?.get(date) ?? monthGross / daysInMonth;
      const dayTarget = isClosed ? 0 : plannedTarget;
      const mine = allClosings.filter((x) => x.outlet_id === o.id && x.status !== "bozza" && !x.is_closed_day);
      const mtd = mine.reduce((sum, x) => sum + num(x.total_receipts), 0);
      const mtdDays = mine.length;
      const toDateTarget = tg ? [...tg.entries()].filter(([k]) => k <= date).reduce((s, [k, v]) => s + (isClosed && k === date ? 0 : v), 0) : plannedTarget * (isClosed ? d - 1 : d);
      budget = { monthNet: net, monthGross, dayTarget, toDateTarget, mtd, mtdDays, projection: mtdDays > 0 ? (tg && toDateTarget > 0 ? (mtd / toDateTarget) * monthGross : (mtd / d) * daysInMonth) : 0 };
      bTot.withBudget += 1; bTot.dayTarget += dayTarget; bTot.toDateTarget += budget.toDateTarget; bTot.monthGross += monthGross; bTot.mtd += mtd; bTot.projection += budget.projection;
    }
    if (isClosed) { rows.push({ outlet: o, closing: c, cash: 0, pos: 0, other: 0, status: "chiuso", budget }); continue; }
    if (!c) { missing.push(o); rows.push({ outlet: o, closing: null, cash: 0, pos: 0, other: 0, status: "manca", budget }); continue; }
    let cash = 0, pos = 0, other = 0;
    for (const l of lines.filter((l) => l.closing_id === c.id)) {
      const ch = chById.get(l.channel_id);
      if (!ch || !ch.counts_in_total) continue;
      if (ch.kind === "fattura") continue; // le fatture si sommano ai corrispettivi, non sono un mezzo di pagamento
      if (ch.kind === "contanti") cash += num(l.amount);
      else if (ch.kind === "pos" || ch.kind === "pos_amex") pos += num(l.amount);
      else other += num(l.amount);
    }
    const status = c.status === "bozza" ? "bozza" : "confermata";
    rows.push({ outlet: o, closing: c, cash, pos, other, status, budget });
    if (!c.is_closed_day) {
      totals.total += num(c.total_receipts); totals.cash += cash; totals.pos += pos; totals.other += other;
      totals.expenses += num(c.cash_expenses); totals.refunds += num(c.customer_refunds); totals.deposit += num(c.cash_deposit);
      // Il contatore parte prima della riga della bozza: una chiusura non
      // confermata e' qualcosa di aperto su quella giornata, quindi la nota
      // della cassiera resta fra le cose da controllare e non fra le note.
      const primaDiQuestoNegozio = anomalies.length;
      if (c.status === "bozza") anomalies.push(`${o.name}: chiusura ancora in bozza, non confermata`);
      if (Math.abs(num(c.receipts_difference)) > tol) anomalies.push(`${o.name}: totale incassato (corrispettivi${num(c.invoices_total) ? " + fatture" : ""}) e somma dei mezzi di pagamento non quadrano (differenza ${eur(num(c.receipts_difference))})`);
      if (c.cash_difference != null && Math.abs(num(c.cash_difference)) > tol) anomalies.push(`${o.name}: contante in cassa (fondo + da versare) ${num(c.cash_difference) > 0 ? "in eccedenza" : "in ammanco"} di ${eur(Math.abs(num(c.cash_difference)))}`);
      const myAtts = atts.filter((a) => a.closing_id === c.id);
      if (!myAtts.some((a) => a.target === "totale")) anomalies.push(`${o.name}: manca la foto dello scontrino di chiusura`);
      // Il totale con il corrispettivo delle foto dello scontrino di chiusura: più foto
      // (registratore e POS) sono documenti diversi, basta che una combaci. Stessa regola
      // di closing-checks-run.
      const totFoto = myAtts.filter((a) => a.target === "totale" && ["letta", "da_rivedere"].includes(a.extraction_status))
        .map((a) => corrispettivoFoto(a.extracted)).filter((v): v is number => v != null);
      // Seconda chiusura del registratore (22/12/2026): vale anche la somma delle chiusure.
      const dueChiusure = sommaDueChiusure(myAtts.filter((a) => a.target === "totale" && ["letta", "da_rivedere"].includes(a.extraction_status)));
      if (dueChiusure != null) totFoto.push(dueChiusure);
      const totScritto = num(c.total_receipts);
      if (totFoto.length > 0 && !totFoto.some((v) => Math.round(Math.abs(totScritto - v) * 100) / 100 <= tol)) {
        anomalies.push(`${o.name}: totale corrispettivi scritto ${eur(totScritto)} ma dalla foto il corrispettivo è ${totFoto.map((v) => eur(v)).join(" oppure ")}`);
      }
      for (const a of myAtts) {
        // Il totale si è già guardato sopra, su tutte le foto insieme.
        if (a.target === "totale") continue;
        const read = extractedAmount(a.extracted);
        if (read == null || !["letta", "da_rivedere"].includes(a.extraction_status)) continue;
        let declared: number | null = null; let what = "";
        if (a.target === "versamento") { declared = num(c.cash_deposit); what = "versamento"; }
        else if (a.target === "canale") { const l = lines.find((x) => x.id === a.line_id); if (l) { declared = num(l.amount); what = chById.get(l.channel_id)?.label ?? "canale"; } }
        else if (a.target === "spesa") { const e = expenses.find((x) => x.id === a.expense_id); if (e) { declared = num(e.amount); what = `spesa ${e.description ?? ""}`.trim(); } }
        // Arrotondato al centesimo prima di confrontare: 101,2 - 100,2 in
        // virgola mobile fa 1,0000000000000142, e una differenza di un euro
        // tondo finirebbe segnalata contro la regola «fino a un euro».
        if (declared != null && Math.round(Math.abs(declared - read) * 100) / 100 > tol) anomalies.push(`${o.name}: ${what} scritto ${eur(declared)} ma dalla foto risulta ${eur(read)}`);
      }
      // La nota della cassiera e' una cosa da controllare solo se su quella
      // giornata resta aperto qualcos'altro: quasi sempre la nota SPIEGA la
      // differenza, e se la differenza sta sotto la tolleranza la nota diventa
      // una seconda riga per lo stesso nulla. Le altre finiscono nel riquadro
      // «Note dei negozi», che si legge senza dover fare niente.
      // Tagliata a 220 caratteri come nell'istruttoria: una nota lunghissima
      // non deve gonfiare la mail che va a tutti.
      const nota = (c.notes ?? "").trim();
      const notaCorta = nota.length > 220 ? `${nota.slice(0, 217)}…` : nota;
      if (notaCorta) {
        if (anomalies.length > primaDiQuestoNegozio) anomalies.push(`${o.name}: nota della cassiera «${notaCorta}»`);
        else storeNotes.push(`${o.name}: «${notaCorta}»`);
      }
    }
  }
  const done = rows.filter((row) => row.status === "confermata").length;
  const closed = rows.filter((row) => row.status === "chiuso").map((row) => row.outlet.name);
  const pending = rows.filter((row) => row.status === "manca" || row.status === "bozza").map((row) => `${row.outlet.name}${row.status === "bozza" ? " (in bozza)" : ""}`);
  return {
    companyName: (company?.name as string) ?? "", date, outlets, rows, missing, anomalies, storeNotes, tol, totals, monthToDate, done, pending, closed,
    monthLabel: `${MESI[m - 1]} ${y}`, appUrl,
    budget: { vatRate, dayOfMonth: d, daysInMonth, ...bTot },
  };
}

// Scostamento con segno: "+1.234,00 €" / "-56,00 €"
function delta(n: number): string { return (n >= 0 ? "+" : "") + eur(n); }
// Fascia di scostamento: il singolo giorno e' rumoroso (±30 %), il mese a oggi no (±8 %).
function band(actual: number, target: number, tol: number): string {
  if (!(target > 0)) return "";
  const d = (actual - target) / target;
  return d > tol ? "sopra" : d < -tol ? "sotto" : "in linea";
}
function deltaStyle(n: number): string { return Math.abs(n) < 0.005 ? "" : n > 0 ? "color:#047857;font-weight:600" : "color:#b91c1c;font-weight:600"; }
function pct(part: number, whole: number): string { return whole > 0 ? `${Math.round((part / whole) * 100)} %` : "—"; }

// Integrazione: secondo messaggio sulla stessa giornata, dopo che il report è già partito.
// reason 'late' = il negozio mancava (o era in bozza) nell'ultimo messaggio inviato;
// reason 'changed' = c'era già, ma ha corretto la chiusura e l'incasso è diverso.
interface Followup {
  outletId: string | null; outletName: string; outletTotal: number | null;
  reason: "late" | "changed";
  prevSentAt: string | null;        // quando è partito il messaggio che questo sostituisce
  prevOutletTotal: number | null;   // incasso del negozio in quel messaggio (null se non noto)
  prevDayTotal: number | null;      // totale della giornata in quel messaggio
  dayTotal: number;
  closedDay: boolean;               // il negozio ha confermato «negozio chiuso»
}
// Fotografia per negozio salvata nel log (summary.per_outlet): serve a capire, alla
// conferma successiva, se quel negozio ha davvero cambiato qualcosa.
type OutletSnap = { s: string; t: number };
interface PrevSummary { total?: number | null; pending?: string[] | null; per_outlet?: Record<string, OutletSnap> | null }
function rowTotal(row: RowData): number {
  return row.closing && !row.closing.is_closed_day ? Math.round(num(row.closing.total_receipts) * 100) / 100 : 0;
}
function snapshot(r: ReportData): Record<string, OutletSnap> {
  const out: Record<string, OutletSnap> = {};
  for (const row of r.rows) out[row.outlet.id] = { s: row.status, t: rowTotal(row) };
  return out;
}
// Decide se l'integrazione ha qualcosa da dire rispetto all'ultimo messaggio inviato.
// null = niente di nuovo (chiusura riaperta e riconfermata uguale): non si manda niente.
function followupReason(prev: PrevSummary | null, row: RowData | undefined, dayTotal: number): "late" | "changed" | null {
  if (!prev) return "late";
  if (row && prev.per_outlet) {
    const before = prev.per_outlet[row.outlet.id];
    if (!before || before.s === "manca" || before.s === "bozza") return "late";
    // Segnato chiuso nel messaggio di prima, ma ha aperto e incassato: arriva dopo, non è una correzione.
    if (before.s === "chiuso" && row.status !== "chiuso") return "late";
    return before.s !== row.status || Math.abs(before.t - rowTotal(row)) >= 0.005 ? "changed" : null;
  }
  // Log scritti prima di questa regola (senza per_outlet): negozio fra i mancanti → era in ritardo;
  // altrimenti conta solo se il totale della giornata è cambiato.
  if (row && (prev.pending ?? []).some((p) => p === row.outlet.name || p === `${row.outlet.name} (in bozza)`)) return "late";
  return prev.total == null || Math.abs(num(prev.total) - dayTotal) >= 0.005 ? "changed" : null;
}
// «09/11 alle 20:29» in ora italiana: l'integrazione può arrivare il giorno dopo, l'ora da sola non basta.
function whenIt(iso: string | null): string {
  if (!iso) return "";
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(new Date(iso));
  const get = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return `${get("day")}/${get("month")} alle ${get("hour")}:${get("minute")}`;
}
// Cosa è cambiato, in una frase (senza punto finale): vale per mail e WhatsApp.
function followupWhat(f: Followup): string {
  if (f.closedDay) return `${f.outletName} era chiuso`;
  if (f.reason === "late") return `${f.outletName} ha confermato la chiusura in ritardo${f.outletTotal != null ? ` (${eur(f.outletTotal)})` : ""}`;
  if (f.prevOutletTotal != null && f.outletTotal != null && Math.abs(f.prevOutletTotal - f.outletTotal) >= 0.005) return `${f.outletName} ha corretto l'incasso da ${eur(f.prevOutletTotal)} a ${eur(f.outletTotal)}`;
  return `${f.outletName} ha corretto la chiusura`;
}
function followupReplaces(f: Followup): string {
  return f.prevSentAt ? `sostituisce quello inviato il ${whenIt(f.prevSentAt)}` : "sostituisce quello già inviato";
}
function dayTotalChange(f: Followup): string {
  return f.prevDayTotal != null && Math.abs(f.prevDayTotal - f.dayTotal) >= 0.005 ? `Totale della giornata da ${eur(f.prevDayTotal)} a ${eur(f.dayTotal)}` : "";
}

function renderHtml(r: ReportData, followup: Followup | null = null): { subject: string; html: string; text: string } {
  const b = r.budget;
  const hasBudget = b.withBudget > 0;
  const dayDelta = r.totals.total - b.dayTarget;
  const mtdDelta = b.mtd - b.toDateTarget;
  // Il conteggio è sui negozi aperti; i chiusi si scrivono a parte.
  const open = r.rows.length - r.closed.length;
  const count = `${r.done}/${open}`;
  const closedNote = r.closed.length ? ` · ${r.closed.length === 1 ? "chiuso" : "chiusi"}: ${r.closed.join(", ")}` : "";
  const subject = followup
    ? `SECONDO MESSAGGIO · Integrazione incassi ${dateIt(r.date, false)} · ${r.companyName}: ${followupWhat(followup)}, totale ${eur(r.totals.total)}${hasBudget ? ` (${delta(dayDelta)} vs obiettivo)` : ""}`
    : `Incassi ${dateIt(r.date, false)} · ${r.companyName}: ${count} chiusure${r.closed.length ? ` (${r.closed.length} ${r.closed.length === 1 ? "negozio chiuso" : "negozi chiusi"})` : ""}, totale ${eur(r.totals.total)}${hasBudget ? ` (${delta(dayDelta)} vs obiettivo)` : ""}`;
  const followupHtml = followup
    ? `<div style="margin:0 0 14px;padding:12px 14px;background:#fffbeb;border:2px solid #f59e0b;border-radius:8px;font-size:13px;line-height:1.5"><div style="font-size:14px;font-weight:700;color:#b45309">SECONDO MESSAGGIO sugli incassi di ${esc(dateIt(r.date))}</div>Questo messaggio ${esc(followupReplaces(followup))}.<br><strong>Cosa è cambiato:</strong> ${esc(followupWhat(followup))}.${dayTotalChange(followup) ? ` ${esc(dayTotalChange(followup))}.` : ""}<br>Sotto il quadro aggiornato della giornata, con la riga di ${esc(followup.outletName)} in evidenza.</div>`
    : "";
  const followupText = followup
    ? `SECONDO MESSAGGIO sugli incassi di ${dateIt(r.date)}: ${followupReplaces(followup)}. Cosa è cambiato: ${followupWhat(followup)}.${dayTotalChange(followup) ? ` ${dayTotalChange(followup)}.` : ""} Sotto il quadro aggiornato della giornata.`
    : "";
  const td = (v: string, align = "right", extra = "") => `<td style="padding:6px 8px;border-bottom:1px solid #e2e8f0;text-align:${align};font-variant-numeric:tabular-nums;${extra}">${v}</td>`;
  const th = (v: string, align = "right") => `<th style="padding:6px 8px;border-bottom:2px solid #cbd5e1;text-align:${align};font-size:12px;color:#475569;white-space:nowrap">${v}</th>`;
  const link = (path: string) => r.appUrl ? `${r.appUrl.replace(/\/$/, "")}${path}` : null;
  const rowsHtml = r.rows.map((row) => {
    const c = row.closing;
    const tgt = row.budget ? eur(row.budget.dayTarget) : "—";
    if (row.status === "chiuso") return `<tr style="background:#f8fafc;color:#64748b">${td(`<strong>${esc(row.outlet.name)}</strong>`, "left")}${td("negozio chiuso", "left")}${td("0,00 €")}${td("—")}${td("")}${td("")}${td("")}${td("")}${td("")}${td("")}${td("")}${td("")}</tr>`;
    if (!c) return `<tr style="background:#fef2f2">${td(`<strong>${esc(row.outlet.name)}</strong>`, "left")}${td(`<span style="color:#b91c1c;font-weight:600">manca</span>`, "left")}${td("—")}${td(tgt)}${td("—")}${td("—")}${td("—")}${td("—")}${td("—")}${td("—")}${td("—")}${td("—")}</tr>`;
    const dd = row.budget ? num(c.total_receipts) - row.budget.dayTarget : null;
    const ddBand = row.budget ? band(num(c.total_receipts), row.budget.dayTarget, 0.30) : "";
    const diff = c.cash_difference == null ? "—" : eur(num(c.cash_difference));
    const diffStyle = c.cash_difference != null && Math.abs(num(c.cash_difference)) >= 0.005 ? "color:#b91c1c;font-weight:600" : "";
    const st = c.status === "bozza" ? `<span style="color:#b45309;font-weight:600">bozza</span>` : `<span style="color:#047857">confermata</span>`;
    const upd = followup != null && followup.outletId === row.outlet.id;
    return `<tr${upd ? ` style="background:#fffbeb"` : ""}>${td(`<strong>${esc(row.outlet.name)}</strong>${upd ? `<br><span style="font-size:11px;font-weight:700;color:#b45309">${followup!.reason === "late" ? "arrivata dopo" : "corretta"}</span>` : ""}`, "left")}${td(st, "left")}${td(`<strong>${eur(num(c.total_receipts))}</strong>${num(c.invoices_total) ? `<br><span style="font-size:11px;color:#64748b">+ fatture ${eur(num(c.invoices_total))}</span>` : ""}`)}${td(tgt)}${td(dd == null ? "—" : `${delta(dd)}${ddBand ? `<br><span style="font-size:11px;color:#64748b">${ddBand}</span>` : ""}`, "right", dd == null ? "" : deltaStyle(dd))}${td(eur(row.cash))}${td(eur(row.pos))}${td(eur(row.other))}${td(eur(num(c.cash_expenses) + num(c.customer_refunds)))}${td(eur(num(c.cash_deposit)))}${td(c.cash_float_declared == null ? "—" : `${eur(num(c.cash_float_declared))}${c.cash_pending_declared != null && num(c.cash_pending_declared) > 0 ? `<br><span style="font-size:11px;color:#64748b">+ da versare ${eur(num(c.cash_pending_declared))}</span>` : ""}`)}${td(diff, "right", diffStyle)}</tr>`;
  }).join("");
  const t = r.totals;
  const totalRow = `<tr style="background:#f1f5f9;font-weight:700">${td("Totale azienda", "left")}${td(count, "left")}${td(eur(t.total))}${td(hasBudget ? eur(b.dayTarget) : "—")}${td(hasBudget ? delta(dayDelta) : "—", "right", hasBudget ? deltaStyle(dayDelta) : "")}${td(eur(t.cash))}${td(eur(t.pos))}${td(eur(t.other))}${td(eur(t.expenses + t.refunds))}${td(eur(t.deposit))}${td("")}${td("")}</tr>`;
  const anomaliesHtml = r.anomalies.length
    ? `<h3 style="margin:20px 0 6px;font-size:14px;color:#b45309">Da controllare (${r.anomalies.length})</h3><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.5">${r.anomalies.map((a) => `<li>${esc(a)}</li>`).join("")}</ul>`
    : `<p style="margin:20px 0 6px;font-size:13px;color:#047857">Nessuna anomalia: tutte le chiusure confermate quadrano (le differenze fino a ${esc(eur(r.tol))} non si segnalano) e hanno la foto dello scontrino di chiusura.</p>`;
  const notesHtml = r.storeNotes.length
    ? `<h3 style="margin:16px 0 6px;font-size:14px;color:#475569">Note dei negozi (${r.storeNotes.length})</h3><ul style="margin:0;padding-left:18px;font-size:13px;line-height:1.5;color:#475569">${r.storeNotes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul><p style="margin:4px 0 0;font-size:12px;color:#94a3b8">Giornate che quadrano: la nota si legge, non c'e' niente da fare.</p>`
    : "";
  const missingHtml = r.pending.length
    ? `<p style="margin:12px 0 0;font-size:13px;color:#b91c1c"><strong>Chiusure mancanti (${r.pending.length}):</strong> ${r.pending.map((n) => esc(n)).join(", ")}</p>` : "";
  const pageLink = link(`/incassi-giornalieri?date=${r.date}`);
  const budgetLink = link(`/budget?tab=rapido`);
  const monthRows = r.rows.filter((row) => row.budget).map((row) => {
    const bb = row.budget!;
    const md = bb.mtd - bb.toDateTarget;
    return `<tr>${td(`<strong>${esc(row.outlet.name)}</strong>`, "left")}${td(eur(bb.monthGross))}${td(eur(bb.toDateTarget))}${td(`<strong>${eur(bb.mtd)}</strong>`)}${td(`${delta(md)} (${pct(bb.mtd, bb.toDateTarget)})`, "right", deltaStyle(md))}${td(pct(bb.mtd, bb.monthGross))}${td(bb.mtdDays > 0 ? eur(bb.projection) : "—")}</tr>`;
  }).join("");
  const noBudgetNames = r.rows.filter((row) => !row.budget).map((row) => esc(row.outlet.name));
  const monthHtml = hasBudget
    ? `<h3 style="margin:22px 0 6px;font-size:14px;color:#0f172a">Mese vs obiettivo · ${esc(r.monthLabel)}, giorno ${b.dayOfMonth} di ${b.daysInMonth}</h3>
<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:13px">
<thead><tr>${th("Punto vendita", "left")}${th("Budget mese")}${th("Obiettivo a oggi")}${th("Incassato a oggi")}${th("Vs obiettivo a oggi")}${th("Raggiunto del mese")}${th("Proiezione fine mese")}</tr></thead>
<tbody>${monthRows}<tr style="background:#f1f5f9;font-weight:700">${td("Totale azienda", "left")}${td(eur(b.monthGross))}${td(eur(b.toDateTarget))}${td(eur(b.mtd))}${td(`${delta(mtdDelta)} (${pct(b.mtd, b.toDateTarget)})`, "right", deltaStyle(mtdDelta))}${td(pct(b.mtd, b.monthGross))}${td(eur(b.projection))}</tr></tbody></table></div>
<p style="margin:6px 0 0;font-size:11px;color:#64748b">Obiettivi dal budget ricavi dell'Inserimento rapido (+ IVA ${String(b.vatRate).replace(".", ",")} %), distribuito sui giorni con i pesi per giorno della settimana. Il singolo giorno oscilla molto: contano settimana e mese.${noBudgetNames.length ? ` Senza budget per questo mese: ${noBudgetNames.join(", ")}.` : ""}${budgetLink ? ` <a href="${esc(budgetLink)}" style="color:#1d4ed8">Modifica il budget</a>.` : ""}</p>`
    : `<p style="margin:20px 0 0;font-size:12px;color:#64748b">Nessun budget ricavi per ${esc(r.monthLabel)} nell'Inserimento rapido: il confronto con l'obiettivo non è disponibile.${budgetLink ? ` <a href="${esc(budgetLink)}" style="color:#1d4ed8">Inserisci il budget</a>.` : ""}</p>`;
  const html = `<!doctype html><html lang="it"><body style="margin:0;padding:20px;background:#f8fafc;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#0f172a">
<div style="max-width:900px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:20px">
<h2 style="margin:0 0 4px;font-size:18px">${followup ? "Integrazione incassi" : "Incassi"} di ${esc(dateIt(r.date))}</h2>
${followupHtml}<p style="margin:0 0 14px;font-size:13px;color:#475569">${esc(r.companyName)} · ${r.done} chiusure confermate su ${open} punti vendita aperti${esc(closedNote)} · totale giornata <strong>${eur(t.total)}</strong>${hasBudget ? ` (obiettivo ${eur(b.dayTarget)}, <span style="${deltaStyle(dayDelta)}">${delta(dayDelta)}</span>)` : ""} · progressivo ${esc(r.monthLabel)} <strong>${eur(r.monthToDate)}</strong>${hasBudget ? ` (obiettivo a oggi ${eur(b.toDateTarget)}, <span style="${deltaStyle(mtdDelta)}">${delta(mtdDelta)}</span>)` : ""}</p>
<div style="overflow-x:auto"><table style="border-collapse:collapse;width:100%;font-size:13px">
<thead><tr>${th("Punto vendita", "left")}${th("Stato", "left")}${th("Totale")}${th("Obiettivo giorno")}${th("+/- obiettivo")}${th("Contanti")}${th("POS")}${th("Altri")}${th("Spese e rimborsi")}${th("Versamento")}${th("Fondo cassa contato")}${th("Diff. cassa")}</tr></thead>
<tbody>${rowsHtml}${totalRow}</tbody></table></div>
${missingHtml}
${monthHtml}
${anomaliesHtml}
${notesHtml}
${pageLink ? `<p style="margin:20px 0 0;font-size:13px"><a href="${esc(pageLink)}" style="color:#1d4ed8">Apri Incassi giornalieri</a> per il dettaglio e le foto.</p>` : ""}
<p style="margin:16px 0 0;font-size:11px;color:#94a3b8">Mail automatica del gestionale. I numeri sono quelli scritti dalle cassiere alla chiusura; le anomalie sono segnalazioni da verificare, non correzioni.</p>
</div></body></html>`;
  const text = [
    `${followup ? "Integrazione incassi" : "Incassi"} di ${dateIt(r.date)} · ${r.companyName}`,
    ...(followupText ? [followupText] : []),
    `${r.done} chiusure confermate su ${open} punti vendita aperti${closedNote}${r.pending.length ? ` · mancano: ${r.pending.join(", ")}` : ""}`,
    `Totale giornata ${eur(t.total)}${hasBudget ? ` · obiettivo ${eur(b.dayTarget)} (${delta(dayDelta)})` : ""} · progressivo ${r.monthLabel} ${eur(r.monthToDate)}${hasBudget ? ` · obiettivo a oggi ${eur(b.toDateTarget)} (${delta(mtdDelta)})` : ""}`,
    "",
    ...r.rows.map((row) => {
      const tgt = row.budget ? ` · obiettivo ${eur(row.budget.dayTarget)}` : "";
      if (row.status === "chiuso") return `${row.outlet.name}: negozio chiuso`;
      if (!row.closing) return `${row.outlet.name}: MANCA${tgt}`;
      const dd = row.budget ? ` (${delta(num(row.closing.total_receipts) - row.budget.dayTarget)}, ${band(num(row.closing.total_receipts), row.budget.dayTarget, 0.30)})` : "";
      const inv = num(row.closing.invoices_total) ? ` + fatture ${eur(num(row.closing.invoices_total))}` : "";
      const pend = row.closing.cash_pending_declared != null && num(row.closing.cash_pending_declared) > 0 ? `, da versare ${eur(num(row.closing.cash_pending_declared))}` : "";
      const upd = followup != null && followup.outletId === row.outlet.id ? (followup.reason === "late" ? " [ARRIVATA DOPO]" : " [CORRETTA]") : "";
      return `${row.outlet.name}${upd}: ${eur(num(row.closing.total_receipts))}${inv}${tgt}${dd} · contanti ${eur(row.cash)}, POS ${eur(row.pos)}, altri ${eur(row.other)}, versamento ${eur(num(row.closing.cash_deposit))}${pend} ${row.closing.status === "bozza" ? "[BOZZA]" : ""}`;
    }),
    "",
    ...(hasBudget ? [`Mese vs obiettivo (giorno ${b.dayOfMonth} di ${b.daysInMonth}):`, ...r.rows.filter((row) => row.budget).map((row) => `- ${row.outlet.name}: incassato ${eur(row.budget!.mtd)} su obiettivo a oggi ${eur(row.budget!.toDateTarget)} (${delta(row.budget!.mtd - row.budget!.toDateTarget)}), budget mese ${eur(row.budget!.monthGross)} raggiunto al ${pct(row.budget!.mtd, row.budget!.monthGross)}`), `- Totale: ${eur(b.mtd)} su ${eur(b.toDateTarget)} (${delta(mtdDelta)}), budget mese ${eur(b.monthGross)}, proiezione ${eur(b.projection)}`, ""] : []),
    r.anomalies.length ? `Da controllare:\n${r.anomalies.map((a) => `- ${a}`).join("\n")}` : `Nessuna anomalia (differenze fino a ${eur(r.tol)} non segnalate).`,
    r.storeNotes.length ? `\nNote dei negozi (giornate che quadrano):\n${r.storeNotes.map((n) => `- ${n}`).join("\n")}` : "",
    pageLink ? `\n${pageLink}` : "",
  ].join("\n");
  return { subject, html, text };
}

// ─── WhatsApp: variabili del modello ───
// Il modello vive sull'account Twilio (approvato da Meta) e si legge a ogni
// invio dalla Content API: ogni riga con {{n}} ha un'etichetta fissa che dice
// cosa metterci. Esempio (NZ, «incassi_giornalieri_v8», approvato 2026-09-08;
// Meta rifiuta i modelli con poco testo fisso, da qui i nomi nel testo e la riga finale):
//   Report incassi del giorno {{1}}
//   Barberino {{2}}
//   Brugnato {{3}}
//   …
//   Totale giornaliero complessivo di tutti i punti vendita {{9}} euro
//   (nessun piè di pagina: il modello finisce con la riga del totale)
// Regole di riempimento (Meta vieta gli "a capo" e le variabili vuote):
//   - etichetta con «giorno»/«data»/«report» → data gg/mm/aa ([PROVA] nella prova)
//   - etichetta con «totale» → totale della giornata (con « €» se il testo fisso non dice già «euro»)
//   - etichetta = nome di un punto vendita → incasso di quel negozio al centesimo, con « €»
//     («manca» se non ha chiuso, «chiuso» se giorno di chiusura, «(bozza)» se non confermato)
//   - riga con la sola {{n}} → prossimo punto vendita non ancora assegnato, in ordine di nome
//   - slot senza corrispondenza → «-»
//   - integrazione: dopo la data «SECONDO MESSAGGIO, sostituisce quello inviato il gg/mm alle hh:mm:
//     cosa è cambiato»; accanto all'importo del negozio «(arrivato dopo)» o «(corretto, prima X €)»
// Importi al centesimo, come nel gestionale (Patrizio, 06/11/2026): 7.929,88 e non 7.930.
function eurPlain(n: number): string {
  return eur(Number.isFinite(n) ? n : 0).replace(/ €$/, "");
}
function oneLine(s: string): string { const t = s.replace(/\s+/g, " ").trim(); return t || "-"; }
function normName(s: string): string { return s.toLowerCase().normalize("NFD").replace(/[^a-z0-9]/g, ""); }
// Gli importi portano sempre il simbolo dell'euro, tranne dove il testo fisso del modello dice già «euro».
function rowAmount(row: RowData, followup: Followup | null = null): string {
  const c = row.closing;
  const upd = followup != null && followup.outletId === row.outlet.id
    ? (followup.reason === "late" ? " (arrivato dopo)" : followup.prevOutletTotal != null ? ` (corretto, prima ${eur(followup.prevOutletTotal)})` : " (corretto)")
    : "";
  if (row.status === "chiuso") return "chiuso";
  if (!c) return "manca";
  return `${eurPlain(num(c.total_receipts))} €${c.status === "bozza" ? " (bozza)" : ""}${upd}`;
}
function whatsappVariables(r: ReportData, kind: string, templateBody: string, followup: Followup | null = null): Record<string, string> {
  const [y, m, d] = r.date.split("-");
  const dateStr = `${d}/${m}/${y.slice(2)}${kind === "test" ? " [PROVA]" : ""}${followup ? ` · SECONDO MESSAGGIO, ${followupReplaces(followup)}: ${followupWhat(followup)}` : ""}`;
  const vars: Record<string, string> = {};
  const used = new Set<string>();
  const rows = [...r.rows].sort((a, b) => a.outlet.name.localeCompare(b.outlet.name, "it"));
  const bare: string[] = [];
  for (const line of templateBody.split("\n")) {
    const mm = line.match(/\{\{(\d+)\}\}/);
    if (!mm) continue;
    const n = mm[1];
    const label = line.replace(/\{\{\d+\}\}/g, "").replace(/[€:·]/g, "").trim();
    if (!label) { bare.push(n); continue; }
    if (/giorno|data|report/i.test(label)) { vars[n] = dateStr; continue; }
    if (/totale/i.test(label)) { vars[n] = /euro|€/i.test(label) ? eurPlain(r.totals.total) : `${eurPlain(r.totals.total)} €`; continue; }
    const row = rows.find((x) => normName(x.outlet.name) === normName(label));
    if (row) { vars[n] = rowAmount(row, followup); used.add(row.outlet.id); } else vars[n] = "-";
  }
  const rest = rows.filter((x) => !used.has(x.outlet.id));
  for (const n of bare) {
    const row = rest.shift();
    vars[n] = row ? `${row.outlet.name} ${rowAmount(row, followup)}` : "-";
  }
  for (const k of Object.keys(vars)) vars[k] = oneLine(vars[k]);
  return vars;
}

type WaResult = { status: "sent" | "partial" | "failed"; error: string | null };
async function sendWhatsApp(admin: SupabaseClient, r: ReportData, to: string[], kind: string, followup: Followup | null = null): Promise<WaResult> {
  const { data, error } = await admin.rpc("get_twilio_whatsapp_config");
  const cfg = (Array.isArray(data) ? data[0] : data) as { account_sid?: string; auth_token?: string; from_number?: string; content_sid?: string } | null;
  if (error || !cfg?.account_sid || !cfg?.auth_token || !cfg?.from_number || !cfg?.content_sid) {
    return { status: "failed", error: "WhatsApp non configurato: mancano i segreti Twilio nel Vault (twilio_account_sid, twilio_auth_token, twilio_whatsapp_from, twilio_whatsapp_content_sid)" };
  }
  const from = cfg.from_number.startsWith("whatsapp:") ? cfg.from_number : `whatsapp:${cfg.from_number}`;
  const auth = "Basic " + btoa(`${cfg.account_sid}:${cfg.auth_token}`);
  // Corpo del modello dalla Content API: le etichette dicono cosa mettere in ogni variabile.
  let templateBody = "";
  try {
    const t = await fetch(`https://content.twilio.com/v1/Content/${encodeURIComponent(cfg.content_sid)}`, { headers: { "Authorization": auth } });
    if (t.ok) {
      const j = await t.json() as { types?: Record<string, { body?: string }> };
      templateBody = j.types?.["twilio/text"]?.body ?? "";
    }
  } catch (e) {
    console.warn("[daily-cash-report-send] modello WhatsApp non letto:", (e as Error).message);
  }
  if (!templateBody) return { status: "failed", error: "Modello WhatsApp non leggibile dalla Content API (twilio_whatsapp_content_sid)" };
  const vars = JSON.stringify(whatsappVariables(r, kind, templateBody, followup));
  const errors: string[] = [];
  let ok = 0;
  for (const n of to) {
    const body = new URLSearchParams({ From: from, To: n.startsWith("whatsapp:") ? n : `whatsapp:${n}`, ContentSid: cfg.content_sid, ContentVariables: vars });
    try {
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(cfg.account_sid)}/Messages.json`, {
        method: "POST", headers: { "Authorization": auth, "Content-Type": "application/x-www-form-urlencoded" }, body,
      });
      if (res.ok) { ok++; continue; }
      const t = (await res.text()).slice(0, 300);
      console.error(`[daily-cash-report-send] Twilio ${res.status} to=${n}:`, t);
      errors.push(`${n}: ${res.status} ${t}`);
    } catch (e) {
      errors.push(`${n}: ${(e as Error).message}`);
    }
  }
  return { status: ok === to.length ? "sent" : ok > 0 ? "partial" : "failed", error: errors.length ? errors.join(" | ").slice(0, 500) : null };
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonError(405, "Method not allowed");

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, supabaseServiceKey);
  let logId: string | null = null;

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const token = authHeader.replace(/^Bearer\s+/i, "");
    if (!token) return jsonError(401, "Missing authorization");
    const body = await req.json().catch(() => ({}));

    // ─── Chi chiama ───
    let trusted = token === supabaseServiceKey;
    const cronHeader = req.headers.get("x-autofix-cron") ?? "";
    if (!trusted && cronHeader) {
      const { data: cronSecret } = await admin.rpc("get_autofix_cron_secret");
      const expected = Array.isArray(cronSecret) ? String((cronSecret[0] as { secret?: string } | undefined)?.secret ?? "") : "";
      trusted = expected.length > 0 && cronHeader === expected;
      if (!trusted) return jsonError(403, "Segreto x-autofix-cron non valido", "FORBIDDEN");
    }
    let companyId: string; let kind: string; let reportDate: string; let testTo: string[] | null = null;
    let closingId: string | null = null; let outletName: string | null = null;
    if (trusted) {
      companyId = String(body.company_id ?? "");
      kind = body.kind === "test" ? "test" : body.kind === "followup" ? "followup" : "report";
      reportDate = String(body.report_date ?? romeToday());
      logId = body.log_id ? String(body.log_id) : null;
      if (kind === "test" && Array.isArray(body.to)) testTo = body.to.map(String);
      if (kind === "followup") {
        closingId = body.closing_id ? String(body.closing_id) : null;
        outletName = body.outlet_name ? String(body.outlet_name) : null;
      }
    } else {
      // Utente loggato: solo super_advisor/contabile, solo prova a se stesso.
      const asUser = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
      const { data: userData } = await asUser.auth.getUser();
      const user = userData?.user;
      if (!user) return jsonError(401, "Invalid JWT");
      const { data: profile } = await admin.from("user_profiles").select("company_id, role, email").eq("id", user.id).maybeSingle();
      if (!profile || !["super_advisor", "contabile"].includes(String(profile.role))) return jsonError(403, "Solo super advisor e contabile possono inviare la prova", "FORBIDDEN");
      companyId = String(profile.company_id);
      kind = "test";
      reportDate = /^\d{4}-\d{2}-\d{2}$/.test(String(body.report_date ?? "")) ? String(body.report_date) : romeToday();
      testTo = [String(user.email ?? profile.email ?? "")].filter(Boolean);
      if (testTo.length === 0) return jsonError(400, "Il tuo utente non ha un indirizzo email", "NO_RECIPIENTS");
    }
    if (!/^[0-9a-f-]{36}$/i.test(companyId)) return jsonError(400, "company_id mancante", "BAD_REQUEST");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reportDate)) return jsonError(400, "report_date non valida", "BAD_REQUEST");

    const { data: settings } = await admin.from("daily_report_settings").select("*").eq("company_id", companyId).maybeSingle();
    // Canale: 'email' (default) oppure 'whatsapp' (prova solo WhatsApp; il cron manda entrambi se whatsapp_enabled).
    const channel: "email" | "whatsapp" = body.channel === "whatsapp" ? "whatsapp" : "email";
    const waRecipients: string[] = ((settings?.whatsapp_recipients as string[] | null) ?? []).filter(Boolean);
    const waEnabled = settings?.whatsapp_enabled === true;
    const recipients: string[] = channel === "whatsapp" ? waRecipients : (testTo ?? ((settings?.recipients as string[] | null) ?? []));
    const appUrl = (settings?.app_url as string | null) ?? null;
    const vatRate = Number.isFinite(Number(settings?.budget_vat_rate)) ? Number(settings?.budget_vat_rate) : 22;

    const finish = async (status: "sent" | "failed" | "skipped", extra: Record<string, unknown>) => {
      const row = { company_id: companyId, report_date: reportDate, kind, status, recipients, closing_id: closingId, outlet_name: outletName, ...extra, sent_at: status === "sent" ? new Date().toISOString() : null };
      if (logId) await admin.from("daily_report_log").update(row).eq("id", logId);
      else await admin.from("daily_report_log").insert(row);
    };

    if (recipients.length === 0) {
      await finish("skipped", { error: channel === "whatsapp" ? "nessun numero WhatsApp configurato" : "nessun destinatario" });
      return jsonError(400, channel === "whatsapp" ? "Nessun numero WhatsApp configurato" : "Nessun destinatario configurato", "NO_RECIPIENTS");
    }

    const tol = Number.isFinite(Number(settings?.checks_tolerance)) ? Math.abs(Number(settings?.checks_tolerance)) : 1;
    const report = await buildReport(admin, companyId, reportDate, appUrl, vatRate, tol);
    const summary: Record<string, unknown> = { closings: report.done, outlets: report.rows.length - report.closed.length, closed: report.closed, pending: report.pending, total: report.totals.total, anomalies: report.anomalies.length, month_to_date: report.monthToDate, day_target: report.budget.dayTarget, to_date_target: report.budget.toDateTarget, followup_outlet: null, per_outlet: snapshot(report) };
    // Tutti chiusi (Natale): nessun messaggio. Lo ferma già daily_report_dispatch (migration 613).
    if (kind !== "test" && report.rows.length > 0 && report.closed.length === report.rows.length) {
      await finish("skipped", { summary, error: "tutti i negozi chiusi: nessun messaggio" });
      return jsonOk({ data: { status: "skipped", summary } });
    }
    // Integrazione: quale negozio ha confermato dopo il report e cosa è cambiato rispetto
    // all'ultimo messaggio inviato per quella giornata (report o integrazione precedente).
    let followup: Followup | null = null;
    if (kind === "followup") {
      const row = report.rows.find((x) => (closingId && x.closing?.id === closingId) || (outletName && x.outlet.name === outletName));
      const { data: sentRow } = await admin.from("daily_report_log").select("sent_at, summary").eq("company_id", companyId).eq("report_date", reportDate).in("kind", ["report", "followup"]).eq("status", "sent").order("sent_at", { ascending: false }).limit(1).maybeSingle();
      const prev = (sentRow?.summary as PrevSummary | null) ?? null;
      const reason = followupReason(sentRow ? (prev ?? {}) : null, row, report.totals.total);
      summary.followup_outlet = row?.outlet.name ?? outletName ?? null;
      if (reason == null) {
        // Chiusura riaperta e riconfermata senza cambiare l'incasso: nessun secondo messaggio.
        await finish("skipped", { summary, error: "chiusura riconfermata senza variazioni: nessun secondo messaggio" });
        console.log(`[daily-cash-report-send] company=${companyId} date=${reportDate} kind=followup saltato: ${summary.followup_outlet ?? "?"} riconfermato senza variazioni`);
        return jsonOk({ data: { status: "skipped", summary } });
      }
      const before = row ? prev?.per_outlet?.[row.outlet.id] : undefined;
      followup = {
        outletId: row?.outlet.id ?? null, outletName: row?.outlet.name ?? outletName ?? "un punto vendita",
        outletTotal: row?.closing && !row.closing.is_closed_day ? rowTotal(row) : null, reason,
        prevSentAt: (sentRow?.sent_at as string | null) ?? null,
        prevOutletTotal: reason === "changed" && before ? before.t : null,
        prevDayTotal: prev?.total != null ? num(prev.total) : null,
        dayTotal: report.totals.total,
        closedDay: row?.status === "chiuso",
      };
      summary.followup_reason = reason;
    }
    const noData = report.done === 0;
    if (noData && kind === "report" && settings && settings.send_on_empty === false) {
      await finish("skipped", { summary, error: "nessuna chiusura registrata e invio senza dati disattivato" });
      return jsonOk({ data: { status: "skipped", summary } });
    }

    const { subject, html, text } = renderHtml(report, followup);
    const wantEmail = channel === "email";
    const wantWa = channel === "whatsapp" || ((kind === "report" || kind === "followup") && waEnabled && waRecipients.length > 0);

    let emailError: string | null = null;
    if (wantEmail) {
      const resendKey = Deno.env.get("RESEND_API_KEY");
      const from = Deno.env.get("DISTINTA_EMAIL_FROM");
      if (!resendKey || !from) {
        emailError = "RESEND_API_KEY o DISTINTA_EMAIL_FROM assenti";
      } else {
        const r = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({ from, to: recipients, subject: kind === "test" ? `[PROVA] ${subject}` : subject, html, text }),
        });
        if (!r.ok) {
          const errText = (await r.text()).slice(0, 500);
          console.error(`[daily-cash-report-send] Resend ${r.status}:`, errText);
          emailError = `Resend ${r.status}: ${errText}`;
        }
      }
    }

    // WhatsApp: la mail non blocca WhatsApp e viceversa; l'esito va nel log.
    let wa: WaResult | null = null;
    if (wantWa) wa = await sendWhatsApp(admin, report, waRecipients, kind, followup);

    const failed = wantEmail ? emailError != null : wa?.status === "failed";
    await finish(failed ? "failed" : "sent", { subject, summary, error: emailError, whatsapp_status: wa?.status ?? null, whatsapp_error: wa?.error ?? null });
    if (failed) {
      if (wantEmail && emailError === "RESEND_API_KEY o DISTINTA_EMAIL_FROM assenti") return jsonError(503, "Invio email non configurato (RESEND_API_KEY / DISTINTA_EMAIL_FROM)", "EMAIL_NOT_CONFIGURED");
      return wantEmail ? jsonError(502, "Invio email non riuscito", "RESEND_API_ERROR") : jsonError(502, `WhatsApp non inviato: ${wa?.error ?? "errore"}`, "WHATSAPP_ERROR");
    }
    console.log(`[daily-cash-report-send] company=${companyId} date=${reportDate} kind=${kind} channel=${channel} to=${recipients.length} wa=${wa?.status ?? "-"} closings=${summary.closings}/${summary.outlets}${followup ? ` followup=${followup.outletName}` : ""}`);
    return jsonOk({ data: { status: "sent", subject, summary, recipients, whatsapp: wa ? { status: wa.status, recipients: waRecipients, error: wa.error } : null } });
  } catch (error) {
    console.error(`[daily-cash-report-send] Error:`, error);
    if (logId) await admin.from("daily_report_log").update({ status: "failed", error: String((error as Error).message).slice(0, 500) }).eq("id", logId);
    return jsonError(500, (error as Error).message);
  }
});
