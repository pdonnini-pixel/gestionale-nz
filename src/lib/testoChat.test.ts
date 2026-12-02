import { describe, it, expect } from 'vitest';
import { righeChat, pezziDi } from './testoChat';

const piatto = (t: string) => righeChat(t).map((r) => r.pezzi.map((p) => (p.neretto ? `[${p.testo}]` : p.testo)).join('')).join('\n');

describe('testo delle risposte dell\'assistente', () => {
  it('i doppi asterischi diventano neretto, non restano a video', () => {
    expect(piatto('In questa pagina **Turni: Orari e calendario** puoi:')).toBe('In questa pagina [Turni: Orari e calendario] puoi:');
    expect(piatto('1. **Impostare l\'orario** – apertura')).toBe('1. [Impostare l\'orario] – apertura');
  });
  it('titoli, elenchi e asterischi spaiati', () => {
    expect(piatto('# Benvenuta 👋')).toBe('[Benvenuta 👋]');
    expect(piatto('## **Persone e lavoro**')).toBe('[Persone e lavoro]');
    expect(piatto('- **Organico**: aggiungere')).toBe('• [Organico]: aggiungere');
    expect(piatto('   - **"Come sta"**: se')).toBe('   • ["Come sta"]: se');
    expect(piatto('testo ** spaiato')).toBe('testo  spaiato');
    expect(piatto('---')).toBe('');
  });
  it('i numeri con asterisco o trattino restano', () => {
    expect(pezziDi('ore 10-13 e 15:30-19')).toEqual([{ testo: 'ore 10-13 e 15:30-19', neretto: false }]);
  });

  it('casi limite: moltiplicazioni, trattini bassi, elenchi annidati', () => {
    expect(piatto('fa 10*2 e 3*4')).toBe('fa 10*2 e 3*4');
    expect(piatto('usa __init__ e foo__bar')).toBe('usa __init__ e foo__bar');
    expect(piatto('- primo\n  - **sotto**')).toBe('• primo\n  • [sotto]');
  });
});
