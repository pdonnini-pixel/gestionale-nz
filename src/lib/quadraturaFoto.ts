// Quadratura della chiusura di cassa con i numeri della foto.
//
// Nata da Valdichiana, 20/12/2026. Lo scontrino di chiusura del registratore
// dice vendite 11.116,55, annulli 115,52, corrispettivo 11.001,03; divide però
// i pagamenti contando anche l'annullato: contanti 1.484,90 ed elettronico
// 9.631,65. La chiusura del POS dice 9.609,09 netti (storni 115,52). La
// cassiera ha scritto il POS giusto, i contanti del registratore e come totale
// la loro somma, 11.093,99. La pagina le diceva solo «il totale non è quello
// della foto»: se scriveva 11.001,03 la giornata non quadrava più di 92,96 €,
// e nessuno le diceva dove. Si è fermata e la chiusura è rimasta in bozza.
//
// Il conto che mancava è uno solo: i contanti veri sono il corrispettivo, più
// le fatture, meno quello che è passato dal POS e dagli altri mezzi. Il
// corrispettivo lo dice il registratore, il POS il suo scontrino: due fonti
// indipendenti. I contanti stampati dal registratore invece possono sbagliare
// (annulli contati nei pagamenti, una carta battuta come contanti).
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
  /** Totale e contanti da proporre quando il POS è giusto e il resto no. */
  proposta: PropostaContanti | null
}

/** null quando non c'è niente da controllare: negozio chiuso, foto non letta o senza chiusure POS. */
export function quadraturaDaFoto(i: QuadraturaFotoInput): QuadraturaFoto | null {
  if (i.isClosedDay || i.photoTotal == null) return null
  const scrittoTot = i.totalTyped ?? 0
  const posBase = i.posFromPhoto ?? null
  // I contanti si controllano solo se la foto ha le chiusure POS: senza, il
  // riquadro non ha niente da dire che il totale non dica già.
  if (posBase == null) return null
  // Se il totale scritto è quello della foto (entro la tolleranza), i contanti
  // partono dal totale scritto: un centesimo di arrotondamento non diventa rosso.
  const totOk = Math.abs(scrittoTot - i.photoTotal) <= TOLLERANZA
  const base = totOk ? scrittoTot : i.photoTotal
  const contantiAttesi = r2(base + i.invoicesTotal - posBase - i.otherTyped)

  const riga = (voce: VoceQuadratura, foto: number | null, scritto: number, tolleranza: number): RigaQuadratura => {
    const differenza = foto == null ? null : r2(scritto - foto)
    return { voce, foto, scritto: r2(scritto), differenza, ok: differenza == null || Math.abs(differenza) <= tolleranza }
  }
  const righe = [
    riga('corrispettivo', r2(i.photoTotal), scrittoTot, TOLLERANZA),
    riga('pos', r2(posBase), i.posTyped, 0.005),
    riga('contanti', contantiAttesi >= 0 ? contantiAttesi : null, i.cashTyped, 0.005),
  ]
  const tuttoTorna = righe.every((r) => r.ok)

  // Proposta: il POS scritto è quello della foto, il totale no. Allora il
  // corrispettivo è quello della foto e i contanti sono quelli che restano.
  let proposta: PropostaContanti | null = null
  const posOk = righe[1].foto != null && righe[1].ok
  const totDiverso = !righe[0].ok
  if (i.fotoCerta && posOk && totDiverso && contantiAttesi >= 0 && Math.abs(i.cashTyped - contantiAttesi) >= 0.01) {
    proposta = {
      total: r2(i.photoTotal),
      cash: contantiAttesi,
      gap: r2(i.cashTyped - contantiAttesi),
      rtCash: i.photoRtCash,
      annulli: i.photoCancellations != null && i.photoCancellations > 0 ? r2(i.photoCancellations) : null,
      storniPos: i.photoPosRefunds != null && i.photoPosRefunds > 0 ? r2(i.photoPosRefunds) : null,
    }
  }
  return { righe, contantiAttesi, tuttoTorna, proposta }
}

/** Nota da aggiungere quando la cassiera accetta la proposta. */
export function propostaContantiNota(p: PropostaContanti): string {
  const euro = (n: number) => n.toFixed(2).replace('.', ',')
  const perche = p.annulli != null
    ? `il registratore conta nei pagamenti anche gli annulli (${euro(p.annulli)} €)${p.storniPos != null ? `, già stornati sul POS (${euro(p.storniPos)} €)` : ''}`
    : 'il registratore divide i pagamenti diversamente dal POS'
  return `Totale riportato al corrispettivo dello scontrino (${euro(p.total)} €) e contanti a ${euro(p.cash)} € (corrispettivo meno POS): ${perche}. I contanti del registratore erano ${euro(p.gap)} € in più.`
}
