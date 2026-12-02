-- Rollback della migrazione 513 (circolari dei village).
-- ATTENZIONE: toglie le tabelle nuove con le circolari, le promozioni lette e gli
-- allestimenti caricati. Prima di lanciarlo salvare le righe:
--   SELECT * FROM public.village_circolari;  SELECT * FROM public.village_promozioni;
--   SELECT * FROM public.outlet_allestimenti;
--   SELECT * FROM public.outlet_events WHERE promozione_id IS NOT NULL;
-- Gli eventi nati dalle circolari RESTANO in outlet_events (perdono solo il
-- collegamento alla circolare): sono eventi veri dei turni.
BEGIN;
DROP FUNCTION IF EXISTS public.circolare_village_carica(jsonb);
DROP TRIGGER IF EXISTS trg_outlet_events_a_mano ON public.outlet_events;
DROP TRIGGER IF EXISTS trg_outlet_allestimenti_a_mano ON public.outlet_allestimenti;
DROP FUNCTION IF EXISTS public.circolare_segna_a_mano();
ALTER TABLE public.outlet_events DROP COLUMN IF EXISTS promozione_id;
ALTER TABLE public.outlet_events DROP COLUMN IF EXISTS circolare_id;
ALTER TABLE public.outlet_events DROP COLUMN IF EXISTS modificato_a_mano;
DROP TABLE IF EXISTS public.outlet_allestimenti;
DROP TABLE IF EXISTS public.village_promozioni;
DROP TABLE IF EXISTS public.village_circolari;
COMMIT;
