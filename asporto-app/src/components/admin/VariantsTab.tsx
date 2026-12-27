import { useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { getDefaultVariants, getProductVariants, saveProductVariants, type ProductVariant } from '../../lib/productVariants';
import Foglio from '../cameriere/Foglio';
import { useConfirm } from '../ConfirmModal';
import { Campo, Vuoto } from '../gestione/Pezzi';
import { campo, scelta } from '../gestione/stile';
import { btn, btnOro, euro } from '../sala/ui';
import { GRIGLIA } from './kitchenUi';

const SEZIONI = ['VARIANTI RAPIDE', 'MODIFICHE', 'COTTURA', 'GLASSA / CONDIMENTI', 'PREPARAZIONE', 'CONDIMENTI', 'EXTRA'];
const inFrase = (t: string) => t.charAt(0) + t.slice(1).toLowerCase();
const inLista = (categorie: string) => categorie.split(',').map(c => c.trim()).filter(Boolean);
const posto = (sezione: string) => { const i = SEZIONI.indexOf(sezione); return i === -1 ? 99 : i; };

function FinestraVariante({ variante, categorie, onSalva, onElimina, onChiudi }: {
  variante: ProductVariant; categorie: string[]; onSalva: (v: ProductVariant) => void; onElimina?: () => void; onChiudi: () => void;
}) {
  const [bozza, setBozza] = useState(variante);
  const [prezzo, setPrezzo] = useState(String(variante.price).replace('.', ','));
  const scelte = inLista(bozza.categories);
  const cambiaCategoria = (cat: string) =>
    setBozza({ ...bozza, categories: (scelte.includes(cat) ? scelte.filter(c => c !== cat) : [...scelte, cat]).join(',') });
  const importo = parseFloat(prezzo.replace(',', '.'));
  return (
    <Foglio
      titolo={variante.label ? 'Modifica variante' : 'Nuova variante'} onChiudi={onChiudi} centrato largo fermo
      piede={<>
        {onElimina && <button onClick={onElimina} className="h-14 px-5 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-bold active:scale-[0.97]">Elimina</button>}
        <button onClick={() => onSalva({ ...bozza, label: bozza.label.trim(), price: importo >= 0 ? importo : 0 })} disabled={!bozza.label.trim() || scelte.length === 0} className={`${btnOro} flex-1 h-14 text-lg`}>Salva</button>
      </>}
    >
      <Campo nome="Nome"><input type="text" value={bozza.label} onChange={e => setBozza({ ...bozza, label: e.target.value })} placeholder="Ben cotta" className={campo} /></Campo>
      <div className="grid grid-cols-2 gap-3">
        <Campo nome="Prezzo in più"><input type="text" inputMode="decimal" value={prezzo} onChange={e => setPrezzo(e.target.value)} className={campo} /></Campo>
        <Campo nome="Posizione"><input type="number" inputMode="numeric" value={bozza.order} onChange={e => setBozza({ ...bozza, order: parseInt(e.target.value) || 0 })} className={campo} /></Campo>
      </div>
      <Campo nome="Gruppo">
        <select value={bozza.section} onChange={e => setBozza({ ...bozza, section: e.target.value })} className={campo}>
          {[...new Set([...SEZIONI, bozza.section])].map(s => <option key={s} value={s}>{inFrase(s)}</option>)}
        </select>
      </Campo>
      <Campo nome="Per quali piatti" gruppo>
        <div className="flex flex-wrap gap-2">
          {[...new Set([...categorie, ...inLista(variante.categories)])].map(cat => (
            <button key={cat} type="button" onClick={() => cambiaCategoria(cat)} aria-pressed={scelte.includes(cat)} className={scelta(scelte.includes(cat))}>{cat}</button>
          ))}
        </div>
      </Campo>
    </Foglio>
  );
}

/** Le scelte rapide che compaiono quando si personalizza un piatto. */
export default function VariantsTab({ allCategories, canEditMenu }: { allCategories: string[]; canEditMenu: boolean }) {
  const { confirm } = useConfirm();
  const [varianti, setVarianti] = useState<ProductVariant[]>(() => getProductVariants());
  const [aperta, setAperta] = useState<ProductVariant | null>(null);
  const [categoria, setCategoria] = useState('');

  const salva = (nuove: ProductVariant[]) => {
    setVarianti(nuove);
    saveProductVariants(nuove);
  };
  const elimina = async (v: ProductVariant) => {
    if (!(await confirm({ title: `Eliminare ${v.label}?`, message: 'Non comparirà più quando si personalizza un piatto.', confirmLabel: 'Elimina', destructive: true }))) return;
    salva(varianti.filter(x => x.id !== v.id));
    setAperta(null);
  };
  const ripristina = async () => {
    if (await confirm({ title: 'Tornare alle varianti di partenza?', message: 'Quelle aggiunte o cambiate su questo dispositivo si perdono.', confirmLabel: 'Ripristina', destructive: true })) salva(getDefaultVariants());
  };

  const visibili = varianti.filter(v => !categoria || inLista(v.categories).includes(categoria));
  const sezioni = [...new Set(visibili.map(v => v.section))].sort((a, b) => posto(a) - posto(b));
  const categorie = [...new Set([...allCategories, ...varianti.flatMap(v => inLista(v.categories))])];

  return (
    <div className="flex flex-col gap-3">
      <p className="text-base text-gray-300">Le scelte rapide quando si personalizza un piatto. Valgono solo su questo dispositivo.</p>
      <div className="flex flex-wrap gap-2.5">
        <select value={categoria} onChange={e => setCategoria(e.target.value)} aria-label="Categoria" className="flex-1 min-w-[200px] h-12 px-4 rounded-2xl bg-surface border border-surface-light text-base text-white">
          <option value="">Tutte le categorie</option>
          {categorie.map(cat => <option key={cat} value={cat}>{cat}</option>)}
        </select>
        {canEditMenu && (
          <button
            onClick={() => setAperta({ id: `v_${Date.now()}`, label: '', price: 0, categories: categoria || allCategories[0] || '', section: 'EXTRA', style: 'gold', stackable: false, order: varianti.length + 1 })}
            className={`${btnOro} h-12 px-5 flex items-center justify-center gap-2 max-sm:flex-1`}
          ><Plus size={20} /> Nuova variante</button>
        )}
      </div>

      {visibili.length === 0 && <Vuoto icona={<SlidersHorizontal size={36} />} titolo="Nessuna variante per questa categoria" />}
      {sezioni.map(sezione => (
        <section key={sezione}>
          <h2 className="py-2.5 text-xl font-bold">{inFrase(sezione)}</h2>
          <ul className={GRIGLIA}>
            {visibili.filter(v => v.section === sezione).sort((a, b) => a.order - b.order).map(v => (
              <li key={v.id}>
                <button onClick={() => setAperta(v)} disabled={!canEditMenu} aria-label={`Modifica ${v.label}`} className="w-full h-full min-h-[68px] px-4 py-2.5 rounded-[20px] bg-surface flex items-center gap-3 text-left active:scale-[0.98] transition">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[17px] font-semibold leading-tight break-words">{v.label || 'Senza nome'}</span>
                    <span className="block text-[15px] text-gray-400">{inLista(v.categories).join(', ')}</span>
                  </span>
                  {v.price > 0 && <span className="shrink-0 text-base font-bold text-gold tabular-nums">+{euro(v.price)}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {canEditMenu && <button onClick={() => void ripristina()} className={`${btn} mt-3 h-12 px-5 self-center`}>Torna alle varianti di partenza</button>}

      {aperta && (
        <FinestraVariante
          key={aperta.id}
          variante={aperta}
          categorie={allCategories}
          onSalva={v => { salva(varianti.some(x => x.id === v.id) ? varianti.map(x => x.id === v.id ? v : x) : [...varianti, v]); setAperta(null); }}
          onElimina={varianti.some(x => x.id === aperta.id) ? () => void elimina(aperta) : undefined}
          onChiudi={() => setAperta(null)}
        />
      )}
    </div>
  );
}
