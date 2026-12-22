-- ROLLBACK ZAGO_ONLY 604: il costo della merce torna quello di MODA.
UPDATE public.company_settings SET merce_sconti_fattura = false WHERE merce_sconti_fattura;
