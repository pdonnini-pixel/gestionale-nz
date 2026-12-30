-- 20261230_629_riscontro_incassi_controlla_il_conto.sql — NZ + Zago.
--
-- IL CASO (Patrizio, 30/12/2026). Il riscontro degli incassi abbinava un accredito
-- POS alla riga di chiusura di un negozio guardando **solo** il codice del terminale,
-- mai il conto su cui l'accredito e' arrivato. Il codice si ricava dalle ultime cinque
-- cifre del numero scritto in causale (`cash_bank_terminal_code`), e i terminali dei
-- negozi sono identificati proprio da quelle cinque cifre: basta che un'altra
-- attivita', su un altro conto, abbia un terminale che finisce con le stesse cifre e i
-- suoi incassi diventano il riscontro di un nostro negozio.
--
-- E' successo davvero: 55 accrediti di un conto che non era di New Zago, 21.335,88 €
-- su 30 chiusure di Franciacorta, perche' quel terminale finiva come il POS BCC di
-- Franciacorta. Il conto e' stato tolto con la 627, ma il buco restava aperto per il
-- prossimo caso.
--
-- LA CORREZIONE. Nei tre punti in cui il riscontro cerca il canale dal codice del
-- terminale, il movimento deve essere **sul conto del canale**. Se il canale non ha un
-- conto in scheda non si pretende niente, come prima. Il ramo dei contanti questo
-- controllo ce l'aveva gia'.
--
-- PRIMA DI QUESTA, su NZ, la 628: i canali «POS MPS Amex» avevano in scheda il conto
-- BCC mentre gli accrediti arrivano su MPS (1.290 abbinamenti su 1.290). Senza quella
-- correzione questo controllo li avrebbe buttati via tutti. Su Zago non serviva:
-- verificato che ogni canale torna con il conto della sua scheda.
--
-- COME: innesto sul testo vivo (pg_get_functiondef + replace), con il controllo che le
-- righe da sostituire siano esattamente quelle attese (due con un'indentazione, una
-- con l'altra).
--
-- Rollback: 20261230_629_riscontro_incassi_controlla_il_conto_ROLLBACK.sql

BEGIN;

DO $do$
DECLARE
  v_src  text;
  v_a    text := '       AND public.cash_bank_norm_code(ch.terminal_code) = r.code';
  v_b    text := '           AND public.cash_bank_norm_code(ch.terminal_code) = r.code';
  v_na   integer;
  v_nb   integer;
BEGIN
  SELECT pg_get_functiondef(p.oid) INTO v_src
    FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
   WHERE n.nspname = 'public' AND p.proname = 'match_cash_closings_with_bank';

  IF v_src IS NULL THEN
    RAISE EXCEPTION 'match_cash_closings_with_bank non esiste su questo database';
  END IF;

  IF position('629:' in v_src) > 0 THEN
    RAISE NOTICE 'match_cash_closings_with_bank: gia aggiornata, non la tocco';
    RETURN;
  END IF;

  -- Le due righe con 7 spazi (rami A-Amex e A-POS) e quella con 11 (ramo B-Amex).
  -- Il confronto parte dal newline: la riga a 7 spazi e' sottostringa di quella a 11,
  -- e senza l'ancora il conteggio dava 3 invece di 2 (la guardia l'ha fermato).
  v_a := E'\n' || v_a || E'\n';
  v_b := E'\n' || v_b || E'\n';
  v_na := (length(v_src) - length(replace(v_src, v_a, ''))) / length(v_a);
  v_nb := (length(v_src) - length(replace(v_src, v_b, ''))) / length(v_b);
  IF v_na <> 2 OR v_nb <> 1 THEN
    RAISE EXCEPTION 'la 629 non trova i punti attesi (7 spazi: %, 11 spazi: %)', v_na, v_nb;
  END IF;

  v_src := replace(v_src, v_a,
    v_a ||
    '       -- 629: e il movimento deve essere sul conto del canale. Il codice del' || E'\n' ||
    '       -- terminale sono le ultime cinque cifre di un numero in causale: da solo' || E'\n' ||
    '       -- non basta, perche'' un terminale di un''altra attivita'' puo'' finire con le' || E'\n' ||
    '       -- stesse cifre (e'' successo: 55 accrediti su Franciacorta, migration 627).' || E'\n' ||
    '       AND (ch.bank_account_id IS NULL' || E'\n' ||
    '            OR NOT EXISTS (SELECT 1 FROM public.bank_transactions b629' || E'\n' ||
    '                            WHERE b629.id = ANY (r.ids)' || E'\n' ||
    '                              AND b629.bank_account_id IS DISTINCT FROM ch.bank_account_id))' || E'\n');

  v_src := replace(v_src, v_b,
    v_b ||
    '           -- 629: e il movimento deve essere sul conto del canale (vedi sopra).' || E'\n' ||
    '           AND (ch.bank_account_id IS NULL' || E'\n' ||
    '                OR NOT EXISTS (SELECT 1 FROM public.bank_transactions b629' || E'\n' ||
    '                                WHERE b629.id = ANY (r.ids)' || E'\n' ||
    '                                  AND b629.bank_account_id IS DISTINCT FROM ch.bank_account_id))' || E'\n');

  EXECUTE v_src;
  RAISE NOTICE 'match_cash_closings_with_bank: il riscontro ora pretende il conto del canale';
END
$do$;

COMMIT;
