// Edge Function: leggi-circolare-village
//
// Legge la circolare di un village (calendario promozionale e scadenze di
// allestimento, Patrizio 02/12/2026, migration 525) e restituisce i dati in
// JSON. Il gestionale decide poi cosa diventa ogni riga (src/lib/circolariVillage.ts)
// e salva con la funzione circolare_village_carica.
//
// Il PDF passa intero al modello: le circolari arrivano anche come scansione
// (Valdichiana 50/2026, fotocopiatrice) e lì non c'è testo da estrarre.
//
// Sicurezza (vedi CLAUDE.md):
// - La chiave Anthropic sta nel Vault (RPC get_anthropic_api_key), mai nel frontend.
// - Auth: JWT valido e profilo attivo con un ruolo che tiene l'organico
//   (gli stessi di organico_puo_scrivere: super_advisor, ceo, cfo, coo, contabile).
// - Sola LETTURA: non tocca il database.
//
// Body POST: { "pdfBase64": "…" }
// Response:  { data: { village, numero, data_circolare, oggetto,
//                      promozioni: [{ nome, descrizione, dal, al }],
//                      allestimenti: [{ descrizione, scadenza }] } }

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient, SupabaseClient } from "jsr:@supabase/supabase-js@2";
import { RUOLI_AMMINISTRATIVI, tokenDaRichiesta, verificaProfilo } from "../_shared/verificaProfilo.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Prima il modello più preciso sulle scansioni; se non risponde (modello non
// disponibile per la chiave) si prova il successivo, già usato in produzione.
const MODELS = ["claude-sonnet-5-5", "claude-haiku-4-5-20251001"];
const MAX_PDF_BASE64_CHARS = 6_000_000;
const MAX_BODY_BYTES = 8_000_000;

function oggiRoma(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Rome" }).format(new Date());
}

function pdfValido(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const b64 = v.replace(/^data:application\/pdf;base64,/, "").replace(/\s/g, "");
  if (b64.length < 100 || b64.length > MAX_PDF_BASE64_CHARS) return null;
  if (!b64.startsWith("JVBERi0")) return null;
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) return null;
  return b64;
}

function jsonError(status: number, message: string, code = "LEGGI_CIRCOLARE_ERROR") {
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

function systemPrompt(oggi: string): string {
  return `Leggi una circolare di un outlet village italiano (un «designer village» o «outlet village») indirizzata ai negozi. Contiene di solito il calendario delle iniziative promozionali e le scadenze di allestimento delle vetrine. Il documento può essere una scansione.

Rispondi SOLO con un oggetto JSON, senza testo prima o dopo:
{
  "village": string,          // il nome del village che MANDA la circolare (intestazione, logo, piè di pagina), es. "Valdichiana Designer Village"
  "numero": string,           // numero della circolare nel formato "N/AAAA", es. "50/2026" (da "50/2026", "59.2026", "Circolare n° 59 del 2026")
  "data_circolare": string|null, // data della circolare, YYYY-MM-DD
  "oggetto": string|null,     // l'oggetto, in minuscolo con le maiuscole solo dove servono
  "promozioni": [             // OGNI iniziativa promozionale elencata, nell'ordine del documento
    { "nome": string,         // il nome dell'iniziativa come scritto, con le maiuscole normali (es. "Spring Black Days", non "SPRING BLACK DAYS")
      "descrizione": string|null, // lo sconto o la dinamica, breve (es. "Sconti fino al 50% sulla collezione P-E")
      "dal": string,          // primo giorno, YYYY-MM-DD
      "al": string }          // ultimo giorno, YYYY-MM-DD (uguale a dal se è un giorno solo)
  ],
  "allestimenti": [           // OGNI scadenza di allestimento (corner, vetrine, termine saldi)
    { "descrizione": string,  // breve, es. "Corner interno P-E", "Almeno una vetrina P-E", "Tutte le vetrine P-E e termine saldi A-I"
      "scadenza": string }    // YYYY-MM-DD
  ]
}

Regole:
- L'anno delle date: quello del periodo dichiarato nell'oggetto (es. «1° semestre 2027» → 2027). Se manca, il primo anno che rende la data successiva alla data della circolare. Oggi è ${oggi}.
- Controlla che il giorno della settimana scritto (es. «Giovedì 28 Gennaio») torni con la data che scrivi. Se non torna, scegli l'anno in cui torna.
- «da Giovedì 28 a Domenica 31 Gennaio» → dal 28/01 al 31/01. «Sabato 24 e Domenica 25 Aprile» → dal 24/04 al 25/04. «da Venerdì 28 Maggio a Mercoledì 2 Giugno» → dal 28/05 al 02/06.
- Non inventare niente: se un campo non c'è, null (o [] per le liste). Non mettere nomi di persone, telefoni o email.`;
}

function extractJson(text: string): string | null {
  const start = text.indexOf("{");
  if (start === -1) return null;
  let depth = 0, inStr = false, esc = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
    } else if (ch === '"') inStr = true;
    else if (ch === "{") depth++;
    else if (ch === "}") { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return null;
}

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const str = (v: unknown, max: number): string | null => {
  const s = (v == null ? "" : String(v)).trim();
  return s ? s.slice(0, max) : null;
};
const data = (v: unknown): string | null => {
  const s = str(v, 10);
  return s && DATA.test(s) ? s : null;
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonError(405, "Method not allowed");

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const chiamante = await verificaProfilo(supabase, tokenDaRichiesta(req), supabaseServiceKey, { ruoli: RUOLI_AMMINISTRATIVI });
    if (!chiamante.ok) return jsonError(chiamante.status, chiamante.message, chiamante.code);

    if (Number(req.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) {
      return jsonError(413, "Il PDF è troppo grande.", "TOO_LARGE");
    }
    const body = await req.json().catch(() => ({}));
    const pdf = pdfValido(body.pdfBase64);
    if (!pdf) return jsonError(400, "Il file non è un PDF valido, o è troppo grande.", "NO_PDF");

    const anthropicKey = await getSecret(supabase, "get_anthropic_api_key", "api_key");
    const sistema = systemPrompt(oggiRoma());

    let r: Response | null = null;
    for (const model of MODELS) {
      r = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "x-api-key": anthropicKey, "anthropic-version": "2023-06-01", "content-type": "application/json" },
        body: JSON.stringify({
          model,
          max_tokens: 2048,
          system: sistema,
          messages: [{
            role: "user",
            content: [
              { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } },
              { type: "text", text: "Leggi la circolare allegata." },
            ],
          }],
        }),
      });
      // solo «modello non trovato» fa provare il successivo: un 429 o un 5xx non si ripete
      if (r.status !== 404) break;
      console.error(`[leggi-circolare-village] modello ${model} non disponibile, provo il successivo`);
    }
    if (!r || !r.ok) {
      const testo = r ? (await r.text()).slice(0, 300) : "nessuna risposta";
      console.error(`[leggi-circolare-village] Anthropic API ${r?.status}:`, testo);
      if (r && (r.status === 400 || r.status === 413)) return jsonError(422, "Non riesco a leggere questo PDF (troppe pagine o file rovinato).", "PDF_NOT_READABLE");
      return jsonError(502, "Lettura non disponibile al momento. Riprova tra poco.", "ANTHROPIC_API_ERROR");
    }

    const apiData = await r.json();
    const raw: string = (apiData?.content ?? [])
      .filter((b: { type?: string }) => b?.type === "text")
      .map((b: { text?: string }) => b?.text ?? "")
      .join("\n").trim();
    const jsonStr = extractJson(raw);
    if (!jsonStr) {
      console.error(`[leggi-circolare-village] nessun JSON nella risposta (${raw.length} caratteri)`);
      return jsonError(502, "Non sono riuscito a leggere la circolare.", "PARSE_ERROR");
    }
    let parsed: Record<string, unknown>;
    try { parsed = JSON.parse(jsonStr); } catch { return jsonError(502, "Risposta non interpretabile.", "PARSE_ERROR"); }

    const lista = (v: unknown): Record<string, unknown>[] =>
      (Array.isArray(v) ? v : []).filter((x) => x && typeof x === "object").slice(0, 40) as Record<string, unknown>[];
    const out = {
      village: str(parsed.village, 120),
      numero: str(parsed.numero, 30),
      data_circolare: data(parsed.data_circolare),
      oggetto: str(parsed.oggetto, 300),
      promozioni: lista(parsed.promozioni)
        .map((p) => ({ nome: str(p.nome, 120), descrizione: str(p.descrizione, 300), dal: data(p.dal), al: data(p.al) ?? data(p.dal) }))
        .filter((p) => p.nome),
      allestimenti: lista(parsed.allestimenti)
        .map((a) => ({ descrizione: str(a.descrizione, 200), scadenza: data(a.scadenza) }))
        .filter((a) => a.descrizione),
    };
    console.log(`[leggi-circolare-village] village="${out.village ?? "-"}" numero=${out.numero ?? "-"} promozioni=${out.promozioni.length} allestimenti=${out.allestimenti.length}`);
    return jsonOk({ data: out });
  } catch (error) {
    console.error(`[leggi-circolare-village] Error:`, error);
    return jsonError(500, "Lettura non riuscita. Riprova tra poco.");
  }
});
