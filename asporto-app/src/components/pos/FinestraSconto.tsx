import { useState } from 'react';
import { NESSUNO_SCONTO, type Sconto } from '../../lib/sconto';
import Foglio from '../cameriere/Foglio';
import { scelta } from '../gestione/stile';
import NumericKeypad from '../NumericKeypad';
import { btn, btnOro } from '../sala/ui';

const TIPI = [['percentuale', 'Percentuale'], ['fisso', 'In euro']] as const;

/** Sconto sul conto, in percentuale o in euro. Si monta quando si apre: parte da quello già messo. */
export default function FinestraSconto({ sconto, onSconto, onClose }: { sconto: Sconto; onSconto: (s: Sconto) => void; onClose: () => void }) {
  const [tipo, setTipo] = useState<'percentuale' | 'fisso'>(sconto.tipo || 'percentuale');
  const [valore, setValore] = useState(sconto.valore > 0 ? String(sconto.valore) : '');

  const applica = () => {
    const n = parseFloat(valore);
    if (isNaN(n) || n <= 0) return;
    onSconto({ tipo, valore: tipo === 'percentuale' ? Math.min(100, n) : n });
  };

  return (
    <Foglio
      titolo="Sconto" onChiudi={onClose} centrato fermo
      piede={<>
        {sconto.tipo && <button onClick={() => onSconto(NESSUNO_SCONTO)} className={`${btn} h-16 px-6 text-[17px]`}>Togli</button>}
        <button onClick={applica} disabled={!(parseFloat(valore) > 0)} className={`${btnOro} flex-1 h-16 text-xl`}>Applica</button>
      </>}
    >
      <div className="grid grid-cols-2 gap-2">
        {TIPI.map(([id, nome]) => <button key={id} type="button" onClick={() => setTipo(id)} aria-pressed={tipo === id} className={scelta(tipo === id)}>{nome}</button>)}
      </div>
      <p className="rounded-[20px] bg-charcoal px-4 py-3 text-right text-4xl font-bold tabular-nums">{tipo === 'fisso' && '€'}{valore.replace('.', ',') || '0'}{tipo === 'percentuale' && '%'}</p>
      <NumericKeypad value={valore} onChange={setValore} allowDecimal={tipo === 'fisso'} />
    </Foglio>
  );
}
