-- ZAGO_ONLY 604 — Accende la correzione del costo merce con gli sconti in fattura (Patrizio, 22/12/2026).
-- Solo Zago: New Zago resta spenta, i suoi numeri non cambiano. Da applicare dopo la 603.
UPDATE public.company_settings SET merce_sconti_fattura = true WHERE NOT merce_sconti_fattura;
