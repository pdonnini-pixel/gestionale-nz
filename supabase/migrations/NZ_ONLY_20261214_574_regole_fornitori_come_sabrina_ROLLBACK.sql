-- ROLLBACK di NZ_ONLY 574: rimette le regole di prima e toglie quelle «Come Sabrina».
-- ORDINE: prima il ROLLBACK della 575, poi questo (il filtro sulla descrizione spegnerebbe anche le regole della 575).
-- Le regole nuove si spengono (is_active=false), non si cancellano.
BEGIN;
UPDATE public.supplier_allocation_rules
   SET is_active = false, updated_at = now()
 WHERE is_active AND description LIKE 'Come Sabrina (file fatture d''acquisto novembre 2026%';
UPDATE public.supplier_allocation_rules r
   SET is_active = true, updated_at = now()
 WHERE r.id IN (SELECT id FROM public._bkp_regole_fornitori_574);
-- Le classificazioni a mano messe dalla 574 (riconoscibili dalla nota) si tolgono:
DELETE FROM public.invoice_cost_overrides
 WHERE note LIKE 'Come Sabrina, file fatture d''acquisto novembre 2026:%';
COMMIT;
