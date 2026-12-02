// Blocco a colori (Patrizio, 01/12/2026: «all'interno delle tabelle non si capisce una sega»): ogni
// parte di una scheda ha bordo pieno colorato e un'intestazione colorata con numero e titolo, cosi'
// si vede dove comincia e dove finisce. Stesso colore per lo stesso tipo di cosa in tutte le pagine.

import type { ReactNode } from 'react';

export type ColoreBlocco = 'verde' | 'nero' | 'blu' | 'viola' | 'azzurro' | 'rosa' | 'ambra' | 'grigio';

const COLORI: Record<ColoreBlocco, { bordo: string; testa: string; testo: string; num: string }> = {
  verde: { bordo: 'border-emerald-600', testa: 'bg-emerald-100', testo: 'text-emerald-900', num: 'bg-emerald-600' },
  nero: { bordo: 'border-slate-900', testa: 'bg-slate-200', testo: 'text-slate-900', num: 'bg-slate-900' },
  blu: { bordo: 'border-blue-600', testa: 'bg-blue-100', testo: 'text-blue-900', num: 'bg-blue-600' },
  viola: { bordo: 'border-violet-600', testa: 'bg-violet-100', testo: 'text-violet-900', num: 'bg-violet-600' },
  azzurro: { bordo: 'border-cyan-600', testa: 'bg-cyan-100', testo: 'text-cyan-900', num: 'bg-cyan-600' },
  rosa: { bordo: 'border-pink-600', testa: 'bg-pink-100', testo: 'text-pink-900', num: 'bg-pink-600' },
  ambra: { bordo: 'border-amber-600', testa: 'bg-amber-100', testo: 'text-amber-900', num: 'bg-amber-600' },
  grigio: { bordo: 'border-slate-400', testa: 'bg-slate-100', testo: 'text-slate-800', num: 'bg-slate-500' },
};

type Props = {
  colore: ColoreBlocco;
  titolo: ReactNode;
  /** numero nel tondo dell'intestazione; senza, niente tondo */
  n?: number;
  /** riga piccola accanto al titolo (chi lo cambia, a cosa serve) */
  sotto?: ReactNode;
  /** a destra dell'intestazione: un interruttore, un pulsante */
  azione?: ReactNode;
  /** etichetta per lettori di schermo e test; di solito il titolo */
  etichetta?: string;
  className?: string;
  children?: ReactNode;
  /** come si salva (Patrizio, 02/12/2026): «subito» per gli elenchi, «salva» per i moduli con la barra in fondo */
  salvataggio?: 'subito' | 'salva';
  /** il blocco vale per piu' negozi, non solo per quello scelto */
  piuNegozi?: boolean;
};

export default function Blocco({ colore, titolo, n, sotto, azione, etichetta, className = '', children, salvataggio, piuNegozi }: Props) {
  const c = COLORI[colore];
  return (
    <section aria-label={etichetta ?? (typeof titolo === 'string' ? titolo : undefined)}
      className={`border-2 ${c.bordo} rounded-xl overflow-hidden bg-white min-w-0 ${className}`}>
      <div className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 ${c.testa} ${c.testo}`}>
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
          {n != null && <span className={`inline-flex w-6 h-6 rounded-full ${c.num} text-white text-xs font-bold items-center justify-center shrink-0`}>{n}</span>}
          <h3 className="font-bold text-sm">{titolo}</h3>
          {sotto && <span className="text-xs font-normal opacity-90">{sotto}</span>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {piuNegozi && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-current bg-white/70">vale per più negozi</span>}
          {salvataggio && <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full border border-current bg-white/70">{salvataggio === 'subito' ? 'si salva subito' : 'si salva con «Salva»'}</span>}
          {azione}
        </div>
      </div>
      {children != null && <div className="px-3.5 py-3 overflow-x-auto">{children}</div>}
    </section>
  );
}
