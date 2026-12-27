import { useState } from 'react';
import { X } from 'lucide-react';
import NumericKeypad from '../NumericKeypad';
import { NESSUNO_SCONTO, type Sconto } from '../../lib/sconto';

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
    <div className="fixed inset-0 z-[120] flex items-center justify-center p-6 bg-black/90 backdrop-blur-md animate-in fade-in duration-200">
      <div className="bg-surface border border-surface-light w-full max-w-sm rounded-[40px] shadow-2xl overflow-hidden p-8">
        <div className="flex justify-between items-center mb-6">
          <h2 className="text-2xl font-black italic uppercase text-white tracking-tighter">Applica <span className="text-gold">Sconto</span></h2>
          <button onClick={onClose} className="p-2 bg-charcoal rounded-xl text-gray-500 hover:text-white border border-surface-light">
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 mb-4">
          <button
            type="button"
            onClick={() => setTipo('percentuale')}
            className={`py-3 rounded-2xl border font-black text-sm uppercase tracking-widest transition-all ${
              tipo === 'percentuale' ? 'bg-gold border-gold text-black' : 'bg-charcoal border-surface-light text-gray-500'
            }`}
          >
            Percentuale %
          </button>
          <button
            type="button"
            onClick={() => setTipo('fisso')}
            className={`py-3 rounded-2xl border font-black text-sm uppercase tracking-widest transition-all ${
              tipo === 'fisso' ? 'bg-gold border-gold text-black' : 'bg-charcoal border-surface-light text-gray-500'
            }`}
          >
            Importo €
          </button>
        </div>

        <div className="w-full bg-charcoal border border-surface-light rounded-2xl p-4 mb-4 text-right text-4xl font-black italic text-gold tabular-nums">
          {valore || '0'}{tipo === 'percentuale' ? '%' : '€'}
        </div>

        <NumericKeypad
          value={valore}
          onChange={setValore}
          allowDecimal={tipo === 'fisso'}
          className="mb-4"
        />

        <div className="flex gap-3">
          {sconto.tipo && (
            <button
              onClick={() => onSconto(NESSUNO_SCONTO)}
              className="flex-1 bg-charcoal border border-red-500/20 text-red-400 font-black py-4 rounded-2xl text-xs uppercase tracking-widest hover:bg-red-500/10 active:scale-95 transition-all"
            >
              Rimuovi
            </button>
          )}
          <button
            onClick={applica}
            disabled={!valore || parseFloat(valore) <= 0}
            className="flex-[2] bg-gold hover:bg-gold-hover text-black font-black py-4 rounded-2xl text-sm shadow-xl shadow-gold/20 active:scale-95 transition-all disabled:opacity-30 uppercase tracking-widest"
          >
            Applica
          </button>
        </div>
      </div>
    </div>
  );
}
