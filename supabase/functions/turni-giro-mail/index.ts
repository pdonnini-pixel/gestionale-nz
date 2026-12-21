// Edge Function: turni-giro-mail
//
// La mail che accompagna ogni passaggio del giro del piano turni (Patrizio, 03/12/2026,
// migration 531). Il giro vale anche senza mail: se la mail non e' configurata la funzione
// risponde mail = "skipped" e nessuno perde niente.
//
//   inviato    l'azienda ha mandato il piano      → al negozio (account di cassa, mail del negozio,
//                                                   profilo personale di referente e vice, migration 581)
//   rinviato   la referente l'ha rimandato         → all'elenco HR
//   deciso     l'azienda ha deciso le modifiche    → al negozio
//   pubblicato la referente ha pubblicato          → all'elenco HR
//
// Chi chiama: per inviato e deciso chi e' nell'elenco HR (turni_giro_azienda), per rinviato e
// pubblicato l'account di cassa del negozio (turni_giro_mio_negozio) o la referente/vice con il suo
// profilo (turni_giro_mia_guida, migration 581), controllati con il SUO
// token. La mail parte solo se il giro e' davvero nello stato dell'evento, e una volta sola per
// passaggio (registro del giro: «mail_<evento>» dopo l'ultimo «<evento>»).
// Nessun indirizzo nel codice: si leggono dai profili e dai negozi del tenant.
// Giro di prova (migration 533): la mail va solo a chi l'ha mandato, con «[PROVA]» nell'oggetto,
// e dal negozio la chiede solo l'account di cassa scelto per la prova. Se per la prova e' stato
// scelto il profilo di una persona al posto dell'account di cassa (migration 597, Patrizio
// 21/12/2026), le mail «per la referente» arrivano a quella persona e quelle «per l'azienda» a chi
// ha mandato la prova: nessun altro riceve niente.
//
// Secret: RESEND_API_KEY e LEAVE_EMAIL_FROM o DISTINTA_EMAIL_FROM (gli stessi di leave-notify),
// facoltativo LEAVE_EMAIL_REPLY_TO. Il link usa leave_settings.app_url.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
function jsonError(status: number, message: string, code = "TURNI_GIRO_MAIL_ERROR") {
  return new Response(JSON.stringify({ error: message, code, timestamp: new Date().toISOString() }),
    { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function jsonOk(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function esc(s: unknown): string {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const EVENTI = ["inviato", "rinviato", "deciso", "pubblicato"] as const;
type Evento = typeof EVENTI[number];
const STATO: Record<Evento, string[]> = {
  inviato: ["alla_referente"],
  rinviato: ["all_azienda"],
  deciso: ["da_pubblicare"],
  pubblicato: ["da_pubblicare", "chiuso"],
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonError(405, "Method not allowed");

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.replace(/^Bearer\s+/i, "")) return jsonError(401, "Missing authorization");
    const body = await req.json().catch(() => ({}));
    const giroId = String(body.giro_id ?? "");
    const evento = String(body.evento ?? "") as Evento;
    if (!/^[0-9a-f-]{36}$/i.test(giroId) || !EVENTI.includes(evento)) return jsonError(400, "giro_id o evento mancante", "BAD_REQUEST");

    const asUser = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    // il profilo di chi chiama, per id: la policy dei profili lascia leggere tutta l'azienda
    // getClaims verifica la firma del token (chiavi del progetto) come fa il database. getUser
    // chiedeva anche la sessione al server di login: il 04/12/2026 una sessione chiusa con il
    // token ancora valido ha fatto partire il giro senza mail (401), mentre l'RPC era passato.
    const { data: cl } = await asUser.auth.getClaims(authHeader.replace(/^Bearer\s+/i, ""));
    const uid = typeof cl?.claims?.sub === "string" ? cl.claims.sub : "";
    if (!uid) return jsonError(401, "Sessione non valida", "UNAUTHORIZED");
    const u = { user: { id: uid } };
    const { data: me } = await asUser.from("user_profiles").select("company_id").eq("id", u.user.id).maybeSingle();
    const { data: g } = await admin.from("shift_giri")
      .select("id, company_id, outlet_id, mese, stato, nota_azienda, nota_referente, nota_decisione, inviato_da_nome, rinviato_da_nome, deciso_da_nome, pubblicato_da_nome, prova, inviato_da, prova_cassa")
      .eq("id", giroId).maybeSingle();
    if (!g) return jsonError(404, "Giro non trovato", "NOT_FOUND");
    if (!me?.company_id || me.company_id !== g.company_id) return jsonError(403, "Non autorizzato", "FORBIDDEN");

    // chi puo' chiedere questa mail
    const daAzienda = evento === "inviato" || evento === "deciso";
    const { data: ok } = daAzienda
      ? await asUser.rpc("turni_giro_azienda")
      : await asUser.rpc("turni_giro_mio_negozio", { p_outlet: g.outlet_id });
    // dal negozio: l'account di cassa, oppure la referente o la vice con il suo profilo (migration 581;
    // mai per un giro di prova, che resta dell'account di cassa scelto)
    let dalNegozio = ok === true;
    // la referente scelta per la prova, con il suo profilo (migration 597)
    if (!daAzienda && g.prova && g.prova_cassa === u.user.id) dalNegozio = true;
    if (!daAzienda && !dalNegozio && !g.prova) {
      const { data: guida } = await asUser.rpc("turni_giro_mia_guida", { p_outlet: g.outlet_id });
      dalNegozio = typeof guida === "string" && guida.length > 0;
    }
    if (!dalNegozio) return jsonError(403, "Non autorizzato", "FORBIDDEN");
    // una prova la fa partire dal negozio solo l'account di cassa scelto per la prova
    if (g.prova && !daAzienda && g.prova_cassa !== u.user.id) return jsonError(403, "Non autorizzato", "FORBIDDEN");
    if (!STATO[evento].includes(String(g.stato))) return jsonOk({ data: { ok: true, mail: "skipped", reason: "il giro non è in questo passaggio" } });

    // una volta sola per passaggio
    const { data: registro } = await admin.from("shift_giro_registro").select("azione, quando")
      .eq("giro_id", g.id).in("azione", [evento, `mail_${evento}`]).order("quando", { ascending: false }).limit(1);
    if (registro?.[0]?.azione === `mail_${evento}`) return jsonOk({ data: { ok: true, mail: "skipped", reason: "mail già partita" } });

    const [{ data: negozio }, { data: settings }] = await Promise.all([
      admin.from("outlets").select("name, email").eq("id", g.outlet_id).maybeSingle(),
      admin.from("leave_settings").select("app_url").eq("company_id", g.company_id).maybeSingle(),
    ]);
    let recipients: string[] = [];
    // giro di prova (migration 533): la mail arriva solo a chi l'ha mandato, mai al negozio o all'HR
    let provaConProfilo = false;
    if (g.prova) {
      // chi fa la referente della prova: se e' un profilo personale (non l'account di cassa), le mail
      // per la referente arrivano a lei (migration 597)
      const { data: ref } = g.prova_cassa
        ? await admin.from("user_profiles").select("email, role, is_active").eq("id", g.prova_cassa).eq("company_id", g.company_id).maybeSingle()
        : { data: null };
      provaConProfilo = !!ref && ref.is_active !== false
        && !["operatore_cassa", "dipendente", "viewer", "responsabile", ""].includes(String(ref.role ?? ""));
      const destinatario = daAzienda && provaConProfilo ? g.prova_cassa : g.inviato_da;
      const { data: chi } = await admin.from("user_profiles").select("email").eq("id", destinatario).eq("company_id", g.company_id).maybeSingle();
      recipients = [(chi?.email as string | null) ?? ""];
    } else if (daAzienda) {
      const { data: acc } = await admin.from("user_outlet_access").select("user_id").eq("outlet_id", g.outlet_id);
      const ids = ((acc as { user_id: string }[] | null) ?? []).map((a) => a.user_id);
      const { data: prof } = ids.length
        ? await admin.from("user_profiles").select("email").in("id", ids).eq("role", "operatore_cassa").eq("company_id", g.company_id).neq("is_active", false)
        : { data: [] };
      // anche il profilo personale del gestionale della referente e della vice (migration 581): ci
      // entrano senza PIN. Stesso collegamento della 581 (responsabile_dipendente), mai cassa o app.
      const { data: guida } = await admin.from("outlets").select("referente_employee_id, vice_referente_employee_id").eq("id", g.outlet_id).maybeSingle();
      const schede = [guida?.referente_employee_id, guida?.vice_referente_employee_id].filter((x): x is string => typeof x === "string");
      const { data: legami } = schede.length
        ? await admin.from("responsabile_dipendente").select("user_id").in("employee_id", schede).eq("company_id", g.company_id)
        : { data: [] };
      const idGuide = ((legami as { user_id: string }[] | null) ?? []).map((l) => l.user_id);
      const { data: profGuide } = idGuide.length
        ? await admin.from("user_profiles").select("email, role").in("id", idGuide).eq("company_id", g.company_id).neq("is_active", false)
        : { data: [] };
      const mailGuide = ((profGuide as { email: string | null; role: string | null }[] | null) ?? [])
        .filter((p) => !["operatore_cassa", "dipendente", "viewer", "responsabile"].includes(String(p.role ?? ""))).map((p) => p.email ?? "");
      recipients = [...((prof as { email: string | null }[] | null) ?? []).map((p) => p.email ?? ""), (negozio?.email as string | null) ?? "", ...mailGuide];
    } else {
      const { data: hr } = await admin.from("organico_hr").select("user_id").eq("company_id", g.company_id);
      const ids = ((hr as { user_id: string }[] | null) ?? []).map((a) => a.user_id);
      const { data: prof } = ids.length
        ? await admin.from("user_profiles").select("email").in("id", ids).eq("company_id", g.company_id).neq("is_active", false)
        : { data: [] };
      recipients = ((prof as { email: string | null }[] | null) ?? []).map((p) => p.email ?? "");
    }
    recipients = [...new Set(recipients.map((x) => x.trim().toLowerCase()).filter((x) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x)))];

    const resendKey = Deno.env.get("RESEND_API_KEY");
    const from = Deno.env.get("LEAVE_EMAIL_FROM") || Deno.env.get("DISTINTA_EMAIL_FROM");
    const replyTo = Deno.env.get("LEAVE_EMAIL_REPLY_TO") || undefined;
    if (!recipients.length || !resendKey || !from) {
      console.log(`[turni-giro-mail] giro=${g.id} evento=${evento} mail=skipped recipients=${recipients.length}`);
      return jsonOk({ data: { ok: true, mail: "skipped", recipients: recipients.length } });
    }

    const nomeNegozio = String(negozio?.name ?? "il negozio");
    const mese = `${MESI[Number(String(g.mese).slice(5, 7)) - 1]} ${String(g.mese).slice(0, 4)}`;
    // indirizzo del sito: quello delle impostazioni, altrimenti quello da cui e' partita la richiesta
    // (il gestionale del tenant che ha chiamato), solo un sito Netlify in https e senza percorso
    const origine = (req.headers.get("origin") ?? "").trim();
    const base = (((settings?.app_url as string | null) ?? "") || (/^https:\/\/[a-z0-9-]+\.netlify\.app$/i.test(origine) ? origine : "")).replace(/\/$/, "");
    // all'azienda il link apre proprio quel negozio e quel mese del piano (Patrizio, 04/12/2026)
    const link = base ? `${base}${daAzienda ? "/turni-negozio" : `/dipendenti/turni/mese?negozio=${encodeURIComponent(String(g.outlet_id))}&mese=${String(g.mese).slice(0, 7)}`}` : null;
    const testi: Record<Evento, { subject: string; righe: string[] }> = {
      inviato: {
        subject: `Turni di ${mese} da guardare: ${nomeNegozio}`,
        righe: [`${g.inviato_da_nome ?? "L'azienda"} ha mandato il piano dei turni di ${mese} per ${nomeNegozio}.`,
          "La referente o la vice lo apre dal link qui sotto (pagina «Turni del negozio»): con il suo profilo del gestionale entra senza PIN; dal computer del negozio mette il suo PIN, lo stesso dell'app. Può cambiare i turni e rinviarli all'azienda.",
          g.nota_azienda ? `Nota: ${g.nota_azienda}` : ""],
      },
      rinviato: {
        subject: `Turni di ${mese} rinviati: ${nomeNegozio}`,
        righe: [`${g.rinviato_da_nome ?? "La referente"} ha rinviato il piano dei turni di ${mese} di ${nomeNegozio}.`,
          "Le modifiche sono da approvare o rifiutare nel piano del mese, riquadro «Giro con la referente».",
          g.nota_referente ? `Nota: ${g.nota_referente}` : ""],
      },
      deciso: {
        subject: `Turni di ${mese} pronti da pubblicare: ${nomeNegozio}`,
        righe: [`${g.deciso_da_nome ?? "L'azienda"} ha deciso le modifiche al piano dei turni di ${mese}.`,
          "La referente o la vice lo pubblica dalla pagina «Turni del negozio» (con il suo profilo o dal computer del negozio): tutto il mese o una settimana alla volta.",
          g.nota_decisione ? `Nota: ${g.nota_decisione}` : ""],
      },
      pubblicato: {
        subject: `Turni di ${mese} pubblicati: ${nomeNegozio}`,
        righe: [`${g.pubblicato_da_nome ?? "La referente"} ha pubblicato i turni di ${mese} di ${nomeNegozio}${g.stato === "chiuso" ? ": tutto il mese è pubblicato" : " (una parte del mese)"}.`,
          "Ogni persona li vede nell'app."],
      },
    };
    const t = testi[evento];
    // in una prova tutte le mail arrivano a chi l'ha mandata: si dice per chi sarebbe stata e dove aprirla
    const perChi = daAzienda
      ? (provaConProfilo
        ? "Nella prova fai tu la referente del negozio: apri il link con il tuo profilo del gestionale, senza PIN."
        : "Nel giro vero questa mail va al negozio: il link si apre sul computer del negozio, con l'account di cassa di prova.")
      : "Nel giro vero questa mail va all'HR: il link si apre con il tuo account.";
    const righe = [g.prova ? `Questa è una prova: nei turni veri non è cambiato niente e la mail arriva solo a te. ${perChi}` : "", ...t.righe].filter(Boolean);
    const text = [...righe, "", link ? `Apri: ${link}` : ""].filter((x) => x !== "").join("\n");
    const html = `<!doctype html><html lang="it"><body style="margin:0;padding:16px;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;font-size:14px;color:#0f172a">
${righe.map((r) => `<p style="margin:0 0 8px">${esc(r)}</p>`).join("\n")}
${link ? `<p style="margin:0"><a href="${esc(link)}">Apri il gestionale</a></p>` : ""}
</body></html>`;

    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { "Authorization": `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: recipients, subject: (g.prova ? `[PROVA] ${daAzienda ? "per la referente" : "per l'azienda"}: ` : "") + t.subject, html, text, ...(replyTo ? { reply_to: replyTo } : {}) }),
    });
    if (!resp.ok) {
      console.error(`[turni-giro-mail] Resend ${resp.status}:`, (await resp.text()).slice(0, 500));
      return jsonOk({ data: { ok: true, mail: "failed", error: `Resend ${resp.status}` } });
    }
    await admin.from("shift_giro_registro").insert({ giro_id: g.id, company_id: g.company_id, azione: `mail_${evento}`, dettagli: { destinatari: recipients.length } });
    console.log(`[turni-giro-mail] giro=${g.id} evento=${evento} mail=sent to=${recipients.length}`);
    return jsonOk({ data: { ok: true, mail: "sent", recipients: recipients.length } });
  } catch (error) {
    console.error(`[turni-giro-mail] Error:`, error);
    return jsonError(500, "Errore interno nell'invio della mail del giro");
  }
});
