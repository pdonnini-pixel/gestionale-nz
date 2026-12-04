-- Rollback della 565: rimette le tre funzioni come erano prima (definizioni salvate in
-- _bkp_riba_id_norm_565) e toglie riba_id_norm. La tabella di copia resta.
BEGIN;
DO $rb$
DECLARE r record;
BEGIN
  FOR r IN SELECT proname, def FROM public._bkp_riba_id_norm_565 LOOP
    EXECUTE r.def;
  END LOOP;
END
$rb$;
DROP FUNCTION IF EXISTS public.riba_id_norm(text);
COMMIT;
