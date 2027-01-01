import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { requireManagerPin, getCurrentUser } from '../lib/staffAuth';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Product, Ingredient } from '../types/entities';
import { MOCK_PRODUCTS, MOCK_INGREDIENTS } from '../lib/MockData';
import { CUCINA_DEL_GIORNO } from '../lib/categorieMenu';
import { getCategoryOrder, saveCategoryOrder } from '../lib/categoryUtils';
import { List, Minus, Plus, Receipt, ShieldCheck, SlidersHorizontal } from 'lucide-react';
import { Schede, Testata } from './gestione/Pezzi';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import ProductFormModal from './ProductFormModal';
import FotoLavagnetta from './admin/FotoLavagnetta';
import { prezzoRiga, type RigaLavagnetta } from '../lib/lavagnetta';
import HaccpView from './HaccpView';
import CassaFiscaleTab from './admin/CassaFiscaleTab';
import MenuTab from './admin/MenuTab';
import IngredientsTab from './admin/IngredientsTab';
import RemovalsTab from './admin/RemovalsTab';
import VariantsTab from './admin/VariantsTab';
import IngredientFormModal from './admin/IngredientFormModal';

const SCHEDE = [
  { id: 'menu', nome: 'Menu', icona: <List size={18} /> },
  { id: 'ingredients', nome: 'Aggiunte', icona: <Plus size={18} /> },
  { id: 'removals', nome: 'Rimozioni', icona: <Minus size={18} /> },
  { id: 'variants', nome: 'Varianti', icona: <SlidersHorizontal size={18} /> },
  { id: 'haccp', nome: 'HACCP', icona: <ShieldCheck size={18} /> },
  { id: 'cassa', nome: 'Cassa fiscale', icona: <Receipt size={18} /> },
] as const;
type KitchenTab = (typeof SCHEDE)[number]['id'];
const schedaValida = (tab: string | null): tab is KitchenTab => SCHEDE.some(s => s.id === tab);

const inEuro = (n: number) => n.toFixed(2).replace('.', ',');

interface AdminViewProps {
  onNavigateHome?: () => void;
}

export default function AdminView({ onNavigateHome }: AdminViewProps = {}) {
  const { confirm } = useConfirm();
  const { addToast } = useToast();
  /** Il ruolo kitchen può solo togliere/rimettere disponibilità: niente aggiunta, modifica o eliminazione di piatti/aggiunte/varianti. */
  const canEditMenu = getCurrentUser()?.role !== 'kitchen';
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [products, setProducts] = useState<Product[]>([]);
  const [ingredients, setIngredients] = useState<Ingredient[]>([]);

  const tabFromUrl = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<KitchenTab>(schedaValida(tabFromUrl) ? tabFromUrl : 'menu');
  /** Piatto o aggiunta nella finestra aperta: senza `id` è nuovo. */
  const [piatto, setPiatto] = useState<Partial<Product> | null>(null);
  const [aggiunta, setAggiunta] = useState<Partial<Ingredient> | null>(null);

  const [fotoLavagnetta, setFotoLavagnetta] = useState(false);

  const [removalPriceDrafts, setRemovalPriceDrafts] = useState<Record<string, string>>({});
  const [additionPriceDrafts, setAdditionPriceDrafts] = useState<Record<string, string>>({});
  const [menuSearch, setMenuSearch] = useState('');
  const CATEGORY_STORAGE_KEY = 'risto_extra_categories';
  const [menuCategory, setMenuCategory] = useState<string | null>(null);
  const [extraCategories, setExtraCategories] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(CATEGORY_STORAGE_KEY) || '[]'); } catch { return []; }
  });
  const persistExtraCat = (cats: string[]) => {
    setExtraCategories(cats);
    localStorage.setItem(CATEGORY_STORAGE_KEY, JSON.stringify(cats));
    const currentOrder = getCategoryOrder();
    const menuCats = [...new Set(products.map(p => p.categoria).filter(Boolean))];
    const keep = new Set([...menuCats, ...cats, 'EXTRA']);
    const newOrder = currentOrder.filter(c => keep.has(c));
    cats.forEach(c => { if (!newOrder.includes(c)) newOrder.push(c); });
    setCategoryOrderState(newOrder);
    saveCategoryOrder(newOrder);
  };
  const [categoryOrder, setCategoryOrderState] = useState<string[]>(() => {
    const order = getCategoryOrder();
    // Ensure all products' categories are in the order
    const prodCats = [...new Set(products.map(p => p.categoria).filter(Boolean))];
    const missing = prodCats.filter(c => !order.includes(c));
    if (missing.length > 0) {
      const merged = [...order, ...missing];
      saveCategoryOrder(merged);
      return merged;
    }
    return order;
  });
  const menuCategories = [...new Set(products.map(p => p.categoria).filter(Boolean))];
  // Use categoryOrder for sorting, then append any extras not in the order
  const allCategories = (() => {
    const cats = [...new Set([...menuCategories, ...extraCategories])];
    const ordered = categoryOrder.filter(c => cats.includes(c));
    const unordered = cats.filter(c => !ordered.includes(c));
    // Move EXTRA to the very end
    const extraIdx = unordered.indexOf('EXTRA');
    if (extraIdx > -1) { unordered.splice(extraIdx, 1); unordered.push('EXTRA'); }
    return [...ordered, ...unordered.sort()];
  })();
  const [ingredientSearch, setIngredientSearch] = useState('');

  useEffect(() => {
    setSearchParams({ tab: activeTab }, { replace: true });
  }, [activeTab]);

  useEffect(() => {
    const urlTab = searchParams.get('tab');
    if (schedaValida(urlTab) && urlTab !== activeTab) setActiveTab(urlTab);
  }, [searchParams]);

  async function fetchProducts() {
    if (!supabase) return;
    const { data } = await supabase.from('prodotti').select('*').order('categoria', { ascending: true }).order('nome', { ascending: true });
    if (data) setProducts(data);
  }

  async function fetchIngredients() {
    if (!supabase) return;
    const { data } = await supabase.from('ingredienti').select('*').order('nome', { ascending: true });
    if (data) setIngredients(data);
  }

  useEffect(() => {
    if (IS_DEMO_MODE) {
      setProducts(MOCK_PRODUCTS);
      setIngredients(MOCK_INGREDIENTS);
      return;
    }
    if (!supabase) return;
    const sb = supabase;
    void fetchProducts();
    void fetchIngredients();

    const productsChannel = sb
      .channel('public:prodotti-admin')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'prodotti' }, (payload: { new: Record<string, unknown> }) => {
        const row = payload.new as Pick<Product, 'id' | 'disponibile'>;
        setProducts(current => current.map(p => p.id === row.id ? { ...p, disponibile: row.disponibile } : p));
      })
      .subscribe();

    const ingredientsChannel = sb
      .channel('public:ingredienti-admin')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'ingredienti' }, () => void fetchIngredients())
      .subscribe();

    return () => {
      sb.removeChannel(productsChannel);
      sb.removeChannel(ingredientsChannel);
    };
  }, []);

  const toggleAvailability = async (id: string, currentStatus: boolean) => {
    setProducts(prev => prev.map(p => p.id === id ? { ...p, disponibile: !currentStatus } : p));
    if (!supabase) return;
    const { error } = await supabase.from('prodotti').update({ disponibile: !currentStatus }).eq('id', id);
    if (error) {
      addToast({ type: 'error', title: 'Errore', message: 'Impossibile aggiornare la disponibilità del prodotto.' });
      fetchProducts();
    }
  };

  const segnaCucinaEsaurita = async () => {
    if (!supabase) return;
    const toDisable = products.filter(p => CUCINA_DEL_GIORNO.includes(p.categoria) && p.disponibile);
    if (toDisable.length === 0) {
      addToast({ type: 'success', title: 'Già fatto', message: 'Antipasti, primi, secondi e contorni sono già esauriti.' });
      return;
    }
    const ok = await confirm({
      title: 'Segnare tutto esaurito?',
      message: `${toDisable.length} ${toDisable.length === 1 ? 'piatto' : 'piatti'} tra antipasti, primi, secondi e contorni. Pizze, fritti, dolci e bevande non si toccano. Per rimetterli: uno a uno, o con la foto del menu.`,
      confirmLabel: 'Tutto esaurito',
      destructive: true,
    });
    if (!ok) return;
    const ids = toDisable.map(p => p.id);
    setProducts(prev => prev.map(p => ids.includes(p.id) ? { ...p, disponibile: false } : p));
    const { error } = await supabase.from('prodotti').update({ disponibile: false }).in('id', ids);
    if (error) {
      addToast({ type: 'error', title: 'Errore', message: 'Impossibile aggiornare la disponibilità.' });
      fetchProducts();
    } else {
      addToast({ type: 'success', title: 'Fatto', message: `${toDisable.length} piatti impostati come non disponibili.` });
    }
  };

  const toggleIngredientAvailability = async (id: string, currentStatus: boolean) => {
    setIngredients(prev => prev.map(i => i.id === id ? { ...i, disponibile: !currentStatus } : i));
    if (!supabase) return;
    const { error } = await supabase.from('ingredienti').update({ disponibile: !currentStatus }).eq('id', id);
    if (error) addToast({ type: 'error', title: 'Errore', message: 'Impossibile aggiornare la disponibilità dell\'ingrediente.' });
    fetchIngredients();
  };

  const handleSaveProduct = async (dati: Partial<Product>) => {
    if (!supabase || !canEditMenu) return;
    const { error } = dati.id
      ? await supabase.from('prodotti').update(dati).eq('id', dati.id)
      : await supabase.from('prodotti').insert([dati]);
    if (error) {
      addToast({ type: 'error', title: 'Piatto non salvato', message: 'Controlla la rete e riprova.' });
      return;
    }
    setPiatto(null);
    fetchProducts();
  };

  /** Piatti accettati dalla foto: quelli del menu tornano disponibili col prezzo della lavagnetta, gli altri si creano. */
  const salvaLavagnetta = async (righe: RigaLavagnetta[], daSpegnere: string[]): Promise<string[]> => {
    if (!supabase || !canEditMenu) return [];
    const sb = supabase;
    const fatte: string[] = [];
    for (const r of righe) {
      const prezzo = prezzoRiga(r);
      const { data, error } = r.prodottoId
        ? await sb.from('prodotti').update({ prezzo, disponibile: true }).eq('id', r.prodottoId).select('id')
        : await sb.from('prodotti').upsert({ id: r.id, nome: r.nome.trim(), prezzo, categoria: r.categoria, sottocategoria: r.gruppo, disponibile: true, ingredienti: [] }).select('id');
      if (!error && data?.length) fatte.push(r.id);
    }
    // Gli altri si spengono solo se gli accettati sono salvati tutti: mai restare con il menu vuoto
    let spenti = 0;
    if (daSpegnere.length && fatte.length === righe.length) {
      const { data, error } = await sb.from('prodotti').update({ disponibile: false }).in('id', daSpegnere).select('id');
      spenti = data?.length ?? 0;
      if (error) addToast({ type: 'error', title: 'Gli altri piatti sono ancora disponibili', message: 'Usa "Tutto esaurito" e rifai la foto, o segnali uno a uno.' });
    }
    await fetchProducts();
    const nuovi = righe.filter(r => !r.prodottoId && fatte.includes(r.id)).length;
    if (fatte.length) addToast({ type: 'success', title: fatte.length === 1 ? '1 piatto disponibile' : `${fatte.length} piatti disponibili`, message: [spenti && `${spenti} ${spenti === 1 ? 'segnato esaurito' : 'segnati esauriti'}.`, nuovi && `${nuovi === 1 ? 'Uno è nuovo' : `${nuovi} sono nuovi`}: aggiungi gli allergeni.`].filter(Boolean).join(' ') || undefined });
    return fatte;
  };

  const handleSaveIngredient = async (dati: Partial<Ingredient>) => {
    if (!supabase || !canEditMenu) return;
    const { error } = dati.id
      ? await supabase.from('ingredienti').update(dati).eq('id', dati.id)
      : await supabase.from('ingredienti').insert([dati]);
    if (error) {
      addToast({ type: 'error', title: 'Aggiunta non salvata', message: 'Controlla la rete e riprova.' });
      return;
    }
    setAggiunta(null);
    fetchIngredients();
  };

  const deleteIngredient = async (id: string) => {
    if (!supabase || !canEditMenu) return;
    if (!(await requireManagerPin('eliminare una aggiunta'))) return;
    const ok = await confirm({ title: 'Eliminare questa aggiunta?', message: 'Se è solo finita, segnala esaurita.', confirmLabel: 'Elimina', destructive: true });
    if (!ok) return;
    const { error } = await supabase.from('ingredienti').delete().eq('id', id);
    if (error) { addToast({ type: 'error', title: 'Aggiunta non eliminata', message: error.message }); return; }
    setAggiunta(null);
    fetchIngredients();
  };

  const deleteProduct = async (id: string) => {
    if (!supabase || !canEditMenu) return;
    if (!(await requireManagerPin('eliminare un prodotto'))) return;
    const ok = await confirm({ title: 'Eliminare questo piatto?', message: 'Se è solo finito, segnalo esaurito.', confirmLabel: 'Elimina', destructive: true });
    if (!ok) return;
    const { error } = await supabase.from('prodotti').delete().eq('id', id);
    if (error) { addToast({ type: 'error', title: 'Piatto non eliminato', message: error.message }); return; }
    setPiatto(null);
    fetchProducts();
  };

  const handleAdditionPriceChange = (id: string, value: string) => {
    setAdditionPriceDrafts(prev => ({ ...prev, [id]: value }));
  };

  const handleAdditionPriceBlur = (id: string, value: string) => {
    const ing = ingredients.find(i => i.id === id);
    const raw = value.replace(',', '.');
    const val = parseFloat(raw);
    if (!isNaN(val) && val >= 0) {
      if (val !== ing?.prezzo) supabase?.from('ingredienti').update({ prezzo: val }).eq('id', id).then(() => fetchIngredients());
      setAdditionPriceDrafts(prev => ({ ...prev, [id]: inEuro(val) }));
    } else {
      setAdditionPriceDrafts(prev => ({ ...prev, [id]: inEuro(ing?.prezzo ?? 0) }));
    }
  };

  const handleRemovalPriceChange = (id: string, value: string) => {
    setRemovalPriceDrafts(prev => ({ ...prev, [id]: value }));
  };

  const handleRemovalPriceBlur = (id: string, value: string) => {
    const ing = ingredients.find(i => i.id === id);
    const raw = value.replace(',', '.');
    const val = parseFloat(raw);
    if (!isNaN(val) && val >= 0) {
      if (val !== ing?.prezzo_rimozione) supabase?.from('ingredienti').update({ prezzo_rimozione: val }).eq('id', id).then(() => fetchIngredients());
      setRemovalPriceDrafts(prev => ({ ...prev, [id]: inEuro(val) }));
    } else {
      setRemovalPriceDrafts(prev => ({ ...prev, [id]: inEuro(ing?.prezzo_rimozione ?? 0) }));
    }
  };

  const spostaCategoria = (cat: string, passo: -1 | 1) => {
    const da = allCategories.indexOf(cat), a = da + passo;
    if (da < 0 || a < 0 || a >= allCategories.length) return;
    const ordine = [...allCategories];
    [ordine[da], ordine[a]] = [ordine[a], ordine[da]];
    setCategoryOrderState(ordine);
    saveCategoryOrder(ordine);
  };

  const esauriti = products.filter(p => !p.disponibile).length;
  const numeri: Partial<Record<KitchenTab, number>> = { menu: esauriti, ingredients: ingredients.filter(i => !i.disponibile).length };

  return (
    <div className="h-dvh flex flex-col gap-3 bg-charcoal text-white overflow-hidden px-4 pt-4 md:px-8 md:pt-6">
      <Testata
        titolo="Cucina"
        sotto={esauriti === 0 ? 'Tutto il menu è disponibile' : `${esauriti} ${esauriti === 1 ? 'piatto esaurito' : 'piatti esauriti'}`}
        onIndietro={() => onNavigateHome ? onNavigateHome() : navigate('/')}
      />
      <Schede attiva={activeTab} onScegli={setActiveTab} voci={SCHEDE.map(s => ({ ...s, numero: numeri[s.id] }))} />

      <main className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-6">
        {activeTab === 'menu' && (
          <MenuTab
            products={products}
            allCategories={allCategories}
            menuCategory={menuCategory}
            onMenuCategoryChange={setMenuCategory}
            menuSearch={menuSearch}
            onMenuSearchChange={setMenuSearch}
            canEditMenu={canEditMenu}
            onNewProduct={() => setPiatto({ nome: '', prezzo: 0, categoria: menuCategory || allCategories[0] || 'Antipasti', sottocategoria: '', disponibile: true, ingredienti: [] })}
            onFoto={() => setFotoLavagnetta(true)}
            onEditProduct={setPiatto}
            onToggleAvailability={toggleAvailability}
            onMarkAllUnavailable={() => void segnaCucinaEsaurita()}
            categorie={{
              aggiungi: nome => { if (!allCategories.includes(nome)) persistExtraCat([...extraCategories, nome]); },
              elimina: nome => { persistExtraCat(extraCategories.filter(c => c !== nome)); if (menuCategory === nome) setMenuCategory(null); },
              sposta: spostaCategoria,
            }}
          />
        )}
        {activeTab === 'ingredients' && (
          <IngredientsTab
            ingredients={ingredients}
            ingredientSearch={ingredientSearch}
            onIngredientSearchChange={setIngredientSearch}
            canEditMenu={canEditMenu}
            onNew={() => setAggiunta({ nome: '', prezzo: 1.5, prezzo_rimozione: 0, disponibile: true })}
            onEdit={setAggiunta}
            onToggleAvailability={toggleIngredientAvailability}
            priceDrafts={additionPriceDrafts}
            onPriceChange={handleAdditionPriceChange}
            onPriceBlur={handleAdditionPriceBlur}
          />
        )}
        {activeTab === 'removals' && (
          <RemovalsTab
            ingredients={ingredients}
            ingredientSearch={ingredientSearch}
            onIngredientSearchChange={setIngredientSearch}
            priceDrafts={removalPriceDrafts}
            onPriceChange={handleRemovalPriceChange}
            onPriceBlur={handleRemovalPriceBlur}
            canEditMenu={canEditMenu}
          />
        )}
        {activeTab === 'variants' && <VariantsTab allCategories={allCategories} canEditMenu={canEditMenu} />}
        {activeTab === 'haccp' && <HaccpView isEmbedded />}
        {activeTab === 'cassa' && <CassaFiscaleTab />}
      </main>

      {piatto && <ProductFormModal key={piatto.id ?? 'nuovo'} piatto={piatto} allCategories={allCategories} onSalva={handleSaveProduct} onElimina={id => void deleteProduct(id)} onChiudi={() => setPiatto(null)} />}
      {fotoLavagnetta && <FotoLavagnetta products={products} allCategories={allCategories} onSalva={salvaLavagnetta} onChiudi={() => setFotoLavagnetta(false)} />}
      {aggiunta && <IngredientFormModal key={aggiunta.id ?? 'nuova'} ingrediente={aggiunta} onSalva={handleSaveIngredient} onElimina={id => void deleteIngredient(id)} onChiudi={() => setAggiunta(null)} />}
    </div>
  );
}
