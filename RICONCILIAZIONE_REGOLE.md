# Regole di Riconciliazione — Ciclo Passivo (Gestionale NZ)

> Documento unico delle regole con cui il sistema abbina i **movimenti bancari in uscita**
> alle **fatture fornitore**. Per ogni regola: **cosa dice**, **dove è applicata** (funzione /
> migration / file), e **se è automatica** (sempre) o **manuale** (richiede conferma / non ancora
> coperta). Aggiornato al 2026-10-02. ⚠️ Ogni regola vale su **NZ + Made + Zago**.
>
> **Dal 02/10/2026 sopra tutte le regole c'è la R27: il documento della banca comanda.**
> Dove una regola più vecchia dice «la chiusura a mano non si tocca», vale finché un documento
> bancario non la smentisce. Quando qualcosa non torna, si chiede a Sabrina in chat (R28).

## Legenda stato
- ✅ **AUTO SEMPRE** — applicata dal motore a ogni movimento (trigger all'inserimento + cron notturno 05:45).
- 🟡 **PROPONE** — il sistema la propone, la conferma è manuale (un click), non chiude al buio.
- 🔧 **MANUALE** — si fa solo dal pannello Riconciliazione / a mano.
- ⛔ **GAP** — regola giusta ma **non ancora coperta ovunque** (indicato dove manca).

---

## Come gira il motore (ordine dei tentativi)
A ogni movimento in uscita non riconciliato, in quest'ordine:
1. **Granitico di gruppo a NOME** — `try_match_group_bank_transaction` (migr. 102/111/113)
2. **Granitico di gruppo a NUMERI** — `try_match_group_numbers_bank_transaction` (migr. 120, SDD cumulativi)
3. **A punteggio** — `try_match_bank_transaction` (migr. 100/113)
4. **Biettivo per data** — `rerun_bijective_reconciliation` (migr. 104/113)
5. **A importo (flussi anonimi)** — `try_match_amount_bank_transaction` (migr. 110/112)
6. **Chiusura non-fornitore** — `close_non_supplier_movements` (migr. 108/112)
7. **Chiusura utenze** — `close_utility_movements` (migr. 118/119/120, solo fornitori `is_utility`)

Innesco (3 vie, tutte attive):
- **trigger** `trg_auto_reconcile_bank_transaction` a ogni INSERT su `bank_transactions`
  (stati `posted` E `booked` — A-Cube arriva `booked`, migr. 103; include il matcher a numeri, migr. 121);
- **dopo ogni import A-Cube**: la edge function `acube-ob-tx-sync` lancia `run_daily_reconciliation`
  a fine import se ci sono movimenti nuovi (così non si aspetta la notte);
- **cron** giornaliero `run_daily_reconciliation` alle 05:45 (migr. 105, aggiornato 112/118).

Tutto reversibile con `undo_reconcile_movement`.

---

## Le regole

### R1 — Chiusura a mano ammessa, ma ogni movimento verifica SEMPRE aperte E chiuse
Si può chiudere una fattura a mano, ma quando arriva un movimento il sistema deve verificarlo
sempre anche contro le fatture **chiuse a mano** (e pagate) senza movimento agganciato: il
bonifico che le ha pagate resta orfano e va collegato.
- **Dove:** tutti i matcher includono `status='pagato' AND closed_manually` nel pool candidati (migr. 100/102/104).
- **Stato:** ✅ AUTO SEMPRE. Aggancio a fattura chiusa a mano = **solo collegamento**, nessuna doppia scrittura.
- **Eccezione (R27, 02/10/2026):** se l'aggancio viene da un **documento della banca** che nomina
  quella fattura o quel fornitore, il documento vince sulla chiusura a mano e la corregge, con traccia.
  Il «solo collegamento» resta quando l'aggancio è una deduzione del motore.

### R2 — Una fattura senza aggancio bancario è SEMPRE abbinabile
Qualsiasi fattura con `bank_transaction_id` nullo è abbinabile, a prescindere dallo stato. Se è
già pagata (chiusa a mano **o** segnata pagata all'import/go-live) → **solo aggancio**.
- **Dove:** RPC di aggancio `reconcile_movement` / `reconcile_movement_group` (migr. 114) **E** i tre matcher automatici — granitico, a punteggio, biettivo (migr. **116**); pool frontend `closedManualPayables` allargato a tutte le `pagato` senza aggancio (TesoreriaManuale).
- **Stato:** ✅ AUTO SEMPRE (dopo migr. 116) + 🟡 (ricerca manuale le mostra). Le fatture già pagate con movimento restano intoccabili (`stale`), salvo un documento della banca che dica altro (R27).
- **Nota costi ricorrenti:** se c'è **una sola fattura** per **N addebiti mensili** dello stesso importo (es. canone San Mauro 3.714,57 ×5 mesi), solo **un** movimento si aggancia a quella fattura (quello che la cita in causale); gli altri mesi restano da riconciliare finché non esiste la fattura del mese.

### R3 — Scorporo delle COMMISSIONI: si confronta il NETTO
I flussi CBI aziendali arrivano col **lordo** (netto + commissione). Si legge dalla causale
`IMPORTO BONIFICI` (netto) e `IMPORTO COMMISSIONI` e si confronta il **netto**. Cercare l'importo
esatto al centesimo è sbagliato: c'è quasi sempre una commissione.
- **Dove:** backend `try_match_amount_bank_transaction` (migr. 112, richiede `IMPORTO BONIFICI`); frontend `movementNet()` (TesoreriaManuale). Tolleranza dei matcher (0,02 / 1-2%) assorbe comunque la commissione.
- **Stato:** ✅ (backend) + 🟡 (detector frontend).

### R4 — Match a importo: AUTO solo se UNICO ed ESATTO, altrimenti PROPONE
Sui bonifici anonimi (causale senza nome né numero) si aggancia in automatico **solo** se esiste
un'**unica** fattura col netto **esatto** (≤ 0,02). Altrimenti si **propone**, non si chiude al buio.
Vietato il match per sola percentuale (aveva causato falsi positivi).
- **Dove:** `try_match_amount_bank_transaction` (migr. 112).
- **Stato:** ✅ AUTO (singolo unico) / 🟡 PROPONE (più candidati).

### R5 — Conferma fornitore STRETTA (stop collisioni)
Il fornitore in causale è confermato **solo** dalla **P.IVA** oppure da una parola **≥4 lettere non
generica**. Parole generiche escluse: PROPCO, GROUP, GRUPPO, HOLDING, SRL, SPA, SAS, SOCIETA,
SERVIZI, ITALIA… Evita di scambiare "Palmanova **Propco**" con "Valdichiana **Propco**".
- **Dove:** `supplier_confirmed_in_text()` (migr. 113), usata da granitico, a punteggio e biettivo.
- **Stato:** ✅ AUTO SEMPRE. I fornitori a nome tutto generico / sigla (Gruppo FB, S.I.A.E.) si abbinano per P.IVA o per numero+importo, o a mano.

### R6 — 1 BONIFICO = 1 FORNITORE (mai un mix)
Un bonifico è sempre verso **un solo** fornitore. Mai combinare fatture di fornitori diversi per
far quadrare un importo. Se la causale è anonima, si cerca l'**unico** fornitore le cui fatture
(una o combinazione) sommano al netto; se ne combacia più d'uno → niente proposta.
Il fornitore si riconosce dalla **P.IVA**, mai dal nome: due aziende diverse possono
condividere una parola (AMAZON PAYMENTS **EUROPE** e CNH INDUSTRIAL CAPITAL **EUROPE**), e lo
stesso fornitore può avere due nomi in anagrafica (ZUCCHETTI SPA e ZUCCHETTI SPA AD AZIONISTA
UNICO, stessa P.IVA). Vale anche quando la causale nomina il beneficiario: il nome serve a
restringere il campo, la P.IVA a decidere.
- **Dove:** `supplierKeyOf` + `toVerifyGroups` (frontend) e il controllo `mixed_suppliers` dentro
  `reconcile_movement_group` (migr. 193): la difesa sta su tutti e due i lati.
- **Stato:** 🟡 PROPONE (combinazioni ≥2, un unico fornitore). Il caso a fattura singola → R4 (auto).
- **Caso reale 09/09/2026:** proposto un bonifico ad AMAZON PAYMENTS EUROPE (415,85) con dentro la
  fattura LNB71972 di CNH INDUSTRIAL CAPITAL EUROPE. Bastava «EUROPE» in comune. La combinazione
  giusta esisteva ed era esatta: 52,72 + 262,24 + 20,89 + 80,00 = 415,85.

### R7 — Pagamenti CUMULATIVI (1 movimento = N fatture)
Un bonifico che salda più fatture **dello stesso fornitore**:
- **Granitico a NOME** (auto): fornitore **e** numeri fattura citati in causale **e** somma esatta → migr. 102.
  Include i **numeri corti** (2-3 cifre, es. "SALDO FATTURA 11-12") se la causale ha contesto fattura → migr. 111.
- **Granitico a NUMERI** (auto, migr. 120): per gli **SDD cumulativi** dove la causale NON scrive il nome
  (il campo `supplier_name` della fattura porta il testo grezzo dell'SDD, il legame è via `supplier_id`).
  Le fatture i cui **numeri (≥6 cifre, token isolato)** sono citati in causale si raggruppano per fornitore;
  aggancia solo se **un unico fornitore** somma esatto al movimento (R6). Il numero lungo identifica il
  fornitore da solo: non serve il nome. **Caso reale HERA COMM:** addebito 1.601,60 = 8 fatture
  (412607309402…309409). Sono le 51 fatture HERA che il matcher a nome non vedeva.
- **Anonimo** (propone): nessun nome/numero → un unico fornitore la cui combinazione somma al netto → R6.
Aggancio **atomico** (tutto-o-niente): se la somma non torna, non abbina nulla.

**La somma torna al CENTESIMO, non «quasi».** Le commissioni MPS non stanno dentro il bonifico:
la banca le addebita con una riga separata («Commissioni su bonifico tramite co…», 0,70 / 0,75 €;
1,75 € sui flussi CBI, dove però la causale le dichiara e si scorporano con R3). Verificato sui
movimenti in cui la causale nomina la fattura: lo scarto è **0,00** ogni volta. Quindi uno scarto di
pochi centesimi non è un arrotondamento né una spesa bancaria, è un **gruppo sbagliato**. Tolleranza
0,05 € da migr. 193 (prima: 2% dell'importo lato server, 0,3% lato frontend).

**Causale senza beneficiario:** il fornitore verrebbe dedotto dal solo importo, quindi il movimento
deve almeno avere la **forma di un pagamento** (`hasPaymentStructure`: «IMPORTO BONIFICI», «NUM. TOT.
PAGAMENTI», «A FAVORE», «BONIFICO»). **Caso reale 09/09/2026:** l'addebito «DISPOSIZIONE — FONDO DI
GARANZIA MCC» di 260,00 € (commissione MCC su un finanziamento, non un pagamento a fornitore) si era
portato dietro sei fatturine DX SRL che facevano 260,00 tondi.

**Ambiguità:** se più combinazioni diverse fanno la stessa cifra non si propone niente, a meno che i
numeri di fattura citati in causale («SALDO FATTURA 60828-65166», «SSF-IT662TPABEY-IT65OHAABE», che
la banca può **troncare**: confronto per prefisso, e per la sola parte numerica quando la fattura ha
un prefisso di serie, «FPR 238/26» ↔ «SALDO FATTURA 238-240») indichino una sola combinazione. La ricerca è
esaustiva sulle fatture di quel fornitore: il vecchio taglio «solo le 12 più grandi» nascondeva le
combinazioni con fatture piccole, ed è così che al bonifico Amazon del 14/07 sfuggiva la risposta esatta.
- **Dove:** `try_match_group_bank_transaction` (a nome), `try_match_group_numbers_bank_transaction` (a numeri, migr. 120), `reconcile_movement_group` (esecuzione, migr. 101/114/115).
- **Stato:** ✅ AUTO (granitico, a nome e a numeri) / 🟡 PROPONE (anonimo).

### R8 — AL NETTO di NOTA DI CREDITO
Se una distinta contiene una **nota di credito**, il bonifico paga il **netto** = somma fatture −
note di credito. Il motore sottrae le NC `pending` collegate a ciascuna fattura prima di confrontare,
e in esecuzione **consuma** quelle NC (link → `applied`).
- **Esempio:** distinta Torino 1323 (20.740) + 1120 (6.636,80) + 1222 (5.807,20) − NC 1380 (4.771,73) = **28.412,27**.
- **Dove:** `reconcile_movement_group` — NC **collegate** (migr. 115) **e** NC **vaganti** passate nel gruppo (migr. 117); detector frontend che carica le NC e le sottrae dalla base (TesoreriaManuale); `reconcile_movement` singola via `apply_credit_note_links`.
- **Stato:** ✅ AUTO (propone) — il detector propone le distinte al netto della NC, sia collegata (Torino) sia vagante (Valdichiana: 27.159,16 + 9.382,26 − 457,50 = 36.083,92). Un click e chiude.

### R9 — Movimenti NON-fornitore: chiusi, MA non i bonifici veri
F24/imposte, stipendi/emolumenti, carte/POS/prelievi, giroconti, commissioni-spese bancarie,
CBILL/PagoPA vengono **chiusi** (tolti da "da riconciliare") come non-fornitore. **MA** un bonifico
reale (causale con `IMPORTO BONIFICI` / DISPOSIZIONE / A FAVORE) **non** va chiuso solo perché contiene
la parola "commissioni".
- **Dove:** `close_non_supplier_movements` (migr. 108, corretta in 112 con l'esclusione `IMPORTO BONIFICI`); frontend `isRealTransfer()` + `NON_SUPPLIER_RE` (TesoreriaManuale, PR #367).
- **Stato:** ✅ AUTO SEMPRE.

### R10 — Numeri fattura: token isolato, e attenzione ai formati diversi
Il numero fattura si cerca come **token isolato** in causale. Attenzione: lo stesso documento può
avere numeri in **formati diversi** tra canali (SDI `B0202600536` vs SDD `20260000536`): non combaciano,
quindi **non ci si affida solo al numero** — servono anche fornitore e importo.
- **Dove:** regex token in granitico (102/111) e a punteggio (100).
- **Stato:** ✅ (con i limiti sopra). I numeri "attaccati" all'ID bonifico (es. `…B020260053ID.BON`) non sono leggibili → si ricade su importo/fornitore.

### R11 — Reversibilità e nessuna doppia scrittura
Ogni aggancio è annullabile (`undo_reconcile_movement`, riapre anche le NC). Le fatture chiuse a
mano si **agganciano** al movimento senza riscrivere l'importo (restano pagate). Prima nota = solo
movimenti bancari reali: la chiusura a mano non crea movimenti.
- **Stato:** ✅ SEMPRE.
- **Dal 02/10/2026 (R27):** «non riscrivere l'importo» vale contro le deduzioni del motore, non
  contro un documento della banca. Le correzioni che vengono da un documento si fanno, salvando
  prima lo stato precedente. Per togliere un aggancio fatto dal motore su una scadenza chiusa a
  mano resta valida la procedura di `MOTORE_RICONCILIAZIONE_NOTE.md` (caso SPM 31).

### R12 — Parità tenant
Ogni migration e regola va applicata su **NZ + Made + Zago** (3 project distinti), identici.
- **Stato:** ✅ obbligatoria (REGOLA #0).

### R13 — UTENZE (addebiti permanenti RID/SDD): chiusura senza fattura
Le utenze con addebito permanente (HERA, Enel, Enegan, Acea…) di norma **non** si registrano come
fattura passiva: la bolletta viene addebitata in automatico. Il fornitore va marcato **`is_utility`**
(spunta in Fornitori). I suoi addebiti in uscita che **non** hanno una fattura agganciata né una
proposta pendente si **chiudono da soli** come "utenza" (`is_reconciled=true`, categoria `utenze`),
senza restare per sempre tra i "da riconciliare". **Precedenza alla fattura:** se una bolletta È
caricata come fattura, i matcher la agganciano PRIMA (la funzione utenze salta i movimenti con
`reconciliation_log` applied/to_confirm). Il beneficiario è confermato con la stessa regola stretta di R5
(`supplier_confirmed_in_text`: P.IVA o parola distintiva ≥4 char).
- **Dove:** `close_utility_movements` (migr. 118), agganciata come ultimo passo di
  `run_daily_reconciliation`; flag `suppliers.is_utility` + toggle in `src/pages/Fornitori.tsx`.
- **Match a CONFINE DI PAROLA (migr. 119):** poiché la chiusura utenze non ha il vincolo
  di importo/numero, il nome si confronta come **token isolato** (`supplier_confirmed_in_text_strict`,
  regex `\y…\y`), non come sottostringa. Senza questo, "HERA **COMM**" matchava "**COMM**ISSIONI"
  e chiudeva quasi tutti i movimenti (caso reale: 720/1096). Le sigle `comm`/`comp`/`cons` sono
  in stoplist.
- **⚠️ Solo utenze SENZA fattura.** Un fornitore con fatture nel gestionale NON va marcato `is_utility`
  (le sue fatture si agganciano via R7). Caso reale: **HERA COMM ha 51 fatture** (collegate per `supplier_id`,
  non per nome) pagate con SDD cumulativi → NON è una utenza-senza-fattura, va riconciliata con R7 a numeri.
  Salvaguardia (migr. 120): `close_utility_movements` **non chiude** un movimento che cita in causale numeri
  di fattura reali (≥6 cifre) non ancora agganciati — la fattura ha sempre la precedenza.
- **Stato:** ✅ AUTO SEMPRE (sui fornitori marcati `is_utility`, e solo dove non c'è fattura). Reversibile (`is_reconciled=false`).

---

## Cosa è AUTOMATICO oggi vs cosa NO (sintesi onesta)

| Regola | Auto sempre | Propone | Gap / manuale |
|---|:--:|:--:|---|
| R1 chiuse a mano sempre verificate | ✅ | | |
| R2 fattura senza aggancio abbinabile | ✅ | | |
| R3 scorporo commissioni | ✅ | | |
| R4 importo unico esatto | ✅ | 🟡 (più candidati) | |
| R5 conferma fornitore stretta | ✅ | | |
| R6 1 bonifico = 1 fornitore | | 🟡 | |
| R7 cumulativi granitici | ✅ | 🟡 (anonimi) | |
| R8 netto di nota di credito | | 🟡 (propone, NC collegate e vaganti) | |
| R9 non-fornitore (no bonifici veri) | ✅ | | |
| R10 numeri fattura | ✅ | | limite formati diversi / numeri attaccati |
| R13 utenze senza fattura | ✅ (fornitori `is_utility`) | | serve marcare il fornitore |

### Gap — stato aggiornato (2026-07-25)
1. **R8 detector frontend** — ✅ **CHIUSO** (migr. 117 + TesoreriaManuale): il detector carica le NC,
   sottrae quelle **collegate** dalla base e include quelle **vaganti** (payable a importo negativo)
   come voci del gruppo. Le distinte con nota di credito vengono ora **proposte da sole**.
2. **Cross-link su importi duplicati** — 🟡 **MITIGATO** (migr. 117): il biettivo non aggancia più un
   movimento a una fattura emessa **dopo** (guardia "non si paga prima di esistere", 15 gg). Resta
   un margine di ambiguità quando lo stesso fornitore ha più fatture identiche nello stesso periodo:
   il sistema aggancia alla data più vicina (di norma corretto), altrimenti si corregge a mano.
3. **Distinte non persistite** — ℹ️ **NON necessario per la riconciliazione:** con R8 chiuso, le distinte
   con NC si riconciliano già dalle fatture + NC. Salvare le distinte in `payment_batches` resta solo
   un miglioramento di comodità (aggancio diretto movimento↔distinta), non un buco di riconciliazione.

---

## Riferimenti (migration)
`100` include chiuse a mano · `101` gruppo · `102` granitico · `103` booked · `104` biettivo ·
`105` cron · `108` chiusura non-fornitore · `110` importo anonimo · `111` numeri corti ·
`112` correttiva (importo stretto + fix chiusura) · `113` conferma fornitore stretta ·
`114` fattura senza aggancio abbinabile nelle RPC · `115` netto di nota di credito ·
`116` fattura senza aggancio abbinabile anche nei matcher automatici (R2 completa) ·
`117` note di credito vaganti nel gruppo + guardia anti "pagato prima" (biettivo) ·
`118` utenze (addebiti permanenti RID/SDD): flag `is_utility` + `close_utility_movements` ·
`119` utenze: match a confine di parola (`supplier_confirmed_in_text_strict`) — fix over-match "COMM" ·
`120` SDD cumulativi agganciati per NUMERI di fattura in causale (`try_match_group_numbers_bank_transaction`,
caso HERA COMM) + salvaguardia utenze (fattura ha la precedenza) ·
`121` trigger INSERT include il matcher a numeri.
Edge: `acube-ob-tx-sync` lancia `run_daily_reconciliation` a fine import (riconciliazione subito, non solo alle 05:45).
Frontend: `src/pages/TesoreriaManuale.tsx` (detector, ricerca manuale, `movementNet`, `isRealTransfer`);
`src/pages/Fornitori.tsx` (toggle "È un'utenza").

### R14 — Un movimento NON può pagare una fattura emessa DOPO di lui
La data del movimento non può precedere la `invoice_date` della scadenza: nemmeno di un giorno.
Il limite verso il futuro resta largo (i pagamenti in ritardo sono la norma), quello verso il
passato è secco. Pagare prima della **scadenza** resta ovviamente ammesso: la guardia guarda la
data fattura, mai la `due_date`.
- **Caso reale (04/09/2026):** EPPI S.R.L. fattura 32 del 03/08/2026, scad. 30/09, 3.050 €,
  risultava pagata da un movimento MPS del **03/06/2026**. Il cron del 04/08 aveva ripreso quel
  bonifico rimasto orfano, letto `IMPORTO BONIFICI: 3.050,00` dalla causale CBI anonima e trovato
  una sola fattura aperta con quell'importo: la 32, emessa il giorno prima. EPPI fattura 3.050 €
  ogni mese, quindi l'importo da solo non distingue niente. La finestra della migration 164
  ammetteva fino a **120 giorni di anticipo** sulla data fattura, e 61 ci stavano dentro.
  Bonifica dei 33 agganci già prodotti: `NZ_ONLY_20260904_180` (solo NZ).
- **Dove:** `try_match_amount_bank_transaction`, `try_match_bank_transaction`,
  `rerun_bijective_reconciliation` (migr. **179**). La regola era già nella 117, ma solo sul
  biettivo e con 15 giorni di tolleranza: ora è uniforme e senza tolleranza.
- **Non si applica** ai granitici a nome (102/111) e a numeri (120): lì la causale cita il numero
  della fattura, che è prova diretta che la fattura esisteva già.
- Quando `invoice_date` è NULL la guardia non scatta (non sappiamo quando è nata la fattura).
- **Stato:** ✅ AUTO SEMPRE.

---

### R15 — CONTANTI e CARTE: chiusura provvisoria alla scadenza
Contanti, carta di credito e carta di debito non lasciano in banca un movimento riconducibile alla
singola fattura: i contanti non passano dal conto, la carta di credito produce **un unico addebito
mensile cumulativo**, la carta di debito un pagamento POS che nomina l'esercente e non il fornitore
fatturato. Senza una regola quelle scadenze restano aperte per sempre anche a pagamento avvenuto
(al 09/09/2026 su NZ: 30 scadenze per 1.678 €).
- **Regola:** si chiudono in via **provvisoria** (`is_provisional_paid`), come le RiBa
  (R13/migr. 146). Etichetta «Pagato (provvisorio)», reversibile con `reopen_payable`.
- **Quando, e con che data** (migr. 197): le due cose coincidono, perché la data della chiusura è
  quella in cui il denaro esce davvero.
  - **CARTE** → alla **data di addebito**, il 20 del mese successivo alla spesa (R16). Fino ad
    allora la scadenza è comunque fuori dalla lista dei pagamenti: è `is_auto_debit`, quindi lo
    Scadenzario la toglie dalle Aperte e la mostra nel riquadro «In attesa carta».
  - **CONTANTI** → **subito**, con `payment_date` = data della **fattura**: in contanti si paga
    alla consegna, quindi la scadenza calcolata dal piano del fornitore (es. 30 gg fine mese) è una
    data che non corrisponde a nulla. Aspettarla lasciava la riga fra le Aperte per settimane,
    confondendo chi prepara i bonifici e gonfiando il totale da saldare con soldi già usciti.
- **Dove:** `fn_cash_card_provisional_close` (migr. 194), richiamata ogni notte da
  `run_daily_reconciliation` e, per lo storico, da `rpc_cash_card_provisional_close_backlog`.
- **Il movimento può arrivare dopo**, e da **due** sorgenti: A-Cube *oppure* un **estratto conto
  caricato a mano** (per le carte spesso è l'unica). Quando arriva, l'aggancio rende definitiva la
  chiusura: il trigger `update_payable_status` azzera `is_provisional_paid` da solo. Per questo il
  ramo anonimo di `try_match_amount_bank_transaction` accetta anche le provvisorie (migr. 195),
  con finestra -30 / +60 giorni dalla data di pagamento: più larga in avanti perché l'addebito
  della carta arriva anche un mese e mezzo dopo la spesa.
- **Stato:** ✅ AUTO alla scadenza (provvisorio) / ✅ AUTO l'aggancio quando il movimento compare.

---

### R16 — Spese a CARTA riconosciute anche senza modalità in fattura
Il riconoscimento «questa spesa si paga con carta» (`fn_payable_auto_debit`, migr. 134/135) ha tre
criteri: **MP08** nella fattura, **categoria** marcata a carta, **fornitore** configurato a carta.
Dal 10/09/2026 funzionano tutti e tre davvero.
- **Il difetto (migr. 196):** `v_is_mp08 boolean := (NEW.payment_method_code = 'MP08')`. Con
  `payment_method_code` NULL — cioè quando la fattura non porta il blocco DatiPagamento, il caso
  della maggioranza: **745 scadenze su NZ** — quel confronto vale **NULL**, non false. Da lì ogni
  `IF NOT v_is_mp08` e `IF NOT v_should` è NULL e quindi falso: i criteri (2) e (3) non venivano
  **mai** valutati. Funzionava solo l'MP08 esplicito.
- **Il sintomo:** spese da bar, ristoranti e distributori (categoria «Viaggi e trasferte»,
  «mezzi e carburante») mostrate come «Bonifico ordinario» con scadenza a 30 giorni fine mese.
  Caso reale: LA COMPAGNIA DEL PROSCIUTTO, fatture 282/19 e 405/19.
- **Il fix:** `COALESCE(NEW.payment_method_code = 'MP08', false)`. Una riga.
- **Lezione:** in plpgsql un confronto con NULL non è falso, è NULL, e `IF NOT NULL` non entra.
  Ogni flag booleano che nasce da un confronto su colonna nullable va avvolto in COALESCE,
  altrimenti la logica successiva si spegne senza errori e senza log.
- **La scadenza giusta di una spesa a carta** non è «a vista» né il piano del fornitore: è il
  **20 del mese successivo** alla fattura, quando la carta addebita il conto. Da lì in poi vale
  R15 (chiusura provvisoria alla scadenza).

---

### R17 — Il CODICE della fattura vince sul default del fornitore (per ora solo MP01)
Il codice SDI della modalità di pagamento (`payables.payment_method_code`) veniva letto e salvato
ma **non tradotto** nel metodo della scadenza, che restava quello del piano fornitore.
- **Caso reale 10/09/2026:** HOTEL INN 1972/26, 77,00 €, fattura con «Contanti» nei dati di
  pagamento e `payment_method_code = 'MP01'`, ma metodo `bonifico_ordinario`: restava fra le Aperte
  come se ci fosse un bonifico da disporre, e la regola dei contanti (R15) non la vedeva.
- **Regola (migr. 198):** `MP01 → contanti`, e vince su categoria e anagrafica, perché è il
  documento a dire com'è stata pagata quella fornitura. Le date non si toccano: ci pensa R15.
- **Gli altri codici NON si traducono in automatico**, di proposito: `MP12` non dice la variante
  RiBa (30/60/90/120), che dipende dal piano del fornitore, e `MP19`/`MP16` hanno più varianti SDD.
- **Da guardare a mano** (fotografia NZ al 10/09/2026): **10 scadenze aperte con MP12 trattate come
  bonifico**, 18.530,12 €. Sette hanno il fornitore configurato a RiBa (REALCART riba_90, faliero
  grafica riba_60, TANESINI riba_60) e tre no (MARF ×2, PROFASHION). Il rischio non è cosmetico:
  se una RiBa finisce in una distinta bonifici si paga due volte, perché la banca incassa comunque
  la ricevuta.

---

### R18 — Il pagamento si legge DENTRO la fattura, non solo nella colonna
Estensione di R17 dopo tre casi ancora aperti trovati da Patrizio il 10/09/2026.
- **Linea Ufficio di MASI, FT 001902 (126,05 €):** l'XML dichiara `MP01` ma
  `payables.payment_method_code` era VUOTA. La regola R17 guardava solo la colonna, quindi non
  vedeva niente. **Lezione: la colonna è una copia, la fattura è la fonte.**
- **MAGLIONE, D988 (24,47 €):** nessuna modalità dichiarata, ma la causale dice «Fattura in
  riferimento scontrino n. 21 del 23/06/2026». Una fattura emessa a fronte di uno **scontrino** è
  già stata pagata alla cassa: niente da disporre.
- **Only The Food, XR-141 (15,90 €):** `MP08` nell'XML, mai letto.
- **La causa comune:** il trigger cercava la modalità solo col pattern dell'XML puro
  (`<ModalitaPagamento>MP08</ModalitaPagamento>`), mentre le fatture del bridge A-Cube sono salvate
  in **JSON** (`"modalita_pagamento": "MP08"`). Quel ramo non trovava mai nulla.
- **Regola (migr. 199):** si legge la modalità in **tutti e due i formati**, si riconosce lo
  scontrino / la ricevuta fiscale **nella causale**, e il codice trovato viene riportato in
  `payment_method_code`.
- **Perimetro stretto sullo scontrino:** cercare quelle parole in tutto l'XML dà falsi positivi
  grossolani (le fatture REALCART scrivono «Corrispettivo non comprensivo del contributo
  ambientale Conai» nelle righe). Solo la causale.
- **Trappola tecnica (199b):** in Postgres il conteggio di ripetizione di un regex POSIX arriva a
  **255**. Un `{0,400}` passa il `CREATE FUNCTION` e fallisce a runtime al primo INSERT/UPDATE,
  rendendo la tabella di fatto di sola scrittura bloccata. Tenere i contatori sotto 255.
- **Il ripasso va fatto su TUTTE le righe aperte**, non sul sottoinsieme che si sospetta: la
  prima volta avevo ritoccato solo le 4 righe col codice vuoto e mi erano sfuggite 11 fatture
  Amazon con categoria a carta e codice MP05.

### R19 — Gli affitti degli outlet sono ad addebito diretto, non a bonifico
Segnalato da Patrizio il 10/09/2026 guardando la Simulazione fabbisogno, che classificava i canoni
fra le uscite rinviabili.

- **Il fatto:** i canoni dei punti vendita escono con SDD. I movimenti bancari 2026 non lasciano
  spazio: «ADDEBITO SDD N. 653993053 A FAVORE SAN MAURO SPA CODICE MANDATO SDDSMA250000004».
  C'è il numero di mandato, quindi è addebito diretto autorizzato.
- **Il dato era sbagliato in anagrafica** per cinque locatori su nove: Valdichiana Propco (6
  addebiti per 113.923,90), Frankie Retail Holdco (4 per 64.640,40), Palmanova Propco (9 per
  33.984,57), SAN MAURO (11 per 33.728,13), CONSORZIO SHOPINN (10 per 12.465,46). Solo BMG
  BARBERINO e DWS GRUNDBESITZ erano già a `rid`.
- **Perché conta:** `suppliers.payment_method` alimenta lo Scadenzario, le distinte, la
  riconciliazione e la Simulazione fabbisogno. Con «bonifico» quei canoni risultano da disporre a
  mano e rinviabili, mentre partono dal conto da soli: la simulazione sottostima l'obbligatorio e
  una distinta bonifici potrebbe farli uscire due volte.
- **Eccezione confermata:** FUTURA IMMOBILIARE resta a bonifico, sette movimenti su sette sono
  bonifici da internet banking. TORINO FASHION VILLAGE è stato allineato a `rid` su indicazione di
  Patrizio (mandato attivo, un solo movimento in banca che non fa testo).
- **Fix:** migration `NZ_ONLY_20260910_202`, anagrafica più scadenze ancora aperte; le righe già
  pagate conservano il metodo con cui sono state saldate. Backup in `_bkp_locatori_sdd_20260910`.
- **Lezione generale:** il metodo di pagamento in anagrafica è una dichiarazione, i movimenti
  bancari sono un fatto. Quando i due divergono vince la banca, e prima di costruire una regola
  sopra `payment_method` conviene contare quanti addebiti diretti e quanti bonifici ci sono
  davvero per quel fornitore.

### R20 — La categoria si legge anche DENTRO la fattura, e da lì scende il pagamento
Chiesto da Patrizio il 10/09/2026: «visto che si legge gasolio e l'importo è chiaramente basso non
si può creare una regola che crea la categoria e quindi gestisce anche il concetto del pagamento?».

- **Il fatto:** una fattura BELLUCO di gasolio, 116,96 €, restava «Non categorizzata» e quindi
  bonifico aperto in scadenzario. Il campo per le parole chiave (`cost_categories.matching_keywords`)
  esisteva da sempre, ma non lo leggeva nessuno: `fn_auto_categorize_payable` guardava solo la
  categoria predefinita del fornitore. Sui dati veri quella strada non copre il caso: delle 69
  scadenze aperte senza categoria, **zero** si risolvevano dallo storico, perché appartengono a 37
  fornitori occasionali mai categorizzati prima. L'unica informazione disponibile è cosa c'è
  scritto nella fattura.
- **Regola (migr. 200):** quando fornitore e anagrafica non dicono niente, la categoria si cerca
  nelle **descrizioni di riga** della fattura, nei due formati (JSON del bridge A-Cube e XML puro).
  Solo le righe: cercare le parole in tutto il documento pescherebbe nomi, indirizzi e causali.
  Da lì la catena prosegue da sola, perché `fn_payable_auto_debit` gira nella stessa transazione:
  categoria a carta (`auto_debit_card`) → metodo carta, scadenza al 20 del mese successivo, e la
  scadenza non resta fra i bonifici da disporre.
- **Criterio: vince chi RICORRE di più, non la parola più lunga.** La prima versione sceglieva per
  lunghezza e sbagliava 5 fatture su 25: REALCART e faliero finivano in «Spedizioni» per una riga
  di porto, AXET e UnipolTech in «Locazione» per la parola «canone», Publiacqua in «Interessi
  passivi». A parità di occorrenze decide la parola più specifica; se resta un pareggio non si
  sceglie e la fattura resta da categorizzare a mano.
- **Prudenza sulle fatture articolate:** una parola sola dentro un documento lungo (più di 120
  caratteri di righe) non decide. È quasi sempre una voce accessoria (spese di spedizione,
  interessi, bolli) e non il tema della fornitura.
- **Parole scritte come RADICI:** `puliz` prende pulizia, pulizie e pulizio; `manutenzion`,
  `riparazion`, `cancelleri`, `carburant`, `pedagg`, `ristorant`. Fuori i termini generici come
  «canone» e «spedizione», che pescavano righe accessorie.
- **Esito sul vivo (NZ, 10/09/2026):** 9 scadenze aperte categorizzate, tutte verificate a mano —
  memo e IP SERVICES (gasolio), UnipolTech (pedaggi), AXET e LA FAVORITA (pulizie), TEDi ×2
  (cancelleria), MARCO (manutenzione), Hills (soggiorno).
- **Recupero dello storico:** `rpc_categorize_from_lines_backlog(p_only_open)`, riservata a
  contabile e super_advisor.

### R21 — Un addebito diretto DICHIARATO non diventa «carta» per via della categoria
Emerso subito dopo la R20, sulla stessa fattura UnipolTech.

- **Il fatto:** il telepedaggio UnipolTech (91,85 €) è finito in «mezzi e carburante», categoria
  marcata `auto_debit_card`. Il trigger l'ha portata a carta di credito e ne ha spostato la
  scadenza dall'11/09 al 20/10. Ma quella fattura dichiara **MP19**, cioè RID: l'addebito arriva
  sul conto alla sua data, non sull'estratto carta del mese dopo.
- **Regola (migr. 201):** la strada «categoria» e la strada «anagrafica fornitore» non scavalcano
  più un canale automatico già dichiarato — `MP17`, `MP19`, `MP20`, oppure una colonna
  `payment_method` già su `rid`, `sdd_core`, `sdd_b2b` o una RiBa.
- **Cosa NON cambia:** `MP08` porta a carta come prima; le fatture **senza** codice restano il
  terreno della categoria (è il caso BELLUCO); i fornitori come Amazon, che dichiarano MP05 e
  vanno a carta per anagrafica, restano a carta.
- **Lezione:** fra le tre fonti l'ordine di forza è **codice dichiarato in fattura → anagrafica
  fornitore → categoria di costo**. La categoria è l'indizio più debole: serve dove le altre due
  tacciono, non per correggerle.

### R22 — Metà dei movimenti «da abbinare» non ha nessuna fattura dietro
Segnalato da Patrizio il 10/09/2026 incollando l'elenco dei movimenti non riconciliati:
«perché non le abbina queste?». La risposta, per due terzi di quell'elenco, è che non c'era
niente da abbinare.

- **La fotografia (NZ, 10/09/2026, 316 uscite non riconciliate dal 1° gennaio):**

  | Natura | Movimenti | Totale |
  |---|---|---|
  | Mutui e finanziamenti | 9 | 70.733 |
  | Spese e canoni bancari, fideiussioni | 24 | 6.085 |
  | Prelievi, giroconti, passaggi contanti, assegni | 10 | 162.768 |
  | Commissioni POS Nexi, tax free Global Blue, estratto carte | 81 | 7.670 |
  | Commissioni d'incasso SEPA | 61 | 182 |
  | **Non abbinabili per natura** | **185** | **247.438** |
  | Distinte bonifici CBI | 59 | 363.807 |
  | Bonifici singoli | 45 | 170.735 |
  | Addebiti diretti a locatori e utenze | 11 | 113.293 |
  | MAV e bollettini | 15 | 1.426 |
  | Effetti RiBa | 1 | 6.758 |
  | **Da lavorare davvero** | **131** | **656.019** |

- **Perché il filtro che c'era non scattava:** guardava `bank_transactions.category` con le sigle
  A-Cube in inglese (`fees`, `loans`, `wages`, `taxes`, `financials`, `income`). Sui dati veri le
  categorie sono in italiano o assenti: `utenze` 142, `spese_banca` 320, `(nessuna)` 477, contro
  `fees` 17 e `loans` 1. E il secondo filtro, sul testo, era ancorato all'inizio della causale
  (`^Comm\.`), mentre le causali di questa banca cominciano tutte con «Causale: …».
- **Regola:** il riconoscimento va fatto sulla CAUSALE, che la banca scrive sempre, non sulla
  categoria, che è un'etichetta inaffidabile. Pattern in `BANK_OWN_MOVEMENT_RE`
  (`src/lib/reconcileMatch.ts`), coperti da test con le causali vere.
- **La categoria non si può usare nemmeno al contrario:** `spese_banca` contiene le DISPOSIZIONI
  con flusso CBI, che sono i bonifici ai fornitori. Escluderla in blocco avrebbe nascosto
  363.807 € di pagamenti veri.
- **Pattern volutamente stretti**, per non mangiarsi pagamenti veri: «CANONE» da solo NO (un
  canone di locazione è un pagamento a un fornitore), solo `CANONE RAPPORTO` / `CANONE SET DI
  BASE` / `CANONE HOME BANKING`. Gli ASSEGNI restano dentro: un assegno paga spesso una fattura.
  Lo «Storno scritture» resta dentro, va guardato caso per caso.
- **Attenzione alle proposte registrate nel log:** 73 movimenti avevano già una riga
  `reconciliation_log` di tipo `auto_fuzzy` con `applied_amount` nullo. Non sono abbinamenti
  fatti, sono accostamenti per solo importo, e sono quasi tutti sbagliati: una rata di mutuo da
  1.177,41 proposta contro una fattura GRUPPO FB da 1.207,80; un SDD Global Blue da 259,90
  contro una WOLF GROUP da 9.970,88. Una riga nel log NON vuol dire movimento riconciliato:
  guardare sempre `applied_amount` e `is_reconciled`.
- **Esito:** l'elenco da lavorare passa da 250 a 140 movimenti, da 899.318 € a 679.060 €.

### R23 — «Senza aggancio bancario è abbinabile» vale anche nel motore, non solo nella UI
Chiesto da Patrizio il 10/09/2026: «sì verifica le CBI».

- **Il fatto:** delle 59 distinte CBI non riconciliate su NZ, **20 avevano UNA sola fattura di
  importo netto esattamente uguale**, e nessuna di quelle fatture aveva un movimento collegato.
  Coppie evidenti — L UNDICESIMO 25,00 bonificata il giorno dopo l'emissione, C.E.B. PLAST
  1.773,95, CT INDUSTRIE 5.577,84, 999 SRL 5.732,17, LAURIA IMPIANTI 1.952,00 — mai proposte.
- **Perché:** la R2 («qualsiasi fattura senza aggancio bancario è abbinabile») era applicata dalla
  UI ma non da `try_match_amount_bank_transaction`, che fra le fatture già pagate accettava solo
  quelle marcate `closed_manually` o `is_provisional_paid`. Le fatture risultate pagate all'import
  o chiuse da altri flussi non hanno nessuno dei due flag: per il motore non esistevano.
- **Regola (migr. 203):** una fattura in stato `pagato` e **senza** `bank_transaction_id` è
  candidata comunque sia stata chiusa. Restano tutte le tutele: importo netto esatto (±0,02),
  candidato UNICO (altrimenti proposta, non aggancio), movimento mai precedente alla fattura,
  finestra da −30 a +180 giorni sulla scadenza.
- **Tutela nuova:** fuori le fatture pagate in CONTANTI o con CARTA. Quei pagamenti non lasciano
  un bonifico in banca, quindi un movimento che ne ripete l'importo è una coincidenza.
- **`payment_date` NON si usa come filtro.** Sui dati veri è quasi sempre la data di scadenza,
  non quella del bonifico: metterla avrebbe tagliato 24 coppie buone su 35.
- **Su una fattura già pagata l'aggancio è solo un collegamento:** importi, stato e data di
  pagamento non si toccano. Verificato sulle 20: `status` resta `pagato`, `payment_date` e
  `amount_paid` invariati, cambia solo `bank_transaction_id`. La chiusura piena resta ai casi in
  cui la fattura è ancora aperta. **Vale per l'aggancio del motore.** Se a dire data e importo è un
  documento della banca, quelli del documento sovrascrivono (R27).
- **Esito sul vivo:** 20 movimenti agganciati per 27.034 €, le uscite non riconciliate passano da
  316 a 296. Backup in `_bkp_match_cbi_20260910` (35 righe candidate con lo stato precedente).

#### Cosa resta delle 59 distinte CBI, e perché

| Esito | Distinte | Totale |
|---|---|---|
| Agganciate in automatico (fattura unica di pari netto) | 20 | 27.035 |
| Proposte da confermare (più candidati di pari importo) | 6 | — |
| Senza candidato singolo: serve la combinazione di più fatture | 33 | 336.773 |

Fra quelle senza candidato, **7 hanno un importo tondo a migliaia** (10.000, 40.000: 94.000 € in
tutto). Sono **acconti**, non pagamenti di una fattura: nessun importo esatto li chiuderà mai,
vanno abbinati a mano come pagamento parziale. Le altre 26 hanno i centesimi, quindi o sono
gruppi di più fatture (li lavora il motore dei pagamenti raggruppati) o la fattura corrispondente
non è ancora a sistema.

### R24 — Anche l'addebito diretto è un pagamento automatico
Segnalato da Patrizio il 10/09/2026 aprendo la fattura Lignano Banda Larga n. 1915: «perché vedo
questo SEPA?!». Aveva già chiesto la stessa cosa in mattinata («e anche gli sdd?»): contanti e
carte erano stati sistemati, gli addebiti diretti no. Errore mio, non una dimenticanza accettabile.

- **Il fatto:** la fattura dichiara SEPA Direct Debit B2B con scadenza 15/09. Quei 244,00 €
  partono dal conto da soli, per mandato firmato. Eppure la scadenza stava fra le Aperte come un
  bonifico da disporre. Su NZ erano 5 scadenze per 1.545,67 €, nessuna marcata come automatica.
- **Regola (migr. 205):** un addebito diretto si marca `is_auto_debit`, come la carta, e quindi
  esce dalla lista dei bonifici da disporre e dal totale da pagare. **La scadenza NON si tocca:**
  un SDD esce alla sua data, non il 20 del mese successivo come la carta. Alla scadenza si chiude
  in via provvisoria (`fn_cash_card_provisional_close`), con la stessa reversibilità di carte e
  RiBa: quando il movimento arriva davvero, l'aggancio rende la chiusura definitiva.
- **La lista dei codici SDI, verificata.** La migration 201 diceva «MP17, MP19, MP20 (RIBA)»:
  sbagliato. MP20 è SEPA Direct Debit CORE, la RiBa è MP12, e mancavano MP09, MP10, MP11 e MP21 —
  proprio il codice della fattura Lignano. Elenco corretto degli addebiti diretti:

  | Codice | Cosa è |
  |---|---|
  | MP09 | RID |
  | MP10 | RID utenze |
  | MP11 | RID veloce |
  | MP16 | domiciliazione bancaria |
  | MP17 | domiciliazione postale |
  | MP19 | SEPA Direct Debit |
  | MP20 | SEPA Direct Debit CORE |
  | MP21 | SEPA Direct Debit B2B |

  **MP12 (RiBa) resta fuori:** ha il suo meccanismo dalla migration 146. MP13 è il MAV, che è un
  pagamento da disporre.
- **Il codice si legge anche dentro la fattura** (R18), nei due formati, non solo nella colonna:
  su NZ ci sono 114 fatture con MP19, 40 con MP16, 3 con MP21 e 2 con MP20 la cui colonna dice
  ancora «bonifico ordinario». Quando il documento dichiara un addebito diretto e la colonna è
  rimasta sul bonifico d'ufficio, la colonna viene allineata (rid, sdd_core o sdd_b2b).
- **Cosa NON viene chiuso d'ufficio:** un addebito diretto la cui data è già passata ma il cui
  movimento non è ancora arrivato resta fra gli «Addebiti automatici», non fra i bonifici. È il
  caso di TORINO FASHION VILLAGE, 983,24 € scaduti il 31/08: in banca non c'è nessun addebito di
  quell'importo, quindi si aspetta.
- **In UI** il chip indaco non si chiama più «In attesa carta» ma «Addebiti automatici», perché
  ora tiene insieme carte e SDD/RID.

#### Nota operativa — due sessioni sulla stessa funzione
Il 10/09/2026 due sessioni parallele hanno modificato `fn_payable_auto_debit` a pochi minuti di
distanza: la 207 («il codice MP dichiarato batte la categoria anche quando è un bonifico», caso
Amazon) e la 209 (addebiti diretti automatici, caso Lignano). Essendo entrambe un
`CREATE OR REPLACE` sull'intera funzione, **l'ultima applicata ha cancellato il lavoro della
prima**: dopo la 209 il ramo `v_altro` non c'era più e le fatture Amazon, che dichiarano MP05 ma
appartengono a una categoria marcata «si paga con carta», sarebbero tornate a carta al primo
aggiornamento. I dati non si erano ancora rotti (le 11 righe erano ancora a bonifico), ma
sarebbe successo alla prima modifica.

La 210 rimette insieme le due logiche. **Lezione:** prima di un `CREATE OR REPLACE` su una
funzione condivisa, rileggere dal DB la versione corrente invece di partire da quella che si
ricorda, e dopo l'applicazione ricontrollare che i rami degli altri ci siano ancora
(`pg_get_functiondef` con una grep sulle parole chiave dell'altro intervento).

### R25 — Su una fattura con acconto il bonifico coincide col RESIDUO, non col totale
Trovato l'11/09/2026 rispondendo a Patrizio: «volevo sapere se c'era qualcosa da chiudere
dalle distinte o dalla riconciliazione».

- **Il fatto:** WOLF GROUP fattura 218, totale 79.683,24, acconto di 39.683,24 pagato ad agosto,
  residuo **40.000,00 esatti**. Il 03/09 la distinta dispone proprio 40.000,00; il 04/09 esce un
  flusso CBI con netto **40.000,00**. Nessuno li aveva messi insieme: 40.001,75 € fermi in
  riconciliazione, e la fattura che risultava ancora scoperta per 40.000.
- **Due motivi, entrambi nel motore:**
  1. il confronto usava `p.gross_amount`, il TOTALE. Su una fattura pagata in due tranche il
     totale non coincide mai col bonifico del saldo: coincide il **residuo**.
  2. la fattura era esclusa da `bank_transaction_id IS NULL`, perché quel campo era già occupato
     dal movimento dell'acconto. Una fattura ha **un solo campo** per il movimento ma può avere
     **più pagamenti**: per le parziali quel vincolo non si applica.
- **Regola (migr. 211):** si confronta `amount_remaining`; le fatture in stato `parziale` sono
  candidate anche se già agganciate; il pagamento si **somma** ad `amount_paid` invece di
  sovrascriverlo, così l'acconto precedente non sparisce.
- **Perimetro misurato prima di applicare:** sui dati NZ la modifica produce **zero** nuovi
  agganci automatici (l'unico caso aperto era WOLF, chiuso a mano prima della migration) e zero
  proposte in più. Serve per il futuro: acconto più saldo è pratica normale coi fornitori grossi.
- **Nota sulla lettura del log:** delle 305 proposte `to_confirm` presenti quel giorno, 220 erano
  su movimenti già chiusi e 25 su fatture già agganciate, cioè **245 righe obsolete**; delle 60
  vive, 59 avevano un importo diverso dalla fattura e l'unica con importo esatto era sbagliata
  (un bonifico che nomina SE.PR.IN proposto contro una fattura CORPO VIGILI GIURATI: coincideva
  solo l'importo). Il log delle proposte va letto sapendo che non si ripulisce da solo.

### R26 — Il pannello delle proposte non si ripulisce da solo, e il «no» va rispettato
Trovato l'11/09/2026 ripulendo il pannello su richiesta di Patrizio.

- **Il fatto:** 305 proposte da confermare, di cui vive solo 45. Le altre 260 erano morte:
  220 su movimenti già riconciliati, 25 su fatture già agganciate a un altro movimento,
  15 copie doppie della stessa identica proposta. Quattro coppie (movimento, fattura)
  avevano **21-22 copie ciascuna**: 87 righe per quattro abbinamenti.
- **La causa:** `try_match_bank_transaction` faceva sempre `INSERT`, senza guardare se per
  quella coppia una proposta esistesse già. Girando più volte sugli stessi movimenti non
  riconciliati, le righe si accumulavano.
- **Il caso peggiore:** 23 proposte riguardavano coppie **già rifiutate**. Una persona dice
  no e il sistema glielo ripropone. È il difetto che fa più danno, perché insegna a non
  fidarsi del pannello.
- **Regola (migr. 213):** tre guardie prima di proporre.
  1. Movimento della banca (`fn_bank_own_movement`, gemella SQL di `BANK_OWN_MOVEMENT_RE`
     nel frontend): nessuna proposta. Il filtro esisteva **solo** nel frontend, quindi il
     motore continuava a generare proposte su rate di mutuo, fideiussioni e SDD Nexi: 20
     delle 52 proposte vive erano di questo tipo.
  2. Coppia già rifiutata: non si propone e non si applica, mai più.
  3. Coppia già proposta: niente copie.
- **Le due liste vanno tenute allineate.** `fn_bank_own_movement` in SQL e
  `BANK_OWN_MOVEMENT_RE` in `src/lib/reconcileMatch.ts` dicono la stessa cosa in due posti:
  se cambia una, cambiare l'altra. Il commento sulla funzione SQL lo ricorda.
- **Esito:** da 305 proposte a 32, tutte vive. Nessuna riga cancellata: le 273 archiviate
  sono passate a `rejected` con la motivazione scritta in `notes`, quindi si possono
  rileggere e riaprire. Backup in `_bkp_reconlog_proposte_20260911`.
- **Come leggere il pannello, d'ora in poi:** se una proposta compare, è viva. Prima non era
  vero, e il numero in cima non voleva dire niente.

---

### R27: Il documento della banca comanda su tutto
Fissata da Patrizio il 02/10/2026: «chi comanda è l'estratto conto su tutto, perché di fatto è la
banca che ha garantito il dato». Se per errore qualcosa è stato chiuso a mano e un estratto dice
altro, l'estratto sovrascrive e la correzione si traccia.

**Non nasce dal nulla.** È la regola che le sessioni precedenti applicavano già a mano:
- R19: «il metodo in anagrafica è una dichiarazione, i movimenti bancari sono un fatto»;
- carte, 03/09 (`PAYMENT_PLAN_NOTES.md`): «l'estratto conto delle carte è il documento che chiude
  quelle scadenze, come la distinta MPS lo è per le RI.BA»;
- controllo dei saldi, 04/09: il saldo è cumulativo, se torna con l'estratto non manca niente.
  Così si sono trovati i 6 movimenti mancanti di Mugello (inseriti dall'estratto) e i 10 doppioni
  di Intesa (tolti dopo conferma di Patrizio, con backup).

**Gerarchia delle fonti, dalla più forte:**

| livello | fonte | esempi |
|---|---|---|
| 1 | documento della banca | estratto conto corrente, estratto carta e prepagata, distinta RiBa in stato «Ricevuta Banca», elenco effetti e disposizioni MPS, estratto commissioni Nexi/Amex |
| 2 | decisione di una persona | chiusura a mano, risposta di Sabrina in chat (R28) |
| 3 | deduzione del motore | aggancio per importo, data, nome (R1-R26) |

Una fonte più forte sovrascrive una più debole, mai il contrario. Fra due documenti della banca
vale il più recente per data del documento; se si contraddicono si chiede in chat (R28).

**Cosa sovrascrive il documento: tutto quello che dice, e solo quello.**
- Un estratto conto certifica che il movimento esiste, la sua data, il suo importo, la causale
  per esteso (beneficiario compreso).
- Un estratto carta certifica la spesa, la data, l'esercente e l'addebito mensile.
- Una distinta certifica fornitore (P.IVA), totale, data, conto di addebito e, quando li elenca,
  i numeri di fattura.

Il limite è quello che ha protetto SPM 31 (`MOTORE_RICONCILIAZIONE_NOTE.md`): un movimento
attaccato per **solo importo** a una fattura chiusa a mano mesi dopo era una deduzione del
motore, non un documento che parlava. Se il documento non nomina la fattura, la chiusura a mano
resta com'è.

**Come si sovrascrive.**
- Prima si salva lo stato precedente (`payable_actions` con valori vecchi e nuovi, oppure
  tabella di backup se la correzione tocca molte righe).
- Si aggiunge in coda alle note una riga datata con il nome del file e cosa ha cambiato.
- Nessuna cancellazione. Un movimento del gestionale che l'estratto non contiene si segnala in
  chat (R28) e resta dov'è: il DELETE resta sotto la regola granitica no data loss, con backup
  e conferma di Patrizio.

**Cosa fa il sistema al caricamento, per tipo di documento.**
- **Estratto conto corrente.** Quadra il saldo (iniziale più movimenti = finale). Cerca ogni riga:
  se c'è, la conferma e scrive la causale estesa; se manca, la inserisce con provenienza
  «estratto»; se importo o data sono diversi, corregge con quelli dell'estratto (decisione di
  Patrizio del 02/10/2026). Poi fa ripartire il motore con le regole R1-R26.
- **Estratto carta di credito.** Chiude le scadenze a carta per riscontro esatto, da provvisorie
  (R15) a definitive, e le aggancia all'addebito cumulativo del mese. Un riscontro che non torna
  non si forza. Il residuo dell'addebito non spiegato dalle righe si mostra (a luglio 53,29 €,
  probabilmente il canone annuo).
- **Prepagata.** Le spese chiudono le scadenze con la data della spesa e senza movimento bancario,
  perché non passano dal conto. Le ricariche sono giroconti.
- **Distinta RiBa, elenco effetti, export disposizioni MPS.** Verifica fornitore per P.IVA, totale,
  data e conto. Se il documento elenca le fatture, corregge fattura per fattura. Se porta una riga
  sola senza numeri e il totale non torna, non sceglie lui quali rate correggere: chiede in chat.
- **Estratto commissioni Nexi/Amex.** Chiude gli addebiti per natura, uno per punto vendita.

**Contanti: non cambia niente.** Le fatture pagate in contanti si chiudono subito in provvisorio
con la data della fattura (R15, R17, R18) e non hanno movimento bancario. Gli incassi in contanti
arrivano dalle chiusure di cassa dei negozi, e il versamento si abbina alla banca ogni mattina.
Per i contanti Sabrina non carica niente: l'estratto conto conferma i versamenti.

**Altre condizioni.**
- **Si può ricaricare.** Lo stesso file, o un periodo che si sovrappone a uno già caricato, non
  produce effetti doppi: una riga già vista si riconosce.
- **Sempre in archivio.** Ogni file va in archivio agganciato a conto o carta e al mese, e ogni
  movimento confermato porta il collegamento al documento da cui viene.

**Caso di riferimento: distinta SHINE del 30/09/2026.** Documento MPS «Distinta di ritiro effetti
pagati», supporto 137836501, una disposizione, SHINE SRL P.IVA 05363951210, 44.070,67 €, «SALDO FT
GIUGNO», stato Ricevuta Banca. Nel gestionale 39 righe SHINE sono agganciate all'addebito «effetti
ritirati» del 30/09 da 104.240,16 € e sommano 44.070,67 € al centesimo. L'addebito contiene 6
effetti: le 63 righe agganciate fanno 104.237,78 €, i 2,38 € di differenza sono le spese per
effetto. Esito atteso: «confermata dal documento», nessuna correzione. Se il totale non fosse
tornato, la distinta da sola non direbbe quali rate correggere (non porta numeri di fattura): serve
l'elenco Ri.Ba. MPS, che li porta, oppure una domanda in chat.

**Regole più vecchie che cambiano per effetto di questa:**
- R1, R2 e R23 («su una fattura già pagata l'aggancio è solo un collegamento»);
- il vincolo dei 30 giorni dalla data di chiusura manuale (migration 192 e 218);
- R11 («nessuna doppia scrittura»).

Tutte restano valide contro le deduzioni del motore e cedono davanti a un documento della banca.

**Come si confronta (provato il 02/10/2026 sugli estratti veri di agosto, migration 264 e 265):**
- **Sulla data valuta.** L'open banking (A-Cube) salva in `transaction_date` la data valuta, non
  la contabile. L'estratto si confronta e si corregge sulla valuta; la contabile va in
  `booking_date`. Confrontando la contabile, MPS dava 27 «correzioni» e 2 inserimenti falsi.
  Se il lettore non trova la valuta (succede col PDF), la data non si tocca: l'estratto
  sovrascrive solo ciò che certifica.
- **Movimenti intercambiabili.** Più movimenti uguali nello stesso giorno (sette commissioni da
  3,00 € il 03/09 su BCC) sono la stessa cosa: se ne prende uno, non si fanno sette domande.
- **Coda di 3 giorni.** I movimenti degli ultimi 3 giorni del periodo la banca li porta
  nell'estratto successivo: non sono «assenti dall'estratto».
- **Quadratura.** Una riga ambigua ha comunque il suo movimento nel gestionale e non sposta lo
  scarto. Lo scarto conta solo i movimenti in più nel gestionale e le righe senza movimento.
- **Causale.** Quella dell'estratto riempie `statement_description` solo se è vuota: dal PDF esce
  a pezzi e non deve sostituire una causale estesa.

**Di che conto è il file.** Gli Excel di MPS e BCC Figline non portano l'IBAN del conto, né i
saldi; quello BCC porta solo gli IBAN dei beneficiari. Il PDF Intesa porta il «Numero conto», che è
la coda dell'IBAN. In quest'ordine:
1. IBAN scritto nell'intestazione (mai quelli nelle causali: sono dei beneficiari);
2. «Numero conto» nell'intestazione, uguale alle ultime cifre dell'IBAN di un nostro conto;
3. il conto su cui il gestionale ritrova i movimenti del file (`fn_bank_doc_guess_account`):
   vale solo se è netto, almeno il 60% delle righe e il secondo conto non oltre un quinto. Su
   agosto: BCC 190/190 contro 2, MPS 150/150 contro 0, Intesa 22/22;
4. solo se tutte e tre tacciono si chiede a Sabrina.

Anche il tipo di documento si legge solo dalle righe che non sono movimenti: «Ricarica carta
prepagata» o «Nexi» dentro una causale facevano prendere l'Excel BCC per un estratto carta e
quello MPS per un estratto commissioni.

**Esito sui file veri (transazione annullata su NZ, nessun dato toccato):** MPS 614 righe, tutte
confermate; BCC Figline 190 righe, tutte confermate; Intesa PDF 22 righe, tutte confermate. Zero
correzioni, zero inserimenti, zero domande, scarto 0,00 sui due Excel. Il PDF Intesa non dà il
segno degli importi: le righe si confermano, ma un movimento mancante non si inserisce (serve
l'Excel) e la quadratura non si calcola.

- **Stato (02/10/2026):** 🟡 IN PARTE.
  - ✅ **Estratti di conto corrente**: scheda Banche → Documenti banca (`src/components/DocumentiBanca.tsx`,
    logica in `src/lib/documentiBanca.ts`), funzione `apply_bank_statement` (migration 263 e 264,
    tre tenant) e `fn_bank_doc_guess_account` (265). Conto come sopra, archivio del file con
    impronta SHA-256, conferma/correzione/inserimento con
    traccia in `document_corrections`, domanda per i movimenti che l'estratto non contiene,
    quadratura del periodo, ricaricamento senza effetti doppi, adozione della riga quando l'open
    banking porta lo stesso movimento (`trg_bank_tx_adopt_estratto`).
  - ⚠️ **Saldi iniziale e finale**: letti dal PDF Intesa (6.361,36 e 4.027,98); gli Excel MPS e
    BCC non li portano, quindi lì vale solo la quadratura sul gestionale. Mugello non ancora provato.
  - ✅ **Estratti carta** (05/10/2026, migration 266, `apply_card_statement`): Carta
    Montepaschi e CartaBCC (Numia) in PDF, prepagata Tasca in PDF o Excel. Vedi «Estratto carta»
    qui sotto.
  - ✅ **Distinte RiBa MPS** (05/10/2026, migration 267, `apply_riba_distinta`): la «Distinta di
    ritiro effetti pagati» in PDF. Vedi «Distinta RiBa» qui sotto.
  - ✅ **Sovrascrittura delle chiusure a mano** per le fatture che carta e distinta nominano.
  - ⛔ **Commissioni Nexi/Amex**: si caricano ancora in Banche → Commissioni.
  - **Nessun dato vecchio toccato** (decisione di Patrizio del 05/10/2026): le funzioni
    lavorano solo sui documenti caricati da Documenti banca. I 31 estratti carta e le 46
    distinte gia' nel sistema restano come sono; riapplicarli e' una scelta a parte.

**Estratto carta: come si applica (migration 266).**
- **Spesa → fattura** solo con importo al centesimo **e** nome del fornitore nella descrizione,
  fattura entro 45 giorni dalla spesa. Misurato su NZ: col solo importo una riga su due ha piu'
  fatture candidate. Due fatture alla pari: la riga non si abbina.
- La fattura abbinata si allinea al documento: pagata con la data della spesa, metodo carta,
  non piu' provvisoria. Su NZ quasi tutte erano gia' «pagate» ma come bonifico (Trenitalia,
  BELLA BIJOUX): l'estratto corregge metodo e data, con traccia.
- Fattura gia' agganciata a un altro movimento del conto: non si tocca, si chiede (pagata due
  volte?). Agganciata all'addebito della carta: e' lo stesso pagamento. Fattura collegata a
  piu' righe da abbinamenti vecchi: non si tocca.
- **Addebito mensile**: si cerca sul conto con la causale della carta e l'importo uguale alla
  somma degli estratti dello stesso emittente e mese (le due carte BCC si addebitano insieme),
  fino a 100 € in piu'. Uno solo, o niente. Le fatture abbinate si agganciano all'addebito.
  Il residuo si chiede in chat **solo la prima volta**: lo stesso importo in un altro mese e' un
  canone fisso (BCC 3,29 € tutti i mesi). Collaudo sui 31 estratti di NZ: 23 addebiti su 23.
- **Prepagata**: le spese chiudono le fatture alla data della spesa, senza movimento. Le
  ricariche restano giroconti.

**Distinta RiBa MPS: come si applica (migration 267).**
- Il lettore e' deterministico (niente intelligenza artificiale): supporto, data, conto, stato,
  totale e per ogni effetto beneficiario, P.IVA, scadenza, importo e causale. Dalla causale i
  numeri: prima di «NC» le fatture, dopo le note di credito; date e anni esclusi.
- Si applica solo se la banca l'ha ricevuta (stato «Ricevuta Banca» o simile).
- **Effetto → rate**: le rate del fornitore (per P.IVA) con quei numeri, una per numero, la cui
  somma torna con l'importo entro 2 centesimi (arrotondamento delle rate). Vince la combinazione
  con le scadenze piu' vicine; a parita', quella con piu' rate gia' agganciate a un movimento
  (le fatture GRUPPO F.B. hanno piani rate doppi: la stessa rata due volte). Ancora pari: si
  chiede. Senza numeri in causale: solo una rata unica con stessa scadenza e importo.
- La rata riconosciuta si chiude alla scadenza dell'effetto, anche se chiusa a mano (R27); la
  nota di credito risulta compensata e collegata alla fattura. Effetto con scadenza futura:
  riconosciuto, si chiude ricaricando la distinta dopo la scadenza.
- **Addebito «effetti ritirati»**: si aggancia solo se torna con il totale (fino a 1 € a
  effetto). MPS spesso addebita piu' distinte insieme: allora non si forza.
- Collaudo su NZ con la distinta vera GRUPPO F.B. del 31/08 (5 effetti, 19.546,51 €): 5 su 5
  riconosciuti e gia' come dice il documento, nessuna correzione e nessuna domanda.

**Cosa non si carica in Documenti banca** (la scheda lo dice da sola, senza toccare niente):
PDF scansionati (sono immagini); distinte di versamento contanti (R15, R17, R18: i versamenti
arrivano dalle chiusure di cassa); prospetti dei fornitori come l'«Analisi scadenze» di SHINE
(non sono documenti della banca, quindi non comandano); estratti commissioni Nexi/Amex (per
ora in Banche → Commissioni); distinte RiBa diverse da quella MPS e carte di altri emittenti.

**Incidente del 06/10/2026 (primo caricamento vero di Sabrina, settembre) e cosa ne resta come regola.**
- *Date degli Excel.* La libreria Excel crea la data alla mezzanotte del fuso del browser; letta in
  UTC, a Roma diventava il giorno prima. Il motore, obbedendo alla R27, ha spostato indietro di un
  giorno data, valuta e contabile di 777 movimenti (MPS 595, BCC Figline 161, BCC Mugello 21) e ha
  aperto domande false sul 31/08. Corretto (#626: la data si legge a mezzogiorno), riprodotto con
  `TZ=Europe/Rome` sul file MPS vero. Dati ripristinati il 07/10 dalla traccia di
  `document_corrections` (copie in `_bkp_20261007_*`), domande archiviate, i tre Excel ripassati:
  tutto confermato, 11 domande vere. **Regola:** ogni lettore di date si prova anche con
  `TZ=Europe/Rome`, perché il computer di prova sta in UTC e il browser di chi lavora no.
- *PDF BCC.* La stampa «Relax Banking» mette l'importo, col segno, prima della descrizione, e spezza
  la descrizione lunga sopra e sotto la riga con le date. Il lettore generico ne prendeva solo le
  righe senza testo (6 su 21 a Mugello, 135 su 170 a Figline): le mancanti sono diventate domande.
  Ora c'e' un lettore apposta (`parseRelaxBanking`): sui PDF veri di agosto 20 righe su 20 e 190 su
  190, saldo iniziale + movimenti = saldo finale al centesimo; il segno vale come in un Excel.

---

### R28: Quando qualcosa non torna, il sistema lo chiede a Sabrina in chat
Fissata da Patrizio il 02/10/2026. Niente elenchi da compilare né moduli: quando dopo un
caricamento resta qualcosa che il sistema non sa decidere, glielo scrive come in una chat. Sabrina
risponde a parole sue, il sistema capisce, fa e passa alla domanda successiva.

**Come si svolge.**
1. Il sistema scrive **una cosa alla volta**: cosa ha letto nel documento, cosa ha trovato nel
   gestionale, cosa non torna, e la domanda. Con i numeri, senza sigle tecniche.
2. Sabrina risponde scrivendo, come farebbe con una collega.
3. Il sistema ripete in una riga cosa farà, lo fa con traccia (R27) e passa al punto successivo.
4. Se la risposta non è chiara, fa **una** domanda di chiarimento. Non agisce al buio.

**Cosa si chiede, e cosa no.** Vale la regola granitica di `CLAUDE.md`: prima la catena delle fonti
(documento, regola di dominio, standard aziendale), e si chiede solo quello che non si può ricavare,
serve a un calcolo o a un pagamento vero e solo una persona può sapere. Esempi legittimi:
- un movimento del gestionale che l'estratto non contiene (doppione o errore della banca?);
- una distinta senza numeri di fattura il cui totale non torna (quali rate ha pagato?);
- un addebito carta con un residuo che nessuna riga spiega;
- due fatture gemelle con lo stesso importo, quando nessun documento dice quale è stata pagata;
- due documenti della banca che si contraddicono.

**Il peso delle risposte.**
- Una risposta di Sabrina vale come una decisione di una persona (livello 2 della R27): un
  documento della banca arrivato dopo la sovrascrive.
- Se Sabrina risponde allegando un file, quel file entra come documento (livello 1) e si rilegge.
- Se dice che non lo sa, il punto resta aperto e si ripropone al caricamento successivo, non tutti
  i giorni.
- La chat non cancella mai niente. Le cancellazioni restano a Patrizio, con backup e conferma.

**Traccia.** Domanda, risposta e azione si salvano insieme. Ogni dato toccato porta in nota «da
risposta di Sabrina del gg/mm/aaaa», così si distingue cosa ha letto il sistema da cosa ha detto
una persona.

**Esempio di come deve suonare.**
> «Nella distinta MPS del 30/09 SHINE risulta pagata per 44.070,67 €. Nel gestionale le rate SHINE
> chiuse su quell'addebito fanno 41.500,00 €: mancano 2.570,67 €. La distinta non dice quali
> fatture, dice solo "saldo fatture di giugno". Ce l'hai l'elenco effetti di MPS, o sai quali
> fatture mancano?»
>
> Sabrina: «la 1286 e la 1257, tutte e tre le rate»
>
> «Chiudo le tre rate della 1286 e le tre della 1257 sull'addebito del 30/09, e scrivo che l'hai
> indicato tu oggi. Totale 44.070,67, ora torna. Passo alla prossima: …»

(I numeri dell'esempio sono inventati per mostrare il tono: sul DB la distinta SHINE del 30/09
torna già al centesimo, vedi R27.)

**Dove, rispetto a quello che Sabrina usa già.** Sabrina ha il ruolo `contabile`. Oggi i documenti
della banca entrano da sei punti diversi: Banche → Riconciliazione (causali dall'estratto), Banche →
Conti bancari (upload per conto), Banche → Prima Nota → Carte (estratti carta), Banche → Commissioni,
Scadenzario («Carica distinta RiBa»), più Import Hub e Archivio Documenti. La sezione nuova è una
scheda **«Documenti banca», la prima della pagina Banche**, che Sabrina apre già: zona di
caricamento in alto, chat sotto. Le domande aperte si contano in un badge sulla voce Banche del
menu, come fa Fatturazione con le anomalie. I vecchi punti di caricamento restano finché la scheda
nuova non è verificata sui documenti veri, poi rimandano a lei.

**Con cosa.** Tecnicamente si
riusa l'assistente AI che c'è già (edge function `help-chat`, chiave nel Vault, vedi
`AI_CHAT_SUPPORT_NOTES.md`), con lo stato del caricamento come contesto. Edge function e
migration vanno sui 3 tenant.

- **Stato (02/10/2026):** ✅ per gli estratti di conto corrente. Riquadro «Da chiarire» in
  `src/components/ChatDocumentiBanca.tsx`, interpretazione delle risposte nella edge function
  `bank-doc-chat` (tre tenant, modello `claude-opus-5-5` con risposta strutturata in una lista
  chiusa di azioni: conferma, doppione, conto_sbagliato, non_so, chiarimento, informazione).
  Nessuna azione cancella o sposta: doppioni e conti sbagliati vengono annotati sul movimento
  per la conferma di Patrizio. Numerino delle domande aperte sulla voce Banche del menu.

### Domande che il sistema sa già (07/10/2026, migration 269)

Dopo gli estratti di settembre (Excel stampati fino al 05/10) la chat «Da chiarire» aveva 11 domande. Nessuna era vera:
- 9 movimenti «che l'estratto non contiene» la banca li aveva registrati il 06/10, dopo la stampa. L'open banking lo dice in `raw_data.extra.postingDate`, che su 786 movimenti di settembre confermati coincide sempre con la data contabile dell'estratto.
- 2 domande «quadratura» ripetevano in un numero la somma delle altre.

Regola: un movimento assente dall'estratto con `postingDate` oltre l'ultimo giorno dell'estratto, o in stato `pending`, non si chiede e non entra nello scarto (si conta in `dopo_estratto` e lo conferma l'estratto successivo). La quadratura resta nel riepilogo, non è mai una domanda. La domanda che resta dice cosa guardare e cosa rispondere («c'è» / «non c'è»).

### R29: Un pagamento non arriva mesi prima della fattura (13/10/2026)

Il riquadro «Da verificare — beneficiario dalla causale» di NZ proponeva cinque movimenti di gennaio-giugno contro fatture di giugno-ottobre: HERA 24/06 → fattura del 06/10, SPM 12/01 → 28/09, F&B 12/01 → 30/06, Amazon 09/02 → 07/10. Fornitori a importo fisso: nome e importo combaciavano, la data no. Nessuno dei tre motori (suggerimenti, «Da verificare», raggruppati) guardava la data.

Misura sui 696 abbinamenti già confermati di NZ: 680 hanno il pagamento il giorno della fattura o dopo, 13 da 1 a 3 giorni prima, 3 SDD di utenze e consorzi da 10 a 23 giorni prima (lo SDD parte prima che la fattura sia datata nello SDI), uno a 92 giorni (distinta BRT, da ricontrollare).

Regola: si propone una fattura solo se la sua data non è oltre **30 giorni dopo** il movimento (`isPaymentDatePlausible` in `src/lib/reconcileMatch.ts`). Data mancante = non si esclude. L'abbinamento a mano resta libero.

Caso a parte, San Mauro 10/04 → fattura 26-0449 del 04/05 (24 giorni, la proposta resta): la fattura di aprile 26-0362 è agganciata all'addebito dell'11/05 e quella di maggio è rimasta senza movimento. I due importi sono uguali (3.714,57), quindi confermare la proposta chiude il buco senza cambiare numeri.

### R30: «Nascondi» si ricorda (13/10/2026)

Nei riquadri «Da verificare — beneficiario dalla causale» e «Pagamenti raggruppati» il pulsante «Nascondi» era uno stato della pagina: ricaricando, le proposte tornavano. Ora ogni «Nascondi» scrive in `reconciliation_log` una riga `status = 'rejected'`, `match_type = 'rejected'` per ogni coppia (movimento, fattura) scartata, con la nota «nascosto da … il gg/mm/aaaa» e chi l'ha fatto. È la stessa traccia che il motore SQL `try_match_bank_transaction` già rispetta (R26), quindi il no vale ovunque: nei due riquadri e nelle proposte del motore. Per un gruppo si rifiutano tutte le coppie del gruppo. Il movimento resta abbinabile a mano. Per riaprire una coppia basta riportare quella riga a `to_confirm`, niente si cancella. Nessuna migration: tabella, vincoli e permessi erano già identici sui 3 tenant.

### R31: I pagamenti cumulativi si agganciano da soli (05/11/2026, migration 363)

Nata dal conteggio delle 92 scadenze chiuse in via provvisoria su NZ (87.985,05 €): solo 7 erano RiBa, e la parte più grossa (72.369,19 € di affitti) era già pagata con due addebiti diretti che nessuno aveva agganciato.

- **Effetti ritirati.** MPS addebita in un movimento solo gli effetti di una data: «EFFETTI RITIRATI - NUM.EFFETTI: n», più 0,40 € a effetto. `try_match_effetti_ritirati_bank_transaction` cerca nelle distinte confermate dello stesso conto gli n effetti con scadenza da 7 giorni prima al giorno dopo l'addebito, la cui somma (con 0,40 € a effetto, o senza commissione) torna al centesimo. Serve per gli effetti che la distinta riconosce ma non applica perché, al caricamento, non erano ancora scaduti. Caso: 10/09/2026, 6.758,24 = Arco + Gladiotex + Axet + Humatics (tre fatture in un effetto) + 4 × 0,40.
- **Addebiti diretti cumulativi.** `try_match_sdd_sum_bank_transaction` lavora un addebito SDD/RID con il fornitore confermato in causale (`supplier_confirmed_in_text`) e cerca le sue scadenze ad addebito diretto, aperte o provvisorie, scadute da non più di 45 giorni o in scadenza entro 10, la cui somma torna al centesimo. Serve quando la causale cita numeri di documento del creditore diversi dai numeri delle fatture, che il motore dei raggruppati (R6) non può leggere. Casi: Valdichiana Propco 08/10/2026, 39.431,13 € su 8 fatture; Frankie Retail Holdco 09/10/2026, 32.938,06 € su 2. Quei due sono stati agganciati a mano il 05/11 con «pagamento raggruppato» poco prima della 363: da qui in poi casi così si agganciano da soli. La 362 (gruppo per nome e somma esatta) prende solo scadenze aperte, non le provvisorie: le due regole non si sovrappongono.
- **Solo una combinazione.** Se due combinazioni tornano entrambe, non si aggancia niente.
- **Rate già chiuse.** Una rata già chiusa (anche in via provvisoria) riceve solo l'aggancio, e importo e data restano i suoi, come in R6.
- **Troppe scadenze.** Oltre 14 scadenze candidate per un fornitore (o 16 effetti) non si prova: non si aggancia niente.
- **Quando gira.** Ogni notte, in `run_daily_reconciliation`, dopo i raggruppati e prima delle chiusure provvisorie, sugli ultimi 180 giorni.
- **Stato:** ✅ AUTO SEMPRE.

**Nello Scadenzario.** Il pulsante «RiBa provvisorie» conta solo le RiBa: carte, contanti e addebiti diretti restano chiusi in via provvisoria (R15, R24) e si vedono con il filtro «Pagato (provvisorio)». Se una rata di una fattura è chiusa in via provvisoria, sulle rate ancora aperte della stessa fattura compare «1 rata provvisoria» (caso SHINE 1574/1579, 05/11/2026).

### R-433 — Distinte CBI MPS «a favore di DISPOSIZIONE FILIALE DISPONENTE» (Zago, 18/11/2026)
- **Il fatto:** negli estratti MPS in Excel di Zago la distinta CBI è scritta «(26) VOSTRA DISPOSIZIONE A FAVORE DI
  DISPOSIZIONE FILIALE DISPONENTE 2430 ID FLUSSO CBI: …». `causale_has_named_beneficiary` prendeva 45 caratteri dopo
  «a favore di», che si fermano a metà di «FLUSSO»: la parola tronca «fluss» valeva come beneficiario e il motore
  scartava ogni fattura. 42 distinte aperte, nessuna agganciata.
- **Regola (migr. 433):** «a favore di disposizione filiale disponente» non nomina nessuno. Su NZ la stessa distinta
  arriva senza «a favore di»: nessun effetto (19 righe, già riconciliate).
- **Esito sul vivo (Zago):** 9 fatture chiuse con il movimento (netto esatto, candidato unico), 8 movimenti con più
  fatture di pari importo (affitti CARLO'S, EPPI) in proposta da confermare, 25 senza fattura di pari importo (pagamenti
  di fatture 2025 o di più fatture insieme). Backup `_bkp_433_payables_20261118`, `_bkp_433_bank_tx_20261118`.

### R-434 — Un movimento già certificato dall'estratto del suo conto non è «sul conto sbagliato» (18/11/2026)
- **Il fatto:** caricando gli Excel BCC Pontassieve di Zago (Firenze …604178 e Forte …604305, gennaio-ottobre
  2026) sono nate 40 domande «riga_su_altro_conto», tutte false. I due conti BCC hanno commissioni (0,75/0,95),
  canone (8,00/8,65) e bolli identici negli stessi giorni, e incassi POS di pari importo stanno anche su MPS. La
  riga di Forte non veniva inserita perché su Firenze c'era il gemello.
- **Regola (migr. 434, NZ e Zago):** il candidato sull'altro conto vale solo se nessun estratto del suo conto l'ha
  già confermato (`bank_transactions.statement_id IS NULL`). Su NZ nessuna domanda aperta di quel tipo.
- **Esito sul vivo (Zago):** 20 estratti BCC caricati con `apply_bank_statement` (10 per conto, 1.339 movimenti),
  i 15 già caricati riapplicati dopo la 434, 40 domande archiviate con il motivo. Backup
  `_bkp_bcc_payables_20261118`, `_bkp_bcc_bank_tx_20261118`.
- **Commissioni identiche (migr. 435):** 37 commissioni BCC su bonifico (circa 34 euro) non entravano perché uguali
  (stesso giorno, importo e causale): `trg_set_bank_tx_dedup_hash` dava a tutte la stessa impronta e
  `idx_bank_tx_import_dedup` scartava le altre. Ora le righe con `source = 'estratto_conto'` non hanno impronta (come
  l'open banking): i doppioni da ricaricamento li riconosce `apply_bank_statement`. Riapplicati i 20 estratti: 37
  inserite, tutti gli estratti BCC quadrano a zero. Su NZ nessuna riga persa per questo.
- **Contabilizzato dopo l'estratto (migr. 436):** un movimento con valuta nel periodo ma data contabile dopo
  (Amex 206,30 + 1,00, valuta 15/07, contabile 06/08) non si chiede all'estratto di luglio se l'estratto di agosto lo
  certifica. Su NZ 10 domande così in passato, tutte già chiuse.
- **I PDF BCC su Drive sono scansioni**: per le BCC si carica l'Excel (quello di Pontassieve non ha il difetto di
  date e importi delle altre BCC; il controllo `excelEstrattoDifettoso` lo accetta). Il PDF di marzo, l'unico con
  testo, coincide con l'Excel su tutte le 92 righe.
- **Correzioni dopo il caricamento:** CARLO'S FPR 4/26 e Elettroworks 13 erano stati agganciati la mattina dal giro
  della 433 a distinte MPS anonime; i bonifici BCC li citano per numero («affitto sf 4», «SF 13»): spostati sul
  bonifico BCC con `undo_reconcile_movement` + `reconcile_movement`. Quattro bonifici GGZ con l'elenco delle fatture
  e delle NC in causale, somma esatta, agganciati con `reconcile_movement_group` (come su NZ, R-manuale).
- **Fatture e NC citate in causale (migr. 437):** `try_match_group_numbers_bank_transaction` esclude le note di
  credito e i numeri sotto le 6 cifre, quindi non prendeva i pagamenti GGZ («SF 7184-7322 NC 9527»). Nuovo passaggio
  `try_match_group_cited_nc_bank_transaction` dopo i due esistenti (che restano uguali): fornitore nominato in
  causale, numeri citati (anche corti, 7184 = 7184/01), fatture meno NC = netto entro 0,05, un solo fornitore, almeno
  due documenti. Misura: su Zago ritrova i 4 bonifici GGZ e niente altro; su NZ, sui 67 pagamenti a più documenti
  già chiusi, ne ritrova 14 con gli stessi documenti agganciati allora (14 su 14).

### R-438 — Commissioni MPS dentro l'addebito: SDD + 1,00, RiBa + 0,40 per effetto (18/11/2026)
- **Il fatto (Zago):** gli addebiti automatici NEXI, Amazon e Global Blue restavano aperti perché MPS li addebita con
  1,00 di commissione (25,62 → 26,62). Le RiBa restavano «pagato provvisorio» perché l'addebito «EFFETTI RITIRATI
  NUM.EFFETTI: n» non nomina i fornitori e vale la somma degli effetti + 0,40 ciascuno; tre fatture GLS pagate con
  RiBa restavano «scadute» con metodo bonifico.
- **Misura delle commissioni:** SDD 1,00 su Zago e sui 5 casi NZ già agganciati; RiBa 0,40 per effetto su NZ in tutti
  gli addebiti con un effetto per fattura e su Zago.
- **Regola (migr. 438, NZ e Zago):** `try_match_sdd_commission_bank_transaction` (fornitore in causale, residuo =
  addebito − 1,00, scadenza da −30 a +15 giorni, candidati multipli solo se intercambiabili) e
  `try_match_riba_effetti_bank_transaction` (addebito senza «CRED:», un solo insieme di n documenti con scadenza nei
  5 giorni prima la cui somma + n × 0,40 dà l'addebito). Scrittura come la distinta RiBa (347). Giro notturno:
  `rerun_commissioni_mps_reconciliation` dopo i cumulativi; `p_dry_run` per provare senza scrivere.
- **Esito sul vivo (Zago):** 11 addebiti SDD e 8 addebiti RiBa abbinati, 44 documenti, 27 fatture passate a pagato
  (fra cui le 3 GLS e le RiBa scadute di aprile, maggio e luglio), 0 RiBa provvisorie rimaste. Restano aperti NEXI
  183,00 (nessun addebito da 184,00) e K7 / Bella Bijoux (carta: serve l'estratto della carta BCC). NZ: 0 oggi.
  Backup `_bkp_438_payables_20261118`.
- **Errore trovato in prova, prima di attivare:** la scelta dell'insieme RiBa estraeva male l'elenco (vuoto) e
  avrebbe segnato l'addebito come abbinato senza fatture; corretto e controllato (0 addebiti senza fattura).
- **Revisione (migr. 439):** tetto di 25 candidati e ricerca fermata alla seconda soluzione (la combinazione su 12
  effetti poteva far scadere il timeout di tutto il giro notturno); fuori le fatture successive all'addebito e
  quelle con note di credito in sospeso; le proposte «to_confirm» sullo stesso movimento passano a «rejected» come
  nella distinta (347).

### R-440 — Addebito SDD prima della scadenza standard (18/11/2026)
- **Il fatto:** le fatture NEXI del 13/10/2026 da 25,62 (2 su Zago, 7 su NZ, una per negozio) non portano termini di
  pagamento, quindi il piano standard le fa scadere il 30/11. Nexi le addebita il 28/10 (26,62 con la commissione
  MPS), 33 giorni prima della scadenza: fuori dalla finestra della 438 (scadenza da −30 a +15 giorni dall'addebito).
  Restavano fra gli «Addebiti automatici» anche se erano già pagate.
- **Regola (migr. 440, NZ e Zago):** in `try_match_sdd_commission_bank_transaction` vale la scadenza **oppure** la
  data della fattura nei 30 giorni prima dell'addebito. Tutto il resto della 438 resta: importo + 1,00, fornitore
  scritto nella causale SDD, fattura non successiva all'addebito, una sola fattura o fatture identiche.
- **Misura prima di applicare:** sui movimenti non riconciliati la finestra nuova aggiunge solo questi addebiti NEXI,
  nessun altro fornitore, su tutti e due i tenant.
- **Esito sul vivo:** Zago 2 fatture pagate (3607914 su MPS Forte, 3607915 su MPS Firenze), NZ 7 fatture su 7
  movimenti diversi.
- **Cosa resta su Zago fra gli addebiti automatici:** NEXI 2416204 da 183,00 (nessun addebito sul conto: Nexi
  probabilmente la trattiene dal suo estratto POS, serve l'estratto Nexi di febbraio); K7 e Bella Bijoux pagate con la
  carta BCC (serve l'estratto carta del mese); ENEGAN 28/11, da addebitare. Gli addebiti mensili «NEXI PAYMENTS» e
  «AMERICAN EXPRESS ... UTILIZZO CARTE DI CREDITO» sui conti MPS sono le commissioni dei POS (stessi mandati delle
  fatture Nexi trimestrali), non carte di credito aziendali.

### R-622 — Una domanda si chiude da sola quando il problema è risolto altrove (29/12/2026)
- **Il fatto:** in Banche → Documenti banca c'erano otto domande aperte, alcune di inizio novembre.
  Una domanda nasce da un caricamento, ma si chiudeva **solo rispondendo in chat** (R28). Se invece
  il problema veniva risolto altrove (il collegamento busta-disposizione nasce nelle paghe,
  l'effetto si abbina nella distinta, la fattura si sgancia nello Scadenzario), la domanda restava
  lì a chiedere una cosa già fatta. Era già successo **due volte**, il 01 e il 02/12, e tutte e due
  le volte si era chiusa a mano con una migration (506 e 520, sulla distinta). La 493 e la 504, che
  in una prima versione di questa nota erano elencate con loro, non chiudono niente: riscrivono solo
  il testo di domande che restano aperte (rilievo dei revisori, 29/12/2026).
- **Regola (migration 622 e 623, NZ e Zago):** `bank_doc_questions_chiudi_risolte(company)` guarda
  le domande aperte e, per i tipi di cui sa verificare l'esito, controlla sui dati veri se il
  problema c'è ancora. Se non c'è più: `status = 'risolta'`, `resolution` con **cosa** l'ha risolta
  e **quando**, e un messaggio di sistema nel thread. In fondo al riquadro della pagina una riga
  elenca le domande chiuse da sole negli ultimi 15 giorni con la loro risoluzione, così nessuna
  sparisce senza spiegazione. Gira con il cron `bank-doc-domande-risolte` alle **07:40 UTC**, cioè
  le **8:40 in Italia** d'inverno (pg_cron gira in UTC: `reconcile-recurring-daily` è `45 5`, cioè
  le 6:45 italiane; le paghe `20 7`, cioè le 8:20), quindi **dopo** riconciliazione, fatture e
  paghe, e a ogni apertura della pagina, con la RPC `bank_doc_chiudi_risolte()`.
- **I criteri, tipo per tipo** (chi aggiunge un tipo di domanda aggiunga qui il suo):

  | tipo | si chiude quando |
  |---|---|
  | `stipendio_non_abbinato` | la disposizione ha ora buste collegate (`payroll_payment_links`) |
  | `buste_non_pagate` | nessuna busta di quel mese e filiale è più scoperta |
  | `carta_residuo_addebito` | il residuo fra addebito e spese degli estratti è sceso a zero (un centesimo di tolleranza) |
  | `carta_fattura_gia_pagata` | il doppio pagamento non c'è più (spesa carta staccata, o movimento tolto dalla fattura) |
  | `riba_non_trovata`, `riba_ambigua` | la riga della distinta è `matched`/`confirmed` e le rate tornano con il suo importo |
  | `movimento_non_in_estratto` | il movimento non c'è più (era un doppione) |
  | `quadratura`, `f24_paghe`, `riga_ambigua` (estratto conto), `importo_corretto_su_abbinato`, `riga_su_altro_conto` | **mai da sole**: restano finché qualcuno non risponde |

  Attenzione ai due nomi che si somigliano: **`riba_ambigua`** è l'effetto ambiguo di una distinta
  (migration 267 e 347, ha `riba_distinta_id` e `row_no`), **`riga_ambigua`** è la riga ambigua di un
  estratto conto (263) e non ha distinta. La prima versione della 622 usava il secondo nome nel ramo
  della distinta, quindi quel ramo non poteva scattare: corretto dalla 625.

- **Non tocca** le domande il cui problema c'è ancora, i dati di banca, le buste e le rate: cambia
  solo lo stato di una domanda, e lo scrive.

### R-621 — Due buste con lo stesso netto non bloccano l'abbinamento (29/12/2026)
- **Il fatto:** tre delle otto domande aperte erano la stessa cosa. Le sette buste di VALMONTONE
  ottobre 2026 fanno 1.656,00 + 1.499,00 + 1.365,00 + 1.342,00 + 1.150,00 + 70,43 + 70,43 =
  **7.152,86**, cioè **7.082,43** (sei bonifici il 09/11) + **70,43** (un bonifico il 10/11). Il dato
  c'era tutto: nessuno doveva chiedere niente a nessuno.
- **Perché non le trovava:** `fn_payroll_subset` rifiutava la soluzione quando più combinazioni con
  lo stesso numero di buste facevano l'importo cercato (`v_ties > 1 → NULL`). Prudenza giusta: due
  gruppi diversi di persone non si scelgono a caso. Ma le due combinazioni da sei erano fatte degli
  **stessi importi**, cambiava solo quale delle due buste da 70,43 stava dentro.
- **Regola (migration 621, NZ e Zago):** il pareggio conta solo se le combinazioni hanno importi
  **diversi**. Quando l'elenco ordinato degli importi coincide, la soluzione è unica nei fatti e si
  prende. Verificato: `{60,40}` contro `{50,50}` resta rifiutato, le due da 70,43 passano.
- **Cosa si accetta:** con due buste di pari netto, stessa filiale e stesso mese, quale persona
  risulti pagata da quale disposizione è una convenzione. Importo, mese, filiale e il fatto che
  siano pagate tutte e due sono esatti; prima non risultava pagata **nessuna** delle due.

### R-627/628/629 — Il riscontro degli incassi guarda anche il conto (30/12/2026)
- **Il fatto:** fra i conti di New Zago c'era un conto BCC di un'altra attività, entrato con il
  collegamento A-Cube del 21/05/2026. In sette mesi ha portato **131 movimenti** (31/08-23/12/2026),
  76 già categorizzati dal motore, e **55 dei suoi accrediti** sono stati presi per il riscontro
  bancario delle chiusure di **Franciacorta**: **21.335,88 €** su **30 chiusure**, 38 righe
  riscontrate *solo* con quei soldi. Stesso caso del conto finale 4177 tolto da Zago il 18/12/2026.
- **Perché:** `cash_bank_terminal_code()` ricava il codice del terminale dalle **ultime cinque
  cifre** di un numero in causale. Il terminale di quell'attività finiva con le stesse cinque cifre
  del canale «POS BCC» di Franciacorta, e `match_cash_closings_with_bank` **non guardava su quale
  conto** fosse arrivato l'accredito. Bastava quello.
- **Regola (migration 629, NZ e Zago):** nei tre rami del riscontro (Amex A, POS A, Amex B) un
  movimento vale solo se sta sul **conto corrente scritto nel canale di incasso**
  (`cash_channels.bank_account_id`). Dove il canale non ha il conto, niente cambia.
- **Effetto collaterale utile:** la misura ha fatto emergere che i canali «POS MPS Amex» di NZ
  avevano in scheda il conto BCC mentre i 1.290 accrediti arrivano su MPS. Corretto dalla
  `NZ_ONLY 628`. Su Zago tutti i canali tornavano già. **Prima di dire che il controllo del conto
  "rompe" un riscontro, guardare il conto del canale: di solito è quello sbagliato.**
- **I dati tolti** (NZ_ONLY 627, con conferma di Patrizio «togli tutto, con backup»): conto, riga
  A-Cube, 131 movimenti, 55 abbinamenti, 2 righe di riconciliazione, 1 domanda e il suo messaggio,
  tutto copiato nelle tabelle `_bkp_627_*` (RLS accesa, nessun GRANT). Le 30 chiusure di Franciacorta
  tornano a mostrare 38 righe senza riscontro: è la verità, quei soldi non sono mai arrivati.

### R-630/631/632 — Un conto nuovo non entra da solo (30/12/2026)
- **La regola (Patrizio):** «deve essere risolto a monte». Un conto che arriva dallo scarico della
  banca **non entra più da solo** in `bank_accounts`: resta in `bank_conti_da_riconoscere` e arriva
  una notifica ai Super Advisor. Senza riga in `bank_accounts` nessun movimento può essere scritto,
  quindi niente entra nei conti dell'azienda e nessun calcolo lo vede.
- **Dove sta il blocco: su `bank_accounts`, non sul trigger A-Cube (633).** La 630 lo metteva nel
  trigger di `acube_accounts`, e **non bastava**: scrivono in `bank_accounts` anche il cron
  `acube_ob_sync_all_production` (`IF NOT FOUND THEN INSERT INTO bank_accounts`, migration 098, poi
  244 e 592) e la Edge Function `acube-ob-accounts-sync` (`insert(bankPayload)`), chiamata da
  «Aggiorna conti» e al rinnovo del consenso. Con la sola 630 il conto finiva in attesa **e** veniva
  inserito lo stesso, attivo, con i suoi movimenti. Lo hanno trovato i tre revisori, tutti e tre con
  verdetto BLOCCA: la prova della 630 esercitava solo il trigger, non i chiamanti. **Regola per chi
  tocca questa zona: una protezione sui conti si prova su tutte e tre le strade** (trigger A-Cube,
  INSERT diretto del cron, INSERT diretto della edge), non su una sola.
  Dalla 633 il blocco è un trigger `BEFORE INSERT` su `bank_accounts`
  (`fn_conto_non_riconosciuto_ferma`), che gira dopo quelli dei doppioni e degli esclusi, e il
  trigger di `acube_accounts` torna alla forma semplice.
- **Perché non bastava l'elenco degli esclusi** (581): si riempie a mano **quando il danno è già
  fatto**, e il consenso A-Cube si rinnova ogni pochi mesi. Su NZ la tabella era vuota fino al 30/12.
- **Chi decide:** solo il Super Advisor, con `conto_riconosci(iban)` («È dell'azienda») o
  `conto_non_e_nostro(iban, motivo)` («Non è dell'azienda», il motivo è obbligatorio e resta
  scritto). In interfaccia: riquadro in cima a Banche → Documenti banca
  (`src/components/ContiDaRiconoscere.tsx`); la RLS lo mostra al solo Super Advisor, per gli altri la
  lettura torna vuota e il riquadro non compare.
- **631:** l'avviso usava la categoria `banche`, che `notifications_category_check` non ammette:
  all'arrivo di un conto estraneo sarebbe fallito **l'intero scarico A-Cube**, cioè proprio il caso
  per cui la regola esiste. Trovato con la prova in transazione annullata, non leggendo il codice.
  Ora la categoria è `anomalia` e le due scritture della quarantena stanno in un sotto-blocco con
  `EXCEPTION`: se non si scrivono, lo scarico va avanti e il conto resta comunque fuori.
- **632:** riconoscere un conto lo toglie anche dagli esclusi, altrimenti entrerebbe in
  `bank_accounts` ma la sua riga A-Cube verrebbe scartata a ogni scarico dal trigger della 581, e il
  saldo non si aggiornerebbe mai più.
- **Provato il 30/12/2026** su NZ e Zago, in transazione annullata: conto mai visto → 0 righe in
  `bank_accounts`, 1 in attesa, 2 notifiche (i due Super Advisor); conto conosciuto che si aggiorna →
  nessuna regressione, niente in attesa.

### R-633 — Il blocco nel punto unico, e cosa resta aperto (30/12/2026)
- **Un conto senza IBAN** (una carta) ora si può mettere in attesa e riconoscere: la riga si
  identifica anche con l'uuid A-Cube (`iban` non è più NOT NULL, indice unico su
  `(company_id, acube_uuid)`). Prima l'inserimento falliva sul NOT NULL, l'eccezione lo nascondeva e
  quel conto non poteva più essere riconosciuto da nessuno.
- **Una funzione sola per decidere:** `conto_in_attesa_decidi(id, nostro, motivo)`, che lavora sulla
  riga in attesa. `conto_riconosci(iban)` e `conto_non_e_nostro(iban, motivo)` restano e passano di
  lì. Il frontend usa la prima.
- **Ruolo NULL:** i controlli usano `IS DISTINCT FROM 'super_advisor'`. Con `<>` un utente
  autenticato senza riga in `user_profiles` non veniva fermato dal controllo, ma solo da un NOT NULL
  più a valle: una difesa per caso.
- **«Non è dell'azienda» spegne** (`is_active = false`) anche un conto che fosse già entrato, e non
  cancella **nessun** movimento: quello lo decide una persona, con backup (vedi la 627).
- **Riconoscere un conto** lo toglie dagli esclusi anche se la sua riga A-Cube non c'è più: in quel
  caso rientra al primo scarico e da lì entra davvero (il risultato lo dice).
- **Limite noto della 629, da tenere a mente:** i gruppi del riscontro sono per (azienda, codice
  terminale, giorno), non per conto. Se nello stesso giorno due accrediti con lo stesso codice
  arrivano su **due conti diversi dell'azienda**, il gruppo viene scartato intero e la chiusura resta
  senza riscontro. È la scelta prudente (meglio nessun riscontro che uno falso) e con la 630/633 il
  caso richiede due conti entrambi legittimi con terminali che collidono sulle ultime cinque cifre.
  Per accorgersene:
  ```sql
  SELECT public.cash_bank_terminal_code(bt.description) AS codice,
         public.cash_bank_ref_date(bt.description) AS giorno,
         count(DISTINCT bt.bank_account_id) AS conti
    FROM public.bank_transactions bt
   WHERE public.cash_bank_terminal_code(bt.description) IS NOT NULL
     AND bt.transaction_date > current_date - 60
   GROUP BY 1, 2 HAVING count(DISTINCT bt.bank_account_id) > 1;
  ```
  Se un giorno dovesse uscire qualcosa, si aggiunge `bt.bank_account_id` al `GROUP BY` dei tre rami.

- **Provato il 30/12/2026 su NZ e Zago**, in transazione annullata, su tutte e tre le strade:
  entrati in `bank_accounts` 0, in attesa 3 (uno senza IBAN), 6 avvisi; un conto riconosciuto entra;
  un conto conosciuto si aggiorna senza regressioni. Impronta delle funzioni identica sui due tenant.
- **Le tabelle di backup** `_bkp_627_*` e `_bkp_628_canali` non sono leggibili da `authenticated`
  né da `anon`. Restano leggibili da `service_role`, come tutte le 206 tabelle di backup del
  progetto: è lo standard, non un'eccezione di questa migration. Nota a margine, da guardare a
  parte: di quelle 206, **44 sono leggibili anche da `authenticated`** (debito storico, non di qui).

### R-634/635 — La differenza della carta si ricostruisce, non si chiede (30/12/2026)
Patrizio, leggendo le quattro domande aperte: «se hai un estratto conto devi ricostruire l'importo,
vedere la differenza, c'è scritto 72,49, accanto ci sarà una descrizione di qualcosa», e sul caso della
fattura pagata con la carta: «se l'estratto della carta dice che è stata pagata con la carta, non c'è da
fare domande. È certo, vuol dire che il gestionale per qualche motivo ha sbagliato».

- **La differenza è sempre 3,29 €.** Misura su NZ: l'addebito mensile della carta BCC supera la somma
  degli estratti di 3,29 € il 25/06, il 27/07, il 28/09, il 26/10 e il 25/11 (ad agosto 53,29, cioè
  3,29 più altro, da guardare a parte). È la quota fissa della carta, non una cosa da chiedere ogni mese.
- **I 72,49 di novembre non esistevano.** I due estratti di ottobre (*3145 e *5388) sono stati caricati
  di fila il 04/12. Il primo elaborato ha visto solo sé stesso, 2.253,37, e ha chiesto 72,49. Il secondo
  ha visto il gruppo intero, 2.322,57, e ha scritto il residuo giusto, 3,29, senza chiedere niente.
  **69,20 + 3,29 = 72,49**: la domanda era superata nel momento in cui è nata.
- **Il difetto (634):** `bank_doc_questions_chiudi_risolte` ricalcolava il residuo solo sugli estratti
  scritti nel contesto della domanda, cioè quelli presenti allora. Ora somma **tutti** gli estratti che
  il gestionale ha collegato a quell'addebito (`settled_bank_transaction_id`), e se la differenza che
  resta è una già registrata su un altro addebito la chiude scrivendo quante volte si è vista. Quello
  che resta davvero senza spiegazione continua a essere chiesto.
- **La fattura pagata con la carta (NZ_ONLY 635).** La 2026/9002366825 di Trenitalia (13,20 €) è nella
  riga «TRENITALIA - LEFRECCE ROMA ITA» del 15/09/2026 dell'estratto Carta credito BCC *3145, saldato
  dall'addebito del 26/10. Era però agganciata al bonifico del 29/09 da 88,50. Il documento della banca
  comanda: ora è sull'addebito della carta, con la data della spesa, la riga di riconciliazione sul
  bonifico è archiviata con il motivo e la domanda è chiusa. Backup in `_bkp_635_*`.
  **Da guardare a parte:** tolta la 13,20, il bonifico del 29/09 resta con 74,80 di fatture su 88,50.
  Mancano 13,70, che non è la stessa cifra: è un'altra fattura, non questa.
- **Esito sulle domande aperte di NZ:** da 4 a 1. Resta solo la disposizione per emolumenti del
  12/11/2026 da 918,66 €, che è giusto chiedere.

### R-636/637/638/639 — Rifiniture dopo la revisione (30/12/2026)
I revisori hanno trovato tre buchi nella 634 e una cosa non fatta. Tutto corretto:

- **La fattura che l'estratto dice pagata con la carta non si chiede più** (636, parte A). La 635
  correggeva il solo caso Trenitalia: al prossimo estratto il motore avrebbe rifatto la stessa
  domanda, quella che Patrizio ha detto di non volere. Ora, nel ramo 4 di `apply_card_statement`:
  se il movimento del conto a cui la fattura è agganciata **paga anche altre fatture**, l'aggancio
  di questa era un di più preso largo e si stacca da sola (traccia in `document_corrections`, riga
  di riconciliazione archiviata), e la riprende l'addebito della carta più avanti nella stessa
  funzione. **Si chiede solo quando quel movimento ha solo questa fattura**: lì i soldi sono usciti
  davvero due volte e lo deve guardare una persona.
- **La «quota fissa» non è più un importo uguale qualsiasi** (636 parte B, 637, 638). Prima bastava
  che lo stesso importo comparisse come residuo di un qualunque altro addebito, anche di un'altra
  carta, anche se quel residuo era il parziale salvato di allora (il 72,49 di ottobre) o una
  differenza mai spiegata (il 53,29 di agosto): due anomalie uguali si chiudevano a vicenda. Ora:
  **stessa carta** (stesso emittente, come fa la 473) e **residuo ricalcolato dal vivo** per ogni
  altro addebito, mai letto da `applied_summary`.
  - La 637 chiedeva anche che l'altro addebito non avesse una domanda aperta. Misurato: con quel
    filtro due domande sulla stessa quota fissa si bloccavano a vicenda e restavano aperte per
    sempre. Tolto dalla 638.
  - **Limite noto:** due differenze anomale uguali al centesimo sulla stessa carta si chiuderebbero
    a vicenda. Fra chiedere ogni mese una cosa nota e questo rischio, Patrizio ha scelto il secondo.
- **Messaggi in italiano** (639): «la stessa su altri 1 addebiti» diventa «su un altro addebito»;
  via la coda «(il problema è stato risolto fuori da questa pagina, migration 622)», che si
  attaccava a ogni chiusura anche quando nessuno aveva risolto niente altrove, e che citava il
  numero di una migration a chi legge.
- **Un errore mio da non ripetere:** avevo scritto nel file della 634 un testo diverso da quello
  applicato («3,29 €» invece di «3,29»), e il rollback cercava la forma del database. Il file e il
  database devono dire la stessa cosa al carattere: l'innesto si fa su stringhe, non su intenzioni.
