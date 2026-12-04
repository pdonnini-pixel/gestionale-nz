-- Rollback 532: toglie la funzione della relazione ai soci (solo letture, nessun dato da ripristinare).
DROP FUNCTION IF EXISTS public.relazione_soci(integer);
