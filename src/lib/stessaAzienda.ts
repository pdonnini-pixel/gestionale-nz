// Un file salvato da solo deve essere di questa azienda (revisore sicurezza, 03/12/2026): senza
// l'anteprima nessuno vede più il nome scritto nel file, e la statistica o i ratei di Zago trascinati
// nel gestionale di New Zago finirebbero nei dati di New Zago. Il nome nel file dello studio paghe è
// «NEW ZAGO SRL», «ZAGO SRL»; nel gestionale «New Zago», «Zago S.R.L.»: si confrontano puliti.

/** Nome senza forma societaria, spazi e punteggiatura: «Zago S.R.L.» → «ZAGO». */
export function nomeAziendaPulito(t: string | null | undefined): string {
  return (t ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/(SRL|SRLS|SPA|SNC|SAS)$/, '');
}

/** true se i due nomi sono la stessa azienda, false se sono diversi, null se uno manca. */
export function stessaAzienda(nelFile: string | null | undefined, delGestionale: string | null | undefined): boolean | null {
  const a = nomeAziendaPulito(nelFile), b = nomeAziendaPulito(delGestionale);
  if (!a || !b) return null;
  return a === b;
}

/** P.IVA senza prefisso di paese e spazi. */
export function pivaPulita(t: string | null | undefined): string {
  return (t ?? '').toUpperCase().replace(/\s+/g, '').replace(/^IT/, '');
}
