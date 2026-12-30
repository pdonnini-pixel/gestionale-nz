-- ROLLBACK della 20261230_629 — toglie il controllo del conto dal riscontro incassi.
--
-- La 629 innesta nel corpo vivo di match_cash_closings_with_bank, in tre punti, il
-- controllo che il movimento bancario stia sul conto del canale di incasso. Qui si fa
-- l'innesto al contrario: si ricostruiscono gli stessi blocchi (due con 7 spazi di
-- indentazione, uno con 11) e li si toglie, verificando prima che compaiano
-- esattamente quelle volte. Se i conti non tornano, non cambia niente.
--
-- Da eseguire solo se il controllo del conto crea un problema peggiore di quello che
-- risolve (incassi veri che restano senza riscontro). Prima, guardare se il caso vero
-- non sia invece un canale con il conto sbagliato in scheda: era cosi' per «POS MPS
-- Amex» (NZ_ONLY 628).
--
-- Tenant: NZ + Zago.

BEGIN;

DO $do$
DECLARE
  v_src text;
  v_a   text;
  v_b   text;
  v_na  integer;
  v_nb  integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'match_cash_closings_with_bank';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'match_cash_closings_with_bank non esiste su questo database';
  END IF;
  IF position('629:' in v_src) = 0 THEN
    RAISE NOTICE 'match_cash_closings_with_bank: la 629 non e'' applicata, non la tocco';
    RETURN;
  END IF;

  v_a :=
    '       -- 629: e il movimento deve essere sul conto del canale. Il codice del' || E'\n' ||
    '       -- terminale sono le ultime cinque cifre di un numero in causale: da solo' || E'\n' ||
    '       -- non basta, perche'' un terminale di un''altra attivita'' puo'' finire con le' || E'\n' ||
    '       -- stesse cifre (e'' successo: 55 accrediti su Franciacorta, migration 627).' || E'\n' ||
    '       AND (ch.bank_account_id IS NULL' || E'\n' ||
    '            OR NOT EXISTS (SELECT 1 FROM public.bank_transactions b629' || E'\n' ||
    '                            WHERE b629.id = ANY (r.ids)' || E'\n' ||
    '                              AND b629.bank_account_id IS DISTINCT FROM ch.bank_account_id))' || E'\n';

  v_b :=
    '           -- 629: e il movimento deve essere sul conto del canale (vedi sopra).' || E'\n' ||
    '           AND (ch.bank_account_id IS NULL' || E'\n' ||
    '                OR NOT EXISTS (SELECT 1 FROM public.bank_transactions b629' || E'\n' ||
    '                                WHERE b629.id = ANY (r.ids)' || E'\n' ||
    '                                  AND b629.bank_account_id IS DISTINCT FROM ch.bank_account_id))' || E'\n';

  v_na := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  v_nb := (length(v_src) - length(replace(v_src, v_b, ''))) / length(v_b);
  IF v_na <> 2 OR v_nb <> 1 THEN
    RAISE EXCEPTION 'il rollback della 629 non trova i blocchi attesi (7 spazi: %, 11 spazi: %)', v_na, v_nb;
  END IF;

  v_src := replace(v_src, v_a, '');
  v_src := replace(v_src, v_b, '');

  IF position('629:' in v_src) > 0 THEN
    RAISE EXCEPTION 'resta traccia della 629 nel corpo: non eseguo';
  END IF;

  EXECUTE v_src;
  RAISE NOTICE 'match_cash_closings_with_bank: tolto il controllo del conto';
END
$do$;

COMMIT;
