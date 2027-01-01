import { useState } from 'react';
import { Camera, Plus, Settings2, UtensilsCrossed } from 'lucide-react';
import type { Product } from '../../types/entities';
import { cercaPerNome } from '../../lib/cerca';
import { Schede, Vuoto } from '../gestione/Pezzi';
import { btnTesta, scelta } from '../gestione/stile';
import { btn, btnOro, euro } from '../sala/ui';
import GestioneCategorie, { type AzioniCategorie } from './GestioneCategorie';
import { AvailabilitySwitch, GRIGLIA, Riga, SearchField } from './kitchenUi';

type Filtro = 'tutti' | 'disponibili' | 'esauriti';

function RigaPiatto({ piatto, canEditMenu, onModifica, onDisponibile }: {
  piatto: Product; canEditMenu: boolean; onModifica: () => void; onDisponibile: () => void;
}) {
  const testo = (
    <>
      <span className="block text-[17px] font-semibold leading-tight text-white break-words">{piatto.nome}</span>
      {piatto.ingredienti?.length > 0 && <span className="mt-0.5 block text-[15px] leading-snug text-gray-400 line-clamp-2">{piatto.ingredienti.join(', ')}</span>}
      <span className="mt-0.5 block text-base font-bold text-gold tabular-nums">{euro(piatto.prezzo)}</span>
    </>
  );
  return (
    <Riga esaurito={!piatto.disponibile}>
      {canEditMenu
        ? <button onClick={onModifica} aria-label={`Modifica ${piatto.nome}`} className="flex-1 min-w-0 min-h-12 text-left active:opacity-60">{testo}</button>
        : <div className="flex-1 min-w-0">{testo}</div>}
      <AvailabilitySwitch on={piatto.disponibile} onToggle={onDisponibile} label={piatto.nome} />
    </Riga>
  );
}

/** I piatti del menu: cosa è finito e, per chi può, prezzi e categorie. */
export default function MenuTab({
  products, allCategories, menuCategory, onMenuCategoryChange, menuSearch, onMenuSearchChange,
  canEditMenu, onNewProduct, onFoto, onEditProduct, onToggleAvailability, onMarkAllUnavailable, categorie,
}: {
  products: Product[];
  allCategories: string[];
  menuCategory: string | null;
  onMenuCategoryChange: (cat: string | null) => void;
  menuSearch: string;
  onMenuSearchChange: (s: string) => void;
  canEditMenu: boolean;
  onNewProduct: () => void;
  onFoto: () => void;
  onEditProduct: (product: Product) => void;
  onToggleAvailability: (id: string, current: boolean) => void;
  onMarkAllUnavailable: () => void;
  categorie: AzioniCategorie;
}) {
  const [filtro, setFiltro] = useState<Filtro>('tutti');
  const [gestisci, setGestisci] = useState(false);
  const cerca = menuSearch.trim();
  const trovati = new Set(cercaPerNome(products, cerca).trovate);

  const inVista = products.filter(p => !menuCategory || p.categoria === menuCategory);
  const esauriti = inVista.filter(p => !p.disponibile).length;

  const sezioni = allCategories
    .filter(cat => !menuCategory || cat === menuCategory)
    .map(cat => ({
      cat,
      piatti: products.filter(p => p.categoria === cat && trovati.has(p) && (filtro === 'tutti' || p.disponibile === (filtro === 'disponibili'))),
    }))
    .filter(s => s.piatti.length > 0 || (!!menuCategory && !cerca && filtro === 'tutti'));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchField value={menuSearch} onChange={onMenuSearchChange} placeholder="Cerca un piatto" />
        {canEditMenu && <button onClick={onNewProduct} className={`${btnOro} h-12 px-5 flex items-center justify-center gap-2 max-sm:flex-1`}><Plus size={20} /> Nuovo piatto</button>}
        {canEditMenu && <button onClick={onFoto} className={`${btn} h-12 px-4 flex items-center justify-center gap-2 max-sm:flex-1 whitespace-nowrap`}><Camera size={20} /> Foto del menu</button>}
        <button onClick={onMarkAllUnavailable} className="h-12 px-4 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-semibold active:scale-[0.97] max-sm:flex-1">Tutto esaurito</button>
      </div>

      <Schede
        attiva={filtro}
        onScegli={setFiltro}
        voci={[
          { id: 'tutti', nome: `Tutti ${inVista.length}` },
          { id: 'disponibili', nome: `Disponibili ${inVista.length - esauriti}` },
          { id: 'esauriti', nome: `Esauriti ${esauriti}` },
        ]}
      />

      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0 flex gap-2 overflow-x-auto hide-scrollbar">
          <button onClick={() => onMenuCategoryChange(null)} aria-pressed={!menuCategory} className={scelta(!menuCategory)}>Tutte</button>
          {allCategories.map(cat => (
            <button key={cat} onClick={() => onMenuCategoryChange(menuCategory === cat ? null : cat)} aria-pressed={menuCategory === cat} className={scelta(menuCategory === cat)}>{cat}</button>
          ))}
        </div>
        {canEditMenu && <button onClick={() => setGestisci(true)} aria-label="Modifica categorie" title="Modifica categorie" className={btnTesta}><Settings2 size={20} /></button>}
      </div>

      {sezioni.length === 0 && <Vuoto icona={<UtensilsCrossed size={36} />} titolo={filtro === 'esauriti' ? 'Nessun piatto esaurito' : 'Nessun piatto trovato'} />}
      {sezioni.map(({ cat, piatti }) => {
        const finiti = piatti.filter(p => !p.disponibile).length;
        const gruppi = [...new Set(piatti.map(p => p.sottocategoria || ''))];
        return (
          <section key={cat} className="mb-3">
            <h2 className="sticky top-0 z-10 py-2.5 bg-charcoal flex items-baseline gap-3 text-xl font-bold">
              {cat}
              {finiti > 0 && <span className="text-[15px] font-semibold text-[#FCA5A5]">{finiti} {finiti === 1 ? 'esaurito' : 'esauriti'}</span>}
            </h2>
            {piatti.length === 0 && <p className="text-base text-gray-400">Nessun piatto in questa categoria.</p>}
            {gruppi.map(gruppo => (
              <div key={gruppo || 'altro'} className="mb-3 last:mb-0">
                {gruppi.length > 1 || gruppo ? <h3 className="mb-2 text-base font-semibold text-gray-300">{gruppo || 'Altro'}</h3> : null}
                <ul className={GRIGLIA}>
                  {piatti.filter(p => (p.sottocategoria || '') === gruppo).map(p => (
                    <RigaPiatto key={p.id} piatto={p} canEditMenu={canEditMenu} onModifica={() => onEditProduct(p)} onDisponibile={() => onToggleAvailability(p.id, p.disponibile)} />
                  ))}
                </ul>
              </div>
            ))}
          </section>
        );
      })}

      {gestisci && <GestioneCategorie categorie={allCategories} conPiatti={new Set(products.map(p => p.categoria))} azioni={categorie} onChiudi={() => setGestisci(false)} />}
    </div>
  );
}
