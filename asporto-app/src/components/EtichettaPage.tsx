import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import { Barcode } from 'lucide-react';

interface Etichetta {
  id: string;
  lotto: string;
  prodotto_id: string;
  data_preparazione: string;
  data_scadenza: string;
  created_at: string;
}

interface Prodotto {
  id: string;
  nome_prodotto: string;
  ingredienti: string;
  allergeni: string;
  conservazione: string;
}

interface Fornitore {
  id: string;
  nome: string;
  partita_iva: string;
  telefono: string;
}

export default function EtichettaPage() {
  const { lotto } = useParams<{ lotto: string }>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [etichetta, setEtichetta] = useState<Etichetta | null>(null);
  const [prodotto, setProdotto] = useState<Prodotto | null>(null);
  const [fornitori, setFornitori] = useState<Fornitore[]>([]);

  useEffect(() => {
    if (!lotto) { setError('Manca il numero del lotto.'); setLoading(false); return; }
    if (!supabase) { setError('Database non configurato'); setLoading(false); return; }
    const db = supabase;

    (async () => {
      try {
        // Pagina pubblica: le tabelle HACCP sono solo per lo staff, qui passa tutto da una funzione dedicata
        const { data, error: e1 } = await db.rpc('etichetta_pubblica', { p_lotto: lotto });
        const result = data as { etichetta: Etichetta; prodotto: Prodotto | null; fornitori: Fornitore[] } | null;
        if (e1 || !result?.etichetta) { setError(`Non c'è nessuna etichetta con il lotto ${lotto}.`); setLoading(false); return; }
        setEtichetta(result.etichetta);
        if (result.prodotto) setProdotto(result.prodotto);
        setFornitori(result.fornitori || []);
      } catch {
        setError('Controlla la connessione e riprova.');
      } finally {
        setLoading(false);
      }
    })();
  }, [lotto]);

  function formatDate(d: string) {
    if (!d) return '';
    return new Date(d).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' });
  }

  if (loading || error) {
    return (
      <div className="min-h-dvh bg-charcoal text-white flex items-center justify-center p-6 text-center">
        {loading ? <p className="text-lg text-gray-300">Carico…</p> : (
          <div className="max-w-md">
            <Barcode size={44} className="mx-auto text-gray-400" />
            <h1 className="mt-4 text-2xl font-bold">Etichetta non trovata</h1>
            <p className="mt-2 text-base text-gray-300">{error}</p>
          </div>
        )}
      </div>
    );
  }

  return (
    <main className="min-h-dvh bg-charcoal text-white px-4 py-6">
      <div className="max-w-xl mx-auto flex flex-col gap-3">
        <header className="mb-1">
          <h1 className="text-[30px] font-bold leading-tight break-words">{prodotto?.nome_prodotto || 'Prodotto'}</h1>
          <p className="mt-1 text-base text-gray-300">Lotto {etichetta?.lotto}</p>
        </header>
        <div className="grid grid-cols-2 gap-3">
          <Voce nome="Preparato il"><span className="text-xl font-bold">{formatDate(etichetta?.data_preparazione ?? '')}</span></Voce>
          <Voce nome="Scade il"><span className="text-xl font-bold text-[#FCD34D]">{formatDate(etichetta?.data_scadenza ?? '')}</span></Voce>
        </div>
        {prodotto?.allergeni && <section className="p-4 rounded-[20px] bg-[#4A1717]"><h2 className="text-[15px] text-[#FCA5A5]">Allergeni</h2><p className="mt-1 text-lg font-bold">{prodotto.allergeni}</p></section>}
        {prodotto?.ingredienti && <Voce nome="Ingredienti">{prodotto.ingredienti}</Voce>}
        {prodotto?.conservazione && <Voce nome="Conservazione">{prodotto.conservazione}</Voce>}
        {fornitori.length > 0 && (
          <Voce nome={fornitori.length === 1 ? 'Fornitore' : 'Fornitori'}>
            {fornitori.map(f => (
              <span key={f.id} className="block mt-1 first:mt-0">
                <span className="block font-semibold">{f.nome}</span>
                {(f.partita_iva || f.telefono) && <span className="block text-[15px] text-gray-300">{[f.partita_iva && `Partita IVA ${f.partita_iva}`, f.telefono && `tel. ${f.telefono}`].filter(Boolean).join(', ')}</span>}
              </span>
            ))}
          </Voce>
        )}
      </div>
    </main>
  );
}

function Voce({ nome, children }: { nome: string; children: ReactNode }) {
  return <section className="p-4 rounded-[20px] bg-surface"><h2 className="text-[15px] text-gray-300">{nome}</h2><div className="mt-1 text-[17px] leading-snug break-words">{children}</div></section>;
}
