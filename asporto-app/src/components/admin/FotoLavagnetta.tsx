import { useRef, useState } from 'react';
import { Camera, Check, ImagePlus, Loader2 } from 'lucide-react';
import type { Product } from '../../types/entities';
import { categorieDeiPiatti, leggiFoto, nonScritti, piattiDelMenu, preparaFoto, prezzoRiga, rigaValida, righeDaFoto, type RigaLavagnetta } from '../../lib/lavagnetta';
import { GRUPPI } from '../../lib/categorieMenu';
import Foglio from '../cameriere/Foglio';
import { Campo } from '../gestione/Pezzi';
import { campo, riquadro } from '../gestione/stile';
import { btn, btnOro, euro } from '../sala/ui';

function Riga({ riga, menu, categorie, onCambia }: {
  riga: RigaLavagnetta; menu: Product[]; categorie: string[]; onCambia: (patch: Partial<RigaLavagnetta>) => void;
}) {
  const piatto = menu.find(p => p.id === riga.prodottoId);
  const valida = rigaValida(riga);
  const prezzo = prezzoRiga(riga);
  const stato = !piatto ? 'Piatto nuovo. Gli allergeni vanno aggiunti dopo'
    : prezzo > 0 && prezzo !== piatto.prezzo ? `Prezzo nel menu: ${euro(piatto.prezzo)}, diventa ${euro(prezzo)}`
    : 'Nel menu, stesso prezzo';
  return (
    <li className={`${riquadro} p-3.5 flex flex-col gap-3`}>
      <div className="flex items-center gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-[17px] font-bold break-words">{riga.letto}</p>
          {!riga.sicuro && <p className="text-[15px] font-semibold text-amber-300">Controlla: si legge male, manca il prezzo o è scritto due volte</p>}
          <p className="text-[15px] text-gray-300">{stato}</p>
        </div>
        <button
          type="button" disabled={!valida} aria-pressed={riga.accettata} aria-label={`Accetta ${riga.letto}`} onClick={() => onCambia({ accettata: !riga.accettata })}
          className={`h-12 px-4 shrink-0 rounded-2xl border text-[15px] font-semibold flex items-center gap-2 disabled:opacity-40 ${riga.accettata ? 'bg-white border-white text-black' : 'bg-surface-light/60 border-surface-light text-gray-200'}`}
        >
          {riga.accettata && <Check size={18} />} {riga.accettata ? 'Accettato' : 'Accetta'}
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_130px] gap-3">
        <Campo nome="Piatto del menu">
          <select value={riga.prodottoId} onChange={e => onCambia({ prodottoId: e.target.value })} className={campo}>
            <option value="">È un piatto nuovo</option>
            {categorie.map(c => (
              <optgroup key={c} label={c}>{menu.filter(p => p.categoria === c).map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</optgroup>
            ))}
          </select>
        </Campo>
        <Campo nome="Prezzo in euro"><input type="text" inputMode="decimal" value={riga.prezzo} onChange={e => onCambia({ prezzo: e.target.value })} className={campo} /></Campo>
      </div>
      {!piatto && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Campo nome="Nome"><input type="text" value={riga.nome} onChange={e => onCambia({ nome: e.target.value })} className={campo} /></Campo>
          <Campo nome="Categoria">
            <select value={riga.categoria} onChange={e => onCambia({ categoria: e.target.value, gruppo: '' })} className={campo}>
              <option value="">Scegli</option>
              {categorie.map(c => <option key={c} value={c}>{c}</option>)}
            </select>
          </Campo>
          {GRUPPI[riga.categoria] && (
            <Campo nome="Gruppo">
              <select value={riga.gruppo} onChange={e => onCambia({ gruppo: e.target.value })} className={campo}>
                <option value="">Nessuno</option>
                {GRUPPI[riga.categoria].map(g => <option key={g} value={g}>{g}</option>)}
              </select>
            </Campo>
          )}
        </div>
      )}
    </li>
  );
}

function SceltaFoto({ nome, icona, scatta, className, onFoto }: { nome: string; icona: React.ReactNode; scatta?: boolean; className: string; onFoto: (f: File) => void }) {
  return (
    <label className={`${className} h-14 px-5 flex-1 flex items-center justify-center gap-2 cursor-pointer text-base`}>
      {icona} {nome}
      <input
        type="file" accept="image/*" capture={scatta ? 'environment' : undefined} className="hidden"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFoto(f); }}
      />
    </label>
  );
}

/** Foto della lavagnetta o del menu di carta: legge piatti e prezzi, si controllano uno a uno, e solo gli accettati vanno nel menu. */
export default function FotoLavagnetta({ products, allCategories, onSalva, onChiudi }: {
  products: Product[]; allCategories: string[];
  /** Salva le righe, poi segna esauriti i piatti `daSpegnere`. Restituisce gli id di quelle riuscite. */
  onSalva: (righe: RigaLavagnetta[], daSpegnere: string[]) => Promise<string[]>; onChiudi: () => void;
}) {
  const [foto, setFoto] = useState('');
  const [righe, setRighe] = useState<RigaLavagnetta[] | null>(null);
  const [attesa, setAttesa] = useState<'leggo' | 'salvo' | null>(null);
  const [errore, setErrore] = useState('');
  const [spegni, setSpegni] = useState(false);
  const giro = useRef(0);
  /** Già salvati in un tentativo riuscito a metà: non sono "gli altri" */
  const [salvati, setSalvati] = useState<string[]>([]);
  const menu = piattiDelMenu(products), categorie = categorieDeiPiatti(allCategories);
  const accettate = (righe ?? []).filter(r => r.accettata);
  const altri = nonScritti(products, new Set([...salvati, ...accettate.map(r => r.prodottoId || r.id)]));

  const leggi = async (file: File) => {
    const mio = ++giro.current;
    setErrore(''); setRighe(null); setFoto(''); setAttesa('leggo');
    try {
      const dati = await preparaFoto(file).catch(() => { throw new Error('Questa foto non si apre. Fanne un\'altra.'); });
      if (mio !== giro.current) return;
      setFoto(`data:image/jpeg;base64,${dati}`);
      const letti = await leggiFoto(dati, products, categorie);
      if (mio !== giro.current) return;
      if (letti.length === 0) setErrore('Non ho trovato piatti in questa foto. Riprova da più vicino e con più luce.');
      else setRighe(righeDaFoto(letti, products, categorie));
    } catch (e) {
      if (mio === giro.current) setErrore((e as Error).message);
    }
    if (mio === giro.current) setAttesa(null);
  };

  const cambia = (id: string, patch: Partial<RigaLavagnetta>) => setRighe(rs => rs && rs.map(r => {
    if (r.id !== id) return r;
    const nuova = { ...r, ...patch };
    return { ...nuova, accettata: nuova.accettata && rigaValida(nuova) };
  }));

  const salva = async () => {
    setAttesa('salvo'); setErrore('');
    const fatte = await onSalva(accettate, spegni ? altri.map(p => p.id) : []);
    setSalvati(s => [...s, ...accettate.filter(r => fatte.includes(r.id)).map(r => r.prodottoId || r.id)]);
    setAttesa(null);
    if (fatte.length === accettate.length) { onChiudi(); return; }
    setRighe(rs => rs && rs.filter(r => !fatte.includes(r.id)));
    setErrore('Questi piatti non sono stati salvati. Controlla la rete e riprova.');
  };

  return (
    <Foglio
      titolo="Foto del menu" sotto={righe ? `${righe.length} piatti letti, ${accettate.length} accettati` : undefined}
      onChiudi={attesa === 'salvo' ? undefined : onChiudi} centrato largo fermo
      piede={righe ? (
        <button onClick={() => void salva()} disabled={!!attesa || accettate.length === 0} className={`${btnOro} flex-1 h-14 text-lg`}>
          {attesa === 'salvo' ? 'Salvo…' : accettate.length === 0 ? 'Nessun piatto accettato' : `Metti nel menu ${accettate.length} ${accettate.length === 1 ? 'piatto' : 'piatti'}`}
        </button>
      ) : undefined}
    >
      {!righe && !attesa && (
        <>
          <p className="text-base text-gray-300">Inquadra la lavagnetta o il menu di carta, dritto e con buona luce. Se ha più pagine, una foto per pagina. Leggo piatti, bevande e prezzi, poi li controlli tu: finché non accetti non cambia niente.</p>
          <div className="flex flex-wrap gap-2.5">
            <SceltaFoto nome="Scatta la foto" icona={<Camera size={20} />} scatta className={btnOro} onFoto={f => void leggi(f)} />
            <SceltaFoto nome="Scegli una foto" icona={<ImagePlus size={20} />} className={btn} onFoto={f => void leggi(f)} />
          </div>
        </>
      )}
      {errore && <p role="alert" className="p-3.5 rounded-2xl bg-[#4A1717] text-base font-semibold text-[#FCA5A5]">{errore}</p>}
      {attesa === 'leggo' && <p role="status" className="py-4 flex items-center justify-center gap-3 text-base text-gray-200"><Loader2 size={22} className="animate-spin" /> Leggo la foto…</p>}
      {foto && <img src={foto} alt="Menu fotografato" className="w-full max-h-[45dvh] shrink-0 object-contain rounded-2xl bg-charcoal" />}
      {righe && (
        <>
          <p className="text-[15px] text-gray-300">I piatti accettati diventano disponibili con il prezzo della foto. Pizze, fritti, dolci e bevande che non accetti restano come sono.</p>
          <ul className="flex flex-col gap-3">{righe.map(r => <Riga key={r.id} riga={r} menu={menu} categorie={categorie} onCambia={patch => cambia(r.id, patch)} />)}</ul>
          <button
            type="button" aria-pressed={spegni} onClick={() => setSpegni(s => !s)} disabled={altri.length === 0}
            className={`min-h-14 p-3.5 shrink-0 rounded-2xl border text-left flex items-center gap-3 disabled:opacity-40 ${spegni ? 'bg-white border-white text-black' : 'bg-surface-light/60 border-surface-light text-white'}`}
          >
            <span className={`w-7 h-7 shrink-0 rounded-lg border-2 flex items-center justify-center ${spegni ? 'border-black' : 'border-gray-400'}`}>{spegni && <Check size={18} />}</span>
            <span className="text-base font-semibold">
              {altri.length === 0 ? 'Nessun altro piatto di cucina da segnare esaurito' : `Segna ${altri.length === 1 ? 'esaurito' : 'esauriti'} ${altri.length === 1 ? 'l\'altro piatto' : `gli altri ${altri.length} piatti`} di cucina`}
              <span className={`block text-[15px] font-medium ${spegni ? 'text-gray-700' : 'text-gray-300'}`}>Antipasti, primi, secondi e contorni che non hai accettato. Se il menu ha più pagine, sceglilo solo per una pagina che li contiene tutti.</span>
            </span>
          </button>
        </>
      )}
    </Foglio>
  );
}
