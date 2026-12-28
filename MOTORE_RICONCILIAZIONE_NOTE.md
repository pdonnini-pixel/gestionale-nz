## Controllo settimanale del 28/12/2026: pulito, e il bordo che resta sulle rate

**Esito.** Sette giri del cron `reconcile-recurring-daily`, tutti riusciti, fra 49 e 50 secondi:
**la regola nuova della 594 e 595 non e' costata niente** (prima del cambiamento erano 46-52).
Nessun giro fallito in tutta la settimana, su nessun cron. 25 agganci applicati, 4 proposte nuove
`to_confirm`, 2 sostituite. Controllo d'insieme sulle 22 fatture toccate: nessuna pagata piu' del
dovuto, nessun residuo negativo, nessuna «pagato» con residuo, nessuna aperta senza residuo.
Parita' NZ/Zago identica: **507 funzioni, impronta `456703b2c1207926e814e5a57e0eadab`** su tutti
e due (16 funzioni in piu' rispetto alla settimana scorsa, aggiunte da altre sessioni, e arrivate
su tutti e due).

**Gli agganci tengono.** Nessuno su causale anonima. I 7 addebiti SDD (Torino Fashion Village,
Wind Tre, Fastweb, Enel, ENEGAN) hanno il fornitore scritto in causale e tornano al centesimo
con l'euro di commissione: i due SDD di ENEGAN sommano cinque e due fatture esatte
(2.095,83 + 1,00 e 1.644,99 + 1,00). UnipolTech ha il numero di fattura in causale. I dieci di
POGGESI (Ferramenta Soldi) nascono dalle migration 612 e 614 di un'altra sessione e dall'estratto
della carta: sono pagamenti al banco che compongono la fattura del mese, e ogni fattura torna
esatta (433 = 29,60 + 19,20, 833 = 12,00 + 7,00, 1901 = 28,25 + 54,00, e cosi' via). Le 8
proposte `to_confirm` ferme aspettano per un motivo buono: l'euro di commissione SDD o un
beneficiario non confermato. Nessun movimento resta appeso per colpa della regola nuova: dei 7
movimenti non riconciliati degli ultimi dieci giorni, **nessuno** ha una scadenza aperta dello
stesso importo.

**Il bordo che resta: le rate della stessa fattura.** La regola della 594 sceglie la scadenza con
la **data fattura** piu' vicina al movimento. Le rate di una stessa fattura hanno tutte la stessa
data fattura, quindi fra loro la regola non decide niente e vince l'ordine del giro. Questa
settimana e' successo con **Torino Fashion Village, fattura 2084** in tre rate da 451,82: l'SDD
del 21/12 e' finito sulla rata del **20/01/2027**, mentre quella del **20/12** e' rimasta senza
movimento (pagata, ma senza il suo addebito). Misura su tutta la storia di quel percorso: **101
agganci, 3 su una rata la cui scadenza non era la piu' vicina al movimento** (Colette 292/2026
con due rate a tre settimane, DWS 26VAL-1129 con due rate a tre giorni, e questa). In tutti e tre
i casi sono **rate della stessa fattura e dello stesso importo**: nessun importo sbagliato,
nessuna fattura lasciata aperta, solo il pagamento attribuito alla rata vicina invece che a
quella giusta. A gennaio l'addebito della rata di gennaio trovera' il posto occupato e
probabilmente finira' su quella di dicembre: uno scambio, non una perdita. (Superato: l'aggancio
e' stato spostato il 28/12/2026, vedi piu' sotto.)

**Corretto il 28/12/2026**, con il via libera di Patrizio, dalla
`20261228_617_rata_piu_vicina_quando_la_data_fattura_e_uguale` (NZ + Zago, innesto sul testo
vivo): a parita' di **distanza** della data fattura dal movimento decide la **scadenza**, che e' il
campo che distingue una rata dall'altra (il confronto e' sulla distanza, non sull'uguaglianza
delle date: due fatture a cinque giorni prima e cinque giorni dopo il movimento passano anche loro
al secondo livello). Due livelli, tutti e due **stretti**: prima la data fattura, a parita' la
scadenza, e a parita' piena resta l'ordine di prima, cosi' nessuna coppia si blocca a vicenda.

**Verifiche.** Sul caso vero, con la regola nuova la rata del 20/01 cede il posto (quella del
20/12 e' a un giorno dal movimento) e la rata del 20/12 non cede a nessuno. Esecuzione vera del
motore dentro una transazione poi annullata: su NZ **le stesse 2 coppie di prima, in 4,0 secondi**
(erano 3,7-3,9 senza il livello nuovo), su Zago nessuna coppia e **nessuna scadenza che cede il
posto** per la regola nuova. Impronta uguale sui due tenant: 507 funzioni,
`cde3afc9f63d3d30d1c8f9741070c720`.

**Una trappola di lettura, da ricordare.** Stamattina la misura approssimata con una LATERAL
diceva «1 coppia» su Zago, e dopo la 617 il motore vero ne dava 0: sembrava una regressione. Non
lo era: la LATERAL non ripete tutte le condizioni del giro (la 366 sul numero in causale, il
beneficiario della 444, le coppie escluse, le condizioni della 594 e della 595), quindi **conta
piu' coppie di quante il motore ne faccia**. Il confronto giusto e' motore contro motore, nella
stessa transazione annullata, oppure la verifica mirata: «esiste una scadenza che cede il posto
per la regola nuova?». Su Zago la risposta e' no, e questo chiude il dubbio. Non confondere mai
la misura che somiglia al criterio con il criterio.

**Dove la regola NON arriva, e il motivo** (rilievo del revisore del database, misurato subito).
Il confronto della 594 e della 617 si salta del tutto quando la causale **cita il numero della
fattura**: e' la prova piu' forte, ma le rate di una stessa fattura hanno tutte lo **stesso
numero**, quindi la citazione non distingue una rata dall'altra e torna a decidere l'ordine del
giro. Misura su tutto lo storico: le rate agganciate a un movimento che cita il loro numero sono
**35**, e fra queste **4** avevano una sorella con la scadenza piu' vicina (Torino Fashion Village
2084, Wolf Group 357, DWS 26VAL-1129, Colette 292/2026). Tre delle quattro sono le stesse gia'
contate sopra: la misura non cambia di scala, sono sempre scambi fra rate della stessa fattura e
dello stesso importo, senza un centesimo sbagliato.

**Le citazioni erano tutte vere** (verificato il 28/12/2026, rilievo del revisore del codice, che
aveva ragione: la prima versione di questa nota diceva che in due casi il numero riconosciuto
stava dentro il codice del mandato, e non e' cosi'). Le causali dicono «CF-357» e «SALDO FATTURA
357» (Wolf Group), «CF 292» (Colette), «FATT. EMESSE 9/2084» (Torino Fashion Village) e «Fattura
NEW ZAGO SRL ,26VAL-1129» su tre SDD identici (DWS: sono le tre rate). Il motore non legge male:
il numero della fattura, da solo, non distingue una rata dall'altra. **Da non ripetere**: quella
frase avrebbe mandato chi indaga a cercare un difetto che non esiste. **Corretto il 28/12/2026**, su richiesta di Patrizio
(«chiudi il limite»), dalla `20261228_618_il_numero_citato_non_salta_le_rate` (NZ + Zago, innesto
sul testo vivo): chi ha il numero citato salta il confronto solo se nessuna rata **libera della
stessa fattura**, dello stesso importo, ha la scadenza **strettamente** piu' vicina al movimento.
La correzione e' stretta per costruzione: guarda solo le sorelle con lo stesso numero di fattura,
quindi per tutto il resto (fatture diverse che citano il proprio numero) non cambia niente.

Una parentesi di troppo, al primo tentativo, ha fatto rispondere a Postgres «syntax error at or
near ")"»: la transazione si e' annullata da sola e nessun database e' rimasto a meta'. La
parentesi in piu' del ramo del numero citato si chiude **dentro** il ramo, non in fondo al blocco.

**Subito stretta ancora un po': la 619.** Tutti e due i revisori hanno fatto lo stesso rilievo:
la 618 riconosceva le sorelle da fornitore e numero, senza la **data della fattura**. Un fornitore
che riparte dalla numerazione ogni anno (la 5 del 2025 e la 5 del 2026, stesso importo) avrebbe
avuto due fatture diverse trattate come rate della stessa. Non si perdeva nessun aggancio (la
scelta tornava al confronto della 594 e della 617), ma la regola era piu' larga di quello che
diceva. La `20261228_619_stessa_fattura_anche_nella_data` aggiunge
`r.invoice_date IS NOT DISTINCT FROM v_pay.invoice_date` e, gia' che c'era, la precondizione sulla
617 (senza quella la 618 non avrebbe effetto fra sorelle, perche' fra loro la data fattura e'
pari).

**Verifiche della 618 e della 619.** Impronta uguale sui due tenant dopo i due innesti: 507
funzioni, `1a90d8896444596e3ab1a16d9507ed68`, con `SECURITY DEFINER` e la guardia della 380
intatti. **Verifica mirata sul caso vero** (la prova che conta, perche' il motore a vuoto non
esercita il ramo nuovo): per l'SDD del 21/12 di Torino Fashion Village la rata del **20/01/2027
cede il posto** (`cede_il_posto` = true: la citazione non la salva piu'), mentre quella del
**20/12 non cede a nessuno**. Esecuzione vera del motore dentro una transazione poi annullata: su
NZ **le stesse 2 coppie di prima** (i due SDD Enel del 28/12, scadenza uguale alla data del
movimento) in 4,1 secondi, su Zago nessuna coppia in 0,3 secondi. Il motore a vuoto da solo non
dimostra che la regola funzioni: dimostra solo che non toglie niente di buono e non costa niente.

**E una cosa che sembrava un difetto e non lo era**: il revisore del codice ha chiesto che cosa
succede a un pagamento in ritardo quando una rata piu' vecchia e' ancora aperta (la convenzione
contabile vorrebbe chiudere prima la piu' vecchia, la regola nuova sceglie la scadenza piu'
vicina). Misurato: in tutto lo storico **un caso solo**, Tanesini 8/1791, e li' l'aggancio nasce
da una **distinta** (il PDF della banca dice quali effetti contiene), quindi decide il documento,
non la vicinanza. Nessun caso vero di pagamento in ritardo finito sulla rata sbagliata.

**L'aggancio spostato il 28/12/2026**, su richiesta di Patrizio («sposta l'aggancio»), dalla
`NZ_ONLY_20261228_620_torino_sdd_sulla_rata_di_dicembre`. Il motore da solo non ci arrivava: il
movimento e' gia' riconciliato, quindi non e' piu' fra i candidati. Com'era: l'SDD del 21/12 da
452,82 (451,82 piu' 1,00 di commissione) sulla rata del **20/01/2027**, e quella del **20/12**
«pagata provvisoria» senza movimento (`is_provisional_paid`, il segno dei RID arrivati a scadenza
senza addebito). Com'e' adesso: la rata del 20/12 e' pagata davvero con quel movimento il 21/12,
non piu' provvisoria; quella del 20/01/2027 e' tornata **aperta** (`da_pagare`, importo pagato a
zero) e aspetta il suo addebito. Qui la regola «un aggancio tolto non riapre la scadenza» non
valeva: la rata di gennaio era chiusa **solo** da quell'aggancio, non da un pagamento suo.

La riga di log dell'aggancio sbagliato e' passata a `rejected`; quella della coppia giusta
**esisteva gia'** (il motore l'aveva proposta e poi messa da parte come `superseded`, perche' il
movimento risultava gia' abbinato) ed e' tornata `applied` con il suo importo, invece di crearne
una nuova. Il movimento punta alla rata del 20/12.

**E una cosa trovata guardando la causale vera.** La causale di quell'SDD finisce cosi': «FATT.
EMESSE 9/2084 DEL 04-11-2026 **SCADENZA 20-12-2026**». Il creditore, nel testo dell'addebito,
scrive la **scadenza della rata**: proprio il dato che al motore mancava. Oggi il motore **non la
legge** e sceglie per vicinanza di data (594, 617, 618, 619).

### La misura della scadenza in causale (28/12/2026, su richiesta di Patrizio: «misura e proponi»)

Su **NZ**, uscite del 2026: 1.942 movimenti, di cui **378 SDD**.
- **11 causali** portano «SCADENZA gg-mm-aaaa», e sono **tutte e 11 SDD di TORINO FASHION
  VILLAGE**: un fornitore solo, quindi non e' una cosa che fanno le banche in generale, e' il testo
  che quel creditore mette nell'addebito. Rispetto alla rata su cui l'aggancio sta oggi (misura
  fatta **dopo** lo spostamento della 620): **10 coincidono esatte**, **1 e' a un giorno**.
- **Perche' quell'uno balla di un giorno**: per le fatture 1721, 1829 e 1936 la terza rata da noi
  scade il **02/12**, ma l'SDD dice «SCADENZA 01-12-2026». Le nostre scadenze di quelle tre
  fatture le abbiamo scritte **noi**, dividendole in tre rate il 05/11/2026 (sta nella nota della
  scadenza: «divisa in 3 rate»), quindi possono scostarsi di un giorno da quella che il creditore
  mette nell'addebito. La data in causale, insomma, e' la sua, non la nostra: va confrontata con
  un minimo di tolleranza.
- Altri **11 movimenti** portano «SCAD. gg-mm-aaaa», ma **non sono fatture**: sono rate di mutuo
  («RIMBORSO FINANZIAMENTI … ADD. RATA FINANZ. N 0994309234 SCAD. 31-01-2026»). Chi scrive la
  regola cerchi la parola intera **SCADENZA**, mai «SCAD.», altrimenti leggerebbe come scadenza di
  una fattura quella di un mutuo.
- Nessun altro modo di scrivere la scadenza: zero «DATA SCADENZA», zero con le barre.
- Su **Zago**: **zero** causali con la scadenza, su 719 uscite e 174 SDD; e appena 32 coppie di
  rate, una sola con la stessa scadenza. Li' **oggi** la regola non servirebbe, e non farebbe
  danno.

**Quanto serve davvero.** Il caso del 21/12 **oggi si risolve gia' bene**: con la 617, la 618 e la
619 la rata del 20/01 cede il posto a quella del 20/12 (la verifica e' qui sopra). Quello che
resta scoperto e' il caso di un addebito **in ritardo**, che arriva piu' vicino alla rata
successiva che a quella che paga: li' la vicinanza di data porta sulla rata sbagliata e nessuna
delle regole attuali se ne accorge. Nello storico non e' mai successo (misurato sopra: un solo
pagamento in ritardo con una rata piu' vecchia aperta, Tanesini 8/1791, e li' decideva una
distinta). La scadenza scritta in causale sarebbe la risposta a quel caso: non una toppa a un
difetto di oggi, ma la prova diretta al posto di un'euristica.

**Dove l'euristica resta cieca comunque**: **140 coppie di rate hanno la stessa identica scadenza**
(105 anche lo stesso importo) e **2 coppie distano 3 giorni**. Nelle prime nemmeno la scadenza
scritta distingue, e la regola non deve far finta del contrario; nelle seconde una finestra di
tolleranza creerebbe ambiguita' dove la corrispondenza esatta non ne crea.

**La proposta, in forma operativa** (da decidere con Patrizio, non fatta):
1. **Quando si applica**: la causale del movimento porta «SCADENZA <data>» come parola intera.
2. **Cosa non cambia**: tutti i filtri di oggi restano in piedi, nell'ordine di oggi, fornitore,
   importo, coppie escluse, note di credito in sospeso e **distinta** compresi. La regola interviene
   **solo** nella scelta fra le rate candidate della stessa fattura: non scavalca niente altro.
3. **Come**: con lo stesso meccanismo della 617 e della 618, cioe' una candidata **cede il posto**
   quando un'altra corrisponde meglio alla scadenza scritta. Serve proprio quello, perche' il giro
   esterno scorre una scadenza alla volta: senza, la rata sbagliata che arriva per prima si
   prenderebbe il movimento lo stesso.
4. **Due livelli**: prima la corrispondenza **esatta** (se una sola rata ha quella `due_date`,
   decide lei); poi, **solo se nessuna corrisponde esattamente**, una finestra di **3 giorni**, e
   solo se dentro la finestra c'e' **una sola** rata.
5. **Se nessuna corrisponde, o se ne corrispondono due**: non si decide niente e valgono le regole
   di oggi (594, 617, 618, 619). La regola nuova puo' solo aggiungere certezza, mai toglierne.
6. Costo: un innesto sul testo vivo come i precedenti, con il suo rollback, e una misura prima e
   dopo sui due tenant.

**Non fatto: la regola la decide Patrizio.**

**Controlli dopo lo spostamento**: la fattura 2084 ha 903,63 pagati su 1.355,45 e un residuo di
451,82, cioe' la rata di gennaio; una sola riga `applied` per quel movimento; **nessun movimento
libero** da dicembre in poi con quell'importo, quindi la rata riaperta non rischia un aggancio
sbagliato prima del 20/01; i tre backup sono chiusi ad `anon` e `authenticated` con la RLS accesa;
il motore a vuoto fa le stesse 2 coppie di prima, quindi non tocca la rata riaperta.

## Controllo settimanale del 21/12/2026: parita' rotta da una migration mai committata

**Esito.** Sette giri del cron `reconcile-recurring-daily`, tutti riusciti, fra 46 e 49 secondi;
nessun giro fallito in tutta la settimana, su nessun cron. Settimana quasi ferma sul fronte
agganci: 2 applicati dal motore, 3 scritti dalla migration 572 (la correzione Humatics della
settimana scorsa), 11 proposte sostituite, 2 nuove proposte `to_confirm` lasciate in sospeso
(Torino Fashion Village e Wind Tre, un euro di commissione SDD che non torna: giusto che
aspettino). Controllo d'insieme sulle 5 fatture toccate: zero anomalie. La Humatics 26103688
e' ancora aperta al 31/12 con residuo 1.231,88, come l'ha lasciata la 572: il motore non l'ha
riagganciata.

**Parita' NZ/Zago rotta, e rimessa a posto.** Le impronte erano diverse: **491 funzioni su NZ,
490 su Zago**. Scendendo per lettera (ordinando per nome E firma) sono uscite tre differenze,
tutte della stessa famiglia:

* `acube_saldo_banca(jsonb)`, solo su NZ;
* `acube_ob_sync_all_production(text)`, corpo diverso;
* `sync_acube_account_to_bank_account()`, corpo diverso.

La causa: il 16/12/2026 su NZ e' stata applicata una migration registrata come
`20261216_577_saldo_banca_contabile` che **non e' mai finita nel repository** e non e' mai
arrivata su Zago. Fa scrivere in `bank_accounts.current_balance` il saldo **contabile** della
banca invece del «previsto» di A-Cube, e tiene l'intera risposta in `acube_accounts.extra`. Per
cinque giorni Zago ha mostrato il previsto e NZ il contabile.

**Il numero 577 nel repository e' doppio**: c'e' gia' `20261216_577_sigla_conti_bancari.sql`,
che e' un'altra cosa (le sigle dei conti) ed e' arrivata su tutti e due i tenant. I commenti
`-- migration 577` dentro le funzioni vive si riferiscono alla migration del saldo, quella senza
file. Chi cerca «577» nel repo trova l'altra.

Rimessa con la `20261221_592_saldo_banca_anche_su_zago` (piu' la `593` sui permessi): la funzione
pura creata per intero, le due esistenti **innestate sul testo vivo** (`pg_get_functiondef` +
`replace`, con il controllo che ogni riga attesa ci sia **una volta sola**). Dopo: **491 funzioni
e impronta `51ea33a864b36b0e79cc5715ef7825b7` su tutti e due**. L'impronta identica e' anche la
prova che il resto dei due corpi era gia' uguale al byte: se non lo fosse stato, non avrebbe
potuto coincidere.

**Un aggancio storto, piccolo ma sistematico: VAIMO.** Il POS del **09/12** da 12,20 a VAIMO
Valmontone e' stato agganciato alla fattura **71c43 del 27/03/2026** (nota «abbinamento per data
— stesso fornitore/importo (gia' pagata)»), mentre la fattura **71c217 e' del 09/12**, dello
stesso importo, e resta aperta. Non si e' mosso un centesimo, perche' per una scadenza gia'
`pagato` quel percorso fa solo il collegamento, e la 71c217 si chiudera' da sola come pagamento
con carta alla sua scadenza. Resta che il movimento di dicembre e' attribuito a una fattura di
marzo.

La causa sta in `rerun_bijective_reconciliation`: il giro esterno scorre le scadenze **ordinate
per data fattura crescente**, quindi la piu' vecchia dello stesso fornitore e importo prende il
movimento per prima, e il giro interno non ha nessun tetto su quanto tardi possa arrivare un
pagamento (il pavimento e' `data fattura - 15`, sopra niente). Misura su tutti gli agganci di
quel percorso dal 23/07: **98 in tutto, 9 oltre i 60 giorni, 1 solo oltre i 150**. Guardando se
esistesse una scadenza libera dello stesso fornitore e importo **piu' vicina** al movimento, solo
tre casi ne avevano: VAIMO (6 candidate piu' vicine, 257 giorni di distanza), EPPI e ATENA (una
ciascuna, fatture mensili a importo fisso tutte gia' pagate, dove quale movimento vada su quale
mese e' indifferente). Gli altri sei sono pagamenti tardivi normali, a 60-90 giorni.

Quindi il difetto e' reale ma stretto: **si vede solo quando lo stesso fornitore ha piu'
scadenze dello stesso importo e una vecchia e' rimasta senza movimento**.

**Corretto il 21/12/2026**, con il via libera di Patrizio, dalla
`20261221_594_fattura_piu_vicina_al_movimento` (NZ + Zago, innesto sul testo vivo, impronta
identica fra i due: 491 funzioni, `55733c73501c1da18c6d3e929df757c1`). Regola nuova nella WHERE
del giro interno: **una scadenza non prende un movimento se esiste un'altra scadenza libera dello
stesso fornitore e dello stesso importo con la data fattura strettamente piu' vicina a quel
movimento**, e che quel movimento potrebbe davvero prenderlo (stesso pavimento dei 15 giorni,
stessa regola sull'anticipo, non esclusa a mano, senza note di credito in sospeso, e col numero
citato in causale se la causale ne cita uno). Tre dettagli che contano:

* **«strettamente» piu' vicina**, altrimenti due scadenze alla stessa distanza si bloccherebbero
  a vicenda e il movimento non lo prenderebbe nessuno; a parita' decide l'ordine di prima;
* **chi ha il proprio numero di fattura citato in causale salta il confronto**: quella resta la
  prova piu' forte e vince anche se un'altra e' piu' vicina di data (regole 366 e 444);
* la candidata concorrente deve passare **le stesse condizioni** che dipendono da lei, altrimenti
  si rischiava di far cedere il posto a chi quel movimento non puo' prenderlo, e di lasciare il
  movimento senza nessuno. **La 594 ne aveva dimenticate due**, quelle che dipendono dalla P.IVA
  (`supplier_confirmed_in_text` e `beneficiario_coerente` della regola 444): rilievo del revisore
  del database, chiuso subito dalla `20261221_595_candidata_piu_vicina_col_fornitore_confermato`.
  Lo scenario era due scadenze con lo stesso nome fornitore ma P.IVA diversa e un movimento che
  nomina il fornitore solo per P.IVA; misurato, oggi su NZ e Zago non esiste nessun nome di
  fornitore con piu' di una P.IVA fra le scadenze senza movimento, ma la condizione in piu' puo'
  solo far cedere il posto **meno** spesso, quindi non c'era motivo di lasciarla fuori. Impronta
  dopo la 595, uguale sui due tenant: 491 funzioni, `bc904f37627c2041a882494319d38516`.

**Misure.** Ripetendo il giro del motore sulle scadenze aperte di oggi, prima e dopo: NZ 2 coppie,
Zago 1, le stesse di prima, nessuna bloccata dalla regola nuova. Prova di esecuzione vera dentro
una transazione poi annullata (`BEGIN; SELECT rerun_bijective_reconciliation(); ROLLBACK;`): gira
in **3,9 secondi** su NZ e non lascia niente dietro (zero righe nuove nel log). Sul caso VAIMO,
con la regola nuova la 71c43 di marzo cede il posto (esiste una candidata piu' vicina) e la
71c217 del 09/12 lo prende (distanza zero).

**L'aggancio di VAIMO, spostato il 21/12/2026** su richiesta di Patrizio, con la
`NZ_ONLY_20261221_596_vaimo_aggancio_sulla_fattura_di_dicembre` (la correzione del motore da sola
non lo toccava: quel movimento e' gia' riconciliato e il motore non lo riguarda piu'). Il POS del
09/12 da 12,20 ora paga la **71c217 del 09/12** (pagata il 09/12, agganciata al movimento, riga
di log `applied`), mentre la **71c43 del 27/03 perde solo l'aggancio** e resta pagata dal go-live
il 17/06/2026, con il suo importo e il suo stato intatti: **un aggancio tolto da una scadenza
chiusa altrove non la riapre**. La riga di log del vecchio aggancio e' passata a `rejected` con il
motivo, e il movimento punta alla fattura giusta. La scadenza della 71c217 resta al 20/01/2027,
perche' viene dalla regola delle fatture pagate con carta (MP08) e non c'entra con questo caso.
Storia del movimento, leggibile nel log: `superseded (71c179)`, `rejected (71c43)`,
`applied (71c217)`. Questa volta le tre tabelle `_bkp_` sono nate chiuse (revoke a PUBLIC, anon e
authenticated piu' RLS nella stessa migration), come dice la regola scritta la settimana scorsa.

**Due cose imparate qui.**

1. **Un `CREATE FUNCTION` concede EXECUTE a PUBLIC**, e `anon` lo eredita. Il `REVOKE ... FROM
   anon` da solo non serve a niente: ci vuole `FROM PUBLIC, anon`. Su NZ anon non poteva
   eseguirla, su Zago subito dopo la 592 si': corretto con la 593. **Il controllo dopo una
   funzione nuova non e' «esiste», e' «chi la puo' chiamare»**, con
   `has_function_privilege('anon', p.oid, 'execute')`.
2. **L'impronta di parita' va letta ogni settimana anche quando il motore e' pulito.** Qui il
   motore non c'entrava niente: la differenza nasceva da un'altra area (i saldi di banca) e
   l'unico posto dove si vedeva era il confronto fra i due tenant. Una migration applicata e non
   committata non lascia nessuna altra traccia da cercare.

## Controllo settimanale del 14/12/2026: motore pulito, un aggancio a mano sbagliato

**Esito.** Sette giri del cron `reconcile-recurring-daily`, tutti riusciti, fra 46 e 52 secondi;
in tutta la settimana nessun giro fallito, su nessun cron. 54 agganci applicati (52 automatici e
2 a mano), 21 proposte sostituite da una migliore, 1 rifiutata. Controllo d'insieme sulle 54
fatture toccate: nessuna pagata piu' del dovuto, nessun residuo negativo, nessuna «pagato» con
residuo, nessuna aperta senza residuo. Parita' NZ/Zago identica: **486 funzioni, impronta
`709e48cf5895c83bdd8a1e0eb63c90fe`** su tutti e due. L'impronta e' cambiata dalla settimana
scorsa (`64c932c0...`) perche' le migration di dicembre hanno riscritto dei corpi; il numero di
funzioni no, e i due tenant restano uguali fra loro, che e' l'unica cosa che conta.

**Gli agganci automatici tengono tutti.** Nessuno su causale anonima. 47 nascono dalla distinta
(`auto (distinta)`), uno per movimento, importo al centesimo, salvo quattro «DISPOSIZIONE» con
0,50 di commissione; 4 hanno il fornitore o il numero della fattura scritto in causale (CNH,
DWS, ARCO con «Per la fattura num.0075877», F&B con «SALDO FATTURA 808», UnipolTech col numero
del mandato nel numero della fattura); 1 e' l'addebito diretto cumulativo di CNH. L'unica riga
`rejected` e' una proposta vecchia archiviata quando il percorso dell'addebito cumulativo ha
preso lo stesso movimento: coerente. Restano 6 proposte `to_confirm` ferme dal 30/11-04/12, dove
gli importi non coincidono: giusto che aspettino.

**Il caso da decidere: Humatics.** Il movimento del 01/12 da **2.674,03** e' l'effetto della
distinta del 30/11, e la riga di distinta lo dice da se': `HUMATICS SRL`, «FATTURE 26103269 - 1,
26102826 - 1, 26102792 - 1*», **2.673,63**, scadenza 01/12, `confirmed`, con
`matched_payable_ids` sulle tre scadenze (976,00 + 1.467,15 + 230,48). 2.673,63 piu' 0,40 di
commissione fa 2.674,03, al centesimo. Le tre fatture risultano gia' pagate dal percorso RiBa
(`provisional_paid_at` 30/11, `payment_date` 01/12), ma senza `bank_transaction_id`.

L'11/12 alle 09:17 un **aggancio a mano** (`abbinamento manuale via reconcile_movement`,
`performed_by` NULL, quindi da service role, non dall'interfaccia con un utente) ha attaccato a
quel movimento la fattura **26103688 da 1.231,88, scadenza 31/12**, che non e' in quell'effetto
e non e' in nessuna distinta (`payable_in_distinta_for_movement` = false, nessuna riga di
distinta, nessuna `payable_actions`). Conseguenze: una fattura non ancora scaduta risulta pagata
il 01/12, e il movimento conta come riconciliato con 1.442,15 scoperti. Non e' un doppio
pagamento al fornitore (paga la banca sulla distinta), e' il libro che attribuisce 1.231,88 al
mese sbagliato e che al 31/12 non trovera' nessuna rata aperta per l'effetto vero.

**Sistemato il 14/12/2026**, con il via libera di Patrizio, dalla
`NZ_ONLY_20261214_572_humatics_aggancio_sbagliato` (backup delle quattro scadenze, della riga di
log e del movimento prima di toccare niente, piu' quattro guardie che fermano tutto se lo stato
di partenza non e' quello descritto). La 26103688 e' tornata scadenza aperta al 31/12 con
residuo 1.231,88 e una nota datata in coda alle sue; la riga di log dell'aggancio a mano e'
passata a `rejected` con il motivo; le tre fatture della riga di distinta sono agganciate al
movimento come collegamento (`linked_only`), senza muovere un centesimo, perche' erano gia'
pagate dal percorso RiBa. Verifica dopo: il movimento ha 3 scadenze per **2.673,63**, cioe'
l'importo meno gli 0,40 di commissione, e la 26103688 e' `da_pagare`.

**E qui e' uscito un difetto mio, piu' grave dell'aggancio.** Le tre tabelle `_bkp_` della 572
sono nate con `SELECT` concesso ad **anon** e authenticated e **senza RLS**: con la chiave anon,
che sta nel bundle del frontend, quelle righe (scadenze, log e un movimento bancario) si
leggevano senza nemmeno un login. Causa: un `CREATE TABLE ... AS SELECT` in `public` eredita i
permessi di default del progetto e non accende la RLS; le `_bkp_` piu' vecchie risultano chiuse
perche' qualcuno le ha chiuse dopo, non perche' nascano chiuse. Chiuse subito dalla
`NZ_ONLY_20261214_573_bkp_humatics_fuori_dall_api` (revoke ad anon e authenticated, RLS accesa,
nessun rollback: tornare indietro vorrebbe dire riesporre dati di banca). **Regola per le
prossime: ogni tabella `_bkp_` porta `REVOKE` e `ENABLE ROW LEVEL SECURITY` nella stessa
migration che la crea**, e il controllo dopo non e' «esiste il backup» ma «chi lo puo' leggere»:

```sql
select c.relname, c.relrowsecurity,
       has_table_privilege('anon', c.oid, 'select')          as anon_select,
       has_table_privilege('authenticated', c.oid, 'select') as auth_select
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and c.relname like '\_bkp\_%'
 order by 1;
```

Senza il filtro su `relrowsecurity`: una tabella con la RLS accesa ma i GRANT ancora aperti non
si vedrebbe (rilievo del revisore di sicurezza, 14/12). **La finestra di esposizione e' durata
cinque minuti e nessuno l'ha sfruttata**: nei log dell'API di NZ, nella finestra fra le due
migration, 520 richieste a `/rest/v1/` e **zero** verso una tabella `_bkp_`
(`source = 'edge_logs'`, chiave `request.path`; la chiave giusta e' quella, non
`request_path`, che risponde zero a tutto).

**Cosa hanno trovato i revisori, e cosa ho cambiato.** Il revisore del database ha visto due
cose vere nel **rollback** della 572, che non era ancora mai girato: rimetteva i valori dai
backup senza controllare che quelle righe fossero ancora come la 572 le aveva lasciate (una nota
o un pagamento arrivati dopo sarebbero spariti in silenzio), e non ripristinava
`closed_manually` e `manual_close_reason`, che il trigger `trg_payable_zz_clear_stale_manual_close`
spegne quando una scadenza torna senza pagato e senza movimento. Ora il rollback ha sei guardie
(backup pieni, la 26103688 ancora aperta, le tre ancora agganciate, la riga di log ancora
`rejected`) e ripristina anche quei due campi; nel backup erano comunque `false` e NULL per tutte
e quattro. Il revisore di sicurezza ha chiesto di guardare i log dell'API nella finestra fra la
572 e la 573: **cinque minuti, 520 richieste a `/rest/v1/`, zero verso una `_bkp_`**. Controllo
esteso a tutte le tabelle di backup di NZ **e di Zago**: nessuna con la RLS spenta e i permessi
aperti. Sulla 26103688 non c'erano proposte in sospeso da riaprire: l'unica riga di log sua e'
quella dell'aggancio a mano, ora `rejected`.

**La lezione.** Questa settimana il motore non ha sbagliato niente: l'unico aggancio storto
arriva da un percorso **a mano** che non passa per il criterio documentale. Quando un effetto
viene da una distinta, la riga di distinta dice gia' **quali** fatture contiene: un aggancio a
mano su quel movimento va confrontato con `riba_distinta_lines.matched_payable_ids` prima di
scriverlo, non con l'elenco delle scadenze aperte di quel fornitore. E nel controllo settimanale
gli agganci `manual` vanno letti uno per uno come gli anonimi: hanno `performed_by` NULL quando
passano dal service role, quindi non c'e' nemmeno una persona a cui chiedere perche'.

## Controllo settimanale del 07/12/2026: pulito, e una trappola da non ripetere

**Esito.** Otto giri del cron `reconcile-recurring-daily`, tutti riusciti, fra 48 e 53 secondi.
202 agganci applicati, 7 proposte `to_confirm` lasciate in sospeso, 1 rifiutato, 2 manuali.
Controllo d'insieme sulle 202 fatture toccate: nessuna pagata piu' del dovuto, nessun residuo
negativo, nessuna «pagato» con residuo, nessuna aperta senza residuo. Parita' NZ/Zago identica:
**486 funzioni, impronta `64c932c07440c743440271e226992efb`** su tutti e due.

**Nessun aggancio su causale anonima**, questa settimana: 109 vengono dal recupero storico della
`NZ_ONLY_20261204_564`, 3 da un estratto carta, 1 da una fattura citata in causale, 2 sono
manuali. Gli altri hanno il nome o il numero nella causale.

**La trappola, e vale per i prossimi controlli.** Guardando i 15 addebiti «EFFETTI RITIRATI»
toccati dalla 564 si vede che in 8 casi le rate agganciate coprono molto meno dell'importo: un
addebito da 26.123,00 con una sola rata da 274,16, uno da 51.162,64 con 16.110,83. Sembra un
motore che chiude movimenti a vuoto. **Non lo e'**: quei 29 addebiti erano stati segnati
`is_reconciled` il **04/09/2026**, ricostruiti dai PDF delle distinte, senza agganciare le
scadenze, che restavano «chiuse a mano». La 564 ha agganciato solo le rate la cui composizione
tornava entro due centesimi ed era unica; le altre restano fuori, con il motivo scritto in
`_bkp_riba_aggancio_proposte_20261204`. Lo scarto esisteva gia' da settembre e non e' stato
creato dagli agganci della settimana.

**L'errore di metodo che ho fatto io, da non rifare.** Alla prima passata avevo classificato gli
agganci con una `CASE` sulla causale e avevo concluso «124 con nome o numero, zero anonimi».
Controllando davvero se il nome del fornitore comparisse nel testo, di quei 124 ne restavano
**13**: gli altri 111 erano «EFFETTI RITIRATI», cioe' documentali, ma la mia etichetta li aveva
messi nel posto giusto per il motivo sbagliato. **La classificazione va fatta sulla nota del
log** (`reconciliation_log.notes`, che dice da dove nasce l'aggancio), non su una regexp della
causale inventata al momento: e' lo stesso errore del 09/11 con la finestra -10/+3, in un'altra
forma. Quando il giudizio dipende da un criterio, si usa il criterio del motore, non uno che gli
somiglia.

## «EFFETTI RITIRATI»: i candidati sono gli effetti della distinta (01/12/2026)

Migration `20261201_507` (NZ + Zago, impronta del corpo identica al byte fra repo e
vivo: `d68670263a1dba66b7b17ede6d6fa385`). **Applicata come 505**: i testi dentro la
funzione e le note scritte sulle rate dicono «migration 505», perche' nel frattempo il
505 e' stato preso su main da `settimane_bloccate_riposi` e nel repo questa e' la 507.
I corpi non si toccano, per non perdere l'allineamento al byte.

**Il caso.** La banca ha addebitato i 30 effetti della distinta 139611727 con scadenza
30/11 in **tre movimenti**, e ognuno dice quanti effetti contiene:

```
EFFETTI RITIRATI - NUM.EFFETTI: 10 RIF.OP. 2611270023997     3.050,91
EFFETTI RITIRATI - NUM.EFFETTI: 10 RIF.OP. 2611270023998    84.612,17
EFFETTI RITIRATI - NUM.EFFETTI: 10 RIF.OP. 2611270023999    49.330,83
```

136.981,91 di effetti + 12,00 di commissioni (0,40 x 30) = 136.993,91 addebitati, al
centesimo.

**Il difetto.** `try_match_riba_effetti_bank_transaction` (438, tetto della 439) leggeva
già «NUM.EFFETTI» e toglieva le commissioni, ma cercava le combinazioni fra **tutte le
rate dell'azienda scadute nei cinque giorni prima**: 70 candidati, sopra il tetto di 25,
quindi `troppi_candidati` su tutti e tre e niente agganciato.

**L'errore di prospettiva, che è la cosa da ricordare.** «NUM.EFFETTI: 10» non conta
rate, conta **effetti**, e gli effetti sono le righe della distinta, con il loro importo.
Cercare fra le rate è cercare nel posto sbagliato: sono più numerose e un effetto
cumulativo ne contiene parecchie, quindi «10 effetti» non sono mai «10 rate». Quando un
documento dice un numero, prima di cercare va capito **che cosa conta**.

**La correzione.** `try_match_riba_effetti_da_distinta`, provata prima della vecchia: 30
candidati invece di 70, e una scorciatoia che evita del tutto la ricerca quando gli
effetti ancora liberi sono esattamente N e sommano il totale atteso. Se non conclude, si
prosegue come prima.

**Esito.** L'addebito da 3.050,91 si è chiuso da sé: 10 effetti, 10 rate (AXET, sette BRT
e DHL), somma 3.046,91 più 4,00. Le stesse dieci che una ricerca indipendente in Python
aveva trovato partizionando i 30 effetti in tre blocchi: due strade diverse, stesso
risultato.

**Cosa resta fuori.** Un blocco preso **da solo** può avere più di una combinazione
valida: i due addebiti grossi danno «due soluzioni» e la funzione non tocca niente,
giustamente, perché l'unicità della partizione si vede solo risolvendo i tre insieme.
Si chiuderanno dalla scorciatoia, appena i cinque effetti cumulativi saranno composti.

**I rilievi dei revisori, recepiti con la 508** (NZ + Zago, impronta
`610c20f10137d6cc4a64966d4bcc0e83`), e tutti e cinque validi:

1. **le rate devono essere in regola** (sicurezza): prendevo le rate da
   `matched_payable_ids` senza nessun filtro, mentre il motore vecchio scartava
   segnaposto, stati fuori dal giro e rate con una nota di credito ancora da
   applicare. Il quadrare della somma non dice niente sullo stato: una rata
   annullata passava. Controllato sui dati che le dieci già chiuse erano tutte in
   regola, poi aggiunto il filtro (stati ammessi: da_pagare, in_scadenza, scaduto,
   pagato, parziale, nota_credito);
2. **la data di pagamento non si sovrascrive** (database): le rate su cui lavora
   la funzione sono spesso già chiuse dalla conferma della distinta, che scrive
   `payment_date`; l'UPDATE la buttava via. Contro la regola «si riempiono solo i
   campi vuoti»;
3. **tetto alle combinazioni** (database): i due tagli valgono solo con importi
   diversi fra loro. Con molti effetti dello stesso importo (canoni fissi) ogni
   sottoinsieme li passa, e Postgres tiene in memoria un livello intero della
   ricorsione: con 40 candidati e N=12 oltre 10^8 stati. Siccome la
   riconciliazione notturna gira su tutti i movimenti, un caso del genere
   fermerebbe anche gli altri. Ora le combinazioni si contano prima e sopra due
   milioni si rinuncia. Un `statement_timeout` dentro la funzione non servirebbe:
   non riavvia il timer dello statement in corso;
4. **i candidati escludono gli effetti già legati a un movimento** (database): la
   scorciatoia li escludeva, la ricerca no. Questo ha avuto un effetto che non mi
   aspettavo e che vale più della correzione stessa: **i due addebiti grossi non
   sono più ambigui**. Ora la prova a vuoto risponde «2 effetti su 10 da comporre»
   per gli 84.612,17 (S.B.A. e MIAN) e «3 su 10» per i 49.330,83 (TANESINI,
   GRUPPO F.B., SHINE), cioè esattamente la partizione che la ricerca in Python
   aveva trovato: il motore adesso la trova da sé;
5. **blocco di riga** sul movimento (`FOR UPDATE`), perché cron e persona non
   scrivano due volte.

**Il tetto sbagliato, e la lezione (510).** Il tetto di 2.000.000 combinazioni che
avevo messo con la 508 **spegneva proprio il caso per cui il motore è nato**: nella
distinta del 27/11 gli effetti del 30/11 sono 30 e un addebito ne chiede 10, cioè
C(30,10) = 30.045.015, quindi la funzione avrebbe risposto «troppe combinazioni» e
sarebbe tornata alla strada vecchia. Sembrava funzionare solo perché la prova l'avevo
fatta **dopo** aver chiuso il primo blocco, con 20 effetti liberi: C(20,10) = 184.756,
sotto la soglia. Trovato dal revisore del database, verificato sui dati.

Il punto è che **il tetto misurava la cosa sbagliata**. Il rischio di esplosione non
viene dal numero di effetti, viene dagli effetti dello **stesso importo**: solo lì ogni
sottoinsieme passa i due tagli. Con importi tutti diversi i tagli chiudono presto i rami,
e contare le combinazioni non dice niente. Misura su quella distinta: 30 effetti, **30
importi distinti**, nessuna ripetizione. La 510 applica il tetto solo quando gli importi
distinti sono meno dell'80% degli effetti liberi, con motivo `troppi_effetti_uguali`, e
distingue il caso «meno effetti liberi di quelli richiesti» (`effetti_liberi_insufficienti`:
di combinazioni non ce n'è nessuna, non troppe). Impronta dopo la 510, uguale sui due
tenant: `ab05bdb9f6fd8c12ff8c50b7908dc475`.

Due lezioni, non una: **una protezione va misurata sul caso che deve proteggere, non su
un numero che le somiglia**; e **una prova fatta sullo stato di dopo non prova niente sullo
stato di prima** (il primo blocco era già chiuso, e questo nascondeva il difetto).

**Il numero.** Applicata su NZ e Zago come 505, poi rinumerata 507 nel repo perché
nel frattempo il 505 è stato preso su main da `settimane_bloccate_riposi`. I testi
dentro il corpo e le note scritte sulle rate dicono «505»: non si toccano, per non
perdere l'allineamento al byte. Lezione: **il numero va riletto da `origin/main`
subito prima del commit**, non quando si comincia a scrivere.

**Tre errori trovati scrivendola**, tutti dalla prova a vuoto prima di toccare un dato:
`min()` non esiste sugli uuid; in una CTE ricorsiva il primo ramo deve avere lo stesso
tipo del secondo (`numeric(14,2)` contro `numeric`); e il confronto fra rate e totale
atteso va fatto sul **lordo**, perché le rate già confermate dalla distinta hanno
residuo zero e col residuo il conto dava 0 contro 3.046,91.

# Il gate di identità del motore: com'è caduto e com'è stato rimesso in piedi

> ## 30/11/2026 — Distinta Ri.Ba.: il fornitore per codice fiscale, gli effetti cumulativi, i tre addebiti
>
> Sessione nata dal caricamento di Sabrina (distinta MPS 139611727, 32 effetti per
> 140.159,64): 7 effetti su 32 senza rate, e 7 domande a chi lavora. Su 7: **uno era un
> difetto puro** (ARCO SPEDIZIONI, che in distinta porta il codice fiscale invece della
> partita IVA, mentre la fattura era aperta e identica) e **sei erano domande legittime ma
> mal poste** (il sistema sapeva di chi erano gli effetti e quali rate c'erano, e non lo
> diceva). Migration 489, 490, 490b, 492 su NZ e Zago; la 491 (una distinta pagata con piu'
> addebiti «EFFETTI RITIRATI») scritta e in attesa di conferma.
>
> **Le lezioni che valgono anche fuori da qui.**
> * **La guida descriveva un comportamento che il codice non aveva.** La guida di Scadenzario
>   diceva gia' «riconosce il fornitore per partita IVA o, se in distinta c'e' un codice
>   fiscale che non combacia, per nome»: il ripiego sul nome non era mai stato scritto. Una
>   guida piu' generosa del codice e' un difetto come il contrario.
> * **Allargare un criterio di aggancio va fatto in un ramo solo.** Il nome del creditore,
>   messo nel ripiego, e' sicuro perche' li' ci sono quattro controlli (importo al centesimo,
>   scadenza entro 5 giorni, numero della causale nella rata, una sola candidata). Nel ramo
>   principale avrebbe pescato fatture di altri. E anche nel ripiego vale **solo dove la
>   partita non porta a nessun fornitore** (492, rilievo del revisore-codice): dove la partita
>   e' buona comanda lei.
> * **Un cast dentro una funzione chiamata in ciclo puo' fermare tutto il caricamento.**
>   `invoice_number::int` su un numero di dieci cifre fa «integer out of range» e abortisce
>   l'intera distinta, non la riga. Un `CASE` garantisce l'ordine delle verifiche, un `AND`
>   no.
> * **Una ricerca combinatoria vuole un taglio sul limite inferiore, non solo su quello
>   superiore.** Nella 491 il taglio «la somma parziale non superi il bersaglio» non serve a
>   niente quando il bersaglio e' la somma di tutti: servono il caso «prendi tutto» trattato a
>   parte e il vincolo «devono restare abbastanza elementi». E se si contano gli elementi
>   successivi come «totale meno la chiave», le chiavi vanno rinumerate dopo ogni DELETE,
>   altrimenti il taglio scarta combinazioni valide.
> * **La chiusura provvisoria delle Ri.Ba. gira alle 05:45 UTC, prima che la gente arrivi.**
>   Chi carica una distinta alle 08:41 trova le rate gia' chiuse in via provvisoria: il motore
>   della distinta le considera (`OR is_provisional_paid`), ma chi legge i numeri deve saperlo.
>
> Il racconto completo, con tutte le misure e il caso S.B.A. (17.418,80 che risultavano
> pagati senza esserlo), sta in `PAYMENT_PLAN_NOTES.md`, in testa.


Sessione del 04/09/2026, primo giro completo del cron dopo 28 giorni di fermo.

## Cosa è successo

Il giro ha applicato 8 agganci automatici. Controllati uno per uno leggendo la
causale bancaria per intero: **4 giusti, 4 sbagliati**. I quattro sbagliati sono
stati annullati con `undo_reconcile_movement`, 681,90 € di debito ripristinato.

| fornitore agganciato | fattura | cosa dice davvero la causale |
|---|---|---|
| ANTICO CODICE ONLUS | SF_01, 244,00 | «A FAVORE **LIGNANO BANDA LARGA**» |
| RICA GEST | 2540019647, 12,90 | «A FAVORE **AMERICAN EXPRESS**», movimento 12,99 |
| GRUPPO SERVIZI ASSOCIATI | V070012603479, 315,00 | beneficiario «N.D.», pagato 5 mesi prima della scadenza |
| SPM INVESTIGAZIONI | 31, 110,00 | beneficiario «N.D.», scadenza a 11 giorni |

## La diagnosi, e una diagnosi sbagliata da cui imparare

La prima ipotesi era che il colpevole fossero le chiavi corte del numero fattura
(`SF_01` → `{"01","1"}`). **Era sbagliata**, ed è stata smentita misurando: in
tutti e quattro i casi nessuna chiave del numero era presente nella causale. La
lezione vale più del fix: le tre vie che danno identità vanno misurate una per
una sui casi reali, non dedotte leggendo il codice.

Misurate, hanno detto che a cedere era `supplier_confirmed_in_text`, per due
difetti indipendenti.

**Cercava sottostringhe, non parole.** `position(w in p_text)` trova la parola
anche dentro un'altra: «RICA GEST» risultava confermata da «AMERICAN EXPRESS»,
perché «rica» sta dentro «ameRICAn».

**Non escludeva il lessico bancario.** Ogni causale contiene «CODICE MANDATO»,
«IMPORTO BONIFICI», «A FAVORE». Un fornitore che si chiama «ANTICO CODICE ONLUS»
risultava confermato da qualunque addebito SEPA, perché «codice» è una sua parola.

Il terzo e il quarto caso non passavano di lì: venivano da
`try_match_amount_bank_transaction`, il match sui flussi CBI anonimi, che
accettava scadenze fino a 180 giorni avanti senza alcun limite indietro.

## I rimedi

1. `supplier_confirmed_in_text`: confronto per **parola intera** e stoplist
   allargata al lessico delle causali bancarie (migration 174).
2. `try_match_amount_bank_transaction`: il movimento non può precedere la
   scadenza di più di 30 giorni (migration 175).

## I test, rigirati in transazione annullata

**I quattro casi sbagliati.** Tre non vengono più applicati. Il quarto (SPM) si
riaggancia, ed è corretto: causale anonima ma importo netto esatto, candidato
unico e scadenza a undici giorni. È il caso d'uso della funzione, non un errore;
l'etichetta «sbagliato» era una prudenza eccessiva del controllo manuale.

**60 agganci storici** sganciati e ricalcolati:

| esito | numero |
|---|---|
| riagganciati alla stessa fattura | 34 |
| riagganciati a una fattura **diversa** | **0** |
| non riapplicati (ora proposta, non decisione) | 26 |

Lo zero è il numero che conta: nessun aggancio finisce sulla fattura sbagliata.

**Confronto delle due logiche su tutti i 241 agganci storici**: 179 confermati da
entrambe, **1 solo perso**, 0 guadagnati. L'unico perso (UNICOOP FIRENZE) aveva
un'identità spuria anch'esso, la sua causale è «a favore di n.d.» e non nomina
nessuno.

## Il cron

Riattivato solo dopo questi fix, con il `SET statement_timeout` nel comando del
job e non dentro la funzione (migration 185: il `SET LOCAL` interno non funziona,
Postgres arma il timer a inizio statement). Il giro completo dura circa 7 minuti
su NZ.

Resta da fare, quando servirà: i 105 ms per movimento crescono con l'arretrato.
La cura è pre-calcolare le chiavi del numero fattura in una colonna indicizzata,
invece di valutare `invoice_cited_in_text` su ogni candidato.

---

## Due lezioni dal primo giro notturno pulito (05/09/2026)

Il cron ha girato alle 07:45 in 336,9 secondi, il primo giro andato a buon fine
con il comando corretto: quello del 4 settembre era ancora morto a 120 secondi
netti, perché il `SET statement_timeout` nel comando del job l'ho applicato solo
nel pomeriggio di quel giorno. Diciannove agganci applicati, sette proposte
fuzzy lasciate da confermare.

**Lezione 1: sui movimenti anonimi l'importo esatto non basta.** Due agganci
sono stati annullati, entrambi su causale «VOSTRA DISPOSIZIONE A FAVORE DI N.D.»,
quelle che portano in causale `IMPORTO BONIFICI` e `IMPORTO COMMISSIONI` ma non
il beneficiario. L'importo netto coincideva al centesimo, ma il fornitore aveva
più fatture identiche in giro: GRUPPO SERVIZI ha nove fatture da 315,00 €, SPM
Investigazioni ne ha otto da 110,00 €. Con le gemelle, l'attribuzione a una
piuttosto che a un'altra è arbitraria, e un aggancio arbitrario è peggio di
nessun aggancio. La regola da applicare su questi movimenti: importo netto
esatto **e** candidato unico fra le scadenze aperte dello stesso fornitore.

Il contrasto con un aggancio buono è istruttivo. Lo stesso giro ha chiuso un
bonifico F&B Florence da 460,00 € su **due** fatture da 230,00 (147P e 235P): lì
la causale diceva «SALDO FATTURA 147-235», cioè i numeri erano scritti nero su
bianco. Con quella prova il cumulativo si aggancia senza esitazione.

**Lezione 2: `undo_reconcile_movement` non annulla, riapre.** La funzione non
ripristina lo stato precedente della scadenza: la rimette aperta. Sulla SPM
fattura 31, che era stata chiusa a mano da Lilian il 06/08, l'undo l'ha riportata
a `scaduto` cancellando una chiusura legittima che non c'entrava niente con
l'aggancio del motore. Ho dovuto ripristinare a mano stato, `payment_date` e
`closed_manually`, con una `payable_action` di traccia.

**Prima di ogni undo, guardare `payable_actions`**: se la scadenza risulta già
chiusa per altra via (chiusura manuale, allineamento al file di Sabrina,
pagamento go-live), dopo l'undo va rimessa com'era. L'altra annullata, GRUPPO
SERVIZI V070012600909, era invece legittimamente aperta, riaperta il 09/07 «per
allineamento al file Sabrina, chiusa senza prova bancaria»: lì l'undo ha fatto
esattamente la cosa giusta.

---

## Il giro del 06/09: quando annullare a mano non serve a niente

Il cron ha girato in 125,5 secondi, meno della metà di ieri, perché i movimenti
aperti da esaminare sono molti meno. Ha applicato due agganci, ed erano
**esattamente i due che avevo annullato il giorno prima**.

Questa è la lezione più utile della settimana: se un aggancio non convince,
annullarlo a mano non risolve niente, perché la notte dopo il motore lo rifà
identico. O si accetta il criterio, o si cambia il motore.

**Su GRUPPO SERVIZI avevo torto io.** Il motore applica una regola esplicita:
importo netto esatto e candidato unico *nella finestra temporale*. Il fornitore
ha nove fatture da 315,00 €, ma per un movimento del 06/03 solo una cade nella
finestra (-30 / +180 giorni dalla scadenza). Il candidato era davvero unico. I
soldi sono giusti, il fornitore è giusto: cambia solo quale delle fatture
ricorrenti risulti saldata, e nel dubbio non è un motivo per annullare.

**Su SPM avevo ragione, ma il difetto era nel motore.** La fattura 31 era chiusa
a mano da Lilian il 06/08, e il motore le ha attaccato un movimento del 09/03,
cinque mesi prima. Il ramo che accetta le scadenze già chiuse a mano esiste per
una buona ragione (agganciare il movimento senza sovrascrivere una chiusura fatta
da una persona), ma filtrava solo sulla finestra della *scadenza*, non sulla data
in cui la persona ha detto che il pagamento era avvenuto.

Il fix è una condizione sola, nella migration `20260906_192`: se la scadenza è
chiusa a mano e ha una `payment_date`, il movimento deve cadere entro 30 giorni
da quella data. Misurato prima di applicare: su NZ un solo aggancio storico
ricade nel nuovo vincolo, ed è proprio quello di SPM.

**Come si toglie un aggancio da una scadenza chiusa a mano**: non con
`undo_reconcile_movement`, che la riaprirebbe cancellando la chiusura. Si azzera
`bank_transaction_id`, si porta il log a `rejected` e si riapre il movimento,
lasciando `status`, `payment_date` e `closed_manually` intatti.

**Aggiornamento 02/10/2026 (R27 in `RICONCILIAZIONE_REGOLE.md`).** Questo vale quando l'aggancio è
una deduzione del motore, come qui. Se invece è un documento della banca (estratto, distinta) a dire
che quella scadenza è stata pagata in un altro giorno o con un altro importo, il documento comanda e
sovrascrive la chiusura a mano, salvando prima lo stato precedente e scrivendolo in nota.

---

## Il giro dell'08/09: candidato non unico, ma disambiguato dalla distinta

Terzo giro consecutivo pulito. Il cron ha girato alle 07:45 in 123,9 secondi
(125,7 il 7/9, 125,5 il 6/9: tempi ormai stabili), ha applicato 13 agganci e ha
lasciato 4 proposte da confermare.

Undici agganci si leggono da soli, perché la causale nomina il beneficiario o il
numero di fattura: ALFATECNO 119, LA SCOPA MAGICA 506, GRUPPO SERVIZI
V070012603479 e V070012604065, ANTICO CODICE SF_01, Amazon (due), gigliola
franco 66, SPM 125, GWA 723, GHEZZI MARCO CF-92 (pagamento parziale di 2.866 su
4.866, stato `parziale` corretto). Due erano su causale anonima MPS e li ho
verificati uno per uno: REMAS 4513/00 aveva una sola gemella e quella era fuori
finestra, quindi candidato unico.

**Il caso EPPI merita di essere scritto.** Movimento del 07/09 da 3.051,75 €
(netto 3.050,00 + 1,75 di commissione), causale anonima. Il fornitore ha due
fatture aperte da 3.050,00 € entrambe dentro la finestra: la 32 scaduta il 03/08
e la 36 scaduta il 03/09. Applicando alla lettera il criterio che avevo scritto
io stesso il giorno prima (importo esatto **e** candidato unico, altrimenti
annullare) l'aggancio andava tolto.

Sarebbe stato un errore. Il motore non ha tirato a indovinare: ha spezzato la
parità con una prova concreta. La 32 risulta disposta su quella banca in quelle
date, la 36 no. La verifica è riproducibile:

```sql
select p.invoice_number, p.due_date,
       public.payable_in_distinta_for_movement(p.id, bt.bank_account_id, bt.transaction_date)
  from payables p
 cross join (select bank_account_id, transaction_date
               from bank_transactions where id = '<id movimento>') bt
 where p.supplier_name ilike '%EPPI%';
-- 32 -> true, 36 -> false
```

Torna anche il ritmo dei pagamenti: la 20 scadeva il 30/06 ed è stata pagata il
10/07, la 24 scadeva il 09/07 pagata il 07/08, la 32 scadeva il 03/08 pagata il
07/09. Un mese dopo la scadenza, sempre. La 36, scaduta il 03/09, si pagherà a
ottobre.

**Il criterio va corretto così**: su causale anonima pretendere importo netto
esatto e candidato unico, *oppure* candidato unico fra quelli disposti in
distinta su quella banca in quelle date. Il secondo ramo è la funzione
`payable_in_distinta_for_movement`, e nel log si riconosce dalla nota
«auto (distinta): scadenza disposta su questa banca in queste date». Quando c'è
quella nota, l'aggancio ha una prova documentale dietro e non si tocca.

Le 4 proposte lasciate aperte sono corrette come proposte: BRT accostata a un
bonifico che in causale dice SAMA SRL, TANESINI accostata a un pagamento POS in
un hotel di Bentivoglio. Il motore non le ha applicate, e ha fatto bene.

---

## Il controllo del 14/09: un fix che era sparito, e la terza volta che succede

Settimana pulita sul cron: otto giri consecutivi riusciti, dal 7 al 14 settembre,
fra 115 e 134 secondi l'uno. Nessun errore, tempi ormai stabili.

Venticinque agganci applicati dal motore in tutta la settimana. Cinque hanno la
causale parlante e si leggono da soli: Hotel Gross (POS con l'esercente in
chiaro), gli addebiti diretti di CONSORZIO SHOPINN, DWS GRUNDBESITZ e SAN MAURO
(«ADDEBITO SDD … A FAVORE …»), e la caparra Westi, che nomina il beneficiario e
risulta anche disposta in distinta. Gli altri venti sono su causale anonima MPS
e li ho verificati uno per uno: **sedici avevano candidato unico** nella
finestra, quindi il criterio regge senza discussione.

I quattro con gemelle vanno guardati:

| fornitore | fattura | gemelle | esito |
|---|---|---|---|
| LA SCOPA MAGICA | FPR 156/26 | 2 | scelta la scadenza più vicina (6 giorni), regge |
| Colette | 292/2026 | 1 | sono due rate della STESSA fattura, cambia solo quale risulti saldata |
| Giulio Zanazzi | FPR 1/26 | 1 | discutibile: il movimento del 20/04 sta a un giorno dalla 5/26 e a tre mesi dalla 1/26 |
| Spm Investigazioni | 31 | 2 | **sbagliato**, vedi sotto |

Su Zanazzi il motore ha preso la fattura più lontana invece della più vicina.
Non l'ho annullato: entrambe sono chiuse dal go-live con la stessa data fittizia
del 17/06, i soldi e il fornitore sono giusti, e cambia solo quale delle due
risulti saldata. Ma la scelta per vicinanza sarebbe stata migliore, e se il caso
si ripete vale la pena guardare come il motore rompe la parità sulle date.

### SPM 31: il fix della 192 non c'era più

La fattura 31 di Spm Investigazioni è chiusa a mano, con `payment_date` al
06/08/2026. Il 10/09 il motore le ha riattaccato il movimento del **09/03**:
centocinquanta giorni prima.

È **esattamente** il caso per cui il 06/09 era nata la migration 192, che
aggiungeva una condizione sola: se la scadenza è chiusa a mano e ha una
`payment_date`, il movimento deve cadere entro 30 giorni da quella data.

Quella condizione non era più nella funzione. In `try_match_bank_transaction` la
parola `closed_manually` non compariva affatto: una `CREATE OR REPLACE`
successiva aveva riscritto il corpo sostituendo il concetto con un più povero
`(status = 'pagato') AS is_closed_manual`, che guarda lo stato e ignora sia il
flag sia la data. Il nome della variabile diceva ancora «manual», ma non lo
guardava più nessuno.

Lo storico del log è impietoso: **lo stesso aggancio è stato annullato cinque
volte** — 25/07, 04/09, 05/09, 06/09 e ora 14/09. Le prime quattro a mano, senza
che il motore cambiasse; la quinta insieme al fix.

### La lezione, che è la terza volta

È il terzo caso in cui una `CREATE OR REPLACE` su questa funzione cancella il
ramo di qualcun altro. I precedenti: la 209 che aveva mangiato il ramo `v_altro`
della 207, fuso poi nella 210.

Rileggere `pg_get_functiondef` prima di sostituire non è bastato, perché chi
riscrive lo fa in buona fede partendo dal proprio testo. Per questo la **218 non
riscrive la funzione**: legge la definizione viva dal catalogo, verifica che
l'ancora ci sia una volta sola, ci innesta la condizione con `regexp_replace` e
riapplica quel testo. Quello che c'è dentro non lo tocca, qualunque cosa sia.
È idempotente, e se il corpo è cambiato al punto che l'ancora non è più unica
si ferma con un errore invece di indovinare.

**Regola per le prossime volte**: su `try_match_bank_transaction` non si fa più
`CREATE OR REPLACE` con il testo intero. Si patcha la definizione viva, oppure,
quando il vincolo si può esprimere come invariante sui dati, lo si mette in un
trigger sulla tabella — dove nessuna riscrittura di funzione lo può togliere.

### Verifica dopo il fix

Test in transazione annullata: sganciata SPM 31 e rilanciato il motore su quel
movimento, la risposta è `matched: false`. Non ripiega su un'altra gemella, e va
bene così: nessun aggancio è meglio di uno arbitrario.

Controllati anche tutti gli altri rami dopo la patch — movimenti della banca,
note di credito, distinta, netto CBI, pari punteggio: ci sono tutti.

Su NZ una sola scadenza chiusa a mano aveva un movimento oltre i 30 giorni, ed
era questa. Le altre 49 chiuse a mano con movimento agganciato stanno dentro il
vincolo.

### Una cosa imparata di passaggio

`payables.cash_movement_id` è una **colonna generata** da `bank_transaction_id`:
non si aggiorna a mano e si azzera da sé quando si toglie l'aggancio bancario.
Spiega anche perché, contando le scadenze riconciliate, «con cassa» e «con
banca» danno sempre lo stesso numero.

---

## Il controllo del 21/09: il fix ha tenuto, e un'idea sbagliata scartata in tempo

Ottavo giro consecutivo pulito: otto esecuzioni dal 14 al 21 settembre, tutte
riuscite, fra 116 e 130 secondi.

**Il vincolo rimesso dalla 218 regge.** L'aggancio di Spm Investigazioni 31, che
era tornato cinque volte, in sette notti non si è più ripresentato: zero
riagganci, la scadenza è ancora sganciata e stato, data di pagamento e chiusura
manuale sono intatti. Era il vero test della patch, ed è passato.

Settimana tranquilla anche per volume: quattro agganci applicati e una proposta
da confermare. Tre agganci hanno il beneficiario o il numero di fattura scritto
in causale — UnipolTech (SDD con il numero 913280757 in chiaro), Lignano Banda
Larga («A FAVORE LIGNANO BANDA LARGA»), FUTURA IMMOBILIARE («a favore di: FUTURA
IMMOBILIARE S.R.L SALDO FATTURA 45»). Il quarto vale una riga.

### Il Comune pagato via pagoPA

Bonifico di 80,00 € del 16/09, causale «Bonifico da Voi disposto a favore di:
Servizio elettronico di pagamento per i cittadini 1789565». Il beneficiario non
è il fornitore: è pagoPA, cioè l'intermediario. Di per sé non conferma niente.

Il motore l'ha attaccato ai diritti di segreteria del COMUNE DI SANT'ORESTE
usando il ramo della distinta, e ha fatto bene: nella finestra ci sono **undici**
scadenze da 80,00 €, quasi tutte di ALTOMUGELLO, ma **una sola risulta disposta
su quella banca in quelle date**, ed è quella del Comune. Il secondo ramo del
criterio serve esattamente a questo, e qui ha rotto una parità a undici.

### L'idea sbagliata: mettere gli F24 fra i movimenti da ignorare

La proposta lasciata da confermare è FAMILY CENTER 825/2026 su un movimento con
causale «Imposte e Tasse: Delega Unificata», cioè un F24. Un F24 non paga una
fattura fornitore: la tentazione era aggiungere quelle causali a
`fn_bank_own_movement`, insieme a rate di mutuo e canoni, e togliere il rumore
alla radice.

Misurato prima di farlo, e per fortuna. In 90 giorni i movimenti F24 hanno
generato **sette** righe di log su 915 totali. Sei sono proposte `auto_fuzzy`
mai applicate: il gate dell'identità le ferma già da solo. La settima è
`applied`, ma è un aggancio **manuale** del 03/09 ed è semanticamente giusto:
**Tari Valdichiana, fattura 9841 da 700,00 €, pagata con F24 il 07/08**. La TARI
si paga proprio così.

Quindi mettere gli F24 fra i movimenti della banca avrebbe tolto sei proposte
innocue e in cambio avrebbe reso impossibile agganciare la TARI, l'IMU e ogni
altro tributo che nel gestionale esiste come fattura di un fornitore vero —
anche a mano. Il rumore resta, ed è il prezzo giusto.

**La regola che se ne ricava**: prima di allargare la lista dei movimenti da
ignorare, contare quante proposte genera davvero quella causale e guardare se
fra quelle c'è un aggancio legittimo. Una lista di esclusione è facile da
allungare e difficile da accorciare, perché quando toglie un caso buono non lo
segnala: semplicemente quel movimento non si aggancia più, e nessuno se ne
accorge.

---

## Il controllo del 28/09: «abbinamento per data» che sceglieva la data peggiore

Cron pulito per la terza settimana di fila: otto giri dal 21 al 28 settembre,
tutti riusciti, fra 124 e 131 secondi. Diciannove agganci applicati e quattro
proposte.

Il vincolo della 218 continua a reggere: SPM 31 è sganciata da quattordici
notti, zero riagganci, e su tutto NZ **nessuna** scadenza chiusa a mano ha più
un movimento oltre i trenta giorni dalla data di pagamento dichiarata.

Dei diciannove agganci, tredici portano il beneficiario in chiaro (gli SDD di
ENEGAN, Enel, Hera, UnipolTech; il POS di GUTEN con l'esercente nella causale;
il bonifico instant a MILANI, confermato anche dalla distinta). Sei sono su
causale anonima, ma cinque di questi — GGZ e Frankie Retail — sono agganci
fatti con l'estratto conto MPS alla mano, dove la banca scrive per esteso
«VOSTRA DISPOSIZIONE GGZ SF_1375-1419-NC14» e «A FRANKIE RETAIL HOLDCO saldo
fattura B01…»: prova documentale, non deduzione.

Resta EPPI, e lì c'era un difetto vero.

### Il difetto

Movimento del 03/06/2026 da 3.050,00, causale anonima. EPPI ha **quattro**
fatture aperte da 3.050,00 nella finestra. Il motore ha scelto quella scaduta
il 06/02, a **117 giorni** dal movimento, quando ce n'era una a 27. E lo ha
fatto scrivendo nel log «abbinamento per data — stesso fornitore/importo».

Misurato prima di toccare niente: su **66** agganci passati da quel ramo negli
ultimi 120 giorni, 20 avevano gemelle e **3** hanno scelto un candidato non
ottimale per data. Oltre a EPPI: LA FAVORITA 331 (96 giorni invece di 35) e
Colette 292/2026 (21 invece di 0, con una scadenza che cadeva esattamente il
giorno del movimento).

### La causa, che era a due righe di distanza

Il tie-break sulla distanza **esisteva già**, ma chiuso dentro una condizione
che lo restringeva a un caso solo: valeva soltanto se le due righe avevano lo
stesso numero di fattura, cioè se erano rate dello stesso documento. Fra
fatture DIVERSE dello stesso fornitore con lo stesso importo — il caso EPPI —
non si applicava affatto, e vinceva la prima riga incontrata nel ciclo, cioè
un ordine deciso dal piano di esecuzione.

La 219 toglie la condizione sul numero di fattura: il confronto vale per
qualunque coppia di candidati dello stesso fornitore. Il corpo interno non è
stato toccato (prima la distanza minore, poi a pari distanza il numero di rata
più basso).

### Perché non è rischioso

Il ramo agisce **solo a punteggio identico**. Un abbinamento vinto su identità
certa — beneficiario in causale, numero di fattura citato, scadenza in distinta
— ha punteggio più alto e vince nel ramo sopra, dove non si passa nemmeno di
qui. Cambia soltanto quale, fra due righe che il motore giudica indistinguibili,
risulti saldata: importo e fornitore restano gli stessi in ogni caso.

### Il test, e una cosa che ha insegnato

In transazione annullata: sganciata EPPI 8, riaperto il movimento, rilanciato il
motore. Prima sceglieva la 8 a 117 giorni; ora sceglie la 16 a 56, che è la più
vicina **fra quelle ancora libere** (la 20, a 27 giorni, è già agganciata a un
altro movimento e il filtro `bank_transaction_id IS NULL` la esclude
correttamente).

E il tipo di match è sceso ad `auto_fuzzy`, punteggio 51: il motore **propone**
invece di applicare. È il comportamento giusto su una causale anonima senza
identità confermata, ed è un effetto collaterale benvenuto.

### I tre agganci storici non sono stati toccati

EPPI 8, LA FAVORITA 331 e Colette 292/2026 restano come sono. Tutte e tre le
scadenze sono già pagate: importo e fornitore sono corretti, cambia solo quale
gemella risulti saldata. Spostarli a mano significherebbe sostituire
un'arbitrarietà con un'altra, senza una prova che dica quale sia quella giusta.
Vale la lezione del 06/09: o si accetta il criterio, o si cambia il motore. Il
motore è cambiato; il passato, senza prove nuove, si lascia dov'è.

---

## Il controllo del 05/10: la patch regge, e la metrica con cui l'ho misurata era sbagliata

Quarta settimana pulita di fila sul cron: otto giri dal 28/09 al 05/10, tutti
riusciti, fra 125 e 138 secondi.

A prima vista il numero spaventa: **127 agganci applicati** contro i 19 della
settimana scorsa. Guardandoli, 114 sono del **02/10**, `match_type = manual`, e
113 di questi su movimenti RiBa: è il caricamento in blocco delle distinte del
30/09, fatto da fuori. Gli agganci **del motore** sono **13**, in linea con le
settimane precedenti.

Tutti e tredici su causale parlante, col beneficiario scritto dalla banca. Sei
hanno anche la prova della distinta. **Nessuno su causale anonima.**

Il più istruttivo: GRAPHIC REPORT, fattura `FI0000250` scaduta il 30/04/**2025**,
agganciata a un bonifico del 28/09/2026 — a 516 giorni di distanza, ben oltre la
finestra. È corretto: la causale dice «SALDO FATTURA FI0000250», il numero è
scritto in chiaro, e il motore ha scelto proprio quella e non la `FI0000083` che
ha lo stesso identico importo di 341,60. Due gemelle perfette, disambiguate dal
numero in causale. È il ramo dell'identità che funziona come deve.

### La patch della 219 regge. La metrica no.

Rifacendo il conteggio della settimana scorsa sulla settimana nuova, il risultato
diceva «1 aggancio su 2 ha ancora scelto la più lontana». Era un **falso
positivo della misura**.

Il caso: ATENA SERVIZI, due bonifici da 230,00 **lo stesso giorno**, il 02/10,
con cinque fatture candidate dello stesso importo. Il motore ha agganciato il
primo bonifico alla scadenza del 30/09 (due giorni) e il secondo a quella del
31/08 (trentadue giorni). Il secondo sembra «sbagliato» solo perché la più
vicina era già stata presa dal primo. Verificato che fossero due movimenti
distinti: riferimenti `0126100212716228` e `0126100212739580`, due id diversi,
due fatture diverse. Il motore ha pagato due fatture con due bonifici, ed è
esattamente quello che deve fare.

**Il difetto era nella query, non nel codice**: contavo i candidati senza
escludere quelli già agganciati ad altri movimenti. Quando più pagamenti dello
stesso fornitore e importo cadono nello stesso giro, i candidati si consumano, e
dal secondo in poi la distanza minima teorica non è più raggiungibile.

### I numeri veri, corretti

Rifatta la misura contando solo i candidati **liberi**
(`bank_transaction_id IS NULL` oppure già quel movimento), su 130 giorni:

| | come l'avevo misurato il 28/09 | misura corretta |
|---|---|---|
| agganci col ramo «per data» | 66 | 71 |
| con gemelle | 20 | **4** |
| scelte sbagliate | 3 | **2** |
| sbagliate dopo la 219 | — | **0** |

Quindi il problema era **più piccolo** di come l'ho raccontato, e la patch
funziona: da quando è attiva, zero scelte sbagliate. Anche il caso EPPI della
settimana scorsa era meno grave di come l'avevo descritto: non «117 giorni invece
di 27», perché la fattura a 27 giorni era già agganciata altrove, ma 117 invece
di 56. Il difetto c'era, solo più contenuto.

**Regola per le prossime misure**: quando si conta quanto spesso il motore
sceglie male fra candidati equivalenti, i candidati vanno filtrati per
disponibilità. Un candidato già agganciato a un altro movimento non è un'opzione
che il motore ha scartato: è un'opzione che non aveva.

### Le RiBa del 30/09 si sono chiuse

Chiude il filo aperto l'11/09, quando le tredici righe SHINE di giugno sono state
portate dal 31/10 al 30/09 per seguire l'elenco della banca. I fatti hanno dato
ragione a quella scelta: al 05/10 su quella data risultano pagate **21 righe su
21** di TANESINI, **46 su 48** di SHINE, **16 su 18** di MIAN, **20 su 21** di
GRUPPO FB, e tutte quelle di S.R.T., MARF, GLADIOTEX e faliero.

I residui aperti sono quasi solo note di credito da compensare (SHINE −31,51 —
le due fuori elenco già identificate a settembre; MIAN −219,60), più una riga
GRUPPO FB da 866,57.

---

## Il controllo del 12/10: tre allarmi, tre falsi positivi delle mie query

Quinta settimana pulita sul cron: otto giri dal 05/10 al 12/10, tutti riusciti.
Diciassette agganci del motore, **nessuno su causale anonima**: tutti portano in
causale il beneficiario o il numero di fattura (gli SDD di Palmanova, CNH, San
Mauro, Consorzio Shopinn, DWS, BMG Barberino; i bonifici a EPPI «SF-36»,
ALFATECNO «SALDO FATTURA 138», PROFASHION «FPR-274 26»; la RiBa ARCO con
`RIF.FATT`). Quindici agganci manuali il 07/10, fatti da fuori con i documenti
alla mano.

Niente da correggere. La parte utile di questa settimana è che **tre cose che
sembravano difetti erano difetti delle query con cui le cercavo**. È la seconda
settimana di fila, quindi vale la pena fissare la regola.

### 1. «Palmanova agganciata due volte»

Nel log la stessa fattura `B02026001615` compare due volte, stesso movimento,
stesso importo di 10.010,00: sembrava un doppio aggancio da 20.020. Sui dati il
movimento ha **una sola** scadenza agganciata, e quadra al centesimo. Erano due
righe di **log** per un aggancio solo. Contate su 60 giorni: **una coppia
duplicata in tutto**, nello stesso giorno. Caso isolato, nessun dato sbagliato,
niente da sistemare.

### 2. «Una scadenza chiusa a mano è fuori dal vincolo della 218»

La settimana scorsa erano zero, questa uno: BRT `386668 (996)`, chiusa a mano il
31/07, agganciata a un movimento del 30/06 — 31 giorni di scarto, appena oltre
il limite.

Due ragioni per cui non è un difetto. La prima: l'aggancio è **manuale**
(`match_type = 'manual'`, 07/10), e il vincolo della 218 vive dentro
`try_match_bank_transaction`, cioè vale per il motore, non per chi aggancia a
mano con l'estratto conto davanti. La seconda: l'aggancio è **giusto**. Quel
movimento da 4.397,75 è un bonifico cumulativo che paga **sei** fatture BRT per
4.396,00 esatti, più 1,75 di commissione — lo schema CBI già noto.

**La query di controllo va corretta**: la verifica del vincolo 218 deve filtrare
`match_type <> 'manual'`, altrimenti segnala come violazione ogni pagamento
raggruppato chiuso a mano.

### 3. «Il giro del 09/10 è andato a 202 secondi»

Contro una media di 140. Non è carico: i movimenti aperti da esaminare erano 329
quel giorno, 329 il giorno dopo (150 s) e 329 quello dopo ancora (139 s). Picco
isolato, contesa di risorse sul database, nessun degrado.

Da tenere d'occhio invece il **trend dell'arretrato**: 317 movimenti aperti il
05/10, 330 il 12/10. Cresce di una dozzina a settimana, e il tempo di giro
cresce con lui. Non è un problema ora (il timeout del job è 20 minuti), ma se
l'arretrato supera il migliaio la cura è quella già scritta nel 2026-09: 
pre-calcolare le chiavi del numero fattura in una colonna indicizzata invece di
valutare `invoice_cited_in_text` su ogni candidato.

### La regola, dopo due settimane dello stesso errore

Il 05/10 la metrica sul tie-break contava candidati che il motore non poteva
scegliere. Oggi la verifica del vincolo 218 contava agganci a cui quel vincolo
non si applica. In entrambi i casi il motore aveva ragione e la query torto.

**Prima di dire che il motore ha sbagliato, controllare che la domanda sia
quella giusta**: filtrare i candidati per disponibilità, filtrare gli agganci per
chi li ha fatti, e guardare il movimento vero prima di contare le righe di log.
Un conteggio che gira su `reconciliation_log` senza guardare `payables` misura
quante volte il motore ha *scritto*, non quante volte ha *agganciato*.

---

## Il controllo del 19/10/2026

Sesta settimana di fila senza un aggancio sbagliato dal motore. Otto giri dal
12/10 al 19/10, tutti riusciti, da 137 a 146 secondi: il picco di 202 secondi
del 09/10 resta un caso isolato.

Agganci della settimana: **undici righe di log**, nove scritte dal motore (cinque
`auto_exact` applicate, quattro `auto_fuzzy` lasciate da confermare) e due
manuali, le due SAN MAURO del 13/10. Zero su causale scarna, quindi niente da
verificare uno per uno. I cinque applicati sono tutti corretti: DWS GRUNDBESITZ
(SDD, 1 € di commissione sul movimento), SIGNORINI, CLIMASERVICE, UnipolTech e
CACCIA AGNESE, ciascuno con la rata chiusa e il movimento legato.

**Patch 218 e 219 intatte**, con tutti i rami al loro posto (`fn_bank_own_movement`,
`payable_credit_note_links`, `payable_in_distinta_for_movement`, `bank_movement_net`,
`v_ties`). Il controllo del vincolo 218, fatto stavolta con il filtro
`match_type <> 'manual'` imparato la settimana scorsa, dà **zero violazioni**.

### 1. Il badge diceva 23, la lista ne apriva 0

Il difetto vero di questa settimana non sta nel motore, sta in come il suo
lavoro viene raccontato.

Le righe `to_confirm` di `reconciliation_log` invecchiano: il movimento viene
riconciliato altrove, la rata viene pagata o agganciata a un altro movimento, e
quella riga resta lì senza che nessuno la chiuda. Al 19/10 su NZ erano **78**,
la più vecchia dell'11/06: **59 su rate già pagate**, **34 su rate già agganciate**
a un movimento.

La lista degli «Abbinamenti suggeriti» le scartava già, e bene: guarda il
movimento (non riconciliato), la rata (aperta, o chiusa a mano senza aggancio),
l'affidabilità (≥ 70%) e l'importo (entro il 5%). Il **contatore sulla tab** no:
guardava solo `status = 'to_confirm'` e `confidence >= 70`. Misurato sui dati
veri: **badge 23, lista 0**. Venti di quelle 23 avevano il movimento già
riconciliato, ventidue la rata già chiusa.

E il danno non era solo un numero gonfiato. Il badge mostra le proposte **oppure**,
se non ce ne sono, le uscite ancora da abbinare a mano: con un contatore pieno di
fantasmi, un numero inutile copriva l'unico dato azionabile.

**Cosa è stato fatto.** La regola sta ora in un posto solo, in
`src/lib/reconcileMatch.ts` (R14): `isSuggestionActionable`,
`pickActionableSuggestions`, `countActionableSuggestions`. La usano sia la lista
dentro la tab sia il contatore nel parent, che per questo carica le righe
`to_confirm` invece del solo conteggio (poche decine, peso trascurabile). Dodici
test nuovi sui casi veri della settimana, fra cui la rata pagata di DX SRL e i
fuzzy da 51-57 di affidabilità.

**Le 78 righe stantie nel database restano dove sono**: ora il frontend le ignora
correttamente e chiuderle sarebbe toccare dati vivi senza necessità. Se un giorno
diventassero migliaia, la cura è una `status = 'stale'` scritta dal cron, non una
cancellazione.

Made e Zago hanno zero righe `to_confirm`, quindi oggi il difetto mordeva solo NZ.
La correzione è frontend: vale sui tre tenant dallo stesso deploy.

### 2. I quattro fuzzy della settimana, e perché restano fuori

Nessuno dei quattro è stato applicato (sono `to_confirm`, affidabilità 51-57), e
nessuno dei quattro passa la soglia della lista. Due però dicono qualcosa:

- **LA FAVORITA SRL 2511** (249,33) proposta su una «Ricarica carta prepagata
  TASCA da CARTA» di 250,00. Una ricarica di carta non paga una fattura. È un
  caso solo su 78: non vale una regola in `BANK_OWN_MOVEMENT_RE`, ma se se ne
  vedono altri il posto è quello.
- **DX SRL 725** (76,15) proposta su un movimento del 13/10, con la rata **già
  pagata il 24/09**. Il motore propone anche su rate chiuse (serve, per le
  chiuse a mano senza aggancio), ed è giusto che resti una proposta e non un
  aggancio.

### 3. MINGARDO 48: una fattura pagata che risulta da pagare

Il controllo degli scarti fra movimento e rate agganciate ha trovato sei casi.
Quattro sono RiBa con pochi euro di commissione (da 2,38 a 26,01 su totali da
7 a 104 mila), uno è un pagamento parziale corretto (SISTEMI ANTITACCHEGGIO 103:
movimento 2.247,85, esattamente metà di 4.495,70, con `applied_amount` scritto).

Il sesto no. **MINGARDO SRLS fattura 48**: totale 14.396,00, risulta
«parziale» con 11.594,00 pagati e **2.802,00 di residuo**. Ma il bonifico da
2.802,00 del 05/10 («SF-48») è agganciato proprio a quella rata, e la copre
esattamente. La rata ha `payment_date` vuota e `applied_amount = 0`.

Non è il motore: quando aggancia in `auto_exact` scrive `status = 'pagato'`,
`amount_paid = gross_amount`, `amount_remaining = 0`. È successo dopo. Tutte e
cinque le righe MINGARDO (quattro annullate, una parziale) portano lo stesso
`updated_at`: **12/10/2026 10:48:42**, un intervento in blocco fatto da fuori.

Lo storico dei movimenti MINGARDO non si legge da solo: un «SALDO FATTURA 48» da
11.224,00 nel luglio 2025, un «CF-48» da 7.198,00 del 05/06/2026 **mai
riconciliato**, e una rata da 7.198,00 annullata il 12/10 che porta come data di
pagamento proprio il 05/06/2026.

**Chiusa su conferma di Patrizio, lo stesso 19/10.** Il backup della riga (fatto
prima di toccarla, come sempre) portava la risposta che mancava, in
`manual_close_reason`: «Fattura 48 MINGARDO da 14.396,00 (originale). Pagati
11.594,00 = bonifici 7.198,00 del 05/06/2026 + 4.396,00 (come da accordo).
Residuo 2.802,00 al 30/09/2026.» L'intervento del 12/10 aveva ricostruito la
storia della fattura annullando le righe doppie, e aveva lasciato aperto un
residuo che a quella data era davvero aperto: il bonifico del 05/10 lo chiude al
centesimo.

La rata è ora `pagato`, 14.396,00 pagati, residuo zero, data pagamento 05/10, con
la motivazione aggiunta in coda a quella del 12/10 senza cancellarla. Dopo la
chiusura le righe `applied` con `applied_amount = 0` e la rata ancora aperta sono
**zero**.

**Il bonifico da 7.198,00 del 05/06 è stato poi agganciato**, su richiesta di
Patrizio lo stesso 19/10. Come, e perché non con la funzione normale:

`reconcile_movement` ha il ramo giusto («solo aggancio, nessuna doppia
scrittura»), ma scatta solo `IF v_pay.status = 'pagato' AND
v_pay.bank_transaction_id IS NULL`. La rata MINGARDO adesso un movimento ce l'ha,
quello del 05/10 che l'ha chiusa, quindi quel ramo non parte e il successivo
risponde `stale`. In `payables` il movimento è un campo solo: **una rata pagata da
due bonifici tiene nel campo l'ultimo**, e il primo vive come riga di
`reconciliation_log`. Il precedente esiste già nei dati: WOLF GROUP 218, da
79.683,24, pagata con due movimenti.

Quindi, a mano, esattamente quello che fa quel ramo:
- `bank_transactions`: `is_reconciled = true`, `reconciled_at`, `reconciled_invoice_id` sulla rata;
- una riga di log `manual` / `applied` / `applied_amount = 7198`, con la motivazione per intero;
- **niente** su `payables`: `amount_paid` resta 14.396,00 e la rata resta legata al
  bonifico di ottobre. Sommare i 7.198 sarebbe stato un doppio conteggio, perché
  sono già dentro gli 11.594 pagati.

Riletto dopo: rata invariata (14.396 pagati, residuo zero, `pagato`, 05/10), e
tutti e quattro i movimenti MINGARDO ora riconciliati.

**Perché il motore non l'aveva mai proposto**, e non è colpa sua: A-Cube
classifica quel bonifico come `financials`, una delle categorie che il motore
esclude dagli abbinamenti (`NON_RECONCILABLE_CATEGORIES`). Un bonifico vero a
fornitore finito nella categoria sbagliata dalla banca. Vale la pena ricordarselo:
quando un pagamento evidente non viene mai proposto, guardare la categoria prima
della logica.

**Chiarito anche l'`applied_amount = 0`** che il 19/10 sembrava un buco: la nota
di quella riga dice «auto (distinta): scadenza disposta su questa banca in queste
date — già pagata, solo aggancio». Era il ramo «solo aggancio» del motore, che
non scrive l'importo. Lasciato com'è: è quello che il motore ha scritto, e i
totali in interfaccia leggono prima l'importo del movimento.

**Cosa resterebbe da fare, se si vuole**: `reconcile_movement` non sa aggiungere
un secondo movimento a una rata già pagata e già agganciata, quindi un caso come
questo oggi non si può chiudere dall'interfaccia. Non è stato cambiato: tocca una
funzione condivisa che usa la pagina Banche, e nessuno l'ha chiesto.

**La lezione**: il campo `manual_close_reason` conteneva la spiegazione completa
e la prima lettura non l'aveva guardato. Quando una riga sembra incoerente, il
backup va letto *prima* di chiamarla incoerente, non solo prima di modificarla.

Misura, prima di chiamarlo difetto sistematico: le righe di log `applied` con
`applied_amount = 0` sono 45, ma **una sola** ha la rata ancora aperta, ed è
questa. Non è un buco del motore, è un caso singolo.

### Arretrato

335 uscite non riconciliate (411 movimenti aperti in tutto, entrate comprese),
contro 330 la settimana scorsa e 317 il 05/10. Cresce di cinque: la curva si sta
appiattendo rispetto alle due settimane precedenti. Il tempo di giro la segue
senza affanno.

### Una trappola evitata: la regola che main aveva appena aggiunto

Spostando la regola della lista in libreria, il merge con `main` ha fatto
emergere che il 13/10 era entrato un filtro in più, dentro quella stessa lista:
`isPaymentDatePlausible`, che scarta un pagamento arrivato mesi prima della
fattura (i casi HERA, SPM, Amazon). Prenderla come stava e portarla di peso in
`isSuggestionActionable` avrebbe **cancellato quel filtro di sei giorni prima**:
lo stesso incidente già visto tre volte con `CREATE OR REPLACE` sulle funzioni
condivise, solo in TypeScript.

Il controllo è stato incluso nella funzione nuova, con un test che lo fissa
(«scarta la proposta il cui movimento precede di mesi la fattura»). La lezione è
quella di sempre, e vale anche fuori dal database: **prima di sostituire un
blocco, leggere la versione viva di quel blocco**, non quella che si ricordava.

---

## 20/10/2026 — Agganciare un secondo bonifico si fa dall'interfaccia (306)

Seguito del caso MINGARDO 48: Patrizio ha chiesto di sistemare la funzione, così un
aggancio come quello non passa più da una query a mano. Andando a guardare, i motivi
per cui non si poteva fare erano **tre**, non uno, e il secondo era il più grave.

### 1. La funzione rifiutava il caso

`reconcile_movement` ha il ramo giusto («solo aggancio, nessuna doppia scrittura»),
ma scattava solo `IF status = 'pagato' AND bank_transaction_id IS NULL`. In
`payables` il movimento è **un campo solo**: una fattura pagata da due bonifici ne
tiene uno, quindi per il secondo il ramo non partiva e la funzione rispondeva
`stale`. Il precedente nei dati c'era già: WOLF GROUP 218, da 79.683,24, pagata con
due movimenti.

Ora il ramo vale per qualsiasi fattura pagata, e il movimento già presente **non si
sovrascrive mai** (`COALESCE(bank_transaction_id, p_bt_id)`): chi ha chiuso la rata
resta chi l'ha chiusa, il secondo vive come riga di log.

### 2. Annullare un aggancio riapriva una fattura pagata

Questo non l'aveva chiesto nessuno, ed era il difetto vero.
`undo_reconcile_movement` sottraeva `applied_amount` da `amount_paid` **anche per le
righe di solo aggancio**, che quell'importo non l'avevano mai aggiunto. Annullare un
aggancio da «Riconciliati» riapriva quindi una fattura regolarmente pagata, con il
suo residuo tornato in piedi nello Scadenzario.

Misurato prima di chiamarlo difetto: su NZ le righe in quello stato erano **201**
(151 con la dicitura nuova, 50 con quella pre-114 «chiusa a mano»), di cui 141
ancora attive. Il pulsante che le avrebbe riaperte è in produzione da luglio.

La cura: una colonna `reconciliation_log.linked_only`, scritta dal ramo di solo
aggancio e letta dall'annullo, che in quel caso scollega il movimento e **non tocca
gli importi**. Il campo della fattura si azzera solo se puntava proprio a quel
movimento. Backfill prudente per costruzione: marca solo le righe che nelle note
dichiarano di non aver toccato gli importi.

### 3. L'interfaccia offriva una cosa che non sapeva fare

`handleManualReconcile` cercava la fattura scelta **solo fra le non pagate**, mentre
la lista mostrava anche le pagate senza aggancio. Chi ne selezionava una leggeva
«Fattura non trovata». Era rotto per tutte le fatture pagate, non solo per il caso
dei due bonifici. Ora si cerca fra tutte, e cosa è ammesso lo decide
`reconcile_movement`, che è l'unica autorità.

Le pagate che hanno già un movimento entrano fra i candidati **solo cercando per
testo**: in lista libera sarebbero migliaia di righe senza niente da decidere.
E a cose fatte l'interfaccia dice cosa ha fatto: «Fattura già pagata: ho collegato
il movimento senza toccare gli importi».

### La parità tenant era rotta da tre mesi

Il guardrail della patch si è fermato su Made invece di applicare: il ramo non era
riconoscibile. Il motivo: la **migration 114 del 24/07** («abbinabile OGNI fattura
senza aggancio») era stata applicata **solo su NZ**, pur scrivendo nella propria
intestazione «⚠️ REGOLA #0 — applicare su NZ + Made + Zago». Su Made e Zago il ramo
chiedeva ancora `closed_manually`, cioè la forma di tre mesi prima.

Riapplicare la 114 tale e quale non si poteva: è un `CREATE OR REPLACE` del testo
intero e avrebbe cancellato la 203, che su Made e Zago invece c'è. Quindi la 306
riconosce **entrambe le forme** e patcha quella viva, qualunque sia. A conti fatti i
tre tenant hanno ora la stessa funzione allo stesso carattere: `reconcile_movement`
md5 `ab331a38…` (5.098 caratteri) e `undo_reconcile_movement` md5 `36eae4a0…` su NZ,
Made e Zago.

**Da qui una cosa da fare sempre**: la parità non si dà per fatta perché una
migration dice di applicarla ai tre. Si misura, e il modo più rapido è confrontare
l'md5 di `pg_get_functiondef` sui tre tenant. Quattro caratteri di differenza —
quelli fra `già` e `gia''` nelle note — si vedono subito così, e non si vedrebbero
in nessun altro modo.

### Provata sul vivo, senza lasciare traccia

La catena è stata eseguita sul database vero dentro un blocco che poi si annulla da
sé con un'eccezione, così il rollback è garantito: aggancio di una commissione da
3,00 su MINGARDO 48 (pagata e già agganciata), lettura degli effetti, annullo,
lettura finale.

- aggancio: `ok: true, linked_only: true` — prima era `stale`
- fattura prima, dopo l'aggancio e dopo l'annullo: **identica** in tutti e tre i
  momenti (pagato, 14.396,00, residuo 0, data 05/10, movimento del 05/10)
- il movimento di prova torna libero (`is_reconciled: false`)
- a rollback avvenuto: zero righe di log residue, MINGARDO intatta

---

## 20/10/2026 — il controllo di parità entra nel giro settimanale (punto 7)

Il giro del lunedì guardava solo gli agganci della settimana. Da oggi guarda anche
se i tre tenant hanno ancora lo stesso codice, perché il caso della **migration 114
rimasta solo su NZ per tre mesi** ha mostrato come se ne accorge il sistema: non se
ne accorge. L'avevo trovata per caso, inciampando nel guardrail di un'altra patch.

Il punto 7 del trigger settimanale è una query sola, da eseguire sui tre:

```sql
SELECT count(*) AS n,
       md5(string_agg(p.proname || '(' || pg_get_function_identity_arguments(p.oid)
           || ')=' || md5(pg_get_functiondef(p.oid)), E'\n'
           ORDER BY p.proname, pg_get_function_identity_arguments(p.oid))) AS impronta
  FROM pg_proc p JOIN pg_namespace ns ON ns.oid = p.pronamespace
 WHERE ns.nspname = 'public' AND p.prokind = 'f';
```

NZ `xfvfxsvqpnpvibgeqpqp`, Made `wdgoebzvosspjqttitra`, Zago `jxlwvzjreukscnswkbjx`.
Al 20/10/2026 i tre danno `257` e `f3072c8ae1b57fc73384e2efb23101f8`, verificato
rileggendolo oggi dopo la 310.

**Quello che conta non è il valore, è che i tre coincidano.** Il numero sale ogni
volta che una migration aggiunge una funzione, e in quel caso sale su tutti e tre
insieme: è esattamente ciò che si vuole vedere. Un'impronta diversa su un tenant
vuol dire che qualcosa non è arrivato là.

Se differiscono si scende per gruppi come descritto in `AUDIT_PARITA_TENANT.md`:
prima l'impronta del testo per capire **dove** guardare, poi quella normalizzata per
capire se è sostanza o solo indentazione. Una divergenza di sola formattazione va
chiusa comunque, ma senza fretta; una di sostanza è una migration da riapplicare.

Perché questo controllo sta nel giro del motore e non altrove: il motore di
riconciliazione è fatto di funzioni SQL, e una funzione vecchia su un tenant non dà
errore, dà **risultati diversi in silenzio**. È il tipo di guasto che nessuna
pagina segnala.

Costa tre query al mese per quattro, e paga la prima volta che trova qualcosa.

---

## Il controllo del 26/10/2026: settimana pulita, e il punto 7 serve già a qualcosa

Otto giri consecutivi riusciti, dal 19 al 26 ottobre, tutti alle 05:45 UTC fra i
146 e i 158 secondi. Nessun errore, nessun timeout, durata stabile.

Nove agganci applicati dal motore nella settimana (più uno manuale, il secondo
bonifico MINGARDO del 19/10, che è una mia scrittura e non una decisione del
motore) e sedici proposte `to_confirm` lasciate da confermare.

**Zero causali anonime.** È il motivo per cui il controllo di questa settimana è
finito in fretta: nessuno dei nove agganci è su un «A FAVORE DI N.D.», quindi la
verifica uno per uno del punto 3 non è mai scattata. Ognuno porta la prova in
causale:

| fornitore | importo | prova in causale |
|---|---|---|
| COMUNE DI SANT'ORESTE | 80,00 | «BEN COMUNE SANT' ORESTE» + distinta |
| GIFET | 8,50 | POS, «ESERCENTE : GIFET S.R.L.» |
| AREADOCKS | 78,00 | POS, «ESERCENTE : AREADOCKS SRL» |
| FUTURA IMMOBILIARE | 854,00 | nome e «SF-53», cioè la fattura 53 |
| IP PLUS | 966,01 | «PER FATTURA 9601475441» |
| Wind Tre | 480,51 | «A FAVORE WIND TRE S.P.A. ... IMPORTO 480,51» |
| LUCA BOZZA | 5,50 | «BEN LUCA BOZZA» + distinta |
| UnipolTech | 264,30 | numero 914919754 in causale |
| Texcart | 3.580,70 | «BEN TEXCART S.R.L.» + distinta |

Wind Tre merita una riga: il movimento è 481,51 contro una fattura da 480,51,
perché l'addebito SDD porta 1,00 di commissioni, scritto nella causale stessa. La
fattura era già pagata, quindi il ramo di **solo aggancio** della 306 ha collegato
il movimento senza toccare gli importi: nessun residuo da un euro, che è
esattamente il comportamento per cui quella colonna esiste.

### Il punto 7 alla sua prima accensione

Il controllo di parità aggiunto al giro la settimana scorsa ha dato subito la
risposta che serviva: **le funzioni sui tre tenant sono 267 con impronta
`58213f2cd085089988cabe4e3dc80b95`, identica.** Il 20/10 erano 257 con
`f3072c8ae1b5…`. Dieci funzioni in più in una settimana, e sono salite **su tutti
e tre insieme**.

Vale la pena fermarsi un secondo su questo numero. Se nel prompt avessi scritto
«deve dare 257 e f3072c8ae1b5…», il primo lunedì utile avrei svegliato Patrizio
per un allarme inventato, dopo una settimana di migration legittime. L'istruzione
giusta era quella scritta: **conta che i tre coincidano fra loro, non che siano
ancora quelli di allora.** È la quarta volta in un mese che il modo di misurare
conta più della misura.

Estesa la verifica anche a viste e trigger, visto che la settimana ha portato
parecchie migration: viste 37, impronta `8056e205d7f2de2fa64cb17612294401`;
trigger 79, impronta `cb5d1927d5a25fa072323092e842cb19`. Identiche sui tre.

Niente da decidere, niente scritto a Patrizio.

---

## Il controllo del 02/11/2026: due pagamenti gemelli che nessuno riesce ad attribuire

Otto giri riusciti dal 26/10 al 02/11, fra 156 e 173 secondi. La durata sale
piano (la settimana prima stava fra 146 e 158): è l'arretrato dei movimenti
aperti che cresce, non un problema del cron.

Ventuno agganci applicati, concentrati in due giorni (quattro il 27, diciassette
il 28), e **tutti difendibili**. Nessuno è finito sulla fattura sbagliata.

### I ventuno, per tipo di prova

**Sette su ENEGAN**, che da sole valgono un esempio da tenere. Due addebiti SDD,
2.196,53 e 1.794,67, con in causale l'elenco delle fatture: «FT 1057588 ... FT
1057592 ... FT 1057597 ...». Il motore ha agganciato cinque fatture al primo e due
al secondo, e i conti tornano al centesimo: 570,48 + 59,80 + 618,04 + 542,08 +
405,13 = 2.195,53, più 1,00 di commissioni; 1.001,05 + 792,62 = 1.793,67, più 1,00.
Le fatture erano già pagate, quindi solo aggancio, importi intatti.

**Tre SDD con beneficiario in chiaro** (Enel due volte, Fastweb) e **due POS con
l'esercente nel testo** (Antica Cantina, Corte delle Fucine). Niente da verificare.

**Nove su causale CBI anonima**, quelle che non nominano nessuno: «ID FLUSSO CBI:
138654543 ... IMPORTO BONIFICI: 85,40 IMPORTO COMMISSIONI: 0,50». Qui il criterio
del punto 3 ha lavorato, e una l'ho controllata a mano perché era l'unica a
rischio: CORPO VIGILI 45348_VCO da 85,40, che ha **due gemelle ancora aperte dello
stesso importo**. Il ramo della distinta la salva: delle tre, solo lei ha una
`payable_actions` di tipo `disposizione` il 27/10, le altre due non sono mai state
disposte. Aggancio corretto, e la verifica va fatta così, non fidandosi della nota
di log che dice «importo compatibile».

### Il caso che resta aperto, e che va deciso

Ogni notte, da sei giorni, il motore propone **dodici righe `to_confirm` che sono
sempre le stesse**. Dietro c'è un caso solo, e istruttivo.

Il 27/10 sono partiti **due bonifici identici** da 98,10 (97,60 più 0,50 di
commissioni), stessa banca, stesso giorno, due flussi CBI diversi. CORPO VIGILI ha
**quattro fatture aperte da 97,60 esatti**. Il motore vede quattro candidate per
due movimenti, non sa scegliere e — giustamente — non applica niente: due per
quattro fa otto coppie, proposte a confidenza 60 e 70, riscritte a ogni giro.

Solo che la risposta **c'è**, scritta nei dati: delle quattro fatture, **esattamente
due sono state disposte in distinta il 27/10** (44109_VCO e 38434_VCO); le altre due
(50307_VCO, 55783_VCO) non sono mai state disposte. Due pagamenti, due fatture
disposte, stesso importo: quali due sono state pagate non è ambiguo. Ambiguo è solo
l'accoppiamento fra il movimento A e la fattura X, e quell'ambiguità **non cambia
niente**, perché le due fatture hanno lo stesso importo, lo stesso fornitore e la
stessa data.

Intanto però due fatture pagate il 27/10 stanno nello Scadenzario come «scaduto»,
e il log accumula dodici righe a notte.

**Misurato prima di proporre il rimedio**, come vuole la regola: negli ultimi 120
giorni ci sono nove gruppi di movimenti identici ancora aperti (43 movimenti, il
più grande da sette), ma il caso completo «K movimenti identici ↔ esattamente K
gemelle disposte in distinta» **oggi capita una volta sola**, questa. Gli altri otto
gruppi non hanno gemelle disposte: sono un problema diverso e non si risolvono così.

Due cose da decidere, non fatte in autonomia perché scrivono sui dati vivi e sul
motore che gira ogni notte:
1. chiudere 44109_VCO e 38434_VCO sui due movimenti del 27/10;
2. insegnare al motore la regola K↔K (quando K movimenti identici trovano
   esattamente K gemelle disposte in quella distinta, si appaiano), e smettere di
   riscrivere ogni notte una proposta già in elenco.

### Parità: seconda lettura, ancora identica

Funzioni 268 con impronta `1e2ac353ae5ad22fd23aca7168018f0b` su NZ, Made e Zago.
Il 26/10 erano 267 (`58213f2cd085…`), il 20/10 erano 257. Una funzione in più questa
settimana, arrivata su tutti e tre insieme. Il controllo continua a costare tre
query.

### Cosa è stato deciso e fatto, il 02/11

Patrizio ha risposto a entrambe le domande: chiudere le due fatture, e del motore
sistemare **solo** la parte che riscriveva le proposte (la regola K↔K resta fuori,
visto che oggi il caso completo capita una volta sola).

**Le due fatture sono chiuse.** `reconcile_movement` chiamata una volta per
movimento, prendendo per ciascuna la proposta aperta della coppia: 44109_VCO sul
bonifico del flusso CBI 138652429, 38434_VCO su quello del 138654859. Esito riletto
sui dati: entrambe `pagato`, 97,60 versati, residuo 0, data di pagamento 27/10,
ciascuna sul proprio movimento, movimenti ora riconciliati. Le altre due gemelle
(50307_VCO scaduta, 55783_VCO da pagare) **non sono state toccate**: residuo 97,60
ognuna, nessun movimento. I 50 centesimi di commissioni non finiscono sulla
fattura, come dev'essere: sono una spesa bancaria.

Backup completo delle righe prima di scrivere (quattro fatture, due movimenti,
tutte le proposte) salvato in sessione prima della prima UPDATE.

Le **84 proposte residue** su quei due movimenti sono passate a `rejected` con una
nota datata: quei movimenti ora sono chiusi, quelle coppie non sono più possibili.
Ottantaquattro e non otto perché il motore le riscriveva da sei notti.

**La guardia sul log è la migration 333.** Un trigger BEFORE INSERT su
`reconciliation_log`: una proposta `to_confirm` per una coppia già in elenco non
entra; se però arriva con una confidenza più alta, la riga che c'è la adotta e si
rinfresca la data. Quel dettaglio non è pignoleria: la regola R14 delle proposte
azionabili vuole confidenza ≥ 70, e scartare la riga a 70 perché quella a 60 è
arrivata prima avrebbe fatto **sparire** una proposta dall'elenco di Tesoreria.
Pulizia travestita da peggioramento, evitata.

Provata sul vivo dentro un blocco annullato da sé: tre inserimenti della stessa
coppia (60, poi 60, poi 70) lasciano **una riga sola** con confidenza 70. Zero
residui dopo il rollback. Le righe già scritte non si toccano: la pagina le
deduplica per fattura da sé.

**Parità: la 333 è su NZ e su Made, non ancora su Zago.** L'apply su Zago è andato
in timeout perché il connettore ha chiesto un'approvazione e nessuno era davanti
allo schermo; verificato subito dopo che su Zago non è entrato **niente**, né la
funzione né il trigger, quindi non c'è uno stato a metà. Resta da applicare, e se
restasse indietro lo direbbe il punto 7 del prossimo lunedì: le funzioni sarebbero
269 su NZ e Made contro 268 su Zago.

---

## Il controllo del 09/11/2026: il motore sta bene, la parità no

Otto giri riusciti dal 02 al 09 novembre, fra 164 e 187 secondi. Novantacinque
agganci applicati, cioè dieci volte la settimana prima, perché è entrata in
funzione la lavorazione delle distinte RiBa: 36 «Effetto RiBa», 28 «distinta
RiBa», 10 «Addebito RiBa». Quelli non sono indovinati, l'identità sta nel
documento della distinta.

Diciannove sono del ramo «auto (distinta)», i soli da verificare uno per uno. Tre
avevano gemelle aperte dello stesso importo, e sono proprio i tre nomi storici di
questo problema: GRUPPO SERVIZI 315,00 (due gemelle), EPPI 3.050,00, SPM 110,00.

**Qui ho sbagliato una misura, e vale raccontarlo.** La mia prima query cercava le
disposizioni delle gemelle in una finestra -10 / +3 giorni dal movimento, e ne
trovava due: sembravano due casi ambigui. Ma quella finestra l'avevo inventata io.
Il criterio vero è la funzione `payable_in_distinta_for_movement`, che guarda -3 /
+20 **dalla disposizione** e lo stesso conto bancario. Interrogata su quelle
gemelle risponde `false` per tutte: la disposizione era su un altro conto o fuori
finestra. Candidato unico, agganci corretti. La lezione è vecchia e continua a
ripresentarsi: per giudicare il motore si usa il criterio del motore, non una
finestra che somiglia alla sua.

Controllo d'insieme sulle 133 fatture toccate dagli agganci della settimana: zero
pagate più del dovuto, zero residui negativi, zero «pagato» con residuo, zero
aperte senza residuo.

### Due funzioni nuove che fanno un pezzo del lavoro del 02/11

È comparso lo stato `superseded`, 38 righe nella settimana, scritto da
`fn_close_proposals_on_bt_reconciled` e `fn_close_proposals_on_payable_closed`
(migration 360 e 361, di un'altra sessione): quando un movimento viene
riconciliato o una fattura si chiude, le proposte che le riguardavano si chiudono
da sé. È la metà complementare della guardia 333: la 333 impedisce di riscrivere
una proposta, queste due chiudono quelle superate. Insieme, il log smette di
gonfiarsi.

### La parità è rotta, e stavolta sul serio

| tenant | funzioni | impronta | guardia 333 |
|---|---|---|---|
| NZ | 321 | `c3989e96f17373257dfc03f5fb492110` | sì |
| Made | **273** | `37de31768a0e99f26b172b9dfe229565` | sì |
| Zago | **320** | `cd8a2d92de6ee91b27dfd7191df2360a` | no |

Letto nel registro delle migration, il quadro è preciso.

**Made è ferma al 02/11**, ultima applicata `20261102_335_nessuno_senza_negozio`.
Da lì in poi, niente: una quarantina di migration del 3, 4 e 5 novembre non sono
mai arrivate. Dentro ci sono le timbrature, l'app dei dipendenti, le distinte RiBa
robuste, le policy RLS sulle tabelle nuove, i controlli delle chiusure. Quarantotto
funzioni di differenza.

**Zago è allineata al 05/11 tranne cinque pezzi**: la 333 (la guardia sulle
proposte, l'apply di oggi e quello del 02/11 sono finiti in timeout sull'attesa di
un'approvazione), più `337b_responsabile_storico_revoke_anon`,
`348b_timbrature_revoke`, `350b_app_ferie_senza_saldo` e
`350c_app_ferie_contract_type_testo`, che mancano anche a Made.

Il punto 7 ha fatto esattamente quello per cui esiste: senza quella query, una
settimana di lavoro mancante su un tenant vivo non l'avrebbe segnalata nessuno.

### Perché non l'ho sistemato da solo

Da questa sessione, oggi, le scritture sul database non passano: `apply_migration`
chiede un'approvazione e, senza nessuno davanti allo schermo, scade dopo quattro
minuti. È successo due volte di fila sulla stessa migration, il 02/11 e oggi.
Verificato ogni volta che sul tenant non entrasse niente di parziale: la funzione e
il trigger su Zago sono assenti, non a metà.

Quindi le letture di questo controllo sono complete, le scritture no. Rimettere in
pari Made significa rigiocare una quarantina di migration in ordine, fra cui
creazioni di tabelle con GRANT e policy: non è una cosa da fare alla cieca mentre
nessuno guarda, ed è una decisione di Patrizio.

### Correzione dello stesso giorno: su Made non c'era niente da rimettere in pari

Poche ore dopo quel controllo, leggendo il `CLAUDE.md` aggiornato: **il 03/11/2026
Patrizio ha deciso che i tenant diventano due, NZ e Zago** («non sviluppiamo più
per tre tenant ma per due»), e Made non riceve più modifiche al database. Quindi
Made ferma alla `20261102_335` non è una migration persa: è la decisione, scritta
nel file lo stesso giorno in cui si è fermata. Il mio allarme di stamattina era
mezzo falso, e la parte vera era solo Zago.

**Zago, invece, è ora in pari.** Con Patrizio presente:

- la **333** applicata (guardia sulle proposte riscritte). Al primo invio avevo
  riscritto a mano il corpo della funzione e si era perso un commento: un secondo
  passaggio ha riallineato il testo al carattere. Da qui una regola pratica: il
  testo di una funzione non si riscrive, **si copia da `pg_get_functiondef`** del
  tenant di riferimento;
- trovata e chiusa l'ultima differenza, che era **una riga di commento** dentro
  `fn_cash_closing_compute` (migration 369, patch sulla definizione viva con
  verifica dell'md5). Codice identico riga per riga: nessun effetto sulle chiusure
  di cassa.

Esito: NZ e Zago **323 funzioni, impronta `6069f016ed2d6816ac21488f1834f691`**.

Il salto da 321 a 323 nel giro di qualche ora non è un mistero e vale spiegarlo,
perché il revisore se n'è accorto prima di me: mentre lavoravo, un'altra sessione
ha aggiunto `dipendenti_demo_ids` e `richieste_ferie_demo_ids` (i dati finti della
prova a Roma Soratte), e le ha messe **su entrambi** i tenant. È il
comportamento sano: il numero sale insieme, l'impronta resta uguale.
Su Zago la prova sul vivo della 333 non si è potuta rifare, perché `bank_transactions`
è ancora vuota: vale quella fatta su NZ il 02/11, con il testo identico al carattere.

Il giro settimanale ora confronta **due** tenant, e nel suo testo c'è scritto che
Made indietro non è un allarme: così il prossimo lunedì non si rincorre un fantasma.
Il controllo di parità, che era il punto 7, nel giro riscritto è il **punto 8**: i
riferimenti al «punto 7» nelle sezioni di ottobre restano come cronaca.

---

## Il controllo del 16/11/2026: la coda delle proposte si è svuotata da sé

Otto giri riusciti dal 9 al 16 novembre, fra 160 e 179 secondi. Cinquantotto
agganci applicati, e il numero che racconta la settimana è un altro: **le proposte
`to_confirm` ancora aperte sono due.** Letto sul database nei controlli precedenti:
190 righe per 110 coppie il 02/11, 106 il 09/11 (conteggi presi allora con
`count(*) FILTER (WHERE status = 'to_confirm')`, non riportati in quelle sezioni).

Il merito è delle due metà che si sono incontrate: la **guardia 333** non lascia
riscrivere una proposta già in elenco, e i due trigger della migration 360
(`fn_close_proposals_on_bt_reconciled`, `fn_close_proposals_on_payable_closed`)
chiudono da sé quelle superate quando il movimento si riconcilia o la fattura si
chiude. La 360 le chiudeva come `rejected`; la **361** ha dato loro uno stato
proprio, `superseded`, che è quello che si legge adesso. Questa settimana hanno
chiuso 41 righe, 183 in tutto. Nessuno ha dovuto spuntare niente a mano.

### I cinquantotto agganci

Ventisette dal ramo della distinta, sette con il numero di fattura in causale, sei
dagli effetti ritirati, sei dalla distinta di rimborso, cinque a mano, tre di solo
aggancio su fatture già pagate, due per data con fornitore e importo, uno da
addebito diretto cumulativo, uno fuzzy confermato.

Dei ventisette della distinta, **quattro avevano gemelle aperte dello stesso
importo** (F&B Florence 230,00 con due, GRUPPO SERVIZI 315,00, LA SCOPA MAGICA
370,00, ZUCCHETTI 297,27). Interrogando `payable_in_distinta_for_movement` sulle
gemelle, come dice il punto 3 del giro (e nella versione di oggi, che la migration
390 ha riscritto per escludere le disposizioni di rimborso): **nessuna era in
distinta**. Candidato
unico, agganci corretti. Fra queste c'è GRUPPO SERVIZI V070012604509, che la
settimana scorsa era la gemella non disposta: pagata a sua volta, al suo turno.

### Il ramo nuovo che vale la pena conoscere

«**distinta di rimborso a Lorenzo Ceni**»: un bonifico da 136,78 a chi ha
anticipato di tasca propria, spalmato su sei fatture di sei fornitori diversi
(GIFET due volte, B&B Hotels, PEPPI, Ristorante dell'Autista, S&J Capital). La
somma delle sei fa 136,78 esatti, e la causale nomina la persona e alcuni numeri di
fattura. È lo stesso principio dei cumulativi ENEGAN: quando il documento porta la
prova, l'aggancio non è un'ipotesi.

Un caso solo merita una riga di cautela, e sta in piedi comunque: GIOVANNI
FARINELLI 519 da 60,00, bonifico CBI anonimo da 60,50, era nata come proposta
ambigua («più candidati»). La fattura era **già pagata**, quindi la conferma ha
collegato il movimento senza toccare gli importi: anche se il centesimo fosse
andato sulla gemella sbagliata, nello Scadenzario non cambia nulla.

Controllo d'insieme sulle 58 fatture toccate: zero pagate più del dovuto, zero
residui negativi, zero incoerenze di stato.

### Parità

NZ e Zago: **396 funzioni, impronta `4953024a5293e2e246dc61690cc1f9ee`**, identica.
Il 09/11 erano 323: settantatré funzioni in più in una settimana, arrivate su
entrambi insieme. Made resta fuori dal confronto per la decisione del 03/11.

---

## Il controllo del 23/11/2026: il motore ha rifatto un aggancio che Patrizio aveva annullato

Sette giri riusciti dal 16 al 23 novembre, fra 48 e 161 secondi, nessun errore
su nessun job del cron. Quindici agganci applicati, tre proposte chiuse come
`superseded`, e le `to_confirm` ancora aperte restano **due**, le stesse della
settimana scorsa. Controllo d'insieme sulle quindici fatture toccate: zero
pagate più del dovuto, zero residui negativi, zero stati incoerenti.

Quattordici agganci su quindici sono a posto, e si spiegano in una riga:

- cinque **a mano** (Ghezzi Marco con il numero fattura in causale; le quattro
  Valdichiana Propco dei due SDD cumulativi da 36.541,42, dove 27.159,16 +
  9.382,26 fa la cifra esatta);
- uno con il **numero di fattura in causale** (IP PLUS 9601539612);
- **sette NEXI** dal ramo della 438, gli addebiti SDD con 1,00 di commissione
  MPS. Qui c'è una cosa che vale saperla: le sette fatture 3637624-3637630 sono
  tutte da 25,62, stesso fornitore, stessa scadenza, e ognuna delle sette
  causali porta in coda un numero che è uno dei sette numeri di fattura. Le
  coppie che ne sono uscite sono una permutazione: solo la 3637627 è finita sul
  movimento che la nomina. **Non è un errore**, è esattamente quello che la 438
  dichiara di fare: più candidati vanno bene «solo se sono intercambiabili
  (stesso fornitore, importo e scadenza)», e sette fatture identiche lo sono.
  Nello Scadenzario non cambia niente: tutte e sette pagate, residuo zero;
- uno **Torino Fashion Village** con «FATT. EMESSE 9/2084» in causale.

### Il quindicesimo: un aggancio annullato che è tornato da solo

Mercoledì 19/11 Patrizio ha annullato l'aggancio fra la fattura **UNICOOP
Firenze 044/000009** (250,00, scadenza 02/01/2026) e l'**addebito SDD del
06/03/2026 da 251,22**, scrivendo il motivo sulla fattura: quell'addebito è un
rimborso tax free **Global Blue**, e la spesa UNICOOP era stata pagata con la
carta BCC *3145 il 02/01/2026, come dice l'estratto carta di gennaio.

**Giovedì 20/11 alle 05:45 il giro notturno l'ha rifatto.** Stessa coppia,
stessa nota, come se niente fosse. È il punto 4 del giro settimanale preso in
parola («annullare a mano non serve, perché la notte dopo il motore rifà lo
stesso aggancio»): questa volta è successo davvero, e si vede nel log, dove la
riga del 25/07 è `rejected` con la nota del 19/11 e quella del 20/11 è
`applied`.

Due difetti, non uno.

**Primo: il nome del fornitore confermato da una città.** Il ramo
`rerun_bijective_reconciliation` chiede che il fornitore sia nominato in
causale, e lo verifica con `supplier_confirmed_in_text`, che accetta qualsiasi
parola del nome lunga almeno quattro lettere e fuori dalla lista delle parole
di contorno. Delle nove parole di «UNICOOP FIRENZE SOC.COOP.A MUTUAL.
PREV.ISCR.ALBO A104272(CAT.CONSUMO)» l'unica che compare nella causale è
**FIRENZE**, e ci compare perché è la città stampata sul documento tax free
(«... 50129 FIRENZE Incl. VAT 0.00»). Misurato: `supplier_confirmed_in_text`
su quella coppia risponde `true`, e il solo token che la fa rispondere così è
`firenze`.

La correzione **non** è allungare la lista delle parole da ignorare. Ci sono
fornitori che si chiamano con un luogo: Torino Fashion Village, Valdichiana
Propco (dove «propco» è già fra le parole di contorno, quindi resterebbe solo
«valdichiana»). Metterli in lista li renderebbe invisibili al motore.

La correzione è leggere il documento. Quando la causale nomina un beneficiario
esplicito («A FAVORE …»), quello è chi ha preso i soldi e deve essere il
fornitore della fattura: migration **444**, con `beneficiario_in_causale` e
`beneficiario_coerente`, dentro il solo ramo debole e con una via d'uscita per
chi ha una prova più forte (il numero di questa fattura citato in causale).

**Secondo: nessuno diceva al motore che una persona aveva deciso.** Serviva un
posto dove la decisione resta scritta: migration **443**,
`reconciliation_coppie_escluse`. Chi annulla un abbinamento
(`undo_reconcile_movement`) mette la coppia in elenco, con il motivo e la data;
`reconcile_movement` non la riconcilia più; i due rami che hanno sbagliato la
saltano fra i candidati.

E non è successo solo il 20 novembre. Contando sul log tutte le coppie
**annullate a mano** e poi rifatte dal motore, sono **due**:

- **05/09/2026**, GRUPPO SERVIZI ASSOCIATI V070012600909 da 315,00: annullata il
  5 settembre, rifatta il 6 dal ramo del **flusso CBI anonimo**
  (`try_match_amount_bank_transaction`). Il criterio di quel ramo però regge:
  movimento -316,75 = 315,00 di bonifico più 1,75 di commissioni dichiarate in
  causale, netto esatto e candidato unico. Quindi l'aggancio **resta**, com'è
  giusto (punto 4 del giro: se il criterio è difendibile non si annulla a mano);
  da oggi, se qualcuno lo esclude, non torna.
- **20/11/2026**, UNICOOP, dal ramo «abbinamento per data».

Due casi, due rami, e sono esattamente i due che la 443 chiude.

**Cosa la 443 non copre, scritto perché non se ne perda memoria.** Le funzioni
del motore che scrivono un aggancio (`INSERT INTO reconciliation_log`) sono
**dodici**, non una: a parte `reconcile_movement` e i due rami di sopra restano
fuori `reconcile_movement_group`, `try_match_bank_transaction` (che però ha già
il suo controllo sulle righe `rejected`), distinte, gruppi, numeri citati,
effetti ritirati, RiBa, rimborsi e somme SDD. La prima stesura della migration
diceva che passavano tutti da `reconcile_movement`: **falso**, e l'ha trovato il
revisore del database. Verificato sul vivo con una query su `pg_get_functiondef`.
In quei nove rami, oggi, un aggancio annullato a mano non è mai tornato, e quasi
tutti nascono da un documento, dove l'identità non è indovinata: ci si metterà il
controllo a parte, misurando un ramo alla volta.

### Due misure prima di scrivere il codice, e due cose imparate

**Niente backfill delle righe `rejected`.** Nel log ce ne sono 638, su 466
coppie, e 39 coppie sono già state «annullate e poi riapplicate» nello storico.
Sembra la lista pronta da travasare nell'elenco delle escluse, e sarebbe
sbagliato: la maggioranza di quelle righe sono proposte che il motore ha chiuso
da sé (prima della 361 le superate si chiudevano come `rejected`, non come
`superseded`). Leggerle come decisioni di persone bloccherebbe agganci giusti.
L'elenco parte vuoto e si riempie da oggi; l'unica riga di partenza è UNICOOP,
che è una decisione documentata (NZ_ONLY 445).

**«Non dichiarato» non è «un altro».** La prima stesura della regola del
beneficiario rifiutava tre agganci storici del ramo. Guardandoli uno per uno:
UNICOOP era l'errore; A. & C. GROUP del 23/07 passa perché ha il numero di
fattura in causale; e **GABRIEL IOSUB del 25/07 aveva «A FAVORE DI N.D.»**,
cioè la banca non ha scritto il beneficiario. Trattare quel N.D. come «un
beneficiario diverso» avrebbe rotto tutti gli agganci del flusso CBI anonimo di
MPS, che è una famiglia intera. Da qui il riconoscimento di `N.D.`,
`NOTPROVIDED` e `NON DISPONIBILE` dentro `beneficiario_in_causale`: lì il
beneficiario manca, e chi non sa non si pronuncia. Con questo, la regola
rifiuta **una sola** riga in tutto lo storico: l'aggancio sbagliato.

Terza cosa, tecnica ma costosa: in PostgreSQL **la preferenza di tutta
l'espressione regolare la decide il primo quantificatore**. Un `(?:DI[: ]*)?`
davanti a `(.{3,60}?)` rende greedy anche il secondo, e il beneficiario usciva
come «GLOBAL BLUE ITALIA SRL CODICE MANDATO ITA145205C». Il taglio si fa in due
passi, non con una regex sola.

**Quarta, e la più importante: «c'è un utente dietro» non vuol dire «una persona
ha deciso».** La prima stesura della 443 riammetteva la coppia quando
`auth.uid()` non era nullo. Sembra ragionevole e invece è un buco: chi carica un
estratto conto da ImportHub lancia `rerun_reconciliation` **col proprio token**,
quindi un giro di massa sarebbe passato per una decisione consapevole e avrebbe
cancellato l'esclusione. Trovato da due revisori su tre, verificato sul codice
(`ImportHub.tsx`, `runReconciliationAfterBankImport`). Il segnale deve venire dal
**gesto**, non dall'utente: `reconcile_movement` ferma la coppia esclusa
chiunque chiami, e per rifarla a mano si passa da `riammetti_coppia`, che è un
gesto esplicito su quella coppia e su quella sola. In Riconciliazione il pulsante
dell'abbinamento manuale lo chiede («questo abbinamento era stato escluso a mano:
vuoi rifarlo adesso?»), mentre la conferma in blocco salta le coppie escluse e lo
dice nel riepilogo.

### Applicato e verificato sul vivo

443, 444 su NZ e Zago, NZ_ONLY 445 su NZ. Dopo l'applicazione, sulle righe vere
della coppia UNICOOP:

- la fattura non ha più il movimento agganciato, e resta **pagata** il
  02/01/2026 con 250,00 e residuo zero: lo stacco non ha riaperto niente;
- il movimento del 06/03/2026 è tornato libero, pronto per il rimborso tax free
  a cui appartiene;
- le due righe di log sono entrambe `rejected`;
- la coppia è fra le escluse, con il motivo di Patrizio scritto dentro;
- e i due blocchi reggono insieme: `coppia_esclusa` dà `true`,
  `beneficiario_coerente` dà `false` e il numero di fattura non è citato. Il
  motore non ha più nessuna strada per rifarlo.

E una verifica che vale come regola, perché ha trovato una cosa vera: dopo
l'applicazione ho confrontato **al byte** il corpo delle funzioni nuove
(`pg_proc.prosrc`) con il testo nel repo. Tre uguali, due no: in
`escludi_coppia` e `riammetti_coppia` il database aveva 191 e 207 caratteri in
meno, cioè due blocchi di commento che il file ha e che si sono persi quando ho
ribattuto la migration nella chiamata di applicazione. Codice identico,
comportamento identico, ma il file non raccontava più il vivo: lo stesso
inciampo del 09/11 con la 333. La **migration 446** lo ha rimesso a posto,
generata copiando i due corpi dal 443 senza passare da una tastiera, e ora i
cinque corpi combaciano al byte su NZ e Zago. Da qui in avanti, quando una
migration crea o riscrive una funzione, il confronto `md5(prosrc)` fra repo e
vivo è parte del lavoro, non un extra.

Una lezione in più, arrivata dal database: **`payables.cash_movement_id` è una
colonna generata** (`GENERATED ALWAYS AS bank_transaction_id`). La 445 provava
ad azzerarla assieme al movimento e Postgres ha risposto «can only be updated to
DEFAULT», tirando indietro la transazione intera senza lasciare niente a metà.
Ecco anche perché nelle 927 righe valorizzate era sempre uguale a
`bank_transaction_id`: non poteva essere altrimenti, e la mia misura di prima
leggeva una conseguenza, non una coincidenza.

### Parità

NZ e Zago, prima del lavoro di oggi: **430 funzioni, impronta
`cccf3503a63c2e384eb394a7a71c3d11`**. Dopo le tre migration: **435 funzioni,
impronta `e636b35ba6fef0aa8185f736973e12f6`**, identica sui due tenant. Il 16/11
erano 396. Made resta fuori dal confronto per la decisione del 03/11.

---

## Il controllo del 30/11/2026: una distinta non si paga col POS

Sette giri su sette riusciti, tutti fra 50 e 52 secondi (la settimana prima
andavano da 48 a 161: adesso il tempo è stabile). Zero esecuzioni non riuscite
su **7.382** giri di tutti i job del cron. Undici agganci applicati, due
proposte da confermare, zero anomalie sulle undici fatture toccate.

**La guardia della settimana scorsa tiene.** UNICOOP 044/000009 è ancora fra le
coppie escluse, senza movimento agganciato e con zero righe di log `applied`: per
sette notti di fila il motore non l'ha rifatta. Era il punto della 443, e
funziona.

Dieci agganci su undici sono solidi, e si leggono in una riga ciascuno:
UnipolTech col numero di fattura in causale; Futura Immobiliare dal ramo della
distinta, dove 199,93 è 1.108,69 meno la nota di credito da 908,76, esatto; tre
dall'estratto della carta BCC di settembre (ramo R27); cinque Enegan dal
cumulativo, coi numeri scritti in causale e la somma che fa 1.814,36 al
centesimo, più 1,00 di commissione MPS.

### L'undicesimo: un POS a Figline per una fattura di Ariccia

Il 26/11 il motore ha chiuso la **pro forma 247/2026 di DST ITALIA AMF**
(231,80, assistenza annua sul registratore Epson) contro un **pagamento col POS
della carta \*453** fatto il 20/11 a Figline Valdarno da **230,94**.

Tre fatti dicono che è sbagliato, e nessuno è un'opinione:

- **DST ITALIA AMF ha sede ad Ariccia (RM) e in anagrafica si paga con
  bonifico.** Non incassa da un POS a Figline Valdarno.
- **Quella fattura era in distinta dal 05/11** sulla BCC Valdarno, a saldo, per
  231,80. Un bonifico da 231,80 su quel conto a novembre **non c'è**: il
  pagamento vero deve ancora arrivare, e intanto la fattura risultava pagata.
- **Gli importi non combaciano**: 231,80 contro 230,94. Nello stesso esercente
  c'è un altro acquisto con la stessa carta il 12/11 da 172,99: sono spese di
  negozio.

**Da dove nasce.** In `try_match_bank_transaction` l'identità del fornitore si
stabilisce in tre modi: il nome in causale, il numero di fattura in causale, o
`v_disp_hit`, cioè «questa fattura è stata disposta in distinta su questa banca
in queste date». Il terzo dà anche 25 punti. Su quel movimento è stato l'unico ad
accendersi: nome 0,95, numero 0, importo 48,14, bonus banca 10, distinta 25,
totale 84,09, sopra la soglia di 80 che fa chiudere da sé.

Per un bonifico il ragionamento è sano, ed è lo stesso che lo stesso giorno ha
agganciato bene Futura Immobiliare. Ma **una distinta si paga per bonifico, RiBa
o MAV, mai col POS di una carta**: la distinta prova che la fattura è stata messa
in pagamento, non che QUEL movimento sia il suo pagamento. Su un movimento di
carta quella prova non vale, quindi la **485** la spegne: né identità né
punteggio. Senza i 25 punti un caso come questo scende a 59 e diventa una
proposta da confermare, cioè la decisione torna a una persona.

**Il regex, stretto dopo un rilievo.** Le tre forme si cercano col confine di
parola (`OPERAZIONE POS\y`), non con la sottostringa: così «OPERAZIONE POSTALE»
non viene preso, mentre «Operazione POS ... POSTE ITALIANE» (un pagamento di
carta vero, fatto alle Poste) sì. Nei dati di oggi non cambiava niente, lo ha
confermato il conteggio (179 prima e dopo), ma il commento nel file diceva «si
cercano le forme intere» e il codice non lo faceva: tenere d'accordo il commento
e il codice è parte del lavoro.

**Misura prima di toccare il motore.** Pagamenti con carta in tutta la storia di
NZ: **179**. Di questi 34 hanno una fattura agganciata, e **uno solo** era in
distinta su quella banca in quelle date: l'errore del 26/11. Tutti gli altri
hanno il nome del fornitore in causale e l'importo esatto al centesimo (DA YONG,
I' BIKKE, PRATESI, ANTICA CANTINA, SCARF, AREADOCKS, TRENITALIA, UNICOOP), o li
ha messi una persona, o sono chiusure del go-live. Su Zago i pagamenti con carta
sono zero. Quindi la regola nuova toglie l'aggancio sbagliato e non ne tocca
nessun altro.

**Come si riconosce un pagamento di carta**, senza inventare niente: le tre forme
che le banche usano nei dati veri, «Operazione POS» (BCC), «PAGAMENTO TRAMITE
POS» e «PAG.POS» (MPS). Si cercano per intero, perché *IMPOSTE*, *DISPOSIZIONE*
e *COMPETENZE* hanno «POS» dentro e non sono pagamenti di carta: con un `~ 'POS'`
ingenuo finivano dentro 218 righe di «Causale…», 213 di «VOSTRA DISPOSIZIONE» e
34 di «IMPOSTE E TASSE». Restano fuori anche l'addebito mensile dell'estratto
carte e la ricarica della prepagata, che sono un'altra cosa.

### Due differenze dalla settimana scorsa, che vale notare

**Qui la fattura non era pagata davvero.** Il 23/11 UNICOOP era pagata con la
carta e si doveva solo staccare il collegamento, lasciando stato e importi
intatti. Questa volta l'ha chiusa il motore: quindi la **486** la riporta
indietro per intero (`amount_paid` 231,80 → 0, data di pagamento via, stato
`pagato` → `scaduto`) e la fattura torna ad aspettare il suo bonifico. La
disposizione del 05/11 non si tocca: è un fatto, e quando il bonifico arriverà il
ramo della distinta lo riconoscerà, come deve.

**`undo_reconcile_movement` non si poteva usare**, e per un motivo in più
rispetto al 23/11: la riga di log ha `applied_amount` NULL (quel ramo non lo
scrive), quindi quella funzione risponde «not_applicable». Lo stacco si fa a
mano, con il controllo dello stato finale dentro la migration.

### Il controllo del byte ha funzionato al primo colpo

La regola nata il 23/11 con la 446 (confrontare `md5(prosrc)` fra repo e vivo
dopo ogni migration che tocca una funzione) oggi è stata applicata subito: il
corpo di `movimento_pagamento_carta` combacia al byte fra file e database su
entrambi i tenant. Nessun commento perso.

### I numeri delle migration, e un errore mio preso dai revisori

Avevo scritto che l'ultimo numero libero era il 470, «dopo il 469». **Falso**:
`main` arriva al **483**, e 470 e 471 erano già di `riscrivi_turni_con_pulizie` e
`pegno_denaro_movimento_banca`, di un'altra sessione. L'avevo guardato con un
`grep` filtrato sui numeri 440-469, che per costruzione non poteva vedere i 47x:
una misura sbagliata dà una risposta sbagliata anche quando il metodo sembra
giusto. Lo hanno visto due revisori su tre, uno con verdetto BLOCCA.

I file sono diventati **485** (la regola) e **486** (lo stacco), perché il 484 è
di una PR aperta, la #937. Il SQL non è stato riapplicato: era già giusto, ha
cambiato solo nome.

**La mappa dei numeri, perché serve.** Le due note datate finite nei dati veri
(in `payables.notes` e in `reconciliation_log.notes` della fattura DST) dicono
«Vedi la migration 470», perché sono state scritte quando il file si chiamava
così. Una nota datata non si ritocca, quindi restano: **470 nelle note = 485 nel
repo**. I commenti dentro il codice del motore, invece, sono stati portati a 485
dalla 485 stessa, così il file racconta il database al carattere.

Su `main` ci sono anche due collisioni più vecchie, di altre sessioni:
`20261123_446` (commenti persi / orari con la chiusura di metà giornata) e
`20261125_466` (avvisi dei turni / festa del patrono). Non rompono niente, perché
i file si applicano per nome, ma rendono confuso il racconto. **Il modo giusto di
leggere l'ultimo numero** è contarli tutti e guardare anche le PR aperte:
`git ls-tree -r --name-only origin/main supabase/migrations/ | grep -oE '_[0-9]{3}_' | sort -n | tail`,
e poi i file delle PR aperte.

### Parità

NZ e Zago: **451 funzioni, impronta `542ee752670c4f9f92967fc912a55c55`**,
identica. Il 23/11 erano 435, il 16/11 396. Made resta fuori dal confronto.
