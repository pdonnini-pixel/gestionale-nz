import { describe, it, expect } from 'vitest';
import { messaggioOrario, nomeProprio, periodoInParole, linkWhatsApp, foglioPersona } from './orarioPersona';
import type { TurnoGiro } from './giroTurni';

const t = (data: string, inizio: string, fine: string, pausa = 30): TurnoGiro => ({ employee_id: 'c', data, inizio, fine, pausa_minuti: pausa });
// Clementi, settimana dal 18/1/2027 della prova di Barberino
const turni = [
  t('2027-01-18', '11:30', '20:00'), t('2027-01-19', '10:00', '18:30'), t('2027-01-22', '10:00', '18:00'),
  t('2027-01-23', '12:00', '17:00', 0), t('2027-01-24', '11:00', '18:00'),
];
const settimana = ['2027-01-18', '2027-01-19', '2027-01-20', '2027-01-21', '2027-01-22', '2027-01-23', '2027-01-24'];

describe('orario di una persona (23/12/2026)', () => {
  it('nome e periodo in parole', () => {
    expect(nomeProprio('Clementi Claudia')).toBe('Claudia');
    expect(nomeProprio('Rossi Anna Maria')).toBe('Anna Maria');
    expect(nomeProprio('De Luca Maria')).toBe('Maria');
    expect(periodoInParole('2027-01-18', '2027-01-24')).toBe('dal 18 al 24 gennaio');
    expect(periodoInParole('2026-12-28', '2027-01-03')).toBe('dal 28 dicembre al 3 gennaio');
  });
  it('messaggio della settimana, solo i turni suoi, con pause e totale', () => {
    const m = messaggioOrario({ nome: 'Clementi Claudia', negozio: 'Barberino', azienda: 'New Zago', cosa: 'settimana', date: settimana, turni, chiedereA: 'Manescalchi Elisa' });
    expect(m).toBe([
      'Ciao Claudia, ecco il tuo orario della settimana dal 18 al 24 gennaio (New Zago Barberino):',
      '',
      "lun 18  11:30-20:00 (pausa 30')",
      "mar 19  10:00-18:30 (pausa 30')",
      'mer 20  riposo',
      'gio 21  riposo',
      "ven 22  10:00-18:00 (pausa 30')",
      'sab 23  12:00-17:00',
      "dom 24  11:00-18:00 (pausa 30')",
      '',
      'Totale 35 h. Per qualsiasi cosa chiedi a Elisa.',
    ].join('\n'));
  });
  it('ferie e festivo chiuso al posto del riposo', () => {
    const m = messaggioOrario({ nome: 'Suzzi Silvia', negozio: 'Barberino', azienda: 'New Zago', cosa: 'settimana', date: ['2027-01-01', '2027-01-02'], turni: [], assenze: { '2027-01-02': 'ferie' }, chiusi: new Set(['2027-01-01']) });
    expect(m).toContain('ven 1  festivo, negozio chiuso');
    expect(m).toContain('sab 2  ferie');
    expect(m).not.toContain('chiedi a');
  });
  it('messaggio del mese: settimane una sotto l\'altra con il loro totale', () => {
    const m = messaggioOrario({ nome: 'Clementi Claudia', negozio: 'Barberino', azienda: 'New Zago', cosa: 'mese', date: [...settimana, '2027-01-25'], turni: [...turni, t('2027-01-25', '10:00', '18:30')] });
    expect(m).toContain('ecco il tuo orario di gennaio');
    expect(m).toContain('Settimana dal 18 al 24 gennaio (35 h):');
    expect(m).toContain('Settimana il 25 gennaio (8 h):');
    expect(m).toContain('Totale del mese 43 h.');
  });
  it('mezza giornata accanto al turno, giorni dell\'altro mese senza turno', () => {
    const m = messaggioOrario({ nome: 'Suzzi Silvia', negozio: 'Barberino', azienda: 'New Zago', cosa: 'settimana', date: ['2026-12-30', '2026-12-31', '2027-01-02'],
      turni: [t('2026-12-30', '10:00', '18:30'), t('2027-01-02', '10:00', '14:00', 0)], assenze: { '2027-01-02': 'mezza giornata di ferie' }, fuori: new Set(['2026-12-30', '2026-12-31']) });
    expect(m).toContain("mer 30  10:00-18:30 (pausa 30')");
    expect(m).toContain('gio 31  nessun turno');
    expect(m).toContain('sab 2  10:00-14:00, mezza giornata di ferie');
    expect(m).toContain('Totale 12 h.');
  });
  it('link di WhatsApp', () => {
    expect(linkWhatsApp('Ciao a tutti')).toBe('https://wa.me/?text=Ciao%20a%20tutti');
    expect(linkWhatsApp('x', '+39 333 1234567')).toBe('https://wa.me/393331234567?text=x');
  });
  it('foglio da stampare: una sola persona, sette giorni', () => {
    const f = foglioPersona({ marchio: 'newzago', azienda: 'New Zago', negozio: 'Barberino', lunedi: '2027-01-18', giorni: [], persona: { nome: 'Clementi Claudia', oreSett: 35 }, turni, oggi: '2026-12-23' });
    expect(f.persone).toHaveLength(1);
    expect(f.giorni).toHaveLength(7);
    expect(f.persone[0].turni['2027-01-18']).toEqual([{ inizio: '11:30', fine: '20:00', pausaMinuti: 30 }]);
  });
});
