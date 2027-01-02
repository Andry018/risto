import { useRef, useState } from 'react';
import { Camera, ImagePlus, Loader2 } from 'lucide-react';
import type { Ingredient, Product } from '../../types/entities';
import { leggiBiglietti, type BigliettoLetto } from '../../lib/biglietti';
import { preparaFoto } from '../../lib/fotoAi';
import Foglio from '../cameriere/Foglio';
import SceltaFoto from '../gestione/SceltaFoto';
import { btn, btnOro } from '../sala/ui';

/** Foto dei bigliettini di carta: letti, passano alla schermata dell'asporto, dove si controllano e si salvano uno alla volta. */
export default function FotoBiglietto({ products, ingredients, onLetti, onChiudi }: {
  products: Product[]; ingredients: Ingredient[]; onLetti: (letti: BigliettoLetto[], foto: string) => void; onChiudi: () => void;
}) {
  const [foto, setFoto] = useState('');
  const [leggo, setLeggo] = useState(false);
  const [errore, setErrore] = useState('');
  const aperta = useRef(true);

  const leggi = async (file: File) => {
    setErrore(''); setFoto(''); setLeggo(true);
    try {
      const dati = await preparaFoto(file).catch(() => { throw new Error('Questa foto non si apre. Fanne un\'altra.'); });
      const url = `data:image/jpeg;base64,${dati}`;
      setFoto(url);
      const letti = await leggiBiglietti(dati, products, ingredients);
      if (!aperta.current) return;
      if (letti.length > 0) { onLetti(letti, url); return; }
      setErrore('Non ho trovato ordini in questa foto. Riprova da più vicino e con più luce.');
    } catch (e) {
      setErrore((e as Error).message);
    }
    setLeggo(false);
  };

  return (
    <Foglio titolo="Foto del bigliettino" onChiudi={() => { aperta.current = false; onChiudi(); }} centrato fermo>
      {!leggo && (
        <>
          <p className="text-base text-gray-300">Inquadra il bigliettino dritto e con buona luce. Puoi metterne più di uno nella stessa foto, ben separati. Leggo nome, orario e piatti, i prezzi li prendo dal menu. Poi controlli tu: finché non salvi non parte niente.</p>
          <div className="flex flex-wrap gap-2.5">
            <SceltaFoto nome="Scatta la foto" icona={<Camera size={20} />} scatta className={btnOro} onFoto={f => void leggi(f)} />
            <SceltaFoto nome="Scegli una foto" icona={<ImagePlus size={20} />} className={btn} onFoto={f => void leggi(f)} />
          </div>
        </>
      )}
      {errore && <p role="alert" className="p-3.5 rounded-2xl bg-[#4A1717] text-base font-semibold text-[#FCA5A5]">{errore}</p>}
      {leggo && <p role="status" className="py-4 flex items-center justify-center gap-3 text-base text-gray-200"><Loader2 size={22} className="animate-spin" /> Leggo il bigliettino, ci vogliono fino a 30 secondi…</p>}
      {foto && <img src={foto} alt="Bigliettino fotografato" className="w-full max-h-[45dvh] shrink-0 object-contain rounded-2xl bg-charcoal" />}
    </Foglio>
  );
}
