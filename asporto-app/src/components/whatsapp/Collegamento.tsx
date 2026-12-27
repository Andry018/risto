import { Loader2, RefreshCw } from 'lucide-react';
import { Testata } from '../gestione/Pezzi';
import { riquadro } from '../gestione/stile';
import { btnOro } from '../sala/ui';
import type { StatoWa } from './stato';

export function SenzaAccesso({ onIndietro }: { onIndietro: () => void }) {
  return (
    <div className="h-dvh flex flex-col gap-4 bg-charcoal text-white px-4 pt-4 md:px-8 md:pt-6">
      <Testata titolo="WhatsApp" onIndietro={onIndietro} />
      <p className={`${riquadro} p-5 max-w-xl text-base text-gray-200`}>
        WhatsApp si usa entrando col PIN di un amministratore o di un cameriere. Esci e rientra col tuo PIN.
      </p>
    </div>
  );
}

/** Tutto quello che si vede finché il telefono del locale non è collegato. */
export function Collegamento({ stato, errore, qr, collego, onCollega, onRiprova }: {
  stato: StatoWa; errore: string; qr: string | null; collego: boolean; onCollega: () => void; onRiprova: () => void;
}) {
  if (stato === 'loading') {
    return <div className="flex-1 flex items-center justify-center text-gray-300"><Loader2 size={32} className="animate-spin" /></div>;
  }
  if (stato === 'error') {
    return (
      <div className="flex-1 overflow-y-auto flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-2xl font-bold">WhatsApp non risponde</p>
        <p className="max-w-md text-base text-[#FCA5A5] break-words">{errore}</p>
        <button onClick={onRiprova} className={`${btnOro} h-14 px-8 text-lg`}>Riprova</button>
        <p className="max-w-md text-[15px] text-gray-400">Se continua, sul server controlla <code className="text-gray-200">systemctl status risto-wa</code> e <code className="text-gray-200">docker ps</code> (risto-evolution).</p>
      </div>
    );
  }
  return (
    <div className="flex-1 min-h-0 overflow-y-auto p-4 md:p-8">
      <div className={`${riquadro} mx-auto max-w-3xl p-5 md:p-8 flex flex-col md:flex-row gap-6 md:gap-8 items-center`}>
        <div className="flex-1 flex flex-col gap-4">
          <h2 className="text-2xl font-bold">Collega il WhatsApp del locale</h2>
          <ol className="flex flex-col gap-2 list-decimal pl-5 text-base text-gray-200">
            <li>Apri WhatsApp sul telefono del locale</li>
            <li>Vai in <b className="text-white">Impostazioni</b>, poi <b className="text-white">Dispositivi collegati</b></li>
            <li>Tocca <b className="text-white">Collega un dispositivo</b> e inquadra il codice</li>
          </ol>
          <button onClick={onCollega} disabled={collego} className={`${btnOro} h-14 px-6 text-lg flex items-center justify-center gap-2.5`}>
            {collego ? <Loader2 size={20} className="animate-spin" /> : <RefreshCw size={20} />}
            {qr ? 'Nuovo codice' : 'Mostra il codice'}
          </button>
        </div>
        <div className="w-64 h-64 shrink-0 rounded-[20px] bg-white flex items-center justify-center">
          {qr
            ? <img src={qr} alt="Codice QR per collegare WhatsApp" className="w-full h-full object-contain p-2" />
            : <p className="px-6 text-center text-base text-gray-700">{stato === 'connecting' ? 'Il codice sta arrivando' : 'Qui compare il codice'}</p>}
        </div>
      </div>
    </div>
  );
}
