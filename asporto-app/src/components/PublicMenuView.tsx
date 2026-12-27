import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Product } from '../types/entities';
import { ArrowUp, Globe, Search, X } from 'lucide-react';
import { categorieDelMenu, nomeTavolo } from '../lib/menuPubblico';
import { Categoria, DettaglioPiatto, PulsanteCategoria } from './menu/Pezzi';

const ZOOM_KEY = 'risto_menu_zoom';
const ZOOM_STEPS = [1, 1.15, 1.3, 1.5];
const LINGUE = [{ id: 'it', nome: 'Italiano' }, { id: 'en', nome: 'English' }, { id: 'fr', nome: 'Français' }, { id: 'de', nome: 'Deutsch' }];

declare global {
  interface Window { googleTranslateElementInit: () => void; }
}

export default function PublicMenuView() {
  const [searchParams] = useSearchParams();
  const tableName = searchParams.get('tavolo');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentLang, setCurrentLang] = useState('it');
  /** Testo più grande: SOLO se il cliente lo sceglie (A+). Parte sempre da 100% e resta salvato su quel telefono. */
  const [zoom, setZoom] = useState<number>(() => {
    try { const z = Number(localStorage.getItem(ZOOM_KEY)); return ZOOM_STEPS.includes(z) ? z : 1; } catch { return 1; }
  });
  const changeZoom = (dir: 1 | -1) => {
    const i = ZOOM_STEPS.indexOf(zoom);
    const next = ZOOM_STEPS[Math.min(ZOOM_STEPS.length - 1, Math.max(0, i + dir))];
    setZoom(next);
    try { localStorage.setItem(ZOOM_KEY, String(next)); } catch { /* storage non disponibile */ }
  };
  const [searchQuery, setSearchQuery] = useState('');
  const [showLangPicker, setShowLangPicker] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [hasScrolled, setHasScrolled] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    window.googleTranslateElementInit = () => {
      new (window as any).google.translate.TranslateElement({
        pageLanguage: 'it',
        includedLanguages: 'en,fr,de',
        autoDisplay: false,
      }, 'google_translate_element');
    };
    const script = document.createElement('script');
    script.src = '//translate.google.com/translate_a/element.js?cb=googleTranslateElementInit';
    script.async = true;
    document.body.appendChild(script);
    const style = document.createElement('style');
    style.textContent = `.goog-te-banner-frame,.goog-te-balloon-frame,.goog-te-gadget-simple,.goog-te-gadget-icon{display:none!important}body{top:0!important}`;
    document.head.appendChild(style);
    return () => { document.body.removeChild(script); document.head.removeChild(style); };
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onScroll = () => { if (el.scrollTop > 150) setHasScrolled(true); else setHasScrolled(false); };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);

  async function fetchData() {
    if (!supabase) { setLoading(false); return; }
    const { data } = await supabase
      .from('prodotti')
      .select('*')
      .eq('disponibile', true)
      .order('categoria')
      .order('nome');
    if (data) setProducts(data);
    setLoading(false);
  }

  useEffect(() => {
    void fetchData();
    if (!supabase) return;
    const sb = supabase;
    const channel = sb.channel('public:prodotti-menu')
      .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'prodotti' }, (payload: { new: Record<string, unknown> }) => {
        const row = payload.new as Pick<Product, 'id' | 'disponibile'>;
        if (!row.disponibile) {
          setProducts(current => current.filter(p => p.id !== row.id));
        } else {
          void fetchData();
        }
      })
      .subscribe();
    return () => { sb.removeChannel(channel); };
  }, []);

  const changeLang = (code: string) => {
    setCurrentLang(code);
    setShowLangPicker(false);
    try {
      const select = document.querySelector('.goog-te-combo') as HTMLSelectElement;
      if (select) { select.value = code; select.dispatchEvent(new Event('change')); }
    } catch { /* traduttore non caricato */ }
  };

  const scrollToCategory = (cat: string) => {
    const el = document.getElementById(`cat-${cat}`);
    if (scrollRef.current && el) {
      const top = el.getBoundingClientRect().top + scrollRef.current.scrollTop - scrollRef.current.getBoundingClientRect().top - 20;
      scrollRef.current.scrollTo({ top, behavior: 'smooth' });
    }
  };

  const cerca = searchQuery.trim();
  const categorie = useMemo(() => categorieDelMenu(products, cerca), [products, cerca]);

  return (
    <div className="h-dvh flex flex-col bg-[#f8f7f4] text-[#1a1a1a] overflow-hidden">
      <header className="relative z-20 shrink-0 bg-[#643232] text-white px-4 pb-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2.5">
          <img src="/IlGirasole-1.png" alt="" className="w-11 h-11 shrink-0 object-contain" />
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold leading-tight">Il Girasole</h1>
            <p className="text-[15px] font-medium text-[#ebc22d]">{tableName ? nomeTavolo(tableName) : 'Menu'}</p>
          </div>
          <div className="shrink-0 flex rounded-2xl bg-white/15 notranslate">
            <button onClick={() => changeZoom(-1)} disabled={zoom === ZOOM_STEPS[0]} aria-label="Testo più piccolo" className="w-11 h-12 text-base font-bold disabled:opacity-40">A−</button>
            <button onClick={() => changeZoom(1)} disabled={zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]} aria-label="Testo più grande" className="w-11 h-12 text-xl font-bold disabled:opacity-40">A+</button>
          </div>
          <button onClick={() => setShowLangPicker(v => !v)} aria-label="Cambia lingua" aria-expanded={showLangPicker} className="notranslate shrink-0 min-w-12 h-12 px-3 rounded-2xl bg-white/15 flex items-center justify-center gap-1.5 text-base font-bold active:scale-95 transition">
            <Globe size={20} /> <span className="hidden min-[400px]:inline">{currentLang.toUpperCase()}</span>
          </button>
        </div>

        {showLangPicker && (
          <div className="notranslate absolute top-full right-4 mt-2 w-48 p-2 rounded-[20px] bg-white text-[#1a1a1a] shadow-2xl flex flex-col">
            {LINGUE.map(l => (
              <button key={l.id} onClick={() => changeLang(l.id)} aria-pressed={currentLang === l.id} className={`min-h-12 px-4 rounded-2xl text-left text-[17px] font-semibold ${currentLang === l.id ? 'bg-[#643232] text-white' : 'active:bg-[#f1ede6]'}`}>
                {l.nome}
              </button>
            ))}
          </div>
        )}

        <div id="google_translate_element" className="hidden" />
      </header>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto px-4 pt-4 pb-24" style={zoom !== 1 ? { zoom } : undefined}>
        <div className="mx-auto max-w-3xl flex flex-col gap-6">
          <div className="min-h-[52px] pl-4 pr-1 flex items-center gap-3 rounded-2xl bg-white border border-[#d6cfc4] focus-within:border-[#643232]">
            <Search size={20} className="shrink-0 text-[#57504a]" />
            <input
              ref={searchRef}
              type="text"
              placeholder="Cerca un piatto o un ingrediente"
              aria-label="Cerca nel menu"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="flex-1 min-w-0 py-3 bg-transparent text-base font-medium outline-none placeholder:text-[#6b645d]"
            />
            {searchQuery && (
              <button onClick={() => { setSearchQuery(''); searchRef.current?.focus(); }} aria-label="Cancella la ricerca" className="w-11 h-11 shrink-0 flex items-center justify-center"><X size={20} /></button>
            )}
          </div>

          {loading && <div role="status" aria-label="Carico il menu" className="mx-auto my-16 w-12 h-12 border-4 border-[#643232]/20 border-t-[#643232] rounded-full animate-spin" />}

          {!loading && !cerca && categorie.length > 0 && (
            <nav aria-label="Categorie" className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {categorie.map(c => <PulsanteCategoria key={c.nome} nome={c.nome} onVai={() => scrollToCategory(c.nome)} />)}
            </nav>
          )}

          {!loading && categorie.map(c => <Categoria key={c.nome} {...c} onApri={setSelectedProduct} />)}

          {!loading && categorie.length === 0 && (
            <div className="py-14 text-center">
              <p className="text-xl font-bold">{cerca ? 'Non abbiamo trovato niente' : 'Il menu non è disponibile'}</p>
              <p className="mt-1 text-base text-[#57504a]">{cerca ? 'Prova con un’altra parola.' : 'Chiedi pure al personale.'}</p>
            </div>
          )}
        </div>
      </div>

      {hasScrolled && (
        <button
          onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Torna su"
          className="fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 w-14 h-14 rounded-2xl bg-[#ebc22d] text-black shadow-xl flex items-center justify-center active:scale-90 transition"
        >
          <ArrowUp size={24} />
        </button>
      )}

      {selectedProduct && <DettaglioPiatto piatto={selectedProduct} onChiudi={() => setSelectedProduct(null)} />}
    </div>
  );
}
