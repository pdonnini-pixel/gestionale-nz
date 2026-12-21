-- 20261221_600 — Chiusura di cassa: vendite pagate ma senza scontrino fiscale.
--
-- Nata da Valdichiana, 20/12/2026: alle 19:40 una vendita da 92,96 € pagata
-- con Bancomat non ha avuto lo scontrino fiscale (carta finita, MODA l'ha
-- registrata come annullo). L'incasso vero era 11.093,99 €, il corrispettivo
-- fiscale 11.001,03 €. POS e cassetto tornavano al centesimo.
--
-- La cassiera, dalla pagina della chiusura, segna l'importo: totale e contanti
-- restano quelli veri, il controllo serale la mostra all'amministrazione come
-- vendita da regolarizzare con lo studio invece che come errore.
--
-- Solo una colonna nuova, nullable: nessun dato esistente cambia. Il trigger
-- fn_cash_closing_compute non la usa (le due quadrature non cambiano).
-- Applicare su NZ e Zago (Made escluso, regola #0).

BEGIN;

ALTER TABLE public.outlet_daily_closings
  ADD COLUMN IF NOT EXISTS unreceipted_sales numeric(12,2);

ALTER TABLE public.outlet_daily_closings
  DROP CONSTRAINT IF EXISTS outlet_daily_closings_unreceipted_sales_pos;
ALTER TABLE public.outlet_daily_closings
  ADD CONSTRAINT outlet_daily_closings_unreceipted_sales_pos
  CHECK (unreceipted_sales IS NULL OR unreceipted_sales > 0);

COMMENT ON COLUMN public.outlet_daily_closings.unreceipted_sales IS
  'Vendite pagate (dentro total_receipts e nei pagamenti) ma senza scontrino fiscale, segnate dalla cassiera: da regolarizzare con lo studio. Migration 600.';

COMMIT;
