import { Plus, Salad } from 'lucide-react';
import type { Ingredient } from '../../types/entities';
import { Vuoto } from '../gestione/Pezzi';
import { btnOro } from '../sala/ui';
import { AvailabilitySwitch, CampoPrezzo, GRIGLIA, Riga, SearchField } from './kitchenUi';

/** Ingredienti da aggiungere ai piatti: prezzo e disponibilità. */
export default function IngredientsTab({
  ingredients, ingredientSearch, onIngredientSearchChange, canEditMenu, onNew, onEdit, onToggleAvailability, priceDrafts, onPriceChange, onPriceBlur,
}: {
  ingredients: Ingredient[];
  ingredientSearch: string;
  onIngredientSearchChange: (s: string) => void;
  canEditMenu: boolean;
  onNew: () => void;
  onEdit: (ing: Ingredient) => void;
  onToggleAvailability: (id: string, current: boolean) => void;
  priceDrafts: Record<string, string>;
  onPriceChange: (id: string, value: string) => void;
  onPriceBlur: (id: string, value: string) => void;
}) {
  const cerca = ingredientSearch.trim().toLowerCase();
  const lista = ingredients.filter(ing => ing.nome.toLowerCase().includes(cerca));
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <SearchField value={ingredientSearch} onChange={onIngredientSearchChange} placeholder="Cerca un'aggiunta" />
        {canEditMenu && <button onClick={onNew} className={`${btnOro} h-12 px-5 flex items-center justify-center gap-2 max-sm:flex-1`}><Plus size={20} /> Nuova aggiunta</button>}
      </div>
      {lista.length === 0 && <Vuoto icona={<Salad size={36} />} titolo="Nessuna aggiunta trovata" />}
      <ul className={GRIGLIA}>
        {lista.map(ing => (
          <Riga key={ing.id} esaurito={!ing.disponibile}>
            {canEditMenu
              ? <button onClick={() => onEdit(ing)} aria-label={`Modifica ${ing.nome}`} className="flex-1 min-w-0 min-h-12 text-left text-[17px] font-semibold leading-tight break-words active:opacity-60">{ing.nome}</button>
              : <p className="flex-1 min-w-0 text-[17px] font-semibold leading-tight break-words">{ing.nome}</p>}
            <CampoPrezzo nome={`Prezzo ${ing.nome}`} valore={priceDrafts[ing.id] ?? inEuro(ing.prezzo)} bloccato={!canEditMenu} onScrivi={v => onPriceChange(ing.id, v)} onEsci={v => onPriceBlur(ing.id, v)} />
            <AvailabilitySwitch on={ing.disponibile} onToggle={() => onToggleAvailability(ing.id, ing.disponibile)} label={ing.nome} />
          </Riga>
        ))}
      </ul>
    </div>
  );
}

const inEuro = (n: number | null | undefined) => (n ?? 0).toFixed(2).replace('.', ',');
