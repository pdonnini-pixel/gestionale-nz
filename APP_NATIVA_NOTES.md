# app New Zago per Android e iOS (05/11/2026)

Decisione di Patrizio del 05/11/2026: un'app vera negli store, con il marchio New Zago, per avere le notifiche push anche ad app chiusa (ritardo in entrata, uscita non timbrata). Si pubblica con gli account sviluppatore di **EPPI Srl** che esistono già per l'app Gooler.

## com'è fatta
- **Capacitor 7** (`capacitor.config.ts`): impacchetta lo stesso codice React del gestionale e si apre su `/app` (`src/main.tsx`). Un solo codice per sito e app.
- **appId**: `it.eppi.newzago`, nome «New Zago».
- **Azienda**: New Zago. Dentro l'app l'indirizzo è «localhost» e `src/lib/tenants.ts` lo tratta come NZ. Si compila con `VITE_SUPABASE_URL_NEWZAGO` e `VITE_SUPABASE_ANON_KEY_NEWZAGO` (chiave pubblica, non segreta).
- **Notifiche**: `@capacitor-firebase/messaging` (`src/lib/pushNativo.ts`), che dà il codice Firebase sia su Android sia su iPhone. Il modulo standard di Capacitor su iPhone darebbe il codice Apple, che il server non usa. Il telefono si registra con `app_registra_push_token`; il server manda con la Edge Function `timbrature-notifiche` (migration 367).
- Progetti nativi in `android/` e `ios/` (generati con `npx cap add`). I file web copiati dentro sono esclusi da git e si rigenerano con `npx cap sync`.
- Nel browser l'app resta quella di prima (`/app`): le notifiche esistono solo nell'app degli store.

## cosa serve da Patrizio (account EPPI)
1. **Firebase** (console.firebase.google.com, con l'account Google di EPPI): un progetto «New Zago presenze».
   - App **Android** con nome pacchetto `it.eppi.newzago` → scaricare `google-services.json` e metterlo in `android/app/`.
   - App **iOS** con bundle ID `it.eppi.newzago` → scaricare `GoogleService-Info.plist` e aggiungerlo in Xcode alla cartella `App/App` (spuntando il target App).
   - Impostazioni progetto → Cloud Messaging → caricare la **chiave APNs** (.p8) creata nell'account Apple di EPPI (Certificates, IDs & Profiles → Keys → Apple Push Notifications service).
   - Impostazioni progetto → Account di servizio → «Genera nuova chiave privata»: è un file JSON segreto. **Non va in chat né in git**: si incolla nel Vault di Supabase NZ (dashboard del progetto `xfvfxsvqpnpvibgeqpqp` → Project Settings → Vault → New secret) con nome `fcm_service_account`. Zago non ha l'app: lì non serve.
2. **Apple** (account EPPI): in Xcode, target App → Signing & Capabilities → team EPPI, poi aggiungere **Push Notifications** e **Background Modes → Remote notifications** (la seconda è già nell'Info.plist). In App Store Connect: nuova app «New Zago», bundle `it.eppi.newzago`. Per un'app dei soli dipendenti si può chiedere la **distribuzione non in elenco** (unlisted): non compare nelle ricerche, si installa dal link. Da verificare le condizioni attuali al momento della richiesta.
3. **Google Play** (account EPPI): nuova app «New Zago», prima nel canale di test interno, poi in produzione.
4. **Per la revisione di Apple e Google**: un dipendente di prova attivato (codice da Presenze → App del dipendente), da indicare come account demo.
5. **Marchio**: Apple può chiedere che un'app con il marchio di un cliente sia pubblicata dal cliente stesso. Di solito basta una lettera di New Zago che autorizza EPPI. Da verificare in revisione.

## come si costruisce (sul Mac di Patrizio, lo stesso di Gooler)
File locali, mai su GitHub (il repository è pubblico, sono in `.gitignore`):
- `android/app/google-services.json` e `ios/App/App/GoogleService-Info.plist`, scaricati da Firebase (progetto `new-zago-presenze`);
- `.env.app.local` con `VITE_SUPABASE_URL_NEWZAGO=https://xfvfxsvqpnpvibgeqpqp.supabase.co` e `VITE_SUPABASE_ANON_KEY_NEWZAGO=` la chiave pubblica (anon) di NZ, copiata da Supabase → Project Settings → API Keys.

Poi, dalla cartella del repository: `bash tools/app/prepara-app.sh` (controlla programmi e file, `npm ci`, build in modalità `app`, `npx cap sync`).
- Android: Android Studio → apri `android/` → Build → Generate Signed App Bundle (chiave di caricamento EPPI per New Zago) → carica l'.aab in Play Console.
- iOS: Xcode → apri `ios/App/App.xcworkspace` → target App → team EPPI (BZ3NL6C9MT) → Product → Archive → Distribute App → App Store Connect.
- Ogni nuova versione: alzare `versionCode`/`versionName` in `android/app/build.gradle` e la versione in Xcode.

Fatti il 06/11/2026: progetto Firebase `new-zago-presenze` con app Android e iOS; chiave APNs «Notifiche New Zago» (HXRZQD2BPL, team BZ3NL6C9MT, sviluppo e produzione) caricata in Firebase; App ID `it.eppi.newzago` con Push Notifications; `fcm_service_account` nel Vault NZ (una copia caricata per errore nel Vault Zago, non usata); app «New Zago» creata in Play Console.

## stato al 05/11/2026
- Codice, progetti nativi, migration 367 e Edge Function: pronti (NZ e Zago).
- Mancano: progetto Firebase e i suoi file, chiave APNs, chiave di servizio nel Vault, schede negli store, prima build. Finché manca la chiave di servizio, gli avvisi si registrano come «non riuscito» e l'ufficio (se acceso) li vede comunque nel gestionale.

## marchio (05/11/2026)
Logo creato per l'app su richiesta di Patrizio, nello stile dei negozi (scritta sottile e geometrica, bianco e nero, accento magenta `#ff0066`). È un disegno originale: il marchio Vicolo non è di New Zago e non va usato.
- Scritta: `public/brand/newzago-logo.svg`, nel codice `src/components/app/LogoNewZago.tsx` (solo sul sito NZ e nell'app degli store; Zago e Made vedono il loro nome in testo).
- Icona: `public/brand/newzago-icona.svg` (NZ bianco su nero, riga magenta). Le PNG di Android (`android/app/src/main/res/mipmap-*`, sfondo adattivo nero) e di iPhone (`AppIcon-512@2x.png`, senza trasparenza) e le schermate d'avvio sono generate da questi due file.

## stato al 09/11/2026
- **iPhone**: build 1.0 (2) su TestFlight, si apre (iOS 27 richiede il ciclo di vita a scene: `SceneDelegate.swift`, PR #779). Xcode 27.2 vuole iOS minimo 15 (PR #778). Prossima build: 3 (sfondo bianco dietro la barra di stato, PR #781).
- **Android**: versione 3 (1.0) pubblicata nel **test interno** di Google Play (elenco tester «New Zago Tester»). Google Play chiede minSdk 24 e target 36 (PR #781, #782). Chiave di caricamento `newzago-upload.jks` in iCloud → «New Zago App», password nell'archivio EPPI.
- Sul Mac: il Terminale aveva «Usa Opzione come tasto Meta» acceso (la @ non usciva: sudo e portachiavi rifiutavano la password); risolto togliendolo. Il portachiavi «login» è stato sbloccato per codesign con `security set-key-partition-list`.
- **Da fare**: Dipendente Demo per la prova e per la revisione degli store (migration 368 e NZ_ONLY 369 pronte nella storia del branch, non applicate); schede degli store (descrizioni, screenshot, privacy); informativa privacy per i dipendenti (Lilian); accendere gli avvisi per Roma Soratte.

## versione 1.1 (10/11/2026)
- **Android** `versionCode 5`, `versionName 1.1`; **iPhone** build 4, versione 1.1 (prima: Android 4, iPhone 3).
- Dentro: riquadro giallo «Non risulta la tua entrata di oggi» con «Sono entrato alle» (migration 382), caso «Entrata segnata» nella scheda Oggi, «Sto male» al posto di «Sto male (malattia)» e testo del permesso salvo certificato (386), straordinario «conta tutto» (386), tolleranza unica di 10 minuti nelle ore (386).
- Il server è già aggiornato: le versioni vecchie dell'app funzionano, cambiano solo le parole e il riquadro giallo, che manca.
- Se App Store Connect o Play Console rifiutano il numero perché già usato da una build fatta sul Mac e non registrata qui, alzarlo di uno e scriverlo qui.

## versione 1.2 (10/11/2026)
- **Android** `versionCode 6`, `versionName 1.2`; **iPhone** build 5, versione 1.2.
- Dentro: schermata «Questo telefono non è più attivo» quando l'app è stata attivata su un altro telefono (migration 387); la rete si controlla chiamando il server, non con `navigator.onLine` (sul Mac diceva «Senza rete» con la rete).

## versione 1.3 (10/11/2026)
- **Android** `versionCode 7`, `versionName 1.3`; **iPhone** build 6, versione 1.3.
- Dentro: alla registrazione delle notifiche l'app manda l'impronta del suo segreto (`p_impronta`, migration 388). Il server accende le notifiche solo sul telefono attivo, anche quando lo stesso telefono si riattiva con un codice nuovo e l'app si riapre dopo più di 15 minuti (con la 1.2 in quel caso restavano spente).

## codice per i revisori degli store (migration 396, 11/11/2026)
- `employee_app_access.codice_revisione` e `codice_revisione_scade`: vale solo per un dipendente `is_demo`, non si consuma, non cambia il segreto e non spegne le notifiche, così più telefoni dei revisori restano attivi insieme. Lo cercano `app-dipendente-attiva` (Edge Function, NZ e Zago, versione 3) e `app_dipendente_consuma_codice`.
- Scritto l'11/11/2026 sul demo di NZ, scade il 10/01/2027. Il valore non sta nel repository. Per rigenerarlo: `UPDATE employee_app_access SET codice_revisione = timbrature_nuovo_codice(), codice_revisione_scade = now() + interval '60 days' WHERE employee_id = <id del demo> ` (solo se `employees.is_demo`).
- Attenzione: un codice normale generato per il demo dal gestionale cambia il segreto e spegne il QR sui telefoni dei revisori. Durante la revisione non generarne.
- Prova dell'11/11: due attivazioni di seguito con lo stesso codice danno lo stesso segreto; un codice inventato non attiva niente.

## versione 1.4 (12/11/2026)
- **Android** `versionCode 8`, `versionName 1.4`; **iPhone** build 7, versione 1.4.
- Dentro: «Privacy e assistenza» nell'app (pagina `/assistenza/`, da lì l'informativa `/privacy/`); su Android i dati dell'app esclusi da backup e trasferimento (`data_extraction_rules.xml`); PIN cifrato nella coda del telefono del negozio (pagina web, non serve la build).
- Preparare con `bash tools/app/prepara-app.sh` (modalità app), mai con `npm run build`.

## versione 1.5 (18/11/2026)
- **Android** `versionCode 9`, `versionName 1.5`; **iPhone** build 8, versione 1.5 (prima: Android 8, iPhone 7, versione 1.4 del 12/11/2026, commit aa8b71c).
- Dentro, rispetto alla 1.4 (`git diff aa8b71c -- src/components/app src/pages/AppDipendente.tsx`):
  - scheda **«Divise»** in basso (`AppDivise.tsx`, PR #858, migration 422): i capi della dipendente con data, codice, prezzo outlet, sconto e quanto paga, il totale, i capi annullati barrati. Solo lettura, legge `app_dipendente_divise`; la scheda compare solo se la funzione risponde;
  - **ferie come eccezione** (`AppFerie.tsx`, PR #834, migration 407): se il negozio non ammette ferie o permessi in quel giorno ma ha scritto chi approva le eccezioni, l'app mostra il motivo e il pulsante «Chiedi come eccezione»; nelle richieste compare l'etichetta «chiesta come eccezione»;
  - «referente» al posto di «responsabile» nei testi degli avvisi e dell'entrata segnata (`AppEventi.tsx`, `AppDipendente.tsx`, PR #854); il nome nelle istruzioni per riaccendere le notifiche viene dal marchio dell'azienda (PR #851).
- Verifica del 18/11/2026 su NZ: tutte le funzioni chiamate dalla 1.4 esistono ancora con gli stessi parametri (quelli nuovi hanno un default), quindi chi resta sulla 1.4 continua a lavorare; con la 1.4 manca solo la scheda Divise e la richiesta in un giorno chiuso dà l'errore senza il pulsante dell'eccezione.
- Preparare con `bash tools/app/prepara-app.sh` (modalità app), mai con `npm run build`.

## versione 1.6 (23/12/2026)
- **Android** `versionCode 10`, `versionName 1.6`; **iPhone** build 9, versione 1.6 (prima: Android 9, iPhone 8, versione 1.5 del 18/11/2026, commit 4399515d).
- Verifica del 23/12/2026: su App Store («New Zago Presenze», uscita il 27/11/2026) e Google Play c'è la 1.5. Le funzioni del database che la 1.5 chiama esistono tutte su NZ con gli stessi parametri, quindi la 1.5 continua a lavorare.
- Dentro, rispetto alla 1.5 (`git diff 4399515d -- src/components/app src/pages/AppDipendente.tsx src/main.tsx`):
  - **«Novità sul tuo orario»** (PR #916, migration 466): turno pubblicato arrivato, cambiato o tolto; riquadro rosa in «Oggi» («Il tuo orario è cambiato»), pallino sulla scheda Turni, riquadro con «Ho visto» e «Ultimi cambi già visti». Con la 1.5 arriva solo la notifica (parte dal server, Edge Function `turni-notifiche`), il riquadro no;
  - «Ritirare questa richiesta?» nella scheda Ferie è una conferma dentro l'app invece della finestra del telefono (PR #928, #930);
  - il tasto «indietro» protetto quando ci sono modifiche non salvate (`guardiaIndietro.ts`, serve al gestionale, nell'app non cambia niente).
- Preparare dal Mac con `bash tools/app/prepara-app.sh` (modalità app), mai con `npm run build`; poi Android Studio (Generate Signed App Bundle) e Xcode (Product → Archive → Distribute App), come per la 1.5.

## stato degli store al 18/11/2026
- **iPhone**: in App Store Connect l'app si chiama «New Zago Presenze». La 1.4 (7) aveva passato la revisione di Apple ed era «in attesa di rilascio da parte dello sviluppatore» (rilascio manuale), mai pubblicata. Decisione di Patrizio del 18/11: niente 1.4 sull'App Store. Il 18/11 Patrizio ha annullato il suo rilascio, ha trasformato la stessa scheda in versione 1.5 con la build 8 e l'ha inviata in revisione con «Rilascia automaticamente questa versione»: approvata la revisione, esce da sola sull'App Store. La 1.5 (8) è stata caricata il 18/11; al primo invio Xcode ha chiesto di rifare l'accesso dell'account Apple in Xcode (Manage Accounts).
- **Android**: la 1.5 (`versionCode 9`) è andata prima nel test interno, poi il 18/11 Patrizio l'ha promossa in **produzione** (solo Italia, implementazione completa) ed è in revisione da Google. La pubblicazione gestita è spenta: approvata la revisione, l'app esce da sola. In produzione su Google Play non c'è l'app «non in elenco»: chiunque la trova cercandola, ma senza codice di attivazione non entra.
- Durante la revisione di Apple non si generano codici normali per il dipendente demo (vedi «codice per i revisori degli store»).

## informativa privacy (12/11/2026)
- Pubblicata in `public/privacy/index.html` → https://gestionale-nz.netlify.app/privacy/ (versione 1.2: testo di Lilian, approvato per la pubblicazione, con i dati tecnici verificati). È l'URL privacy per App Store Connect e Play Console.

