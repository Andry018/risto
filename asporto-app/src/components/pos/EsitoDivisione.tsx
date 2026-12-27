import { Banknote, CreditCard } from 'lucide-react';
import Foglio from '../cameriere/Foglio';
import { btnOro, euro } from '../sala/ui';

/** Quanto viene a testa: si paga con carta (una quota alla volta sul terminale) o in contanti. */
export default function EsitoDivisione({ parts, eachAmount, discountedTotal, finishingOrder, onCarta, onContanti, onIndietro }: {
  parts: number; eachAmount: number; discountedTotal: number; finishingOrder: boolean; onCarta: () => void; onContanti: () => void; onIndietro: () => void;
}) {
  return (
    <Foglio
      titolo="A testa" sotto={`${euro(discountedTotal)} diviso ${parts}`} onChiudi={onIndietro} centrato fermo
      piede={<>
        <button onClick={onContanti} disabled={finishingOrder} className={`${btnOro} flex-1 h-20 text-xl flex items-center justify-center gap-2.5`}><Banknote size={24} /> Contanti</button>
        <button onClick={onCarta} disabled={finishingOrder} className={`${btnOro} flex-1 h-20 text-xl flex items-center justify-center gap-2.5`}><CreditCard size={24} /> Carta</button>
      </>}
    >
      <p className="rounded-[20px] bg-charcoal px-4 py-5 text-center text-5xl font-bold tabular-nums">{euro(eachAmount)}</p>
      <p className="text-center text-[17px] text-gray-300">Si incassa una quota alla volta.</p>
    </Foglio>
  );
}
