// Quadratura della chiusura di cassa con i numeri della foto.
//
// Il conto è uno solo: i contanti veri sono il corrispettivo, più le fatture,
// meno quello che è passato dal POS e dagli altri mezzi. Il corrispettivo lo
// dice il registratore, il POS il suo scontrino: due fonti indipendenti.
//
// Quando il totale scritto supera il corrispettivo ma il POS è giusto, le
// spiegazioni possibili sono due, e decide il cassetto:
//   - i contanti scritti sono quelli stampati dal registratore, che a volte
//     conta anche gli annulli: allora il conteggio del cassetto (fondo e da
//     versare) è sotto di quella cifra, e si propone di riscrivere totale e
//     contanti (`proposta`);
//   - il cassetto torna al centesimo con i contanti scritti: i soldi ci sono,
//     quindi è entrata una vendita che il registratore non ha fiscalizzato
//     (Valdichiana, 20/12/2026: 92,96 € pagati con Bancomat alle 19:40, lo
//     scontrino non è uscito per la carta finita e MODA l'ha messo fra gli
//     annulli). Allora non si tocca niente e si chiede alla cassiera di
//     segnarla come vendita senza scontrino fiscale (`senzaScontrino`).
// Fino al 21/12/2026 sera il riquadro proponeva sempre la prima: a Valdichiana
// avrebbe fatto scrivere 1.391,94 € di contanti con 1.484,90 € nel cassetto.
//
// Qui si fa solo il conto e si propone: i contanti li conta la cassiera, e il
// gestionale non li riscrive mai da solo.

const r2 = (n: number) => Math.round(n * 100) / 100

/** Fino a un euro fra scritto e foto si può sbagliare (come TOTALE_FOTO_TOLLERANZA). */
const TOLLERANZA = 1

export type VoceQuadratura = 'corrispettivo' | 'pos' | 'contanti'

export interface RigaQuadratura {
  voce: VoceQuadratura
  /** Quanto dice la foto (per i contanti: quanto risulta dal conto). null se la foto non lo dice. */
  foto: number | null
  /** Quanto è scritto nella chiusura. */
  scritto: number
  /** scritto − foto; null se la foto non lo dice. */
  differenza: number | null
  ok: boolean
}

export interface QuadraturaFotoInput {
  isClosedDay: boolean
  /** Corrispettivo letto dalla foto (corrispettivoDaFoto). */
  photoTotal: number | null
  /** Contanti stampati dal registratore (`cash` della foto). */
  photoRtCash: number | null
  /** Annulli letti dalla foto. */
  photoCancellations: number | null
  /** Storni stampati sugli scontrini POS (`pos_refunds`), se letti. */
  photoPosRefunds: number | null
  /** Somma delle chiusure POS lette dalla foto; null se nella foto non ci sono scontrini POS. */
  posFromPhoto: number | null
  /** Totale corrispettivi scritto (null se vuoto). */
  totalTyped: number | null
  /** Righe POS scritte (senza pay by link). */
  posTyped: number
  /** Riga Contanti scritta. */
  cashTyped: number
  /** Altri mezzi che contano nel totale e non passano dal POS della foto (bonifico, pay by link). */
  otherTyped: number
  /** Fatture del giorno (si sommano al corrispettivo). */
  invoicesTotal: number
  /** La lettura della foto è sicura («letta»): solo allora si propone una correzione. */
  fotoCerta: boolean
  /** Conteggio del cassetto meno contanti attesi con le righe scritte (null se non ancora contato). */
  cashDifference: number | null
  /** Vendite senza scontrino fiscale già segnate dalla cassiera (0 o null se nessuna). */
  senzaScontrinoSegnate?: number | null
}

export interface PropostaContanti {
  /** Totale corrispettivi da scrivere. */
  total: number
  /** Contanti da scrivere. */
  cash: number
  /** Contanti scritti − contanti attesi: quanto il registratore conta come contanti in più. */
  gap: number
  /** Contanti stampati dal registratore, se letti. */
  rtCash: number | null
  /** Annulli del registratore. */
  annulli: number | null
  /** Storni del POS, se letti. */
  storniPos: number | null
}

export interface QuadraturaFoto {
  righe: RigaQuadratura[]
  /** Corrispettivo + fatture − POS − altri mezzi. */
  contantiAttesi: number
  /** Tutte le righe che la foto può controllare tornano. */
  tuttoTorna: boolean
  /** Totale e contanti da proporre quando il POS è giusto e il cassetto conferma i contanti più bassi. */
  proposta: PropostaContanti | null
  /** Importo da proporre come vendita senza scontrino fiscale: POS e cassetto tornano, il totale supera il corrispettivo. */
  senzaScontrino: number | null
}

/** null quando non c'è niente da controllare: negozio chiuso, foto non letta o senza chiusure POS. */
export function quadraturaDaFoto(i: QuadraturaFotoInput): QuadraturaFoto | null {
  if (i.isClosedDay || i.photoTotal == null) return null
  const scrittoTot = i.totalTyped ?? 0
  // Una vendita senza scontrino fiscale già segnata è incasso vero: si somma al corrispettivo.
  const segnate = i.senzaScontrinoSegnate != null && i.senzaScontrinoSegnate > 0 ? r2(i.senzaScontrinoSegnate) : 0
  const fiscalePiuSegnate = r2(i.photoTotal + segnate)
  const posBase = i.posFromPhoto ?? null
  // I contanti si controllano solo se la foto ha le chiusure POS: senza, il
  // riquadro non ha niente da dire che il totale non dica già.
  if (posBase == null) return null
  // Se il totale scritto è quello della foto (entro la tolleranza), i contanti
  // partono dal totale scritto: un centesimo di arrotondamento non diventa rosso.
  const totOk = Math.abs(scrittoTot - fiscalePiuSegnate) <= TOLLERANZA
  const base = totOk ? scrittoTot : fiscalePiuSegnate
  const contantiAttesi = r2(base + i.invoicesTotal - posBase - i.otherTyped)

  const riga = (voce: VoceQuadratura, foto: number | null, scritto: number, tolleranza: number): RigaQuadratura => {
    const differenza = foto == null ? null : r2(scritto - foto)
    return { voce, foto, scritto: r2(scritto), differenza, ok: differenza == null || Math.abs(differenza) <= tolleranza }
  }
  const righe = [
    riga('corrispettivo', fiscalePiuSegnate, scrittoTot, TOLLERANZA),
    riga('pos', r2(posBase), i.posTyped, 0.005),
    riga('contanti', contantiAttesi >= 0 ? contantiAttesi : null, i.cashTyped, 0.005),
  ]
  const tuttoTorna = righe.every((r) => r.ok)

  // Proposta: il POS scritto è quello della foto, il totale no, e il cassetto
  // conferma i contanti più bassi (il conteggio è sotto esattamente di quella
  // cifra). Senza conteggio, o con il cassetto che torna, non si propone.
  let proposta: PropostaContanti | null = null
  let senzaScontrino: number | null = null
  const posOk = righe[1].foto != null && righe[1].ok
  const totDiverso = !righe[0].ok
  const gap = r2(i.cashTyped - contantiAttesi)
  const cassettoTorna = i.cashDifference != null && Math.abs(i.cashDifference) < 0.005
  const cassettoConfermaGap = i.cashDifference != null && Math.abs(i.cashDifference + gap) < 0.005
  if (i.fotoCerta && posOk && totDiverso && contantiAttesi >= 0 && Math.abs(gap) >= 0.01 && cassettoConfermaGap) {
    proposta = {
      total: r2(i.photoTotal),
      cash: contantiAttesi,
      gap,
      rtCash: i.photoRtCash,
      annulli: i.photoCancellations != null && i.photoCancellations > 0 ? r2(i.photoCancellations) : null,
      storniPos: i.photoPosRefunds != null && i.photoPosRefunds > 0 ? r2(i.photoPosRefunds) : null,
    }
  }
  // Vendita senza scontrino fiscale: POS giusto, pagamenti uguali al totale,
  // cassetto al centesimo, totale sopra il corrispettivo. I soldi ci sono.
  const pagamentiTornano = Math.abs(scrittoTot + i.invoicesTotal - (i.posTyped + i.cashTyped + i.otherTyped)) < 0.005
  const sopra = r2(scrittoTot - fiscalePiuSegnate)
  if (i.fotoCerta && posOk && totDiverso && sopra > 0 && pagamentiTornano && cassettoTorna) {
    senzaScontrino = r2(scrittoTot - i.photoTotal)
  }
  return { righe, contantiAttesi, tuttoTorna, proposta, senzaScontrino }
}

/** Nota da aggiungere quando la cassiera accetta la proposta. */
export function propostaContantiNota(p: PropostaContanti): string {
  const euro = (n: number) => n.toFixed(2).replace('.', ',')
  const perche = p.annulli != null
    ? `il registratore conta nei pagamenti anche gli annulli (${euro(p.annulli)} €)${p.storniPos != null ? `, già stornati sul POS (${euro(p.storniPos)} €)` : ''}`
    : 'il registratore divide i pagamenti diversamente dal POS'
  return `Totale riportato al corrispettivo dello scontrino (${euro(p.total)} €) e contanti a ${euro(p.cash)} € (corrispettivo meno POS): ${perche}. I contanti del registratore erano ${euro(p.gap)} € in più.`
}

/** Nota da aggiungere quando la cassiera segna la vendita senza scontrino fiscale. */
export function senzaScontrinoNota(importo: number): string {
  const euro = (n: number) => n.toFixed(2).replace('.', ',')
  return `Vendita di ${euro(importo)} € pagata ma senza scontrino fiscale (per esempio carta finita o scontrino non battuto): i soldi sono nei pagamenti, va regolarizzata con lo studio.`
}
