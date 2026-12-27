import type { ReactNode } from 'react';
import { Cake, Coffee, Pizza, Salad, Utensils, Wine, X } from 'lucide-react';
import { gruppiDellaCategoria, type GruppoMenu } from '../../lib/menuPubblico';
import { ALLERGEN_META, type Product } from '../../types/entities';
import Dialog from '../Dialog';
import { euro } from '../sala/ui';

const ICONE: Record<string, ReactNode> = {
  'Contorni': <Salad size={24} />,
  'Pizze Rosse': <Pizza size={24} />, 'Pizze Bianche': <Pizza size={24} />, 'Pizze Speciali': <Pizza size={24} />,
  'Dolci': <Cake size={24} />, 'Caffè e Liquori': <Coffee size={24} />, 'Bevande': <Wine size={24} />,
};

const nascondi = (e: { currentTarget: HTMLImageElement }) => { e.currentTarget.style.display = 'none'; };

export function PulsanteCategoria({ nome, onVai }: { nome: string; onVai: () => void }) {
  return (
    <button onClick={onVai} className="min-h-16 px-4 py-3 rounded-[20px] bg-white border border-[#e5dfd6] flex items-center gap-3 text-left active:scale-[0.97] transition">
      <span aria-hidden className="shrink-0 text-[#643232]">{ICONE[nome] ?? <Utensils size={24} />}</span>
      <span className="min-w-0 text-[17px] font-bold leading-tight">{nome}</span>
    </button>
  );
}

function Allergeni({ lista }: { lista?: string[] | null }) {
  if (!lista?.length) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-1.5">
      {lista.map(a => {
        const meta = ALLERGEN_META.find(m => m.label === a);
        return (
          <span key={a} className="px-2.5 py-1 rounded-lg text-[15px] font-medium" style={{ color: meta?.color ?? '#92400e', backgroundColor: meta?.bg ?? '#fef3c7' }}>
            {meta?.icon && <span aria-hidden>{meta.icon} </span>}{a}
          </span>
        );
      })}
    </span>
  );
}

function Piatto({ piatto: p, onApri }: { piatto: Product; onApri: () => void }) {
  return (
    <button onClick={onApri} className="w-full min-h-14 px-4 py-3 flex items-start gap-3 text-left active:bg-[#f8f7f4] transition-colors">
      {p.immagine && <img src={p.immagine} alt="" loading="lazy" onError={nascondi} className="w-14 h-14 shrink-0 rounded-2xl object-cover" />}
      <span className="flex-1 min-w-0">
        <span className="block text-[17px] font-bold leading-snug">{p.nome}</span>
        {!!p.ingredienti?.length && <span className="block mt-0.5 text-[15px] leading-snug text-[#57504a]">{p.ingredienti.join(', ')}</span>}
        <Allergeni lista={p.allergeni} />
      </span>
      <span className="shrink-0 text-[17px] font-bold text-[#643232] tabular-nums">{euro(p.prezzo)}</span>
    </button>
  );
}

export function Categoria({ nome, piatti, onApri }: GruppoMenu & { onApri: (p: Product) => void }) {
  return (
    <section id={`cat-${nome}`}>
      <h2 className="mb-3 text-2xl font-bold text-[#643232]">{nome}</h2>
      <div className="flex flex-col gap-4">
        {gruppiDellaCategoria(piatti).map(g => (
          <div key={g.nome}>
            {g.nome && <h3 className="mb-2 text-[17px] font-semibold text-[#57504a]">{g.nome}</h3>}
            <div className="rounded-[20px] bg-white border border-[#e5dfd6] divide-y divide-[#efeae3] overflow-hidden">
              {g.piatti.map(p => <Piatto key={p.id} piatto={p} onApri={() => onApri(p)} />)}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function DettaglioPiatto({ piatto: p, onChiudi }: { piatto: Product; onChiudi: () => void }) {
  return (
    <Dialog
      open
      onClose={onChiudi}
      label={p.nome}
      overlayClassName="z-50 items-end sm:items-center justify-center p-0 sm:p-6 bg-black/60"
      panelClassName="w-full max-w-lg max-h-[88dvh] overflow-y-auto bg-white text-[#1a1a1a] rounded-t-[26px] sm:rounded-[26px]"
    >
      {p.immagine && <img src={p.immagine} alt="" onError={nascondi} className="w-full h-56 object-cover" />}
      <div className="px-5 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h2 className="text-2xl font-bold leading-tight">{p.nome}</h2>
            <p className="mt-1 text-xl font-bold text-[#643232]">{euro(p.prezzo)}</p>
          </div>
          <button onClick={onChiudi} aria-label="Chiudi" className="w-12 h-12 shrink-0 rounded-2xl bg-[#f1ede6] flex items-center justify-center active:scale-90 transition"><X size={22} /></button>
        </div>
        {!!p.ingredienti?.length && (
          <div className="mt-5">
            <h3 className="text-[17px] font-bold">Ingredienti</h3>
            <p className="mt-1 text-[17px] leading-relaxed text-[#57504a]">{p.ingredienti.join(', ')}</p>
          </div>
        )}
        {!!p.allergeni?.length && (
          <div className="mt-5">
            <h3 className="text-[17px] font-bold">Allergeni</h3>
            <Allergeni lista={p.allergeni} />
          </div>
        )}
      </div>
    </Dialog>
  );
}
