-- 528 · Un solo elenco di chi decide ferie e permessi (Patrizio, 03/12/2026, priorità 3 della
-- revisione delle pagine: «Denise decide»).
--
-- Prima c'erano due elenchi: «Chi approva le ferie» (leave_approvers, Dipendenti → Ferie →
-- Approvazioni) e «Chi è HR» (leave_hr, Turni → Ferie del negozio). Appena leave_hr ha qualcuno,
-- ferie_motivo_no lascia decidere dal lato HR solo chi è lì (407): chi era solo fra gli approvatori
-- riceveva le mail ma non poteva decidere (Denise in New Zago).
-- Da ora l'elenco è uno (frontend: ApprovazioniFerie): «Decide» = leave_hr, «Riceve la mail» =
-- leave_approvers attivo. Qui si allineano i dati: ogni approvatore attivo con un account e un
-- profilo che può decidere entra in leave_hr. Solo aggiunte, nessuna riga cambiata o tolta.
-- Le righe aggiunte restano scritte in _bkp_528_leave_hr_aggiunti per il rollback.

BEGIN;

CREATE TABLE IF NOT EXISTS public._bkp_528_leave_hr_aggiunti (
  company_id uuid NOT NULL,
  user_id    uuid NOT NULL,
  aggiunto_il timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (company_id, user_id)
);
ALTER TABLE public._bkp_528_leave_hr_aggiunti ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public._bkp_528_leave_hr_aggiunti FROM PUBLIC, anon, authenticated;

WITH nuovi AS (
  INSERT INTO public.leave_hr (company_id, user_id, created_by)
  SELECT DISTINCT a.company_id, a.user_id, NULL::uuid
  FROM public.leave_approvers a
  JOIN public.user_profiles p ON p.id = a.user_id AND p.company_id = a.company_id
  WHERE a.attivo
    AND a.user_id IS NOT NULL
    AND COALESCE(p.is_active, true)
    AND p.role IS NOT NULL
    AND p.role::text NOT IN ('dipendente', 'operatore_cassa', 'responsabile')
  ON CONFLICT (company_id, user_id) DO NOTHING
  RETURNING company_id, user_id
)
INSERT INTO public._bkp_528_leave_hr_aggiunti (company_id, user_id)
SELECT company_id, user_id FROM nuovi
ON CONFLICT DO NOTHING;

COMMENT ON TABLE public.leave_hr IS
  'Chi decide ferie e permessi (Patrizio, 12/11/2026; elenco unico dal 03/12/2026, migration 528): si sceglie in Dipendenti → Ferie e permessi → Approvazioni, colonna «Decide». La cambia solo il Super Advisor. Chi è in elenco può decidere le richieste di tutti i negozi, salvo i profili dipendente, operatore di cassa e responsabile.';

COMMIT;
