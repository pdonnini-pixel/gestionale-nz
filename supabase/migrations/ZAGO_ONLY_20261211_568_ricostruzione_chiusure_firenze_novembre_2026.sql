-- =====================================================================
-- ZAGO_ONLY 568 — Chiusure di cassa di NOVEMBRE 2026 di Zago Firenze
-- ---------------------------------------------------------------------
-- Su Zago le chiusure di cassa partono dal 01/12/2026: gli accrediti POS e
-- i versamenti di novembre restavano senza chiusura a cui agganciarsi.
-- Decisione di Patrizio del 02/12/2026, confermata l'11/12/2026: ricostruire
-- novembre dal registro corrispettivi dello studio e dall'estratto conto.
--
-- FONTI
--   Incasso del giorno: registro corrispettivi dello studio
--     («11 Corrispettivi Novembre Firenze Zago.pdf»), gia' in daily_revenue
--     dall'11/12/2026: 82.237,80 lordo, 67.408,05 imponibile.
--   POS MPS (terminale 00002, conto 380638): accrediti per DATA RIF.;
--     CBI:0941 = carte, CBI:0909 = American Express.
--   POS BCC (terminale 00004, conto 604178): data di vendita nella causale.
--   Amex BCC: la causale ha la data di ACCREDITO, attribuita al giorno
--     prima. Lo confermano 3, 23 e 25/11, dove l'Amex del giorno dopo
--     chiude al centesimo l'incasso. Stima dichiarata: il totale del mese e'
--     certo, il giorno no.
--   Contanti = incasso - POS MPS - Amex MPS - POS BCC - Amex BCC.
--   Versamenti: carta 13072698 sul conto MPS 380638, alla data del
--     versamento (come le chiusure vere di dicembre).
--
-- DECISIONI
--   1. Amex BCC accreditata il 02/11 (250,00): esclusa da novembre. Il
--      01/11 senza di lei ha 136,00 di resto, con lei andrebbe a -114:
--      e' almeno in parte di ottobre, mese senza chiusure.
--   2. Versamento del 02/11 (4.650,00): contanti di ottobre, messo sulla
--      chiusura del 02/11 con nota, perche' il riscontro lo trovi.
--   3. Il versamento del 01/12 (4.940,00) e' gia' sulla chiusura vera del
--      01/12: non si duplica.
--   4. daily_revenue non si riproietta: resta il registro dello studio.
--
-- NO DATA LOSS: solo INSERT, giornate che non hanno gia' una chiusura.
-- Applicata su Zago l'11/12/2026 via connettore Supabase. Solo Zago.
-- =====================================================================

BEGIN;

CREATE TEMP TABLE _stg_firenze_nov (giorno date, incasso numeric, contanti numeric, mps numeric,
  mpsx numeric, bcc numeric, bccx numeric, versamento numeric, vers_note text, nota text) ON COMMIT DROP;

INSERT INTO _stg_firenze_nov VALUES
('2026-11-01',2086.00,136.00,964.50,0,985.50,0,0,NULL,'Amex BCC accreditata il 02/11 (250,00) esclusa: in parte di ottobre'),
('2026-11-02',2318.00,0,1502.00,99.00,717.00,0,4650.00,'versamento ATM 02/11: contanti di ottobre (mese senza chiusure)',NULL),
('2026-11-03',924.50,0,67.50,0,207.00,650.00,0,NULL,NULL),
('2026-11-04',4649.00,515.00,2079.00,270.00,1785.00,0,0,NULL,NULL),
('2026-11-05',1450.50,289.50,437.00,0,438.00,286.00,0,NULL,NULL),
('2026-11-06',2683.00,401.00,1254.50,0,1027.50,0,0,NULL,NULL),
('2026-11-07',7013.00,954.50,2227.00,125.00,3706.50,0,0,NULL,NULL),
('2026-11-08',3850.60,444.00,1132.00,649.50,1493.10,132.00,0,NULL,NULL),
('2026-11-09',1409.50,612.00,564.00,0,233.50,0,2730.00,'versamento ATM 09/11',NULL),
('2026-11-10',1930.50,112.00,1379.50,0,439.00,0,0,NULL,NULL),
('2026-11-11',1864.50,0,596.50,0,1268.00,0,0,NULL,NULL),
('2026-11-12',720.00,83.50,290.00,0,346.50,0,0,NULL,NULL),
('2026-11-13',3017.50,1550.50,681.50,0,785.50,0,0,NULL,NULL),
('2026-11-14',4100.00,985.00,733.00,258.00,2124.00,0,0,NULL,NULL),
('2026-11-15',2333.00,511.00,474.50,288.00,349.50,710.00,0,NULL,NULL),
('2026-11-16',1195.00,0,658.50,0,536.50,0,0,NULL,NULL),
('2026-11-17',1016.00,230.00,221.00,0,565.00,0,3820.00,'versamento ATM 17/11',NULL),
('2026-11-18',3126.50,159.00,1022.00,0,1659.50,286.00,0,NULL,NULL),
('2026-11-19',1060.00,0,705.50,0,354.50,0,0,NULL,NULL),
('2026-11-20',1647.00,636.00,345.00,135.50,530.50,0,0,NULL,NULL),
('2026-11-21',5051.00,1558.50,570.50,451.50,2470.50,0,0,NULL,NULL),
('2026-11-22',2715.00,90.00,1520.50,194.00,910.50,0,0,NULL,NULL),
('2026-11-23',1985.00,0,779.00,0,877.50,328.50,2580.00,'versamento ATM 23/11',NULL),
('2026-11-24',754.40,137.00,139.50,0,202.90,275.00,0,NULL,NULL),
('2026-11-25',1424.10,0,90.00,151.20,917.40,265.50,0,NULL,NULL),
('2026-11-26',1841.00,106.50,454.40,300.00,980.10,0,0,NULL,NULL),
('2026-11-27',4763.80,1171.00,1007.60,129.00,2456.20,0,0,NULL,NULL),
('2026-11-28',8858.30,2588.00,1894.50,236.80,4139.00,0,0,NULL,NULL),
('2026-11-29',3730.60,798.10,743.10,125.00,1641.40,423.00,0,NULL,NULL),
('2026-11-30',2720.50,185.90,641.20,0,1893.40,0,0,NULL,NULL);

-- 1. Chiusure in bozza (il trigger calcola canali e quadrature)
INSERT INTO public.outlet_daily_closings
  (company_id, outlet_id, closing_date, status, total_receipts, cash_deposit, cash_deposit_note, closed_by_name, notes)
SELECT o.company_id, o.id, s.giorno, 'bozza', s.incasso, s.versamento, s.vers_note,
       'ricostruzione da registro e banca',
       COALESCE(s.nota || ' | ', '') || 'ricostruzione novembre 2026 dal registro corrispettivi dello studio e dall''estratto conto (Amex BCC attribuita al giorno prima dell''accredito)'
FROM _stg_firenze_nov s
JOIN public.outlets o ON o.name = 'Zago Firenze'
WHERE NOT EXISTS (SELECT 1 FROM public.outlet_daily_closings c WHERE c.outlet_id = o.id AND c.closing_date = s.giorno);

-- 2. Una riga per ogni canale attivo, anche a zero
WITH dati AS (
  SELECT c.id closing_id, c.company_id, c.outlet_id, x.label, x.amount
  FROM _stg_firenze_nov s
  JOIN public.outlets o ON o.name = 'Zago Firenze'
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

-- 3. Ricalcolo dei derivati e conferma d'ufficio
UPDATE public.outlet_daily_closings SET updated_at = now()
 WHERE closed_by_name = 'ricostruzione da registro e banca' AND closing_date BETWEEN '2026-11-01' AND '2026-11-30';

UPDATE public.outlet_daily_closings SET status = 'confermata', confirmed_at = now()
 WHERE closed_by_name = 'ricostruzione da registro e banca' AND closing_date BETWEEN '2026-11-01' AND '2026-11-30'
   AND status = 'bozza';

COMMIT;

-- 4. Riscontro bancario (fuori transazione)
SELECT public.match_cash_closings_with_bank((SELECT company_id FROM public.outlets WHERE name = 'Zago Firenze'), 45, 0.01);

-- VERIFICA
-- SELECT count(*), sum(total_receipts), sum(channels_total), sum(cash_deposit),
--        count(*) FILTER (WHERE status = 'verificata')
--   FROM outlet_daily_closings c JOIN outlets o ON o.id = c.outlet_id
--  WHERE o.name = 'Zago Firenze' AND c.closing_date BETWEEN '2026-11-01' AND '2026-11-30';
-- Atteso: 30, 82.237,80, 82.237,80, 13.780,00.
