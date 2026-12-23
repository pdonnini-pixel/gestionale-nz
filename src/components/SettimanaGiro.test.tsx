// @vitest-environment happy-dom
// La settimana del giro disegnata (Patrizio, 04/12/2026): segnalazioni dentro la griglia,
// giorni cambiati riquadrati in rosso, e senza il PIN (solo nomi e turni) non si rompe.
import { afterEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import SettimanaGiro, { inBreve } from './SettimanaGiro';
import { REGOLE_DEFAULT, type GiornoPiano } from '../lib/turni';
import { avvisiDelGiro, chiaveGiorno, costruisciContesto, type ContestoGiro, type TurnoGiro } from '../lib/giroTurni';

const R = { ...REGOLE_DEFAULT, pausaMinuti: 30, pausaLungaMinuti: 30 };
const DICEMBRE = Array.from({ length: 31 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
const giorno = (data: string): GiornoPiano => ({ data, giorno: 1, chiuso: false, apre: 600, chiude: 1200, fabbisogno: new Array(20).fill(1), nota: null, speciale: false });
const t = (employee_id: string, data: string, inizio: string, fine: string, pausa_minuti = 0): TurnoGiro => ({ employee_id, data, inizio, fine, pausa_minuti });

const ctx = costruisciContesto({
  mese: '2026-12', dateMese: DICEMBRE, giorniBase: DICEMBRE.map(giorno), atteso: new Map(), extra: new Map(), regole: R,
  persone: [
    { id: 'anna', nome: 'Anna', oreSett: 40, nonDisponibile: new Set(), ferieOre: new Map(), trasfOre: new Map() },
    { id: 'bea', nome: 'Bea', oreSett: 24, nonDisponibile: new Set(), ferieOre: new Map(), trasfOre: new Map() },
  ],
  oreFuoriMese: new Map(), guida: { responsabile: 'anna', vice: 'bea' }, giornoLibero: new Map(), lunediPrima: [], fonte: 'fasce',
} as Parameters<typeof costruisciContesto>[0]) as ContestoGiro;

let root: Root | null = null;
afterEach(() => { act(() => root?.unmount()); root = null; document.body.innerHTML = ''; });
function disegna(el: React.ReactElement) {
  const div = document.createElement('div'); document.body.appendChild(div);
  root = createRoot(div);
  act(() => root!.render(el));
  return div;
}

describe('la settimana del giro', () => {
  const turni = [t('anna', '2026-12-07', '10:00', '16:00'), t('bea', '2026-12-08', '10:00', '18:00', 30)];

  it('mette le segnalazioni nel giorno, nelle ore e nella riga «In negozio»', () => {
    const avvisi = avvisiDelGiro(ctx, turni);
    const div = disegna(<SettimanaGiro ctx={ctx} lunedi="2026-12-07" turni={turni} avvisi={avvisi} cambiati={new Set([chiaveGiorno('bea', '2026-12-08')])} bordo="rosso" />);
    const testo = div.textContent ?? '';
    expect(testo).toContain('In negozio');
    expect(testo).toContain('una persona sola');
    expect(testo).toContain('mancano');
    expect(div.querySelectorAll('.bg-red-100.border-red-600').length).toBe(1);
  });

  it('senza il PIN (solo nomi) non si rompe', () => {
    const ridotto = { ...ctx, persone: ctx.persone.map((p) => ({ id: p.id, nome: p.nome })) } as unknown as ContestoGiro;
    const div = disegna(<SettimanaGiro ctx={ridotto} lunedi="2026-12-07" turni={turni} avvisi={[]} />);
    expect(div.textContent).toContain('10:00-16:00');
  });

  it('in breve: si toglie il giorno davanti', () => {
    expect(inBreve({ regola: 'sotto_moda', data: '2026-12-01', employeeId: null, settimana: '2026-11-30', testo: 'martedì 1: sotto MODA 2 h (fino a 1 persona in più) 10-12' }))
      .toBe('sotto MODA 2 h (fino a 1 persona in più) 10-12');
  });

  it('in breve: gli avvisi del saldo non sono «in ferie con un turno»', () => {
    const a = (testo: string) => ({ regola: 'ferie' as const, data: '2027-01-05', employeeId: 'x', settimana: '2027-01-04', testo });
    expect(inBreve(a('Anna: permessi proposti 4 h su un saldo di 2 h, mancano 2 h: decide l\'azienda'))).toBe('saldo insufficiente');
    expect(inBreve(a('Anna: permessi proposti 4 h, ma il saldo non è nel tabulato delle paghe: lo controlla l\'azienda'))).toBe('saldo da controllare');
    expect(inBreve(a('Anna martedì 5: è in ferie ma ha un turno'))).toBe('in ferie con un turno');
  });
});
