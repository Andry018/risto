import { useState } from 'react';
import { ImagePlus, Trash2 } from 'lucide-react';
import { ALLERGEN_META, type Product } from '../types/entities';
import { supabase } from '../lib/supabase';
import { useToast } from './Toast';
import Foglio from './cameriere/Foglio';
import { Campo } from './gestione/Pezzi';
import { btnElimina, campo, scelta } from './gestione/stile';
import { btn, btnOro } from './sala/ui';

/** Le categorie divise in gruppi: qui al posto degli ingredienti si sceglie il gruppo. */
const GRUPPI: Record<string, string[]> = {
  'Bevande': ['Acqua', 'Bibite', 'Vini della Casa', 'Birra alla Spina', 'Birra in Vetro', 'Senza Glutine', 'Analcolica', 'Vini Bottiglia'],
  'Caffè e Liquori': ['Caffè', 'Amari e Liquori'],
};

/** Nuovo piatto, o modifica di uno che c'è già (allora si può anche eliminare). */
export default function ProductFormModal({ piatto, allCategories, onSalva, onElimina, onChiudi }: {
  piatto: Partial<Product>; allCategories: string[]; onSalva: (p: Partial<Product>) => Promise<void>; onElimina: (id: string) => void; onChiudi: () => void;
}) {
  const { addToast } = useToast();
  const [bozza, setBozza] = useState(piatto);
  const [prezzo, setPrezzo] = useState(String(piatto.prezzo ?? 0).replace('.', ','));
  // Testo libero: gli ingredienti si dividono solo al salvataggio, sennò la virgola sparisce mentre si scrive
  const [ingredienti, setIngredienti] = useState(piatto.ingredienti?.join(', ') ?? '');
  const [salvando, setSalvando] = useState(false);
  const cambia = (patch: Partial<Product>) => setBozza(b => ({ ...b, ...patch }));

  const importo = parseFloat(prezzo.replace(',', '.'));
  const gruppi = GRUPPI[bozza.categoria ?? ''];
  const allergeni = bozza.allergeni ?? [];

  const salva = async () => {
    setSalvando(true);
    await onSalva({ ...bozza, nome: bozza.nome?.trim(), prezzo: importo, ingredienti: ingredienti.split(',').map(i => i.trim()).filter(Boolean) });
    setSalvando(false);
  };

  const caricaFoto = async (file: File | undefined) => {
    if (!file || !supabase) return;
    const fileName = `product_${Date.now()}.${file.name.split('.').pop()}`;
    const { error } = await supabase.storage.from('product_images').upload(fileName, file);
    if (error) { addToast({ type: 'error', title: 'Foto non caricata', message: error.message }); return; }
    cambia({ immagine: supabase.storage.from('product_images').getPublicUrl(fileName).data.publicUrl });
  };

  const { id } = piatto;
  return (
    <Foglio
      titolo={id ? 'Modifica piatto' : 'Nuovo piatto'} onChiudi={onChiudi} centrato largo fermo
      piede={<>
        {id && <button onClick={() => onElimina(id)} className="h-14 px-5 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-bold active:scale-[0.97]">Elimina</button>}
        <button onClick={() => void salva()} disabled={salvando || !bozza.nome?.trim() || !(importo >= 0)} className={`${btnOro} flex-1 h-14 text-lg`}>{salvando ? 'Salvo…' : 'Salva'}</button>
      </>}
    >
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_150px] gap-3">
        <Campo nome="Nome"><input type="text" value={bozza.nome ?? ''} onChange={e => cambia({ nome: e.target.value })} placeholder="Linguine allo scoglio" className={campo} /></Campo>
        <Campo nome="Prezzo in euro"><input type="text" inputMode="decimal" value={prezzo} onChange={e => setPrezzo(e.target.value)} className={campo} /></Campo>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Campo nome="Categoria">
          <select value={bozza.categoria ?? ''} onChange={e => cambia({ categoria: e.target.value, sottocategoria: GRUPPI[e.target.value] ? bozza.sottocategoria || '' : '' })} className={campo}>
            {allCategories.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </Campo>
        {gruppi && (
          <Campo nome="Gruppo">
            <select value={bozza.sottocategoria || ''} onChange={e => cambia({ sottocategoria: e.target.value })} className={campo}>
              <option value="">Nessuno</option>
              {gruppi.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </Campo>
        )}
      </div>
      {!gruppi && <Campo nome="Ingredienti" nota="Separati da una virgola"><textarea rows={2} value={ingredienti} onChange={e => setIngredienti(e.target.value)} placeholder="Pomodoro, mozzarella, basilico" className={campo} /></Campo>}
      <Campo nome="Allergeni" gruppo>
        <div className="flex flex-wrap gap-2">
          {ALLERGEN_META.map(({ label, icon }) => {
            const attivo = allergeni.includes(label);
            return <button key={label} type="button" onClick={() => cambia({ allergeni: attivo ? allergeni.filter(a => a !== label) : [...allergeni, label] })} aria-pressed={attivo} className={scelta(attivo)}><span aria-hidden>{icon}</span> {label}</button>;
          })}
        </div>
      </Campo>
      <Campo nome="Foto" gruppo>
        <div className="flex items-center gap-3">
          {bozza.immagine && <img src={bozza.immagine} alt="" className="w-20 h-20 shrink-0 rounded-2xl object-cover bg-charcoal" onError={e => { e.currentTarget.style.display = 'none'; }} />}
          <label className={`${btn} h-12 px-4 flex items-center gap-2 cursor-pointer`}>
            <ImagePlus size={19} /> {bozza.immagine ? 'Cambia foto' : 'Carica foto'}
            <input type="file" accept="image/*" className="hidden" onChange={e => void caricaFoto(e.target.files?.[0])} />
          </label>
          {bozza.immagine && <button type="button" onClick={() => cambia({ immagine: undefined })} aria-label="Togli la foto" className={btnElimina}><Trash2 size={19} /></button>}
        </div>
        <input type="url" value={bozza.immagine || ''} onChange={e => cambia({ immagine: e.target.value.trim() || undefined })} placeholder="Oppure incolla il link di una foto" aria-label="Link della foto" className={`${campo} mt-2`} />
      </Campo>
    </Foglio>
  );
}
