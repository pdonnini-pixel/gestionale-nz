import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { RUOLI_AMMINISTRATIVI, tokenDaRichiesta, verificaProfilo } from "../_shared/verificaProfilo.ts";
import {
  categorizzaMovimento,
  type CategoriaDaFattura,
  type CategoriaRegole,
  type MovimentoDaCategorizzare,
  type RegolaAppresa,
} from "./regole.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('authorization') || '';
    if (!authHeader.startsWith('Bearer ')) {
      return new Response(JSON.stringify({ error: 'Non autenticato' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin = createClient(supabaseUrl, serviceKey);

    // Profilo attivo e ruolo amministrativo (09/11/2026, revisione di
    // sicurezza): prima bastava app_metadata.company_id, quindi anche un
    // account di negozio (operatore_cassa) o un dipendente dell'app poteva
    // ricategorizzare i movimenti con la service role. Stessa guardia delle
    // altre funzioni (_shared/verificaProfilo.ts). La service role non serve:
    // la chiama solo la pagina AI Categorie.
    const chiamante = await verificaProfilo(admin, tokenDaRichiesta(req), serviceKey, {
      ruoli: RUOLI_AMMINISTRATIVI,
      ammettiServiceRole: false,
    });
    if (!chiamante.ok || chiamante.serviceRole) {
      const negato = chiamante.ok
        ? { status: 401, message: "Missing authorization", code: "MISSING_AUTH" }
        : chiamante;
      return new Response(JSON.stringify({ error: negato.message, code: negato.code }), {
        status: negato.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const companyId = chiamante.companyId;

    if (req.method === 'GET') {
      const { data: movements } = await admin
        .from('cash_movements')
        .select('cost_category_id, ai_category_id, ai_confidence, ai_method')
        .eq('company_id', companyId);

      const total = movements?.length || 0;
      const manualCat = movements?.filter(m => m.cost_category_id).length || 0;
      const aiCat = movements?.filter(m => m.ai_category_id && !m.cost_category_id).length || 0;
      const uncategorized = total - manualCat - aiCat;
      const avgConfidence = movements
        ?.filter(m => m.ai_confidence)
        ?.reduce((s, m) => s + Number(m.ai_confidence), 0) / (aiCat || 1);

      const byMethod: Record<string, number> = {};
      for (const m of (movements || [])) {
        if (m.ai_method) byMethod[m.ai_method] = (byMethod[m.ai_method] || 0) + 1;
      }

      return new Response(JSON.stringify({
        data: { total, manualCat, aiCat, uncategorized, avgConfidence: Math.round(avgConfidence * 100) / 100, byMethod },
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { mode } = body;

    const { data: categories } = await admin
      .from('cost_categories')
      .select('id, name, matching_keywords, macro_group')
      .eq('company_id', companyId)
      .eq('is_active', true);

    const { data: rules } = await admin
      .from('ai_categorization_rules')
      .select('*')
      .eq('company_id', companyId)
      .eq('is_active', true)
      .order('times_confirmed', { ascending: false });

    // Regole in regole.ts (04/12/2026): prima la fattura collegata, poi le
    // regole apprese, poi le parole chiave a parola intera sul testo ripulito.
    const categorie = (categories || []) as CategoriaRegole[];
    const regole = (rules || []) as RegolaAppresa[];
    const categorizeMovement = (mov: MovimentoDaCategorizzare) => categorizzaMovimento(mov, categorie, regole);

    // Categorie delle fatture pagate da ogni movimento: fattura collegata dalla
    // riconciliazione (reconciled_with / payable_id) oppure payables.cash_movement_id.
    // Categoria della fattura, altrimenti quella predefinita del fornitore.
    async function fattureDeiMovimenti(movs: Array<{ id: string; payable_id?: string | null; reconciled_with?: string | null }>) {
      const perMov = new Map<string, CategoriaDaFattura[]>();
      const idPayable = new Set<string>();
      for (const m of movs) {
        if (m.reconciled_with) idPayable.add(m.reconciled_with);
        if (m.payable_id) idPayable.add(m.payable_id);
      }
      type Riga = { id: string; cost_category_id: string | null; supplier_id: string | null; gross_amount: number | null; cash_movement_id: string | null };
      const righe: Riga[] = [];
      const campi = 'id, cost_category_id, supplier_id, gross_amount, cash_movement_id';
      const ids = [...idPayable];
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await admin.from('payables').select(campi).eq('company_id', companyId).in('id', ids.slice(i, i + 200));
        if (error) throw error;
        righe.push(...((data || []) as Riga[]));
      }
      const idMov = movs.map(m => m.id);
      for (let i = 0; i < idMov.length; i += 200) {
        const { data, error } = await admin.from('payables').select(campi).eq('company_id', companyId).in('cash_movement_id', idMov.slice(i, i + 200));
        if (error) throw error;
        righe.push(...((data || []) as Riga[]));
      }
      const fornitori = [...new Set(righe.filter(r => !r.cost_category_id && r.supplier_id).map(r => r.supplier_id as string))];
      const catFornitore = new Map<string, string>();
      for (let i = 0; i < fornitori.length; i += 200) {
        const { data, error } = await admin.from('suppliers').select('id, default_cost_category_id').eq('company_id', companyId).in('id', fornitori.slice(i, i + 200));
        if (error) throw error;
        for (const s of (data || [])) if (s.default_cost_category_id) catFornitore.set(s.id, s.default_cost_category_id);
      }
      const perId = new Map(righe.map(r => [r.id, r]));
      for (const m of movs) {
        const viste = new Set<string>();
        const lista: CategoriaDaFattura[] = [];
        const collegate = [m.reconciled_with, m.payable_id].map(id => (id ? perId.get(id) : undefined));
        const perCassa = righe.filter(r => r.cash_movement_id === m.id);
        for (const r of [...collegate, ...perCassa]) {
          if (!r || viste.has(r.id)) continue;
          viste.add(r.id);
          const cat = r.cost_category_id || (r.supplier_id ? catFornitore.get(r.supplier_id) : undefined);
          if (cat) lista.push({ categoryId: cat, importo: Number(r.gross_amount) || 0 });
        }
        if (lista.length) perMov.set(m.id, lista);
      }
      return perMov;
    }

    if (mode === 'batch') {
      // Ricalcola TUTTE le uscite senza categoria confermata: anche i
      // suggerimenti già scritti, che con le regole vecchie erano in gran
      // parte sbagliati. Un suggerimento che le regole nuove non confermano
      // si toglie. La categoria confermata (cost_category_id) non si tocca mai.
      type Mov = { id: string; description: string | null; counterpart: string | null; amount: number; type: string; ai_category_id: string | null; ai_confidence: number | null; ai_method: string | null; payable_id: string | null; reconciled_with: string | null };
      const movs: Mov[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await admin
          .from('cash_movements')
          .select('id, description, counterpart, amount, type, ai_category_id, ai_confidence, ai_method, payable_id, reconciled_with')
          .eq('company_id', companyId)
          .eq('type', 'uscita')
          .is('cost_category_id', null)
          .order('id')
          .range(from, from + 999);
        if (error) throw error;
        movs.push(...((data || []) as Mov[]));
        if (!data || data.length < 1000) break;
      }

      const fatture = await fattureDeiMovimenti(movs);
      const now = new Date().toISOString();
      let categorized = 0, daFattura = 0, tolti = 0, invariati = 0, senza = 0, errori = 0;
      const scritture: Array<() => Promise<void>> = [];

      for (const mov of movs) {
        const p = categorizeMovement({ ...mov, amount: Number(mov.amount), fatture: fatture.get(mov.id) });
        if (p) {
          categorized++;
          if (p.method === 'fattura') daFattura++;
          const uguale = mov.ai_category_id === p.categoryId && Number(mov.ai_confidence) === p.confidence && mov.ai_method === p.method;
          if (uguale) { invariati++; continue; }
          scritture.push(async () => {
            const { error } = await admin.from('cash_movements').update({
              ai_category_id: p.categoryId, ai_confidence: p.confidence, ai_categorized_at: now, ai_method: p.method,
            }).eq('id', mov.id).eq('company_id', companyId).is('cost_category_id', null);
            if (error) { errori++; console.error('[ai-categorize] update', mov.id, error.message); }
          });
        } else if (mov.ai_category_id) {
          tolti++;
          scritture.push(async () => {
            const { error } = await admin.from('cash_movements').update({
              ai_category_id: null, ai_confidence: null, ai_categorized_at: null, ai_method: null,
            }).eq('id', mov.id).eq('company_id', companyId).is('cost_category_id', null);
            if (error) { errori++; console.error('[ai-categorize] clear', mov.id, error.message); }
          });
        } else {
          senza++;
        }
      }
      for (let i = 0; i < scritture.length; i += 25) {
        await Promise.all(scritture.slice(i, i + 25).map(f => f()));
      }

      console.log(`[ai-categorize] Batch: ${movs.length} uscite, ${categorized} con proposta (${daFattura} da fattura), ${tolti} tolte, ${senza} senza, ${errori} errori`);

      return new Response(JSON.stringify({
        total: movs.length, categorized, daFattura, tolti, invariati, senza, errori,
      }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (mode === 'single') {
      const { movementId } = body;
      const { data: mov } = await admin
        .from('cash_movements')
        .select('id, description, counterpart, amount, type, payable_id, reconciled_with')
        .eq('id', movementId)
        .eq('company_id', companyId)
        .single();
      if (!mov) {
        return new Response(JSON.stringify({ error: 'Movimento non trovato' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }
      const fatture = await fattureDeiMovimenti([mov]);
      const match = categorizeMovement({ ...mov, amount: Number(mov.amount), fatture: fatture.get(mov.id) });
      return new Response(JSON.stringify({ data: { movement: mov, suggestion: match } }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (mode === 'confirm') {
      const { movementId, categoryId } = body;
      if (!movementId || !categoryId) {
        return new Response(JSON.stringify({ error: 'movementId e categoryId richiesti' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      // La categoria deve essere dell'azienda del chiamante.
      const { data: cat } = await admin
        .from('cost_categories')
        .select('id')
        .eq('id', categoryId)
        .eq('company_id', companyId)
        .maybeSingle();
      if (!cat) {
        return new Response(JSON.stringify({ error: 'Categoria non trovata' }), { status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const { data: mov } = await admin
        .from('cash_movements')
        .select('description, counterpart, amount')
        .eq('id', movementId)
        .eq('company_id', companyId)
        .single();

      if (!mov) {
        return new Response(JSON.stringify({ error: 'Movimento non trovato' }), { status: 404, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
      }

      const { error: errConferma } = await admin
        .from('cash_movements')
        .update({
          cost_category_id: categoryId,
          ai_method: 'manual',
          ai_confidence: 1.0,
          ai_categorized_at: new Date().toISOString(),
        })
        .eq('id', movementId)
        .eq('company_id', companyId);
      // Prima l'errore veniva ignorato e la pagina mostrava «confermato» anche
      // quando la scrittura non era riuscita.
      if (errConferma) throw errConferma;

      // Le regole imparate sono un di più: se una scrittura non riesce la
      // conferma resta valida, ma l'errore si registra e si restituisce
      // (prima veniva ignorato e l'apprendimento si perdeva senza traccia).
      let regolaNonSalvata = false;
      const segnaErrore = (dove: string, err: { message: string } | null) => {
        if (!err) return;
        regolaNonSalvata = true;
        console.error(`[ai-categorize] regola non salvata (${dove}):`, err.message);
      };

      const counterpart = (mov.counterpart || '').trim();
      if (counterpart) {
        const { data: existing, error: errLettura } = await admin
          .from('ai_categorization_rules')
          .select('id, times_confirmed')
          .eq('company_id', companyId)
          .eq('category_id', categoryId)
          .eq('rule_type', 'counterpart')
          .eq('counterpart_pattern', counterpart)
          .maybeSingle();
        segnaErrore('lettura controparte', errLettura);

        if (existing) {
          const { error } = await admin
            .from('ai_categorization_rules')
            .update({ times_confirmed: existing.times_confirmed + 1, last_used_at: new Date().toISOString() })
            .eq('id', existing.id)
            .eq('company_id', companyId);
          segnaErrore('controparte', error);
        } else if (!errLettura) {
          const { error } = await admin
            .from('ai_categorization_rules')
            .insert({
              company_id: companyId,
              category_id: categoryId,
              rule_type: 'counterpart',
              counterpart_pattern: counterpart,
              confidence: 0.85,
              times_confirmed: 1,
            });
          segnaErrore('controparte', error);
        }
      }

      const descLower = (mov.description || '').toLowerCase();
      const sddMatch = descLower.match(/a favore\s+([a-z\s]+?)\s+(codice|importo)/i);
      if (sddMatch) {
        const beneficiary = sddMatch[1].trim();
        if (beneficiary.length > 3) {
          const { data: existingDesc, error: errLetturaDesc } = await admin
            .from('ai_categorization_rules')
            .select('id, times_confirmed')
            .eq('company_id', companyId)
            .eq('category_id', categoryId)
            .eq('rule_type', 'description_pattern')
            .eq('description_pattern', beneficiary)
            .maybeSingle();
          segnaErrore('lettura beneficiario', errLetturaDesc);

          if (existingDesc) {
            const { error } = await admin
              .from('ai_categorization_rules')
              .update({ times_confirmed: existingDesc.times_confirmed + 1, last_used_at: new Date().toISOString() })
              .eq('id', existingDesc.id)
              .eq('company_id', companyId);
            segnaErrore('beneficiario', error);
          } else if (!errLetturaDesc) {
            const { error } = await admin
              .from('ai_categorization_rules')
              .insert({
                company_id: companyId,
                category_id: categoryId,
                rule_type: 'description_pattern',
                description_pattern: beneficiary,
                confidence: 0.80,
                times_confirmed: 1,
              });
            segnaErrore('beneficiario', error);
          }
        }
      }

      return new Response(JSON.stringify({ data: { confirmed: true, movementId, categoryId, regolaNonSalvata } }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (mode === 'anomalies') {
      const anomalies: Array<{ type: string; severity: string; description: string; entityId: string; entityType: string; details: Record<string, unknown> }> = [];

      const { data: movements } = await admin
        .from('cash_movements')
        .select('id, date, amount, description, counterpart')
        .eq('company_id', companyId)
        .order('date', { ascending: false })
        .limit(500);

      const seen = new Map<string, { id: string; description: string }>();
      for (const m of (movements || [])) {
        const key = `${m.date}_${m.amount}`;
        if (seen.has(key)) {
          const prev = seen.get(key)!;
          anomalies.push({
            type: 'duplicate',
            severity: 'medium',
            description: `Possibile duplicato: stesso importo (${m.amount}) e data (${m.date})`,
            entityId: m.id,
            entityType: 'cash_movement',
            details: { originalId: prev.id, amount: m.amount, date: m.date },
          });
        }
        seen.set(key, { id: m.id, description: m.description });
      }

      const amounts = (movements || []).map(m => Math.abs(Number(m.amount)));
      if (amounts.length > 10) {
        const mean = amounts.reduce((s, a) => s + a, 0) / amounts.length;
        const std = Math.sqrt(amounts.reduce((s, a) => s + Math.pow(a - mean, 2), 0) / amounts.length);
        const threshold = mean + 3 * std;
        for (const m of (movements || [])) {
          if (Math.abs(Number(m.amount)) > threshold) {
            anomalies.push({
              type: 'unusual_amount',
              severity: 'high',
              description: `Importo insolito: EUR ${Number(m.amount).toFixed(2)} (media: EUR ${mean.toFixed(2)}, soglia: EUR ${threshold.toFixed(2)})`,
              entityId: m.id,
              entityType: 'cash_movement',
              details: { amount: m.amount, mean: mean.toFixed(2), threshold: threshold.toFixed(2) },
            });
          }
        }
      }

      const { data: overdue } = await admin
        .from('payables')
        .select('id, invoice_number, gross_amount, due_date, status')
        .eq('company_id', companyId)
        .lt('due_date', new Date().toISOString().split('T')[0])
        .in('status', ['da_pagare', 'in_scadenza', 'scaduto'])
        .limit(50);

      for (const p of (overdue || [])) {
        anomalies.push({
          type: 'overdue_payable',
          severity: 'high',
          description: `Fattura scaduta: ${p.invoice_number || '?'} EUR ${Number(p.gross_amount).toFixed(2)} scaduta il ${p.due_date}`,
          entityId: p.id,
          entityType: 'payable',
          details: { invoice: p.invoice_number, amount: p.gross_amount, dueDate: p.due_date },
        });
      }

      // BUG-FIX: la colonna reale e' is_resolved (non resolved).
      for (const a of anomalies) {
        const { data: existing } = await admin
          .from('ai_anomaly_log')
          .select('id')
          .eq('company_id', companyId)
          .eq('entity_id', a.entityId)
          .eq('anomaly_type', a.type)
          .eq('is_resolved', false)
          .maybeSingle();

        if (!existing) {
          await admin.from('ai_anomaly_log').insert({
            company_id: companyId,
            entity_type: a.entityType,
            entity_id: a.entityId,
            anomaly_type: a.type,
            severity: a.severity,
            description: a.description,
            details: a.details,
          });
        }
      }

      console.log(`[ai-categorize] Anomalies detected: ${anomalies.length}`);

      return new Response(JSON.stringify({ data: { anomalies, total: anomalies.length } }), {
        status: 200,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: 'Mode non valido. Usa: batch, single, confirm, anomalies' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (error) {
    console.error('[ai-categorize] Error:', error);
    return new Response(JSON.stringify({
      error: error.message,
      code: 'AI_CATEGORIZE_ERROR',
      timestamp: new Date().toISOString(),
    }), {
      status: error.status || 500,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
