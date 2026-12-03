// Avviso «modifiche non salvate» per una pagina intera (revisione del 02/12/2026: in Revisione pagamenti,
// Impostazioni (report serale) e Canali di incasso le modifiche sparivano senza avviso).
//  - chiusura della scheda o ricarica: lo chiede il browser;
//  - tasto «indietro»: si ferma e si chiede se uscire senza salvare;
//  - uscita da un'altra strada (menu laterale, un link): il router non si puo' fermare, quindi a pagina
//    lasciata un avviso dice cosa non e' stato salvato.

import { useEffect, useRef } from 'react';
import { bloccaIndietro } from '../lib/guardiaIndietro';
import { useConferma } from '../components/ui/Conferma';
import { useToast } from '../components/Toast';

/** `cosa`: le modifiche aperte in parole («3 fornitori», «dati azienda»); vuoto = niente da salvare. */
export function useAvvisoModifiche(cosa: string | null | undefined): void {
  const { conferma } = useConferma();
  const { toast } = useToast();
  const ref = useRef({ cosa, conferma, toast });
  ref.current = { cosa, conferma, toast };
  const attive = !!cosa;

  useEffect(() => {
    if (!attive) return;
    const prima = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', prima);
    let togli = () => {};
    togli = bloccaIndietro(() => {
      void ref.current.conferma({
        titolo: 'Uscire senza salvare?',
        testo: `Hai modifiche non salvate (${ref.current.cosa}): uscendo si perdono.`,
        ok: 'Esci senza salvare', annulla: 'Resta qui', pericolo: true,
      }).then((esci) => { if (esci) { ref.current.cosa = null; togli(); window.history.back(); } });
    });
    return () => { window.removeEventListener('beforeunload', prima); togli(); };
  }, [attive]);

  // pagina lasciata con modifiche aperte (menu laterale, link): almeno lo si dice
  useEffect(() => () => {
    if (ref.current.cosa) ref.current.toast({ type: 'error', duration: 15000, message: `Modifiche non salvate, perse uscendo dalla pagina: ${ref.current.cosa}.` });
  }, []);
}
