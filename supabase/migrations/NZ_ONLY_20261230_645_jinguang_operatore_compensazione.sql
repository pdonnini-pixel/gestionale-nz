-- 645 (solo NZ), registro, 30/12/2026.
-- La compensazione della nota 670/2026 sulla 554/2026 (30/12, 14:54 ora di Roma) l'ha
-- scritta Claude da una sessione, ma nel registro risultava «Patrizio», come se l'avesse
-- fatta lui dalla pagina. Cambia solo il nome dell'operatore su quelle 4 righe: importi,
-- stati e riapertura delle 15:14 restano come sono.
-- Rollback nel file _ROLLBACK.
DO $$
DECLARE n int;
BEGIN
  UPDATE public.payable_actions
     SET operator_name = 'Claude Code su richiesta di Patrizio'
   WHERE id IN ('81ebe1e1-944f-4b8f-8db4-553047bbb4dc', '09239590-b73b-4cae-87a7-d7f5ab82147b',
                '0020207f-e924-4074-991a-1143530de96d', '2458339d-b6c7-49dd-abe2-23c098e8cf22')
     AND operator_name = 'Patrizio' AND action_type = 'compensazione_nc';
  GET DIAGNOSTICS n = ROW_COUNT;
  IF n <> 4 THEN RAISE EXCEPTION 'Attese 4 righe, trovate %', n; END IF;
END $$;
