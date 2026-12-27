import { useEffect, useState } from 'react';
import { CheckCircle } from 'lucide-react';
import { IS_DEMO_MODE } from '../lib/supabase';
import { useToast } from './Toast';
import {
  generateInvoicePdf,
  uploadPdfToStorage,
  saveDocumentMetadata,
  fetchCompletedOrders,
  generateDocNumber,
  fetchUniqueCustomers,
} from '../lib/billingUtils';
import { toLocalISODate } from '../lib/dateUtils';
import { condividiLink } from '../lib/condividi';
import Foglio from './cameriere/Foglio';
import { Campo } from './gestione/Pezzi';
import { campo, scelta } from './gestione/stile';
import { btn, btnOro, euro } from './sala/ui';

interface Props {
  onClose: () => void;
  onSuccess?: () => void;
}

/** Interpreta un importo scritto in formato italiano ("1.234,56" o "18,50") o semplice ("18.50"). */
function parseEuroAmount(raw: string): number {
  const s = raw.trim();
  if (s.includes(',')) return parseFloat(s.replace(/\./g, '').replace(',', '.'));
  return parseFloat(s);
}

export default function BillingModal({ onClose, onSuccess }: Props) {
  const { addToast } = useToast();
  const [mode, setMode] = useState<'linked' | 'manual'>('linked');
  const [selectedOrderId, setSelectedOrderId] = useState('');
  const [manualDescription, setManualDescription] = useState('');
  const [manualTotal, setManualTotal] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [pivaCf, setPivaCf] = useState('');
  const [codiceUnivoco, setCodiceUnivoco] = useState('');
  const [customerAddress, setCustomerAddress] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [docDate, setDocDate] = useState(() => toLocalISODate());
  const [paymentMethod, setPaymentMethod] = useState<'contanti' | 'carta'>('contanti');
  const [completedOrders, setCompletedOrders] = useState<{ id: string; nome_cliente: string; totale: number; created_at: string }[]>([]);
  const [customerSuggestions, setCustomerSuggestions] = useState<{ customer_name: string; piva_cf: string; customer_address: string; company_name: string }[]>([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [docNumber, setDocNumber] = useState('');
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<{ success: boolean; fileUrl?: string; docNumber?: string } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    generateDocNumber().then(setDocNumber);

    if (!IS_DEMO_MODE) {
      fetchCompletedOrders().then(setCompletedOrders);
      fetchUniqueCustomers().then(setCustomerSuggestions);
    } else {
      setCompletedOrders([
        { id: 'o_demo_1', nome_cliente: 'MARIO ROSSI', totale: 18.5, created_at: new Date().toISOString() },
        { id: 'o_demo_2', nome_cliente: 'LUCA BIANCHI', totale: 25.0, created_at: new Date().toISOString() },
      ]);
    }
  }, []);

  const selectedOrder = completedOrders.find(o => o.id === selectedOrderId);
  const description = mode === 'linked' ? 'Consumazione Pranzo/Cena' : manualDescription;
  const total = mode === 'linked' ? selectedOrder?.totale : parseEuroAmount(manualTotal);
  const canGenerate = mode === 'linked'
    ? selectedOrderId && customerName.trim()
    : manualDescription.trim() && manualTotal.trim() && !isNaN(total as number) && (total as number) >= 0 && customerName.trim();

  const handleGenerate = async () => {
    if (!canGenerate) return;
    setGenerating(true);
    setError('');
    setResult(null);

    let aborted = false;
    const timeout = setTimeout(() => {
      aborted = true;
      setError('Ci sta mettendo troppo. Riprova.');
      setGenerating(false);
    }, 25000);

    try {
      const now = new Date().toISOString();

      const pdfBlob = await generateInvoicePdf({
        docNumber,
        companyName: companyName.trim(),
        customerName: customerName.trim(),
        pivaCf: pivaCf.trim(),
        customerAddress: customerAddress.trim(),
        codiceUnivoco: codiceUnivoco.trim(),
        description,
        total: total as number,
        paymentMethod,
        docDate,
        createdAt: now,
      });

      if (aborted) return;
      if (pdfBlob.size === 0) throw new Error('PDF generato vuoto');

      let fileUrl = '';
      if (!IS_DEMO_MODE) {
        fileUrl = (await uploadPdfToStorage(pdfBlob, docNumber)) || '';
        if (aborted) return;
        const saved = await saveDocumentMetadata({
          doc_number: docNumber,
          customer_name: customerName.trim(),
          piva_cf: pivaCf.trim(),
          customer_address: customerAddress.trim(),
          company_name: companyName.trim(),
          codice_univoco: codiceUnivoco.trim(),
          description,
          total: total as number,
          payment_method: paymentMethod,
          doc_date: docDate,
          file_url: fileUrl,
          mode,
          order_id: mode === 'linked' ? selectedOrderId : undefined,
        });
        if (!saved) throw new Error('Errore salvataggio documento');
      }

      clearTimeout(timeout);
      setResult({ success: true, fileUrl, docNumber });
      if (onSuccess) onSuccess();
    } catch (e) {
      clearTimeout(timeout);
      if (!aborted) setError(e instanceof Error ? e.message : 'Errore durante la generazione');
    } finally {
      clearTimeout(timeout);
      if (!aborted) setGenerating(false);
    }
  };

  const handleShare = async () => {
    if (!result?.fileUrl) return;
    const esito = await condividiLink(`Fattura ${result.docNumber}, ${customerName.trim()}`, result.fileUrl);
    if (esito === 'copiato') addToast({ type: 'success', title: 'Link copiato', message: 'Incollalo dove vuoi mandarlo.' });
    if (esito === 'errore') addToast({ type: 'error', title: 'Non riesco a condividere il link' });
  };

  const handleCustomerSelect = (name: string, cf: string, address: string, comp: string) => {
    setCustomerName(name);
    setPivaCf(cf);
    setCustomerAddress(address);
    setCompanyName(comp);
    setShowCustomerDropdown(false);
  };

  const suggeriti = customerSuggestions.filter(c => c.customer_name.toLowerCase().includes(customerName.toLowerCase()));

  if (result) {
    return (
      <Foglio
        titolo="Fattura pronta" sotto={result.docNumber} onChiudi={onClose} centrato
        piede={<>
          <button onClick={onClose} className={`${btn} flex-1 h-14 text-[17px]`}>Chiudi</button>
          {result.fileUrl && <button onClick={() => void handleShare()} className={`${btnOro} flex-1 h-14 text-[17px]`}>Condividi</button>}
        </>}
      >
        <p className="p-4 rounded-[20px] bg-[#123B2E] text-[#6EE7B7] text-lg font-bold flex items-center gap-3"><CheckCircle size={24} className="shrink-0" /> {customerName}, {euro(total as number)}</p>
      </Foglio>
    );
  }

  return (
    <Foglio
      titolo="Nuova fattura" onChiudi={onClose} centrato largo fermo
      piede={<button onClick={() => void handleGenerate()} disabled={!canGenerate || generating} className={`${btnOro} flex-1 h-16 text-xl`}>{generating ? 'La preparo…' : 'Crea fattura'}</button>}
    >
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => setMode('linked')} aria-pressed={mode === 'linked'} className={scelta(mode === 'linked')}>Da un conto</button>
        <button type="button" onClick={() => setMode('manual')} aria-pressed={mode === 'manual'} className={scelta(mode === 'manual')}>Scritta a mano</button>
      </div>

      {mode === 'linked' ? (
        <Campo nome="Conto chiuso">
          <select
            value={selectedOrderId}
            onChange={e => {
              setSelectedOrderId(e.target.value);
              const order = completedOrders.find(o => o.id === e.target.value);
              if (order && !customerName) setCustomerName(order.nome_cliente);
            }}
            className={campo}
          >
            <option value="">Scegli il conto</option>
            {completedOrders.map(o => <option key={o.id} value={o.id}>{o.nome_cliente}, {new Date(o.created_at).toLocaleDateString('it-IT')}, {euro(o.totale)}</option>)}
          </select>
        </Campo>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_160px] gap-3">
          <Campo nome="Descrizione"><input type="text" value={manualDescription} onChange={e => setManualDescription(e.target.value)} placeholder="Servizio catering" className={campo} /></Campo>
          <Campo nome="Totale in euro"><input type="text" inputMode="decimal" value={manualTotal} onChange={e => setManualTotal(e.target.value)} placeholder="0,00" className={campo} /></Campo>
        </div>
      )}

      <div>
        <Campo nome="Cliente">
          <input
            type="text"
            value={customerName}
            onChange={e => { setCustomerName(e.target.value); setShowCustomerDropdown(true); }}
            onFocus={() => setShowCustomerDropdown(true)}
            onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 200)}
            placeholder="Mario Rossi"
            className={campo}
          />
        </Campo>
        {showCustomerDropdown && suggeriti.length > 0 && (
          <div className="mt-2 max-h-56 overflow-y-auto custom-scrollbar flex flex-col gap-1.5">
            {suggeriti.map((c, i) => (
              <button key={i} type="button" onMouseDown={() => handleCustomerSelect(c.customer_name, c.piva_cf, c.customer_address, c.company_name)} className="shrink-0 min-h-12 px-4 py-2 rounded-2xl bg-surface-light text-left text-base font-semibold">
                {c.customer_name}
                {(c.piva_cf || c.company_name) && <span className="block text-[15px] font-normal text-gray-300">{[c.company_name, c.piva_cf].filter(Boolean).join(', ')}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Campo nome="Azienda"><input type="text" value={companyName} onChange={e => setCompanyName(e.target.value)} className={campo} /></Campo>
        <Campo nome="Partita IVA o codice fiscale"><input type="text" value={pivaCf} onChange={e => setPivaCf(e.target.value)} className={campo} /></Campo>
        <Campo nome="Indirizzo"><input type="text" value={customerAddress} onChange={e => setCustomerAddress(e.target.value)} className={campo} /></Campo>
        <Campo nome="Codice univoco o PEC"><input type="text" value={codiceUnivoco} onChange={e => setCodiceUnivoco(e.target.value)} className={campo} /></Campo>
        <Campo nome="Numero"><input type="text" value={docNumber} onChange={e => setDocNumber(e.target.value)} className={campo} /></Campo>
        <Campo nome="Data"><input type="date" value={docDate} onChange={e => setDocDate(e.target.value)} className={campo} /></Campo>
      </div>
      <Campo nome="Pagata con" gruppo>
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => setPaymentMethod('contanti')} aria-pressed={paymentMethod === 'contanti'} className={scelta(paymentMethod === 'contanti')}>Contanti</button>
          <button type="button" onClick={() => setPaymentMethod('carta')} aria-pressed={paymentMethod === 'carta'} className={scelta(paymentMethod === 'carta')}>Carta</button>
        </div>
      </Campo>
      {error && <p role="alert" className="p-4 rounded-[20px] bg-[#4A1717] text-[#FCA5A5] text-base font-semibold">{error}</p>}
    </Foglio>
  );
}
