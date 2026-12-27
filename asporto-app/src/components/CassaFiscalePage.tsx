import { useNavigate } from 'react-router-dom';
import CassaFiscaleTab from './admin/CassaFiscaleTab';
import PagamentiCartaSection from './admin/PagamentiCartaSection';
import { Testata } from './gestione/Pezzi';

export default function CassaFiscalePage() {
  const navigate = useNavigate();
  return (
    <div className="h-dvh flex flex-col gap-3 bg-charcoal text-white overflow-hidden px-4 pt-4 md:px-8 md:pt-6">
      <Testata titolo="Cassa fiscale" sotto="Chiusure e pagamenti con carta" onIndietro={() => navigate(-1)} />
      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-8 flex flex-col gap-8">
        <CassaFiscaleTab />
        <PagamentiCartaSection />
      </div>
    </div>
  );
}
