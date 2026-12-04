-- Rollback della 532: si torna alle regole di prima (nessun dato da ripristinare).
DROP TRIGGER IF EXISTS trg_tickets_contenuto_solo_autore ON public.tickets;
DROP FUNCTION IF EXISTS public.trg_tickets_contenuto_solo_autore();
DROP POLICY IF EXISTS tickets_delete_solo_super_advisor ON public.tickets;
DROP POLICY IF EXISTS tickets_insert_a_proprio_nome ON public.tickets;
