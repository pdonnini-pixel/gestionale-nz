-- ROLLBACK della NZ_ONLY_20261204_545 (applicata col nome 537): riapre la nota 3797 rata 3 dal backup
-- e annulla il collegamento con la 3657 rata 3. Solo UPDATE.
BEGIN;

UPDATE public.payables p
   SET closed_manually = b.closed_manually,
       manual_close_reason = b.manual_close_reason,
       payment_date = b.payment_date,
       notes = b.notes,
       updated_at = now()
  FROM public._bkp_fb_3797_r3_20261204 b
 WHERE b.id = p.id;

UPDATE public.payable_credit_note_links
   SET status = 'cancelled'
 WHERE credit_note_payable_id = 'bb177ee9-7017-4eca-b97b-ab1f66b0ab5a'
   AND payable_id = '1550c55f-e683-40a7-a25b-97b67e11a39d';

COMMIT;
