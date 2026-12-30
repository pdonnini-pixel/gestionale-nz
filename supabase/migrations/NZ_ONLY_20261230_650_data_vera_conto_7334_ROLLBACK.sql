-- ROLLBACK della NZ_ONLY 650: rimette l'ora del clic (sbagliata).
UPDATE public.bank_accounts SET balance_updated_at = '2026-12-30 14:55:12.093+00'
 WHERE iban LIKE 'IT%017334' AND balance_updated_at = '2026-12-28 06:00:00.173303+00';
