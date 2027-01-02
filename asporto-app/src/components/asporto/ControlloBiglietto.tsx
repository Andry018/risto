import { useState } from 'react';
import { Check, Trash2 } from 'lucide-react';
import type { Product } from '../../types/entities';
import type { Controllo } from '../../lib/biglietti';
import { categorieDeiPiatti, piattiDelMenu } from '../../lib/lavagnetta';
import Foglio from '../cameriere/Foglio';
import { Campo } from '../gestione/Pezzi';
import { btnElimina, campo } from '../gestione/stile';
import { btn, euro } from '../sala/ui';
import type { Biglietto } from './useBiglietti';

const AVVISO = 'rounded-2xl bg-[#4A3A16] p-3.5 flex flex-col gap-2.5';
const GIALLO = 'text-[15px] font-semibold text-amber-300 break-words';

function SceltaPiatto({ nome, valore, menu, onScegli }: { nome: string; valore: string; menu: Product[]; onScegli: (p: Product) => void }) {
  const piatti = piattiDelMenu(menu);
  return (
    <select aria-label={nome} value={valore} onChange={e => { const p = piatti.find(x => x.id === e.target.value); if (p) onScegli(p); }} className={campo}>
      {!valore && <option value="">Scegli il piatto</option>}
      {categorieDeiPiatti([...new Set(piatti.map(p => p.categoria))]).map(c => (
        <optgroup key={c} label={c}>{piatti.filter(p => p.categoria === c).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</optgroup>
      ))}
    </select>
  );
}

/** Sotto un piatto dell'ordine: cosa c'era scritto e, se c'è un dubbio, la conferma. */
export function ControlloPiatto({ controllo, prodottoId, menu, onGiusto, onCambia }: {
  controllo: Controllo; prodottoId: string; menu: Product[]; onGiusto: () => void; onCambia: (p: Product) => void;
}) {
  const scritto = `Sul bigliettino: ${controllo.riga.letto}`;
  if (controllo.dubbi.length === 0) return <p className="mt-1 text-[15px] text-gray-400 break-words">{scritto}</p>;
  return (
    <div className={`${AVVISO} mt-2`}>
      <p className="text-[15px] text-white break-words">{scritto}</p>
      {controllo.dubbi.map(d => <p key={d} className={GIALLO}>{d}</p>)}
      <SceltaPiatto nome={`Cambia piatto per ${controllo.riga.letto}`} valore={prodottoId} menu={menu} onScegli={onCambia} />
      <button type="button" onClick={onGiusto} aria-label={`È giusto: ${controllo.riga.letto}`} className={`${btn} h-12 flex items-center justify-center gap-2 text-base`}><Check size={19} /> È giusto</button>
    </div>
  );
}

/** In cima all'ordine: la foto, quello che non torna e le righe senza un piatto del menu. */
export function TestaBiglietto({ biglietto, totale, menu, allergie, onAllergie, onTestataGiusta, onScegli, onTogli, onSalta }: {
  biglietto: Biglietto; totale: number; menu: Product[]; allergie: string; onAllergie: (t: string) => void;
  onTestataGiusta: () => void; onScegli: (id: string, p: Product) => void; onTogli: (id: string) => void; onSalta: () => void;
}) {
  const [grande, setGrande] = useState(false);
  const { foto, numero, quanti, letto, sciolte, testataDubbia } = biglietto;
  const diverso = letto.totale !== null && Math.abs(letto.totale - totale) >= 0.01;
  return (
    <div className="py-4 flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <button onClick={() => setGrande(true)} aria-label="Ingrandisci la foto" className="w-24 h-24 shrink-0 rounded-2xl overflow-hidden bg-charcoal active:scale-95"><img src={foto} alt="" className="w-full h-full object-cover" /></button>
        <div className="flex-1 min-w-0">
          <p className="text-[17px] font-bold">{quanti > 1 ? `Bigliettino ${numero} di ${quanti}` : 'Dal bigliettino'}</p>
          <p className="text-[15px] text-gray-300">Confronta con la foto, anche le righe cancellate.</p>
          {quanti > 1 && <button onClick={onSalta} className="min-h-12 pr-4 text-[15px] font-semibold text-gold text-left active:opacity-70">Salta questo</button>}
        </div>
      </div>
      {testataDubbia && (
        <div className={AVVISO}>
          <p className={GIALLO}>Nome o orario si leggono male: controllali qui sopra</p>
          <button type="button" onClick={onTestataGiusta} className={`${btn} h-12 flex items-center justify-center gap-2 text-base`}><Check size={19} /> Nome e orario giusti</button>
        </div>
      )}
      {letto.allergie && <Campo nome="Allergie, in grande sulla comanda"><textarea rows={2} value={allergie} onChange={e => onAllergie(e.target.value)} className={`${campo} resize-none`} /></Campo>}
      {sciolte.map(({ id, riga }) => (
        <div key={id} className={AVVISO}>
          <p className="text-[17px] font-semibold break-words">{riga.letto}</p>
          <p className={GIALLO}>Non ho trovato questo piatto nel menu</p>
          <div className="flex gap-2">
            <SceltaPiatto nome={`Piatto per ${riga.letto}`} valore="" menu={menu} onScegli={p => onScegli(id, p)} />
            <button type="button" onClick={() => onTogli(id)} aria-label={`Togli ${riga.letto}`} className={btnElimina}><Trash2 size={19} /></button>
          </div>
        </div>
      ))}
      {diverso && sciolte.length === 0 && <p className={GIALLO}>Sul bigliettino c'è scritto {euro(letto.totale!)}, con i prezzi del menu fa {euro(totale)}</p>}
      {grande && <Foglio titolo="Foto del bigliettino" onChiudi={() => setGrande(false)} centrato largo="molto" sopra><img src={foto} alt="Bigliettino fotografato" className="w-full rounded-2xl" /></Foglio>}
    </div>
  );
}
