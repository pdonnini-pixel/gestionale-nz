#!/usr/bin/env node
/**
 * Rigenera le schermate e il PDF di una guida passo passo
 * (src/data/guideTutorials.ts → public/guide/<id>/).
 *
 * Apre il gestionale VERO (dev server locale) con un backend Supabase FINTO:
 * ogni chiamata a https://mock.supabase.co è intercettata e riceve dati
 * inventati. Niente login vero, nessun dato dei tenant: il repo è pubblico e
 * le guide le vedono tutti e 3 i tenant.
 *
 * Uso (da root del repo):
 *   1. VITE_SUPABASE_URL=https://mock.supabase.co VITE_SUPABASE_ANON_KEY=x npx vite --port 5173
 *   2. node tools/guide-tutorials/capture.mjs fatture-moda-xml
 *
 * Playwright non è una dipendenza del progetto: se non è risolvibile da qui,
 * indica il modulo con PLAYWRIGHT_MODULE=/percorso/playwright/index.mjs e, se
 * serve, il browser con CHROMIUM_PATH.
 */

import { mkdirSync, writeFileSync, readFileSync, mkdtempSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import * as XLSX from 'xlsx'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..')
const BASE = process.env.APP_URL || 'http://localhost:5173'
const id = process.argv[2]
if (!id) { console.error('Uso: node tools/guide-tutorials/capture.mjs <id-guida>'); process.exit(1) }

// Le definizioni (titoli e passi) sono le stesse mostrate nel pannello «?».
const { GUIDE_TUTORIALS } = await import(pathToFileURL(join(ROOT, 'src/data/guideTutorials.ts')).href)
const tutorial = GUIDE_TUTORIALS.find((t) => t.id === id)
if (!tutorial) { console.error(`Guida «${id}» non trovata in src/data/guideTutorials.ts`); process.exit(1) }
const OUT = join(ROOT, 'public', 'guide', id)
mkdirSync(OUT, { recursive: true })

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright')

// ─── Dati inventati ──────────────────────────────────────────────────────
const UID = '11111111-1111-1111-1111-111111111111'
const CID = '22222222-2222-2222-2222-222222222222'
const AZIENDA = { nome: 'Azienda Esempio', ragione: 'AZIENDA ESEMPIO S.R.L.', piva: '12345678901' }
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const exp = Math.floor(Date.now() / 1000) + 86400
const jwt = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: UID, exp, role: 'authenticated', aud: 'authenticated' })}.firma-finta`
const user = { id: UID, aud: 'authenticated', role: 'authenticated', email: 'utente@esempio.it', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' }
const session = { access_token: jwt, refresh_token: 'finto', token_type: 'bearer', expires_in: 86400, expires_at: exp, user }

function baseTables() {
  return {
    user_profiles: [{ id: UID, company_id: CID, role: 'contabile', first_name: 'Utente', last_name: 'Esempio', email: user.email, is_active: true }],
    companies: [{ id: CID, name: AZIENDA.nome, vat_number: AZIENDA.piva, pec: null, sdi_code: null, point_of_sale_label: 'Negozio' }],
    company_settings: [{ ragione_sociale: AZIENDA.ragione, partita_iva: AZIENDA.piva, sede_indirizzo: 'Via Roma 1', sede_cap: '50100', sede_comune: 'FIRENZE', sede_provincia: 'FI', regime_fiscale: 'RF01' }],
  }
}

// Backend PostgREST/Auth finto: tabelle in memoria, insert accodati.
function mockBackend(tables, onInsert = {}) {
  return async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = url.pathname
    const json = (body, status = 200, headers = {}) => route.fulfill({
      status, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'content-range': '0-0/0', ...headers },
      body: JSON.stringify(body),
    })
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (p.startsWith('/auth/v1/user')) return json(user)
    if (p.startsWith('/auth/v1/')) return json(session)
    if (p.startsWith('/rest/v1/rpc/get_or_associate_tenant_company')) return json(CID)
    if (p.startsWith('/rest/v1/rpc/')) return json(null)
    if (p.startsWith('/rest/v1/')) {
      const t = p.slice('/rest/v1/'.length)
      if (req.method() === 'POST') {
        const rows = JSON.parse(req.postData() || '[]')
        onInsert[t]?.(Array.isArray(rows) ? rows : [rows], tables)
        return json([], 201)
      }
      let rows = tables[t] ?? []
      const order = url.searchParams.get('order')
      if (order) {
        const [col, dir] = order.split(',')[0].split('.')
        rows = [...rows].sort((a, b) => (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1))
      }
      const lim = parseInt(url.searchParams.get('limit') || '', 10)
      if (lim > 0) rows = rows.slice(0, lim)
      if ((req.headers()['accept'] || '').includes('vnd.pgrst.object')) {
        return rows.length ? json(rows[0]) : json({ code: 'PGRST116', message: 'no rows' }, 406)
      }
      return json(rows, 200, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` })
    }
    if (p.startsWith('/functions/v1/')) return json({})
    if (p.startsWith('/storage/v1/')) return json({ Key: 'finto', path: 'finto' })
    return json({})
  }
}

// Backend più completo (scenario con `db: true`): filtri PostgREST (eq, neq, lt,
// lte, gt, gte, is, in, not.*), insert/upsert/update/delete che restano in
// memoria, RPC e Edge Function finte dello scenario, Storage che conserva i
// file caricati e li restituisce con le URL firmate. Serve alle pagine che
// leggono e scrivono più tabelle collegate (es. Chiusura cassa).
function applyFilters(rows, params) {
  const reserved = new Set(['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'])
  const conv = (s) => (s === 'null' ? null : s === 'true' ? true : s === 'false' ? false : s)
  const cmp = (c, v) => (typeof c === 'number' ? c - Number(v) : String(c) < v ? -1 : String(c) > v ? 1 : 0)
  for (const [k, raw] of params) {
    if (reserved.has(k) || k === 'or' || k === 'and') continue
    let neg = false
    let v = raw
    if (v.startsWith('not.')) { neg = true; v = v.slice(4) }
    const dot = v.indexOf('.')
    const op = v.slice(0, dot)
    const val = v.slice(dot + 1)
    const test = (cell) => {
      const c = cell === undefined ? null : cell
      switch (op) {
        case 'eq': return String(c) === val
        case 'neq': return String(c) !== val
        case 'lt': return c != null && cmp(c, val) < 0
        case 'lte': return c != null && cmp(c, val) <= 0
        case 'gt': return c != null && cmp(c, val) > 0
        case 'gte': return c != null && cmp(c, val) >= 0
        case 'is': return c === conv(val)
        case 'in': return val.replace(/^\(|\)$/g, '').split(',').map((x) => x.replace(/^"|"$/g, '')).includes(String(c))
        default: return true
      }
    }
    rows = rows.filter((r) => (neg ? !test(r[k]) : test(r[k])))
  }
  return rows
}

function mockDb(tables, scenario) {
  const files = new Map()
  let seq = 0
  const now = () => new Date(Date.UTC(2026, 0, 1) + ++seq * 1000).toISOString()
  return async (route) => {
    const req = route.request()
    const url = new URL(req.url())
    const p = decodeURIComponent(url.pathname)
    const method = req.method()
    const json = (body, status = 200, headers = {}) => route.fulfill({
      status, contentType: 'application/json',
      headers: { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'content-range', 'content-range': '0-0/0', ...headers },
      body: body === undefined ? '' : JSON.stringify(body),
    })
    if (method === 'OPTIONS') return route.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' } })
    if (p.startsWith('/auth/v1/user')) return json(user)
    if (p.startsWith('/auth/v1/')) return json(session)
    if (p.startsWith('/rest/v1/rpc/')) {
      const name = p.slice('/rest/v1/rpc/'.length)
      if (name === 'get_or_associate_tenant_company') return json(CID)
      const args = method === 'GET' ? Object.fromEntries(url.searchParams) : JSON.parse(req.postData() || '{}')
      const fn = scenario.rpc?.[name]
      return json(fn ? fn(args, tables) ?? null : null)
    }
    if (p.startsWith('/rest/v1/')) {
      const t = p.slice('/rest/v1/'.length)
      tables[t] ??= []
      const wantsObject = (req.headers()['accept'] || '').includes('vnd.pgrst.object')
      const out = (rows, status = 200) => {
        if (wantsObject) return rows.length ? json(rows[0], status) : json({ code: 'PGRST116', message: 'no rows' }, 406)
        return json(rows, status, { 'content-range': `0-${Math.max(rows.length - 1, 0)}/${rows.length}` })
      }
      if (method === 'POST') {
        const body = JSON.parse(req.postData() || '[]')
        const conflict = url.searchParams.get('on_conflict')?.split(',') ?? null
        const saved = []
        for (const r of Array.isArray(body) ? body : [body]) {
          const old = conflict && tables[t].find((x) => conflict.every((c) => String(x[c]) === String(r[c])))
          if (old) { Object.assign(old, r); saved.push(old); continue }
          const defaults = typeof scenario.defaults?.[t] === 'function' ? scenario.defaults[t]() : scenario.defaults?.[t] ?? {}
          const row = { id: crypto.randomUUID(), created_at: now(), ...defaults, ...r }
          tables[t].push(row)
          saved.push(row)
        }
        return out(saved, 201)
      }
      const hit = applyFilters(tables[t], url.searchParams)
      if (method === 'PATCH') {
        const patch = JSON.parse(req.postData() || '{}')
        hit.forEach((r) => Object.assign(r, patch))
        return out(hit)
      }
      if (method === 'DELETE') {
        tables[t] = tables[t].filter((r) => !hit.includes(r))
        return out(hit)
      }
      let rows = hit
      const order = url.searchParams.getAll('order').join(',')
      if (order) {
        const keys = order.split(',').map((o) => o.split('.'))
        rows = [...rows].sort((a, b) => {
          for (const [col, dir] of keys) {
            const d = (a[col] < b[col] ? -1 : a[col] > b[col] ? 1 : 0) * (dir === 'desc' ? -1 : 1)
            if (d) return d
          }
          return 0
        })
      }
      const lim = parseInt(url.searchParams.get('limit') || '', 10)
      if (lim > 0) rows = rows.slice(0, lim)
      return out(rows)
    }
    if (p.startsWith('/functions/v1/')) {
      const name = p.slice('/functions/v1/'.length)
      const fn = scenario.functions?.[name]
      return json(fn ? fn(JSON.parse(req.postData() || '{}'), tables) : {})
    }
    if (p.startsWith('/storage/v1/object/sign/')) {
      if (method === 'POST') {
        const bucket = p.slice('/storage/v1/object/sign/'.length)
        const { paths = [] } = JSON.parse(req.postData() || '{}')
        return json(paths.map((path) => ({ path, error: null, signedURL: `/object/sign/${bucket}/${path}?token=finto` })))
      }
      const key = p.slice('/storage/v1/object/sign/'.length)
      const f = files.get(key)
      return f ? route.fulfill({ status: 200, contentType: f.type, body: f.body, headers: { 'access-control-allow-origin': '*' } }) : route.fulfill({ status: 404 })
    }
    if (p.startsWith('/storage/v1/object/') && method === 'POST') {
      const key = p.slice('/storage/v1/object/'.length)
      // Da browser il file arriva in un FormData: si tiene solo l'immagine JPEG.
      let body = req.postDataBuffer() ?? Buffer.alloc(0)
      const start = body.indexOf(Buffer.from([0xff, 0xd8, 0xff]))
      const end = body.lastIndexOf(Buffer.from([0xff, 0xd9]))
      if (start >= 0 && end > start) body = body.subarray(start, end + 2)
      files.set(key, { body, type: 'image/jpeg' })
      return json({ Key: key, Id: crypto.randomUUID() })
    }
    if (p.startsWith('/storage/v1/')) return json([])
    return json({})
  }
}

// ─── Riquadri rossi numerati ─────────────────────────────────────────────
// mark: { n, text, sel, side: 'left'|'right'|'top', fullColumn }
async function annotate(page, marks) {
  await page.evaluate((marks) => {
    document.querySelectorAll('.__ann').forEach((e) => e.remove())
    for (const m of marks) {
      // Elemento: per testo (il più piccolo fra `sel` che inizia con `text`)
      // oppure per selettore CSS (`css`, con `index`); `up` risale di N genitori.
      let el = m.css
        ? [...document.querySelectorAll(m.css)].filter((e) => e.getClientRects().length > 0)[m.index ?? 0]
        : [...document.querySelectorAll(m.sel)]
          .filter((e) => e.textContent.trim().startsWith(m.text) && e.getClientRects().length > 0)
          .sort((a, b) => a.textContent.length - b.textContent.length)[0]
      if (!el) throw new Error(`Elemento non trovato per il riquadro ${m.n}: «${m.text ?? m.css}»`)
      for (let i = 0; i < (m.up ?? 0); i++) el = el.parentElement
      let r = el.getBoundingClientRect()
      // `rect`: una parte dell'elemento (frazioni x0, y0, x1, y1), per esempio una zona di un'immagine.
      if (m.rect) {
        const [x0, y0, x1, y1] = m.rect
        const left = r.left + x0 * r.width, top = r.top + y0 * r.height, right = r.left + x1 * r.width, bottom = r.top + y1 * r.height
        r = { left, top, right, bottom, width: right - left, height: bottom - top }
      }
      // Colonna intera di una tabella (es. «Quadra»): dall'intestazione all'ultima riga.
      const bottom = m.fullColumn ? el.closest('table').getBoundingClientRect().bottom : r.bottom
      const pad = 6
      const box = document.createElement('div')
      box.className = '__ann'
      Object.assign(box.style, {
        position: 'absolute', left: r.left + scrollX - pad + 'px', top: r.top + scrollY - pad + 'px',
        width: r.width + pad * 2 + 'px', height: bottom - r.top + pad * 2 + 'px',
        border: '4px solid #e11d48', borderRadius: '10px', zIndex: 99999, pointerEvents: 'none',
        boxShadow: '0 0 0 4px rgba(225,29,72,.18)',
      })
      const n = document.createElement('div')
      n.className = '__ann'
      n.textContent = String(m.n)
      // 'corner': il numero sta sull'angolo in alto a destra del riquadro (schermi stretti).
      // 'cornerleft': attaccato al lato sinistro del riquadro, a metà altezza; 'bottom': al centro, sotto.
      const left = m.side === 'corner' ? r.right + pad - 26 : m.side === 'cornerleft' ? r.left - pad - 34 : m.side === 'right' ? r.right + pad + 8 : m.side === 'top' || m.side === 'bottom' ? r.left + r.width / 2 - 18 : r.left - pad - 44
      const top = m.side === 'corner' ? r.top - pad - 18 : m.side === 'cornerleft' ? r.top + r.height / 2 - 18 : m.side === 'top' ? r.top - pad - 46 : m.side === 'bottom' ? bottom + pad + 6 : r.top - pad
      Object.assign(n.style, {
        position: 'absolute', left: Math.min(innerWidth - 40, Math.max(4, left)) + scrollX + 'px', top: top + scrollY + 'px',
        width: '36px', height: '36px', lineHeight: '36px', borderRadius: '50%', background: '#e11d48',
        color: '#fff', font: '700 20px system-ui,sans-serif', textAlign: 'center', zIndex: 99999,
        pointerEvents: 'none', boxShadow: '0 2px 6px rgba(0,0,0,.3)',
      })
      document.body.append(box, n)
    }
  }, marks)
}

// Toglie la banda «Tenant attivo»: in locale direbbe sempre il tenant di default.
async function hideTenantBand(page) {
  await page.evaluate(() => {
    document.querySelector('div[title^="Stai operando sul tenant"]')?.remove()
  })
}

async function scrollTo(page, sel, text, block = 'center') {
  await page.evaluate(({ sel, text, block }) => {
    const el = [...document.querySelectorAll(sel)].filter((e) => e.textContent.trim().startsWith(text)).pop()
    el.scrollIntoView({ block })
  }, { sel, text, block })
  await page.waitForTimeout(400)
}

// ─── Scenari: uno per guida ──────────────────────────────────────────────
const SCENARIOS = {
  'fatture-moda-xml': {
    tables() {
      const archivio = [
        [41, '7/2026/A/NEG1', '2026-10-09', 'VERDI CALZATURE S.R.L.', 141.36, '2026-10-14T07:13:41Z'],
        [40, '5/2026/A/NEG2', '2026-10-02', 'NERI SPORT S.R.L.', 237, '2026-10-05T08:26:01Z'],
        [39, '1/2026/NEG3', '2026-09-21', 'GIALLI MARCO', 89.54, '2026-09-22T13:55:37Z'],
      ].map(([p, n, d, c, t, ca]) => ({
        id: 'a' + p, batch_id: 'b' + p, progressivo: p, file_name: `IT${AZIENDA.piva}_000${p}.xml`,
        invoice_number: n, invoice_date: d, client_name: c, imponibile: null, imposta: null, totale: t,
        quadra: true, xml_content: '<x/>', created_at: ca,
      }))
      return { ...baseTables(), fattura_xml_export: archivio }
    },
    onInsert: {
      fattura_xml_export(rows, tables) {
        const now = new Date().toISOString()
        tables.fattura_xml_export = [...rows.map((r, i) => ({ id: 'n' + i, created_at: now, ...r })), ...tables.fattura_xml_export]
      },
    },
    // Export di Moda inventato: riga 1 titolo, riga 2 intestazioni, dati dalla 3.
    fixture(dir) {
      const head = ['', 'Colore', 'StatoFE', 'Cod.interno', 'A', 'Data Ins.', 'Tipo', 'Cau.', 'Accr.', 'Data Fat.', 'N.Fat.', 'Boll.', 'Suff.', 'Num.Fat.Stamp.', 'Tot.', 'N.Rig.', 'Qta.', 'Neg.', 'Negozio', 'Cod.Cliente Fat.', 'Cliente Fat. Descrizione', 'P.IVA', 'Cod.Fisc.', 'Località', 'Cap', 'Indirizzo', 'Provincia', 'Nazione', 'Cod.Cliente', 'Cliente Descrizione', 'Tipo', 'Data Ins.', 'Data Mod.', 'Note', 'Cod.Univ.Fatt.', 'Imponibile', 'Imposta', 'Totale Fatt.', 'Omaggi', 'Tot. A Pagare', 'Decorrenza', 'Pag.', 'Pagamento']
      const riga = (num, serial, tot, imp, iva, cliente, piva, loc, cap, ind, prov) => {
        const r = Array(head.length).fill('')
        const set = (k, v) => { r[head.indexOf(k)] = v }
        set('Data Fat.', serial); set('N.Fat.', num); set('Num.Fat.Stamp.', `${num}/2026/A/NEG1`); set('Tot.', tot)
        set('Negozio', 'Negozio 1'); set('Cliente Fat. Descrizione', cliente); set('P.IVA', piva); set('Località', loc)
        set('Cap', cap); set('Indirizzo', ind); set('Provincia', prov); set('Nazione', 'Italia')
        set('Imponibile', imp); set('Imposta', iva); set('Totale Fatt.', tot); set('Pagamento', 'Contanti')
        return r
      }
      const rows = [
        ['Moda - Fatture | esempio'],
        head,
        riga(8, 46312, 212.4, 174.1, 38.3, 'ROSSI ABBIGLIAMENTO S.R.L.', '11111111111', 'Bologna', '40100', 'Via Esempio 10', 'Bologna'),
        riga(9, 46313, 88.2, 72.3, 15.9, 'BIANCHI MODA S.R.L.', '22222222222', 'Milano', '20100', 'Corso Esempio 5', 'Milano'),
      ]
      const wb = XLSX.utils.book_new()
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Moda - Fatture')
      const file = join(dir, 'ModaFatture.xls')
      XLSX.writeFile(wb, file, { bookType: 'biff8' })
      return file
    },
    async run(page, shot, fixture) {
      await page.goto(BASE + '/fatturazione')
      await shot('1_fatturazione.png', [
        { n: 1, text: 'Fatturazione', sel: 'nav a, aside a', side: 'right' },
        { n: 2, text: 'Fatture Attive', sel: 'button', side: 'right' },
      ])
      await page.goto(BASE + '/fatturazione?tab=active')
      await shot('2_fatture_attive.png', [{ n: 3, text: 'Converti Excel', sel: 'a', side: 'top' }])
      await page.goto(BASE + '/fatturazione/converti-xml')
      await shot('3_converti.png', [
        { n: 4, text: "L'ultima fattura", sel: 'div' },
        { n: 5, text: 'Trascina qui il file', sel: 'div' },
      ])
      await page.setInputFiles('input[type=file]', fixture)
      await page.waitForTimeout(1200)
      await scrollTo(page, 'button', 'Genera XML')
      await shot('4_genera.png', [
        { n: 5, text: 'Trascina qui il file', sel: 'div' },
        { n: 6, text: 'Genera XML', sel: 'button' },
      ], { navigated: false })
      await page.locator('button', { hasText: 'Genera XML' }).click()
      await page.waitForTimeout(2000)
      await scrollTo(page, 'button', 'Scarica tutti')
      await shot('5_risultato.png', [
        { n: 7, text: 'Quadra', sel: 'th', side: 'top', fullColumn: true },
        { n: 8, text: 'Scarica tutti', sel: 'button', side: 'right' },
      ], { navigated: false })
      await scrollTo(page, 'div', 'Archivio generazioni', 'start')
      await shot('6_archivio.png', [{ n: 9, text: 'Scarica .zip', sel: 'button', side: 'top' }], { navigated: false })
    },
  },
  'chiusura-cassa-negozio': {
    // L'account di negozio (ruolo operatore_cassa) sul telefono, con un solo
    // punto vendita assegnato: vede solo Chiusura cassa e Profilo.
    phone: true,
    db: true,
    now: '2026-11-04T20:15:00+01:00',
    tables() {
      const OID = '33333333-3333-3333-3333-333333333333'
      const ch = (id, label, kind, sort, tid = null) => ({
        id, outlet_id: OID, company_id: CID, label, kind, bank_account_id: null, terminal_code: null,
        pos_terminal_id: tid, bank_tolerance_pct: 3, counts_in_total: kind !== 'fattura', sort_order: sort, is_active: true,
      })
      // Novembre 2026 (le foto d'esempio sono del 4): l'1 negozio chiuso, il 2
      // mancante, il 3 confermato; il 4 diventa bozza alla prima foto.
      const chiusura = (d, extra) => ({
        id: `c-2026-11-0${d}`, company_id: CID, outlet_id: OID, closing_date: `2026-11-0${d}`, status: 'confermata',
        is_closed_day: false, total_receipts: 0, invoices_total: 0, cash_deposit: 0, cash_float_declared: 200,
        cash_pending_declared: 0, closed_by_name: 'Commessa Esempio', notes: null, reopen_reason: null, ...extra,
      })
      const chiusure = [chiusura(1, { is_closed_day: true }), chiusura(3, { total_receipts: 1480.3, cash_pending_declared: 1900 })]
      return {
        ...baseTables(),
        user_profiles: [{ id: UID, company_id: CID, role: 'operatore_cassa', first_name: 'Negozio', last_name: 'Esempio', email: 'negozio@esempio.it', is_active: true }],
        outlets: [{ id: OID, company_id: CID, name: 'Negozio Esempio', code: 'NE', city: 'Firenze', outlet_type: 'outlet', is_active: true, cost_center_key: null, opening_date: '2024-03-01', closing_date: null }],
        user_outlet_access: [{ id: 'uoa1', user_id: UID, outlet_id: OID, company_id: CID, can_write: true }],
        outlet_payment_channels: [
          ch('ch1', 'Contanti', 'contanti', 1),
          ch('ch2', 'POS Bancomat', 'pos', 2),
          ch('ch3', 'POS Nexi', 'pos', 3),
          ch('ch5', 'Pay by link', 'paybylink', 5),
          ch('ch6', 'Bonifico', 'bonifico', 6),
          ch('ch7', 'Fatture', 'fattura', 7),
        ],
        outlet_daily_closings: chiusure,
        outlet_daily_closing_lines: [],
        outlet_daily_closing_expenses: [],
        outlet_daily_closing_attachments: [],
        outlet_daily_closing_deposits: [],
      }
    },
    defaults: {
      outlet_daily_closings: () => ({ status: 'bozza', reopen_reason: null, invoices_total: 0 }),
      outlet_daily_closing_attachments: () => ({ uploaded_at: new Date().toISOString(), extraction_status: 'in_attesa', extracted: null }),
    },
    rpc: {
      confirm_cash_closing({ p_closing_id }, t) {
        const c = t.outlet_daily_closings.find((x) => x.id === p_closing_id)
        if (c) c.status = 'confermata'
        return null
      },
    },
    functions: {
      // Lettura automatica della foto: valori inventati, coerenti con le foto finte.
      'closing-photo-extract'({ attachment_id }, t) {
        const a = t.outlet_daily_closing_attachments.find((x) => x.id === attachment_id)
        const extracted = a?.target === 'totale'
          ? {
              amount: 1602.05, fiscal_total: 1602.05, cash: 480.7, electronic: 1121.35, cancellations_total: 0,
              pos_closures: [
                { acquirer: 'Bancomat', amount: 645.9, status: 'chiusura' },
                { acquirer: 'Nexi', amount: 475.45, status: 'chiusura' },
              ],
            }
          : a?.target === 'spesa'
            ? { amount: 11.45, description: 'Cancelleria' }
            : { amount: 2190, bank: 'MPS' }
        if (a) Object.assign(a, { extraction_status: 'letta', extracted })
        return { data: { status: 'letta', extracted } }
      },
    },
    // Foto d'esempio (vere, con i dati sensibili già sfocati): sono anche le
    // immagini caricate nella pagina finta. esempio_chiusura.jpg è l'esempio che
    // la pagina mostra con «Guarda un esempio». Lo script non le modifica.
    fixture() {
      return {
        totale: join(OUT, 'esempio_chiusura.jpg'),
        spesa: join(OUT, 'esempio_spesa.jpg'),
        versamento: join(OUT, 'esempio_versamento.jpg'),
      }
    },
    async run(page, shot, foto, { loggedOutPage }) {
      const GIORNO = 'div.justify-between.rounded-xl.px-2' // la riga con il giorno e le frecce
      const sezione = (titolo) => page.locator('section', { hasText: titolo })
      const scatta = async (bottone, file) => {
        const [chooser] = await Promise.all([page.waitForEvent('filechooser'), bottone.click()])
        await chooser.setFiles(file)
        await page.waitForTimeout(2000)
      }
      // Pagine fuori dal gestionale (mail di accesso, login): senza il nome dell'azienda,
      // perché la guida è la stessa per tutte.
      const acc = await loggedOutPage()
      const neutra = () => acc.evaluate(() => {
        document.querySelector('div.h-7')?.remove()
        const h1 = document.querySelector('h1')
        if (h1?.textContent?.startsWith('Gestionale')) {
          h1.textContent = 'Gestionale'
          h1.previousElementSibling.querySelector('span').textContent = 'G'
        }
        document.querySelector('p.text-xs.mt-6')?.remove()
      })
      // 1. Primo accesso: il link della mail porta a /reset-password (invito).
      await acc.goto(BASE + '/reset-password?token_hash=finto&type=invite')
      await acc.waitForTimeout(1500)
      await acc.locator('button', { hasText: 'Continua' }).click()
      await acc.waitForTimeout(1200)
      await neutra()
      await acc.locator('input').nth(0).fill('Esempio2026!')
      await acc.locator('input').nth(1).fill('Esempio2026!')
      await shot('1_password.png', [{ n: 1, css: 'form', side: 'corner' }], { navigated: false, on: acc })
      await acc.locator('button', { hasText: 'Salva la password' }).click()
      await acc.waitForTimeout(1200)
      await neutra()
      // L'indirizzo vero è quello del sito dell'azienda: qui uno finto.
      await acc.evaluate(() => { const a = document.querySelector('a.break-all'); if (a) a.textContent = 'gestionale.esempio.it' })
      await shot('2_salvata.png', [{ n: 2, css: 'div.text-center.space-y-3', side: 'corner' }], { navigated: false, on: acc })
      // 2. Le volte dopo: login.
      await acc.evaluate(() => localStorage.clear())
      await acc.goto(BASE + '/login')
      await acc.waitForTimeout(2000)
      await neutra()
      await acc.locator('input[type=email]').fill('negozio@esempio.it')
      await acc.locator('input[type=password]').fill('password')
      await shot('3_accesso.png', [
        { n: 3, css: 'form', side: 'corner' },
        { n: 4, text: 'Password dimenticata', sel: 'button', side: 'cornerleft' },
      ], { navigated: false, on: acc })

      // 3. Come fare la foto: l'esempio che apre la pagina vera.
      await page.goto(BASE + '/')
      await page.waitForTimeout(2500)
      await page.locator('button', { hasText: 'Guarda un esempio' }).click()
      await page.waitForTimeout(800)
      const IMG = 'img[src$="esempio_chiusura.jpg"]'
      await shot('4_foto.png', [
        // Zone della foto (1200×1600): totali dello scontrino di chiusura, chiusura POS.
        { n: 5, css: IMG, rect: [330 / 1200, 700 / 1600, 735 / 1200, 945 / 1600], side: 'cornerleft' },
        { n: 6, css: IMG, rect: [745 / 1200, 555 / 1600, 1060 / 1200, 1060 / 1600], side: 'corner' },
        { n: 7, text: 'Scontrino di chiusura e chiusure', sel: 'p', side: 'corner' },
      ], { navigated: false })
      await page.keyboard.press('Escape')
      await page.waitForTimeout(400)

      // 4. Cosa fa da solo il gestionale: la foto letta riempie i campi.
      await scatta(sezione('1. Incassi del giorno').locator('button', { hasText: 'Foto' }).first(), foto.totale)
      await scrollTo(page, 'p', 'Una sola foto', 'start')
      await shot('5_dalla_foto.png', [
        { n: 8, text: 'Totale corrispettivi', sel: 'div', side: 'corner' },
        { n: 9, text: '= Totale incassato', sel: 'div', side: 'corner' },
      ], { navigated: false })

      // 5. Cosa scrivi tu: spesa con la foto, ricevuta del versamento.
      await sezione('2. Spese cassa').locator('button', { hasText: 'Spesa cassa' }).click()
      await page.waitForTimeout(800)
      await scatta(sezione('2. Spese cassa').locator('button', { hasText: 'Foto' }).first(), foto.spesa)
      await scatta(sezione('3. Versamento').locator('button', { hasText: 'Foto' }).first(), foto.versamento)
      await scrollTo(page, 'h2', '2. Spese cassa', 'start')
      await shot('6_scrivi.png', [
        { n: 10, css: 'section div.grid.grid-cols-2', side: 'corner' },
        { n: 11, css: 'section:nth-of-type(3) > div', index: 1, side: 'corner' },
      ], { navigated: false })

      // 6. I controlli: contanti contati 19,25 € meno di quelli attesi (379,25).
      await sezione('4. Fondo cassa').locator('input').last().fill('200,00')
      await sezione('5. Contanti ancora da versare').locator('input').first().fill('160,00')
      await page.locator('body').click({ position: { x: 5, y: 5 } })
      await scrollTo(page, 'h2', '4. Fondo cassa', 'start')
      await shot('7_controlli.png', [
        { n: 12, text: 'Fondo cassa contato stasera', sel: 'div', side: 'corner' },
        { n: 13, text: 'Contante atteso in cassa', sel: 'div', up: 1, side: 'corner' },
      ], { navigated: false })

      // 7. Conferma, bozza, calendario.
      await page.locator('input[placeholder="Nome"]').fill('Commessa Esempio')
      await scrollTo(page, 'p', 'Non riesci a far tornare', 'start')
      await shot('8_conferma.png', [
        { n: 14, text: 'Conferma chiusura', sel: 'button', side: 'corner' },
        { n: 15, text: 'Salva bozza', sel: 'button', side: 'corner' },
        { n: 16, text: 'Novembre 2026', sel: 'section', side: 'corner' },
        { n: 17, text: 'Chiedi aiuto', sel: 'button', side: 'corner' },
      ], { navigated: false })
    },
  },
}

const scenario = SCENARIOS[id]
if (!scenario) { console.error(`Manca lo scenario «${id}» in tools/guide-tutorials/capture.mjs`); process.exit(1) }

const work = mkdtempSync(join(tmpdir(), 'guida-'))
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const fixture = await scenario.fixture?.(work, browser)
// Telefono (`phone: true`) o computer. `now`: data e ora fisse nel browser, così
// «oggi» e il calendario del mese sono sempre gli stessi nelle schermate.
const ctxOptions = scenario.phone
  ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'it-IT', timezoneId: 'Europe/Rome' }
  : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1.5, locale: 'it-IT', timezoneId: 'Europe/Rome' }
const tables = scenario.tables()
async function newCtx({ loggedIn = true } = {}) {
  const c = await browser.newContext(ctxOptions)
  if (scenario.now) await c.clock.setFixedTime(new Date(scenario.now))
  await c.route('https://mock.supabase.co/**', scenario.db ? mockDb(tables, scenario) : mockBackend(tables, scenario.onInsert))
  if (loggedIn) await c.addInitScript((s) => { localStorage.setItem('sb-mock-auth-token', JSON.stringify(s)) }, session)
  return c
}
const ctx = await newCtx()
const page = await ctx.newPage()
page.on('pageerror', (e) => console.warn('[pagina]', e.message))
/** Pagina senza accesso fatto (per le schermate della pagina di login). */
async function loggedOutPage() {
  const p = await (await newCtx({ loggedIn: false })).newPage()
  p.on('pageerror', (e) => console.warn('[pagina]', e.message))
  return p
}

const shots = []
async function shot(file, marks, { navigated = true, on = page } = {}) {
  if (navigated) await on.waitForTimeout(2500)
  await hideTenantBand(on)
  await annotate(on, marks)
  await on.screenshot({ path: join(OUT, file) })
  await on.evaluate(() => document.querySelectorAll('.__ann').forEach((e) => e.remove()))
  shots.push(file)
  console.log('✓', file)
}
await scenario.run(page, shot, fixture, { loggedOutPage, tables })

// Controllo: le schermate prodotte devono essere quelle dichiarate nella guida.
const attese = tutorial.shots.map((s) => s.image)
if (attese.join() !== shots.join()) throw new Error(`Schermate prodotte (${shots}) diverse da quelle della guida (${attese})`)

// PDF: copertina + una pagina per schermata, stessi testi del pannello.
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const img = (f) => 'data:image/png;base64,' + readFileSync(join(OUT, f)).toString('base64')
const html = `<!doctype html><html lang="it"><meta charset="utf-8"><style>
@page{size:A4 landscape;margin:12mm}body{font-family:system-ui,sans-serif;color:#0f172a;margin:0}
.p{page-break-after:always;display:flex;flex-direction:column;height:180mm}.p:last-child{page-break-after:auto}
h1{font-size:22px;margin:0 0 8px}h2{font-size:19px;margin:0 0 6px}.k{color:#e11d48}
ul{margin:0 0 8px;padding:0;list-style:none;font-size:14px;line-height:1.6}
.n{display:inline-block;background:#e11d48;color:#fff;border-radius:50%;width:20px;height:20px;text-align:center;line-height:20px;font-size:12px;font-weight:700;margin-right:6px}
img{flex:1;min-height:0;object-fit:contain;object-position:left top;border:1px solid #cbd5e1;border-radius:6px}
.c{font-size:15px;line-height:1.6}
.ph{flex-direction:row;gap:10mm;align-items:flex-start}.ph img{flex:none;height:180mm;width:auto}
.ph .t{flex:1}.ph ul{font-size:16px;line-height:1.55}.ph li{margin-bottom:10px}</style><body>
<div class="p"><h1>${esc(tutorial.title)}</h1><p class="c">${esc(tutorial.intro)}</p></div>
${tutorial.shots.map((s, i) => scenario.phone
  // Telefono: schermata a sinistra, passi a destra.
  ? `<div class="p ph"><img src="${img(s.image)}"><div class="t"><h2><span class="k">Passo ${i + 1}.</span> ${esc(s.title)}</h2><ul>${s.steps.map((st) => `<li><span class="n">${st.n}</span>${esc(st.text)}</li>`).join('')}</ul></div></div>`
  : `<div class="p"><h2><span class="k">Passo ${i + 1}.</span> ${esc(s.title)}</h2><ul>${s.steps.map((st) => `<li><span class="n">${st.n}</span>${esc(st.text)}</li>`).join('')}</ul><img src="${img(s.image)}"></div>`).join('')}
</body></html>`
const pdfPage = await browser.newPage()
await pdfPage.setContent(html, { waitUntil: 'load' })
writeFileSync(join(OUT, tutorial.pdf), await pdfPage.pdf({ format: 'A4', landscape: true, printBackground: true }))
console.log('✓', tutorial.pdf)
await browser.close()
