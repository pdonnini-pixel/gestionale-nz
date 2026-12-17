// Anno proiettato di Budget & Controllo: un solo calcolo per la pagina Budget & Controllo e per la
// Relazione ai soci (Patrizio, 09/12/2026: «il risultato è quello di Budget & Controllo, e la relazione
// deve essere dinamica: se la chiedo domani mi dà i numeri aggiornati»).
// Le funzioni qui sotto sono state spostate da src/pages/BudgetControl.tsx senza cambiarle;
// annoProiettatoAzienda rifà la vista «Tutti» del Confronto (negozi più Sede) dai dati del database.

/**
 * Distribuisce un importo annuale su 12 mesi in modo che la SOMMA dei 12 mesi
 * sia ESATTAMENTE uguale all'annuale (al centesimo). Risolve il bug di
 * arrotondamento: 149.000 / 12 = 12.416,67 → ×12 = 149.004.
 * Lavora in centesimi (la colonna budget_amount è numeric(14,2)) e assegna il
 * resto ai primi mesi, gestendo anche importi negativi (rettifiche).
 * (Patrizio 01/06/2026)
 */
export function splitMonthly(annual: number): number[] {
  const cents = Math.round((annual || 0) * 100)
  const base = Math.trunc(cents / 12)
  const rem = cents - base * 12 // può essere negativo
  const step = rem >= 0 ? 1 : -1
  const r = Math.abs(rem)
  return Array.from({ length: 12 }, (_, i) => (base + (i < r ? step : 0)) / 100)
}

export function getCodeLevel(code: string | null | undefined) {
  if (!code) return 0
  const len = code.replace(/\s/g, '').length
  if (len <= 2) return 0; if (len <= 4) return 1; if (len <= 6) return 2; return 3
}

export type TreeRow = { code: string; description?: string; amount?: number; level: number; [key: string]: unknown }
export type TreeNodeT = TreeRow & { children: TreeNodeT[] }

export function buildTree(rows: TreeRow[] | null | undefined): TreeNodeT[] {
  if (!rows || !rows.length) return []
  // Gerarchia PREFIX-BASED (non piu adiacenza per livello).
  // Bug fix (ticket 01/06/2026): con sort_order non perfettamente ordinato i
  // sottoconti finivano sotto il conto sbagliato (es. 630336 del mastro 6303
  // assegnato a "Viaggi e Trasferte" 6305), gonfiando il totale. Ora ogni nodo
  // viene agganciato al nodo esistente il cui codice e il prefisso piu lungo,
  // a prescindere dall'ordine: 6305 contiene SOLO i codici che iniziano per 6305.
  const norm = (c: string | null | undefined) => (c || '').replace(/\s/g, '')
  const nodes: TreeNodeT[] = rows.map(row => ({ ...row, children: [] }))
  const byCode = new Map<string, TreeNodeT>()
  nodes.forEach(n => { const k = norm(n.code); if (k && !byCode.has(k)) byCode.set(k, n) })
  const tree: TreeNodeT[] = []
  for (const node of nodes) {
    const nc = norm(node.code)
    let parent: TreeNodeT | null = null
    for (let l = nc.length - 1; l >= 1; l--) {
      const cand = byCode.get(nc.slice(0, l))
      if (cand && cand !== node) { parent = cand; break }
    }
    if (parent) parent.children.push(node); else tree.push(node)
  }
  return tree
}

// ─── ANNO PROIETTATO PER VOCE (Patrizio, 20/11/2026) ───
// Mese per mese: il consuntivo dove c'è (diverso da zero), il preventivo dove manca.
// Se una voce non ha nessun consuntivo mensile vale il consuntivo annuale, se c'è, altrimenti
// il preventivo annuale. Se ha consuntivi mensili ma non il preventivo del mese, il preventivo
// annuale si divide in dodici (splitMonthly). Le rettifiche si sommano a parte.
export function proiezionePerVoce(
  codes: string[],
  prevAnnual: Record<string, number>,
  prevMonthly: Record<string, number[]> | undefined,
  consMonthly: Record<string, number[]> | undefined,
  consAnnual: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {}
  for (const code of codes) {
    const cm = consMonthly?.[code]
    const haMesi = !!cm && cm.some(v => typeof v === 'number' && v !== 0)
    if (!haMesi) {
      const ca = consAnnual[code]
      out[code] = (typeof ca === 'number' && ca !== 0) ? ca : (prevAnnual[code] || 0)
      continue
    }
    const pmRaw = prevMonthly?.[code]
    // Una riga mensile tutta a zero vale come assente (la tabella in quel caso mostra
    // il preventivo annuale): si spalma l'annuale.
    const pm = pmRaw && pmRaw.some(v => typeof v === 'number' && v !== 0) ? pmRaw : undefined
    const spalmato = pm ? null : splitMonthly(prevAnnual[code] || 0)
    let t = 0
    for (let i = 0; i < 12; i++) {
      const c = cm![i]
      t += (typeof c === 'number' && c !== 0) ? c : (pm ? (pm[i] || 0) : spalmato![i])
    }
    out[code] = t
  }
  return out
}
// Dati di un centro per l'anno proiettato. Nella vista «Tutti» la proiezione si fa centro per
// centro e poi si somma: sommando prima i mesi, il consuntivo di un negozio nascondeva il
// preventivo di un altro sulla stessa voce (revisore, 20/11/2026).
export type FonteProiezione = {
  prevAnnual: Record<string, number>
  prevMonthly: Record<string, number[]>
  consMonthly: Record<string, number[]>
  consAnnual: Record<string, number>
}
export function proiezioneCentri(codes: string[], fonti: FonteProiezione[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const f of fonti) {
    const p = proiezionePerVoce(codes, f.prevAnnual, f.prevMonthly, f.consMonthly, f.consAnnual)
    for (const [k, v] of Object.entries(p)) if (v !== 0) out[k] = (out[k] || 0) + v
  }
  return out
}
export function leafCodes(tree: TreeNodeT[]): string[] {
  const out: string[] = []
  const walk = (ns: TreeNodeT[]) => ns.forEach(n => { if (n.children?.length) walk(n.children); else out.push(n.code) })
  walk(tree)
  return out
}

// ─── AZIENDA INTERA, DAI DATI DEL DATABASE ───────────────────────────────────

export interface CentroCostoRaw { code: string; role?: string | null; is_active?: boolean | null }
export interface ContoRaw { code: string; level?: number | null; is_revenue?: boolean | null }
export interface VocePreventivoRaw {
  cost_center?: string | null; account_code?: string | null; month?: number | null
  budget_amount?: number | string | null; is_approved?: boolean | null; unlocked_at?: string | null
}
export interface VoceConfrontoRaw {
  cost_center?: string | null; account_code?: string | null; month?: number | null; entry_type?: string | null
  amount?: number | string | null; rettifica_amount?: number | string | null
}
export interface AnnoProiettato {
  ricavi: number; costi: number
  anteImposte: number; imposte: number; risultato: number
  /** ultimo mese (1-12) con incassi veri nel Confronto, 0 se nessuno */
  meseConsuntivo: number
  /** centri sommati: Sede (se c'è) e negozi */
  centri: string[]
}

type Mappa = Record<string, Record<string, number>>
type MappaMesi = Record<string, Record<string, number[]>>
const RETTIFICA_BILANCIO = 'rettifica_bilancio'
/** Stesso codice della vista «Tutti» di Budget & Controllo, usato per la rettifica d'azienda. */
export const CODICE_TUTTI = '__all_outlets__'
const num = (v: unknown) => Number(v) || 0

/**
 * Risultato dell'anno proiettato per l'azienda intera, come la casella «Anno proiettato» della vista
 * «Tutti» nel Confronto di Budget & Controllo: centro per centro, mese per mese il consuntivo dove c'è
 * e il preventivo dove manca, più le rettifiche (dei centri e d'azienda), meno le imposte dell'anno.
 * `soloApprovati`: chi non approva i budget vede solo i centri il cui preventivo non è in bozza.
 */
export function annoProiettatoAzienda(args: {
  centriCosto: CentroCostoRaw[]
  conti: ContoRaw[]
  preventivo: VocePreventivoRaw[]
  confronto: VoceConfrontoRaw[]
  imposte: number
  soloApprovati?: boolean
}): AnnoProiettato | null {
  const { centriCosto, conti, preventivo, confronto, imposte, soloApprovati } = args
  // Senza un preventivo non c'è un anno da proiettare: con i soli ricavi del consuntivo il «risultato»
  // sarebbe uguale ai ricavi (Zago 2026, 16/12/2026: +332.629 senza un euro di costi).
  if (!preventivo.some(e => !!e.cost_center && e.cost_center !== RETTIFICA_BILANCIO)) return null
  const attivi = centriCosto.filter(c => c.is_active !== false)
  const hq = attivi.find(c => c.role === 'hq') || attivi.find(c => c.code === 'sede_magazzino')
  const negozi = attivi.filter(c => c.role !== 'hq' && c.role !== 'non_operational' && c.code !== 'sede' && c !== hq)

  // stato del preventivo per centro (approvato o sbloccato = non in bozza)
  const nonBozza = new Set<string>()
  for (const e of preventivo) {
    const cc = e.cost_center || ''
    if (cc && cc !== RETTIFICA_BILANCIO && (e.is_approved === true || !!e.unlocked_at)) nonBozza.add(cc)
  }
  const visibile = (code: string) => !soloApprovati || nonBozza.has(code)
  const centri = [...(hq && visibile(hq.code) ? [hq.code] : []), ...negozi.filter(c => visibile(c.code)).map(c => c.code)]
  if (!centri.length) return null

  // albero dei conti (foglie per costi e ricavi)
  const righe = (ricavo: boolean): TreeRow[] => conti.filter(c => !!c.is_revenue === ricavo)
    .map(c => ({ code: c.code, level: c.level ?? getCodeLevel(c.code) }))
  const foglieC = leafCodes(buildTree(righe(false)))
  const foglieR = leafCodes(buildTree(righe(true)))
  const costCodes = new Set(conti.filter(c => !c.is_revenue).map(c => c.code))

  // preventivo annuale per centro e voce (bpEdits)
  const bp: Mappa = {}
  for (const e of preventivo) {
    const cc = e.cost_center || 'all', ac = e.account_code
    if (cc === RETTIFICA_BILANCIO || !ac) continue
    ;(bp[cc] ||= {})[ac] = (bp[cc][ac] || 0) + num(e.budget_amount)
  }
  // preventivo mensile dei costi da budget_entries (prevMonthlyBE), rispalmato se l'annuale non torna
  const prevBE: MappaMesi = {}
  for (const e of preventivo) {
    const cc = e.cost_center || 'all', ac = e.account_code, m = num(e.month)
    if (cc === RETTIFICA_BILANCIO || !ac || !costCodes.has(ac) || m < 1 || m > 12) continue
    const arr = ((prevBE[cc] ||= {})[ac] ||= Array(12).fill(0) as number[])
    arr[m - 1] += num(e.budget_amount)
  }
  for (const [cc, voci] of Object.entries(bp)) for (const [ac, amt] of Object.entries(voci)) {
    if (!costCodes.has(ac)) continue
    const arr = prevBE[cc]?.[ac]
    const s = arr ? arr.reduce((a, b) => a + b, 0) : 0
    if (Math.abs(s - amt) > 0.005) (prevBE[cc] ||= {})[ac] = splitMonthly(amt)
  }

  // budget_confronto
  const consAnn: Mappa = {}, rettAnn: Mappa = {}
  const prevMan: MappaMesi = {}, revM: MappaMesi = {}, consM: MappaMesi = {}, rettM: MappaMesi = {}
  let meseConsuntivo = 0
  const metti = (dst: MappaMesi, cc: string, ac: string, m: number, v: number) => {
    ((dst[cc] ||= {})[ac] ||= Array(12).fill(0) as number[])[m - 1] = v
  }
  for (const r of confronto) {
    const cc = r.cost_center, ac = r.account_code
    if (!cc || !ac) continue
    const amt = num(r.amount), m = num(r.month)
    if (r.entry_type === 'consuntivo' && m === 0) (consAnn[cc] ||= {})[ac] = amt
    else if (r.entry_type === 'rettifica' && m === 0) (rettAnn[cc] ||= {})[ac] = r.rettifica_amount != null ? num(r.rettifica_amount) : amt
    else if (m >= 1 && m <= 12) {
      if (r.entry_type === 'prev_monthly') metti(prevMan, cc, ac, m, amt)
      else if (r.entry_type === 'rev_monthly') metti(revM, cc, ac, m, amt)
      else if (r.entry_type === 'cons_monthly') { metti(consM, cc, ac, m, amt); if (amt !== 0 && centri.includes(cc)) meseConsuntivo = Math.max(meseConsuntivo, m) }
      else if (r.entry_type === 'rett_monthly') metti(rettM, cc, ac, m, r.rettifica_amount != null ? num(r.rettifica_amount) : amt)
    }
  }

  const prevMensile = (cc: string): Record<string, number[]> => {
    const be = prevBE[cc] || {}, man = prevMan[cc] || {}
    const out: Record<string, number[]> = {}
    for (const code of new Set([...Object.keys(be), ...Object.keys(man)])) {
      out[code] = Array.from({ length: 12 }, (_, i) => {
        const v = man[code]?.[i]
        return (typeof v === 'number' && v !== 0) ? v : (be[code]?.[i] || 0)
      })
    }
    return out
  }
  const rettifica = (cc: string): Record<string, number> => {
    const out: Record<string, number> = {}
    for (const [ac, arr] of Object.entries(rettM[cc] || {})) {
      const s = arr.reduce((a, v) => a + v, 0)
      if (s !== 0) out[ac] = s
    }
    for (const [ac, v] of Object.entries(rettAnn[cc] || {})) if (v !== 0) out[ac] = v
    return out
  }
  const fonte = (cc: string): FonteProiezione => {
    const prevAnnual: Record<string, number> = { ...(bp[cc] || {}) }
    for (const [code, arr] of Object.entries(revM[cc] || {})) {
      const t = arr.reduce((a, v) => a + v, 0)
      if (t !== 0) prevAnnual[code] = t
    }
    return { prevAnnual, prevMonthly: { ...prevMensile(cc), ...(revM[cc] || {}) }, consMonthly: consM[cc] || {}, consAnnual: consAnn[cc] || {} }
  }

  // rettifiche: dei centri, più quella d'azienda scritta nella vista «Tutti»
  const rett: Record<string, number> = {}
  for (const cc of centri) for (const [ac, v] of Object.entries(rettifica(cc))) rett[ac] = (rett[ac] || 0) + v
  for (const [ac, v] of Object.entries(rettAnn[CODICE_TUTTI] || {})) if (v !== 0) rett[ac] = (rett[ac] || 0) + v
  const sommaFoglie = (codes: string[], m: Record<string, number>) => codes.reduce((t, c) => t + (m[c] || 0), 0)

  const fonti = centri.map(fonte)
  const costi = Object.values(proiezioneCentri(foglieC, fonti)).reduce((a, b) => a + b, 0) + sommaFoglie(foglieC, rett)
  const ricavi = Object.values(proiezioneCentri(foglieR, fonti)).reduce((a, b) => a + b, 0) + sommaFoglie(foglieR, rett)
  const anteImposte = ricavi - costi
  return { ricavi, costi, anteImposte, imposte: imposte || 0, risultato: anteImposte - (imposte || 0), meseConsuntivo, centri }
}
