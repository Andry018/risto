import { useEffect, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import { X } from 'lucide-react';
import { btnTesta } from './gestione/stile';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onScan: (code: string) => void;
}

const SCANNER_ELEMENT_ID = 'barcode-scanner-region';

export default function BarcodeScanner({ isOpen, onClose, onScan }: Props) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    let cancelled = false;
    let handledResult = false;

    const scanner = new Html5Qrcode(SCANNER_ELEMENT_ID, {
      verbose: false,
      formatsToSupport: [
        Html5QrcodeSupportedFormats.EAN_13,
        Html5QrcodeSupportedFormats.EAN_8,
        Html5QrcodeSupportedFormats.UPC_A,
        Html5QrcodeSupportedFormats.UPC_E,
        Html5QrcodeSupportedFormats.CODE_128,
        Html5QrcodeSupportedFormats.CODE_39,
        Html5QrcodeSupportedFormats.QR_CODE,
      ],
    });
    scannerRef.current = scanner;

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 260, height: 160 } },
        (decodedText) => {
          if (cancelled || handledResult) return;
          handledResult = true;
          onScan(decodedText);
        },
        () => { /* nessun codice nel frame corrente: normale, si ignora */ }
      )
      .catch(() => {
        if (!cancelled) setError('Impossibile accedere alla fotocamera. Controlla i permessi del browser.');
      });

    return () => {
      cancelled = true;
      scanner.stop().then(() => scanner.clear()).catch(() => {});
    };
  }, [isOpen, onScan]);

  if (!isOpen) return null;

  return (
    <div role="dialog" aria-label="Leggi il codice a barre" className="fixed inset-0 z-[150] flex flex-col items-center justify-center bg-black/95 p-4">
      <div className="w-full max-w-md text-white">
        <div className="mb-4 flex items-center gap-3">
          <h2 className="flex-1 text-2xl font-bold">Inquadra il codice a barre</h2>
          <button onClick={onClose} aria-label="Chiudi" className={btnTesta}><X size={22} /></button>
        </div>
        <div id={SCANNER_ELEMENT_ID} className="w-full rounded-[20px] overflow-hidden bg-charcoal" />
        {error && <p role="alert" className="mt-4 text-base font-semibold text-center text-[#FCA5A5]">{error}</p>}
      </div>
    </div>
  );
}
