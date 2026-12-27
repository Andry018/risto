import { useState } from 'react';
import type { CustomizedItem, Portata } from '../types/entities';
import { newUniqueId } from '../lib/id';
import Foglio from './cameriere/Foglio';
import { Campo } from './gestione/Pezzi';
import { campo } from './gestione/stile';
import NumericKeypad from './NumericKeypad';
import { btnOro, euro } from './sala/ui';

interface Props {
  isOpen: boolean;
  currentPortata: Portata;
  onClose: () => void;
  onSave: (item: CustomizedItem) => void;
}

export default function CustomItemModal({ isOpen, currentPortata, onClose, onSave }: Props) {
  const [nome, setNome] = useState('');
  const [prezzo, setPrezzo] = useState('');

  if (!isOpen) return null;

  const handleSave = () => {
    const name = nome.trim();
    const price = parseFloat(prezzo.replace(',', '.'));
    if (!name || isNaN(price) || price < 0) return;
    onSave({
      id: `custom_${Date.now()}`,
      nome: name.toUpperCase(),
      prezzo: price,
      categoria: 'Personalizzato',
      disponibile: true,
      ingredienti: [],
      quantity: 1,
      addedIngredients: [],
      removedIngredients: [],
      notes: '',
      uniqueId: newUniqueId(),
      portata: currentPortata,
    });
    setNome('');
    setPrezzo('');
    onClose();
  };

  const importo = parseFloat(prezzo);
  return (
    <Foglio
      titolo="Fuori menu" sotto={`${currentPortata}ª uscita`} onChiudi={onClose} centrato fermo
      piede={<button onClick={handleSave} disabled={!nome.trim() || !(importo >= 0)} className={`${btnOro} flex-1 h-16 text-xl`}>Aggiungi{importo > 0 && `, ${euro(importo)}`}</button>}
    >
      <Campo nome="Nome"><input type="text" autoFocus placeholder="Tagliere del giorno" value={nome} onChange={e => setNome(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') handleSave(); }} className={campo} /></Campo>
      <Campo nome="Prezzo" gruppo>
        <p className="mb-2.5 rounded-2xl bg-charcoal px-4 py-3 text-right text-4xl font-bold tabular-nums">€{prezzo.replace('.', ',') || '0'}</p>
        <NumericKeypad value={prezzo} onChange={setPrezzo} />
      </Campo>
    </Foglio>
  );
}
