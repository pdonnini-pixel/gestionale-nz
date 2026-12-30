-- Rollback della 645: rimette il nome che c'era prima.
UPDATE public.payable_actions
   SET operator_name = 'Patrizio'
 WHERE id IN ('81ebe1e1-944f-4b8f-8db4-553047bbb4dc', '09239590-b73b-4cae-87a7-d7f5ab82147b',
              '0020207f-e924-4074-991a-1143530de96d', '2458339d-b6c7-49dd-abe2-23c098e8cf22')
   AND operator_name = 'Claude Code su richiesta di Patrizio';
