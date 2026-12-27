import type { Product } from '../../types/entities';
import { categorieMenu } from '../../lib/comandaCassa';
import { coloreCategoria } from '../cameriere/stile';

/** I colori delle categorie sono scritti al plurale, come nel menu del telefono */
const PLURALE: Record<string, string> = { Antipasto: 'Antipasti', Primo: 'Primi', Secondo: 'Secondi', Dolce: 'Dolci' };

const VOCE = 'w-full min-h-[52px] px-1 py-1.5 rounded-2xl text-[14px] font-semibold leading-tight text-center break-words active:scale-95 transition';

/** Lato sinistro della Cassa: categorie del menu, panino e fuori menu. */
export default function ColonnaCategorie({ products, activeCategory, onScegli, onPanino, onExtra }: {
  products: Product[]; activeCategory: string | null; onScegli: (categoria: string | null) => void; onPanino: () => void; onExtra: () => void;
}) {
  return (
    <aside className="w-[104px] shrink-0 bg-surface p-2 flex flex-col gap-1.5 overflow-y-auto hide-scrollbar">
      <button onClick={() => onScegli(null)} aria-pressed={activeCategory === null} className={`${VOCE} ${activeCategory === null ? 'bg-white text-black' : 'bg-surface-light text-white'}`}>Tutti</button>
      {categorieMenu(products).map(({ label }) => {
        const attiva = activeCategory === label;
        const stile = coloreCategoria(PLURALE[label] ?? label);
        return <button key={label} type="button" onClick={() => onScegli(attiva ? null : label)} aria-pressed={attiva} className={`${VOCE} ${attiva ? stile.on : stile.off}`}>{label}</button>;
      })}
      <div className="mt-auto pt-2 flex flex-col gap-1.5">
        <button onClick={onPanino} className={`${VOCE} bg-surface-light text-gold`}>Panino</button>
        <button onClick={onExtra} className={`${VOCE} bg-surface-light text-gold`}>Fuori menu</button>
      </div>
    </aside>
  );
}
