import { useState } from 'react';
import type { Ingredient } from '../../types/entities';
import Foglio from '../cameriere/Foglio';
import { Campo } from '../gestione/Pezzi';
import { campo } from '../gestione/stile';
import { btnOro } from '../sala/ui';

/** Nuova aggiunta, o modifica di una che c'è già (allora si può anche eliminare). */
export default function IngredientFormModal({ ingrediente, onSalva, onElimina, onChiudi }: {
  ingrediente: Partial<Ingredient>; onSalva: (ing: Partial<Ingredient>) => Promise<void>; onElimina: (id: string) => void; onChiudi: () => void;
}) {
  const [nome, setNome] = useState(ingrediente.nome ?? '');
  const [prezzo, setPrezzo] = useState(String(ingrediente.prezzo ?? 0).replace('.', ','));
  const [salvando, setSalvando] = useState(false);
  const importo = parseFloat(prezzo.replace(',', '.'));
  const salva = async () => {
    setSalvando(true);
    await onSalva({ ...ingrediente, nome: nome.trim(), prezzo: importo });
    setSalvando(false);
  };
  const { id } = ingrediente;
  return (
    <Foglio
      titolo={id ? 'Modifica aggiunta' : 'Nuova aggiunta'} onChiudi={onChiudi} centrato fermo
      piede={<>
        {id && <button onClick={() => onElimina(id)} className="h-14 px-5 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-bold active:scale-[0.97]">Elimina</button>}
        <button onClick={() => void salva()} disabled={salvando || !nome.trim() || !(importo >= 0)} className={`${btnOro} flex-1 h-14 text-lg`}>{salvando ? 'Salvo…' : 'Salva'}</button>
      </>}
    >
      <Campo nome="Nome"><input type="text" value={nome} onChange={e => setNome(e.target.value)} placeholder="Mozzarella di bufala" className={campo} /></Campo>
      <Campo nome="Prezzo in euro"><input type="text" inputMode="decimal" value={prezzo} onChange={e => setPrezzo(e.target.value)} className={campo} /></Campo>
    </Foglio>
  );
}
