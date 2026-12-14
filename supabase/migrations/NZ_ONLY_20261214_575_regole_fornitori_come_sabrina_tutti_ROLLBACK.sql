-- ROLLBACK di NZ_ONLY 575: spegne le due regole (prima non c'era nessuna regola).
UPDATE public.supplier_allocation_rules SET is_active = false, updated_at = now()
 WHERE is_active
   AND supplier_id IN ('8ed7cd4d-239a-45a3-aa63-45bb1067138e','f74cf4ae-ad7c-4f76-8859-ec0470654150')
   AND description LIKE 'Come Sabrina%';
