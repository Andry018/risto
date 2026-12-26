import { useMemo, useState } from 'react';
import { ChevronLeft, Minus, Pencil, Plus, Search, Send, X } from 'lucide-react';
import type { CustomizedItem, Ingredient, Portata, Product, Tavolo } from '../../types/entities';
import { calculateItemPrice } from '../../lib/priceUtils';
import type { PendingSummary } from '../../lib/orderPending';
import { btnOro, euro } from '../sala/ui';
import { coloreCategoria, USCITE } from './stile';
import { dettagliPiatto } from './dettagli';

/** Ordine delle categorie nel menu: le pizze per prime. Più categorie del database stanno sotto lo stesso nome. */
const CATEGORIE: { nome: string; di: string[] }[] = [
  { nome: 'Pizze', di: ['Pizze', 'Pizze Rosse', 'Pizze Bianche', 'Pizze Speciali'] },
  { nome: 'Antipasti', di: ['Antipasto', 'Antipasti'] },
  { nome: 'Primi', di: ['Primo', 'Primi'] },
  { nome: 'Secondi', di: ['Secondo', 'Secondi'] },
  { nome: 'Contorni', di: ['Contorni'] },
  { nome: 'Fritti', di: ['Fritti'] },
  { nome: 'Bevande', di: ['Bevande'] },
  { nome: 'Dolci', di: ['Dolce', 'Dolci'] },
  { nome: 'Caffè e Liquori', di: ['Caffè e Liquori'] },
];
const nomeCategoria = (c: string) => CATEGORIE.find(d => d.di.includes(c))?.nome ?? c;

const semplice = (i: CustomizedItem) => i.addedIngredients.length === 0 && i.removedIngredients.length === 0 && !i.notes;

function RigaModificata({ testo, onApri, onTogli }: { testo: string; onApri: () => void; onTogli: () => void }) {
  return (
    <div className="pl-3 bg-[#4A3A16] flex items-center gap-1">
      <button onClick={onApri} className="flex-1 min-w-0 min-h-11 py-1.5 text-left text-[15px] font-semibold leading-tight text-amber-300 break-words">{testo}</button>
      <button onClick={onTogli} aria-label={`Elimina ${testo}`} className="w-12 h-11 shrink-0 flex items-center justify-center text-gray-200"><X size={20} /></button>
    </div>
  );
}

export default function MenuTelefono({ tavolo, products, ingredients, cart, pending, uscita, busy, onUscita, onIndietro, onAggiungi, onTogliUno, onPersonalizza, onModifica, onTogliNuovi, onPanino, onFuoriMenu, onInvia }: {
  tavolo: Tavolo; products: Product[]; ingredients: Ingredient[]; cart: CustomizedItem[]; pending: PendingSummary; uscita: Portata; busy: boolean;
  onUscita: (p: Portata) => void; onIndietro: () => void; onAggiungi: (p: Product) => void; onTogliUno: (p: Product) => void;
  onPersonalizza: (p: Product) => void; onModifica: (i: CustomizedItem) => void; onTogliNuovi: (i: CustomizedItem) => void;
  onPanino: () => void; onFuoriMenu: () => void; onInvia: () => void;
}) {
  const [scelta, setScelta] = useState<string | null>(null);
  /** null = ricerca chiusa */
  const [cerca, setCerca] = useState<string | null>(null);

  const disponibili = useMemo(() => {
    const finiti = new Set(ingredients.filter(i => !i.disponibile).map(i => i.nome.toLowerCase()));
    return products.filter(p => p.disponibile && p.categoria !== 'EXTRA' && !(p.ingredienti || []).some(n => finiti.has(n.toLowerCase())));
  }, [products, ingredients]);

  const gruppi = useMemo(() => {
    const per = new Map<string, Product[]>();
    for (const p of disponibili) {
      const nome = nomeCategoria(p.categoria);
      per.set(nome, [...(per.get(nome) || []), p]);
    }
    const posto = (n: string) => { const i = CATEGORIE.findIndex(c => c.nome === n); return i !== -1 ? i : n === 'Servizio' ? 99 : 50; };
    return [...per.entries()].map(([nome, piatti]) => ({ nome, piatti })).sort((a, b) => posto(a.nome) - posto(b.nome) || a.nome.localeCompare(b.nome));
  }, [disponibili]);

  const testo = (cerca ?? '').trim().toLowerCase();
  // Se la categoria scelta sparisce (piatti esauriti) si torna a tutto il menu
  const attiva = gruppi.some(g => g.nome === scelta) ? scelta : null;
  const visibili = testo
    ? [{ nome: 'Risultati', piatti: disponibili.filter(p => p.nome.toLowerCase().includes(testo)) }]
    : cerca === null && attiva ? gruppi.filter(g => g.nome === attiva) : gruppi;

  const nuovi = cart.filter(i => (pending.newQtyById.get(i.uniqueId) || 0) > 0 && i.categoria !== 'Servizio');
  const idMenu = new Set(disponibili.map(p => p.id));
  const speciali = nuovi.filter(i => !idMenu.has(i.id));
  const n = (i: CustomizedItem) => pending.newQtyById.get(i.uniqueId) || 0;

  return (
    <>
      <header className="shrink-0 px-3 pt-2.5 pb-2 flex items-center gap-2.5 bg-surface">
        <button onClick={onIndietro} aria-label="Torna al conto" className="w-11 h-11 shrink-0 rounded-2xl bg-surface-light border border-white/10 flex items-center justify-center active:scale-90"><ChevronLeft size={22} /></button>
        <h1 className="flex-1 min-w-0 text-[17px] min-[380px]:text-[19px] font-bold leading-tight"><span className="block truncate">{tavolo.nome}</span><span className="block text-sm font-semibold text-gray-300">{uscita}ª uscita</span></h1>
        <div role="group" aria-label="Uscita" className="shrink-0 flex gap-1 min-[380px]:gap-[5px]">
          {USCITE.map(u => (
            <button key={u.value} onClick={() => onUscita(u.value)} aria-pressed={uscita === u.value} aria-label={`${u.value}ª uscita`} className={`w-[34px] min-[380px]:w-[38px] h-11 rounded-xl text-[17px] font-bold active:scale-95 ${uscita === u.value ? u.on : u.off}`}>{u.value}ª</button>
          ))}
        </div>
      </header>
      {cerca !== null ? (
        <div className="shrink-0 px-3 pb-2.5 flex gap-2 bg-surface">
          <input type="search" autoFocus aria-label="Cerca un piatto" placeholder="Nome del piatto" value={cerca} onChange={e => setCerca(e.target.value)} className="flex-1 min-w-0 h-11 px-3.5 rounded-2xl bg-charcoal border-2 border-gold text-lg text-white outline-none [&::-webkit-search-cancel-button]:hidden" />
          <button onClick={() => setCerca(null)} aria-label="Chiudi ricerca" className="w-11 h-11 shrink-0 rounded-xl bg-surface-light flex items-center justify-center active:scale-90"><X size={22} /></button>
        </div>
      ) : (
        <div role="group" aria-label="Categoria" className="shrink-0 px-3 pb-2.5 flex gap-1.5 overflow-x-auto hide-scrollbar bg-surface">
          {[null, ...gruppi.map(g => g.nome)].map(c => {
            const stile = coloreCategoria(c ?? '');
            return <button key={c ?? 'tutti'} onClick={() => setScelta(c)} aria-pressed={attiva === c} className={`shrink-0 h-11 px-[11px] rounded-[13px] text-sm font-bold active:scale-95 ${attiva === c ? stile.on : stile.off}`}>{c ?? 'Tutto'}</button>;
          })}
        </div>
      )}
      <main key={attiva ?? 'tutto'} className="flex-1 min-h-0 overflow-y-auto px-3 pt-2 pb-3 flex flex-col gap-1.5">
        <div className="shrink-0 grid grid-cols-2 gap-1.5">
          <button onClick={onPanino} className="h-11 rounded-2xl bg-[#42260F] text-[#FDBA74] text-[15px] font-bold active:scale-[0.98]">Componi panino</button>
          <button onClick={onFuoriMenu} className="h-11 rounded-2xl bg-[#123449] text-[#7DD3FC] text-[15px] font-bold active:scale-[0.98]">Fuori menu</button>
        </div>
        {visibili.map(g => (
          <section key={g.nome} className="shrink-0 flex flex-col gap-1.5">
            {visibili.length > 1 && <h2 className="pt-1.5 text-[15px] font-bold text-gray-300">{g.nome}</h2>}
            {g.piatti.map(p => {
              const suoi = nuovi.filter(i => i.id === p.id && i.portata === uscita);
              const q = suoi.filter(semplice).reduce((s, i) => s + n(i), 0);
              const modificati = suoi.filter(i => !semplice(i));
              return (
                <div key={p.id} className={`rounded-2xl overflow-hidden ${suoi.length ? 'bg-[#33280F]' : 'bg-surface'}`}>
                  <div className="min-h-[58px] pl-3 pr-1.5 py-1.5 flex items-center gap-2">
                    <button onClick={() => onAggiungi(p)} aria-label={`${p.nome}, aggiungi`} className="flex-1 min-w-0 self-stretch flex flex-col justify-center text-left active:opacity-60">
                      <span className="text-[17px] font-semibold leading-tight break-words">{p.nome}</span>
                      <span className="text-[15px] font-bold text-gold tabular-nums">{euro(p.prezzo)}</span>
                    </button>
                    {q > 0 && <>
                      <button onClick={() => onTogliUno(p)} aria-label={`Togli ${p.nome}`} className="w-11 h-[46px] shrink-0 rounded-[14px] bg-surface-light border border-white/10 flex items-center justify-center active:scale-90"><Minus size={20} /></button>
                      <span className="min-w-5 text-center text-xl font-bold text-amber-400 tabular-nums">{q}</span>
                    </>}
                    <button onClick={() => onPersonalizza(p)} aria-label={`Modifica ${p.nome}`} className="w-12 h-[46px] shrink-0 rounded-[14px] bg-surface-light border border-white/10 flex items-center justify-center active:scale-90"><Pencil size={19} /></button>
                    <button onClick={() => onAggiungi(p)} aria-label={`Aggiungi ${p.nome}`} className="w-[52px] h-[46px] shrink-0 rounded-[14px] bg-gold text-black flex items-center justify-center active:scale-90 transition-transform"><Plus size={26} strokeWidth={2.8} /></button>
                  </div>
                  {modificati.map(i => <RigaModificata key={i.uniqueId} testo={`${n(i)} ${dettagliPiatto(i)}`} onApri={() => onModifica(i)} onTogli={() => onTogliNuovi(i)} />)}
                </div>
              );
            })}
            {g.piatti.length === 0 && <p className="py-12 text-center text-gray-300">Nessun piatto trovato.</p>}
          </section>
        ))}
        {speciali.map(i => <div key={i.uniqueId} className="shrink-0 rounded-2xl overflow-hidden"><RigaModificata testo={`${n(i)} ${i.nome}, ${euro(calculateItemPrice(i, ingredients) / i.quantity * n(i))}`} onApri={() => onModifica(i)} onTogli={() => onTogliNuovi(i)} /></div>)}
      </main>
      <div className="shrink-0 px-3 pt-2 pb-[max(0.8rem,env(safe-area-inset-bottom))] flex flex-col gap-2 bg-surface border-t border-surface-light">
        <div className="flex gap-2">
          <button onClick={() => setCerca('')} aria-label="Apri ricerca" className="w-14 h-14 shrink-0 rounded-2xl bg-surface-light border border-white/10 flex items-center justify-center active:scale-90"><Search size={23} /></button>
          <button onClick={onInvia} disabled={busy || !pending.dirty} className={`${btnOro} flex-1 h-14 px-4 text-xl flex items-center justify-between gap-2 disabled:bg-surface-light disabled:text-gray-300 disabled:opacity-100`}>
            <span className="flex items-center gap-2.5"><Send size={21} />{busy ? 'Invio…' : pending.count > 0 ? 'Invia' : pending.dirty ? 'Salva' : 'Scegli i piatti'}</span>
            {pending.count > 0 && <span className="text-[17px] font-semibold tabular-nums">{pending.count} {pending.count === 1 ? 'nuovo' : 'nuovi'}, {euro(pending.amount)}</span>}
          </button>
        </div>
      </div>
    </>
  );
}
