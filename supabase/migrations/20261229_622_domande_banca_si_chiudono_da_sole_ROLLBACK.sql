-- ROLLBACK di 20261229_622_domande_banca_si_chiudono_da_sole.sql — NZ + Zago.
--
-- Toglie la funzione che chiude le domande risolte altrove e la RPC della pagina.
-- Da eseguire DOPO il rollback della 623, che toglie il giro delle 07:40 (senza,
-- il cron chiamerebbe una funzione che non c'e' piu' e il giro fallirebbe ogni
-- mattina).
--
-- Le domande gia' chiuse NON si riaprono: il loro problema non c'e' piu' davvero,
-- e la risoluzione scritta dice quale lavoro le ha risolte. Dopo il rollback le
-- domande risolte fuori da Documenti banca torneranno a restare aperte finche'
-- qualcuno non risponde in chat, com'era prima del 29/12/2026.

BEGIN;

DROP FUNCTION IF EXISTS public.bank_doc_chiudi_risolte();
DROP FUNCTION IF EXISTS public.bank_doc_questions_chiudi_risolte(uuid);

COMMIT;
