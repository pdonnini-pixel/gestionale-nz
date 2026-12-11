-- =====================================================================
-- NZ_ONLY 568 — Roma Soratte, chiusura di mercoledi' 09/12/2026:
--               16,90 euro pagati col POS, scontrino emesso il 10/12
-- ---------------------------------------------------------------------
-- Richiesta di Patrizio dell'11/12/2026 (decisione «Dati e pagina»).
--
-- Il 09/12 alle 17:06 una cliente paga 16,90 col POS, ma il registratore
-- non emette lo scontrino: lo emette il 10/12. Quindi:
--
--   09/12  registratore 343,00   chiusura POS Nexi 359,90 (foto)
--          riga «POS MPS» dichiarata 343,00
--          MPS accredita 357,21 (terminale 00016, data rif. 09.12.26):
--          359,90 meno lo 0,75% trattenuto, come gli altri giorni
--   10/12  registratore 580,34 (elettronico 513,94 = 497,04 + 16,90)
--          POS 497,04, differenza +16,90 gia' spiegata in nota
--
-- Il POS del 09/12 e' 359,90: la riga torna a quel valore. Il
-- corrispettivo (343,00, dato fiscale, finisce in gross_revenue) NON
-- cambia, ne' cambiano contanti e ricavo del giorno. Il 09/12 avra'
-- -16,90 fra corrispettivi e incassi, il 10/12 +16,90: si compensano.
-- Il passaggio di stato confermata -> verificata dopo il riscontro non
-- manda mail (fn_cash_closing_report_dispatch esce se OLD e' confermata).
--
-- NO DATA LOSS: un UPDATE della riga solo se trova 343,00; la nota si
-- aggiunge in coda a quella della cassiera. Solo NZ.
-- =====================================================================

BEGIN;

UPDATE public.outlet_daily_closing_lines l
   SET amount = 359.90,
       updated_at = now()
  FROM public.outlet_daily_closings c, public.outlets o, public.outlet_payment_channels ch
 WHERE l.closing_id = c.id AND c.outlet_id = o.id AND ch.id = l.channel_id
   AND o.code = 'RSO' AND c.closing_date = DATE '2026-12-09'
   AND ch.label = 'POS MPS' AND l.amount = 343.00;

-- La nota fa anche scattare il ricalcolo dei totali della chiusura
-- (trg_cash_closing_compute). La proiezione su daily_revenue scatta solo
-- se cambia il corrispettivo, quindi si rilancia a mano qui sotto.
UPDATE public.outlet_daily_closings c
   SET notes = concat_ws(' | ', NULLIF(btrim(c.notes), ''),
       '11/12/2026: riga POS MPS da 343,00 (dichiarato) a 359,90, la chiusura POS Nexi del giorno: i 16,90 sono stati pagati col POS il 09/12 ma lo scontrino e'' stato emesso il 10/12, quindi il corrispettivo del 09/12 resta 343,00 e i 16,90 sono nel corrispettivo del 10/12. MPS ha accreditato 357,21. Richiesta di Patrizio.')
  FROM public.outlets o
 WHERE c.outlet_id = o.id AND o.code = 'RSO' AND c.closing_date = DATE '2026-12-09'
   AND COALESCE(c.notes, '') NOT LIKE '%riga POS MPS da 343,00%';

-- daily_revenue: gross 343,00 invariato, card_amount 343,00 -> 359,90.
SELECT public.project_cash_closing_to_daily_revenue(c.id)
  FROM public.outlet_daily_closings c, public.outlets o
 WHERE c.outlet_id = o.id AND o.code = 'RSO' AND c.closing_date = DATE '2026-12-09';

COMMIT;

-- Applicata su NZ l'11/12/2026: dopo il riscontro 09/12 e 10/12 «verificata»,
-- POS MPS 09/12 359,90 contro 357,21 accreditati, 10/12 497,04 contro 493,63.
-- Dopo l'applicazione: SELECT public.match_cash_closings_with_bank();
