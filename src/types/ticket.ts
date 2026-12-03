// ─────────────────────────────────────────────────────────────
// Tipi per il modulo Segnalazioni (tickets) — separato da
// database.ts perché la tabella `tickets` è gestita da una
// migration dedicata (vedi MIGRATION: create_tickets_and_deploy_config).
//
// Workflow: Sabrina/Veronica aprono un ticket dall'app con
// titolo + (opz.) allegati. Il cron `ticket-autofix-hourly`
// (pg_cron, :07 di ogni ora — vedi migration 156) passa i ticket
// aperti e ancora senza risposta AI alla edge function
// ticket-resolve-now, che analizza il file del modulo, apre una PR
// se sa correggere e lascia un commento per l'utente + note_fix
// tecniche per Patrizio. Stessa cosa a mano dal bottone
// "Risolvi con AI" in /ticket (strumenti del super_advisor).
// ─────────────────────────────────────────────────────────────

export type TicketStato = 'aperto' | 'in_corso' | 'risolto' | 'chiuso'
export type TicketTipo = 'bug' | 'funzione'
export type TicketPriorita = 'basso' | 'medio' | 'alto'

export interface TicketCommento {
  id: string
  autore: string
  origine: 'ai' | 'utente'
  testo: string
  creato_il: string  // ISO 8601 UTC
}

export interface TicketAllegato {
  // Percorso nello storage (bucket privato 'media'), es. 'tickets/<id>/00_file.png'.
  // I nuovi allegati salvano il path; l'URL firmato si genera al momento della
  // visualizzazione. `url` resta per retrocompatibilità coi vecchi allegati
  // (URL pubblico salvato quando il bucket era pubblico).
  path?: string
  url?: string
  name: string
  size: number
  type: string  // MIME, es. 'image/png', 'application/pdf'
}

export interface Ticket {
  id: string
  tipo: TicketTipo
  modulo: string
  titolo: string
  descrizione: string | null
  priorita: TicketPriorita
  stato: TicketStato
  autore: string
  autore_id: string | null
  /** @deprecated Usa `allegati`. Mantenuto solo per ticket pre-2026-05-26. */
  screenshot_url: string | null
  allegati: TicketAllegato[]
  commenti: TicketCommento[]
  note_fix: string | null
  creato_il: string  // ISO 8601 UTC
  risolto_il: string | null
  aggiornato_il: string  // ISO 8601 UTC, auto-aggiornato da trigger DB
}

// Etichette visuali (NON usare "Aperto" come label visiva — il task
// AutoFix lo confonderebbe con un nuovo ticket appena creato).
export const TICKET_STATO_LABEL: Record<TicketStato, string> = {
  aperto: 'In attesa',
  in_corso: 'In corso',
  risolto: 'Risolto',
  chiuso: 'Chiuso',
}

export const TICKET_TIPO_LABEL: Record<TicketTipo, string> = {
  bug: 'Bug',
  funzione: 'Nuova funzionalità',
}

export const TICKET_PRIORITA_LABEL: Record<TicketPriorita, string> = {
  basso: 'Basso',
  medio: 'Medio',
  alto: 'Alto',
}

// Moduli del gestionale — usato come opzioni del dropdown nel form
// "Apri segnalazione". Coerente con la sidebar (vedi Sidebar.tsx).
// "Altro" come catch-all per ticket trasversali o di copy che non
// appartengono a una pagina specifica.
export const TICKET_MODULI: readonly string[] = [
  'Dashboard',
  'Banche',
  'Cashflow',
  'Conto Economico',
  'Outlet',
  'Confronto Outlet',
  'Budget & Controllo',
  'Fornitori',
  'Divisione Fornitori',
  'Fatturazione',
  'Scadenzario',
  'Scadenze Fiscali',
  'Dipendenti',
  'AI Categorie',
  'Margini',
  'Produttività',
  'Scenario Planning',
  'Import Hub',
  'Archivio Documenti',
  'Impostazioni',
  'Profilo',
  'Segnalazioni',
  'Altro',
] as const
