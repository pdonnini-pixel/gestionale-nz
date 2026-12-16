// ─────────────────────────────────────────────────────────────────────────────
// NOTE DI CREDITO PIÙ GRANDI DELLA FATTURA: IL CREDITO PASSA ALLE ALTRE
//
// Nello Scadenzario una nota di credito si scala su una fattura selezionata.
// Fino al 16/12/2026 il netto della fattura si fermava a zero e il credito in
// più si perdeva: a Zago, GGZ, due note per 15.752,64 € scalate su una fattura
// da 320,68 davano «Netto bonifico 0,00» e le altre 20 fatture restavano al
// lordo, 15.431,96 € di troppo nel totale da pagare.
//
// Regola (Patrizio, 16/12/2026: «fammi vedere un dato con meno e a forza di
// pagare scala»):
//   1. una nota resta sulla fattura dove è stata spuntata se ci sta: il netto
//      non va sotto zero (a zero esatto sì, è la compensazione di sempre);
//   2. una nota che la porterebbe sotto zero passa INTERA alle altre fatture
//      dello stesso fornitore selezionate a saldo: va sulla più piccola che la
//      contiene restando sopra zero;
//   3. se nessuna fattura la contiene da sola, si divide fra le fatture del
//      fornitore in proporzione al loro netto, sempre lasciando ogni bonifico
//      sopra zero;
//   4. il credito che non trova posto resta sulla nota (avanzo): non si perde e
//      la pagina lo mostra in negativo.
// Nessuna fattura scende a zero per colpa di un riporto: una fattura a zero non
// ha bonifico, non si riconcilia mai e terrebbe la nota bloccata in distinta.
// ─────────────────────────────────────────────────────────────────────────────

const round2 = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100

/** Sotto questo importo un bonifico non si lascia: un riporto non scende oltre. */
export const MINIMO_BONIFICO = 0.01

export interface NotaScalata {
  /** id della nota di credito (payable) */
  id: string
  /** credito ancora disponibile, in positivo */
  credito: number
}

export interface RigaDaPagare {
  id: string
  /** chiave del fornitore: solo fra fatture dello stesso fornitore il credito passa */
  fornitore: string
  /** ordine stabile (scadenza, data, numero): decide dove va un credito a parità */
  ordine: string
  /** importo da pagare prima delle note (residuo a saldo, oppure acconto) */
  base: number
  /** note spuntate su questa fattura, nell'ordine in cui sono state spuntate */
  note: NotaScalata[]
  /** può ricevere credito da altre fatture (solo i saldi, non gli acconti) */
  ricevePortati: boolean
}

export interface UsoNota {
  ncId: string
  importo: number
  /** true se la nota era spuntata su un'altra fattura e il credito è arrivato qui */
  riportata: boolean
  /** fattura dove la nota era spuntata (solo per le riportate) */
  daRigaId?: string
}

export interface EsitoRiga {
  netto: number
  usi: UsoNota[]
  /** credito delle note spuntate qui che non ci stava ed è passato ad altre fatture o è avanzato */
  creditoUscito: number
}

export interface EsitoRiporto {
  righe: Record<string, EsitoRiga>
  /** credito rimasto sulle note perché le fatture selezionate non bastano, per fornitore */
  avanzo: Record<string, number>
}

interface Credito { ncId: string; da: string; residuo: number }

export function distribuisciNoteCredito(righe: RigaDaPagare[]): EsitoRiporto {
  const esito: EsitoRiporto = { righe: {}, avanzo: {} }
  const perFornitore = new Map<string, RigaDaPagare[]>()
  for (const r of righe) {
    const g = perFornitore.get(r.fornitore) || []
    g.push(r)
    perFornitore.set(r.fornitore, g)
  }

  for (const [fornitore, gruppo] of perFornitore) {
    const ordinate = [...gruppo].sort((a, b) => (a.ordine < b.ordine ? -1 : a.ordine > b.ordine ? 1 : a.id < b.id ? -1 : 1))
    const netto = new Map<string, number>()
    const usi = new Map<string, UsoNota[]>()
    const uscito = new Map<string, number>()
    const daRiportare: Credito[] = []

    // 1. ogni nota resta dove è stata spuntata, se ci sta
    for (const r of ordinate) {
      let n = round2(Math.max(0, r.base))
      const u: UsoNota[] = []
      let fuori = 0
      for (const nc of r.note) {
        const c = round2(Math.max(0, nc.credito))
        if (c <= 0) continue
        if (c <= n + 0.005) {
          n = round2(n - c)
          u.push({ ncId: nc.id, importo: c, riportata: false })
        } else {
          daRiportare.push({ ncId: nc.id, da: r.id, residuo: c })
          fuori = round2(fuori + c)
        }
      }
      netto.set(r.id, n)
      usi.set(r.id, u)
      uscito.set(r.id, fuori)
    }

    const riceventi = () => ordinate.filter(r => r.ricevePortati && (netto.get(r.id) || 0) > MINIMO_BONIFICO + 0.005)
    const metti = (rid: string, cr: Credito, importo: number) => {
      const imp = round2(importo)
      if (imp <= 0) return
      netto.set(rid, round2((netto.get(rid) || 0) - imp))
      const lista = usi.get(rid) || []
      const gia = lista.find(x => x.ncId === cr.ncId)
      if (gia) gia.importo = round2(gia.importo + imp)
      else lista.push({ ncId: cr.ncId, importo: imp, riportata: true, daRigaId: cr.da })
      usi.set(rid, lista)
      cr.residuo = round2(cr.residuo - imp)
    }

    // 2. la nota intera sulla fattura più piccola che la contiene restando sopra zero;
    //    prima le note più grandi, che hanno meno posti dove stare
    daRiportare.sort((a, b) => b.residuo - a.residuo)
    for (const cr of daRiportare) {
      const posto = riceventi()
        .filter(r => r.id !== cr.da && (netto.get(r.id) || 0) - cr.residuo >= MINIMO_BONIFICO - 0.005)
        .sort((a, b) => (netto.get(a.id) || 0) - (netto.get(b.id) || 0))[0]
      if (posto) metti(posto.id, cr, cr.residuo)
    }

    // 3. quello che non entra intero si divide in proporzione, sopra zero
    for (const cr of daRiportare) {
      if (cr.residuo <= 0.005) continue
      const dove = riceventi().filter(r => r.id !== cr.da)
      const spazio = (r: RigaDaPagare) => round2((netto.get(r.id) || 0) - MINIMO_BONIFICO)
      const totSpazio = round2(dove.reduce((s, r) => s + spazio(r), 0))
      if (totSpazio <= 0) continue
      const daDividere = Math.min(cr.residuo, totSpazio)
      let resto = round2(daDividere)
      dove.forEach((r, i) => {
        const quota = i === dove.length - 1
          ? Math.min(resto, spazio(r))
          : Math.min(round2(daDividere * spazio(r) / totSpazio), spazio(r), resto)
        if (quota > 0) { metti(r.id, cr, quota); resto = round2(resto - quota) }
      })
    }

    // 4. quello che resta è avanzo della nota
    const avanzo = round2(daRiportare.reduce((s, cr) => s + Math.max(0, cr.residuo), 0))
    if (avanzo > 0.005) esito.avanzo[fornitore] = avanzo

    for (const r of ordinate) {
      esito.righe[r.id] = { netto: netto.get(r.id) || 0, usi: usi.get(r.id) || [], creditoUscito: uscito.get(r.id) || 0 }
    }
  }
  return esito
}

/**
 * Note da legare a una fattura alla conferma della distinta, con l'importo che si
 * scala davvero su di lei. Con il piano ridistribuito (`usi` è un array, anche vuoto)
 * vale solo quello: una fattura che ha ceduto le sue note non ne riceve il legame,
 * altrimenti la riconciliazione consumerebbe il credito su di lei e poi mancherebbe
 * sulla fattura che l'ha ricevuto. Senza piano ridistribuito (`usi` undefined) si
 * torna al legame di sempre, nota per nota con il suo credito pieno.
 */
export function noteDaLegare(
  usi: UsoNota[] | undefined,
  ncIds: string[] | undefined,
  creditoDi: (ncId: string) => number,
): { ncId: string; importo: number }[] {
  const lista = Array.isArray(usi)
    ? usi.map(u => ({ ncId: u.ncId, importo: round2(u.importo) }))
    : (ncIds || []).map(ncId => ({ ncId, importo: round2(creditoDi(ncId)) }))
  return lista.filter(x => x.importo > 0.005)
}
