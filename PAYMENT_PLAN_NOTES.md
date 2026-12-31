> ## «Chiusa a mano» non vale per le compensazioni (30/12/2026)
>
> `closed_manually` è acceso sia quando una persona chiude una scadenza sia quando la chiude una nota
> di credito. Lo Scadenzario scriveva «A mano · Patrizio» in tutti e due i casi. Ora
> `src/lib/compensazioneNc.ts` guarda i legami `applied` di `payable_credit_note_links`: se coprono al
> centesimo il pagato, l'etichetta è «Compensata con NC …» o «Usata sulla fattura …», senza nome.
> - Solo etichetta: flag, importi e calcoli non cambiano. La Prima Nota non è toccata.
> - Anche la scheda contabile del fornitore: `descrizioneCompensazione` scrive i numeri dei documenti,
>   solo se le quote coprono tutto l'importo della riga; altrimenti resta la dicitura di prima.
> - Una nota divisa in rate va in AVERE solo per le rate chiuse o usate (`creditoConsumato`), il resto
>   e' credito disponibile. Prima bastava una rata chiusa e andava tutto il lordo: GRUPPO FB 6191,
>   MIAN 194 e 171, S.B.A. 157NC2026, debito gonfiato in tutto di 6.246,46 €.
>   Debito noto: in una nota a rate con una rata chiusa, un'altra rata con solo `bank_transaction_id` o
>   solo `payment_date` risulterebbe credito residuo. Al 30/12/2026 non ce n'e' nessuna.
> - Una rata di nota agganciata a un addebito RiBa senza legame con la fattura e' «usata nell'addebito
>   di banca del …» (GRUPPO FB 3797, 4307, 4336; MIAN 114, 115, 120). Nota e fattura con lo stesso
>   numero sono due documenti, nel partitario e nell'elenco fatture (FUTURA «1», `chiaveDocumento`).
> - Restano «chiusa a mano» le note chiuse senza nessun legame: il gestionale non sa su quale fattura.
> - Chi scrive da una sessione passa `p_operator = 'Claude Code su richiesta di Patrizio'`, mai il solo
>   nome di Patrizio (corretto nel registro con la `NZ_ONLY_20261230_645`).

> ## L'Excel degli effetti RiBa letto come estratto conto (30/12/2026)
>
> Patrizio: «la nota di credito 250 la vedo ancora aperta, come mai?». L'Excel MPS «Effetti -
> Disposizioni» (una riga per effetto, piu' distinte insieme) porta il titolo solo nel **nome del
> file**: il classificatore non lo riconosceva, chiedeva il conto e lo applicava come estratto.
> Risultato: 27 entrate finte per 230.900,41 € e nessun abbinamento.
> - Ora si riconosce dalle **colonne** (`leggiElencoEffetti` in `src/lib/documentiBanca.ts`) prima
>   di provare a leggerlo come estratto. La scadenza e' «Esecuzione», non «Creazione».
> - Nasce **una sola** `riba_distinte` per file, non una per numero: gli addebiti «effetti ritirati»
>   raggruppano effetti di distinte diverse, e con piu' distinte nella finestra
>   `try_match_riba_effetti_da_distinta` rinuncia (`piu_distinte`). I numeri stanno in `note`
>   («Distinte MPS: …») e servono a non registrare due volte la stessa distinta, da Excel o da PDF.
> - Dati: `NZ_ONLY_20261230_640`. Tolti i 27 movimenti (copia in `_bkp_640_*`), registrata la
>   distinta (22 effetti legati, 5 da comporre), corretta la nota 1/250 di DISTRIBUZIONE 93 da
>   369,99 a **369,66** come la fattura elettronica: era lo scarto di 33 centesimi.
> - **Quattro dei cinque composti il 30/12** (`NZ_ONLY_20261230_641`, Patrizio): MIAN, GRUPPO FB, TANESINI
>   e S.B.A. MIAN e GRUPPO FB scalano le note in **tre** rate (194 e 6191), S.B.A. in **due** (157). Il
>   centesimo dell'arrotondamento va sulla rata che fa tornare l'effetto: l'aggancio dell'addebito non
>   accetta scarti.
> - **SHINE 34.114,25 composto dal suo scadenzario del 30/12** (`NZ_ONLY_20261230_646`): i 3.123,20 che
>   mancavano erano la prima di **tre rate** della 1942/26 (311,10) e della 2075/26 (2.812,10), da noi
>   accorpate al 31/01. Rimesse a tre rate (31/12, 31/01, 28/02). La scheda SHINE dice «90 gg in un'unica
>   scadenza», ma alcune fatture le incassa in tre: decide il suo scadenzario. La **2174/26** (4.863,53)
>   e' in una rata al 28/02: da controllare sull'effetto di gennaio.
> - **MIAN**: il suo scadenzario del 30/12 ha gli stessi 19 documenti della 641 e lo stesso totale;
>   cambiano solo centesimi fra una rata e l'altra (194 a 1.063,95, compensato da 948, 1193, 1229, 1235).
> - **S.B.A., tre centesimi allineati** (`NZ_ONLY_20261230_647`): 1095, 1111 e 965 dividono in due con il
>   centesimo sull'altra rata. Ora i 27 effetti tornano tutti esatti. La 965 r1, gia' pagata, passa a
>   4.087,91: a novembre la banca aveva preso 11.083,94.

> ## Il fornitore che in banca ha un altro nome: le insegne (27/12/2026)
>
> Patrizio: «insegna al gestionale che Ferramenta Soldi è Poggesi». Migration `20261227_615` (NZ e
> Zago) e `NZ_ONLY_20261227_616`. La banca scrive l'insegna, la fattura la ragione sociale e «contanti».
> - `suppliers.insegne` (text[]) tiene i nomi in banca. Per insegnarne un altro basta scriverlo lì:
>   non c'è ancora un campo a video.
> - `rerun_insegne_reconciliation()`, ogni mattina in `run_daily_reconciliation`: somma le spese
>   libere fatte a quel nome (POS, bonifici, righe degli estratti carta) dal primo del mese della
>   fattura a 5 giorni dopo, e chiude solo se **una sola** combinazione torna al centesimo.
> - L'insegna si cerca come **frase intera**: con la singola parola «ferramenta» si aggancerebbe
>   qualunque ferramenta. Per questo `fn_text_overlap` e `supplier_confirmed_in_text` non la leggono.
> - Riprende i POS già chiusi come «non-fornitore: carte»; mai fatture chiuse a mano, in distinta o
>   già legate a un movimento.
> - Se la spesa potrebbe essere di un'altra fattura aperta dello stesso fornitore non sceglie. Il
>   controllo e' pero' **stretto** (rilievo del revisore, 28/12/2026): guarda un'altra fattura aperta
>   di importo uguale, oppure uguale a una singola spesa scelta, non alla somma di piu' spese. Con
>   fattura A da 50 e fattura B da 35, e spese da 30, 20 e 15, il motore da' 30+20 ad A senza
>   accorgersi che 20+15 farebbe B. Fino a oggi non e' mai capitato (un fornitore con due fatture
>   aperte insieme e le spese che compongono tutte e due), ma e' il primo punto da stringere se
>   succede.
> - Un movimento `pending` vale solo dopo 10 giorni e senza gemello contabilizzato (19 su NZ non sono
>   mai passati a `booked`). L'UPDATE scrive `status = 'pagato'` di proposito: senza, su una MP01
>   aperta `fn_payable_auto_debit` rimette «contanti».
> - Prova: le otto Poggesi riportate ad «aperta, contanti» si richiudono tutte come nelle
>   correzioni a mano 611, 612 e 614.
>
> **Debiti noti, da sistemare con una migration quando se ne tocca un'altra volta il codice**
> (rilievi dei revisori del 28/12/2026, su codice gia' vivo):
> - Il **secondo ciclo** della funzione, quello che appoggia la fattura all'addebito mensile della
>   carta, non esclude `closed_manually` e sta **fuori** dal blocco `EXCEPTION` del primo: un errore
>   li' annullerebbe l'intero giro quotidiano, con tutti gli altri motori. Nessun errore concreto
>   individuato, ma la protezione va messa.
> - Finche' l'addebito mensile non arriva, l'abbinamento vive solo sulla riga della carta e **non
>   nasce nessuna riga in `reconciliation_log`**: in quella finestra l'annullo da Tesoreria, che
>   parte proprio da quelle righe, non lo raggiunge.
> - Il **rollback** toglie la funzione e la chiamata, ma le fatture gia' chiuse dal motore **restano
>   chiuse**: per riaprirle servono le correzioni a mano, una per una.
> - `NZ_ONLY_20261223_611` porta un numero gia' usato su `main`
>   (`20261223_611_mese_chiuso_turni_prova`). E' gia' applicata e il «611» e' scritto nelle note sul
>   database: si lascia com'e', qui resta la traccia.
> - **Annullare l'abbinamento dalla Tesoreria non libera la riga della carta**:
>   `undo_reconcile_movement` riapre la fattura e libera il movimento ma non azzera
>   `card_transactions.payable_id`. La fattura torna aperta, il motore la salta per sempre (le righe
>   gia' legate le esclude) e quella spesa non torna disponibile per un'altra fattura. Misurato il
>   28/12/2026 su NZ e Zago: **zero** righe di carta agganciate a una fattura non pagata, quindi oggi
>   non e' mai capitato. Query di controllo:
>   `SELECT ct.id FROM card_transactions ct JOIN payables p ON p.id = ct.payable_id WHERE p.status::text <> 'pagato';`
> - **Pagamento misto conto piu' carta**: la fattura prende il movimento di conto e il secondo ciclo
>   cerca solo `bank_transaction_id IS NULL`, quindi la quota pagata con la carta non si appoggia mai
>   all'addebito mensile e in `reconciliation_log` manca il suo `applied_amount`. Stessa cosa con
>   spese su due estratti non ancora addebitati: si lega il primo addebito e il secondo si salta. La
>   correzione sarebbe partire dalle righe di carta che non hanno ancora una riga di log per la
>   coppia (addebito, fattura).
>
> **Verificato sul vivo il 28/12/2026** (NZ e Zago): `anon` e `authenticated` non possono eseguire
> ne' `rerun_insegne_reconciliation()` ne' `run_daily_reconciliation()`; il testo delle due funzioni
> e' identico sui due tenant (md5 `6abc2a8c…` e `55b640ac…`); `_bkp_614_poggesi` contiene esattamente
> **4** righe `payables`, le quattro della correzione, quindi il rollback non tocca altro; su Zago
> nessun fornitore ha insegne, percio' li' il motore non fa niente.

> ## RiBa da ottobre 2025 a luglio 2026: addebiti riconciliati ma scadenze «a mano» (04/12/2026)
>
> `NZ_ONLY_20261204_564` (gia' eseguita, il file e' la traccia). I 29 addebiti MPS «effetti
> ritirati» di quel periodo erano stati ricostruiti dalle distinte il 04/09/2026 e segnati
> riconciliati, con la nota degli effetti, senza legare le rate: lo Scadenzario mostrava
> «Chiusa a mano» anche dove l'estratto c'era. Il motore (`try_match_riba_effetti_da_distinta`)
> non riprende un addebito gia' riconciliato. Agganciate 95 rate (86 effetti) dove una sola
> composizione torna entro 2 centesimi; le altre restano chiuse a mano, elenco e motivo in
> `_bkp_riba_aggancio_proposte_20261204.esito`. **Da ricordare**: un addebito si segna
> riconciliato solo insieme alle rate che paga, mai da solo con una nota.
> Secondo giro dello stesso giorno: la distinta identifica il creditore con il **codice
> fiscale** quando e' una ditta individuale (NOIR, MANICHINI), e il confronto per sole cifre
> della P.IVA non lo riconosceva. Rilanciato confrontando P.IVA e codice fiscale: +3 rate NOIR
> (30, 62, 73/2026). ARCO e DENIM: aggiunto in anagrafica il codice della distinta come codice
> fiscale. **Sistemato con la 565 (NZ e Zago)**: `riba_id_norm` tiene le lettere (toglie solo
> spazi, simboli e «IT» davanti a una P.IVA), e `apply_riba_distinta`, `riba_gruppo_proposto` e
> `riba_stesso_fornitore` la usano su tutti e due i lati, cercando il fornitore anche su
> `fiscal_code`/`codice_fiscale`. Anche il lettore dei PDF MPS (`src/lib/documentiBanca.ts`)
> prendeva solo 11 cifre: ora legge anche il codice fiscale di 16 caratteri. **Da ricordare**:
> mai normalizzare un identificativo con `[^0-9]`, il codice fiscale ha le lettere.
>
> ## GRUPPO FB: i 30,00 della 4340 recuperati nella 5828, e la 3657 rata 3 chiusa senza prove (04/12/2026)
>
> `NZ_ONLY_20261204_536`. L'effetto del 30/09 «ACC FATT N 4340 MENO NC 4336 E 4307» valeva 522,95
> invece di 552,95: 30,00 rimasti aperti sulla 4340 rata 2. Il 12/10 Sabrina ha scritto che il
> fornitore li avrebbe messi su una RiBa successiva: sono arrivati il 30/11 nell'effetto della 5828
> («+ DIFF 30»), che la 516 ha gia' registrato. Stavano quindi due volte nel debito: la 536 chiude
> la 4340 rata 2 (decisione di Patrizio). Conseguenza: l'aumento di debito della 516 e' di fatto
> 1.983,05, non 2.013,05, perche' i 30,00 erano gia' contati.
>
> **Da sapere**: la 3657 rata 3 (3.205,35) risulta pagata solo per la chiusura provvisoria RiBa del
> 31/10 (`is_provisional_paid`), ma il fornitore non l'ha presentata ne' il 30/09 ne' il 31/10 ne'
> il 30/11, e la sua nota in coppia 3797 rata 3 (-2.914,91) e' ancora aperta. L'effetto atteso era
> 290,44 (come la rata 2 del 31/08). **Decisione di Patrizio del 04/12/2026: resta chiusa.**
> Con lei si chiude la nota in coppia, 3797 rata 3 (`NZ_ONLY_20261204_545` (applicata col nome 537)): chiusa a mano e collegata
> alla 3657 rata 3, cosi' non compare piu' fra le note da scalare.

> ## La nota di credito tiene le rate del suo documento (04/12/2026)
>
> Patrizio, con l'anteprima della nota TANESINI 5/326 sotto gli occhi: quel documento dichiara
> **due rate da 21,96** al 30/11 e al 31/12. Sono esattamente quelle che il 02/12 avevamo
> ricostruito dallo scadenzario del fornitore con la `NZ_ONLY_20261201_515`. **Il documento lo
> diceva gia', e il gestionale lo buttava via.** Non andava chiesto niente a nessuno: e' la
> regola granitica «niente liste da compilare a mano», applicata alle note di credito.
>
> **Dov'era.** In `sync_acube_sdi_passive_to_payable`, il trigger che crea le scadenze dalle
> fatture dello SDI. Le rate le legge gia' lui poche righe sopra (`fn_parse_invoice_payments`,
> in `v_dues`, `v_amts`, `v_mets`), ma il ramo TD04/TD08 le ignorava e scriveva sempre: una riga
> sola con il totale, la sola prima scadenza, e `payment_method` fisso a `'bonifico_ordinario'`
> anche con **MP12** (ricevuta bancaria), che pure finiva giusto in `payment_method_code`.
> Quell'ultimo punto e' la causa del blocco del 02/12: `fn_payable_is_riba` legge
> `payment_method` della riga, quindi le note non passavano il controllo e l'effetto non si
> poteva comporre (la 519 ha tolto il controllo dalle note, questa toglie la causa).
>
> **Misura del 04/12 su NZ**, note di credito degli ultimi 12 mesi: 113 in tutto, **5 con piu' di
> una rata nel documento** (tutte TANESINI, che il piano lo scrive sempre) e **26 con il codice
> MP12** pur risultando bonifico.
>
> **Quello che si e' fatto**, tre migration su **NZ e Zago**. Attenzione ai numeri: i file si
> chiamano **537, 538 e 539**, ma sui tenant risultano registrate come **527, 528 e 529**, i
> numeri liberi quando le ho applicate; nel frattempo altre PR hanno preso quei numeri e i file
> sono stati rinumerati (rilievo del revisore del database). Il testo scritto dentro la funzione
> e dentro le note delle scadenze dice «migration 527/528/529» e resta cosi': e' quello che e'
> stato scritto davvero sui dati.
> * **537** (applicata come 527), la correzione: il ramo delle note diventa come quello delle fatture. Con due o piu'
>   rate che sommano al totale (tolleranza di un millesimo, minimo 5 centesimi) nasce una
>   scadenza per rata, l'ultima assorbe i centesimi; il metodo e' sempre quello dichiarato
>   (`fn_sdi_mp_to_payment_method`, con il metodo del fornitore come ripiego). Innesto sul testo
>   vivo, sostituendo **solo** il ramo `if v_is_nc then ... end if;` con una regexp non greedy, e
>   verificando dopo che il resto del corpo sia intatto (tre ancore). Impronta uguale sui due
>   tenant: `5ca33c2c911df590ec647131aeb66ac7`.
> * **538** (applicata come 528), il recupero delle note gia' importate: divide quelle a rata unica il cui documento
>   dice altro, **solo se libere** (nessun movimento, nessuna chiusura a mano, niente gia'
>   consumato, fuori da distinte e compensazioni). Su NZ ne tocca **una sola**, TANESINI 5/471,
>   divisa in due da 37,82 al 31/01 e al 28/02. Le tre note vecchie 5/34, 5/7 e 5/73 restano come
>   sono: sono chiuse e gia' consumate a meta', riscriverle sarebbe riscrivere una storia finita.
> * **539** (applicata come 529), il metodo: dove il codice SDI dice una cosa e il metodo diceva «bonifico ordinario»,
>   vince il documento. **26 note corrette su NZ, zero rimaste.** Si possono toccare anche le note
>   gia' chiuse perche' il metodo dice **come** si regola la partita, non se e' regolata.
>
> **Quello che resta vero del 02/12**: per MIAN 171, S.B.A. 142NC e SHINE 151/26 il documento
> **non dichiara rate** (`rate_doc = 0`). Li' lo scadenzario del fornitore era davvero l'unica
> fonte e le divisioni fatte a mano restano valide. Il rimprovero vale per TANESINI, non per gli
> altri tre.
>
> **La regola che ne esce, e che viene prima di chiedere al fornitore**: quando una scadenza non
> torna, si guarda **cosa dice il documento** (anteprima della fattura, blocco `DatiPagamento`)
> prima di scrivere a chiunque. Il prospetto del fornitore serve solo dove il documento tace.

> ## Una nota di credito non si paga, si scala: il controllo RiBa non vale per lei (02/12/2026)
>
> Migration `20261202_519` su **NZ e Zago**, impronta di `rpc_confirm_riba_distinta_line`
> `3c45a61c9421946e4e4992f6b2a2e080` su tutti e due. Trovata componendo gli effetti della
> distinta 139611727: la funzione rispondeva «NON_RIBA: una o piu' scadenze non sono a ricevuta
> bancaria», e la scadenza incriminata era sempre una **nota di credito**.
>
> `fn_payable_is_riba` legge `payables.payment_method` della riga e guarda il fornitore solo se
> e' NULL. Le note di credito arrivano quasi sempre con `payment_method = 'bonifico_ordinario'`
> scritto sulla riga, anche da fornitori che pagano a RiBa e anche quando la nota porta il
> codice **MP12**, che e' proprio la ricevuta bancaria. Misura del 02/12 sulle note citate dagli
> effetti del 30/11: **11 righe su 12** risultavano «non RiBa». Significa che quegli effetti non
> li avrebbe potuti comporre nessuno, nemmeno dalla pagina: non era un problema della sessione
> tecnica, era un difetto del prodotto.
>
> Ora nel conteggio delle scadenze non-RiBa entrano solo le righe positive. Una nota non si
> **paga**, si **scala** dentro l'effetto: che metodo di pagamento porti scritto non conta.
> Le fatture restano controllate come prima, e tutto il resto della funzione e' identico
> (guardia della migration 380 compresa): l'innesto e' stato fatto sul testo vivo con
> `pg_get_functiondef` + `replace`, verificando che la riga vecchia sparisca e che la guardia
> resti.
>
> **I cinque effetti composti** (`NZ_ONLY_20261202_518`): righe 2 (TANESINI 6.561,77), 3 (S.B.A.
> 16.679,35), 5 (MIAN 48.375,23), 14 (GRUPPO FB 15.921,06) e 17 (SHINE 12.263,44). La migration
> rifa' le stesse scritture di `rpc_confirm_riba_distinta_line` con le stesse guardie, perche'
> la funzione pretende `auth.uid()` con ruolo contabile o super_advisor e da una sessione
> tecnica quell'utente non esiste: meglio una migration tracciata che impersonare una persona.
> `created_by` dei collegamenti delle note resta NULL e in `payable_actions` c'e' scritto che
> a comporre e' stata la 518. Le rate non si scelgono per id scritti a mano ma con un criterio
> leggibile (fornitore, scadenza, stato, nessun movimento bancario), e la migration si ferma se
> la somma non fa l'importo dell'effetto.
>
> **Le sette note di GRUPPO FB, chiuse come le chiude il gestionale** (`NZ_ONLY_20261202_521`,
> rilievo dei revisori sulla 516). La 516 le aveva messe a `status = 'pagato'` con `amount_paid`
> negativo: funziona, ma la convenzione e' un'altra, quella che usa
> `rpc_confirm_riba_distinta_line`: la nota resta `nota_credito`, si segna `closed_manually` con
> il motivo, e il collegamento alla fattura che l'ha assorbita si scrive in
> `payable_credit_note_links`. Senza quel collegamento si perde l'informazione di **quale**
> fattura ha assorbito **quale** nota. (La Prima Nota non le avrebbe comunque scambiate per
> pagamenti: `fonteOf` guarda anche il segno.) La 521 le riporta alla convenzione.
>
> **Numerazione**: i numeri 513-521 erano liberi, ma su `main` esistevano gia' la 525 e la 526 di
> altri rami. Non c'e' collisione e le migration sono gia' applicate con questi nomi, quindi si
> lasciano: va solo ricordato che su NZ e Zago sono state applicate **dopo** la 525 e la 526.
>
> **Esito sulla distinta 139611727**: 31 righe `confirmed` e una `matched`, zero da comporre;
> i tre addebiti della banca (3.050,91 / 49.330,83 / 84.612,17) agganciati da
> `riba_distinta_addebiti`, 75 rate in tutto; nessuna domanda aperta (`NZ_ONLY_20261202_520`).
> Quadratura finale: fatture agganciate 138.108,59, meno 1.126,68 di note compensate, fa
> 136.981,91 di effetti, piu' 12,00 di commissioni = **136.993,91**, l'addebito della banca.

> ## I fornitori scalano le note di credito a pezzi, e il loro scadenzario comanda (02/12/2026)
>
> Il 01/12 abbiamo chiesto a Sabrina il dettaglio dei quattro effetti della distinta 139611727
> che non tornavano. Il 02/12 sono arrivati i prospetti di MIAN, SHINE, GRUPPO FB e TANESINI, e
> **tutti e quattro gli scarti avevano la stessa causa**: il fornitore spalma la nota di credito
> su piu' effetti, oppure divide la fattura in rate diverse da come le abbiamo noi. Migration
> `NZ_ONLY_20261202_513` (MIAN), `514` (SHINE), `515` e `517` (TANESINI), `516` (GRUPPO FB).
>
> **La regola che ne esce**: davanti a un effetto che non torna, prima di cercare l'errore nel
> motore si chiede al fornitore il suo scadenzario. Quel documento e' il dato vero e comanda sul
> piano che abbiamo registrato noi, esattamente come i documenti dello studio paghe comandano
> sull'anagrafica dei dipendenti. Nessuno dei quattro scarti nasceva da un errore di calcolo del
> motore: nascevano tutti da piani di pagamento disallineati ai documenti. Un difetto del
> prodotto pero' c'era, ed e' venuto fuori solo provando a comporre: il controllo «a ricevuta
> bancaria» applicato anche alle note di credito (migration 519, sezione sopra).
>
> * **MIAN**, effetto 48.375,23: sedici fatture per 48.664,58 meno la nota 151 per 173,24 (gia'
>   in tre rate da noi) e la nota 171 per **116,11**, cioe' un terzo di 348,31. La nota era una
>   rata sola: divisa in tre, l'effetto quadra. I 232,20 che «mancavano» erano i due terzi.
> * **SHINE**, effetto 12.263,44: otto fatture meno due note. Due fatture (1574/26 e 1579/26) il
>   fornitore le incassa intere, sei di settembre **in tre rate**, la prima il 30/11, per
>   complessivi 4.313,92: esattamente l'ammanco. Il 05/11 la scheda SHINE era stata messa a «90
>   giorni fine mese in un'unica scadenza» e quelle sei fatture erano finite tutte al 31/12; il
>   01/12 la migration 500 aveva accorpato quel che restava. Per 1574 e 1579 l'accorpamento era
>   giusto e il prospetto lo conferma, per le altre sei no: rimesse a tre rate (30/11, 31/12,
>   31/01), cioe' le loro `original_due_date`, rileggendo gli importi dal backup della 500.
>   **Lezione**: un accorpamento di rate si fa solo dove il fornitore incassa davvero la fattura
>   intera, e lo dice il suo scadenzario, non la scheda del piano di pagamento.
> * **GRUPPO FB**, effetto 15.921,06: il fornitore toglie sette note (5.979,16) dalla fattura
>   5828 (53.712,33), aggiunge 30,00 di differenza e divide per tre. Noi avevamo tre rate da
>   17.904,11 con le note fuori. Riscritte le rate al netto e compensate le sette note. E' l'unico
>   caso in cui il residuo cambia davvero: +2.013,05 (un terzo di note gia' scalato sulla rata di
>   novembre, piu' i 30,00 del fornitore). La nota che il suo prospetto chiama «4734» da noi e' la
>   **4731**: stessa data, stesso importo, numero diverso.
> * **TANESINI**, effetto 6.561,77: la nota 5/326 scalata a **meta'** (21,96 su 43,92) e la
>   fattura 8/1981 messa a **247,66** invece di 267,79. Il controllo decisivo: anche l'effetto del
>   31/10 valeva 1.854,40, cioe' 247,66 per la 8/1981 piu' 267,79 per le sei gemelle. Quindi la
>   fattura (535,58 nella fattura elettronica, che non si tocca) si divide 267,79 + 247,66 +
>   20,13, con la terza rata al 31/12. La rata di ottobre non si tocca: ha il movimento della
>   banca ed e' dentro una distinta confermata. **Restano 40,26 di debito aperto** (i 20,13 della
>   rata di ottobre e i 20,13 della rata nuova): il fornitore non li mette in RiBa e non si sa
>   perche'. Il debito non si cancella, resta li' finche' non arriva un documento.
>
> **Il motore dopo le correzioni**: MIAN e SHINE `quadra = true` con differenza 0. TANESINI e
> GRUPPO FB il motore non li propone da solo, perche' la causale non cita la nota (TANESINI) e
> perche' quel fornitore ha cinque effetti con la stessa scadenza (GRUPPO FB): li ha composti
> la migration 518 con le rate indicate dagli scadenzari (vedi la sezione sopra).
>
> **Un vincolo da ricordare**: `rpc_confirm_riba_distinta_line` pretende la quadratura **al
> centesimo** (`round(v_sum * 100) <> round(v_line.raw_amount * 100)` e si ferma). Non esiste
> tolleranza, quindi non si puo' «chiudere accettando un piccolo scarto»: o si capisce da dove
> viene la differenza, o l'effetto resta aperto. Per TANESINI e' stato questo a far trovare la
> divisione vera della 8/1981.

> ## Una nota di credito divisa si scala a pezzi, e il modale dice la scadenza (01/12/2026)
>
> Patrizio: «insegnalo». Migration `20261201_511` (NZ + Zago, impronta
> `ef8ba1d75804295b6d2e1907adce3e6c`) e il modale della distinta. **Viene dopo la
> `NZ_ONLY_20261201_509`**, che divide in due la nota di credito 142 di S.B.A. (PR a parte).
>
> **Il motore.** `riba_gruppo_proposto` raccoglieva **tutte** le rate delle note di credito
> citate in causale, quindi dopo la divisione della nota 142 sommava le due metà e diceva
> ancora «note di credito citate per 494,10 €, mancano 247,05 €». Ora, quando con tutte le
> rate il conto non torna, cerca il **sottoinsieme** che lo fa tornare al centesimo. Esito
> sulla riga di S.B.A. della distinta del 27/11: `quadra = true`, gruppo 872FV2026 r.2
> (10.591,55) + 890FV2026 r.1 (6.334,85) + 142NC2026 r.2 (−247,05) = **16.679,35**, e il testo
> lo dice: «2 rate che scadono il 30/11/2026 tornano esatte all'importo dell'effetto, con note
> di credito scalate per 247,05 €». La menzione delle note nel ramo che quadra è stata
> aggiunta per questo: senza, si leggeva «2 rate tornano esatte» mentre le righe erano tre.
>
> Non indovina al posto di una persona: rinuncia se le rate delle note sono più di 14 (i
> sottoinsiemi crescono come 2^n) e se esistono **due composizioni diverse** per numero di
> rate o somma. Due rate da 247,05 della stessa nota sono invece la stessa cosa, e vanno bene.
>
> **Un errore da ricordare**: la prima versione non funzionava perché aggregava gli id con
> `array_agg(ids)` dove `ids` è già un array. In PostgreSQL `array_agg` su una colonna di
> array produce un array **a due dimensioni**, e `[1]` su quello non restituisce il primo
> sottoarray ma un elemento vuoto: il risultato era sempre NULL e il blocco non si applicava
> mai, **senza dare errore**. Ora gli id si aggregano come **testo**
> (`min(array_to_string(ids, ','))`) e si riconvertono con `string_to_array(...)::uuid[]`.
>
> **Il criterio di equivalenza, corretto dalla 512** (impronta `032cf39ebc2533e4dbd245fb434f28a4`
> su NZ e Zago). Nella 511 due composizioni erano «la stessa cosa» quando avevano lo stesso
> numero di rate e la stessa somma: troppo largo. Con la nota 142 divisa in 50+50 e la nota 150
> in 60+40, entrambe fanno 100 con due rate, quindi la funzione credeva di avere una sola
> composizione e proponeva quella con l'uuid più basso; dove il fornitore ha un solo effetto
> con quella scadenza il chiamante **chiude da sé**, e avrebbe chiuso **la nota sbagliata** (la
> cassa tornava, l'altra nota restava aperta). Rilievo del revisore del database. Ora
> l'equivalenza si misura sulla **firma** della composizione, cioè l'elenco «numero della nota
> : importo» delle rate scelte: due metà da 247,05 della nota 142 hanno la stessa firma e
> restano interscambiabili, 50+50 di una nota e 60+40 di un'altra no, e la funzione rinuncia.
> La 512 sistema anche il testo, che diceva «note di credito scalate» anche con una sola nota.
>
> **Resta vero, e va saputo**: la funzione guarda **una riga per volta**, e `p_used` contiene
> solo le rate delle righe già abbinate. Due righe dello stesso fornitore con la stessa
> scadenza, entrambe da comporre, possono ricevere la stessa proposta. Non si chiude niente da
> solo in quel caso (`unico_effetto` è false quando gli effetti sono due) e nel modale la
> scadenza e il numero di rata si vedono. Sulla distinta del 27/11 il caso non si presenta: la
> seconda riga di S.B.A. è già confermata con altre fatture (983 e 965), quindi le sue rate
> stanno in `p_used` e la proposta per la prima riga è corretta. Verificato sui dati.
>
> **Il modale.** `RibaDistintaModal.tsx` mostrava di ogni candidato solo tipo, numero,
> fornitore e importo. Due rate della stessa fattura hanno lo stesso numero e spesso lo stesso
> importo (S.B.A. 890FV2026: due rate da 6.334,85), quindi chi compone l'effetto **non poteva
> distinguerle**. Ora ogni riga porta la **scadenza** e, quando la fattura è a rate, «rata
> N/M». Trovato preparando le istruzioni per Patrizio: se una cosa non si può fare guardando
> la schermata, il difetto è della schermata.
>
---

# Piano di pagamento fornitore + segnalazioni anomalie — Note di implementazione

> ## 🧾 S.B.A. srl: LA DISTINTA DEL 30/11 DICE DUE RATE A META' — TORNATI INDIETRO (2026-11-30) - FATTO
>
> **Il fatto.** La nota del 05/11 diceva: «se una prossima distinta S.B.A. torna a meta'
> importo, l'accordo vero e' ancora a 2 rate: segnalarlo a Patrizio prima di toccare la
> scheda». E' tornata. La distinta MPS **139611727** del 27/11/2026 (RI.BA scadenza 30/11,
> caricata da Sabrina il 30/11 alle 08:41 dalla pagina Banche) porta due effetti S.B.A. che
> tornano al centesimo **solo con le meta'**:
>
> | effetto | causale | composizione |
> |---|---|---|
> | 16.679,35 | 872FV-890FV-142NC | 10.591,55 (2ª meta' 872) + 6.334,85 (1ª meta' 890) − 247,05 (**meta'** della NC 142 da 494,10) |
> | 11.083,94 | 965FV-983FV | 4.087,91 (meta' 965) + 6.996,03 (meta' 983) |
>
> Tutte e tre le meta' addebitate erano, nel gestionale, le rate **annullate** dalla 362.
>
> **Il danno che c'era.** Il cron della chiusura provvisoria (05:45 UTC del 30/11, due ore
> prima del caricamento) aveva chiuso le rate INTERE: per S.B.A. il gestionale dava per
> pagati **45.429,14** contro **27.763,29** addebitati dalla banca. **17.418,80 di debito
> risultavano pagati senza esserlo**, con scadenza vera il 31/12.
>
> **Fatto** (Patrizio, 30/11/2026: «Torna a due rate a meta'»).
> * `NZ_ONLY_20261130_487_sba_torna_a_due_rate`: backup integrale
>   (`_bkp_sba_due_rate_20261130`, `_bkp_sba_scheda_20261130`), via la chiusura provvisoria
>   dalle 3 rate intere, ripristino delle 16 scadenze dal backup del 05/11 (rata 1 a meta'
>   con la sua scadenza, rata 2 a meta' riattivata), scheda fornitore a 2 rate 60 gg fine
>   mese. La **872 non si tocca**: e' gia' a meta' e la sua seconda meta' resta provvisoria,
>   la conferma la distinta.
> * `NZ_ONLY_20261130_488_sba_1128_in_due_rate`: la 1128FV2026 del 07/11 era l'unica fattura
>   nata a rata unica mentre la scheda era sbagliata. Divisa in 2.614,28 al 31/01/2027 e
>   2.614,27 al 28/02/2027, con le date e gli importi presi da
>   `fn_supplier_installment_schedule` (non scritti a mano). La rata nuova e' la copia della
>   prima con `acube_uuid` a NULL: e' unico e appartiene alla rata 1 (e' il pattern delle
>   rate 2 che genera il sistema). I valori vanno messi **nell'INSERT**: due indici unici
>   (`payables_company_supplier_invoice_installment_key`,
>   `payables_company_einvoice_installment_uniq`) rifiutano una copia con lo stesso numero
>   di rata.
>
> **Da sapere, per la prossima volta.** Resta aperto il trattamento delle **note di credito
> a meta'**: l'effetto da 16.679,35 scala 247,05, cioe' metà della NC 142. Oggi le NC di
> S.B.A. hanno una riga sola per l'intero, quindi quell'effetto non si aggancia da solo e va
> composto a mano. Se le NC vanno divise come le fatture, lo decide Patrizio.
>
> ## 🧾 DISTINTA RiBa: effetti cumulativi, codice fiscale, piu' addebiti (2026-11-30)
>
> Dalla stessa distinta (32 effetti, 140.159,64, tutti letti, somma delle righe uguale al
> totale dichiarato **al centesimo**) sono usciti tre difetti del motore. 25 effetti su 32
> agganciati, 7 no: 111.388,89.
>
> **1. Il fornitore si cercava solo per P.IVA** (`20261130_489`, NZ + Zago).
> ARCO SPEDIZIONI: in distinta la partita e' `00327210183`, che e' il **codice fiscale**;
> nelle fatture c'e' la P.IVA `08975100150`. La fattura era aperta e identica
> (V1/0075877, 504,10, scadenza 10/12, Ri.Ba.), ma il motore non arrivava al fornitore.
> Il numero lo leggeva bene: `0075877` trova `V1/0075877`.
> Due funzioni nuove: `riba_prima_parola(text)` (prima parola significativa del creditore,
> scartate le forme societarie) e `riba_stesso_fornitore(company, supplier, supplier_vat,
> vat, nome)` (P.IVA, `fiscal_code`, `codice_fiscale`, `partita_iva`, `vat_number`; il nome
> solo se passato). Innestate nel **solo ripiego** di `apply_riba_distinta`: il ramo
> principale non si allarga al nome, pescherebbe fatture di altri. Il nome vale solo dove la
> causale porta un numero di fattura. Misura: 1 aggancio (ARCO), 0 candidati sugli altri sei,
> cioe' nessun falso. 51 fornitori su 321 hanno un CF diverso dalla P.IVA.
>
> **2. Gli effetti cumulativi chiedevano una cosa inutile** (`20261130_490`, NZ + Zago).
> La domanda era «ma nel gestionale non trovo rate che tornino. Le fatture sono registrate?»:
> erano registrate tutte. Il motore leggeva «SALDO FT DA 839 A 1131-NC 151 E 171» come
> quattro numeri singoli, mentre l'effetto e' il saldo di **tutte** le fatture dalla 839 alla
> 1131. Funzione nuova `riba_gruppo_proposto(...)`: riconosce il fornitore, legge
> l'intervallo «DA x A y», mette insieme le rate che scadono il giorno dell'effetto e le
> note di credito **citate attaccate a «NC»** in causale (gli altri numeri della causale non
> sono note di credito: l'intervallo delle fatture, un «+ DIFF 30»), e dice somma e
> differenza. Se torna al centesimo e quel fornitore ha un solo effetto in quella data,
> chiude; altrimenti scrive sulla riga il fornitore riconosciuto (cosi' il modale mostra le
> SUE rate) e fa la domanda con i numeri.
> Misura del 30/11: nessuno dei sei torna al centesimo, quindi nessuno viene chiuso in
> automatico. MIAN 16 rate 48.664,58 e NC 521,55 contro 48.375,23 → mancano 232,20;
> TANESINI 21 rate 6.603,86 contro 6.561,77 → 42,09 di troppo; GRUPPO F.B. 6 rate e 5
> effetti nella stessa distinta; SHINE 6 rate 8.091,65 contro 12.263,44 → **mancano
> 4.313,92, cioe' al gestionale mancano delle fatture SHINE**: da guardare a parte.
>
> **3. Tre addebiti «EFFETTI RITIRATI» per una distinta** (`20261130_491`, **applicata su NZ
> e Zago il 30/11/2026**, impronta `ae28547788e97aca949c1badbbc0bb61` su entrambi).
> Il 30/11 in banca sono arrivati tre addebiti da 10 effetti: 84.612,17 + 49.330,83 +
> 3.050,91 = 136.993,91, tutti da riconciliare. I conti tornano: 140.159,64 meno i due
> effetti che scadono a dicembre (ARCO 504,10 il 10/12, Humatics 2.673,63 l'01/12) fa
> 136.981,91, piu' 0,40 per ognuno dei 30 effetti del 30/11 (12,00) fa **esattamente**
> 136.993,91.
> Perche' il motore si ferma: `apply_riba_distinta` cerca **un solo** movimento che copra
> tutta la distinta; `try_match_effetti_ritirati_bank_transaction` (363) si arrende sopra i
> 16 candidati (qui 25): `candidates_out_of_range`.
> **La divisione fra i tre addebiti non e' nel documento** (la colonna «Rif. operazione» del
> PDF e' vuota) e **non segue l'ordine del PDF** (a blocchi di 10 darebbe 94.842,33 /
> 39.702,40 / 2.449,18). Si ricava dai numeri, ed e' **univoca**: ogni addebito dichiara
> quanti effetti contiene, e partendo dal piu' piccolo (3.050,91 → una sola combinazione da
> 10; poi 49.330,83 → una sola fra i 20 che restano; i 10 rimasti fanno 84.612,17) la
> ricerca e' immediata. `riba_distinta_addebiti(distinta, scrivi)` fa questo, e con
> `scrivi = false` dice solo cosa farebbe.
>
> **MA LA FUNZIONE DA SOLA NON CHIUDE NIENTE, e il 30/11 non ha chiuso** (previsto dal
> revisore database). Conta solo gli effetti che hanno rate agganciate: 24 su 32, per
> 26.097,12 contro i 136.993,91 degli addebiti, quindi «non torna» e si ferma, come deve.
> Perche' i tre addebiti si chiudano servono agganciati **tutti i 30 effetti scaduti il
> 30/11**. Dopo il ripristino di S.B.A. (487) e le correzioni al motore (489, 490, 492), un
> rilancio di `apply_riba_distinta` sulla stessa distinta (si ricarica lo stesso file dalla
> pagina Banche: il contenuto viene riconosciuto e le righe non confermate si rilavorano)
> aggancerebbe **2 dei 7**:
>   * ARCO 504,10 (il ripiego ora trova una sola rata: V1/0075877);
>   * S.B.A. 11.083,94 (i numeri 965 e 983 ora trovano le meta': 4.087,92 + 6.996,03 =
>     11.083,95, un centesimo, dentro la tolleranza di 0,02 del ramo dei numeri).
> Restano 5 effetti per 99.800,85. Il 01/12/2026 su ognuno e' stata fatta una ricerca
> **esaustiva** di tutte le combinazioni di rate e note di credito registrate (ricerca a
> zaino sui centesimi e forza bruta dove gli elementi erano pochi; script in sessione, non
> versionato). Esito:
>
> | effetto | esito |
> |---|---|
> | MIAN 48.375,23 | **nessuna combinazione**: con tutte e 16 le rate scadute si fa 48.664,58, cioe' 289,35 di troppo, e nessun sottoinsieme delle sue 7 note di credito vale 289,35 |
> | S.B.A. 16.679,35 | composizione **nota**: 872 r2 (10.591,55) + 890 r1 (6.334,85) − **meta'** della NC 142 (247,05). Serve dividere in due la nota di credito, come le fatture |
> | GRUPPO F.B. 15.921,06 | **nessuna combinazione**, provate tutte (11 rate per 1024 insiemi di note di credito) |
> | SHINE 12.263,44 | le combinazioni **esistono, piu' di cinquanta** finche' le fatture restano divise in tre rate. Accorpate (vedi sotto), le rate vive al 30/11 sono quattro e fanno 7.949,52: **differenza 4.313,92, non spiegata** |
> | TANESINI 6.561,77 | **nessuna combinazione**: con tutte e 21 le rate scadute si fa 6.603,86, 42,09 di troppo, e le sue note valgono 43,92, 21,96 e 18,30 |
>
> **Le fatture SHINE ci sono tutte** (controllato il 01/12 su `electronic_invoices`: ogni
> fattura elettronica del fornitore ha la sua scadenza, nessuna e' rimasta senza). Resta
> pero' la differenza di 4.313,92 fra l'effetto e le rate vive al 30/11, e nessun documento
> registrato la spiega: vedi la sezione sull'accorpamento qui sotto.
>
> ### S.B.A.: la nota di credito 142 divisa a metà, e il limite che resta (01/12/2026)
>
> Patrizio, 01/12/2026: «c funziona così», cioè confermato che S.B.A. spalma una nota di
> credito su più effetti. Migration `NZ_ONLY_20261201_509` (con ROLLBACK e backup in
> `_bkp_sba_nc142_20261201`).
>
> L'effetto da 16.679,35 € della distinta 139611727 («872FV-890FV-142NC») torna esatto solo
> così:
>
> | | |
> |---|---|
> | 872FV2026 rata 2 | 10.591,55 |
> | 890FV2026 rata 1 | 6.334,85 |
> | 142NC2026 **metà** | −247,05 |
> | **totale** | **16.679,35** = l'effetto |
>
> La nota vale 494,10 € e il fornitore ne ha scalata la metà qui; l'altra metà resta per il
> prossimo effetto. La differenza di 247,05 che il motore segnalava era esattamente quella
> metà. La 509 porta la rata unica della nota a rata 1 di 2 con metà importo e crea la rata 2
> con l'altra metà: le metà sono esatte (494,10 / 2 = 247,05, 405,00 / 2 = 202,50,
> 89,10 / 2 = 44,55), il debito verso S.B.A. non cambia di un centesimo, e `acube_uuid` resta
> sulla rata 1 perché l'identificativo A-Cube è uno per documento. Stessa tecnica della 488
> sulla fattura 1128: i valori vanno scritti **dentro** l'INSERT, perché gli indici unici
> rifiutano una copia con lo stesso numero di rata.
>
> **Il limite che resta, da sapere.** Dividere la nota non basta perché il motore proponga il
> gruppo giusto: `riba_gruppo_proposto` raccoglie **tutte** le rate della nota citata in
> causale, quindi somma le due metà e dice ancora «note di credito citate per 494,10 €,
> mancano 247,05 €». Per fargli trovare il gruppo da sé servirebbe fargli provare anche un
> **sottoinsieme** delle rate di una nota di credito, non solo tutte. Non fatto il 01/12:
> l'effetto si compone dal modale, scegliendo le tre righe della tabella qui sopra (il
> controllo sulla somma le accetta, perché il totale torna al centesimo).
>
> **Da ricordare**: `rpc_confirm_riba_distinta_line` pretende il ruolo di contabile o super
> advisor e **non** esenta il service role, quindi una composizione non si può fare da una
> migration. È giusto così: comporre un effetto a mano è un atto di chi tiene
> l'amministrazione, non di uno script.
>
> ### Le note delle righe di distinta invecchiano, e nessuno le aggiorna (01/12/2026)
>
> Patrizio: «fai il merge e riscrivi anche la nota». Migration `20261201_502` (NZ+Zago, la
> concordanza del verbo) e `NZ_ONLY_20261201_503` (le 5 note, con ROLLBACK e backup in
> `_bkp_note_distinta_20261201`).
>
> `fn_bank_doc_ask` non riscrive una domanda che esiste gia', e fa bene (e' il motivo della
> 493). Ma la **nota sulla riga di distinta** resta quella del giorno del caricamento, e i
> dati sotto cambiano: il 30/11 S.B.A. e' tornata a due rate, il 01/12 SHINE a una rata per
> fattura. Risultato, misurato sulle 5 righe non abbinate della distinta del 27/11: **quattro
> note su cinque citavano numeri che non esistevano piu'**.
>
> | riga | la nota diceva | oggi |
> |---|---|---|
> | S.B.A. | 4 rate per 27.516,25 €, differenza -10.836,90 € | 2 rate per 16.926,40 €, mancano 247,05 € |
> | MIAN | 16 rate per 48.143,03 € | 16 rate per 48.664,58 €, mancano 232,20 € |
> | GRUPPO F.B. | «1 rate» per 12.115,27 € | una rata per 17.904,11 €, mancano 3.805,79 € |
> | SHINE | 6 rate per 7.949,52 € | 2 rate per 8.091,65 €, mancano 4.313,92 € |
> | TANESINI | 21 rate per 6.603,86 € | uguale, testo piu' chiaro |
>
> La 503 non scrive un testo a mano: chiede a `riba_gruppo_proposto` quello che il motore
> dice adesso, passandole le rate che le righe abbinate hanno gia' consumato, come fa il
> caricamento vero. Se il testo torna vuoto la nota si lascia com'e': una nota sbagliata e'
> meglio di una nota cancellata. Solo il campo `note`, nessun importo, nessun aggancio.
>
> **Quello che Sabrina legge e' la DOMANDA, non la nota della riga.** Il campo
> `riba_distinta_lines.note` non compare in nessuna schermata (`RibaDistintaModal.tsx` non lo
> legge): e' una traccia interna. Il testo che una persona vede sta in
> `bank_document_questions.question`, dove la 493 l'aveva copiato il 30/11. Quindi la 503 da
> sola non si vedeva, e serve la `NZ_ONLY_20261201_504`: per ogni domanda aperta la cui riga
> e' ancora `unmatched` tiene il prefisso che descrive l'effetto (numero della distinta,
> importo, fornitore, P.IVA, scadenza, causale: quello viene dal documento e non invecchia) e
> sostituisce solo la coda generata dal motore, riconosciuta dal marcatore «»): » della 490.
> Esito: **3 domande riscritte** (S.B.A. riga 3, GRUPPO F.B. riga 14, SHINE riga 17), 2 gia'
> giuste (TANESINI e MIAN: il 30/11 la 493 aveva aggiornato la domanda ma non la nota, ed e'
> per questo che le due erano disallineate). Backup in `_bkp_domande_distinta_20261201`.
>
> **Due domande restano aperte su righe gia' risolte**: riga 1 ARCO (`matched`, una rata
> agganciata) e riga 4 S.B.A. 11.083,94 (`confirmed`, due rate). Non sono state toccate: una
> domanda da chiudere e' una decisione di Patrizio, non di una migration. La riga 4 porta
> ancora «ha 4 rate», che e' il quadro di prima del ritorno a due rate.
>
> **Due cose dette dai revisori e lasciate come debito**, entrambe senza effetto visibile:
> la 503 scrive in `note` la frase intera, mentre il caricamento ci mette la forma breve
> («N rate il …, differenza …»), quindi quelle 5 note hanno un formato diverso dalle future;
> e `p_used` della 503 e della 504 contiene le rate di **tutte** le righe abbinate, mentre il
> caricamento passa solo quelle consumate fino a quel punto della scansione (per queste
> righe il risultato coincide, ma su una distinta diversa potrebbe non coincidere).
>
> **Da ricordare per il futuro**: un testo salvato che spiega dei numeri invecchia appena i
> numeri cambiano, e nessuno se ne accorge perche' sembra ancora sensato. Dopo ogni migration
> che sposta rate o scadenze vanno rilette **sia** le note delle righe di distinta ancora
> aperte **sia** le domande aperte, che sono due testi diversi e si disallineano fra loro.
>
> La 502 sistema anche una concordanza che si leggeva male: «ha una rata che **scadono** il
> 30/11» e «2 rate che **scade** il 30/11 torna esatta». Il verbo adesso entra nel ramo
> singolare o plurale insieme al soggetto. Le tre funzioni `riba_*` della 489 e della 490
> sono SECURITY INVOKER, quindi la guardia della 380 non le riguarda: la RLS delle tabelle
> sotto si applica da se'.
>
> ### SHINE: le tre rate sulla stessa data accorpate in una (01/12/2026)
>
> Patrizio: «accorpa le tre rate in una come hai fatto per S.B.A.». Migration
> `NZ_ONLY_20261201_500_shine_rata_unica` (solo NZ, con ROLLBACK), backup in
> `_bkp_shine_rata_unica_20261201`.
>
> Il problema non era il piano, era la sua forma. **La scheda SHINE e' a UNA rata** dal
> 05/11 (`numero_rate = 1`, 90 giorni fine mese, `riba_90`, su risposta di Sabrina:
> controllato su NZ il 01/12), quindi le note del 03/09 e del 30/09 che parlano di tre rate
> 60-90-120 concordate sono **superate**. Ma su 18 fatture le tre rate c'erano ancora, e
> erano **tutte sulla stessa data**: tre righe per
> una sola scadenza. Quella forma moltiplica le combinazioni possibili di un effetto
> cumulativo senza aggiungere nessuna informazione, ed e' lo stesso difetto corretto su
> S.B.A. il 30/11. La migration porta l'intero sulla rata 1 e annulla le altre due, solo
> dove le tre rate hanno la stessa `due_date`, nessun movimento bancario e nessuna chiusura
> a mano: dove le date sono diverse le rate restano come stanno, perche' quelle hanno un
> movimento bancario o una chiusura a mano e non si toccano.
>
> Esito: **18 fatture accorpate, 36 rate annullate**, debito verso SHINE **178.367,46 prima
> e dopo**, identico al centesimo (la guardia interna annulla tutto se cambia). Le 30 fatture
> che restano a piu' rate sono 22 con movimento bancario e 8 chiuse a mano, **zero per altri
> motivi**: esattamente quelle che le guardie escludono di proposito.
>
> **Quello che la guardia interna non guardava** (rilievo dei due revisori, verificato sui
> dati il 01/12): la somma dei lordi e' invariata *per costruzione*, quindi quel controllo non
> puo' fallire e non dimostra niente. Il controllo che conta e' il **pagato**: `amount_paid`
> sulle 18 fatture fa 8.091,65 prima e 8.091,65 dopo, nessun pagamento parziale perso.
> Gli unici valori diversi fra le tre rate erano i centesimi della divisione per tre. Chi
> scrive una migration di questo tipo la prossima volta metta nella guardia anche
> `sum(amount_paid)` e `sum(gross_amount - amount_paid)`, non solo il lordo.
>
> Il **ROLLBACK** e' stato riscritto per lo stesso motivo: quello di partenza riportava allo
> stato del 01/12 *tutte* le righe SHINE, comprese le 30 che la 500 non aveva toccato, e
> avrebbe cancellato in silenzio un pagamento o una nota arrivati dopo. Ora tocca solo le 54
> righe accorpate, si ferma se una di loro ha preso un movimento, una chiusura a mano, un
> aggancio a una distinta o una modifica successiva, e il momento di confronto lo legge dallo
> storico in `payable_actions`, non da `updated_at` delle rate (che una modifica sposta,
> nascondendo proprio quello che la guardia deve scoprire).
>
> **Sull'effetto da 12.263,44, una cosa da non ripetere.** Contando per fatture intere esiste
> **una sola** combinazione esatta (1579 + 1587 + 1605 + 1704 + 1788 + 1804). Non e' una
> prova: 16 fatture fanno 65.536 sottoinsiemi su una finestra di 48.000 euro, quindi una
> coincidenza al centesimo e' **attesa**, e quella combinazione **esclude la 1574**, che la
> causale nomina per prima, mescolando scadenze di novembre e dicembre. Una somma che torna
> non vale niente se la composizione non ha senso: su un insieme grande, prima di proporre
> una combinazione, chiedersi quante ne esistono per caso.
>
> Lettura solida: l'effetto del 30/11 copre 1574 + 1579 − NC 151 − NC 152 = 7.949,52, e le
> 4.313,92 che restano non stanno in nessun documento registrato. Serve la composizione
> dell'effetto dalla banca o dal fornitore.
>
> **Conseguenza.** Per tre effetti su cinque (MIAN, GRUPPO F.B., TANESINI) la differenza non
> si spiega con nessun documento registrato: manca una nota di credito o c'e' un abbuono
> concordato. Per SHINE serve il dettaglio di quali fatture sono nell'effetto. Per S.B.A.
> serve la decisione sulle note di credito a meta'. Non e' lavoro che il motore possa fare:
> serve il dettaglio dai fornitori o da chi tiene l'amministrazione.
> Finche' queste cinque restano, i tre addebiti del 30/11 non si chiudono da soli: o si
> compongono gli effetti a mano (e per SHINE serve la composizione dalla banca), oppure si
> decide di chiudere i tre movimenti contro la distinta nel suo insieme, che e' una scelta
> di Patrizio.
>
> **4. Le domande gia' aperte portavano ancora il testo vecchio** (`NZ_ONLY_493`, Patrizio:
> «Si', riscrivile»). `fn_bank_doc_ask` non riscrive una domanda che esiste gia', e fa bene:
> quindi il testo nuovo della 490 valeva solo per le domande future, e le 7 che Sabrina aveva
> davanti continuavano a chiederle se le fatture erano registrate. Riscritte con lo stesso
> format della 490 (contenuto da `riba_gruppo_proposto`), e sulle righe scritti
> `matched_supplier_id` e la nota con rate, somma e differenza: ora il modale mostra le rate
> di QUEL fornitore invece di tutte. Backup in `_bkp_riba_domande_20261130` e
> `_bkp_riba_righe_20261130`; nessun importo, nessuna rata, nessuno stato toccati.
> Dettaglio aperto: la nota scrive «1 rate» quando l'effetto ha una sola rata (il plurale e'
> sistemato nel testo della domanda, non nella nota).
>
> **Lezione.** Una lista di cose «da sistemare a mano» e' un difetto del codice finche' non
> si dimostra il contrario **coi numeri**. Qui su 7 righe: 1 era un difetto puro (ARCO), 6
> erano domande legittime ma **mal poste** (il sistema sapeva di chi erano gli effetti e
> quali rate c'erano, e non lo diceva).


> ## 🧾 S.B.A. srl: DA 2 RATE A RATA UNICA 60 GG FINE MESE (2026-11-05) - FATTO
>
> **Il caso.** Le fatture S.B.A. (P.IVA 03507621211) non portano `DatiPagamento`, quindi
> le scadenze nascevano dal piano della scheda fornitore: 2 rate, prima a 60 gg fine mese,
> seconda 30 giorni dopo. Le distinte RiBa del 2026 mostravano effetti a meta' (1301FV,
> 1242-1246FV, 343FV, 872FV-95NC al 31/10), ma Patrizio ha confermato che l'accordo e'
> **60 gg fine mese in un'unica scadenza**.
>
> **Fatto (migration `NZ_ONLY_20261105_362`, solo UPDATE, backup in
> `_bkp_sba_rata_unica_20261105` e `_bkp_sba_fornitore_20261105`, senza accesso API).**
> Scheda fornitore a 1 rata 60 gg fine mese. Fatture 890, 965, 983, 1056, 1067, 1092,
> 1095, 1111 (nessun acconto, movimento, distinta o proposta collegata): rata 1 con
> l'intero importo, rata 2 annullata. La 872 resta in due meta' perche' la prima e' gia'
> passata in distinta il 31/10. Rollback nel file `_ROLLBACK` a fianco.
>
> **Da sapere.** Se una prossima distinta S.B.A. torna a meta' importo, l'accordo vero e'
> ancora a 2 rate: segnalarlo a Patrizio prima di toccare la scheda.








> ## ⏩ PAGAMENTO ANTICIPATO: IL MOTORE NON LO AGGANCIA (2026-09-13) - CASO CHIUSO A MANO
>
> **Il caso.** SAMA' S.R.L., fattura 6423/03 del 09/09/2026 da 50,02, con «BONIFICO
> BANCARIO ANTICIPATO» scritto nel documento. Il bonifico era partito il 04/09 (valuta
> 07/09) dal Banco Fiorentino, con causale «SAMA SRL SALDO PREVENTIVO 11447-26»: pagata
> prima ancora di essere emessa.
>
> **Perche' non si aggancia da solo.** Entrambi i matcher scartano i movimenti anteriori
> alla data della fattura: `try_match_amount_bank_transaction` con
> `(p.invoice_date IS NULL OR v_bt.transaction_date >= p.invoice_date)` e
> `try_match_bank_transaction` con `(payables.invoice_date IS NULL OR payables.invoice_date
> <= v_bt.transaction_date)`. Con un anticipo la condizione non puo' mai essere vera, quindi
> la scadenza nasce «da pagare» per una cosa gia' pagata: rischio concreto di pagare due volte.
>
> **Perche' NON e' stata allargata la regola.** Misurato sul 2026: i movimenti non
> riconciliati che hanno una scadenza di importo identico con fattura successiva sono 28 per
> 9.001,66, ma **solo uno** ha il fornitore nominato in causale, ed e' un addebito SDD di SAN
> MAURO che paga una fattura diversa, gia' chiusa. Allargare la finestra avrebbe prodotto
> abbinamenti sbagliati, che chiudono scadenze per errore: peggio del problema. Patrizio ha
> scelto di gestire il caso a mano.
>
> **Come e' finita.** La fattura e' arrivata via SDI il 13/09 (quattro giorni dopo
> l'emissione: il PDF di cortesia arriva subito, la trasmissione allo SdI puo' tardare fino a
> 12 giorni). Il fornitore e' nato configurato dalle regole del 10/09: anagrafica completa da
> Lecco, categoria «Spese manutenzione» dalle righe, piano `data_fattura 0 gg 1 rata` letto
> dai termini della fattura, metodo bonifico da MP05. Aggancio con `reconcile_movement`:
> scadenza **pagata** con data 07/09, movimento riconciliato, zero scadenze SAMA aperte.
>
> **Se ricapita**: cercare il movimento per importo e causale, poi `reconcile_movement(
> p_bt_id, p_payable_id)`. E ricordare che l'anticipo non e' un errore del motore: e' una
> scelta di prudenza documentata qui.


> ## 🏷️ IL METODO ARRIVA DALLA CATEGORIA, E LA BANCA NON E' PIU' UN'ANOMALIA (2026-09-10) - FATTO
>
> **Patrizio**: «se ci sono delle fatture senza specifica devo collegarli alla categoria che
> puo' far capire che modalita' di pagamento ha, poi la banca di pagamento che cazzo me ne
> frega se non c'e'».
>
> **(A) La categoria porta il metodo (`20260910_213` + `214`).** `cost_categories` aveva solo
> `auto_debit_card`, che marcava la spesa ma non diceva niente al fornitore. Ora ha
> `default_payment_method`: quando la fattura non dichiara il codice MP (due volte su tre) il
> profilo prende il metodo da li'. Precedenza: **codice MP in fattura → metodo della
> categoria → bonifico come ultima spiaggia**, esplicita e non piu' come regola. Il bridge
> non crea piu' il fornitore col bonifico d'ufficio: se la fattura tace lascia il campo vuoto
> e lo decide il profilo, chiamato subito dopo.
>
> Prepopolate a `carta_credito` le tre categorie gia' marcate a carta (Viaggi, mezzi e
> carburante, Acquisti on line). Le altre restano vuote e si impostano dal pannello
> «Gestisci categorie», dove e' stata aggiunta la tendina «Come si paga di solito».
> **Dedurre il metodo dallo storico delle scadenze non funziona**: e' inquinato dal vecchio
> default, con «bonifico» prevalente in 22 categorie su 23.
>
> **Prova a secco su NZ** (fornitore fittizio con P.IVA inventata, fattura BELLUCO senza
> `dati_pagamento`, rollback forzato): nasce con metodo **carta di credito**, categoria
> «mezzi e carburante», piano immediato alla data fattura, e la scadenza esce come addebito
> automatico al 20/10. Prima nasceva «bonifico» e finiva nel riquadro rosso.
>
> **(B) Via la segnalazione «banca di pagamento mancante».** `fn_supplier_config_anomaly` la
> apriva per Ri.Ba., RID, SDD e carte. Ma quel conto **non entra in nessun calcolo**:
> verificato, non e' usato nel cash flow ne' nel saldo impegnato; e' solo un default per la
> scadenza e un bonus di dieci punti in `try_match_bank_transaction`. Erano 11 righe rosse
> per un dato che nessuna fattura contiene. Il campo resta, la segnalazione no.
>
> **Esito NZ: anomalie aperte da 18 a ZERO.** Restano solo i due fornitori inseriti a mano
> senza fatture elettroniche (Tari Valdichiana, Westi Srl), che non generano segnalazioni.
> Da notare: la mail a Sabrina sul conto della carta resta utile per il cash flow, ma non e'
> piu' un blocco.


> ## 📐 IL FORNITORE HA SEMPRE UN PIANO (2026-09-10) - FATTO
>
> **Patrizio, sulla stessa riga rossa**: «se arriva un fornitore nuovo e' perche' A-Cube ha
> scaricato una fattura, e dentro la fattura ci sono gia' i dati per creare il fornitore, e
> se c'e' una fattura c'e' una modalita' di pagamento».
>
> **Il principio e' giusto, il presupposto no.** Misurato su NZ: delle 458 fatture degli
> ultimi 90 giorni solo **152** portano il blocco `DatiPagamento` (facoltativo nella fattura
> elettronica), e delle 306 che non lo portano appena **5** scrivono qualcosa sul pagamento
> nel testo libero. Bar, distributori, negozi e ristoranti non lo compilano quasi mai.
>
> **Quindi la risposta non e' «leggere meglio», e' «non chiedere».** Migration
> `20260910_212` (NZ+Made+Zago, md5 identico): quando la fattura non porta i termini, il
> profilo scrive la REGOLA STANDARD invece di lasciare il piano vuoto, e la marca in
> `profile_from_invoice_fields` come `piano_standard` (non `piano_pagamento`):
>   - metodo carta o contanti → data fattura, 0 giorni, 1 rata;
>   - tutti gli altri → fine mese, 30 giorni, 1 rata (la regola che il sistema applicava
>     comunque come ripiego nei calcoli: cambia che ora e' scritta e visibile).
>
> **Un piano standard non e' una scelta umana**: la prima fattura che porta scadenze vere lo
> sostituisce, e il marcatore torna `piano_pagamento`. Un piano scritto a mano resta
> intoccabile come prima.
>
> **Dettaglio che mancava**: il piano si considera assente quando manca la BASE, non quando
> sono vuoti tutti e tre i campi. Adobe aveva `numero_rate = 1` senza base ne' giorni, un
> piano a meta' e inutilizzabile, che con la vecchia condizione sarebbe rimasto tale.
>
> **Esito NZ**: fornitori auto-creati senza piano da 14 a **0**; 12 col piano standard
> marcato. Restano senza piano solo Tari Valdichiana e Westi Srl, creati a mano e senza
> fatture elettroniche, dove la scelta e' di chi li ha inseriti. La segnalazione «fornitore
> non riconosciuto» ora non nasce piu' per costruzione.


> ## 🚦 «FORNITORE NON RICONOSCIUTO» SOLO A CHI HA UNA DILAZIONE DA DECIDERE (2026-09-10) - FATTO
>
> **Domanda di Patrizio** guardando il riquadro rosso in Fatturazione: «perche' ho ancora
> questi che non sono stati sistemati, visto che hai tutte le informazioni nelle fatture
> per risolverle da solo?».
>
> **Perche' la segnalazione chiedeva la cosa sbagliata.** Il ramo (C) di
> `rpc_refresh_payment_anomalies` apriva «fornitore non riconosciuto» a ogni fornitore
> auto-creato con `payment_base` NULL, anche a chi si paga con la CARTA. Li' un piano rate
> non esiste: la spesa e' gia' fatta e il conto viene addebitato il 20 del mese dopo.
> Nessuna fattura potra' mai rispondere, quindi la riga rossa sarebbe rimasta per sempre.
>
> **I dati.** Le 7 segnalazioni aperte su NZ erano tutte cosi': BELLUCO, CRESCIMANNA, Hills,
> Only The Food, PIETRASANTA e Poke House hanno TUTTE le scadenze con `is_auto_debit = true`;
> BIZAY non ha nemmeno una scadenza a sistema.
>
> **Il fix (`20260910_211`, NZ+Made+Zago, md5 identico sui 3)**: il piano serve solo a chi ha
> almeno una scadenza degli ultimi 12 mesi che si paga davvero a mano (non addebito
> automatico, non carta, non contanti); chi ha come metodo carta o contanti non viene mai
> segnalato. Le segnalazioni gia' aperte per quel motivo si chiudono al refresh, e la
> migration le chiude subito con un UPDATE mirato per non lasciare il riquadro sporco.
> **Esito**: da 18 a 11 anomalie aperte.
>
> **Cosa resta di proposito**: le 11 «banca di pagamento mancante». Quella e' una domanda
> vera e la risposta NON e' nella fattura: il documento porta l'IBAN del fornitore, cioe'
> dove versi i soldi, mentre serve sapere da quale conto TUO esce l'addebito della carta (o
> su quale conto la banca presenta le Ri.Ba. di MARF). Lo sa solo l'amministrazione: bozza
> mail a Sabrina gia' pronta.
>
> **Incrocio con l'altra sessione (importante)**. Nello stesso pomeriggio una sessione
> parallela ha lavorato su `fn_payable_auto_debit` (addebiti diretti automatici) mentre qui
> si applicava la 207. Le due migration si sono sovrascritte a vicenda; la fusione e' nel
> file `20260910_210_fusione_addebiti_diretti_e_mp_dichiarato.sql`, e la versione viva sui 3
> tenant contiene entrambe le logiche (verificato: `v_altro` della 207 + lista MP09..MP21
> della 209, md5 uguale sui tre). **Lezione operativa**: prima di applicare una funzione
> gia' toccata di recente, rileggere la definizione VIVA e non fidarsi del file nel repo.


> ## 🛒 AMAZON SI PAGA A BONIFICO, NON A CARTA (2026-09-10) - FATTO
>
> **Chiarimento di Patrizio**: «amazon viene pagato con bonifico».
>
> **Da dove veniva l'errore.** La 201 citava Amazon come il caso di un fornitore che
> «dichiara MP05 ma va a carta per anagrafica». Sbagliato due volte: in anagrafica
> Amazon ha `bonifico_ordinario`, e la carta arrivava dalla CATEGORIA «Acquisti on
> line», che ha `auto_debit_card = true`. Da li' anche la scadenza spostata al 20 del
> mese dopo. In banca il quadro e' netto: bonifici ad «Amazon Payments Europe» su tre
> conti (BCC Valdarno, Intesa, Banco Fiorentino), spesso a saldo di piu' fatture
> insieme («saldo fatture dec. marzo»), 51 fatture da inizio anno per ~2.300.
>
> **Il fix strutturale (`20260910_207`, NZ+Made+Zago, md5 identico sui 3)**: la regola
> della 201 diventa generale. `fn_payable_auto_debit` ora cattura QUALUNQUE codice MPxx
> dall'XML (prima cercava solo MP08 e MP01) e, se il codice dichiarato non e' MP08
> (carta) ne' MP01 (contanti), ne' la categoria ne' l'anagrafica possono spostare la
> riga a carta. Bonifico, assegno, Ri.Ba., MAV, bollettino e addebiti diretti sono
> tutti «canale gia' dichiarato». MP08, MP01 e lo scontrino invariati.
>
> **I dati (`20260910_208`)**: 11 righe Amazon aperte per 371,22, da carta a
> `bonifico_ordinario`, `is_auto_debit` spento, scadenza ricalcolata. Le fatture Amazon
> non portano `data_scadenza_pagamento`, quindi vale il piano fornitore (fine mese 30
> giorni, 1 rata): dal 20/09 e 20/10 si passa a 30/09 e 31/10. Importi e stato
> invariati. Backup in `payables_backup_carta_20260910`, una riga di audit per scadenza
> con vecchio metodo e vecchia data. **Ordine obbligatorio: 207 prima, 208 dopo**,
> altrimenti il trigger rimette la carta nella stessa transazione.
>
> **Perimetro misurato prima di applicare**: le scadenze aperte a carta con un MP
> diverso da MP08/MP01 erano 11, tutte Amazon. Nessun altro fornitore cambia. Dopo:
> zero. Made e Zago: nessuna riga in condizione, funzione allineata lo stesso.
>
> **Coda**: la categoria «Acquisti on line» resta marcata «si paga con carta», e va
> bene: serve per gli acquisti on line pagati davvero con carta, dove la fattura non
> dichiara nulla. Amazon non ci finisce piu' perche' la sua fattura parla.


> ## 💳 IL METODO DEI FORNITORI VECCHI ALLINEATO ALLE FATTURE (2026-09-10) - FATTO
>
> **Richiesta di Patrizio** subito dopo la 204: «allinealo a quello scritto nelle
> fatture, hai sistemato quelli pendenti e quelli vecchi quindi?».
>
> **Il punto lasciato aperto dalla 204.** I fornitori nuovi nascono col metodo
> dichiarato in fattura, ma i 256 gia' a sistema portavano il
> `payment_method = 'bonifico_ordinario'` scritto d'ufficio dal vecchio bridge,
> anche quando le loro fatture dicono altro.
>
> **Criterio (migration `20260910_205`, NZ+Made+Zago).** Codice MP prevalente delle
> fatture del fornitore negli ultimi 18 mesi, con almeno il 60% delle fatture
> d'accordo; si allinea **solo** chi ha ancora il default d'ufficio
> `bonifico_ordinario`, perche' un metodo diverso e' stato scelto da qualcuno; il
> confronto passa da `fn_sdi_mp_to_payment_method(mp, attuale)` e quindi ragiona per
> **famiglia**, non per etichetta (un riba_60 non torna riba_30, il termine e' scelta
> dell'azienda). Dove i pagamenti gia' riconciliati dicono su quale conto e' passato
> quel fornitore, si compila anche la banca di addebito.
>
> **Il caso che il criterio protegge**: Amazon dichiara MP05 in fattura ma va a carta
> per anagrafica (regola della 201). Un allineamento cieco l'avrebbe riportata a
> bonifico, disfacendo il lavoro di ieri.
>
> **Esito NZ**: 25 fornitori allineati, 11 a carta di credito, 6 a contanti, 5 a SDD
> core, 1 a SDD B2B, 1 ad assegno, 1 a Ri.Ba.; banca dedotta per 7. Zero campi diversi
> da metodo e banca modificati (confronto contro `suppliers_backup_metodo_20260910`).
> Made e Zago: nessun fornitore in condizione.
>
> **Le scadenze pendenti (migration `20260910_206`)**. Controllate tutte le scadenze
> aperte contro la modalita' dichiarata nella loro fattura. Le divergenze vere erano
> 4 righe per **10.970,12** aperti (MARF 2026-FVI-000166 e faliero grafica 208/2026):
> fattura MP12, cioe' Ri.Ba. che la banca presenta da sola, e riga a bonifico, cioe'
> un pagamento che sarebbe partito a mano. Il modo piu' rapido per pagare due volte.
> Allineate a Ri.Ba. con backup e audit; date, importi e stato invariati (verificato
> a secco prima di applicare).
>
> **Divergenze lasciate stare di proposito**, perche' sono regole volute e non errori:
> Amazon MP05 a carta (201), i locatori outlet a addebito diretto (NZ_ONLY 202), e le
> righe riba_60/riba_90 su fatture MP12, dove cambia il termine e non il canale.
>
> **Coda per Patrizio**: 11 fornitori ora chiedono la banca di addebito (10 carte e
> MARF in Ri.Ba.) e compaiono in Fatturazione come «banca mancante». Il conto della
> carta aziendale non e' deducibile dai dati: tra i `bank_accounts` di NZ ci sono solo
> conti correnti, nessun conto carta. Serve che lo indichi lui una volta sola.


> ## 🧾 IL FORNITORE NUOVO NASCE CONFIGURATO DALLA FATTURA (2026-09-10) - FATTO
>
> **Domanda di Patrizio** dalla pagina Fatturazione: «ci arrivano anche fornitori
> nuovi e tu mi crei una lista da caricare, ma se arrivano vuol dire che sono
> arrivate delle fatture, e le info sono tutte nella fattura, modalita' di
> pagamento compresa. Perche' non lo fai?».
>
> **Aveva ragione, e il buco era grosso.** Il bridge A-Cube leggeva la fattura solo
> per generare la scadenza; il fornitore lo creava con un default fisso uguale per
> tutti (`payment_terms 30`, `payment_method 'bonifico_ordinario'`) e nient'altro.
> Fotografia di NZ prima dell'intervento: 269 fornitori su 269 senza codice fiscale,
> senza indirizzo e senza regime fiscale, 256 senza IBAN, 180 senza categoria, 25
> senza piano di pagamento (sono quelli che finivano nel riquadro rosso «fornitore
> non riconosciuto»). Le fatture quei dati li avevano: 1.038 su 1.325 portano sede e
> regime fiscale del cedente, 821 il codice fiscale, e 222 delle 293 degli ultimi 60
> giorni portano `dati_pagamento` completo (IBAN, istituto, MP, TP, scadenze).
>
> **Cosa fa adesso** (migration `20260910_204`, NZ+Made+Zago, md5 identico sui 3):
> - `fn_invoice_cedente_profile(doc)`: legge il CedentePrestatore dal JSON del bridge
>   o dall'XML puro (codice fiscale, indirizzo, CAP, comune, provincia, nazione,
>   regime fiscale) piu' IBAN e istituto dal primo dettaglio di pagamento. L'IBAN
>   entra solo se ha la forma di un IBAN.
> - `fn_supplier_profile_from_invoice(...)`: scrive quei dati sul fornitore
>   **riempiendo solo i campi vuoti**, ricava il piano dalle scadenze dichiarate
>   (numero rate, giorni, base data fattura o fine mese quando la scadenza cade
>   nell'ultimo giorno del mese) e la categoria dalle righe (`fn_categorize_from_lines`
>   della 200). Ritorna l'elenco dei campi compilati.
> - `sync_acube_sdi_passive_to_payable`: la fattura elettronica viene registrata prima
>   del fornitore (serve il suo id per la traccia), il fornitore nuovo nasce col metodo
>   **dichiarato in fattura** invece del bonifico d'ufficio, e subito dopo passa dal
>   profilo; solo allora si rileggono piano, banca e metodo per generare le rate.
> - `rpc_backfill_supplier_profiles()` (contabile/super_advisor) per ripassare a mano
>   i fornitori con campi ancora vuoti.
> - Tre colonne additive su `suppliers` per la trasparenza:
>   `profile_from_invoice_id/_at/_fields`. La scheda fornitore in `Fornitori.tsx`
>   mostra sotto l'anagrafica da quale fattura arrivano i dati e quali sono.
>
> **La regola che governa tutto: si riempie, non si sovrascrive.** Un valore messo a
> mano non viene mai toccato da una fattura successiva, esattamente come gia' faceva
> l'import XML manuale (`importEngine.ts`). Il metodo di pagamento dei 256 fornitori
> gia' a sistema resta quello che c'e': non sappiamo quali siano stati scelti da
> Sabrina e quali siano il default d'ufficio, quindi non si tocca (da decidere con
> Patrizio se allinearli al codice MP delle loro fatture).
>
> **Test a secco su NZ** (DO block con rollback forzato, replay di 3 fatture reali):
> BELLUCO (nessun `dati_pagamento`) compila la sola anagrafica e non inventa un piano;
> MARF 2026-FVI-000175 ricava fine mese 60 gg 2 rate e genera 31/10 + 30/11 da 3.725,76,
> identiche a quelle vere; nessuna scadenza cambia forma rispetto a prima.
>
> **Backfill una tantum** (backup integrale in `suppliers_backup_profilo_20260910`,
> RLS attiva). Esito NZ: codice fiscale 0 → 191, indirizzo 0 → 253, regime fiscale
> 0 → 256, IBAN 13 → 103, piano 242 → 255, categoria 89 → 125. Controllo di
> non-regressione: **zero** campi gia' valorizzati modificati (confronto riga per riga
> con il backup su piano, metodo, IBAN, categoria, codice fiscale, nomi, banca).
> Fornitori senza piano con fatture recenti: da 14 a 8, e quegli 8 hanno fatture che
> davvero non portano la sezione pagamenti. Made ha 1 fornitore (profilato), Zago 0.
>
> **Perimetro**: nessun payable e' stato creato, modificato o cancellato dal backfill;
> l'unico trigger su `suppliers` e' `trg_suppliers_autoslug`.


> ## ✎ IL FLAG «CHIUSA A MANO» NON PUO' SOPRAVVIVERE A UNA RIAPERTURA (2026-09-04) — FATTO
>
> **Segnalazione di Patrizio** dallo Scadenzario: «cosa ci fa Spm tra le aperte se
> la dai per chiusa?». La riga Spm Investigazioni 31 del 26/02/2026 (110,00)
> mostrava insieme lo stato **Scaduto** e il badge **Chiusa a mano**, con la
> colonna Conto «A mano · Lilian Mammoliti · 06/08».
>
> **Due fonti per la stessa domanda.** Lo stato lo ricalcola
> `update_payable_status` dall'importo pagato, che era 0. Il badge e la colonna
> Conto leggono invece `closed_manually`, rimasto acceso da una chiusura vecchia.
> Nel partitario ci sono due sole azioni: pagamento go-live (17/06) e chiusura a
> mano di Lilian (06/08). Poi il 04/09 alle 09:07 UTC un UPDATE diretto ha
> azzerato `amount_paid` senza spegnere il flag e senza registrare l'azione
> «riapertura»: non e' passato da `reopen_payable`, che fa entrambe le cose.
> Nello stesso secondo sono state toccate altre due righe della distinta Intesa
> del 03/09. **La strada buona non e' il problema: lo sono gli UPDATE diretti**
> (rimozione da distinta, allineamenti massivi, correzioni a mano).
>
> **Il dato.** Patrizio conferma che la fattura e' stata pagata, data e mezzo non
> ancora noti. In banca non c'e' riscontro: i tre bonifici Spm da 110,00 del 2026
> hanno causali esplicite e sono gia' assegnati (04/02 fattura 13, 04/06 da
> 220,00 per le 45 e 63, 14/07 fattura 81, 07/08 fattura 103). Chiusa a mano con
> `NZ_ONLY_20260904_182` usando come data quella della chiusura di Lilian
> (06/08/2026), con il motivo che dice esplicitamente che data e mezzo restano da
> confermare. Backup in `_bkp_spm31_20260904`.
>
> **Il fix strutturale (`20260904_182`, NZ+Made+Zago, md5 identico sui 3)**:
> - `fn_payable_clear_stale_manual_close` + trigger
>   `trg_payable_zz_clear_stale_manual_close` (BEFORE INSERT OR UPDATE): se una
>   riga resta senza pagato, senza movimento bancario e senza pagato provvisorio,
>   e il suo stato non e' pagato/parziale/nota di credito/annullato, il flag si
>   spegne da solo insieme a `manual_close_reason`. Il prefisso `zz` nel nome e'
>   voluto: i trigger BEFORE scattano in ordine alfabetico e questo deve vedere lo
>   stato gia' ricalcolato da `trg_payable_status`. Le note di credito sono
>   escluse, perche' per loro `close_payable_manually` accende il flag senza
>   toccare `amount_paid` ed e' corretto cosi'.
> - `v_payables_operative`: `payment_source` vale `'manuale'` solo se la riga e'
>   davvero chiusa (stato pagato/parziale/nota di credito, oppure pagato diverso
>   da zero). `security_invoker = on` mantenuto.
> - `ScadenzarioSmart.tsx`: il badge viola compare solo su una riga davvero
>   chiusa, non piu' al solo accendersi del flag.
>
> **Coda**: la verifica tornava 1 invece di 0 per MILANI 26/A del 12/05/2026,
> autofattura reverse charge gia' nascosta, con lo stesso flag residuo. Spento
> con `NZ_ONLY_20260904_183` (solo il flag, backup in `_bkp_milani26a_20260904`).
>
> **Test a secco su NZ** (DO block con rollback forzato): un UPDATE diretto che
> azzera `amount_paid` su una riga chiusa a mano ora lascia
> `closed_manually = false`, motivo vuoto e `payment_source` nullo nella vista,
> quindi niente badge. **Verifica finale sui 3 tenant**: zero righe aperte col
> flag acceso, trigger presente, vista con `security_invoker = on`, md5 di vista
> e funzione identici.

> ## 🔍 CONTROLLO ESTESO SUI DOPPIONI (2026-09-04) — FATTO
>
> **Domanda di Patrizio** dopo il caso SIGNORINI: «controlla se ci sono altri
> fornitori con lo stesso problema».
>
> **Sulla ritenuta d'acconto, no.** Le 9 fatture NZ con ritenuta (RUBINI, Impresa
> Valdarno, Marchetti, SIGNORINI 191 e 563, BOSCHETTI, VALIA, ROCCIOLA, Studio
> Scandella) tornano tutte: somma delle rate = totale meno ritenuta. Made ha 4
> fatture elettroniche e nessuna con ritenuta, Zago zero.
>
> **Allargando il controllo** (righe aperte che duplicano righe gia' pagate dello
> stesso fornitore; fatture le cui rate non sommano al totale, escluse le righe
> gia' nascoste) sono usciti sette casi, tutti anteriori al 31/07/2026 e quindi
> invisibili al pannello anomalie, che parte da quella data. Due filoni distinti.
>
> **Filone 1 — lotto del 10/07/2026 alle 06:48/06:49.** Ha inserito righe con
> `installment_total` NULL sopra rate gia' esistenti. La dedup lavora sulla chiave
> `(electronic_invoice_id, coalesce(installment_number,1))`: con
> `installment_number` 2 o 3 le righe sono passate. MINGARDO era gia' annullata,
> TANESINI gia' nascosta. Restavano:
>
> | Fornitore | Fattura | Totale | Nel gestionale | Effetto |
> |---|---|---|---|---|
> | faliero grafica snc | 149/2026 | 447,01 | 894,02 su 3 righe | 447,01 aperti su fattura chiusa |
> | GLS ENTERPRISE | 959581 | 157,53 | 315,06 su 2 righe | pagato doppio |
> | MCA SRL | 00494/2026/FPR | 76,50 | 153,00 su 3 righe | pagato doppio |
>
> **Filone 2 — ripulitura doppioni del 06/08/2026 troppo aggressiva su MIAN.**
> Le fatture 379, 394, 397 e 400 hanno un piano che divide l'importo in tre rate
> **identiche per costruzione**. Il controllo «doppione identico» le ha scambiate
> per copie e ne ha nascosta una a testa (`is_placeholder = true`, che la vista
> `v_payables_operative` esclude). Prova che erano rate vere: le tre sommano al
> centesimo al totale, con due sole manca un terzo. Gia' pagate, quindi nessun
> debito aperto, ma il pagato verso MIAN risultava piu' basso di **5.392,40**.
>
> **Fix (migration `NZ_ONLY_20260904_179`, solo UPDATE, backup in
> `_bkp_doppioni_20260904` con RLS attiva)**: le tre righe del filone 1 annullate,
> con `amount_paid` e `payment_date` azzerati sulle due gia' chiuse; le quattro
> rate MIAN rimesse visibili. 7 UPDATE, 7 righe di audit in `payable_actions`.
>
> **Verifica**: la query di controllo su TUTTE le fatture NZ (somma rate visibili
> contro totale al netto della ritenuta, note di credito col segno) ora torna
> **zero righe**. MIAN 379+394+397+400 = 16.177,20 pagati, GLS 157,53, MCA 76,50,
> faliero aperto solo la 208/2026 in due rate.
>
> **Non toccate**: le 54 righe nascoste che sono documenti reverse charge
> (TD16/TD17/TD18), nascoste apposta perche' non sono debiti, e le due TANESINI
> 8/1789 e 8/1791, dove la riga nascosta era davvero di troppo (fattura da 2 rate
> con 3 righe).

> ## 💸 RITENUTA D'ACCONTO: SCADENZE GONFIATE E DOPPIONI (2026-09-04) — FATTO
>
> **Segnalazione di Patrizio**: SIGNORINI ASSOCIATI, fattura 563 del 14/07/2026 da
> 4.648,88, «scaduta» nello scadenzario. L'estratto conto del fornitore al 03/09/2026
> la dava chiusa: aperte solo le notule 517 del 23/05 (5.475,46) e 765 del 04/08
> (4.832,04), totale 10.307,50.
>
> **I numeri della parcella** (TD06 con cassa e ritenuta): imponibile 3.664,00 +
> cassa TC08 4% 146,56 = 3.810,56; IVA 22% 838,32; totale documento 4.648,88;
> ritenuta RT02 20% **732,80**; `DatiPagamento/ImportoPagamento` **3.916,08** al 14/07,
> MP05. Il bonifico CBI del 13/07/2026 (movimento `b7b9040b…`, -3.917,83 = 3.916,08 +
> 1,75 di commissioni) e' esattamente quello, ed era gia' agganciato alla riga
> `SPN_32`: la notula di quella parcella, pagata il giorno prima dell'emissione.
> Il flusso CBI non riporta il beneficiario, l'aggancio regge su importo, data ed
> estratto conto.
>
> **Difetto 1 — il bridge ignorava la ritenuta.** La deduzione viveva solo in
> `fn_invoice_to_payable`, che pero' esce subito con
> `if NEW.acube_uuid is not null then return NEW`. Da quando c'e' quella guardia,
> ogni fattura passiva A-Cube con ritenuta generava la scadenza sul **totale
> documento** invece che sull'importo da pagare.
> `sync_acube_sdi_passive_to_payable` non nominava la ritenuta in nessun ramo.
>
> **Difetto 2 — l'aggancio notula/fattura della 098 non vedeva la coppia.** Il ramo
> (b) cerca la notula per lordo uguale a +/- 0,01: 3.916,08 contro 4.648,88 non
> combacia, differenza esattamente la ritenuta. Il merge si e' quindi attaccato a
> una terza riga manuale da 4.648,88 inserita il 16/07, quella rimasta scaduta.
>
> **Fix codice (migration `20260904_176`, NZ+Made+Zago, funzioni identiche sui 3,
> md5 verificato)**: `sync_acube_sdi_passive_to_payable` calcola la ritenuta con
> `fn_invoice_withholding(xml, payload)` e genera le scadenze su
> `v_net_due = totale - ritenuta`, valorizzando `payables.withholding_amount`.
> Il ramo N rate accetta rate che sommano al netto (caso normale con ritenuta)
> oltre che al lordo, e in quel secondo caso le riproporziona come gia' fa
> `fn_invoice_to_payable`; la ritenuta e' ripartita fra le rate col residuo
> sull'ultima. Piano fornitore e fallback: stessa logica sul netto.
> Le note di credito (TD04/TD08) restano di proposito sul totale documento.
> `fn_prevent_duplicate_payable` ramo (b): la notula candidata puo' combaciare col
> lordo della riga in arrivo **oppure** con quel lordo piu' la ritenuta; resta la
> regola che si fonde solo se la candidata e' UNA sola.
>
> **Con ritenuta = 0 il comportamento e' identico a prima.** Verificato a secco su
> NZ (DO block con rollback forzato) su tre forme reali: rata unica dai termini in
> fattura (SAN MAURO 26-0799), 2 rate da piano fornitore (S.B.A. 872FV2026), 2 rate
> dalla fattura (Beyond FPR 49/26). Importi e date identici riga per riga.
> Replay della 563 col nuovo codice: scadenza 3.916,08 con ritenuta 732,80, e il
> match notula la aggancia da solo a `SPN_32`.
>
> **Dati (migration `NZ_ONLY_20260904_176`, solo UPDATE, backup in
> `_bkp_signorini_563_20260904` e `_bkp_signorini_563_ei_20260904`, RLS attiva)**:
> la fattura elettronica registra la ritenuta 732,80; la riga doppione da 4.648,88
> e' annullata e sganciata (rinominata `563-DOPPIONE-ANNULLATO` perche' l'indice
> unico `payables_company_supplier_invoice_installment_key` non esclude gli
> annullati); `SPN_32` assorbe la fattura come previsto dalla 098, diventa la 563
> del 14/07/2026 da 3.916,08 con ritenuta 732,80, imponibile 3.810,56 + IVA 838,32,
> pagata, movimento e riconciliazione invariati, `payment_date` portata al 13/07
> (data vera del bonifico). Scadenza lasciata al 30/06/2026 dove l'aveva messa
> Sabrina. **Esito**: aperto verso SIGNORINI = 5.475,46 + 4.832,04 = **10.307,50**,
> identico all'estratto conto.
>
> **Perimetro**: caso unico. Le altre 8 parcelle con ritenuta su NZ (RUBINI, VALIA,
> SCANDELLA, BOSCHETTI, ROCCIOLA, MARCHETTI, Impresa Valdarno, e la 191 dello stesso
> SIGNORINI) hanno gia' `withholding_amount` corretto e payable al netto: sono tutte
> anteriori alla guardia `acube_uuid`. Made: 4 fatture elettroniche, nessun caso.
> Zago: zero. Query di controllo nel file 176.
>
> **Effetto collaterale sistemato nello stesso giro (migration `20260904_178`,
> NZ+Made+Zago)**: il controllo «importo non quadra» di
> `rpc_refresh_payment_anomalies` confrontava la somma delle rate con il TOTALE
> DOCUMENTO. Con le scadenze ora al netto, ogni parcella con ritenuta sarebbe
> diventata un falso positivo garantito. L'atteso e' passato a
> `gross_amount - coalesce(withholding_amount, 0)`; le note di credito restano su
> `-abs(gross_amount)` perche' il ramo NC del bridge resta sul totale documento.
> Con ritenuta = 0 il confronto e' identico a prima. Guide aggiornate
> (`pageGuides.ts`: Scadenzario, anomalie Fatturazione, FAQ).
>
> **Nota**: `fn_invoice_withholding` e `fn_electronic_invoice_withholding` esistevano
> sui 3 tenant senza file di migration nel repo. Versionate con `20260904_177`
> (copia esatta, md5 identico prima e dopo su tutti e 3). Attenzione: il trigger
> scatta su INSERT o su UPDATE di `xml_content`, quindi le fatture entrate prima che
> esistesse hanno `withholding_amount = 0` anche se la ritenuta c'e' nel payload.

> ## 🧾 I TERMINI SCRITTI IN FATTURA VINCONO SUL PIANO FORNITORE (2026-09-03) — FATTO
>
> **Regola di Patrizio**: «quando arriva la fattura devi leggere la modalità di
> pagamento e la tipologia di pagamento: se viene dalla fattura vuol dire che il
> fornitore si aspetta quella».
>
> **Caso**: BELLA BIJOUX fattura 524 del 04/08/2026, 4.280,98 €. In fattura
> «MP05 bonifico, TP02 pagamento completo, scadenza 05/08». Il bridge l'aveva
> ignorata e aveva generato la scadenza dal piano fornitore (fine mese 30 gg →
> 30/09, `payment_method_code` NULL). Il bonifico istantaneo era uscito dalla BCC
> Valdarno il 04/08 stesso, ma la riga risultava «da pagare» al 30/09. Sabrina la
> dava «pagata con carta»: la fattura dice bonifico, e bonifico è stato. Chiusa con
> `reconcile_movement` (movimento `38fae3e1…` ↔ payable `e7fd8078…`).
>
> **Difetto sistemico**: la 089 doveva essere un FALLBACK, ma il ramo «rata unica»
> del bridge faceva passare il piano PRIMA dei termini in fattura. Con 241 fornitori
> su 261 dotati di piano, quasi ogni fattura a rata unica dal 31/07 ha ricevuto
> date e metodo del piano invece di quelli del fornitore. Su NZ: 99 righe generate
> dal piano, 70 ancora aperte, di cui 9 con carta (MP08) rimaste aperte perché il
> ramo piano azzerava il codice MP e `fn_payable_auto_debit` non scattava.
> Made e Zago: 0 righe (nessuna fattura passiva con piano).
>
> **Fix (migration `20260903_170`, NZ+Made+Zago, funzioni identiche sui 3)**:
> nuova precedenza in `sync_acube_sdi_passive_to_payable`:
> 1. N ≥ 2 rate in fattura che quadrano → N scadenze dalla fattura
> 2. almeno una scadenza con importo in fattura → 1 scadenza alla data del fornitore
> 3. nessun termine in fattura + piano fornitore → piano (089, invariato)
> 4. altrimenti → rata unica a data fattura
>
> Il metodo viene da `fn_sdi_mp_to_payment_method(MP, default fornitore)`: il codice
> MP decide la famiglia (bonifico / riba / carta / sdd / contanti…), e se il default
> del fornitore è una variante della stessa famiglia (riba_60, riba_90,
> carta_debito, sdd_b2b) si conserva quella, perché la fattura non distingue il
> termine RI.BA. Così REALCART resta riba_90 e GLADIOTEX riba_60. In tutti i rami
> si assegna la banca del fornitore. `electronic_invoices.payment_method` /
> `payment_terms` ricevono ora MP e TP (prima NULL dal bridge). Nota sulla riga:
> «Termini letti dalla fattura (MP05 Bonifico) TP02».
>
> **Carta (MP08)**: la 083 (chiusura immediata) è stata sostituita a suo tempo da
> `fn_payable_auto_debit` (is_auto_debit, carta_credito, scadenza al 20 del mese
> successivo). Con il codice MP08 ora sempre valorizzato, anche le fatture con
> payload JSON (senza XML) finiscono in addebito automatico invece di restare
> aperte come bonifico.
>
> **Test** (DO block con rollback forzato su NZ, nessun dato scritto): MP05 con
> scadenza 10/09 → 10/09 bonifico (piano 30/09 ignorato); MP12 due rate → due
> scadenze riba_90; nessun termine → piano fine mese riba_90; MP08 → carta,
> addebito automatico al 20/09.
>
> **Riallineamento del pregresso (FATTO, ok di Patrizio «pubblica e riallinea le
> righe aperte con backup»)**: migration `NZ_ONLY_20260903_171`. Perimetro: righe
> generate dal piano, aperte, senza acconti né movimenti agganciati, non in
> distinta, con codice MP in fattura e al massimo una scadenza. Backup integrale
> in `_bkp_riallineo_termini_20260903` (RLS attiva). Date e metodo portati ai
> termini in fattura, nota con i valori precedenti; le MP08 sono passate da sole in
> addebito automatico carta (trigger `fn_payable_auto_debit`). Esito: 52 righe
> riallineate, 9 carte in addebito automatico. Restano dal piano 17 righe: le
> fatture senza termini (MIAN, S.B.A., GLS, CIGIERRE, IP SERVICES, C.C.S., EniMoov),
> dove il piano è la fonte giusta, e Humatics/ARCO già impegnate in distinta RI.BA,
> escluse apposta.

> ## 🔁 RATE SCAMBIATE — DWS 26VAL-0987 e motore v4 (2026-09-03) — FATTO
>
> **Segnalazione di Patrizio** dalla tab Movimenti: «c'è il movimento ma me lo hai lasciato
> aperto tra le scadenze ma lo dai per riconciliato». Due SDD DWS da 11.927,43 (13/07 e
> 10/08) risultavano riconciliati, eppure in scadenzario restava una rata DWS scaduta.
>
> **Non mancava un aggancio: erano agganciati alle rate sbagliate.** La fattura 26VAL-0987
> (35.785,87) ha tre rate SDD: 11.927,43 al 13/07, 11.927,43 al 10/08, 11.931,01 al 10/09.
> L'SDD del 13/07 era sulla rata 2, l'SDD del 10/08 sulla rata 3 (da 11.931,01, importo
> diverso). Effetto: rata 1 «scaduta» da luglio, rata 3 chiusa come pagata prima di scadere,
> e il pagato risultava 23.858,44 invece di 23.854,86.
>
> **Due cause, una per aggancio.** Il 23/07 la rata 1 era ancora placeholder, quindi
> esclusa dal motore: l'SDD del 13/07 è finito sull'unica rata visibile con quell'importo.
> Il 10/08 la rata 1 era di nuovo visibile, ma `try_match_bank_transaction` tappava il
> punteggio a 100 **prima** della classifica: rata 1 (importo esatto + fornitore + numero
> fattura = 120) e rata 3 (119,85) diventavano entrambe 100 e vinceva la prima riga letta
> dal disco. La v3 ha aggiunto la guardia sui pari merito, ma tra rate della stessa fattura
> proporre a una persona è rumore: il motore ha tutto per scegliere.
>
> **Dati** (migration `NZ_ONLY_20260903_170`, solo UPDATE, backup in
> `_bkp_dws_rate_20260903`, `_bkp_dws_bt_20260903`, `_bkp_dws_rlog_20260903`): SDD 13/07 →
> rata 1, SDD 10/08 → rata 2, rata 3 riaperta «in scadenza» al 10/09 per 11.931,01. I due
> vecchi agganci restano in `reconciliation_log` come respinti con nota; i nuovi sono
> `manual`. Made e Zago: zero casi con lo stesso pattern (query di controllo nel file).
>
> **Motore v4** (migration `20260903_170`, NZ+Made+Zago): la classifica usa il punteggio
> non tappato, il tetto a 100 resta solo sulla confidence scritta nel log. A pari punteggio
> tra rate della **stessa** fattura (stesso numero + stesso fornitore) vince la scadenza più
> vicina alla data del movimento, poi la rata con il numero più basso, senza contare come
> pari merito. Tra fatture **diverse** il pari merito resta una proposta, come in v3.
> Test a secco su NZ (transazione annullata): SDD 13/07 con tre rate aperte → rata 1;
> SDD 10/08 con rate 2 e 3 aperte → rata 2; SDD 10/08 con rate 1 e 3 aperte → rata 1.

> ## 🐺 WOLF GROUP — le scadenze aperte seguono la scheda fornitore (2026-09-03) — FATTO
>
> **Richiesta di Patrizio**: «definisci le fatture escluse, quelle in parziale, con la
> modalità di pagamento che ha da scheda fornitore».
>
> La scheda WOLF GROUP dice **bonifico ordinario, 60/90 gg DFFM su 2 rate**. Nessuna
> delle tre fatture aperte lo seguiva: erano tutte a **rata unica alla data della
> fattura**, quindi due risultavano scadute e la terza, già pagata in parte, restava
> appesa al 30/06. Il motivo non è un bug ma la **guardia forward-only della migration
> 089**: il bridge A-Cube genera le rate dal piano fornitore solo per le fatture emesse
> dal 31/07/2026, e tutte e tre sono precedenti.
>
> | fattura | prima | dopo |
> |---|---|---|
> | 218 (79.683,24, parziale) | rata unica 30/06 | una riga sola, rata 2/2 al **31/08** |
> | 285 (19.941,75) | rata unica 30/06 | 9.970,88 al **31/08** + 9.970,87 al **30/09** |
> | 357 (34.056,67) | rata unica 29/07 | 17.028,34 al **30/09** + 17.028,33 al **31/10** |
>
> **La 218 non si spezza.** L'acconto di 39.683,24 (bonifico 39.445,90 + NC n.68 da
> 237,34) è già uscito dal conto ed è agganciato a un movimento bancario: importi,
> `amount_paid` e riconciliazione **non si toccano**. Si sposta solo la scadenza sulla
> rata del piano che copre il residuo di 40.000,00. Spezzarla avrebbe creato una rata 1
> aperta per 158,38 € di differenza, cioè un residuo fantasma da smaltire a mano.
>
> Date e importi vengono da `fn_supplier_installment_schedule`, la stessa funzione che
> usa il bridge: nessun valore scritto a mano. La somma delle rate coincide **al
> centesimo** con il lordo di ogni fattura (verificato dopo l'esecuzione), il debito
> aperto verso il fornitore resta **93.998,42 €** come prima. Migration
> `NZ_ONLY_20260903_169`, backup in `_bkp_wolf_piano_20260903`, rollback nel file
> `_ROLLBACK`. Solo NZ: WOLF GROUP non esiste su Made né su Zago (verificato, 0 righe).
>
> **Restano fuori, in attesa di indicazione**: le altre due parziali del gestionale,
> GABRIEL IOSUB `10/A` (12.201,75 residui, scadenza ferma alla data fattura del 31/03)
> e MINGARDO `48` (2.802,00 residui). Stesso schema, fornitori diversi: valgono la
> stessa domanda prima di toccarle.

> ## 🧩 RATE ACCAVALLATE, NON DOPPIONI (2026-09-03) — diagnosi corretta
>
> Avevo scritto che c'erano «31 gruppi di doppioni per ~43.822 € di eccesso». **Era
> sbagliato.** La domanda di Patrizio («ma sono doppioni o sono rate? se le fatture le
> carica A-Cube com'è possibile?») ha rimesso a fuoco la cosa.
>
> **Non sono doppioni.** Per ogni fattura la somma delle rate coincide **al centesimo**
> con la fattura reale in `electronic_invoices`: GRUPPO FB 2704 → 3 rate = 32.929,02 =
> fattura; MIAN 424 → 3 rate = 10.609,12 = fattura. Nessun debito gonfiato, nessun
> importo in eccesso, niente da cancellare. Il mio conteggio moltiplicava l'importo per
> le righe «in più», ma quelle righe sono rate legittime.
>
> **Il difetto vero sta nelle DATE**: 39 piani su 105 hanno rate che si accavallano sulla
> stessa scadenza invece di distribuirsi. MIAN 424 ha tutte e tre le rate al 31/07 invece
> di 31/07, 31/08, 30/09. GRUPPO FB 2704 ha rata 1 e rata 3 entrambe al 31/08.
>
> **Non è colpa di A-Cube**: A-Cube porta le fatture, le rate le genera il gestionale.
> La funzione attuale `fn_supplier_installment_schedule` è **corretta** (per `fine_mese`
> calcola `months = prima_gg/30 + (i-1)`, quindi date sempre distinte). I piani sballati
> sono retaggio di generazioni precedenti: 34 piani su 105 hanno righe create in giorni
> diversi, segno che il piano è stato rigenerato o completato più volte con logiche
> differenti.
>
> **Da fare** (non ancora fatto): ricalcolare le sole DATE delle rate ancora aperte con
> `fn_supplier_installment_schedule`, senza toccare importi né rate già pagate o
> riconciliate. Prima serve la conferma di Patrizio, perché spostare una scadenza sposta
> il cashflow previsionale. Anomalia isolata da guardare a parte: MIAN 394 ha 2 righe per
> 4.506,68 su una fattura da 6.760,02, quindi lì manca davvero una rata.
>
> ## 🏷️ ANAGRAFICHE DOPPIE E METODI RI.BA (2026-09-03) — FATTO
>
> Migration `NZ_ONLY_20260903_166`, applicata su NZ (dati NZ-specifici).
>
> **Anagrafiche doppie.** HUMATICS e PROFASHION erano presenti due volte, una scheda con
> P.IVA e una senza. Quella di PROFASHION senza P.IVA non aveva fatture ma teneva il
> **saldo di apertura 2026 da -20.132,44 €**: la scheda vera partiva da zero e il debito
> risultava sottostimato di quella cifra. Il saldo è passato alla scheda giusta, le schede
> doppie sono **disattivate e non cancellate** (restano consultabili). Backup in
> `_bkp_merge_anagrafiche_20260903`.
>
> **Metodi di pagamento.** REALCART 555/556/557 → `riba_90`, TOP CASH 3619/A → `riba_30`,
> come indica la lista di Sabrina. Finché restavano a bonifico ordinario quelle scadenze
> stavano fuori da tutta la logica RI.BA (chiusura provvisoria, distinta, compensazione
> NC). Backup in `_bkp_riba_method_20260903`.
>
> **SHINE: tre rate, confermato da Patrizio.** L'accordo con SHINE è a tre rate, quindi il
> gestionale è nel giusto e la lista di Sabrina va letta come **importo intero della
> fattura**, non come rata. Vale per 882/26, 972/26, 1066/26, 1085/26 e 916/26.
>
> ## 📊 ENTRATE MAI RICONCILIATE (2026-09-03) — strumento pronto, esecuzione da autorizzare
>
> Il motore lavora **solo sulle uscite**: ogni `try_match_*` filtra `amount < 0`. Sul 2026:
> uscite riconciliate al 56,7% (706 su 1.246), **entrate allo 0,0% (0 su 4.261)**. Gli
> incassi POS, i versamenti e gli accrediti non vengono agganciati a niente. È un capitolo
> intero mai aperto, non un bug del v3.
>
> **Estendere il motore non serve.** Un incasso POS non ha un documento da agganciare:
> `daily_revenue`, `invoices` e `pos_imports` sono **vuote**, non esiste un ciclo attivo
> caricato. Cercare una controparte che non c'è è lavoro sprecato. Quello che serve è
> separare l'incasso che si spiega da solo da quello che una persona deve guardare.
>
> **Strumento** (migration `20260903_167`, NZ+Made+Zago): `close_incoming_movements(dry_run)`,
> stesso schema di `close_non_supplier_movements` per le uscite. Chiude per natura
> `incassi_pos` (POS, PagoBancomat, circuiti, Numia), `versamenti` (contante, cassa
> continua, ATM) e `finanziarie` (interessi, storni). Lascia fuori apposta bonifici in
> entrata, erogazioni di finanziamento, giroconti e fideiussioni: sono gli unici che
> possono avere una controparte.
>
> **Effetto su NZ** (dry run del 03/09): 7.766 entrate chiuse per 5.888.599,65 €, e
> **restano 90 movimenti** da guardare a mano — 83 bonifici per 1.211.644,52 €, un
> finanziamento da 64.100,00 €, 5 fideiussioni, un giroconto.
>
> ⚠️ **Non ancora eseguita.** Di default la funzione è in dry run e **non è agganciata al
> cron**: tocca 7.766 righe di tabella viva, quindi l'esecuzione
> (`select public.close_incoming_movements(false);`) va fatta solo con l'ok esplicito di
> Patrizio. Le righe chiuse restano riconoscibili dalla nota, quindi l'operazione è
> reversibile (vedi il file `_ROLLBACK`).

> ## 💰 ACCONTI — la disposizione si chiude, il partitario li registra (2026-09-03)
>
> **Segnalazione di Patrizio**: «non è corretto tenere aperta la distinta di WOLF GROUP,
> quell'importo in distinta è un acconto su fattura e quindi se pagato deve essere chiuso
> e registrato nel partitario». Aveva ragione su entrambi i fronti, ed erano due bug
> distinti che si sommavano.
>
> **1. La riga di distinta restava aperta per sempre.** `StoricoDistinte` considerava
> eseguita una riga solo se `payables.status = 'pagato'`. Ma una disposizione di ACCONTO
> è conclusa quando esce l'importo **disposto**, non quando la fattura è saldata: WOLF
> GROUP 218 (79.683,24) aveva 39.445,90 disposti il 6/8 e usciti il 7/8, quindi quella
> riga era finita mentre la fattura resta giustamente aperta per il residuo. La distinta
> del 06/08 sarebbe rimasta aperta all'infinito per colpa di una riga già chiusa.
> Ora una riga è eseguita se `amount_paid >= importo disposto`, con badge azzurro
> **«Acconto»** distinto dal verde «Pagato» (che resta la fattura saldata).
>
> **2. Gli acconti non entravano in partitario.** `SchedaContabileFornitore` generava la
> riga DARE solo per `status = 'pagato' && payment_date`. Un acconto su fattura ancora
> aperta spariva: i soldi erano usciti dal conto ma il debito verso il fornitore restava
> gonfiato di quella cifra. Sui dati vivi NZ, **51.865 € di debito sovrastimato**:
>
> | fornitore | saldo mostrato | saldo corretto | differenza |
> |---|---:|---:|---:|
> | WOLF GROUP | 133.356,60 | 93.693,86 | 39.662,74 |
> | MINGARDO SRLS | 31.787,00 | 20.193,00 | 11.594,00 |
> | GABRIEL IOSUB | 14.640,00 | 14.031,75 | 608,25 |
>
> Ora la riga DARE nasce da `amount_paid > 0`, senza pretendere né lo stato «pagato» né
> la data di pagamento (MINGARDO ha 11.594,00 versati e `payment_date` nullo: restavano
> comunque invisibili). Dicitura **«Acconto»** quando la fattura non è saldata,
> «Pagamento» quando lo è. `isPaid` resta il flag di fattura SALDATA: un acconto non
> chiude niente.
>
> **Nessun dato toccato**: entrambi i fix sono lato lettura, coerenti con il pattern del
> progetto (la logica di visualizzazione sta nel frontend, il DB resta intatto).

> ## 🔗 RICONCILIAZIONE v3 — la gerarchia di chiavi (2026-09-03) — FATTA
>
> **Da dove nasce.** Estratti conto luglio/agosto 2026 alla mano, la distinta di pagamento
> del 06/08 risultava aperta con 8 voci per 157.211,26 €. Erano state pagate tutte davvero:
> i movimenti c'erano in banca e nel gestionale, ma **nessuno era agganciato**. Al 31/07
> altre 99 scadenze chiuse a mano per 180.085,58 €, zero movimenti collegati. Il gestionale
> sapeva cosa doveva pagare, la banca sapeva cosa aveva pagato, e le due cose non si
> toccavano mai.
>
> **Le cinque cause, verificate una per una sui dati vivi:**
> 1. **Finestra date** `due_date + 30 giorni` in `try_match_amount_bank_transaction`.
>    DWS 26VAL-0526 scadeva il 13/04 ed è stata pagata il 07/08: fuori finestra, mai
>    proposta, benché la causale esponesse `IMPORTO BONIFICI: 35.785,87` esatto al centesimo.
> 2. **Numero fattura non normalizzato.** `invoice_number_keys('2046/01')` dava solo
>    `204601`, mai `2046`; la causale diceva `GGZ SF-2046`. Stessa cosa su `8/1660`
>    (TANESINI), `88-2026` (NIGRO), `882/26` (SHINE).
> 3. **Spese bancarie.** Sui flussi CBI la banca addebita fattura + commissioni
>    (35.785,87 + 1,75 = 35.787,62): il confronto a importo esatto falliva.
> 4. **La distinta era ignorata.** Quando una scadenza sta in una distinta sappiamo banca
>    e data della disposizione, cioè l'informazione più forte che abbiamo.
> 5. **Rischio opposto: solo importo poteva chiudere da solo.** Importo esatto (50) + data
>    esatta (20) + banca attesa (10) = 80 = soglia di `auto_exact`, senza che fornitore o
>    numero fattura fossero mai confermati. È lo scramble di SPM Investigazioni, più sotto.
>
> **La gerarchia** (migration `20260903_164_reconcile_engine_v3.sql`, NZ+Made+Zago):
> - **Livello 0 — distinta** (`try_match_distinta_bank_transaction`): la scadenza è stata
>   disposta su quella banca in quei giorni (finestra −3/+20). Applica **solo** se il
>   candidato è unico, altrimenti propone.
> - **Livello 1 — numero fattura**: `invoice_number_keys` v3 include i segmenti numerici
>   separati ed esclude gli anni isolati (1990-2035, così `2046` resta chiave valida).
>   Soglia di lunghezza: ≥5 cifre valgono da sole, 3-4 servono fornitore o distinta a
>   confermare, ≤2 mai da sole.
> - **Livello 2 — importo con tolleranza ASIMMETRICA**: il movimento può essere maggiore
>   della fattura per spese bancarie (fino a 5 € o 0,2%), **mai minore**. Più la quota
>   `IMPORTO BONIFICI` letta dalla causale CBI (`bank_movement_net`).
> - **Livello 3 — gruppo** (invariato): un movimento, N fatture, somma esatta al centesimo.
>
> **Le due guardie che contano più di tutto il resto:**
> - **GATE DI IDENTITÀ**: niente `auto_exact` senza almeno una conferma di CHI è il
>   beneficiario (fornitore in causale, numero fattura, o distinta). Su solo
>   importo/data/banca si propone e decide una persona.
> - **PARI MERITO**: se due scadenze arrivano allo stesso punteggio massimo, il motore non
>   sceglie. Sceglierne una è tirare a indovinare su un dato contabile.
>
> **Verifica** (in transazione annullata, sui dati vivi NZ):
> - 40 abbinamenti storici uno-a-uno riaperti e ripassati dal motore v3, ognuno isolato in
>   un savepoint: **32 riagganciati alla stessa identica fattura, 0 a una fattura diversa**,
>   8 fermati come proposta (fra questi, casi con `ties=2/3` a punteggio 100, cioè fatture
>   indistinguibili: esattamente lo scenario che produceva lo scramble).
> - I 5 casi del 06/08 (999 SRL, DWS ×2, GGZ, Publiacqua), rimessi allo stato di partenza,
>   vengono ora agganciati **tutti e cinque in automatico e alla fattura giusta**.
> - 60 movimenti di agosto non riconciliati: 0 auto, 17 proposte, 43 nessun match. Nessun
>   falso positivo introdotto.
>
> **Cron**: `rerun_distinta_reconciliation()` entra come primo passo di
> `run_daily_reconciliation()` (05:45), prima dei granitici.
>
> ⚠️ **Collo di bottiglia che resta**: al 03/09 ci sono **127 proposte `to_confirm` ancora
> valide** che nessuno ha mai confermato. Il motore propone bene, ma le proposte vanno
> guardate: si confermano dalla Tesoreria. Un motore più prudente senza qualcuno che
> conferma produce solo una coda più lunga.
>
> ## 🧾 SCADENZE FISCALI — aggancio al movimento bancario (2026-09-03)
>
> Le scadenze fiscali (F24, IVA, IRES/IRAP, TARI) vivevano su `fiscal_deadlines` **senza
> alcun riferimento al movimento bancario**: si potevano chiudere, ma l'addebito restava
> orfano in prima nota per sempre. Non sono spiccioli: IVA di luglio 39.063,80 € e
> IRES/IRAP rata 2/5 da 9.165,00 €, entrambe addebitate il 20/08 e mai collegate.
>
> **DB** (migration `20260903_165_fiscal_deadline_bank_link.sql`, NZ+Made+Zago): colonna
> additiva `fiscal_deadlines.bank_transaction_id` + `reconcile_fiscal_deadline(bt, fd)` e
> `undo_reconcile_fiscal_deadline(fd)`, entrambe con isolamento tenant esplicito.
>
> **Frontend** (`src/pages/ScadenzeFiscali.tsx`): premendo "Pagato" il sistema cerca le
> uscite non riconciliate di importo **esatto** nella finestra −30/+60 giorni dalla
> scadenza e chiede quale sia. Se non trova nulla chiude comunque, avvisando che resta da
> riconciliare. Etichetta "in banca" sulle scadenze agganciate. Guida `/scadenze-fiscali`
> aggiornata.

> ## 💶 SALDO PREVISIONALE — impegno RESIDUO, avviso e non blocco (2026-09-03)
>
> **Regola (Patrizio)**: i soldi di una distinta già emessa (quelle che si vedono in
> **Storico Distinte**) sono davvero impegnati e vanno tolti dalla disponibilità. Il
> previsionale però **non deve impedire** di usare il 100% del saldo reale: si vede,
> si conferma, si procede.
>
> **Calcolo** (`src/lib/committedBalance.ts`): l'impegno da sottrarre è il **residuo**,
> non il disposto pieno:
> `residuo = max(0, disposto + NC compensate − amount_paid)`
> (stessa formula di `disposizione_amount_pending` nello Scadenzario). Contare il disposto
> pieno su una fattura **pagata in parte** era un doppio conteggio: la quota già pagata è
> uscita davvero e sta già nel saldo reale. Caso reale NZ del 2026-09-03: WOLF GROUP
> fatt. 218, disposta 39.445,90 € e già pagata il 7/8 (39.683,24 € + 237,34 € di NC),
> continuava a pesare per intero → BCC Valdarno mostrava previsionale −6.621,47 € invece
> del saldo reale 32.824,43 €. Stessa correzione sugli F24 (`fiscal_deadlines.amount_paid`).
>
> **UI Scadenzario**: nessun blocco duro sui saldi. Sforo del previsionale → riga arancione
> con quanto si sta intaccando e quanto resta di reale, più conferma esplicita. Sforo del
> saldo reale → avviso rosso e conferma più netta. Unico blocco rimasto sul pulsante
> "Crea distinta": fattura selezionata senza banca. Vale anche per il flusso A-Cube.


> ## 🧾 RICEVUTA BANCARIA (RiBa) — chiusura PROVVISORIA alla scadenza (2026-08-06) — FASE 1
>
> **Regola (Patrizio)**: un fornitore che paga con **ricevuta bancaria** (`riba_*`) viene
> addebitato dalla banca **alla scadenza di ogni rata**, a prescindere dalla divisione
> 30/60/90. Quindi ALLA DATA DI SCADENZA la scadenza si dà per **pagata e chiusa in via
> PROVVISORIA**. Resta provvisoria finché non arriva **(a)** l'upload/conferma di una
> **distinta** della ricevuta bancaria, oppure **(b)** un **movimento bancario** riconciliato.
> Se non arriva né l'una né l'altra, resta pagata di default.
>
> **Modello** (migration `20260806_143_riba_provisional_close.sql`, applicata NZ+Made+Zago):
> - Nuovo flag `payables.is_provisional_paid` (+ `provisional_paid_at`). La chiusura provvisoria
>   imposta `amount_paid = gross`, `payment_date = due_date`, **nessun** `bank_transaction_id`
>   (come una chiusura a mano: prima nota intatta). Il trigger `update_payable_status` porta
>   quindi `status = 'pagato'`. Il flag si azzera **da solo** quando si aggancia un movimento
>   (nel trigger: `bank_transaction_id NOT NULL` → `is_provisional_paid = false`) → PAGATO definitivo.
> - `fn_riba_provisional_close(company, include_backlog)`: chiude le RiBa aperte con `gross > 0`
>   (le **NC sono escluse**), non placeholder/closed_manually, senza movimento, `status` aperto,
>   `due_date <= today`. **Guardia forward-only**: in automatico solo `due_date >= 2026-08-06`
>   (data attivazione) → lo **storico** già scaduto NON viene toccato in automatico.
> - `rerun_riba_provisional_close()` agganciata al cron notturno `run_daily_reconciliation`
>   (05:45), **per ultima** (la riconciliazione reale ha la precedenza).
> - `rpc_riba_provisional_close_backlog()` (ruoli contabile/super_advisor): chiude in blocco lo
>   **storico** già scaduto → pulsante "Chiudi storico RiBa" in Scadenzario. `rpc_riba_provisional_undo(id)`
>   riapre una singola provvisoria (reversibile). Al 2026-08-06 su NZ: 0 forward, 12 backlog.
>
> **Frontend**: stato sintetico `pagato_provvisorio` (badge verde acqua "Pagato (provvisorio)"),
> escluso dalla lista attiva (come `addebito_automatico`), pill "RiBa provvisorie", filtro stato
> dedicato, riga partitario "Pagamento RiBa (provvisorio)" in `SchedaContabileFornitore`.
> Parità #0: **meccanismo** identico sui 3 tenant; i fornitori RiBa restano dato NZ-specifico.
>
> ## 🧾 «Compensa con nota di credito» — totale o PARZIALE, credito residuo sulla NC (2026-09-03) — FATTA
>
> Caso reale NZ: SERTEC fattura 312 (3.172,00) chiusa a mano nell'allineamento del 10/07
> senza bonifico (il movimento del 13/07 pagava solo la gemella 311); NC TD04 393 da
> −3.172,00 la storna. Prima servivano tre passaggi (Riapri + due Chiudi a mano) e il
> legame fattura↔NC non veniva scritto; inoltre una NC piu' grande della fattura veniva
> chiusa per intero e l'eccedenza spariva (in distinta il netto e' tagliato a 0).
>
> **Modello (migration `20260903_170_credit_note_compensation.sql`, NZ+Made+Zago)**:
> - La quota di NC consumata sta in `payables.amount_paid` della NC **in NEGATIVO** (stesso
>   segno del lordo, come gia' facevano distinta RiBa e riconciliazione): il trigger ricalcola
>   `amount_remaining = gross − amount_paid` → NC −3.000 usata per 500 ha amount_paid −500 e
>   amount_remaining −2.500 = **credito residuo**. Scadenzario, Fornitori (`payableOpenAmount`)
>   e distinta leggono amount_remaining: il residuo si propaga da solo.
> - **Residuo NC** = 0 se chiusa (closed_manually o payment_date), altrimenti |lordo| − |amount_paid|.
>   Helper SQL `credit_note_residual()` e TS `creditNoteResidual()` (`src/lib/payableOpenAmount.ts`).
>   Le NC chiuse in passato con amount_paid = 0 restano valide (residuo 0 perche' chiuse).
> - La NC si **chiude solo a residuo zero**. `payable_credit_note_links.origin` ∈
>   compensazione | distinta | riba (NULL = storico).
> - RPC `compensate_payable_with_credit_note(fattura, nc, importo?, data, motivo?, operatore?)`
>   (SECURITY INVOKER, RLS): stesso fornitore (id o P.IVA), fattura aperta, NC con residuo e
>   NON impegnata in distinta (link pending). Importo = min(residuo fattura, residuo NC) se
>   omesso, clamp. Fattura → amount_paid += importo, `closed_manually` (pagato o parziale);
>   NC → amount_paid −= importo; link `applied` (somma se la coppia esiste); audit
>   `compensazione_nc` su entrambe; proposte `to_confirm` sulla NC rigettate se chiusa.
> - `reopen_payable` coerente: fattura riaperta → le NC riprendono la quota (link
>   compensazione→cancelled, altri→pending); NC riaperta (anche se solo usata in parte) →
>   amount_paid 0 e le fatture compensate ('compensazione'/'distinta') tornano dovute per la
>   quota; i legami RiBa/storici non toccano la fattura.
> - `apply_credit_note_links` (riconciliazione) consuma min(residuo, quota link) invece di
>   chiudere tutta la NC; `undo_reconcile_movement` restituisce la quota; `close_payable_manually`
>   su NC stralcia il residuo (audit col residuo, non il lordo); `rpc_link_riba_credit_note` usa il residuo.
> - Frontend `ScadenzarioSmart`: azione «Compensa con nota di credito…» (fattura) / «Compensa su
>   fattura…» (NC) nel menu di stato e icona ad anello; modale con controparte, importo max
>   proposto, data, motivo; `ncAmountOf` = residuo (anche in distinta). Partitario
>   (`SchedaContabileFornitore`): riga AVERE per la quota di NC usata anche se non chiusa.
> - Testato su NZ in rollback (coppia reale): parziale → riapri fattura → totale → riapri NC → gate
>   importo oltre il massimo rifiutato.

> ## 🧾 RiBa — FASE 3: note di credito abbinate A MANO (2026-08-06) — FATTA
>
> Regola (Patrizio): le NC dei fornitori RiBa NON si compensano in automatico; vanno
> messe a disposizione dell'operatrice per **abbinarle a un pagamento/scadenza**, tracciate
> nel partitario.
>
> **DB** (migration `20260806_147_riba_credit_note_manual_link.sql`, NZ+Made+Zago):
> - `rpc_link_riba_credit_note(nc, target)`: riusa `payable_credit_note_links` (payable=target,
>   credit_note=NC, `applied`), **chiude la NC a mano** (registrata in AVERE nel partitario) con
>   riferimento alla scadenza; rifiuta se NC e scadenza sono di fornitori diversi.
> - `rpc_unlink_riba_credit_note(nc)`: riapre la NC e annulla il link (reversibile).
> - Testato su NZ in rollback: link (chiude NC + link applied) / unlink (riapre) / reject cross-fornitore.
>
> **Frontend**: `src/components/RibaCreditNotesModal.tsx` (coda NC RiBa aperte + scelta scadenza
> destinazione + Abbina), pulsante "NC RiBa da abbinare" in `ScadenzarioSmart` (ruoli scrittura).
> Guida `/scadenzario` aggiornata. Le NC RiBa restano ESCLUSE da ogni compensazione automatica.

> ## 🧾 RiBa — FASE 2: upload distinta con riscontro AL CENTESIMO (2026-08-06) — FATTA
>
> **Regola (Patrizio)**: caricando la distinta della banca il sistema deve **verificare
> contenuto e importi** e chiudere **solo ciò che riscontra al centesimo**, mai a fiducia.
>
> **DB** (migration `20260806_145_riba_distinta_upload.sql`, applicata NZ+Made+Zago):
> - bucket storage privato `riba-distinte` (policy autenticati) + tabelle `riba_distinte`
>   (testata) e `riba_distinta_lines` (righe: raw_supplier/raw_invoice/raw_amount/raw_due_date,
>   matched_payable_id, match_status ∈ unmatched|matched|ambiguous|confirmed). RLS company-scoped.
> - `rpc_automatch_riba_distinta(distinta)`: aggancia ogni riga a una RiBa (aperta o provvisoria,
>   senza movimento) con `round(gross*100)=round(amount*100)` — importo **esatto**. Disambigua per
>   numero fattura, poi nome fornitore. 1 candidato → matched; >1 → ambiguous; 0 → unmatched.
> - `rpc_confirm_riba_distinta_line(line, payable)`: **gate al centesimo** (`IMPORTO_NON_QUADRA` se
>   diverso), verifica che sia RiBa, poi rende la scadenza **pagata definitiva** (amount_paid=gross,
>   `is_provisional_paid=false`, payable_action `conferma_distinta_riba`). Ruoli contabile/super_advisor.
> - `rpc_confirm_riba_distinta(distinta)`: conferma in blocco le righe `matched`, salta (skipped) quelle
>   che non quadrano più. Testato end-to-end su NZ in rollback (gate + matched→pagato).
>
> **Edge** `extract-distinta` (deploy NZ+Made+Zago): PDF→testo (pdfjs lato client) → AI (Vault, come
> `extract-scadenza`) → righe. **Solo estrazione**: il riscontro/chiusura al centesimo è lato DB.
>
> **Frontend**: `src/lib/ribaDistintaExtract.ts` (PDF via edge; **CSV/XLSX deterministico** lato client),
> `src/components/RibaDistintaModal.tsx` (upload → riscontro → conferma), pulsante "Carica distinta RiBa"
> in `ScadenzarioSmart` (ruoli scrittura). Guida `/scadenzario` aggiornata.
>
> ## 🧾 RiBa — FASE 2.2: effetti AL NETTO di note di credito (2026-08-07)
>
> Dai PDF reali (distinta MPS): molti effetti sono al **netto di NC** — "ACC FATT 3480 MENO
> NC 3438 3439" → 4.053,45 − 1.134,60 − 1.220,00 = 1.698,85; "FATT 3657 MENO NC 3797" →
> 3.205,34 − 2.914,90 = 290,44 (verificato al centesimo sui dati veri).
>
> **DB** (migration `20260807_148_riba_distinta_net_of_credit_notes.sql`, NZ+Made+Zago):
> `rpc_confirm_riba_distinta_line(line, ids[])` accetta un MIX di scadenze dello stesso
> fornitore: le **fatture** (gross>0) chiuse come pagate, le **NC** (gross<0) chiuse a mano
> (AVERE) e collegate alla fattura del gruppo (`payable_credit_note_links=applied`). Il **gate**
> resta al centesimo su `sum(gross)` (le NC pesano negative = netto). Vincoli: stesso fornitore,
> almeno una fattura. Testato su NZ in rollback (MIAN 883 − NC 56 = 2.933,49; gate rifiuta la
> sola fattura). Frontend: il compose mostra anche le NC del fornitore (rosso, sottraggono).
>
> ⚠️ **DATO — duplicati payables**: emerso che alcuni fornitori (es. GRUPPO FB) hanno **payables
> DUPLICATI per fattura** con `payment_method` incoerente (riba_60 vs bonifico_ordinario vs null)
> e importi a **1 centesimo** di distanza (3657: 3205,34 riba vs 3205,35 bonifico; NC 3797:
> −2914,90 vs −2914,91), in stati diversi (la copia RiBa spesso già chiusa, le copie bonifico
> aperte). È un problema di IMPORT preesistente che rende confusa la composizione distinta e va
> **bonificato a parte** (dedup, NO DATA LOSS: conferma binaria + backup). Da decidere con Patrizio.

> **FASE 3** — coda NC manuale (vedi sotto): fatta.

> ## 🧾 RiBa — FASE 2.1: match per FORNITORE + effetti CUMULATIVI (2026-08-06)
>
> Sui dati reali (distinta MPS "Ritiro Effetti Pagati", esempi di Patrizio) il match
> automatico a importo singolo NON basta:
> - la chiave affidabile e' la **P.IVA/CF del creditore** ("cod.fiscale/P.iva creditore:"),
>   non il numero fattura (in distinta e' sporco: "FT 73", "Rif- 5.7 8.962", "DOC.N…", e
>   **non corrisponde** ai numeri dei payables);
> - molti effetti sono **cumulativi** (un importo = somma di N fatture del fornitore; es.
>   TANESINI 5.447,91 = subset di 42 RiBa aperte);
> - a volte la P.IVA in distinta e' un **codice fiscale** (persona fisica) che non combacia
>   con `partita_iva`/`vat_number` (es. NIGRO: distinta `NGRPRZ…`, anagrafica P.IVA `02063730978`)
>   → serve fallback sul **nome**.
>
> **Soluzione** (migration `20260806_146_riba_distinta_group_match.sql`, NZ+Made+Zago):
> - `riba_distinta_lines` + `raw_vat`, `matched_supplier_id`, `matched_payable_ids uuid[]`.
> - **automatico conservativo**: pre-aggancia SOLO il caso a importo singolo univoco (per fornitore).
> - **composizione manuale**: `rpc_confirm_riba_distinta_line(line, payable_ids[])` chiude N scadenze
>   ma **solo se la SOMMA quadra al centesimo** (`IMPORTO_NON_QUADRA` altrimenti). Testato su NZ
>   (TANESINI, subset da 3) in rollback: chiusura gruppo OK + gate che rifiuta la somma parziale.
> - Edge `extract-distinta` v2: estrae anche `vat`, prompt tarato sul layout MPS.
> - Frontend: risoluzione fornitore per P.IVA/nome lato client; il modale mostra per ogni effetto
>   le RiBa aperte del fornitore con **selezione multipla** e somma live/gate al centesimo.

> ## ⚠️ AUTO-MATCH A IMPORTO — scramble su fornitore a importo unico (2026-08-06)
>
> **Sintomo** (segnalato da Patrizio, New Zago): fatture di un fornitore che
> risultano `pagato` ma **agganciate al bonifico sbagliato**; una fattura chiusa
> senza avere un pagamento reale. Caso originario: **SPM Investigazioni srl** —
> FPR 436/26 di ATENA idem (bonifico "SALDO FATTURA 350" finito sulla 436).
>
> **Causa radice**: quando un fornitore emette **fatture tutte dello stesso
> importo** (SPM: tutte da €110), il matcher **a importo/data** (`try_match_bank_transaction`
> / `try_match_amount_bank_transaction`, ordine 2-4 del motore) può agganciare un
> bonifico a una qualsiasi delle fatture con quell'importo, **non necessariamente
> quella citata in causale**. Su una serie mensile ripetuta questo produce uno
> **scramble a catena**: ogni pagamento scala di una posizione e chiude la fattura
> sbagliata; l'ultima fattura della serie viene marcata `pagato` pur non avendo
> alcun bonifico reale.
>
> **La causale è la fonte di verità**: `SALDO FATTURA <n>` / `SF-<n>` indica la
> fattura effettivamente pagata. Il match a solo importo/data è debole e va
> **sempre** verificato contro il numero fattura in causale prima di fidarsi.
> ⚠️ Attenzione al **reset di numerazione a inizio anno**: le fatture 2026 di SPM
> ripartono da numeri bassi (13, 45, 63, 81…) mentre nei bonifici 2025 comparivano
> numeri alti (166, 265, 303, 321, 341…). Un bonifico 2025 "SF-321" **non** è la
> fattura 2026 n° 31: è una fattura 2025 non presente tra le payables correnti.
>
> **Bonifico cumulativo**: "SF-45-63" (−€220) paga **due** fatture (45 + 63). Il
> group-matcher `try_match_group_bank_transaction` **non scatta** se la causale non
> contiene la keyword `saldo|fattura|fatt|nota|parcella` e i numeri sono a 2 cifre
> (caso "SF-45-63"): va agganciato a mano alle due fatture (stesso `bank_transaction_id`).
>
> **Bonifica** (solo NZ, reversibile, tutto UPDATE — nessun DELETE): per ogni
> bonifico rimettere l'aggancio sulla fattura citata in causale; rigettare i log
> `reconciliation_log` errati (`status='rejected'`) e inserirne di corretti
> (`status='applied'`); liberare (`is_reconciled=false`) i bonifici che citano
> fatture di anni chiusi non più in payables; **riaprire** (amount_paid=0,
> bank_transaction_id=NULL) le fatture rimaste senza pagamento reale. Backup delle
> righe toccate PRIMA: `public.spm_reconcile_backup_20260806_{payables,banktx,logs}`.
> Esito SPM 2026: 13←"FATT 13", 45+63←"SF-45-63", 81←"FATT 81"; riaperte 31/103/125
> (nessun bonifico reale le nomina); liberati i bonifici 2025 (303/321/341).
>
> **Ambito**: dato specifico dei fornitori di un tenant → **NON** si replica su
> Made/Zago (come il resto dei dati-fornitore). La parità #0 vale per codice/migration.

> ## ⚠️ DEDUP 106 vs RATE UGUALI — falso positivo che nasconde le rate (2026-08-06)
>
> **Regola**: il dedup doppioni (migration `106`) clusterizza per
> `(company_id, supplier_name, invoice_number, round(gross_amount))` **senza**
> `installment_number`. Un piano a **rate uguali** (es. 2 rate da €2.627,27 su
> fattura da €5.254,54) ha tutte le rate con lo **stesso importo** → stesso
> cluster → il dedup ne tiene una e marca le altre `is_placeholder=true`,
> facendole sparire da scadenzario (`v_payables_operative`) e riconciliazione.
> **Le rate NON sono doppioni**: si distinguono per `installment_number`.
>
> **Sintomo utente** (segnalato da Patrizio): fattura con acconto pagato che
> appare "pagata per pieno", il **saldo** (rata successiva) è invisibile.
> Caso originario: **999 SRL, fattura 32** (rata 2/2 nascosta) — fix in
> `NZ_ONLY_20260806_141`.
>
> **Regole**:
> - Chi scrive un dedup che marca `is_placeholder` DEVE partizionare anche per
>   `installment_number` (o escludere le righe con `installment_number IS NOT NULL`).
> - Ambito **NZ_ONLY**: i piani a rate sono dato solo di New Zago (Made/Zago: 0).
> - Bonifica dati storici: ripristino `is_placeholder=false` delle rate genuine
>   (una sola riga per `(fornitore, fattura, importo_arrotondato, installment_number)`,
>   escluse le `annullato` e i cluster con una riga NON-rata visibile — es. SP
>   CONTABILE 322/E, doppione `annullato` che resta nascosto). Backup:
>   `public.payables_installment_placeholder_backup_20260806`.

> ## 🧾 REVERSE CHARGE — i documenti TD16/17/18/19 NON generano scadenze (2026-07-31)
>
> **Regola**: i documenti di **integrazione / autofattura reverse charge** — `TD16`
> (interno), `TD17` (estero), `TD18` (intra-UE), `TD19` (art.17 c.2) — sono documenti
> IVA **auto-emessi dal cessionario** (numerati col sezionale interno, es. `34/A`) e
> **NON sono debiti** verso il fornitore. Il debito reale sta sulla fattura originale
> del fornitore (`TD01`/`TD24`…). ⚠️ I **`TD24`** (fattura differita) sono invece
> fatture **vere**: non vanno mai confusi coi reverse charge.
>
> **Bug storico** (segnalato da Sabrina, New Zago, luglio 2026): il bridge A-Cube
> `sync_acube_sdi_passive_to_payable` creava un `payable` anche da questi documenti →
> "fatture fantasma" che sporcavano lo scadenzario e gonfiavano il totale pagato.
>
> **Fix** (migration `20260731_131`, applicata NZ+Made+Zago): dopo aver archiviato la
> `electronic_invoice`, il bridge **esce senza creare payable** se `document_type ∈
> {TD16,TD17,TD18,TD19}`. Bonifica dati storici **solo NZ** (`NZ_ONLY_20260731_132`):
> soft-hide **reversibile** via `is_placeholder=true` (la view `v_payables_operative`
> filtra i placeholder) di **52** payable fantasma (10 aperti + 42 pagati, −€23.944,45
> dal pagato gonfiato). **Esclusi** i 2 già agganciati a un movimento bancario reale
> (MILANI `26/A`, GABRIEL IOSUB `10/A`): vanno **ri-agganciati alla fattura vera** a
> mano prima di nasconderli, per non orfanare il movimento. Made/Zago non avevano
> payable di questa classe (verificato). Backup dei 54 payable salvato prima.
>
> **Fix robusto (migration `20260806_133`, NZ+Made+Zago)**: affidarsi al solo
> `is_placeholder` si è rivelato fragile — un job/bonifica che ripristina
> `is_placeholder=false` (es. il restore rate della `NZ_ONLY_141`) fa **riemergere**
> le autofatture (caso reale: Scopa Magica `34/A`, `42/A` + altre 15 ricomparse il
> 2026-08-06). La vista `v_payables_operative` ora **esclude STRUTTURALMENTE** ogni
> payable la cui `electronic_invoice` è `TD16/17/18/19` (`NOT EXISTS … tipo_documento IN …`):
> così le autofatture non compaiono MAI nello scadenzario, qualunque valore abbia
> `is_placeholder`. I 2 casi bancari (MILANI `26/A`, IOSUB `10/A`) sono stati risolti:
> sono le integrazioni IVA delle fatture vere 921 (1.000) e 9 (10.500); riconciliazioni
> errate annullate con `undo_reconcile_movement`, autofatture nascoste, movimenti liberati.

> ## 🧾 CICLO DISTINTA / "IN SOSPESO" (2026-07-13) — leggere prima di toccare distinta/riconciliazione
>
> Flusso a 3 stati: **Predisposizione** (Crea distinta = solo anteprima, nessuna scrittura) →
> **Conferma** (fatture IN SOSPESO, tolte dallo scadenzario attivo, banca prevista impostata,
> **niente chiuso**) → **Pagamento** (riconciliazione del movimento bancario → la fattura si chiude,
> con le NC collegate). Regole ferme:
> - Alla Conferma **non si chiude nulla** (né fatture né note di credito). La compensazione NC è solo
>   un'intenzione registrata in `payable_credit_note_links` (stato `pending`).
> - Le fatture in distinta restano `da_pagare`/`scaduto` (NON stato `sospeso`): così il motore di
>   riconciliazione le aggancia comunque. "In sospeso" è un **filtro UI** (`selectedStatus='in_distinta'`),
>   non un cambio di stato DB.
> - **Prima nota = solo `bank_transactions`** (movimenti reali). La chiusura a mano non crea movimenti
>   e non tocca il saldo → nessun doppio conteggio in prima nota/cashflow.
> - Frontend: `src/pages/ScadenzarioSmart.tsx` (distinta, bozza localStorage, ACCONTO/SALDO, scala NC,
>   "In sospeso"), riuso del tab **Riconciliazione** in `TesoreriaManuale.tsx` per l'abbinamento manuale.

> ## 🔒 REGOLA GRANITICA — RICONCILIAZIONE A OGNI MOVIMENTO (2026-07-24) — NON NEGOZIABILE
>
> Regola di Patrizio: **si può chiudere una fattura a mano, ma OGNI volta che arriva un
> movimento (storico o nuovo) il sistema DEVE verificare la corrispondenza tra fatture
> APERTE *e* CHIUSE, e NON deve mancare l'abbinamento per colpa delle commissioni bancarie.**
> L'utente non deve accorgersene a mano: se un pagamento reale esiste, il sistema lo aggancia
> (se univoco) o lo propone in cima alla coda "da riconciliare".
>
> Cosa lo garantisce (motore di riconciliazione, tutto reversibile con `undo_reconcile_movement`):
> - **Candidati = aperte + chiuse a mano** non ancora agganciate a un movimento (mai solo le aperte).
>   Fatture chiuse a mano: **solo aggancio** del movimento, restano `pagato`, nessuna doppia scrittura.
> - **Commissioni scorporate**: i flussi CBI aziendali arrivano col LORDO (es. 2.751,75 = 2.750,00 +
>   1,75). Il matcher legge dalla causale `IMPORTO BONIFICI` (netto) e `IMPORTO COMMISSIONI`, e confronta
>   il **netto** — così ±1,75 non fa più saltare l'abbinamento. Cercare l'importo esatto al centesimo è
>   sbagliato: c'è quasi sempre una commissione.
> - **Ordine dei tentativi** (a ogni movimento, via trigger + cron notturno 05:45):
>   1. granitico (`try_match_group_bank_transaction`): fornitore + numero fattura in causale, somma esatta.
>      Include i **pagamenti cumulativi** (un movimento = somma di N fatture, es. "SALDO FATTURA 11-12"),
>      **anche con numeri fattura corti** (2-3 cifre) purché la causale abbia contesto fattura e la somma
>      del gruppo coincida esatta (migration 111);
>   2. a punteggio (`try_match_bank_transaction`): fornitore in causale, importo/data/numero;
>   3. biettivo per data (`rerun_bijective_reconciliation`): ricorrenti 1-a-1;
>   - **Conferma fornitore (regola stretta, migration 113)**: il fornitore in causale è confermato SOLO
>     dalla **P.IVA** o da una parola **≥4 lettere NON generica** (stoplist: PROPCO, GRUPPO, GROUP, HOLDING,
>     SRL, SPA, SOCIETA, SERVIZI, ITALIA…), via helper `supplier_confirmed_in_text`. Evita le collisioni tra
>     nomi simili (es. "Palmanova **Propco**" ↔ "Valdichiana **Propco**"). I fornitori con nome solo generico
>     o a sigla (es. "Gruppo FB", "S.I.A.E.") si abbinano per P.IVA / numero+importo esatto, o a mano.
>   4. **a importo, causale ANONIMA** (`try_match_amount_bank_transaction`, migration 110): flussi CBI
>      senza nome/numero. Auto SOLO se il candidato è **UNICO** (e chiuso-a-mano → aggancio, oppure netto
>      dal dato strutturato `IMPORTO BONIFICI`); altrimenti **propone** (`to_confirm`), niente chiusure al buio.
> - **Caso reale che ha originato la regola** (New Zago, 13/07/2026): bonifici a SP Contabile (322/E,
>   2.750) e Studio Poli (SP_54, 3.057,74) arrivati come `DISPOSIZIONE - FILIALE DISPONENTE 2430 …
>   IMPORTO BONIFICI: 2.750,00 IMPORTO COMMISSIONI: 1,75` — nessun nome, nessun numero, importo lordo:
>   i tre matcher precedenti non potevano scattare. La migration 110 chiude esattamente questo buco.
> - Migration: `supabase/migrations/20260724_110_reconcile_anonymous_flux_and_commission.sql`
>   (+ `_ROLLBACK`). ⚠️ REGOLA #0: applicare a mano su **NZ + Made + Zago**; dopo l'apply, per lo storico:
>   `SELECT public.rerun_amount_reconciliation();`
> - **Passo 2 — migration `supabase/migrations/20260713_090_credit_note_links_reconcile.sql`**: tabella
>   `payable_credit_note_links` + `reconcile_movement` (consuma le NC collegate, aggancia a fatture chiuse
>   a mano) + `undo_reconcile_movement` (riapre le NC) + `try_match_bank_transaction` (esclude dall'auto
>   le fatture con NC pending). **✅ APPLICATA e VERIFICATA su NZ + Made + Zago (2026-07-14)** — testata
>   end-to-end con transazioni di rollback (compensazione, undo, aggancio a fattura chiusa a mano,
>   esclusione auto-match). **NB fondamentale**: la compensazione NC deve passare per `amount_paid`
>   (non per `amount_remaining`): il trigger `update_payable_status` ricalcola sempre
>   `amount_remaining = gross - amount_paid` e sovrascriverebbe qualsiasi set diretto di `amount_remaining`.
>   Guida utente: `GUIDA_DISTINTA_Sabrina.md` + in-app (HelpPanel voce `/scadenzario`).

> ## 📌 REGOLA — LEGGERE SEMPRE PRIMA DI TOCCARE IL CICLO PASSIVO
>
> Questo file va **letto per intero prima di qualsiasi lavoro sulla sezione Ciclo Passivo**
> (Fornitori, Fatturazione, Scadenzario) e prima di modificare fornitori, payables,
> `electronic_invoices`, il bridge A-Cube o le scadenze. Contiene le regole di piano
> pagamento, l'aggancio fornitore↔fattura **per P.IVA**, e i casi noti (es. Estenergy→Hera).
> Se una richiesta contraddice queste regole, **fermarsi e spiegare** invece di eseguire.

## Regola aggancio fornitore ↔ fattura (A-Cube / manuale)
- Il fornitore si crea/associa **per PARTITA IVA** (`sender_vat`), NON per nome. Il bridge
  `sync_acube_sdi_passive_to_payable` cerca `partita_iva = sender_vat OR vat_number = sender_vat`;
  se esiste lo riusa (nessun duplicato), altrimenti lo crea con il nome della prima fattura vista.
- Conseguenza: un fornitore che ha **cambiato ragione sociale** resta in anagrafica col nome
  vecchio ma con la stessa P.IVA (le nuove fatture si agganciano comunque). Cercare per nome
  può far sembrare un fornitore "assente" quando invece c'è: **verificare sempre per P.IVA**.
- Un fornitore creato **a mano senza P.IVA** genererà un DUPLICATO alla prima fattura A-Cube
  (che porta la P.IVA e non trova match per nome). Inserire sempre la P.IVA reale.

## Resoconto popolamento piani pagamento — 2026-07-09 (solo NZ)
Origine: file `SCADENZE_NEW_ZAGO_2026_x_code.xlsx` (6 fogli Giu→Nov, 508 righe), aggregato
per fornitore su **tutti i mesi** (non solo Giugno) per dedurre metodo/base/rate/banca.
- **92 fornitori** aggiornati con `payment_method`/`default_payment_method`, `payment_base`
  (DF/FM), `prima_scadenza_gg`, `numero_rate`, `payment_bank_account_id` (solo per metodi
  che richiedono banca). Solo UPDATE di campi vuoti, nessuna cancellazione.
- **HERA COMM S.p.A.** (P.IVA `03819031208`): era in anagrafica come **"Estenergy S.p.A."**
  (Estenergy confluita in Hera Comm, stessa P.IVA). Rinominato → HERA COMM e piano
  **RID / data fattura / 20gg / MPS**. 51 payables storici restano agganciati per P.IVA.
- **HUMATICS S.r.l. - Società Unipersonale** = nuova denominazione di **SYS-DAT Verona
  S.r.l.** (stessa società, P.IVA `03268520230`, già in anagrafica con 8 fatture + 9
  scadenze storiche). Il record SYS-DAT è stato **rinominato → HUMATICS** (P.IVA e storico
  invariati); piano **RI.BA / fine mese / 30gg / MPS**. Le fatture "Humatics" da A-Cube si
  agganciano per P.IVA. Il record "Humatics" creato a mano il 09/07 (senza P.IVA) era un
  duplicato → **soft-delete** (`is_deleted=true`).
- Banche NZ: MPS `e351d628-a150-4769-b965-9514deab48a3`, BCC `e3e82fb2-2661-4525-a25e-8960fc1123dc`,
  Intesa `549a983d-3fe1-4f9a-aed8-d5d5ed14f123`. `CASSA *` = contanti (nessuna banca).
- **Nota parità-tenant**: questo è **DATO specifico dei fornitori di New Zago** → NON si
  replica su Made/Zago (hanno fornitori/P.IVA diversi). La parità #0 vale per codice/migration,
  non per questi valori-dato.

---

Stato: **migration DB pronta** (`supabase/migrations/20260709_087_supplier_payment_plan_and_anomalies.sql`),
edge/import e frontend **da fare** (step successivi). Nessun dato toccato.

## Regole concordate (Patrizio)
- Si applica **solo alle fatture con data emissione ≥ 31/07/2026** e **solo se il fornitore ha il piano impostato**. Il **pregresso non si tocca** (nessun ricalcolo retroattivo).
- L'anomalia è a livello **fornitore** (la fattura ne fa capo). Sistemato il fornitore → si risolve per tutte le sue fatture.
- Badge rosso numerato su **Fatturazione** = n° fornitori con anomalia **aperta** (stato condiviso azienda). Sparisce **solo** quando `stato='risolta'`, per tutte le operatrici.
- **Banca di pagamento** sul fornitore, obbligatoria a seconda del metodo (serve per lo storno nelle simulazioni cashflow):
  - obbligatoria: `riba_*`, `rid`, `sdd_core`, `sdd_b2b`, `carta_credito`, `carta_debito`
  - facoltativa: `bonifico_*` (si sceglie al pagamento), `contanti`, `compensazione`, `mav`, `rav`, `bollettino_postale`, `f24`

## Algoritmo scadenze (già in `fn_supplier_installment_schedule`)
Importo per rata = **totale ÷ n° rate** (parti uguali, l'ultima assorbe l'arrotondamento).
Per ogni rata `i` (1..N):
- **DATA FATTURA (DF)** → a giorni: `due = emissione + (prima_gg + 30·(i−1))`
- **FINE MESE (FM)** → a mesi solari: `due = ultimo giorno del mese (emissione + N mesi)`, con `N = prima_gg/30 + (i−1)`

Esempi verificati:
| Config | Emiss. | Scadenze |
|---|---|---|
| FM 30/60/90 · 1200 | 30/06/26 | 31/07 · 31/08 · 30/09 (400) |
| DF 30/60/90 · 1200 | 30/06/26 | 30/07 · 29/08 · 28/09 (400) |
| FM 30gg · 900 | 31/01/26 | **28/02/26** |
| FM 30gg · 900 | 31/01/28 (bisestile) | **29/02/28** |
| FM 30gg | 17/07/26 | 31/08/26 |

## Config fornitore (colonne aggiunte a `suppliers`)
- `payment_method` (già esistente, enum `payment_method`)
- `payment_base` = `data_fattura` | `fine_mese`
- `prima_scadenza_gg` (30/60/90…)
- `numero_rate` (1,2,3…)
- `payment_bank_account_id` → FK `bank_accounts(id)`

## Segnalazioni: tabella `payment_import_anomalies`
Stato condiviso azienda (`aperta`/`risolta`), una sola aperta per `(company, fornitore, tipo)`.
Tipi + "come risolvere" (`come_risolvere`):
| anomaly_type | quando | come risolvere |
|---|---|---|
| `metodo_mancante` | fornitore senza metodo | Fornitori › [nome] → imposta metodo |
| `banca_mancante` | metodo che richiede banca (RI.BA/carta/RID) ma manca | assegna la banca di pagamento |
| `piano_incompleto` | RI.BA senza base/giorni/n° rate | completa il piano |
| `importo_non_quadra` | somma rate ≠ lordo / lordo assente | verifica importo fattura |
| `fornitore_non_riconosciuto` | fattura da fornitore non in anagrafica | crea/associa il fornitore |

Helper `fn_supplier_config_anomaly(supplier_id)` ritorna i primi tre tipi (o NULL). Gli altri due (`importo_non_quadra`, `fornitore_non_riconosciuto`) li rileva il flusso di import.

## STATO IMPLEMENTAZIONE

✅ **FATTO in questo branch:**
- Migration `087` — schema (4 campi fornitore, tabella anomalie, funzioni pure di calcolo/anomalia). **Applicata e verificata su NZ + Made + Zago.**
- Migration `088` — motore anomalie: `rpc_refresh_payment_anomalies()` (apre/risolve le anomalie di config per i fornitori con fatture ≥ 31/07) e `rpc_resolve_payment_anomaly()`. **Da applicare a mano su NZ + Made + Zago** (query in coda al file).
- Frontend:
  - `Fornitori.tsx` — form fornitore con i 4 campi (base DF/FM, 1ª scadenza gg, n° rate, banca) + avviso banca-obbligatoria per metodo. Deep-link `?edit=<id>`.
  - `Sidebar.tsx` + `Layout.tsx` — **badge rosso numerato** su Fatturazione = anomalie aperte (aggiornamento live all'evento `fatt-anomalia-risolta`).
  - `components/PaymentAnomaliesPanel.tsx` + `Fatturazione.tsx` — pannello segnalazioni con descrizione + "come risolvere" + "Vai al fornitore" + "Risolto".
- `npm run build` OK; nuovi file type-clean.

✅ **FATTO — Generazione rate all'import (migration 089, applicata su NZ+Made+Zago):**
Scoperta: il bridge A-Cube (`sync_acube_sdi_passive_to_payable`) **genera già** le
scadenze dallo scadenzario dell'XML (DatiPagamento) quando presente. La 089
aggiunge, **solo nel ramo fallback** (XML senza scadenzario), la generazione dal
**piano fornitore** via `fn_supplier_installment_schedule()`:
- guardia `emissione >= 31/07/2026` (oggi 0 fatture → zero effetto sul pregresso)
- **opt-in per fornitore**: agisce solo se `payment_base` e `numero_rate` sono
  impostati; senza piano il comportamento resta identico a oggi (rata unica)
- assegna metodo e `payment_bank_account_id` del fornitore; `acube_uuid` solo sulla
  rata 1; `on conflict do nothing` anti-duplicato
- il ramo XML-con-scadenzario (n>=2) **non è toccato**.

Validazione: funzione ridistribuita senza errori su tutti e 3 i tenant; vincoli di
unicità payables compatibili (installment_number distinto). La verifica end-to-end
avverrà sulla prima fattura reale ≥ 31/07 da fornitore configurato.

Nota: le anomalie di configurazione (metodo/banca/piano mancanti) vengono comunque
rilevate e mostrate dal badge/pannello Fatturazione (087/088).
Aggancio al flusso che crea i payables dall'import SDI A-Cube (bridge `trg_sync_acube_sdi_passive` / edge `acube-cf-sync-invoices`). Logica:
1. Solo se `electronic_invoices.invoice_date >= '2026-07-31'`.
2. Risali al fornitore. Se non riconosciuto → anomalia `fornitore_non_riconosciuto`.
3. `fn_supplier_config_anomaly(supplier_id)`: se != NULL → apri quella anomalia (upsert su indice unico), **non** generare rate.
4. Altrimenti: `fn_supplier_installment_schedule(...)` → crea N righe `payables` con `installment_number/installment_total/due_date`, e `payment_bank_account_id` dalla banca del fornitore (per riba/carta).
5. Se la somma rate ≠ gross (post arrotondamento) o gross assente → anomalia `importo_non_quadra`.
6. Alla risoluzione (operatrice sistema + "Rigenera scadenze"): se `fn_supplier_config_anomaly` ora è NULL e le rate quadrano → set `stato='risolta'`.

Nota: NON modificare il bridge 029 direttamente (come da 053); usare flusso additivo/separato e attivo solo per emissione ≥ 31/07.

### B) Frontend
- **Form fornitore**: 4 campi (base DF/FM, prima scadenza gg, n° rate, banca) con validazione banca-obbligatoria per metodo.
- **Badge rosso** su voce sidebar *Fatturazione* = `count(payment_import_anomalies where stato='aperta')`.
- **Pannello anomalie** in Fatturazione: lista con `descrizione` + `come_risolvere`, link al fornitore, bottoni **Rigenera scadenze** / **Segna risolto**.

## Applicazione (Regola #0 — parità tenant)
La migration 087 va applicata **a mano su NZ + Made + Zago** dal dashboard Supabase. È additiva, idempotente, non distruttiva.

---

## Nota di sessione 03/09/2026 (sera) — le distinte RI.BA MPS al 31/08 chiudono il cerchio

Sabrina ha mandato i PDF «Distinta Di Ritiro Effetti Pagati» presi dal portale
MPS. Sono il documento che mancava per tutta la giornata: 7 distinte create il
31/08/2026 sul c/c 000000621460, 36 disposizioni, 120.568,97 €. Il dettaglio
parsato sta in `docs/riba_effetti_31082026.csv`, l'intervento in
`supabase/migrations/NZ_ONLY_20260903_168_distinte_riba_31082026.sql`.

**Il buco non era un buco.** Le 36 disposizioni hanno due scadenze: 32 effetti
per 113.812,33 € al 31/08 e 4 effetti per 6.756,64 € al 10/09. In banca il 31/08
ci sono 4 addebiti «EFFETTI RITIRATI» per 113.825,13 €. La differenza di 12,80 €
sono le spese di incasso: **0,40 € per effetto**, 32 effetti. Fine della
discrepanza che nessuna combinazione dei dati a sistema spiegava.

**La banca raggruppa a blocchi da 10, non per distinta.** I 4 addebiti valgono
10 + 10 + 10 + 2 effetti e mescolano distinte diverse. Per sapere quale effetto
sta in quale addebito si cerca la partizione esatta dei 32 importi nei 4 totali
al netto delle spese: la soluzione è unica e ha senso anche a occhio (il blocco
da 6.896,19 € raccoglie tutte le BRT e le REALCART).

**Come si aggancia un effetto alla rata giusta.** Ogni causale MPS nomina la
fattura: «SALDO FATT 2548», «ACC FATT 4039 MENO NC 4084 E 4107», «SALDO FT 443 A
792-NC 56 A 120». Per ogni documento citato si prende **la rata aperta più
vecchia** di quella fattura. È questo il criterio che scioglie l'ambiguità delle
rate accavallate sulla stessa data, cioè il motivo per cui GRUPPO F.B e MIAN
erano rimasti fuori dalle chiusure del pomeriggio. Con questo criterio i conti
tornano al centesimo: GRUPPO F.B 40.026,70 € su 14 effetti, MIAN 31.806,21 €
contro 31.806,23 € dichiarati (2 centesimi di arrotondamento nelle rate).

**Regola operativa che ne esce.** Una causale RI.BA che dice «MENO NC» va letta
come compensazione: fattura più note di credito citate, e il netto deve dare
l'importo dell'effetto. Se non torna, l'aggancio è sbagliato: non forzarlo.

**Chiusura provvisoria, poi definitiva.** Le 43 righe chiuse in giornata come
provvisorie (BRT, REALCART, TANESINI, TOP CASH, EGO, GLS, SHINE, NOIR) sono
passate a definitive con `bank_transaction_id` del movimento che le ha pagate.
Il flag `is_provisional_paid` serve esattamente a questo: reggere finché non
arriva il documento, poi sparire.

**Presentata non vuol dire pagata.** 6 righe sono state RIAPERTE perché il loro
effetto scade il 10/09 e il denaro non è ancora uscito: ARCO V1/0053135,
GLADIOTEX 442, AXET 006199, HUMATICS 26102275 / 26102341 / 26102421, per
6.756,64 €. Tre erano state chiuse per eccesso di zelo nel pomeriggio, una
(AXET) in una sessione precedente. Da tenere a mente: un effetto in distinta
resta debito fino alla sua scadenza, e la `due_date` va allineata a quella.

**Le distinte ora sono a sistema.** `riba_distinte` (7 righe) e
`riba_distinta_lines` (36 disposizioni con l'array dei payables collegati) non
erano mai state usate. Adesso contengono il documento vero: ogni totale coincide
al centesimo con quello dichiarato dalla banca.

Dopo l'intervento: debito GRUPPO F.B da 103.945,88 a 63.919,18 €, MIAN da
141.322,99 a 109.516,78 €. Backup completo in `public._bkp_riba_effetti_31082026`
(85 righe), rollback a fianco della migration.

### Aggiornamento 03/09/2026 — SHINE, le fatture di giugno slittano a settembre

Sabrina conferma: le dieci fatture SHINE di giugno (1103, 1107, 1142, 1187,
1194, 1200, 1238, 1256, 1257, 1286) non erano nelle distinte del 31/08 perché
la RI.BA non è stata presentata. Slittano a settembre, 14.893,35 €.

Spostata la sola prima rata da 31/08 a 30/09, tracciando con `original_due_date`,
`postponed_to` e `postpone_count`. Le rate successive restano dove sono:
l'informazione riguarda la presentazione saltata, non il piano di pagamento.

**Da qui nascono le rate accavallate.** Al 30/09 SHINE si ritrova con due rate
per ognuna di quelle dieci fatture, 23 righe per 29.583,57 €. È lo stesso
meccanismo dei 39 piani con rate sulla stessa data: non un errore di
`fn_supplier_installment_schedule`, ma una presentazione mancata che sposta una
rata sopra la successiva. Quando si vede quel pattern, prima di toccare le date
conviene chiedere se una presentazione è saltata.

Dettagli in `supabase/migrations/NZ_ONLY_20260903_169_shine_giugno_slitta_settembre.sql`.

### Aggiornamento 03/09/2026 — carte BCC, estratti conto di luglio

Tre estratti conto carte di luglio 2026, intestati a Massimo Gallo per New Zago.
Dettaglio in `docs/carte_bcc_luglio_2026.csv`, intervento in
`supabase/migrations/NZ_ONLY_20260903_170_carte_bcc_luglio_2026.sql`.

**Prepagata e carta di credito si leggono in modo opposto, e conviene ricordarlo.**
Le spese della prepagata TASCA (5226\*\*0580) non passano dal conto corrente:
escono dal saldo della carta, che vive di ricariche. Sul c/c si vede solo la
ricarica, che è un giroconto e non un costo. A luglio 21 spese per 1.225,91 €
(quasi tutto carburante e pedaggi) contro 750,00 € di ricariche, saldo del mese
−477,91 €, identico a quello dichiarato dalla carta.

Le carte di credito invece arrivano cumulate il mese dopo, in un unico addebito
«Carta del Credito Cooperativo ...283». Le spese di luglio delle due carte
(1.232,79 + 1.129,72 = 2.362,51 €) stanno dentro l'addebito del 25/08 da
2.415,80 €. Restano 53,29 € senza dettaglio: ad agosto 2025 l'addebito fu di
soli 51,29 €, quindi è quasi certamente il canone annuo, che cade in agosto.
Da confermare col prossimo estratto.

Sistemati anche due arretrati: l'addebito carte del 26/05, unico dei dodici
rimasto aperto, e le tre ricariche TASCA di fine agosto su 31 totali. Tutto
chiuso per natura con categoria `carte`, senza toccare un solo importo.

**Perché le fatture pagate con carta restano appese nello Scadenzario.** Le
spese fatte con le carte arrivano comunque come fatture elettroniche dal SDI
(distributori, Trenitalia, alberghi) e il bridge le mette in `payables` con
metodo `carta_credito` e una scadenza convenzionale, di solito il 20 del mese
dopo. Ma sono già pagate all'atto dell'acquisto. Nessun automatismo le può
chiudere: in banca non esiste un movimento con quell'importo, perché con la
prepagata l'addebito sul conto non c'è affatto e con la carta di credito è
cumulativo, uno al mese. Restavano 24 righe per 2.063,77 € che gonfiavano il
debito verso fornitori.

Chiuse le 17 con riscontro esatto sull'estratto (1.641,70 €): quelle della
prepagata con la data della spesa e senza `bank_transaction_id`, perché
quell'uscita non passa dal conto; quelle della carta di credito agganciate alla
rata cumulativa del 25/08. Le altre 8 (515,60 €) sono spese di agosto e
settembre o casi senza riscontro, e restano aperte: un aggancio che non torna
non si forza.

Da qui una regola di lavoro: **l'estratto conto delle carte è il documento che
chiude quelle scadenze**, come la distinta MPS lo è per le RI.BA. Senza
estratto non si chiudono; con l'estratto si chiudono per riscontro esatto.

---

## Distinte RI.BA da gennaio a luglio 2026 (sessione 04/09/2026)

I PDF delle distinte stanno su Drive, cartella **BANCHE NEW ZAGO / NEW ZAGO
2026**, una sottocartella per mese, e da questa sessione il connettore Drive è
collegato: si leggono direttamente, senza passare da uno ZIP. Ventuno distinte,
162 disposizioni, 635.750,29 €. Il dettaglio riga per riga è in
`docs/riba_effetti_2026_gennaio_luglio.csv`.

**La regola che fa quadrare tutto.** La banca non addebita una distinta per
volta: raggruppa in lotti di al massimo dieci effetti, e i lotti tagliano
trasversalmente le distinte dello stesso giorno. Ogni addebito porta 0,40 € per
effetto di spese di incasso, sempre, senza eccezioni:

```
addebito = somma degli effetti del lotto + 0,40 × numero effetti
```

La causale dichiara quanti effetti contiene («NUM.EFFETTI: 10»), quindi la
composizione si ricostruisce cercando il sottoinsieme di quel numero di effetti
che dà l'importo netto. Su sette mesi la soluzione è sempre **unica**, tranne ad
aprile, dove due REALCART di pari importo (854,35 €, fatture 90-2026 e 91-2026)
stanno indifferentemente in uno o nell'altro lotto. È un'ambiguità che non
cambia niente: entrambe risultano pagate, cambia solo l'attribuzione.

**Risultato.** Venti addebiti chiusi per 628.598,04 €, con in nota la
composizione del lotto e lo scorporo delle spese. Le uscite non riconciliate
scendono da 1.024 a 996, da 3,91 a 3,28 milioni. Restano aperti due addebiti del
2026 (4.809,15 €) che appartengono a distinte di fine dicembre 2025 e del
09/01/2026, e trentotto del 2025 (700.178,80 €), le cui distinte stanno nella
cartella Drive **NEW ZAGO 2025**.

**Nessuna scadenza è stata chiusa, ed è la notizia buona.** Tutte le fatture
agganciate risultavano già pagate: lo Scadenzario per questi sette mesi era già
a posto, mancava solo il lato banca. Le tre rate GRUPPO F.B. ancora aperte
(3896, 3921, 3992) sono le terze rate di piani a tre, scadenza 30/09, e devono
restare aperte. Sessantaquattro righe restano senza aggancio (450.329,61 €):
sono i saldi cumulativi, MIAN «SALDO FT OTTOBRE», SHINE «SALDO FT 388 A 618»,
i saldi GRUPPO F.B., che coprono più fatture insieme e non hanno un `payable` di
pari importo. Stesso comportamento delle distinte del 31/08.

**Trappola da ricordare: due conti con lo stesso IBAN.** Su NZ esistono due
righe in `bank_accounts` con l'IBAN MPS `IT04V0103038020000000621460`, una
attiva e una disattivata creata il 16/07. Un join sull'IBAN senza filtro
`is_active` genera tutto in doppio: è successo in questa sessione e ho dovuto
rimuovere 21 distinte e 162 righe duplicate (backup in
`_bkp_riba_doppioni_20260904_d` e `_l`). Filtrare sempre per `is_active`.

**Nota sui riferimenti fattura.** Il testo estratto dal PDF ha le colonne
sfalsate: importi e beneficiari finiscono in blocchi separati, e l'abbinamento
riga per riga va ricostruito. La verifica che dà sicurezza non è l'ordine ma il
totale: se la somma delle disposizioni fa esattamente il totale dichiarato dalla
distinta, e i lotti tornano al centesimo con le spese di incasso, la lettura è
giusta.

---

## Controllo di tutte le banche e di tutte le carte (sessione 04/09/2026)

**Il metodo, in una riga.** Il saldo è cumulativo: se il saldo di fine agosto
torna con l'estratto, non manca niente da inizio anno, perché un buco di marzo
si trascinerebbe fino ad agosto. Dove non torna, si cerca la differenza.

| conto | esito |
|---|---|
| MPS ...621460 | torna (lo scarto di 70,74 è il gestionale più avanti dell'estratto) |
| BCC Figline ...17334 | torna |
| BCC Mugello ...221949 | **non tornava**: mancavano 6 movimenti di maggio |
| Intesa ...12417 | **non tornava**: 10 movimenti duplicati |

**Mugello, il buco del cambio consenso.** Il conto è passato da un consenso
A-Cube a un altro: il vecchio si è fermato il 30 aprile, il nuovo è ripartito il
26 maggio. In mezzo, sedici giorni scoperti e sei movimenti mai arrivati, per
3.338,54 € netti. Inseriti dall'estratto. Ora il saldo al 3 settembre fa
16.961,66 €, identico alla banca.

**Attenzione, due record per lo stesso conto Mugello.** I movimenti di
gennaio-aprile stanno su un record etichettato con un IBAN che non è il suo
(`IT40T...16980`), quelli da maggio sul record con l'IBAN giusto. Che siano lo
stesso conto è dimostrato: le quindici righe di aprile del primo coincidono una
per una con l'estratto Mugello. Riunificarli sarebbe corretto, ma è un cambio di
attribuzione su oltre mille righe e va deciso, non fatto di slancio.

**Intesa, dieci doppioni.** Due sincronizzazioni A-Cube hanno importato gli
stessi movimenti con descrizioni diverse: «VERSAMENTO CONTANTI SU SPORTELLO
AUTOMATICO» contro «VERS.SPORT.AUT.». Il controllo anti-duplicato guarda anche
la descrizione, quindi non li ha riconosciuti. Il segno che li distingue è
`acube_transaction_id`: le 87 righe che ce l'hanno danno esattamente il saldo
dell'estratto, le 10 che non ce l'hanno sono le doppie, per 9.272,60 €. Rimosse
dopo conferma esplicita, con backup. Lo stesso controllo su MPS e Figline non
trova nulla: nelle finestre di sovrapposizione nessuna riga ha una gemella.

**Le carte: gli AMEX non erano carte.** Gli 83 movimenti «SDD Core AMERICAN
EXPRESS» e «ADD.DIRETTO CARTA CREDITO» rimasti aperti da gennaio per 1.265,15 €
non sono spese di una carta aziendale. Sono le commissioni che American Express
trattiene come esercente convenzionato sugli incassi dei negozi, addebitate il
mese dopo, **una riga per punto vendita**. Il codice mandato contiene il codice
AX dell'outlet:

| codice AX | punto vendita | | codice AX | punto vendita |
|---|---|---|---|---|
| 7373035260 | Valdichiana | | 7379605249 | Vicolo Brugnato |
| 7377153036 | Barberino | | 7543377782 | Valmontone Outlet |
| 7377511100 | Franciacorta | | 7543394233 | Vicolo Valmontone |
| 7378034250 | Palmanova | | 9341423540 | Settimo Torinese |
| 7379416167 | Brugnato Village | | 9341489277 | Outlet Settimo Torinese |

Il riscontro è esatto: l'estratto commissioni di luglio fa 150,18 € più 2,00 di
bollo, e i dieci addebiti del 5 agosto sommano 152,18. Chiusi per natura con
categoria `commissioni_incasso` e il nome dell'outlet in nota.

Gli addebiti cumulativi delle carte BCC, uno al mese da gennaio ad agosto, e
tutte le ricariche della prepagata TASCA erano già riconciliati. Restano aperte
16 fatture con metodo carta per 805,53 €: sono spese di agosto e settembre e si
chiudono con gli estratti di quei mesi, che non sono ancora usciti.

---

## Distinte RI.BA di ottobre, novembre e dicembre 2025 (sessione 04/09/2026)

Sul Drive, cartella **NEW ZAGO 2025**, ci sono solo tre mensilità di distinte:
ottobre, novembre e dicembre. Otto distinte, 62 disposizioni, 293.546,19 €.
Novembre ha un formato diverso, l'elenco «Effetti - Disposizioni» invece della
distinta di ritiro, ma il contenuto è lo stesso.

La regola dei lotti vale identica al 2026, e la verifica è netta: su tutti e
tredici i lotti lo scarto diviso il numero di effetti fa **0,4000 esatti**, e la
partizione ha soluzione unica in tutti e tre i mesi. In totale 293.546,19 di
effetti più 24,80 di spese, che sono 62 volte 0,40, fanno 293.570,99: la somma
esatta dei tredici addebiti.

**Il regalo di dicembre.** I due addebiti di gennaio 2026 rimasti aperti (378,92
il 5 gennaio e 4.430,23 il 12) appartenevano alla distinta 129746033 del 30
dicembre, che aveva code al 05/01 e al 10/01. Chiusa quella, **gli addebiti
«effetti ritirati» del 2026 vanno a zero**.

Restano 27 addebiti del 2025 per 411.416,96 €, da gennaio a settembre più quello
del 10 ottobre: le distinte di quei mesi sul Drive non ci sono. Vanno chieste in
banca o a Sabrina.

Dopo questo giro le uscite non riconciliate scendono a **859 per 2.981.517,60 €**,
sotto i tre milioni, dai 1.024 e 3,91 milioni di ieri sera.

---

## Le uscite del 2025 chiuse per natura (sessione 05/09/2026)

**Il fatto che spiega tutto: il ciclo passivo parte dal 2026.** In `payables`
non esiste nemmeno una scadenza con data 2025: sono 1.512 righe, tutte del 2026,
più una del 2027. Le 528 uscite bancarie del 2025 non avevano quindi, e non
potranno mai avere, una controparte da agganciare. Restavano fra le partite
aperte per 2.117.743,33 € solo perché il periodo è anteriore allo scadenzario.

Prima di chiuderle l'ho verificato, non dedotto: dei 275 bonifici del 2025
nessuno trova una scadenza con lo stesso importo e lo stesso fornitore. Chiuse
per natura con una nota che dice a chiare lettere che è una chiusura formale,
non una riconciliazione, distinguendo i 27 addebiti RI.BA senza distinta dagli
altri 501.

Le 43 entrate del 2025 restano aperte apposta: fra quelle ci sono sei bonifici
tondi per 750.000 € che vanno guardati uno per uno.

**Perché i bonifici del 2026 non si agganciano.** Le disposizioni MPS scrivono
in causale l'importo netto e le commissioni ma **non il beneficiario**
(«VOSTRA DISPOSIZIONE A FAVORE DI N.D.»). Su 206 disposizioni una sola trova una
scadenza aperta con l'importo esatto: le altre trovano solo fatture già pagate, e
l'importo da solo non identifica niente, perché a 3.050 € corrispondono cinque
fatture diverse e a 370 € quattro. Agganciare per importo sarebbe peggio che
lasciare aperto.

Il documento che risolve il problema esiste ed è lo stesso formato delle distinte
effetti: l'export **«Effetti - Disposizioni»** da PasKey MPS, che elenca
beneficiario e riferimento fattura riga per riga. Sul Drive ce n'è uno solo, di
novembre 2025. Con quelli del 2026 i bonifici si chiudono.

**Lo specchio del problema**: 690 scadenze pagate su 1.136 non hanno il movimento
agganciato (885.043 €), contro 318 uscite 2026 aperte (902.041 €). Sono le due
facce della stessa cosa: pagamenti registrati sulle fatture senza collegare il
movimento bancario.

---

## 11/09/2026 — Le RiBa del 30/09, e tre cose che sembravano sbagliate e non lo erano

Sabrina manda l'elenco delle ricevute bancarie in scadenza il 30/09. Nel
confronto con lo scadenzario avevo segnalato tre anomalie. Due non esistevano.
Vale la pena scriverlo, perché l'errore che ho fatto è lo stesso due volte:
**ho guardato l'elenco invece del documento**.

### TANESINI 8/1789: non era un doppione, erano due rate

Due righe al 30/09 da 121,39 sembravano la stessa scadenza scritta due volte.
La fattura dice altro. Il blocco `DatiPagamento` dichiara due `DettaglioPagamento`,
entrambi `MP12` (Ri.Ba.): 31/08/2026 e 30/09/2026, 121,39 ciascuno. Il piano nel
gestionale era corretto dall'inizio.

Quello che mancava era il contatore: la riga non diceva «2 di 2», quindi due
scadenze legittime erano indistinguibili da un doppione. Vedi la 215.

### SHINE: la prima rata al 30/09 è uno slittamento deciso, non un errore

Sulle fatture SHINE di giugno la rata 1 e la rata 2 cadono entrambe il 30/09.
Sembrava un piano generato male. Invece le righe portano già
`original_due_date = 2026-08-31`, `postponed_to = 2026-09-30`, `postpone_count = 1`
e una nota esplicita: «Prima rata non presentata alla scadenza del 31/08/2026:
non compare nelle distinte MPS di quella data. Sabrina conferma il 03/09 che
slitta a settembre». Era una decisione presa e documentata il 03/09.

**Lezione**: prima di chiamare sbagliata una data, leggere `original_due_date`,
`postponed_to` e le note della riga. Se c'è uno slittamento tracciato, la data
corrente è quella giusta e l'originale è già conservata.

Le fatture SHINE non hanno mai `DatiPagamento`: il piano viene interamente dal
profilo fornitore (60 gg fine mese, poi +30, 3 rate). La regola vera, ricavata
confrontando i piani corretti con le scadenze dichiarate da TANESINI, è:
**fine mese della fattura + `prima_scadenza_gg`, arrotondato a fine mese; le rate
successive a +`payment_terms` giorni**. Una fattura del 25/06 con profilo 60 gg
fine mese scade il 31/08, non il 31/07.

### FALIERO 149/2026: qui avevamo torto noi

La fattura dichiara **una sola** scadenza: `MP12`, 30/09/2026, 447,01. Il
gestionale l'aveva spezzata in due rate da 223,51 e 223,50 seguendo il profilo
fornitore (`numero_rate = 2`), le aveva chiuse entrambe come pagate senza nessun
movimento bancario agganciato, e quando il 10/07 è arrivata la riga giusta da
447,01 l'aveva annullata come doppione.

Il doppione era l'inverso. Corretto l'11/09: la riga da 447,01 torna `da_pagare`
come rata 1 di 1, le due inventate passano ad `annullato` con la motivazione
scritta in nota. Nessuna riga cancellata.

**Regola che ne esce, e che vale sempre**: quando la fattura dichiara le sue
scadenze, il profilo fornitore non si applica. Nemmeno in parte. Il profilo serve
ai documenti che sul pagamento tacciono — che sono la maggioranza, ma non tutti.

### L'IBAN del fornitore che era il nostro conto

Undici fornitori su NZ avevano in anagrafica l'IBAN del conto MPS di New Zago
(uno aveva quello BCC). Non è un errore di battitura: nelle fatture con Ri.Ba. o
addebito diretto il tag `<IBAN>` dentro `DatiPagamento` è il conto del
**debitore**, perché è da lì che la banca preleva. TANESINI 8/1789, faliero
149/2026 e S.R.T. 143 lo dichiarano tutte e tre, con
`<IstitutoFinanziario>MONTE DEI PASCHI - REGGELLO</IstitutoFinanziario>`.

La 204 lo copiava in anagrafica come IBAN del fornitore. La 216 svuota il campo
e mette un trigger su `suppliers` che rifiuta qualunque IBAN presente in
`bank_accounts` della stessa azienda. Il trigger sta sulla tabella e non dentro
una funzione condivisa apposta: nessuna sessione parallela può toglierlo di mezzo
riscrivendo `fn_supplier_profile_from_invoice`.

Per una Ri.Ba. l'IBAN del fornitore non serve: conta il conto di addebito.

### MIAN, le quattro note di credito «mancanti»

Non mancano. Le NC 51, 56, 58 e 60 ci sono tutte, con documento, importo e rate.
Nell'elenco della banca non compaiono perché la ricevuta bancaria viene
presentata al lordo: la nota di credito si compensa per conto suo. È una
differenza di metodo fra i due elenchi, non un documento perso da nessuna parte.

### Vincoli da ricordare quando si rinumerano le rate

`payables` ha **due** indici unici che contano anche le righe nascoste:
`payables_company_supplier_invoice_installment_key` su
(company, supplier, invoice_number, coalesce(installment_number, 0)) e
`payables_company_einvoice_installment_uniq` su
(company, electronic_invoice_id, coalesce(installment_number, 1)).
Il secondo tratta `NULL` come 1, quindi **non si può svuotare** un numero di rata
per liberare un posto. Per scambiare due numeri serve un valore d'appoggio.

### Shine 30/09: lo scarto era il fornitore, non noi

Chiuso con il dettaglio riga per riga dell'elenco Ri.Ba. MPS. Mancavano
8.954,81 € rispetto alla nostra previsione, e la causa è una sola: **Shine ha
presentato le fatture di giugno in un'unica scadenza per l'intero importo**,
invece delle tre rate 60-90-120 fine mese concordate. Nell'elenco della banca
ogni riga è etichettata «SHINE SRL -1 SCADENZA» e l'importo è il totale pieno
della fattura: SF_1103 6.233,59, SF_1107 6.223,83, SF_1194 7.251,68 e così via,
note di credito comprese (NC106 −393,45, NC107 −125,66, NC108 −90,28).
Errore già contestato al fornitore: da ottobre torna il piano normale.

Lo scarto si scompone così, e torna al centesimo:

```
nostro 30/09 prima            35.115,86
+ rate 3 di giugno (dal 31/10) 14.690,22   la banca le presenta ora
− fatture di luglio             5.735,42   la banca non le presenta il 30/09
= elenco banca                 44.070,66   (44.070,67 con l'arrotondamento)
```

Applicato: le 13 righe di giugno spostate al 30/09, con la scadenza di piano
conservata in `original_due_date` e il motivo scritto in nota. Le quattro
fatture di luglio (1369, 1381, 1410, 1418) restano dove sono per scelta di
Patrizio: nella lista non ci sono, ma nessun documento dice ancora dove
finiscono, e si aspetta l'elenco di ottobre invece di dedurlo.

### Due trappole trovate confrontando gli importi

**Il segno delle note di credito.** In `electronic_invoices` il totale di una
nota di credito è memorizzato POSITIVO; in `payables` le sue rate sono
NEGATIVE. Confrontando i due senza `abs()` ogni nota di credito sembra sbagliata
del doppio del proprio importo: 21 falsi positivi su 24 differenze trovate.
Prima di gridare all'errore, normalizzare il segno.

**L'ultima rata non quadrava.** Dividere un importo in tre parti uguali lascia
un centesimo per strada, e il piano generato non lo recuperava: quattro fatture
(GRUPPO FB 3797, MIAN 680, MIAN 697, SHINE 1103/26) sommavano un centesimo in
meno o in più del documento. Irrilevante in bilancio, fatale per i controlli che
confrontano al centesimo — la verifica al carico di una distinta Ri.Ba. e il
confronto con l'elenco della banca. Sistemato dalla 217, che sposta
l'arrotondamento sull'ultima rata ancora aperta e non tocca mai una rata pagata.

## Ritenuta d'acconto (03/09/2026, migration 170)

Le fatture dei professionisti (studi associati, geometri, consulenti) portano
`DatiRitenuta` nell'XML: al fornitore va il totale documento meno la ritenuta,
la ritenuta la versa l'azienda con l'F24. Prima la scadenza nasceva al lordo e
il motore di riconciliazione non trovava mai il bonifico (Signorini 191:
scadenza 8.098,75, bonifico 6.822,15, differenza 1.276,60 = ritenuta 20%).

**Convenzione unica, valida ovunque:**
- `payables.gross_amount` = DOVUTO AL FORNITORE, già al netto della ritenuta
  (è l'importo che esce dalla banca).
- `payables.withholding_amount` = quota di ritenuta della rata.
- totale documento della rata = `gross_amount + withholding_amount`.
- `electronic_invoices.gross_amount` resta il totale documento;
  `electronic_invoices.withholding_amount` = ritenuta letta dall'XML.

Così motore di riconciliazione, distinte, chiusure, residui e cashflow, che
ragionano su `gross_amount` / `amount_remaining`, restano invariati. Cambia
solo la creazione delle scadenze: `fn_invoice_to_payable`,
`sync_acube_sdi_passive_to_payable` (con `fn_invoice_withholding` XML +
fallback payload JSON) e l'import XML frontend (`transformInvoiceToRecords`).
Le rate dell'XML sono accettate se la loro somma è il netto (standard SDI) o
il lordo (riproporzionate); la ritenuta si ripartisce pro-quota.

Backfill NZ: 8 fatture (Rubini, Impresa Valdarno, Marchetti, Signorini,
Boschetti, Valia, Rocciola, Scandella), backup in
`payables_bak_ritenuta_20260903`. Made e Zago: nessuna fattura con ritenuta.

## Fatture senza ImportoTotaleDocumento (29/09/2026, migration 259)

`<ImportoTotaleDocumento>` è facoltativo nella FatturaPA. Quando manca, lo staging
`acube_sdi_invoices.total_amount` resta 0 e il bridge `sync_acube_sdi_passive_to_payable`
lo copia in `electronic_invoices.gross_amount` e `payables.gross_amount`. Con lordo 0
`update_payable_status` calcola residuo 0 e chiude la scadenza come «pagato»: la fattura
sparisce dallo Scadenzario senza importo.

Fix: trigger BEFORE INSERT `trg_acube_sdi_fill_missing_total` che, solo se il totale è
nullo o zero, lo ricava dal riepilogo IVA (imponibile + imposta, prima dal payload JSON
poi dall'XML) con `fn_acube_total_from_riepilogo`. Un totale dichiarato non si tocca mai.

Casi NZ trovati (Made e Zago: nessuno), **non corretti** in attesa di decisione di Patrizio
perché cambiando il lordo tornerebbero «scaduti» (sono pagamenti con carta MP08):
IP Services 4077300000006518 (100,00), BLU SERVICE 4214700000010678 (100,13) e
4214700000010679 (25,00).

Fatture a zero **vere**, da non toccare: OMNITEKSTORE 6128/2026 (merce 134,02 + spedizione
5,33 compensate dall'acconto della 5999/2026, che è in Scadenzario per 170,00), Estenergy
412601042965 (nota di credito a zero), Fastweb 6638079479, C.A.E P. Ghetti 101380/1210.

## Riparto dei fornitori sugli outlet: automatico, ogni notte (09/10/2026)

Deciso da Patrizio il 09/10/2026. `fn_riparto_automatico(company, prova)` (migrazione 274) gira ogni
notte alle 02:40 UTC (job pg_cron `riparto-automatico-notturno`, migrazione 278) sui 3 tenant. Per ogni
fornitore con centro «tutti» e senza regola, o con una regola scritta dal sistema («Automatica: …»,
`created_by` NULL), applica la prima regola che trova:

1. **Energia** (categoria `ENERG_GAS`): POD/PDR della bolletta → outlet da `utility_supply_points`
   (letti dal PDF della bolletta o dalla sede di fornitura). Se un codice non è noto, il fornitore resta senza regola.
1b. **Trasferte e pasti** (categoria `VIAGGI`, migrazione 279): all'outlet del luogo. Il luogo si cerca,
   per ogni fattura, nelle righe (stazioni dei treni, «Soggiorno presso Hotel Barberino»), poi nell'email
   del cedente (le catene fatturano dalla sede legale ma scrivono il locale: «valdichiana@oldwildwest.it»),
   poi nella città e provincia del fornitore. I luoghi di ogni outlet stanno in `outlet_travel_places`
   (comuni e province; su NZ migrazione 280, vuota su Made e Zago = passo spento). Fattura con più outlet →
   parti uguali; senza luogo → sede. Roma e Firenze non sono luoghi (partenza dei viaggi, o più outlet nella provincia).
2. **Outlet nominato nelle fatture** degli ultimi 12 mesi (nome, città o centro commerciale dell'outlet;
   cedente, cessionario e allegati esclusi): nessuna fattura ne nomina due e almeno l'80% ne nomina uno →
   quote in proporzione agli importi. Non vale per la merce (le fatture nominano il magazzino di consegna).
3. **Nome del fornitore** che contiene un solo outlet (nome o centro commerciale; la città solo per i Comuni).
4. **Merce** (`ACQ_MERCE`, `ACCESSORI_ABB_TO` o regola «Automatica: merce»): quote del preventivo acquisti
   dell'anno per outlet (segnaposto, Sede/costi generali e rettifica esclusi; outlet in apertura compresi).
   Dal 12/10/2026 (migrazione 281, decisione di Patrizio) vale anche per **mezzi e carburante**
   (`MEZZI_E_CARBURANTE`): carburante, telematica dei mezzi, noleggi si dividono come la merce.
5. **Struttura** (gruppi generali_amministrative, finanziarie, oneri_diversi, e fornitori senza categoria
   già messi qui dal sistema): dal 12/10/2026 (migrazione 284, decisione di Patrizio) **sugli outlet in
   proporzione ai ricavi dell'anno**, consuntivo dove c'è e preventivo per i mesi che mancano (solo centri
   con ruolo `outlet`; Roma Soratte entra con i ricavi previsti). Le trasferte senza località restano alla
   sede. Le quote si aggiornano da sole quando si aggiunge un mese di consuntivo.

Le regole messe a mano non si toccano mai. Una regola automatica si sostituisce solo se le quote cambiano
(la vecchia si disattiva, non si cancella). Locazioni senza outlet ricavabile e fornitori senza categoria
restano senza regola: serve una decisione. `fn_riparto_automatico(company, true)` mostra il piano senza scrivere.

Decisioni di Patrizio salvate in migrazioni NZ_ONLY: 272 (locatori senza outlet in fattura), 275 (contatori
e fornitori di abbigliamento/accessori senza categoria), 276 (città degli outlet dalle bollette), 277
(fornitori senza categoria rimasti → sede), 280 (PDR gas HERA 03050000126920 alla sede/magazzino: il PDF
della bolletta, sezione «Servizio fornito in», dice Via Borratino Vallerempoli 44, Figline; luoghi delle
trasferte; categoria `VIAGGI` a Trenitalia, Italo, Autogrill, B&B Hotels, Hotel Gross, Ristorante dell'Autista).
Al 09/10/2026 su NZ ogni fattura 2026 con un fornitore ha un outlet; restano 32 fatture senza fornitore.
Decisioni del 12/10/2026 (NZ_ONLY 282): Altomugello (Hotel Barberino) → Barberino, regola a mano;
MCA, Romano di Lombardia → Franciacorta (luogo aggiunto a `outlet_travel_places`). Resta a mano C.A.E P. Ghetti
«Diretto» alla sede.

**Vincolo delle regole (migrazione 283).** Il baseline aveva `UNIQUE (company_id, supplier_id, is_active)`:
vietava anche due regole DISATTIVATE per lo stesso fornitore, quindi al secondo cambio di riparto la
disattivazione falliva. Il job notturno è fallito così l'11 e il 12/10/2026 (nessun fornitore aggiornato in
quelle notti). Ora c'è un indice unico parziale `(company_id, supplier_id) WHERE is_active`: una sola regola
attiva, storico libero. Per vedere l'esito del job: `cron.job_run_details` del job `riparto-automatico-notturno`.

**Costi per outlet da fatture (migrazione 285, 12/10/2026).** Vista in sola lettura
`v_costi_outlet_da_fatture` (outlet, anno, mese, gruppo, importo): fatture passive ripartite con le regole
dei fornitori. Note di credito in negativo; esclusi TD16/17/18 (integrazioni IVA) e le fatture in
`invoice_cost_flags` (caparre e depositi a garanzia con i loro storni, riconosciuti dalle righe dal giro
notturno; «deposito cauzionale» no, perché sta nelle bollette con i consumi). Categoria `ALLESTIMENTI`
(arredi, insegne, impianti, progettazione di un'apertura): gruppo a parte nella vista, mai ripartita come
struttura. NZ_ONLY 286 l'ha data ai fornitori delle aperture di Torino e Roma Soratte. Non scrive in
`budget_entries` né in `budget_confronto`: i numeri inseriti a mano restano intatti.

**Magazzino e nuovi outlet (migrazioni 291-293, 12/10/2026).** Deciso da Patrizio: i lavori del magazzino
di Pian di Rona sono allestimenti della sede/magazzino; il resto del magazzino (affitto, energia,
manutenzioni, personale) resta in sede. `invoice_cost_overrides` classifica la singola fattura (outlet al 100%
e gruppo `allestimenti`) e vince sulla regola del fornitore: serve quando un fornitore lavora sia al magazzino
sia ai negozi (Marco Ghezzi). NZ_ONLY 292: 8 fatture del cantiere feb-lug 2026 = 26.459,75 € di allestimenti
sede; Ghezzi n.92 (manutenzione impianto) in sede come costo corrente; Ghezzi n.93 a Barberino.
Un outlet nuovo entra da solo nelle regole: merce e struttura dalle quote di preventivo e ricavi, la città
diventa un luogo delle trasferte (trigger `trg_outlet_luogo_trasferte`). Restano da dare a mano i POD/PDR
delle sue bollette (`utility_supply_points`), finché non si leggono dalle bollette.

**Colonna Personale (migrazione 294, 12/10/2026).** Chiesta da Patrizio. La vista porta anche le righe del
personale, lette da `v_personnel_gross_cost` (Prospetto dello studio paghe, per filiale e mese): gruppo
`personale` = `costo_lordo_outlet` (stessa formula di Dipendenti, decisa da Lilian: totale retribuzioni meno
compensi amministratori, più INPS, EBINTER, EST, INAIL imponibile × tasso, TFR a fondo) e gruppo
`amministratori` = `amministratori_totale`, tenuto fuori dal totale. Personale di sede e magazzino sulla sede.
Il riquadro dice fin dove è caricato il Prospetto. Verifica NZ 2026 gen-set: 796.293 € di personale (uguale a
Dipendenti outlet per outlet), 169.055 € di amministratori; 0,65 s da utente.

**Categoria dal riparto, spese di cassa e commissioni (migrazioni 295-298, 12/10/2026).** Deciso da Patrizio.
- 295: `v_quote_negozio_fornitore`, le quote per negozio di ogni fornitore, usata dalla colonna «Negozio» della
  Prima Nota (fogli per conto e per carta), chiesta da Monica l'08/10.
- 296: `fn_categoria_dal_riparto` riempie la categoria VUOTA dei fornitori con ciò che il riparto ha già deciso
  (regola automatica «merce…» → ACQ_MERCE, «costo di struttura…» → ALTRI_STRUTTURA, nuova categoria di
  ripiego) e marca `categoria_dal_riparto` in `profile_from_invoice_fields`. Gira ogni notte dentro
  `fn_riparto_automatico_tutte`. NZ: 88 fornitori (8 merce, 80 struttura); «Senza categoria» 2026 da 233.359 € a
  38.621 € (restano i fornitori la cui regola nomina un outlet ma non dice la natura del costo).
- 297: la vista aggiunge `spese_cassa` (chiusure non in bozza) e `commissioni_incasso` (SDD Amex e Nexi, negozio
  dal codice in causale come in Prima Nota), entrambe nella colonna «Altri costi». NZ 2026: 6.389 € e 6.533 €.
  CTE materializzate per banca, contratti e cassa: 1,1 s da utente.
- 298: se una persona cambia la categoria, il trigger toglie il segno `categoria_dal_riparto`.
- NZ_ONLY 299: Realcart (P.IVA 01715000343, buste shopper) è merce per decisione di Patrizio: categoria
  ACQ_MERCE e riparto come il preventivo acquisti, non sull'outlet di consegna nominato in fattura.
- NZ_ONLY 300: categorie decise da Patrizio leggendo le fatture: Fastweb telefonia, GLS spedizioni, Blustudio
  consulenze (assistenza contrattuale Valmontone e Torino), Caccia Agnese e Annalisa Boschetti allestimenti e
  aperture (avvio di Roma Soratte e di Torino). Regole di riparto invariate.
- 302 (3 tenant): la categoria si legge dalle fatture. Vocabolario allargato in `cost_categories.matching_keywords`
  (parole generali delle righe, per codice categoria) e `fn_categoria_dalle_fatture`: per i fornitori con categoria
  vuota o col ripiego ALTRI_STRUTTURA del riparto, legge le righe delle fatture degli ultimi 18 mesi con
  `fn_categorize_from_lines`; scrive la categoria se almeno metà delle fatture la indica e nessun'altra la
  eguaglia, segno `categoria_dalle_fatture`. Giro notturno: fatture → riparto → ripiego. NZ: 50 fornitori
  (13 ristoranti e alberghi diventati VIAGGI, ora sul luogo o sulla sede); «Senza categoria» 2026: 4.400 €.
- 303 (3 tenant): vocabolario deciso da Patrizio, vigilanza e verde → MANUT, transpallet e attrezzatura di
  magazzino → ALLESTIMENTI. NZ: Corpo Vigili e Ginevra Green Garden manutenzioni, B.F.M. e ASMEP allestimenti
  della sede; «Senza categoria» 2026: 1.097 €.
- NZ_ONLY 304: GGZ 22/GE (scaffalatura per appenderia del magazzino, 1.720,00) classificata come allestimento
  della sede/magazzino per singola fattura; le altre fatture GGZ restano merce.
- NZ_ONLY 301: Colette srl (stender) allestimenti della sede e del magazzino; Amilon (Zucchetti Card) altre
  commerciali, omaggi e promozioni. Regole di riparto invariate. «Senza categoria» 2026: 5.200 €.

Attenzione: le regole di riparto oggi non entrano nei calcoli (CE, Confronto Outlet, Margini usano il
consuntivo inserito in Budget & Controllo o `payables.outlet_id`). Servono a sapere a chi va ogni costo.

## Pagamento anticipato con il nome in causale (05/11/2026, migration 356)

Caso: OMNITEKSTORE S.R.L., fattura 6800/2026 del 16/10/2026, 335,00 €, codice TP03
(pagamento anticipato). Bonifico BCC del 15/10/2026 alle 18:15, causale «... BEN
OMNITEKSTORE S.R.L.», importo esatto. Sabrina lo vedeva pagato, lo Scadenzario «Scaduto».

Perché: la guardia della 179 (un movimento non paga una fattura datata dopo di lui,
nata dal caso EPPI) valeva anche per i matcher che leggono il nome in causale.

Regola dalla 356, in `rerun_bijective_reconciliation` e `try_match_bank_transaction`:
un movimento può pagare una fattura datata **fino a 15 giorni dopo** solo se la causale
nomina il fornitore (nome o P.IVA) **e** l'importo è esatto (±0,02). Senza nome resta
il divieto della 179; il matcher a solo importo non cambia.

Misura del 05/11: oltre a OMNITEKSTORE (collegata a mano con `reconcile_movement`),
zero coppie su NZ e Zago. La regola vale per i casi futuri.

Precedenze aggiunte dopo la revisione: nel giro notturno una fattura prende prima un
movimento successivo alla sua data e solo in mancanza l'anticipo; nel matcher a punteggio
l'anticipo si scarta se lo stesso fornitore ha un'altra scadenza aperta dello stesso
importo già emessa al momento del bonifico (canoni, consegne ripetute).
Applicata su NZ e Zago il 05/11/2026, provata in transazione annullata: 0 coppie nuove.

## Torino Fashion Village: addebito SDD in tre terzi (05/11/2026, solo NZ, dato)

Fornitore `TORINO FASHION VILLAGE S.r.l.` (P.IVA `05481690484`, affitto dell'outlet di Torino). Le fatture
dichiarano «MP05 Bonifico, TP02, scadenza alla data fattura», ma il fornitore incassa con **addebito SDD su MPS**
(mandato `E10.07362100484`) in **tre terzi: a vista, a 30 e a 60 giorni** (regola indicata da Patrizio).
La prima volta, fatture 1721, 1829 e 1936 del 01/10/2026 (totale 33.184,00), gli addebiti sono stati
20/10, 02/11 e 02/12; ogni addebito porta 1,00 di commissione a parte.

- Le tre scadenze uniche al 01/10 sono state divise in tre rate (UPDATE della riga come rata 1 + INSERT di
  rata 2 e 3, nessuna cancellazione). Rate 1 e 2 agganciate con `reconcile_movement` agli addebiti MPS del
  20/10 e del 02/11; la rata 3 resta da pagare al 02/12/2026 (2.212,27 + 1.935,74 + 6.913,34).
- Fornitore: `rid`, data fattura, `prima_scadenza_gg = 0`, `numero_rate = 3`, banca MPS.
- Patrizio (05/11/2026): le prossime fatture TFV arriveranno con i termini giusti, quindi per TFV vale la
  fattura e la spunta «piano prevale» (sotto) resta **spenta**.

## Il piano del fornitore può prevalere sulla fattura (migration 358, 05/11/2026, NZ e Zago)

`suppliers.plan_overrides_invoice` (boolean, default false). Nel bridge `sync_acube_sdi_passive_to_payable`,
se è accesa e il piano è completo (base, giorni, n. rate), per le fatture dal 31/07/2026 si ignorano le rate
lette dalla fattura (`n := 0`) e si entra nel ramo del piano; il metodo è quello del fornitore
(`default_payment_method`), il codice MP della fattura resta in `payment_method_code` come traccia. Nota della
scadenza: «Piano del fornitore, prevale sui termini in fattura (in fattura: MP05 Bonifico TP02)».
Note di credito e autofatture TD16-19 escluse. Il ramo `fn_invoice_to_payable` (XML caricati a mano) non è
toccato: 0 scadenze create da lì negli ultimi 90 giorni (misura del 05/11/2026).
UI: spunta nella scheda fornitore, scheda Pagamenti, visibile solo con modalità impostata e solo dove la colonna
esiste (Made non ha la migration: la spunta non compare e il salvataggio non invia il campo).
Prova del 05/11 su NZ in transazione annullata (fattura TFV clonata al 01/01/2027, piano data fattura 0/3):
spunta accesa → 3 rate RID 01/01, 31/01, 02/03 con addebito automatico; spenta → rata unica come prima.

## Un bonifico per più fatture, col solo nome in causale (05/11/2026, migration 362)

Caso: Corte delle Fucine Srl, bonifico BCC del 20/10/2026 da 153,00 €, causale «... BEN
CORTE DELLE FUCINE SRL». Fatture 2746 (151,00 €) e 2747 (2,00 €) del 22/10/2026.
Nessun motore lo prendeva: i motori di gruppo vogliono i numeri delle fatture in causale.
Collegato a mano il 05/11 con `reconcile_movement_group`.

Regola dalla 362 (`try_match_group_name_bank_transaction`, solo nel giro notturno, dopo
gli altri due motori di gruppo): fornitore nominato in causale; si prendono **tutte** le
sue scadenze aperte con data fattura fino a 15 giorni dopo il bonifico; se sono almeno
due e la somma è esatta (±0,02), e un solo fornitore soddisfa la regola, si chiudono.
Niente combinazioni scelte fra le scadenze: se il fornitore ha altre fatture aperte la
somma non torna e non succede niente. Le coppie rifiutate da una persona non si toccano.

Nella stessa sessione sono state rifiutate a mano quattro proposte che puntavano al
fornitore sbagliato (Logiscenter 06/10 e 02/11 verso Gruppo Servizi Associati, Regina
Hotel 21/10 verso Mondoffice, Multitec 26/10 verso Amazon). Logiscenter è spagnolo: dallo
SDI arriva solo il TD18 di integrazione IVA, che non diventa scadenza.

Applicata su NZ e Zago il 05/11/2026. Prove in transazione annullata: sul caso Corte
delle Fucine ricostruito (scadenze riaperte) la funzione chiude 2746 e 2747 da sola;
sui movimenti aperti di NZ 0 agganci nuovi, 0,7 secondi ogni 100 movimenti (circa 3
secondi in più a notte su 372).

## Gruppi col solo nome: proposta, mai chiusura (05/11/2026, migration 364)

Patrizio, dopo la 362: «Bonifico da 900 € e tre fatture da 300 €: le chiudi senza
guardare il numero?». La 362 lo faceva. Funziona solo con uno scadenzario perfetto: una
fattura vecchia aperta per errore viene chiusa al posto di quella pagata davvero. E se
la causale cita un numero che i motori dei numeri non trovano, la 362 chiudeva altre
fatture ignorandolo.

Regole dalla 364:
- il giro notturno chiude un gruppo di fatture **solo** se la causale ne cita i numeri
  (motori `try_match_group_bank_transaction` e `try_match_group_numbers_bank_transaction`);
- i gruppi trovati col solo nome sono proposte da confermare nel riquadro «Pagamenti
  raggruppati» di Banche (`toVerifyGroups`); `try_match_group_name_bank_transaction` è
  ora di sola lettura (e solo per il ruolo di servizio);
- **se la causale cita un numero di fattura, la proposta può contenere solo le fatture
  citate** (`citesInvoiceNumbers` in `src/lib/reconcileMatch.ts`, stessa espressione in
  SQL). Se non bastano a fare la cifra non si propone niente.

La 362 non ha mai chiuso niente (0 righe con la sua nota su NZ e Zago).

Dopo la revisione: il vincolo «solo fatture citate» vale solo se la causale ha numeri
leggibili (numeri di una o due cifre come «FT 1» restano solo spareggio); le note di
credito dello stesso fornitore restano nel gruppo anche se non citate. Riconosciute
anche «FATTURA N. 123», «FATT. N°45», «FATTURA NUMERO 55»; SF/SSF/NC/CF contano solo
col trattino. Applicata su NZ e Zago il 05/11/2026 (migration rinumerata 364 perché il
363 era usato da due PR aperte); verificato: giro notturno identico alla versione
prima della 362, funzione di sola lettura che su Corte delle Fucine ricostruita segnala
il gruppo senza chiudere niente, eseguibile solo dal ruolo di servizio.

## Fattura singola: il numero in causale comanda (05/11/2026, migration 366)

Stessa regola dei gruppi applicata ai motori che chiudono una fattura sola
(`try_match_bank_transaction`, `rerun_bijective_reconciliation`,
`try_match_amount_bank_transaction`) e alla lista «Da verificare» di Banche: se la
causale cita un numero di fattura leggibile (`causale_cita_fattura`, codice di almeno 3
caratteri con una cifra), vale solo la fattura con quel numero (`invoice_cited_in_text`
da 2 cifre). Le righe sono inserite nel testo attuale delle funzioni, senza riscriverle,
per non togliere le modifiche di altre sessioni.

Misura del 05/11 su NZ: 417 chiusure automatiche, 98 con un numero in causale, una sola
sulla fattura sbagliata: bonifico LA FAVORITA del 04/06/2026, 359,21 €, causale
«SF-870», agganciato alla fattura 331 del 31/01 (stesso importo) invece che alla 870 del
31/03. Tutte e due risultano pagate: è sbagliato solo il collegamento.

### Incidente: guardia del profilo tolta dalla 364 gruppo_per_nome (rimessa dalla 365)
Alle 17:26 un'altra sessione ha applicato `20261105_364_rpc_solo_con_profilo` (guardia
`richiedi_profilo_gestionale()` in testa a 38 funzioni). Alle 17:32 la mia
`20261105_364_gruppo_per_nome_solo_proposta` ha riscritto `rerun_group_reconciliation`
e `try_match_group_name_bank_transaction` con CREATE OR REPLACE, togliendo la guardia
su quelle due. La 365 l'ha rimessa (NZ e Zago, verificato). Lezione: prima di un CREATE
OR REPLACE confrontare la definizione in produzione con quella del repository; se sono
diverse qualcun altro ci sta lavorando, e si inseriscono solo le righe nuove.

Dopo la revisione della 366: il confronto col numero citato si fa su
`causale_per_numeri` (causale prima di «ID.BON», senza date e orari), e nella pagina i
numeri di due cifre che seguono «FATTURA», «SF-», «NC» si leggono (`citedInvoiceTokens`).
Applicata su NZ e Zago il 05/11/2026: impronte identiche, guardia del profilo intatta,
permessi invariati; prova annullata su La Favorita: il giro notturno aggancia la 870.
Scadenze aperte senza numero: 0 su 359.

> ## 🤝 DISTINTA DI RIMBORSO: FATTURE ANTICIPATE DA UNA PERSONA (2026-11-10) - FATTO
>
> **Caso (Sabrina, mail del 02/11 e 09/11/2026).** Il magazziniere in trasferta paga di tasca
> propria ristoranti e albergo e si fa fare la fattura intestata a New Zago: le fatture arrivano
> dal cassetto, nascono «carta con addebito automatico» e aspettano un estratto carta aziendale
> che non le conterrà mai. Il rimborso è UN bonifico alla persona, per la somma di fatture di
> fornitori diversi. Gli scontrini (non fatture) vanno in busta paga e non passano di qui.
>
> **Perché non bastava la distinta di prima.** Il beneficiario di ogni riga era il fornitore, il
> livello distinta chiude una fattura per movimento (importo del movimento = importo della
> fattura) e `reconcile_movement_group` rifiuta fornitori diversi (R6).
>
> **Come funziona (migration `20261110_390`, NZ + Zago).**
> - Anteprima distinta dello Scadenzario → spunta «È un rimborso a una persona», nome (obbligatorio) e IBAN (facoltativo dalla migration 391: la distinta va all'amministrazione, che fa il bonifico e l'IBAN lo ha già).
>   Controlli in `src/lib/distintaRimborso.ts`: una sola banca, niente scadenze fiscali, niente
>   note di credito, IBAN formalmente valido. La mail dispone un solo bonifico.
> - `payable_reimbursements`: una riga per distinta di rimborso (nome, IBAN, banca, totale, chi
>   l'ha creata). Dati di una persona fisica: SELECT solo ai profili amministrativi, INSERT a
>   contabile e super advisor, nessun UPDATE né DELETE. `payable_actions.rimborso_group_id` lega
>   le disposizioni alla distinta. Salvataggio tutto o niente.
> - `try_match_rimborso_bank_transaction`: movimento in uscita = somma della distinta (stesse
>   tolleranze del livello distinta), stessa banca, finestra −3/+20 giorni, tutte le fatture
>   ancora aperte, **nome della persona nella causale** (due parole, o l'unica), una sola
>   distinta candidata. Chiude tutte le fatture e riconcilia il movimento. Prima nel trigger sui
>   movimenti e in `rerun_distinta_reconciliation`. Non eseguibile dall'API.
> - `payable_in_distinta_for_movement` ignora le disposizioni di rimborso: non confermano il
>   fornitore come beneficiario.
> - `fn_cash_card_provisional_close` salta le fatture in distinta di rimborso: non sono uscite
>   dalla carta aziendale.
>
> **Misura che ha deciso il criterio.** L'IBAN della controparte nei bonifici in uscita non
> arriva mai dalle banche (0 su 337 negli ultimi 90 giorni su NZ), il nome del beneficiario sta
> sempre nella causale: quindi si confronta il nome, e l'IBAN solo se un giorno comparirà.
>
> **Verifica (transazione annullata sui dati vivi NZ).** Le sei fatture di ottobre del
> magazziniere (136,78): il bonifico con il nome giusto le chiude tutte, uno dello stesso importo
> a un altro beneficiario no, un addebito da 15,00 non chiude la fattura da 15,00, la chiusura
> provvisoria delle carte le salta.
>
> **Debiti noti.** Una fattura TD19 (integrazione) non ha scadenza e non entra in distinta: il
> suo rimborso è un bonifico a parte. Togliere una riga dallo Storico a distinta già inviata
> cambia la somma e la pagina non avvisa (lo dice la guida). Due distinte candidate con la stessa
> somma: nessun aggancio e nessuna proposta scritta. Gli altri motori (per nome fornitore o
> importo) non escludono le fatture in rimborso. Su Made la funzione non c'è: il salvataggio
> risponde «non ancora disponibile».

## Proforma a mano e fattura SDI con il fornitore scritto diverso (04/12/2026, migration 535)

**Il caso (NZ).** Il 23/10/2026 è stata registrata a mano la proforma Texcart 603 (3.580,70 €), pagata lo stesso giorno con un bonifico istantaneo. Registrandola è nata una scheda fornitore «Texcart srl» senza P.IVA. Il 07/11 lo SDI ha portato la fattura vera 2388/V del 26/10 di «TEXCART S.R.L. UNIPERSONALE», con P.IVA. L'aggancio proforma → fattura confronta il fornitore per P.IVA, per scheda o per nome identico: nessuno combaciava, e lo scadenzario mostrava la fattura «scaduta» accanto alla proforma pagata. Il riquadro dei doppioni non la vedeva.

**Sistemato il 04/12/2026 (Patrizio)** con `rpc_merge_manual_notula`: la riga pagata ha preso numero, data e fattura elettronica della 2388/V ed è passata alla scheda con P.IVA; la riga doppia è annullata (non cancellata); la scheda «Texcart srl» è nascosta (`is_deleted`, come il pulsante Elimina), con la sua regola di riparto spenta.

**La regola nuova (535).** Una riga messa a mano **senza P.IVA** e una fattura SDI sono dello stesso fornitore anche quando il nome cambia solo nella forma societaria o nella punteggiatura: `fn_normalize_supplier_name` toglie SRL, S.R.L., SPA, SNC, Unipersonale e simili, e i due nomi puliti devono essere uguali e lunghi almeno 4 caratteri. Se la riga a mano ha una P.IVA vale solo la P.IVA. Restano tutte le altre condizioni (importo, date o numero, aggancio da solo solo con una candidata). Vale nel trigger `fn_prevent_duplicate_payable` (tre punti) e nel riquadro `rpc_detect_notula_duplicates`. Quando la riga a mano assorbe la fattura, se non aveva P.IVA prende scheda, nome e P.IVA del fornitore della fattura, e una proforma, notula o parcella diventa «fattura». La scheda a mano rimasta vuota non si tocca: si nasconde da Fornitori.

**Misura del 04/12/2026.** Coppie nuove fra le righe aperte: 0 su NZ, 0 su Zago (Texcart già sistemata). Nomi di fornitori con P.IVA diverse che diventano uguali dopo la pulizia: solo nomi di una o due lettere (A.B.N./S.B.A., L&M/M & C.), esclusi dal minimo di 4.

---

## 🧾 PROFORMA E FATTURA SDI: LO STESSO IMPORTO NON BASTA (04/12/2026, migration 540)

**Caso.** SP CONTABILE (studio, P.IVA 04135490482) fattura ogni trimestre la stessa cifra,
2.623,00. La proforma **505** del 30/09/2026 (3° trimestre, non pagata) è stata unita l'11/11
dal riquadro «Notule da verificare» di Fatturazione alla fattura SDI **452/E** del 27/08/2026,
pagata il 25/08 con causale «SALDO PROFORMA 280» (2° trimestre), e annullata come doppione.
La regola della 098 accettava una proforma per importo uguale e data fino a **45 giorni dopo**
la fattura. Il 04/12 l'operatrice ha ricreato la 505: `fn_prevent_duplicate_payable` ha trovato
la vecchia annullata con lo stesso numero, ha scartato la riga (`RETURN NULL`, nessun errore) e
lo Scadenzario ha detto «Scadenza creata».

**Regola (Patrizio, 04/12/2026: «non è che siccome è allo stesso importo deve essere scartata»).**
Senza numero uguale, una proforma si aggancia a una fattura SDI solo se è datata **non dopo**
la fattura (finestra fattura −200 giorni … giorno della fattura) e se è l'unica candidata. Nel
riquadro la coppia è «ambigua» anche quando la stessa fattura combacia con più proforma.
Il match per numero uguale resta com'è. Funzioni: `fn_prevent_duplicate_payable` (rami rata
unica e 352) e `rpc_detect_notula_duplicates`; rollback nel file `_ROLLBACK`.

**Pagina.** `handleCreateInvoice` (ScadenzarioSmart) ora conta le righe salvate
(`insert(...).select('id')`). Se il database ne ha scartata una: con la vecchia annullata chiede
se ripristinarla (motivo letto da `motivoAnnullamento`, nota datata), con la vecchia attiva dice
che è stata aggiornata. Mai più «Scadenza creata» quando non è nato niente.

**Dati.** La 505 (`f1d0ba2d…`) è tornata da pagare (scaduta al 30/11, 2.623,00) con nota datata;
solo UPDATE di stato e note, nessun pagamento dal 30/09 in banca. Nessun caso simile su Zago.

## MP22 «Trattenuta su somme già riscosse» = pagata con la carta (04/12/2026, migration 541)

Caso: Quattro Stelle S.r.l. - Fashion Hotel, F 2427/H 2026 del 22/10/2026, 130,50 € (pernottamento a
Valmontone). MP22 vuol dire che il fornitore ha già incassato la somma al banco: la fattura documenta una
spesa pagata, l'IBAN stampato in fondo non è una richiesta di bonifico. Patrizio: «carta aziendale».

Prima della 541 MP22 diventava `compensazione` (per noi è la compensazione con una nota di credito) e
contava come canale dichiarato: la scadenza nasceva da pagare a 30 giorni fine mese e risultava scaduta,
anche con la categoria Viaggi e trasferte a carta.

Ora:
- `fn_sdi_mp_to_payment_method`: MP22 → famiglia carta (`carta_credito`, o la carta di debito del fornitore);
- `fn_payable_auto_debit`: MP22 vale come MP08 → `is_auto_debit`, `carta_credito`, scadenza al 20 del mese
  dopo la fattura; il codice `MP22` resta sulla scadenza come traccia;
- `MODALITA_TO_DB_ENUM` in `src/lib/parsers/xmlInvoiceParser.ts` (caricamento manuale degli XML): MP22 → `carta_credito`.

Si chiude come le altre spese con carta, con l'estratto della carta. Al 04/12/2026: NZ 1 scadenza MP22
(riscritta dalla 541), Zago 0.

## Distinta a bonifici: pacchetti di 6 documenti, NC scalate sul bonifico (17/12/2026, migration 580)

Patrizio, sulla distinta del 16/12/2026 (Zago, MPS · FI, 22 operazioni GGZ): la mail e lo
Storico mostravano le fatture una per una, con ogni nota di credito legata a una sola
fattura, mentre in banca si fa **un bonifico** per più fatture e le NC si scalano sul
totale. E una causale «saldo fatture come da elenco» non basta: il fornitore non riceve
l'elenco, quindi non sa cosa gli è stato pagato.

Regole:
- **La distinta è fatta di bonifici.** Per banca e fornitore le fatture e le NC da scalare
  formano bonifici di **al massimo 6 documenti** (`MAX_DOCUMENTI_BONIFICO`) e causale entro
  140 caratteri; oltre, il fornitore riceve più bonifici («pacchetto 1 di 2»). Le fatture
  che condividono una NC stanno nello stesso bonifico. Le scadenze fiscali sono un
  versamento ciascuna. Libreria pura: `src/lib/distintaBonifici.ts` (`componiBonifici`,
  `causaleBonifico`, `testoMailDistinta`), test sui numeri veri GGZ del 16/12
  (bonifici 1.525,00 / 7.930,07 / 21.469,38 / 12.988,91 / 21.342,62 = 65.255,98).
- **La causale cita i numeri**: sigla del fornitore senza forma societaria, poi «SF n» per
  ogni fattura e «NC n» per ogni nota («ACC SF n» per un acconto). Si tiene corta perché i
  bonifici GGZ del 03/11 con 12 documenti avevano la causale troncata dalla banca e si sono
  abbinati a mano.
- **Fattura al lordo, NC in negativo** sotto la prima fattura che la usa, una volta sola;
  la disposizione (`payable_actions.amount`) resta il netto, come prima.
- **Mail, anteprima e Storico hanno la stessa forma.** Lo Storico non raggruppa più per
  giorno: ogni conferma ha un `distinta_id`, e le distinte di prima si separano quando fra
  due registrazioni passano più di 5 minuti o cambia il giorno di Roma
  (`src/lib/storicoDistinte.ts`). Nato dalle 4 scadenze MPS · FDM confermate alle 12:35 del
  16/12 che lo Storico mostrava dentro la distinta FI delle 13:05.
- **Colonne nuove** (580): `payable_actions.distinta_id`, `bonifico_n`, `bonifico_causale`;
  `fiscal_deadlines.disposizione_distinta_id`, `disposizione_bonifico_n`. Dove mancano
  (Made) il frontend riprova senza.
- **Abbinamento al pacchetto**: `try_match_distinta_bank_transaction`, quando nessuna
  scadenza da sola fa l'importo, cerca i bonifici della distinta (stessa banca, data del
  movimento fra −3 e +20 giorni dalla conferma, tutte le scadenze aperte e senza
  movimento) la cui somma delle disposizioni fa il movimento entro 0,02. Chiude solo se il
  bonifico è **uno**; poi `apply_credit_note_links` consuma le NC. Non contraddice la 364
  («col solo nome mai chiusura»): l'ancora non è il nome ma il bonifico disposto, con
  importo esatto e banca. Due bonifici con lo stesso importo restano a mano.
- Prova su Zago dentro una transazione annullata: un movimento da −7.930,07 ha chiuso da
  solo il pacchetto 1 GGZ (5 fatture, la 15357/01 a 9.106,26 con la NC 14247/01 consumata).

## Affitto senza fattura (migration 590, 18/12/2026)

Un negozio con il proprietario privato non riceve fatture d'affitto: senza niente il suo affitto nei conti (Dashboard, Confronto Outlet, Relazione ai soci) vale zero. `outlets.affitto_senza_fattura = true` fa contare a `v_costi_outlet_da_fatture` il `rent_monthly` della scheda mese per mese, gruppo `locazione`, da `COALESCE(rent_start_date, contract_start)` al minore fra `contract_end`, `closing_date` e il mese corrente.

- Oggi è segnato solo **Zago Forte dei Marmi** (locatore Benedetti, `ZAGO_ONLY_20261218_591`), con `rent_start_date` al 01/01/2026 perché le fatture di Zago nel gestionale partono da gennaio 2026.
- Il segno non ha ancora un interruttore nella pagina: si mette e si toglie dal database.
- **Se per un negozio segnato arrivano fatture d'affitto, il segno va tolto subito**, altrimenti l'affitto si conta due volte (fatture più canone della scheda).
- L'aumento ISTAT si recepisce cambiando `rent_monthly` nella scheda.
