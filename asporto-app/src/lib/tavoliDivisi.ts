import type { Tavolo } from '../types/entities';
import { supabase, IS_DEMO_MODE } from './supabase';
import { nomeCorto } from './tableStatus';
import { syncTableReservationStatus } from './tableReservations';

/**
 * Un tavolo grande (rettangolare) si può dividere in due: "Tavolo 6" → "Tavolo 6A" e "Tavolo 6B".
 * Nel database il 6 diventa la metà A e nasce la B (vedi `dividi_tavolo` nelle migrazioni): per il resto
 * dell'app sono due tavoli come gli altri. Le regole le controlla il server, qui si decide cosa mostrare.
 */
export interface Divisione { nome: string; azione: 'dividi' | 'riunisci' }

/** Cosa si può fare con questo tavolo; niente se è occupato o piccolo. */
export function divisionePossibile(t: Pick<Tavolo, 'nome' | 'shape' | 'status' | 'nome_intero'>): Divisione | null {
  if (t.status === 'OCCUPATO') return null;
  if (t.nome_intero) {
    const n = nomeCorto(t.nome_intero);
    return { nome: /^\d/.test(n) ? `Riunisci il tavolo ${n}` : `Riunisci ${n}`, azione: 'riunisci' };
  }
  if (t.shape !== 'RECTANGLE') return null;
  const n = nomeCorto(t.nome);
  const base = /\d$/.test(n) ? n : `${n} `;
  return { nome: `Dividi in ${base}A e ${base}B`, azione: 'dividi' };
}

const MOTIVI: Record<string, (nome?: string) => string> = {
  occupato: nome => `${nome ?? 'Il tavolo'} è occupato o ha un conto aperto: prima va chiuso.`,
  gia_diviso: () => 'Lo ha già diviso un altro dispositivo.',
  non_diviso: () => 'È già stato riunito da un altro dispositivo.',
  non_trovato: () => 'È già stato riunito da un altro dispositivo.',
  piccolo: () => 'Si dividono solo i tavoli rettangolari della mappa.',
  nome_usato: () => 'Esiste già un altro tavolo con quel nome: cambialo dalla mappa.',
};

/** Divide o riunisce. `id` = il tavolo da tenere selezionato (la metà A, o il tavolo intero). */
export async function cambiaDivisione(t: Tavolo): Promise<{ ok: true; id: string; messaggio: string } | { ok: false; messaggio: string }> {
  const cosa = divisionePossibile(t);
  if (!cosa || IS_DEMO_MODE || !supabase) return { ok: false, messaggio: 'Adesso non si può.' };
  const { data, error } = await supabase.rpc(cosa.azione === 'dividi' ? 'dividi_tavolo' : 'riunisci_tavolo', { p_id: t.id });
  if (error || !data) return { ok: false, messaggio: 'Serve la connessione: controlla e riprova.' };
  const r = data as { esito: string; id?: string; nome?: string };
  if (r.esito !== 'ok' || !r.id) return { ok: false, messaggio: MOTIVI[r.esito]?.(r.nome) ?? 'Riprova.' };
  // Il tavolo riunito eredita le prenotazioni della metà B: può diventare "prenotato"
  if (cosa.azione === 'riunisci') await syncTableReservationStatus(r.id);
  return { ok: true, id: r.id, messaggio: cosa.azione === 'dividi' ? cosa.nome.replace('Dividi in ', 'Ora ci sono ') : `${t.nome_intero} è di nuovo intero.` };
}
