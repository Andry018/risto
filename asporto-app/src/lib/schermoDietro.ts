/**
 * Carrello completo per l'app Android del cameriere (`waiter-apk/`), che lo mostra sullo schermo
 * posteriore. Nel browser `window.RistoNativo` non esiste e non succede niente.
 */
import { useEffect } from 'react';
import { calculateItemPrice } from './priceUtils';
import { euro } from '../components/sala/ui';
import type { CustomizedItem, Ingredient } from '../types/entities';

declare global {
  interface Window { RistoNativo?: { carrello?: (json: string) => void } }
}

export interface DatiSchermo {
  tavolo: string | null;
  coperti: number;
  allergie: string;
  cart: CustomizedItem[];
  total: number;
  ingredients: Ingredient[];
  /** uniqueId → quantità non ancora inviata */
  nuovi: Map<string, number>;
  daInviare: number;
}

export function datiSchermo(d: DatiSchermo) {
  if (!d.tavolo) return { tavolo: null };
  // Per uscita, come in comanda; le righe senza uscita (coperto) in fondo.
  const ordinate = [...d.cart].sort((a, b) => (a.portata || '9').localeCompare(b.portata || '9'));
  return {
    tavolo: d.tavolo,
    coperti: d.coperti,
    allergie: d.allergie,
    totale: euro(d.total),
    daInviare: d.daInviare,
    piuUscite: new Set(d.cart.map(i => i.portata).filter(Boolean)).size > 1,
    righe: ordinate.map(i => ({
      qta: i.quantity,
      nome: i.nome,
      prezzo: euro(calculateItemPrice(i, d.ingredients)),
      uscita: i.portata || '',
      nuovo: i.categoria !== 'Servizio' && d.nuovi.has(i.uniqueId),
      dettagli: [
        ...i.addedIngredients.map(a => `+ ${a.nome}`),
        ...i.removedIngredients.map(r => `senza ${r}`),
        i.notes,
      ].filter(Boolean).join(' · '),
    })),
  };
}

export function useSchermoDietro(d: DatiSchermo) {
  const json = window.RistoNativo?.carrello ? JSON.stringify(datiSchermo(d)) : null;
  useEffect(() => {
    if (json) window.RistoNativo?.carrello?.(json);
  }, [json]);
}
