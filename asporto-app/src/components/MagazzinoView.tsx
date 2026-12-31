import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Package, Plus, Minus, Trash2,
  Clock, Truck, ScanBarcode, Snowflake, Link2, Search, ShoppingCart, Share2, CheckCircle2,
} from 'lucide-react';
import { stockLevel, buildOrderGroups, orderText, type OrderGroup } from '../lib/magazzinoOrdini';
import type { MagazzinoArticolo, MagazzinoMovimento } from '../types/entities';
import {
  fetchArticoli, fetchFornitoriOptions, addArticolo, updateArticolo, deleteArticolo,
  registraMovimento, fetchMovimentiRecenti, fetchProdottiOptions,
  type FornitoreOption, type ProdottoOption,
} from '../lib/magazzino';
import { lookupBarcodeProduct } from '../lib/barcodeLookup';
import { IS_DEMO_MODE } from '../lib/supabase';
import { getCurrentUser, requireManagerPin } from '../lib/staffAuth';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import NumericKeypad from './NumericKeypad';
import BarcodeScanner from './BarcodeScanner';
import Foglio from './cameriere/Foglio';
import PortalePlanet from './magazzino/PortalePlanet';
import { Campo, Schede, Testata, Vuoto } from './gestione/Pezzi';
import { btnTesta, campo, riquadro, scelta } from './gestione/stile';
import { btn, btnOro } from './sala/ui';

const UNITA_OPTIONS = ['kg', 'g', 'L', 'ml', 'pz', 'confezioni', 'casse'];

const emptyForm = {
  nome: '',
  categoria: '',
  unita_misura: 'kg',
  quantita: '',
  soglia_minima: '',
  costo_unitario: '',
  fornitore_id: '',
  codice_a_barre: '',
  prodotto_id: '',
  target_frigo: '',
  note: '',
};

export default function MagazzinoView({ onNavigateHome }: { onNavigateHome?: () => void } = {}) {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { addToast } = useToast();

  const [articoli, setArticoli] = useState<MagazzinoArticolo[]>([]);
  const [fornitori, setFornitori] = useState<FornitoreOption[]>([]);
  const [prodotti, setProdotti] = useState<ProdottoOption[]>([]);
  const [movimenti, setMovimenti] = useState<MagazzinoMovimento[]>([]);
  const [loading, setLoading] = useState(true);
  const [showStorico, setShowStorico] = useState(false);
  const [tab, setTab] = useState<'articoli' | 'ordini' | 'frigo'>('articoli');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState<string | null>(null);

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);

  const [movimentoTarget, setMovimentoTarget] = useState<MagazzinoArticolo | null>(null);
  const [movimentoTipo, setMovimentoTipo] = useState<'carico' | 'scarico'>('carico');
  const [movimentoQty, setMovimentoQty] = useState('');
  const [movimentoNota, setMovimentoNota] = useState('');

  async function refresh() {
    const [a, f, p, m] = await Promise.all([fetchArticoli(), fetchFornitoriOptions(), fetchProdottiOptions(), fetchMovimentiRecenti()]);
    setArticoli(a);
    setFornitori(f);
    setProdotti(p);
    setMovimenti(m);
    setLoading(false);
  }

  useEffect(() => { void refresh(); }, []);

  const fornitoreName = (id?: string | null) => fornitori.find(f => f.id === id)?.nome;
  const articoloName = (id: string) => articoli.find(a => a.id === id)?.nome || '—';
  const prodottoNome = (a: MagazzinoArticolo) => (a.prodotto_id ? prodotti.find(p => p.id === a.prodotto_id)?.nome : undefined) || a.nome;
  const sottoScorta = articoli.filter(a => stockLevel(a) !== 'ok');
  const categorie = [...new Set(articoli.map(a => a.categoria || 'Senza categoria'))].sort((x, y) => x.localeCompare(y, 'it'));
  const q = search.trim().toLowerCase();
  const visibili = articoli.filter(a =>
    (!catFilter || (a.categoria || 'Senza categoria') === catFilter) &&
    (!q || a.nome.toLowerCase().includes(q) || (fornitoreName(a.fornitore_id) || '').toLowerCase().includes(q)));
  const groupedVisibili = visibili.reduce<Record<string, MagazzinoArticolo[]>>((acc, a) => {
    (acc[a.categoria || 'Senza categoria'] ||= []).push(a);
    return acc;
  }, {});
  const ordini = buildOrderGroups(articoli, fornitoreName);
  const fmtQ = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '').replace('.', ','));
  const valoreTotale = articoli.reduce((sum, a) => sum + a.quantita * (a.costo_unitario || 0), 0);

  const frigoArticoli = articoli.filter(a => a.prodotto_id);
  const daCaricare = (a: MagazzinoArticolo) => Math.max(0, (a.target_frigo || 0) - a.quantita);
  const frigoDaCaricare = frigoArticoli.filter(a => daCaricare(a) > 0);
  const totaleDaCaricare = frigoDaCaricare.reduce((s, a) => s + daCaricare(a), 0);


  function openAddForm() {
    setEditingId(null);
    setForm(emptyForm);
    setIsFormOpen(true);
  }

  function openEditForm(a: MagazzinoArticolo) {
    setEditingId(a.id);
    setForm({
      nome: a.nome,
      categoria: a.categoria,
      unita_misura: a.unita_misura,
      quantita: String(a.quantita),
      soglia_minima: String(a.soglia_minima),
      costo_unitario: String(a.costo_unitario || ''),
      fornitore_id: a.fornitore_id || '',
      codice_a_barre: a.codice_a_barre || '',
      prodotto_id: a.prodotto_id || '',
      target_frigo: a.target_frigo ? String(a.target_frigo) : '',
      note: a.note,
    });
    setIsFormOpen(true);
  }

  async function handleBarcodeScanned(code: string) {
    setScannerOpen(false);

    const existing = articoli.find(a => a.codice_a_barre === code);
    if (existing) {
      setIsFormOpen(false);
      addToast({ type: 'info', title: 'Articolo trovato', message: `${existing.nome} è già censito: registra un carico.` });
      openMovimento(existing, 'carico');
      return;
    }

    setLookingUp(true);
    const info = await lookupBarcodeProduct(code);
    setLookingUp(false);

    setEditingId(null);
    setForm({
      ...emptyForm,
      codice_a_barre: code,
      nome: info?.nome || '',
      categoria: info?.categoria || '',
      unita_misura: info?.unita_misura || 'kg',
    });
    setIsFormOpen(true);

    if (info) {
      addToast({ type: 'success', title: 'Prodotto trovato', message: `Dati precompilati per "${info.nome}" — controlla prima di salvare.` });
    } else {
      addToast({ type: 'info', title: 'Prodotto non trovato', message: 'Inserisci i dati manualmente.' });
    }
  }

  async function handleSaveForm() {
    if (!form.nome.trim()) { addToast({ type: 'error', title: 'Nome mancante', message: 'Inserisci il nome dell\'articolo' }); return; }
    const quantita = parseFloat(form.quantita.replace(',', '.')) || 0;
    const soglia_minima = parseFloat(form.soglia_minima.replace(',', '.')) || 0;
    const costo_unitario = parseFloat(form.costo_unitario.replace(',', '.')) || 0;
    const target_frigo = parseFloat(form.target_frigo.replace(',', '.')) || 0;
    const payload = {
      nome: form.nome.trim(),
      categoria: form.categoria.trim(),
      unita_misura: form.unita_misura,
      quantita,
      soglia_minima,
      costo_unitario,
      fornitore_id: form.fornitore_id || null,
      codice_a_barre: form.codice_a_barre.trim() || null,
      prodotto_id: form.prodotto_id || null,
      target_frigo,
      note: form.note.trim(),
    };
    const ok = editingId ? await updateArticolo(editingId, payload) : await addArticolo(payload);
    if (!ok) { addToast({ type: 'error', title: 'Errore', message: 'Salvataggio non riuscito.' }); return; }
    setIsFormOpen(false);
    await refresh();
    addToast({ type: 'success', title: editingId ? 'Articolo aggiornato' : 'Articolo aggiunto' });
  }

  async function handleDelete(a: MagazzinoArticolo) {
    if (!(await requireManagerPin('eliminare un articolo di magazzino'))) return;
    const ok = await confirm({ title: 'Elimina articolo', message: `Eliminare "${a.nome}" e il suo storico movimenti?`, destructive: true });
    if (!ok) return;
    const success = await deleteArticolo(a.id);
    if (!success) { addToast({ type: 'error', title: 'Errore', message: 'Eliminazione non riuscita.' }); return; }
    setIsFormOpen(false);
    await refresh();
    addToast({ type: 'success', title: 'Articolo eliminato' });
  }

  function openMovimento(a: MagazzinoArticolo, tipo: 'carico' | 'scarico') {
    setMovimentoTarget(a);
    setMovimentoTipo(tipo);
    setMovimentoQty('');
    setMovimentoNota('');
  }

  async function handleConfirmMovimento() {
    if (!movimentoTarget) return;
    const qty = parseFloat(movimentoQty.replace(',', '.'));
    if (isNaN(qty) || qty <= 0) { addToast({ type: 'error', title: 'Quantità non valida' }); return; }
    const operatore = getCurrentUser()?.name || '';
    const ok = await registraMovimento(movimentoTarget.id, movimentoTipo, qty, movimentoNota.trim(), operatore);
    if (!ok) { addToast({ type: 'error', title: 'Errore', message: 'Movimento non registrato.' }); return; }
    setMovimentoTarget(null);
    await refresh();
    addToast({ type: 'success', title: movimentoTipo === 'carico' ? 'Carico registrato' : 'Scarico registrato' });
  }

  /** ±1 al volo dalla riga: aggiorna subito a schermo, poi registra il movimento. */
  async function quickAdjust(a: MagazzinoArticolo, delta: 1 | -1) {
    if (delta < 0 && a.quantita <= 0) return;
    setArticoli(prev => prev.map(x => x.id === a.id ? { ...x, quantita: Math.max(0, x.quantita + delta) } : x));
    const ok = await registraMovimento(a.id, delta > 0 ? 'carico' : 'scarico', 1, 'Rettifica rapida', getCurrentUser()?.name || '');
    if (!ok) {
      addToast({ type: 'error', title: 'Errore', message: 'Movimento non registrato.' });
    }
    await refresh();
  }

  /** Lista per il fornitore: condivisione del telefono (WhatsApp, SMS…) o, in mancanza, copia negli appunti. */
  async function shareOrder(g: OrderGroup) {
    const text = orderText(g);
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
    } catch { /* condivisione annullata: si prova a copiare */ }
    try {
      await navigator.clipboard.writeText(text);
      addToast({ type: 'success', title: 'Lista copiata', message: `Incollala nel messaggio per ${g.fornitore}.` });
    } catch {
      addToast({ type: 'error', title: 'Impossibile copiare', message: 'Copia la lista a mano.' });
    }
  }

  /** Porta la scorta di un articolo fino al target frigo (registra un carico della differenza). */
  async function caricaFinoATarget(a: MagazzinoArticolo) {
    const mancante = daCaricare(a);
    if (mancante <= 0) return;
    const operatore = getCurrentUser()?.name || '';
    const ok = await registraMovimento(a.id, 'carico', mancante, 'Rifornimento frigo', operatore);
    if (!ok) { addToast({ type: 'error', title: 'Errore', message: 'Carico non registrato.' }); return; }
    await refresh();
    addToast({ type: 'success', title: `${prodottoNome(a)}: +${mancante} a frigo` });
  }

  async function caricaTutto() {
    if (frigoDaCaricare.length === 0) return;
    if (!(await confirm({ title: 'Rifornisci frigo', message: `Caricare ${totaleDaCaricare} pezzi su ${frigoDaCaricare.length} bibite fino al target?` }))) return;
    const operatore = getCurrentUser()?.name || '';
    let done = 0;
    for (const a of frigoDaCaricare) {
      const ok = await registraMovimento(a.id, 'carico', daCaricare(a), 'Rifornimento frigo', operatore);
      if (ok) done++;
    }
    await refresh();
    addToast({ type: done > 0 ? 'success' : 'error', title: done > 0 ? 'Frigo rifornito' : 'Errore', message: done > 0 ? `${done} bibite portate a target.` : 'Nessun carico registrato.' });
  }

  const inModifica = editingId ? articoli.find(a => a.id === editingId) : undefined;

  return (
    <div className="flex-1 flex flex-col gap-3 bg-charcoal text-white h-full overflow-hidden px-4 pt-4 md:px-8 md:pt-6">
      <Testata
        titolo="Magazzino"
        onIndietro={() => onNavigateHome ? onNavigateHome() : navigate('/')}
        sotto={!loading && articoli.length > 0 && (
          <>
            {articoli.length} articoli<span className="hidden sm:inline">, valore €{valoreTotale.toFixed(0)}</span>
            {sottoScorta.length > 0 && <span className="text-rose-300">, {sottoScorta.length} da ordinare</span>}
          </>
        )}
      >
        <button onClick={() => setShowStorico(true)} aria-label="Storico movimenti" title="Storico movimenti" className={btnTesta}><Clock size={21} /></button>
        <button onClick={() => setScannerOpen(true)} disabled={lookingUp} aria-label="Scansiona codice a barre" title="Scansiona codice a barre" className={btnTesta}><ScanBarcode size={21} /></button>
        <button onClick={openAddForm} aria-label="Nuovo articolo" className={`${btnOro} h-12 min-w-12 px-3 sm:px-5 text-base flex items-center justify-center gap-2`}>
          <Plus size={21} /><span className="hidden sm:inline">Nuovo</span>
        </button>
      </Testata>

      <Schede
        attiva={tab}
        onScegli={setTab}
        voci={[
          { id: 'articoli', nome: 'Scorte', icona: <Package size={18} /> },
          { id: 'ordini', nome: 'Da ordinare', icona: <ShoppingCart size={18} />, numero: sottoScorta.length },
          { id: 'frigo', nome: 'Frigo', icona: <Snowflake size={18} />, numero: frigoDaCaricare.length, tono: 'bg-sky-400 text-black' },
        ]}
      />

      {IS_DEMO_MODE && (
        <p className="text-[15px] font-medium text-amber-300 shrink-0">Modalità demo: dati di prova, le modifiche non vengono salvate.</p>
      )}

      {lookingUp && (
        <div className={`${riquadro} p-4 text-[15px] font-medium text-gray-200 shrink-0 flex items-center gap-3`}>
          <div className="w-5 h-5 border-2 border-gold border-t-transparent rounded-full animate-spin" />
          Ricerca prodotto in corso…
        </div>
      )}

      {/* ── Scorte ───────────────────────────────────────────── */}
      {tab === 'articoli' && (
        <>
          {articoli.length > 0 && (
            <div className="shrink-0 space-y-2.5">
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={19} />
                <input
                  type="search"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  placeholder="Cerca articolo o fornitore"
                  className="w-full h-12 bg-surface border border-surface-light rounded-2xl pl-12 pr-4 text-base text-white font-medium placeholder:text-gray-400 outline-none focus:border-gold"
                />
              </div>
              <div className="flex gap-2 overflow-x-auto hide-scrollbar -mx-4 px-4 md:mx-0 md:px-0">
                {[null, ...categorie].map(c => (
                  <button key={c ?? 'tutte'} onClick={() => setCatFilter(c)} aria-pressed={catFilter === c} className={scelta(catFilter === c)}>
                    {c ?? 'Tutte'}
                  </button>
                ))}
              </div>
            </div>
          )}
          <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-6">
            {loading ? (
              <p className="text-center text-gray-400 text-[15px] py-10">Caricamento…</p>
            ) : articoli.length === 0 ? (
              <Vuoto icona={<Package size={56} strokeWidth={1.3} />} titolo="Nessun articolo" testo="Aggiungi il primo con il + in alto oppure inquadra un codice a barre." />
            ) : visibili.length === 0 ? (
              <p className="text-center text-gray-400 text-[15px] py-10">Nessun articolo trovato</p>
            ) : (
              Object.entries(groupedVisibili).map(([cat, items]) => (
                <section key={cat} className="mb-5">
                  <h3 className="sticky top-0 z-10 bg-charcoal py-2 text-base font-bold text-gray-300">{cat}</h3>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                    {items.map(a => {
                      const level = stockLevel(a);
                      const max = Math.max(a.soglia_minima * 2, a.quantita, 1);
                      const pct = Math.min(100, Math.round((a.quantita / max) * 100));
                      const tono = level === 'ok' ? 'text-white' : level === 'basso' ? 'text-amber-300' : 'text-rose-300';
                      return (
                        <div key={a.id} className={`rounded-[20px] border p-3.5 bg-surface ${level === 'ok' ? 'border-surface-light' : level === 'basso' ? 'border-amber-500/40' : 'border-rose-500/50'}`}>
                          <div className="flex items-start gap-3">
                            <button onClick={() => openEditForm(a)} className="flex-1 min-w-0 min-h-[48px] text-left">
                              <p className="text-[17px] font-bold text-white leading-snug">{a.nome}</p>
                              <p className="text-sm text-gray-400 mt-0.5 truncate">
                                {fornitoreName(a.fornitore_id) && <><Truck size={14} className="inline -mt-0.5" /> {fornitoreName(a.fornitore_id)}, </>}
                                minimo {fmtQ(a.soglia_minima)} {a.unita_misura}
                              </p>
                            </button>
                            <div className="text-right shrink-0">
                              <p className={`text-[26px] font-bold tabular-nums leading-none ${tono}`}>
                                {fmtQ(a.quantita)}<span className="text-[15px] font-medium text-gray-400 ml-1">{a.unita_misura}</span>
                              </p>
                              <p className={`text-sm font-semibold mt-1.5 ${level === 'ok' ? 'text-emerald-300' : tono}`}>
                                {level === 'ok' ? 'Ok' : level === 'basso' ? 'Sotto scorta' : 'Finito'}
                              </p>
                            </div>
                          </div>
                          <div className="h-1.5 mt-3 rounded-full bg-charcoal overflow-hidden">
                            <div className={`h-full rounded-full ${level === 'ok' ? 'bg-emerald-500' : level === 'basso' ? 'bg-amber-400' : 'bg-rose-500'}`} style={{ width: `${Math.max(pct, level === 'finito' ? 0 : 4)}%` }} />
                          </div>
                          <div className="flex items-center gap-2 mt-3">
                            <button onClick={() => void quickAdjust(a, -1)} disabled={a.quantita <= 0} aria-label={`Togli 1 ${a.unita_misura}`} className={`${btn} w-12 h-12 shrink-0 flex items-center justify-center`}><Minus size={20} /></button>
                            <button onClick={() => void quickAdjust(a, 1)} aria-label={`Aggiungi 1 ${a.unita_misura}`} className={`${btn} w-12 h-12 shrink-0 flex items-center justify-center`}><Plus size={20} /></button>
                            <button onClick={() => openMovimento(a, 'scarico')} className={`${btn} flex-1 h-12 text-base`}>Scarico</button>
                            <button onClick={() => openMovimento(a, 'carico')} className="flex-1 h-12 rounded-2xl bg-[#123B2E] text-[#6EE7B7] text-base font-bold active:scale-[0.97] transition">Carico</button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>
              ))
            )}
          </div>
        </>
      )}

      {/* ── Da ordinare ──────────────────────────────────────── */}
      {tab === 'ordini' && (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-6">
          <PortalePlanet />
          {loading ? (
            <p className="text-center text-gray-400 text-[15px] py-10">Caricamento…</p>
          ) : ordini.length === 0 ? (
            <Vuoto icona={<CheckCircle2 size={56} strokeWidth={1.5} className="text-emerald-400" />} titolo="Niente da ordinare" testo="Tutti gli articoli sono sopra la soglia minima." />
          ) : (
            <>
              <p className="text-[15px] text-gray-300 mb-3">Quanto serve per tornare al doppio della soglia minima, diviso per fornitore.</p>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 items-start">
                {ordini.map(g => (
                  <section key={g.fornitore} className={`${riquadro} overflow-hidden`}>
                    <header className="flex items-center justify-between gap-3 p-3.5 border-b border-surface-light">
                      <div className="min-w-0">
                        <p className="text-[17px] font-bold text-white truncate">{g.fornitore}</p>
                        <p className="text-sm text-gray-400">{g.righe.length} {g.righe.length === 1 ? 'articolo' : 'articoli'}</p>
                      </div>
                      <button onClick={() => void shareOrder(g)} className={`${btnOro} h-12 px-4 text-[15px] flex items-center gap-2 shrink-0`}><Share2 size={18} /> Invia lista</button>
                    </header>
                    <ul>
                      {g.righe.map(r => (
                        <li key={r.articolo.id} className="flex items-center justify-between gap-3 px-3.5 py-3 border-b border-surface-light last:border-0">
                          <div className="min-w-0">
                            <p className="text-base font-semibold text-white truncate">{r.articolo.nome}</p>
                            <p className="text-sm text-gray-400">Ora {fmtQ(r.articolo.quantita)} {r.articolo.unita_misura}, minimo {fmtQ(r.articolo.soglia_minima)}</p>
                          </div>
                          <p className="text-xl font-bold text-gold tabular-nums shrink-0">+{fmtQ(r.quantita)} <span className="text-[15px] text-gray-400 font-medium">{r.articolo.unita_misura}</span></p>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* ── Frigo ────────────────────────────────────────────── */}
      {tab === 'frigo' && (
        <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar pb-6">
          {loading ? (
            <p className="text-center text-gray-400 text-[15px] py-10">Caricamento…</p>
          ) : frigoArticoli.length === 0 ? (
            <Vuoto icona={<Snowflake size={56} strokeWidth={1.5} />} titolo="Nessuna bibita collegata" testo="Apri un articolo, collegalo a una bibita del menu e scrivi quante ne vuoi in frigo." />
          ) : (
            <>
              <div className="mb-3 p-3.5 min-h-[72px] bg-[#123449] rounded-[20px] flex items-center justify-between gap-3">
                <p className="text-base font-semibold text-[#7DD3FC]">
                  {frigoDaCaricare.length > 0 ? `${frigoDaCaricare.length} ${frigoDaCaricare.length === 1 ? 'bibita' : 'bibite'} da caricare, ${fmtQ(totaleDaCaricare)} pezzi` : 'Frigo completo'}
                </p>
                {frigoDaCaricare.length > 0 && (
                  <button onClick={caricaTutto} className="h-12 px-4 bg-[#7DD3FC] text-black rounded-2xl font-bold text-[15px] active:scale-[0.97] transition shrink-0">Carica tutto</button>
                )}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
                {frigoArticoli.map(a => {
                  const mancante = daCaricare(a);
                  const target = a.target_frigo || 0;
                  const pct = target > 0 ? Math.min(100, Math.round((a.quantita / target) * 100)) : 100;
                  return (
                    <div key={a.id} className={`rounded-[20px] border p-3.5 bg-surface ${mancante > 0 ? 'border-sky-500/40' : 'border-surface-light'}`}>
                      <div className="flex items-center gap-3">
                        <button onClick={() => openEditForm(a)} className="flex-1 min-w-0 min-h-[48px] text-left">
                          <p className="text-[17px] font-bold text-white truncate">{prodottoNome(a)}</p>
                          <p className="text-sm text-gray-400 flex items-center gap-1.5"><Link2 size={14} /> {prodotti.find(p => p.id === a.prodotto_id)?.categoria || a.nome}</p>
                        </button>
                        <p className={`text-[26px] font-bold tabular-nums shrink-0 ${mancante > 0 ? 'text-sky-300' : 'text-emerald-300'}`}>
                          {fmtQ(a.quantita)}<span className="text-base font-medium text-gray-400"> / {fmtQ(target)}</span>
                        </p>
                      </div>
                      <div className="h-1.5 mt-3 rounded-full bg-charcoal overflow-hidden">
                        <div className={`h-full rounded-full ${mancante > 0 ? 'bg-sky-400' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
                      </div>
                      <button
                        onClick={() => caricaFinoATarget(a)}
                        disabled={mancante <= 0}
                        className="w-full h-12 mt-3 rounded-2xl bg-[#123449] text-[#7DD3FC] font-bold text-base active:scale-[0.97] transition disabled:opacity-50"
                      >
                        {mancante > 0 ? `Carica ${fmtQ(mancante)}` : 'Al completo'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </>
          )}
        </div>
      )}

      {/* Articolo: nuovo o modifica */}
      {isFormOpen && (
        <Foglio
          centrato
          titolo={editingId ? 'Modifica articolo' : 'Nuovo articolo'}
          onChiudi={() => setIsFormOpen(false)}
          piede={<button onClick={handleSaveForm} className={`${btnOro} flex-1 h-14 text-[17px]`}>Salva</button>}
        >
          <Campo nome="Nome">
            <input type="text" value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} placeholder="es. Farina 00" className={campo} />
          </Campo>
          <Campo nome="Categoria">
            <input type="text" value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })} placeholder="es. Farine e Cereali" className={campo} />
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo nome={editingId ? 'Quantità' : 'Quantità iniziale'}>
              <input type="text" inputMode="decimal" value={form.quantita} onChange={e => setForm({ ...form, quantita: e.target.value })} placeholder="0" className={campo} />
            </Campo>
            <Campo nome="Unità">
              <select value={form.unita_misura} onChange={e => setForm({ ...form, unita_misura: e.target.value })} className={campo}>
                {UNITA_OPTIONS.map(u => <option key={u} value={u}>{u}</option>)}
              </select>
            </Campo>
            <Campo nome="Soglia minima">
              <input type="text" inputMode="decimal" value={form.soglia_minima} onChange={e => setForm({ ...form, soglia_minima: e.target.value })} placeholder="0" className={campo} />
            </Campo>
            <Campo nome="Costo unitario (€)">
              <input type="text" inputMode="decimal" value={form.costo_unitario} onChange={e => setForm({ ...form, costo_unitario: e.target.value })} placeholder="0,00" className={campo} />
            </Campo>
          </div>
          <Campo nome="Fornitore">
            <select value={form.fornitore_id} onChange={e => setForm({ ...form, fornitore_id: e.target.value })} className={campo}>
              <option value="">Nessuno</option>
              {fornitori.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}
            </select>
          </Campo>
          <Campo nome="Collega bibita o prodotto" nota="Le vendite scalano da sole la scorta di questo articolo.">
            <select value={form.prodotto_id} onChange={e => setForm({ ...form, prodotto_id: e.target.value })} className={campo}>
              <option value="">Nessuno</option>
              {prodotti.map(p => <option key={p.id} value={p.id}>{p.nome}{p.categoria ? ` (${p.categoria})` : ''}</option>)}
            </select>
          </Campo>
          <Campo nome="Pezzi nel frigo" nota="Quanti ne vuoi quando il frigo è pieno.">
            <input type="text" inputMode="decimal" value={form.target_frigo} onChange={e => setForm({ ...form, target_frigo: e.target.value })} placeholder="0" className={campo} />
          </Campo>
          <Campo nome="Note">
            <input type="text" value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} className={campo} />
          </Campo>
          <Campo nome="Codice a barre" gruppo>
            <div className="flex gap-2">
              <input type="text" aria-label="Codice a barre" value={form.codice_a_barre} onChange={e => setForm({ ...form, codice_a_barre: e.target.value })} placeholder="Inquadra o scrivi a mano" className={`${campo} flex-1 min-w-0`} />
              <button type="button" onClick={() => setScannerOpen(true)} aria-label="Inquadra il codice" className={`${btn} w-[52px] shrink-0 flex items-center justify-center`}><ScanBarcode size={21} /></button>
            </div>
          </Campo>
          {inModifica && (
            <button onClick={() => void handleDelete(inModifica)} className="h-12 mt-1 shrink-0 rounded-2xl bg-[#4A1717] text-[#FCA5A5] text-base font-bold flex items-center justify-center gap-2 active:scale-[0.97] transition">
              <Trash2 size={18} /> Elimina articolo
            </button>
          )}
        </Foglio>
      )}

      {/* Carico o scarico */}
      {movimentoTarget && (
        <Foglio
          centrato
          titolo={`${movimentoTipo === 'carico' ? 'Carico' : 'Scarico'}: ${movimentoTarget.nome}`}
          sotto={`Ora ce ne sono ${fmtQ(movimentoTarget.quantita)} ${movimentoTarget.unita_misura}`}
          onChiudi={() => setMovimentoTarget(null)}
          piede={(
            <button
              onClick={handleConfirmMovimento}
              disabled={!movimentoQty || parseFloat(movimentoQty.replace(',', '.')) <= 0}
              className={`flex-1 h-14 rounded-2xl text-[17px] font-bold text-black active:scale-[0.97] transition disabled:opacity-40 ${movimentoTipo === 'carico' ? 'bg-[#6EE7B7]' : 'bg-gold'}`}
            >
              Conferma {movimentoTipo}
            </button>
          )}
        >
          <p className="shrink-0 bg-charcoal rounded-2xl px-4 py-3 text-right text-4xl font-bold text-white tabular-nums">
            {movimentoQty.replace('.', ',') || '0'} <span className="text-lg font-medium text-gray-400">{movimentoTarget.unita_misura}</span>
          </p>
          <NumericKeypad value={movimentoQty} onChange={setMovimentoQty} className="shrink-0" />
          <input type="text" aria-label="Nota" value={movimentoNota} onChange={e => setMovimentoNota(e.target.value)} placeholder="Nota (opzionale)" className={campo} />
        </Foglio>
      )}

      {/* Storico */}
      {showStorico && (
        <Foglio centrato titolo="Storico movimenti" onChiudi={() => setShowStorico(false)}>
          {movimenti.length === 0 ? (
            <p className="text-center text-gray-400 text-[15px] py-10">Nessun movimento registrato</p>
          ) : (
            <ul className="shrink-0 rounded-[20px] bg-charcoal overflow-hidden">
              {movimenti.map(m => (
                <li key={m.id} className="px-4 py-3 flex items-center justify-between gap-3 border-b border-surface-light last:border-0">
                  <div className="min-w-0">
                    <p className="text-base font-semibold text-white truncate">{articoloName(m.articolo_id)}</p>
                    <p className="text-sm text-gray-400">
                      {[new Date(m.created_at).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), m.operatore, m.nota].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <span className={`shrink-0 text-lg font-bold tabular-nums ${m.tipo === 'carico' ? 'text-emerald-300' : 'text-rose-300'}`}>
                    {m.tipo === 'carico' ? '+' : '−'}{fmtQ(m.quantita)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Foglio>
      )}

      <BarcodeScanner
        isOpen={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScan={handleBarcodeScanned}
      />
    </div>
  );
}
