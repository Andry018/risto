import type { Dispatch, SetStateAction } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import type { CustomizedItem, Ingredient } from '../../types/entities';
import { calculateItemPrice } from '../../lib/priceUtils';
import { applyItemSplit, splitAmount, type ItemSelection } from '../../lib/splitByItems';
import Foglio from '../cameriere/Foglio';
import { Contatore } from '../gestione/Pezzi';
import { btnTesta } from '../gestione/stile';
import { btnOro, euro } from '../sala/ui';

export type TipoDivisione = 'NONE' | 'EQUAL' | 'GUESTS' | 'CUSTOM' | 'ITEMS';
export type MetodoPagamento = 'cash' | 'card';

/** Un modo di dividere: bianco quando è scelto. */
function Modo({ nome, info, attivo, onScegli }: { nome: string; info: string; attivo: boolean; onScegli: () => void }) {
  return (
    <button onClick={onScegli} aria-pressed={attivo} className={`min-h-[72px] px-4 py-2.5 rounded-[20px] text-left active:scale-[0.97] transition ${attivo ? 'bg-white text-black' : 'bg-surface-light text-white'}`}>
      <span className="block text-lg font-bold leading-tight">{nome}</span>
      <span className={`block text-[15px] font-medium ${attivo ? 'text-gray-700' : 'text-gray-300'}`}>{info}</span>
    </button>
  );
}

/** Un piatto del conto: quanti ne paga chi paga adesso. */
function RigaPiatto({ item, scelti, unita, onScelti }: { item: CustomizedItem; scelti: number; unita: number; onScelti: (n: number) => void }) {
  return (
    <li className="py-1.5 flex items-center gap-2.5">
      <button onClick={() => onScelti(scelti > 0 ? 0 : item.quantity)} className="flex-1 min-w-0 min-h-12 text-left active:opacity-60">
        <span className="block text-[17px] font-semibold leading-tight break-words">{item.nome}</span>
        <span className="block text-[15px] text-gray-400">{euro(unita)}{item.quantity > 1 && ` l'uno, ${item.quantity} sul conto`}</span>
      </button>
      {item.quantity > 1 ? <>
        <button onClick={() => onScelti(scelti - 1)} disabled={scelti === 0} aria-label={`Togli ${item.nome}`} className={btnTesta}><Minus size={19} /></button>
        <span className={`w-14 text-center text-[17px] font-bold tabular-nums ${scelti ? 'text-gold' : 'text-gray-400'}`}>{scelti} di {item.quantity}</span>
        <button onClick={() => onScelti(scelti + 1)} disabled={scelti === item.quantity} aria-label={`Aggiungi ${item.nome}`} className={btnTesta}><Plus size={19} /></button>
      </> : (
        <button onClick={() => onScelti(scelti ? 0 : 1)} aria-pressed={scelti > 0} aria-label={`Scegli ${item.nome}`} className={`w-12 h-12 shrink-0 rounded-2xl border-2 flex items-center justify-center active:scale-90 ${scelti ? 'bg-gold border-gold text-black' : 'border-gray-500 text-transparent'}`}><Check size={24} strokeWidth={3} /></button>
      )}
    </li>
  );
}

/** Come dividere il conto: in due, per coperti, per numero o per piatto. */
export default function FinestraDividi({
  cart, ingredients, discountedTotal, discountRatio, tableClienti, finishingOrder, splitType, customSplitCount, itemSelection,
  setSplitType, setCustomSplitCount, setItemSelection, onProcedi, onPagaPiatti, onClose,
}: {
  cart: CustomizedItem[]; ingredients: Ingredient[]; discountedTotal: number; discountRatio: number; tableClienti: number; finishingOrder: boolean;
  splitType: TipoDivisione; customSplitCount: number; itemSelection: ItemSelection;
  setSplitType: (t: TipoDivisione) => void; setCustomSplitCount: (n: number) => void; setItemSelection: Dispatch<SetStateAction<ItemSelection>>;
  onProcedi: (quote: number) => void; onPagaPiatti: (metodo: MetodoPagamento) => void; onClose: () => void;
}) {
  const coperti = tableClienti || 1;
  const perPiatto = splitType === 'ITEMS';
  const { paid } = applyItemSplit(cart, itemSelection);
  const quote = splitType === 'EQUAL' ? 2 : splitType === 'GUESTS' ? coperti : customSplitCount;
  return (
    <Foglio
      titolo="Dividi il conto" sotto={`Da pagare ${euro(discountedTotal)}`} onChiudi={onClose} centrato largo fermo
      piede={perPiatto ? (
        <div className="flex-1 flex flex-wrap items-center gap-x-4 gap-y-2.5">
          <p className="flex-1 min-w-[150px] text-[15px] text-gray-300">
            {paid.length === 0 ? 'Tocca i piatti di chi paga' : paid.reduce((n, i) => n + i.quantity, 0) === cart.reduce((n, i) => n + i.quantity, 0) ? 'Tutto il conto' : 'Paga adesso'}
            <span className="block text-3xl font-bold text-white tabular-nums">{euro(splitAmount(paid, ingredients, discountRatio))}</span>
          </p>
          <button onClick={() => onPagaPiatti('cash')} disabled={paid.length === 0 || finishingOrder} className={`${btnOro} h-16 px-7 text-lg max-sm:flex-1`}>Contanti</button>
          <button onClick={() => onPagaPiatti('card')} disabled={paid.length === 0 || finishingOrder} className={`${btnOro} h-16 px-7 text-lg max-sm:flex-1`}>Carta</button>
        </div>
      ) : (
        <button onClick={() => onProcedi(quote)} disabled={splitType === 'NONE' || finishingOrder} className={`${btnOro} flex-1 h-16 text-xl`}>
          {splitType === 'NONE' ? 'Scegli come dividere' : `Procedi, ${euro(discountedTotal / quote)} a testa`}
        </button>
      )}
    >
      <div className="grid grid-cols-2 gap-2.5">
        <Modo nome="In due" info={`${euro(discountedTotal / 2)} a testa`} attivo={splitType === 'EQUAL'} onScegli={() => setSplitType('EQUAL')} />
        <Modo nome="Per coperti" info={`Diviso ${coperti}, ${euro(discountedTotal / coperti)}`} attivo={splitType === 'GUESTS'} onScegli={() => setSplitType('GUESTS')} />
        <Modo nome="Per numero" info="Scegli in quanti" attivo={splitType === 'CUSTOM'} onScegli={() => setSplitType('CUSTOM')} />
        <Modo nome="Per piatto" info="Ognuno i suoi" attivo={perPiatto} onScegli={() => { setSplitType('ITEMS'); setItemSelection({}); }} />
      </div>
      {splitType === 'CUSTOM' && <Contatore valore={customSplitCount} nome="persone" onCambia={setCustomSplitCount} />}
      {perPiatto && (
        <ul className="divide-y divide-surface-light">
          {cart.map(item => (
            <RigaPiatto
              key={item.uniqueId} item={item} scelti={itemSelection[item.uniqueId] || 0}
              unita={calculateItemPrice({ ...item, quantity: 1 }, ingredients)}
              onScelti={n => setItemSelection(prev => ({ ...prev, [item.uniqueId]: Math.max(0, Math.min(item.quantity, n)) }))}
            />
          ))}
        </ul>
      )}
    </Foglio>
  );
}
