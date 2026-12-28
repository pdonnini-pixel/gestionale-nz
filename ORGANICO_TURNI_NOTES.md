# Organico di oggi, turni e piano ferie: note di dominio

> **Regole granitiche (CLAUDE.md, 20/10/2026)**: il fabbisogno viene SEMPRE dal traffico MODA e dalle persone che ci sono, anche nelle simulazioni e nelle misure fatte in sessione; il turno minimo nella giornata e' di 4 ore e si cambia solo nelle «Regole dei turni» del negozio.

Da leggere prima di toccare le schede «Organico di oggi» e «Turni» di Dipendenti, il «Piano ferie»,
le tabelle `employee_events`, `outlet_opening_hours`, `outlet_staffing_needs`, `outlet_special_days`,
`outlet_shift_rules`, `shifts`, o le librerie `src/lib/organico.ts` e `src/lib/turni.ts`.
Fissato il 19/10/2026 (richiesta di Patrizio, migration 315).

## Il principio

L'anagrafica dei dipendenti è la fotografia dell'ultimo documento dello studio paghe e resta il dato
vero (regola «documenti dello studio paghe = dato vero», CLAUDE.md). Fra un documento e l'altro chi
tiene l'organico **segna i cambiamenti** (`employee_events`): maternità, proroga, non rinnovo,
licenziamento o dimissioni, cambio d'orario o di negozio, passaggio a indeterminato, rientro,
assunzione. **La scheda della persona non si modifica**: l'organico di una data è la scheda più i
cambiamenti fino a quella data (`personaAllaData` in `organico.ts`, funzione pura e testata).

**Dal 30/11/2026 un cambiamento segnato vale subito** (Patrizio, sulla scheda di Francesca Cafferata 40 → 30 ore: «se un operatore cambia si salva chi ha cambiato e quando ma si fa subito», migration 497). Cambio d'orario, cambio di negozio, proroga e passaggio a indeterminato si scrivono sulla scheda al salvataggio (`organico_applica_cambiamento`), con nota datata (chi ha segnato e quando) e il cambiamento passa a `confermato`. I valori di prima restano in `employee_events.scheda_prima`: per le date prima del cambiamento `personaAllaData` e `turni_persona_in_servizio` ripartono da lì. Un cambiamento con data precedente a uno già scritto non riscrive la scheda e resta «da confermare». Un cambiamento scritto non si annulla: si segna quello giusto. Il cambio di negozio non sposta le ripartizioni dei costi (`employee_outlet_allocations`, regola della 335). Assenze, rientri, uscite e assunzioni restano come prima. **L'elenco dello studio non rimette i valori di prima**: se un operatore ha cambiato ore, scadenza o contratto il giorno dell'elenco o dopo, quei campi restano (`proteggiCambiamentiOperatore` in `elencoDipendenti.ts`); un elenco successivo vale, perché porta il contratto nuovo (Patrizio: «si cambia solo quando arriva un cambio contratto o un intervento manuale dell'operatore»). Le proroghe vecchie ancora «da confermare» (Falchi, Ruggeri, Sirani, Varinelli) restano come sono, per scelta di Patrizio.

Da non confondere con l'organico «granitico» di `headcount.ts`: quello conta chi ha un cedolino in un
mese ed è la fonte dei costi e dei confronti fra negozi. Questo dice chi c'è oggi e serve a turni,
ferie e decisioni. Nessuno dei due sostituisce l'altro.

## Chi può fare cosa

- Segnare cambiamenti, aggiungere persone, orari dei negozi, giorni speciali, regole e turni:
  **profili contabilità o superiori** (`super_advisor`, `ceo`, `cfo`, `coo`, `contabile`), funzione
  `organico_puo_scrivere()`. Per questo la voce Dipendenti del menu è aperta anche a `ceo` e `cfo`.
- **Fabbisogno** (persone per fascia) e persone in più dei giorni speciali: **solo il profilo Super Advisor** (su NZ Patrizio e Lilian, che deve avere le stesse facoltà: Patrizio 19/10/2026)
  (`super_advisor`), funzione `organico_puo_decidere_fabbisogno()` e trigger sui giorni speciali.
- Una persona nuova passa da `organico_nuova_persona()` (RPC con controllo del ruolo): la policy di
  `employees` resta com'era (scrivono solo super_advisor e contabile).

Verificato il 19/10/2026 su NZ con i profili veri, in una transazione annullata: Veronica (contabile)
segna cambiamenti, orari e persone nuove ma non il fabbisogno; Denise (viewer) legge e non scrive;
Patrizio scrive il fabbisogno.

## Niente si cancella

- Un cambiamento non si cancella (trigger): si annulla, `stato = annullato`, con il motivo.
- Un turno messo a mano o pubblicato non si cancella (trigger): si annulla con il motivo. Si cancellano
  solo le **proposte del sistema in bozza**, che il ricalcolo rifà.
- Segnando un'assenza o un'uscita, i turni dopo quella data si tolgono con la stessa regola. Le ferie
  già approvate non si toccano: la modale avvisa che vanno ritirate dalla richiesta.

## Correggere un errore e negozio sempre assegnato (migration 334-336, 02/11/2026)

- **«Correggi»** sulla riga di Organico di oggi (`CorreggiPersona.tsx`, `organico_correggi_persona`) corregge un errore di inserimento, non registra un cambiamento. Nome, cognome e livello per tutti; negozio, contratto, ore, inizio e scadenza solo finché l'assunzione segnata è `da_confermare`, insieme su scheda, assunzione e ripartizione. Nota datata in coda alla scheda. Nata da Angelini (livello sbagliato da Veronica).
- **Il negozio sta in due posti**: `employees.outlet_id` (Organico, turni, ferie) ed `employee_outlet_allocations` (gruppi di Dipendenti, costi per outlet). Regola di Patrizio: **nessuno resta senza negozio**. Il trigger `trg_employees_ripartizione_da_negozio` (335, 3 tenant) crea la ripartizione al 100% quando una persona ha il negozio nella scheda e nessuna ripartizione; non sposta mai una ripartizione esistente, perché cambierebbe il negozio dei costi già registrati.
- Recupero NZ (`NZ_ONLY_20261102_336`): le 6 persone entrate da Organico senza ripartizione (5 Roma Soratte, Caprioli Paganini Brugnato come da scheda). Nessuna aveva cedolini o costi.
- **Zago** ha 12 persone senza ripartizione, non recuperate: i costi del personale passerebbero da «non attribuiti» ai negozi. Da decidere con Patrizio. Il trigger le sistema una per una appena se ne tocca il negozio nella scheda.

## Una sola scheda «Organico» (Patrizio, 03/11/2026)

Le schede «Organico» (anagrafica + netti del mese) e «Organico di oggi» sono unite in una sola, «Organico» (`?view=oggi`, `OrganicoOggi.tsx`; `?view=organico` porta lì).
- Elenco per negozio dello stato a una data; matricola sotto il nome; il nome apre la scheda del dipendente (`SchedaDipendenteModal`) con Modifica, Ripartizione, Cessa / Riattiva.
- Un solo «Modifica» (`CorreggiPersona`): per chi aspetta lo studio passa per l'assunzione; per gli altri nome, cognome e livello, più «Tutti i dati dell'anagrafica» (`EmployeeFormModal`) per Super Advisor e Contabilità.
- Un solo «Aggiungi una persona»: anche il pulsante «Dipendente» in testata apre quello di Organico.
- Netti, costi, caricamento del cedolino PDF e amministratori: «Costi & cedolini». «Elenco dello studio»: dentro «Confronto con lo studio».
- Ripartizione, cessa, riattiva, tutti i dati ed elenco dello studio solo per i ruoli che scrivono `employees` (RLS: super_advisor, contabile).

## Il confronto con lo studio

`organico_riconcilia()` (chiamata all'apertura della scheda) chiude da sola i cambiamenti che
l'anagrafica, aggiornata dai documenti dello studio, riporta uguali: ore, scadenza, cessazione,
indeterminato, negozio. Un'assunzione si chiude con il primo cedolino. **Assenze lunghe e rientri non
compaiono in nessun documento letto dal gestionale**: si confermano a mano («Lo studio l'ha
registrato»). Quando lo studio dice altro, «Vale lo studio» annulla il cambiamento.

Sotto c'è l'ultimo mese di cedolini contro l'organico (`confrontaConCedolini`): chi è pagato ma fuori
organico, chi è in organico tutto il mese senza busta. Chi entra o esce nel mese e chi è assente non
sono anomalie. Le ore pianificate nei turni **non** si confrontano con le ore pagate: i cedolini letti
dal gestionale non portano le ore. Se un giorno lo studio manda le ore lavorate (o si legge il file
presenze di People Smart), il confronto si aggiunge lì.

## La proposta dei turni (`turni.ts`)

Regola semplice e leggibile, non un ottimizzatore:
1. per ogni mezz'ora servono le persone del fabbisogno (fasce del giorno tipo, giorno speciale che
   vince, persone in più sommate);
2. si copre prima il buco più grande, dando il turno a chi ha la quota più alta di ore di contratto
   ancora libere; la lunghezza del turno è quella giusta per le ore di contratto della persona (fino al
   massimo delle regole; il turno minimo non è una regola, Patrizio 19/10/2026: vincola e basta.
   Resta solo il limite tecnico di un'ora), con la pausa: 30 minuti da 6 ore lavorate e un'ora da 8 dal 21/10/2026 (migration 325), in aggiunta alle ore (Patrizio
   20/10/2026: «6 + 30 minuti e 8 + 30 minuti e non -», migration 318; la 317 del 19/10 prevedeva
   un'ora da 8); se il turno con la pausa non sta nella
   giornata si accorcia di mezz'ora alla volta;
3. le ore di contratto che avanzano vanno nei giorni e nelle fasce dove serve di più;
4. quello che non si riesce a coprire si dice (scoperture), senza inventare persone.

Mai oltre le ore di contratto, un turno al giorno, mai oltre i giorni di lavoro consentiti. Chi è
assente, scaduto, non ancora assunto, in un altro negozio o in ferie approvate a giornata intera quel
giorno non è disponibile. I contratti a chiamata (nessun orario fisso) restano fuori dalla proposta.

Un caso utile da ricordare (test): 2 persone dalle 10 alle 20 con turni da 8 ore più la mezz'ora di pausa
richiedono 4 turni al giorno (due aprono, due chiudono). Quattro persone a 40 ore non bastano anche se
le ore totali sì: la proposta usa comunque tutte le loro ore e dice dove manca qualcuno.

## Rinnovi e trasformazioni con orario diverso (migration 316)

Una proroga o un passaggio a indeterminato possono portare più o meno ore: il cambiamento porta
`ore_settimanali`, che valgono dal suo `data_dal` (la nuova scadenza invece vale subito). Si scrive
solo se diversa dalle ore di oggi. `organico_riconcilia` chiude la proroga (o la trasformazione) solo
quando l'anagrafica riporta anche le ore.

## Orari e fabbisogno stimati dai dati (migration 316, `stimaNegozio.ts`)

Per non partire da pagine vuote. Fonti misurate il 19/10/2026 sulle chiusure di cassa di NZ da
settembre: la cassa si conferma a fine giornata, alle 20 quasi ovunque e alle 21 a Valmontone il
sabato e la domenica; l'incasso del weekend è 3-5 volte quello dei feriali.
- Chiusura = mediana dell'ora di conferma (ora di Roma), arrotondata alla mezz'ora prima.
- Apertura = 10:00 standard: **nessun dato la registra**, e la spiegazione lo dice.
- Persone = ore di contratto del negozio distribuite sui giorni con peso √incasso medio, per difetto,
  almeno una, e mai più di metà delle persone in servizio se la giornata è più lunga di un turno
  (8 ore + mezz'ora di pausa): per avere k persone tutto il giorno servono k che aprono e k che chiudono.
- Si salva con `origine = 'stima'`; il salvataggio da una persona la rende `manuale`. Lo stimato è
  azzurro in pagina. La stima di massa scrive solo nei negozi senza dati e salta quelli senza chiusure
  di cassa (sede, Roma prima dell'apertura).

Prova a secco del 19/10/2026 su NZ (organico di oggi, settimana tipo): con la stima la proposta dei
turni copre tutto in Valdichiana, Palmanova, Franciacorta, Barberino, Torino e Brugnato; a Valmontone
resta scoperta l'ultima ora del weekend (20-21). Sede e Roma non hanno chiusure: si inseriscono a mano.

## Il piano ferie

Saldi dal tabulato dello studio (`v_leave_disponibilita`, vedi `PIANO_FERIE_NOTES.md`): il gestionale
non ricalcola la maturazione. In più incrocia ferie chieste e approvate con il fabbisogno del negozio e
dice i giorni in cui resterebbero meno persone di quelle che servono.

## Applicazione sui tenant

La migration 315 è stata applicata via connettore su NZ, Made e Zago a blocchi e **senza le righe
`DROP ... IF EXISTS`**: il connettore chiede conferma per ogni `DROP` o `DELETE` (anche dentro il
testo di una funzione) e va in timeout. Per le prossime migration: niente `DROP` nelle tabelle nuove,
blocchi piccoli.

## Specifica della fase 2 (decisa da Patrizio il 19/10/2026, non ancora costruita)

Nata dal confronto con il documento di Lilian «Turni outlet New Zago: specifiche per il gestionale»
(19/10/2026) e dalle risposte di Patrizio dello stesso giorno. Qui c'è **cosa** deve fare il gestionale;
il codice non c'è ancora. Prima di costruire un pezzo, rileggere questa sezione.

### L'obiettivo

Le ore di contratto si pagano comunque. Ogni settimana, per ogni persona:
**ore di contratto = ore lavorate + ferie e permessi goduti + festività.**
Ottimizzare vuol dire mettere le ore lavorate dove il negozio ne ha bisogno; le ore che avanzano nei
periodi tranquilli diventano ferie e permessi. Nei picchi niente ferie, e dove le persone non bastano
il gestionale lo dice.

### Orizzonte e ritmo

- Calendari per **tutti i negozi fino al 31/12/2027** (Forte dei Marmi escluso: non è un negozio NZ).
- La pianificazione è **mensile**, ma l'operatore deve poter generare o rigenerare i turni di qualunque
  periodo **in qualsiasi momento**. Turni messi a mano e pubblicati restano protetti, come oggi.
- Due livelli di calcolo: un piano settimanale di capacità (ore necessarie, ore di contratto, settimane
  di ferie, rinforzi) per tutto l'orizzonte, e i turni giorno per giorno generati come bozza e
  ricalcolati quando cambia organico, fabbisogno o ferie.

### Il calendario dei giorni

Per ogni negozio e giorno: aperto o chiuso, orario, tipo di giorno (feriale, sabato, domenica con la
stagione del mese; festivo aperto; giorno di punta; chiusura). Festività 2027: 01/01, 06/01, Pasqua
28/03 e Pasquetta 29/03, 25/04, 01/05, 02/06, 15/08, 01/11, 08/12, 25-26/12. Punte da Lilian: weekend
del Black Friday (2027: venerdì 26/11), 8/12, Ognissanti, feriali fra Natale e Capodanno, eventi dei
village, avvio dei saldi. Date dei saldi per regione ed eventi vanno confermati: fino ad allora sono
ipotesi e lo dicono.

### Il fabbisogno

- Fonte principale: il **report MODA «Conversion Rate»** (ingressi, scontrini, valore per ora). Va
  costruita la zona di caricamento (regola fissa dei caricamenti). Per fascia: ingressi medi diviso la
  soglia di affollamento del negozio (ingressi per addetto all'ora oltre cui la conversione cala),
  arrotondato, almeno una persona. Profilo per tipo di giorno e mese; i giorni di punta prendono gli
  ingressi dello stesso giorno dell'anno prima. Soglia ricalcolata ogni mese.
- Ordine delle fonti: decisione della direzione > MODA > stima dagli incassi > standard.
- Si salva il fabbisogno **vero** (codice S di Lilian), non quello ridotto alle ore disponibili (A): lo
  scoperto si mostra, non si nasconde.
- **Chi è in pausa non conta come presente**: la copertura deve reggere con le pause sfalsate. **Fatto
  il 20/10/2026**: `collocaPause()` in `turni.ts` mette ogni pausa dopo almeno due ore di lavoro e prima
  delle ultime due, nella mezz'ora in cui toglie meno rispetto al fabbisogno; `copertura()` sottrae chi
  è in pausa, la proposta ricalcola le pause a ogni turno aggiunto, la pagina mostra la pausa con inizio e fine («pausa 13:00-13:30»).
  Le pause non si salvano: sono deterministiche e si ricalcolano dai turni.
- Servono: fabbisogno per periodo (oggi una sola settimana tipo) e giorni speciali con le proprie fasce
  (oggi solo «persone in più» su tutta la giornata).
- Roma non ha storia: parte dal profilo di un negozio simile.
- **Caricati su NZ il 20/10/2026** (solo dati, nessuno schema): orari 10-20 di tutti i giorni e
  fabbisogno della settimana tipo di ottobre-novembre per Brugnato, Valmontone, Barberino, Palmanova,
  Franciacorta, più la proposta di settembre per Valdichiana e Torino; `origine = 'stima'` finché la
  direzione non conferma. Numeri S di Lilian; dove esiste solo il numero A (feriali lun-gio e sabato di
  Barberino) si è usato quello. Brugnato feriali: la S (2 persone 13-17), non la A (14-16). Giorni
  speciali: 25/12 e 01/01 chiusi ovunque, 26/12 chiusi Brugnato e Barberino, 24 e 31/12 chiusura alle
  18 a Valmontone, Barberino, Palmanova, Franciacorta. Valmontone nel weekend resta 10-20 come nel
  documento, anche se cassa e ingressi dicono 21: da confermare. Sede e Roma senza orari.

### I turni

- **La durata del turno segue le ore settimanali disponibili** della persona (nessun menu fisso di
  durate; le 7 ore sono ammesse). Massimo 8 ore lavorate, un turno al giorno, pause 30' da 6 ore e
  un'ora da 8, nessun turno minimo (resta il limite tecnico di un'ora).
- Vincoli da aggiungere: massimo giorni lavorati per persona, «solo sabato e domenica», persona che
  lavora in più negozi (Elisa Manescalchi un giorno a settimana fuori Barberino), massimo 6 giorni
  consecutivi a cavallo fra due settimane, rotazione equa di sabati e domeniche liberi.
- **Rinforzi nei picchi**: prima con il personale **dello stesso negozio** (spostando ore fra le sue
  persone), poi straordinari. **Niente prestiti fra negozi**: sono troppo lontani fra loro (Patrizio,
  19/10/2026). Le persone a chiamata sono riserva, non base.
- **Ripiego in uso dal 20/10/2026** (`proponiSettimana`): le ore si dividono sui giorni in proporzione al
  fabbisogno (turni lunghi nel weekend, corti nei feriali) e si provano quattro strategie (giorni pieni
  prima o buco più grande; turni pesati o uguali), tenendo quella con meno ore scoperte, pause comprese.
  Misurato sui 7 negozi con il fabbisogno di Lilian: ore scoperte da 89 a 46 a settimana, nessun negozio
  peggiora (Franciacorta da 10,5 a 1; Brugnato resta a 20,5 perché mancano persone: 100 ore contro 114).
- **Solo le ore che servono (20/10/2026)**: dopo la proposta `sfrondaOreInPiu()` accorcia di mezz'ora
  alla volta i turni proposti (mai quelli fissi) e toglie quelli inutili finché la copertura del giorno
  non peggiora, partendo da chi ha più ferie e permessi maturati (`saldoOre`, dal tabulato). Le ore di
  contratto che avanzano restano per ferie e permessi e la colonna «Ore» lo dice. Sui 7 negozi: Barberino
  103,5 ore pianificate per 103 necessarie (prima 130), Torino 120,5 per 120, scoperte invariate. Senza
  fabbisogno non si accorcia niente. Le ferie e i permessi approvati in settimana riducono le ore.
  Manca ancora il passo successivo della specifica: trasformare quelle ore in proposte di ferie vere.
- Calcolo: serve un ottimizzatore a numeri interi (come il PuLP/CBC usato da Lilian), non la proposta
  greedy di oggi. Obiettivo: coprire il fabbisogno (penalità più alta nei giorni di punta), non mettere
  ore dove non servono, consumare le ferie in modo equo.

### Le ferie dentro il piano

Vedi `PIANO_FERIE_NOTES.md`, sezione «Fase 4». In breve: saldo dal tabulato più maturazione proiettata
mese per mese, ferie messe nei periodi tranquilli, obiettivo di fine anno = zero sulle ore che
altrimenti verrebbero pagate.

### Dati da chiedere

- Kacorri (Brugnato): la maternità è scritta nella nota del 29/09 ma senza date; servono inizio e
  rientro per segnarla come assenza lunga.
- Report MODA mensili di tutti i negozi, e quelli 2025 di Valdichiana e Torino.
- File presenze mensile di People Smart (lo prepara Veronica per lo studio): darebbe ferie godute,
  malattie e il confronto turni pianificati / ore vere. **Da chiedere più avanti**, non ora (Patrizio,
  19/10/2026).
- Chi chiede cosa: a Veronica solo le date di Kacorri; a Lilian i report MODA e le due domande per lo
  studio (quali ore non godute vengono pagate e quando; regola mensile della maturazione).
- I calendari di Lilian di Franciacorta (contano Platto, in aspettativa, e Balada, uscita il 05/09) e
  di Brugnato da novembre (Ruggeri scade il 04/11, Falchi oggi a chiamata) vanno rifatti.

## Pausa da 8 ore a 30 minuti e ritocco finale (20/10/2026)

- Regola di Patrizio: «6 + 30 minuti e 8 + 30 minuti e non -». La pausa e' sempre di 30 minuti da 6
  ore lavorate in su e si aggiunge alle ore: 8 ore di lavoro sono 8 ore e mezza di presenza.
  `REGOLE_DEFAULT.pausaLungaMinuti = 30`, default di colonna a 30 con la migration 318 sui 3 tenant
  (tabella `outlet_shift_rules` vuota ovunque, nessuna riga toccata). Le due soglie restano
  modificabili per negozio.
- Il piano mostra la pausa con inizio e fine («pausa 13:00-13:30»).
- `ritoccaScoperture()`: dopo la proposta e la prima sfrondatura, allunga, sposta o aggiunge turni
  di mezz'ora in mezz'ora finche' le ore scoperte calano (sempre entro contratto, 8 ore, un turno al
  giorno, giorni consentiti), poi si sfronda di nuovo. Misurato sui 7 negozi di NZ con il fabbisogno
  di Lilian e l'organico del 20/10: ore scoperte da 45,5 a 31,5; Franciacorta a zero. Brugnato resta
  a 17,5 perche' servono 114 ore e il contratto ne ha 100.
- Falchi (Brugnato, a chiamata) lavora solo sabato e domenica (Veronica, 20/10/2026): annotato nella
  scheda. I contratti a chiamata restano fuori dalla proposta; il vincolo «solo questi giorni» per
  persona e' fra i vincoli per persona della fase successiva.

## Eventi, giorni chiusi e referenti (migration 319, 20/10/2026)

Richiesta di Patrizio: «la sezione giorni speciali deve essere dedicata a eventi che Veronica può
inserire anche in corso d'anno [...] Black Friday, feste natalizie, saldi [...] maggior necessità di
personale e quindi no ferie, no permessi e se necessario aggiunta straordinari; mentre ci deve essere
per ogni outlet i giorni chiusi».

- **`outlet_events`** (nuova): nome, `data_dal`/`data_al`, `outlet_ids` (NULL = tutti i negozi),
  `persone_extra`, `blocca_ferie`, `straordinari`, nota. Scrive chi tiene l'organico (Veronica e'
  `contabile`); `persone_extra` e' fabbisogno e la cambia solo `super_advisor` (trigger
  `outlet_events_fabbisogno`). UI: scheda «Eventi» della pagina Turni (`EventiNegozi.tsx`).
- **Effetti**: `costruisciGiorni(..., eventi)` somma le persone in piu' (il maggiore se gli eventi
  si sovrappongono; un evento non apre un giorno chiuso) e porta `evento`/`straordinari` sul giorno.
  `verificaRichiesta(..., senzaFerie)` blocca una richiesta con un giorno dentro un evento
  `blocca_ferie`; il calendario lo mostra in rosso; Approvazioni avvisa sulle richieste gia'
  arrivate. `proponiSettimana` dopo il ritocco normale fa un secondo ritocco **solo nei giorni di
  evento con straordinari**, oltre le ore di contratto (sempre max 8 ore al giorno e i giorni
  consentiti): `ore[id].straordinario`, mostrato nella colonna «Ore» e nel messaggio della proposta.
- **Giorni chiusi**: restano per negozio in `outlet_special_days` («Giorni chiusi e orari diversi»),
  con «anche negli altri negozi» per segnare la stessa data su tutti. Il campo persone in piu' non si
  inserisce piu' da li' (le righe gia' salvate lo conservano).
- **Referente di negozio**: `outlets.referente_employee_id`, impostata con la RPC
  `organico_imposta_referente` (chi tiene l'organico; la scheda negozio la scrive solo la direzione).
  NZ al 20/10/2026: Barberino Elisa Manescalchi, Valdichiana Silvia Felici, Brugnato Sara Buratta,
  Valmontone Daniela Cacciotti, Palmanova Shadi Mir Shafiei («Shari M»), Torino Ana Solange Da
  Fonseca Mannile, Franciacorta Paola Maggiori. **Roma: «Tania A» non e' in anagrafica**, referente
  da impostare quando arriva la sua scheda.
- **Responsabile del negozio con storico (Patrizio, 03/11/2026, migration 337)**: la «referente» si
  chiama ora **responsabile** in interfaccia. Il responsabile di oggi resta
  `outlets.referente_employee_id`, l'unico punto che leggono tutte le sezioni: Organico (intestazione
  del negozio, etichetta sulla persona), Turni, Impostazioni → Utenti (nome dell'account di cassa
  del negozio, calcolato, `user_profiles` non si tocca) e la firma del modulo ferie. Si cambia da
  Organico (menu nell'intestazione del negozio, vale da oggi), da Turni o all'assunzione («Aggiungi
  una persona», casella «Responsabile del negozio», vale da oggi; spenta se l'assunzione è futura). Tutte le strade
  passano da `organico_imposta_referente_dal(negozio, persona, dal)`, che chiude il periodo
  precedente in `outlet_referenti_storico` (niente si cancella; un cambio nello stesso giorno
  corregge il periodo aperto; una data futura o anteriore all'inizio del responsabile di oggi è
  rifiutata, così lo storico non si riscrive e non si contraddice con le sezioni). Se il responsabile esce o cambia negozio **non si toglie da solo**:
  Organico lo segnala in giallo finché non se ne sceglie un altro.
- Aperto: nessun evento caricato; le date di Black Friday, feste e saldi le inserisce Veronica.

## Pianificazione mensile: disegno concordato con Patrizio (20/10/2026)

Decisioni di Patrizio dopo l'analisi dei report MODA (settembre-dicembre 2025, 1-24 settembre 2026).

**Partenza**: piani dal 1° novembre 2026.

**Fabbisogno dal dato MODA, senza obiettivi**. Nessun «ingressi per persona all'ora» da fissare: si fa
il massimo, negozio per negozio, con le persone che ci sono. Le ore disponibili della settimana (contratto
meno ferie e permessi approvati) si distribuiscono fra giorni e ore in proporzione agli ingressi MODA, con
almeno una persona per tutta l'apertura. Tipi di giorno: lun-gio, venerdi' (feriale con sera piu' piena),
sabato, domenica. Forma oraria dallo stesso mese dell'anno prima, livello corretto con le settimane recenti.
Storico MODA: Torino ha aperto a marzo 2026 e Valmontone a ottobre 2025, quindi niente 2025 per loro (non e'
un dato mancante). Servono i report gennaio-agosto 2026. Roma: nessuno storico, finche' non apre profilo di
Valmontone.

**Giorni speciali per tipo, non per data**: festivo infrasettimanale come una domenica; venerdi' del Black
Friday come un sabato; feriali prima di Natale e fra Natale e Capodanno con il loro moltiplicatore (2025:
x1,3-3,4); ogni anno si ricollocano rispetto al weekend (2026: Immacolata martedi', ponte lunedi' 7/12 senza
storico; 26/12 di sabato).

**Weekend liberi a rotazione nel mese** (punti 1-7 approvati):
1. il mese e' l'unita': prima si fissano i sabati/domeniche liberi del mese, poi si costruiscono le settimane;
2. a rotazione, prima a chi ne ha avuti meno; il contatore non si azzera a fine mese;
3. un solo giorno (sabato o domenica); il weekend intero solo se avanza;
4. priorita': copertura, poi weekend libero; nei weekend di evento zero liberi, e chi li lavora parte avanti;
5. le ore della settimana restano quelle: il libero si recupera in un feriale, dove il traffico serve di piu';
6. rigenerare una settimana non tocca i liberi gia' dati;
7. chi lavora a chiamata non entra nella rotazione; le ferie approvate in un weekend non contano come libero.
Nessun minimo di domeniche libere da contratto: decide l'azienda.

**Piu' piani per lo stesso mese**: per ogni negozio e mese si possono creare piu' piani alternativi con regola
weekend diversa (nessun libero; solo sabati; solo domeniche; sabato o domenica a rotazione) e confrontarli
(ore scoperte, straordinari, liberi per persona). La responsabile HR sceglie quello che vale; gli altri restano
come bozze.

**Storico e riprova**: piani e turni restano per sempre. Quando arriva il cedolino del mese, quel mese si
chiude: turni e piano non si modificano piu' e servono per la riprova con le ore del cedolino e con il file
presenze People Smart (quando arrivera').

**Persone**: Caprioli (Brugnato, a chiamata) si usa per arrivare a copertura nel weekend; il suo contratto
oggi scade il 25/10/2026, per novembre serve una proroga. Falchi: il non rinnovo del 20/10/2026 è stato annullato lo stesso giorno. Dal 1/11/2026 torna a
Brugnato con un part-time di 20 ore (rinnovo da_confermare, scadenza provvisoria 31/01/2027): la
simulazione di novembre chiedeva circa 16 ore a settimana, 20 per coprire le settimane di ferie.

**Rinnovo che cambia contratto**: una proroga con `contratto_tipo` cambia anche il tipo di contratto
dal suo `data_dal` (es. da chiamata a part-time determinato), così le ore contano nei piani.

## Piani mensili, traffico MODA, HR, chiusura al cedolino (migration 320, 20/10/2026)

- **Traffico** in `outlet_traffic_hourly` (ingressi, scontrini per ora). Caricati il 20/10/2026 su NZ
  i 13 report MODA dello zip di Patrizio (set-dic 2025 per 6 negozi, 1-24/09/2026 per 7): totali
  per negozio verificati uguali al pezzo ai PDF. Vendite non caricate. Torino ha aperto a marzo 2026,
  Valmontone a ottobre 2025. Mancano i report gennaio-agosto 2026 (arrivano). **Dal 10/11/2026 si
  caricano in pagina**: Turni → «Traffico MODA» (sezione in fondo a questa nota).
- **Motore** `src/lib/pianoMensile.ts`: tipo di giorno dal calendario (festivi, Black Friday =
  ultimo venerdi' di novembre, il suo weekend, feriali 22-30/12, vigilie), traffico atteso per tipo e
  mese dalla storia del negozio (ripiego: stesso tipo in tutta la storia, poi tipo vicino; negozio
  senza storia = forma media degli altri), fabbisogno = ore disponibili distribuite come il traffico
  (round(k·ingressi), minimo 1, massimo persone disponibili, k per bisezione), weekend liberi PRIMA del
  fabbisogno (un giorno a testa nel mese, quando restano chi apre e chi chiude; prima a chi ne ha
  avuti meno nei piani scelti), poi le settimane con `proponiSettimana`; chi e' a chiamata copre solo
  i buchi rimasti (`ritoccaScoperture` con `soloPersone`). Il ponte del 7/12/2026 non ha storia:
  resta un lunedi'.
- Simulazione novembre 2026 sui 7 negozi (organico al 20/10): ognuno ha un giorno libero nel weekend
  con 0-10 ore scoperte in piu' sul mese rispetto a «nessun libero» (Torino fino a 22). Black Friday di
  Valmontone: 1.806 ingressi attesi contro 644 di un sabato e 1.060 di una domenica di novembre.
- **Varianti**: `shift_plans` (regola_weekend), `shift_plan_weekend_off`, `shifts.plan_id`. Una
  sola «scelto» per negozio e mese, con `turni_scegli_piano` (solo HR: `organico_hr`, NZ =
  Patrizio, Lilian, Veronica; senza righe vale super_advisor). Il piano settimanale mostra, per i
  mesi con un piano scelto, i turni di quel piano; altrimenti quelli fatti settimana per settimana.
- **Chiusura**: `turni_mese_chiuso` = ci sono buste in `employee_cost_slips` per quel mese; i trigger
  bloccano inserimenti, modifiche e cancellazioni di turni, piani e liberi di quel mese.

## Risposte di Veronica del 20/10/2026 (registrate su NZ)

- **Ruggeri** (Brugnato): proroga di sei mesi a 30 ore, evento `proroga` da_confermare dal 05/11/2026 al
  04/05/2027 (scadenza calcolata, da confermare con il documento dello studio).
- **Roma Soratte**: aperto tutti i giorni 10-20 (`outlet_opening_hours`, origine manuale); chiuso il
  25/12/2026, l'1/1/2027 e a Pasqua 28/03/2027 (`outlet_special_days`). Per gli anni dopo le chiusure
  vanno aggiunte: Pasqua cambia data.
- **Valmontone**: sabato e domenica chiude alle 21 (orari ora manuali). Aggiunta la fascia 20-21 con
  una persona, origine stima, come la chiusura dei feriali.
- **Sede / Magazzino**: gli orari fissi sono turni manuali in bozza per novembre 2026 (84 turni):
  Sestini lun-mer 9-13/14-17, gio 9-13, ven 9-12 (28 ore); Focardi lun-mar 9-13/14-17, mer 9-13,
  gio-ven 9-12 (24); Sabrina Scanu lun-ven 9-13 (20); Rosseti lun-mar 9-17, mer-ven 9-13 (28).
  Le ore coincidono con i contratti. **Ceni** (9-13/14-20, varia con le trasferte) non ha turni: il suo
  orario cambia di settimana in settimana e 10 ore al giorno superano le 40 del contratto.
  Non esiste ancora un «orario fisso» per persona: da dicembre i turni della Sede vanno ricopiati.

## Turno minimo di 4 ore (Patrizio, 20/10/2026)

Sostituisce la scelta del 19/10 («nessun turno minimo, solo niente sotto l'ora»). I pezzi da un'ora
o un'ora e mezza consumavano un giorno di lavoro: a 6 giorni la persona si fermava con ore di contratto
non usate (Rossini a Brugnato, 97 su 128,6) mentre il piano chiamava la riserva. Ora `REGOLE_DEFAULT.turnoMinOre = 4`
(e `outlet_shift_rules.turno_min_ore` se un negozio ne salva uno), rispettato da proposta, ritocco delle
scoperture, accorciamento, riserva a chiamata e straordinari. Prezzo misurato: Franciacorta, mezz'ora a
settimana non si copre; Brugnato novembre, la riserva passa da 27 a 37 ore (anche lei non fa meno di 4 ore).
I turni messi a mano possono essere più corti.

Misura sul traffico MODA vero di Brugnato, novembre 2026 (Buratta 40, Ruggeri 30, Rossini 30, Falchi a chiamata
solo weekend): con il minimo di un'ora 38 turni corti, Rossini 100 su 128,6 ore, 42,5 ore scoperte, Falchi 9;
con il minimo di 4 ore 0 turni corti, Rossini 128 su 128,6, 34,5 ore scoperte, Falchi 39. Con Ruggeri e Rossini
a 40: 18,5 ore scoperte, Falchi 39.

**La simulazione usa MODA** (Patrizio, 20/10/2026): come i piani veri, il fabbisogno viene dal traffico e dalle
persone che ci sono, con le ore ipotetiche; niente fabbisogno fisso di «Orari e fabbisogno». La prima versione
(PR #690) lo usava: era contro la regola e l'ho tolto.


## Disponibilità delle persone e pagina del piano del mese (migration 322, 20/10/2026)

- `employee_availability` (employee_id, giorni smallint[] 1..7, nota): giorni in cui la persona può lavorare.
  Senza riga = tutti. La rispettano piano del mese (`nonDisponibile`), piano settimanale (`motivoNonDisponibile`)
  e simulazioni (che partono da lì: «solo sabato e domenica» già spuntato). Nata da Falchi: il piano vero la
  metteva nei feriali perché il «solo weekend» stava solo nella simulazione (errore mio, segnalato da Patrizio).
  Falchi su NZ = {6,7}. Migration in due passi (322 e 322b per il GRANT DELETE: il connettore si blocca con
  quella parola nel testo).
- Pagina «Piano del mese» rifatta: testata con mese e stato, «Chi lavora» con ore e giorni, «Crea le varianti
  del mese» (le quattro regole in un colpo, solo quelle mancanti), varianti come schede, mese per settimane,
  riepilogo «Ore del mese, persona per persona» (contratto, ferie e permessi con date, da lavorare, pianificate,
  differenza con il motivo). «Stima i negozi vuoti» spostato in «Orari e fabbisogno».
- Verifica visiva fatta in locale con un'anteprima a dati finti (motore vero, traffico MODA di Brugnato).


## Turni a mano dal piano del mese e straordinari (migration 323, 20/10/2026)

- `shifts.straordinario` (boolean, default false): turno concordato in più del contratto.
- Nel piano del mese la responsabile HR (`organico_e_hr`: su NZ Patrizio, Lilian, Veronica) clicca una casella e
  apre `EditorTurno` (ora in un file suo, condiviso con il piano settimanale): inizio, fine, pausa, «Straordinario»
  e il conto del mese della persona (da lavorare, ordinarie, straordinario, ore non usate).
- Riepilogo «Ore del mese»: ore non usate = da lavorare − ordinarie; straordinario = turni segnati + ordinarie oltre
  il contratto. Un turno pubblicato o messo a mano non si cancella: si annulla (trigger della 315).
- Non si apre dove la persona non può lavorare: fuori servizio, negozio chiuso, giorno non disponibile, ferie intere.


## Ore di contratto che avanzano: prima si usano, poi ferie proposte (20/10/2026)

Decisione di Patrizio («la terza»): nessuna ora pagata senza lavoro.
1. `usaOreResidue` (pianoMensile.ts), subito dopo `proponiSettimana`: a chi ha ancora ore nella settimana si allungano i
   turni di 30' dove ingressi MODA / persone in negozio è più alto, entro turno massimo e orari; se non basta, un turno
   nuovo di almeno il turno minimo in un giorno disponibile, senza superare i giorni di lavoro. Brugnato novembre (MODA
   vero): Buratta 148 -> 165,5 su 165,7, Ruggeri 120,5 -> 128 su 128,6, ore scoperte invariate (34,5).
2. `proponiFerie`: quello che resta (da 1 ora) diventa una proposta: giornate intere F01 (ore settimanali / 5) nei
   feriali senza turno, una per settimana, e il resto come permesso F02 a ore. Dal riepilogo «Proponi ferie» crea una
   `leave_requests` «inviata», titolo «Proposta dal piano del mese»; la decide la HR in Approvazioni ferie.
3. Nel riepilogo «da lavorare» è dal vivo: contratto del mese meno ferie e permessi di adesso.


## Dove mettere le ore che avanzano (21/10/2026)

`suggerisciFinestre` (pianoMensile.ts): per la persona con ore non usate, le 3 finestre migliori del mese (una per
giorno) dove ingressi MODA attesi / persone già in negozio è più alto, nei giorni in cui può lavorare e non ha turni,
lunghe quanto le ore che restano (minimo e massimo del turno). Dal riepilogo «Dove metterle»: la HR sceglie «ore di
contratto» (contano come ordinarie, riducono le non usate) o «straordinario» (`shifts.straordinario`). Il motore
resta settimanale; lo spostamento di ore tra settimane è una scelta della HR, non del calcolo (Patrizio: «così abbiamo
tutte e due le possibilità»).


## Straordinario a ore (migration 324, 21/10/2026)

`shifts.ore_straordinario` (numeric, default 0): quante ore del turno sono straordinario. Allungando un turno di un'ora e
segnandolo, straordinario è solo quell'ora (Patrizio). L'editor propone le ore aggiunte rispetto alle ordinarie che il
turno aveva (tutte, per un turno nuovo), correggibili. Riepilogo: ordinarie = ore del turno − ore_straordinario.
`shifts.straordinario` resta come «contiene straordinario» (ore_straordinario > 0).

## Negozio mai scoperto, pausa di un'ora da 8, contratto nel mese (21/10/2026)

- **Comanda l'orario.** Ogni mezz'ora di apertura ha almeno una persona; i soli giorni chiusi sono quelli del
  calendario e quelli prima di `outlets.opening_date` (`costruisciGiorni(..., apertura)`). `copriOrarioMinimo()`
  in `pianoMensile.ts`, dopo proposta e ore residue, ripara ogni buco nell'ordine: (1) sposta o allunga il turno di
  chi lavora quel giorno; (2) turno nuovo a chi non lavora; (3) prende ore dove ci sono già due persone
  (`liberaOre`: accorcia di mezz'ora i turni con colleghi, toglie un turno che non lascia vuoti) oppure sposta il
  turno di un altro giorno e risistema quel giorno, anche liberando ore a chi ci lavora; (4) chi è a chiamata.
  Se il negozio resterebbe vuoto, il sabato o la domenica liberi della settimana saltano.
- **MODA sopra il minimo.** `fabbisognoDaTraffico` restituisce anche `esigenza` (persone che MODA chiederebbe
  senza il tetto delle ore). Il riepilogo del piano lo salva in `bisogno`; la riga «In negozio» mostra per giorno:
  rosso «scoperto HH-HH», giallo «manca N persone» nelle fasce dove MODA vuole più persone, verde «coperto».
- **Pausa.** `REGOLE_DEFAULT.pausaLungaMinuti = 60`, default di colonna a 60 (migration 325, nessuna riga
  salvata). `EditorTurno` impone `pausaMinimaPerPresenza`: 10:00-18:30 con pausa 0 non vale più 8,5 ore.
- **Contratto nel mese** = ore settimanali × giorni del mese / 7, ferie redistribuite sul mese (una settimana con
  più ferie che contratto non si azzera da sola). Buratta a novembre: 171,4 − 8 ferie = 163,4 da lavorare (prima
  173,7, sbagliato). Nelle settimane a cavallo l'eccedenza sulla quota del mese è «anticipo», non straordinario.
- **Misura del 21/10/2026** (novembre, NZ, traffico MODA vero, persone vere, ferie e disponibilità; varianti
  «nessun libero» e «un sabato o una domenica»): 0 mezz'ore vuote in tutti i negozi, 0 pause sotto la regola,
  0 turni fuori 4-8 ore, mai più di 6 giorni. Roma Soratte apre il 05/11: prima è chiusa.
- I piani di novembre salvati prima di questa versione vanno ricreati (avevano buchi e pause di 30' a 8 ore).

## Un piano si toglie intero (21/10/2026, migration 326)

Patrizio: «mi deve far cancellare sempre le simulazioni anche se già modificate e manca un cestino». Il cestino della
scheda toglie bozze e simulazioni con tutti i turni (anche messi a mano o straordinario); il piano scelto lo toglie
l'HR. `shifts_no_hard_delete` ora lascia togliere i turni di un piano (`plan_id` non nullo) che non sono pubblicati;
restano protetti i turni pubblicati e quelli messi a mano fuori dai piani. Un piano con turni pubblicati non si toglie
(la pagina lo dice prima, e comunque lo blocca la chiave esterna). Mese chiuso: `trg_shifts_mese_chiuso`.

## Ore di contratto a giornata (21/10/2026)

Regola di Patrizio: ogni contratto vale a ore per giornata lavorativa, ore settimanali / 6, e anche le ferie
consumano quelle ore. Sostituisce «ore settimanali × giorni del mese / 7» (sezione sopra).
- `giorniLavorativiSettimana`: date del mese con il contratto e il negozio aperto, meno 1 riposo solo nelle settimane
  intere (tutte nel mese e tutte con il contratto). Novembre 2026: 26 giorni; 40 h = 173,3.
- `PersonaPiano.inServizio`: giorni con il contratto nel negozio (chi è assente non ne ha). Roma Soratte: contratti dal
  02/11, turni dal 05/11 (`opening_date`): i giorni a negozio chiuso non contano.
- `oreFerieGiorno`: nel piano una giornata di ferie toglie ore settimanali / 6, mezza la metà, un permesso a ore le sue
  ore, qualunque valore sia registrato (i moduli inseriti valgono 8 h per 40 h, base 5 giorni). Il modulo Ferie e
  permessi (saldi dal tabulato, `rateiParse`) resta com'è: la regola vale per i piani.
- `proponiFerie`: giornate da ore settimanali / 6.
- Misura del 21/10/2026, novembre NZ: Buratta 173,3 − 6,7 = 166,7; Rachele (32 h, ferie 11-15/11) 138,7 − 26,7 = 112;
  0 mezz'ore vuote in tutti i negozi, 0 turni fuori 4-8 ore.

## Ore necessarie a organico pieno, settimane e prova delle ferie (28/10/2026)

Richiesta di Patrizio: vedere sopra a tutto le ore necessarie della settimana e del mese, capire dove sono le ore
scoperte e poter spegnere le ferie con il conto in tempo reale.
- Misura prima della modifica (Valmontone, novembre): con il fabbisogno costruito sulle ore disponibili, togliere le
  ferie faceva SALIRE le ore scoperte (71,5 → 76,5), perché cresceva anche il fabbisogno. Per questo le ore necessarie
  ora si calcolano sull'organico pieno: contratto di tutti senza ferie, distribuito come MODA (`giorniNecessari`,
  `maxPieno` conta anche chi è in ferie). Le scoperte si misurano su queste. I turni restano costruiti sulle ore
  disponibili, come prima.
- `EsitoPianoMese.settimane` (`SettimanaPiano`): necessarie, contratto, ferie, disponibili, pianificate, scoperte per
  settimana (solo giorni del mese); `oreScoperte` = somma. Salvato in `riepilogo.settimane`.
- Pagina: riquadro «Ore del mese, settimana per settimana» in cima; striscia delle scoperte per settimana in ogni
  scheda; riquadro «Ferie e permessi del mese: prova a spegnerli» con ricalcolo delle varianti in browser
  (`caricaBase` una volta, `calcolaPiano` per regola, chiavi «persona|data»). «Salva come simulazione» salva
  `ipotesi.ferieTolte`. Le richieste di ferie non cambiano mai dalla prova.
- Le varianti salvate prima del 28/10 non hanno `settimane` e hanno le scoperte misurate alla vecchia maniera: vanno
  ricreate.

## Calendario senza ferie e ferie inserite dal calendario (28/10/2026)

Richiesta di Patrizio: poter creare il calendario senza ferie e permessi (organico pieno, sempre MODA e regole),
sceglierlo e poi inserire ferie e permessi dal calendario; resta anche la proposta automatica con le ferie giuste.
- `creaPiano(regola, ipotesi, senzaFerie)`: con `senzaFerie` tutte le ferie del mese sono tolte dal calcolo
  (`calcolaPiano` con tutte le chiavi «persona|data»); `riepilogo.senzaFerie = true`, nome «… · senza ferie · …».
  Le schede si dividono in due gruppi; «meno ore scoperte» si confronta dentro il gruppo; la prova delle ferie
  vale solo per le varianti con ferie.
- `EditorTurno` prop `ferie` (ore settimanali, codice negozio, già in ferie): «Giornata di ferie» (ore / 6) o
  «Inserisci permesso» creano `leave_requests` stato `inviata`, titolo «Inserita dal piano del mese», più il giorno
  (`F01` giornata, `F02` ore). Con la giornata il turno del giorno si toglie (`togliTurno`: tolto se il piano non è
  pubblicato, altrimenti annullato).
- La casella in ferie per la giornata si apre se c'è un turno (calendario senza ferie), per poterlo togliere.
- Aggiornamento stesso giorno: anche la mezza giornata (`mezza_giornata`, metà delle ore / 6) e la scelta «Già
  approvata» (default) o «Da approvare». Già approvata chiama `leave_decidi` sul giorno appena creato: stessa
  approvazione di Approvazioni ferie, il saldo si consuma. Se l'utente non può decidere sulle ferie, la richiesta
  resta inviata e la pagina lo dice. Un processo di approvazione dedicato si farà dopo (Patrizio).

## Riquadro delle ore che si somma, «In negozio» e ferie nel calendario senza ferie (28/10/2026)

Patrizio non capiva il riquadro (21 necessarie, 21,7 di contratto, 3,5 scoperte; «manca 12 persone» il sabato) e
vedeva le ferie nel calendario senza ferie.
- `SettimanaPiano` ha `coperte` (= necessarie − scoperte), `inPiu` (= nei turni − coperte: ore messe dove MODA
  non le chiede, per le regole) e `nonUsate` (ore disponibili per persona che i turni non usano). Il riquadro mostra
  necessarie = coperte + scoperte e nei turni = coperte + in più. Barberino, novembre, senza ferie: 1/11 21 = 17,5 +
  3,5; contratto 21,7, non usate 4,2 (Pampaloni 3,33 h sotto il turno minimo + arrotondamenti alla mezz'ora).
- «In negozio» confronta con `esito.necessari` (organico pieno, tetto = persone in servizio), non più con
  `esigenza` senza tetto: massimo «manca» misurato a Barberino 2 persone su un picco di 4.
- Calendario senza ferie: `ferieMese` mostra solo i giorni creati dopo il piano (`creato_il` > `created_at`);
  `ferieTutte` resta per la prova delle ferie.
- 93 contro 91,5 ore (nessun weekend libero peggio di un sabato libero): la proposta è un metodo a tentativi, non un
  ottimo garantito; differenze di 1-2 ore fra varianti sono possibili.

## Ore della settimana e turno massimo di 10 ore (28/10/2026)

Patrizio: «non è più valida la regola di dividere l'orario settimanale per 6 giorni». Il contratto è un monte ore
settimanale: un 40 ore può fare 4 ore un giorno e 9 o 10 il giorno dopo, sempre con il minimo di 4 ore.
- **Turno massimo 10 ore lavorate** (`REGOLE_DEFAULT.turnoMaxOre = 10`, default di colonna `turno_max_ore` a 10 con la
  migration 327; Franciacorta aveva già 10, nessun altro negozio aveva regole salvate). La pausa sta dentro l'orario:
  `lavoroMassimoGiorno` dà 9 ore lavorate in un negozio aperto 10 ore (10-20), 10 in uno aperto 11 (Valmontone sab-dom).
  Prima il motore saltava il giorno quando turno + pausa non entravano nell'orario (difetto che già toccava Franciacorta):
  ora il turno si accorcia a quello che entra.
- Con turni più lunghi una persona copre da sola una giornata di 10 o 11 ore: `personeMinime` scende (es. 2 invece di 4
  nel weekend con fabbisogno 2), quindi più sabati e domeniche liberi possibili; anche la stima di «Proponi dai dati»
  non dimezza più il tetto delle persone nei negozi aperti fino a 11 ore.
- **Ferie**: approvate = ore scritte nel piano ferie (`oreFerieGiorno`, il /6 solo se mancano); proposte da noi = ore
  settimanali / 6 nei negozi (`proponiFerie`, `EditorTurno`), / 5 in Sede (quando ci sarà la sezione Sede).
- **Settimana intera anche fra due mesi** (Patrizio, 28/10/2026): `contrattoIntero` = ore settimanali sull'intera
  settimana lun-dom (ridotte in proporzione solo per giorni a negozio chiuso o senza contratto, tolto il riposo delle
  settimane intere); `contrattoSett` = la parte di questo mese, cioè `contrattoIntero` meno le ore dei turni veri
  (piano scelto, piano settimanale, turni a mano, in qualunque negozio: `oreFuoriMese`, caricate in `caricaBase`) e
  delle ferie nei giorni dell'altro mese. Se l'altro mese non ha turni, i giorni di questo mese possono usare tutte le
  ore della settimana (nei limiti 4-10 ore al giorno). Le necessarie si distribuiscono come MODA sull'intera settimana e
  si contano solo i giorni del mese. Straordinario e anticipo si contano settimana per settimana (prima: netto del mese).
  Il «contratto del mese» non è più fisso (non più 173,3 per un 40 ore a novembre): dipende dal mese accanto.

## Accordi con il dipendente: giorni e fasce orarie (28/10/2026)

Patrizio: partire dagli accordi presi con il singolo, tenendo fermo l'orario di contratto. Nella scheda dipendente
(`src/components/AccordiOrario.tsx`, montato in `SchedaDipendenteModal` di `Dipendenti.tsx`), riquadro «Disponibilità
per i turni»: per ogni giorno Sempre / Mai / Solo dalle-alle, nota dell'accordo, validità dal-al.
- Tabella `employee_availability` (322) + migration 328: `fasce jsonb` ({"4": [{"dalle": "14:00", "alle": "20:00"}]},
  giorno assente = tutto l'orario; il formato accetta più fasce, oggi la pagina ne usa una perché il turno non si spezza),
  `valido_dal`, `valido_al`. Scrive solo `organico_e_hr()` (Patrizio: «solo gli amministratori»), leggono tutti.
  Martina Falchi (giorni 6,7, senza fasce) resta valida così com'è.
- Regole pure in `src/lib/accordiOrario.ts`: `puoLavorareIl`, `fasciaIl` (la fascia più lunga), `fasceDelle`,
  `testoAccordo` («mar mai · gio 14-20»), `orePossibiliSettimana` (ore massime a settimana nell'orario del negozio, confronto
  in rosso con il contratto).
- Motore: `PersonaTurni.fasce` / `PersonaPiano.fasce` (per data); `limitiPersona` sostituisce apertura e chiusura del negozio
  quando si crea, allunga o sposta un turno (proponiSettimana, ritoccaScoperture, copriOrarioMinimo, usaOreResidue,
  suggerisciFinestre); `rispettaFasce` è la rete di sicurezza in fondo a proponiSettimana e a ogni settimana di pianificaMese.
- Il piano del mese mostra il riassunto in «Chi lavora»; i vecchi pulsanti dei giorni sono stati tolti (si modifica dalla scheda).

## Trasferte (28/10/2026)

Patrizio: le referenti possono lavorare in altre sedi; quelle ore sono orario di lavoro ma non presenza nel negozio di
riferimento, e servono per il report. Decisioni: la copertura del negozio di destinazione si sceglie volta per volta;
le inseriscono la responsabile HR e chi tiene l'organico (poi anche le responsabili di negozio); per ora niente rimborsi.
- Tabella `employee_trasferte` (migration 329 + 329b per il GRANT DELETE, 3 tenant): persona, negozio di riferimento,
  data, inizio, fine, pausa, destinazione (negozio o luogo), `copre_destinazione`, motivo. A parte da `shifts` apposta:
  nessun conteggio dei turni in negozio le prende per presenza.
- `src/lib/trasferte.ts`: caricamento, ore (pausa esclusa), `copertureVerso` (turni fissi per la copertura del negozio
  di destinazione), `riepilogaTrasferte` (per persona e per destinazione).
- Piano del mese: `PersonaPiano.oreTrasferta` si toglie dalle ore della settimana come le ferie, il giorno non è libero
  per un turno; trasferte dei giorni dell'altro mese in `oreFuoriMese`; `pianificaMese({ fissi })` per chi copre il
  negozio (contano nelle scoperte e nella riga «In negozio», non entrano nei turni del piano). Piano settimanale: stesse
  regole (`motivoNonDisponibile` «in trasferta», ore tolte, `fissi`).
- UI: riquadro trasferta in `EditorTurno`, casella «trasferta» nel calendario, riga trasferte in «Ore del mese»,
  scheda «Trasferte» (`TrasferteNegozi.tsx`) con totali ed export Excel.

## Le parole delle ore: «ore da contratto» e «ore programmate» (28/10/2026)

Patrizio: niente «ordinarie», «lavorate», «da lavorare», «pianificate», «non usate». Due numeri e la differenza:
- **Ore da contratto** = ore settimanali (nelle settimane a cavallo la parte del mese) meno ferie, permessi e trasferte,
  con la spiegazione sotto («173,3 meno 13 di ferie»). **Ore programmate** = turni, senza lo straordinario concordato.
- Differenza: «In linea con il contratto» · «Mancano N h da programmare» · «N h in più del contratto: decidi se sono
  straordinario o se le togli». Lo straordinario concordato (turni segnati) su una riga a parte.
- Dove: accanto al nome nel calendario (colonna fissa, «33 di 36 h»), nell'editor della casella (prima la settimana, poi
  il mese, `ContoMese.settimana`), nella tabella «Ore del mese». La vecchia colonna «Ore settimana» a destra è tolta.
- Quota del mese nelle settimane a cavallo, se l'altro mese non ha turni: mai più della capienza dei giorni del mese (un
  turno al giorno, `lavoroMassimoGiorno`). Caso Maggiori (FRC, 36 h): 1/11 domenica sola valeva 12,4 h, ora 9.
  `EsitoPianoMese.persone[id].settimane` = contratto lordo per settimana (`contrattoSettimanaOra` toglie ferie e
  trasferte dal vivo).
- Ferie dalla casella: il giorno di ferie si apre e «Togli le ferie» chiama `leave_decidi` con gli altri giorni
  approvati della richiesta e motivo «Tolte dal piano del mese» (giorno respinto, saldo a posto, storico intatto). Se
  la richiesta ha altri giorni «richiesto», si rimanda ad Approvazioni ferie per non approvarli senza volerlo.
- (stesso giorno, dopo) Tabella «Ore del mese, settimana per settimana» spostata fra le schede delle varianti e il
  calendario, quattro righe: Ore da contratto (piene, nessuna ferie tolta; «di cui in ferie o permesso» se ci sono) ·
  Ore nei turni · Ore ancora da assegnare (contratto − ferie − turni; negativo = «oltre») · Ore sotto MODA (ex
  «scoperte»: orari in cui i turni hanno meno persone di quelle che chiede il traffico). Spariti necessarie, coperte,
  disponibili, dove servono, dove MODA non le chiede, contratto non usato. «mancano» → «da assegnare»; «manca N
  persone» → «sotto MODA di N persone». Le necessarie si calcolano sulle ore da contratto del mese (`contrattoSett`)
  distribuite sui giorni del mese, così non superano più il contratto nelle settimane a cavallo (44 contro 42,9).

## Mai un giorno con una persona sola (28/10/2026)

Patrizio: «non creare mai giornate con 1 dipendente solo, perché se si ammala dalla mattina siamo senza apertura».
Nei piani di Barberino di novembre (calcolati prima) il giovedì aveva una persona sola 10-20 in tutte le varianti.
- `almenoDuePersone(base, turni, titolari, riserva, regole, fissi)` in `pianoMensile.ts`: per ogni giorno con una
  persona sola dà un turno minimo a un collega (prima chi ha meno giorni e più ore libere). Ore libere: se mancano si
  accorciano i suoi turni nei giorni con almeno due persone; se ha già tutti i giorni o turni già al minimo, si sposta
  qui un suo turno da un giorno affollato e quel giorno si ricopre con `copriOrarioMinimo`. Il turno di chi era da sola
  si accorcia dove ora c'è il collega. Mai toccati i turni fissi (a mano, pubblicati, trasferte che coprono).
- Chiamata in `pianificaMese` prima dell'ultimo `usaOreResidue`, e in `PianoTurni` dopo `proponiSettimana`.
- Riga «In negozio»: «una persona sola» quando nessuno ha potuto.
- Misura su novembre 2026, 8 negozi, regole «nessuno» e «sabato o domenica»: senza la regola giovedì 26/11 con una
  persona sola a PLM, RSO, TRN; con la regola 0 ovunque, 0 mezz'ore vuote, 0 turni sotto 4 ore, ore sotto MODA +1,5/2,5.

## Scheda dipendente ordinata (28/10/2026)

Contratto e anagrafica sempre aperti e compatti (ore a settimana in vista, tempo determinato su due righe senza testo
che esce); note e storico, documenti del rapporto, disponibilità per i turni e netti dell'anno in sezioni che si aprono
(`<details>`), con il riassunto nel titolo.

## Spostare i turni dal calendario (29/10/2026)

Patrizio: trascinare le caselle su un'altra persona (sostituire o affiancare), oppure dalla finestra «metti Susanna
al posto di Claudia» con le stesse ore o con ore scritte a mano.
- `src/lib/spostaTurni.ts` (puro, testato): `mossePossibili` (casella vuota: sposta / affianca; con turno: scambia /
  sostituisci; stessa persona: solo sposta su un giorno vuoto), `dopoLaMossa`, `avvisiPerChiRiceve` (ferie, trasferta,
  accordi e fascia, giorni della settimana oltre il massimo, non in servizio), `avvisiPerIlGiorno` (una persona sola,
  scoperto, nessuno). Gli avvisi non bloccano.
- Piano del mese: drag and drop HTML5 sulle caselle con un turno (solo stessa settimana, giorni aperti), riquadro
  «Sposta il turno» con le mosse e gli avvisi; `eseguiMossa` scrive su `shifts` (update employee_id/data, insert per
  affiancare, update incrociato per scambiare, delete o annullato per il turno sostituito), sempre `origine = 'manuale'`.
  Nessun vincolo di unicità su shifts (verificato 29/10): lo scambio sono due update.
- Finestra del turno (`EditorTurno`, prop `passaggio`): «Dai questo turno a…» con l'orario scritto in alto; da telefono.
- Piano settimanale (`PianoTurni.tsx`): stesso trascinamento, stesso riquadro e stessa finestra, con le funzioni comuni
  `avvisiMossa`/`scrittureMossa`/`esitoMossa` (`spostaTurni.ts`), `eseguiMossaSuShifts` (`spostaTurniDb.ts`) e
  `SpostaTurnoModal`. Nella settimana a cavallo di due mesi il `plan_id` segue il mese del giorno di arrivo
  (`planDi`), così un turno spostato dal 31 al 1° passa al piano scelto del mese nuovo.

## Piano settimanale e piano ferie su MODA (29/10/2026)

Patrizio: «allinea piano settimanale e ferie a MODA». Prima il piano settimanale e gli avvisi del
piano ferie leggevano solo le fasce di «Orari e fabbisogno» (`outlet_staffing_needs`), contro la
regola 1 del CLAUDE.md.

- **Piano settimanale** (`PianoTurni.tsx`): il fabbisogno è `fabbisognoDaTraffico` sulle ore dei
  candidati della settimana (contratto meno ferie, permessi e trasferte), al massimo le persone
  disponibili quel giorno, più `personeInPiu` (giorni speciali + eventi). Vale per la proposta e per
  la riga «Copertura». Storico da `caricaStoricoNegozio` (traffico del negozio, altrimenti media degli
  altri), come il piano del mese. Le fasce valgono solo senza traffico.
- **Piano ferie** (`PianoFerie.tsx`): `fabbisognoPienoDaTraffico`, cioè le «ore necessarie» del piano
  del mese: per ogni settimana le ore di contratto di tutto l'organico, ferie non tolte, distribuite
  come MODA, al massimo le persone in forza. Servono le persone del picco della giornata. Avviso se chi
  resta è meno. Niente minimo di due persone nel controllo ferie: Patrizio, 29/10/2026, «per il
  momento non lo aggiungerei».
- **Piano del mese**: le «persone in più» dei giorni speciali prima si perdevano quando c'era il
  traffico (contavano solo quelle degli eventi); ora `personeInPiu` le somma tutte e due.
- Misura del 29/10/2026 su NZ, settimana 9-15/11 (ore delle fasce → ore MODA): Barberino 103 → 170
  (5 persone, 170 h di contratto; feriali 16 h al giorno con picco 2, sabato e domenica 44-46 h con
  picco 5), Palmanova 113 → 126, Valmontone 147 → 156. Avvisi ferie fino al 31/12: prima 0 ovunque;
  con MODA Barberino 4 giorni (7, 8, 14, 15/11), Valmontone 6 (weekend 7-8, 14-15, 21-22/11),
  Palmanova 0. Sono tutte ferie di sabato o domenica, dove il picco MODA chiede tutto l'organico.

## Ore oltre il tetto, sotto MODA senza arrotondare, «In negozio» con le pause (29/10/2026)

Nato dal 1/11 di Barberino: tabella «4 ore sotto MODA», calendario «coperto».
- La riga «In negozio» contava chi aveva il turno, pausa compresa; il riquadro delle ore toglieva le
  pause. Ora anche «In negozio» usa `copertura()` (pause tolte) e lo stesso fabbisogno esatto.
- `fabbisognoDaTraffico`: k si calcola sulla distribuzione **senza** il tetto delle persone, poi il
  tetto taglia. Prima k cresceva finché le ore entravano col tetto, e le ore del sabato e della
  domenica finivano nelle ore e nei giorni con meno traffico (il 1/11: 4 persone anche alle 18 con 49
  ingressi). Le ore tagliate restano «da assegnare» o ferie.
- `esatto` (non arrotondato, con tetto) misura necessarie e ore sotto MODA (`oreSottoModa`) e guida
  `collocaPause`. La proposta e i controlli interni del motore (`oreScoperte`) restano interi.
- Misura del 29/10: 1/11 Barberino, 36 h, 4 persone dalle 10 alle 20 con un'ora di pausa: da 4 a 3,6 ore
  sotto MODA. Il traffico chiede 4 persone (4,3-5,5 senza tetto) in tutte le ore 11-18 tranne le 13
  (3,63): la prima pausa va alle 13, le altre tre cadono dove servono tutte e quattro. Il buco è vero.
  Settimane di novembre (necessarie intere): Barberino 170 → 135 h (feriali 16 → 10 h), Palmanova 126 →
  117, Valmontone 156 → 133. Le varianti già create vanno ricreate per vedere i numeri nuovi.

## Soglia di ingressi per addetto, pausa pranzo 13-15, turni da 7 ore e mezza (29/10/2026)

Sostituisce il «fare il massimo con le persone che hai» e la sezione precedente sulle ore oltre il tetto
(che resta valida per `esatto`, `oreSottoModa` e la riga «In negozio» con le pause).
- **Fabbisogno** (`fabbisognoDaTraffico`): ingressi attesi nell'ora / soglia, almeno 1, tetto delle
  persone disponibili, più `personeInPiu`. `sogliaDelGiorno`: weekend = sabato, domenica e festivi.
  Soglie in `outlet_shift_rules.soglia_ingressi_feriali/_weekend` (migration 330, NZ, Made e Zago;
  NULL = 25 dal codice). Si cambiano in «Regole dei turni».
- **Da dove viene il 25**: presenze di settembre e ottobre (cartellini, 7 negozi, 2.469 ore utili) incrociate
  con ingressi e scontrini MODA. Feriali: conversione 9-10% fino a 20 ingressi per addetto, 6,6-6,7% fra 25 e
  30 (poche ore). Weekend: su tutte le giornate cala fino a ~30, sulle giornate con pause timbrate non cala
  fino a 35: il 25 nel weekend è prudente. A parità di traffico, sopra 40 ingressi l'ora più persone non
  hanno alzato la conversione. Limiti: pause non timbrate fino al 18/10, report MODA con impostazioni
  diverse, solo scontrini (niente vendite e pezzi). Rimisurare a fine novembre.
- **Ore non richieste dal traffico**: restano «ancora da assegnare» (Patrizio: ferie, permessi o turni).
  `usaOreResidue` non è più chiamata dal piano del mese.
- **Pausa pranzo 13-15** (`PAUSA_PRANZO`, `collocaPause`): per chi lavora a cavallo della fascia la pausa
  sta dentro; altrimenti la regola delle due ore.
- **Turni da 7 ore e mezza** (`giornoPieno`, `migliorStrategia` prova le strategie con e senza turni corti,
  a parità vincono i corti): con più di 2 persone insieme le pause da un'ora non stanno nella fascia.
- **Misura del 29/10** (proposta della settimana 9-15/11, traffico di novembre 2025, ore settimanali
  dell'anagrafica, senza ferie; prima → dopo): necessarie Barberino 170 → 101, Valdichiana 207 → 141,
  Palmanova 126 → 82, Franciacorta 182 → 92, Brugnato 140 → 81, Valmontone 156 → 116, Torino 138 → 99.
  Ore scoperte (persone intere) da 9,5-18 a 0-1,5 per negozio. Turni da 8 ore o più da 3-11 a 0-2.
  Pause di chi lavora a pranzo fuori dalle 13-15: da 3-8 a 0 (una a Valdichiana). Ore di contratto
  da assegnare: da 4-13 a 25-67 a settimana per negozio. 1/11 Barberino (4 persone): sotto MODA da 3,6 a 1,1.

## Due persone in negozio salvo la prima e l'ultima ora (30/10/2026)

Patrizio: «l'ottimale sarebbe avere sempre 2 persone in contemporanea in negozio salvo la prima
ora di apertura e l'ultima di chiusura» (bisogni primari, negozi di 150 mq). Se le ore non
bastano vince la seconda persona sul traffico MODA del weekend.

- **Dove**: `fabbisognoDaTraffico` alza a 2 il minimo (fabbisogno, esigenza, esatto) nelle mezz'ore
  che iniziano almeno un'ora dopo l'apertura e finiscono almeno un'ora prima della chiusura, sempre
  col tetto delle persone disponibili. Regola `duePersone` in `RegoleTurni`, colonna
  `outlet_shift_rules.due_persone` (migration 331, NZ, Made e Zago; NULL = accesa), casella in
  «Regole dei turni». Vale anche per il controllo delle ferie (`PianoFerie.tsx`, Patrizio 30/10/2026: «anche le
  ferie devono tener conto della seconda persona»).
- **Sotto MODA**: con la regola accesa le ore «sotto MODA» e la riga «In negozio» contano anche la
  seconda persona che manca.
- **Misura** (novembre 2026, persone in anagrafica, senza ferie, un sabato o una domenica liberi):

| Negozio | Ore con 1 persona fuori da prima/ultima ora, prima → dopo | Ore di contratto usate | Sotto MODA sul solo traffico |
|---|---|---|---|
| Barberino | 97,5 → 5,5 | 547 → 645 su 745 | 20,3 → 22,0 |
| Valdichiana | 93 → 4 | 684 → 798 su 918 | 53,3 → 44,6 |
| Palmanova | 124 → 18 | 441 → 531 su 554 | 8,9 → 21,4 |
| Franciacorta | 88,5 → 4 | 557 → 674 su 804 | 4,1 → 5,4 |
| Brugnato | 125,5 → 0,5 | 450 → 562 su 612 | 5,7 → 12,4 |
| Valmontone | 113,5 → 27,5 | 570 → 665 su 694 | 55,3 → 55,7 |
| Torino | 102 → 5 | 504 → 595 su 616 | 18,7 → 27,4 |

  Nessuna ora vuota e nessun turno sotto le 4 ore, prima e dopo. Palmanova (126 ore di contratto,
  esattamente quelle che servono) e Valmontone (aperto fino alle 21 nel weekend) non hanno
  abbastanza persone. Con le ferie vere i negozi al limite tornano ad avere giorni con una persona.

## Pause coperte e variante senza weekend liberi (30/10/2026)

Barberino, novembre 2026, rigenerato da Patrizio dopo la regola delle due persone:
- **Pausa da sola**: mercoledì 4/11 (Clementi e Suzzi in ferie) Manescalchi era sola 10-16 con mezz'ora di
  pausa: negozio vuoto durante il pranzo. `copriOrarioMinimo` ora guarda la copertura con le pause tolte
  (`copertura`), quindi mette un collega a coprire la pausa (Manescalchi 10-20 con un'ora, Pampaloni 13-17).
  Un buco che non si chiude finisce in `irrisolti` e il motore passa ai giorni dopo (prima si fermava al primo).
  `almenoDuePersone` resta sulla presenza lorda: con la netta il test «mai una persona sola» peggiorava.
- **Variante senza weekend liberi peggiore delle rotazioni**: il motore non è un ottimizzatore, e un vincolo
  in più a volte lo porta su una distribuzione migliore. `pianificaMese` con `regola = 'nessuno'` prova anche
  le tre rotazioni e tiene la migliore (prima meno mezz'ore vuote, poi meno ore scoperte).
- **Misura** (novembre, 7 negozi senza ferie): nessun cambiamento sulle rotazioni; la variante senza weekend
  liberi è sempre la migliore o pari. Barberino con le ferie di novembre: ore sotto MODA 149,2 senza weekend
  liberi, 142,1 con un sabato libero, ma questa lascia il negozio vuoto un'ora (pause) invece di mezz'ora.
  Resta vuota la mezz'ora di pausa di venerdì 13/11: Manescalchi in ferie tutta la settimana, Pampaloni con
  tutte le sue 20 ore usate, la pausa di Clementi non può stare dopo le 15:30. La pagina la segna in rosso.
- **Ore che mancano**: con le ferie di novembre la settimana 2-8 ha 104 ore di contratto contro circa 126 di
  presenza che servono per avere due persone salvo prima e ultima ora: una ventina di ore con una persona
  sola sono inevitabili.

## Ore libere dove manca qualcuno (30/10/2026)

Brugnato, novembre 2026: ogni giorno una persona sola dalle 17 alle 19 mentre Rossini (11-15) aveva 6 ore
da assegnare e Buratta 2. Cause: `ritoccaScoperture` provava solo spostamenti di mezz'ora, e allungare di
mezz'ora un turno già coperto da un collega non cambia niente (il ritocco si fermava); inoltre girava dentro
`proponiSettimana`, prima dei passi che rimescolano i turni.
- `ritoccaScoperture` prova ogni posizione e ogni lunghezza fino alle ore libere della persona.
- `pianificaMese` fa un ultimo ritocco alla fine della settimana con il contratto vero (`candidati`, non il
  tetto più largo della copertura nelle settimane a cavallo), poi la copertura minima ricontrolla.
- Misura (novembre, 7 negozi senza ferie, variante senza weekend liberi), prima → dopo: ore con una persona
  sola Barberino 6 → 3, Palmanova 22 → 14,5, Franciacorta 4 → 0, Brugnato 4,5 → 2, Valmontone 27,5 → 26,
  Torino 13,5 → 15; sotto MODA Palmanova 37,8 → 30,3, Brugnato 13,4 → 8,2, Franciacorta 9,4 → 5,3,
  Valmontone 69,7 → 71,8, Torino 23,4 → 24,4. Nessuna mezz'ora vuota, nessun turno sotto le 4 ore.

## Le fasce di «Orari e fabbisogno» comandano (30/10/2026)

Patrizio: «impostare direttamente in ogni negozio la regola della presenza di x persone nelle varie fasce
orarie e far comandare questa regola»; il numero di una fascia è il **minimo**, MODA può chiedere di più.
- `costruisciGiorni` mette in `GiornoPiano.minimo` le fasce con `origine = 'manuale'` (salvate da chi decide
  il fabbisogno); le fasce `stima` non comandano. `fabbisognoDaTraffico` usa `g.minimo` al posto della regola
  delle due persone e lo rimette nel giorno (con il tetto delle persone disponibili).
- Pause sfalsate accettate: `mancanza(serve, minimo, lorda, netta)` conta il minimo su chi è presente e la
  parte di MODA sopra il minimo su chi è in negozio (pause tolte). Vale per ore scoperte, ore sotto MODA,
  scoperture e riga «In negozio».
- `dueTurniInveceDiTre`: nei giorni con tre o più persone unisce due turni in uno della stessa persona
  (inizio del primo, fine del secondo, con la pausa minima per la presenza), se le ore scoperte della
  settimana non crescono, il negozio non resta vuoto, il giorno resta con due persone e la persona rientra
  nel contratto accorciando i suoi turni degli altri giorni.
- Misura (novembre, 7 negozi senza ferie, fasce di prova 10-12 una persona, 12-18 due, 18-chiusura una):
  feriali con tre o più persone da 15-21 su 21 a 2-13 su 21; ore con una persona dove ne servono due a zero
  in cinque negozi (Brugnato 20,5, Valmontone 9,5, che non hanno abbastanza ore); nessuna mezz'ora vuota,
  nessun turno sotto le 4 ore; meno di un secondo di calcolo per negozio. Al 30/10 tutti i negozi NZ hanno
  solo fasce stimate: comandano quando Patrizio le salva.

## Caricamento dei report MODA in pagina (10/11/2026)

Turni → scheda **«Traffico MODA»** (`src/components/TrafficoModa.tsx`, lettore `src/lib/trafficoModa.ts`,
test con numeri inventati in `trafficoModa.test.ts`). Prima i report li caricava Claude a mano (20 e 29/10).

- **Il report**: MODA «Statistica Situazione Vendite con Conversion Rate», raggruppamenti Negozio, Giorno,
  Ora, senza IVA, escluse vendite libere, buoni e acconti; PDF di Crystal Reports stampato con «Microsoft:
  Print To PDF». Codici MODA visti: BARB, BRU5 (Brugnato 5 Terre), FIR2 (Valdichiana - Foiano), FRANV
  (Franciacorta Village), PALMA, TOR, VALMO.
- **Lettura per posizione**: ogni numero si assegna alla colonna con il bordo destro piu' vicino (la
  seconda riga d'intestazione: primo «N.» = N.P. = ingressi, secondo «N.» = Scontr). Leggere i numeri in
  ordine sbaglia: un'ora senza vendite ha solo N.P., un reso ha lo scontrino senza ingressi. Si salvano
  ingressi e scontrini; gli importi no.
- **Controlli**: somma delle ore = totale del giorno stampato nel report (altrimenti conferma); il giorno
  di stampa, se e' nel report, non si carica (a negozio aperto non e' finito); impostazioni diverse dal
  solito = avviso. Negozio riconosciuto per codice o per una parola del nome (`abbinaNegozio`); se nessuno
  o piu' di uno, lo sceglie chi carica.
- **Regola fissa dei caricamenti**: i giorni nuovi si salvano da soli (upsert su outlet_id, data, ora);
  conferma solo per giorni gia' presenti con numeri diversi, totali che non tornano o negozio da
  scegliere. Il confronto e' sul database. Nessuna cancellazione: si sostituiscono solo le ore del report.
  Tabella «Giorni di traffico caricati» per negozio e mese, mesi appena arrivati contornati di blu.
- **Verifica del 10/11/2026** sui PDF veri mandati da Sabrina: ottobre 1-28, 1.966 ore su 1.966 uguali al
  database, tutti i totali tornano; gennaio-settembre (558 pagine), 1-24 settembre 1.715 ore uguali su
  1.716. L'unica diversa e' Torino 19/09 ore 20: nel database 1 ingresso, nel report quel «1» e' uno
  scontrino (reso) e il totale del giorno (383) torna solo con 0. Era un errore del caricamento a mano:
  ricaricando il report gennaio-settembre la pagina lo propone come giorno da sostituire.
- Nessuna migration: tabella, vincolo unico e RLS (`organico_puo_scrivere`, contabilita' o superiore)
  c'erano gia' su NZ e Zago (e anche su Made).

## La pausa ha solo la durata, mai un orario (11/11/2026)

- Regola di Patrizio: «la pausa va indicata solo come durata, non deve stare in una fascia predefinita» e
  «ignora totalmente le pause»: le ragazze la fanno quando il negozio è vuoto e lo permette, a loro
  discrezione. Conta solo nelle ore: 8 ore di lavoro = 9 ore fra entrata e uscita (`pausaPer`, invariato).
- Codice: `copertura()` in `turni.ts` ora è la copertura di chi ha il turno (`coperturaLorda`); tolti
  `collocaPause`, `PAUSA_PRANZO`, `PAUSA_DOPO_MINUTI`, `giornoPieno` e la strategia «corti» dei turni da 7 ore
  e mezza. `mancanza` resta, con lorda e netta che ora coincidono. Il piano settimanale mostra
  «pausa 30'» / «pausa 1 h» invece di «pausa 13:00-13:30». Superano le sezioni del 20/10 (collocaPause),
  29/10 (pausa pranzo 13-15, turni da 7 ore e mezza, «In negozio» con le pause), 30/10 (pause coperte,
  pause sfalsate accettate) e 02/11 (pausa prima o dopo).
- Misura dell'11/11 sui turni salvati (stessi turni, cambia solo il conteggio): novembre dei 7 negozi con la
  variante «nessun sabato né domenica liberi» e dicembre di Barberino (piano scelto). Ore sotto MODA da 159,9
  a 130,2 (Valdichiana 16,9 → 5,5, Valmontone 34,1 → 24,5, Barberino nov 57,3 → 48,9, gli altri invariati);
  ore vuote 5 prima e dopo (Barberino novembre, mezz'ore senza turni). I piani rifatti da zero possono
  scendere ancora: il motore non aggiunge più ore per coprire le pause.
- Le schede delle varianti salvate prima dell'11/11 tengono i numeri del calcolo vecchio (ore sotto MODA e
  ore vuote nel riepilogo); la riga «In negozio» si ricalcola subito. Per allinearle si ricreano.


## Roma Soratte: traffico di riferimento, weekend senza riposi, turni nel buco (11/11/2026)

- **Errore trovato**: per un negozio senza traffico suo la «forma media degli altri» sommava gli ingressi di
  tutti i negozi (`storicoTraffico` raggruppa per data). Alle 11 dei feriali di novembre: 88,8 ingressi invece
  di 9,7-25,6. Roma Soratte aveva così fabbisogno di 4 persone tutto il giorno e 334 ore sotto MODA.
- **Traffico di riferimento**: `outlet_shift_rules.traffico_da_outlet_id` (migration 391, NZ e Zago), scelto in
  «Regole dei turni». Roma Soratte = Valmontone (Patrizio). Senza riferimento: media vera (`mediaFraNegozi`).
  Un solo punto per tutte le pagine: `caricaStoricoNegozio` in `organicoDati.ts`.
  **Il riferimento resta finché il negozio non ha 6 mesi di traffico suo** (Patrizio, 24/11/2026: Roma Soratte
  arriva nel report MODA di dicembre con un mese solo, che non dice niente di Natale e saldi). `MESI_STORICO_PROPRIO`
  e `storicoProprioBasta` in `organicoDati.ts`: dal primo all'ultimo giorno di traffico proprio almeno 6 mesi; vale
  anche per il controllo dei periodi speciali (`caricaIngressiGiornalieri`). Senza riferimento il traffico proprio
  vale da subito, come prima.
- **Weekend senza riposi**: la variante «nessun sabato né domenica liberi» non sceglie più la migliore fra le
  rotazioni (regola del 02/11): `weekendSenzaRiposi` porta nel weekend un turno feriale della stessa settimana
  di chi resta senza turno il sabato o la domenica, se il feriale resta coperto e con due persone.
- **Turni nel buco**: in `proponiConStrategia` il turno partiva dall'inizio del buco, quindi con poche ore tutti
  partivano all'apertura (10-15, 10-15, 10-15). Ora parte dove copre più persone mancanti (`inizioNelBuco`); a
  parità di persone mancanti vince la mezz'ora con meno persone, e fra le strategie a parità di ore scoperte
  quella con la mancanza più distribuita (`mancanzaQuadrata`).
- Misure sugli stessi dati (novembre): Roma Soratte con traffico Valmontone 65 ore sotto MODA (prima 334),
  0 ore vuote; Valdichiana da 17,2 a 13,1, Valmontone da 31,7 a 29,0, Torino invariato (3,7), sul motore online.
- Riposi scelti a mano dalla finestra della casella, anche nelle simulazioni (`shift_plan_weekend_off`).

## Orari e fabbisogno: un solo salvataggio (11/11/2026)

Caso: l'11/11 alle 10:40 Patrizio ha scritto le fasce di Roma Soratte e ha premuto «Salva regole». Ogni riquadro salvava solo il suo, quindi nel database è arrivata la riga di `outlet_shift_rules` e nessuna di `outlet_staffing_needs`; cambiando negozio le fasce sono sparite senza avviso.

Da allora in `src/components/OrariNegozio.tsx`:
- qualunque «Salva» salva tutto quello che è cambiato (orari, fabbisogno, regole) e dice cosa ha salvato e cosa no (`salva`, `aperte`);
- una barra gialla resta in alto finché c'è qualcosa di non salvato;
- chi cambia negozio o scheda con modifiche aperte viene fermato (`guardia`, passata da `TurniNegozi.tsx`): salva ed esci, esci senza salvare, resta;
- aggiungere o togliere un giorno speciale rilegge solo i giorni, senza cancellare le modifiche aperte negli altri riquadri;
- due fasce dello stesso giorno con lo stesso inizio danno un messaggio chiaro invece dell'errore del vincolo `UNIQUE (outlet_id, giorno, dalle)`.

## Pausa: nessuna fino a 6 ore lavorate comprese (11/11/2026)

- Regola di Patrizio: fino a 6 ore di lavoro comprese nessuna pausa, oltre 6 e sotto 8 mezz'ora, da 8 un'ora.
  10-16 = 6 ore senza pausa, 10-18 = 7,5 + 30', 10-19 = 8 + 1 h, 10-20 = 9 + 1 h. Prima la mezz'ora scattava già
  a 6 ore esatte (`pausaPer` con `>=`, ora `>` sulla soglia normale; quella da 8 resta `>=`).
- Finestra del turno: `presenzaGiusta` lavora a mezz'ore; una presenza che non torna (6 e mezza, 8 e mezza) si
  allunga di mezz'ora (10-16:30 → 10-17, 10-18:30 → 10-19), alla chiusura anticipando l'inizio.
- Copertura: resta l'opzione 2 decisa da Patrizio. Chi ha il turno conta in negozio per tutto il turno, perché
  la pausa la prendono le ragazze quando il negozio è vuoto; le presenze verificano che la facciano.
- I turni già salvati non cambiano: le loro ore si contano con la pausa scritta nel turno.

## Regole dell'11/11/2026: weekend tutti, giorno libero fisso, vice responsabile, mese e settimana (11/11/2026)

Tutto nasce dal piano 9-15/11 fatto a mano dalle ragazze di Roma Soratte, che Patrizio ha chiesto
di confrontare con le regole. Qui c'è il filo intero: cosa si è visto, cosa ha deciso, cosa è nel
codice, cosa è stato fatto sui dati.

### Cosa si è visto nel piano fatto a mano (Roma Soratte, 9-15/11)
Misure con `oreScoperte` e `oreSottoModa`, fabbisogno salvato del negozio (fasce 1-2-1, soglia 25
feriali e 35 weekend, traffico di Valmontone di novembre 2025: Roma Soratte non ne ha di suo).
- Regole rispettate: ore di contratto esatte (40, 30, 30, 30), nessun turno sotto le 4 ore, 6 giorni
  a testa, mai una persona sola, negozio mai vuoto.
- 130 ore pianificate su 128 necessarie, ma **11,5 ore scoperte**: lunedì 8,5 ore oltre il fabbisogno
  (quattro persone in turno, fino a quattro insieme alle 14), domenica 21 ore su 28 (due persone
  dove ne servono quattro fra le 16:30 e le 19:00), tre buchi al cambio turno nei feriali.
- Aperture e chiusure sbilanciate (una persona chiude 4 volte, un'altra apre 4 volte).
- Lezione: le ore bastavano, erano nel posto sbagliato. Nei feriali due turni lunghi che si
  incrociano (10-18 e 12-20) coprono le fasce senza buchi e liberano ore per la domenica.

### Decisioni di Patrizio, nell'ordine in cui le ha prese
1. **Sabato e domenica lavorano tutti**, in tutti i negozi; «posso scegliere di spostare i turni».
2. **Niente coppie fisse**: «non si sa come vanno d'accordo».
3. **Stesso giorno libero, il più possibile**, «per potersi organizzare metodicamente». Lo sceglie
   il sistema, «poi semmai viene cambiata».
4. **Ore fino al contratto, per negozio**: prima venerdì, sabato e domenica. Nata perché a Roma
   Soratte le persone sono assunte dal 2 novembre e non hanno ferie da scalare.
5. **Black Friday solo da venerdì**: l'evento era 23-29/11 per tutti i negozi, ora è 27-29/11
   (modificato l'11/11/2026 in `outlet_events`; da lunedì a giovedì ferie di nuovo richiedibili e
   niente straordinari). Gli straordinari proposti vanno evidenziati: «potrebbero non essere accettati».
6. **Vice responsabile** in ogni negozio, per il versamento in banca: il lunedì una fra responsabile
   e vice deve esserci. Il versamento si fa «sempre al bisogno» ed è in cassa continua (nessuna
   fascia oraria). Ferie insieme vietate **solo se cade un lunedì**. «Crea lo strumento e poi si
   vanno a inserire» i nomi.
7. **Si lavora sul mese e si pubblica la settimana**: «le settimane fatte in un'unica volta dal
   sistema mensile», poi modifiche «mantenendo le regole ed evidenziandole quando si va in deroga».
8. **La settimana finisce all'ultimo giorno del mese** e quella dopo «si porta dietro le ore della
   settimana dello scorso mese»: nata dalla settimana 30/11-06/12, dove un lunedì aggiunto a mano
   sopra il piano di dicembre faceva vedere 47,5 ore su 40 che non erano straordinari.
9. **Stampa della settimana** con la grafica New Zago, da dare o mandare per mail (la mail la manda
   Patrizio). Sul foglio: colonna Ore visibile a tutte, righe «apre» e «chiude», nessuna nota in
   fondo su pause, cambi turno e straordinari. Mock-up approvato l'11/11/2026.
10. **Cancellare i piani esistenti di tutti i negozi** e ripartire dal motore nuovo.

### Dove le regole si scontrano, e come si è risolto
- Giorno libero fisso contro coppie a rotazione: con tutti i liberi fissi le coppie dei feriali
  sono sempre le stesse. Un solo giorno fisso a testa; gli altri liberi ruotano.
- Weekend tutti contro minimo delle fasce: se le ore non bastano vince il weekend (coerente con
  `weekendSenzaRiposi` dell'11/11), ma mai lasciando un giorno vuoto o con una persona sola.
- Weekend tutti contro ore di contratto: la persona a tempo pieno finisce a 6 giorni su 7 con
  turni corti nel weekend; le part-time fanno weekend lungo e due feriali. È il prezzo, detto a Patrizio.
- Ore fino al contratto contro «niente turni in più» (29/10): scelta per negozio, default spenta.

### Nel codice
- `src/lib/ottimizzaTurni.ts`: `ottimizzaSettimana` (ricerca con seme fisso da due partenze, i
  turni già proposti e la settimana costruita da zero; poi discesa casella per casella e
  riparazione del weekend), `PESI`, `scegliGiorniLiberi`, `coppieFeriali`, `derogheSettimana`.
  Mai peggio della partenza; le ore già oltre il contratto nei turni di partenza (straordinari
  ammessi, anticipo nelle settimane a cavallo) restano possibili, oltre si va solo nei giorni di evento.
  Tempi: circa 0,2 secondi a settimana con quattro persone (il conto non alloca; i giri calano con le persone).
- `pianificaMese`: ultimo passo di ogni settimana, argomento `nuove` (giorno libero, guida, coppie
  prima), restituisce `giorniLiberi`. Tutti i test di prima passano senza modifiche.
- Piano settimanale (`PianoTurni.tsx`): pezzi di settimana per mese (`mese`, `date`, `fuori`,
  `oreFuori`), riquadro delle deroghe, «Stampa / PDF», «libero fisso» sotto il nome, etichetta di
  responsabile e vice, proposta che passa dal motore nuovo.
- Piano del mese (`PianiMensili.tsx`): una sola variante, il primo piano vero diventa «scelto».
- `src/lib/stampaOrario.ts`: PDF vettoriale (logo New Zago disegnato, niente immagini); per gli
  altri tenant il nome dell'azienda al posto del logo.
- `src/lib/guidaNegozio.ts`, `src/lib/regoleNuoveDb.ts`.
- Migration 395 (riempi_contratto, employee_giorno_libero, turni ufficiali solo pubblicati nel piano
  scelto) e 393 (vice responsabile, storico, blocco ferie del lunedì con trigger su `leave_request_days`).

### Misure del motore nuovo (Roma Soratte, dati veri, 11/11/2026)
| Settimana | Proposta di prima | Motore nuovo | Con «ore fino al contratto» |
|---|---|---|---|
| 16-22/11 | 7 ore scoperte, venerdì vuoto dalle 17 alle 20, 120 ore | 0 scoperte, weekend tutti, giorni fissi rispettati | 0 scoperte, 130 ore su 130 |
| 23-29/11 (Black Friday) | 21,5 ore scoperte | 0 scoperte, 157 ore di cui 27 di straordinario, tutti da venerdì a domenica | uguale |

Il piano costruito a mano per le stesse settimane dava 0 scoperte con 130 e 156 ore: il motore ci arriva.

### Sui dati (New Zago, 11/11/2026)
- Roma Soratte, novembre: caricate in bozza (`origine = 'proposta'`, senza piano) le settimane 9-15
  (il piano delle ragazze, ricopiato dalla schermata di Patrizio), 16-22, 23-29 (con gli
  straordinari del Black Friday nei turni) e lunedì 30. 64 turni. Giorni liberi fissi di novembre:
  Bianchi lunedì, Gentili martedì, Angelini mercoledì, Basile giovedì.
- Verifica presenze: nessuna delle quattro aveva attivato l'app, nessuna timbratura vera (solo il
  dipendente di prova), avvisi di ritardo accesi. Ordine giusto: prima attivano l'app, poi si pubblica.

**Attenzione alle bozze messe a mano senza piano.** `timbrature_turni_ufficiali` considera ancora
ufficiale un turno senza piano con `origine = 'manuale'` anche in bozza (decisione del 05/11): una
bozza da approvare caricata da fuori va messa con `origine = 'proposta'`. Dentro un piano scelto,
dalla 395, vale solo il pubblicato.

## Modello in prova a Roma Soratte: i quattordici punti (11/11/2026)

Patrizio, 11/11/2026: le regole nuove si provano **solo a Roma Soratte**; gli altri sette negozi
restano come sono, pause salvate comprese. Dopo la prova decide lui se diventa il modello di tutti.
Questa sezione sostituisce le decisioni prese lo stesso giorno su «pause da 10 e 30 minuti tolte
dalle ore» e «domenica due persone all'apertura», che non valgono più.

I punti, nell'ordine in cui comandano:
1. **Comanda il negozio**: orario di apertura e chiusura e giorni chiusi da «Orari e fabbisogno»;
   il negozio non resta mai senza una persona.
2. **Lunedì** responsabile o vice in negozio (sole a poter fare il versamento). Gli altri giorni
   possono mancare tutte e due.
3. **Giorni a massima intensità**: sabato, domenica, festivi e giorni speciali (Black Friday e
   quelli fra gli eventi). Lavorano tutte, senza ferie, permessi o riposi; un'eccezione la accorda
   un responsabile (utente con la funzione di Veronica o di Denise). All'apertura una persona sola
   per mezz'ora al massimo, alla chiusura per un'ora al massimo. La responsabile fa 10-19.
4. **Giorno libero fisso** e niente coppie fisse, per quanto possibile.
5. **Pause**: fino a 6 ore di turno nessuna; oltre 6 e fino a 8 dieci minuti timbrati e NON tolti
   (10-18 = 8 ore); sopra le 8 mezz'ora timbrata e tolta (10-19 = 8,5; 10-20 = 9,5).
6. **Straordinari** solo nei giorni forti, oppure per la persona in più chiesta dalla direzione per
   **ricarico del magazzino o allestimento** (anche in un feriale, segnata col suo motivo). Si
   contano a ore e mezz'ore.
7. **Contratto a settimana**; il mese finisce l'ultimo giorno e il successivo si porta dietro le ore.
8. **Stampa** della settimana o del mese con la grafica dell'azienda; sul foglio solo orario e ore,
   **niente pause** («questo lo definiamo successivamente»).

Nel codice:
- Due scelte del negozio in `outlet_shift_rules` (migration 399, NULL = spente): `pausa_corta_pagata`
  e `giorni_pieni`. `RegoleTurni.pausaCortaPagata` e `.giorniPieni`. Roma Soratte le accende con la
  `NZ_ONLY_…_400`, che porta anche le sue pause a 10 e 30: **va applicata insieme alla pubblicazione
  del frontend**, altrimenti il frontend vecchio toglierebbe i 10 minuti dalle ore.
- Pausa corta pagata: in `pausaMinuti` del turno resta solo la pausa che si toglie; quella pagata
  si ricava con `pausaPagataDelTurno` (turno oltre 6 e fino a 8 ore senza pausa tolta). `pausaPer`,
  `pausaMinimaPerPresenza` e `presenzaGiusta` in questa modalità ragionano sulle ore di turno.
  `oreLavorate` non cambia.
- Giorni forti: `giornoPieno` (sabato, domenica, festivi, eventi) vale solo con `regole.giorniPieni`.
  `fabbisognoDaTraffico` mette 1 persona la prima mezz'ora, tutte fino a un'ora dalla chiusura, 1
  dopo. Responsabile 10-19 (`PRESENZA_RESPONSABILE_WEEKEND`) e `straordinariWeekend` solo lì.
  Negli altri negozi il weekend segue fasce e traffico come prima.
- Straordinario: `shifts.straordinario_motivo` (`giorno_forte`, `ricarico`, `allestimento`);
  `ripartisciStraordinari` scrive lo straordinario della settimana sui turni dei giorni forti a
  mezz'ore quando si salva la proposta settimanale; il motivo si sceglie nella finestra del turno.
- Stampa: `dettaglioTurno` scrive solo le ore.

Misura a mano su Roma Soratte, novembre 2026 (quattro persone, 40 + 30 + 30 + 30): 17 ore di
straordinario in una settimana normale, 34,5 in quella del Black Friday, 29,5 nella 9-15 (feriali
già fatti dalle ragazze). Stima del costo: circa 21-22 € l'ora, circa 1.720 € a novembre (costo
dei colleghi dello stesso livello, gennaio-maggio 2026; da confermare con lo studio paghe).

Ancora da fare: lo straordinario scritto anche quando si salva il **piano del mese**
(`PianiMensili`), la stampa del mese intero dal gestionale, il blocco di ferie e permessi nei giorni
forti con l'eccezione accordata dal responsabile.

La pausa pagata nelle timbrature è fatta con la migration 401 (colonna `shifts.pausa_pagata_minuti`
calcolata da un trigger, ore timbrate che non la tolgono): vedi `TIMBRATURE_NOTES.md`.

## Regole per negozio: giorni caldi sulle fasce, riposi, responsabile e vice, periodi speciali (12/11/2026)

Decisioni di Patrizio del 12/11/2026, dopo la pubblicazione dell'11/11. Parte 1: dati e motore
(le pagine sono un lavoro a parte). Roma Soratte resta il negozio di prova; negli altri le scelte
nascono spente e i piani non cambiano (misura sotto).

**Cosa sostituisce delle decisioni dell'11/11**
- Lo **schema fisso dei giorni caldi** («una persona la prima mezz'ora, tutte fino a un'ora dalla
  chiusura, poi una») non c'è più. Patrizio ha salvato le fasce del sabato e della domenica di Roma
  Soratte (10-10:30 una, 10:30-11 due, 11-19 quattro, 19-20 una): **comandano le fasce, con MODA
  sopra**, come in ogni altro giorno. L'interruttore `giorni_pieni` resta e dice solo che sabato,
  domenica, festivi ed eventi sono giorni caldi: lavorano tutte, straordinari ammessi.
- **«La responsabile fa 10-19»** diventa: una fra responsabile e vice fa l'apertura e resta 9 ore,
  l'altra fa la chiusura, e si alternano.
  **Dal 26/11/2026 le ore di chi apre sono una regola che si accende e si spegne** (Patrizio: «la
  regola deve poter essere accesa o spenta, quindi non fissa come costante»):
  `outlet_shift_rules.caldi_ore_apertura_attiva` (migration 474; dalla 476 solo true = accesa, vale
  `caldi_ore_apertura`, 9 se vuota; false = spenta). Spenta, chi apre entra comunque all'apertura
  ma quanto resta lo decidono fasce, MODA e contratto, e la deroga `domenica_apertura` controlla solo
  l'ingresso (`oreDiChiApre` in `ottimizzaTurni.ts`). Interruttore accanto a «Chi apre resta (ore)».
  **Lo stesso giorno Patrizio l'ha spenta in tutti i negozi** (migration 475, NZ e Zago; Roma Soratte
  conserva le sue 9 ore in `caldi_ore_apertura`, che tornano se la regola si riaccende). Un negozio
  nuovo nasce con la colonna vuota, che **dalla 476 vale spenta** (Patrizio, 26/11/2026: «falla nascere
  spenta anche nei negozi nuovi»): vale solo `true`, `oreDiChiApre` restituisce null per NULL e false,
  e anche un negozio senza riga di regole la ha spenta. La pagina salva `true` o `false`.
- **Il giorno libero fisso scelto dal sistema** non c'è più dove il negozio ha scritto i riposi
  minimi: resta fisso solo quello deciso a mano; senza una scelta lo decide la turnazione.
- I due limiti «da sola al massimo mezz'ora all'apertura, un'ora alla chiusura» e «al massimo due
  nella prima mezz'ora» non sono regole a parte: stanno nelle fasce (Patrizio: «questo è già nelle
  fasce»).

**Le regole**
1. Giorni caldi: fasce del sabato e della domenica + MODA; festivi e giorni speciali singoli in un
   feriale usano le fasce del sabato (scelta del negozio: sabato o domenica) e la soglia MODA del
   weekend. Lavorano tutte.
2. Responsabile e vice: apertura (9 ore) e chiusura a turno nei giorni caldi; lunedì una delle due
   in negozio (invariato). Finché non sono caricate: chi ha più ore di contratto, a parità chi è
   assunta da più tempo (a parità anche di data, l'ordine dell'identificativo: scelta stabile).
3. Riposi: per legge almeno uno a settimana, sempre; il negozio ne chiede N a testa se possibile,
   distribuiti; più giorni preferiti e più giorni «mai» per persona, nei feriali.
4. Straordinari: solo nei giorni caldi, a mezz'ore, il più possibile pari; con un evento **prima i
   riposi, poi gli straordinari pari**.
5. Eventi: giorno speciale singolo = come un sabato; periodo speciale = regole proprie; due eventi
   sullo stesso giorno e negozio vietati; con fasce proprie le «persone in più» non si sommano.
6. Controllo MODA del periodo: stesso periodo dell'anno prima, ±3 giorni, confronto con gli stessi
   giorni della settimana delle 3 settimane prima e delle 3 dopo.

**Nel database** (migration 405, NZ e Zago; `NZ_ONLY 406` per Roma Soratte)
- `outlet_shift_rules`: `riposi_min_settimana`, `straordinari_pari`, `caldi_tutti_al_lavoro`,
  `caldi_straordinari`, `caldi_fasce_festivi` ('sabato' | 'domenica'), `caldi_guida_apre_chiude`,
  `caldi_ore_apertura`. NULL = come prima.
- `employee_riposi` (employee_id, company_id, `preferiti smallint[]`, `mai smallint[]`, giorni 1-5).
  I giorni liberi decisi a mano della 395 si copiano come preferiti.
- `outlet_events`: `tipo` ('giorno' | 'periodo'), `regole` jsonb, `regole_origine`
  ('sabato' | 'domenica' | 'evento' | 'manuale'), `controllo_moda` jsonb.
  Forma di `regole`: `{ apre, chiude, fasce: [{dalle, alle, persone}], moda, tutti, straordinari,
  guida, ferie, permessi, riposi_min }`, tutti facoltativi; `riposi_min` mai sotto 1 (vincolo).

**Nel codice**
- `turni.ts`: `RegoleTurni` con i campi nuovi (`regoleDaRiga`), `RIPOSO_LEGALE`, `opzioniGiorni`,
  `costruisciGiorni(..., opzioni)` che scrive sul giorno `caldo`, `tutti`, `straordinariCaldo`,
  `guida`, `senzaModa`, `fasceEvento`, `riposiMin`; `giornoPieno` legge `tutti` dal giorno;
  `eFestivo`. Senza opzioni i giorni restano quelli di prima.
- `pianoMensile.ts`: `fabbisognoDaTraffico` senza schema fisso (fasce + MODA, soglia del weekend
  nei giorni caldi, MODA spenta se il periodo lo dice); `pianificaMese` usa `sceltePerLaSettimana`
  e restituisce `straordinariTurni`; dove ci sono i riposi minimi non chiama `scegliGiorniLiberi`.
- `ottimizzaTurni.ts`: `sceltePerLaSettimana`, `contoSettimana`, `RegoleNuove.riposi` /
  `guidaCaldi` / `straordinariPari` / `giorniStraordinari` / `giorniFuori` / `vice`; nel conto chi
  apre e chi chiude, riposi mancanti, riposi in più al quadrato, riposo in un giorno «mai»,
  straordinari pari; `riparaRiposi` (toglie un turno feriale a chi ha meno riposi del minimo e fa
  risistemare la settimana con una ricerca breve); il massimo di 6 giorni lavorati vale sempre
  sulla settimana intera, anche se le regole del negozio dicessero 7; deroghe nuove `riposi`,
  `riposo_vietato`, `caldo_chiusura`.
- `guidaNegozio.ts`: `guidaConRipiego`. `eventiTurni.ts` (nuovo): `leggiRegoleEvento`,
  `eventoDaRiga`, `regoleDiPartenza`, `fasceDelGiorno`, `eventiInConflitto`,
  `riposiMinDellaSettimana`, `richiesteAmmesse`, `controlloModaPeriodo`, `ingressiPerGiorno`.
- `regoleNuoveDb.ts`: `caricaRiposi`, `salvaRiposi`, `caricaIngressiGiornalieri`, `caricaEventi`
  (tutte tolleranti dove tabelle o colonne mancano).
- `PianoTurni.tsx` e `PianiMensili.tsx`: solo il collegamento (opzioni dei giorni, eventi con
  regole, riposi, ripiego su responsabile e vice, straordinari scritti anche dal piano del mese).

**I pesi** (`PESI` in `ottimizzaTurni.ts`; chi li cambia rimisura tutti i negozi)
- `riposoMancante` 25.000: sotto il minimo delle fasce (110.000 la mezz'ora), sopra gli
  straordinari pari. Sopra le fasce, un riposo vale al massimo un'ora e un quarto di una persona
  che MODA chiederebbe in più. Sotto i 15.000, nella settimana del Black Friday, vinceva la parità
  degli straordinari e la responsabile restava con un riposo solo.
- `riposoVietato` 30.000, `riposoInPiu` 400 (al quadrato, solo sulla settimana intera),
  `straordinarioPari` 200.

**Misure del 12/11/2026**
- *Negozi con le scelte spente*: stessi dati (traffico di Valmontone di novembre 2025, due negozi
  inventati, settimane 16-22 e 23-29/11 con il Black Friday), motore di `main` e motore del ramo:
  81 turni su 81 identici, fabbisogno identico.
- *Roma Soratte*, dati veri (quattro persone 40 + 30 + 30 + 30, fasce salvate il 12/11, traffico
  di Valmontone, responsabile Angelini, vice provvisoria Basile), regole della 406:

| Settimana | Ore | Straordinari a testa | Riposi a testa | Scoperte | Giorni caldi |
|---|---|---|---|---|---|
| 16-22/11 | 144,5 | 4 · 3 · 3,5 · 4 | 2 · 2 · 3 · 2 | 0 | fasce coperte esatte (1 · 2 · 4 · 1); sabato apre Basile e chiude Angelini, domenica il contrario |
| 23-29/11 (Black Friday) | 166 | 4,5 · 10,5 · 10,5 · 10,5 | 2 · 2 · 2 · 2 | 0 | venerdì MODA chiede 3 persone anche alle 10 e dopo le 19; apertura e chiusura a turno |

  Il piano fatto a mano e mostrato a Patrizio (con la regola di prima, tutte dalle 10:30) dava
  16-22: 146 ore, 4 ore di straordinario a testa, 2 riposi a testa; 23-29: 163,5 ore, straordinari
  4,5 · 11 · 9 · 9, 2 riposi a testa. Il motore sta sugli stessi numeri con le fasce nuove.
- Tempo: circa 0,7 secondi a settimana, 1,4 quando deve riparare i riposi.

**Scelte fatte nel costruire, da confermare con Patrizio**
- Il ripiego su responsabile e vice e il «niente giorno fisso di sistema» valgono solo dove il
  negozio ha acceso le scelte (giorni caldi, riposi minimi): così gli altri negozi non cambiano.
- Apertura a turno: dentro la settimana si alternano da un giorno caldo all'altro; da una
  settimana alla successiva chi apre il sabato cambia.
- Un evento nuovo (giorno singolo o periodo) è un giorno caldo anche in un negozio con i giorni
  caldi spenti, perché qualcuno l'ha scritto apposta; gli eventi di prima no.
- «Sopra la media» nel controllo MODA: più del 10% sopra gli stessi giorni delle settimane vicine.

**Resta da fare (parti 2 e 3)**: le pagine (Turni che parte dal negozio, «Regole e orari» con le
schede, finestra degli eventi con il controllo MODA, giorni di riposo per persona), il blocco di
ferie e permessi nei giorni caldi e nei periodi lato database, con chi approva; lato database il
blocco del lunedì usa ancora solo responsabile e vice caricate (`ferie_lunedi_conflitti`, 393):
per farlo valere con la vice provvisoria serve una funzione SQL che ripeta la regola di
`guidaConRipiego`. Il trigger `trg_outlet_events_fabbisogno` oggi protegge le «persone in più»:
le fasce dentro `regole` sono fabbisogno allo stesso modo e vanno protette quando la pagina le scrive.

## Lunedì a due persone, pezzi di settimana, straordinario ricalcolato, chi non è più in servizio (12/11/2026)

Quattro richieste di Patrizio del 12/11/2026, nate guardando il piano di Roma Soratte.

### 1. Lunedì 30/11: quattro turni da 4 ore «in linea»

**Cosa si vedeva**: nel piano del mese di novembre il pezzo di settimana di un giorno solo (lunedì
30) dava quattro turni da 4 ore (10-14, 12-16, 14-18, 16-20), ognuno «4 di 4 h in linea».

**Causa**: in `pianificaMese`, quando l'altro mese della settimana non è ancora pianificato,
`contrattoSett` dava al pezzo una quota in proporzione al traffico MODA dei giorni, con il minimo
di un turno (`turnoMinOre`, 4 ore). Per un lunedì su sette la proporzione è piccola e a tutte
toccavano 4 ore: per coprire le 16 ore di presenza del giorno servivano tutte e quattro, e ognuna
risultava «in linea» con una quota che non era il suo contratto. La proposta settimanale di
`PianoTurni` non ha il difetto: lì il pezzo usa già il contratto della settimana meno le ore dei
turni dell'altro mese.

**Correzione** (`pezzoLibero`, `quotaPezzi`): nei negozi con i giorni caldi, i riposi minimi o il
lunedì in due, e senza «ore fino al contratto», il tetto del pezzo è il contratto della settimana
intera limitato da quello che i giorni del pezzo reggono (`Math.min(intere, capienza)`). A piano
fatto la quota del pezzo diventa quello che è stato messo in turno (più ferie e trasferte): il
riepilogo dice «in linea» perché è vero, e il resto del contratto resta ai giorni del mese dopo,
che lo riceve come ore già nei turni (`oreFuoriMese`).

**Misura sul motore vero** (Roma Soratte, dati letti dal database: contratti 40/30/30/30, fasce
salvate, regole con la scelta nuova, traffico di Valmontone 2025):

| | prima (main) | dopo |
|---|---|---|
| lunedì 30/11 | 4 persone, 4 turni da 4 ore | 2 persone: 10-20 e 12-18, 15,5 ore, nessuna fascia scoperta |
| quota del pezzo | 4 ore a testa | 9,5 e 6 ore a chi lavora, 0 alle altre |
| 1-6 dicembre | n.d. | contratto 30,5 / 30 / 24 / 30 (il resto dopo il 30/11) |

**Negozi senza le scelte nuove**: stesso difetto (due negozi di prova, uno con fasce e cinque
persone, uno «ore fino al contratto» con quattro: lunedì 30/11 quattro turni da 4-6 ore, quota 4
ore a testa). **Non toccati**: i turni del mese escono identici a `main`, byte per byte. Se e
quando estendere la correzione lo decide Patrizio.

### 2. Lunedì a due persone, coppia a rotazione

Scelta del negozio `outlet_shift_rules.lunedi_due_persone` (migration 408, NULL = spenta), accesa a
Roma Soratte (`NZ_ONLY 409`), interruttore nella scheda 5 «Riposi» di «Regole e orari».

- `tettoDelLunedi` (in `fabbisognoDaTraffico`): il lunedì fabbisogno, minimo delle fasce ed esatto
  non superano `LUNEDI_MAX_PERSONE` (2). Se le fasce salvate chiedevano di più: `lunediFasceOltre`.
- `ottimizzaSettimana`: `PESI.lunediTroppi` (50 milioni a persona in più: sotto «una persona
  sola», sopra «lunedì con responsabile o vice») e `PESI.lunediStessaCoppia` (60 mila per la coppia
  del lunedì prima, metà e un quarto per i due lunedì ancora prima).
- Lo storico: `coppieDeiLunedi` sui turni veri delle tre settimane prima (`caricaLunediPrima`); nel
  piano del mese ogni settimana aggiunge il suo lunedì (`lunediVisti`).
- Deroghe a mano: `lunedi_troppi`, `lunedi_coppia`, `lunedi_fasce` in `derogheSettimana`.

Conflitti decisi: la coppia contiene sempre responsabile o vice (vince la regola del lunedì, la
rotazione gira fra le coppie valide: con una responsabile e una vice su quattro persone le coppie
valide sono cinque); fasce o MODA che chiedono la terza persona perdono contro il tetto; «mai una
persona sola» resta, quindi due esatte. Un lunedì festivo o dentro un evento segue le regole dei
giorni caldi e non il tetto (confermato da Patrizio il 12/11/2026).

Senza traffico MODA: il tetto vale lo stesso. Nel piano settimanale di un negozio senza traffico
`giorni` passa da `tettoDelLunedi` prima di arrivare al motore (fasce tagliate a due, `lunediDue`
acceso per il controllo della coppia); in `pianificaMese` con `fabbisognoFisso` idem. Prima il
tetto stava solo dentro `fabbisognoDaTraffico` e quei due casi lo saltavano.

Misura (Roma Soratte, piano del mese): lunedì 16/11 Bianchi + Basile, 23/11 Gentili + Basile,
30/11 Angelini + Bianchi, 7/12 Angelini + Gentili, 14/12 Angelini + Basile. Sempre due, mai la
stessa coppia di fila, sempre con responsabile o vice.

### 3. Chi non è più in servizio

`presenzaNeiTurni` (`organico.ts`): nel piano settimanale si vede chi è in forza nel negozio in
almeno un giorno del periodo. Chi esce a metà periodo porta «in servizio fino a…»; chi non è più
in forza ma ha un turno salvato resta con l'etichetta «non più in servizio: ha ancora turni», e
sparisce appena il turno è tolto. Le altre liste (piano del mese, «Persone e riposi», scelta di
responsabile e vice, stampa) usavano già solo chi è in servizio.

### 4. Straordinario non ricalcolato

`ore_straordinario` (motivo `giorno_forte`) si scriveva alla proposta e restava quello anche dopo
aver accorciato, allungato, spostato o tolto un turno. Ora `straordinariDaRiscrivere` rifà il
conto della settimana per persona (ore dei turni meno contratto, meno lo straordinario segnato per
ricarico o allestimento e quello dei giorni non forti, che restano come sono) e lo divide a
mezz'ore sui turni dei giorni forti con `ripartisciStraordinari`; `riallineaStraordinariForti`
(`straordinariDb.ts`) rilegge i turni salvati e riscrive solo quelli che cambiano. Parte dopo la
finestra del turno, il trascinamento, le mosse fra persone e la copia della settimana nel piano
settimanale; dopo la finestra del turno, le mosse e «aggiungi finestra» nel piano del mese.

#### Correzioni dei revisori (12/11/2026, stessa PR)

1. **Uno straordinario scritto a mano non si sovrascrive.** `shifts.straordinario_a_mano`
   (migration 408): `true` = scritto da una persona dalla finestra del turno (spunta, ore o motivo
   toccati; anche «aggiungi finestra» come straordinario nel piano del mese), `false` = scritto dal
   ricalcolo, NULL = proposta del sistema o turni di prima. `ricalcoloStraordinari` tiene fermi i
   turni a mano, quelli per ricarico e allestimento, quelli dei giorni non forti e quelli di un
   mese chiuso: il loro straordinario conta come già assegnato, si divide solo il resto. Togliere
   la spunta scrive `false` e zero ore: il turno torna al calcolo del sistema (la finestra lo dice
   sotto la spunta). **Dove la colonna manca (Made, o prima della 408) il ricalcolo non parte**:
   la lettura fallisce con 42703 e `riallineaStraordinariForti` torna `saltato`, in silenzio.
   Un turno a mano dato a una collega porta con sé il suo straordinario a mano.
2. **Solo chi è stato toccato.** `riallineaStraordinariForti` riceve `persone` e legge solo i loro
   turni. Piano settimanale: la persona della finestra, tutte e due in una mossa, chi ha ricevuto
   turni nella copia della settimana. Piano del mese: solo la settimana del turno toccato (prima
   rifaceva tutte le settimane del mese per tutte).
3. **Mesi chiusi.** Prima di scrivere si chiede `turni_mese_chiuso` per ogni mese dei turni letti
   (stesso criterio della pagina e del trigger `trg_shifts_mese_chiuso`): quei turni sono
   `bloccato`, non si riscrivono, e se per questo lo straordinario scritto è diverso da quello che
   verrebbe a mese aperto la persona finisce in `nonTorna` («Da guardare» nel piano settimanale,
   avviso nel piano del mese). Oggi le due pagine mostrano sempre giorni di un solo mese, quindi
   il caso «mezzo chiuso e mezzo aperto» scatta solo se cambia come si costruisce il periodo.
4. **Turni pubblicati: il giorno di pubblicazione non si sposta.** Scelta A, in attesa della
   conferma di Patrizio: lo straordinario calcolato si aggiorna anche sui pubblicati. `shifts.
   pubblicato_il` (408) lo tiene il trigger `trg_shifts_pubblicato_il` per ogni scrittore: `now()`
   quando il turno diventa pubblicato, NULL se torna in bozza o si annulla, fermo altrimenti.
   **Nessun backfill**: un UPDATE di massa farebbe scattare `trg_shifts_touch` (sposterebbe
   proprio `updated_at`) e `trg_shifts_mese_chiuso` (fallirebbe); alla prima modifica di un turno
   pubblicato prima della 408 il trigger gli scrive l'`updated_at` che aveva. Chi legge usa
   `giornoDiPubblicazione` (`pubblicato_il`, altrimenti `updated_at`; giorno in ora di Roma).
   Conseguenza: anche una modifica a mano a un turno già pubblicato non sposta più la data.
   `shifts.updated_at` lo leggeva solo la stampa del piano settimanale (`PianoTurni.tsx`, due
   punti): app, avvisi e funzioni SQL non lo usano.
5. **Errori.** Colonna mancante = silenzio. Ogni altro errore di lettura si lancia; se una
   scrittura fallisce le altre si provano lo stesso e poi parte `StraordinariNonAggiornati` («non
   è aggiornato per tutte … si ricalcola al prossimo salvataggio»). Le persone restano in attesa
   (`daRicalcolare`, per negozio e settimana) e il ricalcolo si ripete al salvataggio dopo.

### Correzioni della sera del 12/11/2026 (piani di Roma Soratte creati alle 20:17)

Patrizio ha creato novembre e dicembre con il codice appena pubblicato e ha visto tre cose sbagliate.

1. **Settimana 30/11-6/12: la responsabile al lavoro 7 giorni su 7, e l'1 e il 2 dicembre quattro
   turni da 4 ore a scaletta.** Una causa sola: `ottimizzaSettimana` usciva subito quando la
   settimana di partenza era rifiutata dal conto (`if (!Number.isFinite(c0)) return turni`). I passi
   prima dell'ottimizzatore non sanno dei giorni già lavorati nell'altro mese: mettevano la persona
   in turno tutti e sei i giorni del pezzo, il conto (che invece lo sa, `giorniGia`) rispondeva
   «infinito» e la proposta a spezzoni restava com'era. Ora da una partenza rifiutata la settimana
   si costruisce da zero; resta com'era solo se nemmeno da zero esiste una settimana valida (troppi
   turni fissi). Vale per **tutti i negozi**: la misura sul codice pubblicato dava persone 7 su 7
   nella stessa settimana anche a Brugnato (2), Franciacorta (3) e Palmanova (1). Dopo: nessuna.
2. **Quali turni dell'altro mese contano** (`src/lib/turniFuoriMese.ts`, `turniCheValgono`, usata da
   piano del mese e piano settimanale): del piano scelto, e solo i suoi; senza piano scelto quelli
   senza piano (settimanali, a mano, pubblicati) o, se in quei giorni non ce ne sono, quelli del
   piano vero più recente anche in bozza. Prima le bozze contavano solo se il piano era «scelto»:
   dicembre creato un minuto prima di scegliere novembre contava i turni settimanali vecchi.
3. **Lunedì a due: una sola fra responsabile e vice** (Patrizio: il 30/11 erano in turno tutte e
   due). `PESI.lunediDueGuide` (2.000.000: sopra rotazione e riposi, sotto il tetto delle due
   persone e la guida del lunedì), `PESI.lunediStessaGuida` (30.000: le due si alternano da un
   lunedì all'altro quando possibile), deroga `lunedi_due_guide` nel riquadro «Da guardare».
   Misura su Roma Soratte: 9/11 Gentili-Angelini, 16/11 Bianchi-Basile, 23/11 Bianchi-Angelini,
   30/11 Gentili-Basile, 7/12 Gentili-Angelini.

4. **Il riposo che non si può garantire non passa in silenzio** (revisore, 12/11/2026 sera).
   - Nel conto (`costo` in `ottimizzaTurni.ts`) i vincoli duri (riposo di legge, giorni massimi, ore
     oltre il contratto) rifiutano solo se la persona ha turni che il motore può toccare (`suoi` > 0).
     Se a romperli sono già da soli i turni fissi (a mano, pubblicati, trasferte, giorni lavorati
     nell'altro mese) la settimana non è più «impossibile»: a quella persona non si aggiunge niente,
     il resto si sistema. Prima in quel caso il motore lasciava tutta la proposta grezza.
   - `senzaRiposoDiLegge(giorniDelPezzo, lavorati, gia)` e `derogheSettimana({ giorniGia })`: la
     deroga «non ha un giorno di riposo» compare anche sui pezzi di settimana a cavallo di mese
     (prima scattava solo con sette giorni a video). In rosso in «Da guardare».
   - `EsitoPianoMese.senzaRiposo` (persona e lunedì della settimana): il piano del mese lo scrive nel
     riepilogo e lo mostra in rosso sulla scheda del piano, nel piano aperto e nell'avviso di creazione.
   - Lettura dei turni e dei piani dell'altro mese fallita: errore a video, nessun piano creato e
     nessuna proposta settimanale (`caricoFallito` in `PianoTurni.tsx`). Meglio niente che alla cieca.
   - `turniCheValgono`: senza piano scelto i turni senza piano contano sempre; se fra loro non c'è
     una proposta settimanale in bozza si aggiungono quelli del piano più recente, senza contare due
     volte la stessa persona nello stesso giorno. Un turno a mano non nasconde più il piano del mese.
   - Misura sugli otto negozi, novembre e dicembre, contro il commit prima (21d52e0): zero turni
     diversi; nessuno 7 su 7 in nessuna settimana, compresa quella a cavallo novembre-dicembre.

Misura sugli altri sette negozi, novembre e dicembre, contro il codice pubblicato: novembre
identico ovunque; dicembre identico a Barberino, Torino, Valdichiana e Valmontone; cambia a
Brugnato, Franciacorta e Palmanova, dove la prima settimana aveva persone senza riposo (ore
scoperte uguali o in calo: Brugnato da 51,73 a 49,73).

**Scegliere un piano del mese nasconde i turni settimanali di quel mese** (quelli senza piano: il
piano settimanale mostra solo i turni del piano scelto). Non li cancella: restano nel database. La
pagina avvisa prima («Il mese ha già N turni fatti dal piano settimanale»). I turni messi a mano
dentro un piano spariscono solo togliendo il piano intero (con conferma) o cancellandoli uno a uno.
Non c'è un registro delle cancellazioni dei turni: cinque bozze a mano di Roma Soratte (7-27/11),
viste alle 20:20 e sparite un minuto dopo, non si possono ricostruire. Da valutare un registro.

**Registro dei turni pubblicati tolti (17/11/2026, migration 424).** Patrizio: «solo per i turni che
sono stati pubblicati, non le prove». Il trigger `trg_shifts_registra_pubblicato_tolto` (AFTER UPDATE OF
stato OR DELETE su `shifts`) scrive in `turni_pubblicati_tolti` ogni turno che era `pubblicato` e viene
annullato (`annullato`, con `annullato_motivo`), torna in bozza (`ritirato`) o viene cancellato
(`cancellato`; oggi lo impedisce `trg_shifts_no_hard_delete`, la riga c'è per sicurezza): il turno
com'era in `turno` jsonb, chi (`auth.uid()` e nome) e quando. Le bozze non si registrano, quindi le
cinque bozze di Roma Soratte resterebbero comunque senza traccia: è la scelta di Patrizio. Le modifiche
all'orario di un turno pubblicato che resta pubblicato non si registrano. Il registro è fermo
(`trg_turni_pubblicati_tolti_fermo`), si legge con i recinti di `shifts`, scrive solo il trigger. Nel
piano settimanale: riquadro «Turni pubblicati tolti in questa settimana»
(`src/components/TurniPubblicatiTolti.tsx`), che non compare se la tabella manca o è vuota.

Debito (in parte chiuso sopra): **pezzo di settimana a inizio mese** (es. 1-6 dicembre). Le ore già nei turni dei giorni
del mese prima (`oreFuoriMese`) si leggono quando si genera il piano; se quei turni cambiano dopo,
il contratto del pezzo resta quello di allora, e con lui lo straordinario ricalcolato. Si
riallinea solo rigenerando il piano. Non corretto in questa PR.

Limiti noti: nel piano del mese la finestra del turno non scrive il motivo, quindi lì uno
straordinario su un giorno forte è sempre «giorno forte» (ma se è scritto a mano resta fermo lo
stesso, per la colonna `straordinario_a_mano`); in un pezzo di settimana in coda al
mese è straordinario solo quello che supera la settimana intera, senza togliere i turni del mese
dopo; dopo una modifica alle ferie fatta dalla stessa finestra il conto usa le ferie lette prima
(si riallinea alla modifica successiva).

## Pezzo di settimana: vale in tutti i negozi (12/11/2026 sera)

Patrizio: «sistema anche gli altri e pubblica». `pezzoLibero` in `pianificaMese` non guarda più le
scelte del negozio: è spento solo con «ore fino al contratto» accesa (oggi in nessun negozio), dove
il pezzo resta in proporzione per non prendersi tutte le ore della settimana.

Misura sui dati veri, sette negozi, contro e0e06c2 (traffico in media per giorno della settimana):

| Negozio | Scoperte nov | Scoperte dic | Feriali a turni corti (nov+dic) |
|---|---|---|---|
| Barberino | 2,14 = | 10,17 → 1,38 | 1 → 0 |
| Brugnato | 39,65 = | 49,73 → 44,95 | 1 → 2 |
| Franciacorta | 2,21 = | 7,77 → 0 | 3 → 2 |
| Palmanova | 0,39 = | 8,5 → 0 | 1 → 0 |
| Torino | 2,56 = | 9,59 → 2,09 | 1 → 0 |
| Valdichiana | 3,29 = | 9,66 → 6,83 | 1 → 0 |
| Valmontone | 17,47 = | 13,71 → 5,79 | 3 → 1 |

Roma Soratte invariata (zero turni diversi). Nessuno 7 su 7, nessun giorno con una persona sola.
I lunedì 30/11 passano ovunque da quattro turni da 4 ore a due turni veri (10-20 e 12-18).

Restano, e non sono pezzi di settimana: Brugnato 21 e 23/12 (il 23 è nuovo: il mese si è
ridistribuito), Franciacorta 21 e 22/12 (settimana di Natale), Valmontone 2/11. Causa diversa,
da guardare a parte. A Brugnato nella settimana 30/11 una persona da 30 ore passa da 33,5 a 35
(già oltre il contratto prima: tre persone per coprire il negozio).

Nella settimana 30/11-6/12 chi resta più di 6 ore sotto il contratto passa da 5 a 7 persone:
sono ore che il traffico non chiede e restano da assegnare (regola 1), non un difetto.


## Ferie e permessi in linea con il mese nel piano del mese (14/11/2026)

Alla creazione del piano «con ferie e permessi» il sistema propone ferie e permessi pari al maturato del mese, li mette nel calendario come proposte (bordo tratteggiato) e calcola i turni tenendone conto. Approvare, spostare o togliere una proposta, o mettere e togliere una ferie dalla finestra del turno, fa ricalcolare i turni delle settimane toccate (`ricalcola` in `PianiMensili.tsx`): si rifanno solo i turni proposti dal sistema in bozza, mai quelli a mano o pubblicati, mai un mese chiuso. Regola, fonti, misura sugli otto negozi e limiti in `PIANO_FERIE_NOTES.md`, sezione «Ferie e permessi in linea con il mese». Librerie: `src/lib/ferieInLinea.ts` (pura, testata), `src/lib/ferieInLineaDb.ts`, riquadro `src/components/FerieInLinea.tsx`, migration 411.

## Giorni a spezzoni da 4 ore: i cinque casi rimasti aperti (16/11/2026)

Dopo la correzione del pezzo di settimana restavano cinque giorni feriali con tre o quattro persone, tutte con turni da 4-5 ore: Brugnato 21 e 23/12, Franciacorta 21 e 22/12, Valmontone 2/11 (misura sui sette negozi più Roma Soratte, dati veri di New Zago, novembre e dicembre 2026). Le cause sono tre, diverse.

- **Brugnato, settimana di Natale: manca personale, il motore non c'entra.** Sono in tre (la quarta è in assenza lunga da settembre) e il negozio chiude il 25 e il 26: il contratto della settimana cala di un sesto per ogni festa chiusa (`contrattoIntero` in `pianificaMese`: 40 → 26,7, 30 → 20), come per legge. Restano circa 13 ore al giorno per un negozio aperto 10 ore con due persone nelle ore centrali: tre turni da 4-5 ore sono l'unico modo per non lasciarlo vuoto. Una ricerca tre volte più lunga dà la stessa identica settimana. Le ore scoperte (44,95 a dicembre) lo dicono già nella pagina.
- **Valmontone, lunedì 2/11: è giusto così.** Una delle ragazze è in ferie da martedì a domenica e le restano 5 ore della settimana, che vanno al lunedì.
- **Franciacorta 21-22/12: la ricerca si fermava presto.** Le ore della settimana sono giuste (contratto meno il 25), ma il motore metteva quattro turni da 4 ore in fila dove ne bastavano due lunghi, con la stessa copertura. Il conto del motore (`contoSettimana`) giudica migliore la settimana a turni lunghi (3.240 contro 13.900): era la ricerca a non arrivarci. Misura su tutte le 88 settimane: in 34 la ricerca si fermava prima di una settimana che il conto giudica migliore.

### Cosa si è cambiato

Una mossa nuova nella rifinitura di `ottimizzaSettimana` (`unisciTurni` in `src/lib/ottimizzaTurni.ts`): in un giorno una persona allunga il suo turno fino a coprire anche quello di una collega, e la collega, se serve, prende il posto della prima in un altro giorno della settimana, così le ore di ognuna restano quelle. Tocca due o quattro caselle insieme, per questo le mosse a caso e la discesa casella per casella non la trovavano. **Passa solo se il conto scende**: l'ordine delle regole e i pesi non cambiano. `unisciTurniCorti` la espone per i test.

Scartata l'alternativa di allungare la ricerca: tre volte più giri danno il 4% di ore scoperte in meno ma 2,6 volte il tempo, e i giorni a spezzoni si spostano invece di sparire.

### Misura (stesso banco, stessi dati)

| | prima | con la mossa |
|---|---|---|
| ore scoperte, 8 negozi × 2 mesi | 142,27 | 140,50 |
| turni | 1.320 | 1.297 |
| ore di straordinario | 215,0 | 215,0 |
| giorni feriali a spezzoni | 5 | 3 |
| tempo totale / mese più lento | 20,8 s / 1,7 s | 22,9 s / 2,0 s |

Franciacorta: il 22 e il 23/12 diventano giorni a due persone con turni lunghi; il 21/12 resta a quattro pezzi. **Misurato il 17/11/2026**: anche la mossa con due unioni insieme (e il compenso in un altro giorno) non lo cambia, ed è giusto così: nella settimana di Natale le quattro persone sono già al contratto della settimana ridotto per la chiusura del 25 (24,5 su 25, 30 su 30, 27 su 28,3, 16 su 16,7). Due turni lunghi 10-18 e 11-20 danno la stessa copertura, ma chi allunga va oltre il contratto (straordinario) e chi lascia il turno può recuperare solo in giorni dove non serve. Si sistema solo a mano, con uno straordinario. La mossa non è stata tenuta. Valmontone 2/11: tre turni invece di quattro, con un turno pieno 10-19; novembre da 17,47 a 15,98 ore scoperte. Barberino dicembre da 1,38 a 0,96. Unico peggioramento: Franciacorta novembre da 2,21 a 2,35 ore scoperte, perché le settimane si concatenano (coppie viste, lunedì visti) e la ricerca parte da un'altra settimana prima. Restano i due giorni di Brugnato, che sono personale mancante.

## Chi può aprire e chi può chiudere il negozio (16/11/2026)

Patrizio: «non è un obbligo, è un'abilitazione: una persona appena assunta il primo giorno non può essere messa ad aprire o a chiudere, potrebbe non avere nemmeno le chiavi». Prima di questa data nessuna regola lo diceva: l'unica vicina era quella dei giorni caldi di Roma Soratte (una fra responsabile e vice apre, l'altra chiude).

- **Dati**: `employees.puo_aprire`, `employees.puo_chiudere` (migration 418, NZ e Zago). `true` abilitata, `false` no, `NULL` da indicare. Le persone di prima restano `NULL`; quelle nuove partono da `false` (default della colonna). Si scrivono nella scheda dipendente, riquadro «Apertura e chiusura del negozio» (`src/components/ChiaviNegozio.tsx`), solo dall'HR (`organico_e_hr`).
- **Quando vale in un negozio** (`chiaviDelNegozio` in `regoleNuoveDb.ts`): nessuna persona in forza «da indicare», e almeno due abilitate per l'apertura e due per la chiusura. Responsabile e vice contano sempre come abilitate. Le persone nuove delle simulazioni non sono abilitate. Dove le colonne mancano (Made) è spenta.
- **Nel motore** (`ottimizzaSettimana`, `RegoleNuove.chiavi`): nella prima mezz'ora almeno un'abilitata ad aprire, nell'ultima almeno un'abilitata a chiudere (`PESI.senzaChiavi`, 100 milioni: sotto la persona sola e la guida del lunedì, sopra il tetto del lunedì, il weekend e tutto il resto); pesa solo se quel giorno un'abilitata potrebbe esserci. Aperture e chiusure si dividono fra le abilitate in proporzione ai giorni lavorati nel mese (`PESI.chiaviPari`, 50 per la distanza al quadrato, vicino alle coppie a rotazione); il piano del mese porta i conti da una settimana all'altra (`contaChiavi`), il piano settimanale guarda solo la sua settimana. Deroga `senza_chiavi` nel piano settimanale.
- **Chi scrive le spunte** (revisori, 16/11/2026): la funzione `employee_chiavi_imposta` (418, SECURITY DEFINER), che le lascia scrivere all'HR dell'elenco (`organico_e_hr`) anche con un profilo che su `employees` non scrive, e a super_advisor e contabile; mai a responsabile di negozio, dipendente, operatore di cassa o chi non ha un profilo. Tocca solo le due colonne: `employees_write` non si allarga. Se non può, risponde con un errore invece di aggiornare zero righe in silenzio.
- **Limiti noti**: il piano settimanale divide aperture e chiusure solo dentro la settimana a video (niente conti delle settimane prima, che ha solo il piano del mese). Nei negozi con i giorni caldi, finché responsabile o vice non sono caricate il motore usa la scelta provvisoria (`guidaConRipiego`), che conta come abilitata, mentre la scheda la mostra con le sue spunte: conviene caricare responsabile e vice. Chi guarda con accesso limitato ad alcuni negozi e non vede una collega spegne la regola (dati a metà).
- **Conflitti verificati prima di scrivere**: negozio mai vuoto e mai una persona sola vincono (il giorno resta coperto e compare la deroga); accordi d'orario nessun conflitto (chi può solo il pomeriggio chiude e non apre); giorni caldi di Roma Soratte compatibili (responsabile e vice abilitate di diritto); lunedì in due a Roma Soratte: anche la collega del lunedì deve essere abilitata, altrimenti deroga; ferie: il piano ferie viene prima del piano del mese, nessun blocco nuovo (Patrizio).
- **Misura** (stesso banco dei sette negozi più Roma Soratte, novembre e dicembre 2026). Regola spenta: piani identici a main in tutti i 16 mesi. Ipotesi di prova «l'ultima assunta senza chiavi, le altre sì»: aperture e chiusure senza abilitata da 221 a 3 (Brugnato, personale mancante); bilancio molto più stretto (Torino dicembre: aperture per giorno lavorato da 0,26-0,53 a 0,53 per tutte); ore scoperte da 140,50 a 141,87; tempo +13%.

## Chiusura di metà giornata (23/11/2026, migration 446)

Forte dei Marmi (Zago) apre 10:00-13:00 e 15:30-19:00 (sabato fino alle 19:30). Patrizio ha scelto il 23/11/2026 di far gestire al gestionale la chiusura di metà giornata invece di scrivere un orario continuato finto.

- **Dati**: `outlet_opening_hours.chiusura_dalle/chiusura_alle` e le stesse colonne in `outlet_special_days`, facoltative (NULL = orario continuato, come prima). Vincolo: tutte e due o nessuna, dentro l'orario. Solo NZ e Zago; sul tenant Made le colonne non ci sono e la pagina non mostra il campo (`haChiusura` in `OrariNegozio.tsx`).
- **Quale chiusura vale in un giorno** (`costruisciGiorni`): quella del giorno speciale se ha un orario suo, nessuna se l'orario lo decide un periodo speciale, altrimenti quella della settimana tipo. Deve stare sulle mezz'ore.
- **Nella chiusura non serve nessuno**: fabbisogno, minimo, esigenza ed esatto a zero (`costruisciGiorni`, `azzeraChiusura` in fondo a `fabbisognoDaTraffico`), qualunque cosa dicano fasce, MODA o la regola delle due persone. La copertura lì vale 1 fisso (`coperturaLorda`), così nessun controllo «negozio vuoto» la conta.
- **La chiusura è la pausa**: chi la attraversa la passa fuori dal negozio, non pagata, e vale come pausa di regola (se la regola ne chiedesse una più lunga varrebbe quella): `pausaDelTurno`, `finestraLavoro`, `finestraDaFine`. 10-19 = 6,5 ore lavorate; il turno minimo di 4 ore si misura sulle ore lavorate, quindi a Forte i turni sono del tipo 10:00-16:30 o 12:30-19:00. Il lavoro massimo del giorno toglie la chiusura (`lavoroMassimoGiorno`).
- **Nessun turno comincia o finisce nella chiusura**: proposta settimanale, piano del mese e ottimizzatore lo rispettano (`fuoriDallaChiusura` e `lavP` in `ottimizzaTurni.ts`), e in fondo c'è la rete di sicurezza `applicaChiusure` (piano del mese e piano settimanale). L'editor del turno a mano impone come pausa la chiusura attraversata e blocca un inizio o una fine dentro la chiusura.
- **Negozi senza chiusura: niente cambia.** Ogni funzione nuova restituisce il comportamento di prima quando il giorno non ha `chiusura`; i test di sempre (`turni`, `pianoMensile`, `ottimizzaTurni`, `lunediDue`) passano invariati. Test nuovi in `chiusuraMetaGiornata.test.ts`.
- **Misura del 23/11/2026** (prova su dicembre 2026, Forte con quattro persone da 35, 35, 30 e 20 ore e un fabbisogno di una persona): da 50 turni sotto le 4 ore (10-13 e 15:30-19, la proposta spezzava il giorno sulla chiusura) a 0; tutti i turni a cavallo della chiusura hanno pausa 2 ore e mezza; nessuna mezz'ora aperta scoperta.

## Pausa di 30 minuti sopra le 6 ore, in tutti i negozi (25/11/2026)

Decisione di Massimo e Denise, riferita da Lilian allo studio Signorini il 25/11/2026 e confermata da
Patrizio lo stesso giorno: **nei negozi a orario continuato fino a 6 ore niente pausa, sopra le 6 ore
30 minuti, anche oltre le 8**. Vale per New Zago e Zago.

- Dati, non codice: `outlet_shift_rules.pausa_minuti = 30` e `pausa_lunga_minuti = 30` nei sette
  negozi di New Zago che avevano 30 e 60 (Barberino, Brugnato, Franciacorta, Palmanova, Torino,
  Valdichiana, Valmontone), a Roma Soratte (era 10 e 30) e nei due negozi di Zago (Firenze, Forte dei
  Marmi), che prima non avevano regole salvate e prendevano i valori di base 10 e 30.
- **Roma Soratte**: la prova della pausa corta pagata è chiusa (`pausa_corta_pagata = false`). Nessun
  turno futuro aveva minuti di pausa pagata. Il codice della pausa pagata resta, spento.
- **Forte dei Marmi**: dove c'è la chiusura di metà giornata (13:00-15:30) chi la attraversa ha come
  pausa la chiusura (sezione «Chiusura di metà giornata»); i 30 minuti valgono solo per chi lavora
  oltre 6 ore di seguito.
- Effetto: un 10-19 vale 8,5 ore lavorate + 30' invece di 8 + 1 ora. I turni già salvati non cambiano:
  la pausa nuova entra nei turni proposti o rifatti da qui in avanti.

## Avvisi dei turni e cambi d'orario nel registro (migration 466, 25/11/2026)

Patrizio: «sì aggiungile tutte e due… così che la dipendente possa riceverlo e vedere notifica oltre che su pc».

- **Registro**: `turni_pubblicati_tolti` ha anche `azione = 'cambiato'` (orario, giorno, negozio o persona di un turno pubblicato) con `turno` = prima e `dopo` = dopo. Lo scrive il trigger `trg_shifts_avvisi_e_cambi`. Nel piano settimanale il riquadro si chiama «Turni pubblicati cambiati o tolti».
- **Avvisi**: lo stesso trigger scrive `turni_avvisi` (una riga per turno pubblicato arrivato, cambiato o tolto, solo per giorni da oggi in poi, ora di Roma; un turno passato a un'altra persona = «tolto» per chi lo aveva e «pubblicato» per chi lo riceve). Le bozze non mandano niente; lo straordinario ricalcolato non cambia orario e non manda niente.
- **Telefono**: cron `turni-avvisi-tick` ogni 2 minuti → Edge Function `turni-notifiche` (NZ e Zago) quando una persona ha avvisi fermi da almeno 2 minuti. Un messaggio solo per persona (`riassuntoAvvisi` in `supabase/functions/turni-notifiche/riassunto.ts`, provato in `src/lib/avvisiTurni.test.ts`): una settimana pubblicata = «Il tuo orario è pronto»; un turno pubblicato e tolto prima dell'invio non dice niente. Toccando la notifica l'app apre la scheda Turni (`data.scheda = 'turni'`, già gestito dall'app 1.5). Esito in `turni_avvisi.esito`: `mandato`, `nessun_telefono`, `non_riuscito`, `niente_da_dire`.
- **Ritira e ripubblica** (revisori, 25/11/2026): un avviso «tolto» aspetta 15 minuti prima di partire (`turni_avvisi_da_mandare`), così una settimana ritirata e ripubblicata uguale non manda niente; nell'app `novitaDaMostrare` nasconde le coppie tolto/nuovo identiche e «Ho visto» segna letti solo gli avvisi mostrati (`app_dipendente_avvisi_turni_letti(p_ids)`). Avvisi del dipendente di prova nascosti (`demo_nascosto`).
- **App, anche dal computer**: `app_dipendente_avvisi_turni()` e `app_dipendente_avvisi_turni_letti()`. Scheda Turni: riquadro «Novità sul tuo orario» con «Ho visto»; pallino sulla scheda Turni e avviso nella scheda Oggi. Nel browser (`/app`) esce con Netlify; nell'app degli store il riquadro arriva con la prossima build (la notifica funziona già con la 1.5).

## La proposta segue il MODA arrotondato, anche nel motore (25/11/2026)

Patrizio, Roma Soratte, settimana 7-13/12/2026: le fasce dei feriali dicono una persona fino alle 12 e
due dalle 12 alle 18, ma il motore metteva la seconda dalle 11:30 il lunedì, il mercoledì e il giovedì.
- Causa: Roma Soratte usa il traffico di Valmontone (meno di 6 mesi di storia sua). Nei feriali di
  dicembre lun-gio alle 11 sono 34,9 ingressi, con soglia 25 fanno 1,40 persone: arrotondato una. Il
  venerdì 28,3 ingressi, 1,13 persone, e infatti il venerdì la seconda entrava alle 12.
- In `costo` (`ottimizzaTurni.ts`) il termine `scopertaEsatta` (1.000 a persona-mezz'ora) contava 0,4 di
  persona sotto MODA = 400, contro `inPiu` (200) per una persona intera in più: conveniva sempre
  aggiungere la seconda persona appena MODA superava di 0,2 il minimo delle fasce. Andava contro la
  regola «la proposta dei turni usa il fabbisogno intero».
- Ora l'esatto conta solo fino al fabbisogno arrotondato (`ex = min(esatto, fabbisogno)`): resta come
  spareggio fra soluzioni con la stessa copertura intera, non aggiunge più persone. Le ore sotto MODA
  della pagina (`oreSottoModa`) non cambiano: misurano ancora senza arrotondare.
- Effetto collaterale trovato dai test: «Ore fino al contratto» (`riempi_contratto`, spenta in tutti i
  negozi di NZ e Zago) si appoggiava a quella spinta per arrivare al contratto pieno. Ora la ricerca
  pesa le ore di contratto non in turno solo dove la scelta è accesa (`PESI.oreNonUsate`, 1.000 l'ora).
- Test: `ottimizzaTurni.test.ts`, «la proposta usa il MODA arrotondato sopra le fasce».
- Effetto da sapere (revisore, 25/11/2026): dove MODA chiede x,2-x,4 persone sopra le fasce, la
  proposta ne mette una in meno di prima. Nello scenario di prova il Black Friday da 2,4 persone passa
  da 3 a 2 persone dalle 10 alle 20: nessuna scopertura sul fabbisogno intero (`scoperture` vuoto), ma
  4 ore in più «sotto MODA» nel riepilogo (`oreScoperte` del piano somma `oreSottoModa`, non arrotondato).
  Dove serve una persona in più in un giorno forte si scrive nelle fasce o nell'evento (persone in più).
- Misura sui negozi veri non fatta in sessione: il motore si carica dalla pagina, non c'è uno strumento
  che lo faccia girare sui dati vivi fuori dal browser.


## Servizi negozi: scarico merce e pulizie (26/11/2026, migration 468)

Nata dal confronto di dicembre 2026 a Valmontone fra i turni scritti dalle ragazze e il piano del gestionale: il negozio riceve la merce il martedì all'apertura e lo scarico chiede due persone; il lunedì e il venerdì apre alle 9 per le pulizie. Il piano non lo sapeva: 0 martedì su 4 con due persone dalle 10 alle 12.

- **Tabelle** (NZ e Zago): `outlet_servizi` (regole ricorrenti: `tipo` scarico o pulizie, `giorno` 1-7, `dalle`, `alle`, `persone`; una riga per negozio, tipo e giorno) e `outlet_consegne` (calendario: una riga per negozio e data, `annullata`, `nota`; vale al posto della consegna abituale di quel giorno, i campi vuoti si prendono dall'abituale). RLS come le altre tabelle dell'organico; la responsabile passa solo dalle funzioni `responsabile_servizi`, `responsabile_consegna_salva`, `responsabile_consegna_togli` (negozi di `attendance_confermatori`, consegne passate da più di 7 giorni ferme).
- **Motore**: `applicaServizi` (`src/lib/serviziNegozio.ts`) è l'ultimo passo di `fabbisognoDaTraffico` (e del fabbisogno fisso / senza MODA in `pianificaMese` e `PianoTurni`). I servizi arrivano dentro `RegoleTurni.servizi`, caricati da `caricaServizi` (`serviziNegozioDb.ts`); dove le tabelle mancano (Made) è null e niente cambia.
  - Scarico: nelle mezz'ore dello scarico dentro l'orario (mai nella chiusura di metà giornata) fabbisogno, minimo, esigenza ed esatto almeno le persone dello scarico. Se ci sono già, invariati. Il giorno porta `scarico` per l'intestazione del piano.
  - Pulizie: se cominciano prima dell'apertura (al massimo 4 ore prima) il giorno comincia a quell'ora (`apre`), `apreVendita` resta l'apertura vera, `pulizie` per l'intestazione. Fabbisogno e minimo con le persone delle pulizie, esatto a zero (nessuna ora sotto MODA). Le due persone salvo prima e ultima ora sono già calcolate sull'apertura vera.
  - Idempotente: un giorno già passato di lì non cambia.
- **Interfaccia**: riquadro «Servizi negozi» in fondo alla pagina Turni (`ServiziNegozi.tsx`); scheda «Consegne merce» nella pagina della responsabile (`Responsabile.tsx`, stesso `CalendarioConsegne`). Nel piano settimanale l'intestazione del giorno mostra «Pulizie …» e «Scarico … · N persone»; nell'editor del piano del mese i giorni delle pulizie accettano turni dall'ora delle pulizie (`aperturaConPulizie`).
- **Non ancora**: il controllo delle ferie in `PianoFerie` non legge i servizi; la stampa mostra l'orario di vendita.
- **Misura**: test `serviziNegozio.test.ts` con `pianificaMese` vero (cinque persone, dicembre 2026): tutti i martedì con consegna hanno due persone dalle 10 alle 12, lunedì e venerdì un turno dalle 9, l'8/12 annullato nessun obbligo.

### Persone dedicate e tetto della giornata (26/11/2026, migration 475)

Nato dal piano di dicembre di Roma Soratte: il martedì 1/12 e 22/12 tre persone diverse (Tania tutto il giorno perché «non riposa mai» il martedì, la seconda persona spezzata in due turni da 4 ore), mai più di due insieme. Bisogno del martedì: 2 persone dalle 10 alle 18 (scarico 10-12 più le fasce 12-18).

- **Persone dedicate** (`outlet_servizi.dedicate`): per ogni servizio, in `ottimizzaSettimana` mancano `min(persone del servizio, dedicate che possono esserci)` meno le dedicate in turno nella finestra; ogni mancante pesa `PESI.dedicataAssente` (8.000: sopra coppie, turni e giorno libero, sotto riposi e persone che servono). Le dedicate che mancano e «non riposano mai» quel giorno pagano già `riposoVietato` e non si contano di nuovo.
- **Tetto** (`outlet_shift_rules.tetto_persone_giorno`, `tetto_giorni`): `applicaServizi` mette `GiornoPiano.tettoPersone` nei giorni scelti, tranne giorni caldi, festivi, eventi e lunedì a due. Ogni persona oltre pesa `PESI.personaOltreTetto` (40.000: sotto il minimo delle fasce, sopra i riposi). Patrizio: «vince la soluzione che mi rende meno ore di straordinario»; nei feriali lo straordinario è un vincolo duro, quindi il tetto cede quando le ore non bastano.
- **Misura** (test `serviziNegozio.test.ts`, caso tipo Roma Soratte con quattro persone): con tetto e dedicata tutti i martedì feriali a due persone, la dedicata fa lo scarico in tutti; l'8/12 festivo resta a tre (il tetto lì non vale). Ore scoperte del mese 48,2 contro 47,9 senza dedicata.

## La settimana a cavallo si vede intera (27/11/2026)

Patrizio: «serve poter vedere nella settimana su cui si calcolano le ore settimanali sia il lunedì che la
domenica anche se sono del mese prima o dopo, e lui deve tenerne in considerazione per il conto».

- Nel piano settimanale i giorni dell'altro mese della settimana compaiono in grigio, prima o dopo i giorni
  del mese scelto (`ThAltroMese`, `TdAltroMese` in `src/components/PianoTurni.tsx`), con i turni che
  valgono per quei giorni: `turniCheValgono` (piano scelto del mese, oppure turni settimanali, oppure il
  piano più recente), in qualunque negozio (se in un altro, la casella lo dice).
- Sola lettura: si cambiano dalla settimana di quel mese. Nessun trascinamento verso quei giorni.
- Sono gli stessi turni che già entravano nel conto: ore della settimana (`oreFuori`, «di cui … h in
  novembre») e riposo di legge (`giorniFuori`). Il conto non cambia, cambia che si vedono.
- **Stampe** (stesso giorno, seconda richiesta di Patrizio: «anche nelle stampe ci devono essere i primi e gli ultimi
  giorni, se no come devo vedere anche il 30 del mese»): settimana e mese mostrano i giorni dell'altro mese in
  grigio con data, turni e negozio se è un altro (`TurnoStampa.altroNegozio`); la colonna ORE somma la settimana
  intera e scrive sotto la parte dell'altro mese (`totaliPersona` → `altroMese`). Apre e chiude restano solo per i
  giorni del mese. Nel PDF del mese i turni della prima e dell'ultima settimana si leggono con `turniCheValgono`.
- **Persone del PDF del mese** (Patrizio, 22/12/2026): ogni foglio elenca chi e' in servizio nel negozio in **quella** settimana
  (o ci ha un turno), con le ore da contratto di quella settimana, qualunque sia la settimana a schermo (`personeDelFoglio` in
  `src/lib/personeStampaMese.ts`). Prima valeva l'elenco della settimana a schermo: Vanessa De Vittori, a Roma Soratte dal 16/12,
  mancava dal PDF di dicembre stampato da una settimana prima. I giorni prima dell'assunzione o dopo l'uscita hanno il motivo, non «riposo».
- **Motivo dell'assenza nei PDF** (Patrizio, 22/12/2026: «scrivi la motivazione dell'assenza, malattia, ferie, maternità, quel che è»):
  settimana e mese scrivono lo stesso motivo (`motivoAssenza`): ferie, permesso, trasferta e, per le assenze lunghe, quello segnato
  in organico. Chi e' assente tutta la settimana compare lo stesso (`sulFoglio`).
- La pagina della copertura oraria nelle stampe (#933) è stata tolta lo stesso giorno: non serviva.

## Turno massimo 8 ore e lunedì fisso (27/11/2026)

Patrizio: «turno massimo 8 ore + 30 di pausa; sempre il lunedì 2 persone, 1 apre alle 10 e fa le 18, una
entra alle 12 e fa chiusura (eccezione solo se è un giorno speciale); quella che entra alle 10 non deve
aver fatto chiusura la domenica precedente».

Decisioni prese con lui prima di scrivere codice:
- **Turno massimo**: 8 ore lavorate + 30' nei giorni feriali. Oltre le 8, fino a 10, solo nei giorni
  speciali (sabato, domenica, festivi, eventi, calendario); le ore oltre le 8 sono straordinario **solo
  se la settimana supera il contratto**. `REGOLE_DEFAULT.turnoMaxOre = 8`, migration 478 (NZ e Zago, da
  10 a 8 nelle regole salvate e come default). La proposta resta entro le 8; la deroga `turno_lungo`
  segnala i turni a mano più lunghi (feriale > 8, speciale > 10).
- **Lunedì fisso**: tutti i negozi, lunedì non festivo, non evento, non caldo, non giorno speciale del
  calendario, senza chiusura di metà giornata. Due turni: apertura (o pulizie) → 18, 12 → chiusura, mai
  oltre il turno massimo (`orariDelLunedi`). Valmontone (pulizie dalle 9): 9-17:30 e 12-20.
- Chi apre non ha chiuso la domenica prima (`chiHaChiuso`; domenica del mese prima da `chiusiDomenicaPrima`
  in `PianiMensili`, dalla lettura dei turni di quella domenica nella proposta settimanale).
- Responsabile e vice: almeno una, anche tutte e due (tolta la regola «mai tutte e due» di Roma Soratte:
  niente costo `lunediDueGuide` nel motore, niente deroga `lunedi_due_guide`).
- Chiavi: chi apre abilitata ad aprire, chi chiude a chiudere (dove la regola delle chiavi è attiva).
- Preferenze nella scelta: niente coppia dei lunedì prima, rispetto di riposi preferiti/vietati e giorno
  libero fisso, più ore libere nella settimana.
- Nel motore i due turni sono **turni fissi** della settimana: per i passi della proposta il lunedì è non
  disponibile per tutte e le ore del lunedì si tolgono a chi lo fa; per `ottimizzaSettimana` contano come
  fissi della persona (`oreFisse`, `giornoFisso`). Escono nel piano come proposte in bozza.
- Il fabbisogno del lunedì fisso è quello dei due turni (1, 2 dalle 12 alle 18, 1): il traffico non
  aggiunge persone (`tettoDelLunedi` → `coperturaDelLunedi`).
- Misura su dicembre 2026, 7 negozi NZ, organico pieno, dopo la correzione del doppio conteggio: tutti i
  lunedì 10-18 + 12-20 (Valmontone 9-17:30, 28 lunedì su 28), nessun turno oltre le 8 ore, nessuna
  apertura dopo una chiusura della domenica, 0 giorni con una persona sola, 0 senza riposo; ore scoperte
  2,1 / 1,8 / 0 / 0 / 3,7 / 17,7 / 12,3 (Barberino, Brugnato, Franciacorta, Palmanova, Torino, Valdichiana,
  Valmontone; prima 2,1 / 1,8 / 0 / 0 / 3,7 / 20,4 / 11,6).
- Revisione (27/11/2026): la prima versione toglieva le ore del lunedì due volte dal contratto di chi lo
  fa (i passi contano già da soli i turni fissi della persona): corretto, con la prova «chi fa il lunedì
  non perde ore» in `lunediFisso.test.ts`. Anche i turni fissi della domenica (a mano, pubblicati) dicono
  chi ha chiuso; nessun settimo giorno per chi lavora il lunedì; la riserva a chiamata non lavora il
  lunedì fisso. `turni_proposti_riscrivi` controlla i turni fino a 10 ore (478), non al tetto salvato.
- Le prove nate prima di questa data girano con `turnoMaxOre: 10` e `lunediFisso: false` (interruttore
  interno, acceso sempre in produzione); le prove nuove sono in `src/lib/lunediFisso.test.ts`.

### 8 ore sono 8 ore pagate (Patrizio, 27/11/2026 sera)

- Il turno pieno dei feriali è **8 ore pagate + 30' di pausa = 8 ore e mezza di presenza** (10-18:30).
- Nei feriali (lunedì-venerdì, non festivi, non eventi, non giorni caldi o speciali del calendario) la
  proposta **non fa mai il turno da 7 ore e mezza pagate + 30'** (10-18): vincolo duro nel conto di
  `ottimizzaSettimana` (`q.vieta`, `LAVORO_VIETATO_FERIALE_MINUTI`, `eFeriale` in `lunediFisso.ts`). Un turno
  così che arriva dai passi di prima si porta a 8 + 30' se c'è posto nell'orario e nel contratto della
  settimana, altrimenti a 7 + 30'. A mano si può sempre mettere.
- Lunedì fisso: **10-18:30 e 11:30-20** (Valmontone 9-17:30 e 11:30-20), non più 10-18 e 12-20.
- Misura su dicembre 2026, 7 negozi NZ: nessun turno da 7 ore e mezza nei feriali normali (restano solo
  in Vigilia, ultimo dell'anno ed eventi di Natale a Brugnato, che sono giorni speciali); lunedì tutti
  10-18:30 + 11:30-20 tranne il 21/12 di Brugnato (evento); 0 giorni con una persona sola, 0 senza riposo,
  nessuna apertura dopo una chiusura della domenica; ore scoperte 2,1 / 1,8 / 0 / 0 / 3,7 / 17,5 / 14,0
  (prima 2,1 / 1,8 / 0 / 0 / 3,7 / 17,7 / 12,3). Valmontone perde 1,7 ore: con 8 ore pagate a turno le ore
  di contratto finiscono prima e la settimana ha più turni corti.

## Ore aggiunte dove MODA chiede una frazione di persona (Patrizio, 30/11/2026)

Caso: Barberino, domenica 20/12/2026, «sotto MODA 0,46 h (fino a 1 persona) 12-13, 15-16» con
Elisa e Silvia che avevano ancora 4 e 5 ore da assegnare nella settimana. Il motore arrotonda il
fabbisogno (regola del 25/11/2026: l'esatto pesa solo fino all'arrotondato) e 2,2 persone con 2 in
negozio per lui sono coperte; la pagina invece confronta senza arrotondare.

- **Ore aggiunte, non un turno** (`allungaVersoModa` in `pianoMensile.ts`): dopo l'ultimo passo
  (`ottimizzaSettimana`, che le toglierebbe come «persona in più»), dove MODA chiede ancora una frazione
  di persona si allunga di mezz'ora o di un'ora il turno di chi quel giorno è già in negozio, entrando
  prima o uscendo dopo. Il turno minimo di 4 ore non c'entra (Patrizio: «la devi vedere come ore
  aggiunte, non come un turno»).
- Vincoli: solo ore di contratto ancora libere nella settimana (niente straordinario); il turno resta
  nella fascia della persona e nel turno massimo del giorno (`lavoroMassimoGiorno`); nei feriali mai
  7 ore e mezza pagate (si salta a 8); pausa ricalcolata con `finestraLavoro`; vince l'allungamento
  che recupera più sotto MODA per ora aggiunta. **Mai sul lunedì fisso** (Patrizio, 30/11/2026), mai
  sui turni fissi (a mano, pubblicati, trasferte). Vale ovunque, feriali compresi, nel piano del mese
  (non con il fabbisogno fisso delle simulazioni) e nella proposta del piano settimanale.
- Non riempie buchi lontani dal turno: allunga solo se la mezz'ora aggiunta (o l'ora) recupera qualcosa.
- La riga «In negozio» scrive la frazione quando manca meno di una persona intera:
  «sotto MODA 0,46 h (0,2 persone in più) 12-13, 15-16», non più «fino a 1 persona».
- Misura sui turni salvati di Barberino, settimana 14-20/12/2026, con il traffico vero: domenica 20/12
  da 0,46 a 0 ore sotto MODA, Elisa 13-17 → 12-17, Silvia 16-20 → 15-20; gli altri giorni invariati.
  I piani già salvati cambiano solo rifacendo il piano («Ricalcola il mese») o la proposta della settimana.

## Sabato e domenica a 9 ore e mezza, quando lavora ognuno (30/11/2026)

Patrizio, 30/11/2026: «riporta i turni il sabato e la domenica a massimo 10 ore di cui 9,5
lavorate e conteggiate e 30 minuti di riposo».

- **Turno massimo nei giorni speciali**: 9 ore e mezza lavorate e pagate + 30' di pausa, 10 ore di
  presenza (`TURNO_MAX_SPECIALI_ORE = 9.5` in `lunediFisso.ts`; prima 10 ore lavorate). Oltre è la
  deroga `turno_lungo`.
- **La proposta del sabato, della domenica, dei festivi e dei giorni speciali** arriva fino a lì (correzione dello stesso giorno: prima solo sabato e domenica) (`TURNO_MAX_WEEKEND_ORE`,
  `presenzaMassima(giornata, data)` in `ottimizzaTurni.ts`); i feriali normali restano entro
  il turno massimo del negozio (8 + 30'). Le mosse dell'ottimizzatore
  allungano un turno fino alla presenza massima del giorno; i passi prima (proposta, ritocchi,
  `allungaVersoModa`) restano a 8 ore. **Non rimisurato sui negozi veri prima del merge**: il primo
  «Ricalcola il mese» di dicembre lo mostra.

«Poter dire dipendente per dipendente quando lavora e se lavora anche festivi e giorni speciali»
(esempio vero: Daria Pampaloni, Barberino, solo mercoledì, venerdì, sabato, domenica e festivi).

- `employee_availability.festivi` e `.giorni_speciali` (migration 494, false di default): accese, la
  persona lavora anche nei festivi o negli eventi e giorni speciali del negozio fuori dai suoi giorni.
  `puoLavorareIl(accordi, id, data, speciale)`: `speciale` dice se la data è evento o giorno speciale
  del calendario (`GiornoPiano.evento` o `.speciale`).
- Si cambiano nella scheda dipendente (riquadro «Disponibilità per i turni») e in «Persone e riposi»,
  colonna «Quando lavora» (`RiposiNegozio.tsx`); scrive solo chi è HR (RLS `organico_e_hr`). Fasce, nota
  e date di validità restano quelle della scheda.
- Il modulo dei riposi per persona era in «Regole e orari» (scheda 5) e in «Persone e riposi»: ora sta
  solo nel secondo.
- Il piano del mese mostra la settimana a cavallo intera: i giorni dell'altro mese in grigio con i
  turni che valgono (`turniCheValgono`), in sola lettura.

## Negozio mai scoperto dal piano generato; chi è in ferie cede i riposi (30/11/2026)

- Ultimo passo di ogni settimana di `pianificaMese`: se resta una mezz'ora di apertura vuota si chiama
  `copriOrarioMinimo` con le ore di contratto alzate (straordinario). Il riposo di legge resta: chi ha già
  6 giorni nella settimana (anche nell'altro mese) non ne riceve un settimo. I turni fissi passano con un
  id finto (`§fisso§…`), così contano come presenza ma nessuno li sposta. Test in `pianoMensile.test.ts`
  (due persone da 20 ore per 70 ore di apertura): col codice di prima l'1/12 restava scoperto.
- Riposi e ferie: il motore conta come riposo ogni giorno senza turno, ferie comprese. Chi è in ferie
  quindi lavora i giorni che le restano e le colleghe restano a 2 riposi. Test in `lunediFisso.test.ts`.
- Brugnato, piano di dicembre delle 15:48 (6, 5, 5 e 4 giorni nella settimana 14-20 con i 2 riposi
  salvati): con i dati ricostruiti dal database (fasce, scarico del giovedì con dedicate, ferie, contratti,
  turni del 30/11, Kacorri in maternità, chiavi) il motore dà 5 giorni a testa. Il piano è stato tolto
  prima di poterlo confrontare dato per dato: la causa resta da trovare sul prossimo piano.

- **Riposi equilibrati, il caso di Brugnato** (30/11/2026, sera): il piano rifatto ha dato di nuovo, nella settimana
  14-20/12, 6, 5, 5 e 4 giorni (gli stessi turni). Con il conto del motore stesso (`contoSettimana`) la stessa
  settimana con 5 giorni a testa costa meno: l'ottimizzatore si fermava in un minimo locale. Ora `riequilibraRiposi`,
  dopo l'ottimizzatore, passa un turno intero (stesso orario) da chi ha meno riposi del minimo a chi quel giorno
  non lavora, finché il conto scende. Test con i turni veri letti dal database.

## La Sede non usa MODA (Patrizio, 18/12/2026)

«La sede non è un negozio e non deve rispondere alle regole del negozio: non c'entra MODA, c'entrano
solo il numero di persone e gli orari che lavorano». `caricaStoricoNegozio` (`organicoDati.ts`)
restituisce un traffico vuoto per `outlets.outlet_type = 'sede'`, quindi piano del mese, piano
settimanale e piano ferie usano solo le fasce di «Fabbisogno e traffico». Orario dell'ufficio scritto
lo stesso giorno su NZ e Zago: 9-13 e 14-18 dal lunedì al venerdì (chiusura di metà giornata 13-14),
sabato e domenica chiusi. Su NZ prima c'era 10-20 tutti i giorni con 2 persone dalle 10 alle 20
(scritto la mattina del 18/12 per la prova del giro); le fasce dei feriali ora vanno dalle 9 alle 18,
sempre 2 persone. Con la chiusura di metà giornata il lunedì fisso non si applica.

### La Sede è un ufficio (Patrizio, 18/12/2026 pomeriggio)

«Giorni rossi da calendario, quelli per legge, di fatto sono obbligatoriamente chiusi, come sono tutti
gli uffici». `regoleDellaSede` (`turni.ts`) accende `ufficio` per `outlet_type = 'sede'` (piano del
mese, piano settimanale, piano ferie): `costruisciGiorni` chiude i festivi di `festivitaItaliane` (un
giorno speciale scritto a mano vince), la settimana è di 5 giorni (`giorniLavoroMax` 5, il contratto
non si divide per i giorni meno il riposo: settimana del 4/1/2027 con l'Epifania = 32 ore su 40) e
`riempiContratto` è acceso: in ufficio ognuno lavora tutte le sue ore, anche oltre le persone delle
fasce. Nel motore la presenza massima di un giorno con la chiusura arriva al turno massimo più la
chiusura (9-18 = 8 ore lavorate), solo in Sede. Nel giro (`giroTurni.ts`) i festivi chiusi tolgono un
quinto delle ore settimanali.

**Guasto corretto lo stesso giorno, vale per tutti i negozi con la chiusura di metà giornata (Forte
dei Marmi)**: `lavP` in `ottimizzaTurni.ts` con la chiusura restituiva i minuti invece delle ore
(dalla 446, 23/11/2026), quindi un turno di 8 ore ne valeva 480: per il conto ogni turno era uno
straordinario enorme e l'ottimizzatore toglieva ore e lasciava persone a casa. Ora restituisce ore,
come la tabella dei giorni senza chiusura. Al 18/12/2026 la chiusura è salvata nella Sede di NZ
e di Zago e a Zago Forte dei Marmi (tutti i giorni): lì il prossimo piano del mese conterà le ore
giuste, prima i turni che attraversavano la chiusura risultavano straordinari enormi. Test in `sedeUfficio.test.ts`.

### In Sede tutti lavorano tutti i giorni (Patrizio, 18/12/2026 notte)

«Perché applichi ai dipendenti della sede magazzino le regole per i dipendenti dei negozi? Quale logica
ti sembra di dare un giorno libero pianificato nel calendario a un dipendente che lavora dal lunedì al
venerdì?». Il piano di gennaio dava a Sabrina e Denise turni da 4 ore su tre o quattro giorni, con un
«riposo» in mezzo alla settimana: era il motore dei negozi (turno minimo di 4 ore, rotazione, riposi).
Ora con `regole.ufficio` piano del mese (`pianificaMese`, nel ciclo delle settimane) e proposta del
piano settimanale (`proponi` in `PianoTurni.tsx`) usano `turniUfficio` (`src/lib/pianoUfficio.ts`) e
saltano tutto il resto (lunedì fisso, `almenoDuePersone`, `ottimizzaSettimana`, riposi, MODA):

- ognuno lavora **tutti i giorni aperti** in cui è disponibile (non in ferie, non fuori servizio, con
  gli accordi della scheda), senza turni fissi già presenti quel giorno;
- le ore del giorno sono il contratto settimanale diviso **5**; un festivo chiuso o una ferie tolgono
  la loro quota; si arrotonda alla mezz'ora **per difetto** (28 ore in una settimana di 4 giorni =
  22 ore, mai 22,5 oltre il contratto); la mezz'ora che avanza va ai primi giorni (18 ore = 4 + 3,5 × 4);
- i turni fissi (a mano, pubblicati, settimane bloccate) restano e contano una volta sola: nel piano del
  mese sono già tolti dalle ore della persona (`oreTrasferta`), nel piano settimanale li toglie `proponi`
  prima di chiamare `turniUfficio`, che non li sottrae di nuovo (revisore, 18/12/2026);
- solo dal lunedì al venerdì: un sabato o una domenica aperti a mano in Sede non ricevono turni
  automatici, li mette chi fa i turni;
- chi ha più ore viene prima; chi non fa la giornata intera va la mattina (dall'apertura) o il
  pomeriggio (fino alla chiusura), dove le fasce hanno ancora bisogno di qualcuno, a parità la mattina;
  la pausa pranzo (chiusura) si attraversa e non si conta;
- `regoleDellaSede` mette `turnoMinOre` a 0,5: in Sede un turno di 3,5 ore non è una deroga
  («turno corto»). Le regole salvate del negozio non cambiano (la scheda «Regole dei turni» le legge
  senza `regoleDellaSede`);
- **MODA non c'entra** («non c'entra un cazzo moda per la sede»): fino ad allora la Sede, senza traffico
  suo, riceveva la media degli altri negozi (`caricaStoricoNegozio`). Ora piano del mese, «Dove metto
  queste ore», piano settimanale e piano ferie non leggono il traffico per la Sede: comandano le fasce.

Test in `sedeUfficio.test.ts` (gennaio 2027: ogni persona un turno in ogni feriale aperto, ore uguali al
contratto, settimana dell'Epifania 4/5, Sabrina 4 ore al giorno, 40 ore 9-18, mai sotto le due persone
delle fasce).

### Giorni chiusi e fabbisogno dopo il ricalcolo (Patrizio, 18/12/2026 sera)

Riaprendo gennaio della Sede l'1 gennaio compariva «riposo aziendale» per tutti e «scoperto 9-18»
in rosso. Causa: «Ricalcola il mese» (`ricalcola` in `PianiMensili.tsx`) riscriveva turni e ore ma
teneva `riepilogo.bisogno` della creazione del piano, fatto con il calcolo di prima (festivi aperti).
Difetto di tutti i negozi: dopo un cambio d'orario o di calendario la riga «In negozio» e le scritte
«riposo» seguivano ancora il vecchio fabbisogno. Ora il ricalcolo riscrive `bisogno`
(`bisognoDelMese`). Inoltre un giorno chiuso non è mai «scoperto» né «riposo»: piano del mese, piano
settimanale, stampa e settimana del giro scrivono «festivo» se è una festa di legge, altrimenti «chiuso»
(«è una festa nazionale, non è un riposo aziendale»).

### Giorno preferito: richiesta, non obbligo, e rotazione (Patrizio, 22/12/2026)

«Se è preferito non significa che è obbligatorio, quindi può andare bene anche più persone nello stesso
giorno come richiesta, ma dovranno girare tra loro se i turni non permettono di farle prendere il giorno
scelto.» Il motore trattava già il preferito come una preferenza, ma senza memoria: a parità dava il giorno
sempre alla stessa.

- `src/lib/preferenzeTurni.ts` tiene il conto per persona e giorno feriale: +1 se lo ha avuto libero, -1 se
  lo ha lavorato (`aggiornaSaldo`). Ferie, accordi e giorni fuori servizio non contano. Parte dalle quattro
  settimane prima (`caricaSaldoPreferiti`, con `turniCheValgono`) e nel piano del mese si
  aggiorna settimana per settimana. Dai turni del database le ferie non si vedono: lì non conta chi in
  quella settimana non ha nessun turno, mentre un giorno singolo di ferie vale come avuto.
- In `costo`, solo quando almeno due persone disponibili chiedono lo stesso giorno, lavorarlo pesa 500 in
  meno per ogni volta di vantaggio (al massimo 3) sulla più indietro (`PESI.preferitoGiaAvuto`): da 3.000 a
  1.500. Non sale mai, quindi la preferenza non diventa più forte delle altre regole.
- Il lunedì fisso (`scegliLunedi`) fa lo stesso: fra chi lo chiede libero lavora prima chi lo ha già avuto.
- Nessuna tabella nuova. L'avviso «lavora ..., il suo riposo preferito» ora dice che è una richiesta.

Misura del 22/12/2026 su febbraio, marzo e maggio 2027, 7 negozi con preferenze, persone, contratti, fasce e
regole veri, traffico MODA medio di febbraio 2026 (Torino con le sole fasce), senza ferie, eventi, festivi e
chiavi. Squilibrio = somma, sui giorni chiesti da più persone, della differenza fra chi lo ha avuto di più e
di meno nel mese.

| | prima | dopo |
|---|---|---|
| squilibrio | 48 | 25 |
| preferenze accolte | 416 su 508 | 412 su 508 |
| ore sotto le fasce | 0,5 | 0 |
| ore sotto MODA | 9,74 | 8,61 |
| straordinario, ore vuote, giorni con una sola, senza riposo | 0 | 0 |

Con peso 800 lo squilibrio scendeva a 22 ma le preferenze accolte a 408: scelto 500.

Debito noto (revisore, 22/12/2026): ricalcolando una sola settimana, il conto delle settimane prima dello
stesso mese viene dal mese rifatto in memoria, non dai turni salvati. Vale già per coppie, lunedì e chiavi.

### Il lunedì vincono le preferenze (Patrizio, 22/12/2026)

«Se possibile, per esempio 5 dipendenti e 3 chiedono il lunedì e MODA e le regole lo permettono, glielo deve
dare.» Fino ad allora la rotazione della coppia del lunedì (12/11/2026) pesava più del preferito (100, 50 e 25
contro 20): a Valmontone, con tre richieste e due persone libere di lavorare, su quattro lunedì tre volte
rinunciava una delle tre. Scelta di Patrizio: «vincono le preferenze».

- `PREFERITO_LUNEDI` = 1.000 in `scegliLunedi`: se due persone che non lo chiedono possono fare i turni,
  lavorano loro, anche tutti i lunedì. A parità di richieste accolte la coppia ruota come prima.
- Restano vincoli duri: responsabile o vice, chiavi, accordi, ore, chi ha chiuso la domenica non apre.
- «Da guardare» dice «lavorano le stesse due persone del lunedì prima (le altre hanno chiesto il lunedì
  libero)» quando la coppia si ripete per questo motivo. L'avviso c'è solo dove è accesa «lunedì in due».
- Il conto della settimana (`PESI.lunediStessaCoppia`) non cambia: vale solo se il lunedì fisso non si può fare.

Misura (stessi mesi e negozi della sezione sopra), prima e dopo: preferenze accolte 412 → 448 su 508,
squilibrio 25 → 11, ore sotto MODA 8,61 → 8,02, fasce, straordinario, ore vuote e riposi di legge invariati a 0.
La coppia si ripete quasi ogni lunedì a Valmontone, Palmanova e Torino, dove solo due persone non chiedono il
lunedì. A Torino il venerdì di Da Fonseca e Langella scende (marzo da 3 e 4 a 2 e 2 su 4) mentre salgono
lunedì e martedì: il totale del negozio cresce comunque (82 → 89 su 103).

### Il conto delle ore della settimana, uno solo per tutte le pagine (Patrizio, 22/12/2026)

Festivi chiusi e ferie valgono sesti di contratto e non cadono sulle mezz'ore dei turni: 35 ore diventavano 29 h 10',
e restavano 10 o 20 minuti «in più» che nessun turno poteva chiudere (Barberino, 28/12-3/1). Quello che resta da
lavorare va alla mezz'ora superiore: 35 h = 29,5; 40 h = 33,5; 20 h = 17. Patrizio: «tutte le versioni», quindi vale
anche con le ferie, da sole o insieme al festivo.

- **Si arrotonda una volta sola, alla fine**: contratto meno giorni chiusi, ferie, permessi, trasferte e ore già fatte
  nell'altro mese, poi `oreDaLavorare` (`turni.ts`). Così lo straordinario, a mezz'ore per difetto, non cambia mai.
  Tolleranza di 3 minuti, perché le ferie sono salvate con due decimali (3 x 5,83 = 17,49).
- `contoSettimana` (`turni.ts`) lo usano il giro (`giroTurni.ts`), la pagina dell'HR (`contrattoEChiuse`), il piano
  settimanale e le stampe (`contoContratto.ts`); il motore usa `oreDaLavorare` in `orePersona`. **Chi cambia un conto
  cambia tutti**: il test «festivo chiuso e ferie: motore, giro…» in `pianoMensile.test.ts` li confronta fra loro.
- Il contratto di partenza lo dà `contrattoDellaSettimana` (`pianoMensile.ts`), uguale per tutti: giorni chiusi e
  **giorni non in servizio** (assunta o cessata a metà settimana, assenza lunga, altro negozio).
  Ferie, trasferte e turni di quei giorni non si tolgono una seconda volta. Assunta il mercoledì con
  30 ore: 25 dovute in quella settimana, 0 in quelle prima. Fino al 22/12/2026 lo faceva solo il motore.
- Il piano del mese che vale legge le settimane intere e la tabella «Ore del mese» dai dati di adesso (`contrattoEChiuse`);
  varianti e simulazioni restano con le quote salvate.
- L'arrotondamento lo assorbe la riga «festivo o chiusura»; senza giorni chiusi si scrive «compresi … di arrotondamento».
- Le ore di ferie scalate dal saldo non cambiano. Una ferie in un giorno chiuso non si toglie una seconda volta.
- Il piano salva le ore esatte e le pagine arrotondano: i piani creati prima si leggono giusti senza ricalcolarli.
- Il pezzo di settimana con l'altro mese ancora da fare vale quello che c'è nei turni, senza arrotondare.
- La Sede resta al conto esatto (diviso 5, mai oltre il contratto). Sotto il quarto d'ora ogni pagina dice «in linea».
- **Piano settimanale e stampe**: fino al 22/12/2026 non toglievano i festivi chiusi né, nella colonna Ore, le ferie
  (Clementi 35 ore invece di 29,5): la proposta poteva mettere ore di troppo e lo straordinario non si vedeva.

## Nel weekend vince la regola, anche oltre il contratto (Patrizio, 28/12/2026)

Patrizio: «nel weekend vince la regola, anche oltre il contratto ma cercando di recuperare le ore nei feriali».
Nata dai piani di gennaio 2027, segnalati da Denise e Veronica. In quattro casi il piano dava riposo a chi poteva
lavorare: Rossini sabato 2 (Brugnato), Drozina sabato 2 e Astuti domenica 3 (Palmanova), Varinelli mercoledì 6
(Franciacorta). Avevano finito le ore della settimana e l'ottimizzatore, per non andare oltre il contratto,
le lasciava a casa. Nella settimana a cavallo con dicembre `weekendSenzaRiposi` non poteva spostare un feriale,
perché i feriali erano nel mese chiuso.

`weekendLavoranoTutte` in `src/lib/pianoMensile.ts` è l'ultimo passo di ogni settimana, dopo `allungaVersoModa`,
nel piano del mese (`pianificaMese`) e nella proposta del piano settimanale (`PianoTurni.tsx`):
- **Chi riceve il turno.** Ogni sabato, domenica o festivo aperto, chi può lavorare (`nonDisponibile` lascia
  fuori ferie, permessi, accordi e riposi decisi a mano) e non ha un turno lo riceve. Il turno usa le ore che
  restano divise fra i giorni del weekend ancora senza turno, almeno il turno minimo, messe dove mancano più
  persone.
- **Riposo di legge.** Contano anche i giorni dell'altro mese (`giorniGia`). Se i giorni del weekend non
  stanno nei 6 della settimana, il turno si prende da un suo feriale quando quel giorno regge senza; se non
  si può, la persona resta a casa.
- **Negozio mai vuoto.** Se l'ultimo giorno che le resta serve a un altro giorno del weekend ancora vuoto,
  lo tiene per quello e `negozioMaiScoperto` lo copre dopo.
- **Recupero nei feriali.** Le ore oltre il contratto si recuperano nei feriali della stessa settimana,
  accorciando di mezz'ora o un'ora un suo turno, oppure togliendolo intero. Limiti: mai sotto il turno
  minimo, mai una mezz'ora tolta dove si scende sotto il minimo delle fasce o sotto MODA (anche se lo era
  già), mai una persona sola, mai il turno da 7 ore e mezza pagate nei feriali. Chi apre o chiude resta
  (chiavi e responsabile). Un turno intero si toglie solo in un feriale vero: non il lunedì, non nei
  giorni di ferie di una collega, di evento, speciali o caldi. Quello che non si recupera resta straordinario. I turni fissi
  (lunedì fisso, a mano, pubblicati, trasferte) non si toccano.

Misura del 28/12/2026 sui turni salvati di gennaio 2027 (8 negozi; lunedì trattati come fissi):
- turni aggiunti solo nei quattro casi;
- straordinario in più: Rossini 4 ore, Drozina 1,5 (oltre il contratto della settimana a cavallo), Astuti 3,
  Varinelli 4;
- nessun recupero possibile in quei casi: nella settimana a cavallo i feriali sono in dicembre, e a
  Franciacorta accorciare toglieva ore a MODA;
- nessun giorno sotto il minimo, nessuna mezz'ora vuota, nessuno oltre i 6 giorni;
- negli altri negozi niente cambia.
Prove in `src/lib/weekendLavoranoTutte.test.ts`.
