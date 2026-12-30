-- NZ_ONLY 650 - Il conto BCC 7334 torna a mostrare la data del suo ultimo dato vero.
-- 28/12/2026 07:00 ora di Roma: ultimo scarico in cui la banca lo ha mandato. L'ora del
-- 30/12 15:55 l'aveva scritta «Aggiorna conti e movimenti» (vedi 649). Il saldo non cambia.
UPDATE public.bank_accounts ba SET balance_updated_at = '2026-12-28 06:00:00.173303+00'
  FROM public.acube_accounts a
 WHERE a.uuid = ba.acube_account_uuid AND NOT a.enabled
   AND ba.is_active AND ba.iban LIKE 'IT%017334'
   AND ba.balance_updated_at >= '2026-12-30 14:55:00+00';
