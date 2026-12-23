-- 610 · Il piano che vale per il mese lo toglie o lo sostituisce solo chi l'ha creato (Patrizio, 23/12/2026)
--
-- Il 23/12/2026 il piano di gennaio di Barberino è stato tolto e rifatto con «Togli il piano» e una
-- conferma: chiunque fosse HR poteva farlo, anche sui piani fatti da un'altra persona. Patrizio:
-- «solo chi l'ha creato lo toglie e il supervisore come ruolo, ma comunque chiede anche conferma».
--
-- Un piano «scelto» (quello che vale per il mese):
--   - si cancella, o smette di essere scelto (sceglierne un altro, turni_scegli_piano), solo se chi
--     lo fa è chi l'ha creato (shift_plans.created_by) oppure ha il ruolo super_advisor;
--   - le chiamate senza utente (cron, service role, funzioni di sistema) passano come prima.
-- La conferma resta nella pagina. I piani in bozza e le simulazioni non cambiano.
-- Additiva: un trigger e una funzione nuovi, nessun dato toccato. NZ e Zago (Made fuori dal 03/11/2026).

BEGIN;

CREATE OR REPLACE FUNCTION public.shift_plans_scelto_protetto()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_utente uuid := auth.uid();
  v_nome   text;
BEGIN
  IF OLD.stato IS DISTINCT FROM 'scelto' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  -- resta scelto e restano uguali autore, negozio, mese e tipo: modifica normale (riepilogo, nome, ...)
  IF TG_OP = 'UPDATE' AND NEW.stato IS NOT DISTINCT FROM 'scelto'
     AND NEW.created_by IS NOT DISTINCT FROM OLD.created_by
     AND NEW.outlet_id IS NOT DISTINCT FROM OLD.outlet_id
     AND NEW.mese IS NOT DISTINCT FROM OLD.mese
     AND NEW.simulazione IS NOT DISTINCT FROM OLD.simulazione THEN
    RETURN NEW;
  END IF;
  IF v_utente IS NULL
     OR OLD.created_by IS NOT DISTINCT FROM v_utente
     OR COALESCE((SELECT public.get_my_role())::text, '') = 'super_advisor' THEN
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
  END IF;
  SELECT NULLIF(btrim(COALESCE(u.first_name, '') || ' ' || COALESCE(u.last_name, '')), '') INTO v_nome
    FROM public.user_profiles u WHERE u.id = OLD.created_by;
  RAISE EXCEPTION 'Il piano «%» è quello che vale per il mese e l''ha creato %: %, oppure un Super Advisor.',
    OLD.nome, COALESCE(v_nome, 'un''altra persona'),
    CASE WHEN TG_OP = 'DELETE' THEN 'lo toglie solo chi l''ha creato'
         WHEN NEW.stato IS DISTINCT FROM 'scelto' THEN 'lo sostituisce con un altro solo chi l''ha creato'
         ELSE 'autore, negozio e mese li cambia solo chi l''ha creato' END;
END;
$$;

REVOKE ALL ON FUNCTION public.shift_plans_scelto_protetto() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_shift_plans_scelto_protetto ON public.shift_plans;
CREATE TRIGGER trg_shift_plans_scelto_protetto
  BEFORE UPDATE OR DELETE ON public.shift_plans
  FOR EACH ROW EXECUTE FUNCTION public.shift_plans_scelto_protetto();

COMMIT;
