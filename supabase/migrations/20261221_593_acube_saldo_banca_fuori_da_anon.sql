-- 20261221_593_acube_saldo_banca_fuori_da_anon.sql — applicata su Zago il 21/12/2026.
--
-- La 592, come era stata applicata, aveva tolto il diritto di esecuzione al solo
-- ruolo anon: non basta, perche' un CREATE FUNCTION concede EXECUTE a PUBLIC e anon
-- lo eredita. Su NZ anon non puo' eseguire acube_saldo_banca, e qui deve valere lo
-- stesso. Il testo della 592 nel repository e' stato corretto, quindi su un database
-- nuovo questo file non cambia niente: resta per lasciare traccia di cosa e' girato
-- su Zago. Nessun rollback: toglierlo vorrebbe dire riaprire la funzione ad anon.

BEGIN;
REVOKE ALL ON FUNCTION public.acube_saldo_banca(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.acube_saldo_banca(jsonb) TO authenticated, service_role;
COMMIT;
