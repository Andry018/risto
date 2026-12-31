import { ExternalLink } from 'lucide-react';
import { riquadro } from '../gestione/stile';
import { btnOro } from '../sala/ui';

/** Portale ordini di Planet (Capaccio). Si entra con le credenziali date da loro: qui non vanno mai salvate. */
const PORTALE_PLANET = 'https://ordini.planeths.it';

export default function PortalePlanet() {
  return (
    <section className={`${riquadro} mb-3 p-3.5 flex flex-wrap items-center justify-between gap-3`}>
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-[17px] font-bold text-white">Planet</p>
        <p className="text-[15px] text-gray-300">L'ordine si fa sul loro sito, con utente e password di Planet.</p>
      </div>
      <a href={PORTALE_PLANET} target="_blank" rel="noopener noreferrer" className={`${btnOro} h-12 px-4 text-[15px] flex items-center justify-center gap-2 grow sm:grow-0`}>
        <ExternalLink size={18} /> Apri il portale
      </a>
    </section>
  );
}
