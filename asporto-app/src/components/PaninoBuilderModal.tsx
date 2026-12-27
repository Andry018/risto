import { useState, useMemo, useRef } from 'react';
import { Check } from 'lucide-react';
import type { Product, CustomizedItem, Portata } from '../types/entities';
import { PANINO_CATEGORIES, PANINO_BASE_PRICE, PANINO_COMPOSTO_ID, COTTURE, type PaninoItem } from '../lib/paninoConfig';
import { newUniqueId } from '../lib/id';
import Foglio from './cameriere/Foglio';
import { USCITE } from './cameriere/stile';
import { Campo } from './gestione/Pezzi';
import { campo } from './gestione/stile';
import { btnOro, euro } from './sala/ui';

interface Props {
  isOpen: boolean;
  products: Product[];
  currentPortata: Portata;
  /** 'pos' = schermo largo (tablet/PC): categorie su due colonne da md in su. */
  variant?: 'default' | 'pos';
  onClose: () => void;
  onSave: (item: CustomizedItem) => void;
}

interface Selection {
  itemNome: string;
  cottura?: string;
  contornoDelGiorno?: string;
}

/** Solo con mouse/tastiera fisica: sul telefono il focus automatico apre la tastiera e copre la lista. */
const hasFinePointer = () => typeof window !== 'undefined' && window.matchMedia?.('(pointer: fine)').matches;

export default function PaninoBuilderModal({ isOpen, products, currentPortata, variant = 'default', onClose, onSave }: Props) {
  const [clienteNome, setClienteNome] = useState('');
  const [selections, setSelections] = useState<Selection[]>([]);
  const [activePortata, setActivePortata] = useState<Portata>(currentPortata);
  const nameRef = useRef<HTMLInputElement>(null);

  const contorniProducts = useMemo(() =>
    products.filter(p => p.categoria === 'Contorni' && p.disponibile),
    [products]
  );

  const selectionOf = (itemNome: string) => selections.find(s => s.itemNome === itemNome);

  const toggleItem = (item: PaninoItem) => {
    setSelections(prev => {
      if (prev.some(s => s.itemNome === item.nome)) return prev.filter(s => s.itemNome !== item.nome);
      const sel: Selection = { itemNome: item.nome };
      if (item.hasCottura) sel.cottura = 'Medio';
      if (item.isContorniDelGiorno && contorniProducts.length > 0) sel.contornoDelGiorno = contorniProducts[0].nome;
      return [...prev, sel];
    });
  };

  const updateSelection = (itemNome: string, patch: Partial<Selection>) => {
    setSelections(prev => prev.map(s => s.itemNome === itemNome ? { ...s, ...patch } : s));
  };

  const total = useMemo(() => {
    let t = PANINO_BASE_PRICE;
    for (const sel of selections) {
      for (const cat of PANINO_CATEGORIES) {
        const item = cat.items.find(i => i.nome === sel.itemNome);
        if (item) t += item.prezzo;
      }
    }
    return t;
  }, [selections]);

  const reset = () => {
    setClienteNome('');
    setSelections([]);
    setActivePortata(currentPortata);
  };

  const close = () => { reset(); onClose(); };

  const handleSave = () => {
    if (!clienteNome.trim()) {
      // Il nome sta in alto: ci si riporta lì invece di lasciare un pulsante spento senza spiegazioni
      nameRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      nameRef.current?.focus();
      return;
    }
    if (selections.length === 0) return;

    const parts = selections.map(sel => {
      let desc = sel.itemNome;
      if (sel.cottura) desc += ` (${sel.cottura})`;
      if (sel.contornoDelGiorno) desc += ` → ${sel.contornoDelGiorno}`;
      return desc;
    });

    onSave({
      id: PANINO_COMPOSTO_ID,
      nome: `Panino: ${clienteNome.trim()}`,
      prezzo: total,
      categoria: 'Panini',
      sottocategoria: undefined,
      disponibile: true,
      ingredienti: [],
      quantity: 1,
      addedIngredients: [],
      removedIngredients: [],
      notes: parts.join(', '),
      uniqueId: newUniqueId(),
      portata: activePortata,
    });
    close();
  };

  if (!isOpen) return null;

  const nomeMancante = !clienteNome.trim();
  const VOCE = 'min-h-12 px-3.5 py-2 rounded-2xl text-base font-semibold active:scale-[0.97] transition';

  return (
    <Foglio
      titolo="Componi panino" sotto={`Pane ${euro(PANINO_BASE_PRICE)} più gli ingredienti`} onChiudi={close} fermo centrato={variant === 'pos'} largo={variant === 'pos' && 'molto'}
      piede={
        <button onClick={handleSave} disabled={!nomeMancante && selections.length === 0} className={`${btnOro} flex-1 h-16 text-[19px]`}>
          {nomeMancante ? 'Scrivi il nome' : selections.length === 0 ? 'Scegli gli ingredienti' : `Aggiungi, ${euro(total)}`}
        </button>
      }
    >
      <div className="grid md:grid-cols-2 gap-4">
        <Campo nome="Per chi è"><input ref={nameRef} type="text" value={clienteNome} onChange={e => setClienteNome(e.target.value)} placeholder="Nome cliente" enterKeyHint="done" autoComplete="off" className={campo} autoFocus={hasFinePointer()} /></Campo>
        <Campo nome="Uscita" gruppo>
          <div className="grid grid-cols-5 gap-2">
            {USCITE.map(u => <button key={u.value} onClick={() => setActivePortata(u.value)} aria-pressed={activePortata === u.value} aria-label={`${u.value}ª uscita`} className={`h-[52px] rounded-2xl text-lg font-bold active:scale-95 ${activePortata === u.value ? u.on : u.off}`}>{u.value}ª</button>)}
          </div>
        </Campo>
      </div>
      <div className={variant === 'pos' ? 'grid md:grid-cols-2 gap-4 items-start' : 'flex flex-col gap-4'}>
        {PANINO_CATEGORIES.map(cat => (
          <section key={cat.label}>
            <h3 className="mb-2 text-[17px] font-bold">{cat.label}</h3>
            <div className="flex flex-col gap-1.5">
              {cat.items.map(item => {
                const sel = selectionOf(item.nome);
                return (
                  <div key={item.nome} className={`rounded-2xl ${sel ? 'bg-[#33280F]' : 'bg-surface-light'}`}>
                    <button onClick={() => toggleItem(item)} aria-pressed={!!sel} className="w-full min-h-14 px-3.5 py-2 flex items-center gap-3 text-left active:opacity-70">
                      <span className={`w-7 h-7 shrink-0 rounded-lg border-2 flex items-center justify-center ${sel ? 'bg-gold border-gold text-black' : 'border-gray-500 text-transparent'}`}><Check size={18} strokeWidth={3} /></span>
                      <span className="flex-1 min-w-0 text-base font-semibold leading-tight">{item.nome}</span>
                      <span className="shrink-0 text-[15px] font-semibold text-gray-300 tabular-nums">+{euro(item.prezzo)}</span>
                    </button>
                    {item.hasCottura && sel && (
                      <div className="px-3 pb-3 grid grid-cols-3 gap-2">
                        {COTTURE.map(c => <button key={c} onClick={() => updateSelection(item.nome, { cottura: c })} aria-pressed={sel.cottura === c} className={`${VOCE} ${sel.cottura === c ? 'bg-white text-black' : 'bg-charcoal text-gray-200'}`}>{c}</button>)}
                      </div>
                    )}
                    {item.isContorniDelGiorno && sel && contorniProducts.length > 0 && (
                      <div className="px-3 pb-3 grid sm:grid-cols-2 gap-2">
                        {contorniProducts.map(p => <button key={p.id} onClick={() => updateSelection(item.nome, { contornoDelGiorno: p.nome })} aria-pressed={sel.contornoDelGiorno === p.nome} className={`${VOCE} text-left ${sel.contornoDelGiorno === p.nome ? 'bg-white text-black' : 'bg-charcoal text-gray-200'}`}>{p.nome}</button>)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>
    </Foglio>
  );
}
