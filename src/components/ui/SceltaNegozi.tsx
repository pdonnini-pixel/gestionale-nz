// «In quali negozi» (Patrizio, 01-02/12/2026: «dove c'è la possibilità di mettere anche negli altri
// negozi devo avere la lista degli altri negozi, perché alcuni potrebbero avere il bisogno e altri
// no; e se metto tutti, poi devo andare a quegli altri a levare»). La stessa scelta ovunque:
// «Tutti i negozi» oppure una casella per negozio, sempre visibili. Da «Tutti» un clic su un negozio
// lo toglie e gli altri restano scelti.
//   valore null  = tutti i negozi (dove ha senso anche quelli che apriranno: lo dice `tuttiVuolDire`)
//   valore [...] = solo quelli

export type NegozioScelta = { id: string; nome: string };

type Props = {
  negozi: NegozioScelta[];
  valore: string[] | null;
  onCambia: (v: string[] | null) => void;
  /** il negozio da cui si parte: in evidenza in blu */
  questo?: string;
  etichetta?: string;
  /** cosa vuol dire «Tutti i negozi» qui, per la riga sotto */
  tuttiVuolDire?: string;
  disabled?: boolean;
};

export default function SceltaNegozi({ negozi, valore, onCambia, questo, etichetta = 'In quali negozi', tuttiVuolDire = 'Vale per tutti i negozi.', disabled }: Props) {
  const tutti = valore === null;
  const tocca = (id: string) => {
    const ora = new Set(valore ?? negozi.map((n) => n.id));
    if (ora.has(id)) ora.delete(id); else ora.add(id);
    // tutte le caselle accese a mano restano un elenco: «Tutti i negozi» si sceglie con il suo pulsante
    onCambia(negozi.filter((n) => ora.has(n.id)).map((n) => n.id));
  };
  const n = valore?.length ?? 0;
  return (
    <fieldset className="space-y-1.5" disabled={disabled}>
      <legend className="text-xs text-slate-700 font-semibold mb-1">{etichetta}</legend>
      <div className="flex flex-wrap items-center gap-1.5">
        <button type="button" aria-pressed={tutti} onClick={() => onCambia(tutti ? (questo ? [questo] : []) : null)}
          className={`text-xs px-3 py-1.5 rounded-full border-2 font-semibold disabled:opacity-50 ${tutti ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-300 text-slate-700 hover:border-slate-500'}`}>
          {tutti ? '✓ ' : ''}Tutti i negozi
        </button>
        <span className="text-xs text-slate-400 px-1">oppure solo:</span>
        {negozi.map((x) => {
          const si = tutti || valore!.includes(x.id);
          const mio = x.id === questo;
          return (
            <button key={x.id} type="button" aria-pressed={si} aria-label={`${x.nome}${si ? ', scelto' : ''}`} onClick={() => tocca(x.id)}
              className={`text-xs px-2.5 py-1.5 rounded-full border-2 disabled:opacity-50 ${si
                ? mio ? 'bg-blue-100 border-blue-600 text-blue-900 font-semibold' : 'bg-violet-100 border-violet-600 text-violet-900 font-semibold'
                : 'bg-white border-slate-300 text-slate-500 hover:border-slate-500'}`}>
              {si ? '✓ ' : ''}{x.nome}
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-slate-500">
        {tutti ? `${tuttiVuolDire} Clicca un negozio per toglierlo.`
          : n ? `Vale solo per ${n} ${n === 1 ? 'negozio' : 'negozi'}. Clicca un negozio per aggiungerlo o toglierlo.`
            : 'Nessun negozio scelto: clicca quelli in cui vale, oppure «Tutti i negozi».'}
      </p>
    </fieldset>
  );
}

/** I negozi indicati dalla scelta (null = tutti quelli dell'elenco). */
export const negoziScelti = (valore: string[] | null, negozi: NegozioScelta[]): string[] => valore ?? negozi.map((n) => n.id);
