-- NZ_ONLY 575 — Seguito della 574: due fornitori nuovi senza regola che Sabrina, nel file
-- delle fatture d'acquisto di novembre 2026, mette su «TUTTI I PUNTI VENDITA».
--  - G&K GROUP (borsette, merce): riparto come il preventivo acquisti 2026 (lo stesso di MIAN, MY DREAM, GRUPPO FB);
--  - MICRO II (lampadine): riparto come i costi di struttura.
-- Nessuno dei due aveva una regola attiva: non si spegne niente.
BEGIN;
CREATE TEMP TABLE _r(supplier_id uuid, outlet text, pct numeric, tipo text) ON COMMIT DROP;
INSERT INTO _r VALUES
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','BARBERINO',12.43,'merce'),
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','BRUGNATO',10.03,'merce'),
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','FRANCIACORTA',14.25,'merce'),
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','PALMANOVA',10.97,'merce'),
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','ROMA SORATTE',4.36,'merce'),
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','TORINO',11.12,'merce'),
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','VALDICHIANA',20.62,'merce'),
 ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','VALMONTONE',16.22,'merce'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','BARBERINO',12.06,'struttura'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','BRUGNATO',9.61,'struttura'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','FRANCIACORTA',14.54,'struttura'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','PALMANOVA',10.69,'struttura'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','ROMA SORATTE',4.44,'struttura'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','TORINO',11.27,'struttura'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','VALDICHIANA',20.08,'struttura'),
 ('f74cf4ae-ad7c-4f76-8859-ec0470654150','VALMONTONE',17.31,'struttura');

WITH nuove AS (
  INSERT INTO public.supplier_allocation_rules (company_id, supplier_id, allocation_mode, description, is_active, created_by)
  SELECT s.company_id, s.id, 'SPLIT_PCT',
         'Come Sabrina (file fatture d''acquisto novembre 2026, Note piede): tutti i punti vendita, come ' ||
         CASE t.tipo WHEN 'merce' THEN 'il preventivo acquisti 2026' ELSE 'i costi di struttura' END,
         true, NULL
  FROM (SELECT DISTINCT supplier_id, tipo FROM _r) t
  JOIN public.suppliers s ON s.id = t.supplier_id
  WHERE NOT EXISTS (SELECT 1 FROM public.supplier_allocation_rules r WHERE r.supplier_id = s.id AND r.is_active)
  RETURNING id, supplier_id, company_id
)
INSERT INTO public.supplier_allocation_details (rule_id, outlet_id, percentage)
SELECT n.id, o.id, x.pct
FROM nuove n JOIN _r x ON x.supplier_id = n.supplier_id
JOIN public.outlets o ON o.company_id = n.company_id AND o.name = x.outlet;
COMMIT;
