import type { Portata } from '../../types/entities';

/** Un colore per uscita, uguale nel menu e nel conto. `on` = scelta, `off` = non scelta / intestazione. */
export const USCITE: { value: Portata; on: string; off: string }[] = [
  { value: '1', on: 'bg-[#FDA4AF] text-black', off: 'bg-[#4C1A26] text-[#FDA4AF]' },
  { value: '2', on: 'bg-[#7DD3FC] text-black', off: 'bg-[#123449] text-[#7DD3FC]' },
  { value: '3', on: 'bg-[#FCD34D] text-black', off: 'bg-[#43330D] text-[#FCD34D]' },
  { value: '4', on: 'bg-[#6EE7B7] text-black', off: 'bg-[#123B2E] text-[#6EE7B7]' },
  { value: '5', on: 'bg-[#F0ABFC] text-black', off: 'bg-[#3F1A47] text-[#F0ABFC]' },
];

const CATEGORIE: Record<string, { on: string; off: string }> = {
  Pizze: { on: 'bg-[#FCA5A5] text-black', off: 'bg-[#4A1717] text-[#FCA5A5]' },
  Antipasti: { on: 'bg-[#86EFAC] text-black', off: 'bg-[#16351F] text-[#86EFAC]' },
  Primi: { on: 'bg-[#FDBA74] text-black', off: 'bg-[#42260F] text-[#FDBA74]' },
  Secondi: { on: 'bg-[#FDA4AF] text-black', off: 'bg-[#451A24] text-[#FDA4AF]' },
  Contorni: { on: 'bg-[#BEF264] text-black', off: 'bg-[#2B3A10] text-[#BEF264]' },
  Fritti: { on: 'bg-[#FCD34D] text-black', off: 'bg-[#43330D] text-[#FCD34D]' },
  Bevande: { on: 'bg-[#7DD3FC] text-black', off: 'bg-[#123449] text-[#7DD3FC]' },
  Dolci: { on: 'bg-[#F0ABFC] text-black', off: 'bg-[#3F1A47] text-[#F0ABFC]' },
};
const NEUTRA = { on: 'bg-white text-black', off: 'bg-surface-light text-gray-200' };
export const coloreCategoria = (nome: string) => CATEGORIE[nome] ?? NEUTRA;

export const btnIcona = 'w-12 h-12 shrink-0 rounded-2xl bg-surface-light border border-white/10 text-white flex items-center justify-center active:scale-90 transition';
