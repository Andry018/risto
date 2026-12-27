import { useState } from 'react';
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react';
import Foglio from '../cameriere/Foglio';
import { btnElimina, btnTesta, campo } from '../gestione/stile';
import { btnOro } from '../sala/ui';

export interface AzioniCategorie {
  aggiungi: (nome: string) => void;
  elimina: (nome: string) => void;
  sposta: (nome: string, passo: -1 | 1) => void;
}

/** Ordine delle categorie in questa schermata. Si eliminano solo quelle aggiunte a mano e ancora senza piatti. */
export default function GestioneCategorie({ categorie, conPiatti, azioni, onChiudi }: {
  categorie: string[]; conPiatti: Set<string>; azioni: AzioniCategorie; onChiudi: () => void;
}) {
  const [nuova, setNuova] = useState('');
  const nome = nuova.trim();
  const aggiungi = () => {
    if (!nome) return;
    azioni.aggiungi(nome);
    setNuova('');
  };
  return (
    <Foglio titolo="Categorie" sotto="Ordine valido su questo dispositivo" onChiudi={onChiudi} centrato>
      <div className="flex gap-2">
        <input type="text" value={nuova} onChange={e => setNuova(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') aggiungi(); }} placeholder="Nuova categoria" aria-label="Nuova categoria" className={campo} />
        <button onClick={aggiungi} disabled={!nome} className={`${btnOro} px-5`}>Aggiungi</button>
      </div>
      <ul className="divide-y divide-surface-light">
        {categorie.map((cat, i) => (
          <li key={cat} className="py-2 flex items-center gap-2">
            <span className="flex-1 min-w-0 text-[17px] font-semibold break-words">{cat}</span>
            {!conPiatti.has(cat) && <button onClick={() => azioni.elimina(cat)} aria-label={`Elimina ${cat}`} className={btnElimina}><Trash2 size={19} /></button>}
            <button onClick={() => azioni.sposta(cat, -1)} disabled={i === 0} aria-label={`Sposta su ${cat}`} className={btnTesta}><ArrowUp size={20} /></button>
            <button onClick={() => azioni.sposta(cat, 1)} disabled={i === categorie.length - 1} aria-label={`Sposta giù ${cat}`} className={btnTesta}><ArrowDown size={20} /></button>
          </li>
        ))}
      </ul>
    </Foglio>
  );
}
