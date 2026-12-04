// Quali righe di distinta sono gia' pagate (Storico distinte).
//
// Una fattura (o una sua rata) puo' finire in piu' distinte: un acconto in una, il
// saldo in un'altra. Il pagato della fattura (`amount_paid`) e' la somma di tutto
// quello che e' uscito, quindi non si puo' confrontare con il solo importo di una
// riga: il 04/12/2026 la riga «saldo» di WOLF GROUP 357 (8.514,16) risultava pagata
// appena creata, perche' l'acconto di novembre (8.514,17) da solo la copriva.
//
// Regola: per ogni fattura le disposizioni si mettono in ordine di data e si
// sommano; una riga e' pagata quando il pagato della fattura arriva alla somma delle
// disposizioni fino a lei compresa. Una fattura «pagato» ha tutte le righe pagate.

export interface RigaDistinta {
  id: string
  amount: number | null
  performed_at: string
  payables: {
    id: string
    gross_amount: number | null
    status: string | null
    amount_paid: number | null
  } | null
}

const TOLLERANZA = 0.005

export function righePagate(righe: RigaDistinta[]): Set<string> {
  const pagate = new Set<string>()
  const perFattura = new Map<string, RigaDistinta[]>()
  for (const r of righe) {
    const pid = r.payables?.id
    if (!pid) continue
    if (!perFattura.has(pid)) perFattura.set(pid, [])
    perFattura.get(pid)!.push(r)
  }
  for (const gruppo of perFattura.values()) {
    gruppo.sort((a, b) => (a.performed_at < b.performed_at ? -1 : a.performed_at > b.performed_at ? 1 : a.id < b.id ? -1 : 1))
    let cumulato = 0
    for (const r of gruppo) {
      const p = r.payables!
      const disposto = Number(r.amount ?? p.gross_amount ?? 0)
      cumulato += disposto
      if (p.status === 'pagato') { pagate.add(r.id); continue }
      const pagato = Number(p.amount_paid ?? 0)
      if (disposto > 0 && pagato >= cumulato - TOLLERANZA) pagate.add(r.id)
    }
  }
  return pagate
}
