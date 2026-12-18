-- ZAGO_ONLY 591 — Forte dei Marmi: affitto senza fattura (Patrizio, 18/12/2026).
-- Il locatore (Benedetti, privato) non emette fattura: il canone della scheda entra nei costi
-- del negozio grazie alla 590. Canone e date scritti dal contratto il 18/12/2026.
UPDATE public.outlets SET affitto_senza_fattura = true
 WHERE code = 'ZAGO-FDM' AND name = 'Zago Forte dei Marmi';

-- Il canone entra nei costi dal mese di «inizio canone». Fissato al 01/01/2026 perche' su Zago
-- le fatture (affitto di Firenze compreso) partono da gennaio 2026: senza questo il conteggio
-- sarebbe partito dal 2017 con il canone di oggi. Applicato il 18/12/2026 con execute_sql.
UPDATE public.outlets SET rent_start_date = '2026-01-01'
 WHERE code = 'ZAGO-FDM' AND name = 'Zago Forte dei Marmi' AND rent_start_date = '2017-03-07';
