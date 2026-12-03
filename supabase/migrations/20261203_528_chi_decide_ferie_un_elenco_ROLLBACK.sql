-- Rollback 528: toglie da leave_hr solo le righe che la 528 aveva aggiunto.
BEGIN;
DELETE FROM public.leave_hr h
USING public._bkp_528_leave_hr_aggiunti b
WHERE h.company_id = b.company_id AND h.user_id = b.user_id;
DROP TABLE IF EXISTS public._bkp_528_leave_hr_aggiunti;
COMMIT;
