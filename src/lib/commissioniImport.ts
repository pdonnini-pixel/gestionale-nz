// Un estratto commissioni (Amex o Nexi) letto, archiviato e salvato in acquirer_fees.
// Era dentro la pagina Commissioni; dal 03/12/2026 lo usa anche Documenti banca, porta unica dei
// file della banca (revisione delle pagine, priorità 2). La logica non cambia: chi e' il documento
// lo dice il contenuto, il file va in archivio prima dei numeri, ricaricare lo stesso estratto
// sostituisce il precedente.

import { supabase } from './supabase'
import { extractPdfLines } from './pdfText'
import { archiviaFile, sostituisciPrecedenti, avvisoArchiviazioneFallita } from './archivioFile'
import { parseAmexStatement, parseNexiStatement, tipoEstratto, nomeDocumento, funzioneArchivio, type ContrattoAcquirer } from './acquirerFees'

const MESI_BREVI = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic']

export type EsitoCommissioni = { ok: boolean; testo: string; avvisoArchivio?: string }

export async function importaEstrattoCommissioni(a: {
  file: File; daZip?: string | null; companyId: string; userId: string | null; contratti: ContrattoAcquirer[]; righe?: string[]
}): Promise<EsitoCommissioni> {
  const { file, daZip, companyId, userId, contratti } = a
  const lines = a.righe ?? await extractPdfLines(file)
  const tipo = tipoEstratto(lines)
  if (!tipo) {
    // I PDF che sono solo immagine (scansioni) non hanno testo da leggere.
    return { ok: false, testo: lines.length < 5
      ? 'nessun testo nel PDF: sembra una scansione, serve il documento originale'
      : 'non sembra un estratto conto Amex o Nexi' }
  }

  const letture = tipo === 'amex'
    ? (() => {
        const st = parseAmexStatement(lines)
        return st ? { anno: st.anno, mese: st.mese, etichetta: `Amex ${st.numero}`,
          voci: st.puntiVendita.map(p => ({
            code: p.merchant_code, gross: p.lordo, fee: p.commissioni, fixed: 0, stamp: 0, mode: 'lordo' as const,
          })) } : null
      })()
    : (() => {
        const st = parseNexiStatement(lines)
        return st ? { anno: st.anno, mese: st.mese, etichetta: `Nexi ${st.merchant_code}`,
          voci: [{ code: st.merchant_code, gross: st.negoziato, fee: st.commissioni,
            fixed: st.acquiring, stamp: st.bollo, mode: st.settlement_mode }] } : null
      })()

  if (!letture || !letture.voci.length) return { ok: false, testo: 'documento riconosciuto ma non leggibile' }

  // Chi e' il documento lo dice il suo contenuto, non il nome del file:
  // l'Amex copre tutti i punti vendita, il Nexi ne riguarda uno solo.
  const contrattiDelFile = letture.voci
    .map(v => contratti.find(c => c.merchant_code === v.code))
    .filter((c): c is ContrattoAcquirer => !!c)
  const chi = tipo === 'nexi' ? (contrattiDelFile[0]?.outlet_code || letture.voci[0].code) : null
  const nomeNuovo = nomeDocumento({ acquirer: tipo, anno: letture.anno, mese: letture.mese, chi })
  const funzione = funzioneArchivio(tipo, chi)
  const rinominato = file.name === nomeNuovo ? file : new File([file], nomeNuovo, { type: file.type || 'application/pdf' })

  // Il file va in archivio prima dei numeri: se Storage non risponde i dati si salvano lo stesso
  // e l'avviso lo dice (regola di archivioFile).
  const archiviato = await archiviaFile({
    file: rinominato, companyId, userId, modulo: 'Banche', funzione,
    year: letture.anno, month: letture.mese, referenceTable: 'acquirer_fees',
    note: `${letture.etichetta}${daZip ? ` (da ${daZip})` : ''} — file originale: ${file.name}`,
  })
  let avvisoArchivio: string | undefined
  if (archiviato.errore) avvisoArchivio = avvisoArchiviazioneFallita(file.name, archiviato.errore)
  // Ricaricare lo stesso estratto sostituisce il precedente, non lo affianca.
  else await sostituisciPrecedenti({ companyId, funzione, year: letture.anno, month: letture.mese, nuovoId: archiviato.id })

  const senzaContratto: string[] = []
  for (const v of letture.voci) {
    const contratto = contratti.find(c => c.merchant_code === v.code)
    if (!contratto) { senzaContratto.push(v.code); continue }
    const { error } = await supabase.from('acquirer_fees').upsert({
      company_id: companyId, contract_id: contratto.id, outlet_id: contratto.outlet_id,
      period_year: letture.anno, period_month: letture.mese,
      gross_amount: v.gross, fee_amount: v.fee, fixed_amount: v.fixed, stamp_amount: v.stamp,
      settlement_mode: v.mode, source: 'documento', document_id: archiviato.id, note: letture.etichetta,
      updated_at: new Date().toISOString(),
    }, { onConflict: 'contract_id,period_year,period_month' })
    if (error) throw error
  }

  const scritte = letture.voci.length - senzaContratto.length
  const dove = `archiviato come ${nomeNuovo}`
  const periodo = `${MESI_BREVI[letture.mese - 1]} ${letture.anno}`
  return {
    ok: scritte > 0, avvisoArchivio,
    testo: senzaContratto.length
      ? `${periodo}: ${scritte} punti vendita aggiornati, ${dove}. Codici non censiti: ${senzaContratto.join(', ')}`
      : `${periodo}: ${scritte} ${scritte === 1 ? 'punto vendita aggiornato' : 'punti vendita aggiornati'}, ${dove}`,
  }
}
