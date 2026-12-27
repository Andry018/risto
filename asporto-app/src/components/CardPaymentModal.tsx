import { useState, useEffect, useRef } from 'react';
import { CheckCircle, Loader2, Printer } from 'lucide-react';
import { payWithCard, printFiscalReceipt } from '../lib/ecrAgent';
import { recordCardPayment } from '../lib/cardPayments';
import type { PaymentResult, FiscalReceiptItem } from '../lib/ecrAgent';
import Foglio from './cameriere/Foglio';
import { btn, btnOro, euro } from './sala/ui';

type Phase = 'confirm' | 'paying' | 'partSuccess' | 'allDone' | 'error' | 'uncertain';

interface Props {
  open: boolean;
  totalAmount: number;
  /** Se impostato, divide il pagamento in N transazioni sequenziali da totalAmount/splitParts ciascuna */
  splitParts?: number;
  /** Nome tavolo / riferimento (per log e visualizzazione) */
  label?: string;
  /** Articoli del conto — passati alla cassa fiscale per lo scontrino */
  fiscalItems?: FiscalReceiptItem[];
  onClose: () => void;
  /** Chiamato quando tutti i pagamenti sono stati approvati — il chiamante chiude il conto */
  onAllPaid: (results: PaymentResult[]) => void;
}

export default function CardPaymentModal({
  open,
  totalAmount,
  splitParts,
  label,
  fiscalItems,
  onClose,
  onAllPaid,
}: Props) {
  const isSplit       = splitParts && splitParts > 1;
  const eachAmount    = isSplit ? totalAmount / splitParts! : totalAmount;
  const totalParts    = isSplit ? splitParts! : 1;

  const [phase,          setPhase]          = useState<Phase>('confirm');
  const [currentPart,    setCurrentPart]    = useState(1);
  const [results,        setResults]        = useState<PaymentResult[]>([]);
  const [lastResult,     setLastResult]     = useState<PaymentResult | null>(null);
  const [errorMsg,       setErrorMsg]       = useState('');
  const [printingFiscal, setPrintingFiscal] = useState(false);
  const [fiscalPrinted,  setFiscalPrinted]  = useState(false);
  const [fiscalError,    setFiscalError]    = useState('');
  const abortedRef = useRef(false);

  // Reset quando il modal si apre
  useEffect(() => {
    if (open) {
      setPhase('confirm');
      setCurrentPart(1);
      setResults([]);
      setLastResult(null);
      setErrorMsg('');
      setPrintingFiscal(false);
      setFiscalPrinted(false);
      setFiscalError('');
      abortedRef.current = false;
    }
  }, [open]);

  if (!open) return null;

  async function triggerFiscalPrint(authCode?: string) {
    setPrintingFiscal(true);
    setFiscalError('');
    try {
      const result = await printFiscalReceipt({
        items:    fiscalItems || [],
        total:    totalAmount,
        payment:  'carta',
        authCode,
      });
      if (result.ok) {
        setFiscalPrinted(true);
      } else {
        setFiscalError(result.error || 'Errore stampa scontrino');
      }
    } catch {
      setFiscalError('Cassa fiscale non raggiungibile');
    } finally {
      setPrintingFiscal(false);
    }
  }

  async function startPayment(partNum: number) {
    setPhase('paying');
    setLastResult(null);
    setErrorMsg('');

    try {
      const result = await payWithCard(eachAmount, {
        partNumber:  isSplit ? partNum : undefined,
        totalParts:  isSplit ? totalParts : undefined,
        description: label || undefined,
      });

      void recordCardPayment(result, { ...logCtx(partNum) });
      if (abortedRef.current) return;

      setLastResult(result);

      if (!result.ok) {
        setErrorMsg(result.error || 'Transazione rifiutata dal terminale');
        setPhase(result.uncertain ? 'uncertain' : 'error');
        return;
      }

      const newResults = [...results, result];
      setResults(newResults);

      if (partNum >= totalParts) {
        setPhase('allDone');
        // Avvia stampa scontrino fiscale automaticamente
        void triggerFiscalPrint(result.authCode);
      } else {
        setPhase('partSuccess');
      }
    } catch (err) {
      // Nessuna risposta dall'agent: il terminale potrebbe aver comunque addebitato
      const msg = err instanceof Error ? err.message : 'Errore di comunicazione con il terminale';
      void recordCardPayment(null, { ...logCtx(partNum), errore: msg });
      if (abortedRef.current) return;
      setErrorMsg(msg);
      setPhase('uncertain');
    }
  }

  function logCtx(partNum: number) {
    return {
      riferimento: label || 'POS',
      importo: eachAmount,
      quota: isSplit ? `${partNum}/${totalParts}` : undefined,
    };
  }

  function handleClose() {
    abortedRef.current = true;
    onClose();
  }

  function handleDone() {
    onAllPaid(results);
  }

  function handleNextPart() {
    const next = currentPart + 1;
    setCurrentPart(next);
    void startPayment(next);
  }

  function handleRetry() {
    void startPayment(currentPart);
  }

  const titolo = { confirm: 'Paga con carta', paying: 'Aspetto il POS', partSuccess: `Quota ${currentPart} pagata`, allDone: 'Pagamento riuscito', error: 'Pagamento non riuscito', uncertain: 'Controlla il POS' }[phase];
  const autorizzazione = lastResult?.authCode && <p className="text-center text-[15px] text-gray-400">Autorizzazione {lastResult.authCode}</p>;

  return (
    <Foglio
      titolo={titolo}
      sotto={[label, isSplit && `quota ${currentPart} di ${totalParts}`].filter(Boolean).join(', ') || undefined}
      onChiudi={phase === 'paying' ? undefined : handleClose}
      centrato fermo
      piede={
        phase === 'confirm' ? <>
          <button onClick={handleClose} className={`${btn} h-16 px-5 text-[17px]`}>Annulla</button>
          <button onClick={() => void startPayment(currentPart)} className={`${btnOro} flex-1 h-16 text-xl`}>Avvia pagamento</button>
        </>
        : phase === 'partSuccess' ? <button onClick={handleNextPart} className={`${btnOro} flex-1 h-16 text-xl`}>Persona {currentPart + 1}</button>
        : phase === 'allDone' ? <button onClick={handleDone} disabled={printingFiscal} className={`${btnOro} flex-1 h-16 text-xl`}>Chiudi conto</button>
        : phase === 'error' ? <>
          <button onClick={handleClose} className={`${btn} h-16 px-5 text-[17px]`}>Annulla</button>
          <button onClick={handleRetry} className={`${btnOro} flex-1 h-16 text-xl`}>Riprova</button>
        </>
        : phase === 'uncertain' ? <>
          <button onClick={handleClose} className={`${btn} flex-1 h-16 px-3 leading-tight`}>È passato, chiudo</button>
          <button onClick={handleRetry} className={`${btnOro} flex-1 h-16 px-3 leading-tight`}>Non è passato, riprova</button>
        </>
        : undefined
      }
    >
      <div className="rounded-[20px] bg-charcoal px-4 py-5 text-center">
        <p className="text-5xl font-bold tabular-nums">{euro(eachAmount)}</p>
        {isSplit && <p className="mt-1.5 text-[15px] text-gray-300">{totalParts} quote, in tutto {euro(totalAmount)}</p>}
      </div>

      {isSplit && results.length > 0 && (
        <div className="flex gap-1.5" role="img" aria-label={`${results.length} quote pagate su ${totalParts}`}>
          {Array.from({ length: totalParts }, (_, i) => <span key={i} className={`flex-1 h-2 rounded-full ${i < results.length ? 'bg-emerald-400' : i === results.length ? 'bg-sky-400' : 'bg-surface-light'}`} />)}
        </div>
      )}

      {phase === 'confirm' && <p className="text-center text-[17px] text-gray-300">{isSplit ? `Dai il POS alla persona ${currentPart}, poi avvia.` : "Avvia, poi il cliente appoggia la carta sul POS."}</p>}

      {phase === 'paying' && (
        <div role="status" className="py-6 flex flex-col items-center gap-4 text-center">
          <div className="w-14 h-14 rounded-full border-4 border-sky-400 border-t-transparent animate-spin" />
          <p className="text-[17px] text-gray-300">Il cliente può appoggiare, inserire o strisciare la carta.</p>
        </div>
      )}

      {phase === 'partSuccess' && lastResult && <>
        <p role="status" className="flex items-center justify-center gap-2 text-lg font-semibold text-emerald-300"><CheckCircle size={22} /> Quota {currentPart} approvata</p>
        {autorizzazione}
        <p className="text-center text-[17px] text-gray-300">Passa il POS alla persona {currentPart + 1}.</p>
      </>}

      {phase === 'allDone' && lastResult && <>
        <p role="status" className="flex items-center justify-center gap-2 text-lg font-semibold text-emerald-300"><CheckCircle size={22} /> {isSplit ? 'Tutte le quote sono pagate' : 'Pagamento approvato'}</p>
        {autorizzazione}
        {printingFiscal && <p className="flex items-center justify-center gap-2 text-[17px] text-gray-300"><Loader2 size={20} className="animate-spin" /> Stampo lo scontrino fiscale…</p>}
        {fiscalPrinted && !printingFiscal && <p className="flex items-center justify-center gap-2 text-[17px] text-gray-300"><Printer size={20} /> Scontrino fiscale stampato</p>}
        {fiscalError && !printingFiscal && (
          <div className="rounded-[20px] bg-[#43330D] p-3.5 flex items-center gap-3">
            <p className="flex-1 min-w-0 text-[#FCD34D] font-semibold">Scontrino non stampato<span className="block text-[15px] font-medium text-gray-200 break-words">{fiscalError}</span></p>
            <button onClick={() => void triggerFiscalPrint(lastResult.authCode)} className={`${btn} h-12 px-4 shrink-0`}>Riprova</button>
          </div>
        )}
      </>}

      {phase === 'error' && <p role="alert" className="rounded-[20px] bg-[#4A1717] p-4 text-[17px] font-semibold text-[#FCA5A5] break-words">{errorMsg}</p>}

      {/* Esito non verificabile: riprovare senza guardare il POS può far pagare due volte */}
      {phase === 'uncertain' && (
        <div role="alert" className="rounded-[20px] bg-[#43330D] p-4 text-[17px] text-gray-100">
          <p className="font-semibold text-[#FCD34D]">Non so se il pagamento è passato.</p>
          <p className="mt-1">Guarda sul POS o sul suo scontrino. Se è passato, chiudi e registra il conto a mano: riprovando pagherebbe due volte.</p>
          <p className="mt-2 text-[15px] text-gray-300 break-words">{errorMsg}</p>
        </div>
      )}
    </Foglio>
  );
}
