import { useState } from 'react';
import type { CustomizedItem, Ingredient, Product } from '../../types/entities';
import { ordineDaBiglietto, piattoDaRiga, type BigliettoLetto, type Controllo, type RigaLetta } from '../../lib/biglietti';

/** Il bigliettino che si sta controllando. */
export interface Biglietto {
  letto: BigliettoLetto; foto: string; numero: number; quanti: number;
  /** righe senza un piatto del menu */
  sciolte: { id: string; riga: RigaLetta }[];
  /** per uniqueId del piatto nel carrello */
  controlli: Record<string, Controllo>;
  testataDubbia: boolean;
}

/** Gli asporti letti da una foto, uno alla volta. `onOrdine` riempie la schermata con quello da controllare. */
export function useBiglietti({ products, ingredients, setCart, onOrdine }: {
  products: Product[]; ingredients: Ingredient[]; setCart: (f: (prima: CustomizedItem[]) => CustomizedItem[]) => void;
  onOrdine: (o: { cart: CustomizedItem[]; nome: string; ora: string; allergie: string }) => void;
}) {
  const [biglietto, setBiglietto] = useState<Biglietto | null>(null);
  const [coda, setCoda] = useState<BigliettoLetto[]>([]);

  const apri = (letti: BigliettoLetto[], foto: string, quanti: number) => {
    const [letto, ...altri] = letti;
    const { cart, controlli, sciolte } = ordineDaBiglietto(letto, products, ingredients);
    setCoda(altri);
    setBiglietto({ letto, foto, numero: quanti - altri.length, quanti, sciolte, controlli, testataDubbia: !letto.sicuro });
    onOrdine({ cart, nome: letto.nome, ora: letto.ora, allergie: letto.allergie });
  };
  const cambia = (f: (b: Biglietto) => Partial<Biglietto>) => setBiglietto(b => b && { ...b, ...f(b) });
  const conPiatto = (riga: RigaLetta, prodotto: Product) => {
    const { item, dubbi } = piattoDaRiga(prodotto, riga, ingredients);
    return { item, controllo: { riga, dubbi } };
  };

  return {
    biglietto,
    restano: coda.length,
    daControllare: biglietto ? biglietto.sciolte.length + Object.values(biglietto.controlli).filter(c => c.dubbi.length > 0).length + (biglietto.testataDubbia ? 1 : 0) : 0,
    carica: (letti: BigliettoLetto[], foto: string) => apri(letti, foto, letti.length),
    /** Passa al prossimo della stessa foto; false se erano finiti. */
    prossimo: (): boolean => {
      if (biglietto && coda.length > 0) { apri(coda, biglietto.foto, biglietto.quanti); return true; }
      setBiglietto(null);
      return false;
    },
    testataGiusta: () => cambia(() => ({ testataDubbia: false })),
    giusto: (id: string) => cambia(b => (b.controlli[id] ? { controlli: { ...b.controlli, [id]: { ...b.controlli[id], dubbi: [] } } } : {})),
    /** Il piatto è stato tolto dal carrello: non c'è più niente da controllare */
    dimentica: (id: string) => cambia(b => ({ controlli: Object.fromEntries(Object.entries(b.controlli).filter(([k]) => k !== id)) })),
    togliSciolta: (id: string) => cambia(b => ({ sciolte: b.sciolte.filter(s => s.id !== id) })),
    scegli: (id: string, prodotto: Product) => {
      const riga = biglietto?.sciolte.find(s => s.id === id)?.riga;
      if (!riga) return;
      const { item, controllo } = conPiatto(riga, prodotto);
      setCart(prima => [...prima, item]);
      cambia(b => ({ sciolte: b.sciolte.filter(s => s.id !== id), controlli: { ...b.controlli, [item.uniqueId]: controllo } }));
    },
    cambiaPiatto: (id: string, prodotto: Product) => {
      const riga = biglietto?.controlli[id]?.riga;
      if (!riga) return;
      const { item, controllo } = conPiatto(riga, prodotto);
      // Stesso posto e stesso id, con la quantità già corretta a mano
      setCart(prima => prima.map(i => (i.uniqueId === id ? { ...item, uniqueId: id, quantity: i.quantity } : i)));
      cambia(b => ({ controlli: { ...b.controlli, [id]: controllo } }));
    },
  };
}
