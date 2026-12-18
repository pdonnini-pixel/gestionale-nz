-- 582 (solo Zago) — Conto BCC finale 4177 tolto (Patrizio, 18/12/2026)
--
-- Il collegamento A-Cube BCC di Zago del 01/12/2026 (ore 11:56 di Roma) ha portato
-- anche un conto che non è di Zago (IBAN che finisce in 604177; l'IBAN completo
-- resta solo nella copia di sicurezza). Il 02/12 era stato disattivato, ma i 107
-- movimenti (05/10-01/12/2026) erano rimasti nel database e il controllo stipendi
-- del 02/12 aveva aperto due domande «Da chiarire». Patrizio, 18/12/2026: «il conto non
-- esiste, è solo un errore nello scarico», da cancellare con le due domande, e i
-- suoi numeri non devono essere visibili da nessuna parte.
--
-- Eseguita il 18/12/2026 via execute_sql, in due passi:
--  a) copia di sicurezza in tabelle senza accesso dall'API (RLS accesa, nessun GRANT):
--     _bkp_20261218_conto4177_bank_accounts (1), _acube_accounts (1),
--     _bank_transactions (107), _reconciliation_log (2), _questions (2), _messages (2);
--  b) cancellazione delle stesse righe dalle tabelle vive.
-- Le tabelle collegate in cascata (payroll_payment_links, closing_bank_matches,
-- reconciliation_coppie_escluse, bank_balances, outlet_bank_accounts) avevano 0
-- righe su quel conto, contate prima della cancellazione: nessuna copia serviva.
-- Qui sotto lo stesso lavoro, rieseguibile senza danni, più l'iscrizione del
-- conto fra gli esclusi (migration 581/583), così nessuno scarico lo riporta.
-- L'IBAN si prende dalla copia di sicurezza, per non scriverlo nel repository.

BEGIN;

DELETE FROM public.bank_document_messages
 WHERE question_id IN (SELECT q.id FROM public.bank_document_questions q
                       JOIN public.bank_transactions t ON t.id = q.bank_transaction_id
                       JOIN public.bank_accounts ba ON ba.id = t.bank_account_id
                       WHERE ba.iban LIKE 'IT%604177');
DELETE FROM public.bank_document_questions
 WHERE bank_transaction_id IN (SELECT t.id FROM public.bank_transactions t
                               JOIN public.bank_accounts ba ON ba.id = t.bank_account_id
                               WHERE ba.iban LIKE 'IT%604177');
DELETE FROM public.bank_transactions
 WHERE bank_account_id IN (SELECT id FROM public.bank_accounts WHERE iban LIKE 'IT%604177');
DELETE FROM public.acube_accounts WHERE iban LIKE 'IT%604177';
DELETE FROM public.bank_accounts  WHERE iban LIKE 'IT%604177';

INSERT INTO public.bank_conti_esclusi (company_id, iban, motivo, created_by)
SELECT b.company_id, b.iban,
       'Conto di un''altra società portato per errore dal collegamento A-Cube BCC del 01/12/2026 (Patrizio, 18/12/2026)',
       NULL
  FROM public._bkp_20261218_conto4177_bank_accounts b
ON CONFLICT (company_id, iban) DO NOTHING;

COMMIT;
