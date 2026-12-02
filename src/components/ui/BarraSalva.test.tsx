// @vitest-environment happy-dom
// Un solo «Salva» per pagina: i blocchi con modifiche si iscrivono, la barra salva tutto.
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement as h } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { BarraSalvaProvider, useBarraSalva, type ApiBarraSalva } from './BarraSalva';
import { ToastProvider } from '../Toast';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null;
const salvati: string[] = [];

function Blocco({ id, sporco, esito = true, guardiaPropria }: { id: string; sporco: boolean; esito?: boolean; guardiaPropria?: boolean }) {
  const { inBarra } = useBarraSalva(id, sporco ? { etichetta: id, guardiaPropria, salva: async () => { salvati.push(id); return esito; } } : null);
  return h('p', null, inBarra ? `${id}: nella barra` : `${id}: pulsante suo`);
}
const monta = (figli: ReturnType<typeof h>) => {
  const el = document.createElement('div'); document.body.appendChild(el);
  root = createRoot(el);
  act(() => root!.render(h(ToastProvider, null, figli)));
  return el;
};
const salva = (el: HTMLElement) => act(async () => { [...el.querySelectorAll('button')].find((b) => b.textContent?.includes('Salva'))!.click(); });
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; salvati.length = 0; });

describe('barra Salva', () => {
  it('compare solo con modifiche e salva tutti i blocchi', async () => {
    const el = monta(h(BarraSalvaProvider, { dove: 'Valmontone' }, h(Blocco, { id: 'orario', sporco: true }), h(Blocco, { id: 'servizi', sporco: true }), h(Blocco, { id: 'pause', sporco: false })));
    expect(el.textContent).toContain('Modifiche non salvate per Valmontone: orario, servizi.');
    expect(el.textContent).toContain('pause: nella barra');
    await salva(el);
    expect(salvati).toEqual(['orario', 'servizi']);
  });

  it('si ferma al primo blocco che non si salva', async () => {
    const el = monta(h(BarraSalvaProvider, null, h(Blocco, { id: 'a', sporco: true, esito: false }), h(Blocco, { id: 'b', sporco: true })));
    await salva(el);
    expect(salvati).toEqual(['a']);
  });

  it('dopo «Esci senza salvare» degli orari, «Salva e continua» non riscrive gli orari', async () => {
    const api = { current: null as ApiBarraSalva | null };
    monta(h(BarraSalvaProvider, { apiRef: api }, h(Blocco, { id: 'orari', sporco: true, guardiaPropria: true }), h(Blocco, { id: 'ferie', sporco: true })));
    await act(async () => { await api.current!.salvaTutto({ senzaGuardiaPropria: true }); });
    expect(salvati).toEqual(['ferie']);
  });

  it('sempre visibile: senza modifiche «Salva» c’è ma è spento', () => {
    const el = monta(h(BarraSalvaProvider, { sempreVisibile: true, dove: 'Valdichiana' }, h(Blocco, { id: 'pause', sporco: false })));
    expect(el.textContent).toContain('Nessuna modifica da salvare per Valdichiana');
    const b = [...el.querySelectorAll('button')].find((x) => x.textContent?.includes('Salva'))!;
    expect(b.disabled).toBe(true);
  });

  it('senza barra (scheda dipendente) il blocco tiene il suo pulsante', () => {
    const el = monta(h(Blocco, { id: 'persona', sporco: true }));
    expect(el.textContent).toBe('persona: pulsante suo');
  });
});
