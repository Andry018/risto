import { useMemo, useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import type { Order, Pagamento } from '../../types/entities';
import { daPagare, divisioneIniziata, importoScelta, quotaRomana, righeConto, righePagate, romanaInCorso, type Scelta } from '../../lib/conto';
import { btn, btnOro, euro } from './ui';

export type ParteDaPagare = { importo: number } & Pick<Pagamento, 'righe' | 'restanti'>;

interface Props {
  ordine: Order;
  coperti: number;
  bloccato: boolean;
  onPaga: (metodo: Pagamento['metodo'], parte: ParteDaPagare) => void;
  onIndietro: () => void;
}

const PASSO = `${btn} w-11 h-11 flex items-center justify-center shrink-0`;
const IN_QUANTI = [2, 3, 4, 5, 6, 8];

/** Divisione del conto: ognuno i suoi piatti, oppure alla romana. Si possono mescolare. Dopo ogni
 *  pagamento il componente viene rimontato (key sul numero di pagamenti) con quello che resta. */
export default function DividiConto({ ordine, coperti, bloccato, onPaga, onIndietro }: Props) {
  const inCorso = romanaInCorso(ordine);
  const [modo, setModo] = useState<'piatto' | 'romana'>(inCorso ? 'romana' : 'piatto');
  const [scelta, setScelta] = useState<Scelta>({});
  const [divisi, setDivisi] = useState<Record<string, number>>({});
  /** Riga di cui si sta scegliendo in quanti dividerla */
  const [aperta, setAperta] = useState<string | null>(null);
  const [persone, setPersone] = useState(inCorso ?? Math.max(2, coperti));

  const righe = useMemo(() => righeConto(ordine, divisi), [ordine, divisi]);
  const daMostrare = righe.filter(r => r.restano > 0);
  const saldo = daPagare(ordine);
  const piatto = modo === 'piatto';
  const importo = piatto ? importoScelta(ordine, righe, scelta) : quotaRomana(saldo, persone);
  const parte: ParteDaPagare = piatto
    ? { importo, righe: righePagate(righe, scelta) }
    : { importo, restanti: persone - 1 };

  const cambia = (k: string, max: number, d: number) =>
    setScelta(p => ({ ...p, [k]: Math.max(0, Math.min(max, (p[k] || 0) + d)) }));
  const tab = (on: boolean) => `h-12 rounded-2xl border font-semibold text-base active:scale-[0.97] ${on ? 'bg-white border-white text-black' : 'bg-charcoal border-surface-light text-gray-300'}`;

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="shrink-0 grid grid-cols-2 gap-2">
        <button aria-pressed={piatto} onClick={() => setModo('piatto')} className={tab(piatto)}>Per piatto</button>
        <button aria-pressed={!piatto} onClick={() => setModo('romana')} className={tab(!piatto)}>Alla romana</button>
      </div>

      {piatto ? (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
          <p className="pb-1 text-sm text-gray-400">Tocca il nome per dividere un piatto tra più persone.</p>
          {daMostrare.map(r => {
            const n = scelta[r.k] || 0;
            const inQuote = r.quota !== 1;
            return (
              <div key={r.k} className="border-b border-surface-light">
                <div className="min-h-[54px] py-1 flex items-center gap-1.5">
                  <button onClick={() => setAperta(a => (a === r.k ? null : r.k))} aria-expanded={aperta === r.k} className="flex-1 min-w-0 min-h-11 text-left active:opacity-70">
                    <span className="block text-base font-medium text-white leading-tight line-clamp-2">{r.nome}</span>
                    <span className="block text-sm text-gray-400 truncate">{euro(r.prezzo * r.quota)} {inQuote ? 'a quota' : 'l\'uno'}{r.dettagli.length > 0 && `, ${r.dettagli.join(', ')}`}</span>
                  </button>
                  <button onClick={() => cambia(r.k, r.passi, -1)} disabled={n === 0} aria-label={`Togli ${r.nome}`} className={PASSO}><Minus size={18} /></button>
                  <span className={`w-[52px] text-center font-semibold tabular-nums ${n > 0 ? 'text-gold' : 'text-gray-400'}`}>{n} di {r.passi}</span>
                  <button onClick={() => cambia(r.k, r.passi, 1)} disabled={n >= r.passi} aria-label={`Aggiungi ${r.nome}`} className={PASSO}><Plus size={18} /></button>
                </div>
                {aperta === r.k && (
                  divisioneIniziata(r) ? (
                    <p className="pb-3 text-sm text-amber-300">Qualcuno ha già pagato la sua quota: ne {r.passi === 1 ? 'manca 1' : `mancano ${r.passi}`}.</p>
                  ) : (
                    <div className="pb-3">
                      <p className="pb-1.5 text-sm text-gray-300">Diviso in quanti?</p>
                      <div className="flex gap-1.5">
                        {[1, ...IN_QUANTI].map(q => (
                          <button key={q}
                            onClick={() => { setDivisi(d => ({ ...d, [r.k]: q })); setScelta(s => ({ ...s, [r.k]: 0 })); setAperta(null); }}
                            className={`${btn} flex-1 h-11 px-1 ${q === 1 ? 'text-sm' : ''}`}>{q === 1 ? 'No' : q}</button>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col items-center justify-center gap-4">
          <p className="text-[17px] text-gray-300">In quanti devono ancora pagare?</p>
          <div className="flex items-center gap-5">
            <button onClick={() => setPersone(p => Math.max(1, p - 1))} disabled={persone <= 1} aria-label="Una persona in meno" className={`${btn} w-[60px] h-[60px] flex items-center justify-center`}><Minus size={26} /></button>
            <span className="w-16 text-center text-5xl font-bold text-white tabular-nums">{persone}</span>
            <button onClick={() => setPersone(p => Math.min(40, p + 1))} aria-label="Una persona in più" className={`${btn} w-[60px] h-[60px] flex items-center justify-center`}><Plus size={26} /></button>
          </div>
        </div>
      )}

      <div className="shrink-0 flex items-end justify-between gap-3">
        <p className="text-base text-gray-300">
          {piatto ? 'Paga adesso' : 'A testa'}
          <span className="block text-gray-400">{piatto ? `Restano ${euro(Math.max(0, saldo - importo))}` : `Da pagare ${euro(saldo)}`}</span>
        </p>
        <p className="text-4xl font-bold text-white tabular-nums leading-none">{euro(importo)}</p>
      </div>
      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <button onClick={() => onPaga('contanti', parte)} disabled={importo <= 0 || bloccato} className={`${btnOro} h-[60px] text-lg`}>Contanti</button>
        <button onClick={() => onPaga('carta', parte)} disabled={importo <= 0 || bloccato} className={`${btnOro} h-[60px] text-lg`}>Carta</button>
      </div>
      <button onClick={onIndietro} className="shrink-0 h-12 rounded-2xl border border-surface-light text-gray-300 font-semibold active:scale-[0.97]">Torna al conto</button>
    </div>
  );
}
