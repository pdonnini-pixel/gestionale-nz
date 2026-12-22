-- ROLLBACK 603: via la funzione e l'interruttore spento (nessun dato contabile coinvolto).
-- La colonna resta: per tornare ai numeri di prima basta spegnerla.
UPDATE public.company_settings SET merce_sconti_fattura = false WHERE merce_sconti_fattura;
DROP FUNCTION IF EXISTS public.costo_merce_sconti(integer);
