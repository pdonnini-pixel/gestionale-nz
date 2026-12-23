import { describe, it, expect } from 'vitest';
import { messaggioOrario, nomeProprio, periodoInParole, linkWhatsApp, schedaPersona } from './orarioPersona';
import type { TurnoGiro } from './giroTurni';
import { creaPdfOrarioPersona } from './stampaOrario';
import { giorniDellaSettimana } from './turni';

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
    expect(periodoInParole('2027-02-08', '2027-02-14')).toBe("dall'8 al 14 febbraio");
    expect(periodoInParole('2027-03-05', '2027-03-11')).toBe("dal 5 all'11 marzo");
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
    expect(m).not.toContain('ven 1');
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
  it('foglio da stampare: settimane raggruppate, solo i giorni lavorati e le ferie', () => {
    const f = schedaPersona({ marchio: 'newzago', azienda: 'New Zago', negozio: 'Barberino', nome: 'Clementi Claudia', cosa: 'mese',
      date: [...settimana, '2027-01-25', '2027-01-26'], turni: [...turni, t('2027-01-25', '10:00', '18:30')], assenze: { '2027-01-26': 'ferie', '2027-01-20': 'non disponibile' },
      dovute: { '2027-01-18': 35 }, piede: 'x' });
    expect(f.settimane).toHaveLength(2);
    expect(f.settimane[0].titolo).toBe('Settimana dal 18 al 24 gennaio');
    expect(f.settimane[0].totale).toBe('35 h di 35 h');
    expect(f.settimane[0].righe.map((r) => r.giorno)).toEqual(['Lunedì 18', 'Martedì 19', 'Venerdì 22', 'Sabato 23', 'Domenica 24']);
    expect(f.settimane[0].righe[0]).toEqual({ giorno: 'Lunedì 18', orario: '11:30 – 20:00', dettaglio: "8 h · pausa 30'", assenza: false, fuori: false });
    expect(f.settimane[1].righe[1]).toEqual({ giorno: 'Martedì 26', orario: 'ferie', dettaglio: '', assenza: true, fuori: false });
    expect(f.titolo).toBe('Gennaio 2027');
    expect(f.totale).toBe('Totale del mese 43 h');
  });
  it('mese a settimane intere: i giorni dell\'altro mese col mese scritto, fuori dal totale', () => {
    const date = ['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'];
    const f = schedaPersona({ marchio: 'newzago', azienda: 'New Zago', negozio: 'Sede', nome: 'Rossi Anna', cosa: 'mese', date,
      turni: [t('2026-12-29', '09:00', '18:00', 60), t('2027-01-04', '09:00', '18:00', 60)], piede: 'x' });
    expect(f.titolo).toBe('Gennaio 2027');
    expect(f.settimane[0].righe[0].giorno).toBe('Martedì 29 dic');
    expect(f.settimane[0].totale).toBe('8 h (di cui 8 h a dic)');
    expect(f.settimane[0].righe[0].fuori).toBe(true);
    expect(f.totale).toBe('Totale del mese 8 h');
  });
  it('giorno chiuso dell\'altro mese: nel messaggio non c\'e\'', () => {
    const m = messaggioOrario({ nome: 'Rossi Anna', negozio: 'Sede', azienda: 'New Zago', cosa: 'settimana', date: ['2026-12-31', '2027-01-01'], turni: [], chiusi: new Set(['2027-01-01']), fuori: new Set(['2027-01-01']) });
    expect(m).not.toContain('ven 1');
    expect(m).toContain('gio 31  riposo');
  });
  it('il mese peggiore (6 settimane, 7 giorni lavorati, ferie) sta su un foglio', () => {
    const lunedi = ['2027-02-22', '2027-03-01', '2027-03-08', '2027-03-15', '2027-03-22', '2027-03-29'];
    const date = lunedi.flatMap((l) => giorniDellaSettimana(l));
    const f = schedaPersona({ marchio: 'newzago', azienda: 'New Zago', negozio: 'Sede', nome: 'Rossi Anna', cosa: 'mese', date,
      turni: date.map((d) => t(d, '09:00', '18:00', 60)), piede: 'x' });
    expect(f.settimane).toHaveLength(6);
    expect(f.settimane[0].totale).toContain('di cui');
    expect(creaPdfOrarioPersona(f).getNumberOfPages()).toBe(1);
  });
});
