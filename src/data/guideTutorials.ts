// ─────────────────────────────────────────────────────────────────────────────
// GUIDE PASSO PASSO — schermate con i riquadri rossi numerati + PDF scaricabile.
//
// Le mostra il pannello «?» (tab Guida, sezione «Guide passo passo») sulle
// pagine che le richiamano da `pageGuides.ts` (campo `tutorials`), e i passi
// finiscono anche nel contesto dell'assistente AI (help-chat).
//
// I file stanno in `public/guide/<id>/` e si rigenerano con lo script
// `tools/guide-tutorials/capture.mjs <id>` (gestionale vero, dati INVENTATI:
// il repo è pubblico e le guide le vedono tutti e 3 i tenant, quindi mai
// clienti, fornitori o importi reali nelle schermate).
// ─────────────────────────────────────────────────────────────────────────────

export interface TutorialStep {
  /** Numero del riquadro rosso nella schermata. */
  n: number
  text: string
}

export interface TutorialShot {
  /** File in public/guide/<id>/ */
  image: string
  title: string
  steps: TutorialStep[]
}

export interface GuideTutorial {
  id: string
  title: string
  /** A cosa serve, in una o due frasi. */
  intro: string
  shots: TutorialShot[]
  /** PDF con tutte le schermate, in public/guide/<id>/ */
  pdf: string
}

export const GUIDE_TUTORIALS: GuideTutorial[] = [
  {
    id: 'fatture-moda-xml',
    title: 'Fatture di Moda in XML, da sola',
    intro: "Quando Moda produce delle fatture (il file ModaFatture.xls), il gestionale le trasforma nei file XML da mandare allo studio. Bastano pochi minuti e nove clic, segnati nelle schermate con i numeri nei cerchi rossi.",
    pdf: 'guida.pdf',
    shots: [
      {
        image: '1_fatturazione.png',
        title: 'Apri Fatturazione',
        steps: [
          { n: 1, text: 'Nel menu a sinistra, sotto «Ciclo Passivo», clicca «Fatturazione».' },
          { n: 2, text: 'In alto clicca la scheda «Fatture Attive»: la pagina si apre su Fatture Passive.' },
        ],
      },
      {
        image: '2_fatture_attive.png',
        title: 'Apri il convertitore',
        steps: [{ n: 3, text: 'Clicca il pulsante verde «Converti Excel → XML».' }],
      },
      {
        image: '3_converti.png',
        title: 'Controlla il numero e carica il file',
        steps: [
          { n: 4, text: 'Il riquadro azzurro dice da che numero si parte: è già giusto, non va toccato.' },
          { n: 5, text: 'Trascina qui il file Excel esportato da Moda, oppure cliccaci sopra e sceglilo dal computer.' },
        ],
      },
      {
        image: '4_genera.png',
        title: 'Genera i file',
        steps: [{ n: 6, text: 'Clicca il pulsante blu «Genera XML».' }],
      },
      {
        image: '5_risultato.png',
        title: 'Controlla e scarica',
        steps: [
          { n: 7, text: 'Nella colonna «Quadra» deve esserci OK su ogni riga. Se c’è un NO rosso, fermati e chiedi prima di mandare i file.' },
          { n: 8, text: 'Clicca «Scarica tutti (.zip)» e manda il file .zip allo studio.' },
        ],
      },
      {
        image: '6_archivio.png',
        title: 'Se ti servono di nuovo',
        steps: [{ n: 9, text: 'In fondo alla pagina, in «Archivio generazioni», ritrovi ogni conversione: con «Scarica .zip» la riscarichi quando vuoi. Non usare «Elimina».' }],
      },
    ],
  },
  {
    id: 'chiusura-cassa-negozio',
    title: 'Chiusura cassa del negozio, dal telefono',
    intro: "Ogni sera, a negozio chiuso, si carica la chiusura di cassa della giornata dal telefono del negozio. Servono lo scontrino di chiusura del registratore con le chiusure dei POS, gli scontrini delle spese, la ricevuta del versamento e il conto dei contanti. Segui i numeri nei cerchi rossi, dall'alto in basso. In fondo trovi come entrare e cosa fare se non ricordi la password.",
    pdf: 'guida.pdf',
    shots: [
      {
        image: '1_apri.png',
        title: 'Apri la chiusura di oggi',
        steps: [
          { n: 1, text: 'Appena entri si apre «Chiusura cassa». In alto c’è il giorno: di solito è già oggi. Con le frecce ‹ e › passi al giorno prima o a quello dopo.' },
          { n: 2, text: 'Se oggi il negozio era chiuso, spunta «Negozio chiuso» e tocca subito «Conferma chiusura»: niente numeri e niente foto.' },
        ],
      },
      {
        image: '2_foto.png',
        title: 'Fotografa lo scontrino di chiusura',
        steps: [
          { n: 3, text: 'Tocca «Foto»: si apre la fotocamera. Metti sul banco lo scontrino di chiusura del registratore e accanto gli scontrini di chiusura di tutti i POS, e fai una sola foto. È l’unica foto obbligatoria: senza, la chiusura non si conferma.' },
        ],
      },
      {
        image: '3_totale.png',
        title: 'Controlla il totale',
        steps: [
          { n: 4, text: 'Dopo pochi secondi il gestionale legge la foto e scrive il totale corrispettivi (sotto la foto compare «dalla foto»). Controllalo con lo scontrino in mano: se è sbagliato, scrivi tu quello giusto. Fa fede quello che scrivi tu.' },
          { n: 5, text: '«+ Fatture»: scrivi qui solo le vendite fatte con fattura, che non passano dallo scontrino. Se non ce ne sono, lascia vuoto.' },
          { n: 6, text: '«= Totale incassato» lo calcola il gestionale: è il totale più le fatture.' },
        ],
      },
      {
        image: '4_mezzi.png',
        title: 'Controlla come è stato incassato',
        steps: [
          { n: 7, text: 'Sotto «Come è stato incassato» c’è una riga per ogni modo di pagamento del tuo negozio: contanti, ogni POS, pay by link, bonifico. Contanti e POS li scrive il gestionale dalla foto: controllali. Quelli che mancano scrivili tu, con la virgola (per esempio 45,50).' },
          { n: 8, text: 'Questa riga deve essere verde con «quadra». Se è rossa c’è una differenza: ricontrolla i numeri. Se non torna lo stesso, lo spiegherai nelle note in fondo.' },
        ],
      },
      {
        image: '5_spese.png',
        title: 'Spese, rimborsi e fatture pagate con i contanti',
        steps: [
          { n: 9, text: 'Hai pagato qualcosa con i contanti del negozio? Tocca il tipo giusto: «Spesa cassa» (per esempio cancelleria), «Rimborso a cliente» o «Fattura pagata in contanti» (la fattura di un fornitore). Si aggiunge una riga per ogni uscita. Se non hai pagato niente, salta questo punto.' },
          { n: 10, text: 'Nella riga scrivi importo e descrizione e fotografa lo scontrino con «Foto»: il gestionale legge l’importo. Per il rimborso a cliente scrivi il motivo, senza foto. Per la fattura scrivi fornitore e numero della fattura. Il cestino toglie la riga.' },
        ],
      },
      {
        image: '6_versamento.png',
        title: 'Versamento in banca',
        steps: [
          { n: 11, text: 'Se oggi hai portato i contanti in banca, tocca «Foto» e fotografa la ricevuta: il gestionale legge l’importo e lo scrive. Controllalo, e se la causale è vuota scrivila tu. Se oggi non hai versato, lascia tutto vuoto.' },
          { n: 12, text: 'Se i cedolini del versamento sono due o più, tocca «Ho un altro cedolino di versamento»: ognuno ha il suo importo e la sua foto. Non sommarli a mano.' },
        ],
      },
      {
        image: '7_fondo.png',
        title: 'Conta i contanti',
        steps: [
          { n: 13, text: 'Conta il fondo cassa, cioè i soldi fissi che restano nel cassetto per domani, e scrivilo qui. È obbligatorio.' },
          { n: 14, text: 'Conta a parte i contanti che aspettano di essere portati in banca e scrivili qui. È obbligatorio.' },
          { n: 15, text: 'Se nel cassetto non c’è altro oltre al fondo (per esempio hai versato tutto), spunta questa casella al posto di scrivere il numero.' },
        ],
      },
      {
        image: '8_quadra.png',
        title: 'Guarda se il contante quadra',
        steps: [
          { n: 16, text: 'Il gestionale fa il conto dei contanti che dovrebbero esserci in cassa e lo confronta con quello che hai contato. Verde con «quadra» va bene. Se dice «ammanco» o «eccedenza», riconta; se non torna lo stesso, spiega nelle note cosa è successo.' },
        ],
      },
      {
        image: '9_conferma.png',
        title: 'Firma e conferma',
        steps: [
          { n: 17, text: 'Scrivi il tuo nome: il telefono lo ricorda per la volta dopo.' },
          { n: 18, text: 'Se qualcosa non quadra scrivi qui cosa è successo: in quel caso la nota è obbligatoria.' },
          { n: 19, text: 'Se devi interrompere, tocca «Salva bozza»: ritrovi tutto quando torni, anche più tardi.' },
          { n: 20, text: 'Quando hai finito tocca «Conferma chiusura». Se manca un dato, un avviso ti dice quale e ti porta al punto giusto. Se manca la foto di una spesa o del versamento puoi tornare a fotografare o confermare comunque.' },
        ],
      },
      {
        image: '10_confermata.png',
        title: 'Fatto: la giornata è chiusa',
        steps: [
          { n: 21, text: 'Compare il messaggio verde «Chiusura … confermata» e sotto la data c’è scritto «Confermata»: la giornata è chiusa e i numeri non si possono più cambiare.' },
          { n: 22, text: 'Ti accorgi di un errore? Tocca «Chiedi riapertura», scrivi il motivo e tocca «Invia richiesta». L’amministrazione riceve l’avviso e riapre la giornata: allora correggi e confermi di nuovo.' },
        ],
      },
      {
        image: '11_calendario.png',
        title: 'Il calendario del mese',
        steps: [
          { n: 23, text: 'In fondo alla pagina c’è il calendario del mese: verde vuol dire confermata, arancione bozza, rosso manca, grigio negozio chiuso. Tocca un giorno rosso o arancione per aprirlo e completarlo.' },
        ],
      },
      {
        image: '12_accesso.png',
        title: 'Come entrare',
        steps: [
          { n: 24, text: 'Sul telefono del negozio apri il gestionale, dall’indirizzo che ti ha dato l’amministrazione. Scrivi l’email dell’account del negozio.' },
          { n: 25, text: 'Scrivi la password. Con l’occhio a destra la vedi mentre la scrivi.' },
          { n: 26, text: 'Tocca «Accedi»: si apre direttamente la chiusura cassa.' },
          { n: 27, text: 'Non ricordi la password? Tocca «Password dimenticata?».' },
        ],
      },
      {
        image: '13_password.png',
        title: 'Se hai dimenticato la password',
        steps: [
          { n: 28, text: 'Scrivi l’email dell’account del negozio.' },
          { n: 29, text: 'Tocca «Invia link di reset»: arriva una mail con un link per scegliere una password nuova. Una volta dentro, la password si cambia anche da «Profilo», nella barra in basso.' },
        ],
      },
    ],
  },
]

export const TUTORIAL_BY_ID = new Map(GUIDE_TUTORIALS.map((t) => [t.id, t]))

/** Percorso pubblico di un file della guida (servito da Netlify su tutti e 3 i site). */
export const tutorialFile = (t: GuideTutorial, file: string): string => `/guide/${t.id}/${file}`

/** Testo dei passi, per il contesto dell'assistente AI. */
export function tutorialAsText(t: GuideTutorial): string {
  const passi = t.shots.flatMap((s) => s.steps.map((st) => `${st.n}. ${st.text}`))
  return `Guida passo passo «${t.title}» (con schermate e PDF nella tab Guida): ${t.intro}\n${passi.join('\n')}`
}
