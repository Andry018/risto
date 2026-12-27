import { useState } from 'react';
import type { Product, Ingredient, CustomizedItem } from '../types/entities';
import { calculateItemPrice } from '../lib/priceUtils';
import { applyGlutenFreePrice, isGlutenFreeRow } from '../lib/glutenFree';
import { getVariantsForCategory } from '../lib/productVariants';
import { Minus, Search, X } from 'lucide-react';
import Foglio from './cameriere/Foglio';
import { USCITE } from './cameriere/stile';
import { Contatore } from './gestione/Pezzi';
import { campo } from './gestione/stile';
import { btnOro, euro } from './sala/ui';

interface Props {
  isOpen: boolean;
  editingItem: CustomizedItem | null;
  ingredients: Ingredient[];
  products?: Product[];
  /** 'desktop' = tablet: due colonne, le aggiunte a destra */
  variant?: 'desktop' | 'mobile';
  /** Il piatto è già sul conto: si salva invece di aggiungere */
  inCarrello?: boolean;
  /** Con `inCarrello`: pulsante per toglierlo dal conto */
  onRemove?: () => void;
  onClose: () => void;
  onSave: (item: CustomizedItem) => void;
  onDuettoSave?: (item: CustomizedItem, pairedId: string, pairedName: string) => void;
}

const TITOLO = 'mb-2 text-[17px] font-bold';
const VOCE = 'min-h-12 px-4 py-2 rounded-2xl text-base font-semibold text-left active:scale-[0.97] transition';
const SPENTA = 'bg-surface-light text-gray-100';
const ACCESA = 'bg-white text-black';
/** Ingredienti che si possono aggiungere più volte */
const RIPETIBILI = new Set(['Bocconcino']);
const primaMaiuscola = (t: string) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();

export default function ProductCustomizationModal({ isOpen, editingItem, ...resto }: Props) {
  if (!isOpen || !editingItem) return null;
  // La chiave cambia col piatto: ogni piatto parte dai suoi dati
  return <Finestra key={editingItem.uniqueId} piatto={editingItem} {...resto} />;
}

function Finestra({ piatto, ingredients, products, variant = 'desktop', inCarrello = false, onRemove, onClose, onSave, onDuettoSave }: Omit<Props, 'isOpen' | 'editingItem'> & { piatto: CustomizedItem }) {
  const [localItem, setLocalItem] = useState<CustomizedItem>(piatto);
  const [ingSearch, setIngSearch] = useState('');
  const [duettoActive, setDuettoActive] = useState(false);
  const [coppia, setCoppia] = useState<{ id: string; nome: string } | null>(null);
  const [duettoSearch, setDuettoSearch] = useState('');

  // Pizza senza glutine: prezzo = base SG + ingredienti sopra (vedi lib/glutenFree)
  const pricedItem = applyGlutenFreePrice(localItem, ingredients);

  const isPizza = localItem.categoria.startsWith('Pizze');
  const isAntipasto = localItem.categoria === 'Antipasto' || localItem.categoria === 'Antipasti';
  const hasIngredients = (localItem.ingredienti?.length ?? 0) > 0;

  const toggleVariant = (variant: string, price?: number) => {
    const isPizzaVariant = ['Bianca', 'Rossa', 'Rosè', 'Rose'].includes(variant);
    let newNotes = localItem.notes;
    let newAdded = [...localItem.addedIngredients];
    const isActive = isPizzaVariant || price
      ? newAdded.some(a => a.nome === variant)
      : newNotes.includes(variant);

    if (isActive) {
      if (isPizzaVariant) {
        newAdded = newAdded.filter(a => a.nome !== variant);
      } else if (price) {
        newAdded = newAdded.filter(a => a.nome !== variant);
      } else {
        newNotes = newNotes
          .replace(variant, '')
          .replace(/,\s*,/g, ',')
          .replace(/^,\s*/, '')
          .replace(/,\s*$/, '')
          .trim();
      }
    } else {
      if (isPizzaVariant) {
        if (!newAdded.some(a => a.nome === variant)) {
          newAdded.push({ nome: variant, prezzo: price ?? 0 });
        }
      } else if (price) {
        newAdded.push({ nome: variant, prezzo: price });
      } else {
        newNotes = newNotes ? `${newNotes}, ${variant}` : variant;
      }
    }
    setLocalItem({ ...localItem, notes: newNotes, addedIngredients: newAdded });
  };

  const handleSave = () => {
    if (duettoActive && coppia && onDuettoSave) {
      const updated = {
        ...pricedItem,
        notes: pricedItem.notes
          ? `${pricedItem.notes}, DUETTO CON: ${coppia.nome}`
          : `DUETTO CON: ${coppia.nome}`
      };
      onDuettoSave(updated, coppia.id, coppia.nome);
    } else {
      onSave(pricedItem);
    }
  };

  const setCottura = (cottura: string) => {
    const cleaned = localItem.notes
      .replace(/Al sangue|Media|Ben cotta/g, '')
      .replace(/,\s*,/g, ',').replace(/^,\s*/, '').replace(/,\s*$/, '').trim();
    const newNotes = cleaned ? `${cleaned}, ${cottura}` : cottura;
    setLocalItem({ ...localItem, notes: newNotes });
  };

  const accesa = (label: string, price: number) => ['Bianca', 'Rossa', 'Rosè', 'Rose'].includes(label) || price
    ? localItem.addedIngredients.some(a => a.nome === label)
    : localItem.notes.includes(label);

  const cambiaRimozione = (ing: string) => setLocalItem({
    ...localItem,
    removedIngredients: localItem.removedIngredients.includes(ing) ? localItem.removedIngredients.filter(r => r !== ing) : [...localItem.removedIngredients, ing],
  });

  const cambiaAggiunta = (ing: Ingredient) => {
    const gia = localItem.addedIngredients.some(a => a.nome === ing.nome);
    setLocalItem({
      ...localItem,
      addedIngredients: gia && !RIPETIBILI.has(ing.nome)
        ? localItem.addedIngredients.filter(a => a.nome !== ing.nome)
        : [...localItem.addedIngredients, { nome: ing.nome, prezzo: ing.prezzo ?? 0 }],
    });
  };
  const togliUna = (nome: string) => {
    const arr = [...localItem.addedIngredients];
    arr.splice(arr.findLastIndex(a => a.nome === nome), 1);
    setLocalItem({ ...localItem, addedIngredients: arr });
  };

  const pizze = (products ?? []).filter(p => p.categoria.startsWith('Pizze') && p.disponibile && p.id !== localItem.id && p.nome.toLowerCase().includes(duettoSearch.toLowerCase()));
  const aggiunte = ingredients.filter(i => i.disponibile && i.nome.toLowerCase().includes(ingSearch.toLowerCase()));

  const scelte = (
    <>
      <section>
        <h3 className={TITOLO}>Quantità</h3>
        <Contatore valore={localItem.quantity} nome="quantità" onCambia={quantity => setLocalItem({ ...localItem, quantity })} />
      </section>

      <section>
        <h3 className={TITOLO}>Uscita</h3>
        <div className="grid grid-cols-5 gap-2">
          {USCITE.map(u => <button key={u.value} onClick={() => setLocalItem({ ...localItem, portata: u.value })} aria-pressed={localItem.portata === u.value} aria-label={`${u.value}ª uscita`} className={`h-12 rounded-2xl text-lg font-bold active:scale-95 ${localItem.portata === u.value ? u.on : u.off}`}>{u.value}ª</button>)}
        </div>
      </section>

      {hasIngredients && (
        <section>
          <h3 className={TITOLO}>Togli ingredienti</h3>
          <div className="flex flex-wrap gap-2">
            {localItem.ingredienti?.map(ing => {
              const tolto = localItem.removedIngredients.includes(ing);
              const sconto = ingredients.find(i => i.nome.toLowerCase() === ing.toLowerCase())?.prezzo_rimozione || 0;
              return <button key={ing} onClick={() => cambiaRimozione(ing)} aria-pressed={tolto} className={`${VOCE} ${tolto ? 'bg-[#FCA5A5] text-black' : SPENTA}`}>{tolto ? `Senza ${ing.toLowerCase()}` : primaMaiuscola(ing)}{tolto && sconto > 0 && ` -${euro(sconto)}`}</button>;
            })}
          </div>
        </section>
      )}

      {Object.entries(getVariantsForCategory(localItem.categoria)).map(([sezione, varianti]) => (
        <section key={sezione}>
          <h3 className={TITOLO}>{primaMaiuscola(sezione)}</h3>
          <div className="flex flex-wrap gap-2">
            {varianti.map(v => {
              const on = accesa(v.label, v.price);
              return (
                <button key={v.id} onClick={() => (sezione === 'COTTURA' ? setCottura(v.label) : toggleVariant(v.label, v.price))} aria-pressed={on} className={`${VOCE} ${on ? ACCESA : SPENTA}`}>
                  {v.label}{isPizza && isGlutenFreeRow(v.label) ? `, base ${euro(v.price)}` : v.price > 0 ? ` +${euro(v.price)}` : ''}
                </button>
              );
            })}
          </div>
        </section>
      ))}

      {isPizza && products && (
        <section>
          <h3 className={TITOLO}>Duetto</h3>
          <button onClick={() => { setDuettoActive(!duettoActive); setCoppia(null); setDuettoSearch(''); }} aria-pressed={duettoActive} className={`${VOCE} w-full ${duettoActive ? ACCESA : SPENTA}`}>{duettoActive ? 'Duetto scelto' : 'Fai un duetto con un\'altra pizza'}</button>
          {duettoActive && (coppia ? (
            <button onClick={() => setCoppia(null)} aria-label={`Cambia pizza, ora ${coppia.nome}`} className={`${VOCE} mt-2 w-full flex items-center justify-between bg-[#4A3A16] text-amber-300`}>{coppia.nome}<X size={20} /></button>
          ) : (
            <>
              <input type="text" value={duettoSearch} onChange={e => setDuettoSearch(e.target.value)} placeholder="Cerca la pizza" aria-label="Cerca la pizza da abbinare" className={`${campo} mt-2`} />
              <div className="mt-2 max-h-52 overflow-y-auto custom-scrollbar flex flex-col gap-1.5">
                {pizze.map(p => <button key={p.id} onClick={() => setCoppia({ id: p.id, nome: p.nome })} className={`${VOCE} shrink-0 ${SPENTA}`}>{p.nome}</button>)}
                {pizze.length === 0 && <p className="py-3 text-center text-gray-400">Nessuna pizza trovata.</p>}
              </div>
            </>
          ))}
        </section>
      )}

      <section>
        <h3 className={TITOLO}>Note</h3>
        <textarea rows={2} placeholder="Ben cotta, senza sale" value={localItem.notes} onChange={e => setLocalItem({ ...localItem, notes: e.target.value })} aria-label="Note" className={`${campo} resize-none`} />
      </section>
    </>
  );

  const sezioneAggiunte = (hasIngredients || isAntipasto) && (
    <section>
      <div className="mb-2 flex items-center gap-3">
        <h3 className="flex-1 text-[17px] font-bold">Aggiunte</h3>
        <div className="relative w-52">
          <Search size={18} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input type="text" placeholder="Cerca" aria-label="Cerca un'aggiunta" value={ingSearch} onChange={e => setIngSearch(e.target.value)} className="w-full h-12 pl-10 pr-11 rounded-2xl bg-charcoal border border-surface-light text-base text-white placeholder:text-gray-400 outline-none focus:border-gold" />
          {ingSearch && <button onClick={() => setIngSearch('')} aria-label="Cancella ricerca" className="absolute right-0 top-0 w-11 h-12 flex items-center justify-center text-gray-300"><X size={18} /></button>}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {aggiunte.map(ing => {
          const n = localItem.addedIngredients.filter(a => a.nome === ing.nome).length;
          return (
            <div key={ing.id} className={`rounded-2xl flex items-stretch overflow-hidden ${n ? 'bg-[#6EE7B7] text-black' : SPENTA}`}>
              <button onClick={() => cambiaAggiunta(ing)} aria-pressed={n > 0} className="flex-1 min-w-0 min-h-14 px-3.5 py-2 text-left active:opacity-70">
                <span className="block text-base font-semibold leading-tight break-words">{primaMaiuscola(ing.nome)}{n > 1 && ` × ${n}`}</span>
                <span className={`block text-[15px] font-medium tabular-nums ${n ? 'text-black/70' : 'text-gray-300'}`}>+{euro((ing.prezzo ?? 0) * Math.max(1, n))}</span>
              </button>
              {n > 0 && RIPETIBILI.has(ing.nome) && <button onClick={() => togliUna(ing.nome)} aria-label={`Togli un ${ing.nome}`} className="w-12 bg-black/15 flex items-center justify-center active:opacity-70"><Minus size={20} /></button>}
            </div>
          );
        })}
      </div>
      {aggiunte.length === 0 && <p className="py-6 text-center text-gray-400">Nessun ingrediente trovato.</p>}
    </section>
  );

  const tablet = variant === 'desktop';
  return (
    <Foglio
      titolo={localItem.nome} sotto={`${euro(localItem.prezzo)} più le aggiunte`} onChiudi={onClose} centrato={tablet} largo={tablet && 'molto'}
      piede={<>
        {inCarrello && onRemove && <button onClick={onRemove} className="h-16 px-5 rounded-2xl bg-[#4A1717] text-[#FCA5A5] text-[17px] font-bold active:scale-[0.97]">Togli</button>}
        <button onClick={handleSave} className={`${btnOro} flex-1 h-16 text-[19px]`}>{inCarrello ? 'Salva' : 'Aggiungi'}, {euro(calculateItemPrice(pricedItem, ingredients))}</button>
      </>}
    >
      {tablet && sezioneAggiunte ? (
        <div className="grid md:grid-cols-2 gap-6">
          <div className="flex flex-col gap-5 md:sticky md:top-0 md:self-start md:max-h-[calc(92dvh-190px)] md:overflow-y-auto custom-scrollbar md:pr-1">{scelte}</div>
          {sezioneAggiunte}
        </div>
      ) : <div className="flex flex-col gap-5">{scelte}{sezioneAggiunte}</div>}
    </Foglio>
  );
}
