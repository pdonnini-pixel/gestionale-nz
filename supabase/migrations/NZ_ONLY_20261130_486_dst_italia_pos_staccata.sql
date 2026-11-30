-- =====================================================================
-- NZ_ONLY 486 — Stacca la pro forma DST ITALIA dal POS di Figline, e la fattura torna da pagare
-- =====================================================================
-- Solo NZ: correzione di dati su una fattura e un movimento di NZ.
-- Da applicare DOPO la 443 (usa `escludi_coppia`) e la 485 (che toglie la causa).
--
-- La storia:
--  * 06/10/2026 — pro forma 247/2026 di DST ITALIA AMF S.R.L.S. (Ariccia, RM),
--    231,80, assistenza annua sul registratore Epson matr. 99IEB122365.
--  * 05/11/2026 — la fattura viene messa in distinta sulla BCC Valdarno
--    Fiorentino, a saldo, per 231,80 (riga in `payable_actions`).
--  * 26/11/2026 — il giro notturno la chiude contro un pagamento col POS della
--    carta *453 fatto il 20/11 a Figline Valdarno da 230,94, prendendo
--    l'identità dalla distinta. Vedi la 485 per il perché non vale.
--  * 30/11/2026 — controllo settimanale: staccato, con la decisione di Patrizio.
--
-- COSA SI RIMETTE COM'ERA. Qui, al contrario della 445 della settimana scorsa,
-- la fattura NON era pagata davvero: l'ha chiusa il motore. Quindi torna aperta
-- per intero e torna ad aspettare il suo bonifico:
--   amount_paid 231,80 → 0, payment_date 20/11 → vuota, stato pagato → scaduto
--   (scadenza 06/10/2026, quindi scaduta), movimento staccato.
-- Il conto di pagamento (BCC Valdarno) e la riga della distinta NON si toccano:
-- la disposizione del 05/11 è un fatto, e quando il bonifico arriverà
-- sull'estratto il motore lo riconoscerà dal ramo della distinta, che per i
-- bonifici funziona.
--
-- Non si usa `undo_reconcile_movement` per due motivi: la riga di log ha
-- `applied_amount` NULL, quindi quella funzione risponderebbe «not_applicable»;
-- e qui serve riportare lo stato a mano, con il controllo finale qui sotto.
--
-- PERCHÉ LE DUE NOTE QUI SOTTO DICONO «migration 470». Questo file è nato come
-- 470, è stato applicato così, e le due note sono finite nei dati veri
-- (`payables.notes` e `reconciliation_log.notes`) con quel numero dentro. Poi i
-- revisori hanno visto che 470 e 471 erano già usati su `main` da altre
-- sessioni, e i file sono diventati 485 e 486. Le note nei dati NON si
-- riscrivono: sono dato vero, e una nota datata non si ritocca. Quindi il testo
-- resta come è stato scritto, e la mappa («470 nelle note = 485 nel repo») sta
-- in MOTORE_RICONCILIAZIONE_NOTE.md. I commenti dentro il codice del motore,
-- invece, sono stati allineati al numero nuovo dalla 485.
--
-- `cash_movement_id` non si scrive: è una colonna generata da
-- `bank_transaction_id` e si azzera da sé (lezione della 445).
--
-- Backup prima della modifica (SELECT completa eseguita nella sessione del
-- 30/11/2026, valori qui per memoria):
--   payables e1b50550-a88a-4388-8c06-2db1ca1814d7
--     247/2026 | DST ITALIA AMF S.R.L.S. | gross 231,80 | document_type proforma
--     amount_paid 231,80 | amount_remaining 0,00 | status pagato
--     payment_date 2026-11-20 | closed_manually false | previous_status NULL
--     payment_method bonifico_ordinario | bank_transaction_id 02ce1645-...
--   bank_transactions 02ce1645-0db1-46e7-8ff8-2e07de6a30a5
--     20/11/2026 | -230,94 | «Operazione POS Eurozona ... Carta *453 MW FIGLINE
--     VALDARNO FIGLINE E INC IT» | is_reconciled true
--   reconciliation_log 4cb8c299-6297-48cc-8de0-77fc4de5a3a5
--     applied | auto_exact | 84,09 (importo 48,14 + nome 0,95 + banca 10 +
--     distinta 25) | applied_amount NULL
-- =====================================================================

BEGIN;

-- 1. La fattura torna da pagare: non è mai stata pagata, l'aveva chiusa il motore.
UPDATE public.payables
   SET amount_paid = 0,
       payment_date = NULL,
       status = 'scaduto',
       bank_transaction_id = NULL,
       updated_at = now(),
       notes = COALESCE(notes, '')
         || ' | 30/11/2026: il giro notturno del 26/11 l''aveva chiusa contro un pagamento col POS della carta *453 a Figline Valdarno (230,94 del 20/11), prendendo l''identità dalla distinta del 05/11. DST ITALIA AMF ha sede ad Ariccia e si paga con bonifico: l''aggancio era sbagliato e la fattura torna da pagare, in attesa del bonifico della distinta. Vedi la migration 470.'
 WHERE id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7'
   AND bank_transaction_id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5';

-- 2. La riga di log si chiude, con il perché scritto dentro. Si cerca per coppia
--    e stato, non per id: di righe `applied` per quella coppia ce n'è una sola
--    (4cb8c299-...), e scrivere l'id a mano è il modo più facile per sbagliare un
--    carattere e aggiornare zero righe senza accorgersene.
UPDATE public.reconciliation_log
   SET status = 'rejected',
       notes = COALESCE(notes, '')
         || ' | 30/11/2026: annullato al controllo settimanale. L''identità veniva solo dalla distinta del 05/11 (25 punti su 84), e una distinta si paga per bonifico, non col POS di una carta. Il fornitore ha sede ad Ariccia, il POS è a Figline Valdarno, e gli importi non combaciano (231,80 contro 230,94). Deciso da Patrizio il 30/11/2026; causa tolta dalla migration 470.'
 WHERE payable_id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7'
   AND bank_transaction_id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5'
   AND status = 'applied';

-- 3. Il movimento POS torna libero: è una spesa di negozio da sistemare altrove.
UPDATE public.bank_transactions
   SET is_reconciled = false,
       reconciled_at = NULL,
       reconciled_invoice_id = NULL
 WHERE id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5'
   AND reconciled_invoice_id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7';

-- 4. La coppia entra fra le escluse (443): il motore non la rifà più.
SELECT public.escludi_coppia(
  '02ce1645-0db1-46e7-8ff8-2e07de6a30a5',
  'e1b50550-a88a-4388-8c06-2db1ca1814d7',
  'Deciso da Patrizio il 30/11/2026: il POS della carta *453 a Figline Valdarno (230,94 del 20/11) non è il pagamento della pro forma DST ITALIA AMF 247/2026 (231,80), che ha sede ad Ariccia e si paga con bonifico ed era in distinta dal 05/11. Aggancio fatto dal motore il 26/11 e staccato il 30/11.'
);

-- 5. Lo stato finale si verifica qui, non a occhio dopo: se una UPDATE non ha
--    trovato la sua riga la migration si ferma e non lascia un lavoro a metà.
--    Il controllo è sullo stato finale, così il file si può rieseguire.
DO $verifica$
DECLARE
  v_pay RECORD;
  v_bt RECORD;
  v_applied int;
BEGIN
  SELECT bank_transaction_id, cash_movement_id, status::text AS status, payment_date,
         amount_paid, amount_remaining
    INTO v_pay FROM public.payables WHERE id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7';
  IF v_pay IS NULL THEN
    RAISE EXCEPTION '486: la pro forma DST 247/2026 non c''è: non è questo il tenant giusto';
  END IF;
  IF v_pay.bank_transaction_id IS NOT NULL OR v_pay.cash_movement_id IS NOT NULL THEN
    RAISE EXCEPTION '486: la fattura ha ancora un movimento agganciato (%, %)', v_pay.bank_transaction_id, v_pay.cash_movement_id;
  END IF;
  IF v_pay.status <> 'scaduto' OR v_pay.payment_date IS NOT NULL
     OR v_pay.amount_paid <> 0 OR v_pay.amount_remaining <> 231.80 THEN
    RAISE EXCEPTION '486: la fattura non è tornata da pagare come doveva (% | % | % | %)',
      v_pay.status, v_pay.payment_date, v_pay.amount_paid, v_pay.amount_remaining;
  END IF;

  SELECT is_reconciled, reconciled_invoice_id INTO v_bt
    FROM public.bank_transactions WHERE id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5';
  IF v_bt IS NULL OR COALESCE(v_bt.is_reconciled, false) OR v_bt.reconciled_invoice_id IS NOT NULL THEN
    RAISE EXCEPTION '486: il movimento POS del 20/11 non è tornato libero';
  END IF;

  SELECT count(*) INTO v_applied FROM public.reconciliation_log
   WHERE payable_id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7'
     AND bank_transaction_id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5'
     AND status = 'applied';
  IF v_applied <> 0 THEN
    RAISE EXCEPTION '486: ci sono ancora % righe di log applied per quella coppia', v_applied;
  END IF;

  IF NOT public.coppia_esclusa('02ce1645-0db1-46e7-8ff8-2e07de6a30a5',
                               'e1b50550-a88a-4388-8c06-2db1ca1814d7') THEN
    RAISE EXCEPTION '486: la coppia non è finita fra le escluse';
  END IF;
END
$verifica$;

COMMIT;

-- =====================================================================
-- Verifica (solo NZ) — le stesse query, da rileggere a mano
-- =====================================================================
--   SELECT status, payment_date, amount_paid, amount_remaining, bank_transaction_id
--     FROM public.payables WHERE id = 'e1b50550-a88a-4388-8c06-2db1ca1814d7';
--   -- attesi: scaduto, NULL, 0.00, 231.80, NULL
--
--   SELECT is_reconciled, reconciled_invoice_id FROM public.bank_transactions
--    WHERE id = '02ce1645-0db1-46e7-8ff8-2e07de6a30a5';
--   -- attesi: false, NULL
--
--   SELECT public.coppia_esclusa('02ce1645-0db1-46e7-8ff8-2e07de6a30a5',
--                                'e1b50550-a88a-4388-8c06-2db1ca1814d7');
--   -- atteso: true
-- =====================================================================
