# AI Chat Support — Assistente contestuale in ogni pagina

## Cosa fa
Nel pannello di aiuto (bottone `?` in basso a destra, presente su **ogni pagina**)
è stata aggiunta una tab **"Chiedi all'AI"**: l'operatrice fa una domanda su
*come funziona* il gestionale e Claude risponde in italiano semplice, tenendo
conto della pagina in cui si trova.

- Tab **Guida** (esistente): descrizione + suggerimenti + FAQ statiche.
- Tab **Chiedi all'AI** (nuova): chat libera. Sulle pagine senza guida statica
  il pannello apre direttamente la chat, così l'assistente è disponibile ovunque.

## Sicurezza (per progetto)
- La chiave Anthropic resta nel **Vault** (RPC `get_anthropic_api_key`), mai nel
  frontend. La edge function `help-chat` fa da proxy, stesso pattern di
  `ticket-resolve-now`.
- L'AI **non vede i dati aziendali** (non tocca il DB) e ha istruzioni esplicite
  di **non proporre mai** cancellazioni/modifiche dati o SQL (regola NO DATA LOSS).
- Auth: solo utenti autenticati del tenant.
- Modello: `claude-haiku-4-5` (economico). `max_tokens` 800, storia limitata alle
  ultime 12 battute.

## File toccati
- `supabase/functions/help-chat/index.ts` — **nuova** edge function.
- `src/components/HelpPanel.tsx` — tab + chat UI (invoca `help-chat`).

## ⚠️ AZIONE MANUALE RICHIESTA — deploy edge function sui 3 tenant
Il frontend va da solo via Netlify dopo il merge. La **edge function** invece va
deployata a mano su tutti e 3 i tenant (regola parità tenant):

```bash
supabase functions deploy help-chat --project-ref xfvfxsvqpnpvibgeqpqp   # NZ
supabase functions deploy help-chat --project-ref wdgoebzvosspjqttitra   # Made
supabase functions deploy help-chat --project-ref jxlwvzjreukscnswkbjx   # Zago
```

Prerequisito su ogni tenant: la RPC `get_anthropic_api_key` deve restituire una
chiave valida dal Vault (già presente perché usata da `ticket-resolve-now`).
Nessuna migration DB necessaria.

---

# Chat tracciate e archiviate (migrazione 155, settembre 2026)

## Il problema
La chat viveva **solo nello stato React**: cambio pagina, chiusura del pannello o
ricarica del browser = domande e risposte perse per sempre. Nessuno storico,
nessun modo di risalire a cosa era stato chiesto e a cosa aveva risposto l'AI.

## Come funziona ora
- **La chat di una sezione resta APERTA finché è l'operatrice a chiuderla.**
  Non c'è nessuna chiusura automatica: cambio pagina, logout, ricarica e giorni
  di distanza non la toccano. Tornando in quella sezione si riprende la stessa
  conversazione, con tutto lo storico già caricato.
- **"Chiudi chat"** (barra di stato in cima alla chat, con conferma inline) è
  l'unico modo per archiviarla. Da quel momento la conversazione è congelata:
  resta leggibile ma non accetta più battute, e la domanda successiva in quella
  sezione apre automaticamente una chat nuova.
- **Terza tab "Le chat"**: elenco di tutte le conversazioni dell'azienda —
  aperte in cima, poi le archiviate — con filtri (Tutte / Aperte / Archiviate),
  ricerca su titolo, sezione e persona, e lettura integrale di domande e
  risposte. Dalle chat aperte proprie si può riprendere la conversazione
  (stessa sezione), saltare alla sezione giusta, o chiuderla da lì.

## Modello dati
| Tabella | Contenuto |
|---|---|
| `help_chat_sessions` | una riga per conversazione: `page_path`, `page_title`, `title` (prima domanda), `status` `'aperta'`/`'chiusa'`, `message_count`, `last_message_at`, `closed_at`/`closed_by` |
| `help_chat_messages` | le battute in ordine (`role` `'user'`/`'assistant'`, `content`) |

- **Una sola chat aperta per (azienda, utente, sezione)** — indice unico parziale
  `help_chat_sessions_one_open_per_page ... WHERE status='aperta'`. Se due schede
  del browser provano ad aprirla insieme scatta un 23505 e il frontend riprende
  quella già esistente (`createSession` in `src/lib/helpChat.ts`).
- Trigger `trg_help_chat_touch_session`: aggiorna contatore, ultima attività e
  valorizza `title` con la prima domanda troncata a 120 caratteri.

## Visibilità e RLS (scelta di Patrizio, 02/09/2026)
- **Lettura: tutta l'azienda.** L'archivio è una base di conoscenza condivisa.
- **Scrittura: solo l'autore, solo nella propria chat ancora aperta.** Verificato
  sul DB vivo: un altro utente che prova a scrivere prende `42501`, e dopo la
  chiusura nemmeno l'autrice può aggiungere battute.
- **Chiusura**: l'autore o il `super_advisor`.
- **Nessuna policy DELETE**: le chat non si cancellano (NO DATA LOSS).
- Il ruolo `viewer` (sola lettura sui dati) **può** comunque fare le proprie
  domande: qui non si scrivono dati contabili.

## File toccati (fase 2)
- `supabase/migrations/20260902_155_help_chat_sessions.sql` (+ `_ROLLBACK`)
- `src/lib/helpChat.ts` — **nuovo**, accesso dati (sessioni, messaggi, chiusura)
- `src/components/HelpPanel.tsx` — chat persistente + tab archivio
- `src/types/database.ts` — tipi delle 2 nuove tabelle
- `src/data/pageGuides.ts` — FAQ sulla chat che resta aperta e sull'archivio

**Edge function `help-chat` NON toccata**: la persistenza è tutta lato frontend
(RLS con `auth.uid()`), quindi non serve alcun redeploy sui 3 tenant.

## Possibile evoluzione (fase 3, non inclusa)
Far rispondere l'AI anche sui dati reali del tenant ("quanto devo a X?"): richiede
accesso DB con RLS e va valutato a parte per rischi/costi.

## Guide passo passo (schermate + PDF) — 21/10/2026

Nel pannello «?», scheda **Guida**, la sezione **«Guide passo passo»** mostra procedure illustrate:
passi numerati, schermate con i riquadri rossi e un pulsante **«Scarica PDF»** da stampare o mandare
a chi deve imparare. I passi vanno anche nel contesto dell'assistente (`buildPageContext` in
`src/components/HelpPanel.tsx`), così la chat risponde con gli stessi passaggi.

- **Definizione**: `src/data/guideTutorials.ts` (titolo, intro, schermate e passi). Una pagina la
  richiama con `"tutorials": ["<id>"]` nella sua voce di `src/data/pageGuides.ts`.
- **File**: `public/guide/<id>/` (PNG + `guida.pdf`), pubblicati da Netlify sui 3 site: nessun
  database, nessun deploy manuale.
- **Rigenerare le schermate** (quando la pagina cambia):
  1. `VITE_SUPABASE_URL=https://mock.supabase.co VITE_SUPABASE_ANON_KEY=x npx vite --port 5173`
  2. `node tools/guide-tutorials/capture.mjs <id>` (in sandbox cloud:
     `PLAYWRIGHT_MODULE=/opt/node-tools/node_modules/playwright/index.mjs CHROMIUM_PATH=/opt/pw-browsers/chromium-1194/chrome-linux/chrome`).
  Lo script apre il gestionale vero con un backend Supabase **finto** e **dati inventati**
  («Azienda Esempio», clienti «Rossi», «Bianchi»…). Mai dati reali: il repo è pubblico e le guide
  le vedono tutti e 3 i tenant. Una guida nuova = una voce in `guideTutorials.ts` + uno scenario in
  `SCENARIOS` dello script (pagine da aprire, riquadri da disegnare, dati finti).
- **Controllo**: `src/data/guideTutorials.test.ts` verifica che ogni guida richiamata esista, che
  i file ci siano e che i riquadri siano numerati 1..N.
- Prima guida: `fatture-moda-xml` (Fatturazione → Converti Excel → XML), nata dalla mail di Sabrina
  del 21/10/2026 che chiedeva a Lilian di convertire due fatture di Moda.
- Seconda guida: `chiusura-cassa-negozio` (01/12/2026), la chiusura di cassa vista dall'account di
  negozio (`operatore_cassa`, un solo negozio) sul telefono, dall'apertura del giorno alla conferma,
  più l'accesso e la password dimenticata. Lo scenario usa tre opzioni dello script: `phone: true`
  (schermo da telefono, PDF con schermata a sinistra e passi a destra), `db: true` (backend finto
  con filtri PostgREST, scritture che restano in memoria, RPC, Edge Function e Storage dello
  scenario) e `now` (data fissa nel browser, così «oggi» e il calendario non cambiano). Le foto
  caricate nella pagina finta sono tre foto vere mandate da Patrizio, con i dati sensibili già
  sfocati (`esempio_chiusura.jpg`, `esempio_spesa.jpg`, `esempio_versamento.jpg` nella cartella
  della guida): lo script non le tocca. `esempio_chiusura.jpg` è anche l'esempio che la pagina
  Chiusura cassa apre con «Guarda un esempio»; se la si cambia, vanno riviste le zone dei riquadri 5
  e 6 nello scenario (`rect`, in frazioni della foto). In sandbox il browser è in
  `/opt/pw-browsers/chromium-1243/chrome-linux64/chrome` (la cartella cambia con la versione).
