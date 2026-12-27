import { Sandwich, UtensilsCrossed } from 'lucide-react';
import type { Product } from '../../types/entities';
import { categorieMenu } from '../../lib/comandaCassa';

const ICONE: Record<string, string> = {
  Antipasto: '🥗', Primo: '🍝', Secondo: '🥩', Contorni: '🥦',
  Fritti: '🍟', Pizze: '🍕', Bevande: '🥤', Dolce: '🍰',
  'Caffè e Liquori': '☕', Servizio: '⚙️',
};

/** Lato sinistro della Cassa: categorie del menu, panino e fuori menu. */
export default function ColonnaCategorie({ products, activeCategory, onScegli, onPanino, onExtra }: {
  products: Product[]; activeCategory: string | null; onScegli: (categoria: string | null) => void; onPanino: () => void; onExtra: () => void;
}) {
  return (
    <aside className="w-[88px] shrink-0 bg-surface/80 border-r border-surface-light flex flex-col items-center py-4 gap-1 overflow-y-auto">
      <div className="text-[12px] font-bold text-gray-400 mb-1 pb-2 border-b border-surface-light w-full text-center">Categorie</div>
      <button
        onClick={() => onScegli(null)}
        className={`w-[76px] h-[52px] rounded-2xl border flex items-center justify-center transition-all active:scale-90 text-[12px] font-black uppercase tracking-wider ${
          activeCategory === null
            ? 'bg-gold border-gold text-black shadow-lg shadow-gold/20'
            : 'bg-charcoal border-surface-light text-gray-500 hover:text-white hover:border-gray-500'
        }`}
      >
        Tutti
      </button>
      {categorieMenu(products).map(def => {
        const isActive = activeCategory === def.label;
        return (
          <button
            key={def.label}
            type="button"
            onClick={() => onScegli(isActive ? null : def.label)}
            className={`w-[76px] min-h-[56px] py-1 rounded-2xl border flex flex-col items-center justify-center gap-0.5 transition-all active:scale-90 ${
              isActive
                ? 'bg-gold border-gold text-black shadow-lg shadow-gold/20'
                : 'bg-charcoal border-surface-light text-gray-300 hover:text-white hover:border-gray-500'
            }`}
          >
            <span className="text-base leading-none">{ICONE[def.label] || '📋'}</span>
            <span className="text-[12px] font-bold leading-tight text-center px-0.5">{def.label}</span>
          </button>
        );
      })}
      <div className="mt-auto pt-2 border-t border-surface-light w-full flex flex-col items-center gap-1">
        <button
          onClick={onPanino}
          className="w-[76px] h-11 rounded-2xl border border-gold/30 bg-gold/10 text-gold text-[12px] font-bold transition-all hover:bg-gold/20 active:scale-90 flex items-center justify-center gap-1"
        >
          <Sandwich size={14} /> Panino
        </button>
        <button
          onClick={onExtra}
          className="w-[76px] h-11 rounded-2xl border border-emerald-400/30 bg-emerald-500/10 text-emerald-400 text-[12px] font-bold transition-all hover:bg-emerald-500/20 active:scale-90 flex items-center justify-center gap-1"
        >
          <UtensilsCrossed size={14} /> Extra
        </button>
      </div>
    </aside>
  );
}
