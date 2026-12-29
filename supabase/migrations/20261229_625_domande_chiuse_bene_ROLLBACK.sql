-- ROLLBACK di 20261229_625_domande_chiuse_bene.sql — NZ + Zago.
--
-- Rimette la versione della 622, cioe' quella con i quattro difetti che la 625 ha
-- corretto: il criterio della carta che guarda solo `ct.payable_id`, il nome
-- sbagliato del tipo della distinta, i due rami che non scattano sul movimento
-- sparito e l'UPDATE senza controllo dello stato. **Non e' una buona idea**: serve
-- solo se la 625 avesse rotto qualcosa, e allora e' meglio togliere del tutto la
-- chiusura automatica con il rollback della 623 e poi della 622.
--
-- Per questo qui non si riscrive il corpo vecchio: si rimanda al file della 622, che
-- contiene la versione esatta da riapplicare. Eseguire quel file (la sua parte
-- `CREATE OR REPLACE FUNCTION public.bank_doc_questions_chiudi_risolte`) riporta
-- indietro la funzione.
--
-- Le domande gia' chiuse restano chiuse: il loro problema non c'e' piu'.

-- Nessuna istruzione: vedi sopra.
SELECT 'Per tornare alla 622 riapplicare il suo CREATE OR REPLACE' AS istruzione;
