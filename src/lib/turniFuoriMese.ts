// Quali turni dei giorni dell'altro mese contano in una settimana a cavallo (12/11/2026).
//
// Il piano del mese e il piano settimanale tolgono dalla settimana le ore e i giorni gia'
// lavorati nei giorni dell'altro mese: da li' vengono il contratto che resta e il riposo di
// legge. Fino al 12/11/2026 delle bozze contavano solo quelle del piano «scelto»: a Roma
// Soratte il piano di dicembre e' stato creato un minuto prima che quello di novembre fosse
// scelto, e contava i turni settimanali vecchi invece di quelli del piano appena fatto.
//
// La regola, per ogni negozio e mese (la stessa della vista del piano settimanale):
//  - c'e' un piano scelto: valgono i suoi turni, e solo i suoi (quelli settimanali del mese
//    non si vedono piu');
//  - non c'e': valgono i turni senza piano (settimanali, a mano, pubblicati). Se fra loro non
//    c'e' una proposta settimanale in bozza, valgono IN PIU' quelli del piano vero piu' recente,
//    anche se in bozza: un solo turno a mano o pubblicato non nasconde piu' il piano del mese
//    (revisore, 12/11/2026). La stessa persona nello stesso giorno si conta una volta sola:
//    vince il turno senza piano.
// Le simulazioni non contano mai.

export interface PianoDelMese {
  id: string;
  outlet_id: string;
  /** primo giorno del mese, 'YYYY-MM-01' */
  mese: string;
  stato: string;
  simulazione?: boolean | null;
  created_at?: string | null;
}

export interface TurnoConPiano {
  data: string;
  plan_id: string | null;
  outlet_id: string;
  /** servono per non contare due volte e per riconoscere la proposta settimanale; se mancano si torna alla regola stretta */
  employee_id?: string | null;
  origine?: string | null;
  stato?: string | null;
}

export function turniCheValgono<T extends TurnoConPiano>(righe: T[], piani: PianoDelMese[]): T[] {
  const veri = piani.filter((p) => !p.simulazione);
  const chiave = (outlet: string, mese: string) => `${outlet}|${mese.slice(0, 7)}`;
  const scelto = new Map<string, string>();
  const recente = new Map<string, PianoDelMese>();
  for (const p of veri) {
    const k = chiave(p.outlet_id, p.mese);
    if (p.stato === 'scelto') scelto.set(k, p.id);
    const r = recente.get(k);
    if (!r || String(p.created_at ?? '') > String(r.created_at ?? '')) recente.set(k, p);
  }
  // i mesi con una proposta settimanale (senza piano): li' e' lei lo strato che si vede, il piano
  // del mese in bozza non si aggiunge. Senza `origine` ogni turno senza piano vale da proposta.
  const conProposta = new Set(righe.filter((x) => !x.plan_id && (x.origine == null || (x.origine !== 'manuale' && x.stato !== 'pubblicato')))
    .map((x) => chiave(x.outlet_id, x.data)));
  const giaContato = new Set(righe.filter((x) => !x.plan_id && x.employee_id).map((x) => `${x.outlet_id}|${x.employee_id}|${x.data}`));
  return righe.filter((x) => {
    const k = chiave(x.outlet_id, x.data);
    const s = scelto.get(k);
    if (s) return x.plan_id === s;
    if (!x.plan_id) return true;
    if (conProposta.has(k) || recente.get(k)?.id !== x.plan_id) return false;
    return !(x.employee_id && giaContato.has(`${x.outlet_id}|${x.employee_id}|${x.data}`));
  });
}

/**
 * Ore da contratto della parte di una settimana a cavallo che cade in questo mese, dal vivo
 * (Patrizio, 30/11/2026: «non deve succedere» che il totale dica «in linea» nascondendo ore in più).
 *
 * La quota salvata nel piano e' una fotografia del momento in cui il piano e' stato creato: se poi
 * l'altro mese mette o toglie turni in quella settimana (per esempio il lunedi' 30/11 pubblicato
 * dopo la creazione di dicembre) la fotografia e' vecchia. Come fa il motore (`contrattoSett` in
 * `pianoMensile.ts`): se l'altro mese ha gia' turni in quella settimana, a questo mese resta il
 * contratto della settimana intera meno le ore gia' lavorate e le ferie dei giorni dell'altro mese;
 * se non ne ha ancora, vale la quota salvata (il pezzo di settimana prende quello che ci ha messo).
 */
export function quotaSettimanaDelMese(args: {
  /** ore settimanali del contratto */
  oreSett: number;
  /** quota salvata nel riepilogo del piano, se c'e' */
  salvata: number | null | undefined;
  /** giorni della settimana che cadono in questo mese */
  giorniNelMese: number;
  /** l'altro mese ha gia' turni in quella settimana (di chiunque, nel negozio) */
  altroMeseHaTurni: boolean;
  /** ore di questa persona nei turni dei giorni dell'altro mese della settimana */
  oreTurniFuori: number;
  /** ore di ferie e permessi approvati di questa persona nei giorni dell'altro mese della settimana */
  oreFerieFuori: number;
}): number {
  const { oreSett, salvata, giorniNelMese } = args;
  if (giorniNelMese >= 7) return salvata ?? oreSett;
  if (args.altroMeseHaTurni) return Math.max(0, oreSett - args.oreTurniFuori - args.oreFerieFuori);
  return salvata ?? oreSett * giorniNelMese / 7;
}
