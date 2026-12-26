import type { Tavolo } from '../types/entities';

/** Dopo quanti minuti un tavolo occupato diventa rosso ("Da controllare") su telefono, mappa e dashboard. */
export const ATTENTION_MINUTES = 60;

export type StatoTavolo = 'libero' | 'occupato' | 'ritardo' | 'prenotato';

/** Colori unici per tutte le viste: verde libero, giallo occupato, rosso da controllare, azzurro prenotato. */
export const STATO_TAVOLO: Record<StatoTavolo, { label: string; box: string; testo: string; pieno: string }> = {
  libero: { label: 'Libero', box: 'bg-emerald-500/5 border-emerald-500/40', testo: 'text-emerald-400', pieno: 'bg-emerald-500' },
  occupato: { label: 'Occupato', box: 'bg-amber-500/15 border-amber-400', testo: 'text-amber-300', pieno: 'bg-amber-400' },
  ritardo: { label: 'Da controllare', box: 'bg-red-500/20 border-red-500', testo: 'text-red-300', pieno: 'bg-red-500' },
  prenotato: { label: 'Prenotato', box: 'bg-sky-500/15 border-sky-400', testo: 'text-sky-300', pieno: 'bg-sky-400' },
};

export function minutiDa(apertoDa: string | null | undefined, now: number): number | null {
  if (!apertoDa) return null;
  return Math.max(0, Math.floor((now - new Date(apertoDa).getTime()) / 60000));
}

export function statoTavolo(tavolo: Pick<Tavolo, 'status'>, mins: number | null): StatoTavolo {
  if (tavolo.status === 'PRENOTATO') return 'prenotato';
  if (tavolo.status !== 'OCCUPATO') return 'libero';
  return mins !== null && mins >= ATTENTION_MINUTES ? 'ritardo' : 'occupato';
}

/** 55 → "55'", 95 → "1h35" */
export function durataBreve(mins: number): string {
  if (mins < 1) return 'ora';
  return mins < 60 ? `${mins}'` : `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}`;
}

/** "Tavolo 12" / "T12" → "12": sulla mappa il numero va letto da lontano. Gli altri nomi restano interi. */
export function nomeCorto(nome: string): string {
  return nome.trim().match(/^(?:tavolo|tav\.?|t\.?)\s*(\d+\w?)$/i)?.[1] ?? nome.trim();
}
