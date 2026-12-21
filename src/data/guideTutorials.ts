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
    intro: 'Ogni sera, dal telefono del negozio: una foto, pochi numeri, conferma. Segui i numeri nei cerchi rossi.',
    pdf: 'guida.pdf',
    shots: [
      {
        image: '1_password.png',
        title: 'La prima volta: scegli la password',
        steps: [
          { n: 1, text: 'Nella mail «Il tuo accesso al gestionale» tocca «Scegli la password», poi «Continua». Scrivi due volte la password (almeno 8 caratteri) e tocca «Salva la password».' },
        ],
      },
      {
        image: '2_salvata.png',
        title: 'Password salvata',
        steps: [
          { n: 2, text: 'Salva tra i preferiti l’indirizzo che vedi: è quello del gestionale. Poi tocca «Entra nel gestionale».' },
        ],
      },
      {
        image: '3_accesso.png',
        title: 'Le volte dopo',
        steps: [
          { n: 3, text: 'Apri l’indirizzo salvato, scrivi email e password e tocca «Accedi»: si apre la chiusura cassa.' },
          { n: 4, text: 'Password dimenticata? Tocca qui: ti arriva una mail per sceglierne una nuova.' },
        ],
      },
      {
        image: '4_foto.png',
        title: 'Come fare la foto',
        steps: [
          { n: 5, text: 'Tocca «Foto» sotto il totale e inquadra lo scontrino di chiusura del registratore: si devono leggere il totale e i contanti.' },
          { n: 6, text: 'Accanto, lo scontrino di chiusura di ogni POS.' },
          { n: 7, text: 'Tutto nella stessa foto, dritto e ben illuminato, senza riflessi: si devono leggere i totali. Questo esempio lo ritrovi nella pagina con «Guarda un esempio».' },
        ],
      },
      {
        image: '5_dalla_foto.png',
        title: 'Cosa fa da solo il gestionale',
        steps: [
          { n: 8, text: 'Dalla foto legge totale, contanti e ogni POS e li scrive nei campi vuoti («dalla foto»). Controllali con gli scontrini in mano.' },
          { n: 9, text: 'Fa i conti: totale incassato e contanti che devono esserci in cassa. Legge anche l’importo dalle foto di spese e versamento e ricorda il tuo nome per la volta dopo.' },
        ],
      },
      {
        image: '6_scrivi.png',
        title: 'Cosa scrivi tu',
        steps: [
          { n: 10, text: 'Vendite con fattura: scrivile in «+ Fatture». Spese, rimborsi o fatture pagate con i contanti: tocca il tipo, scrivi importo e descrizione, fai la foto (per il rimborso basta il motivo).' },
          { n: 11, text: 'Hai versato in banca? Fai la foto della ricevuta. Se i cedolini sono due, tocca «Ho un altro cedolino di versamento».' },
        ],
      },
      {
        image: '7_controlli.png',
        title: 'Conta i contanti: i controlli',
        steps: [
          { n: 12, text: 'Conta e scrivi il fondo che resta per domani e, nel punto 5, i contanti da versare. Se non c’è altro oltre al fondo, spunta la casella.' },
          { n: 13, text: 'Il gestionale confronta i contanti contati con quelli attesi: verde «quadra», rosso «ammanco» o «eccedenza». Se è rosso riconta; se non torna, scrivi il perché nelle note (diventano obbligatorie). Lo stesso vale per «Somma mezzi di pagamento» nel punto 1. I riquadri gialli sotto i campi (fondo diverso dal solito, POS non chiuso) vanno letti.' },
        ],
      },
      {
        image: '8_conferma.png',
        title: 'Conferma',
        steps: [
          { n: 14, text: 'Tocca «Conferma chiusura». Se manca qualcosa di obbligatorio (foto dello scontrino, fondo, contanti da versare, nota quando non quadra) il gestionale te lo dice e ti porta lì. Se vede qualcosa di strano te lo spiega: a volte puoi confermare lo stesso, a volte ti propone la correzione con un pulsante.' },
          { n: 15, text: 'Non hai finito? «Salva bozza» e riprendi dopo.' },
          { n: 16, text: 'Calendario: verde confermata, arancione bozza, rosso manca, grigio negozio chiuso. Negozio chiuso tutto il giorno? Spunta «Negozio chiuso» in alto e conferma, senza numeri né foto. Dopo la conferma non si cambia più niente: se hai sbagliato tocca «Chiedi riapertura» e scrivi il motivo.' },
          { n: 17, text: 'I conti non tornano e non sai perché? Non lasciare la chiusura in bozza: tocca «Chiedi aiuto», scrivi cosa non ti torna e invia. L\'amministrazione riceve subito i numeri e la foto e ti risponde.' },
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
