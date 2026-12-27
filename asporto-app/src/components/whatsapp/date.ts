import { toLocalISODate } from '../../lib/dateUtils';

const oraBreve = (d: Date) => d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const traGiorni = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return toLocalISODate(d); };

/** Giorno di un messaggio (secondi), per separare i giorni nella conversazione. */
export const chiaveGiorno = (ts: number) => toLocalISODate(new Date(ts * 1000));

export function nomeGiorno(ts: number): string {
  const giorno = chiaveGiorno(ts);
  if (giorno === toLocalISODate()) return 'Oggi';
  if (giorno === traGiorni(-1)) return 'Ieri';
  return new Date(ts * 1000).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
}

export const oraMessaggio = (ts: number) => oraBreve(new Date(ts * 1000));

/** Nell'elenco chat: l'ora se è di oggi, altrimenti il giorno. */
export function quando(ms: number): string {
  if (!ms) return '';
  const d = new Date(ms);
  return toLocalISODate(d) === toLocalISODate() ? oraBreve(d) : d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit' });
}

export function giornoPrenotazione(iso: string): string {
  if (iso === toLocalISODate()) return 'oggi';
  if (iso === traGiorni(1)) return 'domani';
  return new Date(`${iso}T12:00:00`).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
}
