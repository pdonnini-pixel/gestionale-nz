BEGIN;
ALTER POLICY "bank_statements_company" ON public.bank_statements
  USING (company_id = (((SELECT auth.jwt()) -> 'app_metadata' ->> 'company_id'))::uuid);
COMMIT;
