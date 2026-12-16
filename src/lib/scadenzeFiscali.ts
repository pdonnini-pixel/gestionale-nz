// Scadenze fiscali e interne: dove vivono e come si riconoscono.
//
// Dal 16/12/2026 (Patrizio: «devono funzionare sempre uguali» su NZ e Zago) una
// scadenza aggiunta dallo Scadenzario con nominativo di tipo «Fiscale» o «Interno»
// si salva in `fiscal_deadlines`, come quelle create dalla pagina Scadenze fiscali,
// e non più in `payables`. Le payables fiscali di prima restano lette dalla pagina
// fiscali in sola lettura (`daScadenzario` in ScadenzeFiscali.tsx).

/** Categorie del nominativo che fanno della scadenza una scadenza fiscale o interna. */
export const CATEGORIE_FISCALI = ['fiscale', 'interno'] as const

export function eCategoriaFiscale(cat: string | null | undefined): boolean {
  return !!cat && (CATEGORIE_FISCALI as readonly string[]).includes(cat.trim().toLowerCase())
}

/** Tipo di scadenza fiscale ricavato dal nome (TARI, IVA, INPS, IMU, altrimenti «altro»). */
export function tipoDaNome(nome: string): string {
  const n = nome.toLowerCase()
  if (/\btari\b/.test(n)) return 'tari'
  if (/\biva\b/.test(n)) return 'iva_periodica'
  if (/\binps\b/.test(n)) return 'inps'
  if (/\bimu\b/.test(n)) return 'imu'
  return 'altro'
}

/** Metodo di pagamento dello Scadenzario → valori della pagina fiscali (f24, bonifico, rid, altro). */
export function metodoFiscale(m: string | null | undefined): string | null {
  const v = (m || '').toLowerCase()
  if (!v) return null
  if (v.includes('f24')) return 'f24'
  if (v.includes('bonifico')) return 'bonifico'
  if (v === 'rid' || v.includes('sdd') || v.includes('addebito')) return 'rid'
  return 'altro'
}

export type RataFiscale = { dueDate: string; amount: number | string }

export type RigaFiscaleNuova = {
  company_id: string
  deadline_type: string
  title: string
  amount: number
  amount_paid: number
  due_date: string
  status: 'pending'
  payment_method: string | null
  notes: string | null
  reminder_date: string
  created_by: string | null
}

function setteGiorniPrima(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d) - 7 * 86400000)
  return t.toISOString().slice(0, 10)
}

/** Una riga di `fiscal_deadlines` per rata, con lo stesso titolo della scadenza. */
export function righeFiscali(p: {
  companyId: string
  nome: string
  numero?: string | null
  rate: RataFiscale[]
  metodo?: string | null
  note?: string | null
  creataDa?: string | null
}): RigaFiscaleNuova[] {
  const base = [p.nome.trim(), (p.numero || '').trim()].filter(Boolean).join(' · ') || 'Scadenza fiscale'
  const n = p.rate.length
  return p.rate.map((r, i) => ({
    company_id: p.companyId,
    deadline_type: tipoDaNome(p.nome),
    title: n > 1 ? `${base} (rata ${i + 1}/${n})` : base,
    amount: Number(r.amount) || 0,
    amount_paid: 0,
    due_date: r.dueDate,
    status: 'pending',
    payment_method: metodoFiscale(p.metodo),
    notes: p.note?.trim() || null,
    reminder_date: setteGiorniPrima(r.dueDate),
    created_by: p.creataDa || null,
  }))
}
