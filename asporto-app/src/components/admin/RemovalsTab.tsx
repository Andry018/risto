import { Salad } from 'lucide-react';
import type { Ingredient } from '../../types/entities';
import { Vuoto } from '../gestione/Pezzi';
import { CampoPrezzo, GRIGLIA, Riga, SearchField } from './kitchenUi';

/** Quanto si toglie dal prezzo quando il cliente rinuncia a un ingrediente. */
export default function RemovalsTab({ ingredients, ingredientSearch, onIngredientSearchChange, priceDrafts, onPriceChange, onPriceBlur, canEditMenu }: {
  ingredients: Ingredient[];
  ingredientSearch: string;
  onIngredientSearchChange: (s: string) => void;
  priceDrafts: Record<string, string>;
  onPriceChange: (id: string, value: string) => void;
  onPriceBlur: (id: string, value: string) => void;
  canEditMenu: boolean;
}) {
  const cerca = ingredientSearch.trim().toLowerCase();
  const lista = ingredients.filter(ing => ing.nome.toLowerCase().includes(cerca));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-base text-gray-300">Quanto scende il prezzo se il cliente toglie l'ingrediente.</p>
      <div className="flex"><SearchField value={ingredientSearch} onChange={onIngredientSearchChange} placeholder="Cerca un ingrediente" /></div>
      {lista.length === 0 && <Vuoto icona={<Salad size={36} />} titolo="Nessun ingrediente trovato" />}
      <ul className={GRIGLIA}>
        {lista.map(ing => (
          <Riga key={ing.id}>
            <p className="flex-1 min-w-0 text-[17px] font-semibold leading-tight break-words">{ing.nome}</p>
            <CampoPrezzo nome={`Sconto rimozione ${ing.nome}`} segno="−€" valore={priceDrafts[ing.id] ?? (ing.prezzo_rimozione ?? 0).toFixed(2).replace('.', ',')} bloccato={!canEditMenu} onScrivi={v => onPriceChange(ing.id, v)} onEsci={v => onPriceBlur(ing.id, v)} />
          </Riga>
        ))}
      </ul>
    </div>
  );
}
