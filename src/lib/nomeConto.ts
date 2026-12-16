// Nome di un conto bancario come lo legge chi paga: banca più sigla facoltativa
// (bank_accounts.sigla, migration 577). Serve quando la stessa banca ha più conti
// divisi per area, per esempio a Zago «BCC di Pontassieve · FDM» e «· FI».
// Dove la colonna non c'è (Made) la sigla è assente e il nome resta la banca.
export type ContoConSigla = { bank_name?: string | null; sigla?: string | null; [k: string]: unknown }

export function nomeConto(conto: ContoConSigla | null | undefined, vuoto = ''): string {
  if (!conto) return vuoto
  const banca = String(conto.bank_name ?? '').trim()
  const sigla = String(conto.sigla ?? '').trim()
  if (!banca) return sigla || vuoto
  return sigla ? `${banca} · ${sigla}` : banca
}
