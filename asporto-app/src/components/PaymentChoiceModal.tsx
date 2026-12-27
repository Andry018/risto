import { Banknote, CreditCard } from 'lucide-react';
import Foglio from './cameriere/Foglio';
import { btnOro, euro } from './sala/ui';

interface Props {
  open: boolean;
  total: number;
  onClose: () => void;
  onCash: () => void;
  onCard: () => void;
}

export default function PaymentChoiceModal({ open, total, onClose, onCash, onCard }: Props) {
  if (!open) return null;
  return (
    <Foglio
      titolo="Come paga?" onChiudi={onClose} centrato fermo
      piede={<>
        <button onClick={onCash} className={`${btnOro} flex-1 h-20 text-xl flex items-center justify-center gap-2.5`}><Banknote size={24} /> Contanti</button>
        <button onClick={onCard} className={`${btnOro} flex-1 h-20 text-xl flex items-center justify-center gap-2.5`}><CreditCard size={24} /> Carta</button>
      </>}
    >
      <p className="rounded-[20px] bg-charcoal px-4 py-5 text-center text-5xl font-bold tabular-nums">{euro(total)}</p>
    </Foglio>
  );
}
