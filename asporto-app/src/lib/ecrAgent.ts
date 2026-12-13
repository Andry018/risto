/**
 * Client per l'ECR Agent locale (PAX A35 / Nexi ECR17).
 * Chiamato da POSView e CardPaymentModal per avviare pagamenti carta.
 */

import { getSetting, SETTINGS_KEYS } from './appSettings';
import { staffAuthHeaders } from './supabase';

const getEcrUrl = (): string =>
  getSetting(SETTINGS_KEYS.ecrAgentUrl, '/ecr-agent');

/** Ogni chiamata (tranne /health) porta il token del PIN: l'agent rifiuta chi non è collegato */
const ecrFetch = (path: string, init: RequestInit = {}): Promise<Response> =>
  fetch(`${getEcrUrl()}${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...staffAuthHeaders() } });

export interface PaymentResult {
  ok: boolean;
  txId: string;
  amount: number;
  amountCents?: number;
  authCode?: string;
  responseCode?: string;
  description?: string;
  partNumber?: number;
  totalParts?: number;
  completedAt?: string;
  error?: string;
  /** Numero transazione del terminale: serve per stornarla */
  stan?: string | null;
  /** Esito ricostruito chiedendo al terminale l'ultimo risultato (risposta originale persa) */
  recovered?: boolean;
  /** Esito NON verificabile: il cliente potrebbe essere stato addebitato. Non ripetere alla cieca. */
  uncertain?: boolean;
  /** Esito normalizzato dall'agent */
  outcome?: 'approved' | 'declined' | 'not_executed' | 'unknown';
}

/**
 * Storno di una transazione sul terminale (comando 'S').
 * Secondo la documentazione Nexi vale per l'ultima transazione: le precedenti vanno stornate dal terminale.
 * Solo per amministratori (lo storno muove soldi): l'agent controlla il ruolo nel token del PIN.
 */
export async function reverseCardPayment(stan: string): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await ecrFetch('/cancel', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ stan }),
    });
    const data = await res.json().catch(() => null) as { ok?: boolean; error?: string } | null;
    return { ok: !!data?.ok, error: data?.error || (res.ok ? undefined : `HTTP ${res.status}`) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'ECR agent non raggiungibile' };
  }
}

export interface TerminalStatus {
  ok: boolean;
  busy?: boolean;
  paxHost?: string;
  paxPort?: number;
  error?: string;
}

/**
 * Avvia un pagamento carta sul terminale PAX A35.
 * Attende la risposta del terminale (il cliente presenta la carta).
 */
export async function payWithCard(
  amount: number,
  opts?: {
    partNumber?: number;
    totalParts?: number;
    description?: string;
  }
): Promise<PaymentResult> {
  // Se fetch lancia (rete del tablet caduta durante l'attesa) l'errore sale al chiamante:
  // l'agent potrebbe aver completato il pagamento → esito sconosciuto.
  const res = await ecrFetch('/pay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, ...opts }),
  });

  const data = await res.json().catch(() => null) as PaymentResult | null;
  if (data) return data;

  // Risposta non JSON = errore del proxy, non dell'agent
  const agentDown = res.status === 502 || res.status === 503;
  return {
    ok: false,
    txId: '',
    amount,
    outcome: agentDown ? 'not_executed' : 'unknown',
    uncertain: !agentDown,
    error: agentDown
      ? `ECR agent non raggiungibile (HTTP ${res.status}). Nessun addebito.`
      : `Risposta interrotta (HTTP ${res.status}): il terminale potrebbe aver completato il pagamento.`,
  };
}

/**
 * Verifica che l'ECR agent sia raggiungibile e il terminale connesso.
 */
export async function getTerminalStatus(): Promise<TerminalStatus> {
  try {
    const res = await ecrFetch('/status', {
      signal: AbortSignal.timeout(5000),
    });
    return await res.json() as TerminalStatus;
  } catch {
    return { ok: false, error: 'ECR agent non raggiungibile su ' + getEcrUrl() };
  }
}

/**
 * Verifica solo che l'agent HTTP sia attivo (senza contattare il terminale).
 */
export async function pingEcrAgent(): Promise<boolean> {
  try {
    const res = await fetch(`${getEcrUrl()}/health`, {
      signal: AbortSignal.timeout(2000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export interface ZReportResult {
  ok: boolean;
  executedAt?: string;
  raw?: string;
  error?: string;
}

/**
 * Stampa il Rapporto X (lettura corrispettivi senza azzeramento).
 * Non è un atto fiscale — può essere eseguito più volte durante il giorno.
 */
export async function performXReport(): Promise<ZReportResult> {
  try {
    const res = await ecrFetch('/x-report', {
      signal: AbortSignal.timeout(15000),
    });
    return await res.json() as ZReportResult;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'ECR agent non raggiungibile' };
  }
}

/**
 * Esegue la Chiusura Z (chiusura fiscale giornaliera).
 * IRREVERSIBILE — azzera i contatori e trasmette i corrispettivi all'AdE.
 * Obbligatoria per legge (DM 7/12/2016) una volta al giorno, fine serata.
 */
export async function performZReport(): Promise<ZReportResult> {
  try {
    const res = await ecrFetch('/z-report', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
      signal: AbortSignal.timeout(30000),
    });
    return await res.json() as ZReportResult;
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'ECR agent non raggiungibile' };
  }
}

export interface FiscalReceiptItem {
  nome: string;
  prezzo: number;
  quantita: number;
  iva?: string; // aliquota IVA in % (es. "10", "22")
}

/**
 * Stampa lo scontrino fiscale sulla cassa Custom Big Plus RT.
 * Chiamato dopo un pagamento carta approvato.
 */
export async function printFiscalReceipt(opts: {
  items: FiscalReceiptItem[];
  total: number;
  payment: 'carta' | 'contanti';
  authCode?: string;
}): Promise<{ ok: boolean; error?: string }> {
  try {
    const res = await ecrFetch('/print-receipt', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(opts),
      signal: AbortSignal.timeout(30000),
    });
    return await res.json() as { ok: boolean; error?: string };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Errore stampa scontrino' };
  }
}
