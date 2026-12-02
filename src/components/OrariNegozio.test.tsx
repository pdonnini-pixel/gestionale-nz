// @vitest-environment happy-dom
// Le 6 impostazioni dei Turni (Patrizio, 01/12/2026): OrariNegozio mostra solo le schede
// dell'impostazione aperta, e passando da un'impostazione all'altra resta lo stesso componente,
// quindi le modifiche non salvate non si perdono. Database finto: nessuna riga salvata.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('../lib/supabase', () => {
  const q: Record<string, unknown> = {};
  const fine = { data: null, error: null };
  for (const m of ['select', 'eq', 'neq', 'gte', 'lte', 'gt', 'lt', 'in', 'is', 'order', 'limit', 'or', 'not', 'filter']) q[m] = () => q;
  q.maybeSingle = () => Promise.resolve(fine);
  q.single = () => Promise.resolve(fine);
  q.then = (r: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(r);
  return { supabase: { from: () => q, rpc: () => Promise.resolve({ data: true, error: null }) } };
});
vi.mock('./Toast', () => ({ useToast: () => ({ toast: () => {} }) }));
vi.mock('./FeriePermessiNegozio', () => ({ default: () => <div>finto: chi approva</div> }));
vi.mock('./StagioniFerie', () => ({ default: () => <div>finto: stagioni</div> }));
vi.mock('../lib/organicoDati', () => ({ caricaChiusurePerStima: () => Promise.resolve([]) }));

import OrariNegozio, { type SezioneTurni } from './OrariNegozio';

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; });

const titoli = (d: HTMLElement) => [...d.querySelectorAll('section[aria-label]')].map((x) => x.getAttribute('aria-label'));

async function monta(sezione: SezioneTurni) {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  const d = document.createElement('div'); document.body.appendChild(d);
  root = createRoot(d);
  const disegna = async (s: SezioneTurni) => {
    await act(async () => {
      root!.render(<OrariNegozio sezione={s} companyId="c1" outletId="o1" nomeNegozio="Outlet Esempio" puoScrivere puoFabbisogno oreContratto={120} personeInServizio={4} />);
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
  };
  await disegna(sezione);
  return { d, disegna };
}

describe('OrariNegozio diviso nelle impostazioni', () => {
  it('ogni impostazione mostra solo le sue schede', async () => {
    const { d, disegna } = await monta('calendario');
    expect(titoli(d)).toEqual(['Orario del negozio', 'Giorni chiusi e orari diversi']);
    await disegna('fabbisogno');
    expect(titoli(d)).toEqual(['Persone in negozio']);
    await disegna('regole');
    expect(titoli(d)).toContain('Pause');
    expect(titoli(d)).toContain('Riposi');
    expect(titoli(d)).toContain('Ore e straordinari');
    expect(titoli(d)).not.toContain('Orario del negozio');
    await disegna('ferie');
    expect(titoli(d)).toEqual(['Chi approva e quando si chiedono', 'Stagioni per le ferie']);
    expect(d.textContent).toContain('finto: chi approva');
  });

  it('una modifica non salvata resta passando a un’altra impostazione e tornando', async () => {
    const { d, disegna } = await monta('calendario');
    const lunedi = d.querySelector('input[type="time"]') as HTMLInputElement | null;
    expect(lunedi).not.toBeNull();
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
      set.call(lunedi, '09:30');
      lunedi!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(d.textContent).toContain('Modifiche non ancora salvate');
    await disegna('regole');
    expect(d.textContent).toContain('Modifiche non ancora salvate');
    await disegna('calendario');
    expect((d.querySelector('input[type="time"]') as HTMLInputElement).value).toBe('09:30');
  });
});
