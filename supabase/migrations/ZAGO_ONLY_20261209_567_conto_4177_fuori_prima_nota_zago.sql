-- Solo Zago: il conto BCC di Pontassieve finale 4177 resta fuori dalla Prima
-- Nota (Patrizio, 09/12/2026: «sì, escludi il 4177»). I suoi 107 movimenti
-- restano nel database.
UPDATE public.bank_accounts
   SET escluso_prima_nota = true
 WHERE id = '2fff1c33-0c10-4319-8da9-094c7aced053'
   AND right(regexp_replace(coalesce(account_name, iban, ''), '\s', '', 'g'), 4) = '4177';
