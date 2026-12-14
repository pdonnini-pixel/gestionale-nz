-- NZ_ONLY 574: Valdichiana, chiusura del 27/11/2026 (Black Friday).
-- Il negozio aveva scritto i 6.452,09 euro del giorno nella riga «Fatture» e 0 nei
-- corrispettivi. Il registro corrispettivi dello studio di novembre li registra come
-- corrispettivi e Patrizio il 14/12/2026 conferma: «sono tutti corrispettivi e non fatture».
-- Si sposta l'importo: riga Fatture a 0, totale corrispettivi 6.452,09.
-- Prima: riga a65c7009-0276-4110-97bb-28e5a11b59bc amount 6452.09, total_receipts 0.
-- Il trigger fn_cash_closing_compute ricalcola invoices_total (0) e receipts_difference (0);
-- fn_cash_closing_reproject riscrive daily_revenue del giorno (lordo invariato 6.452,09).
BEGIN;
UPDATE public.outlet_daily_closing_lines
   SET amount = 0, updated_at = now()
 WHERE id = 'a65c7009-0276-4110-97bb-28e5a11b59bc'
   AND closing_id = 'e294081e-a0a9-4f50-83af-b2580cd7da62'
   AND amount = 6452.09;

UPDATE public.outlet_daily_closings
   SET total_receipts = 6452.09,
       notes = concat_ws(E'\n', notes, '14/12/2026: 6.452,09 spostati da Fatture a Corrispettivi, come nel registro dello studio (conferma di Patrizio).')
 WHERE id = 'e294081e-a0a9-4f50-83af-b2580cd7da62'
   AND total_receipts = 0;
COMMIT;
