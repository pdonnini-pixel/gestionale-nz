-- =====================================================================
-- ZAGO_ONLY 570 — Incassi e chiusure di cassa di NOVEMBRE 2026 di Zago Forte dei Marmi
-- ---------------------------------------------------------------------
-- Come la 568 per Firenze. Registro corrispettivi dello studio arrivato
-- l'11/12/2026 («11_Corrispettivi_Novembre_FDM_NZ.pdf»: nonostante il nome,
-- intestato a ZAGO S.R.L., Forte dei Marmi): 25 giornate, 34.372,50 lordo,
-- 28.174,18 imponibile, 6.198,32 IVA. Chiusi i lunedi' 2, 9, 16, 23, 30.
--
-- FONTI
--   POS MPS (terminale 00001, conto 2150242): accrediti per DATA RIF.;
--     CBI:0909 = American Express.
--   POS BCC (terminale 00003, conto 604305): data di vendita nella causale.
--   Amex BCC: data di accredito, attribuita al giorno prima (come la 569).
--   Contanti = incasso - carte. Tutte le 25 giornate hanno contanti >= 0.
--   Versamenti: carta 13510051, alla data del versamento: 04/11 1.550,
--     10/11 2.095, 24/11 1.455 + 100 (due cedolini). Il versamento del 01/12
--     (1.180) e' gia' sulla chiusura vera del 01/12.
--   Gli accrediti con DATA RIF. 29-31/10 sono di ottobre: restano fuori.
--
-- NO DATA LOSS: solo INSERT, su giornate senza incasso e senza chiusura.
-- Applicata su Zago l'11/12/2026 via connettore Supabase. Solo Zago.
-- =====================================================================

BEGIN;

-- 1. Incassi dal registro (come Firenze: daily_revenue resta il registro)
INSERT INTO public.daily_revenue (company_id, outlet_id, date, gross_revenue, net_revenue, source, notes)
SELECT o.company_id, o.id, v.giorno::date, v.lordo, v.netto, 'manuale',
       'Registro corrispettivi novembre 2026 (studio, caricato 2026-12-11)'
FROM (VALUES
('2026-11-01',4351.50,3566.80),
('2026-11-03',434.00,355.74),
('2026-11-04',1362.50,1116.80),
('2026-11-05',839.50,688.11),
('2026-11-06',194.50,159.43),
('2026-11-07',2546.50,2087.30),
('2026-11-08',1883.75,1544.06),
('2026-11-10',1290.50,1057.79),
('2026-11-11',1026.00,840.98),
('2026-11-12',180.00,147.54),
('2026-11-13',445.00,364.75),
('2026-11-14',1254.00,1027.87),
('2026-11-15',2428.00,1990.16),
('2026-11-17',92.00,75.41),
('2026-11-18',1048.50,859.43),
('2026-11-19',215.00,176.23),
('2026-11-20',1269.00,1040.16),
('2026-11-21',2845.85,2332.66),
('2026-11-22',792.95,649.96),
('2026-11-24',356.00,291.80),
('2026-11-25',989.50,811.07),
('2026-11-26',710.00,581.97),
('2026-11-27',1661.80,1362.13),
('2026-11-28',2797.25,2292.83),
('2026-11-29',3358.90,2753.20)
) v(giorno, lordo, netto)
JOIN public.outlets o ON o.name = 'Zago Forte dei Marmi'
WHERE NOT EXISTS (SELECT 1 FROM public.daily_revenue d WHERE d.outlet_id = o.id AND d.date = v.giorno::date);

CREATE TEMP TABLE _stg_fdm_nov (giorno date, incasso numeric, contanti numeric, mps numeric,
  mpsx numeric, bcc numeric, bccx numeric, versamento numeric) ON COMMIT DROP;

INSERT INTO _stg_fdm_nov VALUES
('2026-11-01',4351.50,518.00,2348.00,0.00,1345.50,140.00,0.00),
('2026-11-03',434.00,0.00,434.00,0.00,0.00,0.00,0.00),
('2026-11-04',1362.50,127.00,753.50,0.00,443.00,39.00,1550.00),
('2026-11-05',839.50,573.50,197.00,69.00,0.00,0.00,0.00),
('2026-11-06',194.50,0.00,98.00,96.50,0.00,0.00,0.00),
('2026-11-07',2546.50,454.00,1251.50,80.00,761.00,0.00,0.00),
('2026-11-08',1883.75,315.00,666.50,165.50,501.75,235.00,0.00),
('2026-11-10',1290.50,273.50,940.00,0.00,0.00,77.00,2095.00),
('2026-11-11',1026.00,288.50,451.50,0.00,286.00,0.00,0.00),
('2026-11-12',180.00,0.00,180.00,0.00,0.00,0.00,0.00),
('2026-11-13',445.00,215.00,230.00,0.00,0.00,0.00,0.00),
('2026-11-14',1254.00,39.00,691.50,95.00,428.50,0.00,0.00),
('2026-11-15',2428.00,1100.00,129.00,337.00,862.00,0.00,0.00),
('2026-11-17',92.00,92.00,0.00,0.00,0.00,0.00,0.00),
('2026-11-18',1048.50,125.00,413.50,0.00,510.00,0.00,0.00),
('2026-11-19',215.00,50.00,120.00,45.00,0.00,0.00,0.00),
('2026-11-20',1269.00,720.00,549.00,0.00,0.00,0.00,0.00),
('2026-11-21',2845.85,606.35,1329.00,155.00,755.50,0.00,0.00),
('2026-11-22',792.95,55.00,370.00,0.00,162.95,205.00,0.00),
('2026-11-24',356.00,150.00,6.00,200.00,0.00,0.00,1555.00),
('2026-11-25',989.50,390.50,400.00,83.00,116.00,0.00,0.00),
('2026-11-26',710.00,0.00,255.00,150.00,305.00,0.00,0.00),
('2026-11-27',1661.80,357.00,282.80,367.00,655.00,0.00,0.00),
('2026-11-28',2797.25,216.00,1556.80,340.85,683.60,0.00,0.00),
('2026-11-29',3358.90,131.00,1690.80,726.90,810.20,0.00,0.00);

-- 2. Chiusure in bozza
INSERT INTO public.outlet_daily_closings
  (company_id, outlet_id, closing_date, status, total_receipts, cash_deposit, closed_by_name, notes)
SELECT o.company_id, o.id, s.giorno, 'bozza', s.incasso, s.versamento,
       'ricostruzione da registro e banca',
       'ricostruzione novembre 2026 dal registro corrispettivi dello studio e dall''estratto conto (Amex BCC attribuita al giorno prima dell''accredito)'
FROM _stg_fdm_nov s
JOIN public.outlets o ON o.name = 'Zago Forte dei Marmi'
WHERE NOT EXISTS (SELECT 1 FROM public.outlet_daily_closings c WHERE c.outlet_id = o.id AND c.closing_date = s.giorno);

-- 3. Una riga per ogni canale attivo, anche a zero
WITH dati AS (
  SELECT c.id closing_id, c.company_id, c.outlet_id, x.label, x.amount
  FROM _stg_fdm_nov s
  JOIN public.outlets o ON o.name = 'Zago Forte dei Marmi'
  JOIN public.outlet_daily_closings c ON c.outlet_id = o.id AND c.closing_date = s.giorno
  CROSS JOIN LATERAL (VALUES ('Contanti', s.contanti), ('POS MPS', s.mps), ('POS MPS Amex', s.mpsx),
                             ('POS BCC', s.bcc), ('POS BCC Amex', s.bccx), ('Pay by link', 0::numeric),
                             ('Fatture', 0::numeric), ('Bonifico', 0::numeric), ('Buoni e gift card', 0::numeric)) x(label, amount)
  WHERE c.closed_by_name = 'ricostruzione da registro e banca'
)
INSERT INTO public.outlet_daily_closing_lines (closing_id, company_id, outlet_id, channel_id, amount)
SELECT d.closing_id, d.company_id, d.outlet_id, ch.id, d.amount
FROM dati d
JOIN public.outlet_payment_channels ch ON ch.outlet_id = d.outlet_id AND ch.label = d.label AND ch.is_active
WHERE NOT EXISTS (SELECT 1 FROM public.outlet_daily_closing_lines l WHERE l.closing_id = d.closing_id AND l.channel_id = ch.id);

-- 4. Due cedolini di versamento il 24/11
INSERT INTO public.outlet_daily_closing_deposits (closing_id, company_id, outlet_id, amount, note, sort_order)
SELECT c.id, c.company_id, c.outlet_id, v.importo, v.nota, v.ord
FROM public.outlet_daily_closings c
JOIN public.outlets o ON o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
CROSS JOIN (VALUES (1455.00, 'versamento ATM 24/11', 1), (100.00, 'versamento ATM 24/11', 2)) v(importo, nota, ord)
WHERE c.closing_date = '2026-11-24' AND c.closed_by_name = 'ricostruzione da registro e banca'
  AND NOT EXISTS (SELECT 1 FROM public.outlet_daily_closing_deposits d WHERE d.closing_id = c.id);

-- 5. Ricalcolo dei derivati e conferma (solo Forte dei Marmi)
UPDATE public.outlet_daily_closings c SET updated_at = now()
  FROM public.outlets o
 WHERE o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
   AND c.closed_by_name = 'ricostruzione da registro e banca' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30';

UPDATE public.outlet_daily_closings c SET status = 'confermata', confirmed_at = now()
  FROM public.outlets o
 WHERE o.id = c.outlet_id AND o.name = 'Zago Forte dei Marmi'
   AND c.closed_by_name = 'ricostruzione da registro e banca' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30'
   AND c.status = 'bozza';

COMMIT;

-- 6. Riscontro bancario (fuori transazione)
SELECT public.match_cash_closings_with_bank((SELECT company_id FROM public.outlets WHERE name = 'Zago Forte dei Marmi'), 45, 0.01);

-- VERIFICA
-- SELECT count(*), sum(total_receipts), sum(channels_total), sum(cash_deposit),
--        count(*) FILTER (WHERE status = 'verificata')
--   FROM outlet_daily_closings c JOIN outlets o ON o.id = c.outlet_id
--  WHERE o.name = 'Zago Forte dei Marmi' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30';
-- Atteso: 25, 34.372,50, 34.372,50, 5.200,00.
