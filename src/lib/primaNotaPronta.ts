// Riquadro «Pronto per lo studio?» della Prima Nota (Patrizio, 09/12/2026:
// «uno strumento che mi permetta di verificare quali sono ancora i dati
// mancanti per poter mandare allo studio la prima nota»).
//
// Non calcola niente di nuovo: mette in fila, per il periodo a video, quello
// che la pagina sa già (movimenti da chiarire, quadrature, carte, incassi,
// stipendi, pagamenti) e per ogni voce dice se è a posto, se va sistemata
// prima di mandare il file o se è solo da sapere.
//
// Misura su novembre 2026 (NZ e Zago) che ha deciso le voci: movimenti da
// chiarire (NZ 5, Zago 6 per 41.209,04), conti che non quadrano (NZ BCC
// Valdarno 75,91), conti senza saldi (Zago, i PDF BCC non li hanno), cassa
// senza fondo d'apertura, spese di carta senza fattura (NZ 14 su 20),
// incassi senza negozio (NZ 4, Zago 3), disposizioni di stipendi senza buste,
// buste senza pagamento (Zago 3), RiBa provvisorie (Zago 12).
//
// Stato di una voce:
// - 'da_fare': manca un dato che lo studio chiede, e lo si sistema nel gestionale;
// - 'avviso': da sapere o da spiegare allo studio, non blocca l'invio;
// - 'ok': a posto.
// Il file è pronto quando nessuna voce è 'da_fare'.

export type StatoControllo = 'ok' | 'avviso' | 'da_fare'

/** Dove porta il clic sulla voce: la scheda della pagina e, per i movimenti, il filtro per tipo. */
export type DestinazioneControllo =
  | { vista: 'banca'; tipo?: 'da_chiarire' }
  | { vista: 'pagamenti' | 'incassi' | 'dipendenti' | 'carte' }
  | { vista: 'quadratura' }

export type Controllo = {
  chiave: string
  titolo: string
  stato: StatoControllo
  dettaglio: string
  /** Cosa fare, solo se la voce non è a posto. */
  cosaFare?: string
  vai?: DestinazioneControllo
}

export type InputPronta = {
  /** spiegati: quanti hanno già la spiegazione per lo studio scritta in Prima Nota. */
  daChiarire: { n: number; importo: number; spiegati?: number }
  /** Quadratura di ogni conto: nome e stato. */
  conti: Array<{ nome: string; stato: 'quadra' | 'non_quadra' | 'senza_saldi'; differenza: number | null }>
  /** Quadratura del contante; null se nel periodo non c'è nessuna chiusura di cassa. */
  contante: null | { fondoNoto: boolean; differenza: number | null; nChiusure: number }
  /** senzaDocumento: le spese ancora senza fattura né allegato, da nominare nel riquadro. */
  carte: { estratti: number; addebitiAttesi: number; addebitiTrovati: number; spese: number; speseConFattura: number; senzaDocumento?: Array<{ esercente: string; importo: number; data: string }> }
  incassi: { n: number; senzaNegozio: number; importoSenzaNegozio: number }
  stipendi: { flussi: number; flussiSenzaBuste: number; busteSenzaPagamento: number }
  pagamenti: { n: number; senzaRiscontro: number }
}

// Importo all'italiana con il punto delle migliaia sempre (toLocaleString
// it-IT non lo mette sotto i 10.000: «2449,06»).
const eur = (n: number): string => {
  const [int, dec] = Math.abs(n).toFixed(2).split('.')
  return `${n < 0 ? '-' : ''}${int.replace(/\B(?=(\d{3})+(?!\d))/g, '.')},${dec}`
}
const plur = (n: number, uno: string, tanti: string): string => `${n} ${n === 1 ? uno : tanti}`

// Le spese che mancano, per nome: al massimo tre, poi «e altre N».
// Si contano solo quelle da sistemare, mai «su N»: quelle a posto spariscono
// dal conto (Patrizio, 15/12/2026).
const elencoSpese = (xs: Array<{ esercente: string; importo: number; data: string }> | undefined): string => {
  if (!xs || xs.length === 0) return ''
  const nomi = xs.slice(0, 3).map(x => `${x.esercente}, ${eur(x.importo)} € del ${x.data}`)
  return `: ${nomi.join('; ')}${xs.length > 3 ? ` e altre ${xs.length - 3}` : ''}`
}

export function controlliPerLoStudio(x: InputPronta): Controllo[] {
  const out: Controllo[] = []

  const spiegati = Math.min(x.daChiarire.spiegati ?? 0, x.daChiarire.n)
  const aperti = x.daChiarire.n - spiegati
  out.push(x.daChiarire.n === 0
    ? { chiave: 'da_chiarire', titolo: 'Movimenti da chiarire', stato: 'ok', dettaglio: 'Ogni movimento ha il suo tipo.' }
    : aperti === 0
      ? {
          chiave: 'da_chiarire', titolo: 'Movimenti da chiarire', stato: 'avviso',
          dettaglio: `${plur(x.daChiarire.n, 'movimento', 'movimenti')} per ${eur(x.daChiarire.importo)} €, tutti con la spiegazione per lo studio: va nel file, nella causale.`,
          vai: { vista: 'banca', tipo: 'da_chiarire' },
        }
      : {
          chiave: 'da_chiarire', titolo: 'Movimenti da chiarire', stato: 'da_fare',
          dettaglio: `${plur(aperti, 'movimento', 'movimenti')} senza spiegazione${spiegati > 0 ? ` (${spiegati} già ${spiegati === 1 ? 'spiegato' : 'spiegati'})` : ''}, ${eur(x.daChiarire.importo)} € in tutto.`,
          cosaFare: 'Su ogni riga: «Aggancia» se è il pagamento di una fattura (si apre la Riconciliazione su quel movimento), altrimenti «Spiega» e scrivi cos\'è: la spiegazione va nel file per lo studio.',
          vai: { vista: 'banca', tipo: 'da_chiarire' },
        })

  const nonQuadra = x.conti.filter(c => c.stato === 'non_quadra')
  const senzaSaldi = x.conti.filter(c => c.stato === 'senza_saldi')
  if (x.conti.length === 0) {
    out.push({ chiave: 'quadratura', titolo: 'Quadratura dei conti', stato: 'avviso', dettaglio: 'Nessun movimento di banca nel periodo.' })
  } else if (nonQuadra.length > 0) {
    out.push({
      chiave: 'quadratura', titolo: 'Quadratura dei conti', stato: 'da_fare',
      dettaglio: `Non quadra${nonQuadra.length === 1 ? '' : 'no'}: ${nonQuadra.map(c => `${c.nome}${c.differenza != null ? ` (${eur(c.differenza)} €)` : ''}`).join(', ')}.`,
      cosaFare: 'Di solito manca un movimento: aggiorna i movimenti della banca o carica l\'estratto conto, poi ricontrolla.',
      vai: { vista: 'quadratura' },
    })
  } else if (senzaSaldi.length > 0) {
    out.push({
      chiave: 'quadratura', titolo: 'Quadratura dei conti', stato: 'avviso',
      dettaglio: `Senza saldi della banca: ${senzaSaldi.map(c => c.nome).join(', ')}. Gli altri conti quadrano.`,
      cosaFare: 'Lo studio controlla questi conti sull\'estratto conto della banca.',
      vai: { vista: 'quadratura' },
    })
  } else {
    out.push({ chiave: 'quadratura', titolo: 'Quadratura dei conti', stato: 'ok', dettaglio: `${plur(x.conti.length, 'conto quadra', 'conti quadrano')} con la banca.` })
  }

  if (!x.contante) {
    out.push({ chiave: 'contante', titolo: 'Cassa dei negozi', stato: 'avviso', dettaglio: 'Nessuna chiusura di cassa nel periodo: il contante si vede solo dai versamenti in banca.' })
  } else if (!x.contante.fondoNoto) {
    out.push({
      chiave: 'contante', titolo: 'Cassa dei negozi', stato: 'avviso',
      dettaglio: 'Almeno un negozio parte senza fondo cassa noto: la differenza di cassa non si calcola.',
      cosaFare: 'Serve il fondo d\'apertura nella prima chiusura del periodo, o una chiusura nei 7 giorni prima.',
      vai: { vista: 'quadratura' },
    })
  } else if (x.contante.differenza != null && Math.abs(x.contante.differenza) >= 0.005) {
    out.push({
      chiave: 'contante', titolo: 'Cassa dei negozi', stato: 'avviso',
      dettaglio: `Differenza di cassa ${eur(x.contante.differenza)} € su ${plur(x.contante.nChiusure, 'chiusura', 'chiusure')}.`,
      cosaFare: 'Da spiegare allo studio, o da correggere nelle chiusure se è un errore di battitura.',
      vai: { vista: 'quadratura' },
    })
  } else {
    out.push({ chiave: 'contante', titolo: 'Cassa dei negozi', stato: 'ok', dettaglio: `La cassa torna su ${plur(x.contante.nChiusure, 'chiusura', 'chiusure')}.` })
  }

  const speseSenza = Math.max(0, x.carte.spese - x.carte.speseConFattura)
  const addebitiMancanti = Math.max(0, x.carte.addebitiAttesi - x.carte.addebitiTrovati)
  if (x.carte.estratti === 0 && x.carte.spese === 0) {
    out.push({ chiave: 'carte', titolo: 'Carte', stato: 'ok', dettaglio: 'Nessun estratto carta né pagamento con carta di debito nel periodo.' })
  } else if (speseSenza > 0) {
    out.push({
      chiave: 'carte', titolo: 'Carte', stato: 'da_fare',
      dettaglio: `${plur(speseSenza, 'spesa', 'spese')} senza fattura né scontrino${elencoSpese(x.carte.senzaDocumento)}${addebitiMancanti > 0 ? `; ${plur(addebitiMancanti, 'estratto', 'estratti')} ancora senza addebito in banca` : ''}.`,
      cosaFare: 'Nella scheda Carte ogni spesa deve avere la fattura agganciata oppure, con la graffetta, lo scontrino o la ricevuta allegati; se non c\'è niente, il documento va chiesto al fornitore.',
      vai: { vista: 'carte' },
    })
  } else if (addebitiMancanti > 0) {
    out.push({
      chiave: 'carte', titolo: 'Carte', stato: 'avviso',
      dettaglio: `${plur(addebitiMancanti, 'estratto', 'estratti')} ancora senza addebito in banca: di solito arriva il 25 del mese dopo.`,
      vai: { vista: 'carte' },
    })
  } else {
    out.push({ chiave: 'carte', titolo: 'Carte', stato: 'ok', dettaglio: 'Ogni spesa ha la sua fattura o il suo scontrino, e ogni estratto il suo addebito.' })
  }

  out.push(x.incassi.senzaNegozio === 0
    ? { chiave: 'incassi', titolo: 'Incassi per negozio', stato: 'ok', dettaglio: x.incassi.n === 0 ? 'Nessun incasso nel periodo.' : 'Ogni incasso ha il suo negozio.' }
    : {
        chiave: 'incassi', titolo: 'Incassi per negozio', stato: 'da_fare',
        dettaglio: `${plur(x.incassi.senzaNegozio, 'incasso', 'incassi')} senza negozio per ${eur(x.incassi.importoSenzaNegozio)} €.`,
        cosaFare: 'Nella scheda Incassi, sulle righe arancioni «Da attribuire», scegli il negozio dal menu: lo studio registra ogni incasso al suo punto vendita.',
        vai: { vista: 'incassi' },
      })

  if (x.stipendi.flussiSenzaBuste > 0) {
    out.push({
      chiave: 'stipendi', titolo: 'Stipendi', stato: 'da_fare',
      dettaglio: `${plur(x.stipendi.flussiSenzaBuste, 'disposizione', 'disposizioni')} senza buste paga che la spieghino${x.stipendi.busteSenzaPagamento > 0 ? `; ${plur(x.stipendi.busteSenzaPagamento, 'busta', 'buste')} senza pagamento` : ''}.`,
      cosaFare: 'Carica i netti del mese in Dipendenti, Costi & cedolini; se ci sono già, l\'importo va guardato con lo studio paghe.',
      vai: { vista: 'dipendenti' },
    })
  } else if (x.stipendi.busteSenzaPagamento > 0) {
    out.push({
      chiave: 'stipendi', titolo: 'Stipendi', stato: 'avviso',
      dettaglio: `${plur(x.stipendi.busteSenzaPagamento, 'busta', 'buste')} del mese prima senza pagamento in banca nel periodo (contanti, altro conto o pagamento in un altro mese).`,
      vai: { vista: 'dipendenti' },
    })
  } else {
    out.push({ chiave: 'stipendi', titolo: 'Stipendi', stato: 'ok', dettaglio: x.stipendi.flussi === 0 ? 'Nessuna disposizione di stipendi nel periodo.' : 'Ogni disposizione è spiegata dalle buste paga.' })
  }

  out.push(x.pagamenti.senzaRiscontro === 0
    ? { chiave: 'pagamenti', titolo: 'Fatture pagate', stato: 'ok', dettaglio: x.pagamenti.n === 0 ? 'Nessuna fattura pagata nel periodo.' : 'Ogni fattura pagata ha il suo riscontro.' }
    : {
        chiave: 'pagamenti', titolo: 'Fatture pagate', stato: 'avviso',
        dettaglio: `${plur(x.pagamenti.senzaRiscontro, 'fattura segnata pagata', 'fatture segnate pagate')} senza movimento di banca (RiBa provvisorie o pagamenti da agganciare).`,
        cosaFare: 'Le RiBa si chiudono da sole con l\'addebito della banca; le altre si agganciano in Riconciliazione.',
        vai: { vista: 'pagamenti' },
      })

  return out
}

/** Esito complessivo: pronto se nessuna voce è da fare. */
export function esitoPronta(cs: Controllo[]): { pronto: boolean; daFare: number; avvisi: number } {
  const daFare = cs.filter(c => c.stato === 'da_fare').length
  return { pronto: daFare === 0, daFare, avvisi: cs.filter(c => c.stato === 'avviso').length }
}
