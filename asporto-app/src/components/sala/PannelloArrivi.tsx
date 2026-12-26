import type { Order, Reservation, Tavolo } from '../../types/entities';
import { nomeCorto } from '../../lib/tableStatus';
import { daPagare } from '../../lib/conto';
import { btn, btnOro, euro } from './ui';

interface Props {
  arrivi: Reservation[];
  asporti: Order[];
  sospesi: Order[];
  tavoli: Tavolo[];
  /** "HH:MM" di adesso: gli orari passati si vedono in rosso */
  adesso: string;
  onArrivo: (r: Reservation) => void;
  onConto: (o: Order) => void;
  onNuovoConto: () => void;
  onAsporto: () => void;
  onVendita: () => void;
}

const RIGA = 'w-full min-h-14 flex items-center gap-3 text-left border-b border-surface-light last:border-0 active:opacity-70';
const TITOLO = 'text-[17px] font-semibold text-white';
const VUOTO = 'py-2 text-[15px] text-gray-400';

function pezzi(o: Order): string {
  const n = (o.carrello || []).filter(i => i.nome !== 'COPERTO').reduce((s, i) => s + i.quantity, 0);
  return `${n} ${n === 1 ? 'piatto' : 'piatti'}`;
}

/** Pannello di destra quando nessun tavolo è scelto: chi sta per arrivare e i conti senza tavolo. */
export default function PannelloArrivi({ arrivi, asporti, sospesi, tavoli, adesso, onArrivo, onConto, onNuovoConto, onAsporto, onVendita }: Props) {
  const nomeTavolo = (id?: string | null) => { const t = tavoli.find(x => x.id === id); return t ? nomeCorto(t.nome) : null; };
  const ora = (o: string | undefined, colore: string) => {
    const hhmm = o?.slice(0, 5) || '--:--';
    return <span className={`w-[52px] shrink-0 text-lg font-semibold tabular-nums ${hhmm < adesso ? 'text-red-300' : colore}`}>{hhmm}</span>;
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-4">
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar flex flex-col gap-5 portrait:grid portrait:grid-cols-2 portrait:content-start portrait:gap-x-8">
        <section>
          <h2 className={TITOLO}>Prossimi arrivi</h2>
          {arrivi.length === 0 && <p className={VUOTO}>Nessuna prenotazione in arrivo</p>}
          {arrivi.map(r => (
            <button key={r.id} onClick={() => onArrivo(r)} className={RIGA}>
              {ora(r.ora, 'text-sky-300')}
              <span className="flex-1 min-w-0">
                <span className="block truncate font-medium text-white">{r.nome}</span>
                <span className="block truncate text-sm text-gray-400">{r.persone} {r.persone === 1 ? 'persona' : 'persone'}{r.note ? `, ${r.note}` : ''}</span>
              </span>
              <span className={`shrink-0 text-[15px] font-semibold ${nomeTavolo(r.tavolo_id) ? 'text-gray-200' : 'text-amber-300'}`}>{nomeTavolo(r.tavolo_id) ? `Tav. ${nomeTavolo(r.tavolo_id)}` : 'da dare'}</span>
            </button>
          ))}
        </section>
        <section>
          <h2 className={TITOLO}>Asporti</h2>
          {asporti.length === 0 && <p className={VUOTO}>Nessun asporto in attesa</p>}
          {asporti.map(o => (
            <button key={o.id} onClick={() => onConto(o)} className={RIGA}>
              {ora(o.orario_ritiro, 'text-white')}
              <span className="flex-1 min-w-0">
                <span className="block truncate font-medium text-white">{o.nome_cliente}</span>
                <span className="block text-sm text-gray-400">{pezzi(o)}</span>
              </span>
              <span className="shrink-0 text-[15px] font-semibold text-gray-200 tabular-nums">{euro(daPagare(o))}</span>
            </button>
          ))}
        </section>
        <section>
          <div className="flex items-center justify-between">
            <h2 className={TITOLO}>Conti sospesi</h2>
            <button onClick={onNuovoConto} className="min-h-11 px-2 text-[15px] font-semibold text-gold active:opacity-70">Nuovo conto</button>
          </div>
          {sospesi.length === 0 && <p className={VUOTO}>Nessun conto sospeso</p>}
          {sospesi.map(o => (
            <button key={o.id} onClick={() => onConto(o)} className={RIGA}>
              <span className="flex-1 min-w-0">
                <span className="block truncate font-medium text-white">{o.nome_cliente}</span>
                <span className="block text-sm text-gray-400">{pezzi(o)}</span>
              </span>
              <span className="shrink-0 text-[15px] font-semibold text-gray-200 tabular-nums">{euro(daPagare(o))}</span>
            </button>
          ))}
        </section>
      </div>
      <div className="shrink-0 grid grid-cols-2 gap-2.5">
        <button onClick={onAsporto} className={`${btn} h-[60px] text-[17px]`}>Nuovo asporto</button>
        <button onClick={onVendita} className={`${btnOro} h-[60px] text-[17px]`}>Vendita rapida</button>
      </div>
    </div>
  );
}
