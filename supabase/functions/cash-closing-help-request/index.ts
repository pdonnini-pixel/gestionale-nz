// Edge Function: cash-closing-help-request
//
// La cassiera non riesce a far tornare i conti della chiusura e chiede aiuto
// dalla pagina, mentre il negozio è ancora aperto. Nata da Valdichiana,
// 20/12/2026: la chiusura è rimasta in bozza con la nota «discrepanza fiscale»
// e l'amministrazione l'ha saputo solo alle 23:40, dal controllo serale.
// Patrizio (21/12/2026): una chiusura che non torna deve arrivare subito a lui,
// a New Zago e a Sabrina, che verifica.
//
// Cosa fa:
//   1. con il JWT della cassiera rilegge la chiusura: se la RLS non gliela fa
//      vedere, non parte niente (stessi permessi della pagina);
//   2. con il service role legge numeri, righe, lettura della foto, punto
//      vendita e destinatari, e manda la mail via Resend.
// Non scrive niente sul database. Parte solo per chi può scrivere la chiusura
// (can_write_cash_closing) e solo se la chiusura è in bozza.
//
// Destinatari: daily_report_settings.checks_recipients (quelli del controllo
// serale delle chiusure); se vuoto, recipients. Reply-To: la mail del punto
// vendita, così chi risponde scrive al negozio. Nessun indirizzo nel codice.
//
// Secret della function: RESEND_API_KEY, DISTINTA_EMAIL_FROM (come cash-closing-reopen-request).

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function jsonError(status: number, message: string, code = "HELP_REQUEST_ERROR") {
  return new Response(JSON.stringify({ error: message, code, timestamp: new Date().toISOString() }),
    { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function jsonOk(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function dateIt(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
function eur(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  const v = Number(n);
  const sign = v < 0 ? "-" : "";
  const abs = Math.round(Math.abs(v) * 100);
  const int = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}${int},${String(abs % 100).padStart(2, "0")} €`;
}
function num(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonError(405, "Method not allowed");

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const admin = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (!token) return jsonError(401, "Missing authorization");

    const body = await req.json().catch(() => ({}));
    const closingId = String(body.closing_id ?? "");
    const message = String(body.message ?? "").slice(0, 500).trim();
    // «Chiudi ugualmente sotto la mia responsabilità» (22/12/2026): la cassiera conferma
    // con soldi incassati senza scontrino fiscale; l'amministrazione lo sa subito.
    const forzata = body.tipo === "chiusura_forzata";
    if (!/^[0-9a-f-]{36}$/i.test(closingId)) return jsonError(400, "closing_id mancante", "BAD_REQUEST");

    // 1. Permessi: la chiusura deve essere visibile a chi chiede, con la sua RLS.
    const asUser = createClient(supabaseUrl, supabaseAnonKey, { global: { headers: { Authorization: `Bearer ${token}` } } });
    const { data: userData } = await asUser.auth.getUser();
    const user = userData?.user;
    if (!user) return jsonError(401, "Invalid JWT");
    const { data: visible, error: visErr } = await asUser.from("outlet_daily_closings").select("id, outlet_id, status").eq("id", closingId).maybeSingle();
    if (visErr || !visible) return jsonError(403, "Chiusura non accessibile", "FORBIDDEN");
    // Solo chi può scrivere la chiusura di quel negozio, e solo su una bozza:
    // una chiusura confermata si riapre con «Chiedi riapertura».
    const { data: canWrite } = await asUser.rpc("can_write_cash_closing", { p_outlet_id: visible.outlet_id });
    if (canWrite !== true) return jsonError(403, "Non puoi scrivere questa chiusura", "FORBIDDEN");
    if (visible.status !== "bozza") return jsonError(409, "La chiusura non è in bozza", "NOT_DRAFT");

    // 2. Numeri e destinatari (service role solo qui dentro).
    const { data: closing } = await admin.from("outlet_daily_closings")
      .select("id, company_id, outlet_id, closing_date, status, total_receipts, channels_total, invoices_total, receipts_difference, cash_float_declared, cash_pending_declared, cash_float_expected, cash_difference, closed_by_name, notes")
      .eq("id", closingId).maybeSingle();
    if (!closing) return jsonError(404, "Chiusura non trovata", "NOT_FOUND");

    const [{ data: outlet }, { data: settings }, { data: lines }, { data: channels }, { data: atts }] = await Promise.all([
      admin.from("outlets").select("name, email").eq("id", closing.outlet_id).maybeSingle(),
      admin.from("daily_report_settings").select("checks_recipients, recipients, app_url").eq("company_id", closing.company_id).maybeSingle(),
      admin.from("outlet_daily_closing_lines").select("channel_id, amount").eq("closing_id", closingId),
      admin.from("outlet_payment_channels").select("id, label, kind").eq("company_id", closing.company_id),
      admin.from("outlet_daily_closing_attachments").select("target, extraction_status, extracted, uploaded_at")
        .eq("closing_id", closingId).eq("target", "totale").order("uploaded_at", { ascending: true }),
    ]);

    const checks = ((settings?.checks_recipients as string[] | null) ?? []).filter(Boolean);
    const fallback = ((settings?.recipients as string[] | null) ?? []).filter(Boolean);
    const recipients = checks.length > 0 ? checks : fallback;
    const resendKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("DISTINTA_EMAIL_FROM");
    if (recipients.length === 0 || !resendKey || !from) {
      console.log(`[cash-closing-help-request] closing=${closingId} mail=skipped recipients=${recipients.length}`);
      return jsonOk({ data: { ok: true, mail: "skipped" } });
    }

    const outletName = (outlet?.name as string | null) ?? "punto vendita";
    const outletEmail = (outlet?.email as string | null) ?? null;
    const dateLabel = dateIt(String(closing.closing_date));
    const appUrl = (settings?.app_url as string | null) ?? null;
    const link = appUrl ? `${appUrl.replace(/\/$/, "")}/incassi-giornalieri?outlet=${closing.outlet_id}&date=${closing.closing_date}` : null;

    const labelOf = new Map(((channels ?? []) as { id: string; label: string }[]).map((c) => [c.id, c.label]));
    const righeCanali = ((lines ?? []) as { channel_id: string; amount: number }[])
      .filter((l) => Math.abs(Number(l.amount)) >= 0.005)
      .map((l) => `${labelOf.get(l.channel_id) ?? "Riga"}: ${eur(Number(l.amount))}`);

    const lette = ((atts ?? []) as { extraction_status: string; extracted: Record<string, unknown> | null }[])
      .filter((a) => ["letta", "da_rivedere"].includes(a.extraction_status) && a.extracted);
    const ex = lette.length > 0 ? lette[lette.length - 1].extracted! : null;
    const posFoto = ex && Array.isArray(ex.pos_closures)
      ? (ex.pos_closures as Record<string, unknown>[]).reduce((s, p) => s + (num(p.amount) ?? 0), 0) : null;
    const righeFoto = ex ? [
      num(ex.fiscal_total) != null ? `Corrispettivo: ${eur(num(ex.fiscal_total))}` : null,
      num(ex.total_sales) != null ? `Vendite: ${eur(num(ex.total_sales))}` : null,
      num(ex.cancellations_total) ? `Annulli: ${eur(num(ex.cancellations_total))}` : null,
      num(ex.returns_total) ? `Resi: ${eur(num(ex.returns_total))}` : null,
      num(ex.cash) != null ? `Contanti del registratore: ${eur(num(ex.cash))}` : null,
      num(ex.electronic) != null ? `Elettronico del registratore: ${eur(num(ex.electronic))}` : null,
      posFoto != null && posFoto > 0 ? `Chiusure POS: ${eur(posFoto)}` : null,
      num(ex.pos_refunds) ? `Storni sul POS: ${eur(num(ex.pos_refunds))}` : null,
    ].filter(Boolean) as string[] : ["Foto dello scontrino non letta."];

    const righeChiusura = [
      `Totale corrispettivi scritto: ${eur(Number(closing.total_receipts))}`,
      Number(closing.invoices_total) ? `Fatture: ${eur(Number(closing.invoices_total))}` : null,
      ...righeCanali,
      Math.abs(Number(closing.receipts_difference ?? 0)) >= 0.005 ? `Differenza incassi: ${eur(Number(closing.receipts_difference))}` : null,
      closing.cash_difference != null && Math.abs(Number(closing.cash_difference)) >= 0.005 ? `Differenza di cassa: ${eur(Number(closing.cash_difference))}` : null,
    ].filter(Boolean) as string[];

    const chi = (closing.closed_by_name as string | null) || user.email || "la cassiera";
    const subject = forzata
      ? `CHIUSURA SOTTO RESPONSABILITÀ ${outletName} del ${dateLabel}: incassato senza scontrino`
      : `Aiuto chiusura ${outletName} del ${dateLabel}`;
    const apertura = forzata
      ? `${chi} (${outletName}) sta confermando la chiusura del ${dateLabel} SOTTO LA SUA RESPONSABILITÀ: l'incassato supera lo scontrino fiscale e lo scontrino non è stato battuto.`
      : `${chi} (${outletName}) non riesce a far tornare la chiusura del ${dateLabel} e chiede aiuto. La chiusura è salvata in bozza.`;
    const text = [
      apertura,
      message ? `Messaggio: «${message}»` : "Messaggio: nessuno.",
      closing.notes ? `Nota della chiusura: «${closing.notes}»` : "",
      "",
      "Scritto nella chiusura:", ...righeChiusura,
      "",
      "Letto dalla foto dello scontrino:", ...righeFoto,
      "",
      outletEmail ? `Rispondendo a questa mail scrivi al negozio (${outletEmail}).` : "",
      link ? `Apri la chiusura: ${link}` : "",
    ].filter((r) => r !== "").join("\n");
    const html = `<!doctype html><html lang="it"><body style="margin:0;padding:16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:14px;color:#0f172a">
<p style="margin:0 0 8px${forzata ? ";color:#991b1b;font-weight:700" : ""}">${esc(apertura)}</p>
<p style="margin:0 0 8px">Messaggio: ${message ? `«${esc(message)}»` : "nessuno."}</p>
${closing.notes ? `<p style="margin:0 0 12px">Nota della chiusura: «${esc(closing.notes)}»</p>` : ""}
<p style="margin:0 0 4px"><strong>Scritto nella chiusura</strong></p>
<p style="margin:0 0 12px">${righeChiusura.map(esc).join("<br>")}</p>
<p style="margin:0 0 4px"><strong>Letto dalla foto dello scontrino</strong></p>
<p style="margin:0 0 12px">${righeFoto.map(esc).join("<br>")}</p>
${outletEmail ? `<p style="margin:0 0 8px">Rispondendo a questa mail scrivi al negozio (${esc(outletEmail)}).</p>` : ""}
${link ? `<p style="margin:0"><a href="${esc(link)}">Apri la chiusura</a></p>` : ""}
</body></html>`;

    const payload: Record<string, unknown> = { from, to: recipients, subject, html, text };
    if (outletEmail) payload.reply_to = outletEmail;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!r.ok) {
      console.error(`[cash-closing-help-request] Resend ${r.status}:`, (await r.text()).slice(0, 500));
      return jsonOk({ data: { ok: true, mail: "failed" } });
    }
    console.log(`[cash-closing-help-request] closing=${closingId} outlet=${outletName} mail=sent to=${recipients.length}`);
    return jsonOk({ data: { ok: true, mail: "sent" } });
  } catch (error) {
    console.error(`[cash-closing-help-request] Error:`, error);
    return jsonError(500, "Errore interno");
  }
});
