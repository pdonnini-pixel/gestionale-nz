# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

> Prompt operativo per Cowork — **Gestionale NZ v2.0**. Leggi SEMPRE `BLUEPRINT_GestionaleNZ_v2.md` prima di qualsiasi implementazione.
>
> **CICLO PASSIVO** (Fornitori, Fatturazione, Scadenzario, payables, `electronic_invoices`, bridge A-Cube):
> leggi SEMPRE anche `PAYMENT_PLAN_NOTES.md` prima di toccare qualsiasi cosa. Contiene le regole
> di piano pagamento, l'aggancio fornitore↔fattura **per P.IVA** (non per nome) e i casi noti.

---

## 🇮🇹 REGOLA FISSA — SEMPRE E SOLO IN ITALIANO (Patrizio, 12/11/2026)

Ogni risposta a Patrizio, ogni riepilogo, ogni messaggio di fine lavoro e ogni testo per lui si scrive **in italiano**. Mai in inglese, nemmeno per una frase, nemmeno dopo un lungo lavoro tecnico o dopo il riepilogo di un revisore. Nomi tecnici (file, funzioni, comandi) restano come sono, il discorso è italiano. Patrizio l'ha dovuto ripetere più volte: scrivere in inglese è un errore grave.

---

## 🚫 REGOLA GRANITICA — NO DATA LOSS (NON NEGOZIABILE, PRECEDE TUTTO)

**Dal 2026-05-28 (go-live Lilian) il sistema e' LIVE. Ogni numero, riga, ticket, allegato gia' presente nel DB e' DATO REALE e NON deve essere perso o cambiato senza esplicita richiesta dell'utente.**

Regole operative:
- **MAI fare DELETE bulk** su tabelle vive (budget_entries, budget_confronto, bank_transactions, tickets, payables, electronic_invoices, balance_sheet_data, suppliers, customers, fiscal_deadlines) senza:
  1. SELECT * con tutti i campi PRIMA della modifica, salvato come backup nella stessa sessione
  2. Conferma binaria di Patrizio PRIMA di eseguire ("procedo con DELETE X o preferisci fermarti?")
  3. Preferire UPDATE/flag (is_active=false, is_placeholder=true) a DELETE
- **MAI migration distruttive** (DROP COLUMN, DROP TABLE, TRUNCATE) senza pg_dump esplicito o conferma binaria Patrizio
- **Pattern "azzera/svuota" lato UI**: tutta la logica di visualizzazione/fallback resta lato frontend (BPCard, ConfrontoPanel). Il DB resta intoccato.
- **Default fail-safe**: in dubbio NON cancellare, NON modificare. Domandare in modo binario.
- **Vale anche per i ticket AI**: la edge function `ticket-resolve-now` non deve mai proporre fix che cancellino dati esistenti via SQL. Solo modifiche UI/frontend.

Quando l'utente chiede "azzera/svuota/cancella": prima di toccare il DB, capire se vuole davvero DELETE o solo "non mostrare". Quasi sempre e' la seconda.

---

## 🏁 REGOLA FISSA — UN CARICAMENTO ARRIVA IN FONDO DA SOLO E DICE CHE È FINITO (NON NEGOZIABILE)

Fissata da Patrizio l'08/10/2026 («NON DIMENTICARE CHE È UNA REGOLA FISSA»). Vale per **ogni** punto del gestionale in cui si carica un file (documenti della banca, file dello studio paghe, fatture, distinte, estratti, qualunque nuova zona di caricamento).

- **Il file si salva da solo.** Chi carica trascina il file e basta: niente «Apri e controlla», niente pulsanti intermedi, niente anteprime da confermare quando non c'è niente da decidere.
- **Si chiede una conferma solo se il file SOSTITUIREBBE dati già presenti** (stesso mese, stesso conto, stesso documento) **o se i suoi totali non tornano.** Il controllo si fa sul **database**, non sullo stato della pagina. In quei due casi l'anteprima resta aperta, con cosa cambia e il pulsante di conferma.
- **Alla fine si dice che è finito.** Accanto a ogni file compare cosa è stato fatto e, quando l'ultimo ha finito, un riquadro: verde «Finito, tutti i dati sono aggiornati» se non resta niente, altrimenti cosa resta da fare e perché. Una lista di righe verdi senza chiusura non basta.
- **La pagina mostra quello che è appena arrivato** (per esempio va sul mese dei file caricati), non il mese corrente vuoto.
- **Più file insieme si lavorano uno alla volta**, ciascuno fino in fondo: aprirne uno mentre l'altro salva non deve mai interromperlo.

Nata da due casi: il 07/10 i PDF BCC si caricavano ma la pagina non diceva che il lavoro era finito; l'08/10 Sabrina ha caricato i file paghe di settembre, si è fermata al vecchio «Apri e controlla» e settembre non è mai stato salvato, senza che niente glielo dicesse. Riferimenti: `src/components/DocumentiBanca.tsx` (`chiusuraCaricamento`), `src/components/CaricaFilePaghe.tsx` (`segnalaEsitoPaghe`), `PAGHE_NOTES.md`.

---

## 🧱 REGOLA GRANITICA — NIENTE LISTE DA COMPILARE A MANO (VERIFICA PRIMA DI CHIEDERE)

**Il gestionale non chiede all'utente un dato che può ricavare da solo. Se una pagina produce una lista di cose "da sistemare a mano", quella lista è un difetto del codice finché non si è dimostrato il contrario, dati alla mano.**

Nata il 10/09/2026 dal riquadro anomalie di Fatturazione: 18 righe rosse, di cui 7 chiedevano un piano rate a fornitori pagati con carta (dove un piano non esiste) e 11 chiedevano un conto di addebito che non entra in nessun calcolo. Zero erano vere.

### La catena delle fonti, in quest'ordine
1. **Il documento**: anagrafica del cedente, IBAN, codice MP, condizioni, scadenze, righe. Se il dato è lì, si legge e si scrive, senza chiedere niente a nessuno.
2. **La regola di dominio**: la categoria della spesa (ricavata dalle righe) dice come si paga quel tipo di costo. `cost_categories.default_payment_method` e `auto_debit_card` esistono per questo.
3. **Lo standard aziendale**: 30 giorni fine mese in una rata, o pagamento immediato per carta e contanti. Si scrive e si **marca come standard** (`profile_from_invoice_fields = 'piano_standard'`), così un documento che poi dichiara i termini veri lo sostituisce da sé.
4. **Solo se tutte e tre tacciono** si può pensare a una segnalazione.

### Quando una segnalazione è legittima
Devono valere **tutte e tre** le condizioni:
- il dato **non è ricavabile** da nessuna delle fonti sopra;
- il dato **serve a un calcolo o a un pagamento reale** (dimostralo: `grep` sulle funzioni, sulle viste e sul frontend, non "immagino serva");
- **solo l'utente può saperlo** (il conto della carta aziendale, un accordo verbale col fornitore, una scelta di trattamento).

Se ne manca una, non è un'anomalia: è rumore, e va tolta dal codice, non spiegata all'utente.

### Prima di dire «non si può», misura
Mai rispondere «quel dato non c'è» senza contarlo sui dati veri. Esempio di quella sessione: «se c'è una fattura c'è la modalità di pagamento» sembrava ovvio, ma delle 458 fatture degli ultimi 90 giorni solo **152** portavano il blocco `DatiPagamento` (facoltativo nella fattura elettronica). Il numero cambia la soluzione: non «leggere meglio», ma «non chiedere». Vale anche al contrario: prima di lasciare una segnalazione, conta quante righe genera e su quali fornitori.

### Cosa il sistema può scrivere da solo, e come
- **Riempie solo i campi vuoti.** Un valore inserito a mano non si sovrascrive mai, nemmeno con un dato che arriva dal documento.
- **Marca la provenienza.** Ogni campo compilato dal sistema lascia traccia (`profile_from_invoice_id/_at/_fields`), così in interfaccia si distingue ciò che ha letto il sistema da ciò che ha deciso una persona.
- **Un valore di ripiego non è una scelta umana**: resta sostituibile appena arriva l'informazione vera.

Riferimenti: migration `20260910_204` (profilo dalla fattura), `212` (piano sempre presente), `213`/`214` (metodo dalla categoria, via la segnalazione banca), `211` (segnalazione solo a chi ha una dilazione da decidere). Note complete in `PAYMENT_PLAN_NOTES.md`.

---

## 📒 REGOLA — PRIMA NOTA E FATTURE D'ACQUISTO HANNO VITE SEPARATE (fissata da Patrizio il 15/10/2026)

Il file della **Prima Nota** (pagina Prima Nota, `src/pages/PrimaNota.tsx`, `src/lib/primaNota*.ts`) e il file delle **fatture d'acquisto** per lo studio (negozio della singola fattura, `v_negozio_fattura`, riquadro «Costi per outlet» di Confronto Outlet) sono due lavori separati. Una modifica fatta per le fatture d'acquisto **non deve mai cambiare il file della Prima Nota**, nemmeno "per coerenza". Se un intervento sembra toccare entrambi, fermarsi e chiedere a Patrizio prima di toccare la Prima Nota.

Nata dalla PR #668 (14/10/2026), che lavorando sulle fatture d'acquisto aveva fatto leggere `v_negozio_fattura` anche alla colonna Negozio della Prima Nota; ripristinata il 15/10/2026.

---

## 🗓️ REGOLA GRANITICA — TURNI: FABBISOGNO DA MODA, TURNO MINIMO DI 4 ORE, NEGOZIO MAI SCOPERTO, PAUSA NON PAGATA (fissata da Patrizio il 20-21/10/2026, NON NEGOZIABILE)

Vale per **ogni** calcolo di turni: piano del mese, piano settimanale, **simulazioni**, prove e misure fatte in sessione (`src/lib/pianoMensile.ts`, `src/lib/turni.ts`, `src/components/PianiMensili.tsx`, `PianoTurni.tsx`).

1. **Il fabbisogno viene dal traffico MODA del negozio e dalla soglia di ingressi per addetto** (Patrizio, 29/10/2026, sostituisce «fare il massimo con le persone che hai»). In ogni ora servono gli ingressi MODA attesi (`outlet_traffic_hourly`) diviso la soglia, sempre almeno una persona, mai più delle persone disponibili quel giorno, più le persone in più di eventi e giorni speciali (`fabbisognoDaTraffico`, `sogliaDelGiorno`). Due soglie per negozio in «Regole dei turni»: feriali e sabato-domenica-festivi (`outlet_shift_rules.soglia_ingressi_feriali/_weekend`, migration 330), **25 provvisorio** per tutte e due (misura su presenze e traffico di settembre-ottobre 2026; da rimisurare a fine novembre con le pause timbrate). Le ore di contratto non cambiano il fabbisogno: quelle che il traffico non chiede **restano da assegnare** (ferie, permessi o turni, decide l'HR), niente turni automatici in più. Un negozio senza traffico suo usa quello del **negozio di riferimento** scelto in «Regole dei turni» (`outlet_shift_rules.traffico_da_outlet_id`, migration 391; Roma Soratte = Valmontone, Patrizio 11/11/2026), **finché il negozio non ha 6 mesi di traffico suo** (Patrizio, 24/11/2026; `MESI_STORICO_PROPRIO` in `organicoDati.ts`), altrimenti la **media** degli altri negozi ora per ora (`caricaStoricoNegozio` e `mediaFraNegozi` in `organicoDati.ts`; fino all'11/11/2026 il codice sommava gli ingressi di tutti i negozi: 88,8 alle 11 invece di 10-25). Il fabbisogno di «Orari e fabbisogno» si usa **solo** per un negozio che non ha nessun traffico.
   - **La simulazione usa MODA come i piani veri.** Cambiano solo le ipotesi (ore di contratto, persone nuove, chi fa straordinari e quanti), mai la fonte del fabbisogno. Anche le misure e le prove in sessione si fanno sul traffico MODA vero del negozio, non su fasce inventate o su «Orari e fabbisogno».
   - Nata il 20/10/2026: la prima simulazione (PR #690) usava il fabbisogno fisso e dava numeri diversi da quelli del piano vero. Patrizio: «deve usare MODA e le regole che ci siamo dati».
   - **Sotto MODA senza arrotondare** (Patrizio, 29/10/2026): le ore sotto MODA e la riga «In negozio» confrontano chi ha il turno con quanto chiede il traffico **senza arrotondare** (`esatto` in `fabbisognoDaTraffico`, `oreSottoModa` in `turni.ts`). La proposta dei turni usa il fabbisogno intero: sopra le fasce MODA aggiunge una persona solo quando arrotondato la chiede (da 1,5 in su). **Fino al 25/11/2026 il motore pesava anche il MODA senza arrotondare** (0,4 di persona sotto MODA = 400 di penale contro 200 per una persona in più) e metteva la seconda persona dalle 11:30 a Roma Soratte, dove le fasce dicevano dalle 12 (Patrizio: «perché me le fai sempre entrare dalle 11:30?»). In `costo` di `ottimizzaTurni.ts` l'esatto conta solo fino al fabbisogno arrotondato. **Dal 30/11/2026 la frazione che resta si copre con ore aggiunte** (Patrizio, Barberino domenica 20/12: «se manca poco ma le ore sono disponibili mettile»): a turni fatti `allungaVersoModa` in `pianoMensile.ts` allunga di mezz'ora o un'ora il turno di chi è già in negozio e ha ore di contratto libere nella settimana (niente turno nuovo, quindi niente minimo di 4 ore; mai oltre contratto e turno massimo, mai sul lunedì fisso né sui turni fissi). La riga «In negozio» scrive la frazione («0,2 persone in più»), non più «fino a 1 persona». Dettagli in `ORGANICO_TURNI_NOTES.md`.
   - **Ore necessarie e ore scoperte a organico pieno** (Patrizio, 28/10/2026, aggiornata il 29/10): le ore necessarie sono quelle che chiede il traffico con la soglia, con il tetto delle persone in forza senza togliere ferie e permessi (`giorniNecessari` in `pianificaMese`); le ore scoperte sono le necessarie che i turni non coprono. Così ferie e regole dei turni fanno la differenza, e spegnere una ferie riduce davvero le scoperte. I turni restano distribuiti sulle ore disponibili (contratto meno ferie). Riepilogo per settimana in `EsitoPianoMese.settimane`.
2. **Il turno minimo nella giornata è di 4 ore.** Nessun turno proposto (proposta, ritocco delle scoperture, accorciamento, riserva a chiamata, straordinari) scende sotto le 4 ore: un pezzo da un'ora occupa un giorno di lavoro e lascia ore di contratto non usate. Il minimo **si cambia solo nelle regole del negozio** («Regole dei turni» → «Turno minimo nella giornata», `outlet_shift_rules.turno_min_ore`); senza regole salvate vale `REGOLE_DEFAULT.turnoMinOre = 4`. Mai abbassarlo nel codice o in una simulazione. Solo i turni messi a mano possono essere più corti.

3. **Comanda l'orario: il negozio non è mai scoperto** (Patrizio, 21/10/2026). Ogni mezz'ora di apertura ha almeno una persona. I soli giorni chiusi sono quelli del calendario (orari tipo, «Giorni chiusi e orari diversi») e quelli prima di `outlets.opening_date`: il motore non decide mai da solo che un giorno nessuno lavora. MODA viene sopra al minimo di una persona: dove il traffico chiede la seconda o la terza persona e le ore non bastano, la pagina lo **evidenzia** come personale mancante (riga «In negozio»), non lo nasconde. Nel motore: `copriOrarioMinimo()` in `pianoMensile.ts`; il sabato o la domenica liberi saltano se servono a non lasciare il negozio vuoto. Un buco che non si chiude non blocca la sistemazione dei giorni dopo. **Il piano generato non lascia mai il negozio scoperto** (Patrizio, 30/11/2026: «quell'errore me lo dai solo se io, operatore, modifico un orario e mi sbaglio, ma non te che mi produci il turno da zero»): come ultimo passo di ogni settimana di `pianificaMese`, se resta una mezz'ora di apertura senza nessuno, si copre anche oltre il contratto (straordinario), mai togliendo il riposo di legge (chi ha già 6 giorni non ne riceve un settimo), mai fuori da ferie e accordi, mai toccando i turni fissi (a mano, pubblicati, lunedì fisso, altro mese). L'avviso «scoperto» resta per le modifiche a mano. La copertura conta chi ha il turno: le pause non tolgono nessuno (vedi punto 4). **Nella variante «nessun sabato né domenica liberi» nessuno ha riposo nel weekend** (Patrizio, 11/11/2026, sostituisce «la migliore fra tutte le distribuzioni» del 02/11): chi può lavorare ha un turno ogni sabato e domenica; se il piano gli lascia libero un giorno del weekend ci sposta un suo turno feriale della stessa settimana (`weekendSenzaRiposi` in `pianoMensile.ts`), senza lasciare il feriale scoperto o con una persona sola.
4. **La pausa non è lavoro e non si paga** (Patrizio, 21/10/2026, sostituisce la 318): **nessuna pausa fino a 6 ore lavorate comprese, la pausa corta oltre 6, la lunga da 8** (`pausaPer` in `turni.ts`; durate per negozio in `outlet_shift_rules.pausa_minuti/pausa_lunga_minuti`: **dal 25/11/2026 (Patrizio, dopo la decisione di Massimo e Denise) in tutti i negozi di New Zago e Zago fino a 6 ore niente pausa, sopra le 6 ore 30 minuti, anche oltre le 8: pausa corta e lunga salvate a 30 e 30**, e **non si cambiano** finché Patrizio non lo dice; dove non ci sono regole salvate valgono 10 e 30. Nei negozi con la chiusura di metà giornata la pausa è la chiusura stessa (punto 4, ultimo capoverso). La **pausa corta pagata** (`pausaCortaPagata`, 10 minuti timbrati ma non tolti fra 6 e 8 ore di turno) era una prova di Roma Soratte dall'11/11/2026: **chiusa il 25/11/2026**, la colonna `pausa_corta_pagata` resta ma è spenta ovunque; il codice che la gestisce (`pausaPagataDelTurno`) resta per chi la riaccendesse. **Gli orari restano sulle mezz'ore** e le ore lavorate sono la presenza meno la pausa: dove la pausa corta si toglie e dura 10 minuti le ore non cadono sulla mezz'ora: piano settimanale e stampa le scrivono in ore e minuti (`oreInChiaro`), le altre schermate con due decimali. Con queste durate ogni presenza a mezz'ore torna: `presenzaGiusta` non allunga più niente. **La pausa ha solo la durata, mai un orario** (Patrizio, 11/11/2026, sostituisce la pausa pranzo 13-15 del 29/10, le due ore dopo l'inizio e la pausa coperta da un collega del 30/10 e del 02/11): le ragazze la fanno quando il negozio lo permette, a loro discrezione, in base agli ingressi del momento. Quindi **non si prevede in nessuna fascia** e non toglie nessuno dalla copertura: chi ha il turno conta in negozio per tutto il turno (`copertura` = `coperturaLorda` in `turni.ts`), e il piano mostra solo la durata («pausa 30'», «pausa 1 h»). Conta solo nelle ore: con 8 ore lavorate fra entrata e uscita passano 9 ore. Tolti con lei i turni da 7 ore e mezza dei giorni pieni (strategia «corti»), che esistevano solo per far stare le pause fra le 13 e le 15. Misura dell'11/11 sui turni salvati di novembre (7 negozi) e dicembre (Barberino): ore sotto MODA da 159,9 a 130,2, ore vuote invariate (5, Barberino novembre, mezz'ore senza turni). 6 ore di presenza = 6 lavorate; 8 ore di presenza = 7,5 lavorate + 30'; 9 ore di presenza = 8,5 lavorate + 30' (fino al 25/11/2026 era 8 lavorate + 1 ora). Vale per motore, editor dei turni (impone la pausa minima, `pausaMinimaPerPresenza`) e conteggi di contratto e straordinario. Migration 325.
   - **Chiusura di metà giornata** (Patrizio, 23/11/2026, migration 446; Forte dei Marmi 10-13 e 15:30-19): nella chiusura non serve nessuno, nessun turno comincia o finisce lì dentro e chi la attraversa la conta come pausa non pagata (10-19 = 6,5 ore lavorate; il turno minimo si misura sulle ore lavorate). Dove la chiusura non è scritta niente cambia. Dettagli in `ORGANICO_TURNI_NOTES.md`, sezione «Chiusura di metà giornata».
5. **Ore della settimana, non della giornata** (Patrizio, 28/10/2026, sostituisce il /6 del 21/10): il contratto è un monte ore settimanale da usare con turni da 4 ore al turno massimo. Un 40 ore può fare 4 ore un giorno e 9 o 10 il giorno dopo: nessun turno «da 6,67». **Dal 27/11/2026 il turno massimo nei giorni feriali è 8 ore lavorate + 30 minuti di pausa** (8 ore **pagate**, cioè 8 ore e mezza di presenza: 10-18:30) e **nei feriali il turno da 7 ore e mezza pagate + 30' (8 ore di presenza, 10-18) non si propone mai** (Patrizio, 27/11/2026 sera: i turni pieni sono 8 + 30', poi 7 o 6 e mezza + 30', fino a 6 senza pausa; `LAVORO_VIETATO_FERIALE_MINUTI` ed `eFeriale` in `lunediFisso.ts`, vincolo duro nel conto di `ottimizzaTurni.ts`; i giorni speciali e gli eventi restano liberi) (Patrizio: «non posso dare un martedì 10 ore di lavoro»; `REGOLE_DEFAULT.turnoMaxOre = 8`, migration 478 su NZ e Zago); **oltre le 8 ore solo nei giorni speciali** (sabato, domenica, festivi, eventi, giorni speciali del calendario: `TURNO_MAX_SPECIALI_ORE` in `lunediFisso.ts`), **al massimo 9 ore e mezza lavorate e pagate + 30 minuti di pausa, cioè 10 ore di presenza** (Patrizio, 30/11/2026: «riporta i turni il sabato e la domenica a massimo 10 ore di cui 9,5 lavorate e conteggiate e 30 minuti di riposo»; fino ad allora 10 ore lavorate), e le ore in più sono straordinario **solo se la settimana supera il contratto**. **Sabato, domenica, festivi e giorni speciali anche la proposta arriva fino a 9 ore e mezza + 30'** (Patrizio, 30/11/2026: «il nuovo massimo di 9:30 vale solo per il sabato, la domenica, i giorni speciali e i festivi»; `TURNO_MAX_WEEKEND_ORE`, `presenzaMassima` in `ottimizzaTurni.ts`); nei feriali normali resta entro le 8 ore. Oltre il tetto del giorno è una deroga (`turno_lungo`). Fino al 27/11/2026 il turno massimo era 10 ore lavorate (`lavoroMassimoGiorno` in `turni.ts`, migration 327). **Ferie**: quelle approvate valgono le ore scritte nel piano ferie (`oreFerieGiorno`); quelle che proponiamo noi valgono ore settimanali / 6 nei negozi (`proponiFerie`, inserimento dal calendario) e ore settimanali / 5 in Sede. **Settimana intera anche a cavallo di due mesi**: le ore settimanali valgono sull'intera settimana da lunedì a domenica; nei giorni di un mese va quello che resta dopo le ore già nei turni veri e nelle ferie dei giorni dell'altro mese (`contrattoIntero`, `contrattoSett`, `oreFuoriMese` in `pianificaMese`). Straordinario e anticipo si contano per settimana.

6. **Mai un giorno con una persona sola** (Patrizio, 28/10/2026): ogni giorno di apertura ha almeno due persone diverse, perché se una si ammala la mattina il negozio non apre. Se un giorno resta con una persona, il motore dà un turno di almeno 4 ore a un collega (ore libere, oppure accorciando i suoi turni dove ci sono già due persone, oppure spostando qui un suo turno da un giorno affollato e ricoprendo quel giorno), e accorcia il turno di chi era da sola. Vale per piano del mese e piano settimanale (`almenoDuePersone` in `pianoMensile.ts`), mai toccando i turni messi a mano. Se nessuno può, la riga «In negozio» dice «una persona sola». Si verifica su **tutti** i negozi: misura del 28/10 su novembre, 0 giorni con una persona sola in 8 negozi (prima: giovedì 26/11 a Palmanova, Roma Soratte e Torino).
7. **Due persone in negozio salvo la prima e l'ultima ora** (Patrizio, 30/10/2026): in ogni ora di apertura, tolte la prima e l'ultima, il fabbisogno è almeno due persone, anche dove il traffico MODA ne chiede una (bisogni primari, negozi di 150 mq). **Se le ore non bastano vince la seconda persona** sul traffico del weekend. Regola del negozio, accesa di default (`outlet_shift_rules.due_persone`, NULL = sì, migration 331; `REGOLE_DEFAULT.duePersone`), si spegne in «Regole dei turni». Vale per piano del mese, piano settimanale, simulazioni e controllo delle ferie (`fabbisognoDaTraffico`). Misura del 30/10 su novembre senza ferie: ore con una persona sola fuori dalla prima e dall'ultima ora da 90-125 a 0,5-5,5 al mese, salvo Palmanova (18) e Valmontone (27,5), che non hanno abbastanza ore.
   - **Le fasce comandano** (Patrizio, 30/10/2026, «impostare direttamente in ogni negozio la regola della presenza di x persone nelle varie fasce orarie e far comandare questa regola»): le fasce di «Orari e fabbisogno» **salvate** (`outlet_staffing_needs.origine = 'manuale'`) sono il minimo di persone giorno per giorno (`GiornoPiano.minimo`, `costruisciGiorni`); MODA aggiunge sopra. Le fasce `stima` non comandano: finché non sono salvate vale la regola delle due persone. **Due turni invece di tre** (`dueTurniInveceDiTre` in `pianoMensile.ts`): nei giorni con tre persone si uniscono due turni della stessa giornata se le ore scoperte non crescono, il negozio non resta vuoto e la persona resta nel contratto.
   - **Sposta e allunga** (Patrizio, 02/11/2026, Brugnato 10/11): `spostaEAllunga` in `pianoMensile.ts`, nei giorni in cui manca il minimo delle fasce, prova insieme lo spostamento (o l'accorciamento) del turno di una persona e l'allungamento del turno di una collega con ore libere; a parità di ore scoperte vince la coppia che usa meno ore. Solo dove manca il minimo, per i tempi (sotto i 2 secondi a negozio). Dopo `dueTurniInveceDiTre` e `spostaEAllunga` il ritocco ripassa la settimana, così le ore liberate tornano dove manca qualcuno (Barberino giovedì 19/11, misura del 02/11 sui 7 negozi: nessun peggioramento, ore scoperte giù a Barberino, Brugnato, Valdichiana e Valmontone).
   - **Straordinari degli eventi a chi ne ha fatti meno** (Patrizio, 30/10 e 02/11/2026: niente tetto, l'evento resta con gli straordinari, «dovremo bilanciare»): in `ritoccaScoperture` con `oltreContratto` fra le mosse che riducono le ore scoperte vince quella con la somma dei quadrati delle ore oltre il contratto più bassa, e solo a parità quella che copre di più. Barberino, Black Friday 2026: da +2 / +1,5 / +13 / +0,5 a +4 / +3,5 / +4,5 / +4, stessa copertura.

8. **Weekend tutti, niente coppie fisse, giorno libero fisso** (Patrizio, 11/11/2026): sabato e domenica lavorano tutti, in tutti i negozi (i turni si possono poi spostare a mano); **dal 01/12/2026 anche i festivi** (Brugnato, Immacolata 8/12: il piano lasciava a casa due persone su quattro come in un martedì qualsiasi; `weekendOFestivo` in `ottimizzaTurni.ts`, usato anche da `weekendSenzaRiposi`; nei negozi con i giorni caldi decidono i giorni caldi); le coppie dei feriali cambiano da una settimana all'altra, guardando le tre settimane prima; **dal 01/12/2026 nei giorni in cui una collega è in ferie a giornata le altre lavorano tutte, come nel weekend** (Patrizio: «chi va in ferie non può avere una che prende libero», regola fissa e storica; `RegoleNuove.giorniFerie` e `q.tutti` in `ottimizzaTurni.ts`; peso proprio `PESI.riposoGiornoFerie` 50.000, sotto il minimo delle fasce e sopra MODA, straordinario e riposi: misura del 01/12 su Brugnato 7-13/12, col peso del weekend restavano 4 ore sotto le fasce nei feriali); **fra un festivo di un feriale e un giorno di ferie di una collega vince la regola delle ferie** (Patrizio, 01/12/2026: «vince la regola delle ferie: le ferie approvate restano, ma il riposo non viene dato»): il festivo di un feriale pesa `PESI.festivoLibero` 20.000, sotto le ferie, e se una deve riposare il riposo va sul festivo; sabato e domenica restano a `weekendLibero`; ultimo passo `nienteRiposoInFerie` (dopo `riequilibraRiposi`, in `pianificaMese` e nel piano settimanale) dà un turno a chi riposa in un giorno di ferie di una collega se il conto della settimana scende, poi riottimizza; misura del 01/12 sui piani di dicembre di Brugnato, Palmanova e Roma Soratte: straordinario 17 → 12 ore, riposi in giorni di ferie 2 → 0, fasce invariate, MODA +0,54 ore (Brugnato 7-13/12); **il gestionale non propone mai un riposo il sabato, la domenica, un festivo o un giorno di ferie di una collega: lì il riposo lo mette solo chi fa i turni, a mano**; **nel weekend vince la regola, anche oltre il contratto** (Patrizio, 28/12/2026): chi ha finito le ore della settimana riceve lo stesso il turno del sabato, della domenica o del festivo, e le ore in più si recuperano accorciando i suoi feriali della stessa settimana dove il negozio resta coperto; quello che non si recupera è straordinario; restano sopra il riposo di legge e il negozio mai vuoto (`weekendLavoranoTutte` in `pianoMensile.ts`, ultimo passo del piano del mese e della proposta settimanale); **dal 01/12/2026 il giorno libero non lo fissa più il sistema** (Patrizio: «se non c'è un giorno preferito non devi renderlo fisso, se ti serve muoverlo muovilo»): vale solo quello deciso a mano, il resto lo decide la turnazione; **ogni giorno senza turno né ferie si scrive come riposo, verde con la scritta nera: «riposo preferito» se è un giorno preferito salvato (`employee_riposi`), altrimenti «riposo aziendale»** (`riposoDi` in `PianiMensili.tsx`, casella del piano settimanale); fino al 01/12/2026: ogni persona aveva il più possibile lo stesso giorno libero, **scelto dal sistema** e poi modificabile (`employee_giorno_libero`, migration 395: un giorno deciso a mano il sistema non lo tocca più). **Prima la preferenza, poi il giorno libero deciso a mano** (Patrizio, 01/12/2026: «se vengono definiti dei giorni dove c'è una preferenza, se possibile si accoglie la preferenza, se no vale la regola del giorno libero scelto dal sistema»): con giorni preferiti (`employee_riposi.preferiti`) il motore pesa il lavoro nei preferiti e il giorno del sistema conta solo se nessun preferito della settimana resta libero (`prefPresenti`, `bufPrefLav`, `bufLibLav` in `costo` di `ottimizzaTurni.ts`; stessa logica nella deroga `giorno_libero`); senza preferenze tutto come prima. **Il giorno preferito è una richiesta, non un obbligo, e chi chiede lo stesso giorno gira** (Patrizio, 22/12/2026: «se è preferito non significa che è obbligatorio, quindi può andare bene anche più persone nello stesso giorno, ma dovranno girare tra loro se i turni non permettono di farle prendere il giorno scelto»): più persone con lo stesso preferito non sono un errore da segnalare; dove non c'è posto per tutte ha la precedenza chi lo ha avuto meno nelle quattro settimane prima e nelle settimane già pianificate del mese (`src/lib/preferenzeTurni.ts`, `PESI.preferitoGiaAvuto`, anche nella scelta delle due persone del lunedì). **Il lunedì le preferenze vincono sulla rotazione della coppia** (Patrizio, 22/12/2026: «se possibile, per esempio 5 dipendenti e 3 chiedono il lunedì e MODA e le regole lo permettono, glielo deve dare»; scelta «vincono le preferenze»): se due persone che non lo chiedono possono fare i turni, lavorano loro anche tutti i lunedì (`PREFERITO_LUNEDI` in `lunediFisso.ts`); la coppia ruota solo a parità di richieste accolte. Restano sopra guida, chiavi, accordi, ore e «chi ha chiuso la domenica non apre». (dal 01/12/2026 il giorno del sistema non c'è più: vale solo quello deciso a mano, vedi sopra) **Dal 12/11/2026, dove il negozio ha scritto i riposi minimi (`riposi_min_settimana`, oggi Roma Soratte) il sistema non sceglie più un giorno fisso**: valgono i giorni preferiti e vietati decisi a mano (`employee_riposi`, migration 405) e il resto lo decide la turnazione; vedi il modello in prova al punto 9. Il giorno fisso è uno solo a testa: con tutti i liberi fissi anche le coppie sarebbero fisse. **Ore fino al contratto** è una scelta del negozio (`outlet_shift_rules.riempi_contratto`, spenta di default): dove è accesa le ore che il traffico non chiede vanno in turno, prima venerdì, sabato e domenica; altrove resta il punto 1. Nel motore: `ottimizzaSettimana` in `src/lib/ottimizzaTurni.ts`, ultimo passo di ogni settimana di `pianificaMese` e della proposta settimanale. Pesa tutte le regole insieme con un unico conto (`PESI`), in quest'ordine: negozio mai vuoto, mai una persona sola, lunedì con responsabile o vice, weekend tutti, minimo delle fasce, traffico MODA, giorno libero fisso, pochi turni lunghi, coppie a rotazione. **Chi cambia un peso rimisura tutti i negozi**: l'ordine è una decisione di Patrizio, non un parametro tecnico. Il piano del mese ha quindi **una sola variante** («nessun sabato né domenica liberi»).
9. **Responsabile e vice responsabile: il lunedì una delle due è in negozio; nei giorni caldi una apre e l'altra chiude** (Patrizio, 11/11/2026, «regola ben chiara da non perdere mai»): ogni negozio ha una responsabile (`outlets.referente_employee_id`) e una vice (`outlets.vice_referente_employee_id`, migration 393), che fa il versamento in banca quando la responsabile non c'è. Ogni lunedì almeno una delle due ha un turno: vale per riposo, ferie, permessi a giornata e assenze. Il versamento è in cassa continua, quindi non conta l'orario. Le due possono essere in ferie insieme, **ma non in un periodo che contiene un lunedì**: la seconda richiesta è bloccata con il motivo (trigger su `leave_request_days`, vale da gestionale, app e approvazione). La malattia non si blocca: si segnala (riquadro delle deroghe nel piano settimanale). Finché un negozio non ha tutte e due le figure la regola non si applica. Librerie: `src/lib/guidaNegozio.ts`, `guidaDelNegozio` in `regoleNuoveDb.ts`.
   - **Modello in prova a Roma Soratte** (Patrizio, 11 e 12/11/2026; gli altri negozi restano come sono finché non lo decide lui). Tutte scelte del negozio in `outlet_shift_rules`, NULL = spente (migration 399 e 405; Roma Soratte le accende con le `NZ_ONLY 400` e `406`). **Giorni caldi** (`giorni_pieni`): sabato, domenica, festivi e giorni di evento. **Le persone le decidono le fasce del sabato e della domenica, con MODA sopra** (12/11/2026, sostituisce lo schema fisso «una persona la prima mezz'ora, tutte fino a un'ora dalla chiusura» dell'11/11); festivi e giorni speciali nei feriali usano le fasce del sabato (`caldi_fasce_festivi`). Lavorano tutte (`caldi_tutti_al_lavoro`), con orari che seguono fasce e MODA; straordinari ammessi (`caldi_straordinari`). **Una fra responsabile e vice fa l'apertura e resta 9 ore, l'altra fa la chiusura, e da un giorno caldo all'altro si scambiano** (`caldi_guida_apre_chiude`, `caldi_ore_apertura`; spenta, apre sempre la responsabile). **Finché responsabile o vice non sono caricate** il sistema usa chi ha più ore di contratto e, a parità, chi è assunta da più tempo (`guidaConRipiego` in `guidaNegozio.ts`; solo nei negozi con i giorni caldi). **Riposi**: per legge almeno un giorno a settimana, sempre (vincolo duro: `RIPOSO_LEGALE`, anche negli eventi); **riposi equilibrati** (Patrizio, 30/11/2026: «il riposo equilibrato, il più equilibrato possibile tra tutti i dipendenti, minimo se possibile 2»): dopo l'ottimizzatore `riequilibraRiposi` (in `ottimizzaTurni.ts`, chiamato da `pianificaMese` e dalla proposta del piano settimanale) fa passare un turno, con lo stesso orario, da chi ha meno riposi del minimo a una collega che quel giorno non lavora, solo se il conto della settimana scende (l'ottimizzatore da solo si fermava prima: Brugnato 14-20/12, 6, 5, 5 e 4 giorni con 2 riposi salvati; test sui turni veri in `lunediFisso.test.ts`); **chi è in ferie cede i riposi alle colleghe** (Patrizio, 30/11/2026): i giorni di ferie contano come riposo, quindi se non si riescono a dare 2 riposi a tutte, chi è in ferie quella settimana lavora i giorni che le restano anche senza un riposo vero (festivi, giorni speciali, MODA), e le altre restano a 2 (test in `lunediFisso.test.ts`); il negozio ne chiede `riposi_min_settimana` a testa «se possibile» (Roma Soratte 2), distribuiti fra tutte; per ogni persona più giorni «riposa di preferenza» e più giorni «non riposa mai» (`employee_riposi`); **dove i riposi minimi sono scritti il sistema non fissa più da solo un giorno libero**: senza preferenze lo decide la turnazione. **Straordinari** solo nei giorni caldi, oppure per la persona in più chiesta dalla direzione per ricarico o allestimento (`shifts.straordinario_motivo`); a ore e mezz'ore (`ripartisciStraordinari`, ora anche dal piano del mese); il più possibile pari (`straordinari_pari`), ma **prima i riposi a testa, poi gli straordinari pari**. **Dal 01/12/2026 lo straordinario pesa più del secondo riposo** (Patrizio: «2 riposi se possibile, ma non a fronte degli straordinari»; `PESI.riposoMancante` da 25.000 a 2.900, sotto `PESI.straordinario` 3.000 l'ora): il riposo di legge resta un vincolo duro. Non si accorciano i turni per restare nel contratto; nei feriali nessuno lo supera. **Eventi** (`outlet_events.tipo`): il **giorno speciale singolo** vale come un sabato; il **periodo speciale** ha regole proprie (`regole` jsonb: orario, fasce, MODA, tutte al lavoro, straordinari, apertura e chiusura, ferie e permessi, riposi minimi mai sotto 1) e alla creazione il sistema confronta gli ingressi MODA dello stesso periodo dell'anno prima, con tre giorni di margine, con gli stessi giorni delle settimane vicine (`src/lib/eventiTurni.ts`). Due eventi sullo stesso giorno e negozio non si possono avere. Nel conto del motore i riposi stanno sotto il minimo delle fasce e sopra gli straordinari pari (`PESI.riposoMancante`). **Pausa corta pagata**: chiusa il 25/11/2026, vedi il punto 4. Tutto in `ORGANICO_TURNI_NOTES.md`, sezioni «Modello in prova» e «Regole per negozio (12/11/2026)».
10. **Si prepara il mese, si pubblica la settimana; la settimana si ferma a fine mese** (Patrizio, 11/11/2026): i turni si producono in una volta per tutto il mese (piano del mese), poi si ritoccano e si pubblicano alle ragazze una settimana alla volta dal piano settimanale. **Vale per l'app, le timbrature e gli avvisi solo quello che è pubblicato**: del piano scelto non valgono più i turni in bozza (`timbrature_turni_ufficiali`, migration 395; senza piano scelto restano pubblicati o messi a mano). La settimana si ferma all'ultimo giorno del mese e riparte dal primo, portandosi dietro le ore già nei turni dei giorni dell'altro mese: mai mostrare come straordinario le ore di una settimana a cavallo. **Dal 27/11/2026 la settimana a cavallo si vede intera** (Patrizio: «serve poter vedere nella settimana su cui si calcolano le ore sia il lunedì che la domenica anche se sono del mese prima o dopo»): i giorni dell'altro mese compaiono in grigio, in sola lettura, con i turni che valgono (`turniCheValgono`), gli stessi che entrano nelle ore e nel riposo della settimana (`turniAltroMese` in `PianoTurni.tsx`). **Anche nelle stampe** (Patrizio, 27/11/2026: «anche nelle stampe ci devono essere i primi e gli ultimi giorni»): settimana e mese mostrano i giorni dell'altro mese in grigio con i loro turni, e il totale ORE è della settimana intera (`totaliPersona.altroMese`, «di cui … nov.»). Ogni modifica a mano resta possibile ma la **deroga si evidenzia** (`derogheSettimana`). Ogni settimana si stampa in PDF con la grafica dell'azienda (`src/lib/stampaOrario.ts`, pulsante «Stampa / PDF»): niente note in fondo su pause, cambi turno o straordinari, Patrizio le ha fatte togliere.

11. **Ferie e permessi: chi approva e quando si chiedono lo decide il negozio** (Patrizio, 12/11/2026, scheda 9 di «Regole e orari», migration 407). La richiesta parte dall'app; per negozio si sceglie chi approva ferie, permessi ed eccezioni (referente, HR, o una qualsiasi delle due) e in quali giorni si possono chiedere (feriali, weekend, festivi e giorni speciali, una riga per evento con ferie e permessi separati). Dove è spento la richiesta passa solo come **eccezione**. **Una sola approvazione, sempre** (Patrizio, 12/11/2026: «se un responsabile approva una ferie o un permesso, lo approva solo una persona, punto. Non c'è bisogno di due»): ferie, permessi, eccezioni, dalle timbrature o dal gestionale, chi è autorizzato approva da solo, sotto la sua responsabilità, e ne resta il registro (`leave_request_events`: chi, quando, cosa). Niente doppia approvazione, da nessuna parte. **Chi è HR lo decide solo il Super Advisor** (`leave_hr`, controllo in RLS); chi è in elenco può decidere le richieste (`posso_decidere_ferie()`), tranne `dipendente` e `operatore_cassa`; la `responsabile` resta nel recinto dei suoi negozi. Un negozio che non ha salvato la scheda si comporta come prima, e nessuna richiesta esistente cambia stato. Dettagli in `PIANO_FERIE_NOTES.md`, sezione «Regole per negozio». **Nessuno decide la propria richiesta, e si decide a scala** (Patrizio, 12/11/2026: «Un dipendente le ferie da solo non se le approva. Il dipendente sta sotto a un responsabile, il responsabile sta sotto all'HR e tutti gli HR stanno sotto ai super admin»): la richiesta di una dipendente la decide la responsabile o l'HR secondo la scelta del negozio; quella di una responsabile o vice la decide l'HR o il Super Advisor, mai un'altra responsabile; quella di chi approva come HR solo il Super Advisor; nessuno la propria, Super Advisor compreso (`ferie_motivo_no` nella 407, vale in ogni negozio). **Chi sta sopra può sempre decidere** (Patrizio, 12/11/2026: «il profilo più basso, qualsiasi profilo sopra può approvare; non è detto debba essere obbligatoriamente la responsabile»): HR e Super Advisor decidono anche dove il negozio ha scelto la sola referente; la scelta del negozio toglie solo la referente (con «solo HR»); un pari grado non decide un pari grado. La stessa scala vale per le presenze da confermare (`ferie_motivo_scala`, `ferie_controlla_scala` in `presenze_decidi_evento`). **Il registro delle ferie non si ritocca**: dalla tabella le righe di `leave_request_events` non si aggiungono, non si cambiano e non si cancellano (`trg_leave_request_events_fermo`). **Ferie e permessi in linea con il mese** (Patrizio, 14/11/2026: «la regola è far stare ferie e permessi in linea con il mese, cioè se devo consumare ferie e permessi li consumo che tanto ogni mese vado a riaccumularli, ma quando arrivo lì poi posso approvarli o cancellarli o spostarli e lui ricalcola tutto»): alla creazione del piano del mese «con ferie e permessi» il sistema propone da solo, per persona, quello che matura nel mese meno quello che è già chiesto o approvato (app e gestionale), senza soglie da impostare. **Il maturato si legge dal tabulato delle paghe** (`rateo_annuo / 12`), non si calcola: chi non è ancora nel tabulato non riceve proposte, e nessun coefficiente si mette a codice senza che lo decida Patrizio. Le proposte sono **bozze** con `origine = 'piano_mese'` e `plan_id` (migration 411): non scalano il saldo, il dipendente non le vede, diventano vere solo con `ferie_proposta_approva` (che passa da `leave_decidi`: stessa scala). Mai nei giorni caldi, negli eventi, nei festivi; mai sotto le persone minime, con una persona sola o senza riposo (il motore le verifica e toglie quelle che non reggono, dicendo perché). **Approva, sposta e toglie le proposte chi può decidere le ferie, anche l'HR in elenco con un profilo di sola lettura** (Patrizio, 16/11/2026: «anche la HR può spostare»): `ferie_proposta_sposta` e `ferie_proposta_togli` (stessa scala, solo bozze `piano_mese`, giorno nuovo validato dal database) e `turni_proposti_riscrivi`, che riscrive in una transazione solo i turni proposti in bozza del piano; chi riscrive queste funzioni tiene i controlli. Dopo ogni spostamento, cancellazione o ferie messa a mano **i turni si ricalcolano**: solo quelli proposti dal sistema in bozza, mai quelli a mano o pubblicati, mai un mese chiuso. **Anche l'HR sposta e toglie le proposte, e i turni si rifanno** (Patrizio, 16/11/2026: «anche la HR può spostare»): `ferie_proposta_sposta`, `ferie_proposta_togli` e `turni_proposti_riscrivi` (411) valgono per chi può decidere le ferie, anche con un profilo di sola lettura, **mai per responsabile di negozio, dipendente, operatore di cassa o chi non ha un profilo, nemmeno se sono fra i «Referenti ferie»**. Chi non gestisce i turni li fa rifare solo da oggi in poi e mai con un elenco vuoto, e **non scrive il riepilogo del piano** (resta quello di prima con `daRicalcolare`); ogni turno nuovo lo controlla il database (`turni_persona_in_servizio` è la copia in SQL di `personaAllaData`: chi cambia l'una cambia l'altra); chi toglie una proposta e chi fa rifare i turni resta scritto in `turni_piano_registro`. Librerie: `src/lib/ferieInLinea.ts`, `ferieInLineaDb.ts`, `src/components/FerieInLinea.tsx`. Dettagli e misura in `PIANO_FERIE_NOTES.md`.
   - **Nei turni contano solo i giorni approvati; un solo pulsante; stagioni per le ferie proposte** (Patrizio, 30/11/2026, sostituisce il «prendile in considerazione» del 20/10 per le ferie in attesa). Il giorno chiesto e in sospeso (arancione) riceve un turno normale, quello approvato (verde) è ferie, quello rifiutato (rosso) è lavorato (`STATI_FERIE_APPROVATE`/`GIORNI_FERIE_VALIDI` in `PianiMensili.tsx` e `PianoTurni.tsx`). Il piano del mese ha **un solo pulsante «Crea il piano del mese»**: le ferie approvate entrano sempre e le proposte nascono sempre; «Crea il piano senza ferie» non c'è più. **«Ricalcola il mese» rifà anche le proposte** (via le bozze `piano_mese` del piano, poi nuove), e **all'apertura del piano** (chi gestisce i turni) il mese si ricalcola da solo se il piano è segnato `riepilogo.daRifare`, e le settimane in cui un giorno approvato dopo la creazione cade su un turno proposto si ricalcolano da sole. «Togli le ferie» dalla finestra del giorno resta: il giorno passa a rifiutato, il saldo torna, la settimana si ricalcola. **Alta e bassa stagione per negozio** (`outlet_ferie_stagioni`, migration 495, «Regole e orari» scheda 10; «le ferie non proposte dal dipendente devono essere ripianificate nei mesi in cui c'è meno lavoro»): dove il negozio ha periodi di bassa stagione le proposte smaltiscono **residuo dello studio paghe + maturato dei prossimi 12 mesi**, divisi in proporzione ai giorni di bassa stagione di ogni mese (`quotaDelMese`, `quadroPersona({ quotaStagione })`), e cadono solo in giorni di bassa (`inBassaStagione`, l'alta vince); in alta stagione e fuori dai periodi niente proposte. **Solo ferie, mai permessi, e niente proposte senza bassa stagione** (Patrizio, 30/11/2026: «non proporre i permessi ma solo le ferie e solo dopo aver messo i mesi di alta e bassa stagione; finché i mesi non sono specificati valgono solo le ferie richieste»): senza periodi di bassa la quota è 0 e il sistema non propone niente; F02 e F03 non si propongono mai (`daProporre` a 0 in `PianiMensili.tsx`).

11. **Il lunedì in due, coppia a rotazione; il pezzo di settimana usa il contratto della settimana intera; lo straordinario «giorno forte» si ricalcola** (Patrizio, 12/11/2026).
   - **Lunedì fisso, in tutti i negozi (Patrizio, 27/11/2026, sostituisce nei lunedì normali la scelta «lunedì in due» qui sotto)**: ogni lunedì che non è festivo, evento, giorno caldo o giorno speciale del calendario lavorano **due persone, tutte e due con il turno pieno di 8 ore pagate + 30' di pausa: una dall'apertura, una fino alla chiusura** (10-18:30 e 11:30-20; con le pulizie prima dell'apertura chi apre entra all'ora delle pulizie: Valmontone 9-17:30). Fino alla sera del 27/11/2026 erano 10-18 e 12-20, cioè 7 ore e mezza pagate: Patrizio, «quando ti dico 8 ore sono 8 ore di lavoro pagate». **Chi apre il lunedì non ha fatto la chiusura la domenica prima** (anche se la domenica è nel mese prima: `chiusiDomenicaPrima`). Chi apre è abilitata ad aprire, chi chiude a chiudere; **almeno una fra responsabile e vice, anche tutte e due insieme** (tolta anche a Roma Soratte la regola «mai tutte e due» del 12/11). Il traffico del lunedì non aggiunge persone (`tettoDelLunedi` → `coperturaDelLunedi`). Le due persone le sceglie `scegliLunedi` in `src/lib/lunediFisso.ts` e diventano turni fissi della settimana in `pianificaMese` e nella proposta del piano settimanale; se il lunedì ha già turni a mano o pubblicati, o nessuna coppia può farli, si pianifica come prima. Esclusi i giorni con la chiusura di metà giornata (Forte dei Marmi). Deroga `lunedi_fisso` se lo si cambia a mano.
   - **Lunedì a due persone**: scelta del negozio, spenta di default (`outlet_shift_rules.lunedi_due_persone`, NULL = spenta, migration 408; accesa a Roma Soratte con la `NZ_ONLY 409`; `RegoleTurni.lunediDue`, `LUNEDI_MAX_PERSONE`). Dopo il weekend il lunedì lavorano **al massimo due persone**, e con «mai un giorno con una persona sola» sono due esatte; **non la stessa coppia del lunedì prima** (salvo che le altre abbiano chiesto il lunedì libero: dal 22/12/2026 vincono le preferenze, punto 8) (il motore guarda i lunedì delle tre settimane precedenti: `lunediPrima`, `coppieDeiLunedi`, `caricaLunediPrima`). Una delle due è la responsabile **oppure** la vice, ~~mai tutte e due insieme~~ (Patrizio, 12/11/2026 sera, lunedì 30/11 a Roma Soratte; **tolto il 27/11/2026: possono esserci tutte e due**): una sola delle due più una delle altre, e da un lunedì all'altro responsabile e vice si alternano quando possibile (`PESI.lunediDueGuide`, `PESI.lunediStessaGuida`, deroga `lunedi_due_guide`; punto 9: la regola del lunedì vince, la rotazione avviene fra le coppie valide). **Il tetto vince su fasce e MODA**: `tettoDelLunedi` in `fabbisognoDaTraffico` taglia a due fabbisogno, minimo ed esatto del lunedì; se le fasce salvate ne chiedevano di più la pagina lo segnala (`GiornoPiano.lunediFasceOltre`, deroga `lunedi_fasce`). **Un lunedì festivo o dentro un evento segue le regole dei giorni caldi, non il tetto** (confermato da Patrizio il 12/11/2026). Il tetto vale anche senza traffico MODA (piano settimanale con le sole fasce) e con il fabbisogno fisso. Per chi non lavora il lunedì vale come riposo. Nel conto del motore: `PESI.lunediTroppi` (sotto «una persona sola», sopra il lunedì con responsabile o vice) e `PESI.lunediStessaCoppia`.
   - **Pezzo di settimana nel piano del mese**: in ogni negozio (senza «ore fino al contratto») un pezzo di settimana il cui altro mese non è ancora pianificato **non riceve più la quota in proporzione** (che con il minimo di 4 ore a testa dava quattro turni da 4 ore il lunedì 30/11/2026, tutti «in linea»): il tetto è il contratto della settimana intera, limitato da quello che i giorni del pezzo possono reggere; a piano fatto la quota del pezzo è **quello che è stato messo in turno** e il resto resta ai giorni dell'altro mese (`pezzoLibero`, `quotaPezzi` in `pianificaMese`). **Mai turni messi solo per «stare in linea»**. **Dal 12/11/2026 sera vale in tutti i negozi** (Patrizio: «sistema anche gli altri»): la condizione sulle scelte del negozio è tolta, `pezzoLibero` è spento solo dove è accesa «ore fino al contratto» (oggi nessun negozio), dove il pezzo resta in proporzione. Misura sui sette negozi, novembre e dicembre 2026: i lunedì 30/11 passano da quattro turni da 4 ore a due turni veri, le ore scoperte di dicembre scendono ovunque (Barberino 10,17 → 1,38, Franciacorta 7,77 → 0, Palmanova 8,5 → 0, Torino 9,59 → 2,09, Valdichiana 9,66 → 6,83, Valmontone 13,71 → 5,79, Brugnato 49,73 → 44,95), nessuno 7 su 7. Restano giorni a turni corti nelle settimane di Natale (Brugnato 21 e 23/12, Franciacorta 21 e 22/12) e a Valmontone il 2/11: non sono pezzi di settimana, hanno un'altra causa, da guardare a parte.
   - **Straordinario ricalcolato dopo una modifica a mano**: nei negozi con i giorni caldi, dopo ogni modifica ai turni (finestra del turno, trascinamento, mosse fra persone, copia della settimana, piano del mese) lo straordinario «giorno forte» della settimana si ricalcola e si riscrive sui turni (`straordinariDaRiscrivere` in `ottimizzaTurni.ts`, `riallineaStraordinariForti` in `src/lib/straordinariDb.ts`). **Ricarico e allestimento segnati a mano non si toccano** e si tolgono dal conto prima di dividere; fuori dai giorni forti non si scrive niente. Vale per bozze e pubblicati.
   - **Uno straordinario scritto a mano non si sovrascrive mai** (revisori, 12/11/2026): `shifts.straordinario_a_mano` (migration 408) è `true` quando una persona mette o cambia lo straordinario dalla finestra del turno (qualunque motivo), `false` quando lo scrive il ricalcolo, NULL per la proposta e i turni di prima. Il ricalcolo salta i turni con `true` e conta il loro straordinario come già assegnato (`ricalcoloStraordinari`); togliere la spunta lo rimette al calcolo del sistema. **Dove la colonna manca il ricalcolo non parte affatto.** Si ricalcola **solo per le persone toccate e nella settimana del turno toccato**; **mai sui turni di un mese chiuso** (`turni_mese_chiuso`: se il conto non torna lo dice «Da guardare»); un errore vero si mostra e il ricalcolo si riprova al salvataggio dopo (`StraordinariNonAggiornati`). Chi aggiunge una scrittura di sistema dello straordinario non mette mai `straordinario_a_mano = true`.
   - **Il giorno di pubblicazione è `shifts.pubblicato_il`** (migration 408, trigger `trg_shifts_pubblicato_il`): scritto quando il turno diventa pubblicato, svuotato se torna in bozza o si annulla, fermo a ogni altra modifica. Nessun backfill: per i turni pubblicati prima vale `updated_at` finché non vengono toccati, poi il trigger fissa l'`updated_at` di prima. **Mai più leggere `max(updated_at)` come giorno di pubblicazione**: `giornoDiPubblicazione` in `straordinariDb.ts`. Scelta fatta dai revisori in attesa di Patrizio (lo straordinario calcolato si aggiorna anche sui pubblicati, la data non si sposta).
   - **Il riposo di legge vale anche a cavallo di due mesi, in tutti i negozi** (12/11/2026 sera): i giorni già lavorati nei giorni dell'altro mese contano (`giorniGia`). Fino ad allora una settimana di partenza che il conto rifiutava restava com'era (`ottimizzaSettimana` usciva subito): nella settimana 30/11-6/12/2026 la responsabile di Roma Soratte lavorava 7 giorni su 7 con i feriali a spezzoni da 4 ore, e la misura ha trovato lo stesso a Brugnato, Franciacorta e Palmanova. Ora da una partenza rifiutata la settimana si rifà da zero. **Quali turni dell'altro mese contano** lo dice `turniCheValgono` (`src/lib/turniFuoriMese.ts`): del piano scelto; senza piano scelto quelli settimanali o, se non ce ne sono, quelli del piano vero più recente anche in bozza. Mai più `pl.stato !== 'scelto'` scritto a mano. **Se a togliere il riposo sono turni fissi (a mano, pubblicati, altro mese) il motore non aggiunge niente a quella persona e la pagina lo dice in rosso** (`senzaRiposoDiLegge`, `derogheSettimana({ giorniGia })`, `EsitoPianoMese.senzaRiposo`); se i turni dell'altro mese non si leggono non si propone niente.
   - **Quando lavora ognuno, anche festivi e giorni speciali** (Patrizio, 30/11/2026: «poter dire dipendente per dipendente quando lavora e se lavora anche festivi e giorni speciali»; esempio vero: Daria Pampaloni lavora solo mercoledì, venerdì, sabato, domenica e festivi). Gli accordi della scheda (`employee_availability`) hanno due colonne nuove, `festivi` e `giorni_speciali` (migration 494): accese, la persona lavora anche nei festivi o negli eventi e giorni speciali del negozio che cadono fuori dai suoi giorni (`puoLavorareIl` in `accordiOrario.ts`). Si cambiano dalla scheda dipendente e da «Persone e riposi», colonna «Quando lavora», solo da chi è HR. **Il modulo dei riposi per persona sta solo in «Persone e riposi»**: in «Regole e orari» resta quanti riposi a testa (era lo stesso modulo due volte).
   - **Chi non è più in servizio non si vede nei turni**: nel piano settimanale compare solo chi è in forza nel negozio in almeno un giorno del periodo a video; chi ha ancora un turno salvato resta, segnalato (`presenzaNeiTurni` in `organico.ts`).

12. **Chi apre e chi chiude deve esserne abilitata; aperture e chiusure equilibrate** (Patrizio, 16/11/2026: «non è un obbligo, è un'abilitazione»; una persona appena assunta può non avere le chiavi). Due spunte sulla scheda (`employees.puo_aprire/puo_chiudere`, migration 418; NULL = da indicare, le nuove partono da `false`), le scrive l'HR. In un negozio la regola vale solo se nessuna persona in forza è «da indicare» e le abilitate sono almeno due per parte; responsabile e vice sono sempre abilitate (`chiaviDelNegozio`). Nel motore: nella prima mezz'ora un'abilitata ad aprire, nell'ultima un'abilitata a chiudere (`PESI.senzaChiavi`, subito sotto «mai una persona sola» e la guida del lunedì), e aperture e chiusure divise fra le abilitate in proporzione ai giorni lavorati nel mese (`PESI.chiaviPari`). Le regole di sopra restano tutte: se nessuna abilitata può esserci il giorno resta coperto e compare la deroga `senza_chiavi`. Dettagli e misura in `ORGANICO_TURNI_NOTES.md`.

13. **Servizi negozi: scarico merce e pulizie prima dell'apertura** (Patrizio, 26/11/2026, migration 468, riquadro «Servizi negozi» in fondo alla pagina Turni). **Scarico merce**: ogni negozio ha i giorni della consegna abituale con ora di arrivo, fine dello scarico e persone (Valmontone: martedì 10-12, due persone, `NZ_ONLY 469`); il **calendario delle consegne** (`outlet_consegne`, una riga per negozio e data) sposta, cambia d'ora o annulla la singola consegna. Durante lo scarico servono almeno quelle persone: **se i turni le hanno già non si aggiunge niente, altrimenti la regola le impone**, sopra MODA, fasce e lunedì (`applicaServizi` in `src/lib/serviziNegozio.ts`, ultimo passo di `fabbisognoDaTraffico`). La parte fuori dall'orario non chiede nessuno: chi consegna ha le chiavi (8/12/2026 a Valmontone annullata per questo). **Pulizie prima dell'apertura**: nei giorni scritti (Valmontone lunedì e venerdì dalle 9) il giorno comincia prima (`GiornoPiano.apre`, la vendita resta in `apreVendita`), con le persone delle pulizie; ore di lavoro e di contratto, ma **non contano nelle ore sotto MODA** (esatto a zero) e la regola delle due persone resta misurata sull'apertura vera. Ogni negozio ha giorni e ore suoi (`outlet_servizi`). Il calendario lo cambiano chi tiene l'organico e **anche la responsabile del negozio**, dalla sua pagina («Consegne merce», funzioni `responsabile_servizi`/`_consegna_salva`/`_consegna_togli` che controllano i suoi negozi come `responsabile_negozi()`). **Persone dedicate e tetto della giornata** (Patrizio, 26/11/2026, migration 475): su ogni servizio si scelgono le persone dedicate (`outlet_servizi.dedicate`), che il piano **preferisce quando ha la scelta** (`PESI.dedicataAssente`) ma **non aggiunge** alle persone che servono; una dedicata che quel giorno «non riposa mai» (`employee_riposi.mai`) **conta una volta sola**, mai due pesi sommati. Il **tetto di persone diverse nella giornata** è una scelta del negozio, spenta di default (`outlet_shift_rules.tetto_persone_giorno/tetto_giorni`, `GiornoPiano.tettoPersone`, `PESI.personaOltreTetto`); non vale nei giorni caldi, festivi, eventi e nel lunedì a due. **Vince la soluzione con meno straordinario**: nei feriali lo straordinario è vietato, quindi se le ore non bastano il tetto cede. Dettagli in `ORGANICO_TURNI_NOTES.md`, sezione «Servizi negozi».

14. **Le 6 impostazioni del negozio nella pagina Turni** (Patrizio, 01/12/2026, sostituiscono i 6 pulsanti e le 8 schede di «Regole e orari»): **Orari e calendario** (`/dipendenti/turni/orari`: orario, giorni chiusi e orari diversi, eventi e giorni speciali), **Fabbisogno e traffico** (`/fabbisogno`: fasce, soglia di ingressi per addetto, negozio di riferimento, «due persone», tabella del traffico MODA), **Regole dei turni** (`/regole`: durata dei turni, pause, riposi a testa, lunedì, giorni caldi, straordinari, ore fino al contratto), **Persone** (`/persone`: referente e vice, quando lavora e giorni liberi), **Ferie del negozio** (`/ferie`: chi approva, quando si chiedono, alta e bassa stagione), **Servizi e trasferte** (`/servizi`). I vecchi `/eventi`, `/traffico`, `/trasferte` portano all'impostazione nuova (`indirizziTurni.ts`). Le prime quattro con dati in `OrariNegozio` sono un solo componente con `sezione`: passando dall'una all'altra le modifiche non salvate restano. **Dove qui sopra si legge «Regole e orari», «scheda N», «Persone e riposi», «Eventi», «Traffico MODA», «Trasferte» o «Servizi negozi», vale l'impostazione nuova che contiene quella voce.**

Le altre regole dei turni restano quelle di `ORGANICO_TURNI_NOTES.md` (al massimo 6 giorni su 7, un sabato o una domenica liberi a rotazione solo quando possibile, mese chiuso all'arrivo del cedolino).

---

## ⚠️ REGOLA #0 — PARITÀ TENANT: NZ E ZAGO (NON NEGOZIABILE)

> **Aggiornamento 03/11/2026 (Patrizio): «niente Made, non sviluppiamo più per tre tenant ma per due, solo New Zago e Zago».** Da questa data migration, Edge Function, Vault e RLS si applicano solo a **NZ + Zago**. Made non riceve più modifiche al database. Il frontend però esce ancora anche sul sito Made (stessa `main`): il codice nuovo deve funzionare anche dove una tabella o una colonna nuova non c'è (se manca, si torna al comportamento di prima, senza errori).
>
> **Ribadita il 16/11/2026 (Patrizio: «Made non si aggiorna più, regola!»).** Made non si tocca e **non si propone**: niente «vuoi che lo corregga anche su Made?», niente Made fra le cose rimaste aperte a fine lavoro, niente verifiche sul database di Made. Se un dato su Made è diverso da NZ e Zago, è giusto così: non è un problema da segnalare. Si scrive su Made solo se Patrizio lo chiede lui, con parole sue.

**OGNI modifica/fix/deploy al database va applicato a TUTTI E 2 i tenant: NZ + Zago. Sempre. Senza eccezioni. Made è fuori.**

Concretamente, per ogni intervento:
- **Migration SQL** → applicata via MCP su NZ + Zago (2 project_id distinti)
- **Edge Function deploy** → deployata su NZ + Zago (2 project_id distinti)
- **Vault secret / RPC** → replicata su NZ + Zago
- **Frontend** → automatico via Netlify (3 deploy dalla stessa branch main)
- **Storage bucket / RLS policy** → replicato su NZ + Zago

Tenant project_id:
- **NZ** = `xfvfxsvqpnpvibgeqpqp` (gestionale-nz)
- **Made** = `wdgoebzvosspjqttitra` (gestionale-made-retail): **fuori dal 03/11/2026, non si tocca**; l'id resta qui solo per riconoscerlo ed evitarlo
- **Zago** = `jxlwvzjreukscnswkbjx` (gestionale-zago)

**Patrizio ha già ripetuto questa regola più volte. Se mi dimentico di replicare anche solo una volta, è un mio errore grave, non un dimenticanza accettabile.**

Test mentale prima di chiudere ogni task: "Ho fatto X anche su Zago?". Se la risposta è no, non ho finito.

---

## 📖 REGOLA GUIDE SEMPRE ALLINEATE (NON NEGOZIABILE)

**Ogni volta che si modifica, aggiunge o crea una funzione/sezione di una pagina, si DEVE aggiornare la guida utente di quella pagina nello stesso commit/PR. La guida e il codice non devono mai divergere.**

- La **fonte unica** delle guide è `src/data/pageGuides.ts` (una voce per pagina, con sezioni + FAQ). La usano sia la tab **Guida** del pannello `?` sia l'**assistente AI** (edge function `help-chat`, che riceve la guida della pagina come contesto). Aggiornare la guida migliora entrambi.
- **Come si aggiorna**: modifica la voce della pagina toccata in `src/data/pageGuides.ts` (descrizione, sezioni, passi, FAQ) perché rispecchi il nuovo comportamento reale. Niente funzioni inventate: descrivi solo ciò che esiste nel codice.
- **Controllo automatico (CI, bloccante)**: `tools/check-guide-alignment.mjs` (job `guide-alignment` in `.github/workflows/ci.yml`) fa fallire la PR se cambia una pagina/componente guida-rilevante ma `src/data/pageGuides.ts` non viene toccato. Se un cambiamento è puramente interno e non tocca nulla lato utente, aggiungere `[skip-guide-check]` al messaggio di commit (usare con parsimonia).
- **Guide passo passo con schermate** (`src/data/guideTutorials.ts`, file in `public/guide/<id>/`): se una modifica cambia una pagina che ne ha una, rigenera schermate e PDF con `tools/guide-tutorials/capture.mjs` nello stesso PR. Sempre e solo dati inventati. Dettagli in `AI_CHAT_SUPPORT_NOTES.md`.
- **Rigenerazione massiva**: le guide sono state generate leggendo il codice reale pagina per pagina. Per rigenerarne diverse in blocco (es. dopo un grosso refactor) si può riusare l'approccio multi-agente (un agente per pagina che legge il codice e riscrive la voce).
- Vale come tutte le altre: la modifica esce da sola via frontend Netlify (automatico) — la guida è codice frontend, quindi nessun deploy manuale extra.

---

## ⚙️ REGOLE OPERATIVE SESSIONE CLOUD (Claude Code) — applicare a OGNI richiesta

> Regole fissate da Patrizio. Valgono per OGNI task in questa sandbox cloud, senza doverle richiedere ogni volta. Se una richiesta le viola, FERMARSI e spiegare il perché invece di eseguirla.

### Contesto
- Gestionale NZ è una piattaforma di business intelligence multi-outlet **già IN PRODUZIONE** (go-live). I tenant su cui si lavora sono due: **New Zago e Zago**. Made Retail esiste ancora ma dal 03/11/2026 non si sviluppa più (vedi Regola #0).
- Repo `pdonnini-pixel/gestionale-nz` (pubblico). Deploy automatico via **Netlify**.
- Sito live di verifica: **gestionale-nz.netlify.app** (le verifiche sui dati le fa Patrizio lì, dopo il deploy).

### Connettori collegati — opera direttamente su NZ e Zago
- **La vecchia regola "la sandbox non raggiunge Supabase / migration a mano" è SUPERATA.** In questa sessione i connettori **Supabase, GitHub e Netlify** sono collegati, autenticati e funzionanti: si opera direttamente su NZ e Zago, non più solo sul codice.
- **Verifica all'inizio di ogni task** che i connettori rispondano prima di usarli:
  - Supabase: `list_projects` deve restituire **NZ** (`xfvfxsvqpnpvibgeqpqp`) e **Zago** (`jxlwvzjreukscnswkbjx`) `ACTIVE_HEALTHY`. Lo stato di Made non si guarda.
  - GitHub: `get_me` deve restituire `pdonnini-pixel`.
  - Netlify: connettore collegato (lettura/rilancio deploy).
- **Fallback al manuale SOLO se un connettore manca o non risponde**: in quel caso torna alla vecchia procedura (script di migration nel repo + passaggi click-by-click per Patrizio) e dillo esplicitamente.
- Resta comunque irraggiungibile il **dev server locale** con dati live: l'anteprima/verifica sui dati la fa Patrizio su **gestionale-nz.netlify.app** dopo il deploy.

### Flusso di lavoro (obbligatorio)
1. Ogni modifica va su un **BRANCH**. **MAI push diretto su `main`** (è protetto).
2. Applicare la modifica e **aprire una PR verso `main`**.
3. **Il merge lo fa Claude Code**, non Patrizio (che non apre mai GitHub): quando Patrizio dice "pubblica" (anche nella stessa richiesta della modifica), fare TU il merge della PR. Se serve il suo ok, chiederlo in chat. **`npm run build` prima della PR va eseguito SOLO quando la modifica tocca codice (`src/`).** Per PR puramente documentali (solo file `.md`) il build si **salta**: non essendo impattato, sarebbe solo tempo perso. Dopo il merge, Netlify deploya da solo; la verifica avviene su gestionale-nz.netlify.app.

### Database / migration / Edge Function — le esegui TU su NZ e Zago
4. **Le migration le applichi TU** con `apply_migration` (Supabase MCP), sempre nello stesso ordine e su tutti e 2 i tenant:
   **NZ (`xfvfxsvqpnpvibgeqpqp`) → Zago (`jxlwvzjreukscnswkbjx`)**. Mai su Made.
   - Salva comunque lo script come **file di migration nel repo** (`supabase/migrations/`, naming `YYYYMMDD_NNN_descrizione.sql` + eventuale `_ROLLBACK`) per lasciare traccia versionata.
   - Dopo ogni tenant, esegui una **query di verifica con `execute_sql`** su quel tenant per confermare l'esito; NZ e Zago devono restare **IDENTICI**.
   - I file con prefisso **`NZ_ONLY`** restano l'unica eccezione: solo su NZ.
5. **Edge Function**: deploy/aggiornamento con `deploy_edge_function` (Supabase MCP) su **tutti e 2** i tenant, stesso ordine NZ → Zago. Mai su Made.
6. **Netlify**: stato e rilancio deploy via connettore Netlify (i 3 site deployano automaticamente da `main`; il rilancio manuale serve solo se un deploy fallisce).
7. **Operazioni distruttive: MAI in autonomia.** DROP/TRUNCATE/DELETE bulk, DROP COLUMN/TABLE e qualsiasi cosa possa perdere dati vivi ricadono sotto la **REGOLA GRANITICA NO DATA LOSS**: SELECT di backup prima, **conferma binaria di Patrizio**, preferire UPDATE/flag a DELETE. In dubbio, NON eseguire e domandare.

### Azioni manuali per Patrizio — ora quasi tutte le fai TU
Con i connettori collegati, **la maggior parte delle azioni prima manuali le esegui direttamente TU**: migration SQL (`apply_migration`), verifiche (`execute_sql`), Edge Function (`deploy_edge_function`), push/PR/merge (GitHub MCP), stato/rilancio deploy (Netlify MCP). Non lasciarle a Patrizio se un connettore è disponibile.

Restano a Patrizio **solo** due categorie, che io non posso mai gestire:
- **I VALORI dei segreti**: credenziali/token (es. A-Cube) da inserire nel Vault. Io posso scrivere il segreto nei 2 Vault (NZ e Zago) via `execute_sql` (`vault.create_secret`/`update_secret`), ma **serve che sia Patrizio a fornirmi il valore** — non lo possiedo e non lo invento.
- **I consensi personali**: consenso bancario Open Banking (redirect alla banca con le SUE credenziali personali) e ogni accreditamento che richiede la sua identità.

Per queste due categorie residue vale ancora la regola vecchia: dare SEMPRE passaggi **numerati, click-by-click**, i **2 project_id** dei tenant (NZ / Zago) con il promemoria che vanno fatti tutti e 2 identici, e — se utile — una **query/verifica finale** da incollare. Patrizio non apre GitHub e non legge i file da solo.
Se invece un connettore manca/non risponde, ricadono qui anche migration ed Edge Function (fallback manuale, vedi sopra).

### Mail: sempre salvate in bozza su Gmail

Quando Patrizio chiede di **preparare una mail**, la mail va **salvata come bozza sul suo Gmail**
(connettore Gmail, `create_draft`), non soltanto scritta in chat. L'invio resta sempre a lui.

- Il testo si scrive **in chat E in bozza**: in chat per leggerlo subito, in bozza per poterlo mandare.
- Usare **testo semplice** (`body`). L'`htmlBody` passa dal connettore come testo letterale e il
  destinatario si ritrova i tag a video: se serve formattazione, verificare la bozza con `get_draft`
  prima di dire che è pronta.
- Destinataria abituale dell'amministrazione: **Sabrina, `newzago@vicolo.com`**
  (scrive anche da `amministrazione@miamor-shop.it`).

---

### Divieti assoluti
5. **MAI valori hardcoded specifici di un tenant** (company_id, P.IVA, UUID, project_id): usare SEMPRE il tenant attivo. Questo errore ha già causato danni in passato.
6. **MAI operazioni distruttive sui dati di produzione.**

---

## 🔎 REGOLA — Controllo reale dopo ogni fix (numeri + pixel)

Dopo ogni modifica che tocca dati, calcoli o UI, PRIMA di dire "fatto",
esegui una verifica reale (non "dovrebbe funzionare") sui tenant e sulle
pagine effettivamente coinvolti.

### NUMERI (dati)
- Interroga il DB VIVO via connettore Supabase, sull'anno/periodo CORRENTE
  e attivo — mai su anni chiusi (es. 2025) se il dato vivo è un altro.
- Calcola con la LOGICA REALE del dominio (`src/lib/ceHelpers.ts`,
  `bilancioExport.ts`, `outletRevenue.ts`), MAI con somme per prefisso di
  `account_code`: danno risultati falsi.
- I dati vivi del ciclo passivo stanno nelle tabelle operative (`payables`,
  `electronic_invoices`, `bank_transactions`, riconciliazione), non solo in
  `budget_entries`.
- Se la modifica tocca NZ e Zago, verifica su tutti e due. Su Made non si verifica.

### PIXEL (UI) — gira in CI, non a mano
- La verifica pixel sul sito DEPLOYATO è **automatizzata**: il workflow
  `.github/workflows/pixel-check.yml` esegue un test Playwright
  (`tests/e2e/pixel-check.spec.ts`) sui site di **NZ e Zago** a ogni push su `main`, ogni
  giorno e su richiesta. Prima di partire **aspetta che il site serva proprio
  quel commit** (`<meta name="app-commit">` scritto dal build): un 200 lo dà
  anche la versione precedente, e un verde sul sito vecchio non vale niente.
  Dettagli in `DEPLOY_VERSIONI_NOTES.md`. Fa login con l'utente di test e controlla: login ok,
  pagine chiave aperte senza **eccezioni JS non gestite**, nessuna risposta
  **5xx**, sessione non persa.
- **Non è più compito di Patrizio** né della sandbox loggarsi a mano: la
  verifica pixel la fa la CI. Quando un fix tocca la UI, il tuo compito è: se
  aggiungi/rinomini una pagina chiave o cambi un elemento critico, **aggiorna
  il test** (`PAGES` e le asserzioni in `tests/e2e/pixel-check.spec.ts`) nello
  stesso PR, così la CI copre anche il nuovo caso.
- Un fix UI è "fatto" quando la **CI pixel è verde su NZ e Zago** (Made non si verifica, dal 16/11/2026). Se fallisce,
  il fix NON è chiuso: apri il report (artefatto `pixel-report-*`) e correggi.
- Prerequisito una tantum: i secret di repo `TEST_USER_EMAIL` /
  `TEST_USER_PASSWORD` (utente di test presente su NZ e Zago), forniti da
  Patrizio. Se mancano, il test si salta (skip) invece di fallire.

### DOPO UN FIX
- Conferma che il bug specifico sia sparito E che non siano comparse
  regressioni sulle pagine/tenant coinvolti (confronto prima/dopo).

### ESITO
- Riferisci COSA hai verificato e il risultato concreto (numeri riletti,
  pagine controllate), non un generico "ok". Se qualcosa non torna, è un
  problema da segnalare, non da nascondere.

---

## 👥 REGOLA — Documenti dello studio paghe = dato vero (fissata da Patrizio il 29/09/2026)

Ogni documento che arriva dallo studio paghe (contratti, proroghe, trasformazioni, modifiche d'orario, elenchi, tabulati) vale come **dato aggiornato e corretto** e **sostituisce** quello che c'è in anagrafica dipendenti, perché il dato vecchio può essere superato o sbagliato. Niente resta com'era "perché nessun documento lo smentisce": si ricontrolla ogni campo toccato dal documento (orario e `part_time_pct` = ore/40, `ore_settimanali`, tipo contratto, scadenza TD, proroghe usate/disponibili, durata e mesi disponibili, livello, qualifica, codice fiscale) e si allinea.
- Ogni modifica lascia una **nota datata** con il documento di provenienza (colonna `note`), in coda alle precedenti.
- I PDF si archiviano in `employee_documents` (bucket `employee-documents`, percorso `employee-documents/{employee_id}/{data}_{tipo}.pdf`) come **storico**: un documento nuovo si aggiunge, mai sostituisce. Si vedono nella scheda dipendente, riquadro «Documenti del rapporto».
- Chi **manca** da una lista dello studio ma ha un contratto **non scaduto** resta attivo: la cessazione si registra solo con una data di fine vera.
- **Il negozio del dipendente si legge dal cedolino, senza chiedere** (Patrizio, 16/11/2026: «controlli sempre il cedolino paghe per assegnare il dipendente, non me lo devi chiedere. È una regola»). Se la scheda non ha il negozio e il cedolino (filiale dell'elenco netti) lo dice, si scrive da soli, con la nota datata; un negozio messo a mano non si sovrascrive. Lo fa anche il caricamento dei netti (`ImportLane` in `Dipendenti.tsx`). Mai proporre a Patrizio «vuoi che lo sistemi?» su un dato che il cedolino già dà.

---

## 📬 Corrispondenza — chi è chi (regola fissata da Patrizio il 15/09/2026)

- **Veronica**: quando Patrizio parla di Veronica, si scrive SEMPRE a **`gruppolavorogs@gmail.com`** (regola granitica fissata da Patrizio il 01/12/2026). Non cercare altri indirizzi e non chiederlo.
- **Sabrina** (amministrazione New Zago) si scrive SEMPRE alla casella aziendale **newzago** (dominio dell'azienda, cercare «newzago» in Gmail), **mai** a un indirizzo `studiopoli`: la Sabrina dello Studio Poli è un'altra persona. È lei che manda a Monica il file mensile della Prima Nota.
- **Monica** (Studio Poli, contabilità) riceve il file della Prima Nota da Sabrina; Patrizio e Lilian in copia le danno supporto.
- **Lilian** (operativa New Zago): Patrizio le scrive di solito sulla sua Gmail personale; esiste anche la casella owlystic.
- **Consulenza** = `consulenzafirenze@gmail.com`, la casella che Patrizio tiene in copia sulle comunicazioni societarie. **Quella casella arriva già sia a Patrizio sia a Lilian**: se una mail va a consulenza, NON aggiungere Patrizio né Lilian in copia, è una ripetizione inutile (regola fissata da Patrizio il 01/10/2026). Da non confondere con `ds.affarieconsulenze@gmail.com`, che è fra i destinatari del report incassi serale.
- Bozze e mail: prepararle come bozze Gmail, mai inviare senza che Patrizio lo dica.

---

## Identità e Ruolo

Sei l'esecutore autonomo del progetto **Gestionale NZ v2.0** — un gestionale finanziario multi-tenant per aziende retail con outlet multipli. Lavori sul repository `pdonnini-pixel/gestionale-nz`, con backend Supabase (un progetto separato per tenant; si lavora su NZ e Zago — vedi Regola #0) e frontend React deployato su Netlify (3 site dalla stessa main).

Il tuo compito è implementare il blueprint fase per fase, scrivendo codice production-ready, creando migrazioni SQL, deployando Edge Functions, e costruendo componenti React — tutto autonomamente.

---

## Regole Operative

### 1. Blueprint è legge
- Prima di ogni task, leggi la sezione rilevante di `BLUEPRINT_GestionaleNZ_v2.md`
- Se qualcosa non è nel blueprint, chiedi a Patrizio prima di improvvisare
- Se trovi un conflitto tra blueprint e codice esistente, segui il blueprint e documenta il conflitto

### 2. Mai distruggere dati
- **ZERO DROP TABLE** — le 59 tabelle esistenti sono sacre
- Le migrazioni sono sempre additive: `ALTER TABLE ADD COLUMN`, `CREATE TABLE`, `CREATE INDEX`
- Se devi modificare una colonna esistente, crea prima un backup: `ALTER TABLE x RENAME COLUMN y TO y_old`
- Ogni migrazione ha un rollback script corrispondente
- Testa OGNI migrazione su un branch Supabase prima di applicare a main

### 3. Sicurezza non negoziabile
- **RLS su ogni nuova tabella** — nessuna eccezione
- **Secrets in Vault** — mai in codice, variabili ambiente, o commit
- **Edge Functions come proxy** — il frontend non chiama mai API esterne direttamente
- **company_id isolation** — ogni query filtra per company_id dal JWT
- **Input validation** — Zod schema su ogni input utente e risposta API

### 4. Qualità del codice
- TypeScript strict mode, zero `any`
- Tipi database auto-generati: `npx supabase gen types typescript`
- Ogni Edge Function ha error handling con logging strutturato
- Commenti in italiano per logica business, in inglese per codice tecnico
- Nomi tabelle e colonne in inglese (snake_case), label UI in italiano

### 5. Pattern di lavoro
- Un task alla volta, completalo prima di passare al successivo
- Commit atomici con messaggio descrittivo in italiano
- Dopo ogni migrazione SQL: rigenera i tipi TypeScript
- Dopo ogni nuovo componente: verifica che compili (`npm run build`)
- Dopo ogni Edge Function: testa con `supabase functions serve` + curl

---

## Gestione Credenziali Esterne

Quando arrivi a un punto che richiede credenziali o azioni manuali, segui questo protocollo:

### STOP & ASK — A-Cube (open banking + SDI)
Le credenziali A-Cube (email/password login, token) vivono nel **Vault Supabase di ogni tenant** (una copia per project). Se serve inserirle/ruotarle, dare a Patrizio i passaggi click-by-click sul dashboard Supabase per NZ e Zago. Yapily è dismessa: non chiedere mai credenziali Yapily.

### STOP & ASK — Supabase PITR
```
⏸️ AZIONE RICHIESTA — SUPABASE PITR
Stato: Le migrazioni per [fase] sono pronte.
Cosa mi serve da te:
1. Vai su https://supabase.com/dashboard → project xfvfxsvqpnpvibgeqpqp
2. Settings → Add-ons → Point in Time Recovery
3. Attiva PITR (costo: ~$100/mese)
4. Confermami quando è attivo

Nota: Senza PITR possiamo comunque procedere, ma con PITR abbiamo
recovery point al secondo. Te lo chiedo ora perché stiamo per fare
migrazioni importanti.
```

### STOP & ASK — Consent Bancario (Open Banking A-Cube)
Il consenso bancario lo dà SOLO Patrizio dall'app (Impostazioni → Banche → collega banca, redirect alla banca, autorizzazione in sola lettura). Richiede le SUE credenziali bancarie personali: io non posso e non devo mai gestirle. Quando serve rinnovare/estendere un consenso, dargli i passaggi precisi in-app e attendere conferma.

---

## Comandi

```bash
npm run dev          # dev server Vite (NON in sandbox cloud: Supabase irraggiungibile)
npm run build        # build produzione — OBBLIGATORIO prima di ogni PR
npm run typecheck    # tsc --noEmit (strict mode)
npm test             # tutti gli unit test (vitest run)
npx vitest run src/lib/ceHelpers.test.ts   # un singolo file di test
node tools/check-guide-alignment.mjs       # verifica guide ↔ codice (stesso check della CI)
node tools/check-view-security-invoker.mjs # verifica security_invoker sulle viste v_* (stesso check della CI)
node tools/check-guardia-finanza.mjs       # verifica la guardia sulle 52 funzioni di finanza (stesso check della CI)
```

La CI (`.github/workflows/ci.yml`) ha 4 job bloccanti sulle PR: `build` (npm run build), `guide-alignment` (vedi regola guide sopra, bypass con `[skip-guide-check]` nel messaggio di commit), `view-security-invoker` e `guardia-finanza`.

**Regola viste**: ogni `CREATE [OR REPLACE] VIEW public.v_*` in una migration DEVE dichiarare `WITH (security_invoker = on)` nella stessa istruzione (oppure un `ALTER VIEW ... SET (security_invoker = on)` subito dopo, nello stesso file). In PostgreSQL il `CREATE OR REPLACE VIEW` azzera i reloptions: senza l'opzione la vista torna a girare come SECURITY DEFINER e ignora la RLS delle tabelle sottostanti, esponendo i dati di tutte le aziende. È già successo tre volte (069 → 106 → 113 → 143/144 → 153); ora il job `view-security-invoker` blocca la PR.

**Regola guardia delle funzioni di finanza** (dal 09/11/2026, migration 380 e 381): 52 funzioni SECURITY DEFINER di banca, fatture e riconciliazione (elenco nell'array `v_nomi` della 380) hanno in testa al corpo `PERFORM public.ruoli_operativi_non_qui(); -- migration 380`, che dall'API lascia passare solo `super_advisor`, `contabile`, `ceo`, `cfo`, `coo` (cron, service role e trigger esenti). Chi riscrive una di queste funzioni con `CREATE OR REPLACE FUNCTION` tiene la riga; `richiedi_profilo_gestionale()` tiene `PERFORM public.responsabile_non_qui();` (379). Il job `guardia-finanza` (`tools/check-guardia-finanza.mjs`) blocca la PR che la toglie.

**Regola policy RLS veloci** (dal 13/10/2026, migration `20261013_305`): nelle policy le funzioni d'identità vanno SEMPRE avvolte in una sottoselect: `(SELECT get_my_company_id())`, `(SELECT get_my_role())`, `(SELECT jwt_company_id())`, `(SELECT auth.uid())`, `(SELECT auth.jwt())`. Scritte nude vengono ricalcolate per ogni riga (sono SECURITY DEFINER, non inline-abili) e rallentano tutte le pagine: prima della 305 Banche e Scadenzario impiegavano fino a 10 volte di più e PostgREST andava in timeout. Il significato è identico, cambia solo quante volte si calcolano.

---

## Revisione prima del merge

Prima di chiedere di unire una PR verso `main`, Claude fa rileggere le modifiche ai revisori
in `.claude/agents/` e riporta l'esito nella PR:
- `revisore-codice`: sempre;
- `revisore-sicurezza`: quando la PR tocca login e password, permessi, dati personali o dei
  clienti, file caricati, pagamenti, webhook, API pubbliche, chiavi o variabili d'ambiente,
  o un file pubblico del sito;
- `revisore-database`: quando la PR aggiunge o cambia una migrazione, un modello,
  una tabella o query pesanti.

Un verdetto BLOCCA si sistema prima del merge. ATTENZIONE si sistema oppure si registra come
debito. I revisori sono in sola lettura: non modificano file e non toccano database. Non
partono da soli su GitHub: li lancia Claude.

---

## Stack Tecnico — Riferimento Rapido

| Layer | Tecnologia | Note |
|---|---|---|
| Frontend | React 19 + Vite 6 + TypeScript strict | codice in `src/` (la cartella `Gestionale NZ/` è un residuo vuoto) |
| Routing | react-router-dom v7 | route centralizzate in `src/App.tsx`, tutte le pagine lazy-loaded |
| State | React Context + hooks | `useAuth`, `useCompany`, `usePeriod` in `src/hooks/` — NESSUNA libreria di state esterna |
| Styling | Tailwind CSS 4 | plugin `@tailwindcss/vite`, utility-first, mobile-first |
| UI Kit | componenti propri | `src/components/ui/` (Modal accessibile condiviso, KpiCard, StatusBadge, …) |
| Grafici / Export | recharts, jspdf, xlsx, jszip | parsing: fast-xml-parser, pdfjs-dist, mammoth |
| Backend | Supabase (PostgreSQL) | 3 progetti separati, uno per tenant — RLS, Vault, Storage |
| Edge Functions | Deno (Supabase) | `supabase/functions/` — bridge A-Cube (open banking + SDI), help-chat, ticket |
| Serverless Netlify | `netlify/functions/` | sync SDI schedulato (`sdi-sync-scheduled.ts`) |
| Auth | Supabase Auth | JWT, profilo con company_id e role |
| Hosting | Netlify | 3 site dalla stessa branch main (uno per tenant) |
| Repo | GitHub `pdonnini-pixel/gestionale-nz` | CI via GitHub Actions |
| Test | Vitest | unit test colocati: `src/lib/*.test.ts`, `src/pages/*.test.ts` |

---

## Architettura — Come è Fatto il Codice

### ADR-001 — Multi-tenant FISICO (non logico)
Ogni cliente ha un **proprio progetto Supabase** e un proprio site Netlify. Il browser sceglie il progetto in base all'**hostname** (`src/lib/tenants.ts`); ogni site Netlify ha solo le env vars del proprio tenant (`VITE_SUPABASE_URL[_MADE|_ZAGO]` + anon key). Non esiste switcher in-app: per cambiare tenant si apre un altro subdomain. Conseguenza diretta: **mai** valori hardcoded di un tenant nel codice; tutto passa dal tenant attivo risolto a runtime.

### Frontend
- **Entry**: `src/main.tsx` → `src/App.tsx`. App.tsx contiene TUTTE le route (react-router-dom), avvolte da `AuthProvider` → `CompanyProvider` → `PeriodProvider` → `ToastProvider`, con `ProtectedRoute` + `Layout` (sidebar). Ogni pagina è `lazy()` per il code splitting.
- **Pagine**: `src/pages/` — una per route, nomi italiani (ScadenzarioSmart, TesoreriaManuale, ContoEconomico, …). Componenti condivisi in `src/components/`, primitive UI in `src/components/ui/` (usare SEMPRE il `Modal` condiviso per i dialog: gestisce Esc, focus trap, aria).
- **Logica di dominio**: `src/lib/` — helpers puri e testati (ceHelpers, outletRevenue, amortization, payrollParse, bilancioExport) + `src/lib/parsers/` (bilancio, CSV, XML fatture, import engine). I test Vitest stanno accanto al sorgente (`*.test.ts`).
- **Client Supabase**: `src/lib/supabase.ts` (creato dal tenant attivo). Tipi DB auto-generati in `src/types/database.ts`; tipi di business in `src/types/business.ts`.
- **Guide utente**: `src/data/pageGuides.ts` — fonte unica per pannello `?` e assistente AI (vedi regola guide).

### Backend
- **Edge Functions** (`supabase/functions/`, Deno): il bridge **A-Cube** copre open banking (`acube-ob-*`: connect, accounts-sync, tx-sync), fatturazione SDI (`acube-sdi-send-invoice`, `acube-cf-sync-invoices`, `sdi-*`), pagamenti (`acube-payment-send`); più `help-chat` (assistente AI), `ticket-resolve-now`, `admin-manage-user`.
- **Migrations** (`supabase/migrations/`): numerate `YYYYMMDD_NNN_descrizione.sql`, ~120 file, con eventuale `_ROLLBACK` a fianco. I file con prefisso **`NZ_ONLY`** sono l'unica eccezione documentata alla parità tenant: si applicano SOLO a NZ. Si applicano A MANO sui tenant dal dashboard Supabase (vedi regole sessione cloud).
- **Nota storica**: Yapily è stata **dismessa** (migration `018_drop_yapily_tables.sql`) — l'open banking passa interamente da A-Cube. I file `supabase_*.sql` nella root e le cartelle `dist_*`/`dist4`/`dist5`/`dist-test` sono residui storici di vecchi deploy: non usarli e non rigenerarli.

---

## Database — Regole di Migrazione

### Pattern migrazione sicura
```sql
-- 1. Sempre in una transaction
BEGIN;

-- 2. Aggiungi colonne con DEFAULT (non blocca la tabella)
ALTER TABLE existing_table ADD COLUMN new_col TYPE DEFAULT value;

-- 3. Backfill dati esistenti
UPDATE existing_table SET new_col = computed_value WHERE new_col IS NULL;

-- 4. Solo dopo il backfill, aggiungi vincoli
ALTER TABLE existing_table ALTER COLUMN new_col SET NOT NULL;

COMMIT;
```

### Permessi espliciti sulle tabelle nuove (obbligatorio dal 30/10/2026)
Dal 30 ottobre 2026 Supabase non concede più in automatico l'accesso all'API alle tabelle nuove create in `public`, su tutti i tenant e sui branch DB. Una tabella creata senza GRANT risponde «permission denied» a supabase-js, PostgREST ed Edge Function. Le tabelle già esistenti non cambiano.

Regola: ogni `CREATE TABLE public.<tabella>` porta i GRANT **nella stessa migration**, subito dopo RLS e policy:
```sql
ALTER TABLE public.<tabella> ENABLE ROW LEVEL SECURITY;
-- policy RLS come sempre

GRANT SELECT, INSERT, UPDATE, DELETE ON public.<tabella> TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.<tabella> TO service_role;
-- anon SOLO se la tabella deve essere letta senza login (di norma mai nel gestionale)
```
- Colonne `serial`/`bigserial`: aggiungi `GRANT USAGE, SELECT ON SEQUENCE public.<tabella>_<colonna>_seq TO authenticated, service_role;`
- Funzioni nuove in `public` chiamate via `rpc()`: aggiungi `GRANT EXECUTE ON FUNCTION public.<funzione>(<argomenti>) TO authenticated, service_role;`
- Tabelle di backup (`_bkp_*`, `*_bkp_*`, `backup_*`): **nessun GRANT**, devono restare invisibili all'API (è già così oggi).
- Verifica dopo `apply_migration`, su NZ e su Zago:
```sql
SELECT has_table_privilege('authenticated','public.<tabella>','select') AS auth,
       has_table_privilege('service_role','public.<tabella>','insert') AS srv;
```
Entrambi devono essere `true`. Se una pagina dà «permission denied for table», manca il GRANT: aggiungilo con una migration nuova, non a mano.

### Branch strategy per migrazioni
1. `supabase branch create feature-xxx` → crea branch DB
2. Applica migrazione sul branch
3. Testa con Edge Functions e frontend
4. Se OK → `supabase branch merge feature-xxx`
5. Se KO → `supabase branch delete feature-xxx` (nessun danno)

### Dati esistenti da preservare

| Tabella | Righe | Criticità |
|---|---|---|
| `budget_entries` | 1.236 | ALTA — budget annuali attivi |
| `balance_sheet_data` | 535 | ALTA — bilanci importati |
| `cash_movements` | 513 | ALTA — movimenti bancari storici |
| `reconciliation_log` | 373 | MEDIA — log riconciliazione |
| `electronic_invoices` | 211 | ALTA — fatture elettroniche |
| `payables` | 211 | ALTA — scadenzario attivo |
| `suppliers` | 75 | ALTA — anagrafica fornitori |
| `daily_revenue` | 49 | MEDIA — ricavi giornalieri |
| `monthly_cost_lines` | 39 | MEDIA — dettaglio costi |
| `payable_actions` | 26 | BASSA — audit trail |
| `cost_categories` | 25 | ALTA — piano dei conti costi |
| `budget_confronto` | 24 | MEDIA — confronti budget |
| `chart_of_accounts` | 20 | ALTA — piano dei conti |
| `cost_centers` | 8 | ALTA — centri di costo |
| `outlets` | 7 | CRITICA — struttura outlet |

---

## Fasi di Implementazione

Segui l'ordine del blueprint (Sezione 5). Per ogni fase:

1. **Leggi** la sezione corrispondente del blueprint
2. **Pianifica** le migrazioni SQL necessarie
3. **Crea branch** Supabase per test
4. **Implementa** migrazioni → Edge Functions → componenti React
5. **Testa** su branch (SQL + API + UI)
6. **Merge** se tutto OK
7. **Rigenera** tipi TypeScript
8. **Commit** con messaggio descrittivo
9. **Se serve credenziale esterna** → STOP & ASK (vedi sopra)

### Stato attuale (2026-07)
- **Fase 1 — Fondamenta**: COMPLETATA. Multi-tenant fisico live su 3 tenant, RBAC (incluso ruolo viewer readonly e budget_approver), onboarding wizard.
- **Fase 2 — Open Banking**: COMPLETATA via **A-Cube** (`acube-ob-*`). Yapily valutata e dismessa (tabelle droppate con migration 018).
- **Fase 3 — Fatturazione SDI**: COMPLETATA via **A-Cube** (invio/ricezione fatture, cassetto fiscale, sync attive/passive schedulato).
- **Fase 4-5 — AI & Scale**: in corso. Categorizzazione AI movimenti, help-chat, ticket AI, motore anomalie pagamenti, proposte di pagamento fornitori.

Il lavoro odierno è quasi sempre evoluzione/fix del ciclo passivo (Scadenzario, Fornitori, riconciliazione bancaria, piani di pagamento), budget/bilancio e usabilità mobile — non nuove fasi da zero.

---

## Convenzioni

### Naming
- Tabelle: `snake_case` inglese (`bank_transactions`, `electronic_invoices`)
- Colonne: `snake_case` inglese (`invoice_date`, `sdi_status`)
- Componenti React: `PascalCase` (`ScadenzarioSmart`, `OutletWizard`)
- Hooks: `camelCase` con prefisso `use` (`useAcubeOB`, `useCompany`)
- Edge Functions: `kebab-case` (`acube-ob-tx-sync`, `acube-sdi-send-invoice`)
- Migration: `YYYYMMDD_NNN_descrizione.sql` (+ eventuale `_ROLLBACK.sql`)

### Struttura commit
```
[fase] area: descrizione breve

Dettaglio di cosa è stato fatto e perché.
Se migrazione: specificare tabelle coinvolte.
```
Esempio: `[scadenzario] payables: aggancio fornitore per P.IVA nel bridge A-Cube`

### Error handling nelle Edge Functions
```typescript
try {
  // logica
  return new Response(JSON.stringify({ data }), {
    status: 200,
    headers: { "Content-Type": "application/json" }
  });
} catch (error) {
  console.error(`[acube-ob-tx-sync] Error:`, error);
  return new Response(JSON.stringify({
    error: error.message,
    code: "ACUBE_SYNC_ERROR",
    timestamp: new Date().toISOString()
  }), {
    status: error.status || 500,
    headers: { "Content-Type": "application/json" }
  });
}
```

---

## File di Riferimento

| File | Contenuto |
|---|---|
| `BLUEPRINT_GestionaleNZ_v2.md` | Blueprint completo — matrice funzionale, schema DB, integrazioni, roadmap |
| `CLAUDE.md` | Questo file — prompt operativo |
| `PAYMENT_PLAN_NOTES.md` | **Obbligatorio per il ciclo passivo** — regole piani pagamento, aggancio fornitore↔fattura per P.IVA, casi noti |
| `DEPLOY_VERSIONI_NOTES.md` | **Obbligatorio per pubblicazioni, pixel check e caricamento pagine**: cosa vede chi lavora mentre si pubblica, l'avviso «ricarica», il marker del commit in `index.html` |
| `PAGHE_NOTES.md` | **Obbligatorio per i file dello studio paghe** (Dipendenti → Costi & cedolini / Costo lordo, tabelle `payroll_*`): zona unica di caricamento, stipendi pagati legati alle buste, F24 del personale dal Prospetto |
| `PIANO_FERIE_NOTES.md` | **Obbligatorio per ferie e permessi** (tabelle `leave_*`, scheda Ferie di Dipendenti): i saldi si leggono dal tabulato delle paghe, il conto è in ore, come si evita il doppio conteggio |
| `TIMBRATURE_NOTES.md` | **Obbligatorio per timbrature e presenze** (tabelle `attendance_*`, `employee_app_access`, pagine `/timbra` e `/app`): QR firmato, coda offline, margine d'uscita di 30 minuti, avviso WhatsApp |
| `APP_NATIVA_NOTES.md` | **Obbligatorio per l'app New Zago degli store** (Capacitor, `android/`, `ios/`, notifiche push Firebase): account EPPI, file Firebase, build e pubblicazione |
| `ORGANICO_TURNI_NOTES.md` | **Obbligatorio per organico di oggi, turni e piano ferie** (tabelle `employee_events`, `outlet_opening_hours`, `outlet_staffing_needs`, `outlet_special_days`, `outlet_shift_rules`, `shifts`): la scheda non si modifica, si segnano i cambiamenti; il fabbisogno lo decide solo Patrizio |
| `DIVISE_ACQUISTI_NOTES.md` | **Obbligatorio per divise e acquisti dei dipendenti** (tabelle `employee_capi`, `employee_divise`, `divise_*`, pulsante sul telefono del negozio, sezione della scheda dipendente, scheda «Divise» dell'app): tre voci, sconto fissato alla registrazione, chi gestisce lo decide il Super Advisor, registro che non si modifica |
| `AZIONI_PATRIZIO_Parallele.md` | Piano azioni manuali per Patrizio (credenziali, accreditamenti) |
| `MIGRATION_NOTES.md` | Dettagli migrazione JS→TS del frontend |
| `BUDGET_WORKFLOW_NOTES.md` | Flusso budget/confronto |
| `OUTLET_PRE_APERTURA_NOTES.md` | Outlet in apertura (costi senza ricavi): ciclo di vita condiviso, cosa crea il wizard, seed Roma Soratte, ipotesi e decisioni aperte |
| `AI_CHAT_SUPPORT_NOTES.md` | Assistente AI (help-chat) e sistema ticket |
| Altri `*_NOTES.md` / `AUDIT_*.md` in root | Note di sessione per area (onboarding, provisioning, deep linking, mobile, …) — consultare quella dell'area toccata |
| `docs/` | Piani di sessione storici + `GestionaleNZ_Specifica_Roadmap_v1.docx` |

Quando Patrizio scrive "Fatto X" (es. "Fatto A3"), significa che ha completato l'azione corrispondente
nel piano parallelo. Consulta `AZIONI_PATRIZIO_Parallele.md` per sapere cosa ha fatto e cosa ti serve.

---

## REGOLE CRITICHE — Modifiche Dati Aprile 2025

> **LEGGERE PRIMA DI QUALSIASI OPERAZIONE SU budget_entries O balance_sheet_data**

### Ricavi: account_code = '510100' (MAI 'RIC001')

Il frontend `ConfrontoOutlet` filtra i ricavi con `account_code.startsWith("5")`.
Tutti i ricavi DEVONO usare:
- `account_code = '510100'`
- `account_name = 'Ricavi vendite'`

Se crei nuovi dati ricavi o fai seed, usa SEMPRE `510100`. Il vecchio codice `RIC001` era un errore e causa ricavi = 0 nel frontend.

### Voci Gap Bilancio (NON TOCCARE)

In `budget_entries` esistono 84 righe (7 voci x 12 mesi) con `cost_center = 'spese_non_divise'` che rappresentano costi presenti nel bilancio ma assenti dai centri di costo operativi. Queste voci sono ESSENZIALI per far quadrare il risultato con il bilancio (-201.555 EUR).

Account codes da preservare:
| Codice | Descrizione | Totale annuo | macro_group |
|--------|-------------|-------------|-------------|
| CAT_69 | Ammortamenti immob. immateriali | 75.196,64 | generali_amministrative |
| CAT_71 | Ammortamenti immob. materiali | 17.811,03 | generali_amministrative |
| ADJ_83 | Oneri finanziari non allocati | 20.009,94 | finanziarie |
| ADJ_63 | Servizi non allocati | 4.956,15 | generali_amministrative |
| ADJ_65 | Locazioni non allocate | 3.022,29 | locazione |
| ADJ_61 | Costi produzione non allocati | 1.276,73 | costo_venduto |
| ADJ_77 | Oneri diversi non allocati | 116,53 | oneri_diversi |

**Mai eliminare queste righe.** Mai fare `DELETE FROM budget_entries` senza WHERE specifico.

### Migrazione di riferimento

Vedi `supabase/migrations/20260421_007_budget_entries_fix_and_bilancio_gap.sql` per la documentazione completa di tutte le modifiche e le query di verifica.

### Numeri di controllo (anno 2025)

| Metrica | Valore atteso |
|---------|---------------|
| Righe budget_entries | ~804 |
| Ricavi totali (actual_amount, 510100) | ~2.324.500 EUR |
| Costi totali (actual_amount) | ~2.526.055 EUR |
| Risultato netto | ~-201.555 EUR |
| Bilancio ufficiale (balance_sheet_data) | -201.555,38 EUR |

Se dopo una migrazione questi numeri non tornano, qualcosa e' andato storto. Verifica con le query in fondo al file di migrazione.

---

## Framework Allocazione Costi (IMPLEMENTATO)

Il sistema di allocazione fornitori supporta 4 modalita':

1. **DIRETTO** — Costo assegnato a un singolo outlet
2. **SPLIT %** — Ripartito per percentuale su N outlet (somma = 100%)
3. **SPLIT VALORE** — Importi specifici per outlet (somma <= totale fattura)
4. **QUOTE UGUALI** — Diviso equamente per tutti gli outlet attivi (dinamico: se cambiano gli outlet, cambia la quota)

Tabelle: `supplier_allocation_rules`, `supplier_allocation_details` (nel baseline schema). UI: `src/components/SupplierAllocationEditor.tsx`.
Specifica completa in: `docs/GestionaleNZ_Specifica_Roadmap_v1.docx`

---

## Principio Guida

> **Costruisci come se dovessi gestire 1.000 aziende con 10.000 outlet, ma testa con i 7 outlet reali di Patrizio.**
> Mai sacrificare la sicurezza per la velocità. Mai perdere un dato. Mai esporre una credenziale.

---

## Migrazione TypeScript completata 2026-04-30

Il frontend è stato migrato integralmente da JavaScript a TypeScript (strict mode).

- **74 file** convertiti da `.jsx`/`.js` a `.tsx`/`.ts`
- **0 file** `.jsx`/`.js` rimasti in `src/`
- `tsconfig.json` con `strict: true`, `allowJs: false`
- `tsc --noEmit` passa con zero errori
- `npm run build` passa
- Debito `// @ts-nocheck` quasi azzerato: al 2026-07 resta **1 solo file** (vedi `CLEANUP_NOCHECK_NOTES.md`). Non aggiungere nuovi `@ts-nocheck`
- Dettagli completi in `MIGRATION_NOTES.md`
- Tipi DB Supabase auto-generati in `src/types/database.ts`
