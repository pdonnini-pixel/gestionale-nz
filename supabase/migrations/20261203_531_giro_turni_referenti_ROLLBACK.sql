-- Rollback della 531 (giro del piano turni fra azienda e referente).
-- ATTENZIONE: togliere le tabelle cancella i giri e il loro registro. Prima di
-- eseguirlo salvare i dati (SELECT * da shift_giri, shift_giro_modifiche,
-- shift_giro_registro) e avere la conferma di Patrizio. I turni veri (shifts)
-- non si toccano: le modifiche gia' approvate restano sui turni.
BEGIN;
DROP TRIGGER IF EXISTS trg_shifts_giro_fermo ON public.shifts;
DROP FUNCTION IF EXISTS public.shifts_giro_fermo();
DROP TRIGGER IF EXISTS trg_shift_plans_giro_aperto ON public.shift_plans;
DROP FUNCTION IF EXISTS public.shift_plans_giro_aperto();
DROP FUNCTION IF EXISTS public.turni_giro_ferie(uuid);
DROP FUNCTION IF EXISTS public.turni_giro_negozio_pubblica(uuid, uuid, text, date, date);
DROP FUNCTION IF EXISTS public.turni_giro_negozio_rinvia(uuid, uuid, text, jsonb, jsonb, text);
DROP FUNCTION IF EXISTS public.turni_giro_negozio_salva(uuid, uuid, text, uuid, date, text, text, integer);
DROP FUNCTION IF EXISTS public.turni_giro_negozio_pin(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.turni_giro_negozio_dati();
DROP FUNCTION IF EXISTS public.turni_giro_pin_guida(uuid);
DROP FUNCTION IF EXISTS public.turni_giro_decidi(uuid, jsonb, text);
DROP FUNCTION IF EXISTS public.turni_giro_ritira(uuid);
DROP FUNCTION IF EXISTS public.turni_giro_invia(uuid, jsonb, text);
DROP FUNCTION IF EXISTS public.turni_giro_turni_del_piano(uuid);
DROP FUNCTION IF EXISTS public.turni_giro_negozio_controllo(uuid, uuid, text);
DROP FUNCTION IF EXISTS public.turni_giro_mio_negozio(uuid);
DROP FUNCTION IF EXISTS public.turni_giro_azienda();
DROP FUNCTION IF EXISTS public.turni_giro_nome(uuid);
DROP TABLE IF EXISTS public.shift_giro_registro;
DROP TABLE IF EXISTS public.shift_giro_modifiche;
DROP TABLE IF EXISTS public.shift_giri;
DROP FUNCTION IF EXISTS public.shift_giro_registro_fermo();
COMMIT;
