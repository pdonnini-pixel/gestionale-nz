-- NZ_ONLY_20261214_572_humatics_aggancio_sbagliato.sql
-- Solo NZ (xfvfxsvqpnpvibgeqpqp): correzione di dati vivi di questa azienda. Su Zago non si applica.
--
-- IL CASO. Il movimento del 01/12/2026 da -2.674,03 sul conto Banco Fiorentino
-- (da5e6222-90cc-4a23-a279-4cf8648aab12) e' l'effetto della distinta del 30/11:
-- la riga di distinta lo dice lei stessa, «HUMATICS SRL — FATTURE 26103269 - 1,
-- 26102826 - 1, 26102792 - 1*», 2.673,63, scadenza 01/12, match_status confirmed,
-- con matched_payable_ids sulle tre scadenze (230,48 + 1.467,15 + 976,00).
-- 2.673,63 + 0,40 di commissione = 2.674,03, al centesimo.
--
-- L'ERRORE. L'11/12/2026 alle 09:17 un aggancio a mano (reconciliation_log
-- 42385359-b614-4665-93eb-d6840ba69b1e, «abbinamento manuale via reconcile_movement»,
-- performed_by NULL, quindi da service role) ha attaccato a quel movimento la
-- fattura 26103688 da 1.231,88 con scadenza 31/12/2026, che in quell'effetto non
-- c'e': non compare nella riga di distinta, payable_in_distinta_for_movement da'
-- false, e la scadenza non ha nessuna payable_actions (nessuna disposizione).
-- Conseguenze: una fattura non ancora scaduta risulta pagata il 01/12, e il
-- movimento conta come riconciliato con 1.442,15 scoperti.
--
-- COSA FA QUESTA MIGRATION (autorizzata da Patrizio il 14/12/2026):
--   1. backup completo delle righe toccate (payables, log, movimento);
--   2. la 26103688 torna scadenza aperta al 31/12 (aggancio, importo pagato e data
--      di pagamento azzerati), con nota datata in coda alle precedenti;
--   3. la riga di log dell'aggancio sbagliato passa a 'rejected';
--   4. le tre fatture della riga di distinta si agganciano al movimento come
--      collegamento: sono gia' pagate dal percorso RiBa, nessun importo cambia.
-- Il movimento resta riconciliato: 2.673,63 di effetti piu' 0,40 di commissione.
--
-- ATTENZIONE: le tre tabelle di backup qui sotto sono nate con SELECT concesso ad
-- anon e authenticated e senza RLS (un CREATE TABLE AS in public eredita i permessi
-- di default e non accende la RLS). Le ha chiuse subito la
-- NZ_ONLY_20261214_573_bkp_humatics_fuori_dall_api.sql. Chi copia questa migration
-- metta REVOKE e ENABLE ROW LEVEL SECURITY qui dentro, non in una migration dopo.
--
-- Rollback: NZ_ONLY_20261214_572_humatics_aggancio_sbagliato_ROLLBACK.sql

BEGIN;

-- 1. BACKUP. ATTENZIONE: un CREATE TABLE AS in public eredita i SELECT di default
--    (anon e authenticated) e non accende la RLS. Qui mancano REVOKE e
--    ENABLE ROW LEVEL SECURITY: li mette la 573, subito dopo. Chi copia il pattern
--    li scriva qui dentro.
CREATE TABLE IF NOT EXISTS public._bkp_humatics_572_payables_20261214 AS
SELECT * FROM public.payables
 WHERE id IN ('35fff9a0-e9b1-45c2-bb39-322a0e030a11',
              '89085f16-c6db-4c9f-9eef-a2c5b197c424',
              'baa60ff8-2506-4e56-a2c2-9df767d66a7c',
              'e291ad97-8eae-472e-8c04-0a164023f873');

CREATE TABLE IF NOT EXISTS public._bkp_humatics_572_log_20261214 AS
SELECT * FROM public.reconciliation_log
 WHERE id = '42385359-b614-4665-93eb-d6840ba69b1e';

CREATE TABLE IF NOT EXISTS public._bkp_humatics_572_mov_20261214 AS
SELECT * FROM public.bank_transactions
 WHERE id = 'da5e6222-90cc-4a23-a279-4cf8648aab12';

-- 2. GUARDIE: se lo stato di partenza non e' quello descritto, non si tocca niente.
--    Chi copia il pattern controlli anche che i backup del log e del movimento
--    abbiano una riga a testa: la versione applicata su NZ contava solo le quattro
--    scadenze (rilievo del revisore del database, 14/12).
DO $$
DECLARE
  v_n integer;
BEGIN
  SELECT count(*) INTO v_n FROM public._bkp_humatics_572_payables_20261214;
  IF v_n <> 4 THEN
    RAISE EXCEPTION 'Attese 4 scadenze nel backup, trovate %', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.payables
   WHERE id = '35fff9a0-e9b1-45c2-bb39-322a0e030a11'
     AND invoice_number = '26103688'
     AND gross_amount = 1231.88
     AND due_date = DATE '2026-12-31'
     AND bank_transaction_id = 'da5e6222-90cc-4a23-a279-4cf8648aab12';
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La 26103688 non e'' nello stato atteso (agganciata al movimento del 01/12)';
  END IF;

  -- le tre della riga di distinta: pagate, senza movimento, somma 2.673,63
  SELECT count(*) INTO v_n FROM public.payables
   WHERE id IN ('89085f16-c6db-4c9f-9eef-a2c5b197c424',
                'baa60ff8-2506-4e56-a2c2-9df767d66a7c',
                'e291ad97-8eae-472e-8c04-0a164023f873')
     AND status = 'pagato' AND bank_transaction_id IS NULL;
  IF v_n <> 3 THEN
    RAISE EXCEPTION 'Le tre fatture della distinta non sono pagate e libere da movimento (trovate %)', v_n;
  END IF;

  SELECT count(*) INTO v_n FROM public.riba_distinta_lines
   WHERE raw_due_date = DATE '2026-12-01' AND raw_amount = 2673.63
     AND matched_payable_ids @> ARRAY['89085f16-c6db-4c9f-9eef-a2c5b197c424',
                                      'baa60ff8-2506-4e56-a2c2-9df767d66a7c',
                                      'e291ad97-8eae-472e-8c04-0a164023f873']::uuid[];
  IF v_n <> 1 THEN
    RAISE EXCEPTION 'La riga di distinta del 01/12 da 2.673,63 con le tre fatture non si trova';
  END IF;
END $$;

-- 3. La 26103688 torna scadenza aperta al 31/12
UPDATE public.payables
   SET bank_transaction_id = NULL,
       amount_paid         = 0,
       payment_date        = NULL,
       is_provisional_paid = false,
       provisional_paid_at = NULL,
       notes = COALESCE(notes || E'\n', '') ||
               '14/12/2026 (migration 572): tolto l''aggancio al movimento del 01/12 da 2.674,03. '
               'Quell''effetto e'' delle fatture 26102792, 26102826 e 26103269 (riga di distinta del 30/11, '
               '2.673,63 piu'' 0,40 di commissione). Scadenza riaperta al 31/12/2026.'
 WHERE id = '35fff9a0-e9b1-45c2-bb39-322a0e030a11';

-- 4. La riga di log dell'aggancio sbagliato passa a rejected
UPDATE public.reconciliation_log
   SET status = 'rejected',
       notes  = COALESCE(notes, '') ||
                ' | 14/12/2026 (migration 572): aggancio annullato, la fattura non e'' in quell''effetto '
                '(la riga di distinta del 01/12 da 2.673,63 porta 26102792, 26102826 e 26103269)'
 WHERE id = '42385359-b614-4665-93eb-d6840ba69b1e';

-- 5. Le tre fatture della riga di distinta si agganciano al movimento (solo collegamento)
UPDATE public.payables
   SET bank_transaction_id = 'da5e6222-90cc-4a23-a279-4cf8648aab12'
 WHERE id IN ('89085f16-c6db-4c9f-9eef-a2c5b197c424',
              'baa60ff8-2506-4e56-a2c2-9df767d66a7c',
              'e291ad97-8eae-472e-8c04-0a164023f873')
   AND bank_transaction_id IS NULL;

INSERT INTO public.reconciliation_log
  (company_id, bank_transaction_id, payable_id, match_type, confidence,
   status, notes, applied_amount, linked_only, performed_at)
SELECT p.company_id,
       'da5e6222-90cc-4a23-a279-4cf8648aab12',
       p.id,
       'manual',
       100.00,
       'applied',
       'migration 572: collegamento all''effetto del 01/12 da 2.674,03, che la riga di distinta del 30/11 '
       'assegna a questa fattura (2.673,63 piu'' 0,40 di commissione). Gia'' pagata dal percorso RiBa: '
       'nessuna doppia scrittura.',
       p.gross_amount,
       true,
       now()
  FROM public.payables p
 WHERE p.id IN ('89085f16-c6db-4c9f-9eef-a2c5b197c424',
                'baa60ff8-2506-4e56-a2c2-9df767d66a7c',
                'e291ad97-8eae-472e-8c04-0a164023f873');

-- 6. Il movimento resta riconciliato: ora e' coperto davvero
UPDATE public.bank_transactions
   SET is_reconciled = true
 WHERE id = 'da5e6222-90cc-4a23-a279-4cf8648aab12';

COMMIT;
