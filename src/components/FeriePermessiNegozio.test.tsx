// @vitest-environment happy-dom
// «Ferie del negozio» mai salvata: la proposta non entra nella barra «Salva» finché nessuno la tocca
// (revisore, 02/12/2026: altrimenti il Salva delle regole la scriveva come regola vera).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';

vi.mock('../lib/supabase', () => ({
  supabase: { from: () => ({ select: () => ({ eq: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }) }) }) },
}));
vi.mock('../lib/regoleNuoveDb', () => ({
  caricaRegoleFerie: async () => ({ riga: null, disponibile: true }),
  caricaHr: async () => ({ utenti: [], disponibile: true }),
  caricaEventi: async () => ({ righe: [], conRegole: false }),
  salvaRegoleFerie: async () => null,
  salvaFerieEvento: async () => null,
  aggiungiHr: async () => null,
  togliHr: async () => null,
}));

import FeriePermessiNegozio from './FeriePermessiNegozio';
import { BarraSalvaProvider } from './ui/BarraSalva';
import { ToastProvider } from './Toast';
import { MemoryRouter } from 'react-router-dom';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; });

describe('Ferie del negozio nella barra Salva', () => {
  it('proposta mai salvata: niente barra finché non la tocchi, poi entra', async () => {
    const el = document.createElement('div'); document.body.appendChild(el);
    root = createRoot(el);
    await act(async () => {
      root!.render(h(MemoryRouter, null, h(ToastProvider, null, h(BarraSalvaProvider, null,
        h(FeriePermessiNegozio, { companyId: 'c', outletId: 'o', nomeNegozio: 'Valmontone', puoScrivere: true, superAdvisor: true, giorniCaldiTutti: false })))));
    });
    await act(async () => { await new Promise((r) => setTimeout(r, 0)); });
    expect(el.textContent).toContain('non è ancora stata salvata');
    expect(el.textContent).toContain('Conferma la proposta');
    expect(el.textContent).not.toContain('Modifiche non salvate');
    // si tocca una scelta: la scheda entra nella barra e il pulsante della proposta sparisce
    await act(async () => { (el.querySelector('[role="switch"]') as HTMLButtonElement).click(); });
    expect(el.textContent).toContain('Modifiche non salvate');
    expect(el.textContent).not.toContain('Conferma la proposta');
  });
});
