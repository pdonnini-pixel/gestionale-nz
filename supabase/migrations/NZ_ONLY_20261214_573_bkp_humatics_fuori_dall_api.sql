-- NZ_ONLY_20261214_573_bkp_humatics_fuori_dall_api.sql — solo NZ.
--
-- Le tre tabelle di backup create dalla 572 (_bkp_humatics_572_payables_20261214,
-- _bkp_humatics_572_log_20261214, _bkp_humatics_572_mov_20261214) sono nate con
-- SELECT concesso ad anon e authenticated e senza RLS: con la chiave anon, che sta
-- nel bundle del frontend, quelle righe (scadenze, log di riconciliazione e un
-- movimento bancario) si potevano leggere senza nemmeno un login.
--
-- Causa: un CREATE TABLE ... AS SELECT in public eredita i permessi di default del
-- progetto e NON accende la RLS. Le _bkp_ piu' vecchie risultano a posto perche'
-- qualcuno le ha chiuse dopo, non perche' nascano chiuse.
-- Regola per le prossime: ogni tabella _bkp_ porta REVOKE ad anon e authenticated
-- e ENABLE ROW LEVEL SECURITY nella stessa migration che la crea.
--
-- Nessun rollback: tornare indietro vorrebbe dire riesporre dati di banca all'API.

BEGIN;

REVOKE ALL ON public._bkp_humatics_572_payables_20261214 FROM anon, authenticated;
REVOKE ALL ON public._bkp_humatics_572_log_20261214      FROM anon, authenticated;
REVOKE ALL ON public._bkp_humatics_572_mov_20261214      FROM anon, authenticated;

ALTER TABLE public._bkp_humatics_572_payables_20261214 ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_humatics_572_log_20261214      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public._bkp_humatics_572_mov_20261214      ENABLE ROW LEVEL SECURITY;

COMMIT;
