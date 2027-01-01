import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import type { Product } from '../types/entities';
import { ArrowUp, Globe, Search, X } from 'lucide-react';
import { cercaNelMenu, nomeTavolo, sezioniDelMenu, type SezioneId } from '../lib/menuPubblico';
import { gruppiBibite } from '../lib/bibite';
import { AvvisoCucina, Bibite, DettaglioPiatto, Elenco, GruppoPizze } from './menu/Pezzi';
import { PizzaDisegnata } from './menu/Disegni';
import { euro } from './sala/ui';

const ZOOM_KEY = 'risto_menu_zoom';
const ZOOM_STEPS = [1, 1.15, 1.3, 1.5];
const LINGUE = [{ id: 'it', nome: 'Italiano' }, { id: 'en', nome: 'English' }, { id: 'fr', nome: 'Français' }, { id: 'de', nome: 'Deutsch' }];

const VOCI: { id: SezioneId; nome: string }[] = [
  { id: 'pizze', nome: 'Pizze' }, { id: 'bibite', nome: 'Bibite' }, { id: 'cucina', nome: 'Cucina' }, { id: 'fritti', nome: 'Fritti' }, { id: 'dolci', nome: 'Dolci e caffè' }, { id: 'altro', nome: 'Altro' },
];
const CORNICE = 'mx-auto w-full max-w-6xl px-4 sm:px-6';
/** Il margine sopra tiene il titolo sotto la barra che resta ferma in alto */
const SEZIONE = 'py-10 scroll-mt-[68px]';
const TITOLO = 'font-insegna text-[34px] leading-tight text-[#663636]';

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
  const [sezione, setSezione] = useState<SezioneId>('pizze');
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
    const onScroll = () => {
      setHasScrolled(el.scrollTop > 500);
      // La sezione che sta passando sotto la barra
      const sopra = [...el.querySelectorAll('section[id^="sez-"]')].filter(s => s.getBoundingClientRect().top < el.getBoundingClientRect().top + 200);
      setSezione((sopra.at(-1)?.id.slice(4) ?? 'pizze') as SezioneId);
    };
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

  const cerca = searchQuery.trim();
  const sezioni = useMemo(() => sezioniDelMenu(products), [products]);
  const bibite = useMemo(() => gruppiBibite(sezioni.bibite.flatMap(g => g.piatti)), [sezioni]);
  const risultati = useMemo(() => (cerca ? cercaNelMenu(products, cerca) : []), [products, cerca]);
  // La pizza che porta il nome del locale; se è finita, un'altra
  const pizze = sezioni.pizze.flatMap(g => g.piatti);
  const copertina = pizze.find(p => /^girasole$/i.test(p.nome.trim())) ?? pizze[0];

  const voci = VOCI.filter(v => v.id === 'cucina' || sezioni[v.id].length > 0);
  const vaiA = (id: SezioneId) => {
    setSearchQuery('');
    requestAnimationFrame(() => document.getElementById(`sez-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  return (
    <div className="h-dvh flex flex-col bg-white text-[#2a1717] overflow-hidden">
      <header className="relative z-20 shrink-0 bg-[#663636] text-white px-4 pb-2.5 pt-[max(0.625rem,env(safe-area-inset-top))]">
        <div className="mx-auto max-w-6xl flex items-center gap-2.5">
          <img src="/girasole-fiore.webp" alt="" className="w-12 h-12 shrink-0" />
          <p className="flex-1 min-w-0 text-[17px] font-semibold text-[#f0c62d] truncate">{tableName ? nomeTavolo(tableName) : 'Menu'}</p>
          <div className="shrink-0 flex rounded-2xl bg-white/15 notranslate">
            <button onClick={() => changeZoom(-1)} disabled={zoom === ZOOM_STEPS[0]} aria-label="Testo più piccolo" className="w-12 h-12 text-base font-bold disabled:opacity-40">A−</button>
            <button onClick={() => changeZoom(1)} disabled={zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]} aria-label="Testo più grande" className="w-12 h-12 text-xl font-bold disabled:opacity-40">A+</button>
          </div>
          <button onClick={() => setShowLangPicker(v => !v)} aria-label="Cambia lingua" aria-expanded={showLangPicker} className="notranslate shrink-0 min-w-12 h-12 px-3 rounded-2xl bg-white/15 flex items-center justify-center gap-1.5 text-base font-bold active:scale-95 transition">
            <Globe size={20} /> <span className="hidden min-[400px]:inline">{currentLang.toUpperCase()}</span>
          </button>
        </div>

        {showLangPicker && (
          <div className="notranslate absolute top-full right-4 mt-2 w-48 p-2 rounded-[20px] bg-white text-[#2a1717] shadow-2xl flex flex-col">
            {LINGUE.map(l => (
              <button key={l.id} onClick={() => changeLang(l.id)} aria-pressed={currentLang === l.id} className={`min-h-12 px-4 rounded-2xl text-left text-[17px] font-semibold ${currentLang === l.id ? 'bg-[#663636] text-white' : 'active:bg-[#f4eceb]'}`}>
                {l.nome}
              </button>
            ))}
          </div>
        )}

        <div id="google_translate_element" className="hidden" />
      </header>

      <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden" style={zoom !== 1 ? { zoom } : undefined}>
        {!cerca && (
          <div className="relative overflow-hidden bg-[#663636] text-white">
            <div className={`${CORNICE} min-h-[300px] sm:min-h-[360px] flex flex-col justify-center py-7`}>
              <h1 className="relative z-10 font-insegna text-[42px] sm:text-[64px] leading-[1.02] text-[#f0c62d]">Il<br />Girasole</h1>
              <p className="relative z-10 mt-3 text-xl sm:text-2xl font-medium">Ristorante Pizzeria</p>
              {copertina && (
                <button onClick={() => setSelectedProduct(copertina)} className="relative z-10 mt-5 self-start min-h-12 px-4 py-2 rounded-2xl bg-[#f0c62d] text-[#3b1d1d] text-[17px] font-bold text-left active:scale-95 transition">
                  {copertina.nome}, {euro(copertina.prezzo)}
                </button>
              )}
            </div>
            <PizzaDisegnata nome={copertina?.nome ?? 'Girasole'} ingredienti={copertina?.ingredienti ?? ['Pomodoro', 'Mozzarella', 'Rucola', 'Pomodorini']} className="absolute top-1/2 -translate-y-1/2 left-[53%] sm:left-auto sm:right-[3%] w-[340px] sm:w-[440px] max-w-none" />
          </div>
        )}

        <div className={`${CORNICE} pt-4`}>
          <div className="h-14 md:max-w-md pl-4 pr-1 flex items-center gap-2.5 rounded-2xl border-2 border-[#663636]/25 focus-within:border-[#663636]">
            <Search size={20} className="shrink-0 text-[#663636]" />
            <input
              ref={searchRef}
              type="text"
              placeholder="Cerca un piatto o un ingrediente"
              aria-label="Cerca nel menu"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              className="flex-1 min-w-0 h-full bg-transparent text-base font-medium outline-none placeholder:text-[#6f5a56]"
            />
            {searchQuery && (
              <button onClick={() => { setSearchQuery(''); searchRef.current?.focus(); }} aria-label="Cancella la ricerca" className="w-11 h-11 shrink-0 flex items-center justify-center"><X size={20} /></button>
            )}
          </div>
        </div>
        <div className="sticky top-0 z-10 bg-white border-b border-[#663636]/15">
          <div className={`${CORNICE} py-2.5`}>
            {!loading && (
              <nav aria-label="Sezioni" className="flex gap-2 overflow-x-auto hide-scrollbar -mx-4 px-4 md:mx-0 md:px-0">
                {voci.map(v => {
                  const attiva = !cerca && sezione === v.id;
                  return <button key={v.id} onClick={() => vaiA(v.id)} aria-current={attiva || undefined} className={`shrink-0 h-12 px-4 rounded-2xl text-[17px] font-bold active:scale-95 transition ${attiva ? 'bg-[#663636] text-white' : 'bg-[#f4eceb] text-[#663636]'}`}>{v.nome}</button>;
                })}
              </nav>
            )}
          </div>
        </div>

        {loading && <div role="status" aria-label="Carico il menu" className="mx-auto my-16 w-12 h-12 border-4 border-[#663636]/20 border-t-[#663636] rounded-full animate-spin" />}

        {!loading && cerca && (
          <div className={`${CORNICE} pt-6 pb-28 min-h-[70dvh]`}>
            {risultati.map(g => <Elenco key={g.nome} {...g} onApri={setSelectedProduct} />)}
            {risultati.length === 0 && (
              <div className="py-12 text-center">
                <p className="text-xl font-bold">Non abbiamo trovato niente</p>
                <p className="mt-1 text-base text-[#5c4a46]">Prova con un’altra parola.</p>
              </div>
            )}
          </div>
        )}

        {!loading && !cerca && products.length === 0 && (
          <div className="py-14 text-center">
            <p className="text-xl font-bold">Il menu non è disponibile</p>
            <p className="mt-1 text-base text-[#5c4a46]">Chiedi pure al personale.</p>
          </div>
        )}

        {!loading && !cerca && products.length > 0 && (
          <>
            {sezioni.pizze.length > 0 && (
              <section id="sez-pizze" className={SEZIONE}>
                <div className={CORNICE}>
                  <h2 className={TITOLO}>Pizze</h2>
                  {sezioni.pizze.map(g => <GruppoPizze key={g.nome} {...g} onApri={setSelectedProduct} />)}
                </div>
              </section>
            )}
            {bibite.length > 0 && (
              <section id="sez-bibite" className={`${SEZIONE} bg-[#f0c62d] text-[#3b1d1d]`}>
                <div className={CORNICE}>
                  <h2 className="font-insegna text-[34px] leading-tight">Da bere</h2>
                  <Bibite gruppi={bibite} />
                </div>
              </section>
            )}
            <section id="sez-cucina" className={SEZIONE}>
              <div className={CORNICE}>
                <h2 className={TITOLO}>Cucina</h2>
                <AvvisoCucina />
                <div className="mt-7 md:columns-2 gap-x-10">{sezioni.cucina.map(g => <Elenco key={g.nome} {...g} onApri={setSelectedProduct} />)}</div>
              </div>
            </section>
            {sezioni.fritti.length > 0 && (
              <section id="sez-fritti" className={`${SEZIONE} bg-[#fbe9e2]`}>
                <div className={CORNICE}>
                  <h2 className={TITOLO}>Fritti</h2>
                  <div className="mt-3 md:columns-2 gap-x-10">{sezioni.fritti.map(g => <Elenco key={g.nome} nome="" piatti={g.piatti} onApri={setSelectedProduct} />)}</div>
                </div>
              </section>
            )}
            {sezioni.dolci.length > 0 && (
              <section id="sez-dolci" className={SEZIONE}>
                <div className={CORNICE}>
                  <h2 className={TITOLO}>Dolci e caffè</h2>
                  <div className="mt-6 md:columns-2 gap-x-10">{sezioni.dolci.map(g => <Elenco key={g.nome} {...g} onApri={setSelectedProduct} />)}</div>
                </div>
              </section>
            )}
            {sezioni.altro.length > 0 && (
              <section id="sez-altro" className={SEZIONE}>
                <div className={CORNICE}>
                  <h2 className={TITOLO}>Altro</h2>
                  <div className="mt-6 md:columns-2 gap-x-10">{sezioni.altro.map(g => <Elenco key={g.nome} {...g} onApri={setSelectedProduct} />)}</div>
                </div>
              </section>
            )}
            <footer className="bg-[#663636] text-white">
              <div className={`${CORNICE} pt-9 pb-28 flex items-center gap-5`}>
                <img src="/girasole-fiore.webp" alt="" className="w-20 h-20 shrink-0" />
                <div>
                  <p className="text-[19px] font-bold text-[#f0c62d]">Allergie o intolleranze?</p>
                  <p className="mt-1 text-[17px] leading-snug">Dillo al personale prima di ordinare. I disegni delle pizze sono indicativi.</p>
                </div>
              </div>
            </footer>
          </>
        )}
      </div>

      {hasScrolled && (
        <button
          onClick={() => scrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Torna su"
          className="fixed right-4 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-30 w-14 h-14 rounded-full bg-[#b32d1a] text-white shadow-xl flex items-center justify-center active:scale-90 transition"
        >
          <ArrowUp size={24} />
        </button>
      )}

      {selectedProduct && <DettaglioPiatto piatto={selectedProduct} onChiudi={() => setSelectedProduct(null)} />}
    </div>
  );
}
