-- Rollback della 611: il mese chiuso blocca anche i turni di prova (corpo della migration 320).
BEGIN;
CREATE OR REPLACE FUNCTION public.turni_blocca_mese_chiuso()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_company uuid := CASE WHEN TG_OP = 'DELETE' THEN OLD.company_id ELSE NEW.company_id END;
  v_data date;
BEGIN
  IF TG_TABLE_NAME = 'shifts' THEN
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
