// @vitest-environment happy-dom
// «In quali negozi»: da «Tutti» un clic toglie quel negozio e gli altri restano scelti.
import { afterEach, describe, expect, it } from 'vitest';
import { act, createElement as h, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import SceltaNegozi from './SceltaNegozi';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const NEGOZI = [{ id: 'a', nome: 'Valmontone' }, { id: 'b', nome: 'Barberino' }, { id: 'c', nome: 'Torino' }];
let root: Root | null = null;
let ultimo: string[] | null | undefined;

function Prova({ partenza }: { partenza: string[] | null }) {
  const [v, setV] = useState<string[] | null>(partenza);
  return h(SceltaNegozi, { negozi: NEGOZI, valore: v, questo: 'a', onCambia: (x: string[] | null) => { ultimo = x; setV(x); } });
}
const monta = (partenza: string[] | null) => {
  const el = document.createElement('div'); document.body.appendChild(el);
  root = createRoot(el);
  act(() => root!.render(h(Prova, { partenza })));
  return el;
};
const clic = (el: HTMLElement, testo: string) => act(() => {
  [...el.querySelectorAll('button')].find((b) => b.textContent?.replace('✓ ', '') === testo)!.click();
});
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; ultimo = undefined; });

describe('scelta dei negozi', () => {
  it('da «Tutti i negozi» togliendone uno restano gli altri', () => {
    const el = monta(null);
    expect(el.querySelectorAll('[aria-pressed="true"]').length).toBe(4);
    clic(el, 'Barberino');
    expect(ultimo).toEqual(['a', 'c']);
    clic(el, 'Barberino');
    expect(ultimo).toEqual(['a', 'b', 'c']); // tutte accese a mano: resta un elenco
    clic(el, 'Tutti i negozi');
    expect(ultimo).toBeNull(); // il pulsante sceglie «tutti», anche quelli che apriranno
    clic(el, 'Tutti i negozi');
    expect(ultimo).toEqual(['a']); // spegnere «Tutti» riparte da questo negozio
  });

  it('da un negozio solo se ne aggiungono altri', () => {
    const el = monta(['a']);
    clic(el, 'Torino');
    expect(ultimo).toEqual(['a', 'c']);
    expect(el.textContent).toContain('Vale solo per 2 negozi');
  });
});
