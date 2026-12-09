-- Conto da tenere fuori dalla Prima Nota (Patrizio, 09/12/2026).
-- Su Zago il conto BCC finale 4177, arrivato col collegamento A-Cube
-- dell'01/12/2026, non è un conto da seguire (Patrizio, 02/12/2026), ma la
-- Prima Nota caricava i suoi movimenti (55 a novembre). «is_active» non basta:
-- su NZ il vecchio conto BCC è spento ma i suoi movimenti sono veri e devono
-- restare nelle Prime Note passate. Serve una scelta esplicita per conto.
-- Additiva: colonna nuova con default false, nessun dato cambia.
BEGIN;
ALTER TABLE public.bank_accounts
  ADD COLUMN IF NOT EXISTS escluso_prima_nota boolean NOT NULL DEFAULT false;
COMMENT ON COLUMN public.bank_accounts.escluso_prima_nota IS
  'true = i movimenti di questo conto non entrano nella Prima Nota (pagina e file per lo studio). Migration 566.';
COMMIT;
