// ─────────────────────────────────────────────────────────────────────────────
// FONTE UNICA DELLE GUIDE PAGINA — usata da HelpPanel (tab "Guida") e
// dall'assistente AI (edge function help-chat, che riceve la guida come contesto).
//
// ⚠️ REGOLA (CLAUDE.md): ogni volta che modifichi/aggiungi una funzione di una
// pagina, aggiorna QUI la voce corrispondente nello stesso commit. La CI
// (tools/check-guide-alignment.mjs) blocca la PR se dimentichi di farlo.
// Le voci sono state generate leggendo il codice reale, ma da ora si aggiornano
// a mano insieme al codice.
// ─────────────────────────────────────────────────────────────────────────────

export interface GuideSection {
  heading: string
  body: string
  steps?: string[]
}

export interface GuideFaq {
  q: string
  a: string
}

export interface PageGuide {
  /** Rotta canonica della pagina (chiave di matching). */
  path: string
  /** Nome icona lucide (mappato in HelpPanel). */
  icon: string
  title: string
  description: string
  sections: GuideSection[]
  faq: GuideFaq[]
  /** Id delle guide passo passo (schermate + PDF) da `guideTutorials.ts`. */
  tutorials?: string[]
}

export const PAGE_GUIDES: PageGuide[] = [
  {
    "path": "/",
    "icon": "LayoutDashboard",
    "title": "Dashboard",
    "description": "La Dashboard è il cruscotto della direzione: in una pagina dice quanto si sta incassando e come va rispetto all'anno prima a parità di negozi, come chiuderà l'anno, se la liquidità basta per pagare i fornitori, quanto pesa il personale, ogni negozio mese per mese e quanto ogni negozio lascia all'azienda dopo i costi. In alto a destra si sceglie un negozio: tutta la pagina si mette su quel negozio. L'anno è quello del selettore generale.",
    "sections": [
      {
        "heading": "Ricavi e chiusura stimata",
        "body": "Tutti i ricavi, il budget, i dati MODA e i costi del conto dei negozi sono senza IVA; liquidità e fatture da pagare sono con l'IVA, perché sono soldi che entrano ed escono dal conto. Il numero grande sono i ricavi netti (imponibile, senza IVA) dal 1 gennaio all'ultimo giorno caricato, presi dagli incassi giornalieri (chiusure di cassa o registro corrispettivi). Sotto c'è il confronto con l'anno prima a parità di negozi: contano solo i mesi pieni in cui il negozio era aperto in tutti e due gli anni, così un negozio nuovo non gonfia la crescita. A destra la chiusura stimata dell'anno: incassato, più il resto del mese in corso, più i mesi che mancano a budget; senza budget, gli stessi mesi dell'anno prima con la crescita a parità. Il resto del mese in corso è quello che il negozio aveva incassato l'anno prima nei giorni che restano, con la crescita a parità; un negozio che l'anno prima non era aperto per tutto quel mese usa la proiezione sui giorni già passati. La tacca nera è il totale dell'anno prima."
      },
      {
        "heading": "I quattro numeri",
        "body": "Liquidità: il saldo di oggi dei conti attivi e quanta parte copre di scaduto e uscite dei prossimi 30 giorni. Fornitori scaduti: le fatture fornitori aperte con la scadenza passata, contate con la stessa regola dello Scadenzario (fuori le pagate, le parziali, le note di credito, le sospese, le rimandate e gli addebiti automatici), con l'IVA compresa perché è quello che esce dal conto. Personale sui ricavi: costo aziendale dei dipendenti (stipendi, contributi, TFR) dal Prospetto paghe, sede compresa, più il compenso degli amministratori, diviso i ricavi degli stessi mesi. Margine sulla merce: vendite meno costo della merce secondo il report MODA, con conversione e scontrino medio. Dove l'azienda ha acceso gli sconti in fattura, dal costo MODA si toglie la percentuale di sconto letta dalle fatture del fornitore; per un anno senza fatture nel gestionale vale la merce del bilancio."
      },
      {
        "heading": "Ricavi mese per mese",
        "body": "Colonne blu per l'anno scelto, grigie per l'anno prima, trattino arancio per il budget del mese (quello di Budget & Controllo, «Preventivo vs Consuntivo»). Il mese in corso è più chiaro. Sotto, la tabella con i valori, lo scarto contro budget (nel mese in corso in proporzione ai giorni) e la riga «Stessi negozi», che confronta solo i negozi aperti in tutti e due gli anni. Passando sopra una colonna si leggono le cifre."
      },
      {
        "heading": "Da guardare",
        "body": "Avvisi scritti dal sistema sui numeri del giorno, dal più grave: la liquidità che non copre le uscite, i ricavi a parità in calo, un negozio sotto di almeno il 10% nel mese in corso rispetto agli stessi giorni dell'anno prima, un negozio nuovo sopra budget, lo scarto contro budget, un negozio senza fatture d'affitto, allestimenti importanti, dati fermi da più di dieci giorni. Resta sempre l'avviso su come è calcolato il costo della merce: quello di MODA, oppure quello di MODA meno gli sconti del fornitore."
      },
      {
        "heading": "Ogni negozio e vendite: un mese contro lo stesso mese dell'anno prima",
        "body": "Il menu «Mese» (in alto a destra in queste due sezioni) sceglie il mese da confrontare: all'apertura è il mese in corso, e si possono scegliere i mesi passati, per esempio ottobre di quest'anno contro ottobre dell'anno prima. Per il mese in corso il confronto è con gli stessi giorni dell'anno prima (dal 1 all'ultimo giorno caricato), e accanto c'è la stima del mese: l'incassato più quello che l'anno prima il negozio aveva fatto nei giorni che restano, con la crescita a parità (per un negozio che l'anno prima non era aperto per tutto quel mese, la proiezione sui giorni già passati). Ogni negozio ha un riquadro con il mese di quest'anno, quello dell'anno prima, la differenza in percentuale e il mini grafico dell'anno con il mese scelto evidenziato; «nuovo» vuol dire che l'anno prima il negozio non era aperto per tutto quel mese. Cliccando un riquadro la pagina si mette su quel negozio. La tabella «Vendite di ogni negozio» ha, per il mese scelto, quest'anno, l'anno prima, la differenza in euro e in percentuale e la stima del mese; poi l'anno da gennaio con il confronto a parità, il budget e la stima di chiusura; infine margine sulla merce, conversione e scontrino medio (MODA). La riga «Tutti» somma i negozi."
      },
      {
        "heading": "Costi: il conto di ogni negozio",
        "body": "Per ogni negozio, sui mesi coperti dalle paghe: ricavi, meno merce venduta (ricavi per il costo della merce di MODA), uguale primo margine; meno personale (dipendenti più la quota dell'amministratore), affitto e spese del negozio (utenze, servizi, oneri e interessi dalle fatture fornitori, più le commissioni delle carte, comprese quelle che Nexi trattiene sull'accredito, e le spese di conto; se il conto serve più negozi, spese di conto e fideiussioni stanno sulla Sede), uguale quanto lascia all'azienda, anche su 100 euro di ricavi. L'affitto è di competenza: chi paga a trimestre anticipato ha la fattura spalmata sui tre mesi. Gli allestimenti e i lavori una tantum stanno in una colonna a parte, fuori dal margine. Sotto i negozi c'è la Sede, poi il totale dell'azienda, prima di ammortamenti e tasse."
      },
      {
        "heading": "Personale e cassa",
        "body": "Il grafico del personale mostra per ogni negozio i dipendenti e la quota dell'amministratore, con il peso sui ricavi; il compenso degli amministratori è diviso fra i negozi in proporzione ai ricavi e in Sede restano i dipendenti di sede e magazzino. Il grafico della cassa mette in fila le fatture fornitori da pagare per fascia di scadenza (scadute da oltre 30 giorni, scadute negli ultimi 30, entro 30 giorni, da 31 a 60, oltre 60), sommandole, contro la linea della liquidità di oggi."
      }
    ],
    "faq": [
      {
        "q": "Perché la crescita sull'anno prima è più bassa di quella che vedo confrontando i totali?",
        "a": "Perché è a parità di negozi: conta solo i mesi pieni in cui il negozio era aperto in tutti e due gli anni. Un negozio aperto quest'anno porta ricavi in più ma non dice niente su come vanno i negozi che c'erano già."
      },
      {
        "q": "Perché lo scaduto è diverso da quello che vedevo prima?",
        "a": "È calcolato come nello Scadenzario: non conta le fatture già pagate, le parziali, le note di credito, le sospese, le rimandate e gli addebiti automatici, che escono dal conto da soli."
      },
      {
        "q": "Il risultato «Lascia all'azienda» è il risultato di bilancio?",
        "a": "No. È un conto di gestione, prima di ammortamenti e tasse, con la merce valorizzata al costo di MODA, che oggi è più alto di quello del bilancio: per questo il risultato è prudente."
      },
      {
        "q": "Come si sceglie un solo negozio?",
        "a": "Dal menu «Negozio» in alto a destra, oppure cliccando il negozio nei mini grafici o nelle tabelle. Si torna a tutti i negozi con lo stesso menu o cliccando di nuovo."
      },
      {
        "q": "In basso è comparsa una striscia arancione che dice di ricaricare: cosa devo fare?",
        "a": "Vuol dire che nel frattempo è stata pubblicata una versione nuova del gestionale e la pagina che hai aperta è quella di prima. Finisci quello che stavi facendo, salva, poi premi 'Ricarica': non perdi niente di ciò che hai già salvato. Se invece una schermata non si apre e al suo posto compare il riquadro 'C'è una versione nuova del gestionale', ricarica subito: quella schermata non può funzionare finché non lo fai."
      },
      {
        "q": "Cosa significa il banner giallo 'alcuni dati potrebbero non essere stati caricati'?",
        "a": "Vuol dire che, mentre la Dashboard caricava, almeno una delle richieste al sistema non è andata a buon fine (di solito per connessione instabile). In quel caso alcuni numeri potrebbero essere incompleti o mostrare 0 non reale: premi 'Ricarica' nel banner per riprovare. Prima questo tipo di errore era silenzioso e i valori a 0 sembravano dati veri."
      },
      {
        "q": "Le chat con l'assistente AI si perdono quando cambio pagina?",
        "a": "No. Il pulsante '?' in basso a destra ha tre schede: 'Guida', 'Chiedi all'AI' e 'Le chat'. La conversazione di ogni sezione resta APERTA finché non sei tu a chiuderla con 'Chiudi chat': cambiare pagina, ricaricare il browser o uscire e rientrare non la chiude, e tornando in quella sezione riprendi da dove eri rimasta. Dalla scheda 'Le chat' vedi l'elenco delle conversazioni (aperte e archiviate) con domande e risposte per intero, cercabili per testo, sezione o persona."
      },
      {
        "q": "Cosa succede quando chiudo una chat con l'assistente?",
        "a": "La chat viene archiviata: resta consultabile per sempre nella scheda 'Le chat', ma non si possono più aggiungere domande. La domanda successiva che fai in quella sezione apre automaticamente una nuova chat. Le chat sono visibili a tutti i colleghi dell'azienda, così le risposte utili restano patrimonio di tutti."
      }
    ]
  },
  {
    "path": "/relazione-soci",
    "icon": "BarChart3",
    "title": "Relazione ai soci",
    "description": "I numeri della crescita da portare in assemblea dei soci: l'anno scelto contro l'anno prima, da inizio anno, con la presenza nelle regioni, le persone (chi lavora con noi, chi entra nei negozi, chi compra), i capi venduti, le classifiche dei negozi e il risultato dell'anno. La vedono il Super Advisor, l'amministratore (profilo CEO) e la contabilità (profilo Contabile). L'anno è quello del selettore generale. La pagina legge i dati del gestionale senza cambiarli; si scrivono a mano solo il risultato previsto dalla contabilità e i costi straordinari dell'anno.",
    "sections": [
      {
        "heading": "I sei numeri in alto",
        "body": "Ricavi netti (senza IVA) dal 1 gennaio all'ultimo giorno caricato, contro lo stesso periodo dell'anno prima (per il mese in corso gli stessi giorni). Negozi con ricavi nel periodo. Regioni in cui siamo presenti. Capi venduti, persone entrate e clienti che hanno comprato secondo il report MODA, sui mesi chiusi in tutti e due gli anni. Persone che lavorano con noi: i dipendenti in forza oggi (o il 31 dicembre, se l'anno è finito) contro la fine dell'anno prima, dall'anagrafica dipendenti, amministratori esclusi."
      },
      {
        "heading": "Perché il risultato è questo",
        "body": "Spiega la perdita (o l'utile) ai soci un passo alla volta. Si parte dal risultato previsto dalla contabilità, si tolgono i costi straordinari e resta il risultato della gestione. Se le vendite sono calate, si aggiunge il calo intero delle vendite e, nella riga dopo, si toglie la merce che sarebbe servita per farle: la differenza è il guadagno che è mancato. L'ultima riga dice come sarebbe andata con le vendite dell'anno prima. Il risultato della contabilità e i costi straordinari il gestionale non li può leggere dalle fatture: li scrivono il Super Advisor e la contabilità con «Scrivi il risultato» (poi «Modifica»), insieme, se vuoi, ai ricavi della stessa previsione. L'amministratore li vede ma non li cambia. Di un lavoro ammortizzato in più anni si scrive solo la quota dell'anno. Quando il bilancio dell'anno è caricato in Conto Economico, il punto di partenza diventa il bilancio e i costi straordinari scritti restano. Per far sparire la sezione basta svuotare il risultato e salvare."
      },
      {
        "heading": "I negozi contro l'anno prima",
        "body": "I ricavi di ogni negozio nei due anni, compresi quelli nuovi e quelli chiusi, con la differenza in euro e in percentuale. Quando il risultato della contabilità è scritto, la tabella è sull'anno intero (per l'anno in corso con la stima dei giorni che mancano) e il totale è lo stesso calo delle vendite del conto qui sopra; la riga «Altri ricavi», quando c'è, è la differenza fra i ricavi del bilancio o della previsione e gli incassi dei negozi, per esempio le vendite fatturate fuori cassa. Senza quel risultato la tabella confronta gli stessi giorni dei due anni. Sotto, una scheda per ogni negozio aperto in tutti e due gli anni, sugli stessi giorni, dice quante persone sono entrate, quante comprano su 100, lo scontrino medio (senza IVA), il mese peggiore e il migliore, con un grafico dei ricavi in più o in meno mese per mese. Se a un negozio mancano incassi o report MODA di qualche mese, persone e scontrini non si scrivono, perché il confronto sarebbe sbagliato."
      },
      {
        "heading": "Frasi per l'assemblea",
        "body": "Il sistema scrive delle frasi pronte partendo dai numeri della pagina, per esempio quanti capi in più abbiamo venduto o in quante regioni siamo. Racconta solo i confronti in cui l'azienda migliora e i fatti senza confronto (dove siamo, quale negozio vende più capi); i numeri che peggiorano restano visibili nelle tabelle. Fa eccezione il risultato dell'anno: quando c'è anche quello dell'anno prima la frase compare sempre, e se è peggiore dice di quanto. Il pulsante «Copia le frasi» le copia per incollarle in una presentazione o in una mail."
      },
      {
        "heading": "Come cresciamo",
        "body": "Crescita a parità di negozi e di mesi (come in Dashboard: contano solo i mesi pieni aperti in tutti e due gli anni), ricavi portati dai negozi nuovi, quante persone comprano su 100 che entrano, scontrino medio, capi per scontrino, prezzo medio al capo e ricavi per persona che lavora con noi. Gli indici MODA usano gli stessi mesi nei due anni."
      },
      {
        "heading": "Dove siamo",
        "body": "Per ogni regione: i negozi, le persone che ci lavorano (la sede conta nella sua regione), i ricavi, i capi venduti, le persone entrate e quelle che hanno comprato, con la variazione sull'anno prima. La barra mostra quanta parte dei ricavi arriva da ogni regione. La regione è quella scritta nella scheda del negozio; se manca, il sistema la ricava dalla provincia, senza bisogno di compilarla."
      },
      {
        "heading": "Il risultato",
        "body": "Il risultato dell'anno in corso è quello dell'«Anno proiettato» di Budget & Controllo, nel Confronto con tutti i negozi e la Sede: incassi veri dei mesi chiusi, preventivo nei mesi che mancano, più le rettifiche, meno le imposte dell'anno. Si legge ogni volta che apri la pagina o scarichi il PDF: se in Budget & Controllo cambiano incassi, preventivi, rettifiche o imposte, la relazione cambia da sola. Accanto c'è l'anno prima rifatto «dai numeri»: il bilancio con la merce al costo dei report MODA al posto di acquisti e variazione delle rimanenze (il bilancio depositato è scritto nella nota, con la differenza dovuta al magazzino), e il risultato che gli stessi ricavi avrebbero dato con la percentuale di perdita dell'anno prima. In alto resta il conto da inizio anno all'ultimo mese con le paghe, uguale al conto a scalare della Dashboard. Sotto, chiusa, c'è per controllo la stima dai costi delle fatture: costi registrati fino all'ultimo mese con le paghe e media degli ultimi tre mesi per quelli che mancano, merce al costo MODA, allestimenti tutti nell'anno, ammortamenti e imposte dell'anno prima, con il punto di pareggio. Il numero è lo stesso per chiunque apra la pagina: si conta tutto il preventivo, anche quello ancora in bozza, mentre la pagina di Budget & Controllo continua a mostrare i preventivi in bozza solo a chi approva i budget. Se Budget & Controllo non ha un preventivo dell'anno, o non si riesce a leggere, la pagina lo dice e usa quella stima. Per l'anno già chiuso con il bilancio caricato, la pagina mostra il bilancio."
      },
      {
        "heading": "Schede dei negozi, anno su anno",
        "body": "Una scheda per negozio, come le «Schede outlet» di Confronto Outlet, con l'anno prima accanto a quello in corso, sugli stessi mesi (da gennaio all'ultimo mese con le paghe). In alto i ricavi dell'anno, la variazione e i ricavi dell'anno prima; sotto i mesi aperti nei due anni e i ricavi per mese aperto. La tabella della scheda mette a confronto ricavi, merce al costo dei report MODA, personale con affitto e spese, quota della Sede (divisa sui ricavi) e il risultato dopo la Sede, prima di allestimenti, ammortamenti, interessi e imposte. L'anno in corso viene dai costi veri del negozio. L'anno prima è una stima: ricavi e merce sono veri, mentre i costi vengono dal bilancio dell'azienda e sono divisi in proporzione a quanto costa ogni negozio al mese nell'anno in corso, per i mesi in cui era aperto l'anno prima; sommate, le schede tornano al conto dell'azienda. Senza il bilancio dell'anno prima la stima non si fa. Un negozio senza report MODA con gli importi non ha risultato: i suoi ricavi restano fuori dal totale, i suoi costi no, come nel conto della Dashboard. Quando c'è il risultato dell'anno (l'anno proiettato di Budget & Controllo, o la stima; per l'anno prima il bilancio rifatto dai numeri), ogni scheda continua: dopo la sede vengono gli allestimenti del negozio, la sua quota delle imposte dell'anno (per l'anno in corso quelle di Budget & Controllo, per l'anno prima quelle del bilancio), e la sua quota dei costi generali e della fine dell'anno (allestimenti della sede, ammortamenti, interessi e i mesi che mancano), tutte e due divise fra i negozi in proporzione ai ricavi. Sono gli stessi numeri della vista «Anno proiettato» di Confronto Outlet. In fondo alla scheda c'è il risultato dell'anno del negozio: sommati, i negozi danno esattamente il risultato dell'azienda, quello che si legge in Budget & Controllo. Le schede contano i ricavi fino all'ultimo mese con le paghe, mentre il totale dei ricavi in alto arriva all'ultimo incasso caricato: una riga sotto le schede dice quanto vale la differenza (gli incassi dopo l'ultimo mese con le paghe e, se ci sono, i ricavi dei negozi senza report MODA), che resta fuori dalle schede perché i suoi costi non ci sono ancora ed entra nel risultato dell'anno con i costi generali e fine anno. Sotto le schede una tabella mostra il passaggio, per i due anni: negozi dopo la sede, allestimenti dei negozi, imposte dell'anno, costi generali e fine anno, risultato dell'anno. Le stesse schede sono nel PDF per l'assemblea. Se un negozio ha chiuso prima dell'anno scelto, non ha una scheda e non conta nei totali: in quel caso, per l'anno prima, la somma delle schede è il risultato dell'azienda senza quel negozio."
      },
      {
        "heading": "I negozi uno per uno",
        "body": "Questa sezione dice quanto lascia ogni negozio, da gennaio all'ultimo mese con le paghe caricate. La prima tabella ha una riga per negozio, in ordine di quanto lascia: ricavi, merce al costo dei report MODA, personale (con la quota dell'amministratore divisa in proporzione ai ricavi), affitto, altre spese e quanto resta, in euro e sui ricavi. Gli allestimenti sono in una colonna a parte, perché si pagano una volta sola. Sotto ci sono il totale dei negozi, la Sede e il risultato dopo la Sede. Sono gli stessi numeri del conto a scalare della Dashboard. Se un negozio ha ricavi ma nessuna fattura d'affitto, la casella dice «non registrato». I negozi aperti durante l'anno sono segnati: il loro numero comprende i costi prima dell'apertura. La seconda tabella confronta l'anno con quello prima, negozio per negozio, sugli stessi mesi dei report MODA: mesi in cui il negozio ha incassato, ricavi, variazione, ricavi per mese aperto, peso della merce sui ricavi e margine sulla merce. Il conto dell'anno prima negozio per negozio è nelle schede sopra, stimato in proporzione dal bilancio dell'azienda. La stessa sezione è nel PDF per l'assemblea."
      },
      {
        "heading": "Classifiche e mese per mese",
        "body": "Le classifiche mettono in fila i primi cinque negozi per capi venduti, ricavi, crescita a parità di mesi, persone che comprano su 100 entrate, ricavi per persona che lavora nel negozio e chiusura stimata. Il grafico mese per mese confronta i ricavi di ogni mese con lo stesso mese dell'anno prima e segnala i mesi sopra il miglior mese dell'anno prima; sotto, i capi venduti mese per mese nei due anni. Un mese in cui almeno un negozio non ha ancora gli incassi caricati porta la scritta «da caricare» al posto del valore, sia nel grafico sia nella tabella del PDF, così non sembra un calo."
      },
      {
        "heading": "PDF per l'assemblea",
        "body": "Il pulsante «PDF per l'assemblea», in alto a destra, scarica la relazione in un file A4 da stampare o da mandare ai soci, con il logo dell'azienda. Contiene gli stessi numeri della pagina: in copertina i sei numeri e le frasi, poi perché il risultato è questo (se è scritto), i negozi contro l'anno prima, come cresciamo, le regioni, il risultato di Budget & Controllo con l'anno prima, le schede dei negozi anno su anno, la tabella dei negozi e il mese per mese. Se mancano i ricavi di qualche mese, il PDF lo scrive in una nota. Il file si crea sul momento con i dati di quel giorno: per una versione aggiornata basta scaricarlo di nuovo."
      }
    ],
    "faq": [
      {
        "q": "Perché il risultato della contabilità è diverso dalla stima della pagina?",
        "a": "Seguono due metri. La stima della pagina conta la merce venduta e i costi registrati nel gestionale. La contabilità conta anche il magazzino che cala o cresce e le scritture di fine anno. Per questo i costi straordinari si tolgono solo dal risultato della contabilità."
      },
      {
        "q": "Perché non vedo la pagina nel menu?",
        "a": "È riservata al Super Advisor, all'amministratore (profilo CEO) e alla contabilità (profilo Contabile). Il profilo lo assegna il Super Advisor in Impostazioni."
      },
      {
        "q": "Da dove viene il risultato dell'anno?",
        "a": "Dall'«Anno proiettato» di Budget & Controllo, vista con tutti i negozi e la Sede: è lo stesso numero, letto al momento. Finché l'anno non è chiuso è una proiezione: nei mesi senza consuntivo valgono i costi e i ricavi del preventivo. L'anno prima usa il costo della merce dei report MODA, senza la valutazione del magazzino che il bilancio fa a fine anno. Dove è acceso il calcolo degli sconti del fornitore e le fatture di quell'anno non ci sono, l'anno prima è invece il bilancio così com'è."
      },
      {
        "q": "Gli sconti del fornitore rischiano di essere contati due volte?",
        "a": "No. Il gestionale legge ogni fattura e ogni nota di credito una volta sola. Lo sconto in fondo alla fattura si toglie dal listino; se la merce torna indietro si tolgono sia la merce sia il suo sconto; una nota di credito di solo sconto entra solo fra gli sconti. Listino meno sconti è quello che si paga davvero, e i documenti che non tornano restano fuori. Le note di credito che arrivano dopo entrano da sole alla prossima apertura della pagina. Il calcolo è acceso solo per le aziende che lo hanno scelto."
      },
      {
        "q": "Dove sono i negozi chiusi l'anno prima?",
        "a": "Un negozio chiuso prima dell'anno scelto, senza ricavi né costi in quell'anno, si vede nella tabella «I negozi contro l'anno prima», segnato come chiuso, perché le sue vendite fanno parte del calo di tutta l'azienda. Negli altri confronti non entra: né nei ricavi in alto, nei capi, negli ingressi e nel numero dei negozi, né nelle schede. Una nota sotto i numeri in alto lo nomina con i suoi ricavi dell'anno prima. La sua parte dei costi dell'anno prima non passa agli altri negozi. Il bilancio e il risultato dell'azienda dell'anno prima lo comprendono, per questo il totale delle schede può essere diverso."
      },
      {
        "q": "Perché i capi venduti si fermano a un mese prima dei ricavi?",
        "a": "I dati MODA arrivano con il report del mese chiuso, i ricavi ogni giorno. Per confrontare cose uguali, capi, ingressi e scontrini usano solo i mesi MODA chiusi, negli stessi mesi dell'anno prima."
      }
    ]
  },
  {
    "path": "/outlet/operativi",
    "icon": "Store",
    "title": "Punti vendita operativi (Outlet)",
    "description": "Questa pagina raccoglie tutti i punti vendita (Outlet) già aperti: da qui puoi vedere i ricavi dell'anno, aprire la scheda di dettaglio di ciascun punto vendita, crearne uno nuovo e gestirne i documenti e le scadenze contrattuali.",
    "sections": [
      {
        "heading": "La griglia degli outlet",
        "body": "All'apertura della pagina vedi una card per ogni punto vendita, con nome, codice, centro commerciale, data di apertura, un'etichetta di stato (Attivo, In apertura oppure Chiuso, calcolata automaticamente dalle date di apertura/chiusura) e i ricavi dell'anno selezionato. In alto trovi una barra di ricerca per filtrare per nome, codice o centro commerciale, e il pulsante 'Aggiorna' per ricaricare i dati. Cliccando su una card si apre la scheda di dettaglio dell'outlet. L'anno mostrato è quello scelto con il selettore periodo in alto nel gestionale."
      },
      {
        "heading": "Creare un nuovo outlet manualmente",
        "body": "Se hai i permessi necessari vedi il pulsante 'Nuovo outlet', che apre una procedura guidata a più passaggi. Ogni passaggio raccoglie un gruppo di informazioni; puoi tornare indietro con 'Indietro' e proseguire con 'Avanti'. Nell'ultimo passaggio trovi il riepilogo di tutti i dati inseriti, da controllare prima di salvare.",
        "steps": [
          "Anagrafica: nome outlet, codice, insegna/brand, tipo (Outlet, Retail, Corner, oppure Sede / magazzino per una sede senza cassa, che resta fuori dalle pagine di chiusura cassa e incassi), superficie lorda e di vendita, codice unità nel centro.",
          "Ubicazione: centro commerciale, società concedente (testo) e fornitore concedente (scelto dall'anagrafica fornitori, così fatture, scadenze e contratto puntano allo stesso soggetto), indirizzo, città, provincia, regione.",
          "Contratto: data consegna immobile, data apertura (obbligatoria), conferma apertura, date di inizio/fine contratto, decorrenza del canone (da questa data il Cashflow proietta l'affitto; vuota = dall'inizio contratto), durata, giorni gratuiti iniziali, mese della clausola di recesso.",
          "Canone e Costi: canone annuo garantito (il canone mensile si calcola da solo), canone al metro quadro, percentuale di canone variabile, eventuali canoni diversi per anno 2 e anno 3, spese condominiali e marketing mensili, budget personale mensile.",
          "Garanzie e Target: fideiussione/garanzia bancaria con la sua data di scadenza (alimenta gli avvisi della scheda), caparra o acconto già versato, anticipo canone, costi di allestimento, target di margine e di costo merce, soglia di fatturato minimo per il recesso, note libere.",
          "Riepilogo: controlla tutti i dati inseriti e conferma con 'Crea outlet'. Al salvataggio il sistema crea anche il centro di costo gemello dell'outlet (codice in minuscolo ricavato dal nome, es. roma_soratte), che serve a Budget & Controllo, Confronto, Margini, Produttività e Personale."
        ]
      },
      {
        "heading": "Creare un outlet a partire da un contratto",
        "body": "In alternativa al form manuale, il pulsante 'Crea da contratto' permette di caricare il file del contratto di affitto: il sistema ne estrae automaticamente i dati principali (date, canoni, garanzie...) e apre la stessa procedura guidata già pre-compilata, con un passaggio in più dedicato agli allegati del contratto (planimetrie, condizioni generali, fideiussioni, ecc.), dove puoi caricare subito i file (anche trascinandoli sul pulsante di ogni allegato) oppure farlo in un secondo momento dalla scheda dell'outlet. Il contratto e gli allegati caricati qui compaiono una volta sola anche in Archivio documenti, nella sezione «Contratti e outlet». Verifica sempre i dati pre-compilati prima di salvare, perché provengono da un'estrazione automatica."
      },
      {
        "heading": "Scheda di dettaglio outlet — Overview",
        "body": "Aprendo un outlet vedi quattro numeri chiave (ricavi dell'anno, media mensile, mese migliore, incidenza della locazione sui ricavi: «—» finché non ci sono ricavi, mai 0%), il grafico degli incassi degli ultimi 7 giorni, gli avvisi di scadenza (apertura programmata, contratto in scadenza, finestra di recesso calcolata dal mese di recesso, fideiussione in scadenza), il confronto mese per mese tra preventivo e consuntivo, l'anagrafica sintetica (con concedente, decorrenza del canone, fideiussione e caparra), il riquadro «Contratto» se il contratto è registrato (canone, variabile, rivalutazione, soglia di recesso e le prossime scadenze contrattuali) e, se disponibili, i dati estratti dal contratto. Se l'outlet è in apertura compare in alto il riquadro «In apertura tra N giorni» con consegna, decorrenza canone, caparra versata, fideiussione, allestimento e costi mensili che partiranno dall'apertura."
      },
      {
        "heading": "Scheda di dettaglio outlet — Corrispettivi, Budget, Staff",
        "body": "La scheda dell'outlet ha altre tre schede interne. 'Corrispettivi' mostra gli incassi giornalieri (con selettore 7/30/90 giorni), il totale del periodo, la media giornaliera, lo scontrino medio, il giorno migliore, un grafico e la tabella giorno per giorno. 'Budget' rimanda alla pagina Budget & Controllo per il dettaglio completo, mostrando intanto un grafico dei ricavi a budget. 'Staff' elenca i dipendenti assegnati all'outlet con ruolo, tipo di contratto, retribuzione annua lorda e stato (Attivo/Cessato), oltre al numero di dipendenti attivi e al costo medio per dipendente."
      },
      {
        "heading": "Scheda di dettaglio outlet — Documenti",
        "body": "La scheda Documenti è un elenco solo. In cima c'è lo stato «Documenti del contratto: N su M» con quello che manca e il pulsante «Carica» accanto a ogni documento mancante. Subito sotto c'è l'unico punto di caricamento: trascini uno o più file (fino a 50 MB ciascuno) oppure usi «Scegli dal computer», e non c'è altro da fare. Ogni file si salva da solo, uno alla volta, e il sistema prova a capire dal nome a quale documento del contratto appartiene, ma solo quando il nome lo dice con chiarezza: se quel documento mancava il file lo completa, se c'era già diventa una versione in più. Quando il nome non basta il file va fra gli «Altri documenti», e lì vanno sempre rinnovi, proroghe, disdette, comunicazioni, lettere, solleciti e verbali. Ti viene fatta una domanda in un solo caso, quando il file prenderebbe il posto di quello che vale (stesso nome, oppure arriva la copia firmata di un documento che oggi non lo è): puoi farlo valere, tenerlo come versione in più o non caricarlo. La copia di prima non si perde: resta fra le versioni dello stesso documento e, se il collegamento non si riesce a salvare, la trovi fra gli «Altri documenti» (il riquadro finale dice quale dei due). Alla fine un riquadro dice cosa è stato fatto di ogni file e chiude con «Finito», oppure dice quale file non è entrato e va ricaricato, e se manca ancora qualcosa. «Documenti del contratto» elenca i documenti in ordine di contratto (il numero in testa al nome del file firmato), con quelli che mancano in cima. Ogni riga ha un pallino, il nome del file, un'etichetta («firmato», «caricato», «manca», «facoltativo») e i comandi «Apri» e «Scarica». La freccia a destra apre i dettagli: il file «che vale», le versioni precedenti con data e chi le ha caricate, e «Togli dall'elenco». «Aggiungi un documento all'elenco del contratto» crea una riga nuova, facoltativa. «Altri documenti», in fondo, raccoglie rinnovi, comunicazioni e i file che il sistema non ha riconosciuto, raggruppati per mese di caricamento dal più recente (il primo mese è aperto, gli altri si aprono con un clic). Da lì puoi aprire, scaricare, vedere lo storico di un file ricaricato con lo stesso nome, eliminare e, se vuoi, usare «Sposta in…» per mettere un file sotto il suo documento del contratto; dentro una riga «Non è di questo documento» lo riporta fra gli altri. Spostare non è mai obbligatorio. Un negozio senza elenco del contratto mostra solo il punto di caricamento e i suoi documenti. Per eliminare serve sempre una conferma. L'indirizzo della scheda porta il nome del punto vendita e la sezione aperta (per esempio /outlet/roma-soratte/documenti, /outlet/roma-soratte/staff; la Overview è /outlet/roma-soratte): puoi salvarlo o mandarlo a un collega, e ricaricando la pagina resti nella sezione in cui eri. I vecchi indirizzi con il codice lungo continuano ad aprire la stessa scheda."
      },
      {
        "heading": "Modificare o eliminare un outlet",
        "body": "Dalla scheda di dettaglio, se hai i permessi, trovi i pulsanti 'Modifica' (riapre la stessa procedura guidata con i dati già inseriti, da correggere) e 'Elimina' (chiede conferma prima di procedere e avverte che verranno eliminati anche tutti gli allegati collegati a quell'outlet)."
      }
    ],
    "faq": [
      {
        "q": "Ho caricato un documento del negozio ed è finito fra «Altri documenti»: ho sbagliato qualcosa?",
        "a": "No. Il sistema guarda solo il nome del file ed è prudente apposta: un file nella riga sbagliata è peggio di uno lasciato fuori. Lo mette sotto un documento del contratto quando il nome è lo stesso del file già caricato in quella riga (a parte «firmato», «signed» e il numero davanti), quando porta la stessa lettera di allegato e almeno una parola in comune, oppure quando ha almeno due parole significative in comune con un solo documento. Con una parola sola, con due documenti ugualmente vicini o con una lettera di allegato diversa non sceglie e lo lascia fra gli altri. Rinnovi, proroghe, disdette, comunicazioni, lettere, solleciti e verbali vanno sempre fra gli altri documenti, anche se nel nome c'è «affitto» o «regolamento». Il file è comunque salvato. Per metterlo sotto il suo documento usa «Sposta in…», oppure caricalo con il pulsante «Carica» della riga: in quel caso decidi tu e il nome non conta."
      },
      {
        "q": "Che differenza c'è fra il file «che vale» e le versioni precedenti?",
        "a": "Ogni documento del contratto ha un solo file che vale, di norma quello firmato. Gli altri file dello stesso documento (bozze, copie non firmate, la copia di prima quando la sostituisci) restano dentro la riga come versioni precedenti, con data e nome di chi li ha caricati: si aprono e si scaricano come gli altri."
      },
      {
        "q": "Perché non vedo i pulsanti 'Nuovo outlet' o 'Modifica/Elimina'?",
        "a": "Questi pulsanti sono visibili solo agli utenti con i permessi adeguati. Se ti servono, contatta chi gestisce gli accessi del gestionale."
      },
      {
        "q": "Cosa significa l'etichetta Attivo, In apertura o Chiuso su una card?",
        "a": "Non è un dato inserito a mano: viene calcolato dalle date di apertura e chiusura dell'outlet. 'In apertura' significa che la data di apertura è nel futuro (l'outlet ha già costi ma non ricavi, e le pagine di confronto lo tengono fuori da medie e classifiche), 'Chiuso' che la data di chiusura è già passata, 'Attivo' negli altri casi."
      },
      {
        "q": "Come cambio l'anno di cui vedo i ricavi?",
        "a": "Usa il selettore del periodo/anno che si trova in alto nel gestionale: è lo stesso selettore usato anche nella pagina Budget & Controllo, quindi i numeri restano coerenti tra le due pagine."
      },
      {
        "q": "Posso caricare più documenti insieme nell'Archivio documenti?",
        "a": "Sì, puoi trascinare più file contemporaneamente nella zona di caricamento oppure selezionarne più di uno dal pulsante 'Carica documenti'. Ogni file può arrivare al massimo a 50 MB."
      },
      {
        "q": "Cosa succede se carico di nuovo un file con lo stesso nome?",
        "a": "Il sistema conserva la versione precedente nello storico versioni (icona con l'orologio), così puoi sempre risalire ai file caricati in passato per quel documento."
      }
    ]
  },
  {
    "path": "/outlet/valutazione",
    "icon": "Store",
    "title": "Punti vendita in valutazione (Outlet)",
    "description": "In questa pagina puoi costruire delle simulazioni di conto economico per ipotesi di nuovi punti vendita non ancora aperti, per valutare in anticipo se convengono, senza toccare i dati reali dei punti vendita già operativi.",
    "sections": [
      {
        "heading": "Simulazioni salvate",
        "body": "In alto trovi l'elenco delle simulazioni già create, ciascuna con nome, totale costi e totale ricavi inseriti, data di creazione e un'etichetta di stato (Bozza, Approvato o Archiviato). Clicca su una simulazione per aprirla e modificarla. Il pulsante '+ Nuova simulazione' apre una bozza vuota."
      },
      {
        "heading": "Creare una nuova simulazione",
        "body": "Dopo aver cliccato su 'Nuova simulazione', dai un nome alla simulazione (ad esempio il nome del possibile nuovo outlet) e compila i due elenchi affiancati: 'Componenti Negative' per i costi e 'Componenti Positive' per i ricavi. Ogni elenco è organizzato per macro-voce (aprendo/chiudendo le voci con la freccetta) fino ad arrivare ai singoli conti, dove puoi digitare l'importo previsto. Tutti gli importi partono da zero: nella nuova simulazione non c'è nessun dato precompilato dagli outlet reali.",
        "steps": [
          "Clicca '+ Nuova simulazione'.",
          "Scrivi un nome che identifichi l'ipotesi di outlet.",
          "Compila gli importi previsti nei costi (Componenti Negative) e nei ricavi (Componenti Positive), voce per voce.",
          "Controlla il riquadro in basso con l'utile o la perdita prevista e il margine percentuale.",
          "Clicca 'Salva' per registrare la simulazione."
        ]
      },
      {
        "heading": "Il risultato della simulazione",
        "body": "In fondo alla pagina trovi il totale costi, il totale ricavi e il risultato ('Utile previsto' o 'Perdita prevista') calcolato automaticamente man mano che inserisci gli importi, insieme al margine percentuale sui ricavi previsti."
      },
      {
        "heading": "Gestire una simulazione esistente",
        "body": "Aprendo una simulazione salvata puoi modificarne gli importi e salvare di nuovo. Il menu a tendina 'Copia da simulazione...' permette di riprendere costi e ricavi da un'altra simulazione già creata, come punto di partenza. Il pulsante 'Cancella dati' azzera tutti gli importi inseriti (utile per ripartire da zero). 'Chiudi' esce dalla simulazione senza perdere quanto già salvato."
      },
      {
        "heading": "Stato ed eliminazione di una simulazione",
        "body": "Ogni simulazione nasce come 'Bozza'. Dall'elenco puoi farla avanzare di stato con le icone a fianco: la stella la porta ad 'Approvato', l'icona archivio la porta ad 'Archiviato'. L'icona del cestino elimina la simulazione, con una finestra di conferma perché l'operazione non è reversibile. La finestra di conferma si può chiudere anche con il tasto Esc o cliccando fuori, ed è utilizzabile da tastiera e con i lettori di schermo."
      }
    ],
    "faq": [
      {
        "q": "Che differenza c'è tra punti vendita 'operativi' e 'in valutazione'?",
        "a": "La pagina degli operativi mostra i punti vendita già aperti con i loro dati reali. Quella 'in valutazione' serve invece a simulare, con numeri ipotetici, come potrebbe andare un punto vendita non ancora esistente, prima di decidere se aprirlo."
      },
      {
        "q": "Da dove partono gli importi di una nuova simulazione?",
        "a": "Partono sempre da zero: nessun valore viene copiato automaticamente dagli outlet reali. Puoi però usare 'Copia da simulazione...' per riprendere i numeri di un'altra ipotesi già inserita."
      },
      {
        "q": "Se approvo una simulazione, l'outlet viene creato automaticamente?",
        "a": "No. La simulazione resta uno strumento di valutazione. Se poi si decide di aprire davvero il nuovo punto vendita, l'outlet operativo va creato a parte dalla pagina 'Outlet operativi', con il pulsante 'Nuovo outlet'."
      },
      {
        "q": "Posso avere più simulazioni per la stessa ipotesi di outlet?",
        "a": "Sì, puoi creare tutte le simulazioni che vuoi, ad esempio per confrontare scenari diversi (canone più alto, meno personale, ecc.) usando anche la funzione 'Copia da simulazione...' per non ripartire da zero ogni volta."
      }
    ]
  },
  {
    "path": "/confronto-outlet",
    "icon": "GitCompare",
    "title": "Confronto punti vendita (Outlet)",
    "description": "Questa pagina mette a confronto, fianco a fianco, il conto economico di tutti i punti vendita (Outlet): puoi vedere chi fattura di più, chi ha il margine migliore e come si scostano i risultati reali rispetto al preventivo.",
    "sections": [
      {
        "heading": "Filtri: periodo e vista",
        "body": "In alto vedi l'anno e il periodo attivi (impostati dal selettore periodo generale del gestionale) e quattro pulsanti per scegliere la vista: 'Anno proiettato' (quella che si apre) mostra ogni negozio con i suoi costi veri fino al risultato dell'anno di Budget & Controllo, 'Preventivo' mostra i dati a budget, 'Consuntivo' mostra i dati reali registrati, 'Scostamento' mostra la differenza tra consuntivo e preventivo. Nelle ultime tre viste, in alto a destra trovi il pulsante per esportare i dati mostrati."
      },
      {
        "heading": "Vista «Anno proiettato»: i negozi fino al risultato che comanda",
        "body": "È la vista che si apre. Comanda il risultato dell'anno di Budget & Controllo (l'«Anno proiettato» con tutti i negozi e la Sede): sommati, i risultati dei negozi danno esattamente quel numero. Ogni scheda parte dai conti veri del negozio da gennaio all'ultimo mese con le paghe: ricavi, merce al costo dei report MODA (meno gli sconti del fornitore, dove è acceso il calcolo), costo del personale, affitti e spese del negozio, quota della Sede divisa sui ricavi, margine dopo la sede. Poi vengono gli allestimenti del negozio, la sua quota delle imposte dell'anno (quelle scritte in Budget & Controllo, divise sui ricavi) e la sua quota dei costi generali e fine anno: è la differenza fra il risultato di Budget & Controllo e i conti veri dei negozi (i mesi che mancano alla fine dell'anno, i costi che il preventivo prevede e le fatture non ancora registrate, ammortamenti, interessi, allestimenti della sede), divisa fra i negozi in proporzione ai ricavi. Sotto le schede una tabella mostra il passaggio: negozi dopo la sede, allestimenti, imposte, costi generali e fine anno, risultato dell'anno. Sono gli stessi numeri delle schede della Relazione ai soci, e sono uguali per chiunque apra la pagina: si conta tutto il preventivo, anche quello ancora in bozza. Se in Budget & Controllo non c'è un preventivo dell'anno, la pagina lo dice e le schede si fermano al margine dopo la sede. Questa vista vale per l'anno intero: non cambia con il periodo scelto."
      },
      {
        "heading": "KPI di sintesi",
        "body": "Quattro riquadri riassumono la situazione della catena: quanti outlet hanno dati disponibili, i ricavi totali (con lo scostamento complessivo rispetto al preventivo, quando ci sono mesi consuntivati), il numero totale di dipendenti in forza nei punti vendita, e il ricavo medio per dipendente. Il numero dei dipendenti viene dai cedolini, la stessa fonte della pagina Dipendenti: sotto al numero è scritto di quale mese si tratta, e se quel mese cade fuori dal periodo che hai scelto viene segnalato. La sede o magazzino non è compresa, perché questa pagina confronta i punti vendita fra loro: per il totale che comprende anche la sede guarda la pagina Dipendenti."
      },
      {
        "heading": "Grafici comparativi",
        "body": "Due grafici a barre mostrano, per ogni outlet, i ricavi e il margine, con colori diversi per outlet e (nel grafico del margine) rosso quando il margine è negativo."
      },
      {
        "heading": "Tabella di benchmark",
        "body": "Una tabella riassuntiva mette a confronto tutti gli outlet su una serie di indicatori (ricavi, margine in euro e in percentuale, numero dipendenti in forza dai cedolini, ricavo per dipendente, costo personale, affitto, incidenza del personale e dell'affitto sui ricavi). Il valore migliore di ogni riga è evidenziato in verde; in vista 'Scostamento' i colori seguono invece il significato del cambiamento (verde se il numero è andato nella direzione giusta, rosso se in quella sbagliata)."
      },
      {
        "heading": "Costi per outlet: personale e fatture (riparto automatico)",
        "body": "Sotto la tabella di benchmark c'è un riquadro con i costi di ogni outlet presi da due fonti reali: il costo lordo del personale e le fatture dei fornitori. Ogni fattura va prima sul negozio che si legge nel documento: il contatore (POD o PDR) di una bolletta, il luogo di una trasferta, il negozio nominato nelle righe (per esempio l'indirizzo di consegna di un ordine Amazon). Le altre sono divise sugli outlet con le regole di riparto della pagina Fornitori. La merce e mezzi e carburante seguono sempre il preventivo acquisti, e un fornitore con un centro di costo o una regola messi a mano in Fornitori tiene quelli. Le fatture nuove si leggono ogni notte. La colonna «Personale» è il costo lordo per filiale del Prospetto dello studio paghe (Dipendenti, Costo lordo), con la stessa formula: retribuzioni, contributi INPS, EBINTER ed EST, INAIL e TFR; il personale di sede e magazzino resta sulla sede. Se il periodo scelto va oltre l'ultimo mese caricato, sotto la tabella è scritto fin dove arriva. I compensi degli amministratori e la loro INPS gestione separata restano fuori dal personale e dal totale, come in Dipendenti, e il riquadro ne indica l'importo a parte. La colonna «Altri costi» comprende anche le spese pagate dalla cassa del negozio (dalle chiusure di cassa confermate) e le commissioni delle carte addebitate in banca, nel mese dell'addebito: il negozio si legge dal codice nella causale (Amex, Nexi, carte e PagoBancomat BCC) oppure dal conto corrente, quando il conto è di un solo negozio. Ci sono anche le commissioni che Nexi trattiene direttamente sull'accredito: vengono dagli estratti caricati in Banche, scheda Commissioni, nel mese dell'estratto, quindi un mese senza estratto non le ha ancora. Le spese di conto (competenze, bolli, canoni e commissioni sui bonifici addebitate a parte) vanno al negozio se il conto è solo suo; se il conto serve più negozi vanno alla sede, insieme alle fideiussioni. I canoni dei POS che arrivano con la fattura contano come fattura, una volta sola. I fornitori senza categoria la ricevono da soli: prima dalle righe delle loro fatture (coperti e piatti diventano trasferte, carta e rotoli per la cassa cancelleria, fibra e voip telefonia), altrimenti dal riparto («Acquisto merce» o «Altri costi di struttura»), così non restano in «Senza categoria»: chi conosce la categoria vera la sceglie in Fornitori e sostituisce quella del sistema. Per ogni outlet mostra poi merce, affitti, costi di struttura, altri costi, fornitori senza categoria e il totale; la sede compare in fondo, e le fatture senza fornitore in una riga «Non assegnato». La colonna viola «Allestimenti (a parte)» raccoglie arredi, insegne, impianti, lavori e progettazione per aprire un negozio o ristrutturare la sede e il magazzino: sono un investimento e non entrano nel totale. Quando un fornitore lavora sia ai negozi sia al magazzino, le sue fatture sono classificate una per una. La sede e il magazzino tengono i loro costi (affitto, energia, manutenzioni), mentre i costi di struttura comuni sono divisi sugli outlet in proporzione ai ricavi; un outlet nuovo entra da solo nelle stesse regole. Gli importi sono senza IVA, per data fattura, con le note di credito in meno; restano fuori F24, spese pagate con carta senza fattura, caparre e depositi a garanzia e le autofatture di integrazione IVA, quindi il totale non coincide con il conto economico. È un riferimento in sola lettura: non cambia il consuntivo inserito in Budget & Controllo né le schede outlet. Segue il periodo scelto in alto."
      },
      {
        "heading": "Schede outlet — confronto dettagliato",
        "body": "Sotto la tabella trovi una scheda per ogni outlet, con i ricavi (o lo scostamento, in vista Scostamento), un'etichetta che indica quanto è affidabile il dato mostrato ('Granitico' = dato reale confermato, 'X reali + Y previsti' = dato misto, 'Preventivo' = solo stima), il numero di dipendenti in forza secondo i cedolini (passa il mouse sul riquadro per vedere di quale mese), lo scostamento rispetto al preventivo, un link 'Apri in Budget & Controllo' per andare al dettaglio di quell'outlet, quattro riquadri di costo (acquisto merci, costo personale, costo locazioni, costo per servizi), il margine dell'outlet e, quando disponibile, la quota di costi di sede attribuita e il margine dopo la sede (ed eventualmente dopo le imposte). Il pulsante 'Mostra dettaglio' apre l'elenco completo delle voci di costo e ricavo di quell'outlet."
      },
      {
        "heading": "Punti vendita in apertura",
        "body": "Un punto vendita con data di apertura futura è «in apertura»: i suoi costi (canone, spese, allestimento) sono reali e si vedono, ma non ha ancora ricavi. Compare con l'etichetta «In apertura dal gg/mm/aaaa»: margine %, incidenze e break-even restano n/d, non entra nel benchmark migliore/peggiore, nella classifica per fatturato, nelle medie di catena né nel riparto della quota sede, così gli altri outlet non vengono alterati."
      }
    ],
    "faq": [
      {
        "q": "Cosa vuol dire l'etichetta 'Scostamento' su una scheda outlet?",
        "a": "È la differenza tra il dato consuntivo (reale) e il preventivo, calcolata solo sui mesi già chiusi. Il segno meno in rosso indica che il risultato è sotto il preventivo, un valore senza segno (nero) indica che è pari o sopra."
      },
      {
        "q": "Cosa significa l'etichetta 'Granitico' su una scheda?",
        "a": "Indica che il dato mostrato è un consuntivo reale e confermato, non una stima. Se vedi invece 'X reali + Y previsti' significa che alcuni mesi hanno un dato reale e altri sono ancora stimati."
      },
      {
        "q": "Perché un outlet mostra 'Nessun dato'?",
        "a": "Significa che per quell'outlet non ci sono ancora dati caricati dal Budget o dal Bilancio per il periodo selezionato. Puoi caricarli dalla pagina Budget & Controllo."
      },
      {
        "q": "Perché i costi del riquadro «Costi per outlet: personale e fatture» sono diversi da quelli delle schede outlet?",
        "a": "Sono fonti diverse. Le schede usano il preventivo e il consuntivo di Budget & Controllo; il riquadro somma il costo lordo del personale dal Prospetto dello studio paghe e le fatture dei fornitori divise con le regole di riparto. Nel riquadro ci sono anche le commissioni delle carte (addebitate in banca o trattenute sull'accredito), le spese di conto, le fideiussioni e le spese di cassa; mancano F24 e il resto che non passa da fatture o Prospetto, e la data delle fatture è quella della fattura. Serve a vedere quanto costa davvero ogni outlet, non a sostituire il consuntivo."
      },
      {
        "q": "Cosa vuol dire 'Quota sede'?",
        "a": "È la parte dei costi generali di sede e magazzino attribuita a ciascun outlet, ripartita in proporzione al suo fatturato. Sottraendola al margine dell'outlet si ottiene il 'Margine dopo sede'."
      }
    ]
  },
  {
    "path": "/scadenzario",
    "icon": "Receipt",
    "title": "Scadenzario e Distinta pagamenti",
    "description": "Da qui vedi tutte le fatture dei fornitori da pagare, prepari la distinta dei bonifici da mandare a chi esegue i pagamenti e, quando torna confermata, la registri nel gestionale. Una fattura risulta davvero \"pagata\" solo quando il bonifico arriva in banca e viene abbinato a lei: fino ad allora resta \"in sospeso\".",
    "sections": [
      {
        "heading": "A cosa serve questa pagina e come leggere l'elenco",
        "body": "Lo Scadenzario raccoglie tutte le scadenze di pagamento verso i fornitori (e, se attive, le scadenze fiscali come F24). In alto trovi tre schede: \"Situazione\" mostra un riepilogo generale (quanto c'è da pagare, quanto è scaduto, la liquidità disponibile), \"Scadenzario\" è la lista operativa delle fatture con cui lavori ogni giorno, \"Ricorrenze\" mostra i costi che si ripetono nel tempo (affitti, utenze, abbonamenti).\n\nNella scheda \"Scadenzario\" ogni riga è una scadenza: fornitore, numero fattura, importo, data di scadenza e stato colorato (Scaduto in rosso, Addebito automatico in indaco, In scadenza in arancio, Da pagare in blu, Parziale in arancio scuro, Pagato in verde, Pagato (provvisorio) in verde acqua per le scadenze chiuse alla data in attesa della prova bancaria (RiBa, e dal 09/09/2026 anche contanti, carta di credito e carta di debito), In sospeso con un'etichetta a orologio). Nella colonna descrizione, sotto il nome del fornitore, il riferimento della fattura mostra insieme il numero, la data di emissione della fattura e, se presente, la scadenza naturale — cioè la scadenza originale della fattura, che può differire dalla data mostrata nella colonna Data quando questa è stata rinviata. Puoi filtrare per outlet, per stato, per metodo di pagamento (Bonifici, RiBa, Addebito diretto, Altro) e cercare per nome fornitore o numero fattura.\n\nC'è anche un filtro \"Tipo\": \"Tutte le scadenze\" (predefinito, mostra tutto), \"Solo Fornitori\", \"Solo Fiscali / Interni\" e \"Incassi\". Le scadenze fiscali vere e proprie (dalla pagina Scadenze Fiscali) si riconoscono subito: accanto al titolo, scritto per esteso, c'è un'etichetta con il tipo (F24, IVA, IRAP, INPS…) e sotto, al posto del riferimento fattura, compaiono \"Scadenza fiscale\", il codice tributo e il periodo (per esempio \"tributo 6008 · periodo 08/2026\"). Le scadenze fiscali/interne comprendono sia le scadenze fiscali vere e proprie (F24, IVA, contributi… dalla pagina Scadenze Fiscali) sia quelle che aggiungi a mano scegliendo come tipo di nominativo \"Fiscale\" o \"Interno\" (per esempio una TARI pagata con F24): queste ultime, pur essendo inserite come scadenze normali, compaiono sotto \"Solo Fiscali / Interni\" e non tra i Fornitori.\n\nCon il pulsante di vista in alto a destra scegli come vedere l'elenco: \"Mese\" (predefinita) raggruppa le scadenze in sezioni mensili collassabili, \"Lista piatta\" mostra tutte le righe di seguito, \"Calendario\" le dispone sul calendario.\n\nNella vista Mese, dentro ogni mese le scadenze sono ordinate per data di scadenza, dal primo all'ultimo giorno del mese; nello stesso giorno compaiono per fornitore in ordine alfabetico e, a parità di fornitore, dalla fattura più vecchia (data di emissione, poi numero fattura). Se clicchi le intestazioni di colonna per un ordinamento personalizzato, quello ha la precedenza (con il pulsante \"Reset\" torni all'ordine predefinito).\n\nLe parcelle di professionisti e studi con ritenuta d'acconto (commercialista, consulente del lavoro, tecnici) compaiono con l'importo che devi davvero bonificare, cioè il totale della fattura meno la ritenuta che trattieni tu e versi all'erario: se la parcella è di 4.648,88 con 732,80 di ritenuta, in Scadenzario leggi 3.916,08. Il totale del documento e l'IVA restano registrati sulla fattura.\n\nLe note di credito compaiono con l'importo in rosso col segno meno: non si pagano, ma si possono usare per abbassare l'importo di una fattura dello stesso fornitore (vedi più sotto). Ovunque una nota di credito venga mostrata (riga elenco, badge, pannello di pagamento, causali) trovi sempre insieme il suo numero, la sua data di emissione e l'importo. È questa la scheda che usi per selezionare le fatture e creare la distinta dei bonifici."
      },
      {
        "heading": "Aggiungere una scadenza a mano (es. un proforma)",
        "body": "Per una scadenza che non arriva dalle fatture elettroniche (per esempio un proforma o un pagamento concordato) usa il pulsante \"Aggiungi scadenza\". Scegli il nominativo (un fornitore già a sistema oppure aggiungine uno nuovo al volo), il tipo, il numero documento, la data documento e l'importo totale. Il campo \"Tipo documento\" dice da che documento nasce la scadenza (Fattura, Proforma, Notula, Parcella, Altro documento): in lista la riga lo mostra al posto di \"Fatt.\", per esempio \"Proforma 247/2026\". Se resta su Fattura la riga si presenta come sempre. Il tipo si corregge anche dopo: apri la modifica della scadenza e cambia \"Tipo documento\"; il cambio vale per tutte le rate dello stesso documento (stesso fornitore, numero e data). Le scadenze fiscali non hanno questo campo.\n\nSe il nominativo è di tipo \"Fiscale\" o \"Interno\" (un'IVA, una TARI, un F24) e la scadenza non è ricorrente, viene salvata fra le scadenze fiscali: la vedi qui nel filtro \"Solo Fiscali / Interni\" e nella pagina Scadenze fiscali, da dove si paga e si modifica. Se una scadenza fiscale con lo stesso nome e la stessa data c'è già, non ne viene creata un'altra e un avviso te lo dice. Il tipo documento e la data documento in questo caso non si conservano.\n\nCompila da PDF: in cima al modulo c'è il riquadro \"Compila da PDF\". Carica o trascina il documento (proforma, notula, parcella, fattura…) e il sistema lo legge e compila da solo nominativo, tipo documento (fattura, proforma, notula, parcella), numero e data documento, importo da pagare, metodo di pagamento e — quando riesce a ricavarle — le scadenze. Il fornitore viene riconosciuto per partita IVA o codice fiscale e, se mancano, per nome (anche scritto al contrario, cognome e nome): se è già a sistema viene selezionato quello esistente, altrimenti viene proposto come nuovo nominativo da creare. Il documento viene letto per intero, pagine comprese: il fornitore si riconosce anche quando il nome sta solo nel logo o nell'intestazione, e si leggono anche le scansioni (fino a 4 MB). Sotto al riquadro compare un riepilogo dei campi compilati e, in arancione, l'elenco di quelli che il documento non ha dato (\"Non trovati nel documento\"), da inserire a mano; controlla SEMPRE i dati e correggi ciò che serve prima di salvare (soprattutto se l'avviso segnala una lettura poco sicura, un nuovo nominativo o una nota di credito). Se la lettura non riesce (file oltre i 4 MB senza testo, documento illeggibile, servizio non disponibile) inserisci i dati a mano. Il documento viene inviato al servizio di lettura per compilare il modulo e resta nell'archivio dei file caricati (Scadenzario), così si può riaprire.\n\nLa data di scadenza, quando non la ricava dal documento, NON si scrive a mano: viene calcolata in automatico dalle REGOLE INTERNE, cioè dal piano di pagamento del fornitore (base a data fattura o fine mese, giorni, numero di rate) oppure, se quel fornitore non ha un piano impostato, dalla regola predefinita \"a vista\" = 30 giorni data fattura a fine mese, in un'unica rata. Le scadenze così proposte restano correggibili: puoi modificare date e importi, aggiungere o togliere rate, e il pulsante \"Ricalcola dalle regole\" rimette il calcolo automatico. La somma delle rate deve sempre coincidere con l'importo totale (un avviso te lo segnala se non torna). Gli importi (totale e singole rate) si inseriscono digitando: i campi non hanno più le frecce su/giù e non cambiano con la rotella del mouse, così non si modificano per errore.\n\nSe la scadenza esiste già: un documento con lo stesso numero dello stesso fornitore non si registra due volte. Vale anche quando la scadenza è già arrivata con la fattura elettronica: se la aggiungi a mano con lo stesso numero e lo stesso fornitore non viene salvata, e la pagina ti dice che c'è già. Se la scadenza già presente è attiva, viene aggiornata con i dati che hai inserito e un avviso te lo dice. Se invece è annullata, si apre una finestra con il motivo dell'annullamento e la domanda se ripristinarla con l'importo e la scadenza appena inseriti: confermando la scadenza torna da pagare (con una nota datata che dice chi l'ha ripristinata), altrimenti resta annullata e nessuna riga nuova viene creata. Le scadenze annullate si trovano con il filtro di stato \"Annullato\".",
        "steps": [
          "Premi \"Aggiungi scadenza\" in alto nella scheda Scadenzario.",
          "Se hai il documento in PDF, usa \"Compila da PDF\" in cima al modulo per farlo leggere in automatico; poi verifica i campi compilati.",
          "In alternativa (o per correggere), scegli il nominativo e imposta data documento e importo: le scadenze si calcolano da sole con le regole del fornitore (o \"a vista\" 30 gg fine mese di default).",
          "Se serve, correggi le date/importi delle rate a mano, oppure premi \"Ricalcola dalle regole\" per ripristinare il calcolo automatico.",
          "Lascia \"Una tantum\" per inserire solo questa scadenza; scegli una periodicità (mensile, trimestrale…) solo se il costo va registrato anche tra le Ricorrenze.",
          "Premi \"Crea scadenza\": vengono create tante righe quante sono le rate."
        ]
      },
      {
        "heading": "Passo 1 — Selezionare le fatture da pagare",
        "body": "Ogni volta che selezioni una fattura, il gestionale apre sotto la riga un piccolo pannello per impostare come pagarla; in fondo alla pagina compare una barra con il totale selezionato e, per ogni banca coinvolta, il saldo di partenza e il saldo che resterebbe dopo il pagamento. Il saldo di partenza è il saldo previsionale del conto, cioè quello reale già al netto delle distinte precedenti ancora da pagare su quel conto (contrassegnato \"prev.\"). Quei soldi sono davvero impegnati: sono le distinte che trovi in Storico Distinte, non ancora uscite dal conto. Se scendi sotto il previsionale il numero diventa arancione, accanto vedi quanto stai intaccando e quanto resta davvero sul conto, e prima di creare la distinta ti viene chiesta una conferma. Confermando procedi: la disponibilità reale della banca resta tua, se decidi di pagare altro puoi farlo. Se superi anche il saldo reale l'avviso diventa rosso e la conferma è più esplicita, ma nemmeno lì il gestionale ti blocca (può servire con un fido o con incassi in arrivo). Nella tendina \"Seleziona banca…\" vedi il residuo previsionale e, quando i due valori differiscono, anche quello reale.",
        "steps": [
          "Vai sulla scheda \"Scadenzario\" (in alto) e, se vuoi, filtra per stato \"Da pagare\", \"Scaduto\" o simili per vedere solo ciò che ti interessa.",
          "Spunta la casella a sinistra di ogni fattura che vuoi mettere in pagamento.",
          "Se una fattura risulta già \"in distinta\" da prima, il gestionale ti avvisa con un messaggio: non verrà aggiunta due volte.",
          "Controlla in basso il totale selezionato e i saldi delle banche coinvolte: il verde indica che resti dentro il previsionale, l'arancione che stai usando soldi già impegnati in distinte precedenti (te lo farà confermare), il rosso che superi il saldo reale.",
          "L'unica cosa che blocca davvero il pulsante \"Crea distinta\" è una fattura selezionata senza banca assegnata."
        ]
      },
      {
        "heading": "Passo 2 — Assegnare banca e tipo di pagamento",
        "body": "Nel pannello che si apre sotto ogni fattura selezionata scegli da quale conto bancario pagare e se si tratta di un pagamento a Saldo o Parziale. \"Saldo\" significa che paghi tutto il residuo della fattura ed è quindi un pagamento di tipo SALDO. \"Parziale\" significa che versi solo un acconto: puoi scrivere a mano l'importo che vuoi pagare nel campo \"Acconto (lordo)\", oppure premere il tasto \"50%\" accanto al campo, che imposta in automatico la metà del residuo. È sempre un pagamento di tipo ACCONTO. Man mano che scegli l'acconto, il pannello mostra subito in basso l'etichetta ACCONTO/SALDO, il \"netto bonifico\" (l'importo scelto meno le eventuali note di credito) e, per i pagamenti parziali, il \"Residuo da saldare dopo\", cioè quanto resterà della fattura da pagare in un secondo momento. Se la fattura fa parte di un piano a rate (per esempio 1 di 3, 2 di 3), il gestionale calcola da solo se è un ACCONTO (rata intermedia) o un SALDO (ultima rata) e lo scrive accanto all'importo, insieme al numero della rata. Se non assegni una banca a una fattura selezionata, il pulsante per creare la distinta resta bloccato e compare un avviso."
      },
      {
        "heading": "Passo 3 — Scalare le note di credito",
        "body": "Se il fornitore della fattura selezionata ha anche delle note di credito ancora aperte, nel pannello compaiono dei pulsanti \"Scala note di credito\": su ognuno leggi sempre il numero della nota, la sua data di emissione e l'importo (per esempio \"NC 123 del 15/07/2026 −500,00\"). Le note sono distinte per periodo di scadenza e ordinate così: prima quelle con scadenza in mesi PRECEDENTI alla fattura (le più vecchie da smaltire), poi quelle che scadono nello STESSO mese della fattura che stai pagando (cioè il mese sotto cui la fattura compare nello scadenzario), infine quelle con scadenza SUCCESSIVA. Le precedenti e quelle del mese corrente sono entrambe da compensare ora e appaiono in verde — è la compensazione più comune, si salda il mese scalando le note di credito di quel periodo o più vecchie; quelle con scadenza in un mese successivo restano comunque selezionabili ma in colore ambra, così le distingui a colpo d'occhio. Sul pulsante viene sempre mostrata la data di emissione della nota, mentre il colore dipende dal mese di scadenza: per questo una nota emessa a marzo ma con scadenza a giugno appare in verde accanto a una fattura che scade a giugno. Ogni nota di credito si scala su una fattura sola: se nella stessa distinta l'hai già scalata su un'altra fattura dello stesso fornitore, sulle altre non compare più (torna disponibile se la togli da quella fattura), e se per qualche motivo la stessa nota risulta su due fatture la distinta non si crea e un avviso dice quale nota togliere. Se le note che spunti superano la fattura (per esempio due note da 15.752,64 € su una fattura da 320,68 €), il credito non si perde: la nota che non ci sta passa intera alle altre fatture dello stesso fornitore selezionate a saldo, sulla più piccola che la contiene, oppure si divide fra loro se nessuna basta da sola. Nessun bonifico scende a zero. Sulla fattura dove l'hai spuntata un riquadro giallo mostra il credito in negativo e dice su quali fatture è passato; sulle fatture che lo ricevono la nota compare in verde con la fattura da cui arriva, e il totale in basso è già al netto. Se le fatture selezionate non bastano, il credito che avanza resta sulla nota per i pagamenti successivi. Anche la barra in fondo lo dice: sotto il totale compare in verde «Note di credito scalate» (il totale è già al netto) e, se qualcosa avanza, in rosso «Credito che avanza sulle note», con il consiglio di selezionare altre fatture dello stesso fornitore oppure di usare «Compensa con nota di credito» sulla fattura (è la strada giusta quando la nota è più grande della fattura e non c'è niente da pagare: la fattura si chiude senza bonifico e il resto della nota resta da usare). Selezionandone una o più, l'importo del bonifico si riduce automaticamente di quel valore (il \"netto bonifico\" si aggiorna subito) e sotto compare il dettaglio delle note scalate, sempre con numero, data e importo; nelle note della distinta (e quindi nella mail) la riga si apre con la fattura pagata e poi le note scalate, per esempio \"Saldo fattura N. 285 del 30/06/2026 — al netto NC n.92 del 05/08/2026 (67,22) e NC n.109 del 14/09/2026 (237,90)\" (\"Acconto fattura\" se è un acconto), pronta da copiare nel bonifico vero e proprio; l'eventuale nota scritta a mano nel campo Note viene aggiunta in coda. La data di emissione della nota di credito viene mostrata insieme a numero e importo ovunque la nota compaia nel gestionale. Se stai facendo un pagamento parziale, oltre al netto da versare ora vedi anche il \"Residuo da saldare dopo\": è la parte della fattura che resterà da pagare in un momento successivo, al netto dell'acconto scelto. Le note di credito NON vengono chiuse in questo momento: restano collegate alla fattura e si chiuderanno insieme a lei solo quando il pagamento verrà davvero riconosciuto in banca. Dopo aver confermato la distinta, una nota di credito scalata smette di comparire tra le note \"aperte\" dello scadenzario e si sposta nel filtro \"In sospeso\" insieme alla fattura, con l'etichetta \"In distinta\": è impegnata in quella distinta, in attesa di riconciliazione. Per staccarla, rimuovi la fattura dalla distinta (la nota torna disponibile)."
      },
      {
        "heading": "Passo 4 — Creare la distinta e inviare la mail",
        "body": "Quando hai selezionato tutte le fatture della giornata e impostato banca/tipo per ciascuna, premi il pulsante \"Crea distinta\" nella barra in basso. Si apre un'anteprima con il riepilogo per ogni banca (IBAN, saldo attuale, bonifici da fare, totale e saldo stimato dopo i pagamenti) e il testo di una email già pronta. I pagamenti non sono elencati fattura per fattura ma come bonifici: per ogni fornitore e banca un bonifico raccoglie le sue fatture e le note di credito da scalare, al massimo 6 documenti per bonifico (oltre, il fornitore riceve più bonifici, \"pacchetto 1 di 2\" e così via). Dentro il bonifico ogni fattura compare con il suo importo pieno e ogni nota di credito in negativo, in rosso, subito sotto la prima fattura su cui è scalata; in fondo c'è l'importo del bonifico e la causale da copiare in banca, con la sigla del fornitore e i numeri dei documenti (per esempio \"GGZ SF 13861/01 SF 15357/01 NC 14247/01\"). La causale cita le fatture e le note per numero perché il fornitore sappia cosa gli è stato pagato, e resta entro 140 caratteri, il limite delle banche. La mail ha la stessa forma, bonifico per bonifico, con il totale per banca e in fondo quanti bonifici fare. Le scadenze fiscali (F24 e simili) restano un versamento ciascuna. In questo momento non viene ancora scritto nulla nel gestionale: puoi rileggere con calma, correggere qualcosa tornando indietro e rigenerare la distinta quante volte vuoi.\n\nL'invio della mail è il primo passo obbligatorio: premi \"Invia email ai destinatari\" e la mail parte direttamente dal sistema verso gli indirizzi dell'amministrazione, senza bisogno che tu abbia Gmail aperto o un programma di posta configurato. Il sistema spedisce solo agli indirizzi salvati in \"Destinatari Email\" (premi Salva dopo averli cambiati; salvarli può solo un amministratore): se nel campo c'è un indirizzo non salvato l'invio si ferma e te lo dice. L'invio dal sistema è riservato ai ruoli amministrativi. Quando l'invio va a buon fine compare la spunta verde \"Email inviata\". Poiché la mail parte dal server (non dalla tua casella), NON la troverai nella \"posta inviata\" del tuo Gmail: è normale. Soprattutto: la spunta verde \"Email inviata\" significa solo che la mail è partita, NON che la distinta è salvata — per salvarla devi ancora premere \"Conferma distinta\" (Passo 5). In alternativa, se preferisci mandarla dal tuo Gmail o incollarla altrove, restano i pulsanti \"Apri in Gmail\" e \"Copia testo\"; in quel caso, dopo aver inviato a mano, metti la spunta \"ho inviato la distinta a mano\" per poter proseguire.",
        "steps": [
          "Premi \"Crea distinta\": si apre l'anteprima con il dettaglio per ogni banca coinvolta.",
          "Controlla fornitori, importi, IBAN beneficiario e causali (comprese le eventuali note di credito).",
          "Se qualcosa non torna, chiudi l'anteprima, correggi la selezione o il pannello di banca/tipo e ricrea la distinta.",
          "Quando è tutto corretto, premi \"Invia email ai destinatari\": la mail parte dal sistema e arriva all'amministrazione anche se non usi Gmail.",
          "Se preferisci inviarla a mano (\"Apri in Gmail\" o \"Copia testo\"), dopo l'invio spunta la casella \"ho inviato la distinta a mano\" per sbloccare la conferma."
        ]
      },
      {
        "heading": "Passo 5 — Confermare la distinta",
        "body": "La conferma si sblocca solo dopo che la mail della distinta è stata inviata (spunta verde \"Email inviata\", oppure la casella di invio manuale spuntata): è una garanzia che chi esegue i pagamenti abbia davvero ricevuto la disposizione. Solo quando premi \"Conferma distinta\" nella finestra di anteprima, il gestionale registra davvero le fatture selezionate: passano allo stato \"in sospeso\" e spariscono dall'elenco delle scadenze attive. Attenzione: la conferma NON segna le fatture come pagate. Significa solo che è stata predisposta e inviata la disposizione di pagamento; restano in attesa finché il bonifico non arriva davvero in banca. Se chiudi la finestra di anteprima senza premere \"Conferma distinta\", non viene salvato nulla e le fatture restano normalmente selezionabili: proprio per non perderla per errore, quando provi a chiudere una distinta non ancora confermata il gestionale ti avvisa (\"La distinta non è ancora stata confermata\") e ti chiede se tornare a confermarla o chiudere senza salvare. Dopo aver inviato la mail, il pulsante \"Conferma distinta\" si mette in evidenza (bordo arancione lampeggiante) proprio per ricordarti che manca quest'ultimo passaggio.",
        "steps": [
          "Assicurati di aver inviato la mail (Passo 4): finché non è partita, il pulsante \"Conferma distinta\" resta bloccato.",
          "Nella finestra di anteprima, premi \"Conferma distinta\".",
          "Le fatture incluse passano allo stato \"in sospeso\" ed escono dall'elenco principale delle scadenze da pagare.",
          "Se torni sulla pagina in un altro momento, ritrovi il lavoro non ancora confermato: il gestionale salva da solo una bozza nel browser (visibile con il messaggio \"Bozza distinta ripristinata\"); si azzera solo dopo la conferma o se premi \"Annulla\"."
        ]
      },
      {
        "heading": "Dopo la conferma: stato \"In sospeso\" e riconciliazione",
        "body": "Le fatture disposte in distinta si trovano usando il filtro di stato \"In sospeso\" (o il riquadro rapido in alto con conteggio e totale, che somma solo la quota effettivamente disposta e in attesa di riscontro). Restano lì finché non succede una di queste due cose: il movimento bancario in uscita arriva sull'estratto conto e viene riconosciuto automaticamente (allora la fattura, e le eventuali note di credito collegate, si chiudono da sole; il riconoscimento vale per i bonifici, le Ri.Ba. e i MAV, cioè i modi in cui una distinta si paga davvero, mai per un pagamento fatto col POS di una carta, che per quella fattura non c'entra niente), oppure il bonifico non viene riconosciuto in automatico (per esempio perché la causale non è chiara, o perché l'importo è al netto di una nota di credito) e va abbinato a mano dalla pagina Banche, sezione Riconciliazione, senza creare doppioni. Caso particolare dell'ACCONTO: se hai disposto solo una parte della fattura, in sospeso finisce soltanto la quota-acconto, mentre la differenza ancora da pagare resta visibile fra le fatture aperte con il suo importo residuo e il badge giallo \"Acconto … € in distinta\"; la fattura si chiude del tutto solo quando anche il residuo viene pagato. Se ti accorgi di aver sbagliato qualcosa dopo la conferma (per esempio la banca), usa \"Rimuovi dalla distinta\" sulla singola fattura: torna attiva e puoi ricrearla con i dati giusti."
      },
      {
        "heading": "Fatture pagate con carta: \"In attesa (carta)\"",
        "body": "Due tipi di spesa escono dal conto da soli e non sono un pagamento da disporre a mano. Il primo: le fatture pagate con CARTA (carta di credito o prepagata), addebitate in automatico tra il 20 e il 30 del mese successivo all'emissione. Il secondo, dal 10 settembre 2026: gli ADDEBITI DIRETTI, cioè SDD e RID, che partono dal conto alla loro data di scadenza perché hai firmato un mandato al fornitore (nella fattura elettronica sono i codici MP09, MP10, MP11, MP16, MP17, MP19, MP20 e MP21, per esempio il «SEPA Direct Debit B2B» delle bollette). Prima gli addebiti diretti restavano fra le scadenze aperte come se fossero bonifici da fare: ora sono marcati come automatici, spariscono dalla lista dei pagamenti da disporre e dal totale da pagare, e si chiudono da soli alla loro data (le carte al 20, gli SDD alla scadenza della fattura). La RiBa resta fuori da questa regola, perché ha il suo meccanismo. Sul resto vale quanto segue. Il gestionale le riconosce in tre modi: 1) quando il documento riporta come modalità di pagamento la \"carta di pagamento\" (es. carte BCC); 2) quando appartengono a una categoria di costo marcata \"Si paga con carta\" (per esempio \"Mezzi e carburante\"): quella marcatura si imposta dal pannello «Categorie di spesa dei fornitori» spuntando \"Si paga con carta\", e vale per tutte le fatture di quella categoria; 3) quando il fornitore è configurato con metodo di pagamento a carta (Carta di credito/debito): così vengono prese anche le fatture che nel documento non indicano la modalità di pagamento (capita, es. certi caselli/pedaggi o abbonamenti). Dal 10 settembre 2026 c'è un quarto modo, pensato per i fornitori occasionali che non hai mai categorizzato: se il documento non dice niente e il fornitore neppure, il gestionale legge le DESCRIZIONI DI RIGA della fattura e da lì ricava la categoria (per esempio «gasolio self» o «pedaggi» porta a «Mezzi e carburante», «servizio di pulizie» a «Pulizie», «lavori di manutenzione» a «Spese manutenzione»). Se la categoria trovata è marcata «Si paga con carta», la fattura passa da sola fra gli addebiti automatici, senza che tu debba abbinarla a mano. Vince la parola che ricorre di più nelle righe, non la più lunga; se due categorie pareggiano, o se in una fattura lunga compare una parola sola (di solito una voce accessoria, tipo le spese di spedizione), il gestionale non sceglie e la fattura resta da categorizzare a mano. Le parole chiave di ogni categoria si vedono e si cambiano da «Categorie di spesa dei fornitori».\n\nQuando le fonti si contraddicono l'ordine di forza è: modalità dichiarata nel documento, poi anagrafica del fornitore, poi categoria di costo. Dal 10 settembre 2026 la modalità scritta in fattura vince sempre, qualunque sia: se il documento dichiara bonifico, assegno, Ri.Ba., MAV, bollettino o un addebito diretto (RID, SDD), né la categoria né l'anagrafica lo spostano a carta. Prima l'eccezione valeva solo per gli addebiti diretti, e capitava che un fornitore che dichiara bonifico finisse tra gli addebiti a carta perché la sua categoria è marcata «si paga con carta»: era il caso di Amazon, che si paga a bonifico. Categoria e anagrafica decidono, come prima, per le fatture che sul pagamento non dicono niente.\n\nQueste fatture NON compaiono nella lista attiva dello scadenzario (per non confonderle con ciò che devi pagare a mano): sono raccolte nel filtro rapido \"In attesa carta\" (badge indaco), con data prevista il 20 del mese successivo. Dal 10 settembre 2026 restano fuori anche dai TOTALI di quanto c'è da pagare — «Totale da pagare», «Scaduto», «Prossimi 7 giorni» e il riepilogo per metodo di pagamento contano solo ciò che devi disporre tu. Prima ci finivano dentro e gonfiavano il numero con soldi che escono da soli. Restano però conteggiate nel saldo e nel cashflow come uscita futura — non spariscono. Si chiudono da sole diventando \"pagate\" quando carichi l'estratto conto delle carte e i relativi movimenti bancari vengono riconciliati. Se un addebito non risulta ancora avvenuto oltre la data prevista, resta comunque tra gli \"In attesa carta\" finché la banca non lo riconcilia."
      },
      {
        "heading": "Fornitori a Ricevuta Bancaria (RiBa): \"Pagato (provvisorio)\"",
        "body": "Per i fornitori pagati con RICEVUTA BANCARIA (RiBa) è la banca ad addebitarti alla scadenza di ogni rata, a prescindere dalla divisione 30/60/90. Quindi, ALLA DATA DI SCADENZA, il gestionale dà la scadenza per pagata e la chiude in via PROVVISORIA (badge verde acqua \"Pagato (provvisorio)\"): esce dalla lista attiva dello scadenzario e conta come uscita in cassa e nel partitario, ma resta segnata come provvisoria.\n\nResta provvisoria finché non arriva una conferma: 1) l'upload di una distinta della ricevuta bancaria (col pulsante \"Carica distinta RiBa\", sul quale si può anche trascinare il file, con verifica degli importi al centesimo — vedi sezione dedicata), oppure 2) un movimento bancario che viene riconciliato a quella scadenza. In quel momento la scadenza diventa \"Pagato\" definitivo e perde la dicitura \"provvisorio\". Se non arriva né l'una né l'altra, resta pagata di default. Quando nella distinta c'è un effetto che paga più fatture insieme (un \"effetto cumulativo\"), lo componi tu: apri la riga nell'elenco e spunti le fatture e le eventuali note di credito che lo compongono, finché il totale selezionato fa l'importo dell'effetto. Di ogni riga sono scritte la scadenza e, quando la fattura è a rate, quale rata è: serve perché due rate della stessa fattura hanno lo stesso numero e spesso lo stesso importo. Il gestionale ti propone già il gruppo che torna quando riesce a ricavarlo, note di credito comprese: se un fornitore scala metà di una nota di credito su un effetto e metà su un altro, cerca la parte che fa quadrare il conto.\n\nLe RiBa chiuse in via provvisoria si richiamano dal riquadro rapido \"RiBa provvisorie\" in alto (badge verde acqua, con conteggio e totale): conta e mostra SOLO le RiBa. Carte, contanti e addebiti diretti hanno anche loro una chiusura provvisoria alla scadenza, ma si vedono con il filtro di stato \"Pagato (provvisorio)\", che le mostra tutte insieme.\n\nSe una fattura è divisa in più rate e una di queste è chiusa in via provvisoria, la rata provvisoria esce dalla lista: per non perderla di vista, sulle rate ancora aperte della stessa fattura compare l'etichetta verde acqua \"1 rata provvisoria\" (o \"N rate provvisorie\"). Passandoci sopra leggi quale rata, con che scadenza e importo, è stata chiusa in automatico in attesa della distinta o dell'addebito.\n\nOgni notte il gestionale aggancia da solo anche i pagamenti cumulativi: l'addebito \"EFFETTI RITIRATI\" che paga più effetti di una distinta e l'addebito diretto (SDD) che paga più fatture dello stesso fornitore insieme (la somma delle scadenze deve tornare al centesimo, e la combinazione deve essere una sola). Sugli \"EFFETTI RITIRATI\" il gestionale legge dalla descrizione del movimento quanti effetti contiene e li cerca fra gli effetti della distinta che hai caricato, non fra tutte le scadenze del periodo: la somma degli effetti più 0,40 € di commissione per effetto deve fare l'addebito al centesimo. Se fra quegli effetti ce n'è ancora qualcuno da comporre a mano, non chiude niente: quando li avrai composti, l'addebito si aggancia al passaggio successivo. Le rate agganciate diventano \"Pagato\" definitivo. L'automatismo vale sulle scadenze da oggi in poi: per chiudere in blocco lo storico RiBa già scaduto c'è il pulsante \"Chiudi storico RiBa\" (solo per i ruoli contabile e super advisor), ed è un'operazione reversibile. Attenzione: le NOTE DI CREDITO dei fornitori RiBa NON vengono mai compensate in automatico qui — vanno abbinate a mano alla singola scadenza (funzione dedicata in arrivo).\n\nLa stessa cosa vale, dal 9 settembre 2026, per le scadenze pagate IN CONTANTI, CON CARTA DI CREDITO e CON CARTA DI DEBITO. Il motivo è lo stesso ma al contrario: questi tre metodi non lasciano in banca un movimento riconducibile alla singola fattura (i contanti non passano dal conto, la carta di credito produce un unico addebito mensile cumulativo, la carta di debito genera un pagamento POS che di solito nomina l'esercente e non il fornitore fatturato), quindi senza una regola quelle scadenze resterebbero aperte per sempre anche a pagamento avvenuto. Vengono quindi chiuse in via provvisoria, con la stessa etichetta verde acqua e la stessa reversibilità: se poi il movimento arriva davvero, sia da A-Cube sia da un estratto conto caricato a mano, viene agganciato e la chiusura diventa definitiva. La data della chiusura cambia col metodo, perché è quella in cui i soldi escono davvero dal conto: per le CARTE è la data di addebito, cioè il 20 del mese successivo alla spesa, e fino a quel giorno la scadenza sta comunque fuori dalla lista dei pagamenti (compare nel riquadro «In attesa carta»); per i CONTANTI è la data della FATTURA, perché in contanti si paga alla consegna, e la chiusura avviene subito senza aspettare nessuna scadenza. Il motivo è pratico: una spesa già pagata che resta fra le Aperte confonde chi prepara i bonifici e gonfia il totale da saldare con soldi che sono già usciti. Ogni chiusura di questo tipo lascia una riga nello storico della scadenza che dice metodo e data.\n\nDal 4 novembre 2026 c'è un secondo modo in cui una scadenza si chiude in contanti da sola: quando un negozio paga una fattura con i soldi del cassetto e lo scrive nella chiusura di cassa (riga «Fattura pagata in contanti», con fornitore e numero della fattura). Il gestionale la riconosce e la segna pagata in contanti con la data di quella chiusura, oppure, se risultava già pagata con un altro metodo, ne corregge metodo e data. Perché chiuda una fattura ancora aperta devono valere tutte queste cose insieme: importo uguale, fattura emessa entro dieci giorni dalla chiusura, fornitore e numero riconosciuti nella descrizione, un solo candidato possibile, chiusura di cassa già verificata con la banca, cassa che torna entro un euro, nessuna distinta di pagamento che contenga la fattura, nessuna rata e lo stesso negozio. Una fattura con un movimento bancario agganciato non viene mai toccata. Ogni correzione lascia una nota sulla fattura con i valori di prima e una riga nello storico, quindi si vede e si può rimettere a mano."
      },
      {
        "heading": "Distinta della banca (RiBa): dove si carica e cosa si abbina a mano",
        "body": "Dal 03/12/2026 la distinta MPS in PDF (\"Distinta Effetti Pagati\" o la vecchia \"Distinta di Ritiro Effetti Pagati\") si carica solo in Banche → Documenti banca, insieme agli altri file della banca. Lì un effetto si chiude da solo SOLO se corrispondono tre cose: l'importo al centesimo, il fornitore (partita IVA, codice fiscale o ragione sociale) e il numero di fattura scritto nella causale. Un effetto cumulativo (una sola riga che salda più fatture) si chiude da solo solo se la causale dice quali, per esempio «SALDO FT DA 839 A 1131»; senza quell'indicazione, anche se le rate del giorno tornano esatte, non si chiude e la domanda in chat lo spiega. Gli effetti che non si chiudono restano nella distinta come «da abbinare» e arrivano come domande nel riquadro «Da chiarire» di Documenti banca. Il pulsante \"Abbina effetti RiBa\" dello Scadenzario (in alto tra i filtri, solo per contabile e super advisor) serve a quello: scegli il file di una distinta già caricata e componi a mano gli effetti rimasti, selezionando le fatture del fornitore; la conferma passa solo se la somma coincide al centesimo. Se il file è una distinta MPS mai caricata, la finestra non la registra e rimanda a Documenti banca. Le distinte che Documenti banca non legge (CSV, Excel, altre banche) si caricano invece da qui, come prima.",
      },
      {
        "heading": "Note di credito dei fornitori RiBa: abbinarle a mano",
        "body": "Le note di credito dei fornitori a ricevuta bancaria NON vengono compensate in automatico: la banca addebita l'effetto per intero, e la nota di credito va recuperata a parte. Per gestirle usa il pulsante \"NC RiBa da abbinare\" (in alto tra i filtri, solo per i ruoli contabile e super advisor): si apre l'elenco delle note di credito ancora aperte dei fornitori RiBa.\n\nPer ognuna scegli, dal menu, la scadenza/pagamento dello stesso fornitore a cui abbinarla e premi \"Abbina\". La nota di credito viene chiusa e registrata in AVERE nel partitario del fornitore, con il riferimento alla scadenza scelta; sparisce così dall'elenco delle NC da abbinare. Il sistema non ti fa abbinare una nota di credito a un fornitore diverso. L'operazione è reversibile (si può riaprire la nota di credito)."
      },
      {
        "heading": "Chiudere una scadenza a mano",
        "body": "Se un pagamento non passerà mai da un movimento bancario tracciato nel gestionale (per esempio pagamento in contanti, compensazione, o un vecchio pagamento fatto fuori sistema), puoi chiuderlo a mano invece di aspettare la riconciliazione. Dal menu di stato di una fattura scegli \"Chiudi a mano\": indichi la data, un importo (puoi chiudere anche solo una parte del residuo, lasciando la fattura \"parziale\" per il resto) e, se vuoi, una motivazione. L'operazione viene registrata nel partitario del fornitore con la dicitura \"Chiusa a mano\" ma non crea nessun movimento bancario: i movimenti reali restano solo quelli davvero importati dall'estratto conto. Per una nota di credito, chiuderla a mano significa stralciare il credito RESIDUO (la parte non ancora usata in compensazione) e la scrittura viene registrata in Avere; se vuoi invece usarla per chiudere una fattura, usa \"Compensa con nota di credito\" (sezione dedicata).\n\nSe più avanti il bonifico reale di quella fattura arriva sull'estratto conto e viene riconciliato, la scadenza mostra nella colonna \"Conto\" il movimento vero (banca reale e data) e l'etichetta \"Chiusa a mano\" sparisce: a quel punto la verità è il movimento bancario, non più la chiusura manuale, e non ha senso mostrare entrambi.\n\nL'etichetta sparisce anche se la scadenza viene riaperta: da quel momento la riga è di nuovo aperta, il pagato torna a zero e non ha più senso mostrarla come chiusa. Vale sia che la riapertura passi dal comando \"Riapri fattura\", sia che arrivi da un'altra strada, per esempio la rimozione da una distinta. Sulle scadenze fiscali (📋) \"Chiudi a mano\" non registra in partitario: apre la scelta dell'addebito di banca, come in Scadenze fiscali."
      },
      {
        "heading": "Compensare una fattura con una nota di credito (totale o parziale)",
        "body": "Quando una fattura va chiusa a fronte di una nota di credito dello stesso fornitore, senza nessun bonifico (per esempio uno storno totale, un reso, un accordo commerciale), usa \"Compensa con nota di credito\". Lo trovi in due posti: nel menu di stato della fattura (clic sullo stato della riga) e come icona a forma di anello tra le azioni a fine riga. Compare solo se il fornitore ha note di credito ancora aperte con credito residuo; sulla riga di una nota di credito il comando si chiama \"Compensa su fattura\" e compare se ci sono fatture aperte dello stesso fornitore. Il sistema non ti fa compensare fornitori diversi (l'aggancio vale anche per partita IVA) e non tocca le note di credito già impegnate in una distinta in attesa di riconciliazione.\n\nNella finestra scegli la controparte (la nota di credito, o la fattura), vedi il residuo della fattura e il credito della nota, e l'importo viene proposto già al massimo compensabile, cioè il minore tra i due: puoi solo abbassarlo. Tre casi. Importi uguali: fattura pagata (chiusa a mano) e nota di credito chiusa, registrata in Avere, saldo zero. Nota più piccola della fattura: la nota si chiude e la fattura resta \"parziale\" per la differenza, da pagare o compensare dopo. Nota più grande della fattura: la fattura si chiude e sulla nota resta un CREDITO RESIDUO, che vedi come importo della nota nello scadenzario, nel badge \"NC\" sulle fatture del fornitore e nel partitario, pronto da usare su un'altra fattura (anche in distinta). Indichi la data di compensazione e, se vuoi, una motivazione.\n\nNon viene creato nessun movimento bancario: la prima nota resta quella dell'estratto conto. Nel partitario del fornitore compaiono la chiusura della fattura (dicitura con il numero della nota) e la scrittura in Avere della nota per la quota usata. Tutto è reversibile con \"Riapri\": riaprendo la fattura, la nota riprende il credito; riaprendo la nota, le fatture compensate con lei tornano dovute per quella quota."
      },
      {
        "heading": "Riaprire una fattura chiusa per errore",
        "body": "Se una fattura è stata chiusa per sbaglio — chiusa a mano quando non doveva, oppure riconciliata dal sistema sul movimento bancario sbagliato («incrociata male») — puoi riportarla allo stato aperto senza perdere nulla. Trovi il comando \"Riapri fattura\" in due posti: nel menu di stato (clic sullo stato della riga) e come icona di riapertura (freccia curva) tra le azioni a fine riga. Compare solo sulle scadenze che risultano chiuse: pagate, parziali, chiuse a mano, chiuse in via provvisoria (RiBa) o agganciate a un movimento bancario. Sulle note di credito compare quando sono state chiuse a mano oppure usate, anche solo in parte, in una compensazione: riaprendo la nota torna al credito pieno e le fatture compensate con lei tornano dovute per quella quota.\n\nAlla conferma (con motivazione facoltativa) la fattura torna aperta: il pagato viene azzerato e lo stato torna a \"da pagare\" o \"scaduto\" secondo la scadenza. Se era agganciata a un movimento bancario, quel movimento viene LIBERATO e torna nella coda \"da riconciliare\", così puoi riabbinarlo alla fattura giusta; le eventuali note di credito che erano state compensate su quella fattura tornano disponibili. L'operazione è tracciata nel partitario del fornitore con la dicitura \"Riaperta a mano\" (chi e quando) ed è completamente reversibile: nessun dato viene cancellato, e la riconciliazione automatica può rifare l'abbinamento corretto quando arriva il movimento giusto. Appena riaperta, la fattura torna subito selezionabile per una nuova distinta con il suo residuo pieno, senza dover ricaricare la pagina. Se invece provi a selezionare una fattura che risulta già saldata (residuo zero), il gestionale te lo segnala e ti rimanda proprio a \"Riapri fattura\"; se la fattura è già interamente in distinta, il messaggio ti indica \"Rimuovi dalla distinta\"."
      },
      {
        "heading": "La colonna \"Conto\": da dove e come è stata pagata davvero",
        "body": "La colonna \"Conto\" non mostra la banca su cui si *prevedeva* di pagare, ma la REALTÀ del pagamento. Ha quattro forme:\n\n• Pillola VERDE con nome banca e data (es. \"MPS · 10/07\"): la fattura è stata pagata da un MOVIMENTO bancario reale, riconosciuto sull'estratto conto e abbinato a lei. La banca indicata è quella dove il denaro si è mosso davvero; passando il mouse vedi data, importo e descrizione del movimento, e se il pagamento è arrivato da una distinta / RI.BA.\n\n• Pillola VIOLA \"✎ A mano\" con operatore e data (es. \"✎ A mano · Maria · 06/08\"): la scadenza è stata chiusa a mano da quella persona in quella data (vedi \"Chiudere una scadenza a mano\"). Non c'è un movimento bancario tracciato: il tooltip riporta chi, quando, l'eventuale motivazione e — se era stata impostata — la banca solo \"prevista\". La pillola compare solo se la scadenza risulta davvero chiusa: su una riga tornata aperta sparisce, così non capita di vedere insieme \"Scaduto\" e \"chiusa a mano\".\n\n• Pillola GRIGIA \"Pagato\" con data: la fattura risulta pagata (di solito da import o da dati pregressi) ma senza un movimento bancario collegato né una chiusura a mano registrata.\n\n• Trattino \"—\": la scadenza non è ancora pagata.\n\nIn breve: se vedi una banca in verde, quel pagamento è passato davvero da quel conto; se vedi viola o grigio, non c'è (ancora) un movimento bancario che lo dimostri, e il gestionale te lo dice invece di mostrarti una banca solo prevista."
      },
      {
        "heading": "La colonna \"Categoria\" e la gestione delle categorie di costo",
        "body": "Ogni fattura ha una colonna \"Categoria\": è la categoria di spesa del fornitore, che porta la spesa sulla sua voce del conto economico, con cui la spesa viene classificata e poi confluisce in Conto Economico, budget e report. Se una fattura è \"Non categorizzata\", clicca la pillola e scegli una categoria dall'elenco (o cerca per nome); \"Rimuovi categoria\" la toglie. Quando assegni una categoria a una fattura, il sistema la imposta come categoria predefinita di quel fornitore e la propaga automaticamente a tutte le altre fatture dello stesso fornitore ancora senza categoria (abbinamento per fornitore, in mancanza per Partita IVA o nome): così categorizzi una volta sola e vale per tutto lo storico e le fatture future.\n\nDal pulsante «Categorie di spesa dei fornitori» (sopra l'elenco delle scadenze) apri il pannello delle categorie: vedi tutte le categorie con il loro colore e gruppo contabile e, per ognuna, quanti fornitori vi sono collegati (espandi con \"fornitori\") e quante fatture la usano. Se hai il ruolo di super advisor puoi anche creare una nuova categoria (nome, gruppo contabile, colore) e modificare nome, gruppo o colore di quelle esistenti; il codice interno viene generato in automatico e non è modificabile. Nel form c'è anche la spunta \"Si paga con carta (addebito automatico)\": marcandola, tutte le fatture di quella categoria vengono trattate come addebiti automatici a carta (non compaiono come scadenza da pagare a mano, restano nel saldo e si chiudono con l'estratto conto carte). Le categorie marcate mostrano un'etichetta \"💳 carta\". Gli altri ruoli vedono il pannello in sola lettura.\n\nDallo stesso pannello puoi anche SPOSTARE i fornitori da una categoria all'altra, uno alla volta o più insieme: espandi una categoria, spunta i fornitori da spostare, scegli la categoria di destinazione e premi \"Sposta\". Lo spostamento cambia la categoria predefinita del fornitore e RIALLINEA tutte le sue fatture alla nuova categoria (anche quelle già categorizzate diversamente).",
        "steps": [
          "Per categorizzare una fattura, clicca la pillola nella colonna \"Categoria\" e scegli la voce giusta: viene propagata alle altre fatture dello stesso fornitore senza categoria.",
          "Per creare o rinominare categorie, premi «Categorie di spesa dei fornitori» sopra l'elenco.",
          "Nel pannello, usa \"Nuova categoria\" per crearne una, oppure l'icona matita per modificare nome, gruppo contabile e colore di una esistente.",
          "Espandi \"fornitori\" su una categoria per vedere e selezionare i fornitori collegati.",
          "Per spostarli, spunta uno o più fornitori, scegli la categoria di destinazione dal menu e premi \"Sposta\": tutte le loro fatture vengono riallineate."
        ]
      }
    ],
    "faq": [
      {
        "q": "Un dipendente ha pagato di tasca sua delle fatture intestate all'azienda (per esempio in trasferta): come lo rimborso e come si chiudono le fatture?",
        "a": "Con una distinta di rimborso. Seleziona le fatture che quella persona ha pagato (se sono fatture a carta, le trovi con il riquadro degli addebiti automatici), scegli per tutte la stessa banca e premi \"Crea distinta\". Nell'anteprima spunta \"È un rimborso a una persona\" e scrivi nome e cognome di chi riceve il rimborso, come compaiono sul suo conto. L'IBAN è facoltativo: di solito lo ha già l'amministrazione che esegue il bonifico, e in quel caso si lascia vuoto; se lo scrivi, il gestionale lo controlla e lo riporta nella mail. Il gestionale ti dice l'importo dell'unico bonifico da fare, che è la somma delle fatture. La mail di disposizione cambia di conseguenza: un solo bonifico alla persona, con importo, causale ed elenco delle fatture (e l'IBAN, se l'hai scritto). Inviata la mail, premi \"Conferma distinta\". Quando il bonifico arriva in banca per l'importo esatto e con il nome di quella persona nella causale del movimento (la banca lo scrive da sola quando il bonifico è intestato a lei), il gestionale chiude da solo tutte le fatture della distinta, anche se sono di fornitori diversi, e collega il movimento a ognuna. Se il bonifico è di un altro importo o va a un'altra persona non chiude niente. Nome e IBAN di chi è rimborsato li vedono solo i profili amministrativi e, una volta confermata la distinta, non si possono più cambiare: resta scritto chi l'ha creata e quando. Finché sono in distinta di rimborso, quelle fatture non vengono chiuse in via provvisoria come pagate con carta. Regole: una sola banca per tutta la distinta, niente scadenze fiscali e niente note di credito da scalare; se una fattura è già in un'altra distinta non viene salvato niente e te lo dice. Gli scontrini rimborsati in busta paga non passano da qui: non sono fatture. Il rimborso funziona sui gestionali New Zago e Zago."
      },
      {
        "q": "Una fattura arrivata dallo SDI ha scadenza e metodo diversi dal piano del fornitore: quale vale?",
        "a": "Vale la fattura. Quando una fattura elettronica arriva da A-Cube, il gestionale legge i termini di pagamento scritti dal fornitore: modalità (bonifico, Ri.Ba., carta, SDD, contanti…), tipologia (pagamento completo, a rate o anticipo) e date di scadenza. Se ci sono, la scadenza nasce con quelle date e quel metodo, perché sono ciò che il fornitore si aspetta; la nota della riga dice «Termini letti dalla fattura» con il codice della modalità. Il piano di pagamento in anagrafica fornitore entra in gioco solo se la fattura non porta nessun termine, e serve comunque a precisare la variante del metodo (per esempio Ri.Ba. a 60 o 90 giorni). Quando la fattura dichiara CONTANTI (codice MP01) quella indicazione vince sempre sul piano del fornitore: la scadenza diventa in contanti e si chiude subito con la data della fattura, perché in contanti si paga alla consegna e non c'è nessun bonifico da disporre. Una fattura che indica carta di pagamento viene messa in Addebito automatico con scadenza al 20 del mese successivo, come le altre carte. Lo stesso vale quando la fattura NON dice niente sul pagamento (capita spesso con bar, ristoranti, distributori e negozi: nell'XML manca proprio il blocco dei dati di pagamento) ma la spesa appartiene a una categoria marcata «si paga con carta» — per esempio Viaggi e trasferte, Acquisti on line, mezzi e carburante — oppure il fornitore è configurato a carta in anagrafica. Attenzione alla differenza: se invece la fattura una modalità la dichiara, e non è carta né contanti, comanda lei. Una fattura che dice bonifico resta un bonifico anche se la sua categoria è marcata «si paga con carta», e prende la scadenza dalla fattura o, in mancanza, dal piano del fornitore. In quei casi il gestionale non applica il piano del fornitore (che darebbe una scadenza da bonifico, tipo 30 giorni fine mese): mette Addebito automatico e scadenza al 20 del mese successivo alla spesa, che è quando la carta addebita davvero il conto. Non è quindi una scadenza «a vista»: il pagamento avviene sul posto, ma i soldi escono dal conto all'addebito della carta, ed è quella la data che conta per la cassa.",
      },
      {
        "q": "La fattura di un professionista (commercialista, avvocato, geometra, consulente) in scadenzario ha un importo più basso del totale della fattura: è un errore?",
        "a": "No, è la ritenuta d'acconto. Sulle fatture dei professionisti l'azienda trattiene una quota (di solito il 20% del compenso) e la versa allo Stato con l'F24 entro il 16 del mese successivo al pagamento: al fornitore va solo il resto. Lo scadenzario mostra quindi il DOVUTO AL FORNITORE, cioè l'importo del bonifico che esce davvero dalla banca, e sotto l'importo compare l'etichetta viola \"rit. −X € · doc. Y €\" con la ritenuta trattenuta e il totale documento (passaci sopra il mouse per il dettaglio). Esempio: parcella da 8.098,75 € con ritenuta 1.276,60 € → in scadenzario 6.822,15 €, che è anche l'importo che il motore di riconciliazione cerca in banca e quello proposto nella distinta. La ritenuta viene letta in automatico dalla fattura elettronica (dati ritenuta dell'XML) per tutte le fatture nuove, sia da A-Cube sia da import XML; con più rate viene ripartita in proporzione."
      },
      {
        "q": "Quando aggiungo una scadenza a mano, perché non posso scrivere io la data di scadenza?",
        "a": "Perché la scadenza segue le regole interne, non una data personalizzata: il gestionale la calcola dal piano del fornitore (base data fattura o fine mese, giorni, numero rate) o, se il fornitore non ha un piano, dalla regola predefinita \"a vista\" = 30 giorni data fattura a fine mese. Esempio: un documento del 30/06 a vista scade il 31/07. Se un caso particolare lo richiede puoi comunque correggere date e importi a mano dopo il calcolo; \"Ricalcola dalle regole\" ripristina i valori automatici."
      },
      {
        "q": "Posso far compilare la scadenza leggendola da un PDF?",
        "a": "Sì. Apri \"Aggiungi scadenza\" e usa il riquadro \"Compila da PDF\" in cima al modulo: scegli il documento (proforma, notula, parcella, fattura…) e il sistema compila da solo nominativo, tipo documento (fattura, proforma, notula, parcella), numero e data documento, importo da pagare, metodo di pagamento e, quando riesce a ricavarle, le scadenze. Il fornitore viene riconosciuto per partita IVA (se è già a sistema seleziona quello esistente, altrimenti lo propone come nuovo). Controlla sempre i campi compilati e correggi ciò che serve prima di premere \"Crea scadenza\", soprattutto se compare un avviso di lettura poco sicura, di nuovo nominativo o di nota di credito. Se il PDF è una scansione senza testo selezionabile non si riesce a leggerlo: in quel caso inserisci i dati a mano. Il file non viene salvato da nessuna parte, viene solo letto sul momento."
      },
      {
        "q": "Come inserisco un pagamento a più rate?",
        "a": "Se il fornitore ha un piano con più rate, aggiungendo la scadenza le rate vengono già proposte tutte, con date e importi calcolati (parti uguali, l'ultima quadra il totale). Puoi anche costruirle a mano con \"Aggiungi rata\" e il cestino per toglierne: l'importante è che la somma delle rate coincida con l'importo totale. Alla creazione ogni rata diventa una riga dello scadenzario, numerata (rata 1/3, 2/3…)."
      },
      {
        "q": "Vedo due righe della stessa fattura con la stessa data: è un doppione?",
        "a": "Quasi mai. Sono due rate diverse dello stesso piano che vengono a cadere nello stesso giorno, e succede ogni volta che una rata slitta: se la prima non viene presentata alla sua scadenza e passa al mese dopo, finisce accanto alla seconda. Per distinguerle guarda il contatore della rata: dal 11 settembre 2026 ogni riga dice sempre \"1 di 3\", \"2 di 3\" e così via, e porta il proprio scaglione (Ri.Ba. 60, 90, 120). Prima molte righe non avevano né il totale né il metodo, e due rate identiche nello stesso giorno sembravano la stessa cosa scritta due volte. Se i contatori sono diversi non è un doppione: apri la fattura dal numero e confronta con il riquadro delle scadenze del documento, che è la fonte di verità. Un doppione vero, invece, è una riga che il gestionale ha già messo da parte: non compare più nell'elenco.",
      },
      {
        "q": "Perché nella scheda di un fornitore che paghiamo con Ri.Ba. l'IBAN è vuoto?",
        "a": "Perché quell'IBAN non c'è. Nelle fatture pagate con Ri.Ba. o con addebito diretto il campo IBAN del documento contiene il conto di CHI PAGA, cioè il nostro, non quello del fornitore: è il conto su cui la banca andrà a prendere i soldi. Fino al 10 settembre 2026 il gestionale lo leggeva come IBAN del fornitore e lo copiava in anagrafica: undici fornitori si sono trovati scritto il nostro conto MPS al posto del loro. Ora quel campo viene lasciato vuoto e il sistema rifiuta di scriverci dentro un IBAN che corrisponde a uno dei conti dell'azienda. Per una Ri.Ba. l'IBAN del fornitore non serve comunque a niente: quello che conta è la \"Banca di addebito\", cioè il conto da cui esce il denaro, che imposti nella scheda del fornitore.",
      },
      {
        "q": "Come creo o modifico una categoria di costo, e chi può farlo?",
        "a": "Premi «Categorie di spesa dei fornitori» sopra l'elenco delle scadenze: si apre un pannello con tutte le categorie, e sotto ogni categoria è scritto a quale voce del conto economico va (codice e nome, in sola lettura; «nessuna voce collegata» se non c'è corrispondenza). Le categorie dicono come si paga un tipo di spesa (carta, RID, bonifico) e a quale voce del conto economico va. Con il pulsante \"Nuova categoria\" ne crei una (nome, gruppo contabile, colore); con l'icona matita cambi nome, gruppo o colore di una esistente. Il codice interno è generato in automatico e non si modifica. Creare e modificare categorie è riservato al ruolo super advisor; gli altri ruoli vedono il pannello in sola lettura. Nello stesso pannello, espandendo una categoria, vedi anche i fornitori collegati e quante fatture la usano."
      },
      {
        "q": "Come sposto un fornitore (o più fornitori) in un'altra categoria?",
        "a": "Apri «Categorie di spesa dei fornitori», espandi la categoria dove si trovano ora (clic su \"N fornitori\"), spunta uno o più fornitori, scegli la categoria di destinazione dal menu a tendina e premi \"Sposta\". Il fornitore assume la nuova categoria come predefinita e TUTTE le sue fatture vengono riallineate alla nuova categoria, comprese quelle che erano state categorizzate diversamente. Serve il ruolo super advisor."
      },
      {
        "q": "\"Una tantum\" vuol dire che quel costo non si ripeterà mai?",
        "a": "No. \"Una tantum\" significa solo che in questa occasione stai inserendo una singola scadenza; lo stesso costo potrà ripresentarsi in futuro e lo reinserirai allo stesso modo. Se invece vuoi registrarlo come costo che si ripete automaticamente, scegli una periodicità (mensile, trimestrale, ecc.): oltre alla prima scadenza verrà creata anche una Ricorrenza."
      },
      {
        "q": "Le fatture pagate con carta (es. carburante) le devo pagare a mano dallo scadenzario?",
        "a": "No. Le fatture a carta (modalità \"carta di pagamento\" nel documento, oppure categoria marcata \"Si paga con carta\" come \"Mezzi e carburante\") sono addebiti automatici: vengono prelevati dal conto tra il 20 e il 30 del mese successivo. Per non confonderti, NON compaiono nella lista attiva dello scadenzario: le trovi nel filtro rapido \"In attesa carta\" (badge indaco), con data prevista il 20 del mese successivo. Restano contate nel saldo/cashflow come uscita futura e diventano \"pagate\" da sole quando carichi l'estratto conto delle carte e i movimenti si riconciliano. Per marcare una categoria come \"a carta\", apri «Categorie di spesa dei fornitori», modifica la categoria e spunta \"Si paga con carta\". Se invece la fattura è di un fornitore occasionale mai categorizzato, il gestionale prova comunque a capirlo leggendo le descrizioni di riga del documento: una fattura con scritto «gasolio» finisce da sola in «Mezzi e carburante», e quindi fra gli addebiti a carta. Fa eccezione una fattura che dichiara un addebito diretto (RID, SDD, RiBa): quella resta sul suo canale, perché esce dal conto alla sua data."
      },
      {
        "q": "Quando una fattura risulta davvero pagata?",
        "a": "Mai al momento della conferma della distinta. Una fattura diventa \"pagata\" solo quando il movimento bancario in uscita viene riconosciuto e abbinato a lei (in automatico o a mano in Riconciliazione), oppure se la chiudi tu manualmente. Fino ad allora resta \"in sospeso\"."
      },
      {
        "q": "Ho due conti della stessa banca: come capisce chi paga da quale conto partire?",
        "a": "Dai una sigla a ciascun conto in Banche, scheda dei conti collegati: matita accanto al nome della banca, per esempio FDM o FI. Da quel momento la distinta scrive la banca con la sigla (\"BCC di Pontassieve · FDM\") nel titolo di ogni gruppo di pagamenti, insieme all'IBAN del conto, e la stessa sigla compare nella scelta della banca, nello Storico distinte e nella colonna «Conto» dei pagati, anche quando il pagamento è stato abbinato a un movimento della banca."
      },
      {
        "q": "Come invio la mail della distinta se non uso Gmail?",
        "a": "Premi \"Invia email ai destinatari\" nell'anteprima della distinta: la mail parte direttamente dal sistema verso gli indirizzi dell'amministrazione, senza bisogno che tu abbia Gmail loggato o un programma di posta configurato. Parte solo verso gli indirizzi salvati in \"Destinatari Email\": se li hai cambiati, premi Salva prima di inviare (salvarli può solo un amministratore). Se l'invio va a buon fine compare la spunta verde \"Email inviata\" e si sblocca \"Conferma distinta\". Se per qualsiasi motivo il sistema non riesce a inviare, puoi usare \"Apri in Gmail\" o \"Copia testo\" e poi spuntare \"ho inviato la distinta a mano\" per proseguire."
      },
      {
        "q": "Perché \"Conferma distinta\" è bloccato/grigio?",
        "a": "Perché prima devi inviare la mail della distinta. La conferma si sblocca solo dopo che la mail è partita (spunta verde \"Email inviata\") oppure dopo aver spuntato la casella di invio manuale. È una garanzia che chi esegue i bonifici abbia ricevuto la disposizione prima che la registri nel gestionale."
      },
      {
        "q": "Ho inviato l'email e ho visto il messaggio verde, ma la distinta non c'è in Storico e le scadenze sono ancora da pagare: perché?",
        "a": "Perché l'invio dell'email è solo il Passo 4: da solo NON crea la distinta. La distinta viene salvata solo quando premi \"Conferma distinta\" (Passo 5) nella finestra di anteprima. Se hai inviato la mail e poi hai chiuso la finestra senza confermare, non è stato registrato nulla e le scadenze restano da pagare (non hai perso niente: sono ancora lì, selezionabili). Ripeti: seleziona le scadenze, assegna la banca, \"Crea distinta\", \"Invia email\" e poi premi il pulsante verde \"Conferma distinta\". Nota: la mail parte dal server, quindi non la vedrai nella \"posta inviata\" del tuo Gmail — questo è normale e non significa che qualcosa sia andato storto."
      },
      {
        "q": "Posso mettere in distinta anche le scadenze fiscali (F24, IVA, contributi)?",
        "a": "Sì. Le scadenze fiscali e interne compaiono nell'elenco con l'icona 📋: puoi selezionarle insieme alle fatture fornitori, assegnare la banca e includerle nella distinta. Entrano nell'anteprima, nell'email ai destinatari e nello Storico Distinte come le fatture, e alla conferma vengono registrate (badge \"In distinta\"). Puoi anche toglierle con \"Rimuovi dalla distinta\". Si segnano pagate come nella pagina Scadenze Fiscali: \"Chiudi a mano\" o lo stato \"Pagato\" su una riga 📋 chiedono quale addebito di banca l'ha pagata (uscite non riconciliate dello stesso importo, da 30 giorni prima a 60 dopo la scadenza). Se non c'è, la scadenza si segna pagata e mostra l'etichetta \"da legare alla banca\", che si clicca per legarla dopo."
      },
      {
        "q": "Ho confermato la distinta ma avevo scelto la banca sbagliata: come rimedio?",
        "a": "Vai sul filtro \"In sospeso\", trova la fattura e usa il pulsante \"Rimuovi dalla distinta\": torna attiva come prima e puoi rifare la selezione con la banca corretta. Se non hai ancora confermato, basta cambiare la banca nel pannello sotto la riga e ricreare l'anteprima."
      },
      {
        "q": "Il saldo della banca mostrato quando creo la distinta è quello vero in banca?",
        "a": "Il numero principale è il saldo previsionale: il gestionale parte dal saldo reale del conto e ne sottrae quanto resta da pagare delle distinte già disposte su quello stesso conto (contrassegnate \"prev.\"). Della parte già pagata non resta traccia negli impegni: è uscita davvero e sta già dentro il saldo reale, quindi non viene sottratta due volte. Se decidi di usare comunque quella liquidità puoi farlo: il valore diventa arancione, ti viene chiesta una conferma e, confermando, la distinta si crea. Il saldo reale (quello che vedi nell'home banking) non viene mai modificato: lo trovi nella pagina Banche. Man mano che spunti nuove fatture, entrambi i saldi scendono dell'importo che stai per pagare."
      },
      {
        "q": "Perché non riesco a creare la distinta? Il saldo previsionale mi blocca?",
        "a": "No, il previsionale avvisa ma non blocca: puoi impegnare il 100% della disponibilità reale della banca anche se avevi già disposto altre distinte su quel conto. Quando succede compare una richiesta di conferma che ti ricorda quanto è già destinato alle distinte precedenti; rispondendo di sì la distinta viene creata. L'unico caso in cui il pulsante \"Crea distinta\" resta grigio è una fattura selezionata senza banca assegnata: assegnala e il pulsante si riattiva."
      },
      {
        "q": "Che differenza c'è tra ACCONTO e SALDO nella distinta?",
        "a": "È ACCONTO quando scegli \"Parziale\" (paghi solo una parte) oppure quando la fattura è una rata intermedia di un piano a più rate. È SALDO quando paghi tutto il residuo, oppure quando è l'ultima rata del piano. L'etichetta mostra anche il numero di rata, ad esempio \"SALDO (rata 3/3)\". Quando scegli \"Parziale\" puoi digitare l'importo dell'acconto oppure premere \"50%\" per metà del residuo; il pannello ti mostra subito il netto da versare ora e il \"Residuo da saldare dopo\", cioè quanto resterà della fattura per un pagamento successivo."
      },
      {
        "q": "Ho messo in distinta solo un acconto: perché la fattura resta comunque tra le aperte?",
        "a": "Perché con un acconto la fattura NON è chiusa: solo la quota-acconto va \"in sospeso\" (in attesa del riscontro bancario), mentre la differenza ancora da pagare resta fra le fatture aperte con il suo importo residuo. Sulla riga vedi il badge giallo \"Acconto … € in distinta\" e, come importo, il residuo che resta da saldare (col lordo barrato). Quando l'acconto viene pagato — riconciliato in banca oppure chiuso a mano — il pagato sale e il residuo scende da solo, ma la fattura NON sparisce: resta comunque fra le aperte con il suo residuo (senza più il badge dell'acconto, perché ormai è saldato) finché non paghi anche quello. Si chiude del tutto solo quando anche il residuo viene pagato."
      },
      {
        "q": "Come dispongo il residuo di una fattura su cui ho già messo in distinta un acconto?",
        "a": "Selezioni normalmente la fattura dalle aperte: il gestionale ti propone in automatico l'importo del RESIDUO (non l'intero lordo) e ti lascia scegliere la banca, che NON viene pre-caricata (può essere diversa da quella dell'acconto). Confermi e crei la seconda distinta come al solito: puoi farlo anche prima che l'acconto sia arrivato in banca. A quel punto la fattura risulta interamente disposta e si sposta in \"In sospeso\"; si chiuderà quando i movimenti (acconto e residuo) verranno riconciliati. La somma di quello che disponi non può mai superare il residuo della fattura. Se avevi già scalato una nota di credito sull'acconto, quella nota non ricompare più tra quelle disponibili (non si scala due volte). Se vuoi disfare tutto, \"Rimuovi dalla distinta\" toglie in un colpo sia l'acconto sia il residuo e riporta la fattura attiva."
      },
      {
        "q": "Una fattura da 8.000 euro ha due note di credito da 1.000 euro ciascuna: come procedo?",
        "a": "Riconosci subito le fatture compensabili: sulla riga della fattura, accanto al nome del fornitore, compare un badge verde \"NC −importo\" (o \"2 NC −importo\" se sono più di una) quando quel fornitore ha note di credito ancora aperte da scalare — così le vedi a colpo d'occhio senza dover prima selezionare la fattura (passandoci sopra vedi numero, data di emissione e importo di ciascuna). Per usarle: seleziona la fattura, poi nel pannello sotto la riga usa \"Scala note di credito\" e spunta le due note (ogni pulsante mostra numero, data di emissione e importo): il bonifico da fare diventa 6.000 euro e la causale suggerita cita entrambe le note con il loro numero e la loro data. Esegui il bonifico per 6.000; dopo la conferma, la fattura e le due note di credito compaiono insieme nel filtro \"In sospeso\" (le note con l'etichetta \"In distinta\", non più tra le note aperte); quando il movimento viene riconciliato, fattura e note di credito si chiudono insieme, in automatico. Se hai sbagliato e vuoi togliere una nota, rimuovi la fattura dalla distinta: le note collegate tornano disponibili e puoi rifare la selezione."
      },
      {
        "q": "Se chiudo una fattura a mano e poi il bonifico arriva comunque sull'estratto conto, si conta due volte?",
        "a": "No. La chiusura a mano non genera nessun movimento bancario nel gestionale: i movimenti reali sono solo quelli importati dall'estratto conto. Se il bonifico arriva davvero, lo abbini alla fattura (anche se già chiusa a mano) dalla pagina Banche → Riconciliazione, così non resta un movimento senza abbinamento."
      },
      {
        "q": "Perdo il lavoro se cambio pagina o chiudo il browser prima di confermare la distinta?",
        "a": "No, il gestionale salva automaticamente una bozza nel tuo browser mentre selezioni le scadenze. Quando torni sulla pagina la ritrovi già pronta con un messaggio di conferma: restano selezionate tutte le righe, comprese le scadenze fiscali e le note di credito già scalate su una fattura. Attenzione: la bozza è legata al tuo browser/computer, non è condivisa con le colleghe che usano un'altra postazione."
      },
      {
        "q": "Come sposto in avanti la scadenza di una fattura?",
        "a": "Usa l'icona calendario \"Rimanda\" sulla riga della fattura: si apre una finestra con un tasto rapido \"Fine mese successivo\" (imposta come nuova scadenza l'ultimo giorno del mese successivo a quello corrente) e l'opzione \"Scegli data\" per indicare una data qualsiasi. La fattura prende la nuova scadenza e, se era scaduta, torna tra quelle da pagare."
      },
      {
        "q": "Se io e un'altra collega chiudiamo a mano la stessa fattura nello stesso momento, si rischia di perdere un pagamento?",
        "a": "No. La chiusura manuale registra l'importo pagato in modo protetto: il conteggio viene fatto al momento del salvataggio sul valore aggiornato, sommando l'importo (non sovrascrivendolo). Così, se nel frattempo qualcun altro (o la riconciliazione bancaria) ha già registrato un pagamento parziale su quella fattura, il tuo non lo cancella: i due importi si sommano correttamente."
      }
    ]
  },
  {
    "path": "/storico-distinte",
    "icon": "Receipt",
    "title": "Storico Distinte",
    "description": "Questa pagina raccoglie tutte le distinte di pagamento create dallo Scadenzario, una per ogni giorno in cui hai confermato dei pagamenti verso i fornitori. Serve per ritrovare rapidamente cosa è stato disposto in un certo giorno, quanto è già stato pagato e quanto è ancora in attesa.",
    "sections": [
      {
        "heading": "A cosa serve questa pagina",
        "body": "Ogni volta che nello Scadenzario premi \"Conferma distinta\", il gestionale registra un gruppo di fatture da pagare. Lo Storico Distinte mostra ogni distinta così come è stata confermata: due distinte confermate lo stesso giorno restano separate, ciascuna con la sua ora (per esempio \"Distinta del mercoledì 16 dicembre 2026 · ore 13:05\"). Per le distinte confermate prima di questa modifica il gestionale le separa dall'orario: registrazioni a più di 5 minuti l'una dall'altra sono due distinte diverse. Ogni distinta ha l'elenco dei bonifici, il totale complessivo e il totale suddiviso per ciascuna banca usata. È una pagina di sola consultazione: qui non si crea né si modifica nulla, si trova solo lo storico di quello che è stato disposto."
      },
      {
        "heading": "Il riepilogo generale in alto",
        "body": "Appena entri nella pagina vedi quattro numeri riassuntivi: quante distinte esistono in totale, quante scadenze sono state disposte complessivamente, il totale disposto in euro e il totale già effettivamente pagato in euro. Questi numeri considerano tutte le distinte, non solo quelle aperte in quel momento."
      },
      {
        "heading": "Come sono organizzate le distinte",
        "body": "Le distinte sono elencate dalla più recente alla più vecchia, una riga per ogni distinta confermata, con giorno e ora (per esempio \"Distinta del lunedì 14 luglio 2026 · ore 10:30\"). In cima a ogni riga trovi la data e il numero di scadenze a sinistra, il totale della distinta e la quota già pagata a destra; sotto, su una riga propria, un'etichetta per ogni banca coinvolta con il relativo totale. Quando le banche sono molte le etichette vanno a capo senza mai coprire la data, e i nomi lunghi sono accorciati (passaci sopra il mouse per leggerli per intero). Aprendo la distinta le etichette lasciano il posto al dettaglio per banca.",
        "steps": [
          "Scorri l'elenco per trovare il giorno che ti interessa (le più recenti sono in alto).",
          "Clicca sulla riga della distinta per aprirla ed espandere il dettaglio.",
          "Clicca di nuovo per richiuderla."
        ]
      },
      {
        "heading": "Il dettaglio di una distinta aperta",
        "body": "Aprendo una distinta trovi prima un riquadro per ciascuna banca usata quel giorno, con il totale disposto su quella banca e quanto di quel totale è già stato pagato (con il conteggio, per esempio \"3/5\" fatture pagate su 5). Sotto trovi la tabella dei bonifici, nella stessa forma della mail: per ogni bonifico l'intestazione con numero e fornitore, le fatture con il loro importo pieno, le note di credito scalate in negativo (in rosso, \"Scalata\") e la riga \"Importo bonifico\" con la causale usata in banca e lo stato (\"Pagato\" o \"Da fare\"). Così chi apre lo Storico vede esattamente quello che ha ricevuto chi ha fatto i bonifici. Le fatture senza note di credito di una distinta vecchia compaiono come una riga semplice: fornitore, numero fattura, banca, importo e stato. Lo stato di ogni riga può essere \"Pagato\" (etichetta verde) quando la fattura risulta saldata, \"Acconto\" (etichetta azzurra) quando l'importo che era stato disposto è uscito davvero ma la fattura resta aperta per il residuo, oppure \"In distinta\" (etichetta arancione) se il pagamento non è ancora stato riscontrato. Quello che conta per chiudere una riga è l'importo disposto, non l'intera fattura: un acconto versato è una disposizione conclusa."
      },
      {
        "heading": "Eliminare una distinta o una singola scadenza (finché non è pagata)",
        "body": "Da questa pagina puoi anche cancellare una distinta, o una singola scadenza al suo interno, purché non sia ancora stata pagata. È utile quando una distinta è stata creata per errore o va rifatta. L'operazione è consentita a tutte le operatrici e non cancella nessuna fattura: rimuove solo la disposizione di pagamento e riporta le scadenze attive nello Scadenzario, esattamente come \"Rimuovi dalla distinta\". Le scadenze già pagate non si possono togliere e restano sempre intoccate.\n\nSulla riga di ogni giornata, in alto a destra, trovi il pulsante \"Elimina\": toglie in un colpo solo tutte le scadenze della distinta non ancora pagate (quelle pagate restano). Aprendo la distinta, invece, ogni riga non ancora pagata ha un cestino per rimuovere solo quella. In entrambi i casi compare una richiesta di conferma prima di procedere.",
        "steps": [
          "Per eliminare l'intera distinta: premi \"Elimina\" sulla riga del giorno e conferma.",
          "Per togliere una sola scadenza: apri la distinta e premi il cestino sulla riga interessata.",
          "Conferma nella finestra che si apre: le scadenze tornano attive nello Scadenzario e puoi rifare la distinta quando vuoi.",
          "Se una scadenza è già \"Pagato\", il cestino non compare: quel dato non è modificabile da qui."
        ]
      },
      {
        "heading": "Cosa fare se una distinta non compare",
        "body": "Se l'elenco è vuoto, significa che non è ancora stata confermata nessuna distinta dallo Scadenzario: la pagina mostra un messaggio che rimanda proprio a quel passaggio. Ricorda che una distinta appare qui solo dopo aver premuto \"Conferma distinta\" nello Scadenzario: la semplice anteprima non basta."
      }
    ],
    "faq": [
      {
        "q": "Cosa vuol dire l'etichetta viola \"Rimborso a…\" accanto al fornitore?",
        "a": "Che quella fattura è in una distinta di rimborso: l'ha pagata di tasca propria la persona indicata e l'azienda la rimborsa con un solo bonifico a lei, non con un pagamento al fornitore. Tutte le fatture con lo stesso nome nella stessa distinta si chiudono insieme quando quel bonifico arriva in banca per la somma esatta. Se togli una riga da una distinta di rimborso già inviata, la somma cambia: il bonifico va rifatto per il nuovo importo, altrimenti il gestionale non può abbinare il movimento alle fatture."
      },
      {
        "q": "Posso cancellare una distinta da questa pagina?",
        "a": "Sì, finché non è pagata. Usa il pulsante \"Elimina\" sulla riga della giornata per togliere tutte le scadenze non ancora pagate di quella distinta, oppure apri la distinta e usa il cestino su una singola scadenza. Non viene cancellata nessuna fattura: la disposizione viene rimossa e le scadenze tornano attive nello Scadenzario. Le scadenze già pagate restano sempre intoccate. In alternativa puoi sempre usare \"Rimuovi dalla distinta\" dallo Scadenzario (filtro \"In sospeso\")."
      },
      {
        "q": "Perché una fattura risulta ancora \"In distinta\" invece di \"Pagato\"?",
        "a": "Perché il bonifico non è ancora stato riconosciuto sull'estratto conto e abbinato a quella fattura. Appena la riconciliazione avviene (in automatico o a mano dalla pagina Banche), lo stato passa a \"Pagato\" anche qui."
      },
      {
        "q": "Cosa vuol dire l'etichetta \"Acconto\" su una riga della distinta?",
        "a": "Che con quella distinta è stato disposto un acconto, non il saldo: l'importo disposto è uscito dal conto e quindi la riga è conclusa, ma la fattura resta aperta per la parte che manca. La trovi ancora nello Scadenzario per il residuo, e nel partitario del fornitore l'acconto compare già in DARE."
      },
      {
        "q": "Nello Storico vedo anche righe con l'icona 📋: cosa sono?",
        "a": "Sono le scadenze fiscali e interne (F24, IVA, contributi, stipendi…) messe in distinta dallo Scadenzario. Compaiono insieme alle fatture fornitori, nella distinta in cui sono state confermate, ognuna come versamento a sé, ed è possibile eliminarle come le altre finché non risultano pagate."
      },
      {
        "q": "Un bonifico paga più fatture: come si chiudono quando arriva in banca?",
        "a": "Da sole. Quando in banca esce un movimento con l'importo esatto di un bonifico della distinta (stessa banca, nei giorni successivi alla conferma), il gestionale lo abbina a tutte le fatture di quel bonifico insieme, le segna pagate e chiude le note di credito scalate. Non serve che la banca riporti la causale per intero: conta l'importo del bonifico. Se due bonifici hanno lo stesso importo il gestionale non sceglie e lo lascia da abbinare a mano dalla pagina Banche."
      },
      {
        "q": "Come sono raggruppate le distinte, per data di scadenza della fattura?",
        "a": "No, il raggruppamento è per il giorno in cui hai confermato la distinta nello Scadenzario, non per la data di scadenza delle singole fatture: fatture con scadenze diverse possono comparire nella stessa distinta se sono state disposte insieme lo stesso giorno."
      },
      {
        "q": "Il totale \"pagato\" di una banca considera solo quella distinta?",
        "a": "Sì: i totali per banca mostrati aprendo una distinta si riferiscono solo alle fatture incluse in quella specifica distinta, non a tutti i pagamenti mai fatti su quel conto."
      }
    ]
  },
  {
    "path": "/banche",
    "icon": "Landmark",
    "title": "Banche",
    "description": "La pagina Banche è il punto in cui vedi tutta la liquidità dell'azienda: saldi dei conti, movimenti in entrata e uscita, abbinamento dei pagamenti alle fatture fornitori, quanto costano le commissioni di incasso con le carte e i finanziamenti in corso. Accanto al saldo reale di ogni conto viene mostrato anche il saldo previsionale, cioè il saldo al netto delle distinte di pagamento (fornitori e F24) ancora da pagare su quel conto. I movimenti arrivano automaticamente dalle banche collegate; gli estratti conto che la banca manda si caricano nella scheda Documenti banca, e quando un estratto e il gestionale non coincidono vale l'estratto.",
    "sections": [
      {
        "heading": "Documenti banca",
        "body": "È la prima scheda di Banche ed è il punto unico in cui si caricano i documenti della banca (estratti conto corrente, estratti carta, distinte RiBa MPS ed estratti commissioni Amex e Nexi), quando arrivano: una volta al mese o in momenti diversi, anche più file insieme e anche di mesi diversi (Excel o PDF, anche dentro uno zip: l'archivio si apre da solo e ogni estratto si carica a parte). Il gestionale riconosce il conto dall'IBAN o dal numero di conto scritti in testa al documento; se il file non li porta (gli Excel di MPS e BCC, per esempio) lo capisce da dove ritrova i movimenti e, per un periodo mai caricato prima, dai canali di incasso: il codice del POS negli accrediti e la parola chiave dei versamenti di contante dicono su quale conto accredita quel negozio (Incassi giornalieri → Canali di incasso). Ti chiede il conto solo se nemmeno così è chiaro. Dei PDF degli estratti conto si leggono tutte le righe: quelli BCC (la stampa «Relax Banking» di Figline e Mugello) portano il segno degli importi e i saldi, e valgono come l'Excel, anche quando la descrizione di un movimento è spezzata su due righe. Se il PDF non ha testo da leggere (una scansione, oppure la stampa salvata con «Microsoft: Print To PDF», che disegna le lettere come immagini), il gestionale lo fa leggere all'AI e lo carica solo se i conti tornano al centesimo: saldo iniziale più movimenti uguale al saldo finale stampato. Se manca un saldo o i conti non tornano non tocca niente e lo dice accanto al file; dalla lettura dell'AI si caricano solo gli estratti conto, non carte, distinte o commissioni. Per le BCC carica sempre il PDF: l'Excel che scarica la banca esce con alcune date girate (giorno e mese scambiati) e gli importi senza virgola, e il gestionale lo rifiuta senza toccare niente, dicendoti di caricare il PDF. Il PDF MPS («Movimenti con data contabile dal … al …», anche di decine di pagine) si legge tutto, con le causali su più righe e i saldi iniziale e finale. Dagli altri PDF il segno non si legge (entrata e uscita si capiscono confrontando con i movimenti), quindi per MPS e Intesa, quando la banca lo dà, è meglio l'Excel. Se un estratto si ferma per un errore resta segnato come non caricato, e ricaricando lo stesso file si riparte; l'errore è scritto in parole accanto al file (se il database ci mette troppo a salvare, non salva niente e lo dice). Poi archivia il file e controlla ogni riga: se il movimento c'è lo conferma, se data valuta o importo sono diversi li corregge come dice la banca, se manca lo aggiunge. Ogni correzione resta tracciata con il valore di prima. Un movimento del gestionale che l'estratto non contiene non viene mai cancellato. Se la banca l'ha registrato dopo l'ultimo giorno dell'estratto (l'open banking porta la data contabile, e capita con i movimenti dei primi giorni del mese dopo) o è ancora in sospeso, non ti chiede niente: lo dice nella riga di esito e lo controlla con l'estratto successivo. Solo se la banca l'aveva già registrato prima della stampa te lo chiede, con una domanda che dice cosa fare: cercalo nell'home banking a quella data e scrivi «c'è» oppure «non c'è» (in quel caso viene segnato come doppione, e a toglierlo è l'amministratore del gestionale). Lo scarto del periodo resta nella riga di esito e non diventa una domanda a parte: è sempre la somma dei movimenti già chiesti. Per ogni file ti dice in una riga cosa ha fatto, se il saldo finale della banca torna e se il periodo torna al centesimo. Quando l'ultimo file ha finito compare un riquadro di chiusura: verde «Finito, tutti i dati sono aggiornati» se non resta niente da fare, altrimenti dice cosa manca (un conto da scegliere, un file non caricato e perché, le cose da chiarire qui sotto). Ricaricare lo stesso file non produce effetti doppi. Se un estratto era già stato lavorato ma il suo file non era in archivio, trascinalo qui come tutti gli altri: se è lo stesso file di allora il gestionale lo riconosce, mette in archivio solo il file e non cambia i dati. Per le carte vale anche il PDF riscaricato dal portale, purché carta, mese e totale siano gli stessi; se il totale è diverso non archivia niente e te lo dice. Sotto c'è il riquadro «Da chiarire»: lì il sistema ti chiede, una cosa alla volta, quello che non sa decidere da solo, e tu rispondi scrivendo come faresti con una collega. Nello stesso riquadro arrivano anche le domande sugli stipendi e sugli F24 del personale (una disposizione di emolumenti che non corrisponde alle buste paga, un F24 che non copre quanto chiede il Prospetto paghe): il controllo è descritto nella guida di Dipendenti, «Pagamenti in banca». Il numerino accanto a Banche nel menu conta le domande ancora aperte. Estratti carta: Carta Montepaschi e CartaBCC in PDF, la prepagata Tasca in PDF o Excel. Ogni spesa ritrova la sua fattura solo con l'importo al centesimo e una prova in più: il nome del fornitore nella descrizione, oppure un numero di almeno quattro cifre della descrizione che compare nel numero della fattura (il distributore «PV4522» e la fattura FT4522…, fattura entro 15 giorni). Una spesa può pagare anche due o tre scadenze aperte dello stesso fornitore che la sommano al centesimo (una fattura divisa in scadenze, due fatture pagate insieme), sempre con il nome del fornitore nella descrizione; se le combinazioni possibili sono più d'una non sceglie; la fattura risulta pagata con la carta alla data della spesa, anche se prima era segnata come bonifico, e l'addebito del mese sul conto si aggancia da solo all'estratto. Se l'addebito supera le spese, la differenza ti viene chiesta una volta sola (un canone fisso non si richiede ogni mese). Distinte RiBa: le distinte MPS in PDF, una per file, quando la banca le ha ricevute: la «Distinta Effetti Pagati» (il formato usato da MPS da ottobre 2026) e la vecchia «Distinta di ritiro effetti pagati». Per ogni effetto il gestionale legge fornitore, partita IVA, scadenza, importo e i numeri di fattura e di nota di credito scritti nella causale (anche quando la causale va a capo, anche attaccati alle lettere come «872FV-95NC», senza confonderli con date e importi), ritrova le rate e le segna pagate alla scadenza dell'effetto, anche se erano state chiuse a mano; la nota di credito risulta compensata. Il fornitore si riconosce sempre dalla partita IVA. Se i numeri della causale non tornano tutti (per esempio un codice della banca in più), prende l'unica rata dello stesso fornitore con lo stesso importo, la scadenza entro 5 giorni e almeno uno di quei numeri nella fattura. Se nella distinta c'è un codice fiscale che il gestionale non conosce, non indovina: te lo chiede. Un effetto non ancora scaduto si riconosce ma si chiude solo quando ricarichi la distinta dopo la scadenza. Se due rate tornano allo stesso modo non sceglie: te lo chiede; se non trova le rate, te lo chiede nel riquadro «Da chiarire». L'Excel con l'elenco delle distinte (una riga per distinta) non contiene gli effetti: il gestionale te lo dice e ti chiede i PDF. Il riquadro «Cosa puoi caricare qui (e cosa no)» elenca anche quello che qui non serve: PDF scansionati (sono immagini, non hanno testo), distinte di versamento contanti (i versamenti arrivano dalle chiusure di cassa), prospetti dei fornitori come l'«Analisi scadenze» (non sono documenti della banca), l'elenco delle distinte RiBa (servono i PDF delle singole distinte), estratti commissioni Nexi/Amex (per ora in Banche → Commissioni), il «Promemoria del conto» della BCC (è il promemoria di una giornata, non l'estratto conto: quei movimenti arrivano da soli e l'estratto del mese li conferma) e l'avviso di una singola Ri.Ba. spiccata da un fornitore (non ha movimenti: l'addebito arriva dalla banca alla scadenza e si aggancia da solo alla fattura). Se li trascini qui il gestionale te lo dice e non tocca niente. Dal 03/12/2026 è la porta unica: gli estratti commissioni Amex e Nexi si salvano qui e compaiono nella scheda Commissioni; l'estratto conto applica insieme saldi e causali complete dei bonifici (quelle che la banca manda senza il nome di chi incassa), senza un secondo caricamento in Riconciliazione; di una distinta RiBa si chiudono da soli solo gli effetti con importo al centesimo, fornitore e numero di fattura.",
        "steps": [
          "Trascina estratti conto, estratti carta e distinte RiBa nel riquadro tratteggiato, oppure clicca «Scegli i file». Non serve dire cosa sono: lo capisce dal contenuto.",
          "Aspetta l'esito accanto a ogni file: «già a posto», «corretti come dice la banca», «aggiunti perché mancavano».",
          "Solo se il gestionale non riesce a capire di che conto è il file (né dall'IBAN, né dal numero di conto, né dai movimenti), scegli tu il conto tra i pulsanti che compaiono.",
          "Preferisci l'Excel al PDF: dal PDF non si legge se un movimento è un'entrata o un'uscita, quindi le righe mancanti non vengono aggiunte.",
          "Apri «Da chiarire», leggi la domanda e rispondi a parole tue: il sistema ti dice cosa ha fatto e passa alla domanda successiva.",
          "Se una domanda riguarda un doppione o un movimento sul conto sbagliato, il sistema lo annota e basta: a toglierlo o spostarlo è l'amministratore del gestionale, dopo un controllo."
        ]
      },
      {
        "heading": "Panoramica",
        "body": "È la prima schermata che vedi aprendo Banche: un riepilogo veloce della situazione di cassa. In alto trovi quattro numeri: quanto c'è disponibile in banca in questo momento, quanto è entrato e quanto è uscito negli ultimi 30 giorni, e quanti movimenti sono ancora da riconciliare con le fatture fornitori. Se hai creato delle distinte di pagamento non ancora saldate, sotto la \"Posizione di cassa\" compare anche il saldo previsionale, cioè quanto resterebbe dopo aver pagato tutte le distinte in sospeso. Se negli ultimi 30 giorni non c'è nessun movimento ma ce ne sono di più vecchi (per esempio un'azienda appena arrivata con lo storico), entrate e uscite non dicono «0 movimenti» ma «nessun movimento negli ultimi 30 giorni · ultimo il gg/mm/aaaa», e al posto del grafico c'è la stessa spiegazione con il pulsante «Vai ai movimenti». Sotto trovi un grafico con l'andamento di entrate e uscite, i saldi per singola banca (con il previsionale accanto al reale), le scadenze fornitori dei prossimi 30 giorni e gli ultimi movimenti registrati. Nell'elenco delle scadenze, quelle gi\u00e0 impegnate in banca portano l'etichetta azzurra \"in distinta\": vuol dire che il pagamento \u00e8 gi\u00e0 partito e non devi fare nulla, o perch\u00e9 la fattura \u00e8 dentro una distinta di pagamento (bonifico gi\u00e0 disposto) o perch\u00e9 l'effetto RI.BA \u00e8 gi\u00e0 stato presentato alla banca, che lo addebiter\u00e0 da sola alla scadenza. Passandoci sopra col mouse compare la spiegazione. Le scadenze senza etichetta sono invece quelle che richiedono ancora un'azione da parte tua.",
        "steps": [
          "Dai un'occhiata al numero \"Da riconciliare\": se è alto, conviene passare alla scheda Riconciliazione.",
          "Clicca su una delle quattro card in alto (o su \"Vedi tutto\") per essere portata direttamente nella scheda corrispondente.",
          "Nelle scadenze dei prossimi 30 giorni, guarda l'etichetta \"in distinta\": le righe che ce l'hanno sono gi\u00e0 disposte o gi\u00e0 presentate in banca, quindi non richiedono un pagamento da fare a mano."
        ]
      },
      {
        "heading": "Conti Bancari e Open Banking",
        "body": "In questa scheda colleghi le banche vere dell'azienda tramite Open Banking (fornitore A-Cube): una volta collegata, il gestionale riceve automaticamente saldi e movimenti, senza bisogno di caricare estratti conto a mano. Per ogni banca collegata vedi il nome, l'IBAN, il saldo aggiornato e da quanto tempo non viene sincronizzata. Se su quel conto ci sono distinte di pagamento ancora da saldare, sotto il saldo reale compare anche il previsionale (\"prev.\"), cioè il saldo al netto di quelle distinte: il saldo reale resta il numero principale e non viene mai modificato. Accanto al nome della banca puoi scrivere una sigla del conto (matita piccola, per esempio FDM o FI): serve quando la stessa banca ha più conti divisi per area. La sigla compare anche nello Scadenzario, nella distinta dei pagamenti e nello Storico distinte, così chi esegue i bonifici sa da quale conto pagare. In alto viene mostrato anche lo stato del consenso della banca (attivo, in attesa, scaduto o revocato) e il totale disponibile su tutti i conti collegati (con il previsionale complessivo quando ci sono distinte aperte).",
        "steps": [
          "Per collegare la prima banca, clicca \"Collega prima banca\" e compila P.IVA, ragione sociale ed email dell'azienda.",
          "Clicca \"Avvia consenso\": si apre una nuova finestra sul sito della banca, dove dai il consenso PSD2 (accesso in sola lettura ai conti).",
          "Completato il consenso, torna sulla pagina e clicca \"Ho completato il consenso — Importa conti\".",
          "Se hai già autorizzato la banca direttamente sul sito di A-Cube, dopo aver registrato l'azienda con \"Collega prima banca\" clicca \"Importa conti già collegati\": il gestionale legge i conti senza chiedere un nuovo consenso.",
          "Da quel momento, usa il pulsante \"Aggiorna conti e movimenti\" ogni volta che vuoi far arrivare i dati più recenti dalla banca. Finito l'aggiornamento, saldi, movimenti e riconciliazione si aggiornano da soli nella pagina: non serve ricaricarla.",
          "Per collegare un'altra banca, ripeti la procedura cliccando \"Collega altra banca\"."
        ]
      },
      {
        "heading": "Movimenti",
        "body": "Qui trovi l'elenco di tutti i movimenti bancari (entrate e uscite) con data, conto, descrizione, importo, saldo e stato di riconciliazione. Puoi cercare per descrizione o controparte, filtrare per conto, tipo (entrate/uscite), stato di riconciliazione, categoria contabile e periodo. A ogni movimento puoi assegnare una categoria contabile dal menu a tendina nella colonna \"Categoria contabile\": se manca, la casella è evidenziata in arancione. Nell'ultima colonna, \"Allegati\", la graffetta apre gli allegati del movimento: lo scontrino, la ricevuta o la distinta del bonifico che lo giustifica. Trascini il file (PDF o foto, anche più di uno) e si salva da solo, poi un riquadro verde dice che è finito. Quando un movimento ha allegati, la graffetta è blu e mostra quanti sono. Clicchi sul nome per aprire il file; la X lo toglie dal movimento, ma il file resta in Archivio documenti. Se un foglio contiene più scontrini (per esempio tre taxi in un PDF), lo carichi una volta sola e lo colleghi a ogni movimento che giustifica: nel riquadro degli altri movimenti, sotto \"Fogli già caricati nel mese\", clicchi \"Collega qui\". Se trascini di nuovo lo stesso file su un altro movimento, il gestionale lo riconosce e lo collega senza farne una copia. Accanto all'allegato compare \"anche su altri N\" quando lo stesso foglio giustifica più movimenti. L'elenco si può esportare in PDF, CSV o Excel. Importante sul periodo: quando apri la scheda, l'elenco è ristretto all'anno selezionato nel selettore Anno in alto (quello globale, memorizzato nel browser). Se quel selettore è rimasto su un anno passato, vedrai solo i movimenti di quell'anno e sembrerà che manchino movimenti (spesso le entrate, che sono le più numerose): un banner azzurro te lo segnala con il pulsante \"Mostra tutti gli anni\" per sganciare il filtro. Anche \"Pulisci filtri\" azzera le date e mostra i movimenti di tutti gli anni. L'elenco carica sempre TUTTI i movimenti del conto, senza tetti nascosti. Se l'anno scelto non ha movimenti ma un altro anno sì, l'elenco vuoto dice «I movimenti del … non sono ancora caricati. L'ultimo anno con movimenti è il …» con il pulsante «Vai al …»; se a nascondere i movimenti sono gli altri filtri compare «Nessun movimento con questi filtri» con «Pulisci filtri». L'invito a importare un estratto conto o collegare una banca compare solo quando non c'è nessun movimento in nessun anno.",
        "steps": [
          "Se ti sembra che manchino dei movimenti (es. le entrate recenti), controlla il selettore Anno in alto: portalo sull'anno giusto, oppure clicca \"Mostra tutti gli anni\" nel banner azzurro / \"Pulisci filtri\".",
          "Usa la barra di ricerca e i filtri in alto per restringere l'elenco (ad esempio solo un conto o solo le uscite di un mese).",
          "Clicca sull'intestazione di una colonna (Data, Descrizione, Importo) per ordinare la tabella.",
          "Per assegnare o cambiare la categoria di un movimento, apri il menu a tendina nella riga corrispondente e scegli la voce giusta.",
          "Per allegare uno scontrino o una ricevuta, clicca la graffetta nella colonna Allegati del movimento e trascina il file: si salva da solo.",
          "Usa i pulsanti PDF, CSV o Excel in alto per esportare l'elenco filtrato."
        ]
      },
      {
        "heading": "Riepilogo del giorno",
        "body": "In cima alla scheda Riconciliazione trovi un riquadro di controllo per tenere sotto controllo il lavoro giorno per giorno. Ha due tessere: \"Riconciliati oggi\" (quanti pagamenti sono stati abbinati a una fattura nella data scelta, con il totale in euro) e \"Da riconciliare\" (quanti movimenti in uscita sono ancora senza abbinamento, con il totale). Puoi scegliere la data con le frecce o il calendario (il pulsante \"Oggi\" ti riporta al giorno corrente). Cliccando su una tessera si apre l'elenco di dettaglio: nei riconciliati vedi fornitore, fattura, data del movimento e se l'abbinamento è avvenuto in automatico o a mano; nei \"da riconciliare\" vedi data, banca, controparte e importo delle uscite ancora aperte. Per i movimenti da riconciliare puoi restringere il periodo (ultimi 30/60/90 giorni, 6 mesi o tutte) così l'elenco resta gestibile. Le commissioni bancarie e i movimenti che non sono pagamenti a fornitori (stipendi, imposte, finanziamenti, incassi, rate di mutuo, canoni del rapporto bancario, prelievi, giroconti e passaggi di contanti, commissioni POS e addebito dell'estratto carte) non compaiono tra i \"da riconciliare\": non vanno abbinati a una fattura. Per lo stesso motivo, sul tab Riconciliazione compare un solo numero: gli abbinamenti da confermare se ci sono, altrimenti quanti movimenti restano da abbinare.",
        "steps": [
          "Al mattino apri Banche → Riconciliazione e guarda il riquadro in alto: \"Riconciliati oggi\" ti dice cosa si è già chiuso, \"Da riconciliare\" cosa resta da abbinare.",
          "Clicca sulla tessera \"Da riconciliare\" per vedere l'elenco delle uscite ancora senza fattura, e usa il menu del periodo per concentrarti su quelle recenti.",
          "Cambia la data (frecce o calendario) per vedere cosa è stato riconciliato in un altro giorno; \"Oggi\" ti riporta alla giornata corrente.",
          "Per abbinare un movimento rimasto aperto, scorri sotto nella sezione Riconciliazione e usa gli abbinamenti suggeriti o la ricerca manuale."
        ]
      },
      {
        "heading": "Riconciliazione",
        "body": "Le causali complete dei bonifici che la banca manda senza il nome di chi incassa (MPS chiude la riga con \"ORD.ORIG:\" senza beneficiario) arrivano dall'estratto conto: dal 03/12/2026 si carica solo in Documenti banca, che applica insieme saldi e causali e riprova subito l'abbinamento alle fatture. In cima a questa scheda c'è un rimando a Documenti banca al posto del vecchio riquadro \"Causali dall'estratto conto\", che faceva caricare lo stesso file una seconda volta.",
        "steps": [
          "Se ci sono bonifici senza beneficiario, carica l'estratto conto del mese in Documenti banca: le causali complete si scrivono da sole.",
          "Apri \"Abbinamenti suggeriti\": per ogni proposta clicca \"Conferma\" se è corretta, oppure \"Rifiuta\" se non lo è.",
          "Per confermare più abbinamenti insieme, seleziona le caselle e clicca \"Conferma selezionati\", oppure \"Conferma tutti\" per accettarli tutti in una volta.",
          "Se un movimento non ha suggerimenti, selezionalo dall'elenco a sinistra: a destra compaiono le fatture aperte più simili per importo, oppure puoi cercare la fattura giusta a mano e collegarla.",
          "Per correggere un abbinamento già confermato, passa alla vista \"Riconciliati\" e clicca \"Annulla abbinamento\" sulla riga interessata."
        ]
      },
      {
        "heading": "Prima Nota",
        "body": "È una vista pronta per l'esportazione, da consegnare alla commercialista, costruita come un estratto conto: per ogni conto il saldo iniziale, i movimenti del periodo con il saldo progressivo dopo ognuno, il saldo finale calcolato e quello della banca. Mostra i movimenti bancari di un periodo (anno o singolo mese, tutti i conti o uno solo; un conto segnato come escluso dalla Prima Nota, per esempio un conto che l'azienda non segue, non compare né nei movimenti, né nei pagamenti, né nella quadratura, ma i suoi movimenti restano nel gestionale) con data, conto, tipo di movimento, importo, saldo progressivo, controparte, partita IVA, numero di fatture saldate, causale e categoria. Il filtro \"Periodo per\" decide quale data conta per stare nel periodo: \"Data contabile (banca)\", quella stampata dalla banca sull'estratto conto e che lo studio legge, oppure \"Data operazione\", quella in cui il movimento è avvenuto (di solito coincidono; a fine mese le competenze e le commissioni possono avere data contabile nel mese dopo). Quando le due date sono diverse la tabella mostra anche l'altra sotto la data principale, e nell'Excel ci sono entrambe le colonne. Il saldo progressivo è esatto a fine giornata; l'ordine dei movimenti dentro la stessa giornata è quello dell'elenco. Il \"Tipo movimento\" dice che cos'è ogni riga senza doverla leggere: Pagamento fornitore (ha una o più fatture agganciate), F24 / imposte, Stipendi, Incasso POS, Versamento contanti, Carta di credito (l'addebito mensile dell'estratto della carta di credito), Carta di debito (POS: un pagamento con la carta di debito, che esce subito dal conto), Ricarica carta prepagata (la ricarica della Tasca: non è una spesa, sono soldi passati dal conto alla carta, la controparte è «Carta prepagata Tasca» e le spese fatte con quei soldi stanno nella vista Carte), Finanziamento (rate di mutuo), Spese e commissioni bancarie (canoni, commissioni, fideiussioni, SDD Nexi, Amex e Global Blue; l'addebito Amex che su MPS si chiama «ADD.DIRETTO CARTA CREDITO» è una commissione, non una carta), Giroconto / prelievo, Contributo pubblico (un'entrata dallo Stato o da un ente, per esempio la quota della Nuova Sabatini pagata dal MIMIT o un contributo Invitalia: non è l'incasso di un negozio e non entra negli Incassi per outlet), Pegno in denaro (somma vincolata: la banca blocca una somma a garanzia di una fideiussione; non è un prelievo né un costo, resta dell'azienda finché la garanzia vale, e nell'Excel la riga «↳ pegno in denaro» dice quale fideiussione garantisce, letta dall'addebito delle commissioni con lo stesso importo), oppure Da chiarire quando nessuna fonte lo spiega. L'addebito dell'estratto di una carta di credito resta «Carta di credito» anche quando alcune fatture pagate con la carta sono agganciate a quel movimento: non diventa un pagamento a fornitori, perché la spiegazione è l'estratto della carta riga per riga. Lo ricava prima dagli agganci (fattura in Scadenzario, scadenza in Scadenze fiscali), poi dalla causale scritta dalla banca, infine dall'etichetta della categoria. Un movimento che salda più fatture (una RiBa con trenta effetti, una distinta CBI) porta TUTTE le fatture: la controparte è il fornitore se è uno solo, altrimenti \"N fornitori (M fatture)\", la causale elenca tutti i numeri di fattura (con il fornitore accanto quando sono di fornitori diversi), la colonna Fatt. mostra quante sono e, al passaggio del mouse, il loro totale e la differenza con l'addebito (di solito la commissione). Le fatture a RICEVUTA BANCARIA si riconoscono senza aprire lo Scadenzario: se tutte le fatture del movimento sono RiBa il tipo diventa \"Pagamento fornitore (RiBa)\" e la causale comincia con \"RiBa · Fatt. …\"; se lo sono solo alcune il tipo dice \"(RiBa e altro)\" e la sigla RiBa compare accanto al numero della singola fattura. Il metodo è quello registrato sulla scadenza (RiBa 30/60/90/120 giorni). Per gli F24 agganciati in Scadenze fiscali la causale riporta titolo, codice tributo e periodo. Se non c'è nessun aggancio, la controparte viene letta dal beneficiario in causale (bonifici con il nome dopo l'asterisco, SDD \"a favore di\"). Per gli accrediti POS e Amex e per i versamenti di contante la controparte è il punto vendita di riferimento con il canale (per esempio \"PLM · Palmanova, POS MPS\"), attribuito come nella vista Incassi per outlet; se l'attribuzione manca resta il testo della banca. Lo stesso vale per gli addebiti delle commissioni di incasso Amex e Nexi: la controparte è il negozio a cui appartengono, con il circuito (per esempio \"BRB · Barberino, commissioni Amex\"), letto dal codice nella causale (per Amex il codice esercente in coda al mandato, per Nexi il Payment Contract PC…) e confrontato con i contratti della scheda Commissioni, così lo studio le registra sul negozio giusto e non al magazzino; se il codice non è fra i contratti resta il testo della banca. Un bonifico in entrata di un cliente privato per un acquisto (causale con \"acquisto\", \"abito\", \"merce\", \"ordine\") è un Incasso cliente (bonifico), cioè un corrispettivo pagato con bonifico: la controparte è l'ordinante; se il bonifico paga una fattura emessa dall'azienda (stesso importo, fattura emessa fino a 120 giorni prima, e il nome del cliente nell'ordinante oppure il numero della fattura nella causale, per esempio «Pagamento fattura n.2» quando paga un'altra persona), nell'Excel sotto il movimento c'è la riga «↳ incassa la fattura emessa» con numero, data e intestatario, e il negozio della fattura se è indicato; se le fatture possibili sono più d'una non si sceglie; un bonifico in entrata con \"rimborso\", \"restituzione\" o \"storno\" è un Rimborso / restituzione. Per assegnare a mano a un outlet un incasso che il sistema non può attribuire (il bonifico di un cliente per un acquisto in un negozio preciso), si scrive nella nota del movimento, in Banche → Movimenti, \"Outlet: CODICE · motivo\" (per esempio \"Outlet: BRB · corrispettivi Barberino agosto 2026\"): la Prima Nota e la vista Incassi per outlet leggono quel codice e mostrano l'outlet con attribuzione \"Assegnato a mano (nota)\". In alto trovi i totali del periodo (movimenti, entrate, uscite, saldo netto) e il contatore \"Da chiarire\", poi una riga con quante righe e quanti euro ci sono per ogni tipo di movimento. Sotto, il riquadro \"Quadratura con l'estratto conto\", per la data scelta nel filtro \"Periodo per\": per ogni conto il saldo al giorno prima del periodo (per agosto, al 31/07), le entrate e le uscite del periodo, il saldo all'ultimo giorno calcolato (saldo iniziale più movimenti), il saldo all'ultimo giorno secondo la banca e la differenza. I saldi vengono dallo scarico A-Cube (il saldo del conto al momento dello scarico), non dai movimenti: se la differenza è zero l'estratto conto è completo, senza movimenti mancanti né doppioni. Siccome lo scarico non cade sempre sul confine del mese, il saldo alla data è il saldo letto dalla banca allo scarico, rettificato: più i movimenti datati entro quel giorno ma arrivati dopo lo scarico, meno i movimenti già nello scarico ma datati dopo (per esempio una competenza con data contabile nel mese successivo). Sotto ogni saldo vedi quando la banca l'ha fornito e quante rettifiche ci sono, e al passaggio del mouse la composizione. La tabella dei movimenti ripete la stessa struttura conto per conto: una riga di apertura con il saldo iniziale, i movimenti con il saldo progressivo, una riga di chiusura con saldo finale calcolato, saldo della banca ed esito; con un filtro per tipo attivo l'elenco è parziale e i saldi non vengono mostrati. Per i mesi importati prima di marzo 2026 la banca non ha fornito i saldi e la riga dice \"saldi n.d.\". Nello stesso riquadro c'è il Contante: versamenti di contante in banca e prelievi dalla banca, e, se nel periodo ci sono chiusure di cassa (dal 1° settembre 2026), contanti incassati nei negozi, spese di cassa, rimborsi, versamenti dichiarati nelle chiusure e quanti sono stati ritrovati in banca, fondo cassa più da versare a inizio e fine periodo (contato e calcolato) e la differenza cassa; il fondo d'inizio di un outlet è quello scritto nella prima chiusura del periodo e, se la chiusura non lo scrive, quello che l'outlet ha lasciato in cassa con l'ultima chiusura prima del periodo, se è al massimo di 7 giorni prima (il riquadro dice per quanti outlet); se manca anche quello, la quadratura cassa comincia dal periodo successivo. La card \"Da chiarire\" e ogni etichetta della riga per tipo si cliccano: la tabella mostra solo quei movimenti, un avviso arancione dice quanti sono e come sistemarli (fornitore in Riconciliazione, F24 in Scadenze fiscali), e \"Togli filtro\" riporta l'elenco completo; il filtro si azzera da solo cambiando periodo, conto o vista, e gli export CSV/Excel restano sempre completi. Sopra la tabella scegli la vista: \"Movimenti banca\" (una riga per movimento, quella descritta fin qui), \"Pagamenti fornitori\" (una riga per FATTURA pagata nel periodo, secondo la data di pagamento dello Scadenzario), \"Incassi per outlet\" (le entrate del periodo attribuite al punto vendita) \"Dipendenti\" (una riga per busta paga, con la disposizione bancaria che l'ha pagata) oppure \"Carte\" (gli estratti conto delle carte del periodo, riga per riga, come per le banche). Nella vista Pagamenti fornitori una RiBa da trenta effetti diventa trenta righe: per ognuna vedi quando è stata pagata, la Fonte (Banca se c'è il movimento riscontrato, Contanti, Carta, Nota di credito per le note compensate, Provvisoria se il pagamento è dichiarato ma senza riscontro, Chiusa a mano, Senza riscontro), il conto e la data del movimento bancario, fornitore e partita IVA, numero e data fattura, la rata se il piano ne ha più di una, imponibile, IVA, eventuale ritenuta, lordo, importo pagato, metodo, categoria di costo e conto del conto economico, outlet se assegnato; la motivazione di una chiusura a mano compare passando il mouse sul badge Fonte. Entrano anche le fatture pagate in contanti o con carta, che non passano dal conto e non compaiono fra i movimenti; con un conto selezionato restano solo le fatture riscontrate o disposte su quel conto. Le card mostrano fatture pagate, importo, fornitori e il contatore \"Senza riscontro\" (dichiarate pagate senza movimento né contanti/carta: da agganciare in Riconciliazione); sotto, una riga con righe e importi per fonte. Anche qui la card \"Senza riscontro\" e le etichette per fonte si cliccano per vedere solo quelle fatture, con \"Togli filtro\" per tornare all'elenco completo. Nel foglio Excel «Incassi per outlet» le righe sono raggruppate per conto e, dentro ogni conto, per data: la prima riga \u00e8 il primo incasso del primo conto, non del primo giorno del mese (il Banco Fiorentino raccoglie solo i versamenti di contante, che partono pi\u00f9 tardi). Una riga di intestazione lo dice anche nel file. Nella vista Incassi per outlet ogni entrata in banca (giroconti e rimborsi esclusi: la restituzione di un fornitore o la liquidazione transattiva di un corriere non è un incasso e resta solo nella vista Movimenti banca come Rimborso / restituzione) è attribuita al punto vendita senza chiedere niente: prima dall'abbinamento con la chiusura di cassa fatto dal riscontro notturno (POS, Amex, versamenti e, dal 16 settembre 2026, bonifici dei clienti sulla riga «Bonifico» della chiusura), poi dal codice terminale scritto nella causale dell'accredito (MPS, Amex, BCC/Numia/PagoBancomat) confrontato con i canali POS dell'outlet in Incassi giornalieri → Canali (stesso codice, stesso tipo POS o Amex e, a parità, stesso conto), infine, per i versamenti di contante, dalla parola chiave del canale Contanti (PALMANOVA, FOIANO, ATM 9750, cassa continua). Per ogni riga vedi data dell'operazione e giorno di vendita a cui si riferisce, conto, outlet e canale, Tipo (POS, Amex, Versamento contanti, Bonifico cliente per i bonifici di clienti, Altro incasso per gli altri accrediti), importo, il badge di attribuzione (Chiusura di cassa, Codice terminale, Parola chiave versamento, Da attribuire) e causale. Nel foglio Excel e nel CSV le colonne sono solo quelle che servono allo studio: Data operazione, Data riferimento, Conto Banca, Outlet, Canale, Tipo, Terminale, Importo, Causale (niente IBAN, attribuzione né categoria). La Data riferimento è il giorno di vendita: per gli Amex del conto BCC, la cui causale porta la data dell'accredito, è il giorno prima. Le card mostrano il totale incassato in banca, POS e Amex, versamenti, altri incassi e il contatore \"Da attribuire\"; sotto, una tabella per outlet con movimenti, POS, Amex, versamenti, altro e totale. La card \"Da attribuire\" e il nome di ogni outlet nella tabella si cliccano per vedere solo quelle entrate, con \"Togli filtro\" per tornare all'elenco completo: un accredito POS senza outlet ha un codice terminale non censito nei canali, un versamento senza outlet non contiene la parola chiave del canale Contanti, e si sistemano in Incassi giornalieri → Canali; un bonifico di cliente prende l'outlet dalla riga «Bonifico» della chiusura di cassa (il riscontro notturno abbina il bonifico in banca, o due bonifici che sommano, alla riga della chiusura con lo stesso importo fra dieci giorni prima e tre dopo): se resta senza outlet, il negozio non l'ha registrato nella chiusura. Nella vista Dipendenti ogni disposizione per emolumenti del periodo (i movimenti di tipo Stipendi, di solito il 10 del mese, una per outlet) viene abbinata alle buste paga caricate in Dipendenti → Costo lordo: il sistema legge dalla causale della banca l'ID flusso CBI, il numero di pagamenti, l'importo dei bonifici e le commissioni, e cerca fra i netti del mese prima (o dello stesso mese, per gli anticipi), raggruppati per outlet, il gruppo che somma esattamente all'importo dei bonifici; se un outlet è pagato con due disposizioni (per esempio la sede), trova il sottoinsieme giusto. Per ogni riga vedi nome e cognome, outlet, mese di competenza, netto, data del pagamento, conto, ID flusso (con la causale completa al passaggio del mouse), quanti bonifici la banca conta nel flusso e quante buste lo spiegano, commissioni e importo del flusso, l'ADDEBITO IN BANCA (importo del flusso più commissioni, cioè la cifra esatta del movimento sull'estratto conto: chi tiene la contabilità la cerca in banca per assegnare la distinta a quel gruppo di dipendenti) ed esito. Se i bonifici contati dalla banca sono più delle buste (la sede: una busta da 10.959,00 pagata con quattro bonifici, 5,00 di commissioni), il netto è stato versato in più bonifici e l'esito lo dice in chiaro. Le card mostrano quante disposizioni ci sono (con bonifici e commissioni), i netti pagati, le buste nel foglio, le buste del mese prima senza pagamento nel periodo e le disposizioni che nessun gruppo di buste spiega al centesimo (buste non ancora importate o importo diverso: da guardare con lo studio paghe), elencate in un riquadro arancione. Non c'è niente da compilare: se i netti sono caricati, l'abbinamento è automatico. Nella vista Carte ogni estratto conto carta del periodo (carte di credito CartaBCC/Numia e Carta Montepaschi, prepagata Tasca) è un blocco con le sue operazioni: data di acquisto e di registrazione, descrizione, importo (spese in rosso, ricariche e storni in verde), commissioni, la fattura dello Scadenzario pagata con quella riga (stesso importo, pagata con carta entro dieci giorni, o fino a quindici se la fattura arriva dopo la spesa e aspetta ancora il pagamento; se nella descrizione compare il nome del fornitore la ricerca arriva a 45 giorni, se compare il numero della fattura a quattro mesi, perche\u0301 lo stesso fornitore puo\u0301 ripetere lo stesso importo in mesi diversi). Valgono anche le fatture con pagamento a carta non ancora segnate pagate, una fattura divisa in più scadenze o due fatture dello stesso fornitore pagate con una spesa sola (la riga mostra tutti i numeri, per esempio «5999/2026 + 6002/2026»), le fatture rimaste aperte con un altro metodo e le autofatture reverse charge dei fornitori esteri (TD17, TD18, TD19: la carta paga l'imponibile); queste ultime due solo se la descrizione della carta porta il nome del fornitore. In Prima Nota l'aggancio si vede a video e nel file; lo Scadenzario lo cambia solo il caricamento dell'estratto da Banche → Documenti banca, e solo per gli agganci certi (vedi quella guida) e il riscontro con la banca. Un estratto di carta di credito sta nel mese delle sue spese e, quando la banca lo addebita il mese dopo, anche nel mese dell'addebito: il file di ottobre ha il foglio della carta di settembre addebitata il 26 ottobre, con la riga «Perché è in questo file», e sotto l'addebito nel foglio del conto la riga «↳ estratto carta» rimanda al foglio della carta con il numero di spese e quante hanno la fattura (più la riga del resto, bollo e spese della carta). Per le carte di credito il riscontro è l'addebito unico dell'estratto sul conto, cercato per importo nei 75 giorni successivi: la BCC addebita le due carte in un movimento solo più le commissioni, quindi l'addebito vale per tutti gli estratti dello stesso mese e la differenza mostrata sono le commissioni; per la prepagata il riscontro è, ricarica per ricarica, l'addebito \"Ricarica carta\" in banca. I colori della colonna Riscontro banca: verde quando il riscontro c'è (estratto addebitato il…, addebito in banca il…), arancione quando manca qualcosa che doveva esserci (ricarica non trovata in banca), grigio quando non c'è niente da cercare o non è ancora dovuto («spesa sulla carta: non passa dal conto» per le spese della prepagata, «in attesa dell'addebito» per un estratto di carta di credito il cui addebito, di solito il 25 del mese dopo, non è ancora arrivato). Nella tabella della prepagata, a parità di giorno, le ricariche vengono prima delle spese: il saldo progressivo non scende mai sotto zero. La PREPAGATA (Tasca) ha anche il SALDO: nell'intestazione del blocco vedi saldo iniziale e saldo finale del mese, e la tabella, in ordine cronologico, ha la colonna Saldo con il saldo della carta dopo ogni riga (le ricariche lo alzano, spese e commissioni lo abbassano). Il portale Tasca non stampa un saldo: il PDF riporta solo la «Disponibilità» alla data di stampa, che il gestionale salva con l'estratto e usa come àncora. Il primo estratto che la dichiara ha quel saldo finale («dal documento»); i mesi prima e dopo si ricostruiscono a catena sommando o togliendo il netto di ogni mese («a catena»), leggendo tutti gli estratti della carta e non solo quelli del periodo. Se nessun estratto la dichiara, la catena parte da zero al primo estratto e il badge lo dice («da zero»): importare un PDF del portale basta ad ancorare tutto. La card «Ricariche e storni» riporta il saldo della prepagata a fine periodo. Il lettore del PDF Tasca ricompone i movimenti che il portale spezza su più righe (date e inizio descrizione, importi, orario e resto della descrizione). Gli estratti si importano con \"Importa estratto carta\" (PDF di CartaBCC e Carta Montepaschi, Excel o PDF del portale Tasca): il sistema legge dal documento la carta, il mese e le righe, mostra un'anteprima con totale letto, totale dichiarato dal documento ed eventuali avvisi, poi salva le righe e archivia il file in Banche → Archivio; un estratto già importato con le righe e con il documento in Archivio non viene toccato (il file viene saltato, e la finestra lo dice); se invece l'estratto ha le righe ma non il documento, l'import allega il file all'estratto senza toccare le righe (messaggio verde «questo file viene allegato all'estratto», pulsante «Allega N file»). Gli estratti già in Archivio ma senza righe (quelli caricati prima di questa funzione) hanno il pulsante \"Leggi le righe dal file archiviato\", che fa la stessa cosa senza ricaricare il file. Il caso opposto, un estratto con le righe ma senza documento in Archivio (per esempio caricato direttamente nel database), ha il pulsante «Allega il PDF»: scegli il file dell'estratto e viene archiviato e agganciato all'estratto, senza toccare le righe. Le card mostrano quanti estratti ci sono nel periodo (e quanti senza righe), le spese con carta, ricariche e storni, gli addebiti trovati in banca, le fatture agganciate e le spese con le carte di debito. Sotto gli estratti, un blocco per ogni CARTA DI DEBITO (BCC «Carta *453», le carte Montepaschi con il loro numero): la carta di debito non ha un estratto a parte, ogni pagamento POS esce subito dal conto, quindi il gestionale legge i pagamenti del periodo dai movimenti bancari (causale «Operazione POS … Carta *…» o «PAG.POS … N.CARTA: …»), ne ricava data di acquisto, esercente e commissioni, aggancia la fattura dello Scadenzario pagata con carta di debito (stesso importo entro dieci giorni, fino a 45 se l\u0027esercente in causale porta il nome del fornitore) e mostra come riscontro la data del movimento in banca. Nella vista Movimenti banca quei pagamenti hanno il tipo «Carta di debito (POS)». Ogni riga delle carte, sia degli estratti sia delle carte di debito, ha in fondo la colonna \"Allegati\": con la graffetta alleghi lo scontrino o la ricevuta di quella spesa, come in Banche → Movimenti (trascini il PDF o la foto e si salva da solo; un foglio con più scontrini si carica una volta e si collega alle altre righe con \"Collega qui\"). Per le carte di debito l'allegato è lo stesso del movimento in banca. Gli allegati si vedono solo a video: il file della Prima Nota (Excel e CSV) non cambia. Da qui scarichi CSV (della vista aperta, con tutte le colonne e il saldo progressivo) o Excel. Il file scaricato porta in chiaro azienda, contenuto, periodo e giorno di esportazione, per esempio «Nome Azienda Prima nota Agosto 2026 - esportato il 18-09-2026.xlsx»: cos\u00ec nella cartella di chi li archivia un mese non si confonde con l\u0027altro, n\u00e9 una versione con quella rifatta il giorno dopo. I due pulsanti restano spenti mentre i dati del periodo si stanno caricando e finché una parte non si \u00e8 caricata (compare il riquadro rosso «Errore caricamento»): passandoci sopra il messaggio dice se aspettare o ricaricare. \u00c8 una tutela: un file con l\u0027intestazione del mese giusto ma con dentro i movimenti di un altro periodo sarebbe indistinguibile da quello buono una volta inviato. L'Excel si apre sul foglio \"Guida\": spiega foglio per foglio cosa c'è, cosa vuol dire ogni colonna, la legenda dei colori e come si cerca (un importo con Ctrl+F scritto come appare, un fornitore o una fattura col filtro, la distinta stipendi partendo dall'addebito in banca). Il file ha una grafica fissa: intestazioni in neretto bianco su blu, bloccate in alto e con il filtro automatico; righe di saldo iniziale e finale in neretto su grigio; movimenti e fatture a ricevuta bancaria su fondo ambra; dettaglio fattura sotto il movimento in corsivo grigio; riga della differenza verde se quadra, rossa se NON QUADRA; righe da guardare (incasso senza outlet, busta senza pagamento, disposizione senza buste) su fondo ambra; linguette colorate per tipo di foglio. Poi l'Excel ha un foglio per ogni conto, impaginato come un estratto conto: intestazione con banca, IBAN, periodo e data usata, riga del saldo iniziale (con il saldo letto dalla banca e le rettifiche), i movimenti con data operazione, data contabile, tipo, controparte, partita IVA, fatture, causale, categoria, entrate, uscite e saldo progressivo; quando un movimento salda più fatture (una RiBa, una distinta), sotto di esso c'è una riga per ogni fattura con fornitore, partita IVA, numero, data, rata e importo nella colonna \"Di cui fattura\" (per le fatture a ricevuta bancaria la riga si chiama \"di cui fattura RiBa\" e la sigla RiBa è ripetuta accanto al numero), più la riga del resto (commissioni, acconto, nota di credito) se la somma delle fatture non coincide con l'uscita, e la riga del totale del movimento; sotto ogni «Ricarica carta prepagata» una riga «↳ ricarica prepagata» rimanda al foglio della carta dove quei soldi sono stati spesi, con il numero di spese del mese e il saldo della carta a fine mese (ambra se l'estratto della carta non è stato importato); poi le righe del saldo finale calcolato, del saldo finale della banca e della differenza. Seguono i fogli Incassi per outlet (una riga per entrata, con titolo e periodo in testa), Codici negozi (una riga per punto vendita con i codici con cui compare sui documenti: punto vendita e contratto Nexi con il regime di accredito, codici esercente Amex, numeri di terminale POS per banca, parola chiave dei versamenti; in coda, dove si legge ogni codice sull'estratto Nexi, sull'estratto Amex e nelle causali della banca, perché gli estratti Nexi e Amex non riportano il nome del negozio), Dipendenti ed emolumenti (una riga per busta paga con netto, disposizione che l'ha pagata, importo del flusso, commissioni e addebito in banca, e in coda le disposizioni senza buste con le stesse colonne e i netti restituiti e rinviati) e un foglio per ogni estratto carta con righe, totale letto e dichiarato, addebito in banca e differenza (per la prepagata: in testa la riga «Come si riconcilia», che spiega che le ricariche sono le uscite del foglio del conto e le spese sono le righe negative, poi riga del saldo iniziale, righe in ordine cronologico con la colonna Saldo, saldo finale calcolato, ancoraggio del saldo e ricariche ritrovate in banca), più un foglio per ogni carta di debito con i pagamenti POS del periodo (esercente, importo, fattura pagata, riscontro in banca) e il totale. Tutti gli importi sono in formato euro. Le viste Movimenti banca (tabella piatta) e Pagamenti fornitori e i riepiloghi per tipo, per fonte e per outlet restano a video e nel CSV, non nell'Excel. Sotto i pulsanti c'\u00e8 il riquadro \"File mandati fuori\": ogni volta che scarichi l'Excel, lo stesso file viene archiviato (in Banche \u2192 Archivio, modulo Banche, funzione \"Prima nota \u00b7 file per lo studio\") e compare qui con il giorno in cui l'hai generato, con \"Riapri il file\" per rileggerlo mesi dopo. \u00c8 il file esatto che hai scaricato, non una copia rifatta. Accanto, ogni file dice se \u00e8 stato mandato: \"non ancora mandato\" oppure \"mandato il \u2026 a \u2026\". Quel dato non se lo inventa il gestionale, perch\u00e9 le mail partono da Gmail e lui non le vede: con \"Segna come mandato\" scrivi tu la data e a chi (studio, commercialista, banca) e, se serve, una nota su cosa c'era nel pacco. Lo stesso file pu\u00f2 essere mandato pi\u00f9 volte e ogni invio resta scritto, con \"togli\" per cancellare una riga sbagliata (il file in archivio non si tocca). Se nello stesso mese rifai l'export, in elenco ci sono entrambe le versioni: quella mandata porta il suo badge, la nuova no, cos\u00ec non si confonde quello che lo studio ha davvero ricevuto con quello che hai rigenerato dopo.",
        "steps": [
          "Scegli anno, eventualmente il mese, il conto (o \"Tutti i conti\") e la data da usare per il periodo (contabile come sull'estratto conto, oppure operazione) con i filtri in alto.",
          "Prima di mandare il file allo studio apri il riquadro \"Pronto per lo studio?\" sotto i filtri: verde vuol dire che si può mandare, arancione che manca ancora qualcosa. Ogni voce (movimenti da chiarire, quadratura dei conti, cassa dei negozi, carte, incassi per negozio, stipendi, fatture pagate) dice se è a posto, da sistemare o solo da sapere, cosa fare e, con \"guarda\", porta alla scheda o al filtro giusto. Per le carte, una spesa è a posto se ha la fattura dello Scadenzario agganciata oppure lo scontrino, la ricevuta o la fattura in PDF allegati con la graffetta nella scheda Carte; la voce conta solo le spese che mancano e le nomina (esercente, importo e data), quelle a posto escono dal conto. Le voci \"da sapere\" (per esempio conti senza saldi della banca, estratto carta in attesa dell'addebito, RiBa provvisorie) non bloccano l'invio. Se il riquadro è arancione il pulsante \"Excel\" prima chiede conferma: \"Sistemo prima\" apre l'elenco, \"Forza e scarica il file\" scarica lo stesso (c'è anche nel riquadro). In quel caso in testa al foglio Guida compare l'elenco di cosa manca, così lo studio sa che arriverà un file aggiornato. Il file forzato ha \"INCOMPLETO\" nel nome e in \"File mandati fuori\" porta l'etichetta arancione \"incompleto\" (passandoci sopra si legge cosa mancava).",
          "Per sistemare senza uscire dalla Prima Nota: sui movimenti \"Da chiarire\" ci sono due pulsanti. \"Aggancia\" (sulle uscite) apre la Riconciliazione già su quel movimento, per collegarlo alla fattura che paga. \"Spiega\" apre un riquadro dove scrivere cos'è (per esempio \"effetti ritirati, li ripaghiamo a gennaio\"): la frase va nel file per lo studio, nella causale, e il movimento spiegato non blocca più il file. Nella scheda Incassi, sulle righe arancioni \"Da attribuire\", un menu fa scegliere il negozio: la scelta resta sul movimento con chi l'ha fatta e quando, e si può correggere o togliere. Pulsanti e menu li usa chi può modificare i movimenti della banca.",
          "Stipendi: una distinta può pagare persone di due negozi insieme (per esempio chi ha fatto qualche giorno di prova in un negozio ed è passata a un altro, mentre il cedolino la mette ancora nel primo). Il gestionale le aggancia da solo quando la combinazione è una sola; se ce ne sono due possibili non sceglie e la distinta resta da guardare.",
          "Controlla i totali nelle card (Entrate, Uscite, Saldo netto) e il contatore \"Da chiarire\": se è maggiore di zero, cliccalo per vedere solo quei movimenti e agganciali in Riconciliazione o in Scadenze fiscali prima di consegnare.",
          "Guarda il riquadro \"Quadratura con l'estratto conto\": ogni conto deve dire \"quadra\" (saldo iniziale della banca + movimenti = saldo finale della banca). Se c'è una differenza, clicca sul riquadro rosso (\"c'è una differenza: cosa fare\" o l'importo in rosso): si apre la spiegazione con il conto, l'importo, lo scarico da cui nasce e i passi da fare, a partire da \"Aggiorna conti e movimenti\" in Conti Bancari.",
          "Su un movimento con più fatture, passa il mouse sul numero nella colonna Fatt. per vedere il totale delle fatture e la differenza con l'addebito.",
          "Passa alla vista \"Pagamenti fornitori\" per vedere una riga per ogni fattura pagata nel periodo, contanti e carta compresi; il badge Fonte dice da dove risulta pagata.",
          "Passa alla vista \"Incassi per outlet\" per vedere POS, Amex e versamenti attribuiti a ogni punto vendita; se il contatore \"Da attribuire\" è maggiore di zero, cliccalo e censisci il codice terminale o la parola chiave mancante in Incassi giornalieri → Canali.",
          "Clicca \"CSV\" o \"Excel\" per scaricare il file da inviare alla commercialista."
        ]
      },
      {
        "heading": "Commissioni",
        "body": "Questa scheda dice quanto costa incassare con le carte, punto vendita per punto vendita e mese per mese. Il costo arriva in due forme diverse, e la scheda le distingue con un'etichetta. «Al lordo»: la banca accredita l'incasso per intero e il gestore (Amex, e Nexi per il punto vendita che ha quel contratto) addebita le commissioni a parte, di solito a inizio mese successivo, con un addebito SDD che si vede nei movimenti. «Al netto»: l'accredito arriva gi\u00e0 decurtato della commissione, che quindi non passa mai dal conto corrente e senza l'estratto conto del gestore non \u00e8 conoscibile. In alto quattro riquadri, con tutti gli importi in euro: il costo totale delle commissioni dell'anno scelto, che somma quelle trattenute alla fonte e quelle addebitate dopo (commissioni, canoni di acquiring e bolli); la quota trattenuta alla fonte, cioè quella che in banca non si vede; la quota addebitata dopo in banca, con il transato noto; quanti contratti sono censiti, divisi per regime. Sotto ci sono la zona di caricamento e il riquadro «Ultimo estratto caricato»: una riga per l'estratto Amex e una per l'estratto Nexi di ogni punto vendita attivo, con l'ultimo mese caricato e il suo importo. Il mese atteso è l'ultimo mese chiuso, in ora di Roma: se un documento è più vecchio compare l'etichetta «manca», così si vede subito quali estratti chiedere. La tabella ha una riga per punto vendita e una colonna per mese, con il totale, l'aliquota effettiva calcolata sul transato quando \u00e8 noto, e l'etichetta del regime. Un riquadro azzurro avvisa quando una riga non viene da un estratto conto ma \u00e8 stata ricavata dall'addebito in banca: caricando il documento il valore viene sostituito da quello vero. La zona di caricamento dice cosa caricare ogni mese: per Amex l'«Estratto Conto Commissioni», un unico PDF con tutti i punti vendita; per Nexi l'estratto conto mensile, un PDF per ogni punto vendita. I file si trascinano dentro la zona oppure si sceglie cliccandola. Accetta i PDF degli estratti Amex e Nexi, anche pi\u00f9 di uno alla volta, e accetta anche lo zip cos\u00ec com'\u00e8 arrivato via mail: l'archivio viene aperto dalla scheda stessa e i PDF dentro vengono presi uno per uno. Ogni documento viene riconosciuto dal suo contenuto, non dal nome del file: la scheda capisce se \u00e8 Amex o Nexi, di quale punto vendita e di quale mese, e lo archivia rinominato di conseguenza (per esempio nexi_VDC_2026-03.pdf oppure amex_2025-12.pdf), nella cartella dell'anno e del mese. Lo ritrovi in Archivio documenti. Se ricarichi lo stesso estratto il precedente resta, marcato come sostituito, e gli estratti degli altri punti vendita dello stesso mese non vengono toccati. Gli estratti che sono solo scansioni, senza testo dentro, non si possono leggere: la scheda lo dice e serve chiedere al gestore il documento originale.",
        "steps": [
          "Scegli l'anno in alto a destra.",
          "Guarda la colonna Accredito: i punti vendita «al netto» sono quelli il cui costo non compare in banca e si conosce solo da qui.",
          "Guarda il riquadro «Ultimo estratto caricato»: le righe con l'etichetta «manca» sono gli estratti da chiedere per l'ultimo mese chiuso.",
          "Carica i PDF ricevuti da Amex o da Nexi, o lo zip che li contiene, in Banche → Documenti banca (dal 03/12/2026 è l'unico posto: in questa scheda c'è il rimando). Documenti banca riconosce l'estratto dal contenuto e salva le commissioni del mese per ogni punto vendita.",
          "In Documenti banca leggi l'esito riga per riga: dice quale mese è stato aggiornato, quanti punti vendita e con quale nome il documento è stato archiviato. Se compare «Codici non censiti», quel codice non è ancora collegato a un punto vendita e va aggiunto prima di ricaricare il documento.",
          "Se vedi il riquadro azzurro sulle righe ricavate dalla banca, procurati l'estratto conto di quei mesi e caricalo: il dato diventa quello del documento."
        ]
      },
      {
        "heading": "Finanziamenti",
        "body": "In questa scheda tieni traccia dei finanziamenti attivi collegati ai conti bancari dell'azienda, sia quelli dei soci sia quelli bancari: importo, tasso, piano di rientro e documenti allegati (contratti, piani di ammortamento), che si scelgono col pulsante o si trascinano sul riquadro. Ogni finanziamento deve essere collegato a un conto bancario già esistente. Puoi disattivare un finanziamento chiuso senza perdere lo storico, e volendo mostrare di nuovo anche quelli disattivati.",
        "steps": [
          "Per registrare un nuovo finanziamento, apri il modulo di inserimento, scegli il conto collegato e compila importo e condizioni.",
          "Apri un finanziamento esistente per modificarlo, vedere il piano rate o caricare/scaricare i documenti allegati.",
          "Quando un finanziamento è stato completamente rimborsato, disattivalo invece di eliminarlo: i dati restano consultabili."
        ]
      }
    ],
    "faq": [
      {
        "q": "Un bonifico a un professionista resta \"da riconciliare\" perché l'importo non coincide con la fattura: cosa faccio?",
        "a": "Controlla prima se è una fattura con ritenuta d'acconto: il bonifico è il totale fattura meno la ritenuta (che si versa con l'F24), per esempio 6.822,15 € pagati contro una parcella da 8.098,75 €. Dal 03/09/2026 lo scadenzario registra queste fatture già al netto (dovuto al fornitore), quindi il motore di riconciliazione trova da solo il movimento con l'importo del bonifico. Se il movimento riguarda una fattura registrata prima di quella data e chiusa a mano al lordo, abbinalo dalla scheda Riconciliazione scegliendo la fattura a mano: la fattura resta pagata e il movimento viene agganciato."
      },
      {
        "q": "Nella scheda Movimenti mancano dei movimenti in entrata: perché io ne vedo meno di un collega?",
        "a": "Quasi sempre è il filtro Anno. La scheda Movimenti mostra solo i movimenti dell'anno selezionato nel selettore Anno in alto, che è memorizzato nel tuo browser: se sul tuo computer è rimasto impostato su un anno passato, vedi solo quell'anno e le entrate dell'anno in corso spariscono dall'elenco (mentre un collega con l'anno corretto le vede). I dati non sono persi e le banche continuano a sincronizzarsi normalmente. Soluzione: porta il selettore Anno in alto sull'anno corrente, oppure clicca \"Mostra tutti gli anni\" nel banner azzurro sopra l'elenco (o \"Pulisci filtri\")."
      },
      {
        "q": "Perché non trovo più il pulsante per caricare l'estratto conto in CSV?",
        "a": "Non serve più: dal collegamento con l'Open Banking, saldi e movimenti arrivano automaticamente dalle banche collegate. Il caricamento manuale è stato disattivato nella scheda Conti Bancari."
      },
      {
        "q": "Come collego una banca nuova?",
        "a": "Vai nella scheda \"Conti Bancari\" e clicca \"Collega prima banca\" (o \"Collega altra banca\" se ne hai già una): ti verrà chiesto di dare il consenso sul sito della tua banca, poi di importare i conti."
      },
      {
        "q": "Cosa significa \"Da riconciliare\" su un movimento?",
        "a": "Vuol dire che quel movimento in uscita non è ancora stato abbinato a nessuna fattura fornitore. Puoi abbinarlo dalla scheda Riconciliazione."
      },
      {
        "q": "Ho confermato un abbinamento sbagliato, come lo tolgo?",
        "a": "Nella scheda Riconciliazione passa alla vista \"Riconciliati\" e clicca \"Annulla abbinamento\" sul movimento interessato: la fattura torna aperta e il movimento torna disponibile per un nuovo abbinamento. Quell'abbinamento non torna da solo: il gestionale si ricorda che quella coppia movimento-fattura è stata esclusa a mano, e nessun giro automatico la rifà. Se cambi idea, rifallo dall'abbinamento manuale sul movimento: ti chiede conferma («era stato escluso a mano: vuoi rifarlo adesso?») e la tua scelta vale. La conferma in blocco dei suggeriti invece le salta e te lo scrive nel riepilogo, perché riammettere una coppia è una decisione su quella coppia, non su venti insieme."
      },
      {
        "q": "Cosa vuol dire l'etichetta \"chiusa a mano\" su un abbinamento suggerito?",
        "a": "Significa che quella fattura era già stata segnata come pagata manualmente, ma senza collegarle il movimento bancario. Il sistema ora controlla ogni movimento anche contro queste fatture: quando trova il bonifico che l'ha pagata (stesso importo e stesso fornitore nella causale) propone l'aggancio. Confermandolo la fattura resta pagata e il movimento smette di risultare \"da riconciliare\", senza registrare due volte il pagamento. Questi casi non si chiudono mai da soli: li confermi tu, uno per uno."
      },
      {
        "q": "Sulla scheda Riconciliazione c'è un numero accanto al nome: cosa conta?",
        "a": "Conta le proposte del sistema che puoi davvero confermare adesso, cioè quelle che trovi nel riquadro \"Abbinamenti suggeriti\" appena apri la scheda: movimento ancora da riconciliare, fattura ancora aperta (oppure chiusa a mano ma senza movimento collegato), importo che coincide entro il 5% e affidabilità almeno del 70%. Quando non ce n'è nessuna, al suo posto compare il numero delle uscite ancora da abbinare a mano, escluse commissioni e movimenti che non sono pagamenti a fornitori. Una proposta che il sistema aveva fatto giorni prima invecchia da sola: se nel frattempo la fattura è stata pagata o il movimento è stato abbinato altrove, non viene più contata né mostrata. Prima del 19/10/2026 il numero contava anche quelle vecchie, e poteva annunciare proposte che poi non trovavi: se ti ricordi di aver visto un numero e una lista vuota, era questo."
      },
      {
        "q": "Una fattura è stata pagata con due bonifici e uno dei due resta \"da riconciliare\": come lo collego?",
        "a": "Si fa dall'abbinamento manuale, come per le altre. Seleziona il movimento a sinistra, poi nel riquadro \"Abbinamento manuale\" scrivi il nome del fornitore o il numero della fattura: cercando per testo compaiono anche le fatture già pagate, comprese quelle che hanno già un movimento collegato. Scegli la fattura e premi \"Riconcilia manualmente\". Il sistema collega il movimento e te lo dice: «Fattura già pagata: ho collegato il movimento senza toccare gli importi». Gli importi restano come sono, perché quel pagamento è già contato: la fattura resta pagata, con il suo residuo a zero, e nella scheda del fornitore si vedono tutti i bonifici che l'hanno saldata. Nel campo della fattura resta il movimento che l'ha chiusa, gli altri vivono nello storico degli abbinamenti. Se annulli un collegamento di questo tipo dalla vista \"Riconciliati\", il movimento torna da riconciliare e la fattura resta pagata: un aggancio non è un pagamento, quindi annullarlo non riapre niente. Prima del 19/10/2026 questo non si poteva fare: la fattura si poteva scegliere ma non confermare, e rispondeva \"Fattura non trovata\"."
      },
      {
        "q": "Ho un costo che torna ogni mese uguale (Trenitalia, Telepass, NEXI, vigilanza…): come vengono abbinati?",
        "a": "Questi costi ricorrenti a importo fisso vengono abbinati in automatico fattura-per-movimento in ordine di data: la fattura di gennaio con il pagamento di gennaio, febbraio con febbraio e così via. Una stessa fattura non viene mai proposta per più movimenti. Se in un mese c'è un pagamento ma la fattura non è ancora in gestionale, quel movimento resta \"da riconciliare\" finché la fattura non arriva. Se invece fattura e movimento sono l'uno per l'altro (unico importo, unico movimento, stesso fornitore), l'abbinamento si chiude da solo."
      },
      {
        "q": "Un bonifico ha pagato più fatture insieme: come lo abbino?",
        "a": "Nella scheda Riconciliazione, sotto le altre proposte, c'è la sezione \"Pagamenti raggruppati — un bonifico, più fatture\". Il sistema cerca la combinazione di fatture dello stesso fornitore la cui somma coincide con l'importo del movimento e te la propone già pronta; propone il gruppo più piccolo che quadra e riconosce anche gli addebiti che saldano molte fatture insieme (es. un unico addebito SDD di utenza che chiude cinque bollette). Con \"Conferma gruppo\" agganci tutte le fatture del gruppo a quell'unico movimento in una volta sola. È un'operazione tutto-o-niente: se la somma delle fatture non corrisponde esattamente all'importo del bonifico, non abbina nulla e te lo segnala. Molti di questi addebiti, quando la banca elenca in causale i numeri delle fatture, ora si chiudono già da soli senza doverli confermare a mano."
      },
      {
        "q": "Come faccio a sapere ogni giorno cosa è stato riconciliato e cosa resta da abbinare?",
        "a": "In cima alla scheda Riconciliazione c'è il \"Riepilogo del giorno\": la tessera \"Riconciliati oggi\" mostra i pagamenti abbinati nella data scelta (con totale), la tessera \"Da riconciliare\" mostra i movimenti in uscita ancora senza fattura. Clicca su una tessera per aprire il dettaglio, cambia la data con le frecce o il calendario e usa il menu del periodo per filtrare le uscite non abbinate."
      },
      {
        "q": "Ho creato una distinta di pagamento ma il saldo del conto non è cambiato: perché?",
        "a": "È corretto: il saldo reale rispecchia sempre e solo i soldi effettivamente in banca (sincronizzati via Open Banking), e finché il pagamento non è davvero uscito il saldo non si muove. La distinta è un impegno, non un pagamento eseguito. Per vedere l'effetto della distinta guarda il saldo previsionale (\"prev.\") mostrato accanto al saldo reale nella card del conto, nei \"Saldi per banca\" e sotto la \"Posizione di cassa\": è il saldo reale meno le distinte (fornitori + F24) ancora da pagare su quel conto. Quando il pagamento avviene ed è riconciliato, quell'importo esce dal previsionale ed è già dentro il saldo reale."
      },
      {
        "q": "Che differenza c'è tra saldo reale e saldo previsionale?",
        "a": "Il saldo reale è la liquidità effettivamente presente sul conto in questo momento (dato che arriva dalla banca). Il saldo previsionale è il saldo reale meno le distinte di pagamento ancora da saldare (fatture fornitori e scadenze fiscali/F24 messe in distinta ma non ancora pagate) assegnate a quel conto: ti dice quanto ti resterebbe una volta pagato tutto ciò che hai già disposto. Degli importi già pagati non resta traccia negli impegni: quelli sono usciti davvero e stanno già dentro il saldo reale, quindi non vengono sottratti due volte (anche quando la fattura è stata saldata solo in parte). Il previsionale non modifica mai il saldo reale e non ti impedisce di usare la disponibilità del conto: nello Scadenzario, se decidi di pagare qualcosa con soldi già impegnati in una distinta precedente, il gestionale te lo segnala in arancione e te lo fa confermare, poi procede."
      },
      {
        "q": "Dove prendo il file da mandare alla commercialista?",
        "a": "Nella scheda \"Prima Nota\": scegli periodo e conto, poi scarica in CSV o Excel. Ogni riga riporta il tipo di movimento, la controparte e tutte le fatture o l'F24 che salda; prima di consegnare porta a zero il contatore \"Da chiarire\"."
      },
      {
        "q": "Il commercialista vuole l'elenco delle fatture pagate nel mese, non i movimenti: dove lo prendo?",
        "a": "In Banche → Prima Nota, vista \"Pagamenti fornitori\": una riga per ogni fattura pagata nel periodo, con conto e data del movimento, imponibile, IVA, importo pagato, metodo, categoria e conto CE. Comprende contanti, carta e note di credito compensate. Nell'Excel non c'è: per lo studio il file ha i fogli per conto e per carta, gli incassi per outlet e i dipendenti; questa vista si scarica in CSV."
      },
      {
        "q": "Le commissioni sui bonifici compaiono fra i movimenti \"Da chiarire\"?",
        "a": "No. L'addebito della sola commissione di un bonifico (\"Commissioni su bonifico\" delle BCC, \"COMM. BEU INTER.\" di Intesa) è riconosciuto dalla causale come \"Spese e commissioni bancarie\" appena arriva dalla banca, senza che nessuno debba fare niente. Resta \"Da chiarire\" solo il bonifico vero che non ha ancora una fattura agganciata."
      },
      {
        "q": "Dove finiscono i versamenti ai fondi pensione dei dipendenti e i pegni a garanzia delle fideiussioni?",
        "a": "I bonifici ai fondi di previdenza complementare (per esempio Azimut o Mediolanum Vita) hanno il loro tipo di movimento, \"Previdenza complementare\": è costo del personale, ma resta distinto dagli stipendi netti. Un'uscita con causale \"pegno denaro\" o \"costituzione pegno\" è riconosciuta come \"Giroconto / prelievo\": sono soldi vincolati a garanzia di una fideiussione, non una spesa. Un bonifico in entrata che cita il pagamento di una fattura è un \"Incasso cliente (bonifico)\". Nessuno dei tre resta più fra i \"Da chiarire\"."
      },
      {
        "q": "Come faccio a sapere che l'estratto conto della Prima Nota è completo prima di mandarlo allo studio?",
        "a": "Dal riquadro \"Quadratura con l'estratto conto\" in Banche → Prima Nota (vista Movimenti banca): per ogni conto il saldo al giorno prima del periodo più i movimenti del periodo deve dare il saldo all'ultimo giorno secondo la banca. I saldi arrivano dallo scarico A-Cube, non dai nostri movimenti (rettificati con i movimenti arrivati dopo lo scarico, che vedi indicati), quindi se dice \"quadra\" non manca niente e non c'è niente di doppio. Il gestionale riconosce da solo anche i movimenti che la banca ha già contato nel saldo ma registra qualche giorno dopo (tipico dei pagamenti con carta: operazione del 29, registrazione il 3 del mese dopo): li indica accanto al saldo come rettifica (\"mov. che la banca aveva già contato nel saldo e ha registrato dopo\") e il conto quadra. Se invece resta una differenza, è vera: cliccando sul riquadro rosso si apre la spiegazione con l'importo, lo scarico da cui nasce e cosa fare in ordine (aggiornare i movimenti in Conti Bancari, confrontare con l'estratto della banca da quel giorno, aprire un ticket se il movimento non si trova). Il file si può esportare comunque: nel foglio del conto la riga \"Differenza\" porta scritto \"NON QUADRA\". Nell'Excel la quadratura sta nelle righe di apertura e chiusura di ogni foglio per conto. Il contante ha il suo blocco: versamenti e prelievi dal lato banca e, da settembre 2026, incassi, spese, versamenti e fondo cassa dalle chiusure."
      },
      {
        "q": "Come verifico, mesi dopo, quale file ha ricevuto lo studio?",
        "a": "Dal riquadro \"File mandati fuori\" in Banche → Prima Nota, scegliendo il periodo: ci sono tutti gli Excel generati per quel mese, con il giorno in cui sono stati prodotti, e \"Riapri il file\" apre esattamente quello scaricato allora (si archivia da sé a ogni export). Accanto, chi lo ha mandato ha scritto quando e a chi: se un file porta \"mandato il 13/11/2026 a studio\", quello è il file che lo studio ha in mano; se dice \"non ancora mandato\", è una versione che è rimasta qui. Se un mese è stato esportato due volte, le versioni sono entrambe in elenco e solo quella spedita ha il badge. Gli altri documenti del pacco (estratti conto, estratti carta, rendiconti Nexi e Amex, file dello studio paghe) stanno ciascuno nel suo posto in Banche → Archivio e in Dipendenti, con lo stesso periodo.",
      },
      {
        "q": "Lo studio confronta l'Excel con l'estratto conto della banca e trova un movimento in un mese diverso: perché?",
        "a": "La banca stampa l'estratto conto per data contabile, che per competenze e commissioni di fine mese può cadere nel mese successivo rispetto alla data dell'operazione. In Banche → Prima Nota imposta \"Periodo per\" su \"Data contabile (banca)\": il periodo, i saldi e il foglio per conto seguono le stesse date dell'estratto conto. La colonna Data operazione resta nel file per chi la vuole."
      },
      {
        "q": "Lo studio chiede a quale negozio appartengono le commissioni POS: dove lo vede?",
        "a": "Nella Prima Nota, foglio di ogni conto: per gli addebiti delle commissioni Amex e Nexi la colonna Contropartita è il negozio, con il circuito (per esempio \"VDC · Valdichiana, commissioni Nexi\"). Il gestionale lo legge da solo dal codice scritto nella causale della banca (codice esercente Amex, Payment Contract Nexi), confrontato con i contratti in Banche → Commissioni. Se compare ancora il testo della banca, il contratto di quel codice manca nella scheda Commissioni. Le commissioni Nexi dei negozi al netto non passano dal conto e quindi non sono in Prima Nota: i totali per negozio sono nella scheda Commissioni."
      },
      {
        "q": "Lo studio chiede a quale negozio va ogni spesa: dove lo trova?",
        "a": "Nella Prima Nota c'è la colonna \"Negozio\", a video, nel CSV, nel foglio di ogni conto e nei fogli delle carte dell'Excel (per le carte è il negozio della fattura pagata con quella riga). Per incassi, versamenti e commissioni Amex e Nexi è il negozio dell'incasso. Per i pagamenti ai fornitori è il riparto della pagina Fornitori (centro di costo o regola di riparto; se una fattura è classificata a mano vince quella. La Prima Nota non usa il negozio letto dal documento della fattura: quello serve solo al riquadro \"Costi per outlet\" di Confronto Outlet, perché il file della Prima Nota e il file delle fatture d'acquisto hanno vite separate. Quando il movimento salda fatture di più negozi la cella dice \"Diviso:\" con i codici e le percentuali pesate sugli importi, e le righe \"di cui fattura\" dell'Excel danno il negozio di ogni fattura. La cella resta vuota quando il gestionale non lo sa (F24, stipendi, giroconti, spese della banca, fornitori senza riparto): non indovina mai."
      },
      {
        "q": "Il commercialista vuole gli incassi divisi per negozio: da dove li prendo?",
        "a": "In Banche → Prima Nota, vista \"Incassi per outlet\": ogni accredito POS o Amex e ogni versamento di contante è attribuito al punto vendita dal codice terminale o dalla parola chiave del canale (o dalla chiusura di cassa già abbinata), con una tabella per outlet in alto. Nell'Excel è il foglio \"Incassi per outlet\". Se una riga resta \"Da attribuire\", il codice terminale o la parola chiave mancano nei canali dell'outlet: si aggiungono in Incassi giornalieri → Canali e la riga si sistema da sola."
      },
      {
        "q": "Lo studio mi chiede per ogni dipendente il netto pagato nel mese e con quale bonifico: dove lo trovo?",
        "a": "In Banche → Prima Nota, vista \"Dipendenti\": una riga per busta paga con nome e cognome, outlet, mese di competenza, netto, data del pagamento, conto e ID flusso CBI della disposizione per emolumenti che l'ha pagata. L'abbinamento è automatico: l'importo dei bonifici scritto nella causale della banca deve coincidere al centesimo con la somma dei netti di un gruppo di buste dello stesso outlet (mese prima o stesso mese). Nell'Excel è il foglio \"Dipendenti ed emolumenti\". Servono i netti caricati in Dipendenti → Costi & cedolini: se una disposizione resta \"senza buste\", o le buste di quel mese non sono ancora importate o l'importo non torna. Un netto restituito e subito rinviato (un'unica entrata sullo stesso conto con lo stesso importo dei bonifici di una disposizione con un solo pagamento, fino a 10 giorni prima o 2 dopo) non è da chiarire: l'entrata compare come \"Stipendi\" e la disposizione di rinvio sta nel riquadro \"Netti restituiti e rinviati\", anche nell'Excel."
      },
      {
        "q": "Come porto in Prima Nota le spese fatte con le carte aziendali?",
        "a": "In Banche → Prima Nota, vista \"Carte\", clicca \"Importa estratto carta\" (o trascina lì il file) e scegli il PDF dell'estratto (CartaBCC/Numia, Carta Montepaschi) o l'Excel/PDF del portale della prepagata Tasca: il sistema legge carta, mese e operazioni dal documento, mostra l'anteprima e salva le righe, archiviando il file. Ogni spesa viene agganciata alla fattura pagata con carta con lo stesso importo e di data vicina (dieci giorni, che diventano 45 col nome del fornitore in descrizione e quattro mesi col numero della fattura), e per le carte di credito viene cercato in banca l'addebito dell'estratto (per la BCC un movimento solo per le due carte, più le commissioni). Nell'Excel ogni carta ha il suo foglio, come i conti. Gli estratti archiviati prima di questa funzione hanno il pulsante \"Leggi le righe dal file archiviato\"."
      },
      {
        "q": "In Prima Nota un addebito RiBa mostra una fattura sola, ma ne pagava trenta: perché?",
        "a": "Non più: ogni movimento porta tutte le fatture agganciate. La controparte diventa \"N fornitori (M fatture)\" se i fornitori sono più di uno, la causale elenca tutti i numeri e la colonna Fatt. conta le fatture. Se ne vedi meno di quelle attese, vuol dire che le altre non sono ancora agganciate a quel movimento: si fa in Riconciliazione."
      },
      {
        "q": "Dove trovo la categorizzazione automatica delle spese con l'intelligenza artificiale?",
        "a": "È in una pagina separata del menu, \"Categorie movimenti (AI)\" (sezione Finanza, subito sotto Banche): non è dentro Banche, ma lavora sugli stessi movimenti."
      }
    ]
  },
  {
    "path": "/ai-categorie",
    "icon": "Sparkles",
    "title": "Categorie movimenti (AI)",
    "description": "Questa pagina propone una categoria di spesa per ogni uscita bancaria, così non devi assegnarle tutte a mano. La proposta arriva prima dalla fattura collegata al pagamento, poi dalle regole imparate dalle tue conferme, infine dalle parole chiave delle categorie. Tu resti sempre al comando: puoi confermare, correggere o assegnare a mano ogni proposta, e solo una categoria confermata entra nei report.",
    "sections": [
      {
        "heading": "Cosa vedi in alto: i numeri della categorizzazione",
        "body": "In cima alla pagina trovi cinque numeri: quante uscite ci sono in totale, quante hanno già una categoria confermata, quante hanno una proposta ancora da verificare, quante non hanno nessuna proposta e quante anomalie sono state rilevate. Si contano solo le uscite: gli incassi non hanno una categoria di costo e non compaiono qui. Sono gli stessi movimenti bancari che vedi nella pagina Banche: qui non devi caricare nulla, lavori direttamente su quelli già presenti.",
        "steps": [
          "Guarda il numero \"Da verificare\": indica quante proposte aspettano una tua conferma.",
          "Guarda \"Non categorizzati\": sono le uscite senza nessuna proposta, da assegnare a mano. Fra queste ci sono di proposito i saldi della carta di credito, le ricariche delle prepagate e i giroconti: il testo dell'addebito non dice che cosa è stato comprato, quindi il sistema non propone niente e la categoria la scegli tu. Le singole spese della carta, anche quando importi l'estratto in Prima Nota (vista Carte), non hanno una categoria e non entrano nei report per categoria: lì il costo della carta passa solo dal saldo, quindi assegnagli una categoria, altrimenti resta fuori."
        ]
      },
      {
        "heading": "Ricalcolare le proposte",
        "body": "Il pulsante \"Ricalcola le proposte\" rilegge tutte le uscite che non hanno ancora una categoria confermata e rifà la proposta per ciascuna, in quest'ordine: 1) la fattura collegata al pagamento (la categoria della fattura o, se manca, quella predefinita del fornitore): è la fonte più sicura e vale il 95%, l'80% se il pagamento salda più fatture di categorie diverse; 2) le regole imparate dalle tue conferme: una regola confermata una volta vale l'80%, ogni conferma in più aggiunge 5 punti; 3) le parole chiave delle categorie, cercate a parola intera e senza il testo fisso della banca (\"commissioni 0,00\", \"data contabile\" e simili), con il 65-70%. Le parole troppo generiche (pos, carta, carte, canone, f24) non bastano da sole. Una proposta vecchia che con queste regole non regge più viene tolta. Le categorie già confermate non vengono mai toccate. Al termine compare un messaggio con quante uscite sono state rilette, quante hanno una proposta (e quante dalla fattura), quante proposte vecchie sono state tolte e quante sono rimaste senza.",
        "steps": [
          "Clicca \"Ricalcola le proposte\" e attendi il messaggio di fine.",
          "Passa alla scheda \"Da verificare\" per controllare le proposte."
        ]
      },
      {
        "heading": "Verificare e correggere i suggerimenti",
        "body": "I movimenti sono organizzati in quattro schede: \"Da verificare\" (l'IA ha proposto una categoria ma tu non l'hai ancora confermata), \"Non categorizzati\" (nessun suggerimento disponibile), \"Confermati\" (categoria approvata da un'operatrice) e \"Tutti\". Per ogni suggerimento vedi una percentuale di confidenza (verde se alta, arancione se media, rossa se bassa) e da dove arriva la proposta (da fattura, regola appresa, parola chiave, pattern o assegnazione manuale). Una proposta da parola chiave va sempre controllata: resta sotto l'85% e non entra mai nella conferma in blocco. Passando il mouse (o toccando, da telefono) sulla descrizione di un movimento compare un riquadro di spiegazione: mostra la descrizione completa, la controparte, lo stato (confermato, suggerito da verificare o non categorizzato), la categoria, il significato della confidenza e del metodo, e soprattutto l'impatto — cioè in quali report entra quel movimento e perché. Il punto chiave è che solo una categoria confermata viene conteggiata nei report (Conto Economico vista cassa, Margini per Categoria, Costi Ricorrenti): finché un suggerimento dell'IA resta \"da verificare\" non muove nessun numero. Puoi accettare il suggerimento con \"Conferma\", oppure cliccare \"Correggi\" (o \"Assegna\" se manca) per scegliere tu la categoria giusta da un menu a tendina. Ogni conferma insegna al sistema una regola per le proposte successive; se quella regola non riesce a salvarsi la categoria resta confermata lo stesso e compare un avviso giallo.",
        "steps": [
          "Apri la scheda \"Da verificare\" per vedere i movimenti con un suggerimento IA in attesa.",
          "Per ogni riga, clicca \"Conferma\" se la categoria proposta è corretta.",
          "Se la categoria proposta è sbagliata, clicca \"Correggi\", scegli la categoria giusta dal menu e salva.",
          "Per i movimenti nella scheda \"Non categorizzati\", clicca \"Assegna\" e scegli tu la categoria.",
          "Anche un movimento già confermato può essere cambiato: clicca \"Modifica\" sulla sua riga."
        ]
      },
      {
        "heading": "Confermare più movimenti insieme",
        "body": "Quando ci sono molti suggerimenti con confidenza alta, non serve confermarli uno per uno: il pulsante \"Conferma tutti ≥85%\" accetta in blocco tutti i movimenti con almeno l'85% di confidenza, cioè quelli che arrivano da una fattura collegata o da una regola confermata almeno due volte (una parola chiave da sola non ci arriva mai), dopo una richiesta di conferma con il numero di movimenti coinvolti. La conferma in blocco fa esattamente quello che faresti riga per riga, quindi anche da qui l'IA impara: ogni categoria confermata rafforza le regole che rendono più precisi i suggerimenti successivi. Se qualche movimento non riesce, gli altri restano confermati lo stesso e compare un avviso con quanti sono rimasti indietro.",
        "steps": [
          "Clicca \"Conferma tutti ≥85%\" quando compare (è visibile solo se ci sono suggerimenti in attesa).",
          "Conferma nel messaggio che appare: i movimenti selezionati passano automaticamente tra i \"Confermati\".",
          "Se compare l'avviso delle conferme non riuscite, torna sulla scheda \"Da verificare\": i movimenti rimasti sono ancora lì e puoi riprovare.",
          "Controlla comunque a mano i pochi movimenti rimasti con confidenza più bassa."
        ]
      },
      {
        "heading": "Anomalie da controllare",
        "body": "Il pulsante \"Rileva anomalie\" fa analizzare i movimenti alla ricerca di situazioni da controllare: possibili duplicati, importi fuori dal normale o scadenze fornitore non pagate. I risultati compaiono nel pannello \"Anomalie\", con una breve descrizione e, quando disponibile, un suggerimento su come risolvere. Segnalare un'anomalia non modifica né cancella nessun dato: serve solo a segnalarti qualcosa da verificare di persona.",
        "steps": [
          "Clicca \"Rileva anomalie\" per aggiornare l'elenco.",
          "Clicca \"Anomalie (N)\" per aprire o chiudere il pannello con il dettaglio.",
          "Dopo aver controllato e sistemato una segnalazione, clicca \"Risolvi\" sulla riga per toglierla dall'elenco."
        ]
      }
    ],
    "faq": [
      {
        "q": "Cos'è la percentuale di \"confidenza\" accanto a un suggerimento?",
        "a": "Indica quanto è sicura la proposta, e dipende da dove arriva: 95% da una fattura collegata (80% se le fatture pagate hanno categorie diverse), 80% da una regola confermata una volta e 5 punti in più per ogni conferma, 65-70% da una parola chiave. Dall'85% in su (verde) si può confermare in blocco; sotto conviene controllare bene prima di confermare."
      },
      {
        "q": "L'IA ha sbagliato categoria, come la correggo?",
        "a": "Clicca \"Correggi\" (o \"Modifica\" se il movimento era già confermato), scegli la categoria giusta dal menu a tendina e salva. La correzione resta memorizzata sul movimento."
      },
      {
        "q": "Devo controllare ogni singolo movimento uno per uno?",
        "a": "No. Puoi usare \"Conferma tutti ≥85%\" per accettare in blocco i suggerimenti con confidenza alta, e dedicare tempo solo ai pochi movimenti con confidenza bassa o senza suggerimento. Vale come confermarli a mano uno per uno, comprese le regole che l'IA impara dalle tue conferme."
      },
      {
        "q": "Da dove arrivano i movimenti che vedo in questa pagina?",
        "a": "Sono gli stessi movimenti bancari che vedi nella pagina Banche: qui non c'è nessun caricamento da fare, lavori direttamente sui dati già presenti nel gestionale."
      },
      {
        "q": "Confermare un suggerimento cambia i numeri delle altre pagine?",
        "a": "Sì, ma solo quando confermi: la categoria confermata fa entrare quel movimento nei report per categoria (Conto Economico nella vista cassa, Margini per Categoria, Costi Ricorrenti). Un suggerimento ancora \"da verificare\" non è conteggiato da nessuna parte. Per vedere l'impatto di ogni movimento passa il mouse sulla sua descrizione: il riquadro spiega stato, categoria, confidenza, metodo e in quali report entra."
      },
      {
        "q": "Cosa devo fare quando vedo un'anomalia segnalata?",
        "a": "Leggi la descrizione e il suggerimento su come risolverla, verifica il movimento (ad esempio se è davvero un duplicato), sistema il dato se necessario e poi clicca \"Risolvi\" per toglierla dall'elenco."
      },
      {
        "q": "I contatori in alto (confermati, da verificare, non categorizzati) considerano tutti i movimenti?",
        "a": "Considerano tutte le uscite dell'azienda, non solo le più recenti. Gli incassi non sono contati: non hanno una categoria di costo, e prima gonfiavano il numero dei \"Non categorizzati\"."
      },
      {
        "q": "Perché il saldo della carta di credito o una ricarica non ricevono una proposta?",
        "a": "Perché dal testo dell'addebito non si capisce che cosa è stato comprato: è la somma di tante spese diverse. Le singole spese della carta, anche quando importi l'estratto in Prima Nota (vista Carte), non hanno una categoria e non entrano nel Conto Economico vista cassa né in Margini per Categoria: lì il costo della carta passa solo dal saldo. Assegnagli tu una categoria con \"Assegna\", altrimenti resta fuori."
      }
    ]
  },
  {
    "path": "/dipendenti",
    "icon": "Users",
    "title": "Dipendenti",
    "description": "La pagina Dipendenti raccoglie l'anagrafica dei dipendenti, i cedolini mensili (netto e costo lordo), il confronto con il budget del personale e i ratei di ferie e permessi letti dalle paghe, tutto suddiviso per punto vendita. È il punto dove tenere aggiornati organico, stipendi, allocazioni e residui di ferie.",
    "sections": [
      {
        "heading": "Come è organizzata la pagina",
        "body": "La pagina è divisa in due aree, con due pulsanti grandi in alto. «Persone e lavoro» ha le schede Organico, Turni, Presenze e Ferie e permessi (che dentro si divide in Richieste, Piano ferie, Approvazioni e Saldi dalle paghe). «Costi del personale» ha le schede Panoramica, Per outlet, Costi & cedolini e Costo lordo. Sotto i due pulsanti compaiono solo le schede dell'area aperta, ognuna con la sua icona. La scelta dell'anno e del mese (in alto a destra) e il riquadro «Carica i file dello studio paghe» ci sono solo in «Costi del personale»: in «Persone e lavoro» non servono, turni, presenze e ferie hanno i loro periodi dentro la scheda. Se però hai caricato dei file paghe e passi a «Persone e lavoro», in alto resta una riga che dice a che punto sono (in corso, da confermare, finito) con il pulsante «Torna al caricamento»: l'esito non si perde cambiando area. Sul telefono la scheda aperta si porta da sola in vista nella fila delle schede. Nei costi quasi tutti i numeri (netti, organico attivo) si riferiscono al mese selezionato, che parte dal mese in corso. Se i cedolini di quel mese non sono ancora caricati lo dice ogni scheda dei costi: in Panoramica una riga sopra i riquadri e, se il mese non ha nessun dato, al posto dei grafici un riquadro che dice qual è l'ultimo mese caricato con il pulsante «Vai a …» per aprirlo; in Per outlet la stessa riga, e al posto del conto delle persone la scritta che i cedolini del mese non sono ancora caricati; in Costi & cedolini e in Costo lordo un riquadro «I cedolini (o il costo lordo) di quel mese non sono ancora caricati. L'ultimo periodo caricato è …» con il pulsante «Vai a …», che porta al mese giusto. L'invito a importare i file compare solo se non c'è ancora niente in nessun mese: così non si ricaricano file già presenti creando doppioni. L'avviso giallo che prima stava in testa a tutta la pagina non c'è più. Riaprendo la pagina si rientra nell'ultima scheda usata, quindi nell'ultima area; i collegamenti diretti a una scheda aprono da soli l'area giusta. Il pulsante «+ Dipendente» in alto è l'unico modo per aggiungere una persona: porta alla scheda Organico e apre subito il modulo della persona nuova."
      },
      {
        "heading": "Carica i file dello studio paghe (nell'area «Costi del personale»)",
        "body": "Nell'area «Costi del personale», sotto le schede, c'è un riquadro unico dove trascinare tutti i file che lo studio paghe manda ogni mese, anche insieme. Di solito è chiuso in una riga sottile, per non occupare spazio: si apre con «Apri», oppure trascinandoci sopra i file, e resta aperto finché i file sono in lavorazione e c'è l'esito da leggere. Il gestionale legge ogni file e riconosce cosa è e di che mese: Elenco netti (e di quale cedolino: mensilità normale, cedolino aggiuntivo, mensilità aggiuntive, che a giugno sono la quattordicesima e a dicembre la tredicesima), Netti negativi, Prospetto riepilogativo elaborazione paghe, modello F24 del personale (il PDF «… in scadenza il 16-…»), Statistica costo orario, Situazione ratei ferie e permessi. Per ogni file compare una riga con quello che ha capito, poi il gestionale salva da solo, un file alla volta: l'Elenco netti diventa le buste paga del mese in «Costi & cedolini» (e le buste si agganciano subito agli stipendi pagati in banca), il Prospetto diventa il costo lordo per outlet in «Costo lordo» con la stima dell'F24 del personale, il modello F24 diventa la scadenza in «Scadenze fiscali» con la cifra esatta, la data di addebito e il conto scritto in fondo al modello, già segnata come disposta (la banca la addebita da sola, non va pagata a mano), la Statistica costo orario diventa il dettaglio per dipendente in «Costo lordo» (l'azienda si riconosce dal nome scritto nel file), la Situazione ratei ferie e permessi diventa il saldo di ferie e permessi di ogni persona in «Saldi dalle paghe». Accanto a ogni file compare cosa è stato salvato. La pagina non cambia mai scheda da sola: i file si salvano mentre resti dove sei. Ti chiede di confermare solo in due casi: se per quel mese c'erano già buste, costo lordo, dettaglio per dipendente o ratei (il file li sostituirebbe con numeri diversi) o se il totale letto non torna con quello scritto nel file. Per i ratei la conferma serve anche quando qualche persona del tabulato non si riconosce da sola: va scelta a mano prima di salvare. Per la Statistica e per i ratei serve anche quando il file non è di questa azienda (il nome scritto nel file non coincide): un file di un'altra azienda non si salva mai da solo. In quei casi accanto al file compare «Vai alla conferma», che apre la scheda con l'anteprima, il riquadro «Cosa cambia» e il pulsante di conferma; l'anteprima resta lì ad aspettarti anche se intanto apri un'altra scheda o l'altra area. Per il modello F24 la conferma serve solo se per la stessa scadenza c'era già un importo diverso o se un modulo non quadra: il pulsante «Sì, salva il modello» compare accanto al file. Alla fine il riquadro dice in verde «Finito, tutti i dati sono aggiornati», oppure cosa resta da fare; se nel frattempo sei passato a «Persone e lavoro» lo stesso messaggio compare lì, in una riga in alto («Ho visto» la toglie). La pagina si porta sul mese dei file e, appena un file è salvato, numeri in alto, «Costo lordo», «Costi & cedolini» e «Pagamenti in banca» si rileggono da soli: vedi subito quello che è arrivato, senza ricaricare la pagina. I Netti negativi vengono archiviati e non importati, per la stessa scelta descritta in «Costi & cedolini». Ricaricare un file già arrivato non lo raddoppia in Archivio documenti: il modello F24 (stessa scadenza e stesso progressivo), i Netti negativi e la Situazione ratei ferie e permessi dello stesso mese prendono il posto della copia precedente, che non si cancella ma resta fra le versioni sostituite. Un file che non è nessuno di questi viene segnalato come non riconosciuto. Gli Excel e i CSV si riconoscono dal nome del file.",
        "steps": [
          "Trascina nel riquadro i PDF del mese (o sceglili con un clic).",
          "Aspetta che compaia il riquadro verde «Finito, tutti i dati sono aggiornati»: accanto a ogni file c'è cosa è stato salvato.",
          "Se una riga dice che serve la tua conferma (dati già presenti per quel mese, o totali che non tornano), apri l'anteprima nella scheda indicata, guarda cosa cambia e conferma."
        ]
      },
      {
        "heading": "Panoramica",
        "body": "Mostra i numeri di sintesi del mese e dell'anno scelti: quante persone sono in organico (cioè hanno un cedolino caricato per quel mese), il costo del personale a budget, il totale dei netti pagati nel mese, il costo medio per addetto e l'incidenza del costo del personale sui ricavi. C'è anche un grafico a barre con il costo per ogni punto vendita e un riquadro \"Quadratura del personale\" che confronta tre fonti diverse (netti caricati, budget, bilancio) per verificare che i numeri si avvicinino tra loro. Se il budget del personale non è ancora caricato (per esempio un'azienda appena arrivata con i soli cedolini), «Costo personale» mostra «—» con la scritta «budget non caricato», e costo medio per addetto e incidenza sui ricavi mostrano «—» invece di 0."
      },
      {
        "heading": "Per outlet",
        "body": "Elenca ogni punto vendita con il numero di dipendenti pagati nel mese, il netto totale e il costo annuo a budget. Se i cedolini del mese non sono ancora caricati, una riga in alto lo dice e porta all'ultimo mese caricato: persone e netti a zero in quel caso vogliono dire «non ancora caricati». Aprendo un punto vendita vedi l'elenco delle persone assegnate con il relativo netto del mese. La sede (un punto di tipo sede, magazzino o ufficio) compare dopo i punti vendita con l'etichetta \"sede — no outlet\". In fondo trovi la sezione \"Amministratori\", separata dagli altri dipendenti perché non entra nei conteggi di organico."
      },
      {
        "heading": "Organico: la scheda del dipendente e l'elenco dello studio",
        "body": "Organico è una scheda sola: l'elenco per negozio descritto sotto («Organico: chi lavora oggi»). Fino al 3 novembre 2026 c'erano due schede, «Organico» con l'anagrafica e i costi del mese e «Organico di oggi»; ora sono unite, e i vecchi collegamenti portano alla scheda unica. Netti, costi e cedolini del mese si guardano in «Costi & cedolini», dove si carica anche il PDF del cedolino di una persona (col pulsante «carica» della riga o trascinando il PDF sul pulsante). Gli amministratori non sono in questo elenco perché non sono addetti: compaiono in «Costi & cedolini». Ogni persona ha una scheda sola, una pagina intera: la apre sia il suo nome sia «Modifica» sulla sua riga, e l'indirizzo porta il nome della persona e la sezione aperta (per esempio /dipendenti/giulia-rinaldi/turni), così si può salvare o mandare a un collega e ricaricando si resta lì. Anche negli elenchi «Costi & cedolini» e «Per outlet» il nome di una persona porta alla sua pagina. Se dopo una correzione cambia il nome, l'indirizzo si aggiorna da solo. Se un vecchio indirizzo con il nome corrisponde a più persone con lo stesso nome, la pagina le elenca con negozio e matricola: si sceglie quella giusta. In testa ci sono nome, negozio, qualifica, livello, matricola, data di assunzione, tipo di contratto con le ore, stato e, sotto, gli avvisi che contano (la scadenza del contratto a termine con le proroghe, l'apertura e la chiusura del negozio ancora da indicare). Accanto ci sono «Segna un cambiamento» (un cambiamento che vale da una data, come in Organico), «Ripartizione» (come si divide il costo della persona fra i negozi: la somma delle percentuali non può superare il 100%), «Cessa» (chiede la data; la persona non viene cancellata e resta fra gli usciti) e, per chi è uscito, «Riattiva». Sotto, le sezioni: «Contratto» (tipo di contratto, ore, sede, qualifica e livello, assunzione, matricola, codice fiscale, tempo determinato, filiale, note e storico delle modifiche, con «Modifica» per correggere i dati senza uscire dalla pagina), «Turni e disponibilità» (apertura e chiusura del negozio, accordi d'orario, giorni di riposo preferiti e vietati e il giorno libero fisso: dove il negozio usa i giorni di riposo preferiti si vede il giorno scelto dal sistema o deciso a mano; dove il negozio ha i riposi minimi scritti il giorno fisso non si usa e la pagina lo dice), «Ferie e permessi» (saldi dal tabulato delle paghe e richieste, in lettura), «Documenti» (documenti del rapporto) e «Netti» (netti dell'anno). Con il profilo di sola lettura documenti e netti si guardano ma non si caricano né si salvano. La freccia in alto a sinistra torna all'elenco. Ripartizione, cessazione, riattivazione, tutti i dati dell'anagrafica ed elenco dello studio li usano i profili Super Advisor e Contabilità. Il pulsante «Elenco dello studio», nella parte «Confronto con lo studio», allinea l'anagrafica all'elenco dipendenti che lo studio paghe manda ogni mese (il file Excel «Elenco dipendenti»): scegli il file o trascinalo sul pulsante, il gestionale lo confronta con le schede e mostra nuove assunzioni, nuovi rapporti della stessa persona (matricola nuova: il vecchio rapporto si chiude il giorno prima), schede da aggiornare con ogni campo prima e dopo (matricola, codice fiscale, assunzione, qualifica, livello, contratto, part time, filiale, scadenza e contatori del tempo determinato) e persone attive che nell'elenco non ci sono. Se un operatore ha cambiato ore, scadenza o contratto di una persona («Segna un cambiamento») dopo la data dell'elenco, o lo stesso giorno, quei campi restano come li ha messi l'operatore: il riquadro «Restano come sono» dice cosa direbbe l'elenco e cosa resta. Un elenco con data successiva al cambiamento invece vale, perché porta il contratto nuovo. Niente viene scritto finché non premi «Applica»: allora il dato dello studio sostituisce quello in anagrafica, ogni scheda toccata riceve una nota datata con la provenienza, le nuove persone vengono assegnate al punto vendita riconosciuto dalla filiale (anche quando il nome dello studio è diverso, come «ROMA OUTLET VILLAGE» per Roma Soratte, purché un solo negozio ne abbia la prima parola) e il file resta in Archivio documenti. Nel file dello studio il tempo pieno può essere scritto «0» nella colonna del part time: il gestionale lo legge come tempo pieno a 40 ore. Il contratto «intermittente» diventa «a chiamata», senza ore settimanali, e la riga dell'amministratore non cambia la sua scheda. Chi manca dall'elenco non viene toccato: se il contratto è scaduto e non è stato rinnovato, si segna con «Segna» oppure si cessa dalla scheda della persona. Nessuno resta senza negozio: chi ha il negozio nella scheda e nessuna ripartizione riceve da solo la ripartizione al 100% su quel negozio.",
        "steps": [
          "Per aprire la scheda di una persona: in Organico clicca sul suo nome. Si apre la sua pagina; le sezioni si cambiano con le schede sotto la testata.",
          "Per dividere il costo di una persona fra più negozi: nella sua scheda premi «Ripartizione», indica i negozi e le percentuali, salva.",
          "Per cessare un dipendente: nella sua scheda premi «Cessa», indica l'ultimo giorno e conferma. Per vederlo ancora nell'elenco spunta «anche chi non è più in forza».",
          "Per riattivare chi è uscito: apri la sua scheda e premi «Riattiva».",
          "Per allineare l'anagrafica allo studio: in Organico apri «Confronto con lo studio», premi «Elenco dello studio» e scegli il file."
        ]
      },
      {
        "heading": "Scheda dipendente: i netti mese per mese",
        "body": "Aprendo la scheda di una persona trovi i dati anagrafici e di contratto in sola lettura (con un pulsante \"Modifica\" per correggerli) e dodici caselle, una per mese, dove inserire il netto in busta paga. L'anno dei netti si sceglie nella scheda stessa, accanto a «Netti del»: serve quando la apri dall'Organico, dove il selettore dell'anno dei costi non c'è. Il sistema tiene conto di 14 mensilità. Quando i netti arrivano dall'Elenco netti, la tredicesima e la quattordicesima sono cedolini a parte (l'Elenco netti delle «mensilità aggiuntive») e si sommano da sole al netto di dicembre e di giugno: non c'è niente da aggiungere a mano. Se invece scrivi tu il netto di un mese in queste caselle, mettici anche la mensilità aggiuntiva, perché il valore inserito a mano vale per tutto il mese. Il «Salva» scrive solo i mesi che hai cambiato: gli altri restano quelli dei cedolini dello studio, e un cedolino caricato dopo continua a contare. Passando a un'altra sezione della scheda (Contratto, Turni) le caselle non salvate restano come le hai lasciate. Il totale annuo mostrato è semplicemente la somma dei mesi compilati, non una stima. Attenzione: i valori inseriti a mano qui sono provvisori — se in seguito importi l'elenco netti ufficiale dello stesso mese, quello sovrascrive il valore inserito manualmente. Sotto i dati di contratto compaiono le note datate, con la provenienza di ogni aggiornamento (per esempio «[29/09/2026] Full time 40 h dal 01/07/2026, lettera del 30/06/2026»). La percentuale di part time è l'orario settimanale diviso 40 ore: per chi è full time resta vuota."
      },
      {
        "heading": "Documenti del rapporto (contratti, proroghe, trasformazioni)",
        "body": "Nella sezione «Documenti» della scheda dipendente il riquadro «Documenti del rapporto» raccoglie lo storico dei documenti di lavoro della persona: lettera di assunzione, impegnativa, proroghe, trasformazioni (da part time a full time, da determinato a indeterminato), modifiche d'orario, cessazione, e i moduli che arrivano con l'assunzione (informative, moduli fiscali e del TFR). Sono in ordine di data, dal più recente, con tipo, data del documento e una breve descrizione; l'icona a forma di occhio apre il PDF in una nuova scheda del browser. Un documento nuovo si aggiunge sempre agli altri e non ne sostituisce nessuno: così resta la storia completa del rapporto. I cedolini non stanno qui: hanno il loro pulsante nella tabella dell'organico e nella vista «Costi & cedolini», e il numerino verde su quel pulsante conta solo i cedolini. Tutti i documenti compaiono anche in Archivio documenti, sezione «Paghe e personale». Quello che arriva dallo studio paghe vale come dato aggiornato: quando si archivia un documento, i dati della scheda (orario, scadenza, proroghe, livello) vanno allineati a quel documento.",
        "steps": [
          "Apri la scheda della persona cliccando sul nome.",
          "Nel riquadro «Documenti del rapporto» trascina i PDF, anche tutti insieme o dentro lo zip mandato dallo studio paghe, oppure premi «Scegli i file».",
          "Ogni file si salva da solo, uno alla volta: tipo, data e descrizione si leggono dal nome del file (per esempio «2026-11-27_Rossi_lettera-assunzione.pdf» diventa una lettera di assunzione del 27/11/2026). Un file senza data nel nome prende la data degli altri file caricati insieme; se nessuno la dice vale quella indicata in «Se il nome del file non dice tipo o data», altrimenti oggi.",
          "Accanto a ogni file compare cosa è stato fatto; alla fine un riquadro verde dice «Finito, tutti i documenti sono archiviati», oppure quali file non sono passati. Un file con lo stesso nome e la stessa dimensione di uno già archiviato per quella persona non si ricarica; mentre un caricamento è in corso, altri file trascinati non partono e la pagina chiede di aspettare.",
          "Se il documento cambia orario, scadenza o tipo di contratto, vai nella sezione «Contratto», premi «Modifica» e aggiorna i dati."
        ]
      },
      {
        "heading": "Apertura e chiusura del negozio (chi ha le chiavi)",
        "body": "Nella sezione «Turni e disponibilità» della scheda dipendente il riquadro «Apertura e chiusura del negozio» dice se la persona può aprire e se può chiudere il negozio. Sono abilitazioni, non obblighi: servono a non mettere ad aprire o a chiudere da sola chi non ha ancora le chiavi o non sa come si fa, per esempio una persona appena assunta. Per ognuna delle due si sceglie «Sì», «No» oppure «Da indicare». Chi è assunta da adesso in poi parte da «No»; chi c'era già parte da «Da indicare». Il riquadro c'è solo per chi lavora in un negozio: chi è in sede o in magazzino non apre e non chiude un negozio, e nella sua scheda il riquadro e l'avviso non compaiono. Referente e vice referente del negozio possono sempre aprire e chiudere: la scelta non si cambia e per loro non c'è niente da indicare. L'avviso in testa alla scheda sparisce appena le due scelte sono indicate, senza ricaricare la pagina. Quando in un negozio tutte le persone in servizio hanno le due scelte indicate e le abilitate sono almeno due per parte, il piano del mese, il piano settimanale e le simulazioni mettono nella prima mezz'ora almeno un'abilitata ad aprire e nell'ultima almeno un'abilitata a chiudere, e dividono aperture e chiusure fra le abilitate in proporzione ai giorni lavorati nel mese. Le altre regole dei turni restano tutte: se un giorno nessuna abilitata può esserci, il negozio resta coperto lo stesso e il piano settimanale lo segnala fra le deroghe. Finché nel negozio qualcuna è «Da indicare» la regola non si applica. Le scelte le modifica solo l'HR; gli altri le vedono."
      },
      {
        "heading": "Divise e acquisti",
        "body": "Ogni capo che una persona prende in negozio si registra con tre voci: «Divisa fornita dall'azienda» (non paga niente), «Divisa con sconto» e «Acquisto personale». La divisa è un insieme di capi numerato dal sistema per ogni persona (Divisa 1, Divisa 2…) ed è tutta fornita o tutta con sconto: i capi in più si registrano come divisa con sconto. Dal telefono del negozio, sotto i pulsanti delle timbrature, compare il piccolo pulsante «Divise e acquisti» solo a chi è entrata oggi e non è ancora uscita, solo con la rete e solo sul telefono del proprio negozio (il QR vale 10 minuti): la persona sceglie la voce e la divisa, legge con la fotocamera il codice a barre del produttore (o lo scrive), scrive il «Prezzo outlet oggi» (obbligatorio per divisa con sconto e acquisto, facoltativo per la fornita), può togliere un capo letto per sbaglio e conferma tutto insieme; se la conferma parte due volte (doppio tocco o rete che cade) i capi si registrano una volta sola. Senza tocchi la sezione si chiude da sola dopo 30 secondi. Sul telefono del negozio non compaiono mai sconto, prezzo scontato o importi. Lo sconto lo fissa il sistema al momento della registrazione: quello personale della persona, se c'è, altrimenti lo standard dell'azienda; cambiare lo sconto dopo non tocca i capi già registrati. Nella scheda dipendente la sezione «Divise e acquisti» la vede solo chi è nell'elenco «Chi gestisce divise e acquisti» e il Super Advisor: mostra gli sconti della persona (con «Cambia gli sconti» e «Torna allo standard»), i capi per divisa e gli acquisti personali con prezzo outlet, sconto, valore dello sconto e prezzo da pagare. Il prezzo si può correggere: niente lo blocca, resta scritto chi lo ha corretto e quale prezzo aveva scritto la persona. Un capo registrato per sbaglio si annulla con «annulla» e il motivo: resta nello storico barrato, con il motivo, e non conta più nei numeri, negli importi, nelle etichette e nell'app; l'annullamento non si toglie, se serve si registra di nuovo dal telefono del negozio. Nessuno sistema i propri capi né i propri sconti: nella propria scheda le azioni non compaiono e li sistema un'altra persona. Si selezionano i capi e si segnano «scaricati in MODA» o «addebitati», anche molti insieme; un segno si toglie toccandolo. I capi della divisa fornita non si addebitano. Ogni registrazione, correzione e segno resta nel registro in fondo alla sezione, che non si modifica. Nella lista dei dipendenti, sotto la matricola, chi gestisce vede quanti capi restano da scaricare e da addebitare. In fondo alla sezione chi gestisce divise e acquisti e il Super Advisor impostano gli sconti standard dell'azienda (divise e acquisti): ogni cambio resta nel registro e vale per i capi registrati da quel momento. L'elenco di chi gestisce divise e acquisti lo cambia solo il Super Advisor. Nell'app del dipendente la scheda «Divise» mostra a ogni persona i suoi capi con prezzo, sconto e quanto paga, e il totale."
      },
      {
        "heading": "Quando lavora e riposi (accordi con la persona)",
        "body": "La scheda dipendente è una pagina intera con le sezioni Contratto, Turni e disponibilità, Ferie e permessi, Documenti e Netti. Nella sezione «Turni e disponibilità», sotto «Apertura e chiusura del negozio», c'è un solo riquadro, «Quando lavora e riposi», sempre aperto: prima erano tre pezzi separati (la disponibilità per i turni, i giorni di riposo e il giorno libero fisso). Il contratto e le sue ore settimanali non cambiano: il riquadro dice in quali giorni e in quali ore la persona può lavorare, e quali giorni liberi preferisce: poi li gestisce l'azienda con i turni. Il riquadro è diviso in tre blocchi colorati, numerati, ognuno con il suo bordo, così si vede dove comincia e dove finisce ogni parte. Blocco 1, «Quando lavora» (verde): una riga per giorno, da lunedì a domenica, con «Sempre», «Solo in certe ore» (con dalle e alle, per esempio un part-time che non può prima delle 14) oppure «Mai». Sotto, «Festivi» e «Giorni speciali», da spuntare se la persona lavora anche nei festivi o negli eventi e giorni speciali del negozio che cadono fuori dai suoi giorni. Esempio vero: chi lavora solo mercoledì, venerdì, sabato e domenica ma anche i festivi ha «Mai» negli altri giorni e la spunta dei festivi; l'8 dicembre, anche se è martedì, può avere un turno. Blocco 2, «Giorno libero preferito» (nero): due file di caselle da lunedì a domenica. Nella prima, «Preferisce essere libera il», si cliccano i giorni che la persona chiede liberi, anche più di uno, anche il sabato e la domenica; nella seconda, «Non vuole mai essere libera il», i giorni in cui non vuole stare a casa (solo dal lunedì al venerdì). Un clic accende la casella, un secondo clic la spegne; lo stesso giorno non può stare nelle due file. I giorni in cui non lavora sono grigi con «non lavora». Sotto, «Scelta di adesso» riassume in parole. È una preferenza, non un obbligo: il piano dei turni rispetta i feriali preferiti il più possibile e, se per coprire il negozio non può, lo segna fra le cose da guardare. Il sabato e la domenica preferiti il piano non li propone mai da solo, perché nel weekend lavorano tutti: restano scritti e chi fa i turni li vede, per decidere a mano. Senza nessuna casella il giorno libero lo decide l'azienda. Blocco 3, «Accordo e validità» (blu): l'accordo (con chi è stato preso e perché) e, se è temporaneo, le date «Valido dal» e «Valido fino al»: fuori da quelle date la persona torna disponibile sempre. Il riquadro confronta le ore che la persona può fare a settimana con questi accordi, dentro l'orario del suo negozio e con le regole dei turni, con le ore del contratto: se non bastano lo dice in rosso. Un solo «Salva» salva giorni di lavoro e giorni liberi insieme; accanto compare «modifiche non salvate» finché non lo premi. I giorni di lavoro, festivi, giorni speciali, accordo e date li cambia solo chi è HR; i giorni liberi preferiti chi tiene l'organico. Il piano del mese, il piano settimanale e le simulazioni rispettano tutto: nei giorni «Mai» non danno turni, nei giorni con le ore il turno sta dentro quelle ore, e i giorni liberi seguono le preferenze il più possibile. Un turno messo a mano può uscirne. «Sempre disponibile» rimette tutti i giorni su «Sempre». Lo stesso riquadro, persona per persona, sta nella pagina Turni, impostazione «Persone».",
        "steps": [
          "Apri la scheda della persona cliccando sul nome e vai su «Turni e disponibilità».",
          "Nel riquadro «Quando lavora e riposi» scegli per ogni giorno se lavora (blocco 1) e clicca i giorni che preferisce liberi, anche sabato e domenica, e quelli in cui non vuole mai essere libera (blocco 2).",
          "Spunta festivi e giorni speciali se servono (blocco 1), scrivi l'accordo (blocco 3) e, se serve, le date di validità.",
          "Controlla il confronto con le ore del contratto e premi «Salva»: vale dai prossimi piani dei turni."
        ]
      },
      {
        "heading": "Costi & cedolini",
        "body": "Qui trovi, raggruppati per sede, tutti i cedolini (netti) caricati per il mese selezionato e la possibilità di aprire il PDF del cedolino di ogni persona. In alto a destra c'è il netto ai dipendenti del mese e, sotto, quello dell'amministratore: la somma dei due è il totale dell'Elenco netti (a settembre 2026: 59.391,41 € + 10.590,00 € = 69.981,41 €). L'Elenco netti si carica dal riquadro in cima alla pagina «Carica i file dello studio paghe», anche dentro uno zip (per esempio una cartella scaricata da Drive): il gestionale apre l'archivio e lavora ogni PDF uno alla volta; in fondo alla scheda l'importazione dei netti mostra l'anteprima solo quando un file cambierebbe dati già salvati, e da lì si può ancora caricare a mano un Excel o un CSV (voce «Caricare a mano un Excel o un CSV di netti»). Se ricarichi lo stesso file, con le stesse persone e lo stesso totale, si risalva da solo senza chiedere niente. I costi lordi NON si caricano da qui: hanno una porta sola, la scheda «Costo lordo», e in fondo alla pagina c'è il collegamento per andarci. Se il mese scelto non ha cedolini ma ce ne sono in un altro mese, al posto dell'elenco compare «I cedolini di … non sono ancora caricati. L'ultimo periodo caricato è …» con il pulsante «Vai a …»; l'invito a usare l'import mensile resta solo quando non c'è nessun cedolino in nessun mese. Il carico dei netti è ciò che rende definitivo il mese: da ogni riga il sistema prende anche la filiale, che diventa il punto vendita di quella persona PER QUEL MESE. Se in seguito la persona viene spostata, i mesi già caricati restano come erano.",
        "steps": [
          "Il software paghe stampa a parte un tabulato \"Netti negativi\": sono le persone che quel mese non incassano nulla e devono restituire, per effetto di un conguaglio. Quel file NON si importa, per scelta: il netto del mese deve restare quello effettivamente pagato, cioè quello che esce dalla banca, e il negativo si recupera dal cedolino del mese successivo. Se lo carichi per sbaglio il gestionale lo riconosce e te lo dice, e il file finisce comunque in archivio.",
          "Da qui si caricano i netti. Il file con i costi lordi aziendali va invece nella scheda «Costo lordo»: sono due dati distinti con due documenti distinti, e caricare i netti non riempie i costi lordi. L'avviso giallo \"il cedolino è già stato caricato\" compare solo se quel mese ha già dei netti dello stesso tipo di cedolino.",
          "Tocca l'area per selezionare il file dal tuo dispositivo, oppure (da computer) trascinalo dentro.",
          "Il sistema prova a riconoscere automaticamente ogni dipendente (per matricola o per nome e cognome); se non lo trova, propone di crearne uno nuovo. Se la stessa persona compare nel file con due matricole diverse, viene creata una scheda sola: dentro un unico file paghe, due righe con lo stesso cognome e nome sono la stessa persona. La matricola in più finisce nel registro delle matricole, così i mesi successivi si agganciano da soli.",
          "Controlla l'anteprima: viene mostrato anche lo scostamento tra il totale calcolato e il totale dichiarato nel file, così puoi accorgerti subito di eventuali errori. Se una persona compare su più righe (conguagli o cedolini separati), l'anteprima lo segnala e gli importi vengono sommati in un'unica riga del mese.",
          "Se il file non fa capire la filiale di qualche riga, l'anteprima lo dice con un avviso giallo e i nomi delle persone coinvolte. Quelle persone tengono il punto vendita che hanno già in anagrafica; chi non ne ha resta \"da assegnare\" finché non glielo dai in Organico. Quando invece la filiale c'è, e la persona non ha ancora una sede, il carico gliela assegna da solo, sia nella ripartizione sia nel negozio della scheda: chi ce l'ha già non viene mai riscritto dall'import.",
          "Il gestionale riconosce la filiale confrontandola con il nome del punto vendita, il nome del centro commerciale e la città. Se il consulente del lavoro usa un nome che non somiglia a nessuno di questi (capita quando cambia indirizzo o apre una seconda posizione per la stessa struttura), quella filiale si può associare al punto vendita giusto una volta sola, e da lì in poi viene riconosciuta da sé in tutti i mesi. È una configurazione dell'anagrafica outlet: segnalala a chi gestisce il sistema indicando il nome esatto che compare nel file.",
          "Prima di confermare leggi il riquadro \"Cosa cambia\": ti dice quante persone entrano nel mese, quante escono (cioè erano a sistema ma non sono in questo file) e chi cambia punto vendita rispetto a quanto risultava. I conteggi sono di PERSONE, non di righe: se qualcuno lavora su due filiali il file ha due righe ma la persona è una, e il riquadro lo scrive fra parentesi. Ricaricando lo stesso file quindi non deve cambiare niente: zero entrati, zero usciti, stesso numero di cedolini.",
          "Se qualcuno è uscito, puoi spuntare \"Togli dal mese chi non è nel file\": serve quando ricarichi un mese corretto dopo uno sbagliato, altrimenti le persone di troppo continuerebbero a essere contate. La spunta è spenta di default e non cancella niente: il netto viene azzerato e i valori restano recuperabili nello storico degli import.",
          "Conferma l'importazione: i dati salvati per il mese vengono aggiornati (se esistevano già dei netti per quel mese, vengono sovrascritti)."
        ]
      },
      {
        "heading": "Pagamenti in banca: stipendi e F24 del personale",
        "body": "In «Costi & cedolini», sopra l'importazione dei netti, il riquadro «Pagamenti in banca» dice per il mese scelto se gli stipendi e l'F24 risultano pagati, senza che nessuno debba abbinare niente. STIPENDI: le disposizioni di emolumenti che la banca addebita (di solito il 10 del mese dopo, una per punto vendita) portano scritto in causale l'importo dei bonifici e il numero di pagamenti; il gestionale cerca fra le buste paga del mese prima il gruppo che fa esattamente quella cifra, prima dentro lo stesso punto vendita e poi fra tutte le buste rimaste, e le collega. Il riquadro mostra quante buste sono pagate su quante caricate, con quali disposizioni e in che giorni, e le commissioni della banca (circa 1,75 € a bonifico). Le buste che non trovano un pagamento sono elencate per nome: di solito è chi è stato pagato con più bonifici o a parte. F24 DEL PERSONALE: quando confermi il Prospetto riepilogativo in «Costo lordo», il gestionale salva anche il suo riepilogo dei versamenti (INPS, EBINTER, Fondo EST, IRPEF, addizionali; i fondi pensione come Azimut a parte, perché non passano dall'F24) e calcola l'F24 atteso con la scadenza del 16 del mese dopo (sabato e domenica slittano al lunedì), contando solo le voci di quel mese: TAXBENEFIT, Azimut e gli altri codici 5xxx non passano dall'F24, e le piccole quote INPS del mese dopo vanno nell'F24 successivo. Quando carichi il modello F24 dello studio, la cifra attesa diventa quella del modello (il riquadro scrive «Il modello F24 dello studio dice …») e, se in banca arriva una delega che fa la cifra al centesimo, la scadenza in «Scadenze fiscali» si chiude da sola agganciata al movimento. Poi cerca in banca le deleghe F24 fra tre giorni prima e sette giorni dopo la scadenza: «Pagato» se alcune deleghe fanno esattamente la cifra, «Coperto» se le deleghe di quei giorni sono di più perché contengono anche altre imposte (IVA, ritenute), «Deleghe non ancora arrivate» prima della scadenza. Il controllo vale dai Prospetti caricati da ottobre 2026 in poi: per i mesi precedenti il riquadro lo dice. Il controllo gira da solo ogni mattina, dopo ogni caricamento dei netti e dei Prospetti, e con il pulsante «Ricontrolla ora». Quello che non torna diventa una domanda nella chat «Da chiarire» di Banche → Documenti banca: una disposizione di emolumenti degli ultimi due mesi che non corrisponde a nessun gruppo di buste (solo se le buste del mese prima sono già caricate), un punto vendita intero senza pagamento quando gli altri risultano pagati e il 25 del mese dopo è passato, un F24 che manca o non copre la cifra cinque giorni dopo la scadenza. Il gestionale non modifica né i movimenti della banca né le buste paga: aggiunge solo i collegamenti."
      },
      {
        "heading": "Costo lordo",
        "body": "Questa scheda mostra il costo aziendale del personale, e ha due livelli alimentati da due documenti diversi. Il Prospetto non si carica più da qui ma dal riquadro in cima alla pagina «Carica i file dello studio paghe»: se il file cambierebbe un mese già salvato si apre l'anteprima con «Conferma e salva», se è lo stesso file già caricato si risalva da solo. L'esportazione in Excel o PDF del mese sta nel riquadro «Riepilogo periodo». Il documento principale è il \"Prospetto riepilogativo elaborazione paghe\", che il consulente manda OGNI MESE: dà il costo del lavoro per punto vendita, i compensi degli amministratori tenuti separati e le posizioni INAIL (PAT) su cui stanno i tassi. È da lì che vengono i due numeri in cima alla scheda e il riepilogo mese per mese, perché è la fonte che c'è sempre. Se il mese scelto non ha il costo lordo ma un altro mese sì, la tabella per outlet dice «Il costo lordo di … non è ancora caricato. L'ultimo periodo caricato è …» con il pulsante «Vai a …»; l'invito a importare il Prospetto compare solo se non c'è nessun mese caricato. Sotto, come approfondimento, c'è il DETTAGLIO PER DIPENDENTE che arriva dalla \"Statistica costo orario\": una riga per persona e mese, con retribuzione, contribuzione e INAIL di ciascuna e il TFR già dentro la retribuzione. Quel report però si richiede a mano al consulente, quindi copre solo i mesi in cui è stato chiesto: serve a vedere chi c'è dentro il costo di un punto vendita, non a fare i totali. Quando arriva un aggiornamento lo si trascina nel riquadro «Carica i file dello studio paghe» e si salva da solo; l'anteprima con la conferma si apre solo se cambierebbe mesi già salvati con totali diversi, se il totale letto non torna o se l'azienda del file non si riconosce. Sono due sguardi sullo stesso costo, uno per persona e uno per negozio, e il gestionale mostra la differenza fra i due totali accanto a ogni outlet quando supera un euro. Il raggruppamento per punto vendita del dettaglio per dipendente va a cascata: prima quello letto al momento del carico, poi l'anagrafica di oggi, così basta assegnare la sede in Organico perché la persona esca dal gruppo \"Da assegnare\" senza ricaricare il PDF. Le righe si agganciano alla persona anche quando il software paghe le cambia la matricola, perché il gestionale tiene il registro di tutte le matricole avute. Ricaricare lo stesso mese aggiorna i dati, non li duplica, e se il file contiene più aziende scegli quale importare. I TASSI INAIL si inseriscono nella tabella \"Tassi INAIL per PAT\" in fondo alla scheda: l'INAIL di ogni outlet è l'imponibile di ciascuna PAT moltiplicato per il suo tasso, quindi finché il tasso manca quell'INAIL vale zero. Un tasso può portare l'etichetta \"stimato\": vuol dire che non viene dall'autoliquidazione INAIL ma è stato dedotto dai mesi in cui il Prospetto paghe e la Statistica costo orario coprono lo stesso periodo, dividendo l'INAIL vero per l'imponibile della PAT. È una stima, serve solo a non lasciare la voce a zero, e passandoci sopra il mouse leggi da dove viene. Appena hai il tasso ufficiale riscrivilo nella casella: il salvataggio a mano toglie l'etichetta. I DUE NUMERI IN CIMA alla scheda leggono la fonte migliore disponibile per ogni mese: il dettaglio per dipendente quando c'è, altrimenti il Prospetto per outlet, e in questo caso il mese porta la scritta \"outlet\" nel riepilogo di periodo, perché di quel mese si sa il costo del punto vendita ma non la ripartizione persona per persona. Nella tabella per outlet, i compensi degli amministratori sono dentro \"Totale retrib.\" ma fuori dal costo del punto vendita: la colonna \"di cui amm.\" li mostra in negativo, così la riga torna leggendola da sinistra a destra. Se lo stesso punto vendita compare su due righe vuol dire che quel mese aveva due filiali aperte, tipicamente durante un trasloco della sede: sotto il nome trovi il codice della filiale per distinguerle, e sono due righe giuste, non un doppione. RICARICARE SOVRASCRIVE: se lo stesso documento viene caricato di nuovo per lo stesso periodo, i dati del mese vengono sostituiti e in Archivio documenti resta in elenco solo il file nuovo. Quello vecchio non viene cancellato, è marcato come sostituito e si rivede con l'interruttore \"Mostra anche le versioni sostituite\"."
      },
      {
        "heading": "Ferie e permessi: le richieste",
        "body": "È la scheda dove si registra chi chiede ferie o permessi, e quanto gliene resta davvero. Si comincia scegliendo la persona: accanto al nome compaiono il suo punto vendita, l'orario settimanale e quanto vale per lei una giornata intera, perché il conto è in ore e una giornata non vale otto ore per tutti. Sotto ci sono tre riquadri, uno per voce (ferie, permessi ex festività, ROL): dicono quante ore sono disponibili oggi, quante ne risulteranno in totale a fine anno contando quello che deve ancora maturare, quante sono già impegnate da altre richieste e quante ne toglie quella che stai scrivendo. Il totale a fine anno non è una scadenza: le ferie non scadono, e quelle non godute restano. I saldi arrivano dal tabulato delle paghe della scheda «Saldi dalle paghe»: senza tabulato, quella persona non ha numeri e il riquadro lo dice invece di inventarli. IL CALENDARIO funziona come un pennello: in alto scegli la voce (Ferie, Ex festività, ROL) e il tipo (Giornata, Mezza, Ore, e in questo caso quante ore), poi clicchi i giorni. Un altro clic sullo stesso giorno lo toglie. Lo stesso giorno può portare due voci diverse, per esempio mezza giornata di ferie e mezza di ROL, ma il totale non può superare la giornata. Domeniche e festività nazionali (Pasqua compresa) restano grigie: si possono segnare lo stesso, ma il gestionale avvisa che di solito in un giorno non lavorativo le ferie non si consumano. In cima alla scheda, quando ci sono, compaiono le date proposte da chi decide al posto di quelle chieste, con il motivo: «Accetta» le registra già approvate, «Rifiuta» le scarta e si può fare una nuova richiesta. I giorni degli eventi del negozio con «niente ferie né permessi» (Black Friday, feste, saldi, segnati nella scheda Eventi della pagina Turni) portano il nome dell'evento in rosso: una richiesta che li tocca non si può inviare, perché in quei giorni serve tutto il personale. CHI ALTRO È GIÀ VIA si vede in due posti, senza doverlo chiedere a nessuno. Sul calendario, accanto al numero del giorno, compare un numero arancione con l'omino: dice quanti colleghi dello stesso punto vendita hanno già ferie o permessi quel giorno, e si vede prima di cliccare. Sotto l'elenco dei giorni scelti c'è il riquadro con i nomi, giorno per giorno, e accanto a ciascuno la voce (Ferie, Ex festività, ROL) e, quando la richiesta non è ancora stata approvata, la scritta «da decidere». Le bozze non compaiono, come non impegnano ore: non sono ancora la richiesta di nessuno. Il punto vendita è quello dell'anagrafica, nella scheda della persona in Organico: chi non ce l'ha non può vedere i colleghi, e il riquadro lo dice. Sono ferie e permessi registrati qui dentro, non i turni: chi è di turno quel giorno, e le assenze di altro tipo (malattia, maternità, infortunio), il gestionale non le conosce e non le conta. GLI AVVISI sotto l'elenco dei giorni sono di tre tipi: in rosso quelli che fermano il salvataggio (più di una giornata nello stesso giorno, più ore di quante ne avrà in tutto a fine anno, oppure un giorno dentro un evento del negozio con «niente ferie né permessi»), in giallo quelli che lasciano passare ma vanno letti (chiede più ore di quelle disponibili oggi, oppure un giorno festivo), in grigio le informazioni, come i giorni precedenti alla data del tabulato: quelli le paghe li hanno già contati e non tolgono altre ore al saldo. SI SALVA in due modi: «Salva come bozza» tiene la richiesta qui senza impegnare ore, «Registra la richiesta» la mette in attesa di risposta e le ore risultano impegnate. In entrambi i casi si indica come è arrivata (modulo cartaceo, mail, o compilata insieme alla persona), perché finché i dipendenti non hanno un accesso al gestionale il giro si fa ancora a mano. I MODULI DA FAR COMPILARE sono il riquadro in fondo: generano un foglio per persona, in PDF o in Excel, con il suo saldo già stampato sopra e le righe da riempire a penna, più lo spazio per le due firme. Sul foglio il saldo è scritto in ORE, con i decimali e la parola per esteso («0,55 ore», «11,20 ore»), su due righe sole: Ferie e Permessi, con ex festività e ROL sommati in un'unica voce. Le ore sono scritte come le scrive lo studio paghe, così chi ha in mano il tabulato ritrova lo stesso numero riga per riga: niente minuti, che sul documento non compaiono. Quale delle due borse si scala lo decide l'ufficio quando registra la richiesta, e comunque la decisione finale è del referente. PERCHÉ NON IN GIORNATE: perché non sappiamo quanti giorni a settimana lavora davvero ciascuno. Le paghe spalmano l'orario su cinque giorni per fare i conti, quindi per chi ha 8 ore settimanali una «giornata» contabile dura 1 ora e 36 minuti; se quella persona in negozio ci va un giorno solo e fa 8 ore di fila, quella giornata non esiste e scriverle «hai 5 giornate» quando ne ha una sarebbe falso. Il dato dei giorni lavorati non sta né sul tabulato delle paghe né in anagrafica: lo sa chi fa i turni. Appena ci sarà, il foglio tornerà a parlare di giornate, e saranno giornate vere. Si può generare solo per la persona scelta oppure per tutti quelli in forza in una volta sola, e in quel caso esce un file solo con una pagina (o un foglio Excel) a testa. Il foglio è scritto per chi lo riceve: ci sono le sue ore e il giorno a cui sono aggiornate, non da dove il gestionale le ha prese. Quello che riguarda noi, cioè il tabulato delle paghe da cui arrivano i saldi e come sono stati ricavati, resta su questa pagina e non finisce sul modulo. Quando la richiesta è già scritta qui dentro, gli stessi pulsanti PDF ed Excel producono il riepilogo di quello che è stato chiesto, con i giorni raggruppati per periodo continuo. L'ELENCO IN FONDO mostra le richieste già registrate, con lo stato, il periodo, le ore per voce e da dove sono arrivate. Una bozza si riprende e si modifica; una richiesta già inviata non si cancella, si ritira, e resta negli archivi con la sua storia: chi l'ha compilata, quando, e ogni cambio di stato."
      },
      {
        "heading": "Ferie e permessi: le approvazioni",
        "body": "È la scheda dove si risponde alle richieste. In cima ci sono quelle in attesa: si apre una riga e compaiono tutti i giorni chiesti, già tutti in verde, cioè concessi. Chi decide toglie quelli che non si possono dare, con un clic sul giorno, e il pulsante in fondo cambia di conseguenza: «Approva tutto», «Concedi 3 su 5», «Respingi tutto». SOTTO I GIORNI c'è chi altro è già via: i colleghi dello stesso punto vendita che hanno ferie o permessi negli stessi giorni, con il nome, la voce e la scritta «da decidere» quando la loro richiesta è ancora in attesa. Serve a non concedere due persone fuori lo stesso giorno senza saperlo. Una richiesta fatta in un giorno in cui il negozio di norma non le ammette («Ferie del negozio» nella pagina Turni) porta l'etichetta «eccezione» e, aperta, dice per quale giorno o evento; l'approvazione è sempre una sola: chi è autorizzato approva da solo, sotto la sua responsabilità, e nella storia della richiesta resta chi ha deciso e quando. Nessuno decide una propria richiesta, e si decide a scala: dipendente, referente, HR, Super Advisor. Chi sta sopra può sempre decidere: la richiesta di una dipendente la decide la sua referente, ma anche l'HR o il Super Advisor se lei non c'è o non può; quella di una referente o di una vice referente la decide l'HR o il Super Advisor, mai un'altra referente; quella di chi approva come HR la decide solo il Super Advisor. La scelta del negozio conta in un caso solo: dove ha scelto «solo HR», la referente non decide. Chi prova a decidere una richiesta che non gli spetta riceve il motivo. CHI DECIDE FERIE E PERMESSI: in fondo alla scheda c'è l'unico elenco dell'azienda, una riga per persona con due colonne. «Decide» vuol dire che può approvare e respingere le richieste di tutti i negozi, qualunque sia il suo profilo (anche di sola lettura); «Riceve la mail» che gli arriva l'avviso di ogni richiesta. Il Super Advisor decide sempre; i profili dipendente, operatore di cassa e responsabile non decidono da qui. Si può aggiungere anche solo un indirizzo, che riceve la mail ma non decide. Aggiungendo una persona del gestionale entra con tutte e due le colonne accese. L'elenco lo cambia solo il Super Advisor. La storia della richiesta non si può modificare né cancellare. Se uno dei giorni chiesti cade in un evento del negozio con «niente ferie né permessi» (Black Friday, feste, saldi), sopra compare un avviso rosso con il nome dell'evento e i giorni: in quei giorni serve tutto il personale. Al posto di un sì o di un no si possono proporre altre date: «Proponi altre date» apre una data per ogni giorno chiesto e il motivo, che è obbligatorio. La richiesta si chiude come respinta, con il motivo e le date proposte, e la proposta compare in cima alla scheda «Richieste» con «Accetta» e «Rifiuta»: se la persona accetta, le nuove date risultano già approvate, e nella storia resta chi ha registrato l'accettazione. Se una delle date proposte cade in un giorno in cui il negozio non ammette ferie o permessi, la richiesta nuova passa solo come eccezione; se il negozio non prevede eccezioni l'accettazione viene rifiutata con il motivo e la proposta resta aperta. Sono ferie e permessi registrati qui dentro: i turni e le altre assenze (malattia, maternità) il gestionale non le conosce. IL MOTIVO È OBBLIGATORIO appena si toglie anche un solo giorno, e non è una formalità: chi riceve la risposta deve capire perché senza telefonare a nessuno. Il gestionale non lascia salvare finché non è scritto. Sotto, «Richieste già decise» mostra le ultime venti con l'esito, quanti giorni sono stati concessi su quanti chiesti, chi ha deciso e quando, e il motivo quando c'è. Una richiesta già decisa si può riaprire e decidere di nuovo: anche il ripensamento resta scritto. CHI APPROVA lo decide il riquadro in fondo alla scheda, e non dipende dal ruolo nel gestionale: si aggiunge una persona che ha già un accesso, e allora decide da qui, oppure solo un nome e un indirizzo, e allora riceve soltanto l'avviso per mail. Serve perché i referenti veri non hanno tutti lo stesso ruolo: chi è in sola lettura per il resto del gestionale può comunque approvare le ferie se è in questo elenco, e chi non ha un accesso riceve almeno la mail. Nella scelta della persona compaiono solo gli utenti che possono decidere le ferie: non gli account del telefono di negozio, non i dipendenti dell'app e non gli account di prova. Si può legare un referente a un solo punto vendita: in quel caso riceve gli avvisi delle persone di quel negozio. Chi gestisce il personale (super advisor, contabile, direzione operativa) decide comunque, anche senza essere nell'elenco. Un referente non si cancella: si toglie, e si può rimettere. LE MAIL partono in due momenti, quando una richiesta viene registrata e quando viene decisa, e vanno ai referenti che hanno un indirizzo. Se nessuno ce l'ha, non parte niente e la richiesta vale lo stesso: dentro il gestionale l'avviso c'è sempre, nella campanella delle notifiche."
      },
      {
        "heading": "Ferie e permessi: i saldi dalle paghe",
        "body": "È la scheda dove entra nel gestionale il residuo vero di ferie e permessi di ogni persona. Il gestionale non calcola la maturazione: legge la stampa «Situazione ratei di ferie e permessi» che lo studio paghe pubblica ogni mese, la stessa che arriva insieme ai cedolini. Il PDF si trascina nel riquadro «Carica i file dello studio paghe» insieme agli altri file del mese, e lì si salva da solo quando ogni persona è riconosciuta, i totali tornano e quel mese non era già caricato; altrimenti accanto al file compare «Vai alla conferma». Si può anche trascinare nel riquadro in cima a questa scheda, oppure sceglierlo con «Carica il tabulato». Una persona che in anagrafica ha due schede (un contratto vecchio chiuso e quello nuovo) si riconosce da sola dalla matricola. Se lo studio chiude un contratto e lo riapre con una matricola nuova, il tabulato elenca la persona due volte: la riga del contratto chiuso compare come «contratto chiuso», resta nello storico senza essere agganciata a nessuno e non si deve indicare (agganciarla segnerebbe cessata la persona, che invece lavora con il contratto nuovo). Anche nell'elenco dei tabulati salvati queste righe sono contate a parte («contratti chiusi e riaperti nel mese») e nel dettaglio sono in grigio, non in ambra: non vanno abbinate. Quando serve la conferma vedi un'anteprima con l'azienda, il periodo di elaborazione, quante persone sono state lette e quante sono state riconosciute nell'anagrafica. Un riquadro verde dice che la lettura è completa, cioè che le somme delle righe lette coincidono con i totali dell'azienda stampati in fondo al documento; se qualcosa non torna il riquadro diventa arancione ed elenca cosa. Per ogni persona la tabella mostra le tre voci che le paghe tengono separate (ferie, permessi ex festività e permessi ROL), tutte in ore, più l'orario settimanale del contratto e quanto vale una giornata piena, ricavati dal rateo annuo. Per i contratti a chiamata l'orario non viene ricavato: in quel caso il programma delle paghe fa maturare il rateo per intero, perché non può stimare la maturazione, e dividerlo darebbe un orario che non esiste. Un residuo negativo, cioè ferie godute in anticipo, è scritto in rosso. Chi risulta cessato nella stampa viene segnalato accanto al nome. L'abbinamento fra la riga del tabulato e la persona in anagrafica lo fa il sistema: usa il nome insieme alla matricola o alla data di assunzione, perché la matricola da sola non basta (fra gestionale e paghe può essere diversa). LE MATRICOLE SI ALLINEANO DA SOLE: quando quella del documento è diversa da quella in anagrafica, salvando viene riscritta con quella dello studio, che non può cambiare le sue. L'anteprima elenca prima quali stanno per cambiare, e la matricola vecchia resta nel registro delle matricole, così i dati già agganciati non si perdono. Solo le righe che il documento non basta a decidere restano da scegliere a mano, su fondo ambra: il selettore cerca per cognome o per matricola, così non si scorre l'elenco di tutti. Salvando, il file finisce in Archivio nella sezione «Paghe e personale», i saldi di quel mese diventano quelli correnti e l'orario settimanale letto dalle paghe viene scritto accanto a quello inserito a mano, senza sostituirlo. LE CESSAZIONI ARRIVANO DA SOLE: il tabulato scrive accanto a ogni nome la data di cessazione quando c'è, e se in anagrafica quella persona risulta ancora in forza viene segnata cessata con quella data. L'anteprima lo dice prima di salvare, con i nomi e le date, così si sa cosa sta per cambiare. Chi viene cessato resta in archivio fra i «Cessati» con tutta la sua storia e si può riattivare. Una data di cessazione già scritta a mano non viene mai sostituita. Reimportare lo stesso mese non cancella niente: il tabulato precedente resta in archivio e smette semplicemente di essere quello corrente. Se dal riquadro dei file paghe ricarichi lo stesso tabulato (stesse persone e stessi totali), si salva da solo senza chiederti conferma, perché non cambia niente; la conferma serve solo se il nuovo file ha numeri diversi da quelli già salvati. In fondo alla scheda c'è l'elenco dei tabulati già importati: si popola al primo salvataggio, perché caricare il file e guardare l'anteprima non salva niente. Per ogni tabulato vedi il mese, l'azienda, il giorno in cui è stato caricato, quante persone contiene e quante sono state riconosciute in anagrafica, e se è stato letto per intero, cioè se i totali stampati in fondo al documento delle paghe coincidono con la somma di quello che il gestionale ha letto. «Apri il documento» apre il PDF, che resta in Archivio nella sezione Paghe e personale. Cliccando sul mese il tabulato si riapre e mostra la stessa tabella dell'anteprima, persona per persona, con i residui salvati: chi è rimasto senza dipendente abbinato è su fondo ambra e si sistema ricaricando il tabulato e scegliendo la persona."
      },
      {
        "heading": "Organico: chi lavora oggi",
        "body": "È la scheda del personale: dice chi lavora davvero in azienda oggi, negozio per negozio. Parte dall'anagrafica, che viene dai documenti dello studio paghe, e ci aggiunge i cambiamenti segnati in azienda dopo l'ultimo documento: una maternità, un contratto non rinnovato, un orario diverso. La scheda della persona non cambia mai: il cambiamento si registra con la sua data e vale da quel giorno. In alto quattro riquadri: quante persone sono al lavoro e con quante ore settimanali, quante sono assenti per un periodo, quanti contratti a termine sono scaduti o scadono entro 30 giorni, quanti cambiamenti aspettano la conferma dello studio. Sotto, l'elenco per negozio con contratto, ore, stato (in servizio, assente, contratto scaduto da decidere, in scadenza, non ancora assunto) e la prossima data utile (scadenza, rientro, ultimo giorno). Sotto il nome c'è la matricola, e il nome apre la scheda della persona. Nell'intestazione di ogni negozio c'è il suo referente, con la data da cui lo è, e la persona ha l'etichetta viola «Referente»: qui si legge soltanto: referente e vice referente si scelgono in un posto solo, la pagina Turni, impostazione «Persone», e il collegamento «cambia in Turni» (o «scegli in Turni») accanto al nome apre proprio quel negozio. Il cambio vale da oggi, resta nello storico e vale insieme in Turni, nel nome dell'account di cassa del negozio (Impostazioni → Utenti) e nella firma del modulo ferie. Se il referente segnato è uscito o è passato a un altro negozio, l'intestazione lo dice in giallo, «non lavora più qui», con accanto «scegli in Turni». Si può filtrare per negozio, cercare per nome o matricola, scegliere un'altra data con «Alla data» e mostrare anche chi non è più in forza. A destra il riquadro «Da decidere» elenca i contratti scaduti senza proroga e quelli in scadenza, con il pulsante «Decidi». L'amministratore resta fuori: non è un addetto. Il numero di dipendenti dei costi e dei confronti resta quello dei cedolini: questa scheda serve a turni, ferie e decisioni."
      },
      {
        "heading": "Organico: segnare un cambiamento",
        "body": "Con «Segna un cambiamento» (o con il pulsante sulla riga della persona) si sceglie chi e cosa è successo: assenza lunga (maternità, malattia lunga, infortunio, aspettativa), rientro, non rinnovato, proroga o rinnovo, licenziamento o dimissioni, cambio d'orario, cambio di negozio, passaggio a indeterminato, altro. Poi la data: per un'uscita è l'ultimo giorno di lavoro, per una proroga la nuova scadenza, per un'assenza il rientro previsto se si sa. Una proroga o un passaggio a indeterminato possono portare un orario diverso: il campo «Ore settimanali» parte da quelle di oggi e si cambia solo se il nuovo contratto ha più o meno ore, che valgono dal primo giorno del rinnovo (o del passaggio). Cambio d'orario, cambio di negozio, proroga e passaggio a indeterminato valgono subito: salvando, la scheda della persona si aggiorna (ore, negozio, contratto, scadenza) e in coda alle note resta scritto chi l'ha segnato, quando e cosa è cambiato; il cambiamento risulta già fatto, non «da confermare». Per i giorni prima della data indicata turni e organico continuano a usare i valori di prima. Se hai sbagliato, segna un nuovo cambiamento con il valore giusto: quello già scritto non si annulla. Un cambiamento con una data precedente a uno già scritto sulla scheda non la riscrive e resta «da confermare». Assenze, rientri e uscite restano segnati come prima. Si può aggiungere una nota per lo studio paghe e allegare un documento, che resta anche fra i documenti della persona. Prima di salvare il riquadro «Cosa succede quando salvi» dice quanti turni già pianificati la persona non potrà fare e se ha ferie approvate dopo quella data. Salvando, quei turni si tolgono: le proposte in bozza spariscono, i turni messi a mano o già pubblicati restano visibili come annullati, con il motivo. Le ferie approvate non si toccano: vanno ritirate dalla richiesta. Il modulo che si apre con «+ Dipendente» inserisce una persona nuova prima che arrivino i documenti dello studio (nome, cognome, negozio, contratto, ore, livello, data di assunzione e scadenza): la scheda nasce con una nota datata. Con la casella «Referente del negozio» la persona nuova diventa referente da oggi e prende il posto di chi lo era prima (il modulo dice chi). Se comincia in una data futura la casella è spenta: da quel giorno la si sceglie dall'intestazione del negozio. Possono segnare cambiamenti e aggiungere persone i profili contabilità o superiori; gli altri vedono l'organico ma non lo modificano. Un cambiamento non si cancella: si annulla."
      },
      {
        "heading": "Organico: modificare i dati",
        "body": "Il pulsante «Modifica» sulla riga della persona apre la sua scheda con la modifica già aperta nella sezione «Contratto» (la stessa che si apre dal pulsante «Modifica» della scheda): serve quando un dato è stato inserito sbagliato, per esempio il livello o il nome. Non è un cambiamento: un orario nuovo o un altro negozio da una certa data si segnano con «Segna». Nome, cognome e livello si correggono per tutti. Negozio, contratto, ore settimanali, data di inizio e scadenza si correggono solo per chi è stato aggiunto con «+ Dipendente» e aspetta ancora i documenti dello studio: in quel caso la correzione vale sia per la scheda sia per l'assunzione segnata, quindi la vedono subito anche turni, piano ferie e la pagina Dipendenti. Per chi ha già i documenti dello studio quei campi restano grigi, perché vale quello che dice lo studio; i profili Super Advisor e Contabilità trovano in fondo il collegamento «Tutti i dati dell'anagrafica» (codice fiscale, qualifica, tempo determinato e il resto), che si apre nella stessa pagina. «Annulla» chiude la modifica senza salvare. Ogni correzione lascia nella scheda una nota con la data, chi l'ha fatta e cosa è cambiato (per esempio «livello 4 Livello → 3 Livello»). Possono correggere i profili contabilità o superiori, gli stessi che tengono l'organico.",
        "steps": [
          "Apri Dipendenti, scheda «Organico».",
          "Sulla riga della persona premi «Modifica»: si apre la sua scheda con i campi da correggere.",
          "Cambia il dato sbagliato, per esempio il livello.",
          "Premi «Salva»: la riga si aggiorna subito."
        ]
      },
      {
        "heading": "Organico: il confronto con lo studio",
        "body": "La seconda scheda dell'organico mette i cambiamenti segnati in azienda accanto a quello che dicono i documenti dello studio. Quando l'anagrafica, aggiornata dall'elenco dello studio, dice la stessa cosa (stesse ore, stessa scadenza, cessazione registrata, passaggio a indeterminato, stesso negozio) il cambiamento si chiude da solo all'apertura della pagina; un'assunzione si chiude quando lo studio elabora il primo cedolino. Ogni riga in attesa ha un esito: «In attesa dello studio», «Diverso» quando lo studio dice altro (con «Vale lo studio», che annulla il cambiamento, oppure si scrive allo studio), «Da confermare a mano» per assenze lunghe e rientri, che non compaiono in nessun documento letto dal gestionale (pulsante «Lo studio l'ha registrato»). «Era un errore» annulla un cambiamento sbagliato. Sotto, il confronto fra l'ultimo mese di cedolini e l'organico: chi è stato pagato ma non è nell'organico, e chi è nell'organico per tutto il mese ma non ha la busta. Chi entra o esce durante il mese e chi è assente per un periodo non sono anomalie. In fondo un riquadro verde «Finito» se non resta niente, altrimenti quante cose restano da chiarire."
      },
      {
        "heading": "Turni: come è fatta la pagina (dal 12/11/2026)",
        "body": "La pagina Turni parte dal negozio. In alto si sceglie il negozio; se l'azienda ne ha uno solo il selettore non compare. Accanto ci sono la referente, la vice referente e l'orario di apertura. Sotto ci sono tre passi, da fare in ordine. Passo 1, «Prepara il mese»: il sistema propone i turni di tutto il mese con le regole del negozio. Passo 2, «Sistema la settimana»: si guarda una settimana alla volta e si sposta quello che serve; i giorni caldi (sabato, domenica, festivi, giorni di evento, dove il negozio li ha accesi) sono evidenziati in rosa. Sopra la tabella due riquadri: «Come sta la settimana» dice in parole semplici se il negozio è sempre coperto, quanti riposi ha ognuno, se il lunedì c'è la referente o la vice referente e quante ore di straordinario ci sono; «Da guardare» elenca le regole che i turni non rispettano, per esempio dopo uno spostamento a mano. Passo 3, «Pubblica e invia»: è la stessa settimana con in evidenza i pulsanti per pubblicarla (le persone la vedono nell'app), stampare la settimana, stampare il mese intero (un solo PDF, una pagina per settimana, con orario e ore; l'apertura e la chiusura di ogni giorno vengono dall'orario del negozio e dal calendario dei giorni chiusi e speciali, qualunque sia la settimana aperta a schermo; ogni pagina elenca le persone in servizio in quella settimana e chi è assente, quindi chi viene assunta a metà mese compare dalla sua settimana; nei giorni senza turno per un'assenza c'è scritto il motivo, per esempio ferie, permesso, malattia o maternità, come nel foglio della settimana) e inviare per mail o su WhatsApp la settimana a video («Settimana per mail», «Settimana su WhatsApp») oppure il mese intero, lo stesso PDF di «Stampa il mese» («Mese intero per mail», «Mese intero su WhatsApp»). Nel foglio stampato i giorni mostrano solo l'orario e le ore del turno, in nero: lo straordinario compare solo nella colonna Ore, in rosso, sotto il totale della settimana. Lo straordinario sono le ore della settimana oltre il contratto, tolti festivi chiusi, ferie e trasferte, come nella colonna Ore della pagina: se non è già scritto sui turni, il foglio lo mette sugli ultimi turni della settimana, in fondo al turno. Il mese prende i turni del piano scelto per quel mese: se non ci sono turni salvati la pagina lo dice e non invia niente. Mail e WhatsApp non partono da soli: sul telefono si apre la finestra di condivisione con il PDF; sul computer il PDF viene scaricato e si apre la mail o WhatsApp con il testo pronto, e il file si allega a mano. In fondo alla pagina ci sono le sei impostazioni del negozio: Orari e calendario, Fabbisogno e traffico, Regole dei turni, Persone, Ferie del negozio, Servizi e trasferte (vedi «Turni: le sei impostazioni del negozio»). Ogni passo e ogni impostazione ha il suo indirizzo, che si può copiare e mandare: /dipendenti/turni/mese, /settimana, /pubblica, /orari, /fabbisogno, /regole, /persone, /ferie, /servizi. Il tasto «indietro» del browser torna al pulsante di prima. Aggiungendo ?negozio= con il negozio, la pagina si apre su quel negozio (lo fa il collegamento «cambia in Turni» di Organico). I vecchi link /dipendenti?view=turni portano al mese."
      },
      {
        "heading": "Turni: le regole di come si distribuiscono (dall'11/11/2026)",
        "body": "Quando il sistema propone i turni, del mese o di una settimana, pesa insieme queste regole, nell'ordine: il negozio non resta mai vuoto; nessun giorno con una persona sola; il lunedì è in turno la referente o la vice referente; sabato, domenica e festivi (per esempio l'Immacolata) lavorano tutti quelli che possono; il minimo di persone delle fasce di «Fabbisogno e traffico»; le persone che chiede il traffico MODA, arrotondate (sopra le fasce MODA aggiunge una persona solo da 1,5 in su: con 1,4 persone resta il minimo delle fasce); poi, dove MODA chiede ancora una frazione di persona (per esempio 2,2 persone con 2 in negozio), il sistema allunga di mezz'ora o di un'ora il turno di chi quel giorno è già in negozio e ha ancora ore da assegnare nella settimana, facendola entrare prima o uscire dopo: sono ore aggiunte, non un turno nuovo, quindi il turno minimo di 4 ore non conta; mai oltre il contratto, mai oltre il turno massimo del giorno, mai sul lunedì fisso e mai sui turni messi a mano o pubblicati; il giorno libero fisso di ognuno; pochi turni lunghi invece di tanti corti; coppie di persone diverse da una settimana all'altra nei feriali, guardando le tre settimane prima. Una regola più in basso non si ottiene mai rinunciando a una più in alto. Restano sempre validi il turno minimo e massimo, un turno al giorno, i giorni di lavoro della settimana, gli accordi della scheda e le ore di contratto: oltre il contratto si va solo nei giorni di un evento con gli straordinari, o dove gli straordinari sono stati ammessi in una simulazione. Per questo il piano del mese ha una sola variante: le rotazioni dei sabati e delle domeniche liberi non si propongono più. I turni si possono sempre spostare a mano: se una modifica rompe una regola, nel piano settimanale compare il riquadro giallo «In deroga alle regole» che dice quale regola, chi e in che giorno. La deroga non blocca niente: serve a vederla."
      },
      {
        "heading": "Turni: giorno libero fisso e ore fino al contratto",
        "body": "Dal 01/12/2026 il gestionale non fissa più da solo un giorno libero: resta fisso solo quello scelto a mano con «Giorno libero» o salvato fra i giorni di riposo preferiti; per tutte le altre i riposi li decide la turnazione settimana per settimana e li sposta quando serve. Ogni giorno senza turno né ferie, con il negozio aperto, nella griglia del piano del mese e nel piano settimanale è scritto come riposo, verde con la scritta nera: «riposo preferito» se è un giorno preferito salvato in «Persone», altrimenti «riposo aziendale». Un giorno in cui il negozio è chiuso non è un riposo: nel piano del mese, nel piano settimanale, nella stampa e nel giro con la referente è scritto «festivo» se è una festa di legge (per esempio in Sede, che nei festivi è chiusa) e «chiuso» negli altri casi, e la riga «In negozio» non lo segna mai come scoperto. «Ricalcola il mese» riscrive anche le persone che servono giorno per giorno, quindi dopo un cambio d'orario o di calendario la riga «In negozio» segue l'orario nuovo. Il gestionale non propone mai un riposo il sabato o la domenica, e nemmeno nei giorni in cui una collega è in ferie a giornata: quei giorni lavorano tutte quelle che possono; un riposo lì lo mette solo chi fa i turni, a mano. Anche nei festivi lavorano tutte, ma se in una settimana con una collega in ferie qualcuna deve per forza riposare, il riposo va sul festivo e non nei giorni di ferie della collega. Due riposi a testa si cercano solo se non costano straordinario: un'ora di straordinario pesa più di un secondo riposo, il riposo di legge (uno a settimana) resta sempre. Se la persona ha dei giorni liberi preferiti (colonna «Giorno libero» della scheda dipendente o di «Persone»), vince la preferenza: il piano lascia libero, se possibile, uno dei giorni preferiti, e un giorno libero deciso a mano torna a contare solo se nella settimana nessun preferito è rimasto libero. «Ore fino al contratto» è una scelta del negozio, in «Regole dei turni», spenta di partenza: dove è accesa le ore di contratto che il traffico non chiede vanno comunque in turno, allungando prima i turni di venerdì, sabato e domenica, poi quelli degli altri giorni, poi con un turno nuovo se restano almeno le ore del turno minimo. Dove è spenta quelle ore restano da assegnare (ferie, permessi o turni a mano). Serve dove le persone sono appena assunte e non hanno ferie da scalare."
      },
      {
        "heading": "Turni: si prepara il mese, si pubblica la settimana",
        "body": "Il piano si prepara una volta per tutto il mese con «Crea il piano del mese»: il primo piano creato diventa subito quello che vale, e le sue settimane si aprono nel «Piano settimanale». Lì si ritocca e si preme «Pubblica la settimana» una settimana alla volta: solo i turni pubblicati arrivano all'app delle persone e valgono per timbrature e avvisi di ritardo. I turni in bozza li vede solo chi lavora nel gestionale. La settimana si lavora per mese: in una settimana a cavallo di due mesi si modificano i giorni del mese scelto, ma si vede sempre tutta, dal lunedì alla domenica. I giorni dell'altro mese compaiono in grigio con i loro turni (quelli che valgono: del piano scelto di quel mese, oppure quelli settimanali), in sola lettura: si cambiano dalla settimana di quel mese. Le loro ore contano nella colonna Ore («di cui … h in novembre») e nel riposo della settimana, così il contratto della settimana resta uno solo e non compaiono straordinari che non ci sono. Una casella grigia con «—» vuol dire nessun turno che vale: riposo, oppure mese non ancora pianificato. Lo stesso nelle stampe della settimana e del mese: i giorni dell'altro mese ci sono, in grigio, con data e turni (e il negozio, se il turno è in un altro), e la colonna ORE somma tutta la settimana con la parte dell'altro mese scritta sotto («di cui 5 nov.»). Chi apre e chi chiude si scrive solo per i giorni del mese. «Stampa la settimana» scarica l'orario della settimana che stai guardando, in A4 orizzontale con il marchio dell'azienda: una riga per persona con orario, ore e pausa di ogni giorno, l'etichetta di referente e vice referente, gli straordinari evidenziati, il totale delle ore, chi apre e chi chiude. In fondo c'è la data di pubblicazione, oppure «Bozza» se la settimana non è ancora pubblicata. Il file si stampa o si allega a una mail.",
        "steps": [
          "In «Piano del mese» scegli il mese e premi «Crea il piano del mese».",
          "Apri «Piano settimanale» e vai sulla settimana con le frecce.",
          "Ritocca i turni se serve: guarda il riquadro «In deroga alle regole».",
          "Premi «Pubblica la settimana» per mandare la settimana alle persone.",
          "Premi «Stampa la settimana» per avere il foglio da appendere o da mandare."
        ]
      },
      {
        "heading": "Turni: modello in prova (pausa corta pagata, giorni a massima intensità, motivo dello straordinario)",
        "body": "In «Regole dei turni» ci sono le scelte del negozio in prova, spente di default. La «Pausa corta pagata» è spenta in tutti i negozi dal 25/11/2026: oggi ovunque fino a 6 ore niente pausa e sopra le 6 ore 30 minuti. Quando era accesa, con «Pausa corta pagata» la pausa si decide sulle ore di turno: fino a 6 ore nessuna pausa; oltre 6 e fino a 8 ore dieci minuti che si timbrano ma non si tolgono dalle ore (un turno 10-18 vale 8 ore); sopra le 8 ore mezz'ora che si timbra e si toglie (10-19 vale 8 ore e mezza, 10-20 vale 9 ore e mezza). Con «Giorni a massima intensità» sabato, domenica, festivi e giorni di evento sono giorni caldi: le persone in negozio le decidono le fasce del sabato e della domenica scritte in «Fabbisogno: persone per fascia», e dove gli ingressi MODA chiedono di più le persone aumentano; un festivo o un giorno di evento che cade in un feriale usa le fasce del sabato. In quei giorni lavorano tutte, con orari che seguono le fasce, e sono ammessi gli straordinari: la proposta della settimana e il piano del mese li scrivono sui turni dei giorni caldi, a ore e mezz'ore; nei feriali nessuno supera il contratto. Dove il negozio lo ha scelto, nei giorni caldi una fra referente e vice referente fa l'apertura e entra all'apertura (se il negozio ha acceso la regola delle ore, resta le ore scritte, nove di partenza) e l'altra fa la chiusura, e da un giorno caldo al successivo si scambiano; finché la vice non è stata scelta il sistema usa per ora chi ha più ore di contratto e, a parità, chi è assunta da più tempo. Per legge ogni persona ha almeno un giorno di riposo a settimana, anche nelle settimane a cavallo di due mesi (contano i giorni lavorati nell'altro mese): il sistema non propone mai un turno che toglie quel giorno. Se a toglierlo sono turni che il sistema non tocca (messi a mano, già pubblicati, trasferte), li lascia dove sono, non aggiunge altro a quella persona e lo segnala in rosso con il nome e la settimana: nel piano settimanale in «Da guardare» («non ha un giorno di riposo nella settimana»), nel piano del mese nel riepilogo («Senza giorno di riposo»). Se i turni dei giorni dell'altro mese non si riescono a leggere, la pagina lo dice e non propone niente, perché conterebbe alla cieca; dove il negozio chiede due riposi a testa il sistema li distribuisce fra tutte, se possibile, e non fissa più da solo un giorno libero: resta fisso solo quello scelto a mano con «Giorno libero», gli altri riposi li decide la turnazione. Se a mano si lascia una persona con meno riposi di quelli chiesti, o senza chi fa l'apertura o la chiusura, il piano settimanale lo segnala fra le deroghe. In ogni negozio, quando nella scheda delle dipendenti è indicato chi può aprire e chi può chiudere (riquadro «Apertura e chiusura del negozio»), i turni mettono all'apertura e alla chiusura un'abilitata e dividono aperture e chiusure fra le abilitate in proporzione ai giorni lavorati; un giorno che apre o chiude senza un'abilitata compare fra le deroghe. Nella finestra del turno, quando si segna uno straordinario, si sceglie il motivo: giorno forte, ricarico del magazzino oppure allestimento. Negli altri negozi, finché le scelte restano spente, pause, riposi e weekend funzionano come prima. Sul foglio stampato compaiono solo l'orario e le ore."
      },
      {
        "heading": "Turni: vice referente e regola del lunedì",
        "body": "Accanto al nome del negozio si scelgono due persone: la referente e la vice referente. La vice è chi fa il versamento in banca quando la referente non c'è. Si scelgono fra le persone in servizio nel negozio; la vice non può essere la stessa persona della referente, e se la vice diventa referente il posto di vice si libera da solo. Regola fissa: ogni lunedì almeno una delle due deve lavorare in negozio. Non conta l'orario, perché il versamento è in cassa continua: basta che una delle due abbia un turno quel giorno. Il sistema la rispetta quando propone i turni; se a mano si toglie il turno a tutte e due, il piano settimanale lo segnala fra le deroghe. Vale anche per le ferie: referente e vice referente possono andare in ferie insieme, ma non in un periodo che contiene un lunedì. Se una delle due ha già chiesto o ha già approvato un lunedì a giornata intera, l'altra non può chiedere lo stesso lunedì: la richiesta non parte e compare il motivo, con la data. Vale dal gestionale, dall'app e in approvazione; mezze giornate e permessi a ore non sono toccati. La malattia non si può prevedere: se un lunedì mancano tutte e due il sistema non blocca niente, ma il piano settimanale lo mostra. Finché un negozio non ha tutte e due le figure la regola non si applica, e il piano settimanale ricorda quale manca."
      },
      {
        "heading": "Turni: lunedì in due, chi non è più in servizio, straordinario ricalcolato",
        "body": "LUNEDÌ FISSO E TURNO MASSIMO (dal 27/11/2026, in tutti i negozi). Ogni lunedì che non è festivo, non è dentro un evento e non è un giorno speciale del calendario lavorano due persone, tutte e due con il turno pieno di 8 ore pagate più 30 minuti di pausa: una apre, l'altra fa la chiusura (negozio 10-20: 10-18:30 e 11:30-20; dove il lunedì ci sono le pulizie prima dell'apertura, chi apre entra all'ora delle pulizie, a Valmontone 9-17:30). Chi apre il lunedì non ha fatto la chiusura la domenica prima, anche se la domenica è del mese prima. Chi apre deve essere abilitata ad aprire e chi chiude a chiudere; almeno una delle due è la referente o la vice referente, e possono esserci anche tutte e due. Chi ha chiesto il lunedì libero ha la precedenza: se altre due persone possono fare quei turni, lo hanno libero tutte quelle che lo chiedono, anche se la coppia è la stessa della settimana prima (dal 22/12/2026). A parità di richieste accolte il sistema evita la stessa coppia del lunedì prima. Il traffico del lunedì non aggiunge persone. Se il lunedì ha già turni messi a mano o pubblicati, o non ci sono due persone che possano fare quei turni, il lunedì si pianifica come gli altri giorni; nei negozi con la chiusura di metà giornata il lunedì resta come prima. Se cambi a mano il lunedì, «Da guardare» lo segnala. Il turno massimo nei giorni feriali è di 8 ore lavorate e pagate più 30 minuti di pausa, cioè 8 ore e mezza di presenza (10-18:30). Nei feriali la proposta non fa mai il turno da 7 ore e mezza pagate più 30 minuti (10-18): i turni sono fino a 6 ore senza pausa, oppure 6 ore e mezza o 7 più la pausa, oppure il turno pieno da 8 più la pausa; nei giorni speciali e negli eventi questo divieto non vale. Chi lo vuole lo può sempre mettere a mano. un turno più lungo messo a mano in un feriale compare in «Da guardare»; nei giorni speciali (sabato, domenica, festivi, eventi) si può arrivare a 9 ore e mezza lavorate più 30 minuti di pausa, cioè 10 ore di presenza (dal 30/11/2026; prima erano 10 ore lavorate); il sabato, la domenica, i festivi e i giorni speciali anche la proposta del sistema arriva fino lì; nei feriali normali resta a 8 ore più 30 minuti. Le ore in più sono straordinario solo se la settimana supera il contratto. LUNEDÌ IN DUE (scelta di Roma Soratte, superata dal lunedì fisso nei lunedì normali): resta per i lunedì speciali del calendario: al massimo due persone, e non le stesse due del lunedì prima. Per le altre il lunedì vale come riposo. Il tetto vale anche nei negozi senza traffico MODA, dove comandano le fasce di «Fabbisogno e traffico». Se le fasce salvate del lunedì o gli ingressi MODA chiedono una terza persona, vince il tetto di due: nel piano settimanale il riquadro «Da guardare» lo dice («le fasce salvate chiedono più di 2 persone»). Un lunedì festivo o dentro un evento segue le regole dei giorni caldi, non il tetto. Chi mette a mano una terza persona di lunedì, o ripete la coppia del lunedì prima, può farlo: la deroga compare in «Da guardare» e nella riga «Come sta la settimana». CHI NON È PIÙ IN SERVIZIO. Nel piano settimanale si vede solo chi è in servizio nel negozio in almeno un giorno della settimana a video. Chi esce a metà settimana resta, con la scritta «in servizio fino a…» sotto il nome. Chi non lavora più lì ma ha ancora un turno salvato in quei giorni resta visibile con l'etichetta gialla «non più in servizio: ha ancora turni»: tolto o dato a un'altra quel turno, la riga sparisce. STRAORDINARIO RICALCOLATO. Nei negozi con i giorni caldi lo straordinario «giorno forte» scritto sui turni si ricalcola da solo dopo ogni modifica a mano: turno accorciato, allungato, spostato, tolto, dato a una collega, settimana copiata. Il conto è quello della proposta: le ore della settimana oltre il contratto, a ore e mezz'ore, divise sui turni di sabato, domenica, festivi ed eventi di quella persona. Si ricalcola solo per le persone toccate dalla modifica (in uno spostamento fra due, tutte e due) e solo nella settimana del turno toccato: gli altri turni restano come sono. LO STRAORDINARIO DECISO A MANO NON SI TOCCA: nella finestra del turno il riquadro «Straordinario su questo turno» ha tre scelte. «Lo calcola il sistema» (solo nei giorni forti) lascia fare al ricalcolo. «Nessuno straordinario» toglie lo straordinario da quel turno e basta: al salvataggio gli altri turni della settimana non cambiano, e quando poi modifichi un altro turno il sistema ricalcola lo straordinario sugli altri giorni forti, mai su quello. «Lo decido io» fa scrivere le ore (e il motivo): restano come le hai scritte e il sistema le conta come già assegnate prima di dividere il resto sugli altri turni. Per rimettere un turno al calcolo del sistema scegli «Lo calcola il sistema» e salva. Anche lo straordinario per ricarico o allestimento e quello dei giorni non forti non vengono toccati. Vale per i turni in bozza e per quelli pubblicati, nel piano settimanale e nel piano del mese; casella, colonna «Ore», piano del mese e stampa mostrano lo stesso numero. Sui turni già pubblicati il numero si aggiorna ma il giorno «pubblicato il» della stampa non cambia: resta quello in cui la settimana è stata pubblicata. I turni di un mese chiuso (cedolini arrivati) non si riscrivono mai: se per questo il conto di una settimana a cavallo non torna, il riquadro «Da guardare» dice per chi va controllato a mano. Se il ricalcolo non arriva in fondo (per esempio cade la rete) un avviso rosso dice che lo straordinario non è aggiornato per tutte, e il sistema riprova da solo al salvataggio successivo. PEZZI DI SETTIMANA. Nel piano del mese un pezzo di settimana (per esempio il solo lunedì 30) usa le ore di contratto dell'intera settimana: riceve i turni che servono a coprire il negozio, e le ore che non entrano restano ai giorni del mese dopo. Vale in tutti i negozi: niente turni corti messi solo per usare le ore. Fa eccezione solo un negozio con «ore fino al contratto» accesa, dove il pezzo riceve la sua parte di ore in proporzione."
      },
      {
        "heading": "Turni: passo 1, prepara il mese",
        "body": "Il passo 1 «Prepara il mese» della pagina Turni prepara i turni di un negozio per un mese intero (si cambia mese con le frecce, si parte dal mese prossimo; il mese scelto resta anche cambiando negozio). Il fabbisogno viene dagli ingressi registrati da MODA (report «Statistica Situazione Vendite con Conversion Rate») e dalla soglia di ingressi per addetto: in ogni ora servono gli ingressi attesi diviso la soglia (25 provvisorio, sia nei feriali sia il sabato, la domenica e i festivi; si cambia per negozio in «Fabbisogno e traffico»), sempre con almeno una persona in negozio e mai più delle persone che il negozio ha quel giorno. Con 100 ingressi l'ora servono 4 persone, con 30 una. Il minimo di persone lo danno le fasce di «Fabbisogno e traffico» salvate dalla direzione (per esempio una la mattina e la sera, due nel resto), e MODA aggiunge persone sopra; nei giorni in cui bastano due persone insieme il piano unisce due turni in uno (per esempio 12-16 e 16-20 diventano 12-20) così lavorano due persone invece di tre, se le fasce restano coperte e nessuno supera il contratto. Finché le fasce non sono salvate vale la regola «Sempre almeno due persone in negozio» (accesa di default, si spegne negozio per negozio in «Fabbisogno e traffico»): servono almeno due persone in ogni ora salvo la prima di apertura e l'ultima di chiusura, anche dove il traffico ne chiede una: se le ore non bastano, la seconda persona viene prima del traffico del weekend, e dove manca la riga «In negozio» la segna come personale mancante. Le ore di contratto non cambiano il fabbisogno: quelle che il traffico non chiede restano «ancora da assegnare» e la responsabile HR decide se diventano ferie, permessi o turni. Le ore di contratto libere invece vanno prima dove il negozio è sotto il fabbisogno: alla fine di ogni settimana il piano allunga o sposta i turni di chi ha ancora ore (anche di più ore insieme, non solo mezz'ora alla volta) finché le ore scoperte calano, senza superare il contratto della settimana né i giorni di lavoro. Dove manca ancora la seconda persona delle fasce, il piano prova anche due mosse insieme: sposta (o accorcia) il turno di una persona senza ore libere e allunga quello di una collega che ne ha ancora (per esempio una collega la mattina, una il pomeriggio e chi ha ore libere dalle 12 alle 20), e a parità di copertura sceglie la soluzione che usa meno ore. Alla fine il piano ripassa la settimana: le ore liberate unendo o accorciando i turni tornano dove manca ancora qualcuno, per esempio un turno di 4 ore a chi ne ha ancora nel contratto. Comanda l'orario del negozio: in ogni mezz'ora di apertura c'è almeno una persona con il turno. La pausa ha solo la durata (nessuna fino a 6 ore lavorate comprese, 10 minuti oltre 6, 30 minuti da 8) e nessun orario: ognuna la fa quando il negozio lo permette, in base agli ingressi del momento, quindi nel calcolo chi ha il turno conta in negozio per tutto il turno e la pausa entra solo nelle ore (con 8 ore di lavoro fra entrata e uscita passano 9 ore), e i soli giorni chiusi sono quelli del calendario («Giorni chiusi e orari diversi») e quelli prima della data di apertura del negozio. Per coprire l'orario il piano allunga o sposta i turni, sposta ore dai giorni in cui ci sono già due persone e, solo se il negozio resterebbe vuoto, rinuncia al sabato o alla domenica liberi di quella settimana; poi chiama chi è a chiamata. Un giorno di apertura non resta mai con una persona sola: se succede, il motore dà un turno di almeno 4 ore a un collega (con le sue ore libere, accorciando i suoi turni dove ci sono già due persone, oppure spostando lì un suo turno da un giorno con più persone) e accorcia il turno di chi era da sola; i turni messi a mano non si toccano. Se proprio nessuno può, la riga «In negozio» dice «una persona sola». MODA decide dove servono la seconda e la terza persona: sotto ogni settimana la riga «In negozio» dice per ogni giorno se è coperto (verde), se i turni sono sotto MODA e in quali fasce (giallo, «sotto MODA 3,6 h (fino a 1 persona)» con gli orari; se manca meno di una persona intera la scritta dice quanto, per esempio «sotto MODA 0,46 h (0,2 persone in più) 12-13, 15-16»: le persone che il traffico chiede meno quelle con il turno, mai più di quante ne abbia il negozio; il confronto non arrotonda: se alle 13 il traffico chiede 3,6 persone e ce ne sono 3, manca poco più di mezza persona, non una intera; nei piani creati prima del 29/10/2026 il confronto usa le persone intere e va ricreato) o se resta scoperto (rosso, da sistemare a mano o con uno straordinario). Per ogni giorno si usa la storia dello stesso tipo di giorno nello stesso mese (lun-gio, venerdì, sabato, domenica), e i giorni speciali si riconoscono dal calendario: festivi, Black Friday (l'ultimo venerdì di novembre) e il suo weekend, settimane di Natale, vigilie. Ogni negozio usa la propria storia: il Black Friday di Valmontone vale il suo Black Friday 2025, molto più di un sabato. Un negozio senza storia (per esempio uno appena aperto) usa il traffico del negozio di riferimento scelto in «Fabbisogno e traffico» (Roma Soratte usa quello di Valmontone), e lo tiene finché il suo traffico non copre almeno 6 mesi: un mese o due non dicono niente di Natale e dei saldi; se non ne ha uno, la media degli altri negozi, ora per ora. Gli eventi del negozio («Eventi e giorni speciali», in «Orari e calendario») aggiungono le loro persone in più e tolgono i giorni liberi. In cima alla scheda si sceglie il mese con le frecce e si legge subito lo stato del mese (quale piano vale, quante varianti sono da confrontare, oppure nessun piano). Sotto le schede delle varianti c'è il riquadro «Ore del mese, settimana per settimana», e sotto ancora il calendario: cliccando una scheda cambiano tutti e due. Il riquadro ha quattro righe, per ogni settimana e per il mese: «Ore da contratto» (di tutte le persone del negozio, nessuna ferie tolta; se ci sono ferie o permessi già decisi compare sotto «di cui in ferie o permesso»), «Ore nei turni» (pause escluse), «Ore ancora da assegnare» (ore da contratto né nei turni né in ferie: si mettono in un turno dove i turni sono sotto MODA oppure si danno come ferie o permesso; se i turni superano il contratto la cella dice «oltre», da decidere se straordinario o da togliere) e «Ore sotto MODA» (gli orari in cui in negozio, pause tolte, ci sono meno persone di quelle che chiede il traffico, senza arrotondare: mezza persona che manca per un'ora vale mezz'ora; il traffico chiede persone in base alla soglia di ingressi per addetto, così all'ora di pranzo e la sera la richiesta resta bassa e le pause trovano posto; e le regole dei turni, cioè turno minimo di 4 ore, un turno al giorno e negozio mai vuoto, a volte non permettono di seguirlo; nel calendario la riga «In negozio» dice dove). La settimana con più ore sotto MODA è in rosso pieno: è lì che conviene intervenire. Il pulsante «Prova ore di contratto diverse» apre la simulazione. Le varianti calcolate prima del 28/10/2026 non hanno il dettaglio per settimana: per vederlo vanno tolte e ricreate. Sotto, «Chi lavora» elenca le persone del negozio nel mese con le ore settimanali e, accanto, il riassunto dei loro accordi (per esempio «solo sab e dom» oppure «mar mai · gio 14-20»). Gli accordi si cambiano nella scheda del dipendente, riquadro «Quando lavora e riposi» (lo stesso che si apre in «Persone» nei Turni): nei giorni «Mai» la persona non riceve turni e nei giorni con una fascia il turno sta dentro la fascia, nel piano del mese, nel piano settimanale e nelle simulazioni; il contratto non cambia. Dall'11/11/2026 il piano del mese ha una sola variante, «nessun sabato né domenica liberi», perché nel weekend lavorano tutti: il pulsante è uno solo, «Crea il piano del mese» (dal 30/11/2026 non c'è più «Crea il piano senza ferie»): le ferie approvate entrano sempre e le proposte di ferie nascono sempre. Le varianti a rotazione («un sabato libero», «una domenica libera», «un sabato o una domenica liberi») non si creano più. Nella variante «nessun sabato né domenica liberi» nessuno ha riposo il sabato o la domenica: chi può lavorare ha un turno ogni sabato e ogni domenica, e se il piano gli aveva lasciato libero un giorno del weekend ci sposta uno dei suoi turni feriali della stessa settimana, con le stesse ore, dove mancano più persone (purché il giorno feriale non resti scoperto né con una persona sola). I giorni di riposo cadono così dal lunedì al venerdì. Nelle varianti a rotazione (solo nei piani creati prima dell'11/11/2026) ognuno ha un giorno libero nel mese, quando il negozio lo permette (restano sempre almeno chi apre e chi chiude), e lo ha prima chi ne ha avuti meno nei mesi precedenti. Sotto, il riquadro «Ferie e permessi del mese: prova a spegnerli» elenca persona per persona i giorni di ferie e permesso del mese: cliccando un giorno lo si spegne (barrato) o riaccende, e le ore sotto MODA si ricalcolano subito in ogni variante e nel riquadro delle ore («Senza le ferie spente»). È solo una prova: le richieste di ferie non cambiano, per toglierle davvero si passa da «Ferie e permessi». «Salva come simulazione» salva la prova come simulazione, con la variante consigliata; «Riaccendi tutte» annulla la prova. «Crea il piano del mese» fa la proposta automatica: il calendario calcolato con le ferie approvate di adesso, sempre con le regole e il traffico MODA. Contano solo i giorni approvati (verdi): un giorno chiesto e ancora in sospeso (arancione) riceve un turno normale, un giorno rifiutato (rosso) è un giorno lavorato. Quando un giorno viene approvato dopo la creazione del piano e cade su un turno proposto, all'apertura del piano la settimana si ricalcola da sola. I piani «senza ferie» creati prima restano visibili nel loro gruppo, ma non se ne creano di nuovi. Scelto un calendario, la responsabile HR clicca la casella di una persona e, nel riquadro «Ferie o permesso in questo giorno», inserisce una giornata di ferie (la propone il gestionale, quindi vale le ore settimanali diviso 6), una mezza giornata (metà di quelle ore) o un permesso a ore, scegliendo prima se è «Già approvata» o «Da approvare». Già approvata passa dalla stessa approvazione di Approvazioni ferie e consuma subito il saldo delle ferie; da approvare resta in attesa in Approvazioni ferie. Con la giornata intera il turno di quel giorno si toglie; con la mezza giornata o il permesso il turno resta, da accorciare se serve. Nel calendario senza ferie compaiono solo le ferie e i permessi inseriti dopo averlo creato: quelli già chiesti prima il calendario li ignora e non li mostra (restano visibili nella prova delle ferie e nella proposta con ferie). Le varianti compaiono come schede affiancate, con l'etichetta «Vale questo», «Bozza» o «Simulazione»: il numero grande sono le ore sotto MODA del mese (ore in cui i turni hanno meno persone di quelle che chiede il traffico), sotto il numero le stesse ore divise per settimana con la settimana peggiore in rosso pieno, sotto le ore fatte da chi lavora a chiamata (usate solo per i buchi che restano), gli straordinari e i weekend liberi a testa. Se una variante lascia il negozio senza nessuno, sotto il numero compare in rosso quante ore (le fasce esatte sono nella riga «In negozio»). L'etichetta «consigliata» va alla variante che non lascia mai il negozio vuoto (o lo lascia meno delle altre) e, fra queste, ha meno ore sotto MODA; le schede create prima del 30/10/2026 non hanno il conto delle ore vuote e vanno ricreate. Negli eventi con gli straordinari (per esempio il Black Friday) il piano può superare il contratto, e le ore in più vanno a chi ne ha fatte di meno: fra i modi di coprire meglio il negozio sceglie quello che lascia gli straordinari più bilanciati fra le persone, anche se copre un po' meno alla volta. Cliccando una scheda il mese si apre sotto, settimana per settimana (una tabella per settimana, da lunedì a domenica). Accanto al nome di ognuno, sempre in vista anche su schermi stretti, ci sono le ore della settimana: «35 h di 35 h», cioè il totale della settimana intera (ore lavorate, anche nei giorni dell'altro mese, più ferie, permessi e festivo già pagato, straordinario compreso) sul contratto pieno, con «in linea» in verde, «3 h da assegnare» oppure «3 h in più». Si scrivono solo mezz'ore e ore intere, mai 10 o 20 minuti: con 40 ore di contratto e 5 h 30' di straordinario si legge «45 h 30' di 40 h» e sotto «5 h 30' di straordinario». Nel «Totale» sotto il numero ci sono le note «di cui» (ferie, altro mese, festivo o chiusura già pagate). Si parte sempre dall'orario settimanale intero: ferie, permessi e trasferte della settimana si contano dentro le ore fatte, non si tolgono dal contratto (una persona da 30 ore con 24 ore di ferie e 9,5 ore di turni legge «33,5 di 30 h, 3,5 h in più», e nel «Totale» «di cui 24 h di ferie, permessi o trasferte»). Le stesse ore si leggono anche a destra della domenica, nella colonna «Totale»: per ogni persona in grande il totale della settimana sul contratto («35 h di 35 h»: ore nei turni anche nell'altro mese, straordinario compreso, più ferie, permessi, trasferte e festivo già pagato, solo a mezz'ore), sotto le righe «di cui» (ferie, altro mese, festivo o chiusura), lo straordinario nel riquadro giallo, le ore anticipate e se è in linea, ha ore da assegnare o ore in più; nella riga «In negozio» il totale delle ore nei turni di tutto il negozio in quella settimana, pause escluse. In fondo c'è «Ore del mese, persona per persona», con due numeri e la differenza: ore a settimana, ore da contratto del mese (le ore settimanali valgono sulla settimana intera, da lunedì a domenica, anche quando la settimana sta in due mesi: nei giorni di questo mese va quello che resta dopo le ore già lavorate o in ferie nei giorni dell'altro mese; se l'altro mese non ha ancora turni, i giorni di questo mese prendono la loro quota secondo il traffico, mai più di quanto quei giorni possano contenere con un turno al giorno, e il resto resta all'altro mese. Le ore si riducono per i giorni a negozio chiuso o senza contratto, e si tolgono ferie, permessi e trasferte, con la spiegazione sotto il numero), ferie e permessi con le date (le ferie e i permessi approvati valgono le ore scritte nel piano ferie; solo se mancano, una giornata vale ore settimanali / 6), ore programmate (i turni del piano, senza lo straordinario concordato) e la differenza: «In linea con il contratto», «N h ancora da assegnare» con il motivo, oppure «N h in più del contratto», e allora si decide se sono straordinario (si apre il turno e lo si segna) o se toglierle. Il contratto vale settimana per settimana: le ore che mancano in una settimana non si compensano con quelle in più di un'altra, quindi la differenza del mese somma le settimane a parte e può mostrare insieme ore da assegnare e ore in più («in altre settimane»), con gli stessi numeri che compaiono accanto al nome settimana per settimana. Nelle settimane a cavallo di due mesi il piano può usare, per coprire il negozio, ore della stessa settimana che toccherebbero all'altro mese: compaiono a parte come «ore anticipate» (anche accanto al nome nella settimana), non contano come ore in più né come straordinario, e al piano dell'altro mese ne restano meno. Si anticipano solo le ore che l'altro mese non ha ancora usato: se i giorni dell'altro mese hanno già i loro turni (per esempio il lunedì di fine mese prima), le ore oltre il contratto della settimana intera sono «in più», come nelle settimane normali. Nelle settimane a cavallo il «Totale» è della settimana intera, giorni in grigio compresi («di cui … h nell'altro mese»), e lo stesso vale per le ore da contratto. Un festivo a negozio chiuso vale la sua quota di contratto (il contratto della settimana diviso 6), già pagata, e le ore che restano da fare si portano alla mezz'ora superiore (35 ore: 29 ore e mezza, non 29 ore e 10 minuti), così i turni a mezz'ore tornano senza minuti che avanzano; succede lo stesso nelle settimane con ferie o permessi (il saldo delle ferie non cambia): il Totale lo scrive («h di festivo o chiusura, già pagate») e le ore da assegnare non lo chiedono più, come fa il motore quando calcola lo straordinario. Le ore da contratto di quei giorni si rifanno ogni volta che apri il piano con i turni e le ferie approvate di adesso dei giorni dell'altro mese, anche lavorati in un altro negozio: se il lunedì di fine mese prima viene pubblicato o cambiato dopo la creazione del piano, il conto si aggiorna da solo senza ricalcolare il mese. «Come si calcola il piano» riassume le regole. Chi è responsabile HR, a mese aperto, può cliccare una casella del calendario per mettere, spostare o togliere un turno: nei giorni vuoti compare un «+», e non si apre dove la persona non può lavorare (fuori servizio, negozio chiuso, giorno non disponibile). Un turno si può anche spostare: da computer si trascina la casella su un'altra persona o su un altro giorno della stessa settimana. Se la casella di arrivo è vuota si sceglie «Sposta» (la casella di partenza resta libera) oppure «Metti anche qui» (le due persone lavorano insieme nella stessa fascia); se ha già un turno, «Scambia i turni» oppure «Sostituisci» (resta solo il turno trascinato). Prima di confermare compaiono gli avvisi: la persona è in ferie, in trasferta o fuori dai suoi accordi, supera i giorni di lavoro, oppure il giorno resta con una persona sola o scoperto; non bloccano. Dalla finestra del turno, anche da telefono, il pulsante «Dai a una collega» (sotto «Altro su questo giorno») fa le stesse cose con l'orario scritto in alto, che si può cambiare prima. I turni toccati diventano «messi a mano». Lo stesso si fa nel «Piano settimanale»: si trascina la casella di un turno su un'altra persona o un altro giorno della settimana, oppure si usa «Dai a una collega» dalla finestra del turno. Dalla stessa finestra la responsabile HR sceglie i giorni di riposo: il pulsante «Riposo» e poi «Segna come giorno di riposo» vale per qualunque giorno, non solo il sabato o la domenica della rotazione; se quel giorno c'è un turno, il turno si toglie e le sue ore tornano «ancora da assegnare». La casella diventa verde con la scritta «riposo», e «Togli il riposo» la rende di nuovo disponibile per un turno. Si fa allo stesso modo anche nelle simulazioni. I riposi scelti a mano valgono per il piano aperto: ricreando le varianti si ripartono dalla proposta automatica, e nel conto della rotazione dei weekend liberi contano solo i sabati e le domeniche. Si apre anche il giorno con le ferie: lì «Togli le ferie» le toglie (il giorno passa a «respinto» con il motivo «Tolte dal piano del mese», come una decisione di Approvazioni ferie, così il saldo torna a posto e lo storico resta; se la richiesta ha altri giorni ancora da decidere si toglie da Approvazioni ferie). Sotto le scelte dello straordinario la finestra mostra, per la settimana del turno, le ore ordinarie programmate contro quelle di contratto e lo straordinario (quanto su questo turno e quanto sugli altri), e dice se si è in linea, quante ore sono ancora da assegnare o quante sono oltre il contratto senza essere straordinario. Se con la dipendente si concordano ore in più, nel riquadro «Straordinario su questo turno» si sceglie «Lo decido io» e si indica quante ore del turno lo sono: allungando un turno esistente (per esempio da 12-16 a 12-17) il gestionale propone solo le ore aggiunte (1 ora), e il resto del turno resta ordinario; per un turno nuovo propone tutte le sue ore. Il numero si può correggere. In ogni casella del piano del mese ci sono entrata e uscita, sotto le ore lavorate e la pausa (per esempio «8 h · pausa 30'»), anche nei giorni dell'altro mese. Il turno compare in giallo con le ore di straordinario («1 straord.» oppure «straord.» se lo è tutto), lo straordinario si conta a parte e non copre le ore da contratto mancanti. Il riepilogo «Ore del mese» si aggiorna subito: un turno aggiunto riduce le ore che mancano, uno tolto le fa crescere, e sotto le ore programmate compare lo straordinario concordato. I numeri della scheda della variante (ore sotto MODA, a chiamata) restano quelli del calcolo. Il piano mette nei turni solo le ore che il traffico chiede (turno massimo nei feriali 8 ore lavorate più 30 minuti di pausa, il sabato, la domenica, i festivi e i giorni speciali 9 ore e mezza lavorate più 30 minuti, cioè 10 ore di presenza, con la pausa dentro l'orario). I riposi si distribuiscono il più pari possibile: dove il negozio chiede almeno 2 riposi a testa, chi resta con meno passa un suo turno a una collega che quel giorno non lavora, se questo non rompe altre regole; chi è in ferie quella settimana cede i riposi alle colleghe. Il piano creato dal sistema non lascia mai il negozio scoperto: se le ore di contratto non bastano a coprire l'orario, l'ultima mezz'ora vuota la copre anche con lo straordinario (mai togliendo il riposo di legge); l'avviso «scoperto» compare solo dopo una modifica a mano. Nelle settimane a cavallo di due mesi la tabella mostra la settimana intera: i giorni dell'altro mese sono in grigio, con i turni che valgono, contano nelle ore della settimana e si cambiano dal piano di quel mese. Dopo un turno messo a mano in un giorno dell'altro mese i numeri del piano si aggiornano con «Ricalcola il mese» (: le ore di contratto in più non diventano turni automatici ma restano «ancora da assegnare». Se restano ancora ore non usate (almeno un'ora), accanto alla persona compaiono due pulsanti. «Dove metterle» calcola sul traffico MODA del negozio le finestre migliori del mese per quella persona: i giorni in cui può lavorare e non ha un turno, con l'orario in cui gli ingressi attesi per persona già in negozio sono più alti (il Black Friday e gli altri giorni di punta escono da soli, perché hanno più traffico), lunghe quanto le ore che restano, mai meno di 4 ore. Il contratto vale settimana per settimana: si propongono solo giorni delle settimane in cui la persona ha ancora ore di contratto (e giorni di lavoro), e la finestra non supera mai le ore che restano in quella settimana, così aggiungerla non fa comparire ore in più; sopra le proposte si leggono le ore che restano settimana per settimana. Se dove restano ore sono meno del turno minimo, non compare nessuna proposta: quelle ore si danno come ferie o permesso, oppure si allunga un turno che c'è già. Per ognuna si sceglie «Aggiungi come ore di contratto», che riduce le ore non usate del mese, oppure «Aggiungi come straordinario», che si conta a parte; il turno entra in bozza e si può spostare cliccando la casella. «Proponi ferie per N h»: il gestionale mette le ore nella settimana in cui mancano, con giornate intere di ferie (ore settimanali diviso sei, la regola delle ferie proposte dal gestionale nei negozi) nei feriali in cui la persona non lavora e un permesso a ore per il resto, e le mostra prima di inviarle. Non usa mai il riposo: una giornata va in un giorno libero solo se nella settimana ne resta un altro senza turno e senza ferie, e i giorni di riposo preferito vengono per ultimi. Se la persona lavora già sei giorni, le ore diventano un permesso a ore in un giorno in cui lavora, e il turno resta com'è. La proposta diventa una richiesta di ferie «in attesa» con il titolo «Proposta dal piano del mese»: si approva o si respinge in Approvazioni ferie dopo averne parlato con la dipendente, e le ore escono dal saldo solo se approvata. Nel riepilogo le ore da lavorare tengono già conto delle ferie e dei permessi di adesso, quindi una proposta inviata abbassa subito le ore non usate. Il primo piano creato per un mese diventa da solo quello che vale, se quel mese non ha già turni fatti dal piano settimanale; altrimenti resta in bozza e lo sceglie la responsabile HR («Scegli questo»). Gli altri piani restano bozze. Ogni scheda ha il cestino: bozze e simulazioni si tolgono sempre, anche se i loro turni sono stati spostati, messi a mano o segnati come straordinario; il piano che vale lo può togliere la responsabile HR finché nessun turno è pubblicato al negozio. Con turni già pubblicati il piano non si toglie: si cambiano i turni dal calendario. Un mese chiuso dai cedolini non si tocca. Il piano scelto si pubblica con «Pubblica il mese» e nel «Piano settimanale» si vedono i suoi turni, con la durata delle pause e la copertura ora per ora. Un piano con turni pubblicati non si toglie: per rifarlo si apre e si preme «Ritira la pubblicazione», che riporta in bozza i turni pubblicati da oggi in poi (spariscono dall'app e le persone ricevono l'avviso che il turno è tolto; i giorni già passati restano pubblicati per le timbrature, e ogni turno ritirato resta nel registro dei turni pubblicati tolti). Dopo si possono cambiare e ripubblicare. Se il piano è di un mese che deve ancora cominciare si può anche togliere con il cestino e crearlo di nuovo; nel mese in corso i giorni passati restano pubblicati, quindi il piano non si toglie e i giorni da oggi in poi si rifanno con «Ricalcola il mese» o dal calendario. BLOCCARE UNA SETTIMANA. In testa a ogni settimana del piano il pulsante «Blocca la settimana» la ferma com'è: «Ricalcola il mese» e i ricalcoli automatici (per esempio dopo una ferie approvata) rifanno solo le altre settimane, contando i turni di quella bloccata come fissi, anche quelli proposti dal sistema; nella settimana bloccata le proposte di ferie del sistema restano come sono e non ne nascono di nuove, e una proposta non ci entra né ne esce; le proposte che restano lì contano nella quota di ferie della persona, quindi il ricalcolo non le ripropone altrove. I turni si possono sempre cambiare a mano. La settimana bloccata ha il segno «bloccata» accanto al titolo; «Sblocca la settimana» la rimette nel ricalcolo. Il blocco resta anche se togli il piano: prima di toglierlo il gestionale salva i turni della settimana bloccata così come sono in quel momento (anche quelli cambiati a mano), e quando ricrei il piano dello stesso mese la settimana torna uguale, turno per turno, e resta bloccata; il motore rifà solo le altre settimane. Tornano anche i riposi scelti in quella settimana (anche quelli messi a mano) e le proposte di ferie del sistema ancora da decidere; quelle delle altre settimane spariscono con il piano tolto e il piano nuovo ne fa di nuove. Sbloccandola, il salvataggio sparisce. Il salvataggio è del negozio e del mese: se per lo stesso mese si crea un altro piano, anche lui riparte dalla settimana bloccata. Quando per quel mese arrivano i cedolini dello studio, il mese si chiude: piani e turni non si modificano più e restano per la riprova con le ore del cedolino. Il pulsante «Simulazione» serve a provare, per esempio con la responsabile HR, ore di contratto diverse senza toccare l'organico: per ogni persona si scrivono le ore a settimana da provare (vuoto = come oggi, anche per chi è a chiamata), si può segnare chi lavora solo sabato e domenica, e per ognuno si scrive quante ore di straordinario può fare a settimana (vuoto = non ne fa, perché non tutti sono disponibili; «Metti a tutti» riempie la colonna con lo stesso numero). Con «Aggiungi una persona nuova» si prova anche personale che non c'è ancora: nome, ore a settimana (vuoto = a chiamata), da che giorno, se solo sabato e domenica e quanti straordinari può fare; esiste solo nella simulazione e nel mese compare in viola. La simulazione segue le stesse regole dei piani veri: il fabbisogno viene dagli ingressi MODA del negozio e dalla soglia di ingressi per addetto, e le ore di chi c'è, con quelle scritte nella simulazione, lo coprono fin dove arrivano, sempre con almeno una persona, turno minimo di 4 ore, pause e giorni di lavoro; prima si usano le ore di contratto, poi chi è a chiamata, poi gli straordinari di chi li può fare, solo dove manca copertura e mai oltre le ore indicate. Compare nella tabella con la scritta «simulazione» accanto alle altre varianti: gli straordinari si leggono in totale per il negozio nella colonna «Straordinari» e persona per persona nel dettaglio del mese, sotto le ore. Aprendo un piano, la fascia in alto dice se è il piano che vale (verde, scelto dall'HR), una bozza da confrontare (gialla) o una simulazione (viola). Ogni casella mostra l'orario del turno e le ore lavorate (blu pieno se pubblicato, chiaro se in bozza), «libero» per il sabato o la domenica liberi, ferie e permessi in giallo, «non disponibile» nei giorni in cui la persona non lavora e «non in servizio» quando non è in quel negozio. Una simulazione non si sceglie e i suoi turni non si pubblicano (lo blocca anche il database): quando le ore sono decise si registra il cambio di contratto e si crea il piano vero."
      },
      {
        "heading": "Turni: il giro del piano con la referente (dal 03/12/2026)",
        "body": "Quando un piano del mese è quello che vale (scelto), sotto lo stato del piano compare il riquadro «Giro con la referente». Chi è nell'elenco HR lo manda al negozio con «Manda al negozio», con una nota facoltativa: il riquadro dice per referente e vice se entrano con il loro profilo del gestionale (in quel caso senza PIN) o se hanno già il PIN (si crea in Dipendenti, Presenze, App del dipendente), e avvisa se la mail non avrebbe nessuno a cui arrivare. Parte una mail all'account del negozio e al profilo personale di referente e vice. Da quel momento i turni di quel piano non si cambiano, né da qui né dal piano settimanale, il piano non si toglie e non se ne sceglie un altro, e «Pubblica il mese» non compare: la referente o la vice li guarda nella pagina «Turni del negozio», dal suo profilo del gestionale senza PIN oppure dal computer del negozio con il suo PIN, cambia quello che serve su una copia e lo rinvia. Al rinvio arriva una mail all'elenco HR con il link che apre proprio quel negozio e quel mese; in più, finché il piano aspetta la decisione, a chi è nell'elenco HR compare in cima a ogni pagina una riga arancione «Da decidere: … ha rinviato i turni di …» con «Apri il piano», e sulla voce «Dipendenti» della barra laterale un pallino rosso con il numero di piani da decidere (in prova solo a chi l'ha mandata). Il mese del piano è il riquadro blu in alto con il calendario: le frecce lo cambiano, e il titolo del riquadro del giro ripete il mese. Su un mese chiuso (sono già arrivate le buste paga) il riquadro è grigio con il lucchetto e nel giro compare «Mese chiuso»: non si approva, non si rifiuta e non si manda niente, si può solo ritirare il giro; un giro di un mese chiuso non accende più la riga né il pallino. Nel riquadro il mese si vede settimana per settimana: le settimane senza modifiche né proposte una volta sola, con il bordo verde; per ogni settimana con modifiche o con ferie e permessi proposti, sopra la settimana come l'ha mandata l'azienda e sotto la stessa con le modifiche della referente, ogni giorno cambiato riquadrato in rosso, e subito sotto le sue modifiche con il turno di prima, quello nuovo e il perché scritto dalla referente. Le segnalazioni stanno dentro la settimana disegnata: sul giorno della persona (riposo preferito, turno corto o lungo, ferie), nella colonna Ore (straordinario, ore che mancano al contratto, riposi) e nella riga «In negozio» (sotto MODA con orari, negozio senza nessuno, una persona sola, apertura e chiusura). Per ogni modifica si sceglie «Approva» o «Rifiuta» (o tutte insieme); gli avvisi si leggono dentro le settimane, non c'è un elenco a parte. In ogni casella ci sono entrata e uscita, sotto le ore lavorate e la pausa (per esempio «8 h · pausa 30'»), anche nei giorni dell'altro mese. «Conferma e rimanda al negozio» si accende quando ogni modifica e ogni proposta ha la sua decisione: finché ne manca una, sotto il pulsante c'è scritto quali mancano (persona e giorno). Se con le modifiche approvate una settimana non torna con le ore di contratto, un riquadro rosso lo dice prima di rimandare. Se invece approvi alcune modifiche e ne rifiuti altre, e da questo miscuglio nasce qualcosa che le settimane non mostrano (per esempio un giorno scoperto o con una persona sola), un riquadro giallo elenca solo quello: solo problemi da sistemare (negozio scoperto, una persona sola, nessun riposo, ferie con un turno), mai uno straordinario o un sotto MODA che cambia di numero. Le ferie e i permessi proposti dalla referente stanno dentro la loro settimana (dal 23/12/2026; prima erano in un riquadro in fondo alla pagina): la settimana che ne ha uno non è più «verde» ma ha il bordo rosso e il titolo con quante modifiche e quante proposte contiene, il giorno della persona è riquadrato con scritto «ferie proposte», «mezza giornata di ferie proposta» o «permesso … proposto», e subito sotto la settimana per ognuno ci sono persona, giorno, ore e perché, con «Approva» o «Rifiuta» (anche «Approva tutte» e «Rifiuta tutte» valgono per loro); il piano si rimanda solo quando ogni modifica e ogni proposta ha la sua decisione. Approvata, la proposta diventa una richiesta di ferie approvata con la stessa approvazione di Approvazioni ferie (stessa scala di chi approva): scala il saldo, il permesso prima dalle ex festività e poi dai ROL, la ferie dalle ferie, e la giornata di ferie toglie il turno del giorno dal piano. Se una proposta non si può approvare (per esempio responsabile e vice in ferie lo stesso lunedì, quel giorno ha già una ferie o un permesso in Approvazioni ferie, oppure è una richiesta che chi decide non può decidere secondo la scala) la conferma si ferma e dice quale: la si rifiuta o la si sistema in Approvazioni ferie. Rifiutata, non lascia niente. In una prova la decisione si registra e basta, nessuna ferie vera nasce. Se con quello che approvi le ore di una settimana non tornano con il contratto compare un riquadro rosso: le ore che mancano vanno in un turno oppure in un permesso, che dopo la decisione si inserisce dal giorno del piano («Ferie o permesso»). Lo stesso controllo si fa prima di mandare il piano al negozio: se una settimana non torna, prima dell'invio compare l'elenco con «Torno a sistemare» o «Manda lo stesso». «Conferma e rimanda al negozio» scrive le approvate sui turni del piano come modifiche a mano (un turno tolto si annulla, non si cancella), ricalcola lo straordinario dei giorni forti di quelle persone e settimane e rimanda il piano alla referente, che lo pubblica: tutto il mese o una settimana alla volta. Le rifiutate restano come le aveva fatte l'azienda. «Ritira il giro» ferma il giro in qualunque momento e i turni tornano modificabili da qui. Il giro vale per ogni negozio con una referente o una vice, Sede compresa. Per provarlo senza toccare niente di vero si spunta «È una prova: niente di vero cambia» e si sceglie chi fa la referente nella prova, poi «Manda la prova». Dal 21/12/2026 si può scegliere anche il profilo di una persona dell'elenco HR (tranne sé stessi): quella persona apre «Turni del negozio» con il suo accesso, senza PIN, vede la riga blu «Prova, da guardare» in cima alle pagine e riceve lei le mail «[PROVA] per la referente»; nessun altro riceve niente. Con un account di cassa invece: la prova la vede solo quell'account (il computer del negozio no, se scegli un accesso diverso dal suo), le mail arrivano solo a chi l'ha mandata, con «[PROVA] per la referente» o «[PROVA] per l'azienda» nell'oggetto (quella per la referente si apre sul computer del negozio con l'account di cassa di prova, quella per l'azienda con il proprio account), i turni del piano restano modificabili, approvare non cambia i turni e «Pubblica» dal negozio conta soltanto i turni che uscirebbero. Una prova e un giro vero non stanno mai aperti insieme nello stesso negozio: la prova si manda quando il giro vero è chiuso o ritirato, e prima di mandare il giro vero si ritira la prova."
      },
      {
        "heading": "Turni: passo 2, sistema la settimana",
        "body": "Il passo 2 «Sistema la settimana» della pagina Turni mostra la settimana del negozio scelto in alto: una riga per persona, una colonna per giorno con gli orari del negozio. Le persone vengono dall'organico di oggi: chi è assente, ha il contratto scaduto, non è ancora assunto, lavora in un altro negozio o non è disponibile quel giorno (i giorni in cui ognuno può lavorare si scelgono in «Chi lavora» del Piano del mese) compare in grigio con il motivo, e anche chi ha ferie chieste o approvate per l'intera giornata (le richieste ancora in attesa contano già: se poi vengono respinte, al ricalcolo la persona torna disponibile). Su una settimana ancora vuota compare anche «Copia la settimana prima»: rimette gli stessi turni della settimana precedente (stessa persona, stesso giorno della settimana, stessi orari e pause), in bozza e come turni messi a mano, da ritoccare e poi pubblicare. Salta chi quel giorno non c'è (ferie, fuori servizio, giorni esclusi negli accordi), i giorni chiusi e gli orari fuori dall'apertura del giorno, e un messaggio dice quanti turni ha copiato e quanti no. «Proponi i turni» (o «Rifai la proposta») costruisce la settimana dagli orari, dal fabbisogno, dalle regole del negozio e dalle ore di contratto di ciascuno. Il fabbisogno viene dal traffico MODA, come nel piano del mese: in ogni ora servono gli ingressi attesi per quel tipo di giorno e quel mese diviso la soglia di ingressi per addetto del negozio (25 provvisorio), sempre con almeno una persona (due salvo la prima e l'ultima ora, se nelle regole del negozio è accesa «Sempre almeno due persone in negozio») e mai più delle persone disponibili quel giorno, più le persone in più di eventi e giorni speciali; un riquadro grigio sopra la settimana dice da dove viene il traffico. Il fabbisogno di «Fabbisogno e traffico» vale solo per un negozio senza traffico (né suo, né del negozio di riferimento, né la media degli altri). La proposta copre prima i buchi più grandi, dando il turno a chi ha più ore libere, e non supera mai le ore di contratto né i giorni di lavoro consentiti. Il ricalcolo rifà solo le proposte in bozza: i turni messi a mano e quelli pubblicati restano. Si clicca su una casella per mettere, spostare o togliere un turno: diventa «messo a mano» e il ricalcolo non lo cambia più. Ogni casella si apre, anche quelle con scritto «riposo»: lì si scrive l'orario e si salva per dare un turno; in una casella con un turno, sotto «Altro su questo giorno», il pulsante «Riposo» toglie il turno e nel piano del mese segna anche il giorno di riposo («Togli il turno» dove il riposo non si segna). Ferie o permesso, trasferta e passaggio a una collega stanno sotto gli stessi pulsanti e si aprono solo quando servono; «Salva» e «Annulla» restano sempre visibili in fondo alla finestra. Dopo «Salva» la finestra si chiude quando la tabella è già aggiornata: il salvataggio si fa una volta sola. La pausa non è lavoro e non si paga: nessuna fino a 6 ore di lavoro comprese, 30 minuti oltre le 6 ore, anche oltre le 8 (così in tutti i negozi dal 25/11/2026; le durate sono in «Regole dei turni»), in aggiunta alle ore (10-16 sono 6 ore di lavoro senza pausa, 10-18 sono 7 ore e mezza e 30 minuti, 10-19 sono 8 ore e mezza e 30 minuti). Compilando inizio e fine, la pausa si calcola da sola (la finestra scrive sotto l'orario le ore di lavoro e la pausa; «cambia la pausa» apre il campo per allungarla), e uscendo dal campo il turno si allunga se serve: 12-18 resta com'è (6 ore di lavoro, nessuna pausa); 10-16:30 non torna (6 ore e mezza di lavoro vogliono mezz'ora) e diventa 10-17; 8 ore di lavoro vogliono 8 ore e mezza di presenza, quindi 10-18:30; 10-20 sono 9 ore e mezza di lavoro e 30 minuti di pausa. Se il negozio chiude, invece della fine si anticipa l'inizio (13:30-20 diventa 13-20), e la finestra dice cosa ha cambiato. Una pausa più lunga scritta a mano resta; una più corta non vale: la finestra lo segnala e conta comunque quella minima, così un turno non diventa mai lavoro o straordinario in più. Nelle caselle dei turni c'è solo l'orario: la pausa non è scritta e si vede aprendo il turno. Non ha un orario: si fa quando il negozio lo permette, a discrezione di chi lavora, in base agli ingressi del momento. Per questo chi ha il turno conta in negozio per tutto il turno. La riga «Copertura» dice per ogni giorno se il fabbisogno è coperto o in quale fascia manca qualcuno; la colonna «Ore» confronta le ore pianificate con quelle di contratto. «Pubblica la settimana» rende definitivi i turni in bozza. Un turno pubblicato non si cancella: si annulla oppure si toglie dalla pubblicazione. Ogni volta che succede resta scritto nel riquadro «Turni pubblicati cambiati o tolti in questa settimana», sotto la settimana: la persona, il giorno e l'orario com'erano, se è stato annullato (con il motivo), tolto dalla pubblicazione o cancellato, chi lo ha fatto e quando. Ci finiscono anche i turni pubblicati a cui si cambia orario, giorno o persona, con l'orario di prima e quello nuovo. Il registro non si modifica e le bozze non compaiono; il riquadro si vede solo se in quella settimana c'è almeno un turno pubblicato cambiato o tolto. LA DIPENDENTE LO SA DA SOLA: ogni turno pubblicato che arriva, cambia o viene tolto (da oggi in poi) le arriva nell'app, anche dal computer, nel riquadro «Novità sul tuo orario» della scheda Turni, con un pallino sulla scheda e un avviso nella scheda Oggi finché non preme «Ho visto»; sul telefono con l'app New Zago degli store riceve anche la notifica, che apre la scheda Turni. Le modifiche fatte di seguito partono in un messaggio solo un paio di minuti dopo l'ultima, e pubblicare una settimana manda un messaggio solo («Il tuo orario è pronto» quando i turni nuovi sono almeno tre). Un turno tolto aspetta 15 minuti: se ritiri la settimana per correggerla e la ripubblichi uguale, alla persona non arriva niente. I turni in bozza non mandano niente. Le persone a chiamata, senza orario fisso, restano fuori dalla proposta e si mettono a mano. Senza gli orari del negozio la proposta non parte; senza traffico MODA e senza fabbisogno distribuisce le ore di contratto ma non può dire se bastano. La colonna Ore mostra le ore nei turni su quelle dovute nella settimana: il contratto meno i festivi a negozio chiuso (già pagati), le ferie, i permessi e le trasferte, portato alla mezz'ora superiore, con lo stesso conto del piano del mese. Per esempio 35 ore con un festivo chiuso diventano 29 ore e mezza. Sotto il totale sono scritte le ore di festivo e quelle di ferie. Chi è assunto o finisce a metà settimana ha solo le ore dei giorni in cui è in servizio, e la riga lo scrive."
      },
      {
        "heading": "Turni: le sei impostazioni del negozio",
        "body": "Subito sotto i tre passi della pagina Turni ci sono le sei impostazioni del negozio (dal 01/12/2026, al posto dei pulsanti di prima e delle otto schede di «Regole e orari»; dal 02/12/2026 in alto, prima stavano in fondo): Orari e calendario, Fabbisogno e traffico, Regole dei turni, Persone, Ferie del negozio, Servizi e trasferte. Ognuna ha il suo indirizzo (/dipendenti/turni/orari, /fabbisogno, /regole, /persone, /ferie, /servizi; i vecchi /eventi, /traffico e /trasferte portano all'impostazione nuova). Tutte sono fatte allo stesso modo: blocchi colorati e numerati, e nell'intestazione di ogni blocco un'etichetta dice come si salva. «si salva subito» vale per gli elenchi (giorni chiusi, eventi, stagioni, calendario delle consegne, trasferte, referente e vice): ogni riga si salva appena la aggiungi o la togli. «si salva con «Salva»» vale per i moduli (orario, fasce, regole, chi approva, servizi, quando lavora ogni persona): in fondo allo schermo c'è sempre una sola barra con il pulsante «Salva»: grigia e spenta con «Nessuna modifica da salvare» finché non cambi niente, gialla e accesa appena cambi qualcosa, con scritto «Modifiche non salvate per <negozio>» e l'elenco di cosa è cambiato; un clic salva tutto. Non ci sono altri pulsanti «Salva» in mezzo alla pagina. «vale per più negozi» segna i blocchi che non riguardano solo il negozio scelto (trasferte, traffico MODA). Passando da Orari e calendario, Fabbisogno e traffico, Regole dei turni e Ferie del negozio le modifiche non salvate restano lì; uscendo verso un passo, un'altra impostazione o un altro negozio con modifiche aperte la pagina chiede cosa fare, con tre pulsanti: «Resta qui», «Esci senza salvare» (le modifiche si perdono) e «Salva e continua». ORARI E CALENDARIO. Blocco 1, Orario del negozio: apertura e chiusura giorno per giorno («Lunedì su tutti» copia il lunedì). Blocco 2, Giorni chiusi e orari diversi (Natale, vigilie). Un giorno nuovo si segna con «Aggiungi»: sotto c'è «In quali negozi», con il negozio scelto già acceso, il pulsante «Tutti i negozi» e una casella per ogni negozio, sempre visibili, così si sceglie dove vale (per esempio tutti tranne la Sede). Ogni giorno in elenco dice in quali altri negozi è segnato; il cestino lo toglie solo dal negozio scelto. L'elenco mostra solo i giorni da oggi in avanti: una data già passata o con l'anno incompleto non si salva e la pagina dice di controllarla; a ogni giorno aggiunto compare la conferma con data, orario e negozio. Un negozio che chiude a pranzo (per esempio 10-13 e 15:30-19) clicca «chiude a metà giornata» sotto il giorno e scrive «chiuso dalle» e «alle»; «orario continuato» toglie la chiusura. Nella chiusura il negozio non chiede persone, nessun turno comincia o finisce lì dentro, e chi lavora la mattina e il pomeriggio la conta come pausa non pagata: 10-19 con la chiusura dalle 13 alle 15:30 sono 6 ore e mezza di lavoro. Vale anche per i turni scritti a mano. Un giorno speciale con un orario suo vale al posto della settimana tipo, chiusura compresa. Blocco 3, «Eventi e giorni speciali»: tutti gli eventi del negozio, anche quelli di più negozi (vedi «Turni: giorni speciali e periodi speciali del negozio»). FABBISOGNO E TRAFFICO. Persone in negozio: il minimo di persone fascia per fascia; dove gli ingressi MODA chiedono di più, le persone aumentano. Si sceglie il giorno (i feriali insieme finché sono uguali, oppure giorno per giorno), ogni fascia è una riga con dalle, alle e le persone con i tasti meno e più, «Togli» la elimina, «Aggiungi una fascia» ne crea una che parte dove finisce l'ultima, «Copia da…» prende le fasce di un altro giorno; la barra colorata mostra la giornata e segna in giallo le ore rimaste senza fascia. Le persone per fascia le cambia solo la direzione (profilo Super Advisor); gli altri le vedono. Nella stessa impostazione: gli ingressi MODA per addetto all'ora e il negozio da cui prendere gli ingressi se questo non ne ha di suoi. C'è anche la regola «Senza fasce salvate: sempre almeno due persone, salvo la prima e l'ultima ora», il conto delle ore da coprire in una settimana tipo confrontate con le ore di contratto e, sotto, la tabella del traffico MODA (vedi «Turni: traffico MODA»). «Proponi dai dati» compare solo in un negozio nuovo, dentro il blocco ancora vuoto (l'orario in Orari e calendario, le fasce qui): stima orario e fasce dalle chiusure di cassa e dalle ore di contratto, poi si controlla e si salva. Il pulsante «Stima i negozi vuoti dai dati», che c'era in cima a queste due impostazioni, non c'è più dal 02/12/2026: tutti i negozi hanno già orario e fasce scritti a mano. REGOLE DEI TURNI. Durata dei turni e straordinari: turno più corto e più lungo, giorni di lavoro a settimana, straordinari divisi in parti uguali, ore fino al contratto. Pause: fino a quante ore non c'è pausa, i minuti della pausa corta e di quella lunga, e se la pausa corta si toglie dalle ore oppure si timbra soltanto. Riposi: quanti riposi a settimana a testa (mai meno di uno, per legge) e, dove il database lo prevede, «Il lunedì lavorano al massimo due persone» (coppia diversa da un lunedì al successivo, sempre con referente o vice referente); i giorni di ogni persona (quando lavora e i giorni liberi preferiti) stanno in «Persone». Giorni caldi (dove il database li prevede): sabato, domenica, festivi e giorni di evento; si accendono per negozio e si sceglie se lavorano tutte, se sono ammessi gli straordinari, se festivi e giorni speciali usano le fasce del sabato o della domenica, se referente e vice referente fanno a turno apertura e chiusura e se chi apre resta un numero fisso di ore (interruttore accanto a «Chi apre resta (ore)», spento di partenza in ogni negozio, anche nei nuovi: acceso vale il numero scritto, 9 se non se ne scrive un altro; spento chi apre entra all'apertura e quanto resta lo decidono fasce, ingressi MODA e contratto). FERIE DEL NEGOZIO. Chi approva e quando si chiedono: vedi «Turni: ferie e permessi del negozio»; il pulsante è «Salva». Stagioni per le ferie: periodi di bassa e di alta stagione del negozio, con date di inizio e di fine (anche pezzi di mese) e una nota; ogni periodo si salva subito con «Aggiungi il periodo» e si toglie con «togli». In bassa stagione il piano del mese propone le ferie che le persone non hanno chiesto (solo ferie, mai permessi), per smaltire il residuo dello studio paghe e il maturato; in alta stagione e fuori dai periodi non le propone, e senza nessun periodo di bassa stagione non propone niente; se un giorno è sia in un periodo di bassa sia in uno di alta, vale l'alta. PERSONE e SERVIZI E TRASFERTE: vedi «Turni: persone (quando lavora ognuno)», «Turni: servizi negozi (scarico merce e pulizie)» e «Turni: trasferte». Le scelte che il database di un'azienda non prevede ancora non compaiono."
      },
      {
        "heading": "Turni: persone (quando lavora ognuno)",
        "body": "«Persone», fra le impostazioni della pagina Turni, ha la referente e la vice referente del negozio (l'unico posto in cui si scelgono) e il riquadro «Quando lavora e giorni di riposo», con una riga per persona. Chiusa, la riga dice in breve quando lavora (per esempio «solo mer, ven, sab e dom · anche festivi») e i giorni liberi («libero preferito mar, sab · mai libero ven»). Aperta, mostra lo stesso riquadro della scheda dipendente, «Quando lavora e riposi»: diviso in tre blocchi colorati: «Quando lavora» (una riga per giorno con Sempre, Solo in certe ore, Mai, e le spunte di festivi e giorni speciali), «Giorno libero preferito» (le caselle da lunedì a domenica dei giorni che preferisce liberi, sabato e domenica compresi, e di quelli in cui non vuole mai essere libera) e «Accordo e validità», e il controllo delle ore di contratto. Qui nella pagina Turni non c'è un «Salva» per persona: chi cambi compare con il suo nome nella barra gialla in fondo allo schermo, che salva tutte le persone cambiate insieme. Si possono aprire più persone insieme. I giorni di lavoro li cambia solo chi è HR, i giorni liberi preferiti chi tiene l'organico. Il giorno preferito è una richiesta, non un obbligo: più persone dello stesso negozio possono chiedere lo stesso giorno. Il sistema rispetta i feriali preferiti il più possibile; se i turni non permettono di darlo a tutte, le persone che lo chiedono girano fra loro (la volta dopo ha la precedenza chi lo ha avuto meno nelle ultime settimane) e chi quel giorno lavora compare fra le cose da guardare; sabato e domenica preferiti non li propone mai da solo, li vede chi fa i turni. Le impostazioni della pagina Turni sono divise in blocchi colorati e numerati, con il bordo pieno, così ogni parte si distingue dalle altre. Quanti riposi a testa si decide in «Regole dei turni»."
      },
      {
        "heading": "Turni: giorni speciali e periodi speciali del negozio",
        "body": "In «Orari e calendario», nel riquadro «Eventi e giorni speciali» sotto l'orario, si vedono e si creano gli eventi del negozio, anche quelli che valgono per più negozi. «Nuovo evento» apre una finestra in quattro passi. 1 Cosa e quando: giorno singolo oppure periodo, il nome, le date e in quali negozi vale (si parte dal solo negozio scelto; «Tutti i negozi» oppure le caselle negozio per negozio); se un altro evento tocca gli stessi giorni dello stesso negozio la finestra lo dice e non va avanti. Un giorno singolo finisce qui: vale come un sabato (persone per fascia del sabato con gli ingressi MODA sopra, regole dei giorni caldi). 2 Controllo MODA, solo per i periodi: il sistema guarda gli ingressi dello stesso periodo dell'anno prima, con tre giorni di margine prima e dopo, e li mette accanto agli stessi giorni delle tre settimane prima e delle tre dopo; dice se il periodo è stato sopra la media e, se i giorni più forti dell'anno prima sono caduti un po' prima o un po' dopo, propone di spostare le date. Un negozio senza ingressi suoi, o con meno di 6 mesi di ingressi suoi, usa quelli del suo negozio di riferimento. 3 Le regole: si parte «come un sabato», «come la domenica», copiando un altro periodo (anche di un altro negozio) oppure scrivendole lì; poi si cambiano una per una: orario del negozio nel periodo, persone per fascia (solo la direzione), ingressi MODA sopra le fasce, lavorano tutte, straordinari ammessi, apertura e chiusura fra referente e vice referente, richieste di ferie e di permesso, riposi minimi (mai meno di uno). 4 Conferma: il riepilogo e il salvataggio. Le regole valgono dalla prossima proposta dei turni: quelli già pubblicati non cambiano. Ferie e permessi si decidono separati: in quei giorni dall'app si chiede solo quello che resta acceso. Quello che è spento passa solo come eccezione, se in «Ferie del negozio» il negozio ha scritto chi approva le eccezioni; altrimenti la richiesta è rifiutata con il motivo. Un giorno speciale singolo non ha voci sue: per ferie e permessi segue la riga «Festivi e giorni speciali» di «Ferie del negozio», e resta bloccato se il negozio non l'ha salvata. Dove il database non ha ancora le regole di ferie e permessi per negozio, vale la regola di prima: se una delle due voci è spenta, in quei giorni dall'app non si chiedono né ferie né permessi. Gli eventi che valgono per più negozi insieme si creano con «Nuovo evento» dello stesso blocco, scegliendo i negozi in «In quali negozi». Dove il database non ha ancora queste colonne, la finestra «Nuovo» non compare e gli eventi si inseriscono come prima."
      },
      {
        "heading": "Turni: circolari dei village (calendario promozionale e allestimenti)",
        "body": "In «Orari e calendario», in cima al riquadro «Eventi e giorni speciali», c'è la zona «Circolare del village». Si trascina il PDF della circolare con il calendario promozionale (va bene anche una scansione) oppure si preme «Scegli il PDF»; se ne possono mettere più di uno, si lavorano uno alla volta. Il gestionale legge il nome del village e lo abbina al negozio da solo: la circolare di Valdichiana Designer Village va su Valdichiana anche se in quel momento stai guardando un altro negozio, e la pagina lo dice. Per abbinarlo usa il nome del negozio oppure il nome del centro commerciale scritto nella scheda del negozio: la circolare di «Roma Outlet Village» va su Roma Soratte. Se il village non viene riconosciuto, controlla che nella scheda del negozio il centro commerciale sia scritto come nelle circolari. Ogni promozione diventa un evento di quel negozio: un giorno solo vale come un sabato, più giorni diventano un periodo «come un sabato». Di partenza ferie e permessi restano liberi e non ci sono straordinari; se gli ingressi MODA dello stesso periodo dell'anno prima sono stati almeno del 30% sopra gli stessi giorni delle settimane vicine, la promozione blocca ferie e permessi e ammette straordinari. Gli eventi che ci sono già non cambiano mai: se un giorno è già coperto da un evento (per esempio l'Immacolata salvata per tutti i negozi), quel giorno resta a quell'evento e la promozione prende solo gli altri giorni; se li copre tutti non nasce nessun doppione, resta solo scritto che anche la circolare lo annuncia. Una circolare nuova dello stesso village con la stessa promozione e date vicine aggiorna l'evento caricato prima, ma solo se nessuno l'ha cambiato a mano: in quel caso la pagina avvisa e lascia tutto com'era. Quando una circolare cambia date già caricate la pagina chiede conferma prima di salvare; negli altri casi salva da sola. La stessa circolare caricata due volte non fa niente. Le scadenze di allestimento (corner, vetrine) compaiono nel riquadro «Allestimenti in arrivo»: il giorno prima della scadenza i turni mettono una persona in più per 4 ore dall'apertura; il giorno si può spostare fino a due settimane prima, oppure si può togliere la persona in più. Alla fine compare un riquadro verde «Finito, tutti i dati sono aggiornati», oppure l'elenco di cosa resta da guardare. Anche le promozioni di un giorno solo (per esempio un Flash Day) hanno ferie e permessi scritti: liberi, oppure bloccati se la promozione è forte. Non dipendono dalla scelta del negozio sui festivi, e restano così anche se il giorno si apre e si risalva dalla finestra. Va bene anche il calendario commerciale annuale a griglia (per esempio il «Marketing Retail Calendar» di Valmontone): il gestionale prende solo promozioni ed eventi con un giorno preciso, e lascia fuori le voci con la sola settimana o «TBD», i saldi, le gift card, i contenuti digitali, le partnership e le riunioni; se il documento non scrive il nome del village lo carica sul negozio scelto nella pagina, e lo dice. I saldi si inseriscono a mano, una volta, come evento per tutti i negozi. Le ferie già approvate dentro una promozione forte restano: le segnala Approvazioni. Carica le circolari chi tiene l'organico."
      },
      {
        "heading": "Turni: ferie proposte dal sistema",
        "body": "Quando crei il piano del mese con «Crea il piano del mese», e ogni volta che premi «Ricalcola il mese», il sistema propone da solo, persona per persona, giornate di ferie. Propone solo ferie, mai permessi, e solo se il negozio ha scritto i periodi di bassa stagione («Ferie del negozio», alta e bassa stagione): in bassa stagione smaltisce il residuo dello studio paghe più il maturato dei prossimi dodici mesi, diviso sui giorni di bassa stagione, sempre a giornate intere (l'avanzo sotto la giornata resta da godere); in alta stagione niente. Finché la bassa stagione non è scritta il sistema non propone niente e valgono solo le ferie chieste dalle persone (Patrizio, 30/11/2026). «Ricalcola il mese» toglie le proposte ancora da decidere e le rifà; le ferie approvate e quelle chieste dalle persone non si toccano. Non c'è niente da impostare. QUANTO MATURA. Il sistema non lo calcola: lo legge dall'ultimo tabulato dello studio paghe (il rateo dell'anno diviso dodici). Chi non è ancora in un tabulato, per esempio chi è appena stata assunta, non riceve proposte finché non arriva il primo tabulato che la contiene: nel riquadro è scritto. COSA CONTA GIÀ. Dalla proposta si toglie tutto quello che la persona ha già chiesto o le è già stato approvato per quel mese, dall'app o dal gestionale. Il sistema non propone mai più ore di quelle che la persona avrà a fine mese. DOVE LE METTE. Le giornate di ferie nei giorni feriali con meno ingressi, una per settimana se si può, mai nei giorni caldi, nei festivi e negli eventi, e solo nei giorni in cui «Ferie del negozio» le ammette. A referente e vice referente non propone giornate di lunedì. Poi il sistema rifà i turni senza e con le proposte: quelle che lascerebbero il negozio sotto le persone minime, con una persona sola o qualcuno senza riposo le toglie, e scrive quante ore non ha proposto e perché. Una settimana già sotto le persone minime non riceve proposte. IL RIQUADRO «FERIE E PERMESSI IN LINEA CON IL MESE». Sopra il calendario del piano, una riga per persona: quanto matura nel mese, quanto è già approvato, quanto è chiesto e in attesa, le proposte del sistema e il residuo previsto a fine mese (con e senza le proposte). Se le proposte costano ore sotto gli ingressi o straordinario in più, una riga gialla dice quanto. LE PROPOSTE NON VALGONO FINCHÉ NON LE APPROVI. Nel calendario hanno il bordo tratteggiato viola («ferie proposte»). La persona non le vede nell'app e il suo saldo non cambia. Con «Approva» la proposta diventa una richiesta vera, approvata da te: vale la stessa regola di tutte le richieste, cioè decide chi sta sopra la persona e nessuno la propria. Con «Sposta» scegli un altro giorno, con il cestino la togli. CHI PUÒ FARLO. Approvano, spostano e tolgono le proposte tutte le persone che possono decidere le ferie: Super Advisor, contabile, COO e chi è nell'elenco HR, anche con un profilo di sola lettura. Restano fuori la referente di negozio, i dipendenti e gli operatori di cassa. Vale la scala: nessuno tocca una proposta propria e quella di una persona dell'HR la tocca solo il Super Advisor. Il giorno nuovo lo controlla anche il sistema: deve essere nel mese del piano, dopo oggi, con il negozio aperto, non un sabato, una domenica, un festivo o un giorno di evento, senza altre ferie o permessi della persona, e per una giornata intera senza un suo turno messo a mano o pubblicato. Dopo uno spostamento o una cancellazione il sistema ricalcola i turni delle settimane toccate e aggiorna residui e ore. «Ricalcola il mese» rifà tutti i turni proposti dal sistema con le ferie di adesso, tranne quelli delle settimane bloccate. In ogni ricalcolo i turni messi a mano, quelli pubblicati e le settimane bloccate non si toccano, e un mese chiuso non si ricalcola. I turni rifatti restano in bozza: alle persone non arriva niente finché chi gestisce i turni non pubblica la settimana. Chi è nell'elenco HR ma non gestisce i turni li fa rifare solo da oggi in poi: i giorni passati restano com'erano, e i numeri in testa al piano (ore scoperte, straordinario, ore per persona) restano quelli di prima con un avviso, finché chi gestisce i turni non preme «Ricalcola il mese». I turni rifatti così nascono senza straordinario, che rimette chi gestisce i turni, e nessun giorno può restare senza i turni proposti che aveva. In un mese chiuso le proposte non si spostano e non si tolgono. Resta scritto chi ha tolto una proposta e chi ha fatto rifare i turni. Anche quando metti o togli una giornata di ferie dalla finestra del turno, i turni di quella settimana si ricalcolano. Se togli il piano, le sue proposte non ancora approvate spariscono con lui; quelle approvate sono ferie vere e restano. Nel piano settimanale una proposta non ancora approvata conta come ferie in attesa: il sistema non mette la persona in turno quel giorno. SE QUALCOSA NON RIESCE. Dopo «Sposta» o il cestino il messaggio dice sempre com'è andata: se i turni non si sono rifatti (mese chiuso o un errore a metà) lo scrive e ti chiede di premere «Ricalcola il mese». Se le proposte non si possono calcolare il piano nasce lo stesso, senza proposte, e un avviso dice perché. Una proposta rimasta senza il suo piano non si approva: si toglie, oppure si rifà il piano. SENZA TABULATO. Se per l'azienda non è stato caricato nessun tabulato dello studio paghe il riquadro lo dice in una riga sola e non propone niente.",
        "steps": [
          "Nel passo 1 «Prepara il mese» premi «Crea il piano del mese».",
          "Guarda il riquadro «Ferie proposte»: le proposte sono accanto a ogni persona.",
          "Parlane con la persona, poi premi «Approva», oppure «Sposta» per cambiare giorno, oppure il cestino per toglierla.",
          "Quando hai finito, «Approva tutte» approva in un colpo le proposte rimaste."
        ]
      },
      {
        "heading": "Turni: ferie e permessi del negozio",
        "body": "L'impostazione «Ferie del negozio» della pagina Turni decide, negozio per negozio, chi approva le richieste e in quali giorni si possono chiedere. La richiesta parte sempre dall'app della persona. CHI APPROVA: tre righe (Ferie, Permessi, Eccezioni), ognuna con la referente del negozio e l'HR; se sono accese tutte e due approva una qualsiasi delle due. L'approvazione è sempre una sola: chi è autorizzato approva da solo, sotto la sua responsabilità, e resta scritto chi ha deciso e quando. SOPRA LA SCELTA DEL NEGOZIO C'È LA SCALA, che vale in tutti i negozi: dipendente, referente, HR, Super Advisor. Nessuno decide una propria richiesta e nessuno decide quella di un pari grado. Chi sta sopra può sempre decidere: l'HR e il Super Advisor decidono le richieste di dipendenti e referenti anche dove il negozio ha scelto la sola referente (se la referente non c'è o non può, decide chi sta sopra); la richiesta di una referente o di una vice referente la decide l'HR o il Super Advisor, mai un'altra referente; la richiesta di chi approva come HR la decide solo il Super Advisor. La scelta «chi approva» toglie qualcuno in un caso solo: con la sola HR, la referente non decide. La stessa scala vale per le presenze da confermare. Negozio e persona di una richiesta già inviata non si cambiano: per cambiarla si ritira e si rifà. Anche le date proposte da chi decide («Proponi altre date») seguono queste regole: le accetta solo chi può decidere in quel negozio e, accettate, risultano già approvate. Una riga in cui né la referente né l'HR approvano ferie o permessi non si salva. L'HR DI FERIE E PERMESSI: sotto la tabella compaiono i nomi di chi decide come HR, con il collegamento all'elenco unico, che sta in Dipendenti → Ferie e permessi → Approvazioni (colonna «Decide») ed è lo stesso per tutti i negozi. Qui le persone non si aggiungono né si tolgono più. QUANDO SI POSSONO CHIEDERE: feriali, sabato e domenica, festivi e giorni speciali, più una riga per ogni evento del negozio, con ferie e permessi separati. Un giorno speciale singolo segue la riga «Festivi e giorni speciali» finché non tocchi la sua riga; nei negozi che non hanno salvato la scheda resta bloccato come prima. Gli eventi salvati prima di questo aggiornamento con una sola voce spenta restano con tutte e due spente finché non li risalvi. Dove una voce è spenta, dall'app la richiesta passa solo come eccezione e la decide chi è scritto nella riga «Eccezioni»; se nessuno approva le eccezioni, la richiesta è rifiutata con il motivo. Le voci degli eventi si salvano appena le tocchi; il resto con «Salva» nella barra gialla in fondo allo schermo. Finché il negozio non ha mai salvato questa scheda le richieste funzionano come prima e a video c'è una proposta: si conferma così com'è con «Conferma la proposta», nell'avviso giallo in cima; se la cambi, le tue modifiche vanno nella barra «Salva» in fondo. Il «Salva» delle altre impostazioni non salva mai una proposta che nessuno ha toccato. Finché l’impostazione non è stata salvata il negozio si comporta come prima: si chiede in ogni giorno, approva chi approvava, e nessuna richiesta già presente cambia stato. La regola del lunedì (referente e vice referente mai assenti insieme) vale anche con referente e vice referente provvisorie, nei negozi con i giorni caldi o i riposi minimi accesi; in quel caso il messaggio dice solo che quel lunedì una delle due deve essere in negozio, senza dire chi è assente. NELL'APP, quando il giorno non è ammesso, la persona legge il motivo (per esempio che è sabato, o quale evento c'è) e, dove il negozio prevede le eccezioni, trova il pulsante «Chiedi come eccezione»; in «Le tue richieste» la richiesta porta l'etichetta «chiesta come eccezione». Dove il database non ha ancora queste tabelle la scheda lo dice e non si può salvare."
      },
      {
        "heading": "Turni: eventi di più negozi e referente del negozio",
        "body": "Dal 02/12/2026 gli eventi stanno in un solo blocco, «Eventi e giorni speciali» di «Orari e calendario»: prima c'era anche un secondo blocco, «Eventi per più negozi insieme», e lo stesso evento compariva due volte. Il blocco elenca tutti gli eventi che toccano il negozio scelto, anche quelli di più negozi (Black Friday, feste natalizie, saldi), e per ognuno dice in quali negozi vale; «Mostra anche i passati» fa vedere anche quelli finiti. Gli eventi nuovi si creano con «Nuovo evento»: al primo passo, sotto nome e date, c'è «In quali negozi», la stessa scelta che si trova in tutto il gestionale. Si parte con il solo negozio scelto, acceso in blu; il pulsante «Tutti i negozi» fa valere l'evento ovunque, anche nei negozi che apriranno; ogni negozio ha la sua casella, sempre visibile, e un clic lo toglie o lo aggiunge, così si sceglie per esempio Valmontone e Torino sì e gli altri no, anche partendo da «Tutti» e togliendo quelli che non servono. Sotto, una riga dice per quanti negozi vale. Se un periodo con fasce scritte apposta vale per più negozi, la finestra avvisa che le fasce valgono uguali in tutti. Gli eventi creati prima con il modulo semplice (persone in più, niente ferie né permessi, straordinari, nota) si aprono con «Apri» nel loro modulo, che ha la stessa scelta dei negozi. Si può inserire un evento in qualsiasi momento dell'anno da chi tiene l'organico. Nei giorni di un evento: il fabbisogno del negozio sale delle «persone in più» (le decide solo il profilo Super Advisor, perché sono fabbisogno; finché non le indica, l'evento vale comunque per ferie e straordinari); con «Niente ferie né permessi» una richiesta di ferie o permessi che tocca quei giorni viene bloccata, il calendario delle richieste mostra il nome dell'evento in rosso e chi approva vede l'avviso sulle richieste già arrivate; con «Straordinari se mancano persone» la proposta dei turni, quando le ore di contratto non bastano, allunga o aggiunge turni solo in quei giorni oltre il contratto (sempre al massimo 8 ore al giorno e i giorni di lavoro consentiti) e la colonna «Ore» dice quante ore di straordinario servono. Nel piano settimanale il nome dell'evento compare in rosso sotto il giorno. Un evento si apre con «Apri» e si toglie con il cestino. Sopra il piano, accanto ai negozi, ci sono sempre gli orari del negozio scelto in una riga (per esempio «Lun-Ven 10-20 · Sab-Dom 10-21»), così chi fa i turni non deve ricordarli: cliccandoli si va a «Orari e calendario», dove si cambiano. Sono gli stessi orari che il gestionale usa per calcolare i piani. Accanto c'è il referente del negozio: chi tiene l'organico lo sceglie fra le persone in servizio nel negozio, gli altri lo vedono. È lo stesso referente della scheda Organico: cambiarlo qui o là è uguale."
      },
      {
        "heading": "Turni: servizi negozi (scarico merce e pulizie)",
        "body": "L'impostazione «Servizi e trasferte», fra le impostazioni della pagina Turni, raccoglie due servizi del negozio scelto. «Scarico merce»: con l'interruttore «Il negozio riceve la merce» acceso si scrivono i giorni della consegna abituale, l'ora di arrivo, l'ora in cui lo scarico è finito e le persone che servono (di norma due). Durante lo scarico il piano dei turni mette almeno quelle persone: se i turni le hanno già non aggiunge niente, altrimenti le impone, anche sopra il traffico MODA e le fasce. Se la consegna arriva all'apertura, le persone servono dall'apertura. La parte dello scarico fuori dall'orario non chiede nessuno. Sotto c'è il «Calendario delle consegne» dei prossimi 90 giorni: la consegna abituale si ripete da sola; una riga del calendario vale al posto di quella abituale di quel giorno e serve a spostare una consegna, cambiarle l'ora o annullarla («nessuna consegna», anche quando chi consegna ha le chiavi e non serve personale). Il cestino toglie la riga e torna a valere la consegna abituale. Il calendario si salva subito, riga per riga. «Pulizie prima dell'apertura»: con l'interruttore acceso si scrivono i giorni in cui il negozio apre prima per le pulizie, da che ora a che ora e quante persone. Quei giorni il primo turno comincia all'ora delle pulizie: sono ore di lavoro e di contratto, ma non contano nelle ore sotto MODA perché il negozio non vende. Le regole ricorrenti si salvano con «Salva» e valgono dai prossimi turni proposti dal sistema (piano del mese e proposta della settimana). Nel piano settimanale l'intestazione del giorno mostra «Pulizie 09:00-10:00» e «Scarico 10:00-12:00 · 2 persone». Anche la responsabile del negozio cambia il calendario delle consegne, dalla sua pagina «Presenze e ferie» → «Consegne merce». Su ogni giorno di scarico o di pulizie si possono scegliere le «Persone dedicate»: il piano le preferisce quando ha la scelta, ma non le aggiunge alle persone che servono; una persona dedicata che quel giorno «non riposa mai» (Persone) conta una volta sola. Il riquadro «Persone nella giornata» accende un tetto: al massimo tante persone diverse nella giornata, nei giorni scelti, così il piano preferisce un turno lungo a due turni corti. Il tetto non vale nei giorni caldi, nei festivi, negli eventi e nel lunedì a due persone, e cede se con quelle persone le ore di contratto non bastano (nei feriali niente straordinari). Nel piano settimanale il giorno mostra «max 2 persone».",
        "steps": [
          "Apri «Servizi e trasferte» fra le impostazioni della pagina Turni, sotto i tre passi.",
          "Accendi «Il negozio riceve la merce» e scrivi giorno, ora di arrivo, fine dello scarico e persone.",
          "Accendi le pulizie, se servono, e scrivi giorni e orario.",
          "Premi «Salva» nella barra gialla in fondo allo schermo. Per spostare o annullare una consegna usa il calendario sotto: si salva subito."
        ]
      },
      {
        "heading": "Turni: trasferte",
        "body": "Una trasferta è orario di lavoro fuori dal negozio di riferimento, per esempio una referente che passa la giornata in un altro negozio o in Sede. Le ore valgono come lavoro: entrano nelle ore della settimana della persona, con le regole della pausa (nessuna fino a 6 ore di lavoro, 10 minuti oltre 6, 30 minuti da 8, non pagate), ma non contano come presenza nel suo negozio, quindi il piano dei turni le toglie dalle ore da fare e pianifica il resto intorno; quel giorno la persona non riceve un turno nel suo negozio. Se la destinazione è uno dei negozi, si decide volta per volta se le ore coprono anche quel negozio: in quel caso nel piano di quel negozio la persona conta come presente nelle ore della trasferta. Si segna in due modi: dalla casella del piano del mese (si scrive l'orario in alto, poi nel riquadro «Oppure: trasferta in questo giorno» si sceglie dove, il motivo e se copre il negozio, e «Segna come trasferta»; il turno del giorno si toglie), oppure da «Servizi e trasferte» della pagina Turni, riquadro «Trasferte», con «Nuova trasferta». Nel calendario la casella mostra «trasferta» con il luogo e le ore; nel riepilogo «Ore del mese» le trasferte compaiono sotto ferie e permessi e si tolgono dalle ore da lavorare. Il riquadro «Trasferte» mostra, mese per mese, le giornate e le ore di trasferta, i totali per persona e per destinazione e l'elenco con giorno, persona, negozio di partenza, destinazione, orario, ore e motivo; «Excel» scarica tutto in un file con tre fogli. Le trasferte le segnano e le tolgono la responsabile HR e chi tiene l'organico. Per ora non ci sono rimborsi (chilometri, pasti).",
        "steps": [
          "Nel piano del mese clicca la casella della persona nel giorno della trasferta.",
          "Scrivi inizio e fine in alto, scegli dove va e, se è un negozio, se le ore coprono anche quel negozio.",
          "Scrivi il motivo e premi «Segna come trasferta».",
          "Per il report apri «Servizi e trasferte», scegli il mese e, se serve, premi «Excel»."
        ]
      },
      {
        "heading": "Turni: traffico MODA",
        "body": "In «Fabbisogno e traffico» della pagina Turni la tabella «Traffico MODA» mostra, negozio per negozio e mese per mese, quanti giorni di traffico MODA sono caricati (verde: tutti, giallo: una parte, grigio: nessuno; passando sopra una casella si leggono i giorni che mancano). Sono gli ingressi per ora da cui il piano del mese e il piano settimanale calcolano quante persone servono (ingressi dell'ora diviso la soglia del negozio in «Fabbisogno e traffico»). La Sede / Magazzino non è un negozio e non usa MODA, né il suo né quello di altri negozi: i suoi turni seguono solo l'orario dell'ufficio («Orari e calendario», per esempio 9-13 e 14-18 dal lunedì al venerdì, con la pausa pranzo come chiusura di metà giornata) e le persone scritte nelle fasce di «Fabbisogno e traffico». La Sede è un ufficio: i festivi di legge (Capodanno, Epifania, Pasqua e Pasquetta, 25 aprile, 1 maggio, 2 giugno, Ferragosto, Ognissanti, 8 dicembre, Natale, Santo Stefano) sono chiusi senza bisogno di segnarli, salvo un giorno scritto a mano in «Giorni chiusi e orari diversi»; la settimana è di 5 giorni e ognuno lavora tutti i giorni aperti, dal lunedì al venerdì, con le ore di contratto divise in parti uguali (20 ore sono 4 ore al giorno, 40 ore sono 9-18): niente giorni liberi in settimana, niente turno minimo di 4 ore, niente rotazione né lunedì fisso dei negozi. Chi non fa la giornata intera lavora la mattina o il pomeriggio, dove le fasce hanno ancora bisogno di qualcuno. Ognuno lavora tutte le sue ore di contratto, anche oltre le persone delle fasce, e in una settimana con un festivo o una ferie le ore si riducono di un quinto per ogni giorno; le ore si arrotondano alla mezz'ora per difetto, mai oltre il contratto. I report MODA non si caricano più qui: si caricano nella sezione «Vendite e ingressi» (menu Outlet & Performance), con il pulsante «Vai a Vendite e ingressi» in cima alla scheda. Turni e report leggono gli stessi dati.",
        "steps": [
          "Premi «Vai a Vendite e ingressi» in cima alla tabella «Traffico MODA».",
          "Trascina il PDF MODA del mese (o lo zip) nel riquadro «Carica i report MODA».",
          "Torna ai Turni: la tabella dei giorni caricati è già aggiornata."
        ]
      },
      {
        "heading": "Ferie e permessi: il piano ferie",
        "body": "Per ogni negozio, persona per persona: le ore di ferie in tasca alla data dell'ultimo tabulato dello studio, quelle già approvate o chieste dopo quella data, quante resterebbero da godere entro fine anno se non si programma altro (compreso quello che maturerà fino a dicembre) e, sotto, i permessi. Chi ha più di due settimane di ferie ancora da godere è segnato in arancione. Una riga del tempo mostra le ferie dei prossimi tre mesi: verde scuro le approvate, verde chiaro quelle in attesa. Le ore seguono l'orario di ciascuno: una giornata vale le ore settimanali diviso cinque. In fondo il riquadro «Ferie e fabbisogno» elenca i giorni in cui, con le ferie chieste e approvate, nel negozio resterebbero meno persone di quelle che servono, con i nomi di chi è in ferie: è il controllo da fare prima di approvare. Il fabbisogno viene dal traffico MODA, come nei turni: settimana per settimana, in ogni ora servono gli ingressi attesi diviso la soglia di ingressi per addetto del negozio (25 provvisorio), al massimo le persone in forza, e contano le persone del momento di punta della giornata. Vale anche la regola dei turni «Sempre almeno due persone in negozio», se accesa per il negozio: una ferie che lascia una persona sola in negozio fuori dalla prima e dall'ultima ora compare nel riquadro, anche se il traffico ne chiederebbe una. Nei negozi con molto traffico nel weekend il momento di punta del sabato e della domenica chiede spesso tutto l'organico: una ferie in quei giorni lascia il negozio sotto MODA. Un negozio nuovo usa il traffico del negozio di riferimento scelto in «Fabbisogno e traffico» finché il suo non copre 6 mesi, oppure la media degli altri negozi; il fabbisogno di «Fabbisogno e traffico» vale solo per un negozio senza traffico, e se manca anche quello il riquadro lo dice. Chi è assente per un periodo ha il saldo fermo."
      },
      {
        "heading": "Presenze: timbrature dal cellulare del negozio",
        "body": "La scheda «Presenze» mostra, negozio per negozio e giorno per giorno, chi doveva lavorare e cosa ha timbrato: turno, entrata, pausa, uscita, ore lavorate e pausa fatta. Il turno di riferimento è quello del piano scelto del mese (o, senza piano scelto, quelli pubblicati o messi a mano). Lo stato dice se la persona è in negozio, in pausa, uscita, oppure se l'uscita non è stata timbrata. Se è entrata dopo l'inizio del turno compare il ritardo. Se è uscita dopo la fine del turno compare quanto: entro la tolleranza del negozio (10 minuti, se non la cambi; è una sola, uguale per entrata e uscita) non è straordinario, oltre è scritto «straordinario da guardare». Ritardi, uscite anticipate e straordinari vengono anche registrati uno per uno, da confermare: entrata oltre la tolleranza diventa un permesso a blocchi di 15 minuti per eccesso (12 minuti di ritardo, 15 di permesso); uscita prima della fine del turno chiede il motivo sul cellulare del negozio (motivo personale, cioè permesso; d'accordo con il referente; «sto male» non c'è più dall'11/11/2026, la malattia segue la procedura aziendale con il certificato e non passa dall'app); uscita oltre la tolleranza chiede il motivo dello straordinario (assenza di un collega, cliente da gestire, riassortimento, allestimento) e lo straordinario si paga tutto, dalla fine del turno (turno fino alle 20, uscita alle 20:40: 40 minuti). Permessi e straordinari contano solo dopo la conferma del referente. In alto la scheda ha cinque parti: «Giornata» (subito le presenze del giorno, poi l'app del dipendente), «Da confermare», «Riepilogo del mese», «Per lo studio» e «Regole e avvisi». In «Regole e avvisi» ci sono, nell'ordine, chi conferma le presenze, le eccezioni per persona e le impostazioni del negozio: timbrature attive, la tolleranza (una sola per entrata e uscita, con il collegamento «Usa questa tolleranza anche in altri negozi», che apre la scelta «Tutti i negozi» oppure negozio per negozio e il pulsante «Applica») e gli avvisi sul telefono.",
        "steps": [
          "Scegli il negozio e il giorno in alto.",
          "In «Regole e avvisi», nel riquadro «Timbrature del negozio», accendi «Timbrature attive»: da quel momento il cellulare aziendale del negozio, aperto sull'indirizzo /timbra con l'account di cassa, fa da timbratrice.",
          "Nello stesso riquadro, in «Avvisi sul telefono (app New Zago)», accendi gli avvisi del negozio e scegli: avviso di ritardo se l'entrata manca dopo un certo numero di minuti dall'inizio del turno (15 di partenza), avviso di uscita non timbrata dopo la tolleranza di fine turno, e chi li riceve (il dipendente, il referente del negozio indicato in Outlet, chi conferma il negozio con una notifica nel gestionale, l'ufficio con una notifica nel gestionale). Nei negozi nuovi gli avvisi partono accesi, tranne l'ufficio: si spengono qui. Ogni turno riceve al massimo un avviso per tipo. Gli avvisi arrivano a chi ha installato l'app New Zago dagli store e ha accettato le notifiche; nella tabella «App del dipendente» vedi chi ha le notifiche attive.",
          "Le uscite segnate dal dipendente dalla sua app compaiono come «da confermare»: premi «Conferma» se l'ora è giusta. Anche un'entrata dimenticata e segnata dopo compare «da confermare»: «Conferma» qui fa lo stesso di «Da confermare».",
          "Se una timbratura manca e nessuno l'ha segnata (per esempio l'entrata, dimenticata), premi «Aggiungi timbratura» sotto le timbrature della persona: scegli tipo e ora e scrivi il motivo, obbligatorio. Resta segnata «inserita a mano», con chi e quando, e non passa dal referente. Nessuno può aggiungere timbrature a se stesso.",
          "Una timbratura sbagliata si annulla con «Annulla» e un motivo: resta nello storico, non si cancella."
        ]
      },
      {
        "heading": "Presenze: la pausa pagata si timbra ma non si toglie dalle ore",
        "body": "Nei negozi con la «Pausa corta pagata» accesa nelle «Regole dei turni» (scelta spenta in tutti i negozi dal 25/11/2026: la prova di Roma Soratte è chiusa) il turno oltre le 6 ore e fino a 8 ha una pausa di dieci minuti che la persona timbra come le altre: «Vado in pausa» e «Rientro dalla pausa». Serve a sapere quando non era in negozio e per quanto. Quei minuti però non si tolgono dalle ore: un turno 10-18 con la pausa timbrata vale 8 ore. Nelle presenze del giorno la colonna «Pausa» mostra tutta la pausa timbrata e, sotto, quanti minuti non sono stati tolti dalle ore. Se la pausa dura più dei minuti concessi, solo quelli concessi restano nelle ore; il resto si toglie e, oltre la tolleranza, arriva fra i casi «Da confermare» come «Pausa più lunga», dove chi conferma sceglie se scalarlo come permesso o lasciarlo ore non lavorate. I minuti concessi li calcola il gestionale da solo dalle regole del negozio a ogni turno scritto o cambiato: non c'è niente da compilare. Negli altri negozi non cambia niente: la pausa timbrata si toglie tutta, come prima."
      },
      {
        "heading": "Presenze: il file del mese per lo studio paghe",
        "body": "La parte «Per lo studio» (la vedono solo Super Advisor, CEO, CFO, COO e contabilità, perché il file contiene malattie e maternità con i nomi) prepara il file Excel delle presenze che lo studio paghe chiede ogni mese, con la stessa struttura del loro modello: per ogni dipendente una riga per causale (ore ordinarie, lavoro domenicale, ferie, lavoro festivo, supplementare, malattia, maternità, permessi ex festività, ROL, straordinario e le altre) e una colonna per giorno. Scegli il mese (parte dal mese scorso) e premi «Scarica il file per lo studio». Per un file di prova su una parte del mese (per esempio la prova con lo studio sui primi 15 giorni di gennaio 2027) scegli anche «Fino al giorno»: i giorni dopo restano vuoti, il file ha comunque tutte le colonne del mese e nel nome porta «fino-al-15». Lasciato vuoto vale il mese intero: esce un file .xls con il nome che usa lo studio (per esempio RILXLS_071041_11-2026.xls). Il codice azienda e la ragione sociale si leggono dall'ultimo tabulato ferie caricato; se mancano si scrivono a mano. COME SI RIEMPIE: le ore lavorate vengono dai turni ufficiali del mese (del piano scelto solo quelli pubblicati; senza piano scelto quelli pubblicati o messi a mano), corrette con i casi confermati delle presenze: le uscite e le pause senza permesso si tolgono, la malattia va in Malattia, gli straordinari confermati si aggiungono. La domenica lavorata va sia nelle ore ordinarie sia in Lavoro domenicale. Nel festivo le ore ordinarie hanno «F» e, se la persona lavorava, le ore vanno in Lavoro festivo. Ferie e permessi approvati vanno nelle loro righe (F01 Ferie, F02 Permessi ex festività, F03 ROL); a giornata le ore ordinarie restano vuote e nei riposi in mezzo al periodo si scrive 0. Maternità e malattia lunga vengono dalle assenze dell'organico, con le ore settimanali divise per cinque dal lunedì al venerdì e 0 nel fine settimana. Prima dell'assunzione e dopo la cessazione c'è Assenza assunti/dimessi. Per chi ha il contratto a chiamata: 1 nella riga a chiamata nei giorni non lavorati, le ore nelle ordinarie nei giorni lavorati. Se la stessa persona nel mese ha avuto due rapporti con due matricole (per esempio a chiamata per un giorno e poi assunta), nel file compaiono due blocchi, come nel modello dello studio: le matricole chiuse si leggono dallo storico delle matricole della scheda. Lo straordinario è sempre ST per chi ha 40 ore; per il part time è supplementare fino alle 40 ore della settimana, oltre è ST. Le ore si scrivono come ore e minuti: 7,30 vuol dire sette ore e mezza. FESTA DEL PATRONO: sotto il riquadro si indica, negozio per negozio, il giorno del patrono (giorno/mese, per esempio 11/11); quel giorno vale come festivo. Lo scrive il Super Advisor. PRIMA DI MANDARLO: il riquadro in alto dice quante persone, quante ore lavorate, quanti giorni di ferie e quante ore di straordinario ci sono, e cosa guardare (persone senza matricola, che restano fuori dal file, come le schede non attive senza data di cessazione; persone senza turni ufficiali nel mese, che escono senza ore ordinarie; assenze lunghe che nel modello non hanno una riga, come l'aspettativa). Sotto c'è l'anteprima del file, persona per persona."
      },
      {
        "heading": "Presenze: da confermare, riepilogo del mese, chi conferma",
        "body": "«Da confermare» elenca i ritardi oltre la tolleranza, le uscite prima del turno, le pause più lunghe di quella del turno («Pausa più lunga»: scegli se scalare i minuti come permesso o lasciarli ore non lavorate), gli straordinari e le entrate dimenticate e segnate dopo («Entrata dichiarata») dei negozi che confermi, con il turno, la timbratura, la proposta e il motivo scelto al negozio o scritto dalla persona nell'app. «Conferma» chiude il caso in un tocco: il ritardo e l'uscita per motivo personale diventano un permesso approvato in Ferie e permessi (ex festività finché bastano, poi ROL), scalato dal saldo; i vecchi casi «sto male», registrati prima che la causale fosse tolta, con «Conferma» sono un permesso e con «Altro» → «ha il certificato medico» diventano malattia; lo straordinario entra nelle ore del mese della persona. L'entrata dichiarata dice da dove è stata segnata (telefono del negozio o app), a che ora e se è oltre la tolleranza: «Conferma» la rende valida e, se è oltre la tolleranza, fa nascere il ritardo, che poi si conferma come gli altri; «Altro» permette di correggere l'ora (fra l'inizio del turno meno un'ora e quando è stata segnata) o di non confermarla con una nota: in quel caso la timbratura si annulla, la giornata resta senza entrata e l'ufficio riceve una notifica per sistemarla. Un'entrata decisa non si riapre: si corregge in «Giornata». L'uscita «d'accordo con il referente» si decide caso per caso: si sceglie se scalare il permesso o lasciare le ore non lavorate. «Altro» o «Decidi» apre la decisione: si correggono i minuti, si sceglie il motivo al posto della persona, si può non confermare con una nota che la persona legge nell'app. Nessuno decide sui propri casi. Con più uscite nello stesso giorno vale l'ultima: chi rientra chiude da sola l'uscita di prima; una timbratura annullata chiude il suo caso. Un caso deciso lo riapre solo un amministratore, con il motivo, e il permesso creato si ritira insieme. In ogni caso «Storico delle modifiche» mostra chi ha cambiato cosa e quando, sul caso e sulla sua timbratura (decisioni, riaperture, ore corrette, conferme, annullamenti); i testi scritti dal dipendente non vi sono copiati. Se il motivo scritto dalla persona contiene dati sulla salute o non pertinenti, chi segue il personale lo toglie con «Oscura», scegliendo il perché fra dati sulla salute, altri dati personali o testo non pertinente: il testo non si recupera, restano chi, quando e perché. Il dipendente di prova compare con l'etichetta «prova». «Riepilogo del mese» somma per persona i casi confermati: ritardi, permessi, ore senza permesso, malattie con certificato, straordinari divisi per motivo, e si scarica in Excel. «Regole e avvisi» ha la tabella degli utenti del gestionale e dei negozi da spuntare: sotto il nome di ogni utente c'è l'email con cui entra, così due accessi della stessa persona si distinguono (il referente ha un negozio, l'area manager più di uno; gli amministratori e chi segue il personale confermano sempre tutto, e chi è spuntato riceve una notifica nel gestionale per ogni caso nuovo) e le eccezioni di tolleranza per singola persona, con il perché. Chi conferma segue la stessa scala delle ferie: nessuno conferma una propria presenza, quella di una referente o di una vice la conferma l'HR o il Super Advisor, quella di chi approva come HR solo il Super Advisor; chi sta sopra può sempre confermare.",
        "steps": [
          "Apri «Da confermare» e premi «Conferma» sui casi giusti; «Conferma tutti i ritardi» li chiude in blocco.",
          "Per correggere i minuti, scegliere il motivo o non confermare premi «Altro» (o «Decidi» per l'uscita d'accordo o senza motivo).",
          "In «Regole e avvisi» spunta, per ogni negozio, gli utenti che confermano; sotto, aggiungi le eccezioni per persona.",
          "A fine mese apri «Riepilogo del mese» e premi «Scarica Excel»."
        ]
      },
      {
        "heading": "App del dipendente e codice di attivazione",
        "body": "Ogni persona riceve un codice di 8 caratteri appena viene inserita nel gestionale (vale 30 giorni). Nella tabella «App del dipendente» premi «Copia link» e mandalo alla persona: lo apre dal suo telefono, l'app si attiva e resta attiva senza password. L'app ha quattro schede in basso. «Oggi»: il QR che cambia ogni 30 secondi (una foto non vale), il turno e le timbrature di oggi; se un'uscita non risulta, la persona può scrivere l'ora, che poi confermi tu. Se il turno è cominciato da più della tolleranza e oggi non c'è nessuna timbratura, compare il riquadro giallo «Non risulta la tua entrata di oggi»: la persona sceglie l'ora a cui è entrata (dall'inizio del turno meno un'ora ad adesso) e la segna; la stessa scelta la offre il cellulare del negozio quando avvicina il QR, insieme a «No, entro adesso». L'entrata segnata vale subito per pausa e uscita, ma conta solo dopo la conferma del referente. Sempre in «Oggi» compaiono i ritardi oltre la tolleranza, le uscite anticipate e gli straordinari di oggi e di ieri, con quanto vale (per esempio 15 minuti di permesso) e lo stato «da confermare»: la persona può scrivere il motivo, o cambiare quello scelto al negozio, finché il referente non ha deciso. Un ritardo entro la tolleranza è solo scritto sotto il turno, senza permesso. «Turni»: questa settimana e la prossima, dal piano scelto del mese, con le ferie già chieste. «Ferie»: le ore disponibili di ferie e di permessi (aggiornate all'ultimo cedolino, tolte quelle già chieste), la richiesta di giorni o di ore e lo stato delle richieste, che si possono ritirare finché nessuno ha deciso. «Ore»: le ore lavorate del mese, giorno per giorno e per settimana, dalle timbrature. Le richieste fatte dall'app arrivano in Ferie e permessi → Approvazioni come tutte le altre, con il nome «App del dipendente», e le decidono i referenti; nei giorni con «niente ferie né permessi» (per esempio Black Friday) l'app non le lascia inviare. Chi è assunto da poco e non ha ancora un saldo può chiedere lo stesso: decide il referente. Per timbrare la persona avvicina il QR al cellulare del negozio, che mostra i pulsanti con le azioni possibili: entra; vado in pausa o esco; rientro dalla pausa o esco. La pausa del turno si può fare in più momenti: finché ne resta, il telefono mostra «Vado in pausa» con i minuti che restano; finita la pausa del turno non la propone più. Se al rientro le pause superano quella del turno oltre la tolleranza, nasce il caso «Pausa più lunga» da confermare. Se l'uscita è prima della fine del turno o oltre la tolleranza, prima di salvare chiede il motivo. Il cellulare del negozio funziona anche senza rete: le timbrature restano salvate e partono da sole quando la rete torna, e la pagina dice sempre quante sono ancora in attesa. Se una persona cambia telefono premi «Telefono nuovo»: il codice nuovo, una volta usato, disattiva il telefono vecchio, che da quel momento scrive «Questo telefono non è più attivo» invece di mostrare il QR. Se qualcuno timbra con il QR di un telefono non più attivo, il telefono del negozio lo segnala in rosso fra le timbrature rifiutate. Chi non ha lo smartphone timbra con un PIN di 4 cifre: nella tabella «App del dipendente» premi «Crea PIN» e consegnaglielo (lo vedi una volta sola, poi resta solo cifrato). Sul telefono del negozio la persona tocca «Non ho lo smartphone: timbro con il PIN», sceglie il suo nome, scrive il PIN e poi timbra come tutti; nella Giornata la timbratura compare «con il PIN». Dopo 5 PIN sbagliati il PIN si blocca e nella tabella compare «PIN bloccato»: premi «PIN nuovo». «Togli» lo disattiva. Il PIN vale solo nel negozio della persona (o dove ha un turno quel giorno). Senza rete il telefono accetta il PIN e lo controlla quando la rete torna; se era sbagliato la timbratura compare fra quelle rifiutate, e se arriva più di 30 minuti dopo resta da confermare. Finché aspetta la rete, il PIN resta cifrato sul telefono del negozio (nella coda si vede solo «****»). Nell'app del dipendente, sotto la schermata di attivazione e in fondo alla scheda «Oggi», «Privacy e assistenza» apre la pagina pubblica con il contatto di assistenza e le domande frequenti."
      }
    ],
    "faq": [
      { "q": "Come importo i dati nella sezione Dipendenti?", "a": "Dipende da cosa arriva. I file PDF dello studio paghe si trascinano anche tutti insieme nel riquadro unico dell'area «Costi del personale»: Elenco netti, Netti negativi, Prospetto riepilogativo, modello F24 del personale, Statistica costo orario e Situazione ratei ferie e permessi il gestionale li riconosce e li salva da solo, e chiede una conferma solo se un file sostituirebbe dati già salvati o se qualcosa non torna. L'elenco dipendenti dello studio (il file Excel «Elenco dipendenti») si carica in «Organico», parte «Confronto con lo studio», con il pulsante «Elenco dello studio»: niente cambia finché non premi «Applica». Le presenze non si importano: le persone timbrano dal telefono del negozio e il gestionale le raccoglie da solo; per lo studio paghe, in «Presenze», parte «Per lo studio», si scarica il file del mese. I report del traffico MODA si caricano nella sezione «Vendite e ingressi»." },
      {
        "q": "Il village mi ha mandato il calendario delle promozioni: devo inserire gli eventi a mano?",
        "a": "No. In «Orari e calendario» trascina il PDF della circolare nella zona «Circolare del village». Il gestionale riconosce il village, crea gli eventi di quel negozio e mette una persona in più il giorno prima delle scadenze di allestimento. Gli eventi che c'erano già non cambiano."
      },
      {
        "q": "Se l'Immacolata c'è già per tutti i negozi e la circolare la annuncia, me la ritrovo due volte?",
        "a": "No. I giorni già coperti da un evento restano a quell'evento: se la promozione cade tutta in quei giorni non si crea niente di nuovo, resta solo scritto che anche la circolare la annuncia; se ne copre solo una parte, la promozione prende i giorni liberi e l'evento che c'era resta com'era."
      },
      {
        "q": "Come dico che una persona lavora solo in alcuni giorni e anche nei festivi?",
        "a": "Nella scheda dipendente, riquadro «Quando lavora e riposi» (lo stesso che si apre nella pagina Turni, «Persone», cliccando sulla persona): metti «Mai» nei giorni in cui non lavora e spunta «Festivi» (o «Giorni speciali» per eventi e giorni speciali del negozio), poi «Salva». Il piano del mese, il piano settimanale e le simulazioni non le danno turni negli altri giorni, ma sì nei festivi."
      },
      {
        "q": "Dove scelgo i giorni liberi di ognuno?",
        "a": "Nella scheda dipendente, riquadro «Quando lavora e riposi», o nella pagina Turni, impostazione «Persone», cliccando sulla persona: nel blocco «Giorno libero preferito» clicchi i giorni che preferisce liberi (anche sabato e domenica) e quelli in cui non vuole mai essere libera. È una richiesta, non un obbligo: se più persone chiedono lo stesso giorno e non c'è posto per tutte, girano fra loro. In «Regole dei turni» resta quanti riposi a settimana a testa."
      },
      {
        "q": "Dove scelgo referente e vice referente del negozio?",
        "a": "Solo nella pagina Turni, impostazione «Persone» (indirizzo /dipendenti/turni/persone). In Organico non si scelgono più: in Organico si leggono, con il collegamento «cambia in Turni» che apre il negozio giusto."
      },
      {
        "q": "Posso mandare a qualcuno il link di un pulsante dei Turni?",
        "a": "Sì: ogni passo e ogni pulsante ha il suo indirizzo, per esempio /dipendenti/turni/regole per «Regole dei turni» o /dipendenti/turni/persone per «Persone». Chi lo apre arriva proprio lì."
      },
      {
        "q": "Posso mandare a qualcuno il link di una scheda di Dipendenti?",
        "a": "Sì: ogni scheda e ogni sotto-scheda ha il suo indirizzo. Organico è /dipendenti/organico (il confronto con lo studio /dipendenti/organico/confronto); Presenze è /dipendenti/presenze, con /da-confermare, /riepilogo, /per-lo-studio e /regole; Ferie e permessi è /dipendenti/ferie, con /piano, /approvazioni e /saldi; i costi sono /dipendenti/costi (Panoramica), /dipendenti/costi/per-negozio, /dipendenti/costi/cedolini e /dipendenti/costi/costo-lordo. I link di prima, con «?view=», continuano a funzionare e portano all'indirizzo nuovo; /dipendenti da solo riapre l'ultima scheda usata."
      },
      {
        "q": "Ogni quanto si caricano i report MODA?",
        "a": "Una volta al mese, a mese chiuso, con il report del mese appena finito, nella sezione «Vendite e ingressi». Si può caricare anche un periodo lungo in una volta: i giorni già presenti e uguali restano come sono, quelli nuovi si aggiungono, e ricaricare lo stesso file non somma mai niente."
      },
      {
        "q": "Ho caricato un report e dice che un giorno cambierebbe: cosa faccio?",
        "a": "Leggi il confronto accanto al file: per ogni giorno ci sono gli ingressi già caricati e quelli del report. Se il report è quello giusto (senza IVA, escluse vendite libere, buoni e acconti) premi «Sostituisci con il report»; se è stato stampato con impostazioni diverse premi «Lascia com'è». Capita anche quando un vecchio caricamento aveva un errore: il report vince."
      },
      {
        "q": "Un dipendente può chiedere le ferie dal telefono?",
        "a": "Sì, dalla scheda «Ferie» dell'app del dipendente: sceglie i giorni (giornata intera o mezza) oppure le ore di permesso. La richiesta arriva in Ferie e permessi → Approvazioni come quelle registrate a mano, e la decide il referente; la persona vede la risposta nell'app."
      },
      {
        "q": "Un dipendente esce 20 minuti dopo la fine del turno: è straordinario?",
        "a": "Sì, con la tolleranza di partenza di 10 minuti: oltre la tolleranza lo straordinario si paga tutto, cioè 20 minuti dalla fine del turno, e il cellulare del negozio chiede il motivo. Entro la tolleranza (per esempio uscita 8 minuti dopo) non è straordinario e non parte l'avviso di uscita. Lo straordinario conta solo dopo la conferma del referente."
      },
      {
        "q": "Come do a un referente di negozio la conferma delle presenze e delle ferie?",
        "a": "In Impostazioni → Utenti crea il suo account con il profilo «Referente». Poi in Dipendenti → Presenze → «Regole e avvisi» spunta il suo nome sotto i negozi che segue (uno per il referente, più di uno per l'area manager). Se il referente è anche un dipendente, sotto il suo nome scegli la sua scheda in «È anche il dipendente»: così non può confermare i propri casi né approvarsi le ferie. Da quel momento vede solo la pagina «Presenze e ferie» con i casi e le richieste di quei negozi."
      },
      {
        "q": "Confermo un ritardo: devo anche registrare il permesso in Ferie e permessi?",
        "a": "No. La conferma crea da sola la richiesta di permesso, già approvata, con le ore confermate (ex festività finché bastano, poi ROL), e la persona la vede anche nella scheda Ferie dell'app. Se il caso viene riaperto da un amministratore, il permesso si ritira insieme."
      },
      {
        "q": "Se al negozio manca la rete, le timbrature si perdono?",
        "a": "No. Il cellulare del negozio le salva subito e le manda da solo quando la rete torna; in alto scrive quante sono ancora in attesa."
      },
      {
        "q": "Se segno una maternità, cambia la scheda della dipendente?",
        "a": "No. La scheda resta quella dei documenti dello studio paghe: la maternità è un cambiamento con la sua data, che vale nell'organico di oggi, nei turni e nel piano ferie. Quando lo studio la registra, si conferma nel «Confronto con lo studio»."
      },
      {
        "q": "Chi decide quante persone servono in negozio?",
        "a": "La direzione. Il fabbisogno per fascia, e le persone in più degli eventi (Black Friday, feste, saldi), li modifica solo il profilo Super Advisor. Gli orari di apertura e le regole dei turni li inserisce chi tiene l'organico (profili contabilità o superiori)."
      },
      {
        "q": "Ho ricalcolato la proposta: perché alcuni turni non sono cambiati?",
        "a": "Perché erano stati messi o spostati a mano, oppure erano già pubblicati: il ricalcolo rifà solo le proposte in bozza. Per cambiarli si apre la casella e si modifica o si toglie il turno."
      },
      {
        "q": "Perché gli stipendi pagati in banca sono un po' più dei netti?",
        "a": "Per le commissioni della banca. La disposizione di emolumenti addebita in un movimento solo i bonifici più le commissioni (circa 1,75 € a bonifico): a settembre 2026 le disposizioni hanno fatto 66.729,39 € per 66.655,39 € di netti di agosto, 74,00 € di differenza. Il riquadro «Pagamenti in banca» confronta i netti con l'importo dei bonifici scritto in causale, non con l'addebito, e le commissioni le mostra a parte. Attenzione anche al mese: gli stipendi di un mese si pagano intorno al 10 del mese dopo."
      },
      {
        "q": "Un dipendente a chiamata non vede nessun saldo ferie: è un errore?",
        "a": "No, è corretto. Nel contratto a chiamata ferie e permessi vengono pagati ogni mese in busta paga, quindi il conteggio si azzera e non resta niente da godere: la scheda lo scrive al posto dei riquadri dei saldi, e il calendario non si apre. Sul tabulato delle paghe queste persone hanno un rateo pieno, 168 ore come un tempo pieno, perché il programma non può stimare la maturazione di chi lavora a chiamata: per questo motivo il gestionale non ricava il loro orario settimanale da quel numero, che darebbe quasi 39 ore a settimana per chi magari ne lavora cinque."
      },
      {
        "q": "Devo dire io al gestionale chi è stato cessato?",
        "a": "No, se la persona compare nel tabulato delle paghe: quel documento porta la data di cessazione accanto al nome, e caricandolo l'anagrafica si allinea da sola. L'anteprima elenca chi sta per essere segnato cessato, con la data, prima che tu salvi. Resta da fare a mano solo per chi nel tabulato non c'è, per esempio chi se ne va a inizio mese prima dell'elaborazione."
      },
      {
        "q": "Perché sul modulo del dipendente non ci sono le giornate?",
        "a": "Sul modulo le ore sono scritte per esteso («0,55 ore») e le voci sono due, Ferie e Permessi; qui restano con la virgola e divise in tre, perché servono a far tornare i conti. Le giornate sul modulo non ci sono, e non è una dimenticanza: la «giornata» che usano le paghe è l'orario settimanale diviso cinque, e per un part time corto non corrisponde a nessun giorno di negozio. Chi fa 8 ore a settimana ha una giornata contabile da 1 ora e 36 minuti, ma se lavora un giorno solo da 8 ore, il suo giorno libero costa 8 ore. Finché non sappiamo quanti giorni a settimana lavora ciascuno, dire giornate sarebbe inventare."
      },
      {
        "q": "Le ferie scadono a fine anno?",
        "a": "No. Le ferie non godute restano e si sommano a quelle nuove: lo ha confermato lo studio paghe. Il numero «Totale a fine anno» che vedi nei riquadri non è un termine ultimo, è solo quanto ne avrà in tutto quella persona una volta maturato tutto l'anno, cioè quello che ha oggi più quello che deve ancora maturare. Sul tabulato delle paghe esistono due colonne che sembrano parlare di scadenze («non indennizzabili» e «da godere nell'anno»): sono contatori interni del programma dello studio, il gestionale li conserva ma non li usa e non li mostra."
      },
      {
        "q": "Perché la matricola del gestionale non coincide con quella delle paghe?",
        "a": "Non dovrebbe più succedere: da settembre 2026 è il gestionale ad allinearsi allo studio. Lo studio assegna le matricole in automatico, in ordine cronologico di assunzione, e non può cambiarle; il gestionale invece sì, quindi quando carichi il tabulato dei ratei le matricole diverse vengono riscritte con quelle del documento. L'anteprima ti dice prima quali stanno per cambiare, e la matricola vecchia resta nel registro delle matricole, così i dati già agganciati (cedolini, costi, tabulati precedenti) non si perdono. Resta vero che una persona può averne avute più di una: chi viene riassunto con un contratto nuovo ne prende una nuova, ed è per questo che il riconoscimento usa il nome insieme alla matricola o alla data di assunzione."
      },
      {
        "q": "Il gestionale mi dice quante persone restano in negozio quel giorno?",
        "a": "No, e non è una mancanza: dice chi è già via, che è un fatto che conosce, e non chi è presente, che non conosce. Le ferie e i permessi registrati qui dentro li sa tutti; i turni no, e nemmeno le malattie, le maternità o gli infortuni. Contare i presenti sarebbe un numero sbagliato scritto con sicurezza. Sul calendario il numero arancione conta le persone dello stesso punto vendita che quel giorno hanno ferie o permessi, e sotto i giorni scelti trovi i loro nomi."
      },
      {
        "q": "Denise è in sola lettura: come fa ad approvare le ferie?",
        "a": "Perché l'approvazione non dipende dal ruolo ma dall'elenco «Chi decide ferie e permessi», in fondo alla scheda Approvazioni: chi ha «Decide» acceso decide sulle richieste di ferie anche se per il resto del gestionale può solo guardare. Chi non ha proprio un accesso si può aggiungere con nome e indirizzo: non decide, ma riceve l'avviso per mail."
      },
      {
        "q": "Perché il gestionale dice che restano meno ore di quelle che vedo sul tabulato delle paghe?",
        "a": "Perché al residuo stampato sul tabulato toglie quello che è già stato chiesto qui dentro e non è ancora passato dalle paghe: le richieste inviate e quelle approvate. Nei riquadri dei saldi la riga \"Già in attesa\" dice quante ore sono impegnate così. Le bozze invece non tolgono niente finché non le registri."
      },
      {
        "q": "Ho segnato dei giorni di agosto e il saldo non è cambiato: è un errore?",
        "a": "No. I giorni precedenti alla data dell'ultimo tabulato le paghe li hanno già contati nel goduto, quindi toglierli di nuovo li conterebbe due volte. Il gestionale lo scrive in chiaro fra gli avvisi, con la data a cui è fermo il tabulato."
      },
      {
        "q": "Se cesso un dipendente per sbaglio, perdo i suoi dati?",
        "a": "No. La cessazione non cancella nulla: la persona resta in archivio tra i \"Cessati\" con tutta la sua storia (cedolini, costi, allocazioni) e puoi riattivarla in qualsiasi momento con l'apposita icona."
      },
      {
        "q": "Come si decide quante persone sono in forza in un punto vendita?",
        "a": "Lo decide il carico dei cedolini di quel mese: le persone con un cedolino caricato per quell'outlet in quel mese. Se a luglio arrivano cinque cedolini dove a giugno ne arrivavano sei, da luglio quell'outlet ha cinque persone, e resta così finché un nuovo carico non dice altro. L'anagrafica serve per i dati della persona, non per fare il numero. Anche il punto vendita è un fatto del mese: viene letto dalla filiale scritta sul cedolino, quindi spostare qualcuno oggi non cambia i mesi già caricati."
      },
      {
        "q": "Perché un dipendente non compare nell'organico del mese anche se è attivo?",
        "a": "L'organico \"del mese\" conta solo le persone per cui è stato caricato il cedolino (netto) di quel mese. Se manca il cedolino, la persona è comunque nell'anagrafica (scheda Organico, clic sul nome) ma non compare nei totali del mese finché non importi o inserisci il suo netto."
      },
      {
        "q": "Qual è la differenza tra la scheda \"Costi & cedolini\" e \"Costo lordo\"?",
        "a": "\"Costi & cedolini\" gestisce il netto in busta paga per dipendente (quello che la persona riceve) ed è l'unico posto da cui si caricano i netti. \"Costo lordo\" gestisce il costo aziendale completo (retribuzione, contributi, INAIL, TFR) per dipendente e per outlet, alimentato dalla \"Statistica costo orario\" del software paghe, ed è l'unico posto da cui si caricano i lordi. Una porta sola per ogni numero: così non possono esistere due versioni dello stesso costo."
      },
      {
        "q": "Chi sono gli \"Amministratori\" e perché sono separati?",
        "a": "Sono le persone con qualifica \"Amministratore\". Non vengono conteggiate nell'organico dipendenti né nel costo medio per addetto, ma hanno una loro sezione dedicata (visibile in Per outlet e in Organico) con netto e costo lordo annuo."
      },
      {
        "q": "Perché una persona finisce in \"Da assegnare\" nel costo lordo?",
        "a": "Perché non ha un punto vendita: né sul dato caricato, né in anagrafica. Succede tipicamente a chi entra in azienda da poco, quando il file paghe non ne dice la filiale. Basta aprire Organico, cliccare l'icona Allocazione sulla sua riga e indicare la sede: il costo lordo si riallinea subito, senza ricaricare niente. Se invece la riga non si aggancia proprio a nessuna persona, vuol dire che la matricola del file non corrisponde a nessuna di quelle in anagrafica: correggi la matricola sulla scheda della persona e ricarica il file."
      },
      {
        "q": "Posso assegnare una persona a più punti vendita contemporaneamente?",
        "a": "Sì, usando l'icona Allocazione: puoi indicare più sedi con una percentuale ciascuna, purché la somma non superi il 100%."
      }
    ]
  },
  {
    "path": "/conto-economico",
    "icon": "BarChart3",
    "title": "Conto Economico & Bilancio",
    "description": "Questa pagina mostra il quadro completo dei conti dell'azienda: ricavi, costi, margini e utile, sia con i dati ufficiali di bilancio sia confrontati con i dati operativi inseriti in Budget & Controllo. Serve per capire a colpo d'occhio come sta andando l'azienda nel periodo scelto.",
    "sections": [
      {
        "heading": "Scegliere il periodo e la vista",
        "body": "In alto puoi scegliere il tipo di periodo (annuale, trimestrale, mensile o provvisorio) e poi una delle tre viste: 'Competenza' (i dati contabili classici, quelli del bilancio), 'Cassa' (basata sui movimenti bancari reali, entrate e uscite), oppure 'Riconciliazione' (che spiega passo per passo come si passa dal risultato dei punti vendita al bilancio ufficiale). L'anno di riferimento si imposta dal selettore periodo generale del gestionale.",
        "steps": [
          "Scegli il tipo di periodo dal primo menu a tendina (annuale, trimestrale, mensile, provvisorio).",
          "Clicca su 'Competenza', 'Cassa' o 'Riconciliazione' per cambiare vista.",
          "Attiva 'Confronto YoY' per vedere il confronto con l'anno precedente accanto ai dati dell'anno corrente."
        ]
      },
      {
        "heading": "In alto: i numeri chiave (KPI)",
        "body": "Sotto i controlli trovi sei riquadri riassuntivi: Ricavi, Margine lordo, Costo personale, Affitti, Utile ed EBIT, ciascuno con la percentuale sui ricavi. Sono un colpo d'occhio rapido sulla salute economica del periodo scelto. I numeri si basano sul bilancio importato per l'anno e il tipo di periodo selezionati: se per quel periodo non è ancora stato caricato nessun bilancio, al posto dei riquadri (che sarebbero tutti a zero) compare un avviso 'Nessun bilancio per…', con un pulsante 'Vedi [anno]' che ti porta all'ultimo anno per cui esistono dati."
      },
      {
        "heading": "Vista Cassa: entrate e uscite reali",
        "body": "Mostra i flussi di cassa mese per mese e per categoria, calcolati sui movimenti bancari importati (dalla sezione Banche). Se il periodo scelto non ha movimenti ma ce ne sono in un altro periodo, la pagina dice «I movimenti bancari di … non sono ancora caricati», con la data dell'ultimo movimento caricato e il pulsante «Vai al …» che porta su quell'anno intero. Solo se non è stato importato nessun movimento in nessun periodo invita a importarli dalla sezione Banche. C'è anche un confronto diretto tra 'Competenza' (i dati contabili) e 'Cassa' (i soldi effettivamente entrati e usciti), con la differenza (varianza) evidenziata: è normale che ci sia uno scarto, dovuto ai tempi di incasso e pagamento."
      },
      {
        "heading": "Vista Riconciliazione: dal risultato dei negozi al bilancio ufficiale",
        "body": "Questa vista spiega in tre passaggi come si arriva dal 'Risultato Gestionale' (ricavi meno costi di tutti i punti vendita, meno le spese non divise) al risultato del bilancio ufficiale: prima si sommano le 'Rettifiche di Riconciliazione' (correzioni tecniche, ad esempio la merce comprata ma non ancora venduta), poi si arriva all'EBIT e infine, aggiungendo proventi e oneri finanziari, all'Utile Netto. Se il bilancio ufficiale non è ancora disponibile per l'anno scelto, la pagina lo segnala e mostra solo il calcolo gestionale."
      },
      {
        "heading": "Indici di bilancio",
        "body": "Una serie di indicatori con soglie di riferimento per il settore retail moda: Margine lordo %, Incidenza personale, Incidenza affitti ed EBIT %. Ogni indicatore mostra il valore, la formula di calcolo e un giudizio (verde/giallo/rosso) rispetto ai valori tipici di riferimento del settore."
      },
      {
        "heading": "Confronto con Budget e Controllo",
        "body": "Questa sezione mette a confronto il preventivo e il consuntivo così come inseriti nella pagina Budget & Controllo (tab 'Preventivo vs Consuntivo'), mostrando lo scostamento in euro e percentuale per Ricavi, Costi e Risultato gestionale. Se il preventivo dell'anno non è ancora stato compilato, la pagina te lo segnala e ti invita ad andare su Budget e Controllo. Un pallino colorato accanto a un importo segnala che il preventivo contiene ancora voci provvisorie non confermate."
      },
      {
        "heading": "Un avviso importante: incoerenze tra bilancio e budget",
        "body": "Se i totali del bilancio ufficiale importato non coincidono con la somma delle righe inserite in Budget e Controllo, compare un riquadro di attenzione giallo che elenca le voci in disaccordo, con entrambi i valori a confronto. In questo caso conviene verificare con il commercialista quale dato è quello corretto."
      },
      {
        "heading": "Bilancio — Dettaglio completo",
        "body": "Qui trovi l'elenco completo e dettagliato delle voci di Stato Patrimoniale (Attività e Passività) e di Conto Economico (Costi e Ricavi), organizzate ad albero (clicca per aprire i dettagli di ogni voce). Con 'Confronto YoY' attivo, ogni totale mostra anche la variazione percentuale rispetto all'anno precedente."
      },
      {
        "heading": "Analisi e raccomandazioni",
        "body": "Un riepilogo automatico in linguaggio semplice: punti di forza, punti di debolezza e raccomandazioni, generati a partire dai numeri del periodo scelto."
      },
      {
        "heading": "Bilanci importati e Nota Integrativa",
        "body": "Nel riquadro 'Bilanci importati' trovi l'elenco dei bilanci caricati nel sistema, con lo stato (in attesa, approvato, rifiutato o sostituito da un file più recente): se un bilancio è 'in attesa', puoi approvarlo o rifiutarlo. Se carichi il PDF di un bilancio per un anno e un periodo che ne hanno già uno, il gestionale lo controlla nel database e ti chiede conferma prima di sostituirlo; il file nuovo si legge prima di toccare qualcosa (se non si legge resta quello vecchio) e il precedente non viene cancellato: resta in elenco come 'sostituito'. Attenzione: una volta approvato, il bilancio è considerato definitivo, quindi prima di confermare controlla che i dati siano corretti. Più in basso, nella 'Nota Integrativa', puoi scrivere liberamente commenti, criteri di valutazione o fatti rilevanti relativi al bilancio del periodo: il testo si salva con il pulsante 'Salva nota'.",
        "steps": [
          "Nel riquadro 'Bilanci importati', individua il bilancio con stato 'In attesa'.",
          "Clicca 'Approva' per confermarlo in via definitiva, oppure 'Rifiuta' se non è corretto.",
          "Se scegli 'Approva', conferma nella finestra di avviso che si apre.",
          "Per scrivere una nota, apri la sezione 'Nota Integrativa', scrivi il testo e clicca 'Salva nota'."
        ]
      }
    ],
    "faq": [
      {
        "q": "Da dove arrivano i dati di preventivo e consuntivo mostrati in questa pagina?",
        "a": "Da Budget & Controllo: il preventivo e il consuntivo sono quelli inseriti nel tab 'Preventivo vs Consuntivo' di quella pagina, non dalle fatture o dallo scadenzario."
      },
      {
        "q": "Perché vedo un avviso giallo di 'incoerenza' tra bilancio e budget?",
        "a": "Significa che i totali del bilancio ufficiale importato e quelli calcolati dalle righe di Budget e Controllo non coincidono per una o più voci. Va verificato con il commercialista quale dato è corretto; spesso la soluzione è reimportare un bilancio corretto."
      },
      {
        "q": "Cosa succede se approvo un bilancio importato per sbaglio?",
        "a": "L'approvazione lo rende definitivo, quindi è importante controllare i dati prima di confermare nella finestra di avviso che compare. In caso di dubbio, contatta chi gestisce il gestionale prima di approvare."
      },
      {
        "q": "Cosa vuol dire il pallino colorato accanto ad alcuni importi?",
        "a": "Indica che il valore include ancora voci segnaposto (provvisorie), non ancora confermate in Budget & Controllo, quindi il totale potrebbe non essere definitivo."
      },
      {
        "q": "Le funzioni 'Trend', 'Simulation Mode' e 'Import PDF' non fanno nulla quando ci clicco, perché?",
        "a": "Sono funzioni segnalate come 'Coming soon': sono già visibili in anteprima ma non ancora attive in questa versione del gestionale."
      },
      {
        "q": "Perché i riquadri KPI (Ricavi, Utile, EBIT…) sono tutti a zero?",
        "a": "Perché per l'anno e il tipo di periodo selezionati non risulta ancora importato nessun bilancio: i KPI leggono i dati del bilancio ufficiale, quindi senza bilancio restano a zero. In quel caso la pagina non mostra le card a zero ma un avviso 'Nessun bilancio per…' con il pulsante 'Vedi [anno]' che passa all'ultimo anno con dati disponibili. Controlla quindi l'anno impostato nel selettore periodo generale in alto."
      }
    ]
  },
  {
    "path": "/budget",
    "icon": "Calculator",
    "title": "Budget & Controllo",
    "description": "La pagina Budget & Controllo serve per costruire il preventivo (Business Plan) di ogni punto vendita e della Sede, confrontarlo mese per mese con i dati reali (consuntivo), e inserire velocemente i corrispettivi. È il cuore del lavoro di budget: tutto quello che scrivi qui alimenta anche il Conto Economico.",
    "sections": [
      {
        "heading": "Le tre schede della pagina",
        "body": "In alto trovi tre pulsanti (schede): 'Business Plan', 'Preventivo vs Consuntivo' e 'Inserimento Rapido'. Sono tre modi diversi di lavorare sugli stessi dati, quindi quello che salvi in una scheda si vede anche nelle altre, subito, senza ricaricare la pagina: un numero salvato nell'Inserimento Rapido compare già aggiornato quando passi a 'Preventivo vs Consuntivo' o al 'Business Plan'. In tutta la pagina non ci sono pulsanti Salva: ogni casella si salva da sola appena ne esci. L'anno di riferimento è mostrato accanto al titolo della pagina e si cambia dal selettore periodo generale del gestionale."
      },
      {
        "heading": "Scheda Business Plan: inserire i costi previsti",
        "body": "Qui vedi una scheda per la Sede e una per ciascun punto vendita. Ogni scheda mostra il totale ricavi (Valore della Produzione), il totale costi previsti e il risultato (utile o perdita). Cliccando sull'intestazione della scheda si apre il dettaglio con l'elenco completo delle voci di costo, organizzate ad albero (macro-categorie che si aprono nei dettagli). I ricavi in questa scheda sono di sola lettura: si inseriscono invece nella scheda 'Inserimento Rapido' o in 'Preventivo vs Consuntivo'.",
        "steps": [
          "Apri la scheda del punto vendita (o della Sede) cliccando sulla sua intestazione.",
          "Nell'elenco 'Componenti Negative' (i costi), clicca sulla freccetta per aprire una macro-categoria e trovare la voce che ti interessa.",
          "Scrivi l'importo annuale nella casella a destra della voce: il numero si formatta da solo (es. 9.000,00). Appena esci dalla casella il valore si salva automaticamente e appare un segno di conferma verde per qualche secondo.",
          "In alto vedi aggiornarsi in tempo reale il totale costi e il risultato (utile/perdita) della scheda.",
          "Se vuoi ripulire tutti i costi inseriti per quel punto vendita, usa il pulsante 'Cancella costi' (chiede conferma prima di procedere)."
        ]
      },
      {
        "heading": "Approvare e sbloccare un preventivo",
        "body": "Solo chi ha il permesso di approvare (tipicamente chi approva il budget) vede i pulsanti 'Approva preventivo' e 'Sblocca preventivo'. Un preventivo approvato viene bloccato (non più modificabile) e sulla scheda compare l'etichetta 'Approvato' con la data. Per modificarlo di nuovo occorre sbloccarlo, indicando obbligatoriamente un motivo: questa azione resta registrata nello storico. Chi non ha il permesso di approvazione vede le schede in sola lettura e solo quelle già approvate o sbloccate (le bozze non ancora approvate restano nascoste, per non mostrare dati provvisori).",
        "steps": [
          "Compila i costi della scheda.",
          "Clicca 'Approva preventivo': si apre una finestra di conferma che spiega che il preventivo verrà bloccato.",
          "Confermi e la scheda passa allo stato 'Approvato' (lucchetto chiuso).",
          "Se serve correggere qualcosa dopo l'approvazione, clicca 'Sblocca preventivo', scrivi il motivo (almeno 5 caratteri) e conferma."
        ]
      },
      {
        "heading": "Scheda Preventivo vs Consuntivo",
        "body": "Questa scheda mette a confronto, voce per voce, il preventivo (quanto avevamo previsto) con il consuntivo (quanto è successo davvero) e mostra lo scostamento in euro e in percentuale. In alto puoi scegliere il punto vendita dal menu a tendina, oppure la vista aggregata 'Tutti gli outlet' che somma tutti i punti vendita (e la Sede, se già approvata). Puoi anche scegliere tra vista 'Annuale' (i totali dell'anno) e vista 'Mensile' (mese per mese). Nella vista aggregata è disponibile solo la vista Annuale. Se per l'anno scelto non c'è nessun preventivo, la scheda lo dice nominando l'anno («Nessun preventivo creato per il …»; per chi non approva: «Nessun preventivo approvato per il …»); se un altro anno ne ha uno, indica l'ultimo e porta lì con il pulsante «Vai al …».",
        "steps": [
          "Scegli il punto vendita (o 'Tutti gli outlet') dal menu a tendina in alto.",
          "Scegli 'Annuale' o 'Mensile' con i due pulsanti accanto.",
          "Nella colonna 'Consuntivo' scrivi l'importo realmente registrato per quella voce: appena esci dalla casella si salva da solo e compare il segno verde. Se svuoti una casella che aveva un importo salvato, prima di cancellarlo il gestionale chiede conferma; con 'Annulla' torna il numero di prima.",
          "Se serve, usa la colonna 'Rettifica' per una correzione manuale su una voce specifica (es. una spesa dimenticata): scrivi il numero con il segno meno davanti (es. -500) per una rettifica negativa, senza segno per una positiva. Si salva da sola appena esci dalla casella, sia nella vista Annuale sia in quella Mensile; se il salvataggio non riesce la casella diventa rossa. Nella vista Mensile puoi scrivere la rettifica anche in percentuale (colonna 'Rett. %'): si salva l'importo che ne deriva sul preventivo del mese; senza preventivo la percentuale non si può applicare.",
          "Rettifica annuale e mensili, voce per voce: se scrivi la rettifica nella vista Annuale (per esempio sulla merce, che non si divide per mese né per punto vendita) vale quella, e le eventuali rettifiche dei mesi di quella voce non si sommano. Se l'annuale è vuota, la rettifica dell'anno è la somma dei mesi: nella vista Annuale la casella la mostra in corsivo con il bordo tratteggiato, e se ci scrivi un numero diventa una rettifica annuale. Per tornare alla somma dei mesi scrivi 0. Nella vista Mensile, scegliendo 'Anno', le voci con una rettifica annuale mostrano quella; nei trimestri e nei periodi scelti si vedono solo le rettifiche dei mesi.",
          "Rettifica d'azienda: nella vista 'Tutti gli outlet' la colonna Rettifica si scrive e si salva come rettifica dell'azienda su quella voce, non attribuita a nessun punto vendita né alla Sede (per esempio una correzione sugli stipendi o sulla merce dell'intera azienda). Scrivi il totale che vuoi per la voce: la parte che non viene già dalle rettifiche dei punti vendita e della Sede si salva come rettifica d'azienda. Entra nei totali, nel Risultato consuntivo e negli scostamenti della vista 'Tutti gli outlet', non nelle schede dei singoli punti vendita. Per tornare alla sola somma dei punti vendita riscrivi quel numero. Nella vista 'Tutti gli outlet' il Consuntivo non si scrive: si inserisce scegliendo il singolo punto vendita.",
          "Nella vista Mensile il preventivo dei costi di ogni mese è quello del Business Plan (la scheda del punto vendita); se nel Confronto scrivi a mano un preventivo mensile diverso, vale quello.",
          "Lo scostamento è consuntivo + rettifica − preventivo. Nei costi è rosso quando si spende più del previsto; nei ricavi è verde quando si incassa più del previsto e rosso quando si incassa meno. Le rettifiche entrano nelle righe e nei totali Costi e Ricavi.",
          "Anno proiettato (vista Annuale): è il risultato che tiene conto di tutto. Voce per voce e mese per mese prende il consuntivo dove c'è e il preventivo dove manca (per esempio i ricavi da gennaio a ottobre dal consuntivo, novembre e dicembre e i costi senza consuntivo dal preventivo), poi aggiunge le rettifiche. Lo trovi nel riquadro in alto 'Anno proiettato', nella riga 'Anno proiettato dopo le imposte' sotto il risultato del preventivo e nei riquadri in fondo; anche 'Scostamento costi' e 'Scostamento ricavi' in alto confrontano l'anno proiettato con il preventivo. Il risultato del preventivo invece non cambia con le rettifiche: è la previsione di partenza. Esempio: una rettifica di -100.000 sugli stipendi migliora l'anno proiettato di 100.000. Nella vista Mensile il riepilogo del mese somma consuntivo e rettifiche del mese, e il riquadro 'Anno proiettato' comprende anche le rettifiche dell'anno.",
          "In fondo trovi due righe di riepilogo: il preventivo (prima delle imposte, imposte, dopo le imposte) e l'anno proiettato con le rettifiche (prima delle imposte, imposte, dopo le imposte)."
        ]
      },
      {
        "heading": "Le Imposte",
        "body": "Nella vista aggregata 'Tutti gli outlet' puoi inserire l'importo annuale delle imposte sul reddito (un unico numero, positivo, per tutta l'azienda): si salva da solo appena esci dalla casella. Il sistema lo ripartisce automaticamente sui punti vendita aperti, in proporzione ai loro ricavi (la Sede non riceve quota). Se guardi il singolo punto vendita, l'importo delle imposte è già la quota calcolata per quel punto vendita e non è modificabile da lì."
      },
      {
        "heading": "Scheda Inserimento Rapido",
        "body": "È il modo più veloce per inserire i corrispettivi (i ricavi) mese per mese: una tabella con tutti i punti vendita in colonna e due righe, una per il Preventivo (la previsione) e una per il Consuntivo (il dato reale, definitivo, dei mesi già chiusi). Scegli il mese con i pulsanti in alto, poi scrivi gli importi nelle caselle: ogni cella si salva da sola appena esci da essa. Questi numeri alimentano direttamente sia il Business Plan che il Conto Economico. Sotto l'etichetta della riga Consuntivo c'è il pulsante \"Proponi da chiusure cassa\": somma le chiusure di cassa confermate del mese (quelle che le cassiere inseriscono da Chiusura cassa e che si vedono in Incassi giornalieri), somma corrispettivi e fatture del negozio, scorpora l'IVA al 22 % (aliquota fissa) e mostra una tabella con, per ogni punto vendita, le giornate chiuse sul totale del mese (⚠ se il mese non è coperto per intero), l'incassato lordo, il consuntivo proposto netto IVA e quello attuale. Niente viene scritto da solo: con \"Usa\" accetti il valore di un punto vendita, con \"Usa tutti\" tutti insieme; il valore finisce nella riga Consuntivo come se lo avessi digitato (granitico). Dal primo giorno del mese successivo alle 9 il consuntivo del mese appena chiuso si scrive da solo: per ogni negozio che ha chiusure di cassa si sommano corrispettivi e fatture delle chiusure confermate (i giorni senza chiusura e quelli di negozio chiuso contano zero), si toglie l'IVA al 22 % e il risultato sostituisce quello che c'era nella riga Consuntivo. Se un negozio ha chiusure del mese ancora in bozza, per quel negozio non si scrive niente: gli indirizzi indicati in Impostazioni → Report incassi serale ricevono l'elenco delle bozze, e il giro si ripete ogni mattina alle 9 finché non sono confermate. Una volta scritto, il consuntivo di quel mese non si ricalcola più da solo: le correzioni fatte dopo restano, e per una correzione a mano c'è la colonna Rettifica del Confronto. I negozi senza chiusure di cassa continuano a ricevere il consuntivo dal registro corrispettivi, solo se la cella è vuota.",
        "steps": [
          "Clicca sul mese che vuoi compilare (in alto, pulsanti Gen-Dic).",
          "Nella riga 'Preventivo' scrivi l'importo previsto per ciascun punto vendita.",
          "Nella riga 'Consuntivo' scrivi l'importo reale (solo per mesi già chiusi): questo dato è considerato definitivo.",
          "Esci dalla casella (clic altrove o tasto Tab) per salvare: non serve alcun pulsante.",
          "Per i mesi in cui le cassiere usano Chiusura cassa: premi \"Proponi da chiusure cassa\" e accetta i valori con \"Usa\" o \"Usa tutti\" invece di ricopiarli a mano."
        ]
      },
      {
        "heading": "Esportare il bilancio",
        "body": "Dalla scheda 'Preventivo vs Consuntivo' puoi generare un file Excel con il bilancio consuntivo del periodo scelto, tramite il pulsante 'Esporta bilancio' in alto a destra. È disponibile per tutti, anche in sola lettura.",
        "steps": [
          "Vai nella scheda 'Preventivo vs Consuntivo'.",
          "Clicca 'Esporta bilancio' in alto a destra.",
          "Segui le indicazioni nella finestra che si apre per scaricare il file Excel."
        ]
      }
    ],
    "faq": [
      {
        "q": "Perché non riesco a modificare i costi di un punto vendita?",
        "a": "O non hai il permesso di approvazione (modalità sola lettura, riservata a chi gestisce i budget), oppure quel preventivo è già stato approvato e quindi bloccato. In quest'ultimo caso serve che chi approva lo sblocchi, indicando un motivo."
      },
      {
        "q": "Cosa vuol dire il pallino colorato accanto ad alcuni importi?",
        "a": "Segnala che quel valore è ancora un dato segnaposto (provvisorio, non ancora confermato dall'operatrice) e va controllato e confermato."
      },
      {
        "q": "Il consuntivo dei ricavi si riempie da solo?",
        "a": "Sì, per i mesi chiusi. Ogni notte, quando un mese è finito da almeno due giorni e gli incassi giornalieri lo coprono per intero (al massimo tre giorni mancanti), il consuntivo ricavi di ogni punto vendita si scrive da solo con la somma degli incassi netti IVA, come dato reale (granitico). Si riempiono solo le celle vuote: un consuntivo già inserito non viene mai sovrascritto, e i mesi di apertura parziale restano da inserire a mano. Se una chiusura di cassa viene corretta dopo la conferma, anche gli incassi giornalieri si aggiornano da soli."
      },
      {
        "q": "Qual è la differenza tra Preventivo e Consuntivo?",
        "a": "Il Preventivo è la previsione, un numero che si può sempre correggere. Il Consuntivo è il dato reale del mese chiuso: una volta inserito è considerato definitivo ('granitico') e rappresenta ciò che è davvero successo."
      },
      {
        "q": "Se cambio pagina o punto vendita senza cliccare Salva, perdo i dati inseriti?",
        "a": "No. Ogni casella si salva automaticamente non appena esci da essa (vedi la conferma verde), compreso il consuntivo annuale. I ricavi della scheda Business Plan si leggono soltanto: i mesi si inseriscono in 'Inserimento Rapido' o in 'Preventivo vs Consuntivo'."
      },
      {
        "q": "Dove inserisco i corrispettivi (ricavi) mese per mese nel modo più veloce?",
        "a": "Nella scheda 'Inserimento Rapido': è pensata apposta per inserire in pochi secondi preventivo e consuntivo di tutti i punti vendita, mese per mese."
      }
    ]
  },
  {
    "path": "/chiusura-cassa",
    "tutorials": ["chiusura-cassa-negozio"],
    "icon": "Wallet",
    "title": "Chiusura cassa",
    "description": "La pagina Chiusura cassa è lo specchietto incassi del negozio, in cinque blocchi. 1) Incassi del giorno: totale corrispettivi dello scontrino di chiusura (con l'unica foto obbligatoria), più le vendite con fattura, uguale il totale incassato, che deve coincidere con la somma dei mezzi di pagamento (contanti, POS, pay by link, bonifico). 2) Spese pagate con i contanti e rimborsi a cliente. 3) Versamento in banca. 4) Fondo cassa contato stasera. 5) Contanti ancora da versare, contati stasera. I punti 4 e 5 sono obbligatori: senza quei due numeri la conferma si ferma e un avviso al centro dice cosa contare. Se il fondo scritto nel punto 4 è molto diverso da quello di tutti i giorni (il gestionale lo ricava dalle ultime 30 chiusure confermate del negozio, e solo se un fondo abituale esiste davvero), compare un avviso giallo sotto il campo, appena esci dalla casella: quasi sempre significa che nel punto 4 sono finiti i contanti da versare, che vanno nel punto 5. Se il fondo è cambiato davvero l'avviso si vede solo la prima sera, perché dalla seconda il fondo di ieri è già quello nuovo. È solo un avviso: il fondo lo conta chi è in negozio, il gestionale non lo riscrive mai da solo e la chiusura si conferma lo stesso. Dalla foto unica il gestionale legge totale, contanti e le chiusure dei POS e li propone nei campi ancora vuoti, da controllare sempre; le spese e il versamento hanno la loro foto e la loro lettura. La pagina controlla in tempo reale che la giornata quadri, sia sugli incassi sia sul contante, riconosce gli annulli in contanti letti dalla foto e alla conferma il giorno diventa definitivo. Chi amministra (super advisor e contabile) usa la stessa pagina scegliendo il punto vendita. Per chi chiude la cassa in negozio, qui sotto c'è la guida passo passo «Chiusura cassa del negozio, dal telefono», con le schermate e il PDF da stampare. Se cambi giorno o negozio con la chiusura non salvata, il gestionale la salva prima in bozza e lo dice («Bozza del … salvata prima di cambiare»): le cifre scritte non si perdono più.",
    "sections": [
      {
        "heading": "Il giorno da chiudere",
        "body": "In alto vedi il punto vendita e il giorno (di default oggi). Con le frecce passi al giorno precedente o successivo; non si può andare oltre oggi. Sotto il giorno compare lo stato: \"Bozza\" finché non confermi, \"Confermata\" dopo. In fondo alla pagina il calendario del mese mostra i giorni già confermati in verde, quelli in bozza in arancione, quelli mancanti in rosso e i giorni di negozio chiuso in grigio: tocca un giorno per aprirlo."
      },
      {
        "heading": "1. Incassi del giorno: corrispettivi + fatture = totale incassato",
        "body": "Scrivi il totale corrispettivi come compare sullo scontrino di chiusura e fotografalo con il pulsante \"Foto\" sotto il campo: è l'unica foto della giornata ed è obbligatoria, senza non si può confermare (fa eccezione il giorno di negozio chiuso). Metti nell'inquadratura lo scontrino di chiusura del registratore e accanto le chiusure dei POS: il link \"Guarda un esempio\", nel testo sotto il titolo del blocco, apre la foto d'esempio di come deve essere (tutto nella stessa foto, dritto, ben illuminato, con i totali leggibili). Sotto c'è la riga \"+ Fatture\": le vendite fatte con fattura non passano dallo scontrino, quindi si sommano ai corrispettivi e non sono un mezzo di pagamento. La riga \"= Totale incassato\" è la somma dei due. Quello che la cliente ha pagato per la fattura va però anche nelle righe di come è stato incassato, come ogni altra vendita: se ha pagato una parte col POS e una in contanti, la riga del POS è quella della chiusura del terminale (che comprende la fattura) e i contanti sono quelli dello scontrino di chiusura più la parte della fattura, perché il registratore la fattura non la vede. Se lo dimentichi, sopra la riga \"Somma mezzi di pagamento\" compare un riquadro giallo \"La fattura non è nelle righe dei pagamenti\" con quanto aggiungere a ogni riga (la parte POS letta dalla foto, la parte in contanti solo se è proprio l'eccedenza contata in cassa) e il pulsante che lo scrive e lo annota. Il controllo \"Le righe POS superano il registratore\" tiene conto delle fatture: la parte di fattura pagata col POS non fa più comparire l'avviso. Se il totale resta a zero mentre la foto dello scontrino dice un'altra cifra, il campo diventa rosso e alla conferma compare un avviso al centro con il numero letto e il pulsante per scriverlo: scrivere gli importi solo nelle note non basta, perché la giornata non entrerebbe negli incassi del mese e la cassa risulterebbe non quadrare. Se davvero non hai venduto nulla puoi confermare lo zero. Il numero da scrivere è il corrispettivo dello scontrino di chiusura, cioè le vendite meno annulli e resi: è quello che il gestionale propone dalla foto. Se il totale scritto è diverso dal corrispettivo per più di un euro, sotto il campo compare un riquadro giallo e alla conferma un avviso al centro con il numero della foto: puoi scriverlo con un tocco oppure confermare il tuo, perché la lettura della foto può sbagliare. Poi, sotto \"Come è stato incassato\", un importo per ogni mezzo di pagamento configurato per il tuo negozio, nell'ordine: Contanti, poi tutti i POS (per esempio POS MPS, POS MPS Amex, POS BCC, POS BCC Amex), poi Pay by link e Bonifico. Sui POS non c'è il pulsante foto: le chiusure dei terminali stanno nella foto unica. Dopo lo scatto compare sotto la foto la scritta \"lettura…\" e poi \"dalla foto: importo\": nei campi ancora vuoti il gestionale scrive il totale corrispettivi, i contanti e, se nella foto ci sono le chiusure dei POS, l'importo di ogni terminale nella sua riga (prima confronta il numero di terminale stampato sullo scontrino con l'\"ID terminale POS\" del canale, poi riconosce la banca stampata, per esempio BCC, e mette l'Amex sulla riga Amex; senza indizi usa la riga POS rimasta libera). Se avevi già scritto un importo diverso il chip diventa arancione con il pulsante \"usa\" per copiarlo; con \"(da controllare)\" o \"?\" la lettura è incerta e va verificata sullo scontrino; \"lettura non riuscita\" ha il pulsante \"riprova\". I numeri letti sono una proposta per totale e contanti; per i POS invece vale lo scontrino: se nella foto c'è la chiusura di un POS, la sua riga deve avere lo stesso importo, al centesimo. Una riga POS vuota o diversa dallo scontrino diventa rossa con la scritta \"lo scontrino di questo POS nella foto dice …\" e il pulsante per scriverlo, e alla conferma compare l'avviso \"Le righe POS non sono uguali agli scontrini\": la chiusura non si conferma finché le righe non coincidono, e scrivere l'importo solo nella nota non basta. Si controllano solo i POS che compaiono nella foto. Quando lo scontrino ha il numero di terminale della riga, la riga deve essere uguale; quando il terminale non si riconosce, l'importo può stare nella riga del POS che hai usato davvero, ma nelle righe POS non può mancare. L'unica eccezione è il POS rimasto aperto un altro giorno: se la foto di ieri lo riconosce, o se togli quelle vendite con \"Togli dal POS\" (che lo scrive in nota), la riga vale lo scontrino meno quelle vendite. Se la lettura della foto è incerta (\"da controllare\") la riga rossa resta come avviso ma la conferma non si ferma; mentre la foto si sta ancora leggendo la conferma aspetta qualche secondo. Se la foto è stata letta male, rifai la foto o tocca \"riprova\"; se non basta, l'amministrazione può confermare lo stesso. Puoi scrivere gli importi con la virgola (es. 1.234,50). In fondo al blocco la riga \"Somma mezzi di pagamento\" confronta i mezzi con il totale incassato: verde se coincide, rossa con la differenza altrimenti. Se un canale è segnato \"fuori totale\" il suo importo non entra nel confronto. Sul telefono l'account di negozio vede solo questa pagina e il Profilo, con le due voci nella barra in basso: niente menu laterale né fascia del tenant.",
        "steps": [
          "Tocca \"Foto\" sotto il totale: con l'account di negozio si apre direttamente la fotocamera del telefono; scatta lo scontrino di chiusura con accanto le chiusure dei POS. Dal computer la foto si può anche trascinare sul riquadro delle foto. Chi amministra (super advisor, contabile) vede invece la scelta tra fotocamera e galleria, per caricare una foto ricevuta dal negozio",
          "Controlla i numeri proposti e completa quelli mancanti: prima Contanti, poi i POS uno dietro l'altro, poi gli altri mezzi; se ci sono vendite con fattura scrivile nella riga \"+ Fatture\"",
          "Le anteprime compaiono accanto al pulsante: toccane una per vederla a schermo intero",
          "Finché la chiusura è in bozza puoi togliere una tua foto sfocata con la X sull'anteprima"
        ]
      },
      {
        "heading": "Controllo con la foto e «Chiedi aiuto»",
        "body": "Quando la foto dello scontrino di chiusura è stata letta e hai scritto il totale, sotto le righe dei pagamenti compare il riquadro del controllo con la foto: verde se i numeri tornano, giallo se qualcosa non torna. Mette a confronto tre voci: il corrispettivo dello scontrino con il totale che hai scritto, le chiusure dei POS della foto con le righe POS, e i contanti che risultano dal conto (corrispettivo più fatture meno POS e altri mezzi) con la riga Contanti. La riga che non torna è in rosso con la differenza, e sotto c'è scritto cosa controllare. Quando il POS è giusto ma il totale supera il corrispettivo dello scontrino, decide il cassetto (fondo e da versare contati). Se il cassetto è sotto esattamente di quella cifra, i contanti scritti sono quelli del registratore, che a volte conta anche gli annulli o una carta battuta come contanti: il pulsante \"Scrivi totale … e contanti …\" mette il corrispettivo e i contanti giusti, con la nota. Se invece il cassetto torna al centesimo, i soldi ci sono ma una vendita non ha lo scontrino fiscale (per esempio la carta è finita, Valdichiana 20/12/2026): compare il riquadro rosso \"Non puoi ancora confermare\", con i passi per battere lo scontrino e fare una seconda chiusura (vedi le domande frequenti). Se il cassetto non è ancora contato, il riquadro chiede di contarlo prima di proporre qualcosa. I pulsanti compaiono anche nell'avviso al centro \"Il totale non è quello della foto\". Se lo scontrino non esce perché è finita la carta, dopo aver messo il rotolo nuovo controlla che lo scontrino fiscale sia uscito davvero. Se non riesci comunque a far tornare la chiusura, non lasciarla a metà: tocca \"Chiedi aiuto\" sopra i pulsanti in fondo, scrivi cosa non ti torna e invia. La chiusura si salva in bozza e l'amministrazione riceve subito per mail i numeri scritti, quelli letti dalla foto e il tuo messaggio; rispondendo, scrive al negozio. Quando ti hanno risposto, sistema e conferma la chiusura."
      },
      {
        "heading": "2. Spese cassa e rimborsi a cliente",
        "body": "Ogni uscita pagata con i contanti del negozio è una riga a sé, e ci sono tre tipi. \"Spesa cassa\" ha importo, descrizione e il pulsante per fotografare lo scontrino (facoltativo, ma senza foto potrà esserti chiesto un chiarimento). \"Rimborso a cliente\" ha importo e una nota di spiegazione obbligatoria, nessuna foto. \"Fattura pagata in contanti\" serve quando con i soldi della cassa si paga la fattura di un fornitore: importo, fornitore e numero della fattura (obbligatori) e la foto della fattura; i soldi escono dal cassetto ma il costo resta quello della fattura e non viene contato due volte nei costi del negozio. Se scrivi fornitore e numero, il gestionale trova quella fattura nello Scadenzario e la segna pagata in contanti con la data di questa chiusura, senza che nessuno debba farlo a mano (per chiuderne una ancora aperta aspetta che la chiusura sia verificata con la banca e che la cassa torni). Tutti e tre riducono il contante atteso in cassa. Il totale della sezione compare in alto a destra; una riga si toglie con il cestino. Importante: la spesa va scritta nella chiusura dello stesso giorno in cui si paga. Scritta giorni dopo, la cassa risulta in ammanco anche se i conti sono giusti (è il caso di Palmanova del 3 novembre 2026).",
        "steps": [
          "Tocca \"Spesa cassa\", \"Rimborso a cliente\" o \"Fattura pagata in contanti\" per aggiungere una riga",
          "Scrivi importo e descrizione (per il rimborso il motivo è obbligatorio, per la fattura fornitore e numero)",
          "Per la spesa e per la fattura, fotografa il documento con il pulsante della riga"
        ]
      },
      {
        "heading": "3. Versamento in banca",
        "body": "Qui registri il versamento fatto oggi, se c'è stato: importo, causale (es. ATM MPS) e la foto della ricevuta, che viene letta e proposta nel campo se era vuoto. Se oggi non hai versato, lascia 0: i contanti restano in cassa e li conti nel blocco 5. Se i cedolini sono due o più (succede a fine mese: un versamento dei contanti fino al 30 e un altro di quelli fino al 2), tocca «Ho un altro cedolino di versamento»: quello già scritto diventa il cedolino 1 e si apre il cedolino 2, ognuno con il suo importo, la sua causale e la sua foto. Con «Aggiungi un altro cedolino» ne aggiungi altri, con il cestino ne togli uno. Il versamento della giornata è la somma dei cedolini, e ogni mattina il gestionale cerca in banca ogni cedolino da solo: la giornata risulta versata quando li ha trovati tutti."
      },
      {
        "heading": "4. Fondo cassa contato stasera",
        "body": "Il fondo fisso che resta in cassa per domani, contato a fine giornata, senza gli incassi che aspettano il versamento. La prima volta, quando non esiste ancora una chiusura confermata precedente per il negozio, compare il riquadro della partenza, da compilare una volta sola: \"Fondo cassa di ieri\" (il contante fisso che c'era in cassa stamattina) e \"Contanti ancora da versare di ieri\" (incassi dei giorni scorsi non ancora portati in banca; 0 se non ce n'erano). Se non conosci i due valori, usa il campo \"Contanti in cassa adesso, tutti\": conta tutto il contante nel cassetto prima del versamento e scrivilo; il gestionale ricava la partenza togliendo gli incassi in contanti di oggi e rimettendo spese e rimborsi, e te la mostra sotto il campo. Dalla seconda sera la partenza arriva da sola dall'ultima chiusura confermata (fondo contato + contanti da versare contati). Il campo è obbligatorio: finché è vuoto ha il bordo rosso e il pulsante \"Conferma chiusura\" apre un avviso al centro dello schermo che spiega cosa contare e porta al punto con un tocco. Se te ne accorgi il giorno dopo, usa \"Chiedi riapertura\": la richiesta arriva a chi amministra sia negli avvisi del gestionale sia per mail, con negozio, giorno e motivo. È il numero da cui riparte la sera dopo: senza, la giornata resta senza quadratura e serve una riapertura il giorno seguente."
      },
      {
        "heading": "5. Contanti ancora da versare, contati stasera",
        "body": "Gli incassi in contanti, di oggi e dei giorni scorsi, che aspettano il prossimo versamento: contali separatamente dal fondo e scrivili qui. Dopo un versamento qui resta solo quello che non hai portato in banca. Sotto il campo la riga \"Contante atteso in cassa\" mostra il conto del gestionale: fondo di ieri + contanti da versare di ieri + contanti di oggi − spese cassa − rimborsi − versamento; lo confronta con quello che hai contato (fondo + da versare): verde se quadra, altrimenti eccedenza o ammanco con l'importo. Esempio: ieri sera fondo 200 e da versare 500; oggi contanti 300, spese 20, versamento 500. Atteso: 200 + 500 + 300 − 20 − 500 = 480. Se stasera conti fondo 200 e da versare 280, quadra; se conti 200 e 250, ammanco di 30. Anche questo campo è obbligatorio, con lo stesso avviso al centro del punto 4. Se qui finisce per sbaglio il contante atteso in tutta la cassa (fondo compreso), il gestionale se ne accorge: compare un riquadro giallo, e alla conferma un avviso al centro, che dice quanto sono i contanti da versare tolto il fondo, con un pulsante che scrive il numero giusto. Puoi sempre confermare com'è, perché il contante in cassa lo vedi solo tu. Se in cassa non è rimasto nulla oltre al fondo (per esempio hai versato tutto, o oggi non hai incassato contanti), spunta la casella \"Oggi in cassa non c'è altro oltre al fondo\": vale 0,00 € da versare, il campo si blocca su zero e la chiusura si può confermare. Togliendo la spunta il campo torna libero. Un ultimo controllo, nato il 12/10/2026 a Franciacorta: se in cassa manca esattamente la cifra che la foto dello scontrino segna come annulli, non e' un ammanco, e' un annullo in contanti. Succede quando uno scontrino pagato in contanti viene annullato (un reso, un buono al cliente, una vendita rinunciata): quei soldi non sono entrati in cassa, ma nei totali del registratore ci sono ancora. Compare un riquadro giallo, e alla conferma un avviso al centro, con il totale e i contanti al netto dell'annullo e il pulsante \"Togli l'annullo\" che li scrive in un gesto solo; poi spiega in nota com'e' andata. Se invece i contanti che hai contato sono giusti puoi confermare com'e'. Gli annulli da soli non fanno comparire niente: sono normali (scontrini sbagliati e subito rifatti) e la cassa quadra lo stesso."
      },
      {
        "heading": "Rispetto all'obiettivo",
        "body": "Solo per chi amministra (super advisor e contabile), non per l'account di negozio: sotto il blocco 1, appena c'è un totale, compare il riquadro \"Rispetto all'obiettivo\" (solo se per il mese c'è un budget ricavi nell'Inserimento rapido). Lo stesso confronto è nel dettaglio della giornata in Incassi giornalieri. L'obiettivo di oggi è la quota del budget del mese assegnata a questo giorno: il gestionale distribuisce il budget sui giorni con un peso per giorno della settimana e per i festivi, ricavato dagli ultimi 12 mesi di incassi del punto vendita (in bassa stagione il weekend pesa di più, in alta stagione lavorano anche i feriali). Tre righe: \"Oggi\" (incassato su obiettivo del giorno), \"Settimana a oggi\" (da lunedì a oggi) e \"Mese a oggi\", ognuna con l'etichetta in linea, sopra o sotto e la percentuale. Le fasce non sono uguali: il singolo giorno oscilla molto, quindi è \"in linea\" entro ±30 %; la settimana entro ±15 %; il mese entro ±8 %. Un martedì sotto del 20 % è normale; una settimana sotto del 20 % no. Le giornate mancanti (non ancora chiuse) non contano né nell'incassato né nell'atteso."
      },
      {
        "heading": "6. Salvare e confermare",
        "body": "\"Salva bozza\" memorizza quello che hai scritto senza chiudere il giorno: puoi tornarci più tardi. \"Conferma chiusura\" rende il giorno definitivo: serve la foto dello scontrino di chiusura e, se il totale o il fondo cassa non quadrano, una nota che spieghi la differenza. Se mancano foto facoltative (scontrini delle spese, ricevuta del versamento) compare un avviso con l'elenco: puoi tornare a fotografare o confermare comunque, sapendo che potrà esserti chiesto un chiarimento. Nel campo \"Chi ha fatto la chiusura\" scrivi il tuo nome: viene ricordato sul telefono per le volte successive. Dopo la conferma i campi diventano di sola lettura.",
        "steps": [
          "Controlla che le due righe di quadratura siano verdi: \"Somma mezzi di pagamento\" nel blocco 1 e \"Contante atteso in cassa\" nel blocco 5 (o scrivi una nota se non lo sono)",
          "Tocca \"Conferma chiusura\"; se compare l'avviso delle foto mancanti scegli \"Torna a fotografare\" o \"Conferma comunque\"",
          "Se hai sbagliato qualcosa dopo la conferma, tocca \"Chiedi riapertura\" e indica il motivo: chi amministra riceve un avviso e può riaprire la giornata"
        ]
      },
      {
        "heading": "Negozio chiuso",
        "body": "Nei giorni di chiusura del negozio spunta \"Negozio chiuso\" e conferma: la giornata viene registrata a zero, senza foto, così il calendario del mese non ha buchi e fondo cassa e contanti da versare passano invariati al giorno successivo."
      }
    ],
    "faq": [
      {
        "q": "Non riesco a far tornare la chiusura: cosa faccio?",
        "a": "Guarda il riquadro del controllo con la foto sotto le righe dei pagamenti: dice quale voce non torna (corrispettivo, POS o contanti) e di quanto, e quando il POS è giusto, dopo che hai contato il cassetto, propone con un pulsante il totale e i contanti corretti oppure di segnare una vendita senza scontrino fiscale. Se ancora non torna, tocca \"Chiedi aiuto\" in fondo alla pagina: la chiusura si salva in bozza e l'amministrazione riceve subito i numeri e la foto. Non andare via con la chiusura in bozza senza averlo fatto."
      },
      {
        "q": "Ho incassato una vendita ma lo scontrino fiscale non è uscito: cosa scrivo?",
        "a": "Scrivi i contanti contati e le chiusure dei POS come sono. La chiusura non si conferma finché lo scontrino non c'è: riapri il registratore anche se hai già fatto la chiusura, batti lo scontrino che manca, fai una seconda chiusura e fotografa tutte e due (\"Fotografa la seconda chiusura\" nel riquadro rosso). Il gestionale le somma e il blocco sparisce. Se stasera non si può proprio, usa l'ultima possibilità, \"Chiudi ugualmente\". La volta dopo, quando cambi il rotolo, controlla che lo scontrino fiscale sia uscito davvero."
      },
      {
        "q": "Ho fatto la foto ma il numero proposto è sbagliato: cosa faccio?",
        "a": "Correggi il campo a mano: la lettura automatica è solo una proposta e non sostituisce mai quello che scrivi. Il chip sotto la foto resterà arancione con il valore letto, così chi controlla vede la differenza; se la foto è sfocata o tagliata, rifalla con \"Altra foto\" e usa \"riprova\"."
      },
      {
        "q": "Ho inserito una giornata sbagliata o di prova: come la cancello per rifarla?",
        "a": "Può farlo solo il super advisor: in fondo alla pagina, accanto ai pulsanti principali, c'è \"Cancella giornata\" (icona del cestino). Chiede conferma e un motivo facoltativo, poi toglie importi, spese, rimborsi, foto e il ricavo giornaliero che quella chiusura aveva creato: la giornata torna vuota e si può reinserire da zero. L'operazione resta tracciata tra le notifiche. Chi non è super advisor può solo chiedere la riapertura."
      },
      {
        "q": "Ho due cedolini di versamento nella stessa giornata: come li scrivo?",
        "a": "Nel blocco 3 scrivi il primo come al solito, poi tocca «Ho un altro cedolino di versamento»: compare il cedolino 2 con i suoi campi e il suo pulsante Foto. Non sommarli a mano in un solo importo: in banca arrivano come due movimenti separati e il riscontro li cerca uno per uno."
      },
      {
        "q": "Non riesco a confermare: dice che manca la foto dello scontrino di chiusura",
        "a": "È l'unica foto obbligatoria: tocca \"Foto\" sotto il campo del totale corrispettivi, scatta lo scontrino di chiusura del registratore e riprova. Solo il giorno di negozio chiuso non la richiede. Le chiusure dei POS vanno nella stessa foto, accanto allo scontrino di chiusura. Le altre foto (scontrini delle spese, ricevuta del versamento) sono facoltative, ma senza potrà esserti chiesto un chiarimento."
      },
      {
        "q": "Il totale incassato non quadra con i mezzi di pagamento, cosa faccio?",
        "a": "Ricontrolla gli importi dei singoli mezzi rispetto agli scontrini di chiusura dei POS e al contante contato, e controlla di aver messo le vendite con fattura nella riga \"+ Fatture\" (si sommano ai corrispettivi) e non tra i mezzi di pagamento. Il caso tipico: una fattura pagata con il POS o in contanti fa incassare più dello scontrino; con la fattura scritta nella sua riga e i soldi della fattura aggiunti alle righe Contanti e POS il totale torna, e il riquadro giallo \"La fattura non è nelle righe dei pagamenti\" li aggiunge con un tocco. Se la differenza è reale, scrivi nelle Note cosa è successo: la conferma è permessa con una nota, così chi amministra sa come leggerla."
      },
      {
        "q": "Mi chiede il \"fondo cassa di ieri\" e i \"contanti ancora da versare di ieri\": cosa devo scrivere?",
        "a": "Sono la partenza del contante: il fondo fisso che c'era in cassa stamattina e gli incassi dei giorni scorsi non ancora versati. Li chiede solo la prima volta, quando non esiste ancora una chiusura confermata precedente per il negozio con il fondo contato; dai giorni successivi li prende da solo dall'ultima chiusura confermata. Se non li sai, usa il campo \"Contanti in cassa adesso, tutti\": conta tutto il contante nel cassetto prima di fare il versamento e scrivilo; il gestionale ricava la partenza togliendo gli incassi in contanti di oggi e rimettendo spese e rimborsi pagati in contanti, e la mostra sotto il campo. Poi conta e scrivi separatamente il fondo che resta per domani (blocco 4) e i contanti che aspettano il versamento (blocco 5)."
      },
      {
        "q": "Dove metto una vendita con fattura?",
        "a": "Nella riga \"+ Fatture\" del blocco 1, che si somma ai corrispettivi per fare il totale incassato. Il modo in cui il cliente ha pagato la fattura (POS, bonifico, contanti) va invece nel mezzo di pagamento corrispondente, come per qualunque altra vendita: così la somma dei mezzi torna con il totale incassato."
      },
      {
        "q": "La foto ha compilato i POS: posso fidarmi?",
        "a": "Il gestionale legge ogni scontrino di chiusura POS presente nella foto e lo mette nella riga del suo terminale, riconosciuto dal numero TML registrato in anagrafica (anche se nella foto una cifra si legge male). Lo scontrino di un POS di riserva, con un TML non registrato, va sulla riga della sua banca (Nexi/MPS, BCC, American Express), e più scontrini della stessa riga si sommano: sotto il campo compare \"Dalla foto: 288,00 + 145,56 = 433,56\" con il TML di ciascuno. Se lo scontrino non dice né terminale né banca usa la riga POS ancora libera. Va controllato sempre con gli scontrini in mano: se un importo è sulla riga sbagliata, correggilo a mano. Compila solo i campi vuoti, mai quelli che hai già scritto."
      },
      {
        "q": "Ieri sera un POS non ha chiuso (manca la linea, errore di collegamento): cosa faccio?",
        "a": "Se lo scontrino del POS riporta solo i totali (per esempio \"TOTALI LOCALI\") la chiusura non è riuscita: il gestionale lo riconosce dalla foto e mostra il riquadro giallo \"POS non chiuso\". Quelle vendite restano sul giorno in cui le hai fatte, insieme al pagato elettronico del registratore. La mattina dopo, appena arrivi e prima di vendere, chiudi quel POS: così si azzera e la sera la chiusura riporta solo la giornata. Se non lo hai fatto, lo scontrino POS della sera dopo comprende anche le vendite del giorno prima e le righe POS superano il pagato elettronico del registratore. Il gestionale se ne accorge: se la differenza è esattamente l'importo del POS rimasto aperto, il riquadro lo dice, e il pulsante toglie quella cifra dalla riga POS e scrive la spiegazione nelle note. Alla conferma compare anche un avviso al centro; se i POS di oggi sono davvero quelli puoi confermare com'è. Il riscontro con la banca non cambia: la banca accredita le vendite sul giorno in cui sono state fatte."
      },
      {
        "q": "Ho incassato più di quello che dice lo scontrino di chiusura: perché non posso confermare?",
        "a": "Quello che conta è lo scontrino fiscale del registratore, non il programma di cassa: ogni euro incassato deve avere il suo scontrino. Se POS, contanti contati e altri pagamenti (fatture escluse) superano il corrispettivo della foto, compare il riquadro rosso \"Non puoi ancora confermare\" e \"Conferma chiusura\" resta spento. Conta anche il cassetto: se fondo e da versare contati danno più contanti dell'atteso, la differenza vale come incassata. Pochi euro in più (fino a 5) tutti nei contanti sono un resto sbagliato, non uno scontrino da ribattere: restano una differenza di cassa da spiegare nella nota. Più di 5 € in più nel cassetto bloccano, tranne quando nella chiusura precedente mancava la stessa cifra: allora è il fondo sbagliato del giorno prima che si rimette a posto. Il cassetto conta solo se la chiusura del giorno prima è confermata: se è ancora in bozza o manca, i contanti in più restano una differenza di cassa da spiegare nella nota. Quando il blocco viene dal cassetto, il primo passo è ricontrollare fondo, contanti da versare e versamento scritto. Cerca la vendita della cifra indicata; se lo scontrino è uscito, rifai la foto della chiusura giusta. Se non è uscito, battilo adesso anche se hai già fatto la chiusura: riapri il registratore, batti lo scontrino che manca e fai una seconda chiusura, poi tocca \"Fotografa la seconda chiusura\". Il gestionale riconosce la seconda chiusura dal numero di chiusura stampato (consecutivo e con la stessa data), somma le due e il blocco sparisce; con lo stesso numero vale l'ultima foto, come una foto rifatta. Solo se lo scontrino stasera non si può proprio battere (carta finita, registratore guasto) c'è l'ultima possibilità: spunta \"Ho provato tutti i passi e i conti non tornano\", scrivi il motivo e tocca \"Chiudi ugualmente\". Il totale diventa quello del registratore, la chiusura resta segnata in rosso con il nome e l'amministrazione riceve subito una mail. Se lo scontrino lo batti un altro giorno, la chiusura di quel giorno lo riconosce da sola."
      },
      {
        "q": "Una cliente ha pagato ma il registratore non ha emesso lo scontrino: cosa faccio?",
        "a": "Battilo la sera stessa, anche dopo la chiusura del registratore, e fotografa tutte e due le chiusure (vedi la domanda prima). Se non si può, usa l'ultima possibilità del riquadro rosso, \"Chiudi ugualmente\": il corrispettivo resta quello del registratore e i pagamenti quelli incassati, con la nota. Il giorno in cui lo batti il corrispettivo supera i pagamenti della stessa cifra: il gestionale lo riconosce anche se sono passati più giorni, mostra il riquadro verde \"È lo scontrino di una chiusura precedente\" e scrive da solo la nota se è vuota. Non togliere la cifra dal POS: la banca la accredita sul giorno in cui è stata pagata, e il riscontro con la banca andrebbe in differenza."
      },
      {
        "q": "Ho confermato per sbagliato: posso correggere?",
        "a": "Dopo la conferma il giorno è in sola lettura. Tocca \"Chiedi riapertura\", spiega il motivo e chi amministra (super advisor o contabile) riceverà un avviso per riaprire la giornata; a quel punto potrai correggerla e confermarla di nuovo."
      },
      {
        "q": "Non vedo nessun canale di incasso (contanti, POS…)",
        "a": "I canali vengono configurati da chi amministra nella pagina Incassi giornalieri, scheda \"Canali di incasso\". Finché non ci sono, la chiusura del tuo negozio non si può compilare: segnalalo a chi amministra."
      },
      {
        "q": "Cosa vuol dire «sotto» nel riquadro Rispetto all'obiettivo?",
        "a": "Il riquadro lo vede solo chi amministra. Vuol dire che l'incassato è sotto l'obiettivo oltre la fascia di normalità: ±30 % per il singolo giorno, ±15 % per la settimana a oggi, ±8 % per il mese a oggi. Sul giorno singolo capita spesso e non è un problema; guarda la riga della settimana e quella del mese. L'obiettivo di un giorno dipende dal giorno della settimana: un sabato o una domenica valgono tre o quattro volte un martedì."
      },
      {
        "q": "Dove finiscono i numeri che inserisco?",
        "a": "Alla conferma il giorno viene scritto nei ricavi giornalieri del punto vendita, che alimentano la scheda Corrispettivi dell'outlet, la dashboard e il cashflow. Chi amministra li vede riepilogati per mese nella pagina Incassi giornalieri, con le tue foto accanto ai numeri."
      },
      {
        "q": "Ho annullato uno scontrino di un altro giorno: cosa scrivo?",
        "a": "Scrivi i soldi che hai davvero incassato oggi, come sempre. Se la foto dello scontrino di chiusura mostra annulli o resi e un corrispettivo trasmesso più basso del totale scritto, e la differenza è esattamente quella degli annulli e dei resi, il gestionale toglie da solo quella cifra dal ricavo del giorno, che può anche diventare negativo (per esempio vendite 85,90, annullo di 261,50, ricavo -175,60). La cassa non cambia. Così il ricavo coincide con quello trasmesso all'Agenzia e con il registro del commercialista."
      }
    ]
  },
  {
    "path": "/turni-negozio",
    "icon": "CalendarClock",
    "title": "Turni del negozio",
    "description": "La pagina del piano dei turni del mese mandato dall'azienda. La referente o la vice la apre con il suo profilo del gestionale, senza PIN, oppure dal computer del negozio con il suo PIN personale: può cambiare i turni, rinviarli all'azienda, mandare a ogni collega il suo orario su WhatsApp o stampato e segnare il piano come definitivo. Chi è in cassa senza PIN vede e non tocca. Quando c'è un piano da guardare o da pubblicare, a chi entra con il suo profilo compare in cima a ogni pagina una riga blu con «Apri il piano», e la voce «Turni del negozio» della barra laterale ha un pallino rosso con il numero di piani da guardare (anche sul computer del negozio; sul telefono del negozio il pallino è sulla voce «Turni» in basso).",
    "sections": [
      {
        "heading": "Guardare il piano",
        "body": "In alto c'è lo stato del piano: da guardare (puoi cambiarlo e rinviarlo), rinviato all'azienda (aspetta la decisione), deciso (manda l'orario alle colleghe) o definitivo. Con le frecce si passa da una settimana all'altra del mese. Ogni riga è una persona, ogni colonna un giorno: orari del turno e pausa non pagata, oppure riposo, ferie o non disponibile. La colonna Ore dice le ore lavorate nella settimana su quelle di contratto che restano, tolte ferie, giorni dell'altro mese e giorni a negozio chiuso (un festivo chiuso toglie ore settimanali diviso sei; quello che resta, tolte anche ferie e permessi, va alla mezz'ora superiore, come nel piano del mese); in arancione se si va oltre, in rosso con «mancano …» se non si arriva al contratto (un 40 ore non chiude a 39 e mezza: le ore che mancano vanno in un turno o diventano un permesso che l'azienda propone alla dipendente). Il giorno di riposo che la persona preferisce è scritto «riposo preferito». Riquadrati in rosso i giorni cambiati rispetto al piano dell'azienda. Nelle settimane a cavallo di due mesi i giorni dell'altro mese si vedono in grigio con i loro turni, e la colonna Ore conta la settimana intera come nel piano del mese dell'azienda: ore fatte, di cui quelle nell'altro mese, contro il contratto; un festivo a negozio chiuso vale la sua quota (il contratto diviso 6) ed è già pagato, quindi non va rimessa in un turno. Il numero in cima alla colonna Ore è il totale della settimana: ore lavorate, anche nell'altro mese, più ferie e festivo già pagato, straordinario compreso, sul contratto pieno («35 h di 35 h», «45 h 30' di 40 h»). Si contano solo mezz'ore e ore intere, come nella pagina dell'azienda: lo straordinario è a mezz'ore per difetto e i minuti sotto la mezz'ora non si scrivono. Le segnalazioni compaiono anche dentro la settimana: sul giorno della persona, nella colonna Ore e nella riga «In negozio» in fondo (coperto, oppure sotto MODA con gli orari, negozio senza nessuno, una persona sola, chi apre e chi chiude). Ogni turno mostra entrata e uscita, sotto le ore lavorate e la pausa («8 h · pausa 30'»). Qui il sotto MODA compare solo dove, rispetto agli ingressi attesi, manca almeno una persona intera («manca 1 persona 17-18»): le frazioni di persona non si segnalano, perché non si possono coprire; l'azienda nel piano del mese le vede comunque. Non c'è un elenco a parte delle regole: i colori sono quelli della griglia, rosso da sistemare (negozio senza nessuno, una persona sola, nessun riposo, ore della settimana diverse dal contratto, ferie con un turno), arancione le regole del negozio (straordinario, ore sotto MODA, riposi), grigio i facoltativi. Quando rinvii all'azienda la finestra dice quante sono e mostra solo le settimane che non tornano con le ore di contratto. Il sotto MODA dice quante persone mancano e in quali orari, per esempio «sotto MODA, manca 1 persona 17-18» o «mancano fino a 2 persone». Al rinvio i perché e la nota che hai scritto restano anche se torni indietro o chiudi la finestra per sistemare i turni: li ritrovi premendo di nuovo «Rinvia all'azienda». Una ferie approvata mentre il piano è al negozio entra subito: il turno di quel giorno si toglie e resta segnalato."
      },
      {
        "heading": "Cambiare i turni con il PIN",
        "body": "Chi entra con il suo profilo del gestionale non mette niente: la pagina scrive «Sei entrata con il tuo profilo» e si può cambiare subito. Dal computer del negozio, invece, la referente o la vice sceglie il suo nome e mette il suo PIN, lo stesso dell'app: il PIN resta solo in questa pagina e si toglie con «Blocca». Dopo cinque PIN sbagliati il PIN si blocca e lo rifà l'HR. Si cambia una copia: i turni veri restano quelli dell'azienda finché l'azienda non approva.",
        "steps": [
          "Clicca la casella della persona e del giorno.",
          "Scegli entrata e uscita sulle mezz'ore: la pausa non pagata si calcola da sola secondo le regole del negozio.",
          "«Salva» per il turno, «Riposo» per togliere il turno di quel giorno.",
          "Quando hai finito clicca «Rinvia all'azienda»."
        ]
      },
      {
        "heading": "Proporre ferie e permessi",
        "body": "D'accordo con la collega, la referente può proporre una ferie o un permesso dentro il piano: clicca la casella della persona e del giorno e, nel riquadro «Ferie o permesso, d'accordo con la collega», scegli «Giornata di ferie», «Mezza giornata» oppure scrivi le ore e clicca «Proponi permesso» (a mezz'ore). Le ore della giornata sono le ore settimanali di contratto diviso i giorni di lavoro della settimana. Il riquadro mostra il saldo di ferie e di permessi della persona, dal tabulato delle paghe meno quello che è già chiesto e le altre proposte del mese; se non basta il numero è rosso e compare un avviso rosso sulla persona, ma la proposta passa lo stesso: decide l'azienda. Le ore proposte contano subito nella colonna Ore: un permesso può chiudere le ore di contratto che mancano nella settimana. Il turno non si accorcia da solo: se la collega lavora meno, cambia anche il turno. La giornata di ferie toglie il turno del giorno solo se l'azienda la approva: fino ad allora il turno resta ma non si conta nelle ore, e se la rifiuta resta com'era. «Togli la proposta» la cancella. Le proposte partono con il piano quando lo rinvii e l'azienda le approva o rifiuta una per una insieme alle modifiche dei turni.",
        "steps": [
          "Clicca la casella della persona e del giorno.",
          "Scrivi il perché, se vuoi (lo legge l'azienda).",
          "Scegli «Giornata di ferie», «Mezza giornata» o le ore e «Proponi permesso».",
          "Se il permesso riduce le ore di lavoro, accorcia anche il turno e salva."
        ]
      },
      {
        "heading": "Rinviare all'azienda",
        "body": "«Rinvia all'azienda» mostra ogni giorno cambiato, con un campo per scrivere il perché, e una nota facoltativa. Se nel mese ci sono regole da guardare la finestra dice quante sono (le trovi segnate nella griglia) e mostra le settimane che non tornano con le ore di contratto: sono solo avvisi, puoi tornare a sistemare oppure «Invia lo stesso». Anche senza nessun cambio il piano si può rinviare così com'è. Quando il piano è partito compare il riquadro verde di fine, arriva una mail all'azienda e da qui non si cambia più."
      },
      {
        "heading": "Mandare l'orario alle colleghe e segnare il piano come definitivo",
        "body": "Quando l'azienda ha deciso arriva una mail al negozio e la pagina mostra ogni modifica, e ogni ferie o permesso proposto, con «approvata» o «rifiutata». Una ferie o un permesso approvato è una richiesta approvata a tutti gli effetti: scala il saldo della collega e la si trova in Approvazioni ferie; uno rifiutato non lascia niente. Sotto compare il riquadro «Manda l'orario alle colleghe»: in alto si sceglie «Settimana» (con le frecce per cambiarla) oppure «Mese intero», poi per ogni persona ci sono due pulsanti. «WhatsApp» apre WhatsApp con il messaggio già scritto, solo con i turni di quella collega: giorno per giorno entrata, uscita e pausa, riposi, ferie e giorni a negozio chiuso, il totale delle ore (con il mese, settimana per settimana) e «Per qualsiasi cosa chiedi a» con il nome della referente; il contatto lo scegli tu in WhatsApp e premi invio. «Stampa» scarica il PDF con la grafica dell'orario del negozio, solo con la riga di quella collega (con il mese, una pagina per settimana). La settimana segue quella scelta nella pagina e si manda intera anche a cavallo di due mesi, con i turni dei giorni dell'altro mese. Nei giorni senza turno il messaggio scrive riposo, ferie, permesso, trasferta, non disponibile o negozio chiuso; una mezza giornata di ferie o un permesso compaiono anche accanto al turno. Accanto alla persona resta scritto «WhatsApp aperto il» o «stampato il» con giorno e ora, solo su quel computer, per ricordarti a chi l'hai già mandato: se dopo cambia un turno, rimandalo. I pulsanti funzionano con il tuo profilo o con il PIN, anche quando il piano è già definitivo; con il PIN, aprire WhatsApp non richiude la pagina. In un giro di prova WhatsApp si apre davvero: il messaggio va mandato solo a sé stesse, e i turni sono quelli del piano con le modifiche approvate. Quando hai mandato l'orario a tutte clicca «Segna come definitivo» e scegli tutto il mese oppure la settimana a video: i turni diventano quelli che valgono per il mese, e le colleghe che usano l'app li trovano lì. Il riquadro verde dice quanti turni sono definitivi e quanti ne restano. Il riquadro «Manda l'orario» resta anche dopo, per rimandarlo a chi lo chiede."
      }
    ],
    "faq": [
      {
        "q": "Sono dell'azienda e il link della mail mi apre questa pagina: cosa faccio?",
        "a": "Questa pagina è del computer del negozio: con un account che non è di cassa compare un riquadro con il pulsante «Apri «Prepara il mese»», dove c'è il riquadro «Giro con la referente». Succede quando si apre la mail mandata al negozio, per esempio in una prova, dove tutte le mail arrivano a chi l'ha mandata."
      },
      {
        "q": "Non riesco a cambiare niente: perché?",
        "a": "Con il tuo profilo del gestionale non serve niente. Dal computer del negozio serve il PIN della referente o della vice. Se non l'hai ancora o è bloccato, lo crea l'HR in Dipendenti, Presenze, App del dipendente. Si cambia solo finché il piano è «da guardare»: dopo il rinvio decide l'azienda."
      },
      {
        "q": "Gli avvisi bloccano l'invio?",
        "a": "No. Sono le regole dei turni non rispettate, perché l'azienda le veda con le tue modifiche. Puoi sempre inviare lo stesso."
      },
      {
        "q": "Cos'è il «Giro di prova»?",
        "a": "Un giro mandato dall'azienda solo per provare. Lo vede solo chi fa la referente della prova: l'account di cassa scelto, con il PIN, oppure una persona dell'elenco HR scelta da chi manda la prova, che entra con il suo profilo senza PIN (dal 21/12/2026). Funziona come quello vero, ma niente viene pubblicato, nessuna collega riceve niente e i turni veri del negozio non cambiano. Le mail arrivano solo a chi ha mandato la prova e, se è stata scelta una persona, a lei quelle per la referente."
      },
      {
        "q": "Le mie colleghe vedono subito i cambi?",
        "a": "No. Quando l'azienda ha deciso, mandi a ognuna il suo orario con «WhatsApp» o «Stampa» dal riquadro «Manda l'orario alle colleghe». Chi usa l'app vede i turni lì dopo «Segna come definitivo»."
      }
    ]
  },
  {
    "path": "/incassi-giornalieri",
    "icon": "Receipt",
    "title": "Incassi giornalieri",
    "description": "La pagina Incassi giornalieri è la vista amministrativa dello specchietto incassi: mostra mese per mese le chiusure di cassa dei punti vendita (totali corrispettivi, fatture, totale incassato, mezzi di pagamento, spese, versamenti, fondo cassa, contanti da versare, differenze, foto degli scontrini), evidenzia i giorni mancanti e permette di riaprire una chiusura confermata. Nella scheda \"Banca\" (super advisor e contabile) si vede il riscontro automatico con i movimenti bancari: accrediti POS e Amex per terminale, versamenti trovati, chiusure verificate. Nel dettaglio di ogni giornata ci sono anche i \"Controlli del gestionale\": le segnalazioni già prese in carico, con l'esito, la prova e il pulsante per annullare una correzione. Nella scheda \"Canali di incasso\" si configurano le colonne che ogni cassiera compila e i codici terminale che rendono possibile il riscontro. Compaiono solo i punti vendita che vendono: una sede o un magazzino (tipo \"Sede / magazzino\" nella scheda outlet) resta fuori da questa pagina e da Chiusura cassa.",
    "sections": [
      {
        "heading": "Riepilogo del mese",
        "body": "Con le frecce scegli il mese. Il pulsante \"Esporta Excel\" scarica il mese in un file .xlsx: un foglio \"Riepilogo\" con i giorni in riga e i punti vendita in colonna (totali di riga e di colonna) e un foglio per ogni punto vendita nella forma del vecchio foglio Excel (totale corrispettivi, fatture, totale incassato, una colonna per canale, spese, rimborsi, versamenti, fondo cassa, contanti da versare, differenza di cassa, stato, chi ha chiuso, note); se hai scelto un solo punto vendita esporta solo quello. Con \"Tutti i punti vendita\" vedi una tabella giorni × outlet: in ogni cella il totale corrispettivi del giorno, colorato in verde se la chiusura è confermata, arancione se è ancora in bozza, rosso se manca (giorno passato senza chiusura), grigio se il negozio era chiuso, azzurro \"dal registro\" se per quel giorno non c'è una chiusura di cassa ma l'incasso è stato caricato dal registro corrispettivi dello studio (per esempio i mesi storici prima dell'uso delle chiusure): l'importo è il totale lordo del registro, senza mezzi di pagamento, spese o versamenti; l'ultima riga e l'ultima colonna riportano i totali del mese, che contano la chiusura dove c'è e il registro negli altri giorni. Lo stesso vale nella vista di un solo punto vendita (riga azzurra, stato \"Dal registro\", solo il totale corrispettivi) e nell'incassato del riquadro \"Obiettivo del mese\"; l'export Excel contiene solo le chiusure di cassa. Scegliendo un solo punto vendita la tabella prende la forma del foglio Excel: una riga al giorno con totale, una colonna per ogni canale di incasso, spese cassa, rimborsi a cliente, versamenti, fondo cassa contato, differenza di cassa, numero di foto (con il segno ≠ se una foto letta automaticamente non coincide con il totale o il versamento scritti) e stato, con i totali di colonna in fondo. Accanto agli importi dei canali POS e Amex e al versamento compare l'esito del riscontro con la banca: ✓ accreditato, ≠ accreditato con differenza, ✗ accredito non trovato, ? canale senza codice terminale; passando il mouse si legge l'importo arrivato in banca. Lo stato \"Verificata con la banca\" indica che tutti i POS del giorno sono stati accreditati e il versamento è stato trovato.",
        "steps": [
          "Clicca su una cella (o su una riga) per aprire il dettaglio della giornata",
          "Nel dettaglio vedi tutti gli importi: totale corrispettivi, \"+ Fatture\" e \"= Totale incassato\", i mezzi di pagamento con la loro somma e la differenza rispetto all'incassato, spese e rimborsi con la loro descrizione, versamento, \"Contante atteso in cassa\" (fondo di ieri + da versare di ieri + contanti − spese − rimborsi − versamento), fondo cassa contato, contanti da versare contati e differenza di cassa; poi le note, chi ha chiuso e quando, e le foto degli scontrini con l'indicazione di cosa giustificano (scontrino di chiusura, chiusura POS di un canale, spesa, versamento): clicca una foto per aprirla a schermo intero. Sotto ogni foto c'è l'esito della lettura automatica: \"dalla foto\" con l'importo letto (verde se coincide con quanto scritto, arancione con la differenza se non coincide o se la lettura è incerta), più i dati secondari letti dallo scontrino (contanti ed elettronico, numero documenti, gran totale, numero azzeramenti, esito trasmissione, terminale POS, data e ora); \"Rileggi\" ripete la lettura. Se manca la foto dello scontrino di chiusura viene segnalato in rosso",
          "Se la giornata è in bozza, \"Apri per modificare\" porta alla pagina Chiusura cassa di quel giorno e punto vendita",
          "Il super advisor ha anche \"Cancella giornata\": dopo una conferma esplicita cancella importi, spese, rimborsi, foto e il ricavo giornaliero proiettato, così la giornata torna vuota e può essere reinserita da zero; resta una notifica di traccia con chi, quando e il motivo",
          "Se la giornata manca, \"Compila la chiusura\" apre la stessa pagina per inserirla"
        ]
      },
      {
        "heading": "Controlli del gestionale",
        "body": "Nel dettaglio di una giornata, sotto le note, compare il riquadro \"Controlli del gestionale\": sono le segnalazioni di quella chiusura dopo che il gestionale le ha prese in carico, una per riga, con l'esito. \"Sistemato dal gestionale\" (verde) vuol dire che ha trovato il documento che spiegava la differenza e ha scritto la correzione: accanto c'è la prova e, per super advisor e contabile, il pulsante \"Annulla la correzione\", che rimette i valori come li aveva scritti il negozio e riporta la segnalazione fra le cose da fare. \"Niente da fare\" (grigio) è un falso allarme con il motivo: per esempio due ricevute di versamento che insieme fanno la cifra scritta, o una differenza di pochi centesimi. La tolleranza vale per ogni confronto di soldi, non solo per il contante: una differenza fino a 1,00 € si chiude da sola come \"Niente da fare\", perché su un euro si può sbagliare. Quel valore non si cambia da nessuna schermata del gestionale, si imposta solo sul database, e non può andare sopra i 5,00 €: più in alto i controlli si spegnerebbero senza che nessuno se ne accorga. \"Da fare\" (rosso) resta a una persona, e sotto c'è cosa il gestionale ha già guardato; se all'istruttoria dopo quella segnalazione non c'è più (la foto è stata caricata, la bozza confermata, i numeri corretti) la riga passa da sé a \"Niente da fare\" con il motivo, senza che nessuno debba chiuderla a mano. Lo stesso vale per le segnalazioni dei dieci giorni prima: a ogni istruttoria il gestionale le rilegge e chiude quelle che nel frattempo si sono spiegate, perché la differenza non c'è più o perché la cifra opposta è comparsa in un giorno vicino; chiude soltanto, non apre segnalazioni nuove e non scrive ai negozi per una giornata vecchia, e una riga già decisa da una persona non la tocca. Quella cifra opposta si cerca nei tre giorni prima e nei tre dopo: i soldi di un giorno vengono contati o versati in un altro, e il giorno che resta indietro è spiegato da quello che viene dopo (Palmanova, 34,75 € in eccedenza il 18 novembre e in ammanco il 21). \"Nota del negozio\" (azzurro) è la spiegazione della cassiera su una giornata che quadra. Se per quella segnalazione è stato scritto al negozio, la riga lo dice con l'indirizzo. Al negozio si scrive anche quando la cassiera aveva lasciato una nota ma la nota non spiega la cifra: fino al 24/11/2026 in quel caso il gestionale taceva, ed era proprio il caso in cui il negozio avrebbe dovuto saperlo (in trenta giorni: ventiquattro segnalazioni e tre messaggi, nessuno sulle cinque rimaste aperte). Il messaggio cita la nota una volta, in apertura («abbiamo letto quello che hai scritto, ma il conto non torna ancora»), e chiede una cosa sola, quella che può sapere solo chi era in negozio. I numeri contati non glieli richiede, perché li ha già: glieli rilegge («hai scritto 504,00 € di fondo cassa e 3.360,30 € da versare, a noi risulta che nel cassetto dovrebbero essere…») e le chiede se ricontando le tornano. Dove invece il gestionale ha già un'ipotesi (un'uscita segnata in ritardo, la cifra opposta in un giorno vicino) chiede solo una conferma. Su una chiusura ancora in bozza l'unica cosa che chiede è di confermarla. C'è un terzo caso, per la sola differenza fra totale incassato e somma dei mezzi di pagamento su una chiusura già confermata: se la nota nomina da sé una causa che il gestionale non sa registrare (un incasso di un altro giorno finito sulla chiusura di questa, perché il POS non era stato chiuso quel giorno), al negozio non si chiede di ricontrollare gli scontrini, perché ha già guardato e guardando di nuovo non troverebbe niente. Il messaggio dice che la spiegazione basta, che nei nostri conti la differenza resta perché non c'è un campo dove metterla, e che la prende in carico l'amministrazione; l'oggetto diventa «ci pensiamo noi». La segnalazione però resta «da fare» per chi amministra: al negozio non si dice che è sistemata quando non lo è. Su una chiusura ancora in bozza questo non vale, perché lì la cassiera può ancora correggere. Una mail per negozio al giorno, mai due volte per la stessa giornata, e per le giornate vecchie non si scrive mai: quelle il ripasso le chiude in silenzio. L'istruttoria gira da sé la sera, dopo il report, e la mattina dopo per la giornata precedente.",
        "steps": [
          "Apri la giornata dal calendario o dalla tabella del mese",
          "Scorri fino a \"Controlli del gestionale\"",
          "Se una correzione non ti convince, premi \"Annulla la correzione\""
        ]
      },
      {
        "heading": "Riaprire una chiusura confermata",
        "body": "Solo super advisor e contabile possono riaprire una chiusura confermata: nel dettaglio della giornata scrivi il motivo e clicca \"Riapri\". La giornata torna in bozza, il motivo resta registrato e il negozio può correggerla e confermarla di nuovo. Il contante atteso dei giorni dopo si rifà da sé: ogni giornata parte dal fondo cassa contato e dai contanti da versare dell'ultima chiusura confermata prima di lei, quindi appena uno di quei numeri cambia (o la giornata viene riaperta e riconfermata) il gestionale ricalcola la giornata seguente, senza toccare nessun numero contato a mano e senza mandare messaggi. Prima restava il numero vecchio, e una differenza inventata poteva rimanere per giorni senza che nessuno lo dicesse (Brugnato, 359,10 € dal 22 al 24 novembre 2026). Quando una cassiera chiede la riapertura dalla sua pagina, arriva un avviso nella campanella con il collegamento diretto alla giornata."
      },
      {
        "heading": "Canali di incasso",
        "body": "I canali sono le colonne che la cassiera compila ogni sera: per ogni punto vendita puoi definire nome (es. \"POS MPS\"), tipo (contanti, POS, POS American Express, pay by link, fatture, bonifico, altro), conto bancario su cui accredita, codice terminale, ID terminale POS stampato sulla chiusura del terminale, se l'importo concorre al totale corrispettivi e se il canale è attivo. Un canale non più usato si disattiva, non si cancella. Il codice terminale è la chiave del riscontro con la banca: per i canali POS e Amex sono le ultime 5 cifre del codice che compare negli accrediti (es. 00002); per il canale Contanti è invece la parola che compare nella causale del versamento del negozio (es. PALMANOVA, FOIANO o il numero dello sportello ATM; più parole separate da |). La colonna \"Tolleranza banca %\" (solo canali POS e Amex) è lo scarto percentuale ammesso fra l'importo scritto dalla cassiera e quello arrivato in banca: serve perché l'acquirer accredita al netto delle commissioni (con MPS fra lo 0,4 e l'1,1 % in meno). I canali POS nascono con 1,5 %, gli Amex con 0 (accreditano il lordo); 0 significa che vale solo il centesimo. Attenzione al tipo: l'American Express passato sul POS Nexi/MPS (la voce \"Amexco\" della chiusura di quel terminale) viene accreditato da MPS insieme a Bancomat e Nexi, quindi quel canale è di tipo POS con lo stesso codice del POS MPS; il tipo \"POS American Express\" serve solo per gli Amex accreditati direttamente da American Express (terminale Numia/BCC, causale \"American Express\" con il codice del terminale BCC). In cima alla scheda c'è la tabella \"Codici terminale visti in banca\": elenca i codici trovati negli accrediti degli ultimi 90 giorni con numero, totale, ultima data e causale, e dice se ogni codice è già mappato su un canale. Il campo del codice propone gli stessi codici mentre scrivi.",
        "steps": [
          "Apri la scheda \"Canali di incasso\"",
          "Per un punto vendita senza canali clicca \"Crea canali standard\" (Contanti, POS, Pay by link, Fatture, Bonifico) e poi rinominali e completali",
          "\"Aggiungi canale\" crea una riga vuota: compila almeno il nome e il tipo",
          "Nel canale POS di ogni negozio scrivi il codice terminale preso dalla tabella dei codici visti in banca (POS carte nel canale POS, American Express nel canale Amex); nel canale Contanti scrivi la parola chiave del versamento",
          "Modifica i campi direttamente nella tabella e clicca \"Salva\" sulla riga"
        ]
      },
      {
        "heading": "Obiettivo del mese",
        "body": "Sopra la tabella del riepilogo, il riquadro \"Obiettivo del mese\" confronta gli incassi con il budget ricavi dell'Inserimento rapido (Budget → Inserimento Rapido). Il budget dell'Inserimento rapido è netto IVA, le chiusure sono corrispettivi lordi: il riquadro aggiunge l'IVA al 22 %, fissa per tutte le aziende (non si cambia più da Impostazioni). Tutti gli importi del riquadro sono IVA compresa. Il budget lordo del mese viene distribuito sui giorni con un peso per giorno della settimana e per i festivi, ricavato dagli ultimi 12 mesi di incassi giornalieri di ogni punto vendita (storico dei registri corrispettivi e chiusure di cassa): in bassa stagione (da settembre a maggio) sabato e domenica valgono tre o quattro volte un martedì, in alta stagione (giugno, luglio, agosto, dicembre) i feriali pesano di più; i festivi hanno un peso proprio per outlet. Se un punto vendita ha meno di 12 mesi di storico usa i pesi degli altri; i giorni segnati \"negozio chiuso\" escono dal riparto. Per ogni punto vendita: budget del mese, obiettivo del giorno (l'obiettivo dell'ultimo giorno già chiuso), obiettivo a oggi (somma degli obiettivi dei giorni già chiusi: il giorno di oggi conta solo se la sua chiusura è già inserita), incassato a oggi (corrispettivi + fatture delle chiusure di cassa non in bozza, negozio per negozio; nei giorni senza chiusura conta il registro corrispettivi), \"Vs obiettivo a oggi\" (scostamento in euro, verde o rosso: dice se si è in linea con il ritmo del mese; la percentuale è nella riga di riepilogo in alto), \"Raggiunto del mese\" (quota del budget del mese già incassata) e proiezione a fine mese (incassato ÷ quota di budget attesa a oggi × budget mese); in fondo il totale dell'azienda. Per un mese passato l'obiettivo a oggi è tutto il budget; per un mese futuro è zero. Se un punto vendita non ha budget per il mese, non compare nel riquadro ed è indicato nella nota sotto. Il riquadro si può nascondere con \"nascondi\". Gli stessi numeri arrivano ogni sera nel report incassi via mail, con la fascia in linea, sopra o sotto per il giorno (±30 %), e nel dettaglio di ogni giornata (clic sulla cella) c'è il riquadro \"Rispetto all'obiettivo\" con giorno, settimana e mese fino a quel giorno, ognuno con in linea / sopra / sotto (fasce ±30 %, ±15 %, ±8 %). Le operatrici di cassa non vedono questi confronti.",
        "steps": [
          "Scegli il mese con le frecce: il riquadro segue il mese selezionato",
          "Con il filtro su un solo punto vendita vedi la riga di quel negozio",
          "Clicca \"Inserimento rapido\" nella nota per modificare il budget"
        ]
      },
      {
        "heading": "Banca: riscontro con i movimenti bancari",
        "body": "Solo super advisor e contabile. Ogni mattina alle 8 (ora italiana) il gestionale confronta le chiusure confermate degli ultimi 60 giorni con i movimenti bancari: per ogni accredito POS legge dalla causale il codice terminale e il giorno di vendita, somma gli accrediti di quel giorno e li confronta con l'importo scritto dalla cassiera sul canale con quel codice, entro la tolleranza percentuale del canale (le commissioni trattenute dall'acquirer); per gli accrediti American Express, che portano la data dell'accredito e coprono più giornate (fine settimana, giorni con pochi Amex), cerca la sequenza di giornate consecutive fino a 10 giorni prima la cui somma sul canale Amex coincide con l'accreditato e assegna a ogni giornata la sua quota; se di una giornata è arrivata solo una parte dell'accredito (per esempio il Bancomat ma non ancora il Nexi) la riga resta \"in attesa\" con l'importo parziale per 5 giorni, poi diventa ≠; per il versamento cerca in banca un versamento di contante dello stesso importo entro 6 giorni, con la parola chiave del negozio. Quando tutti i POS del giorno sono accreditati e il versamento è stato trovato, la chiusura passa a \"Verificata con la banca\". La scheda mostra il mese scelto: la tabella dei canali POS (giorni, dichiarato, accreditato, differenza e quante giornate sono ✓ accreditate, ≠ con differenza, ✗ senza accredito, in attesa), la tabella dei contanti per punto vendita (incassati, spese e rimborsi, versamenti dichiarati e trovati in banca, fondo cassa a inizio e fine mese, versamenti non trovati), gli accrediti di terminali non ancora mappati e gli accrediti che non hanno una chiusura confermata per quel giorno. Il pulsante \"Verifica con la banca ora\" lancia subito il riscontro senza aspettare la mattina. Sotto ognuna delle due tabelle c'\u00e8 una riga che spiega il significato delle colonne (dichiarato, accreditato, le quattro colonne \u2713 \u2260 \u2717 e in attesa, versamenti dichiarati e trovati in banca), cos\u00ec non serve aprire la guida per leggerla.",
        "steps": [
          "Apri la scheda \"Banca\" e scegli il mese con le frecce",
          "Se compaiono terminali non mappati, vai in \"Canali di incasso\" e scrivi il codice nel canale giusto, poi torna qui e premi \"Verifica con la banca ora\"",
          "Una differenza in rosso su un canale indica giornate in cui l'accreditato non coincide con il dichiarato: apri il dettaglio del giorno dal Riepilogo per vedere i movimenti bancari abbinati",
          "Un versamento \"non trovato\" dopo 7 giorni va controllato con il negozio: importo diverso, versato su un altro conto o non ancora fatto"
        ]
      }
    ],
    "faq": [
      {
        "q": "Perché una cella è rossa?",
        "a": "È un giorno già passato per cui il punto vendita non ha registrato nessuna chiusura, nemmeno in bozza. Apri la cella e usa \"Compila la chiusura\" oppure chiedi al negozio di farla."
      },
      {
        "q": "La cassiera dice che non vede i campi da compilare",
        "a": "Quasi sempre mancano i canali di incasso per quel punto vendita: vai nella scheda \"Canali di incasso\" e creali (anche con \"Crea canali standard\"). Se invece l'account non vede nessun punto vendita, controlla in Impostazioni → Utenti che all'operatore cassa sia assegnato l'outlet giusto. Un contabile o un altro ruolo aziendale senza punti vendita assegnati li vede tutti; se la pagina mostra l'avviso \"Nessun punto vendita è collegato a questo accesso\", l'accesso ha assegnazioni parziali o sbagliate da sistemare in Impostazioni → Utenti."
      },
      {
        "q": "Chi può riaprire una chiusura confermata?",
        "a": "Solo super advisor e contabile, dal dettaglio della giornata. La cassiera può soltanto chiederlo dalla sua pagina; la richiesta arriva come avviso nella campanella."
      },
      {
        "q": "Nella scheda Banca cosa vogliono dire le colonne \u2713, \u2260, \u2717 e \"in attesa\"?",
        "a": "Contano le giornate del mese per quel canale, non gli importi. \u2713 sono le giornate il cui accredito \u00e8 arrivato in banca dell'importo giusto; \u2260 quelle accreditate con un importo diverso da quello dichiarato dalla cassiera, oltre la tolleranza del canale; \u2717 quelle di cui l'accredito non si trova proprio; \"in attesa\" quelle che stanno ancora aspettando l'accredito, o che non si possono verificare perch\u00e9 il canale non ha un codice terminale. La stessa spiegazione \u00e8 scritta sotto la tabella, dentro la pagina."
      },
      {
        "q": "Perch\u00e9 l'accreditato \u00e8 pi\u00f9 basso del dichiarato?",
        "a": "Perch\u00e9 l'acquirer accredita al netto delle commissioni: con MPS si va indicativamente dallo 0,4 all'1,1 % in meno. Per questo ogni canale ha una \"Tolleranza banca %\" nella scheda Canali di incasso: entro quello scarto la giornata \u00e8 considerata accreditata (\u2713) e non segnalata come differenza. Gli Amex accreditati direttamente da American Express arrivano invece al lordo, quindi nascono con tolleranza 0. Se la differenza \u00e8 grossa e sistematica, di solito il codice terminale del canale \u00e8 sbagliato oppure la tolleranza \u00e8 troppo stretta."
      },
      {
        "q": "Cosa significa la chiusura \"Verificata con la banca\"?",
        "a": "Che il riscontro automatico ha trovato in banca tutti gli accrediti POS e Amex di quel giorno per gli importi scritti dalla cassiera, e il versamento dichiarato. Non richiede nessuna azione: è la conferma definitiva della giornata. Se una giornata resta \"Confermata\" a lungo, guarda nella scheda Banca quale riga è ≠ o ✗. Una riga Amex resta \"in attesa\" fino a 10 giorni perché American Express accredita a blocchi di più giornate."
      },
      {
        "q": "I totali mensili finiscono nel consuntivo del budget?",
        "a": "Non ancora in automatico. Alla conferma ogni giornata viene scritta nei ricavi giornalieri del punto vendita (scheda Corrispettivi dell'outlet, dashboard, cashflow); la proposta del consuntivo mensile in Budget e Controllo è prevista in una fase successiva."
      }
    ]
  },
  {
    "path": "/vendite-ingressi",
    "icon": "BarChart3",
    "title": "Vendite e ingressi",
    "description": "Il report MODA di ogni negozio, mese per mese: quante persone entrano, quante comprano (conversione), quanti scontrini e pezzi, lo sconto fatto sul listino, le vendite e la resa (vendite meno costo d'acquisto della merce). I dati arrivano dal report MODA «Statistica Situazione Vendite con Conversion Rate» per giorno e ora, che l'amministrazione carica qui ogni mese. Tutti gli importi sono imponibili, senza IVA.",
    "sections": [
      {
        "heading": "Chi vede e chi carica",
        "body": "Super Advisor, CEO, CFO, COO e contabilità vedono tutti i negozi. La responsabile di negozio vede tutto, ma solo dei negozi che le sono assegnati (gli stessi di «Chi conferma» delle presenze), e la sezione compare anche nel suo menu. Caricano i file Super Advisor, CEO, CFO, COO e contabilità: per New Zago di solito Sabrina, per Zago Veronica."
      },
      {
        "heading": "Caricare il report del mese",
        "body": "Nella scheda «Carica i file» si trascina il PDF MODA «Statistica Situazione Vendite con Conversion Rate» per giorno e ora: quello con tutti i negozi (raggruppamenti Negozio, Giorno, Ora) oppure uno per negozio (Giorno, Ora), anche più file insieme o uno zip. Deve essere stampato senza IVA, escluse vendite libere, buoni e acconti: un report con impostazioni diverse viene rifiutato e non salva niente. Il report per giorno (Negozio, Mese, Giorno) non ha le ore e non si carica. Il gestionale salva tutto da solo e alla fine dice «Finito»; il giorno in cui il report è stato stampato non si carica, perché a negozio aperto non è finito.",
        "steps": [
          "In MODA stampa in PDF la «Statistica Situazione Vendite con Conversion Rate» del mese appena chiuso, per giorno e ora, senza IVA, escluse vendite libere, buoni e acconti.",
          "Apri Vendite e ingressi e premi «Carica i file».",
          "Trascina il PDF (o lo zip con un PDF per negozio) nel riquadro.",
          "Aspetta il riquadro finale: se è verde non c'è altro da fare.",
          "Se un negozio non si riconosce, sceglilo nel menu: la scelta si ricorda per i file successivi.",
          "Premi «Torna al report del mese»."
        ]
      },
      {
        "heading": "Ricaricare un file non somma niente",
        "body": "Ogni ora di ogni negozio si scrive una volta sola: ricaricando lo stesso file i giorni uguali restano come sono. Un giorno che aveva solo persone entrate e scontrini (i report caricati prima del 24/11/2026) riceve da solo pezzi, valori e costi. Un giorno già caricato con numeri diversi si sostituisce per intero, ma solo dopo la tua conferma («Sostituisci con il report» o «Lascia com'è»)."
      },
      {
        "heading": "In breve",
        "body": "In cima alla pagina, poche frasi dicono in parole semplici cosa è successo: se il mese non è finito e per quali giorni ci sono i dati; quanto si è venduto in più o in meno rispetto agli stessi giorni della settimana di un anno fa e perché (sono entrate più o meno persone, ha comprato una quota più alta o più bassa di chi è entrato, lo scontrino è stato più alto o più basso); quanta resa resta; se le vendite MODA tornano con le chiusure di cassa degli stessi giorni. Il pallino verde vuol dire meglio del confronto, il rosso peggio: sono differenze, non guadagni o perdite."
      },
      {
        "heading": "I riquadri in alto",
        "body": "Otto numeri del mese: persone entrate, conversione, scontrini, scontrino medio, pezzi per scontrino, sconto medio sul listino, vendite e resa. Sotto ognuno, la differenza «vs mese prima» (gli stessi giorni del calendario del mese prima) e «vs anno prima» (gli stessi giorni della settimana di 52 settimane fa, così una domenica si confronta con una domenica), sugli stessi negozi; conversione e sconto in punti. Il periodo esatto di ogni confronto è scritto sotto i riquadri. Dove manca il periodo di confronto o i suoi importi compare «—». Un avviso giallo dice se alcuni giorni del mese hanno solo persone entrate e scontrini."
      },
      {
        "heading": "L'albero delle vendite",
        "body": "Le vendite sono persone entrate × conversione × scontrino medio, e lo scontrino medio è pezzi per scontrino × prezzo medio di un pezzo. Nell'ultimo riquadro, tolto il costo della merce, resta la resa."
      },
      {
        "heading": "I negozi del mese",
        "body": "Una riga per negozio con persone entrate, conversione, scontrini, scontrino medio, pezzi per scontrino, sconto, vendite, resa, ricarico reale e «Cassa». In verde il migliore della colonna, in rosso il peggiore. «Cassa» confronta le vendite MODA con l'incasso netto delle chiusure di cassa sugli stessi giorni (solo quelli che hanno tutti e due; l'asterisco vuol dire che qualche giorno MODA non ha la chiusura): MODA è di solito un po' sotto, perché esclude vendite libere, buoni e acconti; oltre il 2% la cella diventa rossa ed è da guardare."
      },
      {
        "heading": "Più gente o più bravi a vendere?",
        "body": "Per ogni negozio la differenza di vendite rispetto agli stessi giorni della settimana di un anno fa (o agli stessi giorni del mese prima, con il pulsante in alto a destra) è scritta a destra, con «di vendite in più» o «di vendite in meno», e sotto le vendite dei due periodi. Le barre dicono da dove viene: dalle persone entrate in più o in meno, dalla conversione e dallo scontrino medio, con il valore in euro di ciascuna parte. Le tre parti sommate danno la differenza. Se un periodo non ha gli importi si scompongono gli scontrini, in due parti."
      },
      {
        "heading": "Calendario e ore",
        "body": "Il calendario ha una riga per negozio e un quadrato per giorno, più scuro dove il valore è più alto: si sceglie fra persone entrate, conversione e vendite, e passando sopra un quadrato si leggono i numeri. La mappa delle ore ha i giorni della settimana in riga e le fasce orarie in colonna, sommati sul mese: dice dove arriva la gente e dove la si serve. La conversione dell'ultima ora è gonfiata, perché chi entra poco prima paga nell'ora dopo."
      },
      {
        "heading": "Dal prezzo di listino alla resa",
        "body": "Una cascata: merce venduta a prezzo di listino, meno gli sconti, uguale incassato; meno il costo d'acquisto della merce venduta (a costo medio), uguale resa. È il margine commerciale di MODA, non quello del conto economico: personale, affitti e altri costi non ci sono."
      }
    ],
    "faq": [
      {
        "q": "N.P. sono i pezzi venduti?",
        "a": "No: N.P. sono le persone entrate, contate dal contapersone. I pezzi venduti sono la colonna «Qta Vend». Lo si vede nelle ore senza vendite: hanno N.P. ma nessuno scontrino e nessun pezzo."
      },
      {
        "q": "Gli importi sono con l'IVA?",
        "a": "No. Valore teorico, valore reale, costo d'acquisto e resa sono tutti imponibili, senza IVA, ed escludono vendite libere, buoni e acconti."
      },
      {
        "q": "Se carico due volte lo stesso file i numeri raddoppiano?",
        "a": "No. Ogni ora si scrive una volta sola: i giorni uguali restano come sono, e un giorno con numeri diversi si sostituisce per intero solo dopo la tua conferma."
      },
      {
        "q": "Perché le vendite MODA sono un po' sotto gli incassi di cassa?",
        "a": "Perché il report MODA esclude vendite libere, buoni e acconti, che nelle chiusure di cassa ci sono. Una differenza fino al 2% è normale."
      },
      {
        "q": "Il mese in corso si può vedere?",
        "a": "Sì, se è stato caricato un report che lo contiene. I confronti usano allora gli stessi giorni del mese prima e dell'anno prima, così il paragone è alla pari."
      }
    ]
  },
  {
    "path": "/cash-flow",
    "icon": "Wallet",
    "title": "Cashflow Prospettico",
    "description": "Questa pagina mostra la proiezione della liquidità: quanti soldi ci saranno in cassa nei prossimi giorni, settimane o mesi, sommando entrate e uscite previste a quelle già certe. Aiuta a capire in anticipo se in un certo periodo il saldo rischia di andare in negativo.",
    "sections": [
      {
        "heading": "Come è organizzata la proiezione",
        "body": "In alto puoi scegliere tra tre visualizzazioni: 'Giornaliero' (i prossimi 30 giorni), 'Settimanale' (i prossimi 3 mesi) e 'Mensile' (i prossimi 12 mesi). In tutte e tre trovi lo stesso schema: quattro riquadri con Saldo Iniziale, Entrate Stimate, Uscite Stimate e Saldo Finale Stimato, un grafico con l'andamento e una tabella di dettaglio riga per riga (giorno, settimana o mese).",
        "steps": [
          "Scegli la visualizzazione che ti serve cliccando su 'Giornaliero', 'Settimanale' o 'Mensile'.",
          "Guarda i quattro riquadri in alto per il colpo d'occhio generale.",
          "Scorri il grafico e la tabella sotto per il dettaglio periodo per periodo."
        ]
      },
      {
        "heading": "Da dove arrivano i numeri",
        "body": "Il saldo iniziale è la somma dei conti bancari collegati. Le entrate previste vengono soprattutto dai ricavi inseriti in Budget & Controllo. Le uscite previste sommano: le fatture fornitori e le scadenze dello Scadenzario (comprese quelle pagate solo in parte, di cui viene contato il residuo ancora da pagare), le scadenze fiscali, gli stipendi e i compensi amministratori stimati, i costi ricorrenti (es. affitti), le rate dei finanziamenti e le previsioni manuali che inserisci tu in questa pagina. Le tre viste (Giornaliero, Settimanale, Mensile) usano gli stessi componenti, così i totali sono coerenti tra loro; la settimana in corso parte da oggi e non riconteggia i giorni già passati. Nella vista Mensile, i mesi già passati mostrano il dato reale ('Consuntivo', preso dai movimenti bancari), il mese in corso è etichettato 'In corso' e i mesi futuri sono etichettati 'Previsione'."
      },
      {
        "heading": "Vedere il dettaglio di una riga (entrate o uscite)",
        "body": "In tabella, gli importi di 'Entrate' e 'Uscite' sono cliccabili: cliccandoci si apre sotto la riga un pannello con l'elenco delle singole voci che compongono quel totale (es. quali fatture, quali scadenze), utile per capire da cosa dipende un numero.",
        "steps": [
          "Individua nella tabella il periodo che ti interessa.",
          "Clicca sull'importo di Entrate o Uscite di quella riga.",
          "Si apre il dettaglio sotto; clicca di nuovo per richiuderlo."
        ]
      },
      {
        "heading": "Aggiungere una previsione di uscita manuale",
        "body": "Se sai già che ci sarà una spesa futura non ancora presente nel sistema (ad esempio un lavoro di ristrutturazione), puoi inserirla manualmente con il pulsante 'Previsione uscita' in alto a destra. Puoi scegliere se è una spesa 'Una tantum' (una volta sola, con una data) oppure 'Ricorrente' (si ripete con una frequenza scelta - mensile, bimestrale, trimestrale, semestrale o annuale - fino a una data di fine, se indicata). Questa previsione entra solo nel Cashflow Prospettico, non nel Conto Economico.",
        "steps": [
          "Clicca il pulsante '+ Previsione uscita' in alto a destra.",
          "Scegli il tipo: 'Una tantum' o 'Ricorrente'.",
          "Inserisci la data prevista (o la data di inizio, se ricorrente) e, per le ricorrenti, la frequenza e il giorno del mese.",
          "Inserisci l'importo in euro e una breve descrizione.",
          "Clicca 'Aggiungi previsione' per salvare."
        ]
      },
      {
        "heading": "Gestire le previsioni già inserite",
        "body": "Tutte le previsioni manuali inserite sono elencate nel riquadro 'Previsioni manuali', che puoi aprire o chiudere cliccandoci sopra. Da lì puoi modificare o eliminare ciascuna previsione con le icone a destra della riga.",
        "steps": [
          "Apri il riquadro 'Previsioni manuali' in alto (mostra quante ce ne sono e il totale).",
          "Clicca l'icona della matita per modificare una previsione, oppure l'icona del cestino per eliminarla.",
          "In caso di eliminazione, conferma nella finestra che appare."
        ]
      },
      {
        "heading": "L'avviso di saldo negativo",
        "body": "Se in un periodo futuro il saldo previsto scende sotto zero, in cima alla pagina appare un banner rosso che segnala la data in cui questo accadrà, con le uscite previste e il saldo atteso. È un campanello d'allarme per intervenire in anticipo (es. sollecitare incassi o rimandare spese)."
      },
      {
        "heading": "Aggiornare i dati",
        "body": "Se hai modificato fatture, scadenze o costi ricorrenti in altre pagine del gestionale, usa il pulsante 'Aggiorna' in alto per rileggere subito i dati più recenti senza dover ricaricare la pagina."
      },
      {
        "heading": "Canone dei punti vendita e decorrenza",
        "body": "Il canone di ogni punto vendita entra nelle uscite solo dalla data di decorrenza del canone impostata nella scheda outlet (in mancanza, dalla data di inizio contratto o di apertura) e fino all'eventuale chiusura. Un negozio che apre a novembre non pesa sul cashflow dei mesi precedenti; caparra, costi iniziali e altre uscite prima dell'apertura si vedono perché sono nello Scadenzario come scadenze o previsioni."
      },
      {
        "heading": "Un canone scritto in due posti conta una volta sola",
        "body": "L'affitto può essere scritto in due punti del gestionale: il canone mensile nella scheda del punto vendita, che qui alimenta la voce \"Canoni\", e un costo ricorrente in Scadenzario → Ricorrenze, che alimenta la voce \"Ricorrenti\". Quando lo stesso centro di costo ha un costo ricorrente attivo di categoria \"Locazione outlet\", il cashflow prende solo quello e lascia da parte il canone della scheda, così l'affitto non esce di cassa due volte. La ricorrenza ha la precedenza perché è la più vicina alla cassa: porta l'importo lordo che si paga davvero e nello Scadenzario si azzera da sola quando arriva la fattura del locatore. Il canone della scheda outlet resta dov'è e continua a valere per la scheda del punto vendita e per i margini. Le spese condominiali e di marketing non c'entrano: hanno una categoria diversa e vengono sempre sommate."
      }
    ],
    "faq": [
      {
        "q": "Perché alcuni importi di entrate hanno il simbolo ≈ davanti?",
        "a": "Significa che è una stima basata sul preventivo di Budget & Controllo, non un dato certo: può ancora cambiare."
      },
      {
        "q": "Cosa significano le etichette Consuntivo, In corso e Previsione nella vista Mensile?",
        "a": "'Consuntivo' è un mese già chiuso con dati reali dai movimenti bancari. 'In corso' è il mese attuale, ancora parzialmente stimato. 'Previsione' è un mese futuro, calcolato solo da stime."
      },
      {
        "q": "Se aggiungo una previsione di uscita qui, si vede anche nel Conto Economico o in Budget & Controllo?",
        "a": "No. Le previsioni manuali inserite in questa pagina servono solo per il Cashflow Prospettico e non modificano il Conto Economico né il Business Plan."
      },
      {
        "q": "Cosa vuol dire il pallino colorato accanto ad alcuni importi di entrate previste?",
        "a": "Segnala che la stima di quel mese si basa su voci di budget ancora provvisorie (segnaposto), non confermate in Budget & Controllo."
      },
      {
        "q": "Perché il saldo iniziale non corrisponde a quello che vedo in banca?",
        "a": "Il saldo iniziale qui è la somma dei conti bancari collegati al gestionale nella sezione Banche: verifica che tutti i conti siano collegati e aggiornati."
      }
    ]
  },
  {
    "path": "/fabbisogno",
    "icon": "Scale",
    "title": "Simulazione fabbisogno",
    "description": "Questa pagina mette a confronto gli impegni obbligatori entro una certa data con le risorse che ci saranno davvero in cassa, e dice quanto manca. La differenza rispetto a un cashflow è che qui la scelta di cosa sia obbligatorio la fa una persona, spuntando le voci una per una: il risultato è una decisione misurata, non una regola automatica.",
    "sections": [
      {
        "heading": "Il prospetto di sintesi in alto",
        "body": "La prima fascia riassume la posizione alla data scelta: impegni obbligatori, risorse disponibili e differenza fra i due, con il grado di copertura in percentuale e, se la cassa passa sotto zero, il giorno in cui accade. Sotto ai tre riquadri una riga di testo spiega il risultato per esteso, così il numero non resta senza contesto. Il campo Data di riferimento in alto a destra sposta tutta la simulazione.",
        "steps": [
          "Scegli la data entro cui vuoi ragionare.",
          "Leggi il terzo riquadro: se è rosso, quella cifra va reperita o rinviata.",
          "Se compare la data di saldo negativo, quello è il giorno critico da gestire, non la fine del mese."
        ]
      },
      {
        "heading": "Passo 1: cosa non possiamo non pagare",
        "body": "L'elenco degli impegni in scadenza entro la data su cui hai davvero una scelta: fatture fornitori, imposte, personale. La spunta segna la voce come obbligatoria e si salva subito, legata alla data di riferimento; la vedono anche gli altri utenti dell'azienda. Di base le fatture sono raggruppate per fornitore: ogni riga è la posizione intera, con il numero di fatture, il totale, quanto è già scaduto e la prima scadenza. Si apre col nome e sotto compaiono le fatture in ordine di emissione, con la scadenza a fianco. La spunta sull'intestazione prende o lascia tutta la posizione, quella sulla singola fattura serve per il parziale. L'interruttore «Per fornitore / Per scadenza» a destra dei filtri torna alla lista piatta ordinata per data quando ti serve vedere cosa cade prima.",
        "steps": [
          "Apri il fornitore che ti interessa e decidi la sua posizione, invece di rincorrere le sue fatture sparse nell'elenco.",
          "Usa «tutte» sulla categoria che vuoi coprire per intero, poi togli le singole voci che puoi rimandare.",
          "Passa a «Per scadenza» quando la domanda è cosa scade prima, non con chi sei esposto.",
          "Filtra per categoria, per scadute o per RiBa con i pulsanti sopra la tabella.",
          "Cerca un fornitore o un numero di fattura con il campo di ricerca a destra.",
          "I pulsanti «spunta tutte» e «togli le spunte» agiscono solo sulle voci mostrate dal filtro attivo."
        ]
      },
      {
        "heading": "Allineamento con lo Scadenzario",
        "body": "Gli importi delle fatture sono quelli APERTI dello Scadenzario, non il residuo grezzo. La differenza si vede quando un bonifico è già stato messo in distinta: quella quota è un impegno preso, la banca la addebiterà, e non ha senso rimetterla in discussione. Compare quindi in una striscia azzurra sopra l'elenco, «bonifici già disposti in distinta», conteggiata fra gli impegni ma fuori dalle voci da decidere, esattamente come la vedi marcata «In distinta» nello Scadenzario. Se di una fattura è stato disposto solo un acconto, in elenco resta la differenza ancora da pagare. Restano fuori da entrambe le pagine, perché non sono debito da saldare, le righe segnaposto e le integrazioni reverse charge (TD16-TD19), che sono documenti a sé e non comportano un'uscita.",
        "steps": [
          "Apri «vedi il dettaglio» nella striscia azzurra per sapere quali bonifici sono già partiti.",
          "Se un importo non torna con lo Scadenzario, controlla se quella fattura ha una disposizione aperta."
        ]
      },
      {
        "heading": "Addebiti automatici e RiBa: due cose diverse",
        "body": "SDD, RID e addebiti su carta partono dal conto alla scadenza per un mandato dato al creditore: nessuno li dispone e nessuno li può fermare. Siccome non c'è niente da decidere, non compaiono nell'elenco: sarebbero righe da scorrere a vuoto. Stanno in una striscia rossa sopra la tabella, con il totale e il numero di voci, e sono già scalati dalle risorse disponibili; «vedi il dettaglio» apre l'elenco completo se vuoi controllarlo. Le RiBa sono un'altra cosa: una ricevuta bancaria si può lasciare impagata, torna insoluta al fornitore e costa in commissioni e in rapporto, ma resta una decisione. Per questo restano in elenco con la spunta libera e l'etichetta ambra «RiBa», e se ne lasci qualcuna fuori dagli obbligatori compare un avviso che ti ricorda cosa comporta. Le imposte non sono automatiche: l'F24 va sempre disposto.",
        "steps": [
          "Apri «vedi il dettaglio» nella striscia rossa per controllare cosa uscirà da solo.",
          "Il filtro «RiBa» mostra le ricevute bancarie, per decidere quali onorare.",
          "Nel riquadro di ogni categoria trovi sia la quota automatica sia le RiBa non ancora spuntate."
        ]
      },
      {
        "heading": "Personale e IVA: calcolati, non a scadenzario",
        "body": "Due uscite importanti non stanno nello Scadenzario e vengono ricostruite. Il personale esce in due momenti distinti: i netti in busta intorno al 10 e l'F24 di ritenute e contributi il 16, calcolati sull'ultimo cedolino chiuso più il prospetto contributivo dello stesso mese. Quando lo studio ha mandato il modello F24 di un mese, quell'F24 è già nelle scadenze fiscali con la cifra esatta e la stima calcolata di quel mese non viene aggiunta. Su un orizzonte lungo entrano anche la quattordicesima, che si paga col cedolino di giugno, e la tredicesima del 20 dicembre, entrambe pari a una mensilità. L'IVA arriva dalla stessa catena di liquidazione della pagina Liquidazione IVA: se una liquidazione è già presente come scadenza fiscale aperta non viene contata due volte.",
        "steps": [
          "Le due spunte «Personale» e «Liquidazione IVA», in fondo al passo 2, escludono l'una o l'altra dal calcolo.",
          "I giorni del mese per i netti e per l'F24 si cambiano nei due campi accanto.",
          "Il campo «correggi i netti» sovrascrive l'importo dell'ultimo cedolino: lordo e contributi si riproporzionano di conseguenza."
        ]
      },
      {
        "heading": "Passo 2: quanto avrai",
        "body": "La liquidità di oggi sui conti attivi, più gli incassi previsti dei punti vendita fino alla data. Il ritmo non è una media del passato: è quello effettivo del mese in corso, che si aggiorna da solo ogni sera quando i negozi caricano i ricavi. Il terzo riquadro confronta il mese con l'obiettivo preso da Budget → Inserimento rapido, portato a lordo IVA perché in cassa entra l'incasso pieno: mostra quanto è stato fatto, dove si chiude con questo ritmo e quanto servirebbe al giorno per centrare l'obiettivo.",
        "steps": [
          "Correggi la liquidità se conosci accrediti o addebiti non ancora visibili nei saldi.",
          "Correggi l'incasso giornaliero se il periodo da simulare è diverso dall'andamento corrente.",
          "Attiva il fido se vuoi vedere quanto del fabbisogno è già coperto dalla banca."
        ]
      },
      {
        "heading": "Passo 3: andamento della cassa",
        "body": "Il grafico proietta il saldo giorno per giorno con i soli impegni obbligatori: incassi al ritmo corrente, uscite alla loro data, arretrato scaduto imputato tutto al primo giorno. La linea rossa tratteggiata è lo zero. Serve a vedere il momento della tensione, che spesso non coincide con la fine del periodo."
      },
      {
        "heading": "Azzerare e ricominciare",
        "body": "Il pulsante Azzera in alto toglie tutte le spunte messe per quella data di riferimento, dopo una richiesta di conferma che dice quante voci e quale importo verranno liberati. Serve a ripartire da zero con un'ipotesi diversa. Gli addebiti automatici restano, perché non dipendono da una scelta, e nessuna fattura viene modificata: si cancella solo la classificazione."
      }
    ],
    "faq": [
      {
        "q": "Perché non trovo in elenco una fattura a SDD, RID o carta?",
        "a": "Perché su quelle non c'è niente da decidere: escono dal conto alla scadenza per un mandato già dato al creditore. Toglierle dall'elenco evita di scorrere righe su cui non puoi agire, ma i loro importi restano contati e già scalati dalle risorse. Le trovi tutte nella striscia rossa sopra la tabella, con «vedi il dettaglio»."
      },
      {
        "q": "Le RiBa sono obbligatorie?",
        "a": "No, e questa è la differenza che conta. Una ricevuta bancaria non pagata torna insoluta al fornitore: paghi le commissioni di insoluto e ci rimetti nel rapporto, ma la cassa quel giorno resta tua. È quindi una scelta e la spunta è libera. Se lasci delle RiBa fuori dagli obbligatori la pagina te lo dice con un avviso, così la decisione è consapevole e non una svista."
      },
      {
        "q": "L'IVA è un addebito automatico?",
        "a": "No, e infatti la pagina non la tratta come tale. L'F24 va disposto, quindi l'IVA e le altre imposte restano voci che spunti tu. Fra gli addebiti automatici ci sono solo SDD, RID e carte; le RiBa nemmeno, perché si possono lasciare insolute."
      },
      {
        "q": "Da dove viene il costo del personale?",
        "a": "Dall'ultimo cedolino chiuso presente in Dipendenti, per i netti, e dal prospetto contributivo dello stesso mese per lordo e contributi. L'F24 è la somma di ritenute e contributi a carico del dipendente (la differenza fra lordo e netto) più i contributi a carico azienda. Sono due uscite separate perché escono in due giorni diversi."
      },
      {
        "q": "Perché una fattura che vedo in Scadenzario qui non compare?",
        "a": "Tre motivi possibili. Ha il bonifico già disposto in distinta, e allora sta nella striscia azzurra sopra l'elenco invece che fra le voci da decidere. Oppure è a SDD, RID o carta, e sta nella striscia rossa. Oppure ha scadenza oltre la data di riferimento che hai impostato in alto a destra: sposta la data e ricompare."
      },
      {
        "q": "Che succede se due persone spuntano la stessa voce?",
        "a": "Niente di male: la selezione è una sola, condivisa fra gli utenti dell'azienda, e una voce può essere obbligatoria o non esserlo. Se tu e un collega spuntate la stessa riga nello stesso momento, o se fai doppio clic sulla casella, resta una spunta sola e la pagina si riallinea da sé. Per vedere le spunte messe da un altro mentre eri sulla pagina, usa Ricarica in alto."
      },
      {
        "q": "Se spunto una fattura, il suo importo resta bloccato?",
        "a": "No. La spunta dice «questa è obbligatoria»; l'importo continua a essere letto dallo Scadenzario, quindi se la fattura viene pagata in parte o cambia, il numero qui si aggiorna da solo. Restano fissi solo gli importi calcolati di personale e IVA, che sono stime."
      },
      {
        "q": "Che differenza c'è con il Cashflow Prospettico?",
        "a": "Il Cashflow proietta entrate e uscite nel tempo e mostra come si muove il saldo. Questa pagina risponde a una domanda più stretta: a una data precisa, con i soldi che ci saranno, quali impegni si riescono a onorare fra quelli che qualcuno ha deciso essere obbligatori."
      },
      {
        "q": "Cambio la data di riferimento e le spunte spariscono: è normale?",
        "a": "Sì. Ogni data ha la sua selezione, perché il piano di settembre non è quello di ottobre. Tornando alla data precedente ritrovi le spunte di prima."
      },
      {
        "q": "Chi vede questa pagina e chi può mettere le spunte?",
        "a": "La voce «Fabbisogno finanziario» nel menu Finanza è visibile a super advisor, CEO, CFO e contabile (amministrazione), oltre all'account di sola lettura. Le spunte, l'azzeramento e le correzioni di liquidità e incassi sono riservate ad amministrazione, CFO e super advisor: chi ha un altro ruolo consulta i numeri senza modificarli e vede un avviso di sola lettura sotto il prospetto."
      },
      {
        "q": "Cosa non viene conteggiato?",
        "a": "I costi ricorrenti non ancora fatturati, le RiBa presentate ma non ancora presenti in scadenzario e gli insoluti in corso di rientro. Se li conosci, tienine conto abbassando a mano la liquidità di partenza."
      }
    ]
  },
  {
    "path": "/produttivita",
    "icon": "Users",
    "title": "Analisi Produttività",
    "description": "Questa pagina confronta i punti vendita in base a quanto rende ogni ora di lavoro e ogni dipendente, incrociando i ricavi a budget con il numero di persone assegnate a ciascuna sede. Serve a capire dove il personale è più (o meno) produttivo. Attenzione: i ricavi sono quelli del PREVENTIVO (budget), non il consuntivo, e il sottotitolo in cima lo dice; le persone vengono dai cedolini veri.",
    "sections": [
      {
        "heading": "Da dove arrivano i numeri",
        "body": "I ricavi e il costo del personale vengono dal budget dell'anno selezionato (in alto a destra puoi cambiare anno: gli anni proposti sono quelli realmente presenti nei dati e la scelta resta memorizzata anche cambiando pagina). Vengono considerati SOLO i punti vendita reali dell'anagrafica: le voci tecniche di budget non riferite a un punto vendita (es. costi non divisi, rettifiche, sede/magazzino) sono escluse da classifiche, medie e raccomandazioni. Il numero di dipendenti per sede viene dalle allocazioni impostate nella pagina Personale (icona Allocazione): se un dipendente lavora al 50% in un outlet e al 50% in un altro, viene conteggiato come mezza persona in ciascuno. Se per un outlet non ci sono dipendenti allocati, le metriche che dipendono dal personale mostrano \"N/D\" (dato non disponibile) invece di un numero inventato — anche nel grafico del trend mensile, dove quell'outlet viene semplicemente saltato."
      },
      {
        "heading": "Fatturato medio per dipendente",
        "body": "Il riquadro grande in alto mostra il ricavo totale diviso per il numero di dipendenti (calcolati in \"teste equivalenti\", cioè tenendo conto delle percentuali di allocazione). Sotto trovate quattro schede: il punto vendita con il miglior ricavo per ora lavorata, quello con il peggiore, la media di tutti e il ROI medio del personale (rapporto tra ricavi e costo del personale)."
      },
      {
        "heading": "Classifica produttività per outlet",
        "body": "Una tabella che ordina i punti vendita dal più al meno produttivo in base al fatturato per dipendente, con medaglie per i primi tre posti. Per ciascun outlet vedi fatturato, numero di dipendenti, fatturato per dipendente, incidenza del costo del personale sui ricavi (colorata: verde sotto il 20%, giallo tra 20% e 35%, rosso sopra il 35%) e ROI."
      },
      {
        "heading": "Grafici di confronto",
        "body": "Il grafico \"Trend mensile fatturato/dipendente\" mostra come cambia il fatturato per dipendente mese per mese in ciascun outlet. Il grafico \"Ricavi vs Costo Personale\" confronta i due valori per outlet. Il grafico \"Ricavo vs Costo per Ora Lavoro\" mostra quanto rende un'ora di lavoro rispetto a quanto costa, per gli outlet per cui è disponibile il dato dipendenti."
      },
      {
        "heading": "Tabella metriche complete",
        "body": "Una tabella riepilogativa con tutti gli indicatori per ogni outlet: ricavi, costo personale, incidenza, ricavo/ora, costo/ora, margine/ora e ROI. La riga con il miglior ricavo per ora è evidenziata in verde, quella con il peggiore in rosso."
      },
      {
        "heading": "Simulatore: sposta dipendente",
        "body": "Permette di simulare, solo a video, cosa succederebbe spostando uno o più dipendenti da un punto vendita a un altro: come cambierebbero fatturato per dipendente, ricavo/ora e ROI nei due outlet coinvolti.",
        "steps": [
          "Clicca \"Attiva Simulazione\".",
          "Scegli l'outlet di partenza (\"Da\") e quello di arrivo (\"A\").",
          "Indica quante persone spostare.",
          "Le tabelle e i KPI si aggiornano mostrando l'effetto simulato.",
          "Clicca \"Disattiva Simulazione\" per tornare ai dati reali: nessuna modifica viene salvata, è solo un'ipotesi di lavoro."
        ]
      },
      {
        "heading": "Raccomandazioni",
        "body": "In fondo alla pagina trovi alcuni suggerimenti automatici: un avviso per gli outlet dove il rapporto ricavi/costo del personale è sotto la soglia ottimale (1,8 volte), e un promemoria per mantenere l'organizzazione dell'outlet più produttivo."
      },
      {
        "heading": "Punti vendita in apertura",
        "body": "Un punto vendita con data di apertura futura è «in apertura»: i suoi costi (canone, spese, allestimento) sono reali e si vedono, ma non ha ancora ricavi. Resta in tabella con l'etichetta «In apertura dal …»: ROI e incidenza del personale sono N/D, non ha posizione in classifica, non entra nelle medie né nelle raccomandazioni."
      }
    ],
    "faq": [
      {
        "q": "Perché per alcuni outlet vedo \"N/D\" invece di un numero?",
        "a": "Significa che per quell'outlet non ci sono dipendenti allocati (pagina Personale, icona Allocazione). Senza quel dato non è possibile calcolare fatturato per dipendente o ricavo/costo per ora in modo corretto, quindi la pagina non inventa un valore ma mostra \"N/D\"."
      },
      {
        "q": "Il simulatore di spostamento dipendenti modifica davvero l'organico?",
        "a": "No. È solo un esercizio di simulazione a video per valutare l'impatto di un'ipotesi. Per spostare davvero una persona tra punti vendita bisogna modificarne l'allocazione nella pagina Personale."
      },
      {
        "q": "Come viene contato un dipendente part-time o su più sedi?",
        "a": "In base alla percentuale di allocazione impostata su ciascun outlet: ad esempio una persona al 60% in un outlet e al 40% in un altro pesa 0,6 e 0,4 rispettivamente nei conteggi di quella sede."
      },
      {
        "q": "Da cosa dipende il colore dell'incidenza del costo del personale?",
        "a": "Verde se il costo del personale è sotto il 20% dei ricavi, giallo tra il 20% e il 35%, rosso oltre il 35%: sono soglie indicative per far notare subito le situazioni da controllare."
      }
    ]
  },
  {
    "path": "/scenario",
    "icon": "BarChart3",
    "title": "Scenario Planning",
    "description": "Questa pagina permette di simulare 'cosa succederebbe se...': cosa cambia nell'utile dell'azienda, partendo dal PREVENTIVO dell'anno (budget, non il consuntivo: in cima c'è scritto «Punto di partenza: preventivo»), se i ricavi aumentano o diminuiscono, se il costo del personale cambia, oppure se si apre un nuovo punto vendita. È uno strumento di simulazione: non modifica mai i dati reali del Budget.",
    "sections": [
      {
        "heading": "Il punto di partenza (Baseline)",
        "body": "Nel riquadro 'Baseline' a sinistra trovi il quadro reale dell'anno scelto, così come risulta da Budget & Controllo: numero di punti vendita attivi, Ricavi Totali, Costi Totali (di cui quanto è costo del personale), Utile Base e Margine %. È il punto di partenza da cui parte ogni simulazione. Se per l'anno scelto non ci sono ancora dati di budget, la pagina lo segnala chiaramente invece di mostrare numeri inventati.",
        "steps": [
          "Scegli l'anno da simulare dal menu 'Anno' in alto a destra: gli anni proposti sono quelli presenti nei dati e la scelta resta memorizzata anche cambiando pagina."
        ]
      },
      {
        "heading": "Impostare i parametri dello scenario",
        "body": "Sotto la Baseline trovi tre leve per costruire la simulazione: il cursore 'Variazione Fatturato' (da -30% a +50%), il cursore 'Variazione Costo Personale' (da -20% a +30%) e l'interruttore 'Nuovo punto vendita' per simulare l'apertura di un altro negozio. Muovendo i cursori, tutti i risultati nella pagina si aggiornano subito, in tempo reale.",
        "steps": [
          "Trascina il cursore 'Variazione Fatturato' per simulare un aumento o una diminuzione percentuale dei ricavi.",
          "Trascina il cursore 'Variazione Costo Personale' per simulare un aumento o una diminuzione percentuale del costo del personale.",
          "Attiva l'interruttore 'Nuovo punto vendita' se vuoi simulare l'apertura di un altro negozio: si apre un campo dove indicare i costi annui stimati (il ricavo stimato è preso automaticamente come media dei punti vendita esistenti).",
          "Per ripartire da zero, clicca 'Resetta Scenario': i cursori e l'interruttore tornano ai valori di default."
        ]
      },
      {
        "heading": "Leggere i risultati della simulazione",
        "body": "Il riquadro 'Risultati Scenario in Tempo Reale' mostra il Margine Previsto (confrontato con quello attuale), l'impatto mensile sulla cassa e, a seconda che tu stia simulando o meno un nuovo punto vendita, i 'Mesi al Break-Even' (quanti mesi servono per rientrare dell'investimento) oppure il 'Delta Utile Annuo' rispetto alla situazione attuale. Più sotto, la tabella 'Confronto Scenario Attuale vs Simulato' mette voce per voce (Ricavi, Costi, Personale, Utile, Margine %) i valori di partenza accanto a quelli simulati, con la differenza in euro. Il grafico a barre in fondo confronta visivamente Ricavi, Costi e Utile tra scenario attuale e scenario simulato."
      },
      {
        "heading": "Salvare uno scenario",
        "body": "Quando modifichi almeno un parametro, compare il pulsante 'Salva Scenario' in alto a destra: ti permette di conservare la simulazione fatta. Se il salvataggio non riesce perché la funzione non è ancora attiva sul sistema, la pagina te lo segnala con un messaggio, ma i risultati restano comunque visibili e utilizzabili sullo schermo.",
        "steps": [
          "Imposta i parametri desiderati con i cursori e/o l'interruttore.",
          "Clicca 'Salva Scenario' in alto a destra.",
          "Attendi il messaggio di conferma (verde) o l'eventuale avviso."
        ]
      },
      {
        "heading": "Punti vendita in apertura",
        "body": "Un punto vendita con data di apertura futura è «in apertura»: i suoi costi (canone, spese, allestimento) sono reali e si vedono, ma non ha ancora ricavi. Non è contato tra i punti vendita attivi e non abbassa i ricavi medi per outlet usati per simulare un nuovo negozio; i suoi costi restano nei totali aziendali ed è elencato sotto la baseline con l'etichetta «In apertura dal …»."
      }
    ],
    "faq": [
      {
        "q": "Se modifico i cursori qui, cambio i dati reali del Budget?",
        "a": "No. È solo una simulazione: nulla di quello che fai in questa pagina modifica i dati di Budget & Controllo o del Conto Economico, a meno che tu non usi esplicitamente 'Salva Scenario' (che salva comunque una simulazione separata, non tocca il budget)."
      },
      {
        "q": "Da dove prende i numeri di partenza questa pagina?",
        "a": "Dai dati già inseriti in Budget & Controllo per l'anno selezionato (i budget_entries): se lì non c'è nulla per quell'anno, la pagina mostra un avviso di 'Nessun dato budget trovato'."
      },
      {
        "q": "Come viene stimato il ricavo del nuovo punto vendita quando attivo l'interruttore?",
        "a": "Il sistema calcola automaticamente la media dei ricavi dei SOLI punti vendita reali esistenti (le voci tecniche di budget non riferite a un negozio — costi non divisi, rettifiche, sede/magazzino — non contano né nella media né nel numero di punti vendita) e la usa come stima per il nuovo punto vendita; i costi invece li indichi tu nel campo che compare. I Ricavi e Costi Totali della Baseline restano invece quelli complessivi dell'azienda."
      },
      {
        "q": "Cosa significa 'Mesi al Break-Even'?",
        "a": "È una stima di quanti mesi servirebbero per recuperare l'investimento iniziale del nuovo punto vendita, calcolata sull'utile annuo stimato di quel punto vendita. Se compare 'Mai', significa che con i costi indicati il nuovo punto vendita non genererebbe utile."
      }
    ]
  },
  {
    "path": "/import-hub",
    "icon": "DatabaseZap",
    "title": "Hub Importazioni Dati",
    "description": "L'Hub Importazioni raccoglie la cronologia dei file caricati e i file che non hanno un'altra pagina: bilanci, documenti generali, dati dei punti vendita e corrispettivi. Dal 02/12/2026 estratti conto, fatture e cedolini non si caricano più da qui: hanno la loro pagina (Banche → Documenti banca, Fatturazione, Dipendenti → Costi del personale) e un riquadro azzurro in cima alle fonti porta lì con un clic. Gli estratti conto caricati da qui riscrivevano il saldo del conto, anche dei conti collegati alla banca. Da qui i file vengono caricati, controllati e trasformati in dati utilizzabili nel resto del programma.",
    "sections": [
      {
        "heading": "A cosa serve questa pagina",
        "body": "L'Hub Importazioni Dati è organizzato in tre schede, visibili in alto: \"Fonti di importazioni\" (dove si caricano davvero i file, divisi per tipologia), \"Panoramica\" (alcuni numeri riassuntivi su quanto importato) e \"Cronologia\" (l'elenco storico di tutti i file caricati, di qualsiasi tipo). Si parte sempre dalla scheda \"Fonti di importazioni\" per caricare un nuovo file."
      },
      {
        "heading": "Le fonti di importazione disponibili e cosa alimentano",
        "body": "Ogni \"fonte\" corrisponde a un tipo di documento diverso. Scegliere quella giusta è importante perché ogni fonte alimenta una parte diversa del gestionale:\n\n• Estratti conto, fatture e cedolini — non si caricano più da qui: il riquadro azzurro in cima porta alla loro pagina.\n\n• Bilanci — formato PDF. Va caricato il bilancio di verifica dello studio, cioè la «Situazione contabile a sezioni contrapposte» con i codici dei conti; il bilancio CEE depositato in Camera di Commercio non ha i codici e viene rifiutato con un messaggio. Richiede di indicare l'anno fiscale, che deve essere quello scritto nel documento («periodo dal … al 31/12/2025» va caricato come 2025): se non coincide il file viene rifiutato prima di toccare qualsiasi dato.\n\n• Documenti Generali — tutti i formati (PDF, Word, Excel, testo, immagini). Per contratti, comunicazioni e altri documenti che non rientrano nelle altre categorie. Richiede di scegliere una categoria (Contratto, Comunicazione, Altro).\n\n• POS Data — formati CSV, Excel. Sono i dati delle vendite dei singoli punti vendita. Richiede di indicare il punto vendita.\n\n• Corrispettivi — formati CSV, XML. Sono i corrispettivi giornalieri comunicati all'Agenzia delle Entrate. Richiede di indicare il punto vendita."
      },
      {
        "heading": "Come caricare un file",
        "body": "Il caricamento è sempre un'operazione in due passi: prima si carica il file, poi (se la fonte lo prevede) si \"processa\" per portare i dati dentro il gestionale. La dimensione massima per ogni file è 50 MB; i file vuoti non vengono accettati e il sistema segnala eventuali formati non validi.",
        "steps": [
          "Aprire la scheda \"Fonti di importazioni\"",
          "Cliccare sulla fonte desiderata (per esempio Bilanci) e poi sul pulsante \"Importa\"",
          "Se richiesto, selezionare l'opzione obbligatoria: conto bancario, mese/anno, anno fiscale, categoria documento o punto vendita a seconda della fonte scelta",
          "Toccare \"Seleziona File\" e sceglierlo dal dispositivo, oppure (da computer) trascinarlo nell'area tratteggiata",
          "Attendere il completamento della barra di caricamento",
          "Il file compare nell'elenco \"File Importati\" con lo stato \"uploaded\" (caricato)"
        ]
      },
      {
        "heading": "Come elaborare (\"processare\") i file caricati",
        "body": "Il semplice caricamento non basta a portare i dati nel gestionale: per i tipi di fonte che lo prevedono (estratti conto, fatture, POS, corrispettivi, bilanci, cedolini) è necessario un secondo passaggio, chiamato \"elaborazione\" o \"processo\", che legge il contenuto del file e crea i record corrispondenti.",
        "steps": [
          "Nell'elenco \"File Importati\", cliccare sull'icona a forma di lente (\"Anteprima dati\") per controllare come verranno letti i dati prima di confermarli",
          "Cliccare \"Processa\" sul singolo file per elaborarlo e importare i dati",
          "In alternativa, usare il pulsante \"Processa tutti\" per elaborare in un colpo solo tutti i file ancora in attesa",
          "A elaborazione completata compare un riquadro con l'esito: numero di record importati con successo o eventuali errori da correggere. Per le fatture XML il gestionale controlla prima nel database se la stessa fattura (stessa partita IVA del fornitore, stesso numero e stessa data) c'è già: in quel caso non la reimporta, non crea scadenze doppie e lo scrive nell'esito in giallo (\"Fattura già presente, non reimportata\"). Se nel file non c'era niente di nuovo, il riquadro dice \"Niente di nuovo da importare\". Il fornitore viene agganciato o creato per partita IVA, mai per nome",
          "Se un file è già stato elaborato in precedenza, al suo posto compare il pulsante \"Riprocessa\": va usato solo se si vuole sostituire i dati già importati per lo stesso periodo, perché l'operazione non si può annullare"
        ]
      },
      {
        "heading": "Cosa succede dopo l'import di un estratto conto bancario",
        "body": "Subito dopo aver elaborato con successo un estratto conto, il gestionale riconcilia automaticamente i movimenti in uscita con le fatture fornitori ancora da pagare e apre una finestra con l'esito reale: \"Analizzati\" (movimenti in uscita esaminati), \"Riconciliati\" (abbinamenti a importo esatto già applicati, con la fattura marcata come pagata) e \"Da confermare\" (abbinamenti incerti che restano da verificare a mano). Gli abbinamenti sicuri — dove l'importo del bonifico coincide con il totale della fattura — vengono applicati subito. Gli acconti e i pagamenti al netto di note di credito NON vengono chiusi in automatico: il loro importo è diverso dal totale della fattura, quindi finiscono tra i \"Da confermare\" e vanno abbinati nel tab Riconciliazione, dove il gestionale gestisce correttamente l'importo effettivo del bonifico e chiude anche le note di credito collegate.",
        "steps": [
          "Attendere il completamento della riconciliazione (compare un messaggio di caricamento)",
          "Controllare i tre riquadri: movimenti analizzati, riconciliati in automatico, da confermare",
          "Se ci sono abbinamenti da confermare, cliccare \"Vai alla Riconciliazione\" per rivederli uno per uno",
          "Cliccare \"Chiudi\" per proseguire: gli abbinamenti a importo esatto sono comunque già stati applicati"
        ]
      },
      {
        "heading": "Gestire i file caricati: anteprima ed eliminazione",
        "body": "Ogni file nella lista mostra nome, dimensione, data di caricamento e stato. Per i PDF è disponibile un'anteprima diretta a schermo. È possibile selezionare più file con le caselle di spunta ed eliminarli in blocco, oppure eliminarne uno singolarmente con l'icona a forma di X. L'eliminazione richiede sempre una conferma e non può essere annullata."
      },
      {
        "heading": "La scheda Panoramica e la scheda Cronologia",
        "body": "La scheda \"Panoramica\" mostra alcuni numeri di sintesi (percentuale di record validi, duplicati trovati, errori di mapping da risolvere, quante fonti sono attive) e due grafici: i record importati mese per mese e la distribuzione degli import per tipo di fonte. La scheda \"Cronologia\" elenca invece, in un'unica tabella, tutti i file caricati da qualunque fonte, con data, nome file, tipo di fonte, dimensione e stato: utile per ritrovare rapidamente un caricamento fatto in passato. Ricaricando lo stesso documento per lo stesso periodo, il file nuovo sostituisce il precedente: in Cronologia resta in elenco la versione che vale, non due file uguali fra cui indovinare. Il file sostituito non viene cancellato, porta l'etichetta \"sostituito\" e ricompare spuntando \"Mostra anche le versioni sostituite\". Gli estratti conto, le fatture, i cedolini, i bilanci e i documenti generali si vedono nell'elenco \"File Importati\" della loro fonte e in Archivio documenti, una volta sola: in Cronologia compaiono i caricamenti delle altre fonti (POS e corrispettivi) e quelli fatti dalle altre pagine. Ogni file caricato dall'Hub entra in archivio già classificato: il sistema scrive da sé l'area del gestionale a cui appartiene (Banche per gli estratti conto, Personale per i cedolini e così via), la funzione che lo ha caricato, chi lo ha caricato e il periodo, che viene letto dal nome del file quando c'è scritto, per esempio \"Dal 062026\", \"07-2026\" o \"luglio 2026\". Se nel nome non c'è nessuna data il periodo resta vuoto, perché un mese sbagliato è peggio di un mese mancante. L'unica eccezione sono i Documenti Generali, dove ci passa di tutto e l'area non si può indovinare: lì c'è una tendina \"Area del gestionale\" da scegliere al momento del caricamento, così il documento si ritrova insieme agli altri della stessa area invece di restare nel mucchio."
      }
    ],
    "faq": [
      {
        "q": "Qual è la dimensione massima di un file che posso caricare?",
        "a": "50 MB per ogni singolo file. I file più grandi o i file vuoti vengono rifiutati con un messaggio di errore."
      },
      {
        "q": "Ho caricato un file nella fonte sbagliata, come lo tolgo?",
        "a": "Nell'elenco \"File Importati\" della fonte, clicca sull'icona X accanto al file per eliminarlo, poi caricalo di nuovo nella fonte corretta. Se il file era già stato elaborato, valuta con attenzione prima di eliminarlo perché i dati importati restano comunque nel gestionale finché non vengono rimossi separatamente."
      },
      {
        "q": "Cosa significa il pulsante \"Riprocessa\"?",
        "a": "Compare sui file già elaborati e serve a rileggerli da capo, sostituendo i dati già presenti per lo stesso periodo (stesso anno o stesso mese, a seconda della fonte). È un'operazione che non si può annullare, quindi va usata solo quando si è sicuri di voler sostituire i dati esistenti."
      },
      {
        "q": "Perché dopo aver caricato un estratto conto si apre una finestra con dei \"match\"?",
        "a": "È l'esito della riconciliazione automatica tra i movimenti bancari in uscita e le fatture dei fornitori ancora da pagare. Gli abbinamenti a importo esatto vengono applicati subito (la fattura risulta pagata); gli acconti, i pagamenti al netto di note di credito e i casi incerti restano \"da confermare\" e vanno chiusi a mano nel tab Riconciliazione, che gestisce correttamente l'importo effettivo del bonifico."
      },
      {
        "q": "Dove trovo tutti i file caricati in passato, anche di tipi diversi?",
        "a": "Nella scheda \"Cronologia\" in alto: mostra un elenco unico di tutti gli import, con data, nome file, fonte e stato."
      },
      {
        "q": "Perché per alcune fonti devo scegliere prima un'opzione (conto, mese, punto vendita)?",
        "a": "Perché quel dato serve al sistema per collegare correttamente il file: ad esempio un estratto conto deve sapere a quale conto bancario appartiene, un cedolino a quale mese si riferisce. Senza questa scelta il caricamento non parte."
      },
      {
        "q": "Se carico più file insieme e qualcuno non viene caricato, come me ne accorgo?",
        "a": "Il messaggio finale ora dice esattamente quanti file sono stati caricati e quali no (es. 'Caricati 2 di 5 file — 3 non riusciti: …'), e ogni file fallito genera un avviso di errore. Prima veniva sempre mostrato 'tutti caricati con successo' anche se alcuni erano falliti: i file mancanti restavano fuori senza che te ne accorgessi."
      }
    ]
  },
  {
    "path": "/fornitori",
    "icon": "Building2",
    "title": "Fornitori",
    "description": "In questa pagina trovi l'anagrafica completa dei fornitori dell'azienda, con le loro condizioni di pagamento, la categoria merceologica, la ripartizione dei costi tra i punti vendita e l'analisi della spesa. È divisa in due schede: Anagrafica e Analytics. La finestra di un fornitore non si chiude più con un clic fuori: con la X, con Esc o con «Annulla», se hai cambiato qualcosa il gestionale chiede conferma prima di perdere le modifiche.",
    "sections": [
      {
        "heading": "I fornitori nuovi si compilano da soli con la fattura",
        "body": "Quando dallo SDI arriva la fattura di un fornitore che non è ancora in anagrafica, il fornitore viene creato sul momento e compilato leggendo la fattura stessa: ragione sociale e partita IVA, codice fiscale, indirizzo, CAP, città e provincia, regime fiscale, IBAN e istituto quando il documento indica il conto, il metodo di pagamento dal codice della modalità (bonifico, Ri.Ba., carta, RID, contanti…), la modalità delle scadenze ricavata dalle date di scadenza dichiarate (quante rate, a quanti giorni, se a data fattura o a fine mese) e la categoria dedotta dalle righe. Non devi più caricarlo a mano.\n\nSe la fattura non porta i termini di pagamento (succede spesso: nella fattura elettronica quella sezione è facoltativa e bar, distributori e negozi non la compilano), il metodo lo decide la CATEGORIA della spesa, che il sistema ricava dalle righe del documento: se in «Categorie di spesa dei fornitori» hai detto che «mezzi e carburante» si paga con carta, il distributore nuovo nasce con la carta e non con un bonifico immaginario. Solo se nemmeno la categoria dice niente si ripiega sul bonifico. Per le scadenze vale lo stesso: il fornitore non resta a metà, prende la regola standard, cioè 30 giorni fine mese in una rata, e per chi paga con carta o in contanti il pagamento immediato alla data della fattura. Quella regola è segnata come standard, non come accordo col fornitore, e la prima fattura che dichiara davvero le sue scadenze la sostituisce da sé. Il sistema tocca solo i campi vuoti: quello che scrivi tu non viene mai sovrascritto da una fattura successiva, nemmeno dal ripiego standard. I fornitori più vecchi, quelli creati quando il sistema scriveva «bonifico» d'ufficio a tutti, sono stati allineati una volta sola al metodo che dichiarano le loro fatture (carta, contanti, addebito diretto, Ri.Ba., assegno), dove almeno il 60% delle fatture degli ultimi diciotto mesi va nella stessa direzione; chi aveva già un metodo scelto a mano non è stato toccato, e chi era Ri.Ba. a 60 giorni è rimasto a 60. Quando il conto di addebito si capiva dai pagamenti già riconciliati è stato compilato anche quello. Nel dettaglio del fornitore, sotto l'anagrafica, una riga piccola dice da quale fattura arrivano i dati compilati automaticamente e quali sono, così distingui a colpo d'occhio ciò che ha letto il sistema da ciò che hai deciso tu. Se correggi un campo, resta com'è.\n\nQuando la fattura non porta la sezione dei pagamenti (capita, e non è un errore) il piano delle scadenze non si può ricavare: in quel caso il fornitore resta segnalato in Fatturazione come \"fornitore non riconosciuto\" e la modalità va scelta a mano qui, dal modulo di modifica."
      },
      {
        "heading": "I riquadri riepilogativi e il selettore anno",
        "body": "In alto puoi scegliere l'anno di riferimento: cambia i dati mostrati nei riquadri riepilogativi, nella colonna \"Fatturato\"/\"Da pagare\" della tabella e nella scheda Analytics. I riquadri mostrano: numero totale di fornitori (e quanti attivi), quanti hanno una categoria assegnata, quanti hanno una divisione tra punti vendita configurata, l'importo scaduto e il totale fatturato dell'anno con il numero di fatture.\n\nGli importi \"Da pagare\" e \"Scaduto\" (nei riquadri, nella colonna della tabella, nel dettaglio del fornitore e nell'aging della scheda Analytics) seguono la stessa regola dello Scadenzario, così per uno stesso fornitore le due pagine mostrano lo stesso numero: contano solo le scadenze ancora aperte, al netto delle note di credito ancora da usare; le note di credito già chiuse a mano o registrate nel partitario non vengono più scalate, e la quota di una fattura già messa in distinta e in attesa di riscontro bancario (\"in sospeso\") non viene contata come da pagare. Le righe nascoste dallo Scadenzario perché non sono debiti (per esempio le autofatture in reverse charge o i doppioni rimossi) non compaiono nemmeno qui.\n\nLo \"Scaduto\" è il lordo delle sole fatture in ritardo, senza compensare nulla; una fattura conta come scaduta in base alla data di scadenza (da oggi in avanti è a scadere, da ieri indietro è scaduta), con la stessa regola dello Scadenzario, anche se lo stato salvato non è ancora stato aggiornato; il \"Da pagare\" è invece il netto, quindi può risultare più basso dello scaduto. Per chiarirlo, nella colonna \"Da pagare\" della tabella (anche da smartphone) e nel dettaglio del fornitore sotto al netto compare la formula che lo spiega, in tre righe: \"scaduto\" (rosso) + \"a scadere\" (arancio, fatture aperte non ancora scadute) − \"NC\" (verde, note di credito ancora da scalare) = da pagare. Le righe a zero non compaiono. Nel riquadro \"Scaduto\" in alto, sotto al totale, trovi il totale delle NC da scalare dell'anno. Resta una differenza voluta: qui i totali sono dell'anno scelto (per data fattura), mentre lo Scadenzario mostra tutte le scadenze aperte di qualunque anno.",
        "steps": [
          "Scegli l'anno dal menu a tendina in alto per aggiornare i dati mostrati"
        ]
      },
      {
        "heading": "Scheda Anagrafica: cercare e filtrare i fornitori",
        "body": "La tabella elenca tutti i fornitori con: nome, P.IVA, categoria, divisione tra punti vendita, metodo di pagamento, fatturato dell'anno, importo da pagare e stato di riconciliazione bancaria dei pagamenti. Le ragioni sociali molto lunghe vengono accorciate con i puntini per non allargare la tabella oltre lo schermo: il nome per esteso compare passando il mouse sopra, e resta comunque intero nel dettaglio della riga e nell'export. Da smartphone l'elenco compare come schede compatte, una per fornitore, con gli stessi dati chiave e i pulsanti Scheda, Modifica, Gestione e Disattiva sempre visibili; toccando la scheda si apre il dettaglio completo. Puoi cercare per nome, P.IVA, categoria o città, filtrare per categoria, per \"Stato\" (attivi/disattivati) e per \"Stato lavorazione\" (fornitori da completare: senza categoria, senza divisione, oppure con importi scaduti). Cliccando su una riga per espanderla vedi, oltre all'anagrafica e alle statistiche, tutto il piano di pagamento caricato: modalità (metodo), base di calcolo delle scadenze (Data fattura o Fine mese), giorni della prima scadenza, numero di rate e banca di pagamento. Con il pulsante \"Esporta\" in alto scarichi l'elenco in Excel/CSV con le stesse informazioni (modalità, base scadenze, 1ª scadenza, n° rate e banca), utile per rivedere in blocco cosa è impostato su ogni fornitore.",
        "steps": [
          "Usa la casella di ricerca per trovare un fornitore per nome, P.IVA, categoria o città",
          "Usa il filtro \"Stato: tutti\" per vedere solo i fornitori da lavorare (senza categoria o divisione) oppure quelli con importi scaduti",
          "Clicca su una riga per espanderla e vedere i dettagli completi: anagrafica, piano di pagamento (modalità, base scadenze, 1ª scadenza, n° rate, banca), statistiche e l'elenco delle scadenze ancora da pagare (le scadute per prime)",
          "Usa \"Esporta\" per scaricare l'elenco completo con modalità e piano di pagamento di ogni fornitore, da controllare in un foglio Excel"
        ]
      },
      {
        "heading": "Creare o modificare un fornitore",
        "body": "Con il pulsante \"Nuovo Fornitore\" in alto si apre un modulo per inserire un nuovo fornitore: dati anagrafici (ragione sociale, P.IVA, codice fiscale, codice SDI, PEC), Il modulo è diviso in tre schede, così non devi più scorrere tutto per arrivare a quello che ti serve. Quando modifichi un fornitore si apre su \"Pagamenti\", che è la scheda che si tocca quasi sempre; quando ne crei uno nuovo si apre su \"Anagrafica\", perché il nome va scritto per primo. Sotto al nome resta sempre visibile una striscia con metodo, modalità, categoria ed eventuale etichetta \"utenza\": sai com'è messo il fornitore senza aprire nulla. Un pallino giallo sulla linguetta di una scheda segnala che lì dentro manca qualcosa, e se provi a salvare con un campo obbligatorio vuoto il modulo apre da solo la scheda giusta.\n\n\"Pagamenti\" contiene il metodo, la banca di addebito, la modalità delle scadenze con la sua anteprima e la spunta \"è un'utenza\". \"Anagrafica\" contiene ragione sociale, P.IVA, codice fiscale, codice SDI, PEC, IBAN del fornitore e categoria. \"Recapiti e note\" contiene email, telefono, indirizzo e note. L'IBAN sta con l'anagrafica perché è il conto del fornitore, mentre la banca di addebito è il tuo e resta con i pagamenti.\n\nNella tendina del metodo la Ri.Ba. è una voce sola: il termine (30, 60, 90, 120 giorni) non si sceglie più lì, lo decide la modalità delle scadenze, e sotto la tendina leggi come verrà salvato. Prima i giorni si impostavano in due punti diversi e potevano contraddirsi, con fornitori marcati \"Ri.Ba. 30gg\" e un piano a 41 giorni.\n\nIl blocco delle scadenze ha un comando solo: la tendina \"Modalità di pagamento\". Contiene tutte le dilazioni d'uso comune, scritte come le usi tu: A Vista, Fine mese (0 gg DFFM), 30 gg DFFM, 30/60 gg DFFM, 30/60/90 gg DFFM, 30/60/90/120 gg DFFM, 60 gg DFFM, 60/90 gg DFFM, 60/90/120 gg DFFM, 90 gg DFFM, 90/120 gg DFFM, 120 gg DFFM, e le stesse calcolate a giorni dalla data fattura (D.F.). Scegliendone una si imposta tutto il resto da sé. Subito sotto c'è l'anteprima: dice a che data scade una fattura di prova (puoi cambiarne la data) e, con più rate, mostra ogni rata con la sua data e il suo importo su un esempio da 1.000 euro. È il modo più rapido per accorgersi di aver scelto la modalità sbagliata prima di salvare. Se il fornitore ha un accordo fuori standard (45 e 75 giorni, tre rate) apri \"Accordo fuori standard\" e scrivi a mano da cosa si conta, i giorni alla prima scadenza e il numero di rate: la tendina mostrerà \"Accordo fuori standard\" con il tuo piano. Di regola, se una fattura porta già le sue scadenze valgono quelle. Per i fornitori che in fattura scrivono una cosa e poi incassano in un'altra (per esempio «bonifico, scadenza alla data della fattura» e invece addebito SDD in tre rate) c'è la spunta \"Usa questa modalità anche se la fattura indica scadenze diverse\", sotto l'anteprima, visibile quando la modalità è impostata: accesa, le nuove fatture che arrivano dallo SDI si dividono secondo la modalità del fornitore e con il metodo scelto nella scheda, e nella nota della scadenza resta scritto cosa diceva la fattura. Le fatture già arrivate non cambiano. Il campo \"Termini pagamento (gg)\" non c'è più: era un doppione dei giorni alla prima scadenza e nessun calcolo lo usava.\n\nSe la modalità manca del tutto compare un avviso giallo che spiega cosa sta succedendo: quelle fatture scadono a 30 giorni fine mese in una rata sola, cioè la regola standard, non un accordo col fornitore. Il pulsante \"Usa la regola standard\" la conferma in un clic, se è davvero quella giusta. Per alcuni metodi di pagamento (Ri.Ba. 30/60/90/120, RID, SDD Core/B2B, carta di credito o debito) la banca di pagamento è obbligatoria, perché serve per lo storno nelle simulazioni di cash flow: in questi casi, se non selezioni una banca il salvataggio viene bloccato con un avviso. In fondo al modulo c'è la spunta \"È un'utenza (addebito permanente RID/SDD)\": attivala per i fornitori tipo HERA, Enel, Enegan, Acea, che addebitano le bollette in automatico senza che tu registri una fattura. Per questi fornitori gli addebiti in uscita che non trovano una fattura da abbinare vengono chiusi da soli come \"utenza\" (categoria utenze), così non restano indefinitamente tra i movimenti da riconciliare; se invece una bolletta è stata caricata come fattura, resta la precedenza alla fattura (viene abbinata a quella). Lo stesso modulo si apre in modifica cliccando sull'icona della matita nella riga del fornitore.",
        "steps": [
          "Clicca \"Nuovo Fornitore\" per aggiungerne uno, oppure l'icona della matita su una riga per modificarlo",
          "Compila almeno la Ragione Sociale, che è obbligatoria",
          "Se scegli un metodo di pagamento che richiede la banca (Ri.Ba., RID/SDD, carte), seleziona anche la banca di pagamento: senza di essa il salvataggio non viene consentito",
          "Per le utenze con addebito permanente (HERA, Enel, Enegan…) spunta \"È un'utenza\", così i loro addebiti senza fattura si chiudono da soli",
          "Clicca \"Crea Fornitore\" o \"Salva Modifiche\" per confermare"
        ]
      },
      {
        "heading": "Capire a colpo d'occhio chi non ha la modalità",
        "body": "Nell'elenco la colonna \"Pagamento\" mostra due righe: sopra il metodo (bonifico, Ri.Ba., RID…), sotto la modalità delle scadenze (per esempio \"30/60 gg DFFM\"). Quando la modalità manca compare al suo posto un'etichetta gialla: \"da impostare\" se il fornitore non ne ha nessuna, \"da completare\" se il piano è a metà (per esempio manca il numero di giorni). Passandoci sopra leggi cosa comporta: quelle fatture scadono a 30 giorni fine mese in una rata sola, che è la regola standard e non l'accordo col fornitore. La stessa etichetta compare nella scheda del fornitore sul telefono e nella riga \"Scadenze\" del dettaglio.\n\nIn alto la card \"Con modalità pag.\" conta quanti fornitori sono a posto sul totale e diventa gialla finché ne manca qualcuno. Per lavorarli, usa la tendina \"Stato\": \"Senza modalità di pagamento\" li isola tutti, \"Piano scadenze da completare\" mostra quelli a metà, e \"Da lavorare\" li include insieme a chi non ha categoria o divisione. Anche l'esportazione Excel ha la colonna \"Modalità scadenze\", così puoi controllare l'intera anagrafica in un foglio solo.",
        "steps": [
          "Guarda la card \"Con modalità pag.\": se è gialla, qualche fornitore usa la regola standard invece del suo accordo.",
          "Apri la tendina \"Stato\" e scegli \"Senza modalità di pagamento\".",
          "Per ogni fornitore in elenco premi la matita, scegli la modalità giusta e controlla l'anteprima delle scadenze.",
          "Se la regola standard è corretta, premi \"Usa la regola standard\" nell'avviso giallo e salva: il fornitore smette di comparire tra quelli da sistemare."
        ]
      },
      {
        "heading": "Revisione pagamenti (controllo veloce di tutti i fornitori)",
        "body": "Il pulsante \"Revisione pagamenti\" in alto apre una schermata dedicata dove scorri tutti i fornitori attivi in ordine alfabetico e controlli, riga per riga, la Tipologia di pagamento (bonifico, Ri.Ba., RID…), la Modalità delle scadenze e la Banca. La tendina della Modalità elenca tutte le dilazioni: \"A Vista\", \"Fine mese\", 30, 60, 90, 120 gg e le rateizzazioni 30/60, 30/60/90, 30/60/90/120, 60/90, 60/90/120, 90/120, sia a fine mese (DFFM) sia a data fattura (D.F.), più \"Data fissa mese\" con il giorno da indicare a fianco. Se un fornitore ha già una condizione fuori elenco, quella resta in cima alla tendina e non si perde finché non la cambi. In alto, se qualche fornitore non ha ancora una modalità, compare un pulsante giallo con il conteggio: premilo per vedere solo quelli e sistemarli in fila; le loro righe hanno la casella della modalità evidenziata in giallo con scritto «da definire». Modifichi solo i fornitori sbagliati (la riga diventa gialla) e premi \"Salva e applica\": le correzioni vengono applicate subito ai fornitori. Chi ha applicato cosa resta scritto; non c'è un pulsante per annullare: per tornare indietro si corregge di nuovo il fornitore. Se esci dalla pagina con righe gialle non salvate, il gestionale lo dice. I fornitori che lasci invariati restano come sono.",
        "steps": [
          "Clicca \"Revisione pagamenti\" nell'intestazione della pagina Fornitori",
          "Correggi Tipologia, Modalità e Banca solo dove serve; le righe modificate diventano gialle",
          "Premi \"Salva e applica\" per aggiornare subito i fornitori",
          "Usa \"Annulla modifiche\" per scartare le correzioni non ancora salvate"
        ]
      },
      {
        "heading": "Il pannello Gestione: categoria, divisione tra punti vendita e fatture",
        "body": "Cliccando sull'icona a forma di cursori (\"Gestione fornitore\") in una riga si apre un pannello con tre blocchi. Il primo permette di assegnare o cambiare la categoria merceologica del fornitore (salvata subito, senza bisogno di aprire il modulo di modifica). Il secondo permette di impostare come il costo di questo fornitore viene ripartito tra i punti vendita: Diretto (tutto a un solo punto vendita), Split % (percentuali libere che devono sommare a 100%), Split Valore (un importo fisso per ciascun punto vendita) oppure Quote Uguali (diviso in parti uguali tra i punti vendita selezionati; se in futuro cambia il numero di punti vendita attivi, la quota si ricalcola automaticamente). Questa sezione è disponibile solo se l'azienda ha almeno due punti vendita attivi. Dopo il salvataggio la colonna «Divisione» dell'elenco scrive il punto vendita scelto («Valdichiana») o, se la divisione è su più punti vendita, la modalità e quanti sono («Split % · 8 punti vendita»); nel riquadro «Condizioni» la riga «Centro costo» mostra il punto vendita della divisione o l'elenco con le percentuali. Il terzo blocco mostra l'elenco delle fatture elettroniche di quel fornitore, con la possibilità di aprirle in formato leggibile o di aprire l'eventuale PDF allegato.",
        "steps": [
          "Clicca sull'icona dei cursori nella riga del fornitore per aprire il pannello Gestione",
          "Nel blocco \"Categoria merceologica\" scegli la categoria dal menu: si salva subito",
          "Nel blocco \"Divisione\" scegli una delle quattro modalità e compila i dati richiesti (percentuali, importi o selezione dei punti vendita), poi clicca \"Salva divisione\"",
          "Nel blocco \"Fatture del fornitore\" clicca \"Apri\" per vedere una fattura formattata, oppure \"PDF\" per aprire l'eventuale documento PDF allegato"
        ]
      },
      {
        "heading": "Scheda contabile del fornitore",
        "body": "Dall'icona a forma di libro nella riga di un fornitore si apre la sua scheda contabile completa, con partitario, fatture e pagamenti (vedi la guida dedicata a questa pagina).",
        "steps": [
          "Clicca sull'icona del libro nella riga del fornitore per aprire la sua scheda contabile"
        ]
      },
      {
        "heading": "Scheda Analytics: grafici di spesa",
        "body": "Questa scheda mostra tre grafici calcolati sui dati dell'anno selezionato: i fornitori con la spesa più alta, la ripartizione della spesa per categoria merceologica (se nessun fornitore ha ancora una categoria, compare un invito ad assegnarle) e una tabella di analisi \"aging\" con, per ciascun fornitore, il totale fatturato, quanto è già stato pagato, quanto è in scadenza e quanto è scaduto.",
        "steps": [
          "Passa alla scheda \"Analytics\" per consultare i grafici",
          "Se il grafico \"Spesa per categoria\" è vuoto o generico, assegna le categorie ai fornitori dal pannello Gestione o dalla pagina di categorizzazione automatica"
        ]
      },
      {
        "heading": "Disattivare un fornitore",
        "body": "Il fornitore non viene mai cancellato definitivamente dal sistema: l'icona del cestino nella riga lo disattiva (chiede prima una conferma). Un fornitore disattivato resta consultabile ma non compare più tra quelli \"attivi\" nei filtri di default.",
        "steps": [
          "Clicca sull'icona del cestino nella riga del fornitore",
          "Conferma quando il sistema chiede se vuoi disattivarlo"
        ]
      }
    ],
    "faq": [
      {
        "q": "Un fornitore ha una categoria che non ho scelto io: da dove viene?",
        "a": "L'ha messa il sistema, solo dove la categoria era vuota. Prima legge le righe delle fatture degli ultimi 18 mesi: se almeno metà delle fatture porta alla stessa categoria (per esempio coperti e piatti a \"Viaggi e trasferte\", carta e rotoli per la cassa a \"Spese cancelleria\", fibra e voip a \"Linee telefoniche\"), scrive quella e nella scheda compare \"Categoria letta dal sistema nelle righe delle fatture\". Se le fatture non bastano, segue il riparto automatico: se il riparto divide il fornitore come merce gli dà \"Acquisto merce\", se lo tratta come costo di struttura gli dà \"Altri costi di struttura\". Nella scheda del fornitore lo dice la nota \"Categoria assegnata dal sistema in base al riparto\". Serve perché i suoi costi vadano nella colonna giusta del riquadro \"Costi per outlet\" di Confronto Outlet invece che in \"Senza categoria\". Se conosci la categoria vera, sceglila: sostituisce quella del sistema, che non la tocca più."
      },
      {
        "q": "Qual è la differenza tra le quattro modalità di divisione tra punti vendita?",
        "a": "Diretto assegna tutto il costo a un solo punto vendita. Split % ripartisce il costo secondo percentuali che tu inserisci (devono sommare a 100%). Split Valore assegna un importo fisso in euro a ciascun punto vendita. Quote Uguali divide il costo in parti uguali tra i punti vendita selezionati, e si ricalcola da sola se in futuro cambia il numero di punti vendita attivi."
      },
      {
        "q": "Chi decide la divisione dei fornitori che non ho impostato a mano?",
        "a": "Ogni notte il sistema la imposta da solo per i fornitori senza una divisione messa a mano: prima il punto vendita letto dalle bollette (codici POD e PDR), dalle righe della fattura o dal nome del fornitore; per la merce il preventivo acquisti. Per gli altri costi dipende dall'azienda: di norma vanno sui punti vendita in proporzione ai ricavi o alla sede; se l'azienda ha scelto le «parti uguali fra i negozi», vanno divisi in parti uguali fra i punti vendita attivi. Affitti, luce e gas e allestimenti restano fuori da questa divisione: si legano al singolo punto vendita. Con le «parti uguali» le linee telefoniche si dividono fattura per fattura secondo l'indirizzo della linea (comune o via del punto vendita scritti nella fattura); le fatture senza indirizzo, come quelle dei cellulari, vanno in parti uguali. Queste divisioni hanno la descrizione «Automatica»: una divisione salvata a mano non viene mai cambiata."
      },
      {
        "q": "Perché non vedo il blocco \"Divisione tra punti vendita\" nel pannello Gestione?",
        "a": "Quella sezione compare solo se l'azienda ha almeno due punti vendita attivi. Con un solo punto vendita attivo, tutti i costi vanno automaticamente a quell'unica sede e la divisione non serve."
      },
      {
        "q": "Se cambio la categoria di un fornitore dal pannello Gestione, devo salvare separatamente?",
        "a": "No, il salvataggio della categoria è immediato: appena la selezioni dal menu, viene registrata subito senza bisogno di un pulsante \"Salva\" aggiuntivo."
      },
      {
        "q": "Cosa vuol dire il pallino accanto al numero di pagamenti riconciliati (es. 3/5)?",
        "a": "Indica quanti dei pagamenti già effettuati a quel fornitore sono stati abbinati (riconciliati) a un movimento bancario reale. Il segno di spunta verde vuol dire che tutti sono riconciliati, il triangolo di avviso arancione che alcuni pagamenti non hanno ancora un movimento bancario associato."
      },
      {
        "q": "Come faccio a vedere il PDF allegato a una fattura di un fornitore?",
        "a": "Apri il pannello Gestione del fornitore (icona dei cursori), scorri fino a \"Fatture del fornitore\" e clicca il pulsante \"PDF\" sulla riga della fattura che ti interessa. Se il fornitore non ha allegato nessun PDF, il sistema te lo segnala con un messaggio: non è un errore, puoi comunque vedere la fattura con \"Apri\".\n\nDal 21 settembre 2026 il PDF si apre anche sulle fatture arrivate dal Cassetto Fiscale, cioè quelle di fine luglio in poi. Quelle fatture sono salvate in un formato diverso (dati strutturati invece del documento XML) e il pulsante \"PDF\" non riusciva a leggerne gli allegati: rispondeva \"Nessun PDF allegato\" anche quando il fornitore lo aveva messo. Erano 106 fatture su 350. Ora il documento si apre come per tutte le altre, senza dover riscaricare niente."
      },
      {
        "q": "Come verifico quale modalità e piano di pagamento è caricato su ogni fornitore?",
        "a": "Due modi. Per un singolo fornitore: clicca sulla sua riga per espanderla e leggi il blocco pagamenti (modalità, base scadenze Data fattura/Fine mese, giorni della prima scadenza, numero di rate e banca). Per rivedere tutti insieme: clicca \"Esporta\" in alto e scarica il file Excel/CSV, che riporta per ogni fornitore modalità, base scadenze, 1ª scadenza, numero di rate e banca di pagamento — così puoi controllare l'intera anagrafica in un colpo solo."
      },
      {
        "q": "Come imposto un fornitore \"fine mese data fattura\" (es. RiBa a fine mese)?",
        "a": "Scegli la modalità \"Fine mese della fattura\". In alternativa apri \"Accordo fuori standard\", metti \"Si conta da\" su \"Fine mese\" e i giorni alla prima scadenza a 0: la scadenza cade l'ultimo giorno del mese della fattura (fattura del 3 agosto → scadenza 31 agosto). Se invece metti 30 gg, la scadenza slitta a fine mese del mese successivo (è il classico \"30 gg data fattura fine mese\"); con 60 o 90 gg si aggiunge un mese in più ogni 30 gg. Il piano serve alle fatture emesse dal 31/07/2026 solo quando la fattura non porta già i propri termini di pagamento: se la fattura elettronica indica una data di scadenza e una modalità (bonifico, Ri.Ba., carta, SDD…), valgono quelle scritte dal fornitore, perché di solito sono ciò che lui si aspetta. L'eccezione è il fornitore con la spunta \"Usa questa modalità anche se la fattura indica scadenze diverse\": per lui vale sempre la modalità della scheda. Il metodo in anagrafica serve allora solo a precisare la variante (per esempio Ri.Ba. a 60 o 90 giorni quando la fattura dice genericamente Ri.Ba.). Le fatture arrivate prima di questa regola e generate dal piano restano come sono."
      },
      {
        "q": "Il fornitore scrive in fattura una scadenza ma poi incassa in un altro modo: come faccio a non dividere le rate a mano ogni volta?",
        "a": "Apri il fornitore con la matita, scheda \"Pagamenti\". Scegli il metodo con cui incassa davvero (per esempio RID o SDD), la banca di addebito e la modalità delle scadenze: per \"un terzo a vista, un terzo a 30 e un terzo a 60 giorni\" apri \"Accordo fuori standard\" e metti \"Data della fattura\", 0 giorni, 3 rate, poi controlla l'anteprima. Sotto l'anteprima accendi la spunta \"Usa questa modalità anche se la fattura indica scadenze diverse\" e salva. Da quel momento le nuove fatture del fornitore si dividono da sole secondo la modalità della scheda, anche se nella fattura c'è scritta un'altra scadenza; nella nota di ogni rata resta scritto il metodo di pagamento indicato in fattura (per esempio \"in fattura: MP05 Bonifico\"). Le fatture già arrivate non cambiano: quelle vanno sistemate una volta sola. Le date sono calcolate dalla data della fattura, quindi l'addebito vero può cadere qualche giorno dopo. Se un giorno il fornitore comincia a scrivere in fattura le scadenze giuste, spegni la spunta e tornano a valere quelle."
      }
    ]
  },
  {
    "path": "/fornitori/scheda-contabile",
    "icon": "Building2",
    "title": "Scheda Contabile Fornitore",
    "description": "Questa pagina mostra la situazione contabile completa di un singolo fornitore: anagrafica, fatture ricevute anno per anno e il partitario (il registro con tutti i movimenti di dare e avere) che tiene traccia di quanto l'azienda deve o ha già pagato a quel fornitore. Si apre cliccando sull'icona del libro nella pagina Fornitori.",
    "sections": [
      {
        "heading": "L'intestazione del fornitore",
        "body": "In alto trovi i dati principali del fornitore (P.IVA, codice fiscale, indirizzo, IBAN, email, PEC, telefono) e alcuni pulsanti: \"Torna ai fornitori\" per uscire dalla scheda, tre pulsanti di stampa (scheda completa, solo fatture, solo partitario) e, se ci sono fatture scadute, un pulsante rosso \"Paga scadute\" che ti porta direttamente allo scadenzario con quel fornitore già impostato come filtro.",
        "steps": [
          "Usa \"Torna ai fornitori\" per tornare all'elenco",
          "Usa uno dei tre pulsanti di stampa per stampare la versione che ti serve",
          "Se compare \"Paga scadute\", cliccalo per andare allo scadenzario con le scadenze di questo fornitore già filtrate"
        ]
      },
      {
        "heading": "I riquadri riepilogativi",
        "body": "Subito sotto l'intestazione trovi i numeri chiave: totale fatturato, totale già pagato, eventuale totale delle note di credito (compare solo se presenti), saldo contabile (in rosso se l'azienda è in debito verso il fornitore) e numero di fatture scadute sul totale."
      },
      {
        "heading": "Ripresa saldo (saldo di apertura dell'anno)",
        "body": "Questo riquadro mostra il saldo di apertura dell'anno selezionato, cioè il debito o credito residuo al 31 dicembre dell'anno precedente, riportato manualmente in fase di avvio del sistema o inserito da un operatore. Il segno negativo indica un debito dell'azienda verso il fornitore, positivo un credito a favore dell'azienda. Puoi modificarlo con il pulsante \"Modifica\", inserendo importo e data di riferimento.",
        "steps": [
          "Controlla il saldo di apertura mostrato per l'anno selezionato",
          "Clicca \"Modifica\" se devi correggere l'importo o la data",
          "Inserisci l'importo (usa il segno meno per un debito) e la data, poi clicca \"Salva\""
        ]
      },
      {
        "heading": "Tabella Fatture per anno",
        "body": "Selezionando un anno dalle schede in alto (o \"Tutti\" per vederli tutti insieme) la tabella mostra le fatture di quel periodo: numero, data, scadenza, imponibile, IVA, totale, stato e data di pagamento (se pagata, indica quanti giorni mancano o sono passati dalla scadenza). Le note di credito sono evidenziate in verde con l'etichetta \"Nota Credito\". Se una fattura è divisa in più rate, una freccetta permette di espanderla e vedere il dettaglio di ogni rata con il proprio stato. Da ogni riga puoi aprire il documento originale o, se non ancora pagata, andare direttamente allo scadenzario per pagarla.",
        "steps": [
          "Clicca su un anno nelle schede in alto per filtrare le fatture di quel periodo, oppure su \"Tutti\" per vederle tutte",
          "Clicca sulla freccetta a sinistra di una fattura con più rate per espanderla",
          "Clicca sull'icona dell'occhio per aprire il documento originale della fattura",
          "Clicca sull'icona della carta di credito per andare a pagare una fattura non ancora saldata"
        ]
      },
      {
        "heading": "Partitario — Conto Fornitore",
        "body": "Il partitario è il registro contabile del fornitore: in colonna AVERE trovi le fatture ricevute (che aumentano il debito verso il fornitore), in colonna DARE i pagamenti effettuati e le note di credito (che lo riducono). Se una fattura è divisa in più rate e ne hai pagata solo una parte, il DARE registra SOLO l'importo effettivamente pagato (non l'intero totale della fattura) e la riga è etichettata \"Acconto\": così il saldo mostra correttamente il residuo ancora da pagare. Vale anche per gli acconti versati su una fattura unica: appena i soldi escono dal conto la riga entra in partitario, senza aspettare il saldo finale. La riga di pagamento riporta la banca e la data: se alla fattura è agganciato un movimento bancario, sono quelle del movimento (\"Pagamento — Banca — movimento bancario del GG/MM/AAAA\"), e il movimento vince su tutto il resto: una fattura chiusa a mano prima che arrivasse il bonifico non mostra più la dicitura \"Chiusura manuale\" ma il pagamento reale, con l'importo uscito dalla banca. Solo senza movimento agganciato vedi la chiusura manuale o la banca prevista sulla scadenza. Ogni riga mostra anche il saldo progressivo: se scende sotto zero (evidenziato in rosso) significa che l'azienda è ancora in debito. Puoi scegliere se ordinare i movimenti per data di emissione fattura o per data effettiva di pagamento, con il menu \"Ordina per\" in alto a destra della tabella. In fondo trovi i totali dei movimenti selezionati e il saldo corrente della scheda.",
        "steps": [
          "Scegli \"Data fattura\" o \"Data pagamento\" dal menu \"Ordina per\" in alto alla tabella",
          "Leggi la colonna Saldo: un valore in rosso indica un debito residuo verso il fornitore",
          "Controlla la riga dei totali in fondo per il saldo complessivo del periodo selezionato"
        ]
      }
    ],
    "faq": [
      {
        "q": "Nel partitario la riga di una fattura riporta un importo più basso del totale del documento e la dicitura \"al netto di ritenuta d'acconto\": perché?",
        "a": "Perché per i professionisti il debito verso il fornitore è il totale documento meno la ritenuta d'acconto, che l'azienda versa allo Stato con l'F24 e non al fornitore. In AVERE trovi quindi il dovuto al fornitore, e nella descrizione il totale documento e la ritenuta trattenuta, così i numeri tornano con l'estratto conto del fornitore e con il bonifico in banca."
      },
      {
        "q": "Ho versato un acconto su una fattura: lo vedo nel partitario?",
        "a": "Sì. Un acconto pagato compare in DARE con la dicitura \"Acconto\" e la data del pagamento, e abbassa subito il saldo del fornitore. Non serve aspettare il saldo finale della fattura: quei soldi sono già usciti dal conto, e il debito verso il fornitore è quello che resta da pagare."
      },
      {
        "q": "Cosa significa \"AVERE\" e cosa significa \"DARE\" nel partitario?",
        "a": "AVERE raccoglie le fatture ricevute dal fornitore, che aumentano quanto l'azienda gli deve. DARE raccoglie i pagamenti effettuati e le note di credito, che riducono quel debito. Il saldo è la differenza tra le due colonne."
      },
      {
        "q": "Perché il saldo è mostrato in rosso?",
        "a": "Il saldo compare in rosso quando è negativo, cioè quando l'azienda ha ancora un debito aperto verso quel fornitore. Un saldo a zero (o positivo) significa che le partite sono chiuse o che il fornitore è addirittura in credito verso l'azienda."
      },
      {
        "q": "Come faccio a pagare una fattura scaduta direttamente da qui?",
        "a": "Se il fornitore ha fatture scadute, in alto compare il pulsante rosso \"Paga scadute\": cliccandolo vieni portata allo Scadenzario con quel fornitore già impostato come filtro. In alternativa puoi cliccare l'icona della carta di credito sulla singola fattura nella tabella."
      },
      {
        "q": "A cosa serve la \"Ripresa saldo\"?",
        "a": "Serve a registrare il saldo di apertura dell'anno, cioè il debito o credito che esisteva già al 31 dicembre dell'anno precedente prima che nel sistema fossero registrati i movimenti dell'anno corrente. Il partitario dell'anno parte sempre da questo valore."
      },
      {
        "q": "Posso stampare solo il partitario senza l'elenco fatture?",
        "a": "Sì, in alto trovi tre pulsanti di stampa distinti: uno per la scheda completa, uno per la sola tabella fatture e uno per il solo partitario."
      }
    ]
  },
  {
    "path": "/fatturazione",
    "tutorials": ["fatture-moda-xml"],
    "icon": "FileCode",
    "title": "Fatturazione Elettronica",
    "description": "In questa pagina trovi tutte le fatture elettroniche dell'azienda: quelle ricevute dai fornitori, quelle emesse verso i clienti e gli incassi giornalieri dei punti vendita. La pagina è divisa in tre schede (Fatture Passive, Fatture Attive, Corrispettivi).",
    "sections": [
      {
        "heading": "Come è organizzata la pagina",
        "body": "In alto trovi il titolo \"Fatturazione Elettronica\" e il pulsante \"Sincronizza SDI\": serve per andare a scaricare subito le nuove fatture passive dal Sistema di Interscambio (SDI) tramite A-Cube, il fornitore che gestisce l'invio e la ricezione delle fatture elettroniche per conto dell'azienda. In automatico il download avviene già ogni 6 ore; il pulsante serve solo se vuoi forzare un aggiornamento immediato. Sotto il titolo trovi tre schede: Fatture Passive, Fatture Attive e Corrispettivi. Il numero tra parentesi accanto al nome di ogni scheda indica quante righe contiene.",
        "steps": [
          "Clicca su \"Sincronizza SDI\" se vuoi controllare subito se sono arrivate nuove fatture dai fornitori",
          "Usa le tre schede in alto per passare da una vista all'altra"
        ]
      },
      {
        "heading": "Scheda Fatture Passive (le fatture che ricevi dai fornitori)",
        "body": "Qui trovi l'elenco delle fatture elettroniche ricevute dai fornitori, con data, numero, fornitore, tipo documento, imponibile, IVA e totale. Nella colonna Tipo l'etichetta è in forma breve (per esempio \"Reverse charge\", \"Autofatt. estero\", \"Nota credito\"): passando il mouse sopra compare il codice ufficiale e la descrizione per esteso (per esempio \"TD17 · Integrazione/autofattura acquisti estero servizi\"). Le colonne più lunghe (numero, fornitore, tipo) vengono accorciate con i puntini e il testo completo si legge nel suggerimento al passaggio del mouse: così la tabella resta leggibile senza doverla scorrere in orizzontale. In alto vedi quattro riquadri riepilogativi: numero di fatture passive, numero di note di credito, totale lordo e totale IVA dell'anno selezionato. Sotto ai riquadri, se ci sono anomalie nella configurazione dei pagamenti di qualche fornitore, compare un avviso apposito. Puoi cercare per fornitore, numero fattura o codice SDI, e filtrare per anno. Se l'anno scelto non ha fatture ma un altro anno sì, l'elenco vuoto dice «Le fatture passive del … non sono ancora caricate. L'ultimo anno con fatture è il …» con il pulsante «Vai al …»; l'invito a caricare gli XML compare solo quando non c'è nessuna fattura in nessun anno. Cliccando su una riga (o sull'icona dell'occhio) si apre la fattura formattata, leggibile come un documento normale.",
        "steps": [
          "Usa la casella di ricerca per trovare una fattura per fornitore, numero o codice SDI",
          "Scegli l'anno dal menu a tendina per filtrare l'elenco",
          "Clicca su una riga della tabella per aprire la fattura in formato leggibile",
          "Trascina uno o più file XML nella zona «Carica fatture XML» sopra l'elenco (o toccala per sceglierli): ogni file si salva da solo, uno alla volta. Una fattura nuova entra come dall'Hub importazioni: fornitore riconosciuto dalla partita IVA, scadenze create e collegate. Se la fattura c'è già (stessa partita IVA del fornitore, numero e data) il gestionale te lo dice e non la duplica; se c'è già ma senza XML (per esempio arrivata dal cassetto fiscale), aggiunge solo l'XML; il file XML finisce in Archivio documenti solo quando porta qualcosa di nuovo (una fattura nuova o l'XML che mancava), nel mese della fattura e non in quello del caricamento",
          "Una fattura intestata a un'altra azienda (la partita IVA del destinatario non è quella di questa azienda) non viene caricata e accanto al file lo trovi scritto",
          "Accanto a ogni file compare cosa è successo (fattura importata, XML aggiunto, già presente, oppure cosa non è andato). Quando l'ultimo ha finito, un riquadro dice in verde «Finito, tutti i dati sono aggiornati», oppure in giallo quali file restano da guardare e perché"
        ]
      },
      {
        "heading": "Elenco fatture d'acquisto per lo studio",
        "body": "Nella scheda Fatture Passive, sotto gli avvisi, il riquadro «Elenco fatture d'acquisto per lo studio» prepara il file Excel del mese con il negozio di ogni fattura, lo stesso che l'amministrazione manda allo studio (colonne di Fattura SMART, con il negozio nella colonna «Note piede»). Entrano le fatture datate nel mese scelto e quelle con una data più vecchia arrivate dopo il giorno del file del mese prima; restano fuori quelle arrivate dopo la data «Arrivate fino al», che andranno nel file del mese dopo. Note di credito e integrazioni (reverse charge, servizi dall'estero, acquisti intracomunitari) non sono nell'elenco ma nel foglio «Escluse», con il motivo. Il negozio viene, in quest'ordine, dalla scelta fatta a mano sulla fattura, da quello che la fattura stessa dice (contatore, indirizzo, negozio nominato), dal centro di costo del fornitore e infine dalla regola di ripartizione del fornitore: quando la regola divide su tutti i negozi si legge «TUTTI I PUNTI VENDITA» e la colonna «Riparto» dice le percentuali. La colonna «Come è deciso» dice da dove viene il negozio; le righe in giallo non hanno ancora un negozio. Il riquadro legge e basta: non cambia nessun dato e non tocca la Prima Nota.",
        "steps": [
          "Scegli il mese (di solito quello appena chiuso)",
          "Controlla «File del mese prima fatto il»: di partenza è il 5 del mese, cambiala se il file precedente è stato fatto un altro giorno",
          "Controlla «Arrivate fino al» (di partenza oggi) e premi «Scarica Excel»",
          "Il file ha tre fogli: «Elenco documenti», «Per negozio» con il totale di ogni negozio, «Escluse»"
        ]
      },
      {
        "heading": "L'avviso rosso \"anomalie sui fornitori da sistemare\"",
        "body": "Sotto ai riquadri riepilogativi può comparire un riquadro rosso con l'elenco dei fornitori da sistemare; lo stesso numero appare come pallino rosso sulla voce Fatturazione nel menu di sinistra. Le segnalazioni riguardano solo le fatture dal 31/07/2026 in poi e sono di due famiglie. \"Fornitore non riconosciuto\" significa che il fornitore è stato creato in automatico quando è arrivata la sua prima fattura da SDI, da quella fattura non si è potuto ricavare il piano delle scadenze (il documento non porta la sezione dei pagamenti) e quel fornitore ha davvero delle fatture da pagare a mano. Quando la fattura i termini li porta (scadenze, codice della modalità, condizioni), il fornitore nasce già configurato e la segnalazione non compare proprio. Non compare nemmeno per chi si paga con carta o in contanti, e per chi ha solo spese ad addebito automatico: lì un piano rate non esiste, la spesa è già fatta e il conto viene addebitato per conto suo, quindi chiedere una dilazione non avrebbe senso. Nei casi che restano il fornitore va aperto in Fornitori, controllato e completato: la segnalazione compare una volta sola per fornitore e sparisce da sé appena imposti il piano di pagamento.\n\nLa segnalazione \"Banca di pagamento mancante\" non esiste più: il conto da cui esce l’addebito non entra in nessun calcolo di cassa, era una riga rossa per un dato che nessuna fattura contiene. Il campo resta nella scheda del fornitore e lo compili quando ti serve davvero. \"Importo non quadra\" significa che, per almeno una fattura di quel fornitore, la somma delle rate in Scadenzario non corrisponde al totale della fattura: vanno controllate e corrette le scadenze a mano. Le note di credito non fanno più scattare questa segnalazione: il loro importo in Scadenzario è negativo per costruzione (riducono il debito) e il controllo ora ne tiene conto. Lo stesso vale per le parcelle con ritenuta d'acconto: le rate sommano all'importo da bonificare, non al totale del documento, e il controllo confronta proprio quello. Il pulsante \"Risolto\" chiude la segnalazione per tutte le operatrici, non solo per te.",
        "steps": [
          "Leggi il tipo di segnalazione nell'etichetta rossa a sinistra del nome fornitore",
          "Clicca \"Vai al fornitore\" per aprire la scheda e sistemare metodo, banca o piano rate",
          "Per un importo che non quadra, controlla le rate del fornitore in Scadenzario e correggile",
          "Clicca \"Risolto\" quando hai sistemato: la segnalazione sparisce per tutti gli utenti"
        ]
      },
      {
        "heading": "Notule e proforma inserite a mano (e l'avviso \"Notule da verificare\")",
        "body": "Alcune parcelle — tipicamente del commercialista o di consulenti — arrivano prima come notula/proforma, senza numero di fattura elettronica. Per poterle pianificare e pagare le inserisci a mano nello Scadenzario (nominativo, importo, scadenza), lasciando vuoto o provvisorio il numero documento. Quando lo stesso documento viene poi emesso come fattura elettronica e arriva da A-Cube, porta un numero SDI diverso. Il sistema riconosce da solo che si tratta della stessa spesa e la fattura vera \"assorbe\" la notula: resta una sola riga, che mantiene l'eventuale stato \"pagato\" e la riconciliazione bancaria, ma prende numero e data veri della fattura SDI. Se invece il riconoscimento non è certo (per esempio fornitori che emettono più documenti dello stesso identico importo), la coppia non viene unita in automatico ma compare nell'avviso giallo \"Notule da verificare\", sotto ai riquadri della scheda Fatture Passive: lì controlli la corrispondenza e confermi con il pulsante \"Unisci\".\n\nLo stesso importo da solo non basta. Senza un numero uguale, una proforma si collega a una fattura elettronica solo se è datata lo stesso giorno della fattura o prima (la fattura definitiva si emette quando la proforma viene pagata): una proforma successiva è un altro documento, anche se l'importo è identico, come succede con lo studio che fattura ogni trimestre la stessa cifra. Una coppia è \"ambigua\" quando la stessa proforma combacia con più fatture oppure la stessa fattura combacia con più proforma: in quei casi l'unione automatica non scatta mai.",
        "steps": [
          "Inserisci la notula/proforma a mano dallo Scadenzario, con importo e scadenza (il numero documento è opzionale)",
          "Quando arriva la fattura elettronica, nella maggior parte dei casi l'aggancio è automatico e non devi fare nulla",
          "Se compare l'avviso giallo \"Notule da verificare\", leggi la coppia notula ↔ fattura SDI proposta",
          "Se è corretta, clicca \"Unisci\": la fattura vera assorbe la notula tenendo lo stato pagato",
          "Le coppie marcate \"ambiguo\" vanno controllate con più attenzione prima di unirle: se la fattura è stata pagata, la causale del bonifico (per esempio \"SALDO PROFORMA 280\") dice quale proforma salda"
        ]
      },
      {
        "heading": "Scheda Fatture Attive (le fatture che emetti tu)",
        "body": "Qui trovi le fatture emesse dall'azienda verso i clienti, con data, numero, cliente, tipo documento, totale e stato SDI. Lo stato SDI ti dice a che punto è la fattura: Bozza (non ancora inviata), Inviata, Ricevuta, Consegnata, Accettata, Scartata, Depositata o Errore. Cliccando su una riga si apre un pannello con tutti i dettagli del cliente, gli importi, la scadenza e la cronologia delle notifiche ricevute da SDI (ricevuta di consegna, notifica di scarto, mancata consegna, ecc.).",
        "steps": [
          "Cerca una fattura per cliente o numero, oppure filtra per periodo",
          "Per una fattura in bozza senza documento, clicca sull'icona del foglio per generarne l'XML",
          "Quando l'XML è pronto, clicca sull'icona dell'aeroplanino di carta per inviarla a SDI",
          "Clicca su una riga per vedere il dettaglio completo e la cronologia delle notifiche SDI",
          "Usa \"Converti Excel → XML\" per trasformare l'export del gestionale in file XML pronti per l'invio (vedi la guida dedicata a quella pagina)"
        ]
      },
      {
        "heading": "Scheda Corrispettivi (incassi giornalieri dei punti vendita)",
        "body": "Questa scheda mostra gli incassi giornalieri registrati dalle casse (POS) dei punti vendita, riepilogati mese per mese e per punto vendita: incasso lordo, numero di transazioni e scontrino medio. In alto trovi due pulsanti per cambiare vista: \"POS\" mostra il riepilogo mensile calcolato dai dati di cassa; \"Cassetto Fiscale\" mostra invece i corrispettivi telematici così come risultano inviati all'Agenzia delle Entrate, con il relativo stato di invio (Inviato, In attesa, Errore). Puoi filtrare per punto vendita.",
        "steps": [
          "Scegli tra vista \"POS\" e vista \"Cassetto Fiscale\" con i due pulsanti in alto",
          "Filtra per punto vendita se vuoi vedere solo un negozio",
          "Nella vista Cassetto Fiscale controlla la colonna \"Stato AdE\" per capire se un corrispettivo è stato inviato correttamente"
        ]
      }
    ],
    "faq": [
      {
        "q": "Da dove arrivano le fatture passive che vedo in questa pagina?",
        "a": "Arrivano automaticamente dal Sistema di Interscambio (SDI) tramite A-Cube, il fornitore che gestisce l'invio e la ricezione delle fatture elettroniche. Il sistema le scarica in automatico ogni 6 ore, oppure puoi forzare il download subito con il pulsante \"Sincronizza SDI\". In alternativa puoi trascinare uno o più file XML nella zona «Carica fatture XML» della scheda Fatture Passive."
      },
      {
        "q": "Cosa significa lo stato \"Bozza\" su una fattura attiva?",
        "a": "Significa che la fattura è stata creata nel gestionale ma non è ancora stata inviata al Sistema di Interscambio. Prima serve generare l'XML, poi si può inviare."
      },
      {
        "q": "Perché il pulsante \"Nuova via A-Cube\" nella scheda Fatture Attive è disattivato?",
        "a": "L'emissione diretta di una nuova fattura tramite A-Cube è temporaneamente disattivata. Per creare i documenti da inviare, al momento va usato il pulsante \"Converti Excel → XML\", che genera i file XML a partire dall'export del gestionale."
      },
      {
        "q": "Ho una fattura senza il file XML: come lo aggiungo?",
        "a": "Trascina l'XML nella zona «Carica fatture XML»: è la stessa zona delle fatture nuove. Il gestionale cerca la fattura con la stessa P.IVA del fornitore, lo stesso numero e la stessa data; se la data non coincide vale l'unica fattura di quel fornitore con quel numero ancora senza XML. Se c'è e non ha l'XML, glielo aggiunge. Una volta c'era il pulsante «Associa XML»: ora fa tutto la zona unica."
      },
      {
        "q": "Perché nella vista Cassetto Fiscale non vedo nessun dato?",
        "a": "Il canale di sincronizzazione automatica dei corrispettivi telematici con il cassetto fiscale dell'Agenzia delle Entrate non è ancora attivo per questo tenant: è normale se la lista risulta vuota."
      },
      {
        "q": "Se le fatture non si caricano per un problema di connessione, come lo capisco?",
        "a": "Se il caricamento fallisce compare un banner rosso con il messaggio d'errore e un pulsante 'Riprova' (sia sulle fatture passive/attive sia sui corrispettivi). In questo modo un errore di rete non viene scambiato per 'nessuna fattura presente': prima l'elenco mostrava 'Nessuna fattura trovata' anche quando in realtà c'era stato un errore."
      },
      {
        "q": "Perché mi segnala \"importo non quadra\" su un fornitore che sembra a posto?",
        "a": "Vuol dire che per almeno una sua fattura emessa dal 31/07/2026 la somma delle rate presenti in Scadenzario non corrisponde al totale della fattura: di solito perché le scadenze sono state modificate a mano o la fattura non porta un piano rate leggibile. Apri il fornitore, controlla le rate in Scadenzario e correggile; la segnalazione si chiude da sola quando gli importi tornano a quadrare. Le note di credito, che in Scadenzario hanno importo negativo, non generano più questa segnalazione, e nemmeno le parcelle con ritenuta d'acconto, le cui rate sommano all'importo da bonificare invece che al totale della fattura."
      },
      {
        "q": "Ho inserito a mano la notula del commercialista: quando arriva la fattura vera avrò un doppione?",
        "a": "No, nella maggior parte dei casi no. Quando la fattura elettronica arriva da A-Cube, il sistema riconosce che si tratta della stessa spesa già inserita come notula (per partita IVA del fornitore e per numero documento oppure per importo e data vicina) e la fattura vera assorbe la notula: resta una sola riga, che mantiene l'eventuale stato 'pagato' e la riconciliazione, ma prende numero e data veri della fattura SDI. Solo quando il riconoscimento non è certo la coppia non viene unita da sola e compare l'avviso 'Notule da verificare', dove puoi confermare l'aggancio con 'Unisci'."
      }
    ]
  },
  {
    "path": "/fatturazione/nuova-acube",
    "icon": "FileCode",
    "title": "Nuova Fattura Attiva — A-Cube SDI",
    "description": "Questa pagina è un modulo per creare ed emettere una nuova fattura attiva (cioè una fattura che l'azienda emette verso un cliente) tramite A-Cube, il servizio che si occupa dell'invio al Sistema di Interscambio (SDI). Si raggiunge dal link \"Torna a Fatturazione\" oppure dall'indirizzo /fatturazione/nuova-acube.",
    "sections": [
      {
        "heading": "Scegliere l'ambiente: Sandbox o Production",
        "body": "In cima al modulo trovi due pulsanti per scegliere l'ambiente di invio. \"Sandbox\" è un ambiente di prova: la fattura NON viene realmente inviata a SDI, quindi puoi usarla per fare dei test senza conseguenze. \"Production\" è l'ambiente reale: se scegli questa opzione la fattura viene davvero inviata al Sistema di Interscambio e diventa un documento fiscale a tutti gli effetti. Quando selezioni Production, compare un avviso: una fattura inviata in produzione non si può annullare, si può solo correggere emettendo una nota di credito.",
        "steps": [
          "Lascia \"Sandbox\" selezionato se vuoi solo fare una prova",
          "Seleziona \"Production\" solo quando sei sicura di voler emettere davvero la fattura",
          "Leggi con attenzione l'avviso arancione che compare in modalità Production prima di procedere"
        ]
      },
      {
        "heading": "Dati del cliente (Cessionario)",
        "body": "In questa sezione inserisci i dati del cliente a cui è indirizzata la fattura: Partita IVA o Codice Fiscale (obbligatorio), Ragione sociale (obbligatoria), Città, Provincia e CAP.",
        "steps": [
          "Compila Partita IVA/Codice Fiscale e Ragione sociale: sono obbligatori, senza questi dati non puoi inviare la fattura",
          "Compila anche Città, Provincia e CAP quando disponibili"
        ]
      },
      {
        "heading": "Dati del documento",
        "body": "Qui imposti il numero della fattura (viene proposto automaticamente ma puoi modificarlo), la data e il tipo di documento. I tipi disponibili sono: TD01 — Fattura, TD04 — Nota di credito, TD24 — Fattura differita.",
        "steps": [
          "Controlla o modifica il numero fattura proposto",
          "Verifica la data del documento",
          "Scegli il tipo documento corretto dal menu a tendina"
        ]
      },
      {
        "heading": "Linee documento (le voci della fattura)",
        "body": "Ogni riga della fattura ha una descrizione, una quantità, un prezzo unitario e un'aliquota IVA (22%, 10%, 4%, 5% o 0%). Puoi aggiungere altre righe con \"Aggiungi linea\" oppure eliminarle con l'icona del cestino (non puoi eliminare l'ultima riga rimasta). In fondo alla sezione il sistema calcola automaticamente l'imponibile, l'IVA e il totale della fattura.",
        "steps": [
          "Compila descrizione, quantità, prezzo unitario e aliquota IVA per ogni riga",
          "Clicca \"Aggiungi linea\" se la fattura ha più voci",
          "Usa il cestino per rimuovere una riga inserita per errore",
          "Controlla il totale calcolato in fondo prima di inviare"
        ]
      },
      {
        "heading": "Invio della fattura",
        "body": "Quando tutti i dati obbligatori sono compilati, il pulsante di invio si attiva e mostra l'ambiente scelto (es. \"Invia via A-Cube (sandbox)\"). Dopo l'invio, se tutto va a buon fine, compare un riquadro verde con l'identificativo A-Cube della fattura, l'eventuale identificativo SDI e il totale. In caso di errore compare invece un riquadro rosso con il messaggio di errore. Dal riquadro di successo puoi creare subito un'altra fattura.",
        "steps": [
          "Verifica che il pulsante di invio sia attivo (non grigio): significa che i campi obbligatori sono compilati",
          "Clicca sul pulsante di invio e attendi la conferma",
          "Se compare il riquadro verde, la fattura è stata inviata correttamente",
          "Se compare il riquadro rosso, leggi il messaggio di errore e correggi i dati prima di ritentare",
          "Clicca \"Crea un'altra fattura\" per ripartire da un modulo vuoto"
        ]
      }
    ],
    "faq": [
      {
        "q": "Cosa succede se invio una fattura in modalità Sandbox?",
        "a": "Niente di reale: la fattura non viene inviata al Sistema di Interscambio, serve solo per fare una prova del modulo e verificare che i dati siano corretti."
      },
      {
        "q": "Posso annullare una fattura inviata in Production?",
        "a": "No. Una fattura inviata in ambiente Production è un documento fiscale reale e non si può annullare: l'unico modo per correggerla è emettere una nota di credito (tipo documento TD04)."
      },
      {
        "q": "Quali campi sono obbligatori per poter inviare la fattura?",
        "a": "Partita IVA/Codice Fiscale del cliente e Ragione sociale del cliente sono obbligatori. Anche numero e data documento vanno sempre compilati, così come almeno una riga con descrizione, quantità e prezzo."
      },
      {
        "q": "Questa pagina è raggiungibile dal pulsante nella schermata Fatturazione?",
        "a": "Al momento il pulsante \"Nuova via A-Cube\" nella scheda Fatture Attive di Fatturazione è disattivato. Questa pagina resta comunque raggiungibile direttamente dal suo indirizzo (/fatturazione/nuova-acube) se qualcuno te ne indica il link."
      }
    ]
  },
  {
    "path": "/fatturazione/converti-xml",
    "tutorials": ["fatture-moda-xml"],
    "icon": "FileCode",
    "title": "Converti Excel → XML Fattura Elettronica",
    "description": "Questo strumento trasforma l'export Excel del gestionale in file XML di fattura elettronica (formato FPR12), pronti per essere importati sul sito dell'Agenzia delle Entrate. Funziona interamente sul tuo computer, senza inviare nulla a SDI: genera solo i file da caricare tu stessa.",
    "sections": [
      {
        "heading": "Attenzione: è uno strumento provvisorio",
        "body": "Gli XML generati NON sono firmati digitalmente (niente file .p7m) e non sono validati contro lo schema ufficiale dell'Agenzia delle Entrate: hanno comunque la stessa forma già usata in passato per l'importazione manuale. Ogni fattura ha un'unica riga di dettaglio generica (\"Fornitura merce vs/ordine\"), non articolo per articolo. L'aliquota IVA al 22% è fissa e non modificabile da questa pagina."
      },
      {
        "heading": "I dati del cedente (la tua azienda)",
        "body": "I dati dell'azienda che emette le fatture — ragione sociale, P.IVA, sede legale e regime fiscale — vengono letti automaticamente dall'anagrafica aziendale e mostrati nel riquadro \"Dati cedente\" in alto. Sono quelli che finiscono in ogni XML generato. Se l'anagrafica è incompleta (ad esempio manca la sede legale), la pagina lo segnala con un avviso e gli XML non si generano finché i dati non vengono completati: gli XML non vengono mai creati con dati cedente mancanti o inventati.",
        "steps": [
          "Controlla il riquadro \"Dati cedente\" in alto: deve mostrare ragione sociale, P.IVA, sede e regime della tua azienda",
          "Se compare l'avviso di dati incompleti, l'anagrafica azienda va completata prima di poter generare gli XML"
        ]
      },
      {
        "heading": "Il numero di partenza (progressivo)",
        "body": "Ogni fattura elettronica ha bisogno di un numero progressivo di trasmissione, che deve sempre aumentare rispetto all'ultimo usato. La pagina propone in automatico il numero successivo all'ultimo progressivo salvato nell'Archivio generazioni dell'azienda: lo storico è quindi condiviso, anche se cambi computer o browser. Solo se l'archivio non è raggiungibile viene usato come ripiego l'ultimo numero ricordato dal browser. Se non c'è nessuno storico, viene proposto un numero di partenza di default che puoi comunque modificare.",
        "steps": [
          "Controlla il riquadro in alto: ti dice qual era l'ultimo numero (e da dove arriva: archivio dell'azienda o questo browser) e quale sarà il prossimo",
          "Modifica il \"Numero di partenza\" solo se sei sicura che il valore proposto non sia corretto"
        ]
      },
      {
        "heading": "Caricare i dati delle fatture",
        "body": "Puoi fornire i dati in due modi, scegliendo la modalità con i due pulsanti in alto: \"Carica file Excel\" per trascinare o selezionare il file .xls/.xlsx esportato dal gestionale (il file deve avere il titolo in riga 1, le intestazioni delle colonne in riga 2 e i dati dalla riga 3 in poi); oppure \"Incolla righe\" per incollare direttamente da Excel una o più righe di dati copiate negli appunti (meglio includere anche la riga di intestazione, così le colonne vengono riconosciute per nome anziché per posizione).",
        "steps": [
          "Scegli \"Carica file Excel\" oppure \"Incolla righe\" a seconda di come hai i dati a disposizione",
          "Per il file Excel: tocca il riquadro per selezionarlo dal dispositivo, oppure (da computer) trascinalo dentro",
          "Per l'incolla: copia le righe da Excel (con intestazione, se possibile) e incollale nella casella di testo"
        ]
      },
      {
        "heading": "Generare gli XML",
        "body": "Quando trascini o scegli il file Excel gli XML si generano da soli, senza altri pulsanti. Il gestionale si ferma e chiede di premere \"Genera XML\" solo in due casi: se il numero di partenza è già stato usato, o se nel file ci sono fatture (stesso numero e data) già convertite in passato, controllate nell'Archivio generazioni. Con le righe incollate si preme \"Genera XML\". Il sistema crea un file XML per ciascuna fattura trovata, con un numero progressivo assegnato in ordine di data. Sotto compaiono degli avvisi: quante fatture sono state generate e con quali numeri, e se ci sono anomalie da controllare, ad esempio fatture in cui Imponibile + Imposta non corrisponde esattamente al Totale, fatture senza provincia riconosciuta o senza data valida. Gli XML vengono comunque generati anche in presenza di questi avvisi, ma è bene ricontrollare i dati originali. Alla fine un riquadro dice in verde «Finito, tutti i dati sono aggiornati», oppure in giallo che ci sono avvisi da guardare.",
        "steps": [
          "Trascina il file Excel: gli XML si generano da soli (con le righe incollate, clicca \"Genera XML\")",
          "Leggi gli avvisi colorati che compaiono sotto il pulsante",
          "Nella tabella di riepilogo, controlla la colonna \"Quadra\": le righe con \"NO\" (evidenziate in rosso) hanno un'incongruenza tra imponibile, imposta e totale da verificare"
        ]
      },
      {
        "heading": "Scaricare i file generati",
        "body": "Dopo la generazione puoi scaricare tutti gli XML insieme in un unico file compresso (.zip) con il pulsante \"Scarica tutti (.zip)\". Puoi anche vedere un'anteprima del primo XML generato, per un controllo veloce del contenuto prima di caricarlo sul sito dell'Agenzia delle Entrate.",
        "steps": [
          "Clicca \"Scarica tutti (.zip)\" per ottenere tutti i file XML in un colpo solo",
          "Consulta l'anteprima del primo XML se vuoi controllarne il contenuto prima di procedere"
        ]
      },
      {
        "heading": "Archivio generazioni",
        "body": "Ogni volta che generi un gruppo di XML, il sistema lo salva automaticamente in un archivio (visibile in fondo alla pagina), organizzato per data di generazione con l'intervallo di numeri progressivi usati. Da qui puoi ritrovare le generazioni passate, cercarle per numero fattura o cliente, filtrarle per periodo, riscaricare lo zip di un gruppo intero oppure il singolo file XML di una fattura, e — se necessario — eliminare una generazione dall'archivio.",
        "steps": [
          "Usa la casella di ricerca o il filtro per periodo per trovare una generazione passata",
          "Clicca \"Scarica .zip\" su un gruppo per riscaricare tutti i suoi file",
          "Clicca l'icona di download accanto a una singola fattura per scaricare solo quel file XML",
          "Usa \"Elimina\" solo se sei sicura: l'eliminazione di una generazione dall'archivio non è reversibile"
        ]
      }
    ],
    "faq": [
      {
        "q": "C'è una guida con le schermate da seguire o da mandare a una collega?",
        "a": "Sì. Nel pannello «?», scheda Guida, sotto «Guide passo passo» trovi «Fatture di Moda in XML, da sola»: aprila per vedere i passi con le schermate (i numeri nei cerchi rossi indicano dove cliccare), oppure premi «Scarica PDF» per stamparla o mandarla. Le schermate usano dati di esempio, non quelli dell'azienda."
      },
      {
        "q": "Gli XML generati qui vengono inviati automaticamente all'Agenzia delle Entrate?",
        "a": "No. Questo strumento lavora solo sul tuo computer e genera i file XML: nessun invio automatico avviene da questa pagina. Devi scaricare i file e importarli tu stessa sul sito dell'Agenzia delle Entrate."
      },
      {
        "q": "Cosa significa quando una riga è evidenziata in rosso con \"NO\" nella colonna Quadra?",
        "a": "Significa che per quella fattura la somma di Imponibile e Imposta non corrisponde al Totale indicato (con una tolleranza di un centesimo). Il file XML viene comunque generato, ma è bene ricontrollare i dati di origine prima di usarlo."
      },
      {
        "q": "Perché il numero di partenza proposto cambia da una volta all'altra?",
        "a": "Il sistema propone il numero successivo all'ultimo progressivo salvato nell'Archivio generazioni dell'azienda (condiviso tra computer e browser diversi), per evitare di riutilizzare per errore un numero già assegnato. Solo se l'archivio non è raggiungibile viene usato l'ultimo numero ricordato dal browser."
      },
      {
        "q": "Posso modificare l'aliquota IVA o i dati dell'azienda che emette la fattura?",
        "a": "L'aliquota IVA (22%) è fissa e non modificabile. I dati del cedente invece non sono più fissi: vengono letti dall'anagrafica della tua azienda e mostrati nel riquadro \"Dati cedente\" in alto; per correggerli va aggiornata l'anagrafica aziendale, non questa pagina."
      },
      {
        "q": "Se elimino per sbaglio una generazione dall'archivio, posso recuperarla?",
        "a": "No, l'eliminazione di una generazione dall'archivio non è reversibile: prima di confermare, il sistema chiede sempre una conferma esplicita proprio per questo motivo."
      }
    ]
  },
  {
    "path": "/scadenze-fiscali",
    "icon": "CalendarClock",
    "title": "Scadenze Fiscali e Interne",
    "description": "Si apre dal menu, Ciclo Passivo → «Scadenze fiscali». In questa pagina tieni sotto controllo tutte le scadenze da pagare: F24, IVA, imposte, contributi e uscite interne come stipendi, compensi e finanziamenti. Puoi vedere subito cosa è urgente, segnare i pagamenti fatti e aggiungerne di nuovi.",
    "sections": [
      {
        "heading": "Cosa vedi in alto: il riepilogo",
        "body": "Appena entri nella pagina trovi una barra con i numeri principali: quante scadenze sono scadute (in rosso, se presenti), quante cadono questa settimana, quante entro 30 giorni, il totale ancora da pagare e il totale già pagato. Questi numeri si aggiornano automaticamente ogni volta che aggiungi, modifichi o segni come pagata una scadenza."
      },
      {
        "heading": "Le scadenze messe dallo Scadenzario",
        "body": "Una scadenza aggiunta dallo Scadenzario con \"Aggiungi scadenza\" e un nominativo di tipo \"Fiscale\" o \"Interno\", se non è ricorrente, si salva direttamente qui, come se l'avessi creata da questa pagina: si paga, si modifica e si annulla da qui, e compare anche nello Scadenzario. Le scadenze ricorrenti e quelle messe prima del 16/12/2026 restano invece nello Scadenzario: nell'elenco compaiono lo stesso. Sotto il titolo hanno la scritta \"Messa dallo Scadenzario\" e il tipo è ricavato dal nome (IVA, TARI, INPS, IMU, altrimenti Altro). Entrano nel riepilogo in alto. Si pagano, si modificano e si annullano dallo Scadenzario: il pulsante \"Scadenzario\" sulla riga apre lo Scadenzario già filtrato su quel nominativo."
      },
      {
        "heading": "I tre gruppi di scadenze",
        "body": "Sotto il riepilogo trovi tre pulsanti (schede) per filtrare l'elenco: \"Da pagare\" mostra tutto ciò che è ancora aperto; \"Pagati\" mostra le scadenze già saldate; \"Tutti\" mostra tutto, comprese quelle annullate. Accanto a ogni scheda c'è un numero che indica quante scadenze contiene.",
        "steps": [
          "Clicca su \"Da pagare\" per vedere solo ciò che devi ancora saldare",
          "Clicca su \"Pagati\" per controllare lo storico dei pagamenti effettuati",
          "Clicca su \"Tutti\" per avere la visione completa, comprese le voci annullate"
        ]
      },
      {
        "heading": "Cercare e filtrare una scadenza",
        "body": "Accanto alle schede trovi un menu a tendina per filtrare per tipo (es. F24, IVA periodica, INPS, IMU, TARI, Bollo auto, ecc.) e un campo di ricerca dove puoi digitare il titolo, il codice F24 o il periodo di riferimento per trovare rapidamente quello che cerchi."
      },
      {
        "heading": "Leggere la tabella delle scadenze",
        "body": "Ogni riga della tabella mostra: la data di scadenza, il tipo (con un'etichetta colorata), il titolo (es. \"IVA mensile — Maggio 2026\"), il periodo di riferimento, l'importo, lo stato attuale e quanti giorni mancano alla scadenza. Le righe scadute hanno uno sfondo rosso chiaro, quelle urgenti (entro 7 giorni) uno sfondo giallo chiaro, così le riconosci a colpo d'occhio. Da smartphone l'elenco compare come schede compatte, una per scadenza, con le stesse informazioni e i pulsanti Pagato, Modifica e Annulla ben toccabili."
      },
      {
        "heading": "Gli stati possibili di una scadenza",
        "body": "Ogni scadenza può trovarsi in uno di questi stati, mostrati come etichetta colorata: \"Da pagare\" (ancora aperta), \"In scadenza\" (si avvicina la data), \"Scaduto\" (il termine è passato), \"Pagato\" (saldata), \"Annullato\" (non più valida) oppure \"Rinviato\" (posticipata)."
      },
      {
        "heading": "Segnare una scadenza come pagata",
        "body": "Per le scadenze non ancora pagate trovi il pulsante \"Pagato\" nella colonna Azioni. Cliccandolo il sistema cerca prima, fra i movimenti bancari non ancora riconciliati, un'uscita dello stesso importo esatto nei dintorni della scadenza (da 30 giorni prima a 60 dopo). Se ne trova, ti mostra l'elenco e ti chiede quale addebito ha pagato quella scadenza: scegliendolo, la scadenza viene chiusa e il movimento agganciato in un colpo solo, così l'addebito non resta orfano in prima nota. Se non trova nulla di corrispondente, o se scegli \"Nessuno di questi: segna solo come pagata\", la scadenza viene comunque segnata come pagata e compare l'etichetta \"da legare alla banca\": la puoi legare all'addebito quando arriva.",
        "steps": [
          "Individua la scadenza da segnare come saldata nella tabella",
          "Clicca sul pulsante verde \"Pagato\" nella colonna Azioni",
          "Se compare l'elenco degli addebiti, scegli quello giusto guardando data, banca e causale",
          "Se nessuno corrisponde, usa \"Nessuno di questi: segna solo come pagata\"",
          "La scadenza si sposta fra quelle pagate e il totale in alto si aggiorna"
        ]
      },
      {
        "heading": "Le etichette \"in banca\" e \"da legare alla banca\"",
        "body": "Accanto allo stato di una scadenza pagata puo' comparire l'etichetta azzurra \"in banca\": vuol dire che quella scadenza non e' solo segnata come pagata, ma e' anche agganciata al movimento bancario che l'ha saldata. E' la differenza fra dire \"l'ho pagata\" e poterlo dimostrare con l'addebito in estratto conto. Le scadenze pagate senza movimento mostrano invece l'etichetta arancione \"da legare alla banca\": cliccandola si apre la stessa finestra \"Quale addebito ha pagato questa scadenza?\" con le uscite non riconciliate dello stesso importo (da 30 giorni prima a 60 dopo la scadenza). Scegliendo l'addebito la scadenza diventa \"in banca\"; se non ce n'è ancora nessuno, resta da legare. Anche la chiusura automatica di notte lega l'addebito quando ne trova uno solo con lo stesso importo vicino alla scadenza."
      },
      {
        "heading": "Creare una nuova scadenza",
        "body": "Usa il pulsante \"Nuova scadenza\" in alto a destra per aprire un modulo dove inserire titolo, tipo, data di scadenza, importo, eventuale codice F24, periodo di riferimento, metodo di pagamento e note. Puoi anche indicare se la scadenza è ricorrente (mensile, trimestrale, semestrale o annuale).",
        "steps": [
          "Clicca su \"Nuova scadenza\" in alto a destra",
          "Compila almeno titolo, tipo e data di scadenza (i campi obbligatori)",
          "Se vuoi, aggiungi importo, codice F24, periodo, metodo di pagamento e note",
          "Se la scadenza si ripete nel tempo, spunta \"Ricorrente\" e scegli la frequenza",
          "Clicca su \"Crea scadenza\" per salvare"
        ]
      },
      {
        "heading": "Modificare o eliminare una scadenza",
        "body": "Nella colonna Azioni di ogni riga trovi anche l'icona per modificare (apre lo stesso modulo già compilato con i dati esistenti) e l'icona per eliminare (ti verrà chiesta una conferma prima di procedere)."
      }
    ],
    "faq": [
      {
        "q": "Cosa significa lo sfondo rosso o giallo su una riga?",
        "a": "Lo sfondo rosso indica una scadenza già scaduta e non ancora pagata. Lo sfondo giallo indica una scadenza urgente, cioè entro i prossimi 7 giorni. Serve a farti notare subito le priorità senza dover leggere ogni riga."
      },
      {
        "q": "Se sbaglio a segnare una scadenza come pagata, posso tornare indietro?",
        "a": "Puoi modificare la scadenza (icona matita) e cambiare manualmente lo Stato riportandolo a \"Da pagare\" o a un altro stato dal menu a tendina del modulo."
      },
      {
        "q": "Cosa vuol dire \"Ricorrente\"?",
        "a": "È un'indicazione che la scadenza si ripete periodicamente (ad esempio ogni mese per l'IVA). Selezionandola puoi scegliere la frequenza: mensile, trimestrale, semestrale o annuale. Serve solo come promemoria, non crea automaticamente le scadenze future."
      },
      {
        "q": "A cosa serve il campo \"Codice F24\"?",
        "a": "È il codice tributo da riportare sul modello F24 per quel pagamento (ad esempio 6001 per l'IVA). Se lo inserisci, comparirà anche sotto il titolo nella tabella come promemoria."
      },
      {
        "q": "Perché quando segno una scadenza come pagata mi chiede di scegliere un movimento bancario?",
        "a": "Perché un F24 o un'IVA lasciano un addebito sul conto, e finché quell'addebito non viene collegato alla scadenza resta in prima nota come uscita senza spiegazione. Il sistema cerca le uscite non ancora riconciliate dello stesso importo esatto e ti chiede quale sia quella giusta: bastano un paio di secondi e la contabilità torna a quadrare da sola. Se preferisci non agganciare nulla, puoi sempre scegliere \"Nessuno di questi\"."
      },
      {
        "q": "Ho agganciato il movimento sbagliato, posso disfare?",
        "a": "Sì. L'aggancio è reversibile e non cancella niente: chiedi a chi gestisce la contabilità di annullarlo (il sistema stacca il movimento e lo rimette fra quelli da riconciliare, lasciando la scadenza pagata). Una volta annullato non torna: il gestionale si ricorda che quella coppia è stata esclusa a mano e nessun giro automatico la rifà. Per rimetterla serve rifare l'abbinamento a mano da Riconciliazione, e lo può fare chi gestisce la contabilità."
      },
      {
        "q": "Quando segno una scadenza come pagata o la annullo, come so se è andata a buon fine?",
        "a": "Ora compare un messaggio di conferma ('Scadenza segnata come pagata' / 'Scadenza annullata') oppure, se qualcosa va storto, un messaggio d'errore chiaro. Prima, in caso di problema (rete o permessi), l'operazione poteva non riuscire senza alcun avviso e la lista si ricaricava come se fosse tutto a posto."
      },
      {
        "q": "Cosa succede quando 'elimino' (cestino) una scadenza fiscale?",
        "a": "La scadenza NON viene cancellata definitivamente: viene messa nello stato 'Annullato'. Sparisce dall'elenco 'Da pagare', ma resta consultabile nella scheda 'Tutti' come promemoria storico. È una scelta voluta per non perdere dati: se serve, la scadenza è sempre rintracciabile."
      }
    ]
  },
  {
    "path": "/liquidazione-iva",
    "icon": "Percent",
    "title": "Liquidazione IVA",
    "description": "La pagina Liquidazione IVA stima, mese per mese, quanta IVA l'azienda dovrà versare (o quanto credito porterà al mese dopo). Mette insieme i corrispettivi degli outlet, le fatture attive e le fatture dei fornitori ricevute nel mese, applica il credito riportato e propone la scadenza F24 del 16 del mese successivo. Da qui si conferma un mese con i numeri definitivi e si crea la scadenza in Scadenze Fiscali, così entra nello Scadenzario e nel Cashflow Prospettico.",
    "sections": [
      {
        "heading": "Cosa vedi in alto: i quattro riquadri",
        "body": "\"Prossimo versamento\" mostra il primo mese ancora da pagare con importo, data di scadenza e stato (stima, in corso, confermata). \"Da versare nell'anno\" somma tutti i mesi dell'anno non ancora pagati, stime comprese. \"Già versato\" riporta quanto risulta pagato in Scadenze Fiscali per l'IVA periodica. \"Credito a fine anno\" indica il credito che, se resta, passa all'anno successivo. In alto a destra scegli l'anno, ricalcoli con \"Ricalcola\" e, se hai il ruolo giusto, apri i \"Parametri\"."
      },
      {
        "heading": "Come si calcola ogni riga",
        "body": "Per ogni mese: IVA vendite = corrispettivi netti × aliquota (più l'IVA delle fatture attive emesse nel mese); IVA acquisti = IVA delle fatture dei fornitori di competenza del mese, con la regola del registro acquisti del commercialista: una fattura del mese resta nel mese se arriva via SDI entro la chiusura del registro di quel mese (la data \"registro chiuso il\" salvata quando il mese viene confermato; per i mesi non ancora confermati vale il giorno limite del mese successivo, parametro, 15 di default), altrimenti va nel mese in cui arriva; meno le note di credito; le integrazioni reverse charge (TD16, TD17, TD18, TD19) sono neutre e non entrano nel conto. Tax free = l'IVA recuperata sulle note di variazione Global Blue (rimborsi ai turisti extra UE): non passa dallo SDI, quindi si scrive alla conferma del mese leggendola dall'estratto conto Global Blue; per gli altri mesi vale la media dei mesi confermati, segnata con ≈ sotto l'IVA acquisti. Liquidazione = IVA vendite − IVA acquisti − tax free − credito riportato dal mese precedente. Se il risultato è positivo va versato con F24 (codice tributo 60 + mese: 6008 per agosto); se è negativo il mese è a credito e l'importo riduce il mese dopo (colonna \"Riporto\"). Tutta l'IVA sugli acquisti è considerata detraibile."
      },
      {
        "heading": "Da dove arrivano i corrispettivi",
        "body": "L'etichetta sotto l'importo dice quale fonte è stata usata. \"Chiusure cassa\": le chiusure di cassa confermate dei negozi (dato netto IVA), con il numero di giorni coperti, senza le fatture emesse in negozio: quelle lo studio le mette nel registro IVA vendite, e la loro IVA è già nella colonna delle fatture attive. Una fattura fatta in cassa e non ancora arrivata fra le fatture attive resta nei corrispettivi finché non arriva, così la sua IVA non si perde. \"Chiusure + preventivo\": solo per il mese in corso, chiusure fino a oggi più il preventivo per i giorni che restano. \"Consuntivo B&C\": il consuntivo mensile inserito in Budget & Controllo (già al netto IVA). \"Preventivo B&C\": il preventivo di Budget & Controllo, usato quando non c'è altro (mesi futuri o mesi senza chiusure né consuntivo). \"Confermata\": i numeri inseriti a mano con il pulsante Conferma."
      },
      {
        "heading": "Stati di un mese",
        "body": "\"Stima\": mese chiuso, calcolato dai dati disponibili. \"In corso\": il mese corrente, che cambia ogni giorno con le nuove chiusure e le fatture che arrivano; l'IVA acquisti è una proiezione (segnata con ≈): le fatture ricevute finora più la media dei mesi chiusi per i giorni che restano, perché le fatture arrivano fino all'ultimo giorno. Sotto la cifra leggi quante fatture sono arrivate e quanto valgono. \"Previsione\": mese futuro, corrispettivi dal preventivo e IVA acquisti pari alla media dei mesi chiusi (segnata con ≈). \"Confermata\": numeri definitivi inseriti a mano. \"Pagata\": in Scadenze Fiscali la scadenza IVA di quel mese risulta pagata; l'importo versato diventa il risultato del mese."
      },
      {
        "heading": "Confermare un mese con i numeri definitivi",
        "body": "Quando hai i numeri veri (dal commercialista o dalla liquidazione fatta), premi \"Conferma\" sulla riga: diventano modificabili corrispettivi netti, IVA fatture attive, IVA acquisti, la casella \"tax free (Global Blue)\" e anche la casella del totale, con i valori stimati già proposti. Nel tax free scrivi l'IVA delle note di variazione Global Blue del mese, quella che lo studio riporta nel dettaglio della liquidazione (registro \"fatture cartacee\"). Hai due modi di lavorare. Se conosci il dettaglio, correggi i tre ingredienti e lasci la casella del totale VUOTA: la liquidazione si ricalcola con l'aliquota e il riporto della riga. Se invece il commercialista ti ha dato solo la cifra da versare, la scrivi direttamente nella casella del totale: quel numero vince sul calcolo, i tre ingredienti restano accanto come traccia di come ci si era arrivati e la riga porta la dicitura \"importo dato\". Serve a non dover ritoccare l'IVA acquisti per far tornare la somma, che lascerebbe un numero falso in archivio. Nel campo \"registro chiuso il\" indichi il giorno in cui lo studio ha chiuso il registro acquisti del mese (proposto: oggi): le fatture del mese arrivate via SDI dopo quel giorno passano da sole al mese successivo, così la stima automatica del mese dopo non le perde e quella del mese chiuso coincide con il registro. Aggiungi una nota se vuoi e premi \"Salva conferma\": il mese passa in stato Confermata, sotto lo stato compare la data di chiusura del registro e il suo risultato alimenta il riporto del mese successivo e la Simulazione fabbisogno. \"Modifica\" riapre i campi; \"Rimuovi\" (con seconda conferma) cancella i numeri inseriti e fa tornare la stima automatica.",
        "steps": [
          "Se hai solo il totale da versare, scrivilo nella casella dell'importo e lascia stare le altre",
          "Individua il mese nella tabella e premi \"Conferma\"",
          "Correggi corrispettivi netti, IVA fatture attive e IVA acquisti con i valori definitivi",
          "Scrivi nel tax free (Global Blue) l'IVA delle note di variazione del mese, dal dettaglio della liquidazione dello studio",
          "Controlla la data \"registro chiuso il\" (il giorno in cui lo studio ha chiuso il registro del mese)",
          "Aggiungi una nota (facoltativa) e premi \"Salva conferma\"",
          "Se serve, premi \"Aggiorna scadenza\" per allineare anche l'importo in Scadenze Fiscali"
        ]
      },
      {
        "heading": "Creare o aggiornare la scadenza F24",
        "body": "\"Crea scadenza\" scrive in Scadenze Fiscali una riga di tipo IVA periodica con titolo, periodo (es. 08/2026), codice tributo, importo e data di scadenza: da quel momento compare nello Scadenzario (filtro \"Solo Fiscali / Interni\"), può entrare in una distinta e viene contata dal Cashflow Prospettico tra le uscite fiscali. Se la scadenza esiste già e non è pagata, il pulsante si chiama \"Aggiorna scadenza\" e ne aggiorna importo, data e codice. Una scadenza già pagata non viene mai toccata. Se il mese chiude a credito non c'è nulla da versare: la scadenza esistente viene annullata e il credito passa al mese dopo. La data proposta è il 16 del mese successivo (20 agosto per la liquidazione di luglio; il giorno lavorativo successivo se cade di sabato o domenica)."
      },
      {
        "heading": "Parametri",
        "body": "Nel pannello \"Parametri\" (super advisor, contabile, CFO) imposti: l'aliquota applicata ai corrispettivi (22% di default); il mese e l'anno di partenza, cioè il primo mese calcolato; il credito IVA iniziale da riportare in quel mese (zero se il mese precedente era a debito); il giorno limite del mese successivo entro cui una fattura del mese resta nel mese (15 di default, il massimo di legge), usato solo per i mesi non ancora confermati: per un mese confermato conta la data \"registro chiuso il\" salvata con la conferma. I mesi precedenti al mese di partenza non vengono ricostruiti. Finché i parametri non sono salvati la pagina parte dal mese corrente con aliquota 22% e credito zero e lo segnala con un avviso."
      }
    ],
    "faq": [
      {
        "q": "Perché l'IVA acquisti di un mese non coincide con le fatture datate quel mese?",
        "a": "Perché il registro acquisti segue anche la data di arrivo, non solo la data del documento. Una fattura datata nel mese entra nel mese se arriva via SDI prima che lo studio chiuda il registro di quel mese (la data \"registro chiuso il\" salvata con la conferma; per i mesi non confermati il giorno limite del mese dopo, parametro, 15 di default). Se arriva dopo, va nel mese di arrivo. Esempio reale: le fatture di luglio 2026 arrivate dal 4 agosto, dopo la chiusura del registro di luglio, sono finite nella liquidazione di agosto; con la data di chiusura salvata, la stima automatica di agosto le conta come il registro."
      },
      {
        "q": "Il mese in corso cambia ogni volta che apro la pagina: è normale?",
        "a": "Sì. Ogni chiusura di cassa confermata e ogni fattura ricevuta aggiornano la stima. Il numero si stabilizza quando il mese si chiude; se vuoi fissarlo prima, usa \"Conferma\"."
      },
      {
        "q": "Il commercialista mi ha dato solo il totale, senza il dettaglio: dove lo scrivo?",
        "a": "Nella casella dell'importo, nella colonna del totale, dopo aver premuto \"Conferma\" sulla riga. Se la compili, quel numero vince su tutto e non serve toccare corrispettivi, IVA attive o IVA acquisti: restano come sono, a documentare da dove partiva la stima. La riga mostrerà \"importo dato\" sotto la cifra. Se invece lasci la casella vuota, il totale continua a essere calcolato dagli altri tre valori."
      },
      {
        "q": "Ho pagato l'F24 ma il mese resta \"Stima\"",
        "a": "Il pagamento va registrato in Scadenze Fiscali (pulsante \"Pagato\" sulla scadenza IVA periodica di quel mese, meglio se agganciato al movimento bancario). Appena la scadenza risulta pagata, qui il mese passa in stato Pagata e l'importo versato diventa il risultato usato per il riporto."
      },
      {
        "q": "Cos'è la riga \"tax free\" sotto l'IVA acquisti?",
        "a": "È l'IVA che l'azienda recupera sulle vendite tax free: quando un turista extra UE ottiene il rimborso, Global Blue emette una nota di variazione e quell'IVA torna a credito. Lo studio la registra in un registro a parte dall'estratto conto Global Blue, che non passa dallo SDI: per questo il gestionale non può calcolarla da solo. Alla conferma del mese scrivi il valore vero (per agosto 2026 erano tre note per 588,78 €); per i mesi non confermati la pagina usa la media dei mesi confermati e la segna con ≈."
      },
      {
        "q": "Dove finisce la quota indetraibile (auto, telefono, ristoranti)?",
        "a": "Una parte si toglie da sola: l'IVA che nella fattura elettronica porta il riferimento all'art. 74 (per esempio il traffico prepagato di Wind Tre e Fastweb, «IVA assolta da…») è già stata versata dall'operatore e non entra nell'IVA acquisti. Il resto è considerato detraibile: se il commercialista applica altre quote indetraibili (auto, biglietti del treno), correggi l'IVA acquisti con \"Conferma\" quando hai il dato definitivo."
      },
      {
        "q": "Come conta le note di credito?",
        "a": "Con il segno scritto nel documento. Una nota di credito normale riduce l'IVA acquisti; una nota con importi negativi (capita con le bollette, per esempio Publiacqua) storna una nota precedente e l'IVA torna a credito, come la registra lo studio."
      },
      {
        "q": "L'acconto IVA di dicembre è compreso?",
        "a": "No, non ancora: la pagina calcola le liquidazioni mensili. L'acconto del 27 dicembre va inserito a mano in Scadenze Fiscali."
      }
    ]
  },
  {
    "path": "/archivio",
    "icon": "Archive",
    "title": "Archivio Documenti",
    "description": "L'Archivio Documenti è il luogo dove consultare, cercare e scaricare fatture ricevute, bilanci ed estratti conto già importati nel gestionale. Include anche la sezione Conservazione Sostitutiva, che tiene sotto controllo i tempi di conservazione obbligatoria dei documenti fiscali.",
    "sections": [
      {
        "heading": "A cosa serve questa pagina",
        "body": "In alto ci sono due schede: \"Archivio\", dove si consultano fatture, bilanci ed estratti conto già presenti nel gestionale, e \"Conservazione Sostitutiva\", dove si controlla lo stato di conservazione a norma dei documenti fiscali per i 10 anni previsti dalla legge. I documenti mostrati in questa pagina arrivano dai caricamenti fatti nella pagina Hub Importazioni; l'unica eccezione è il pulsante \"Archivia estratto conto\" (nella sezione Estratti Conto Bancari), che permette di salvare qui il file di un estratto conto senza importarne i movimenti. Se ricarichi un file dello stesso tipo e dello stesso periodo (per esempio di nuovo l'elenco netti di ottobre), l'archivio mostra solo l'ultima versione: quella prima resta conservata ma non compare più nell'elenco, così non vedi doppioni. Vale anche per i bilanci: se ne ricarichi uno dello stesso anno e periodo, compare solo il nuovo."
      },
      {
        "heading": "Sezione Fatture Ricevute",
        "body": "Mostra tutte le fatture elettroniche ricevute dai fornitori per l'anno selezionato, con il totale in euro. Si possono raggruppare per fornitore oppure per mese, cercare per nome fornitore o numero fattura, e cambiare l'anno dal menu a tendina (che indica anche quante fatture ci sono per ogni anno). Ogni fattura mostra numero, data, importo ed eventuale stato di invio SDI (ad esempio ACCETTATA o RIFIUTATA, quando disponibile).",
        "steps": [
          "Aprire la sezione \"Fatture Ricevute\" cliccando sulla sua intestazione (parte chiusa per non affollare la pagina)",
          "Scegliere l'anno di interesse e il tipo di raggruppamento (per fornitore o per mese)",
          "Usare la casella di ricerca per trovare rapidamente un fornitore o un numero fattura",
          "Cliccare su un gruppo (fornitore o mese) per espanderlo e vedere le singole fatture",
          "Usare \"Espandi tutti\" / \"Comprimi tutti\" per aprire o chiudere tutti i gruppi insieme",
          "Su ogni fattura, cliccare \"Anteprima\" per vederla in formato leggibile, oppure \"Scarica PDF\" per generarla in PDF e aprire la finestra di stampa"
        ]
      },
      {
        "heading": "Sezione Bilanci",
        "body": "Elenca i bilanci annuali caricati, con anno, data di caricamento, dimensione del file e stato. Da qui si può aprire un'anteprima del PDF in una nuova scheda o scaricare il file. Se la lista è vuota, il messaggio ricorda che i bilanci si caricano dalla pagina Import Hub, sezione Bilanci.",
        "steps": [
          "Aprire la sezione \"Bilanci\" (di norma già aperta, essendo un elenco breve)",
          "Cliccare \"Anteprima\" per aprire il PDF del bilancio in una nuova scheda",
          "Cliccare \"Scarica\" per salvare il file sul computer"
        ]
      },
      {
        "heading": "Sezione Estratti Conto Bancari",
        "body": "Elenca gli estratti conto archiviati, organizzati per rendere gestibile anche un archivio di centinaia di documenti. I documenti sono raggruppati per FONTE (ogni conto corrente e ogni carta è un gruppo a sé, con un contatore) e ordinati per periodo; i conti correnti appaiono prima delle carte. Una barra in alto permette di filtrare per tipo (Conti correnti / Carte), per anno e di cercare per fonte o nome file. Ogni voce mostra il periodo (es. \"Luglio 2026\") e il formato; per i conti c'è \"Anteprima\" (i movimenti a sistema per quel conto) e per tutti \"Scarica\" (il file originale). Un estratto nuovo non si carica qui: si carica in Banche → Documenti banca, che lo archivia e applica saldi e causali; in cima alla sezione c'è il rimando (fino al 03/12/2026 c'era il pulsante \"Archivia estratto conto\", che archiviava senza applicare).",
        "steps": [
          "Aprire la sezione \"Estratti Conto Bancari\"",
          "Usare la barra filtri per restringere: tipo (Conti/Carte), anno, o ricerca testo; \"Azzera\" toglie i filtri",
          "Cliccare l'intestazione di un gruppo (una fonte) per espanderlo/chiuderlo",
          "Per caricare un estratto nuovo: aprire Banche → Documenti banca e trascinare il file (anche uno ZIP): si archivia e si applica da solo",
          "Su ogni documento: \"Anteprima\" (solo conti) per i movimenti a sistema, \"Scarica\" per il file originale"
        ]
      },
      {
        "heading": "Conservazione Sostitutiva: a cosa serve",
        "body": "I documenti fiscali (fatture elettroniche e altri documenti contabili) devono per legge essere conservati per 10 anni dalla data di emissione, secondo l'articolo 2220 del Codice Civile e il Decreto Ministeriale 17/06/2014. Questa scheda tiene sotto controllo automaticamente tutti questi documenti e segnala quando una scadenza si sta avvicinando o è già passata, così da poter intervenire in tempo."
      },
      {
        "heading": "Come leggere e usare la scheda Conservazione Sostitutiva",
        "body": "In alto compaiono sei numeri riassuntivi: totale documenti, quanti sono ancora \"in conservazione\" regolare, quanti \"in scadenza\" (nei prossimi 6 mesi), quanti già \"scaduti\", e quanti sono fatture rispetto a documenti generici. Sotto, una tabella elenca ogni documento con tipo, data, importo, data di fine conservazione e stato (Conservato, Scade tra X giorni, Scaduto). Per i documenti scaduti sono disponibili le azioni \"Estendi\" (prolunga la conservazione) o \"Archivia\" (li segna come chiusi/gestiti).",
        "steps": [
          "Passare alla scheda \"Conservazione Sostitutiva\"",
          "Controllare le card in alto per farsi un'idea generale (quanti documenti sono in scadenza o scaduti)",
          "Usare i filtri rapidi \"Tutti / Attivi / In scadenza / Scaduti\" oppure il campo di ricerca per trovare un documento specifico",
          "Per un documento scaduto, cliccare \"Estendi\" se serve prolungare i tempi di conservazione, oppure \"Archivia\" se è già stato gestito"
        ]
      }
    ],
    "faq": [
      {
        "q": "Cos'è la Conservazione Sostitutiva e perché devo controllarla?",
        "a": "È l'obbligo di legge di conservare fatture e altri documenti fiscali per 10 anni. Questa scheda avvisa automaticamente quando un documento sta per raggiungere la scadenza dei 10 anni, così da poter agire (estendere o archiviare) prima che il termine passi senza essere gestito."
      },
      {
        "q": "Cosa devo fare quando un documento risulta \"Scaduto\"?",
        "a": "Puoi cliccare \"Estendi\" se la conservazione va prolungata, oppure \"Archivia\" se il documento è già stato gestito correttamente e non serve più tenerlo sotto osservazione in questa lista."
      },
      {
        "q": "Perché alcune fatture non mostrano nessuna etichetta SDI?",
        "a": "L'etichetta di stato SDI (es. ACCETTATA, RIFIUTATA) compare solo quando questa informazione è disponibile per quella fattura; se manca, semplicemente non viene mostrata nessuna etichetta."
      },
      {
        "q": "Posso scaricare l'estratto conto originale così come l'ho caricato?",
        "a": "Sì, nella sezione \"Estratti Conto Bancari\" c'è il pulsante \"Scarica\" su ogni file, che restituisce il documento originale caricato."
      },
      {
        "q": "Da dove arrivano le fatture, i bilanci e gli estratti conto che vedo in questa pagina?",
        "a": "Fatture, bilanci ed estratti conto arrivano dalle loro pagine: gli estratti conto da Banche → Documenti banca, che li archivia anche qui."
      },
      {
        "q": "Se archivio un estratto conto da qui, rischio di duplicare i movimenti già presenti?",
        "a": "Da qui non si carica più niente: gli estratti conto si caricano in Banche → Documenti banca, che archivia il file e applica saldi e causali. Lo ZIP va bene anche lì: si apre da solo e ogni documento si carica a parte."
      },
      {
        "q": "Come faccio a trovare velocemente le fatture di un fornitore specifico?",
        "a": "Nella sezione Fatture Ricevute, imposta il raggruppamento \"Per fornitore\" e scrivi il nome nel campo di ricerca: i gruppi con risultati si aprono automaticamente."
      }
    ]
  },
  {
    "path": "/impostazioni",
    "icon": "Settings",
    "title": "Impostazioni",
    "description": "La pagina Impostazioni raccoglie i dati dell'azienda, la gestione degli utenti, il piano dei conti con il preventivo per centro di costo (Voci del conto economico), i centri di costo (punti vendita), la configurazione della fatturazione elettronica SDI e il report incassi serale (la mail automatica con le chiusure di cassa). Le sezioni visibili dipendono dal tuo ruolo utente.",
    "sections": [
      {
        "heading": "Come è organizzata la pagina",
        "body": "Le informazioni sono divise in blocchi a fisarmonica (uno sotto l'altro): Dati azienda, Utenti, Voci del conto economico, Centri di costo e Report incassi serale. Non c'è più la sezione «Fatturazione SDI»: le fatture elettroniche passano tutte da A-Cube, e lo stato dei collegamenti si vede in Report Sincronizzazioni. Clicca sul titolo di un blocco per aprirlo o chiuderlo. Se un blocco appare più chiaro con un lucchetto, significa che il tuo ruolo non ha i permessi per accedervi: in quel caso contatta un amministratore."
      },
      {
        "heading": "Dati azienda",
        "body": "Qui trovi la scheda della società: ragione sociale, forma giuridica, P.IVA, codice fiscale, REA, sede legale, PEC, codice SDI, capitale sociale, data di costituzione, ATECO, amministratore con il suo codice fiscale, i soci con codice fiscale e quota, e le sedi (la sede legale e le sedi operative, cioè i negozi e la sede/magazzino, con indirizzo, REA dell'unità locale e data di apertura). In alto è scritto da quale visura vengono i dati; accanto ai campi scritti dal sistema leggendo la visura c'è l'etichetta verde «visura». La P.IVA non si cambia da qui: è quella con cui l'azienda è registrata, così nessuno può scrivere per sbaglio la P.IVA di un'altra società. La scheda la modifica il Super Advisor (che aggiorna anche le sedi dalla visura); CEO, CFO e COO la vedono in sola lettura.",
        "steps": [
          "Per correggere un dato clicca \"Modifica dati\", cambia i campi e clicca \"Salva\" (o \"Annulla\"). Un campo cambiato a mano perde l'etichetta «visura» e il sistema non lo sovrascrive più senza chiederlo",
          "Per gestire i soci clicca \"Modifica soci\": puoi aggiungere un socio, cambiarne nome, codice fiscale, ruolo e quota o toglierlo. Le quote non possono superare il 100%",
          "Per aggiornare tutto dalla Camera di Commercio trascina la visura camerale in PDF nel riquadro \"Carica la visura camerale\" (va bene anche una scansione). Il file si salva in Archivio documenti e si legge da solo",
          "Se la visura è di un'altra società (P.IVA diversa da quella di questo gestionale) il caricamento si ferma con un riquadro rosso e non scrive niente",
          "I dati che mancano, quelli con un segnaposto e quelli scritti da una visura precedente si aggiornano da soli. Se un dato scritto a mano è diverso dalla visura compare l'elenco con le spunte: \"Sostituisci quelli spuntati\" o \"Lascia tutto com'è\"",
          "Le differenze di sola forma non contano: maiuscole, accenti o un refuso di una lettera nell'indirizzo lasciano il dato com'è",
          "Alla fine compare il riquadro verde \"Finito, tutti i dati sono aggiornati\" con cosa è stato scritto; sotto, se servono, le unità locali in visura che non hanno un negozio nel gestionale (se non esistono più vanno chiuse in Camera di Commercio) e i negozi attivi che la visura non riporta"
        ]
      },
      {
        "heading": "Utenti",
        "body": "In questa sezione gestisci gli accessi reali al gestionale: \"Nuovo utente\" crea il login e ti fa scegliere come l'utente riceve l'accesso, con una password generata subito (mostrata una sola volta, da comunicare tu: non serve che arrivi nessuna email) oppure con un'email di invito per scegliere la password da sé (l'email è in italiano, con il nome dell'azienda e un pulsante \"Scegli la password\"); chi non è ancora entrato nel gestionale ha l'etichetta gialla \"In attesa\" (\"invito inviato\" se ha ricevuto l'email); la matita e il cestino sono sempre visibili su ogni riga; l'icona della chiave (\"Nuova password\") genera una password nuova e te la mostra una sola volta; sotto compare la mail già scritta per l'utente, con indirizzo del gestionale, email e password: puoi correggere oggetto e testo e mandarla con \"Invia\", oppure chiuderla e comunicare tu la password (la password nella mail si legge in chiaro, per i ruoli con dati riservati è meglio la busta); l'icona della busta (\"Rimanda l'email di accesso\") prepara la mail con il link per scegliere la password e te la mostra prima di mandarla: correggi oggetto e testo, lascia {link} dove vuoi il link (lo mette il sistema all'invio) e premi \"Invia\", oppure \"Manda il testo standard\"; serve a chi ha l'invito scaduto o perso (il link vale una volta sola, al massimo una mail al minuto). La mail parte sempre e solo all'email dell'account; se l'account ha un indirizzo in copia, sotto il testo c'è la spunta \"Manda una copia anche a…\", spenta di partenza, perché la copia riceve anche il link o la password (vale anche per \"Manda il testo standard\"). Nelle mail con il link c'è anche l'indirizzo del gestionale; dopo aver scelto la password, la pagina mostra l'indirizzo da salvare tra i preferiti e il pulsante \"Entra nel gestionale\", che porta ognuno alla sua pagina (il negozio alla chiusura di cassa); da un computer non suo si preme \"Non è il tuo dispositivo? Esci\". Si può mandare al massimo una mail al minuto allo stesso utente, e ogni invio resta registrato (chi, a chi, in copia a chi, con link o password; mai il testo); con la matita si corregge l'email di accesso (per esempio .it scritto al posto di .com: l'utente entra subito con il nuovo indirizzo e la stessa password, senza email di conferma; un indirizzo già usato da un altro utente non si può mettere) e, oltre al ruolo, si imposta l'indirizzo \"In copia alle sue email\": riceve una copia delle email del gestionale a quell'account (invito, password, segnalazione risolta; non la \"Password dimenticata\" chiesta dalla pagina di login, che va solo all'account) ed è scritto sotto l'email nella riga, utile per gli account di negozio che nessuno legge; \"Blocca\" impedisce l'accesso senza cancellare nulla; \"Elimina\" revoca il login. Ogni utente ha un'etichetta colorata con il ruolo (Super Advisor, CEO, CFO, COO, Contabile, Operatore cassa, Sola lettura). Il ruolo \"Operatore cassa (negozio)\" è l'account di un punto vendita, condiviso dal personale: entra e vede solo la pagina Chiusura cassa del proprio negozio, nessun altro dato aziendale. Il nome mostrato per l'account di cassa è quello del referente del negozio, con l'etichetta viola \"referente del negozio\": si sceglie in Dipendenti → Organico e qui si aggiorna da solo. Cliccando la matita o la chiave su una riga in basso, la pagina scorre fino al modulo o alla password che compaiono in cima. Il ruolo \"Sola lettura\" è l'accesso da consulente: apre le pagine dei dati (dashboard, banche, cashflow, conto economico, punti vendita, budget, fornitori, fatturazione, scadenzario, storico distinte, liquidazione IVA, archivio documenti, incassi giornalieri, margini, produttività, scenario, dipendenti) e può aprire una segnalazione, ma non scrive nulla: il divieto è imposto dal database, quindi vale anche fuori dalle pagine del gestionale. Restano fuori dal suo menu le pagine che servono a scrivere o ad amministrare: Impostazioni, Import Hub, Categorie movimenti (AI), Chiusura cassa, Report Sincronizzazioni e gli strumenti di amministrazione delle Segnalazioni.",
        "steps": [
          "Clicca \"Nuovo utente\" per aprire il modulo",
          "Inserisci nome, cognome ed email (obbligatoria) e scegli il ruolo",
          "Se il ruolo è \"Operatore cassa (negozio)\", scegli il punto vendita dell'account: è obbligatorio e determina quale chiusura di cassa può compilare",
          "In \"Come riceve l'accesso\" scegli \"Password generata ora\" (proposta di default) oppure \"Email di invito\"",
          "Con la password generata clicca \"Crea utente\": la password compare nel riquadro verde con \"Copia email e password\", comunicala subito perché non viene più mostrata. Con l'email di invito clicca \"Invia invito\": all'utente arriva il link per impostare la password",
          "Con la matita su un utente esistente cambi email di accesso, ruolo (e punto vendita, per l'operatore cassa) e indirizzo in copia, poi clicca Salva; il cestino elimina l'accesso dopo conferma",
          "Con l'icona della chiave e poi \"Genera\" imposti una nuova password: compare in un riquadro verde con il pulsante \"Copia email e password\", e sotto la mail già scritta per l'utente. Correggi il testo se serve e premi \"Invia\", oppure chiudila e comunica tu la password: non viene più mostrata e la vecchia smette di funzionare",
          "Con l'icona della busta si apre la mail con il link per scegliere la password: correggi oggetto e testo, lascia {link} dove deve stare il link e premi \"Invia\"; niente parte finché non premi \"Invia\""
        ]
      },
      {
        "heading": "Voci del conto economico",
        "body": "Il piano dei conti: serve a budget, conto economico e bilancio. Come si paga un tipo di spesa si decide nelle categorie di spesa dei fornitori (Scadenzario). Qui c'è il piano dei conti dell'azienda (ricavi e costi), diviso nei gruppi del Conto Economico: Ricavi, Acquisti e costi di produzione, Servizi, Godimento beni di terzi, Personale, Ammortamenti, Variazione rimanenze, Oneri diversi di gestione, Proventi e oneri finanziari, Proventi e oneri straordinari. Il piano ha tre livelli (conto, sotto-categoria, conto di dettaglio). Accanto a ogni voce vedi l'importo dell'anno selezionato, quanto ne viene dal consuntivo e la ripartizione per centro di costo: ogni etichetta colorata è un punto vendita (o la sede) con il suo importo, e «Sede / Costi generali» raccoglie i costi non assegnati a un outlet. L'anno si calcola mese per mese: nei mesi in cui in Budget & Controllo («Preventivo vs Consuntivo») è stato inserito il consuntivo vale il consuntivo, negli altri mesi fino a fine anno vale il preventivo. Vale per ricavi e costi; il riquadro sopra l'elenco dice fino a che mese c'è il consuntivo dei ricavi e di quello dei costi. Il preventivo dei costi è quello inserito per punto vendita, quello dei ricavi è il preventivo mensile dei ricavi (se per quell'anno non c'è, il preventivo per punto vendita). Le righe provvisorie copiate dall'anno precedente non si contano. Qui gli importi sono in sola lettura: per cambiarli si va in Budget & Controllo. Le voci di livello 1 e 2 mostrano la somma dei loro sottoconti. In fondo trovi ricavi, costi e risultato dell'anno (passa il mouse sui numeri per vedere quanto viene dal consuntivo).",
        "steps": [
          "Scegli l'anno nel selettore accanto al filtro dei centri: gli importi mostrati sono quelli di quell'anno, consuntivo dove c'è e preventivo per i mesi che restano",
          "Usa il filtro dei centri di costo per vedere un solo punto vendita (o «Sede / Costi generali»): restano solo le voci che hanno importi su quel centro, con i totali di quel centro",
          "Clicca su un gruppo (es. «Servizi») per aprirlo e vedere le voci, il preventivo e la ripartizione per centro di costo; passa il mouse su un'etichetta per leggere l'importo per esteso",
          "Clicca «Nuova voce» per aggiungere un conto: servono codice e nome; se scegli un conto padre (di livello 1 o 2) la voce prende il suo gruppo e il livello successivo",
          "Usa l'icona matita per modificare una voce o il cestino per eliminarla: l'eliminazione è bloccata se la voce ha sottoconti o righe di preventivo collegate"
        ]
      },
      {
        "heading": "Centri di costo",
        "body": "I centri di costo rappresentano i punti vendita, la sede o il magazzino: sono le entità a cui vengono assegnate le voci di spesa. Qui puoi creare, modificare o eliminare un centro di costo, assegnandogli un codice, un'etichetta descrittiva e un colore identificativo.",
        "steps": [
          "Clicca \"Nuovo centro\" per crearne uno nuovo",
          "Inserisci il codice (es. VDC) e l'etichetta (es. \"Punto vendita Centro\")",
          "Scegli un colore per riconoscerlo facilmente nelle altre pagine",
          "Salva con \"Aggiungi\", oppure modifica/elimina un centro esistente passando sopra la riga con il mouse"
        ]
      },
      {
        "heading": "Report incassi serale",
        "body": "Sezione per super advisor e contabile. Attiva una mail automatica che ogni sera riepiloga le chiusure di cassa del giorno di tutti i punti vendita. Quando parte lo scegli tu: \"Appena tutti i punti vendita hanno confermato la chiusura\" (consigliato) fa partire mail e WhatsApp al momento dell'ultima conferma, che siano le 20:10 o le 23:05, con un'ora limite (ora italiana, valida anche con l'ora legale) oltre la quale il report parte comunque con i negozi mancanti in evidenza; \"A un'ora fissa\" fotografa la giornata a quell'ora. In entrambi i casi, se \"integrazione\" è attiva, una chiusura confermata dopo l'invio genera un secondo messaggio (mail e WhatsApp) con quel negozio e i totali aggiornati, così nessuno aspetta il giorno dopo. Il secondo messaggio parte solo se c'è qualcosa di nuovo: il negozio mancava dal report già inviato, oppure ha corretto la chiusura e l'incasso è cambiato. Una chiusura riaperta e confermata di nuovo con lo stesso incasso non manda niente (in \"Ultimi invii\" compare come \"Saltato\"). Quando parte, mail e WhatsApp lo dicono subito: \"SECONDO MESSAGGIO\", quale messaggio sostituisce (giorno e ora), cosa è cambiato (per esempio \"TORINO ha corretto l'incasso da 2.017,00 € a 2.100,00 €\") e il negozio interessato in evidenza. Il conteggio \"chiusure confermate su punti vendita\" nell'oggetto conta solo le chiusure confermate: le bozze sono elencate tra le mancanti. Contano come punti vendita da attendere solo quelli che hanno almeno un operatore cassa assegnato o una chiusura negli ultimi 60 giorni: un negozio appena creato in anagrafica (per esempio in apertura) non blocca il report e non compare tra i mancanti finché non entra in servizio. La mail riepiloga: una riga per negozio con totale, contanti, POS, altri canali, spese e rimborsi, versamento, fondo cassa e differenza; i negozi che non hanno ancora chiuso in rosso; l'elenco delle cose da controllare (giornate che non quadrano, chiusure ancora in bozza, foto dello scontrino mancante, importi letti dalla foto diversi da quelli scritti); le differenze fino alla tolleranza dei controlli (1,00 \u20ac) non vengono segnalate, perch\u00e9 su un euro si pu\u00f2 sbagliare; un riquadro \u00abNote dei negozi\u00bb con le note delle cassiere sulle giornate che quadrano, da leggere e non da lavorare (se invece sulla giornata resta aperto qualcos'altro, la nota resta tra le cose da controllare perch\u00e9 di solito spiega la differenza); il totale dell'azienda e il progressivo del mese; il confronto con l'obiettivo del budget: per ogni negozio l'obiettivo del giorno e lo scostamento +/-, più una tabella \"Mese vs obiettivo\" con budget del mese, obiettivo a oggi, incassato a oggi, +/-, percentuale raggiunta e proiezione a fine mese; il link a Incassi giornalieri. L'obiettivo viene dal budget ricavi mensile dell'Inserimento rapido (Budget → Inserimento Rapido), che è netto IVA: viene portato al lordo con l'IVA al 22 % e diviso per i giorni del mese. L'aliquota è fissa per tutte le aziende: in questa sezione si vede ma non si modifica. Nel riquadro \"Consuntivo del mese chiuso: avviso delle chiusure in bozza\" scrivi chi deve ricevere, dal primo del mese alle 9, l'elenco delle chiusure del mese appena chiuso ancora in bozza: finché ci sono, il consuntivo automatico di quel negozio aspetta e la mail arriva ogni mattina. Vuoto = nessuna mail.",
        "steps": [
          "La sezione è divisa in quattro blocchi numerati: 1 Invio (acceso o spento, quando parte, integrazione, giorni senza chiusure), 2 Chi lo riceve (mail, prova, WhatsApp), 3 Avvisi ai negozi e all'ufficio (sollecito, chiusure in bozza, richieste di riapertura), 4 Ultimi invii. Il pulsante «Salva» è uno solo, nella barra in fondo, che resta visibile mentre scorri",
          "Spunta \"Invia il report ogni sera\" e scegli quando parte: a completamento (con l'ora limite) oppure a un'ora fissa",
          "Lascia attiva l'integrazione se vuoi che una chiusura arrivata o corretta dopo l'invio generi un secondo messaggio con quel negozio e i totali aggiornati (una riconferma senza variazioni non manda niente)",
          "L'IVA per il confronto con il budget è fissa al 22 % (è scritto in una nota del blocco Invio): rende confrontabili il budget netto e i corrispettivi lordi delle chiusure",
          "Scrivi i destinatari, uno per riga o separati da virgola: sotto il campo vedi quanti indirizzi sono validi",
          "Se vuoi, attiva il sollecito (deve essere prima dell'ora di invio o dell'ora limite): a quell'ora gli operatori cassa dei negozi che non hanno ancora confermato ricevono un avviso in-app con il link alla loro chiusura",
          "In \"Richieste di riapertura dai negozi\" scrivi gli indirizzi che devono ricevere la mail quando un punto vendita chiede di riaprire una chiusura confermata: arriva con negozio, giorno, motivo e il link alla giornata. Vuoto significa che la mail va ai destinatari del report",
          "Decidi se la mail deve partire anche nei giorni senza nessuna chiusura registrata",
          "Salva con il pulsante in fondo, poi usa \"Invia una prova a me\" (nel blocco Chi lo riceve): la mail di oggi arriva solo al tuo indirizzo, con [PROVA] nell'oggetto",
          "Se vuoi anche WhatsApp, spunta \"Invia anche su WhatsApp (versione breve)\" e scrivi i numeri (uno per riga, formato +39…): insieme alla mail arriva un messaggio di poche righe con l'incasso di ogni negozio e il totale della giornata, al centesimo come nel gestionale («manca» per chi non ha ancora chiuso, «chiuso» nei giorni di chiusura, «(bozza)» se la chiusura non è confermata). Parte dal numero WhatsApp aziendale con un modello approvato da Meta; \"Prova WhatsApp\" lo manda subito ai numeri configurati",
          "La tabella \"Ultimi invii\" mostra giorno e ora, tipo (report serale, integrazione, sollecito, prova), esito (mail e, se attivo, WhatsApp) e destinatari; se un invio non è riuscito vedi il motivo"
        ]
      },
      {
        "heading": "Centri di costo: codice e ruolo",
        "body": "Il codice di un centro di costo è la chiave che lo lega all'outlet (chiave contabile), al budget e al conto dei ricavi: va scritto in minuscolo con il trattino basso al posto degli spazi (es. torino, roma_soratte, sede_magazzino) e il form lo normalizza da solo. Il campo Ruolo dice come il centro viene trattato: «Punto vendita» entra in confronti, margini e budget per outlet; «Sede / magazzino» e «Non operativo» (spese da ripartire, rettifiche) restano fuori. Quando crei un outlet dalla procedura guidata, il centro di costo gemello viene creato automaticamente."
      }
    ],
    "faq": [
      {
        "q": "Perché non vedo tutte le sezioni?",
        "a": "L'accesso alle sezioni di Impostazioni dipende dal ruolo assegnato al tuo utente. Se una sezione ha il lucchetto e appare più chiara, il tuo ruolo non è abilitato a vederla o modificarla: contatta un amministratore."
      },
      {
        "q": "Un negozio ha confermato la chiusura dopo che il report era già partito: che succede?",
        "a": "Con l'integrazione attiva, alla conferma parte da solo un secondo messaggio (mail e WhatsApp) che si apre con \"SECONDO MESSAGGIO\": dice quale messaggio sostituisce (giorno e ora), quale negozio ha confermato in ritardo o ha corretto l'incasso (con l'importo di prima e quello nuovo), e riporta il quadro aggiornato di tutta la giornata con quel negozio in evidenza. Se un negozio riapre e riconferma la chiusura senza cambiare l'incasso, non parte nessun messaggio. Se invece hai scelto l'invio a completamento, il report del giorno non parte finché tutti non hanno confermato, salvo l'ora limite."
      },
      {
        "q": "Da dove viene l'obiettivo del giorno nel report incassi?",
        "a": "Dal budget ricavi del mese di ogni negozio inserito in Budget → Inserimento Rapido. Quel budget è netto IVA, mentre le chiusure di cassa sono corrispettivi lordi: il report aggiunge l'IVA al 22 % (fissa) e divide per i giorni del mese. Se un negozio non ha budget per il mese, nella mail compare un trattino e il nome del negozio nella nota sotto la tabella."
      },
      {
        "q": "Cosa succede se passo l'ambiente SDI da Test a Produzione?",
        "a": "In Produzione le fatture elettroniche vengono inviate realmente al Sistema di Interscambio dell'Agenzia delle Entrate. In Test vengono solo validate senza essere trasmesse ai destinatari. Cambia questa impostazione solo se sei sicuro, perché ha un impatto reale sull'invio delle fatture."
      },
      {
        "q": "Dove vedo quanto costa una voce in ciascun punto vendita?",
        "a": "In Voci del conto economico: apri il gruppo e accanto a ogni voce trovi l'importo dell'anno (consuntivo dove c'è, poi preventivo) diviso per centro di costo. Con il filtro in alto vedi un solo punto vendita. Gli importi si inseriscono e si cambiano in Budget & Controllo; se una voce non ha importi, per quell'anno non c'è ancora un preventivo. Per dividere le fatture di un fornitore fra più punti vendita si usa invece il riparto nella scheda del fornitore."
      },
      {
        "q": "Un negozio ha perso la password dell'account cassa: come faccio?",
        "a": "In Utenti trova l'account del negozio, clicca l'icona della chiave e poi \"Genera\": il gestionale imposta una nuova password e la mostra una sola volta in un riquadro verde. Copiala con \"Copia email e password\" e comunicala al negozio (telefono o email aziendale). Non serve che il negozio riceva email automatiche né che usi \"Password dimenticata?\"."
      },
      {
        "q": "Come faccio a togliere l'accesso a un utente che non lavora più con noi?",
        "a": "Puoi eliminarlo dalla sezione Utenti con l'icona del cestino, oppure modificarlo e disattivare la spunta \"Utente attivo\" se preferisci mantenere lo storico senza dargli accesso."
      },
      {
        "q": "Cosa vede e cosa può fare un utente \"Sola lettura\"?",
        "a": "È l'accesso pensato per un consulente esterno o per chi deve solo guardare i numeri. Vede le pagine dei dati (dashboard, banche, cashflow, conto economico, punti vendita, budget, fornitori, fatturazione, scadenzario, storico distinte, liquidazione IVA, archivio documenti, incassi giornalieri, margini, produttività, scenario, dipendenti), esporta e stampa, e può aprire una segnalazione. Non può salvare, modificare né cancellare niente: in alto vede sempre la fascia gialla \"Modalità sola lettura\" e il divieto è applicato dal database, quindi resta valido anche per chiamate fatte fuori dalle pagine del gestionale. Nel suo menu non compaiono Impostazioni, Import Hub, Categorie movimenti (AI), Chiusura cassa, Report Sincronizzazioni e gli strumenti di amministrazione delle Segnalazioni."
      }
    ]
  },
  {
    "path": "/report-sincronizzazioni",
    "icon": "DatabaseZap",
    "title": "Report Sincronizzazioni",
    "description": "Questa pagina mostra lo stato e lo storico degli aggiornamenti automatici dei dati che arrivano da fonti esterne: conti bancari, fatture passive (fornitori), fatture attive (vendite), corrispettivi e Cassetto Fiscale. Serve a capire a colpo d'occhio se tutto funziona regolarmente oppure se qualcosa è fermo da controllare.",
    "sections": [
      {
        "heading": "A cosa serve questa pagina",
        "body": "I dati di banche, fatture fornitori e Cassetto Fiscale non vengono caricati a mano ogni volta: il sistema li scarica automaticamente in modo periodico. Questa pagina è il registro di tutte queste sincronizzazioni automatiche (e di quelle avviate manualmente), così da avere sempre la prova di quando è stato fatto l'ultimo aggiornamento e se è andato a buon fine."
      },
      {
        "heading": "Le card di riepilogo per ciascun canale",
        "body": "In alto ci sono cinque riquadri, uno per ogni canale (\"feed\") di sincronizzazione: Banche, Fatture passive, Fatture attive, Corrispettivi e Cassetto Fiscale. Ogni riquadro mostra un pallino colorato e un'etichetta di stato:\n\n• \"Aggiornato\" (pallino scuro) — l'ultimo aggiornamento è recente e regolare.\n• \"In ritardo\" (pallino arancione) — l'ultimo aggiornamento riuscito è un po' più vecchio del previsto, oppure l'ultima esecuzione è stata completata con avvisi.\n• \"Fermo\" (pallino rosso) — l'ultima esecuzione è fallita, oppure non si aggiorna da troppo tempo.\n• \"Nessuna sincronizzazione\" (pallino grigio) — quel canale non ha ancora mai girato.\n\nBanche, Fatture passive, Fatture attive e Corrispettivi si aggiornano automaticamente ogni 6 ore (alle 00, 06, 12 e 18, con le fatture mezz'ora dopo le banche); il Cassetto Fiscale una volta al giorno, alle 7:15. Il canale Corrispettivi risulta \"non ancora attivo\" finché non viene collegato. Toccando una card (o passandoci sopra il mouse) compare il dettaglio (data/ora dell'ultimo aggiornamento e, se presente, la descrizione dell'errore).\n\nFatture passive e Cassetto Fiscale portano le stesse fatture dei fornitori, per due strade diverse: le Fatture passive le prendono dal canale SDI (quelle indirizzate al nostro codice destinatario, complete di documento XML e allegati), il Cassetto Fiscale le recupera dall'archivio dell'Agenzia delle Entrate, comprese quelle che allo SDI non sono arrivate. Ogni fattura viene conteggiata una sola volta, dal canale che la scarica per primo: se in un riquadro leggi 0 documenti non vuol dire che manchi qualcosa, ma che quelle fatture erano già entrate dall'altra parte. Fino al 21 settembre 2026 il Cassetto girava alle 5:15, cioè prima del canale SDI: arrivava sempre per primo, e le Fatture passive segnavano 0 da due mesi. Ora l'ordine è invertito."
      },
      {
        "heading": "La tabella dello storico delle esecuzioni",
        "body": "Sotto le card c'è una tabella con una riga per ogni sincronizzazione eseguita, dalla più recente. Le colonne sono: Data e ora, Feed (il canale interessato), Origine (Automatica o Manuale), Periodo (l'intervallo di dati controllato), Esito (OK, Parziale, Errore o Vuoto) e Scaricati (quanti documenti/movimenti sono arrivati in quella esecuzione). Per chi ha un profilo da consulente è visibile anche una colonna \"Errore\" con il dettaglio tecnico in caso di problema."
      },
      {
        "heading": "Il dettaglio: cosa è stato scaricato",
        "body": "Le righe con almeno un elemento scaricato (colonna \"Scaricati\" maggiore di zero) hanno una freccetta a sinistra e si possono espandere cliccandoci sopra, per vedere esattamente cosa è arrivato in quella sincronizzazione. Le righe con \"0\" non si aprono perché non c'era nulla di nuovo.\n\n• Per le Banche il dettaglio è organizzato per banca reale (es. BCC, Intesa, MPS): ogni banca ha una sua intestazione con il riepilogo (numero di conti, movimenti scaricati e saldo) e, subito sotto, l'elenco dei suoi movimenti (data, descrizione, importo). Così si vede a colpo d'occhio da quale banca proviene ciascun movimento. Ogni banca si può aprire o chiudere cliccando sulla sua intestazione (di default è aperta se ha movimenti, chiusa se non ne ha). Se i movimenti totali sono più di 500 ne vengono mostrati i primi 500.\n• Per le Fatture passive e per il Cassetto Fiscale compare l'elenco delle fatture arrivate (numero, fornitore, data e importo).\n• Per le Fatture attive (le tue vendite) compare l'elenco delle fatture emesse scaricate, con la stessa struttura ma la colonna intestata \"Cliente\" invece di \"Fornitore\" (numero, cliente, data e importo).\n\nNota sullo storico: le sincronizzazioni più vecchie, precedenti all'attivazione di questo dettaglio, sono state ricostruite. Per queste righe il saldo per banca non viene mostrato (non sarebbe il saldo di quella data) e sono elencate solo le banche che in quella sincronizzazione hanno effettivamente portato movimenti. Dalle sincronizzazioni nuove in poi il dato è completo (tutte le banche collegate, anche con 0 movimenti nuovi, e il saldo reale del momento)."
      },
      {
        "heading": "Come usare i filtri",
        "body": "In alto sopra la tabella si possono filtrare i risultati per canale (\"Feed\"), oppure impostare un intervallo di date (\"Dal\" / \"Al\") per restringere lo storico a un periodo preciso. Il pulsante \"Azzera\" (visibile solo quando almeno un filtro è attivo) rimuove tutti i filtri e torna alla vista completa. Il pulsante \"Aggiorna\" in alto a destra ricarica i dati più recenti.",
        "steps": [
          "Selezionare un canale specifico dal menu \"Feed\", oppure lasciare \"Tutti i feed\"",
          "Impostare le date \"Dal\" e \"Al\" per limitare la ricerca a un periodo",
          "Cliccare \"Azzera\" per rimuovere i filtri e tornare alla vista completa",
          "Cliccare \"Aggiorna\" per ricaricare i dati aggiornati"
        ]
      }
    ],
    "faq": [
      {
        "q": "Cosa significa \"Esito: Vuoto\" su una riga della tabella?",
        "a": "Significa che quella sincronizzazione è andata a buon fine, ma quel giorno non c'erano nuovi documenti o movimenti da scaricare. È una situazione normale, non un errore."
      },
      {
        "q": "Cosa devo fare se una card mostra il pallino rosso \"Fermo\"?",
        "a": "Indica che quel canale non si aggiorna da troppo tempo o che l'ultima esecuzione è fallita. Conviene segnalarlo a chi segue la parte tecnica del gestionale, eventualmente riportando l'orario dell'ultimo aggiornamento riuscito mostrato nella card."
      },
      {
        "q": "Perché non vedo la colonna \"Errore\" nella tabella?",
        "a": "La colonna con il dettaglio tecnico dell'errore è visibile solo per i profili con ruolo di consulente (super advisor, CFO, contabile). Gli altri utenti vedono comunque tutte le altre colonne, incluso l'esito generale."
      },
      {
        "q": "Ogni quanto si aggiornano automaticamente i dati?",
        "a": "Banche, Fatture passive, Fatture attive e Corrispettivi ogni 6 ore; il Cassetto Fiscale una volta al giorno. Il canale Corrispettivi al momento risulta non ancora attivo."
      },
      {
        "q": "Posso avviare io una sincronizzazione manuale da questa pagina?",
        "a": "No: questa pagina mostra solo lo storico e lo stato delle sincronizzazioni già avvenute (automatiche o manuali), non permette di avviarne una nuova."
      },
      {
        "q": "Come vedo cosa è stato scaricato in una sincronizzazione?",
        "a": "Clicca sulla riga (quelle con \"Scaricati\" maggiore di zero hanno una freccetta a sinistra): si apre il dettaglio. Per le banche vedi il riepilogo per banca e l'elenco dei singoli movimenti; per le fatture passive e per il Cassetto Fiscale l'elenco delle fatture ricevute (con il fornitore); per le fatture attive l'elenco delle fatture di vendita emesse (con il cliente)."
      },
      {
        "q": "Perché su alcune righe delle banche non vedo il saldo?",
        "a": "Sono sincronizzazioni più vecchie, ricostruite dopo l'attivazione del dettaglio: per quelle non è disponibile il saldo di quella specifica data (esiste solo il saldo attuale del conto), quindi viene lasciato vuoto per non mostrare un valore fuorviante. Dalle sincronizzazioni nuove in poi il saldo mostrato è quello reale al momento dell'aggiornamento."
      },
      {
        "q": "Perché a volte nel dettaglio compare una sola banca?",
        "a": "Perché l'elenco \"Per banca\" mostra solo le banche che in quella specifica sincronizzazione hanno portato movimenti nuovi. Se in quella esecuzione i movimenti nuovi arrivavano da un solo conto, vedrai una sola banca; è normale e corretto."
      }
    ]
  },
  {
    "path": "/responsabile",
    "icon": "UserCheck",
    "title": "Presenze e ferie",
    "description": "La pagina del referente di negozio o dell'area manager: i casi delle presenze da confermare, le richieste di ferie e permessi e il calendario delle consegne merce dei negozi che un amministratore gli ha assegnato in Dipendenti → Presenze → «Chi conferma». In alto ci sono i negozi assegnati; il resto del gestionale non è visibile con questo profilo.",
    "sections": [
      {
        "heading": "Da confermare",
        "body": "I ritardi oltre la tolleranza, le uscite prima del turno, le pause più lunghe di quella del turno, gli straordinari e le entrate dimenticate e segnate dopo («Entrata dichiarata») dei tuoi negozi, con turno, timbratura, proposta e motivo. L'entrata dichiarata confermata vale come entrata; se l'ora è oltre la tolleranza nasce anche il ritardo, da confermare a sua volta. Con «Altro» correggi l'ora o non la confermi con una nota: la giornata resta senza entrata e se ne occupa chi segue il personale. «Conferma» chiude il caso: il ritardo e l'uscita per motivo personale diventano un permesso approvato, scalato dal saldo; i vecchi casi «sto male», registrati prima che la causale fosse tolta, con «Conferma» sono un permesso e diventano malattia solo se scegli «ha il certificato medico» in «Altro»; lo straordinario entra nelle ore del mese. «Altro» apre la decisione: puoi scegliere il motivo, ridurre i minuti (non aumentarli oltre la proposta: per quello serve un amministratore) o non confermare con una nota che la persona legge nell'app. I tuoi casi li decide un altro referente o un amministratore."
      },
      {
        "heading": "Ferie e permessi",
        "body": "Le richieste in attesa delle persone dei tuoi negozi, con i giorni, le ore e le ore ancora da usare. «Approva» le concede tutte; «Respingi» chiede un motivo, che la persona legge. Una richiesta fatta come eccezione ha un riquadro giallo «Chiesta come eccezione» con il giorno o l'evento per cui di norma non si chiede. La tua approvazione basta da sola e resta scritto che l'hai data tu; se per le regole del negozio decide solo l'HR, la vedi ma senza pulsanti. Le tue richieste le decide qualcun altro. Con «anche quelle decise negli ultimi 30 giorni» vedi lo storico recente.",
        "steps": [
          "Apri «Da confermare» e decidi i casi del giorno.",
          "Apri «Ferie e permessi» e approva o respingi le richieste in attesa."
        ]
      },
      {
        "heading": "Consegne merce",
        "body": "Il calendario delle consegne di ogni tuo negozio per i prossimi 90 giorni. In alto c'è la consegna abituale (giorno, orario dello scarico e persone che servono): la decide la sede in Turni → «Servizi e trasferte». Tu puoi spostare una consegna, cambiarle l'ora o annullarla: scrivi data, ora di arrivo, ora di fine scarico e persone, oppure spunta «nessuna consegna» (anche quando chi consegna ha le chiavi e non serve personale), e premi «Aggiungi». «annulla» accanto a una consegna abituale la toglie per quel giorno; il cestino toglie la riga del calendario e torna a valere la consegna abituale. Durante lo scarico il piano dei turni mette almeno le persone scritte. Le consegne passate da più di una settimana non si cambiano.",
        "steps": [
          "Apri «Consegne merce».",
          "Per spostare una consegna annulla quella del giorno abituale e aggiungi quella nuova con data e ora.",
          "Per un giorno senza scarico premi «annulla» accanto alla consegna."
        ]
      }
    ],
    "faq": [
      {
        "q": "Non vedo nessun negozio: perché?",
        "a": "Nessun amministratore ti ha ancora assegnato un negozio. Lo fa in Dipendenti → Presenze → «Regole e avvisi», spuntando il tuo nome sotto i negozi che segui."
      },
      {
        "q": "Posso approvare solo una parte dei giorni di una richiesta?",
        "a": "Da questa pagina no: approvi o respingi la richiesta intera. Per una decisione su singoli giorni chiedi a chi segue il personale."
      }
    ]
  },
  {
    "path": "/profilo",
    "icon": "UserCircle",
    "title": "Il tuo profilo",
    "description": "Nella pagina Profilo puoi aggiornare i tuoi dati personali (nome e cognome) e cambiare la tua password di accesso. Per i dati dell'azienda vai invece nella pagina Impostazioni.",
    "sections": [
      {
        "heading": "Dati personali",
        "body": "In questo primo riquadro puoi modificare il tuo nome e cognome. L'indirizzo email che usi per accedere è mostrato ma non è modificabile da qui: se hai bisogno di cambiarla, devi contattare il supporto.",
        "steps": [
          "Modifica il campo Nome e/o il campo Cognome",
          "Il pulsante \"Salva modifiche\" si attiva solo se hai effettivamente cambiato qualcosa",
          "Clicca \"Salva modifiche\" per confermare: comparirà un messaggio di conferma in alto a destra"
        ]
      },
      {
        "heading": "Cambiare la password",
        "body": "Nel secondo riquadro puoi impostare una nuova password di accesso. Devi digitarla due volte per sicurezza: una nel campo \"Nuova password\" e una in \"Conferma nuova password\". La password deve avere almeno 8 caratteri.",
        "steps": [
          "Scrivi la nuova password nel campo \"Nuova password\" (minimo 8 caratteri)",
          "Ripeti la stessa password nel campo \"Conferma nuova password\"",
          "Puoi cliccare sull'icona a forma di occhio per vedere cosa hai scritto e controllare che sia corretto",
          "Se le due password non coincidono, il sistema te lo segnala subito con un avviso rosso",
          "Clicca \"Aggiorna password\": al prossimo accesso dovrai usare la nuova password"
        ]
      }
    ],
    "faq": [
      {
        "q": "Posso cambiare la mia email da questa pagina?",
        "a": "No. Il campo email è visibile ma bloccato. Se hai bisogno di cambiarla, chiedilo a chi gestisce gli utenti: la cambia da Impostazioni → Utenti, con «Modifica email, ruolo e copia»."
      },
      {
        "q": "Perché il pulsante \"Salva modifiche\" dei dati personali è disattivato?",
        "a": "Il pulsante si attiva solo quando hai realmente cambiato nome o cognome rispetto ai dati salvati. Se non hai modificato nulla, resta disabilitato."
      },
      {
        "q": "Cosa devo fare se dimentico la nuova password appena impostata?",
        "a": "Nella pagina di accesso clicca \"Password dimenticata?\", scrivi la tua email e apri l'email \"Reimposta la password del gestionale\": il pulsante \"Reimposta la password\" porta alla pagina dove premere \"Continua\" e poi sceglierne una nuova (il link si usa una volta sola e scade dopo un po' di tempo: se non funziona, ripeti la richiesta). Se l'email non arriva, chiedi a un amministratore: da Impostazioni → Utenti, con l'icona della chiave, ti genera una password nuova. La password salvata non è visibile a nessuno, nemmeno agli amministratori."
      },
      {
        "q": "La nuova password deve rispettare regole particolari?",
        "a": "L'unico requisito richiesto dalla pagina è la lunghezza minima di 8 caratteri e che le due password inserite coincidano tra loro."
      },
      {
        "q": "Uso anche gli altri gestionali del gruppo: devo cambiare la password su ognuno?",
        "a": "No. Se hai un accesso con la stessa email anche negli altri gestionali (New Zago, Made Retail, Zago), la password nuova passa da sola anche lì, entro pochi secondi. Vale anche quando la reimposti con \"Password dimenticata?\" o quando un amministratore te ne genera una nuova. Negli altri gestionali non viene creato nessun accesso nuovo: chi non ha già un accesso lì continua a non averlo."
      },
      {
        "q": "Perché non riesco a eliminare una voce di costo o un centro di costo?",
        "a": "Per sicurezza (nessuna perdita di dati) l'eliminazione viene bloccata se la voce o il centro è ancora collegato a qualcosa: righe di budget, voci figlie, altre voci che lo usano come centro predefinito, o utenti che ne hanno l'accesso. Un messaggio indica quanti collegamenti esistono. Rimuovi prima quei collegamenti (o lascia la voce inutilizzata): così non restano dati 'orfani' che puntano a qualcosa che non esiste più."
      }
    ]
  },
  {
    "path": "/ticket",
    "icon": "FileText",
    "title": "Ticket & Segnalazioni",
    "description": "In questa pagina puoi segnalare un problema (bug) o richiedere una nuova funzione del gestionale. Ogni segnalazione viene seguita nel tempo e, quando possibile, risolta automaticamente da un assistente AI che lavora in background.",
    "sections": [
      {
        "heading": "Cosa vedi arrivando nella pagina",
        "body": "In alto trovi delle schede con i numeri riassuntivi: quante segnalazioni sono aperte, in corso, risolte, chiuse, quanti sono bug, quante sono richieste di nuove funzioni e il totale. Sotto trovi un avviso che indica a che ora è previsto il prossimo controllo automatico delle segnalazioni (l'AutoFix), con un conto alla rovescia."
      },
      {
        "heading": "Aprire una nuova segnalazione",
        "body": "Per segnalare un problema o proporre una nuova funzione, usa il pulsante \"Apri ticket\" in alto a destra. Si apre un modulo dove indicare il tipo, il modulo del gestionale coinvolto, un titolo, una descrizione facoltativa, la priorità ed eventuali allegati. Se chiudi la finestra (X, Esc o «Annulla») dopo aver scritto qualcosa o allegato un file, il gestionale chiede conferma prima di buttare tutto.",
        "steps": [
          "Clicca su \"Apri ticket\"",
          "Scegli il tipo: \"Bug\" se qualcosa non funziona, oppure \"Nuova funzione\" se vuoi proporre un miglioramento",
          "Seleziona il Modulo del gestionale a cui si riferisce la segnalazione (es. Banche, Fatturazione, Scadenzario...)",
          "Scrivi un titolo breve e chiaro (obbligatorio, almeno 3 caratteri), ad esempio \"il pulsante Salva non si vede in Banche\"",
          "Se vuoi, aggiungi una descrizione più dettagliata di cosa è successo o cosa vorresti",
          "Scegli la priorità: Basso, Medio o Alto",
          "Se utile, allega uno o più file: tocca l'area per sceglierli dal dispositivo (da telefono anche una foto dalla galleria); da computer puoi anche trascinarli dentro o incollare uno screenshot con Ctrl+V (Cmd+V su Mac). Sono accettati immagini e PDF fino a 10 MB ciascuno. Chi ha il ruolo Sola lettura non vede l'area allegati: può aprire il ticket ma non caricare file",
          "Clicca \"Apri segnalazione\" per inviarla"
        ]
      },
      {
        "heading": "Filtrare e cercare le segnalazioni",
        "body": "Sopra la tabella trovi delle pillole per filtrare per stato (\"Da lavorare\" mostra di default solo quelle aperte o in corso, oppure puoi scegliere In attesa, In corso, Risolto, Chiuso o Tutti) e per tipo (Bug o Funzioni). C'è anche un menu a tendina per filtrare per modulo del gestionale."
      },
      {
        "heading": "Aprire il dettaglio di una segnalazione",
        "body": "Clicca su una riga della tabella per aprire il dettaglio completo: titolo, descrizione, allegati, stato di avanzamento, e la sezione commenti dove puoi leggere gli aggiornamenti e scriverne di nuovi."
      },
      {
        "heading": "Capire lo stato di avanzamento",
        "body": "Ogni segnalazione passa attraverso queste fasi, mostrate con un percorso a pallini: \"In attesa\" (appena aperta, nessuno l'ha ancora presa in carico), \"In corso\" (qualcuno ci sta lavorando), \"Risolto\" (il problema è stato sistemato). Una segnalazione può anche essere \"Chiusa\", cioè archiviata senza ulteriori lavorazioni.",
        "steps": [
          "Dalla lista, se il tuo ticket è ancora \"In attesa\" o \"In corso\", significa che deve ancora essere lavorato",
          "Se lo stato è \"Risolto\", il problema dovrebbe essere sistemato: verifica e, se serve, scrivi un commento",
          "Se non sei soddisfatto della risoluzione, puoi riaprire la segnalazione (vedi sotto)"
        ]
      },
      {
        "heading": "Come funziona la risposta automatica dell'AI (AutoFix)",
        "body": "Ogni ora, all'orario fisso indicato nel banner in alto alla pagina, un sistema automatico (AutoFix) prende in carico le segnalazioni ancora senza risposta: ne analizza fino a tre per giro e, quando ci riesce, prepara una correzione al codice. In entrambi i casi ti lascia un commento con l'icona del robot nella sezione Commenti del ticket, che spiega cosa ha fatto o perché non ce l'ha fatta. Da quel momento la segnalazione risulta già vista dall'automatismo e non viene ripresa da sola: se serve insistere, un amministratore può rilanciarla con \"Risolvi con AI\". Attenzione: una correzione proposta non è attiva subito nel gestionale — lo diventa quando Patrizio la rivede e la pubblica."
      },
      {
        "heading": "Scrivere un commento",
        "body": "Nella sezione Commenti del dettaglio ticket puoi aggiungere tu stessa un messaggio, ad esempio per dare più dettagli o segnalare che il problema persiste.",
        "steps": [
          "Apri il dettaglio del ticket",
          "Scrivi il tuo messaggio nel campo in fondo alla sezione Commenti",
          "Clicca \"Invia\" per pubblicarlo"
        ]
      },
      {
        "heading": "Le azioni disponibili su un ticket",
        "body": "A seconda dello stato attuale, nel dettaglio del ticket trovi diversi pulsanti di azione: \"Prendi in carico\" (passa da In attesa a In corso), \"Risolvi\" (segna come risolto), \"Riapri\" (torna in attesa se il problema non era davvero sistemato) e \"Chiudi\" (archivia la segnalazione, chiedendo conferma perché una volta chiusa non viene più seguita dall'AutoFix)."
      },
      {
        "heading": "Strumenti in più per gli amministratori",
        "body": "Chi ha il ruolo super_advisor vede in cima alla lista i pulsanti «Seleziona più segnalazioni», «Importa», «Esporta» e «Tempi di risposta». Gli altri ruoli non li vedono. Il vecchio indirizzo /ticket/admin porta a questa pagina."
      },
      {
        "heading": "Tempi di risposta",
        "body": "Il pulsante «Tempi di risposta» mostra quante segnalazioni sono ferme e apre un riquadro con quelle in attesa o in corso da 3 giorni o più. Cliccando una riga si apre la segnalazione."
      },
      {
        "heading": "La lista dei ticket con selezione multipla",
        "body": "La tabella è la stessa che vedono anche le operatrici, ma un amministratore può premere «Seleziona più segnalazioni»: compare una casella su ogni riga (il pulsante diventa «Fine selezione», che toglie le caselle e azzera la selezione). Puoi selezionare uno o più ticket insieme (anche tutti con il pulsante in testa alla colonna) per applicare un'azione a tutti contemporaneamente. Per sicurezza, se cambi un filtro (stato, tipo o modulo) la selezione si azzera: le azioni si applicano sempre e solo ai ticket selezionati che stai vedendo in tabella.",
        "steps": [
          "Premi «Seleziona più segnalazioni»",
          "Spunta la casella sulle righe dei ticket che vuoi gestire insieme",
          "Oppure clicca l'icona in testa alla colonna per selezionarli tutti quelli visibili con i filtri attuali",
          "Appena selezioni almeno un ticket, comparirà una barra di azioni sopra la tabella"
        ]
      },
      {
        "heading": "Le azioni sui ticket selezionati",
        "body": "Nella barra che appare quando hai una selezione attiva trovi questi pulsanti: \"Prendi in carico\" (porta i ticket selezionati allo stato In corso), \"Risolvi con AI\" (chiede all'assistente AI di analizzare e provare a correggere i ticket selezionati), \"Chiudi senza lavorare\" (chiude direttamente i ticket senza passare dalle fasi normali), \"Riapri\" (li riporta in stato In attesa) e \"Cancella\" (li elimina definitivamente, con richiesta di conferma).",
        "steps": [
          "Seleziona i ticket su cui vuoi agire",
          "Scegli l'azione desiderata dalla barra che appare sopra la tabella",
          "Al termine di \"Risolvi con AI\" compare un messaggio con l'esito (quanti risolti con proposta di correzione, quanti non risolvibili, quanti in errore) e, se qualcosa non ha funzionato, anche il motivo del primo errore",
          "Per \"Cancella\" ti verrà chiesta una conferma esplicita che elenca i titoli dei ticket che stai per eliminare, perché l'operazione non è reversibile",
          "Per \"Chiudi senza lavorare\" si apre una finestra dove puoi scrivere il motivo della chiusura (facoltativo) prima di confermare"
        ]
      },
      {
        "heading": "Il pulsante \"Risolvi con AI\" nel dettaglio di un singolo ticket",
        "body": "Aprendo il dettaglio di una singola segnalazione (stato In attesa o In corso), come amministratore vedi anche qui il pulsante \"Risolvi con AI\": invoca subito l'assistente che analizza il ticket e prova a risolverlo, senza dover aspettare il controllo automatico orario. Se lo hai appena usato, il pulsante resta temporaneamente disattivato per un minuto per evitare richieste doppie.",
        "steps": [
          "Apri il dettaglio del ticket che vuoi far analizzare subito dall'AI",
          "Clicca \"Risolvi con AI\"",
          "Attendi la risposta: se l'AI riesce a proporre una correzione te lo comunica; se non può risolverlo automaticamente, lascia un commento che lo spiega",
          "Il ticket si aggiorna automaticamente con l'esito e gli eventuali nuovi commenti"
        ]
      },
      {
        "heading": "Importare ed esportare segnalazioni",
        "body": "In cima alla lista, accanto a «Seleziona più segnalazioni», trovi \"Importa\" per caricare più segnalazioni insieme da un file CSV o Excel (si può anche trascinare il file sul pulsante) (con le colonne titolo, descrizione, modulo, priorità e tipo), ed \"Esporta\" per scaricare l'elenco completo dei ticket in un file.",
        "steps": [
          "Per importare, clicca \"Importa\" e scegli il file CSV o Excel dal computer",
          "Il sistema mostra un'anteprima con le righe valide e quelle con errori (che verranno saltate)",
          "Controlla l'anteprima e clicca \"Importa\" per confermare il caricamento",
          "Per esportare, clicca \"Esporta\": viene scaricato automaticamente un file con tutte le segnalazioni"
        ]
      },
      {
        "heading": "Timeline degli ultimi commenti AutoFix",
        "body": "In fondo alla pagina, se ci sono stati interventi automatici recenti, trovi un elenco degli ultimi commenti lasciati dall'AI sui vari ticket, con la data e il titolo della segnalazione a cui si riferiscono. Cliccando su una voce si apre direttamente il ticket corrispondente."
      }
    ],
    "faq": [
      {
        "q": "Devo per forza allegare uno screenshot?",
        "a": "No, l'allegato è facoltativo. Aiuta però chi legge la segnalazione a capire subito il problema. Da telefono tocca l'area allegati e scegli una foto dalla galleria; da computer puoi incollare uno screenshot con Ctrl+V oppure trascinare un file nell'area apposita. Con il ruolo Sola lettura l'area allegati non compare: descrivi il problema nel testo."
      },
      {
        "q": "Quanto tempo ci vuole prima che qualcuno veda la mia segnalazione?",
        "a": "Un controllo automatico (AutoFix) passa in rassegna le segnalazioni aperte ogni ora, all'orario mostrato nel banner in alto alla pagina. Le segnalazioni più semplici possono essere risolte direttamente dall'AI in quel momento."
      },
      {
        "q": "Come faccio a sapere se la mia segnalazione è stata risolta?",
        "a": "Non serve controllare: quando una segnalazione che hai aperto passa a \"Risolto\" ricevi un avviso nella campanella in alto (categoria Segnalazione, con il collegamento alla segnalazione) e una mail all'indirizzo del tuo profilo, con il titolo e la spiegazione di cosa è stato fatto (il commento dell'AutoFix o le note di risoluzione). Il badge accanto a \"Segnalazioni\" nel menu conta solo le tue segnalazioni ancora aperte o in corso, quindi si spegne quando vengono risolte. Nel dettaglio del ticket trovi comunque lo stato e il commento (spesso con l'icona del robot se è stato l'AutoFix) che spiega cosa è stato fatto."
      },
      {
        "q": "Posso modificare o cancellare una segnalazione dopo averla inviata?",
        "a": "Dal dettaglio puoi aggiungere commenti e cambiare lo stato (ad esempio riaprirla o chiuderla), ma non modificare il testo originale: titolo, descrizione, priorità e allegati li cambia solo chi ha aperto la segnalazione o il Super Advisor, e una segnalazione si apre solo a proprio nome: il database lo impone anche fuori dall'interfaccia. La cancellazione definitiva è riservata al Super Advisor."
      },
      {
        "q": "Cosa significa \"Chiudi senza lavorare\"?",
        "a": "È un modo per chiudere subito uno o più ticket senza farli passare dalle fasi normali (In corso, Risolto). Va usato per segnalazioni duplicate, non riproducibili, fuori tema o già risolte in altro modo. Una volta chiusi, l'AutoFix non li considera più."
      },
      {
        "q": "Cosa vuol dire \"ticket fermi\"?",
        "a": "Sono le segnalazioni ancora aperte o in corso da almeno 3 giorni senza essere state risolte. Il numero compare sul pulsante «Tempi di risposta», che apre l'elenco per aiutarti a individuare subito cosa richiede attenzione."
      },
      {
        "q": "Se cancello un ticket per sbaglio, posso recuperarlo?",
        "a": "No, la cancellazione è definitiva e irreversibile: per questo il sistema chiede sempre una conferma esplicita prima di procedere, sia per un singolo ticket che per una selezione multipla."
      },
      {
        "q": "Cancellando un ticket, cosa succede ai suoi allegati (screenshot)?",
        "a": "Vengono rimossi anche gli allegati dallo spazio di archiviazione, sia cancellando un singolo ticket sia una selezione multipla. Prima i file restavano abbandonati nello storage occupando spazio inutilmente; ora la pulizia è automatica."
      },
      {
        "q": "Le finestre di dialogo (conferme, form) si possono usare da tastiera?",
        "a": "Sì. In tutta l'app le finestre che si aprono sopra la pagina ora si chiudono con il tasto Esc, mantengono il focus della tastiera al loro interno (il Tab non 'scappa' dietro) e sono annunciate dai lettori di schermo. È un miglioramento di accessibilità trasversale: le funzioni e i passaggi restano identici."
      }
    ]
  }
]
