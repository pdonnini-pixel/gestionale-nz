import { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, ComposedChart,
  LineChart, Line,
} from 'recharts';
import { TrendingUp, Users, Euro, Target, AlertCircle, CheckCircle, Loader2, Award } from 'lucide-react';
import { GlassTooltip, AXIS_STYLE, GRID_STYLE, PALETTE } from '../components/ChartTheme';
import { useIsMobile } from '../hooks/useIsMobile';
import { supabase } from '../lib/supabase';
import { fetchAllPaged } from '../lib/fetchAllPaged';
import { buildOutletCostCenterSet, isOutletCostCenter } from '../lib/outletCostCenters';
import { useAuth } from '../hooks/useAuth';
import { useCompanyLabels } from '../hooks/useCompanyLabels';
import { usePeriod } from '../hooks/usePeriod';
import { useAvailableYears } from '../hooks/useAvailableYears';
import PageHeader from '../components/PageHeader';
// Organico granitico: le teste vengono dai cedolini, non dall'anagrafica.
import {
  headcountCountByOutlet, lastGranitedPeriod, periodLabel,
  type HeadcountCost, type HeadcountEmployee, type HeadcountAllocation,
} from '../lib/headcount';
import {
  getOutletLifecycle, isOutletOpenInPeriod, outletLifecycleCaption, safeRatio, safePct,
  OUTLET_LIFECYCLE_STYLE, type OutletLifecycleFields,
} from '../lib/outletLifecycle';

function fmt(n: number | null | undefined, dec = 0): string {
  // null/undefined/NaN → 'N/D' cosi' non compaiono 'NaN €' nella UI e la
  // pagina non crasha su valori assenti (metriche per-dipendente senza
  // dato dipendenti).
  if (n == null || (typeof n === 'number' && !isFinite(n))) return 'N/D';
  return new Intl.NumberFormat('de-DE', { minimumFractionDigits: dec, maximumFractionDigits: dec }).format(n);
}

// Incidenza personale: null (ricavi 0) -> 'N/D' e badge neutro, mai 0%.
function incidenzaBadge(v: number | null): string {
  if (v == null) return 'bg-slate-100 text-slate-500';
  if (v < 20) return 'bg-green-100 text-green-800';
  if (v < 35) return 'bg-amber-100 text-amber-800';
  return 'bg-red-100 text-red-800';
}
function fmtIncidenza(v: number | null): string {
  return v == null ? 'N/D' : `${v.toFixed(1)}%`;
}

// Outlet «in apertura» per questa pagina: oggi non ha ancora aperto, oppure
// nell'anno selezionato non era ancora aperto. I suoi costi restano visibili,
// ma ROI/incidenza sono N/D e non entra in classifica, medie e raccomandazioni.
function isInApertura(o: OutletLifecycleFields | undefined, year: number): boolean {
  if (!o) return false;
  const oggi = getOutletLifecycle(o);
  return oggi === 'programmato' || (oggi !== 'chiuso' && !isOutletOpenInPeriod(o, year));
}
function aperturaCaption(o: OutletLifecycleFields, year: number): string {
  return outletLifecycleCaption(o, getOutletLifecycle(o) === 'programmato' ? new Date() : new Date(year, 0, 1));
}
function AperturaBadge({ caption }: { caption: string | null }) {
  if (!caption) return null;
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap ${OUTLET_LIFECYCLE_STYLE.programmato}`}>{caption}</span>
  );
}

const MONTHS = ['Gen', 'Feb', 'Mar', 'Apr', 'Mag', 'Giu', 'Lug', 'Ago', 'Set', 'Ott', 'Nov', 'Dic'];
const MEDAL = ['', '\u{1F947}', '\u{1F948}', '\u{1F949}'];

export default function Produttivita() {
  const isMobile = useIsMobile();
  const { profile } = useAuth();
  const labels = useCompanyLabels();
  // Anno sincronizzato col PeriodContext globale (selettore header).
  const { year: globalYear, setYear: setGlobalYear } = usePeriod();
  const availableYears = useAvailableYears();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Anno dal selettore periodo globale (persiste in URL/localStorage — M54)
  const year = globalYear;
  const setYear = setGlobalYear;
  // TODO: tighten type — Supabase data
  const [rawEntries, setRawEntries] = useState<any[]>([]);
  const [employees, setEmployees] = useState<HeadcountEmployee[]>([]);
  const [allocations, setAllocations] = useState<HeadcountAllocation[]>([]);
  const [payrollCosts, setPayrollCosts] = useState<HeadcountCost[]>([]);
  // Piano dei conti: classificazione da DB (is_revenue / macro_group), MAI per
  // prefisso di account_code. Il gruppo '63' è «Per servizi», non il personale.
  const [revenueCodes, setRevenueCodes] = useState<Set<string>>(new Set());
  const [costCodes, setCostCodes] = useState<Set<string>>(new Set());
  const [personaleCodes, setPersonaleCodes] = useState<Set<string>>(new Set());
  // Insieme dei cost_center che sono outlet reali (code+name), per escludere gli
  // aggregati virtuali (costi non divisi, rettifiche, "all") da classifiche e medie.
  const [outletSet, setOutletSet] = useState<Set<string>>(new Set());
  // cost_center del budget -> nome outlet usato dalle allocazioni del personale.
  const [outletNameByCostCenter, setOutletNameByCostCenter] = useState<Record<string, string>>({});
  // Date di apertura/chiusura per cost_center (stesse chiavi del ponte sopra),
  // per riconoscere gli outlet «in apertura» (src/lib/outletLifecycle.ts).
  const [outletAnagByCostCenter, setOutletAnagByCostCenter] = useState<Record<string, OutletLifecycleFields>>({});
  const [simulazioneAttiva, setSimulazioneAttiva] = useState(false);
  const [moved, setMoved] = useState<{ from: string | null; to: string | null; count: number }>({ from: null, to: null, count: 1 });

  // Fetch budget_entries + employees + allocations
  useEffect(() => {
    async function fetchData() {
      setLoading(true);
      setError(null);
      try {
        const companyId = profile?.company_id;

        // Fetch budget entries (with month for trend). Paginato: .range(0,9999)
        // NON aggira il cap PostgREST di 1000 righe -> oltre 1000 righe i dati
        // venivano troncati senza errore (totali/margini sbagliati). Ora blocchi da 1000.
        const budgetData = await fetchAllPaged(
          (from, to) => {
            let q = supabase
              .from('budget_entries')
              .select('id, cost_center, account_code, budget_amount, month')
              .eq('year', year)
              .order('id', { ascending: true });
            if (companyId) q = q.eq('company_id', companyId);
            return q.range(from, to);
          },
          'budget_entries',
        );

        // Anagrafica: serve solo per riconoscere gli amministratori e per
        // deduplicare le persone. Il CONTEGGIO viene dai cedolini (vedi sotto).
        let empQuery = supabase
          .from('employees')
          .select('id, role_description, codice_fiscale, fiscal_code, nome, cognome, first_name, last_name');
        if (companyId) empQuery = empQuery.eq('company_id', companyId);

        // Allocazioni: dicono a quale outlet appartiene la persona.
        // PR #150: outlet_code = NOME outlet.
        let allocQuery = supabase
          .from('employee_outlet_allocations')
          .select('employee_id, outlet_code, allocation_pct');
        if (companyId) allocQuery = allocQuery.eq('company_id', companyId);

        // Cedolini: sono loro a fare il numero di dipendenti del mese.
        let costsQuery = supabase
          .from('employee_costs')
          .select('employee_id, year, month, netto, outlet_code')
          .not('netto', 'is', null);
        if (companyId) costsQuery = costsQuery.eq('company_id', companyId);

        // Piano dei conti per la classificazione (niente prefissi).
        let coaQuery = supabase
          .from('chart_of_accounts')
          .select('code, is_revenue, macro_group')
          .eq('is_active', true);
        if (companyId) coaQuery = coaQuery.eq('company_id', companyId);

        // Outlet: code+name per riconoscere i cost_center reali, cost_center_key
        // per legare il centro di costo del budget al nome usato dalle allocazioni.
        let outletsQuery = supabase
          .from('outlets')
          .select('id, code, name, cost_center_key, opening_date, closing_date, is_active');
        if (companyId) outletsQuery = outletsQuery.eq('company_id', companyId);

        const [empRes, allocRes, outletsRes, costsRes, coaRes] = await Promise.all([
          empQuery, allocQuery, outletsQuery, costsQuery, coaQuery,
        ]);

        // Sprint 2 hotfix (29/05/2026 sera): rollback override budget_confronto.
        // Stesso bug di MarginiOutlet (override /12 esplodeva). Per ora budget_entries
        // come prima dello Sprint 2; il fix corretto richiede aggregato post-reduce.
        setRawEntries(budgetData);

        // Employees may not exist as a table - graceful fallback
        if (!empRes.error && empRes.data) {
          setEmployees(empRes.data as unknown as HeadcountEmployee[]);
        }

        // Allocations may not exist
        if (!allocRes.error && allocRes.data) {
          setAllocations(allocRes.data as unknown as HeadcountAllocation[]);
        }

        if (!costsRes.error && costsRes.data) {
          setPayrollCosts(costsRes.data as unknown as HeadcountCost[]);
        }

        if (!coaRes.error && coaRes.data) {
          const rows = coaRes.data as unknown as { code: string; is_revenue: boolean | null; macro_group: string | null }[];
          setRevenueCodes(new Set(rows.filter(r => r.is_revenue === true).map(r => r.code)));
          setCostCodes(new Set(rows.filter(r => r.is_revenue !== true).map(r => r.code)));
          setPersonaleCodes(new Set(rows.filter(r => r.is_revenue !== true && r.macro_group === 'personale').map(r => r.code)));
        }

        // Set dei cost_center che sono outlet reali + ponte cost_center -> nome outlet
        if (!outletsRes.error && outletsRes.data) {
          const rows = outletsRes.data as unknown as { code?: string | null; name?: string | null; cost_center_key?: string | null; opening_date?: string | null; closing_date?: string | null; is_active?: boolean | null }[];
          setOutletSet(buildOutletCostCenterSet(rows as { code?: string; name?: string }[]));
          // budget_entries.cost_center è 'valdichiana' o 'sede_magazzino', le
          // allocazioni usano il NOME ('VALDICHIANA', 'SEDE / MAGAZZINO'): senza
          // questo ponte il conteggio dipendenti non trovava mai l'outlet e la
          // pagina mostrava N/D ovunque.
          const bridge: Record<string, string> = {};
          const anag: Record<string, OutletLifecycleFields> = {};
          rows.forEach(o => {
            const name = (o.name || '').trim();
            if (!name) return;
            const fields: OutletLifecycleFields = { opening_date: o.opening_date ?? null, closing_date: o.closing_date ?? null, is_active: o.is_active ?? true };
            [o.cost_center_key, o.code, o.name].forEach(k => {
              const key = (k || '').trim().toLowerCase();
              if (key) { bridge[key] = name; anag[key] = fields; }
            });
          });
          setOutletNameByCostCenter(bridge);
          setOutletAnagByCostCenter(anag);
        }
      } catch (err: unknown) {
        console.error('[Produttivita] fetch error:', err);
        setError((err as Error).message);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [year, profile?.company_id]);

  // ORGANICO GRANITICO: il numero di dipendenti di un outlet è chi ha il
  // cedolino dell'ultimo mese caricato, non quante allocazioni esistono in
  // anagrafica. Prima si contavano le allocazioni pesate per percentuale, che su
  // Palmanova dava 7 dove i cedolini di marzo 2026 ne dicevano 4.
  const granitedPeriod = useMemo(
    () => lastGranitedPeriod(payrollCosts, year) || lastGranitedPeriod(payrollCosts),
    [payrollCosts, year],
  );
  const headcountLabel = periodLabel(granitedPeriod);
  const empCountByOutlet = useMemo<Record<string, number>>(
    () => headcountCountByOutlet(payrollCosts, employees, allocations, granitedPeriod),
    [payrollCosts, employees, allocations, granitedPeriod],
  );

  // Righe dei soli outlet REALI: esclude i cost_center virtuali (costi non divisi,
  // rettifiche, sede/magazzino, "all") da classifiche, medie e raccomandazioni.
  // Fail-safe: set vuoto (anagrafica non caricata) -> nessun filtro (mostra tutto).
  const outletEntries = useMemo(() => {
    if (outletSet.size === 0) return rawEntries;
    return rawEntries.filter(r => isOutletCostCenter(r.cost_center, outletSet));
  }, [rawEntries, outletSet]);

  // Compute per-outlet productivity metrics from budget_entries
  interface OutletAggregate { ricavi: number; costo_personale: number; costi_totali: number }
  interface OutletBaseRow { nome: string; ricavi: number; costo_personale: number; costi_totali: number; dipendenti: number | null; colore: string; inApertura: boolean; aperturaCaption: string | null }
  const outletBaseData = useMemo<OutletBaseRow[]>(() => {
    if (!outletEntries.length) return [];

    const byOutlet: Record<string, OutletAggregate> = {};
    outletEntries.forEach(row => {
      const outlet = row.cost_center || 'Sconosciuto';
      if (!byOutlet[outlet]) byOutlet[outlet] = { ricavi: 0, costo_personale: 0, costi_totali: 0 };

      const code = (row.account_code || '').toString();
      const amount = parseFloat(row.budget_amount) || 0;

      // Classificazione dal piano dei conti (chart_of_accounts), mai per
      // prefisso: il gruppo 63 è «Per servizi», il personale è il macro_group
      // 'personale' (conti 67xx). Sommare i 63 come personale sottostimava il
      // costo di oltre un milione di euro sul budget 2026 di NZ.
      if (revenueCodes.has(code)) {
        byOutlet[outlet].ricavi += amount;
      }
      if (personaleCodes.has(code)) {
        byOutlet[outlet].costo_personale += amount;
      }
      if (costCodes.has(code)) {
        byOutlet[outlet].costi_totali += amount;
      }
    });

    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4', '#ef4444'];

    return Object.entries(byOutlet)
      .map(([nome, vals], idx) => {
        const anag = outletAnagByCostCenter[nome.trim().toLowerCase()];
        const inApertura = isInApertura(anag, year);
        return {
          nome,
          ricavi: vals.ricavi,
          costo_personale: vals.costo_personale,
          costi_totali: vals.costi_totali,
          dipendenti: empCountByOutlet[outletNameByCostCenter[nome.trim().toLowerCase()] || nome] || null,
          colore: colors[idx % colors.length],
          inApertura,
          aperturaCaption: inApertura && anag ? aperturaCaption(anag, year) : null,
        };
      })
      .sort((a, b) => b.ricavi - a.ricavi);
  }, [outletEntries, empCountByOutlet, outletNameByCostCenter, outletAnagByCostCenter, year, revenueCodes, costCodes, personaleCodes]);

  // Monthly trend data for fatturato/dipendente per outlet
  type MonthRow = { mese: string } & Record<string, number | string>
  const monthlyTrendData = useMemo<MonthRow[]>(() => {
    if (!outletEntries.length) return [];

    // Group revenue by outlet and month
    const byOutletMonth: Record<string, number> = {};
    const trendOutlets = new Set<string>();
    outletEntries.forEach(row => {
      const outlet = row.cost_center || 'Sconosciuto';
      const month = parseInt(row.month) || 0;
      if (month < 1 || month > 12) return;

      const code = (row.account_code || '').toString();
      const amount = parseFloat(row.budget_amount) || 0;

      if (revenueCodes.has(code)) {
        const key = `${outlet}__${month}`;
        byOutletMonth[key] = (byOutletMonth[key] || 0) + amount;
        trendOutlets.add(outlet);
      }
    });

    // Build array of { month, outlet1: fatturato/dip, outlet2: ... }
    const months: MonthRow[] = [];
    for (let m = 1; m <= 12; m++) {
      const row: MonthRow = { mese: MONTHS[m - 1] };
      let hasData = false;
      trendOutlets.forEach(outlet => {
        const rev = byOutletMonth[`${outlet}__${m}`] || 0;
        // Niente fallback inventato: senza dato dipendenti il valore resta assente
        // (Recharts con connectNulls salta il punto), coerente con la 'N/D' del resto
        // della pagina. Prima c'era un '|| 4' che inventava fatturato/dipendente.
        const dip = empCountByOutlet[outletNameByCostCenter[outlet.trim().toLowerCase()] || outlet];
        if (rev > 0 && dip && dip > 0) {
          row[outlet] = Math.round(rev / dip);
          hasData = true;
        }
      });
      if (hasData) months.push(row);
    }
    return months;
  }, [outletEntries, empCountByOutlet, outletNameByCostCenter, revenueCodes]);

  // Calcolo metriche per ogni outlet (with simulation support)
  const metriche = useMemo(() => {
    const base = outletBaseData.map(outlet => {
      // Se non c'e' dato reale sui dipendenti, le metriche per-dipendente
      // sono null (mostrate come 'N/D'). Prima c'era un fallback a 4 che
      // inventava i numeri: ricavo/4 non ha senso.
      const hasEmployeeData = outlet.dipendenti != null && outlet.dipendenti > 0;
      const dip = hasEmployeeData ? outlet.dipendenti as number : null;
      const ore_sett = dip != null ? dip * 40 : null;
      const ore_annuali = ore_sett != null ? ore_sett * 52 : null;
      const ricavo_per_dip = dip != null ? outlet.ricavi / dip : null;
      const ricavo_per_ora = ore_annuali != null ? outlet.ricavi / ore_annuali : null;
      const costo_per_ora = ore_annuali != null ? outlet.costo_personale / ore_annuali : null;
      const margine_per_ora = (ricavo_per_ora != null && costo_per_ora != null) ? ricavo_per_ora - costo_per_ora : null;
      // null quando il denominatore è 0 (nessun costo personale / nessun
      // ricavo): la UI mostra 'N/D', mai uno 0 inventato.
      const roi = safeRatio(outlet.ricavi, outlet.costo_personale);
      const incidenza_personale = safePct(outlet.costo_personale, outlet.ricavi);

      return {
        nome: outlet.nome,
        inApertura: outlet.inApertura,
        aperturaCaption: outlet.aperturaCaption,
        dipendenti: dip,
        ricavi: outlet.ricavi,
        costo_personale: outlet.costo_personale,
        ore_sett,
        ore_annuali,
        ricavo_per_dip,
        ricavo_per_ora,
        costo_per_ora,
        margine_per_ora,
        roi,
        incidenza_personale,
        colore: outlet.colore,
        has_employee_data: outlet.dipendenti !== null,
      };
    });

    // Apply simulation if active
    if (simulazioneAttiva && moved.from && moved.to && moved.count > 0) {
      const fromIdx = base.findIndex(m => m.nome === moved.from);
      const toIdx = base.findIndex(m => m.nome === moved.to);

      const fromDipCurrent = base[fromIdx]?.dipendenti;
      const toDipCurrent = base[toIdx]?.dipendenti;
      if (fromIdx >= 0 && toIdx >= 0 && fromDipCurrent != null && toDipCurrent != null && fromDipCurrent > moved.count) {
        const newFromDip = fromDipCurrent - moved.count;
        const newFromOre = newFromDip * 40 * 52;
        base[fromIdx] = {
          ...base[fromIdx],
          dipendenti: newFromDip,
          ore_sett: newFromDip * 40,
          ore_annuali: newFromOre,
          ricavo_per_dip: base[fromIdx].ricavi / newFromDip,
          ricavo_per_ora: base[fromIdx].ricavi / newFromOre,
          costo_per_ora: base[fromIdx].costo_personale / newFromOre,
        };
        const fr = base[fromIdx];
        fr.margine_per_ora = (fr.ricavo_per_ora ?? 0) - (fr.costo_per_ora ?? 0);
        fr.roi = safeRatio(fr.ricavi, fr.costo_personale);

        const newToDip = toDipCurrent + moved.count;
        const newToOre = newToDip * 40 * 52;
        base[toIdx] = {
          ...base[toIdx],
          dipendenti: newToDip,
          ore_sett: newToDip * 40,
          ore_annuali: newToOre,
          ricavo_per_dip: base[toIdx].ricavi / newToDip,
          ricavo_per_ora: base[toIdx].ricavi / newToOre,
          costo_per_ora: base[toIdx].costo_personale / newToOre,
        };
        const to = base[toIdx];
        to.margine_per_ora = (to.ricavo_per_ora ?? 0) - (to.costo_per_ora ?? 0);
        to.roi = safeRatio(to.ricavi, to.costo_personale);
      }
    }

    return base;
  }, [outletBaseData, simulazioneAttiva, moved]);

  // KPI — best/worst calcolati SOLO sulle metriche con ricavo_per_ora
  // valorizzato (altrimenti null > null = false e il reduce si rompe).
  const kpi = useMemo(() => {
    if (!metriche.length) return null;
    // Best/worst e medie: solo outlet aperti (quelli in apertura non hanno
    // ancora una produttività da confrontare).
    const aperti = metriche.filter(m => !m.inApertura);
    const valide = aperti.filter(m => m.ricavo_per_ora != null);
    const best = valide.length > 0 ? valide.reduce((a, b) => (a.ricavo_per_ora ?? 0) > (b.ricavo_per_ora ?? 0) ? a : b) : metriche[0];
    const worst = valide.length > 0 ? valide.reduce((a, b) => (a.ricavo_per_ora ?? 0) < (b.ricavo_per_ora ?? 0) ? a : b) : metriche[0];
    // Media calcolata SOLO sulle metriche con dato valido (exclude null)
    const metricheValide = valide;
    const avg_ricavo_ora = metricheValide.length > 0
      ? metricheValide.reduce((sum, m) => sum + (m.ricavo_per_ora ?? 0), 0) / metricheValide.length
      : null;
    const roiValidi = aperti.filter(m => m.roi != null);
    const avg_roi: number | null = roiValidi.length > 0
      ? roiValidi.reduce((sum, m) => sum + (m.roi ?? 0), 0) / roiValidi.length
      : null;
    const totRicavi = metriche.reduce((sum, m) => sum + (m.ricavi || 0), 0);
    const totDipendenti = metriche.reduce((sum, m) => sum + (m.dipendenti || 0), 0);
    // null quando non ci sono dipendenti: il template mostra 'N/D' invece
    // di '0 €' (che sarebbe fuorviante — '0 per 0' non e' '0' ma indeterminato)
    const fatturato_medio_dip = totDipendenti > 0 ? totRicavi / totDipendenti : null;
    return { best_produttivita: best, worst_produttivita: worst, avg_ricavo_ora, avg_roi, fatturato_medio_dip, totRicavi, totDipendenti };
  }, [metriche]);

  // Ranked table data: per outlet with rank/medal. Gli outlet in apertura
  // restano in tabella (in coda) ma senza posizione in classifica.
  const rankedMetriche = useMemo(() => {
    const aperti = metriche
      .filter(m => !m.inApertura)
      .sort((a, b) => (b.ricavo_per_dip || 0) - (a.ricavo_per_dip || 0))
      .map((m, idx) => ({ ...m, rank: (idx + 1) as number | null }));
    const inApertura = metriche.filter(m => m.inApertura).map(m => ({ ...m, rank: null as number | null }));
    return [...aperti, ...inApertura];
  }, [metriche]);

  // Chart: incidenza personale per outlet (null in coda, senza valore)
  const incidenzaChart = useMemo(() => {
    return metriche
      .slice()
      .sort((a, b) => (a.incidenza_personale ?? Infinity) - (b.incidenza_personale ?? Infinity))
      .map(m => ({
        nome: m.nome,
        Ricavi: Math.round(m.ricavi),
        'Costo Personale': Math.round(m.costo_personale),
        'Incidenza %': m.incidenza_personale == null ? null : parseFloat(m.incidenza_personale.toFixed(1)),
      }));
  }, [metriche]);

  // Chart: ricavo vs costo per ora. Gli outlet senza dato dipendenti hanno
  // ricavo_per_ora/costo_per_ora = null e vengono esclusi dal grafico
  // (altrimenti il .toFixed su null generava crash della pagina).
  const ricavoCostoChart = metriche
    .filter(m => m.ricavo_per_ora != null && m.costo_per_ora != null)
    .map(m => ({
      nome: m.nome,
      'Ricavo/ora': parseFloat((m.ricavo_per_ora ?? 0).toFixed(2)),
      'Costo/ora': parseFloat((m.costo_per_ora ?? 0).toFixed(2)),
    }));

  // Outlet names for line chart
  const outletNamesForTrend = useMemo(() => {
    return metriche.map(m => m.nome);
  }, [metriche]);

  // Raccomandazioni
  const raccomandazioni = useMemo(() => {
    if (!metriche.length || !kpi) return [];
    const ottimal_ratio = 1.8;
    const recs = [];

    metriche.forEach(m => {
      // Niente raccomandazioni per gli outlet in apertura o senza rapporto
      // calcolabile (roi null): non è un negozio che rende poco, non ha
      // ancora venduto.
      if (m.inApertura || m.roi == null) return;
      const rapporto = m.roi;
      if (rapporto < ottimal_ratio) {
        recs.push({
          outlet: m.nome,
          tipo: 'attenzione',
          impact: `Incidenza personale ${fmtIncidenza(m.incidenza_personale)} - rapporto ricavi/costo personale: ${rapporto.toFixed(2)}x (target: ${ottimal_ratio}x)`
        });
      }
    });

    recs.push({
      outlet: kpi.best_produttivita.nome,
      tipo: 'mantenere',
      impact: `${labels.pointOfSale} con migliore produttività per ora: mantenere struttura attuale`
    });

    return recs.slice(0, 4);
  }, [metriche, kpi, labels]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-24">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600" />
        <span className="ml-3 text-slate-600">Caricamento dati produttività...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex items-center justify-center py-24">
        <div className="bg-red-50 border border-red-200 rounded-xl p-6 max-w-md text-center">
          <AlertCircle className="w-8 h-8 text-red-500 mx-auto mb-3" />
          <p className="text-red-800 font-medium">Errore nel caricamento</p>
          <p className="text-red-600 text-sm mt-1">{error}</p>
        </div>
      </div>
    );
  }

  if (!metriche.length) {
    return (
      <div className="min-h-screen bg-white">
        <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
          <PageHeader title="Analisi Produttività" subtitle={`Analytics sulla performance per anno ${year}`} />
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center mt-8">
            <AlertCircle className="w-12 h-12 text-slate-400 mx-auto mb-4" />
            <p className="text-slate-600 text-lg">Nessun dato budget trovato per l'anno {year}</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white">
      <div className="p-4 sm:p-6 space-y-6 max-w-[1600px] mx-auto">
        <PageHeader
          title="Analisi Produttività"
          subtitle={`Ricavi del PREVENTIVO ${year} (budget), persone dai cedolini veri, per ${labels.pointOfSaleLower}: è una stima, non il risultato consuntivo`}
          actions={
            <div className="flex items-center gap-2">
              <label className="text-sm font-medium text-slate-700">Anno:</label>
              <select
                value={year}
                onChange={(e) => setYear(parseInt(e.target.value))}
                className="px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 bg-white"
              >
                {(availableYears.includes(year) ? availableYears : [year, ...availableYears]).map(y => (
                  <option key={y} value={y}>{y}</option>
                ))}
              </select>
            </div>
          }
        />

        {/* Prominent KPI Card: Fatturato Medio per Dipendente */}
        {kpi && (
          <div className="bg-gradient-to-r from-blue-600 to-indigo-600 rounded-2xl p-6 mb-8 shadow-lg text-white">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-blue-100 text-sm font-medium mb-1">Fatturato Medio per Dipendente</p>
                <p className="text-4xl font-bold">
                  {kpi.fatturato_medio_dip != null ? `${fmt(kpi.fatturato_medio_dip, 0)} €` : 'N/D'}
                </p>
                <p className="text-blue-200 text-sm mt-2">
                  {kpi.fatturato_medio_dip != null
                    ? `${fmt(kpi.totRicavi, 0)} € ricavi totali / ${fmt(kpi.totDipendenti, 0)} dipendenti`
                    : 'Nessun cedolino caricato: il numero di dipendenti non è disponibile'}
                </p>
                {/* Il dato dipendenti è granitico: viene dai cedolini di un mese
                    preciso, e la card lo dichiara invece di lasciarlo implicito. */}
                <p className="text-blue-200/80 text-xs mt-1">
                  {granitedPeriod
                    ? `Dipendenti in forza ai cedolini di ${headcountLabel}`
                    : 'Nessun cedolino caricato: carica i netti dalla pagina Dipendenti'}
                </p>
              </div>
              <div className="bg-white/20 rounded-xl p-4">
                <Users className="w-10 h-10 text-white" />
              </div>
            </div>
          </div>
        )}

        {/* KPI Cards Row */}
        {kpi && (
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-600 text-sm font-medium">Best Ricavo/ora</span>
                <CheckCircle className="w-4 h-4 text-green-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900">{fmt(kpi.best_produttivita.ricavo_per_ora, 2)}&euro;</div>
              <div className="text-xs text-slate-500 mt-2">{kpi.best_produttivita.nome}</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-600 text-sm font-medium">Worst Ricavo/ora</span>
                <AlertCircle className="w-4 h-4 text-red-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900">{fmt(kpi.worst_produttivita.ricavo_per_ora, 2)}&euro;</div>
              <div className="text-xs text-slate-500 mt-2">{kpi.worst_produttivita.nome}</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-600 text-sm font-medium">Media Ricavo/ora</span>
                <TrendingUp className="w-4 h-4 text-blue-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900">{fmt(kpi.avg_ricavo_ora, 2)}&euro;</div>
              <div className="text-xs text-slate-500 mt-2">Tutti {labels.art.i}</div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
              <div className="flex items-center justify-between mb-2">
                <span className="text-slate-600 text-sm font-medium">Media ROI Personale</span>
                <Euro className="w-4 h-4 text-amber-600" />
              </div>
              <div className="text-2xl font-bold text-slate-900">{fmt(kpi.avg_roi, 2)}</div>
              <div className="text-xs text-slate-500 mt-2">Rapporto ricavi/costo</div>
            </div>
          </div>
        )}

        {/* Ranking Table: per outlet with medals */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm mb-8">
          <h2 className="text-lg font-semibold text-slate-900 mb-4 flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-500" />
            Classifica Produttività per {labels.pointOfSale}
          </h2>
          <div className="overflow-x-auto scroll-shadow-x">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-4 py-3 text-center text-slate-700 font-semibold w-16">Rank</th>
                  <th className="px-4 py-3 text-left text-slate-700 font-semibold">{labels.pointOfSale}</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Fatturato</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">N. Dipendenti</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Fatturato/Dipendente</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Incidenza %</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">ROI</th>
                </tr>
              </thead>
              <tbody>
                {rankedMetriche.map((m) => {
                  const medal = m.rank != null && m.rank <= 3 ? MEDAL[m.rank] : '';
                  const rowBg = m.rank === 1 ? 'bg-amber-50' : m.rank === 2 ? 'bg-slate-50' : m.rank === 3 ? 'bg-orange-50' : '';
                  return (
                    <tr key={m.nome} className={`border-b border-slate-100 ${rowBg}`}>
                      <td className="px-4 py-3 text-center text-lg">
                        {medal || <span className="text-slate-400 text-sm">{m.rank ?? '—'}</span>}
                      </td>
                      <td className="px-4 py-3 text-slate-900 font-medium">
                        <span className="flex items-center gap-2">{m.nome}<AperturaBadge caption={m.aperturaCaption} /></span>
                      </td>
                      <td className="px-4 py-3 text-right text-slate-700">{fmt(m.ricavi, 0)} &euro;</td>
                      <td className="px-4 py-3 text-right text-slate-700">
                        {/* Niente piu' '(stima)': quando il dato manca si mostra N/D,
                            coerente con la colonna Ricavo/dipendente (audit A39) */}
                        {m.has_employee_data ? fmt(m.dipendenti, 1) : <span className="text-slate-400 text-xs">N/D</span>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">
                        {m.ricavo_per_dip != null ? `${fmt(m.ricavo_per_dip, 0)} €` : <span className="text-slate-400 text-xs">N/D</span>}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span className={`inline-block px-2 py-1 rounded-full text-xs font-semibold ${incidenzaBadge(m.incidenza_personale)}`}>
                          {fmtIncidenza(m.incidenza_personale)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-slate-900">{fmt(m.roi, 2)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Monthly Trend LineChart: fatturato/dipendente per outlet */}
        {monthlyTrendData.length > 0 && (
          <div className="rounded-2xl p-6 shadow-lg mb-8" style={{ background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)', border: '1px solid rgba(99,102,241,0.08)' }}>
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Trend Mensile Fatturato/Dipendente</h2>
            {/* Su mobile la legenda (fino a 7 serie) va su pi\u00f9 righe: il
                contenitore cresce cos\u00ec la legenda non mangia l'area del grafico */}
            <ResponsiveContainer width="100%" height={isMobile ? 430 : 350}>
              <LineChart data={monthlyTrendData}>
                <CartesianGrid {...GRID_STYLE} />
                <XAxis dataKey="mese" {...AXIS_STYLE}
                  interval={isMobile ? 1 : undefined}
                  tick={{ ...AXIS_STYLE.tick, fontSize: isMobile ? 10 : AXIS_STYLE.tick.fontSize }} />
                <YAxis {...AXIS_STYLE} width={isMobile ? 34 : 60} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip content={<GlassTooltip formatter={(value) => fmt(value, 0) + ' \u20ac'} />} />
                <Legend wrapperStyle={isMobile ? { fontSize: 11 } : undefined} />
                {outletNamesForTrend.map((name, idx) => (
                  <Line
                    key={name}
                    type="monotone"
                    dataKey={name}
                    stroke={PALETTE[idx % PALETTE.length]}
                    strokeWidth={2}
                    dot={{ r: 3 }}
                    connectNulls
                    animationDuration={800}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}

        {/* Charts Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
          {/* Incidenza Personale */}
          <div className="rounded-2xl p-6 shadow-lg" style={{ background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)', border: '1px solid rgba(99,102,241,0.08)' }}>
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Ricavi vs Costo Personale</h2>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={incidenzaChart}>
                <defs>
                  <linearGradient id="grad-ricavi-prod" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity={1} />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.5} />
                  </linearGradient>
                  <linearGradient id="grad-personale-prod" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ef4444" stopOpacity={1} />
                    <stop offset="100%" stopColor="#ef4444" stopOpacity={0.5} />
                  </linearGradient>
                </defs>
                <CartesianGrid {...GRID_STYLE} />
                <XAxis dataKey="nome" {...AXIS_STYLE} />
                <YAxis {...AXIS_STYLE} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip content={<GlassTooltip formatter={(value) => fmt(value, 0) + ' \u20ac'} />} cursor={{ fill: 'rgba(99,102,241,0.04)', radius: 8 }} />
                <Legend />
                <Bar dataKey="Ricavi" fill="url(#grad-ricavi-prod)" radius={[8, 8, 0, 0]} animationDuration={800} />
                <Bar dataKey="Costo Personale" fill="url(#grad-personale-prod)" radius={[8, 8, 0, 0]} animationDuration={800} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Ricavo vs Costo per Ora */}
          <div className="rounded-2xl p-6 shadow-lg" style={{ background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)', border: '1px solid rgba(99,102,241,0.08)' }}>
            <h2 className="text-lg font-semibold text-slate-900 mb-4">Ricavo vs Costo per Ora Lavoro</h2>
            <ResponsiveContainer width="100%" height={300}>
              <ComposedChart data={ricavoCostoChart}>
                <defs>
                  <linearGradient id="grad-ricavo-ora-p" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#3b82f6" stopOpacity={1} />
                    <stop offset="100%" stopColor="#3b82f6" stopOpacity={0.5} />
                  </linearGradient>
                  <linearGradient id="grad-costo-ora-p" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#ef4444" stopOpacity={1} />
                    <stop offset="100%" stopColor="#ef4444" stopOpacity={0.5} />
                  </linearGradient>
                </defs>
                <CartesianGrid {...GRID_STYLE} />
                <XAxis dataKey="nome" {...AXIS_STYLE} />
                <YAxis {...AXIS_STYLE} />
                <Tooltip content={<GlassTooltip formatter={(value) => fmt(value, 2) + ' \u20ac'} />} cursor={{ fill: 'rgba(99,102,241,0.04)', radius: 8 }} />
                <Legend />
                <Bar dataKey="Ricavo/ora" fill="url(#grad-ricavo-ora-p)" radius={[8, 8, 0, 0]} animationDuration={800} />
                <Bar dataKey="Costo/ora" fill="url(#grad-costo-ora-p)" radius={[8, 8, 0, 0]} animationDuration={800} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Full Metrics Table */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm mb-8">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Confronto Metriche Completo</h2>
          <div className="overflow-x-auto scroll-shadow-x">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-4 py-3 text-left text-slate-700 font-semibold">{labels.pointOfSale}</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Ricavi</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Costo Personale</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Incidenza %</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Ricavo/Ora</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Costo/Ora</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">Margine/Ora</th>
                  <th className="px-4 py-3 text-right text-slate-700 font-semibold">ROI</th>
                </tr>
              </thead>
              <tbody>
                {metriche
                  .slice()
                  // Outlet in apertura in coda, senza evidenza «peggiore»
                  .sort((a, b) => Number(a.inApertura) - Number(b.inApertura) || (b.ricavo_per_ora ?? 0) - (a.ricavo_per_ora ?? 0))
                  .map((m, idx, arr) => {
                    const nAperti = arr.filter(r => !r.inApertura).length;
                    const isTop = idx === 0 && !m.inApertura;
                    const isBottom = !m.inApertura && nAperti > 1 && idx === nAperti - 1;
                    const rowClass = isTop ? 'bg-green-50' : isBottom ? 'bg-red-50' : '';

                    return (
                      <tr key={m.nome} className={`border-b border-slate-200 ${rowClass}`}>
                        <td className="px-4 py-3 text-slate-900 font-medium">
                          <span className="flex items-center gap-2">{m.nome}<AperturaBadge caption={m.aperturaCaption} /></span>
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">{fmt(m.ricavi, 0)} &euro;</td>
                        <td className="px-4 py-3 text-right text-slate-700">{fmt(m.costo_personale, 0)} &euro;</td>
                        <td className="px-4 py-3 text-right">
                          <span className={`inline-block px-2 py-1 rounded-full text-xs font-semibold ${incidenzaBadge(m.incidenza_personale)}`}>
                            {fmtIncidenza(m.incidenza_personale)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">
                          {m.ricavo_per_ora != null ? `${fmt(m.ricavo_per_ora, 2)} €` : <span className="text-slate-400 text-xs">N/D</span>}
                        </td>
                        <td className="px-4 py-3 text-right text-slate-700">{fmt(m.costo_per_ora, 2)} &euro;</td>
                        <td className="px-4 py-3 text-right text-slate-700">{fmt(m.margine_per_ora, 2)} &euro;</td>
                        <td className="px-4 py-3 text-right font-semibold text-slate-900">{fmt(m.roi, 2)}</td>
                      </tr>
                    );
                  })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Simulator */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm mb-8">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Simulatore: Sposta Dipendente</h2>
            <button
              onClick={() => setSimulazioneAttiva(!simulazioneAttiva)}
              className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                simulazioneAttiva
                  ? 'bg-red-600 text-white hover:bg-red-700'
                  : 'bg-slate-200 text-slate-900 hover:bg-slate-300'
              }`}
            >
              {simulazioneAttiva ? 'Disattiva Simulazione' : 'Attiva Simulazione'}
            </button>
          </div>

          {simulazioneAttiva && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Da {labels.pointOfSale}</label>
                  <select
                    value={moved.from || ''}
                    onChange={(e) => setMoved({ ...moved, from: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Seleziona {labels.pointOfSaleLower}</option>
                    {metriche.map(m => (
                      <option key={m.nome} value={m.nome}>{m.nome}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">A {labels.pointOfSale}</label>
                  <select
                    value={moved.to || ''}
                    onChange={(e) => setMoved({ ...moved, to: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Seleziona {labels.pointOfSaleLower}</option>
                    {metriche.map(m => (
                      <option key={m.nome} value={m.nome}>{m.nome}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-2">Numero Dipendenti</label>
                  <input
                    type="number"
                    min="1"
                    value={moved.count}
                    onChange={(e) => setMoved({ ...moved, count: parseInt(e.target.value) || 1 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              {moved.from && moved.to && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                  <p className="text-sm text-blue-900">
                    <strong>Simulazione attiva:</strong> Spostando {moved.count} dipendente(i) da <strong>{moved.from}</strong> a <strong>{moved.to}</strong>
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recommendations */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Raccomandazioni Struttura Personale</h2>
          <div className="space-y-3">
            {raccomandazioni.map((rec, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-lg border ${
                  rec.tipo === 'mantenere'
                    ? 'bg-green-50 border-green-200'
                    : 'bg-amber-50 border-amber-200'
                }`}
              >
                <div className="flex items-start gap-3">
                  {rec.tipo === 'mantenere' ? (
                    <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                  ) : (
                    <Target className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                  )}
                  <div className="flex-1">
                    <p className={`font-medium ${rec.tipo === 'mantenere' ? 'text-green-900' : 'text-amber-900'}`}>
                      {rec.outlet}
                    </p>
                    <p className={`text-sm mt-1 ${rec.tipo === 'mantenere' ? 'text-green-800' : 'text-amber-800'}`}>
                      {rec.impact}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
