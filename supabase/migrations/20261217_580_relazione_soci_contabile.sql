-- 580 — Relazione ai soci aperta anche al ruolo contabile
--
-- Patrizio, 17/12/2026: «aggiungi alla funzione contabile anche la pagina relazione ai soci».
-- Cambia solo l'elenco dei ruoli ammessi in relazione_soci (migration 533): super_advisor, ceo e ora contabile.
-- Il resto della funzione è identico alla 533 (stesso corpo del database vivo al 17/12/2026, NZ e Zago uguali).
-- SECURITY INVOKER: valgono sempre le RLS di ogni tabella. Solo letture, niente di distruttivo.
--
-- Applicata su NZ → Zago (Made fuori dal 03/11/2026).
-- Rollback: 20261217_580_relazione_soci_contabile_ROLLBACK.sql

CREATE OR REPLACE FUNCTION public.relazione_soci(p_anno integer)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_cid uuid := (SELECT public.get_my_company_id());
  v_ruolo text := (SELECT public.get_my_role())::text;
  v_oggi date := (now() AT TIME ZONE 'Europe/Rome')::date;
  v_rif date;
  v_rif0 date := make_date(p_anno - 1, 12, 31);
BEGIN
  IF v_ruolo IS NULL OR v_ruolo NOT IN ('super_advisor', 'ceo', 'contabile') THEN
    RAISE EXCEPTION 'La relazione ai soci è riservata al Super Advisor, all''amministratore e alla contabilità'
      USING ERRCODE = '42501';
  END IF;
  v_rif := least(v_oggi, make_date(p_anno, 12, 31));

  RETURN jsonb_build_object(
    'anno', p_anno,
    'oggi', v_oggi,
    'riferimento', v_rif,
    'negozi', coalesce((
      SELECT jsonb_agg(jsonb_build_object('id', o.id, 'citta', o.city, 'provincia', o.province, 'regione', o.region, 'mq', o.sqm))
      FROM public.outlets o WHERE o.company_id = v_cid), '[]'::jsonb),
    'pezzi', coalesce((
      SELECT jsonb_agg(jsonb_build_object('o', x.outlet_id, 'y', x.y, 'm', x.m, 'pezzi', x.pezzi))
      FROM (SELECT t.outlet_id, extract(year FROM t.data)::int y, extract(month FROM t.data)::int m, sum(t.pezzi) pezzi
            FROM public.outlet_traffic_hourly t
            WHERE t.company_id = v_cid AND t.data >= make_date(p_anno - 1, 1, 1) AND t.data < make_date(p_anno + 1, 1, 1)
              AND t.pezzi IS NOT NULL
            GROUP BY 1, 2, 3) x), '[]'::jsonb),
    'moda_anno', coalesce((
      SELECT jsonb_agg(jsonb_build_object('y', x.y, 'vendite', x.vendite, 'costo', x.costo))
      FROM (SELECT extract(year FROM t.data)::int y,
                   round(sum(t.vendite), 2) vendite, round(sum(t.costo_acquisto), 2) costo
            FROM public.outlet_traffic_hourly t
            WHERE t.company_id = v_cid AND t.data >= make_date(p_anno - 1, 1, 1) AND t.data < make_date(p_anno + 1, 1, 1)
              AND t.valore_teorico IS NOT NULL AND t.costo_acquisto IS NOT NULL
            GROUP BY 1) x), '[]'::jsonb),
    'persone', coalesce((
      SELECT jsonb_agg(jsonb_build_object('o', x.outlet_id, 'prima', x.prima, 'ora', x.ora))
      FROM (SELECT e.outlet_id,
                   count(*) FILTER (WHERE coalesce(e.data_assunzione, e.hire_date) <= v_rif0
                     AND (coalesce(e.data_cessazione, e.termination_date) IS NULL OR coalesce(e.data_cessazione, e.termination_date) >= v_rif0)) prima,
                   count(*) FILTER (WHERE coalesce(e.data_assunzione, e.hire_date) <= v_rif
                     AND (coalesce(e.data_cessazione, e.termination_date) IS NULL OR coalesce(e.data_cessazione, e.termination_date) >= v_rif)) ora
            FROM public.employees e
            WHERE e.company_id = v_cid AND coalesce(e.contratto_tipo, '') <> 'amministratore'
            GROUP BY 1) x), '[]'::jsonb),
    'costi', coalesce((
      SELECT jsonb_agg(jsonb_build_object('m', x.mese, 'g', x.gruppo, 'v', x.v))
      FROM (SELECT c.mese, c.gruppo, round(sum(c.importo), 2) v
            FROM public.v_costi_outlet_da_fatture c
            WHERE c.company_id = v_cid AND c.anno = p_anno
            GROUP BY 1, 2) x), '[]'::jsonb),
    'bilancio', coalesce((
      SELECT jsonb_agg(jsonb_build_object('y', b.year, 'voce', b.account_code, 'v', b.amount))
      FROM public.balance_sheet_data b
      WHERE b.company_id = v_cid AND b.year IN (p_anno - 1, p_anno)
        AND b.section = 'conto_economico' AND b.period_type = 'annuale'
        AND b.account_code IN ('ricavi_vendite', 'altri_ricavi', 'materie_prime', 'variazione_rimanenze', 'servizi',
          'godimento_beni_terzi', 'totale_personale', 'totale_ammortamenti', 'oneri_diversi', 'oneri_finanziari',
          'proventi_finanziari', 'imposte', 'utile_netto', 'differenza_ab', 'totale_costi_produzione')), '[]'::jsonb)
  );
END;
$$;

COMMENT ON FUNCTION public.relazione_soci(integer) IS
  'Relazione ai soci (Patrizio 04/12/2026): geografia dei negozi, pezzi venduti, importi MODA per anno, dipendenti in forza, costi dell''anno per gruppo e conto economico del bilancio, anno e anno prima. Solo super_advisor, ceo e contabile (contabile dalla migration 580, Patrizio 17/12/2026). SECURITY INVOKER. Migration 533 e 580.';

REVOKE ALL ON FUNCTION public.relazione_soci(integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.relazione_soci(integer) TO authenticated, service_role;
