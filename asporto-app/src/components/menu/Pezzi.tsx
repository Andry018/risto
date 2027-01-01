import { MessageCircleQuestion, X } from 'lucide-react';
import { gruppiDellaCategoria, type GruppoMenu } from '../../lib/menuPubblico';
import type { Bevanda, GruppoBibite } from '../../lib/bibite';
import { ALLERGEN_META, type Product } from '../../types/entities';
import Dialog from '../Dialog';
import { euro } from '../sala/ui';
import { BicchiereDisegnato, PizzaDisegnata } from './Disegni';

const nascondi = (e: { currentTarget: HTMLImageElement }) => { e.currentTarget.style.display = 'none'; };
const ePizza = (p: Product) => p.categoria.startsWith('Pizz');
const prezzo = (p: Product) => (p.prezzo > 0 ? euro(p.prezzo) : 'Da chiedere');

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

/** Una pizza: disegnata con i suoi ingredienti, o con la foto vera se c'è. */
function Pizza({ piatto: p, onApri }: { piatto: Product; onApri: () => void }) {
  return (
    <button onClick={onApri} className="w-full py-3 flex items-center gap-4 text-left active:opacity-60 transition-opacity">
      {p.immagine
        ? <img src={p.immagine} alt="" loading="lazy" onError={nascondi} className="w-24 h-24 shrink-0 rounded-full object-cover" />
        : <PizzaDisegnata nome={p.nome} ingredienti={p.ingredienti ?? []} className="w-24 h-24 shrink-0" />}
      <span className="flex-1 min-w-0">
        <span className="flex items-baseline justify-between gap-3">
          <span className="min-w-0 text-[19px] font-bold leading-tight">{p.nome}</span>
          <span className="shrink-0 text-[19px] font-bold text-[#b32d1a] tabular-nums">{prezzo(p)}</span>
        </span>
        {!!p.ingredienti?.length && <span className="block mt-1 text-base leading-snug text-[#5c4a46]">{p.ingredienti.join(', ')}</span>}
        <Allergeni lista={p.allergeni} />
      </span>
    </button>
  );
}

export function GruppoPizze({ nome, piatti, onApri }: GruppoMenu & { onApri: (p: Product) => void }) {
  return (
    <div className="mt-8 first:mt-5">
      <h3 className="pb-2 border-b-2 border-[#663636] font-insegna text-[22px] leading-tight text-[#663636] first-letter:uppercase">{nome.replace(/^Pizze\s+/i, '')}</h3>
      <div className="mt-2 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-10">
        {piatti.map(p => <Pizza key={p.id} piatto={p} onApri={() => onApri(p)} />)}
      </div>
    </div>
  );
}

function Voce({ bevanda: b, gruppo }: { bevanda: Bevanda; gruppo: string }) {
  const unico = b.formati.length === 1 ? b.formati[0] : null;
  return (
    <li className="py-2.5 flex items-center gap-3.5">
      <BicchiereDisegnato gruppo={gruppo} nome={b.nome} className="w-14 h-14 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="flex items-baseline justify-between gap-3 text-[18px] font-bold leading-tight">
          <span className="min-w-0">{b.nome}{b.nota && <span className="block text-base font-semibold">{b.nota}</span>}</span>
          {unico && <span className="shrink-0 text-right tabular-nums">{unico.nome && <span className="mr-2.5 text-base font-medium">{unico.nome}</span>}{prezzo(unico.prodotto)}</span>}
        </p>
        {!unico && (
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {b.formati.map(f => (
              <li key={f.prodotto.id} className="px-3 py-1 rounded-full bg-white/70 text-base font-medium whitespace-nowrap">{f.nome || b.nome} <b className="ml-1 tabular-nums">{prezzo(f.prodotto)}</b></li>
            ))}
          </ul>
        )}
        {b.formati.some(f => f.prodotto.allergeni?.length) && <Allergeni lista={[...new Set(b.formati.flatMap(f => f.prodotto.allergeni ?? []))]} />}
      </div>
    </li>
  );
}

export function Bibite({ gruppi }: { gruppi: GruppoBibite[] }) {
  return (
    <div className="mt-5 md:columns-2 xl:columns-3 gap-x-10">
      {gruppi.map(g => (
        <div key={g.nome} className="mb-7 break-inside-avoid">
          <h3 className="pb-2 border-b-2 border-[#4a2323] font-insegna text-[22px] leading-tight">{g.nome}</h3>
          <ul className="mt-1.5">{g.voci.map(b => <Voce key={b.nome} bevanda={b} gruppo={g.nome} />)}</ul>
        </div>
      ))}
    </div>
  );
}

/** Elenco semplice: cucina, fritti, dolci e risultati della ricerca. */
export function Elenco({ nome, piatti, onApri }: GruppoMenu & { onApri: (p: Product) => void }) {
  return (
    <div className="mb-7 break-inside-avoid-column">
      {nome && <h3 className="pb-2 border-b-2 border-current font-insegna text-[22px] leading-tight text-[#663636]">{nome}</h3>}
      {gruppiDellaCategoria(piatti).map(g => (
        <div key={g.nome}>
          {g.nome && g.nome !== nome && <h4 className="mt-3 text-base font-semibold text-[#5c4a46]">{g.nome}</h4>}
          <ul>
            {g.piatti.map(p => (
              <li key={p.id} className="border-b border-[#663636]/15 last:border-0">
                <button onClick={() => onApri(p)} className="w-full min-h-[52px] py-3 flex items-center gap-3 text-left active:opacity-60 transition-opacity">
                  {p.immagine && <img src={p.immagine} alt="" loading="lazy" onError={nascondi} className="w-14 h-14 shrink-0 rounded-2xl object-cover" />}
                  <span className="flex-1 min-w-0">
                    <span className="block text-[18px] font-semibold leading-snug">{p.nome}</span>
                    {!!p.ingredienti?.length && <span className="block text-base leading-snug text-[#5c4a46]">{p.ingredienti.join(', ')}</span>}
                    <Allergeni lista={p.allergeni} />
                  </span>
                  <span className="shrink-0 text-[18px] font-bold text-[#b32d1a] tabular-nums">{prezzo(p)}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** La cucina cambia ogni giorno: va detto prima che il cliente scelga. */
export function AvvisoCucina() {
  return (
    <p className="mt-4 max-w-2xl p-4 rounded-[20px] bg-[#663636] text-white flex items-start gap-3.5 text-[17px] leading-snug">
      <MessageCircleQuestion size={30} className="shrink-0 text-[#f0c62d]" aria-hidden />
      <span><b className="block text-[19px] text-[#f0c62d]">Chiedi sempre cosa c’è oggi</b>I piatti della cucina cambiano spesso, anche durante la serata. Prima di scegliere, senti il personale: ti dice cosa è disponibile.</span>
    </p>
  );
}

export function DettaglioPiatto({ piatto: p, onChiudi }: { piatto: Product; onChiudi: () => void }) {
  return (
    <Dialog
      open
      onClose={onChiudi}
      label={p.nome}
      overlayClassName="z-50 items-end sm:items-center justify-center p-0 sm:p-6 bg-black/60"
      panelClassName="relative w-full max-w-lg max-h-[92dvh] overflow-y-auto bg-white text-[#2a1717] rounded-t-[26px] sm:rounded-[26px]"
    >
      {p.immagine
        ? <img src={p.immagine} alt="" onError={nascondi} className="w-full h-64 object-cover" />
        : ePizza(p) && <div className="h-72 bg-[#f0c62d] flex items-center justify-center"><PizzaDisegnata nome={p.nome} ingredienti={p.ingredienti ?? []} className="h-64" /></div>}
      <button onClick={onChiudi} aria-label="Chiudi" className="absolute top-3 right-3 w-12 h-12 rounded-full bg-white text-[#2a1717] shadow-lg flex items-center justify-center active:scale-90 transition"><X size={22} /></button>
      <div className="px-5 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))]">
        <h2 className={`font-insegna text-[28px] leading-tight text-[#663636] ${p.immagine || ePizza(p) ? '' : 'pr-14'}`}>{p.nome}</h2>
        <p className="mt-1.5 text-2xl font-bold text-[#b32d1a] tabular-nums">{prezzo(p)}</p>
        {!!p.ingredienti?.length && (
          <div className="mt-4">
            <h3 className="text-[17px] font-bold">Ingredienti</h3>
            <p className="mt-1 text-[17px] leading-relaxed text-[#5c4a46]">{p.ingredienti.join(', ')}</p>
          </div>
        )}
        {!!p.allergeni?.length && (
          <div className="mt-4">
            <h3 className="text-[17px] font-bold">Allergeni</h3>
            <Allergeni lista={p.allergeni} />
          </div>
        )}
        <p className="mt-4 text-base text-[#5c4a46]">Allergie o intolleranze? Dillo al personale prima di ordinare.</p>
      </div>
    </Dialog>
  );
}
