import { describe, it, expect } from 'vitest';
import { PAGE_GUIDES } from '../data/pageGuides';
import { ricercaUtile, contestoPerAssistente, sottopaginaDa, parteDelMarcatore, righeAVideo } from './contestoPagina';

const guida = (p: string) => PAGE_GUIDES.find((g) => g.path === p)!;
const dip = guida('/dipendenti');

describe("assistente: contesto della pagina esatta (01/12/2026)", () => {
  it('/dipendenti/turni/orari: solo Orari e calendario, non tutta la sezione Dipendenti', () => {
    const c = contestoPerAssistente({ guida: dip, percorso: '/dipendenti/turni/orari', ricerca: '', aVideo: null });
    expect(c.titolo).toBe('Turni: Orari e calendario');
    expect(c.testo).toContain('PAGINA ESATTA: /dipendenti/turni/orari');
    expect(c.testo).toContain('ORARI E CALENDARIO.');
    // la parte delle altre impostazioni non entra
    expect(c.testo).not.toContain('FABBISOGNO E TRAFFICO.');
    // il caricamento dei file paghe resta solo come titolo fra le altre parti
    const caricamento = dip.sections.find((s) => s.heading.startsWith('Carica i file dello studio paghe'))!;
    expect(c.testo).not.toContain(caricamento.body.slice(0, 80));
    expect(c.testo.length).toBeLessThanOrEqual(20000);
  });

  it('ogni pulsante dei Turni trova almeno una parte della guida sua', () => {
    for (const p of ['mese', 'settimana', 'pubblica', 'orari', 'fabbisogno', 'regole', 'persone', 'ferie', 'servizi', 'eventi', 'traffico', 'trasferte']) {
      const c = contestoPerAssistente({ guida: dip, percorso: `/dipendenti/turni/${p}`, ricerca: '', aVideo: null });
      expect(c.testo, p).toContain('GUIDA DI QUESTA PAGINA');
    }
  });

  it('ogni scheda di /dipendenti?view= trova la sua parte', () => {
    for (const v of ['oggi', 'panoramica', 'per_outlet', 'costi', 'lordi', 'presenze', 'ferie']) {
      const c = contestoPerAssistente({ guida: dip, percorso: '/dipendenti', ricerca: `?view=${v}`, aVideo: null });
      expect(c.testo, v).toContain('GUIDA DI QUESTA PAGINA');
      expect(c.testo).toContain(`PAGINA ESATTA: /dipendenti?view=${v}`);
    }
  });

  it('la scheda di un dipendente usa le parti della scheda', () => {
    const c = contestoPerAssistente({ guida: dip, percorso: '/dipendenti/123e4567-e89b-12d3-a456-426614174000', ricerca: '', aVideo: null });
    expect(c.titolo).toBe('Scheda del dipendente');
    expect(c.testo).toContain('GUIDA DI QUESTA PAGINA');
  });

  it('una pagina con la sua guida e senza sottopagina riceve tutta la guida', () => {
    const g = guida('/scadenzario');
    expect(sottopaginaDa('/scadenzario', '', '/scadenzario')).toBeNull();
    const c = contestoPerAssistente({ guida: g, percorso: '/scadenzario', ricerca: '', aVideo: null });
    expect(c.testo).toContain(g.sections[0].heading);
  });

  it('a video: solo etichette brevi, mai numeri lunghi o importi', () => {
    const r = righeAVideo({ titoli: ['Orari e calendario', 'Totale 12.345 €', 'IBAN IT60X0542811101000000123456'], schedeAttive: ['Turni'] });
    expect(r).toContain('Orari e calendario');
    expect(r).toContain('Turni');
    expect(r).not.toContain('12.345');
    expect(r).not.toContain('IT60');
  });

  it('parte del marcatore: si ferma al marcatore dopo', () => {
    expect(parteDelMarcatore('Intro. ALFA BETA. uno due. GAMMA DELTA. tre.', 'ALFA BETA.')).toBe('ALFA BETA. uno due.');
  });

  it('i nomi propri a video non arrivano all\'assistente (revisore sicurezza)', () => {
    const c = contestoPerAssistente({ guida: dip, percorso: '/dipendenti/123e4567-e89b-12d3-a456-426614174000', ricerca: '',
      aVideo: { titoli: ['Mario Rossi', 'Fornitore Alfa Srl', 'Documenti del rapporto'], schedeAttive: ['Mario Rossi'] } });
    expect(c.testo).not.toContain('Mario Rossi');
    expect(c.testo).not.toContain('Alfa Srl');
    expect(c.testo).toContain('Documenti del rapporto');
  });

  it('nell\'indirizzo restano solo i parametri della scheda', () => {
    expect(ricercaUtile('?view=costi&outlet=123e4567-e89b&periodo=2026-11')).toBe('?view=costi');
    expect(ricercaUtile('?outlet=abc')).toBe('');
  });

  it('gli indirizzi per scheda di Dipendenti (#973) non sono la scheda di una persona', () => {
    const casi: Array<[string, string]> = [
      ['/dipendenti/organico', 'Dipendenti: Organico'],
      ['/dipendenti/organico/confronto', 'Dipendenti: Organico, confronto con lo studio'],
      ['/dipendenti/ferie/approvazioni', 'Dipendenti: Ferie e permessi, le approvazioni'],
      ['/dipendenti/ferie/saldi', 'Dipendenti: Ferie e permessi, i saldi'],
      ['/dipendenti/presenze/da-confermare', 'Dipendenti: Presenze, da confermare'],
      ['/dipendenti/costi', 'Dipendenti: Panoramica'],
      ['/dipendenti/costi/cedolini', 'Dipendenti: Costi & cedolini'],
      ['/dipendenti/costi/costo-lordo', 'Dipendenti: Costo lordo'],
    ];
    for (const [percorso, titolo] of casi) {
      const c = contestoPerAssistente({ guida: dip, percorso, ricerca: '', aVideo: null });
      expect(c.titolo, percorso).toBe(titolo);
      expect(c.testo, percorso).toContain('GUIDA DI QUESTA PAGINA');
    }
    expect(contestoPerAssistente({ guida: dip, percorso: '/dipendenti/mario-rossi', ricerca: '', aVideo: null }).titolo).toBe('Scheda del dipendente');
  });

  it('da Organico l\'assistente riceve anche la domanda frequente sull\'importazione', () => {
    const c = contestoPerAssistente({ guida: dip, percorso: '/dipendenti/organico', ricerca: '', aVideo: null });
    expect(c.testo).toContain('Come importo i dati nella sezione Dipendenti?');
    expect(c.testo).toContain('Le presenze non si importano');
    expect(c.testo.length).toBeLessThanOrEqual(20000);
  });
});
