// Edge Function: trascrivi-documento-banca
//
// Trascrive in righe di testo un PDF della banca che non ha testo da leggere.
// Caso vero (18/12/2026, Zago, «BCC FORTE NOVEMBRE.pdf»): l'estratto Relax
// Banking della BCC salvato con «Microsoft: Print To PDF», che disegna le
// lettere come forme. pdfjs non trova niente e la pagina Documenti banca lo
// scartava come «scansione», anche se era il PDF scaricato dalla banca.
//
// Cosa fa: manda il PDF all'AI e torna le righe come le darebbe pdfjs su un PDF
// con testo (una riga della tabella per riga, colonne nell'ordine della pagina).
// Il resto lo fa il frontend con i lettori di sempre (src/lib/estrattoConto.ts):
// questa function non scrive niente nel database.
//
// Sicurezza (vedi CLAUDE.md):
// - Chiave Anthropic nel Vault (RPC get_anthropic_api_key), mai nel frontend.
// - Auth: profilo attivo con i ruoli che possono caricare documenti della banca
//   (gli stessi di apply_bank_statement: super_advisor, cfo, contabile).
//
// Body POST: { "pdfBase64": "…" }
// Response:  { data: { righe: string[], modello: string } }

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { tokenDaRichiesta, verificaProfilo } from "../_shared/verificaProfilo.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Le cifre devono essere esatte: prima il modello piu' preciso.
const MODELS = ["claude-sonnet-5-5", "claude-haiku-4-5-20251001"];
const RUOLI = ["super_advisor", "cfo", "contabile"] as const;
const MAX_PDF_BASE64_CHARS = 6_300_000;
const MAX_BODY_BYTES = 8_500_000;

function pdfValido(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const b64 = v.replace(/^data:application\/pdf;base64,/, "").replace(/\s/g, "");
  if (b64.length < 100 || b64.length > MAX_PDF_BASE64_CHARS) return null;
  if (!b64.startsWith("JVBERi0")) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  return b64;
}

function jsonError(status: number, message: string, code = "TRASCRIVI_BANCA_ERROR") {
  return new Response(
    JSON.stringify({ error: message, code, timestamp: new Date().toISOString() }),
    { status, headers: { ...corsHeaders, "Content-Type": "application/json" } },
  );
}

function jsonOk(payload: unknown) {
  return new Response(JSON.stringify(payload), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

async function getSecret(supabase: SupabaseClient, rpcName: string, key: string): Promise<string> {
  const { data, error } = await supabase.rpc(rpcName);
  if (error || !data || !data[0] || !data[0][key]) throw new Error(`${rpcName} failed: ${error?.message ?? "no value"}`);
  return data[0][key] as string;
}

const SISTEMA = `Sei un trascrittore di documenti bancari italiani (estratti conto, liste movimenti, estratti carta, distinte). Il PDF che ricevi non ha testo selezionabile: devi riscriverne il testo esattamente come appare, riga per riga, dall'alto in basso, pagina dopo pagina.

REGOLE:
- Copia caratteri, cifre, segni e punteggiatura come sono stampati: importi nel formato italiano (1.163,11 e -16.017,36, col segno meno se c'è), date come sono (02/11/2026). Non correggere, non calcolare, non riassumere, non tradurre.
- Ogni riga di una TABELLA diventa UNA riga di testo con le celle nell'ordine delle colonne, separate da uno spazio. Se una cella è su più righe (descrizioni lunghe), uniscila su una riga sola. Una cella vuota si salta.
- Ripeti in ogni pagina anche intestazioni di colonna, dati del conto (Conto, IBAN, saldi, periodo) e piè di pagina, così come sono stampati.
- Le coppie etichetta/valore (es. «IBAN» e il codice) vanno sulla stessa riga: «IBAN IT48R…».
- Nessun commento, nessun markdown, nessuna riga inventata. Se una cifra non è leggibile scrivi la riga com'è e metti ? al posto della cifra.
- Rispondi SOLO con il testo trascritto.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonError(405, "Method not allowed");
  try {
    const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const chiamante = await verificaProfilo(supabase, tokenDaRichiesta(req), Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
      ruoli: RUOLI,
      ammettiServiceRole: false,
    });
    if (!chiamante.ok) return jsonError(chiamante.status, chiamante.message, chiamante.code);

    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
      return jsonError(413, "Il PDF è troppo grande (oltre 4,5 MB).", "TOO_LARGE");
    }
    const body = await req.json().catch(() => ({}));
    const pdf = pdfValido(body.pdfBase64);
    if (!pdf) return jsonError(400, "PDF assente, troppo grande o non valido.", "NO_PDF");

    const anthropicKey = await getSecret(supabase, "get_anthropic_api_key", "api_key");
    let r: Response | null = null;
    let usato = MODELS[0];
    for (const model of MODELS) {
      usato = model;
      r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model,
          max_tokens: 16000,
          system: SISTEMA,
          messages: [{
            role: "user",
            content: [
              { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } },
              { type: "text", text: "Trascrivi il documento allegato." },
            ],
          }],
        }),
      });
      // solo «modello non trovato» fa provare il successivo
      if (r.status !== 404) break;
      console.error(`[trascrivi-documento-banca] modello ${model} non disponibile, provo il successivo`);
    }
    if (!r || !r.ok) {
      const testo = r ? (await r.text()).slice(0, 300) : "nessuna risposta";
      console.error(`[trascrivi-documento-banca] Anthropic API ${r?.status}:`, testo);
      if (r && (r.status === 400 || r.status === 413)) return jsonError(422, "Non riesco a leggere questo PDF (troppe pagine o file rovinato).", "PDF_NOT_READABLE");
      return jsonError(502, "Lettura non disponibile al momento. Riprova tra poco.", "ANTHROPIC_API_ERROR");
    }
    const out = await r.json();
    if (out?.stop_reason === "max_tokens") {
      return jsonError(422, "Il documento è troppo lungo per essere trascritto in una volta: dividilo in più PDF.", "TOO_LONG");
    }
    const testo = (Array.isArray(out?.content) ? out.content : [])
      .filter((c: { type?: string }) => c?.type === "text")
      .map((c: { text?: string }) => String(c.text ?? ""))
      .join("\n");
    const righe = testo.split(/\r?\n/).map((s: string) => s.replace(/\s+/g, " ").trim()).filter((s: string) => s && !/^```/.test(s));
    console.log(`[trascrivi-documento-banca] modello=${usato} righe=${righe.length}`);
    return jsonOk({ data: { righe, modello: usato } });
  } catch (error) {
    console.error(`[trascrivi-documento-banca] Error:`, error);
    return jsonError(500, "Lettura non disponibile al momento. Riprova tra poco.");
  }
});
