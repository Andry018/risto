import { useRef } from 'react';
import { Edit3, Plus } from 'lucide-react';
import type { CustomizedItem, Ingredient, MagazzinoArticolo, Product } from '../../types/entities';
import { filtraProdotti, piattoDisponibile } from '../../lib/comandaCassa';

const GRIGLIA = 'grid grid-cols-2 min-[1100px]:landscape:grid-cols-3 min-[1360px]:landscape:grid-cols-4 gap-3';

function CartaProdotto({ product, isTrulyAvailable, cartCount, scorta, onTocca, onPersonalizza, onAggiungi }: {
  product: Product; isTrulyAvailable: boolean; cartCount: number; scorta?: MagazzinoArticolo;
  onTocca: (p: Product) => void; onPersonalizza: (p: Product) => void; onAggiungi: (p: Product) => void;
}) {
  const inCart = cartCount > 0;
  return (
    <div
      onClick={() => isTrulyAvailable && onTocca(product)}
      className={`bg-surface border p-4 rounded-[20px] flex flex-col justify-between gap-3 text-left transition-all active:scale-95 group shadow-xl min-h-36 relative overflow-hidden cursor-pointer ${
        !isTrulyAvailable ? 'border-red-500/20 grayscale opacity-60 cursor-not-allowed'
        : inCart ? 'border-gold/60 ring-2 ring-gold/20'
        : 'border-surface-light hover:border-gold/40'
      }`}
    >
      {inCart && (
        <div className="absolute top-2 right-2 z-10">
          <span className="bg-gold text-black text-[12px] font-black px-2.5 py-0.5 rounded-full shadow-lg shadow-gold/30">×{cartCount}</span>
        </div>
      )}
      <div>
        <h3 className={`font-bold text-[17px] leading-tight break-words transition-colors ${inCart ? 'pr-8' : ''} ${isTrulyAvailable ? 'group-hover:text-gold' : 'text-gray-500 line-through'}`}>{product.nome}</h3>
        <p className={`text-[12px] font-black uppercase tracking-widest mt-1 ${isTrulyAvailable ? 'text-gray-500' : 'text-red-500'}`}>
          {product.categoria}
        </p>
      </div>
      <div className="flex flex-wrap justify-between items-end gap-2">
        <div className="flex flex-col">
          <span className={`text-xl font-black ${isTrulyAvailable ? 'text-white' : 'text-gray-500'}`}>€{product.prezzo.toFixed(2)}</span>
          {scorta && (
            <span className={`text-[12px] font-black uppercase tracking-wider ${scorta.quantita <= (scorta.soglia_minima || 0) ? 'text-rose-400' : 'text-sky-400'}`}>
              Frigo: {scorta.quantita}{scorta.target_frigo ? `/${scorta.target_frigo}` : ''}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={(e) => { e.stopPropagation(); if (isTrulyAvailable) onPersonalizza(product); }}
            aria-label={`Personalizza ${product.nome}`}
            className={`w-10 h-10 flex items-center justify-center rounded-xl border transition-all active:scale-95 ${isTrulyAvailable ? 'bg-charcoal border-surface-light text-gold hover:bg-surface-light' : 'opacity-50'}`}
          >
            <Edit3 size={16} />
          </button>
          <button
            onClick={(e) => { e.stopPropagation(); if (isTrulyAvailable) onAggiungi(product); }}
            aria-label={`Aggiungi ${product.nome}`}
            className="w-10 h-10 flex items-center justify-center rounded-xl bg-gold text-black font-bold shadow-lg shadow-gold/20 active:scale-95 transition-all hover:bg-gold-hover"
          >
            <Plus size={16} />
          </button>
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
    <div className="flex-1 overflow-y-auto pr-2 custom-scrollbar pb-12">
      {conBevande ? (
        <>
          {altri.length > 0 && griglia(altri)}
          {[...new Set(bevande.map(p => p.sottocategoria || 'Altro'))].map(sub => (
            <div key={sub}>
              <div className="text-[12px] font-black text-gold uppercase tracking-widest py-3 mb-2 border-b border-surface-light">{sub}</div>
              {griglia(bevande.filter(p => (p.sottocategoria || 'Altro') === sub))}
            </div>
          ))}
        </>
      ) : griglia(visibili)}
    </div>
  );
}
