import { useRef } from 'react';
import { Pencil, Plus } from 'lucide-react';
import type { CustomizedItem, Ingredient, MagazzinoArticolo, Product } from '../../types/entities';
import { filtraProdotti, piattoDisponibile } from '../../lib/comandaCassa';
import { euro } from '../sala/ui';

const GRIGLIA = 'grid grid-cols-2 min-[1100px]:landscape:grid-cols-3 min-[1360px]:landscape:grid-cols-4 gap-2.5';

function CartaProdotto({ product, isTrulyAvailable, cartCount, scorta, onTocca, onPersonalizza, onAggiungi }: {
  product: Product; isTrulyAvailable: boolean; cartCount: number; scorta?: MagazzinoArticolo;
  onTocca: (p: Product) => void; onPersonalizza: (p: Product) => void; onAggiungi: (p: Product) => void;
}) {
  const pochi = !!scorta && scorta.quantita <= (scorta.soglia_minima || 0);
  return (
    <div onClick={() => isTrulyAvailable && onTocca(product)} className={`min-h-[116px] p-3 rounded-[20px] flex flex-col justify-between gap-2 cursor-pointer active:scale-[0.97] transition ${cartCount > 0 ? 'bg-[#33280F]' : 'bg-surface'} ${isTrulyAvailable ? '' : 'opacity-50 cursor-not-allowed'}`}>
      <div className="flex items-start gap-2">
        <h3 className="flex-1 min-w-0 text-[17px] font-semibold leading-tight break-words">{product.nome}</h3>
        {cartCount > 0 && <span className="min-w-8 h-8 px-2 rounded-xl bg-gold text-black text-base font-bold flex items-center justify-center tabular-nums">{cartCount}</span>}
      </div>
      <div className="flex items-end justify-between gap-2">
        <p className="min-w-0">
          <span className="block text-lg font-bold text-gold tabular-nums leading-tight">{euro(product.prezzo)}</span>
          {scorta && <span className={`block text-[14px] font-medium ${pochi ? 'text-rose-300' : 'text-sky-300'}`}>Frigo {scorta.quantita}{scorta.target_frigo ? ` di ${scorta.target_frigo}` : ''}</span>}
        </p>
        <div className="flex gap-1.5">
          <button onClick={e => { e.stopPropagation(); if (isTrulyAvailable) onPersonalizza(product); }} aria-label={`Personalizza ${product.nome}`} className="w-11 h-11 rounded-2xl bg-surface-light border border-white/10 flex items-center justify-center active:scale-90"><Pencil size={18} /></button>
          <button onClick={e => { e.stopPropagation(); if (isTrulyAvailable) onAggiungi(product); }} aria-label={`Aggiungi ${product.nome}`} className="w-11 h-11 rounded-2xl bg-gold text-black flex items-center justify-center active:scale-90"><Plus size={22} strokeWidth={2.8} /></button>
        </div>
      </div>
    </div>
  );
}

/** I prodotti del menu. Un tocco sulla carta aggiunge il piatto, due tocchi lo personalizzano. */
export default function GrigliaProdotti({ products, ingredients, magazzino, cart, activeCategory, searchQuery, onAggiungi, onPersonalizza }: {
  products: Product[]; ingredients: Ingredient[]; magazzino: MagazzinoArticolo[]; cart: CustomizedItem[];
  activeCategory: string | null; searchQuery: string; onAggiungi: (p: Product) => void; onPersonalizza: (p: Product) => void;
}) {
  const clickTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clickCountRef = useRef(0);

  const tocca = (product: Product) => {
    if (!product.disponibile) return;
    clickCountRef.current += 1;
    if (clickTimerRef.current) clearTimeout(clickTimerRef.current);
    clickTimerRef.current = setTimeout(() => {
      if (clickCountRef.current === 1) onAggiungi(product);
      else if (clickCountRef.current >= 2) onPersonalizza(product);
      clickCountRef.current = 0;
    }, 250);
  };

  const visibili = filtraProdotti(products, ingredients, activeCategory, searchQuery);
  const scorte = new Map(magazzino.flatMap(a => (a.prodotto_id ? [[a.prodotto_id, a] as const] : [])));

  const griglia = (lista: Product[]) => (
    <div className={GRIGLIA}>
      {lista.map(p => (
        <CartaProdotto
          key={p.id}
          product={p}
          isTrulyAvailable={piattoDisponibile(p, ingredients)}
          cartCount={cart.filter(c => c.id === p.id).reduce((s, c) => s + c.quantity, 0)}
          scorta={scorte.get(p.id)}
          onTocca={tocca}
          onPersonalizza={onPersonalizza}
          onAggiungi={onAggiungi}
        />
      ))}
    </div>
  );

  // Le bevande si dividono per sottocategoria, sotto a tutto il resto
  const bevande = visibili.filter(p => p.categoria === 'Bevande');
  const altri = visibili.filter(p => p.categoria !== 'Bevande');
  const conBevande = activeCategory === 'Bevande' || (!activeCategory && bevande.length > 0);

  return (
    <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-4">
      {conBevande ? (
        <>
          {altri.length > 0 && griglia(altri)}
          {[...new Set(bevande.map(p => p.sottocategoria || 'Altro'))].map(sub => (
            <div key={sub}>
              <h2 className="pt-4 pb-2 text-[17px] font-bold text-gray-300">{sub}</h2>
              {griglia(bevande.filter(p => (p.sottocategoria || 'Altro') === sub))}
            </div>
          ))}
        </>
      ) : griglia(visibili)}
    </div>
  );
}
