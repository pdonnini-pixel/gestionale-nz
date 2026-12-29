-- ROLLBACK di 20261229_623_domande_banca_giro_notturno.sql — NZ + Zago.
--
-- Toglie il giro delle 07:40 e la funzione che passa su tutte le aziende. Le
-- domande gia' chiuse restano chiuse (sono dati veri: il loro problema non c'e'
-- piu'). La funzione della 622 resta, e con lei la RPC della pagina: per togliere
-- anche quelle c'e' il rollback della 622, da eseguire DOPO questo.

BEGIN;

SELECT cron.unschedule('bank-doc-domande-risolte')
 WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'bank-doc-domande-risolte');

DROP FUNCTION IF EXISTS public.bank_doc_chiudi_risolte_tutte();

COMMIT;
