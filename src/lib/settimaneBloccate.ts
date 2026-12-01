// Settimane bloccate del piano del mese (Patrizio, 30/11/2026: «voglio poter gestire la singola
// settimana salvandola e poi potendo anche richiedere il ricalcolo del mese senza andare a
// modificare quella singola settimana»).
//
// Una settimana bloccata e' una settimana i cui turni restano come sono, qualunque sia la loro
// origine (proposti, a mano, pubblicati), e in cui non nascono e non si tolgono proposte di ferie.
// «Ricalcola il mese» e i ricalcoli automatici rifanno solo le altre settimane, contando i turni
// di quella bloccata come fissi (ore della settimana, riposo, coppie). Si sblocca dallo stesso
// pulsante. Il blocco e' salvato nel riepilogo del piano (`riepilogo.settimaneBloccate`, i lunedi'),
// e, dal 01/12/2026, anche in shift_settimane_bloccate (501): sopravvive a «Togli il piano» (vedi sotto).
import { giorniDellaSettimana, lunediDi } from './turni';

/** I lunedi' delle settimane bloccate, puliti: solo date valide, senza doppioni, in ordine. */
export function lunediBloccati(valore: unknown): string[] {
  if (!Array.isArray(valore)) return [];
  return [...new Set(valore.filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)).map(lunediDi))].sort();
}

/** Tutti i giorni delle settimane bloccate. */
export function giorniBloccati(valore: unknown): Set<string> {
  return new Set(lunediBloccati(valore).flatMap(giorniDellaSettimana));
}

/** L'elenco dopo aver bloccato o sbloccato la settimana del lunedi' dato. */
export function cambiaBlocco(valore: unknown, lunedi: string, blocca: boolean): string[] {
  const lun = lunediDi(lunedi);
  const prima = lunediBloccati(valore).filter((x) => x !== lun);
  return blocca ? [...prima, lun].sort() : prima;
}

// ── Il blocco sopravvive al piano (Patrizio, 01/12/2026) ──
// «Se la settimana era bloccata potevo ricancellare il programma, riprodurlo, e lui quella
// settimana me l'avrebbe ripresentata precisa». Il blocco vive anche nella tabella
// shift_settimane_bloccate (migration 501), per negozio, mese e lunedì, con la fotografia dei
// turni: si scrive quando si blocca, si riscrive prima di togliere il piano, e il piano nuovo
// dello stesso mese rimette quei turni uguali e tiene la settimana bloccata.

/** Un turno nella fotografia della settimana bloccata. */
export type TurnoFotografato = {
  employee_id: string; data: string; inizio: string; fine: string; pausa_minuti: number;
  origine: string; straordinario: boolean; ore_straordinario: number;
  straordinario_motivo?: string | null; straordinario_a_mano?: boolean | null;
};

type TurnoSorgente = {
  employee_id: string; data: string; inizio: string; fine: string; pausa_minuti?: number | null; origine?: string | null; stato?: string | null;
  straordinario?: boolean | null; ore_straordinario?: number | string | null; straordinario_motivo?: string | null; straordinario_a_mano?: boolean | null;
};

/** La fotografia dei turni della settimana del lunedì dato, solo nei giorni del mese (AAAA-MM), senza i turni annullati. */
export function fotografaSettimana(turni: TurnoSorgente[], lunedi: string, mese: string): TurnoFotografato[] {
  const giorni = new Set(giorniDellaSettimana(lunediDi(lunedi)).filter((d) => d.startsWith(mese)));
  return turni.filter((t) => giorni.has(t.data) && t.stato !== 'annullato')
    .map((t) => ({
      employee_id: t.employee_id, data: t.data, inizio: t.inizio.slice(0, 5), fine: t.fine.slice(0, 5),
      pausa_minuti: Number(t.pausa_minuti ?? 0), origine: t.origine ?? 'proposta',
      straordinario: !!t.straordinario, ore_straordinario: Number(t.ore_straordinario ?? 0),
      ...(t.straordinario_motivo !== undefined ? { straordinario_motivo: t.straordinario_motivo } : {}),
      ...(t.straordinario_a_mano !== undefined ? { straordinario_a_mano: t.straordinario_a_mano } : {}),
    }))
    .sort((a, b) => a.data.localeCompare(b.data) || a.employee_id.localeCompare(b.employee_id) || a.inizio.localeCompare(b.inizio));
}

/** I turni di una fotografia letta dal database, puliti: solo righe complete e nei giorni del mese della settimana. */
export function turniDellaFotografia(valore: unknown, lunedi: string, mese: string): TurnoFotografato[] {
  if (!Array.isArray(valore)) return [];
  const righe = valore.filter((x): x is TurnoSorgente => !!x && typeof x === 'object'
    && typeof (x as TurnoSorgente).employee_id === 'string' && typeof (x as TurnoSorgente).data === 'string'
    && typeof (x as TurnoSorgente).inizio === 'string' && typeof (x as TurnoSorgente).fine === 'string');
  return fotografaSettimana(righe, lunedi, mese);
}

/** Una proposta di ferie del sistema nella fotografia della settimana bloccata. */
export type FerieFotografata = { employeeId: string; data: string; voce: string; tipo: 'giornata' | 'ore'; ore: number };

/** Le proposte di ferie di una fotografia letta dal database, pulite: solo righe complete nei giorni del mese della settimana. */
export function ferieDellaFotografia(valore: unknown, lunedi: string, mese: string): FerieFotografata[] {
  if (!Array.isArray(valore)) return [];
  const giorni = new Set(giorniDellaSettimana(lunediDi(lunedi)).filter((d) => d.startsWith(mese)));
  return valore.flatMap((x): FerieFotografata[] => {
    if (!x || typeof x !== 'object') return [];
    const r = x as Record<string, unknown>;
    if (typeof r.employeeId !== 'string' || typeof r.data !== 'string' || !giorni.has(r.data) || typeof r.voce !== 'string') return [];
    if (r.tipo !== 'giornata' && r.tipo !== 'ore') return [];
    const ore = Number(r.ore);
    return Number.isFinite(ore) && ore > 0 ? [{ employeeId: r.employeeId, data: r.data, voce: r.voce, tipo: r.tipo, ore }] : [];
  });
}

/** Un riposo scelto (shift_plan_weekend_off) nella fotografia della settimana bloccata (505, 01/12/2026). */
export type RiposoFotografato = { employee_id: string; data: string };

/** I riposi di una fotografia (o della tabella dei riposi), puliti: solo i giorni del mese della settimana, senza doppioni. */
export function riposiDellaFotografia(valore: unknown, lunedi: string, mese: string): RiposoFotografato[] {
  if (!Array.isArray(valore)) return [];
  const giorni = new Set(giorniDellaSettimana(lunediDi(lunedi)).filter((d) => d.startsWith(mese)));
  const visti = new Set<string>();
  return valore.flatMap((x): RiposoFotografato[] => {
    if (!x || typeof x !== 'object') return [];
    const r = x as Record<string, unknown>;
    if (typeof r.employee_id !== 'string' || typeof r.data !== 'string' || !giorni.has(r.data)) return [];
    const k = `${r.employee_id}|${r.data}`;
    if (visti.has(k)) return [];
    visti.add(k);
    return [{ employee_id: r.employee_id, data: r.data }];
  }).sort((a, b) => a.data.localeCompare(b.data) || a.employee_id.localeCompare(b.employee_id));
}
