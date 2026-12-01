// @vitest-environment happy-dom
// Il riquadro «Quando lavora e riposi» con un database finto: legge accordo e riposi,
// mostra «non lavora» nei giorni senza lavoro, salva tutto con un solo «Salva».
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

const scritture: { tabella: string; op: string; valore: unknown }[] = [];
const riposiSalvati: unknown[] = [];

vi.mock('../lib/supabase', () => {
  const risposta = (tabella: string) => {
    const dati: Record<string, unknown> = {
      employee_availability: { giorni: [3, 5, 6, 7], fasce: { '3': [{ alle: '20:00:00', dalle: '14:00:00' }] }, valido_dal: null, valido_al: null, nota: 'studia', festivi: true, giorni_speciali: false },
      outlet_opening_hours: [1, 2, 3, 4, 5, 6, 7].map((g) => ({ giorno: g, chiuso: false, apre: '10:00', chiude: '20:00' })),
      outlet_shift_rules: null,
    };
    const q: Record<string, unknown> = {};
    const fine = { data: dati[tabella] ?? null, error: null };
    for (const m of ['select', 'eq', 'limit']) q[m] = () => q;
    q.maybeSingle = () => Promise.resolve(fine);
    q.then = (r: (v: unknown) => unknown) => Promise.resolve(fine).then(r);
    q.upsert = (valore: unknown) => { scritture.push({ tabella, op: 'upsert', valore }); return Promise.resolve({ error: null }); };
    q.delete = () => ({ eq: () => { scritture.push({ tabella, op: 'delete', valore: null }); return Promise.resolve({ error: null }); } });
    return q;
  };
  return { supabase: { from: risposta, rpc: () => Promise.resolve({ data: true, error: null }) } };
});
vi.mock('../lib/regoleNuoveDb', () => ({
  caricaRiposi: () => Promise.resolve({ preferiti: new Map([['e1', [2, 3]]]), mai: new Map([['e1', [5]]]), disponibile: true }),
  caricaGiorniLiberi: () => Promise.resolve({ mappa: new Map(), disponibile: true }),
  impostaGiornoLibero: () => Promise.resolve(),
  salvaRiposi: (_c: string, _e: string, p: number[], m: number[]) => { riposiSalvati.push({ p, m }); return Promise.resolve(); },
}));
vi.mock('./Toast', () => ({ useToast: () => ({ toast: () => {} }) }));

import QuandoLavoraRiposi from './QuandoLavoraRiposi';

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; scritture.length = 0; riposiSalvati.length = 0; });

async function monta() {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const d = document.createElement('div'); document.body.appendChild(d);
  root = createRoot(d);
  await act(async () => { root!.render(<QuandoLavoraRiposi companyId="c1" employeeId="e1" outletId="o1" oreSettimanali={30} puoRiposi />); });
  await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  return d;
}
const bottone = (d: HTMLElement, gruppo: string, testo: string) =>
  [...d.querySelectorAll(`[aria-label="${gruppo}"] button`)].find((b) => b.textContent === testo) as HTMLButtonElement;

describe('QuandoLavoraRiposi', () => {
  it('legge accordo e riposi e li mostra giorno per giorno', async () => {
    const d = await monta();
    expect(bottone(d, 'Lunedì: lavora', 'Mai').getAttribute('aria-pressed')).toBe('true');
    expect(bottone(d, 'Mercoledì: lavora', 'Solo in certe ore').getAttribute('aria-pressed')).toBe('true');
    expect(bottone(d, 'Mercoledì: giorno libero', 'Preferito').getAttribute('aria-pressed')).toBe('true');
    expect(bottone(d, 'Venerdì: giorno libero', 'Mai libero').getAttribute('aria-pressed')).toBe('true');
    expect(d.textContent).toContain('non lavora');
    expect(d.textContent).toContain('si lavora: il giorno libero si sceglie nei feriali');
    expect(d.textContent).not.toContain('Giorno libero fisso');
    const salva = [...d.querySelectorAll('button')].find((b) => b.textContent === 'Salva') as HTMLButtonElement;
    expect(salva.disabled).toBe(true); // niente cambiato, anche con fasce in secondi e un riposo salvato sul martedì che non lavora
    expect(d.textContent).not.toContain('modifiche non salvate');
  });

  it('un solo Salva scrive giorni di lavoro e riposi', async () => {
    const d = await monta();
    await act(async () => { bottone(d, 'Lunedì: lavora', 'Sempre').click(); });
    await act(async () => { bottone(d, 'Lunedì: giorno libero', 'Preferito').click(); });
    expect(d.textContent).toContain('modifiche non salvate');
    const salva = [...d.querySelectorAll('button')].find((b) => b.textContent === 'Salva') as HTMLButtonElement;
    await act(async () => { salva.click(); });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    const up = scritture.find((s) => s.tabella === 'employee_availability' && s.op === 'upsert');
    expect((up?.valore as { giorni: number[] }[])[0].giorni).toEqual([1, 3, 5, 6, 7]);
    expect(riposiSalvati).toEqual([{ p: [1, 2, 3], m: [5] }]); // il martedì salvato resta
  });
});
