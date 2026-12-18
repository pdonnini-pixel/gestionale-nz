-- ROLLBACK ZAGO_ONLY 591: toglie il segno e rimette l'inizio canone alla data del contratto.
UPDATE public.outlets SET affitto_senza_fattura = false WHERE code = 'ZAGO-FDM' AND name = 'Zago Forte dei Marmi';
UPDATE public.outlets SET rent_start_date = '2017-03-07'
 WHERE code = 'ZAGO-FDM' AND name = 'Zago Forte dei Marmi' AND rent_start_date = '2026-01-01';
