import type { WaConnectionState } from '../../lib/whatsapp';

export type StatoWa = WaConnectionState | 'loading' | 'error';

export const STATI: Record<StatoWa, { nome: string; punto: string }> = {
  open: { nome: 'Collegato', punto: 'bg-emerald-400' },
  connecting: { nome: 'Si sta collegando', punto: 'bg-amber-400 animate-pulse' },
  close: { nome: 'Non collegato', punto: 'bg-gray-400' },
  missing: { nome: 'Da configurare', punto: 'bg-gray-400' },
  loading: { nome: 'Controllo…', punto: 'bg-gray-400 animate-pulse' },
  error: { nome: 'Non risponde', punto: 'bg-red-500' },
};
