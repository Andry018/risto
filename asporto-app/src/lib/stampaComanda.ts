import type { CustomizedItem } from '../types/entities';
import { dividiPerStampa } from './comandaCassa';
import { printKitchenViaAgent, printSalaViaAgent } from './lanPrint';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from './printConfig';

/**
 * Stampa i fogli di cucina e sala, da cassa e da telefono. Si provano sempre tutti e due, anche se il
 * primo non esce: `failed` dice quali non sono usciti. Le allergie vanno su entrambi: i dolci escono in sala.
 */
export async function stampaComanda(items: CustomizedItem[], tavolo: string, allergie: string | undefined): Promise<{ failed: string[]; reason: unknown }> {
  const { cucina, sala } = dividiPerStampa(items);
  const ora = new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const nota = allergie || undefined;
  const failed: string[] = [];
  let reason: unknown;
  if (cucina.length > 0) {
    await printKitchenViaAgent(cucina, tavolo, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), ora, nota)
      .catch((e: unknown) => { failed.push('cucina'); reason = e; });
  }
  if (sala.length > 0) {
    await printSalaViaAgent(sala, tavolo, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), ora, nota)
      .catch((e: unknown) => { failed.push('sala'); reason = e; });
  }
  return { failed, reason };
}
