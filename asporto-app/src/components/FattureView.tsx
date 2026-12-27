import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCurrentUser, getDefaultRouteForRole } from '../lib/staffAuth';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { DocumentoEmesso } from '../types/entities';
import { FileText, Plus, Trash2 } from 'lucide-react';
import BillingModal from './BillingModal';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import { deleteDocument } from '../lib/billingUtils';
import { condividiLink } from '../lib/condividi';
import { Testata, Vuoto } from './gestione/Pezzi';
import { btnElimina } from './gestione/stile';
import { btn, btnOro, euro } from './sala/ui';

const MAX = 50;

export default function FattureView({ onNavigateHome }: { onNavigateHome?: () => void } = {}) {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { addToast } = useToast();
  useEffect(() => {
    const user = getCurrentUser();
    if (user && user.role !== 'admin') {
      navigate(getDefaultRouteForRole(user.role), { replace: true });
    }
  }, []);

  const [documents, setDocuments] = useState<DocumentoEmesso[]>([]);
  const [billingOpen, setBillingOpen] = useState(false);

  async function fetchDocuments() {
    if (IS_DEMO_MODE) { setDocuments([]); return; }
    if (!supabase) return;
    const { data, error } = await supabase.from('documenti_emessi').select('*').order('created_at', { ascending: false }).limit(MAX);
    if (data) setDocuments(data as DocumentoEmesso[]);
    else if (error && import.meta.env.DEV) console.error(error);
  }

  useEffect(() => { void fetchDocuments(); }, []);

  const elimina = async (doc: DocumentoEmesso) => {
    const ok = await confirm({ title: `Eliminare la fattura ${doc.doc_number}?`, message: 'Non si può recuperare.', confirmLabel: 'Elimina', destructive: true });
    if (!ok) return;
    await deleteDocument(doc.id);
    void fetchDocuments();
  };

  const condividi = async (doc: DocumentoEmesso) => {
    const esito = await condividiLink(`Fattura ${doc.doc_number}`, doc.file_url);
    if (esito === 'copiato') addToast({ type: 'success', title: 'Link copiato', message: 'Incollalo dove vuoi mandarlo.' });
    if (esito === 'errore') addToast({ type: 'error', title: 'Non riesco a condividere il link' });
  };

  return (
    <div className="h-dvh flex flex-col gap-3 bg-charcoal text-white overflow-hidden px-4 pt-4 md:px-8 md:pt-6">
      <Testata titolo="Fatture" sotto={documents.length > 0 && `${documents.length === MAX ? `Le ultime ${MAX}` : documents.length === 1 ? '1 fattura' : `${documents.length} fatture`}`} onIndietro={() => onNavigateHome ? onNavigateHome() : navigate('/')}>
        {!IS_DEMO_MODE && <button onClick={() => setBillingOpen(true)} aria-label="Nuova fattura" className={`${btnOro} h-12 min-w-12 px-3 sm:px-5 flex items-center justify-center gap-2`}><Plus size={21} /><span className="hidden sm:inline">Nuova</span></button>}
      </Testata>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-8">
        {documents.length === 0 && <Vuoto icona={<FileText size={36} />} titolo={IS_DEMO_MODE ? 'Non disponibile in modalità demo' : 'Nessuna fattura'} testo={IS_DEMO_MODE ? undefined : 'Tocca il più per farne una.'} />}
        <ul className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
          {documents.map(doc => (
            <li key={doc.id} className="rounded-[20px] bg-surface p-4 flex flex-col gap-3">
              <div className="flex-1 flex items-start gap-3">
                <div className="flex-1 min-w-0 text-[15px] text-gray-300 break-words">
                  <h2 className="text-lg font-bold leading-tight text-white">{doc.customer_name}</h2>
                  {doc.company_name && <p className="text-base text-white">{doc.company_name}</p>}
                  <p>{doc.doc_number}, {new Date(doc.doc_date || doc.created_at).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
                  <p>{doc.description}</p>
                  {doc.codice_univoco && <p>Codice univoco {doc.codice_univoco}</p>}
                </div>
                <p className="shrink-0 text-right"><span className="block text-xl font-bold text-gold tabular-nums leading-tight">{euro(doc.total)}</span><span className="text-[15px] text-gray-300">{doc.payment_method === 'carta' ? 'Carta' : 'Contanti'}</span></p>
              </div>
              {doc.file_url && (
                <div className="flex gap-2">
                  <a href={doc.file_url} target="_blank" rel="noopener noreferrer" className={`${btn} flex-1 h-12 flex items-center justify-center`}>Apri</a>
                  <button onClick={() => void condividi(doc)} className={`${btn} flex-1 h-12`}>Condividi</button>
                  <button onClick={() => void elimina(doc)} aria-label={`Elimina fattura ${doc.doc_number}`} className={btnElimina}><Trash2 size={19} /></button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </div>

      {billingOpen && <BillingModal onClose={() => setBillingOpen(false)} onSuccess={() => void fetchDocuments()} />}
    </div>
  );
}
