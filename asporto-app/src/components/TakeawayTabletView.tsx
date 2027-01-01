import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getCurrentUser, getDefaultRouteForRole } from '../lib/staffAuth';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Product, Ingredient, CustomizedItem } from '../types/entities';
import { MOCK_PRODUCTS, MOCK_INGREDIENTS } from '../lib/MockData';
import { calculateItemPrice, roundCents } from '../lib/priceUtils';
import { syncManager } from '../lib/OfflineSync';
import { printKitchenViaAgent, printErrorMessage, isPrintQueued } from '../lib/lanPrint';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../lib/printConfig';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import { newUniqueId } from '../lib/id';
import { ChevronLeft, Minus, Pencil, Plus, Search, ShoppingBag, Trash2, X } from 'lucide-react';
import { raggruppaMenu } from '../lib/categorieMenu';
import { cercaPerNome } from '../lib/cerca';
import { useTastiera } from '../lib/useTastiera';
import { carrelloPerOrdine, piattoDisponibile } from '../lib/comandaCassa';
import { coloreCategoria } from './cameriere/stile';
import { dettagliPiatto } from './cameriere/dettagli';
import BarraRicerca from './cameriere/BarraRicerca';
import { Campo, Testata, Vuoto } from './gestione/Pezzi';
import { btnElimina, btnTesta, campo } from './gestione/stile';
import { btnOro, euro } from './sala/ui';
import ProductCustomizationModal from './ProductCustomizationModal';

/** Orari rapidi: tra 15/20/30/45 minuti, arrotondati ai 5 minuti. */
const orariRapidi = () => [15, 20, 30, 45].map(min => {
  const d = new Date(Date.now() + min * 60000);
  d.setMinutes(Math.ceil(d.getMinutes() / 5) * 5, 0, 0);
  return { min, time: `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` };
});

/** `onChiudi`: aperta dal telefono del cameriere sopra la sala, che resta com'è (bozze comprese). */
export default function TakeawayTabletView({ onChiudi }: { onChiudi?: () => void }) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { addToast } = useToast();
  const { confirm } = useConfirm();
  // Arrivo da WhatsApp: nome precompilato e, a ordine salvato, ritorno alla chat
  const returnTo = searchParams.get('returnTo')?.startsWith('/whatsapp') ? searchParams.get('returnTo') : null;
  useEffect(() => {
    const user = getCurrentUser();
    if (user && user.role === 'kitchen') {
      navigate(getDefaultRouteForRole(user.role), { replace: true });
    }
  }, []);
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [cart, setCart] = useState<CustomizedItem[]>([]);
  const [customerName, setCustomerName] = useState(() => searchParams.get('nome') || '');
  const [pickupTime, setPickupTime] = useState(''); // HH:MM di ritiro, scelto liberamente
  const [saving, setSaving] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  /** Solo telefono: la ricerca sta in basso e si apre con la lente */
  const [ricercaAperta, setRicercaAperta] = useState(false);
  const tastiera = useTastiera(ricercaAperta);
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  /** Sul telefono menu e ordine sono due schermate */
  const [vedeOrdine, setVedeOrdine] = useState(false);

  // Modals state
  const [editingItem, setEditingItem] = useState<CustomizedItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);

  async function fetchData() {
    if (IS_DEMO_MODE) {
      setProducts(MOCK_PRODUCTS);
      setIngredients(MOCK_INGREDIENTS);
      return;
    }
    if (!supabase) return;
    const [{ data: pData }, { data: iData }] = await Promise.all([
      supabase.from('prodotti').select('*').order('categoria', { ascending: true }).order('nome', { ascending: true }),
      supabase.from('ingredienti').select('*').order('nome', { ascending: true })
    ]);
    if (pData) setProducts(pData);
    if (iData) setIngredients(iData);
  }

  useEffect(() => {
    void fetchData();
    if (!supabase) return;
    const sb = supabase;
    const productsSub = sb.channel('products-sync').on('postgres_changes', { event: '*', schema: 'public', table: 'prodotti' }, () => void fetchData()).subscribe();
    return () => { sb.removeChannel(productsSub); };
  }, []);

  const quickTimes = orariRapidi();

  const addToCartDirectly = (product: Product) => {
    setCart(prev => {
      // Find an existing item that is identical (same ID and no modifications)
      const existingIdx = prev.findIndex(item => 
        item.id === product.id && 
        item.addedIngredients.length === 0 && 
        item.removedIngredients.length === 0 && 
        !item.notes
      );

      if (existingIdx > -1) {
        const newCart = [...prev];
        newCart[existingIdx] = {
          ...newCart[existingIdx],
          quantity: newCart[existingIdx].quantity + 1
        };
        return newCart;
      }

      // Add as new item
      const newItem: CustomizedItem = {
        ...product,
        quantity: 1,
        addedIngredients: [],
        removedIngredients: [],
        notes: '',
        uniqueId: newUniqueId()
      };
      return [...prev, newItem];
    });
  };

  const openCustomization = (product: Product) => {
    setEditingItem({
      ...product,
      quantity: 1,
      addedIngredients: [],
      removedIngredients: [],
      notes: '',
      uniqueId: newUniqueId()
    });
    setIsModalOpen(true);
  };

  const editCartItem = (item: CustomizedItem) => {
    setEditingItem({ ...item });
    setIsModalOpen(true);
  };

  const saveCustomization = (item: CustomizedItem) => {
    setCart(prev => {
      const existingIdx = prev.findIndex(i => i.uniqueId === item.uniqueId);
      if (existingIdx > -1) {
        const newCart = [...prev];
        newCart[existingIdx] = item;
        return newCart;
      }
      return [...prev, item];
    });
    setIsModalOpen(false);
    setEditingItem(null);
  };

  const removeFromCart = (uniqueId: string) => {
    setCart(prev => prev.filter(i => i.uniqueId !== uniqueId));
  };

  const cambiaQuantita = (uniqueId: string, delta: number) => {
    setCart(prev => prev.map(i => (i.uniqueId === uniqueId ? { ...i, quantity: Math.max(1, i.quantity + delta) } : i)));
  };

  const total = roundCents(cart.reduce((sum, item) => sum + calculateItemPrice(item, ingredients), 0));
  const submitOrder = async () => {
    if (!customerName.trim() || cart.length === 0 || !pickupTime) {
      addToast({ type: 'warning', title: 'Dati mancanti', message: 'Inserisci nome, orario di ritiro e almeno un prodotto' });
      return;
    }
    if (saving) return;
    const nome = customerName.trim().toUpperCase();

    if (IS_DEMO_MODE) {
      addToast({ type: 'info', title: 'Demo', message: `Ordine simulato: ${nome}, ritiro ${pickupTime}.` });
      setCart([]);
      setCustomerName('');
      setPickupTime('');
      return;
    }

    setSaving(true);
    try {
      // Coda offline come gli ordini al tavolo: se la rete cade, l'ordine parte appena torna
      await syncManager.pushOrder({
        nome_cliente: nome,
        orario_ritiro: pickupTime,
        totale: total,
        status: 'IN_ATTESA',
        tipo: 'asporto',
        carrello: carrelloPerOrdine(cart, ingredients),
      });
    } catch {
      addToast({ type: 'error', title: 'Errore', message: 'Ordine non salvato. Riprova.' });
      setSaving(false);
      return;
    }

    // Comanda in cucina: intestazione con nome e orario di ritiro (tutto su un foglio, bevande comprese)
    const items = cart.filter(i => i.categoria !== 'Servizio');
    try {
      await printKitchenViaAgent(items, `ASP ${nome}`, getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), `RITIRO ${pickupTime}`, undefined, true);
      addToast({ type: 'success', title: 'Ordine salvato e stampato', message: `${nome} · ritiro ${pickupTime}` });
    } catch (error) {
      addToast({ type: 'warning', title: isPrintQueued(error) ? 'Ordine salvato, comanda in attesa di stampa' : 'Ordine salvato, stampa non riuscita', message: printErrorMessage(error), duration: 10000 });
    }
    setSaving(false);

    if (returnTo) {
      const back = new URL(returnTo, window.location.origin);
      back.searchParams.set('asporto', pickupTime);
      back.searchParams.set('totale', total.toFixed(2));
      back.searchParams.set('nome', customerName);
      navigate(back.pathname + back.search);
      return;
    }
    if (onChiudi) { onChiudi(); return; }
    setCart([]);
    setCustomerName('');
    setPickupTime('');
    setVedeOrdine(false);
  };

  const indietro = async () => {
    if (cart.length > 0 && !(await confirm({ title: 'Nuovo asporto', message: 'Uscire? L\'ordine non è salvato e va perso.', confirmLabel: 'Esci', cancelLabel: 'Resta', destructive: true }))) return;
    if (onChiudi) onChiudi(); else navigate(returnTo ?? '/');
  };

  // Coperto/servizio ed extra non servono all'asporto
  const gruppi = raggruppaMenu(products.filter(p => p.categoria !== 'Servizio' && p.categoria !== 'EXTRA'));
  const cerca = searchQuery.trim();
  const trovati = new Set(cercaPerNome(gruppi.flatMap(g => g.piatti), cerca).trovate);
  const visibili = gruppi
    .filter(g => cerca || !activeCategory || g.nome === activeCategory)
    .map(g => ({ ...g, piatti: g.piatti.filter(p => trovati.has(p)) }))
    .filter(g => g.piatti.length > 0)
    // Le bevande si dividono per sottocategoria
    .flatMap(g => (g.nome !== 'Bevande' ? [g] : [...new Set(g.piatti.map(p => p.sottocategoria || 'Altre bevande'))].map(s => ({ nome: s, piatti: g.piatti.filter(p => (p.sottocategoria || 'Altre bevande') === s) }))));
  const pezzi = cart.reduce((s, i) => s + i.quantity, 0);
  const manca = cart.length === 0 ? 'Scegli i piatti' : !customerName.trim() ? 'Scrivi il nome' : !pickupTime ? "Scegli l'orario" : null;

  return (
    <div className="h-dvh bg-charcoal text-white flex overflow-hidden">
      <main className={`flex-1 min-w-0 flex-col gap-3 p-3 sm:p-4 pb-0 sm:pb-0 lg:flex ${vedeOrdine ? 'hidden' : 'flex'}`}>
        <Testata titolo="Nuovo asporto" onIndietro={() => void indietro()}>
          <div className="relative hidden sm:block w-64">
            <Search size={19} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
            <input type="text" placeholder="Cerca" aria-label="Cerca un piatto" value={searchQuery} onChange={e => setSearchQuery(e.target.value)} className="w-full h-12 pl-11 pr-11 rounded-2xl bg-surface border border-surface-light text-base text-white placeholder:text-gray-400 outline-none focus:border-gold" />
            {searchQuery && <button onClick={() => setSearchQuery('')} aria-label="Cancella ricerca" className="absolute right-0 top-0 w-11 h-12 flex items-center justify-center text-gray-300"><X size={18} /></button>}
          </div>
        </Testata>
        <div role="group" aria-label="Categoria" className="shrink-0 flex gap-2 overflow-x-auto hide-scrollbar">
          {[null, ...gruppi.map(g => g.nome)].map(c => {
            const stile = coloreCategoria(c ?? '');
            const attiva = activeCategory === c;
            return <button key={c ?? 'tutto'} onClick={() => { setActiveCategory(c); setSearchQuery(''); setRicercaAperta(false); }} aria-pressed={attiva} className={`shrink-0 h-12 px-4 rounded-2xl text-[15px] font-semibold active:scale-95 ${attiva ? stile.on : stile.off}`}>{c ?? 'Tutto'}</button>;
          })}
        </div>
        <div key={activeCategory ?? 'tutto'} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-4 flex flex-col gap-4">
          {visibili.length === 0 && <Vuoto icona={<Search size={36} />} titolo="Nessun piatto trovato" />}
          {visibili.map(g => (
            <section key={g.nome}>
              {visibili.length > 1 && <h2 className="mb-2 text-[17px] font-bold text-gray-300">{g.nome}</h2>}
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {g.piatti.map(p => {
                  const c = piattoDisponibile(p, ingredients);
                  const n = cart.filter(i => i.id === p.id).reduce((s, i) => s + i.quantity, 0);
                  return (
                    <div key={p.id} className={`min-h-[72px] rounded-[20px] flex items-center gap-1 pr-2.5 ${n ? 'bg-[#33280F]' : 'bg-surface'} ${c ? '' : 'opacity-50'}`}>
                      <button onClick={() => addToCartDirectly(p)} disabled={!c} aria-label={`Aggiungi ${p.nome}`} className="flex-1 min-w-0 self-stretch py-2.5 pl-4 flex flex-col justify-center text-left active:opacity-60">
                        <span className="text-[17px] font-semibold leading-tight break-words">{p.nome}</span>
                        <span className="text-[15px] font-bold text-gold tabular-nums">{c ? euro(p.prezzo) : 'Finito'}</span>
                      </button>
                      {n > 0 && <span className="min-w-8 text-center text-2xl font-bold text-amber-400 tabular-nums">{n}</span>}
                      <button onClick={() => openCustomization(p)} disabled={!c} aria-label={`Personalizza ${p.nome}`} className={btnTesta}><Pencil size={19} /></button>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <div style={tastiera ? { marginBottom: tastiera } : undefined} className="lg:hidden shrink-0 pb-3 flex flex-col gap-2">
          {ricercaAperta && <div className="sm:hidden"><BarraRicerca testo={searchQuery} onTesto={setSearchQuery} onChiudi={() => setRicercaAperta(false)} /></div>}
          <div className="flex gap-2">
            {!ricercaAperta && <button onClick={() => setRicercaAperta(true)} aria-label="Apri ricerca" className="sm:hidden w-16 h-16 shrink-0 rounded-2xl bg-surface-light border border-white/10 flex items-center justify-center active:scale-90"><Search size={24} /></button>}
            <button onClick={() => { setRicercaAperta(false); setSearchQuery(''); setVedeOrdine(true); }} className={`${btnOro} flex-1 h-16 px-5 flex items-center justify-between text-lg`}>
              <span>Ordine, {pezzi} {pezzi === 1 ? 'pezzo' : 'pezzi'}</span><span className="tabular-nums">{euro(total)}</span>
            </button>
          </div>
        </div>
      </main>

      <aside className={`w-full lg:w-[400px] shrink-0 bg-surface flex-col lg:flex ${vedeOrdine ? 'flex' : 'hidden'}`}>
        <div className="shrink-0 p-4 flex flex-col gap-3 border-b border-surface-light">
          <div className="flex items-end gap-2.5 lg:block">
            <button onClick={() => setVedeOrdine(false)} aria-label="Torna al menu" className={`${btnTesta} lg:hidden mb-0.5`}><ChevronLeft size={22} /></button>
            <div className="flex-1"><Campo nome="Nome"><input type="text" placeholder="Nome cliente" value={customerName} onChange={e => setCustomerName(e.target.value)} className={campo} /></Campo></div>
          </div>
          <Campo nome="Ritiro" gruppo>
            <div className="grid grid-cols-4 gap-2">
              {quickTimes.map(q => (
                <button key={q.min} type="button" onClick={() => setPickupTime(q.time)} aria-pressed={pickupTime === q.time} className={`h-14 rounded-2xl text-lg font-bold leading-tight tabular-nums active:scale-95 ${pickupTime === q.time ? 'bg-white text-black' : 'bg-surface-light text-white'}`}>
                  {q.time}<span className={`block text-[13px] font-medium ${pickupTime === q.time ? 'text-gray-700' : 'text-gray-300'}`}>+{q.min} min</span>
                </button>
              ))}
            </div>
            <input type="time" value={pickupTime} onChange={e => setPickupTime(e.target.value)} aria-label="Orario di ritiro" className={`${campo} mt-2 tabular-nums`} />
          </Campo>
        </div>

        <ul className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 divide-y divide-surface-light">
          {cart.length === 0 && <li><Vuoto icona={<ShoppingBag size={36} />} titolo="Ordine vuoto" testo="Tocca i piatti per aggiungerli." /></li>}
          {cart.map(item => {
            const dettagli = dettagliPiatto(item);
            return (
              <li key={item.uniqueId} className="py-3">
                <button onClick={() => editCartItem(item)} aria-label={`Modifica ${item.nome}`} className="w-full flex items-start gap-3 text-left active:opacity-60">
                  <span className="flex-1 min-w-0">
                    <span className="block text-[17px] font-semibold leading-tight break-words">{item.nome}</span>
                    {dettagli && <span className="block text-[15px] font-medium text-amber-300 break-words">{dettagli}</span>}
                  </span>
                  <span className="shrink-0 text-[17px] font-bold tabular-nums">{euro(calculateItemPrice(item, ingredients))}</span>
                </button>
                <div className="mt-2 flex items-center gap-2">
                  <button onClick={() => cambiaQuantita(item.uniqueId, -1)} disabled={item.quantity === 1} aria-label={`Togli un ${item.nome}`} className={btnTesta}><Minus size={19} /></button>
                  <span className="min-w-9 text-center text-xl font-bold tabular-nums">{item.quantity}</span>
                  <button onClick={() => cambiaQuantita(item.uniqueId, 1)} aria-label={`Aggiungi un ${item.nome}`} className={btnTesta}><Plus size={19} /></button>
                  <button onClick={() => removeFromCart(item.uniqueId)} aria-label={`Elimina ${item.nome}`} className={`${btnElimina} ml-auto`}><Trash2 size={19} /></button>
                </div>
              </li>
            );
          })}
        </ul>

        <div className="shrink-0 p-4 border-t border-surface-light">
          <p className="mb-3 flex items-baseline justify-between"><span className="text-[17px] font-medium text-gray-300">Totale</span><span className="text-4xl font-bold tabular-nums">{euro(total)}</span></p>
          <button onClick={() => void submitOrder()} disabled={!!manca || saving} className={`${btnOro} w-full h-16 text-xl`}>{saving ? 'Salvo…' : manca ?? 'Salva e stampa'}</button>
        </div>
      </aside>

      <ProductCustomizationModal
        isOpen={isModalOpen}
        editingItem={editingItem}
        ingredients={ingredients}
        variant="desktop"
        onClose={() => setIsModalOpen(false)}
        onSave={saveCustomization}
      />
    </div>
  );
}
