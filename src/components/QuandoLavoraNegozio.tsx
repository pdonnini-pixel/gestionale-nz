// «Quando lavora e giorni di riposo» di tutto il negozio, in Turni → «Persone e riposi»
// (Patrizio, 01/12/2026: «rifalla uguale» alla scheda dipendente). Una riga per persona con il
// riassunto; aperta, mostra lo stesso riquadro della scheda (QuandoLavoraRiposi), con le stesse
// righe, gli stessi pulsanti e un solo «Salva». Il riquadro si carica solo quando si apre.

import { useCallback, useEffect, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import QuandoLavoraRiposi from './QuandoLavoraRiposi';
import { caricaDisponibilita } from '../lib/organicoDati';
import { caricaRiposi } from '../lib/regoleNuoveDb';
import { testoAccordo, type Accordo } from '../lib/accordiOrario';
import { testoRiposi } from '../lib/quandoLavora';

type Props = {
  companyId: string;
  outletId: string;
  persone: { id: string; nome: string; ore: number | null }[];
  puoRiposi: boolean;
};

export default function QuandoLavoraNegozio({ companyId, outletId, persone, puoRiposi }: Props) {
  const [accordi, setAccordi] = useState<Map<string, Accordo> | null>(null);
  const [riposi, setRiposi] = useState<{ preferiti: Map<string, number[]>; mai: Map<string, number[]>; disponibile: boolean } | null>(null);
  const [aperte, setAperte] = useState<Set<string>>(new Set());
  const [viste, setViste] = useState<Set<string>>(new Set());

  const carica = useCallback(() => {
    caricaDisponibilita(companyId).then(setAccordi).catch(() => setAccordi(new Map()));
    caricaRiposi(companyId).then(setRiposi).catch(() => setRiposi(null));
  }, [companyId]);
  useEffect(() => { carica(); }, [carica]);

  if (!persone.length) return <p className="text-sm text-slate-500">Nessuna persona in servizio in questo negozio.</p>;

  return (
    <div className="space-y-2">
      {persone.map((p) => {
        const a = accordi?.get(p.id);
        const aperta = aperte.has(p.id);
        // aperta una volta, resta montata anche chiusa: le modifiche non salvate non spariscono (revisore, 02/12/2026)
        const vista = viste.has(p.id);
        return (
          <details key={p.id} className="group rounded-xl border border-slate-200" open={aperta}
            onToggle={(e) => { const si = (e.currentTarget as HTMLDetailsElement).open; setAperte((s) => { const n = new Set(s); if (si) n.add(p.id); else n.delete(p.id); return n; }); if (si) setViste((v) => (v.has(p.id) ? v : new Set(v).add(p.id))); }}>
            <summary className="flex cursor-pointer list-none flex-wrap items-center justify-between gap-2 px-3 py-2.5 [&::-webkit-details-marker]:hidden">
              <span className="font-semibold text-slate-900">{p.nome}</span>
              <span className="flex items-center gap-2 text-xs text-slate-600 text-right">
                {accordi ? (a ? testoAccordo(a) : 'sempre disponibile') : '…'}
                {riposi?.disponibile && <span className="text-slate-400">· {testoRiposi(riposi.preferiti.get(p.id) ?? [], riposi.mai.get(p.id) ?? [])}</span>}
                <ChevronDown size={15} className="shrink-0 text-slate-500 transition-transform group-open:rotate-180" />
              </span>
            </summary>
            {(aperta || vista) && (
              <div className="px-3 pb-3">
                <QuandoLavoraRiposi companyId={companyId} employeeId={p.id} outletId={outletId} oreSettimanali={p.ore} puoRiposi={puoRiposi} onSalvato={carica} nome={p.nome} />
              </div>
            )}
          </details>
        );
      })}
      <p className="text-xs text-slate-500">Apri una persona per vedere e cambiare quando lavora e i giorni liberi che preferisce: è lo stesso riquadro della scheda dipendente. Le preferenze le gestisce l’azienda con i turni: il sistema le rispetta il più possibile e, se per coprire il negozio non può, lo segna fra le cose da guardare nella settimana.</p>
    </div>
  );
}
