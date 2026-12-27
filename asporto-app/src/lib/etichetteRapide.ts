import { supabase } from './supabase';
import { SETTINGS_KEYS } from './appSettings';

/** Etichette rapide HACCP: un elenco solo per tutti i dispositivi (tabella `impostazioni`), con copia locale per l'offline. */
const KEY = SETTINGS_KEYS.haccpEtichetteRapide;
/** Vecchio elenco, che restava sul singolo dispositivo: si unisce a quello comune una volta sola. */
const VECCHIA_KEY = 'risto_haccp_quick_buttons';

export function leggiElenco(raw: string | null | undefined): string[] {
  try {
    const v: unknown = JSON.parse(raw || '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.trim() !== '') : [];
  } catch {
    return [];
  }
}

/** Aggiunge i nomi mancanti, senza doppioni (maiuscole e minuscole non contano). */
export function unisciElenchi(base: string[], altri: string[]): string[] {
  const out = [...base];
  for (const nome of altri) {
    if (!out.some(x => x.toLowerCase() === nome.toLowerCase())) out.push(nome);
  }
  return out;
}

const locale = (key: string): string[] => {
  try { return leggiElenco(localStorage.getItem(key)); } catch { return []; }
};
const salvaLocale = (elenco: string[]) => {
  try { localStorage.setItem(KEY, JSON.stringify(elenco)); } catch { /* storage bloccato */ }
};

/** Quello che si può mostrare subito, prima della risposta del server. */
export const rapideInLocale = (): string[] => unisciElenchi(locale(KEY), locale(VECCHIA_KEY));

/** Elenco sul server; null se non raggiungibile. */
async function leggiServer(): Promise<string[] | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from('impostazioni').select('valore').eq('chiave', KEY).maybeSingle();
    return error ? null : leggiElenco((data as { valore: string } | null)?.valore);
  } catch {
    return null;
  }
}

async function scriviServer(elenco: string[]): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('impostazioni').upsert({ chiave: KEY, valore: JSON.stringify(elenco) }, { onConflict: 'chiave' });
    return !error;
  } catch {
    return false;
  }
}

export async function caricaRapide(): Promise<string[]> {
  const server = await leggiServer();
  if (!server) return rapideInLocale();
  const vecchie = locale(VECCHIA_KEY);
  const elenco = unisciElenchi(server, vecchie);
  // il vecchio elenco si toglie solo quando è al sicuro sul server
  const alSicuro = elenco.length === server.length || await scriviServer(elenco);
  if (alSicuro) {
    salvaLocale(elenco);
    try { localStorage.removeItem(VECCHIA_KEY); } catch { /* storage bloccato */ }
  }
  return elenco;
}

/**
 * Modifica l'elenco partendo da quello che c'è ORA sul server: un altro dispositivo può averlo cambiato nel frattempo.
 * Restituisce il nuovo elenco, o null se non è stato salvato.
 */
export async function modificaRapide(cambia: (elenco: string[]) => string[]): Promise<string[] | null> {
  if (!supabase) { // modalità demo: solo su questo dispositivo
    const elenco = cambia(rapideInLocale());
    salvaLocale(elenco);
    try { localStorage.removeItem(VECCHIA_KEY); } catch { /* storage bloccato */ }
    return elenco;
  }
  const server = await leggiServer();
  if (!server) return null;
  const elenco = cambia(unisciElenchi(server, locale(VECCHIA_KEY)));
  if (!await scriviServer(elenco)) return null;
  salvaLocale(elenco);
  try { localStorage.removeItem(VECCHIA_KEY); } catch { /* storage bloccato */ }
  return elenco;
}
