-- 611 · Mese chiuso: i turni delle dipendenti di prova restano modificabili (Patrizio, 23/12/2026)
--
-- Dicembre 2026 ha i cedolini arrivati il 18/12, quindi turni_blocca_mese_chiuso rifiuta ogni turno
-- del mese. Per la prova dell'app e del cellulare di badge del 28/12 a Barberino servono i turni
-- delle due dipendenti di prova (employees.is_demo) dal 28 al 31 dicembre. Patrizio: «sì».
--
-- Eccezione stretta, solo sulla tabella shifts: passano i turni senza piano (plan_id NULL) di una
-- dipendente di prova; in modifica devono essere di prova sia il turno di prima sia quello nuovo.
-- I turni di prova non vanno nel file per lo studio paghe (presenzeStudio esclude i demo).
-- Piani, riposi e turni delle persone vere restano bloccati come prima. Nessun dato toccato.
-- NZ e Zago (Made fuori dal 03/11/2026).

BEGIN;

CREATE OR REPLACE FUNCTION public.turni_blocca_mese_chiuso()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_company uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.company_id ELSE NEW.company_id END;
  v_data date;
  v_demo uuid[];
BEGIN
  IF TG_TABLE_NAME = 'shifts' THEN
    -- turni di prova senza piano: liberi anche nel mese chiuso (migration 611)
    v_demo := (SELECT public.dipendenti_demo_ids());
    IF TG_OP = 'INSERT' THEN
      IF NEW.plan_id IS NULL AND NEW.employee_id = ANY (v_demo) THEN RETURN NEW; END IF;
    ELSIF TG_OP = 'UPDATE' THEN
      IF NEW.plan_id IS NULL AND NEW.employee_id = ANY (v_demo)
         AND OLD.plan_id IS NULL AND OLD.employee_id = ANY (v_demo) THEN RETURN NEW; END IF;
    ELSE
      IF OLD.plan_id IS NULL AND OLD.employee_id = ANY (v_demo) THEN RETURN OLD; END IF;
    END IF;
    v_data := CASE WHEN TG_OP = 'DELETE' THEN OLD.data ELSE NEW.data END;
    IF TG_OP = 'UPDATE' AND public.turni_mese_chiuso(v_company, OLD.data) THEN
      RAISE EXCEPTION 'I turni di un mese con i cedolini arrivati non si modificano: servono per la riprova.';
    END IF;
  ELSIF TG_TABLE_NAME = 'shift_plan_weekend_off' THEN
    v_data := CASE WHEN TG_OP = 'DELETE' THEN OLD.data ELSE NEW.data END;
  ELSE
    v_data := CASE WHEN TG_OP = 'DELETE' THEN OLD.mese ELSE NEW.mese END;
  END IF;
  IF public.turni_mese_chiuso(v_company, v_data) THEN
    RAISE EXCEPTION 'Il mese ha i cedolini arrivati: turni e piani non si modificano piu'', servono per la riprova.';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END;
$$;

COMMIT;
