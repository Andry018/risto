import { useState, useEffect } from 'react';
import Foglio from './cameriere/Foglio';
import NumericKeypad from './NumericKeypad';
import { btn, btnOro, euro } from './sala/ui';

const BANCONOTE = [5, 10, 20, 50, 100, 200];

interface Props {
  open: boolean;
  total: number;
  onClose: () => void;
  onConfirm: () => void;
  loading?: boolean;
}

export default function CashPaymentModal({ open, total, onClose, onConfirm, loading }: Props) {
  const [received, setReceived] = useState('');

  useEffect(() => {
    if (open) setReceived('');
  }, [open]);

  if (!open) return null;

  const receivedNum = parseFloat(received) || 0;
  const resto = receivedNum - total;
  const canConfirm = receivedNum >= total && !loading;
  // Dopo due decimali le altre cifre non contano
  const scrivi = (v: string) => { if (!/\.\d{3,}$/.test(v)) setReceived(v); };

  return (
    <Foglio
      titolo="Contanti" onChiudi={onClose} centrato largo fermo
      piede={<button onClick={onConfirm} disabled={!canConfirm} className={`${btnOro} flex-1 h-16 text-xl`}>{loading ? 'Attendi…' : 'Conferma e chiudi'}</button>}
    >
      <div className="grid md:grid-cols-2 gap-4">
        <div className="flex flex-col gap-3">
          <dl className="rounded-[20px] bg-charcoal px-4 divide-y divide-surface-light">
            <div className="py-3 flex items-baseline justify-between gap-3"><dt className="text-[17px] text-gray-300">Da pagare</dt><dd className="text-3xl font-bold tabular-nums">{euro(total)}</dd></div>
            <div className="py-3 flex items-baseline justify-between gap-3"><dt className="text-[17px] text-gray-300">Ricevuto</dt><dd className="text-3xl font-bold tabular-nums">€{received.replace('.', ',') || '0'}</dd></div>
          </dl>
          <p aria-live="polite" className={`rounded-[20px] px-4 py-4 flex items-baseline justify-between gap-3 ${receivedNum <= 0 ? 'bg-charcoal text-gray-400' : resto >= 0 ? 'bg-[#123B2E] text-[#6EE7B7]' : 'bg-[#4A1717] text-[#FCA5A5]'}`}>
            <span className="text-[17px] font-medium">{receivedNum > 0 && resto < 0 ? 'Mancano' : 'Resto'}</span>
            <span className="text-4xl font-bold tabular-nums">{receivedNum <= 0 ? '–' : euro(Math.abs(resto))}</span>
          </p>
          <button onClick={() => setReceived(total.toFixed(2))} className={`${btn} h-14 text-[17px]`}>Pagamento esatto</button>
        </div>
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            {BANCONOTE.map(b => <button key={b} onClick={() => setReceived((receivedNum + b).toFixed(2))} className="h-12 rounded-2xl bg-[#123B2E] text-[#6EE7B7] text-lg font-bold active:scale-95">€{b}</button>)}
          </div>
          <NumericKeypad value={received} onChange={scrivi} />
        </div>
      </div>
    </Foglio>
  );
}
