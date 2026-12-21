-- Rollback di NZ_ONLY 598: si torna come prima della prova di Barberino, senza cancellare niente.
--   * «Demo New Zago» torna a Roma Soratte;
--   * «Demo Barberino» si spegne (is_active = false) e i turni di prova futuri dei due si annullano
--     (stato = 'annullato'), come si fa con un turno tolto;
--   * le timbrature di Barberino si spengono (attive = false);
--   * l'account di cassa di prova di Barberino si spegne di nuovo.
BEGIN;
UPDATE public.employees SET outlet_id = (SELECT id FROM public.outlets WHERE code = 'RSO')
 WHERE is_demo AND first_name = 'Demo' AND last_name = 'New Zago';
UPDATE public.employees SET is_active = false WHERE is_demo AND first_name = 'Demo' AND last_name = 'Barberino';
UPDATE public.shifts SET stato = 'annullato'
 WHERE nota = 'Turno di prova (app New Zago)' AND data >= CURRENT_DATE
   AND employee_id IN (SELECT id FROM public.employees WHERE is_demo)
   AND outlet_id = (SELECT id FROM public.outlets WHERE code = 'BRB')
   AND NOT public.turni_mese_chiuso(company_id, data);
UPDATE public.attendance_settings SET attive = false WHERE outlet_id = (SELECT id FROM public.outlets WHERE code = 'BRB');
UPDATE public.user_profiles SET is_active = false
 WHERE role = 'operatore_cassa' AND first_name = 'Barberino' AND last_name = 'Prova';
UPDATE auth.users SET banned_until = now() + interval '100 years'
 WHERE id IN (SELECT id FROM public.user_profiles WHERE role = 'operatore_cassa' AND first_name = 'Barberino' AND last_name = 'Prova');
COMMIT;
