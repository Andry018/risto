import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import { printLabelViaAgent, printQuickLabelViaAgent, type HaccpLabelData } from '../lib/lanPrint';
import { getPrintAgentUrl } from '../lib/printConfig';
import { useConfirm } from './ConfirmModal';
import { toLocalISODate } from '../lib/dateUtils';
import { scadenzaStato, isUrgente, ordinaPerScadenza } from '../lib/haccpScadenze';
import { caricaRapide, modificaRapide, rapideInLocale, unisciElenchi } from '../lib/etichetteRapide';
import { useToast } from './Toast';
import { QRCodeCanvas } from 'qrcode.react';
import { Save, Printer, Trash2, Edit2, X, Copy, Package, Truck, History, Plus, ArrowLeft } from 'lucide-react';

interface HaccpFornitore {
  id: string;
  nome: string;
  partita_iva: string;
  telefono: string;
  indirizzo: string;
  note: string;
}

interface HaccpProdotto {
  id: string;
  nome_prodotto: string;
  ingredienti: string;
  allergeni: string;
  giorni_scadenza: number;
  conservazione: string;
}

interface HaccpEtichetta {
  id: string;
  lotto: string;
  prodotto_id: string;
  data_preparazione: string;
  data_scadenza: string;
  created_at: string;
}

interface HaccpViewProps {
  isEmbedded: boolean;
}

type SubTab = 'stampa' | 'scadenze' | 'recipes' | 'fornitori';

function formatDate(date: Date): string {
  return date.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

function formatDateTime(date: Date): string {
  return `${formatDate(date)} - ${date.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}`;
}

function generateLotto(): string {
  const now = new Date();
  const giorno = String(now.getDate()).padStart(2, '0');
  const mese = String(now.getMonth() + 1).padStart(2, '0');
  const anno = String(now.getFullYear()).slice(2);
  const random = Math.random().toString(36).substring(2, 5).toUpperCase();
  return `L.${giorno}${mese}${anno}.${random}`;
}

export default function HaccpView({ isEmbedded }: HaccpViewProps) {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { addToast } = useToast();
  const [subTab, setSubTab] = useState<SubTab>('stampa');
  const [scadFilter, setScadFilter] = useState<'urgenti' | 'tutte'>('urgenti');
  const [prodotti, setProdotti] = useState<HaccpProdotto[]>([]);
  const [fornitori, setFornitori] = useState<HaccpFornitore[]>([]);
  const [prodottiFornitori, setProdottiFornitori] = useState<Record<string, string[]>>({});
  const [editingId, setEditingId] = useState<string | null>(null);

  const [formNome, setFormNome] = useState('');
  const [formIngredienti, setFormIngredienti] = useState('');
  const [formAllergeni, setFormAllergeni] = useState('');
  const [formGiorni, setFormGiorni] = useState(5);
  const [formConservazione, setFormConservazione] = useState('');
  const [formFornitoriIds, setFormFornitoriIds] = useState<string[]>([]);

  const [printProdottoId, setPrintProdottoId] = useState('');
  const [printLotto, setPrintLotto] = useState(generateLotto());
  const [printQuantity, setPrintQuantity] = useState(1);
  const [isPrinting, setIsPrinting] = useState(false);
  const [storico, setStorico] = useState<HaccpEtichetta[]>([]);
  const [loadingStorico, setLoadingStorico] = useState(false);

  // Quick label tab
  const [quickButtons, setQuickButtons] = useState<string[]>(rapideInLocale);
  const [savingQuick, setSavingQuick] = useState(false);
  const [quickNewName, setQuickNewName] = useState('');
  const [quickPrinting, setQuickPrinting] = useState<string | null>(null);

  const [fornEditId, setFornEditId] = useState<string | null>(null);
  const [fNome, setFNome] = useState('');
  const [fPiva, setFPiva] = useState('');
  const [fTel, setFTel] = useState('');
  const [fInd, setFInd] = useState('');
  const [fNote, setFNote] = useState('');

  const LOC_STORAGE_KEY = 'risto_haccp_prodotti';
  const LOC_LINKS_KEY = 'risto_haccp_prodotti_fornitori';

  const fetchProdotti = useCallback(async () => {
    if (IS_DEMO_MODE) {
      const stored = localStorage.getItem(LOC_STORAGE_KEY);
      setProdotti(stored ? JSON.parse(stored) : []);
      return;
    }
    if (!supabase) return;
    const { data } = await supabase.from('haccp_prodotti').select('*').order('nome_prodotto');
    if (data) setProdotti(data as unknown as HaccpProdotto[]);
  }, []);

  const fetchLinks = useCallback(async () => {
    if (IS_DEMO_MODE) {
      const stored = localStorage.getItem(LOC_LINKS_KEY);
      setProdottiFornitori(stored ? JSON.parse(stored) : {});
      return;
    }
    if (!supabase) return;
    const { data } = await supabase.from('haccp_prodotti_fornitori').select('*');
    if (data) {
      const map: Record<string, string[]> = {};
      for (const row of data) {
        const pid = row.prodotto_id as string;
        if (!map[pid]) map[pid] = [];
        map[pid].push(row.fornitore_id as string);
      }
      setProdottiFornitori(map);
    }
  }, []);

  const fetchFornitori = useCallback(async () => {
    if (IS_DEMO_MODE) {
      const stored = localStorage.getItem('risto_haccp_fornitori');
      setFornitori(stored ? JSON.parse(stored) : []);
      return;
    }
    if (!supabase) return;
    const { data } = await supabase.from('haccp_fornitori').select('*').order('nome');
    if (data) setFornitori(data as HaccpFornitore[]);
  }, []);

  const fetchStorico = useCallback(async () => {
    setLoadingStorico(true);
    try {
      if (IS_DEMO_MODE || !supabase) {
        const stored = localStorage.getItem('risto_haccp_etichette');
        const items: HaccpEtichetta[] = stored ? JSON.parse(stored) : [];
        setStorico(items.sort((a, b) => b.created_at.localeCompare(a.created_at)));
        return;
      }
      const { data } = await supabase
        .from('haccp_etichette')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (data) setStorico(data as HaccpEtichetta[]);
    } finally {
      setLoadingStorico(false);
    }
  }, []);

  // lo storico serve subito: le scadenze urgenti compaiono sulla scheda 'Scadenze'
  useEffect(() => { fetchProdotti(); fetchLinks(); fetchFornitori(); fetchStorico(); void caricaRapide().then(setQuickButtons); }, [fetchProdotti, fetchLinks, fetchFornitori, fetchStorico]);

  /* ~~~ RICETTE CRUD ~~~ */

  function resetForm() {
    setEditingId(null);
    setFormNome('');
    setFormIngredienti('');
    setFormAllergeni('');
    setFormGiorni(5);
    setFormConservazione('');
    setFormFornitoriIds([]);
  }

  function toggleFornitoreId(id: string) {
    setFormFornitoriIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  async function saveLinks(prodottoId: string, fornitoreIds: string[]) {
    if (IS_DEMO_MODE || !supabase) {
      const updated = { ...prodottiFornitori, [prodottoId]: fornitoreIds };
      setProdottiFornitori(updated);
      localStorage.setItem(LOC_LINKS_KEY, JSON.stringify(updated));
      return;
    }
    await supabase.from('haccp_prodotti_fornitori').delete().eq('prodotto_id', prodottoId);
    if (fornitoreIds.length > 0) {
      await supabase.from('haccp_prodotti_fornitori').insert(fornitoreIds.map(fid => ({ prodotto_id: prodottoId, fornitore_id: fid })));
    }
    await fetchLinks();
  }

  async function saveProdotto() {
    if (!formNome.trim()) { addToast({ type: 'error', title: 'Errore', message: 'Inserisci il nome del prodotto' }); return; }

    const payload = {
      nome_prodotto: formNome.trim(),
      ingredienti: formIngredienti.trim(),
      allergeni: formAllergeni.trim(),
      giorni_scadenza: formGiorni,
      conservazione: formConservazione.trim(),
    };

    if (IS_DEMO_MODE || !supabase) {
      if (editingId) {
        const updated = prodotti.map(p => p.id === editingId ? { ...p, ...payload } : p);
        setProdotti(updated);
        localStorage.setItem(LOC_STORAGE_KEY, JSON.stringify(updated));
        await saveLinks(editingId, formFornitoriIds);
      } else {
        const newId = crypto.randomUUID();
        const newItem: HaccpProdotto = { id: newId, ...payload };
        const updated = [...prodotti, newItem];
        setProdotti(updated);
        localStorage.setItem(LOC_STORAGE_KEY, JSON.stringify(updated));
        await saveLinks(newId, formFornitoriIds);
      }
    } else {
      if (editingId) {
        const { error } = await supabase.from('haccp_prodotti').update(payload).eq('id', editingId);
        if (error) { addToast({ type: 'error', title: 'Errore', message: 'Salvataggio ricetta fallito.' }); return; }
        await saveLinks(editingId, formFornitoriIds);
      } else {
        const { data, error } = await supabase.from('haccp_prodotti').insert([payload]).select('id').single();
        if (error) { addToast({ type: 'error', title: 'Errore', message: 'Salvataggio ricetta fallito.' }); return; }
        if (data) {
          await saveLinks(data.id, formFornitoriIds);
        }
      }
      await fetchProdotti();
    }

    resetForm();
    addToast({ type: 'success', title: editingId ? 'Ricetta aggiornata' : 'Ricetta salvata' });
  }

  async function deleteProdotto(id: string) {
    const ok = await confirm({ title: 'Elimina ricetta', message: 'Eliminare questa ricetta HACCP?', destructive: true });
    if (!ok) return;

    if (IS_DEMO_MODE || !supabase) {
      const updated = prodotti.filter(p => p.id !== id);
      setProdotti(updated);
      localStorage.setItem(LOC_STORAGE_KEY, JSON.stringify(updated));
      const links = { ...prodottiFornitori };
      delete links[id];
      setProdottiFornitori(links);
      localStorage.setItem(LOC_LINKS_KEY, JSON.stringify(links));
    } else {
      await supabase.from('haccp_prodotti_fornitori').delete().eq('prodotto_id', id);
      await supabase.from('haccp_prodotti').delete().eq('id', id);
      await fetchProdotti();
      await fetchLinks();
    }
    addToast({ type: 'success', title: 'Ricetta eliminata' });
  }

  function editProdotto(p: HaccpProdotto) {
    setEditingId(p.id);
    setFormNome(p.nome_prodotto);
    setFormIngredienti(p.ingredienti);
    setFormAllergeni(p.allergeni);
    setFormGiorni(p.giorni_scadenza);
    setFormConservazione(p.conservazione);
    setFormFornitoriIds(prodottiFornitori[p.id] || []);
    setSubTab('recipes');
  }

  /* ~~~ FORNITORI CRUD ~~~ */

  function resetFornForm() {
    setFornEditId(null);
    setFNome('');
    setFPiva('');
    setFTel('');
    setFInd('');
    setFNote('');
  }

  async function saveFornitore() {
    if (!fNome.trim()) { addToast({ type: 'error', title: 'Errore', message: 'Inserisci il nome del fornitore' }); return; }
    const payload = { nome: fNome.trim(), partita_iva: fPiva.trim(), telefono: fTel.trim(), indirizzo: fInd.trim(), note: fNote.trim() };

    if (IS_DEMO_MODE || !supabase) {
      let updated: HaccpFornitore[];
      if (fornEditId) {
        updated = fornitori.map(f => f.id === fornEditId ? { ...f, ...payload } : f);
      } else {
        updated = [...fornitori, { id: crypto.randomUUID(), ...payload }];
      }
      setFornitori(updated);
      localStorage.setItem('risto_haccp_fornitori', JSON.stringify(updated));
    } else {
      const { error } = fornEditId
        ? await supabase.from('haccp_fornitori').update(payload).eq('id', fornEditId)
        : await supabase.from('haccp_fornitori').insert([payload]);
      if (error) { addToast({ type: 'error', title: 'Errore', message: 'Salvataggio fornitore fallito.' }); return; }
      await fetchFornitori();
    }
    resetFornForm();
    addToast({ type: 'success', title: fornEditId ? 'Fornitore aggiornato' : 'Fornitore salvato' });
  }

  async function deleteFornitore(id: string) {
    const ok = await confirm({ title: 'Elimina fornitore', message: 'Eliminare questo fornitore?', destructive: true });
    if (!ok) return;

    if (IS_DEMO_MODE || !supabase) {
      const updated = fornitori.filter(f => f.id !== id);
      setFornitori(updated);
      localStorage.setItem('risto_haccp_fornitori', JSON.stringify(updated));
    } else {
      await supabase.from('haccp_fornitori').delete().eq('id', id);
      await fetchFornitori();
    }
    addToast({ type: 'success', title: 'Fornitore eliminato' });
  }

  function editFornitore(f: HaccpFornitore) {
    setFornEditId(f.id);
    setFNome(f.nome);
    setFPiva(f.partita_iva);
    setFTel(f.telefono);
    setFInd(f.indirizzo);
    setFNote(f.note);
    setSubTab('fornitori');
  }

  /* ~~~ STAMPA ~~~ */

  async function handlePrint() {
    if (!printProdottoId) { addToast({ type: 'error', title: 'Errore', message: 'Seleziona un prodotto' }); return; }
    const p = prodotti.find(x => x.id === printProdottoId);
    if (!p) return;

    setIsPrinting(true);
    try {
      const now = new Date();
      const scad = new Date(now);
      scad.setDate(scad.getDate() + p.giorni_scadenza);
      const lottoValue = printLotto.trim();

      const labelData: HaccpLabelData = {
        kind: 'haccp_label',
        nome_prodotto: p.nome_prodotto,
        ingredienti: p.ingredienti,
        allergeni: p.allergeni,
        data_scadenza: formatDate(scad),
        data_preparazione: formatDateTime(now),
        lotto: lottoValue || undefined,
        conservazione: p.conservazione || undefined,
      };

      const qty = Math.max(1, Math.min(20, printQuantity));
      for (let i = 0; i < qty; i++) {
        await printLabelViaAgent(labelData, getPrintAgentUrl());
      }

      // Save one record to storico (same lotto, printed N copies)
      const etichettaRecord = {
        lotto: lottoValue,
        prodotto_id: p.id,
        data_preparazione: now.toISOString(),
        data_scadenza: toLocalISODate(scad), // stessa data stampata sull'etichetta (non UTC)
      };
      if (IS_DEMO_MODE || !supabase) {
        const stored = JSON.parse(localStorage.getItem('risto_haccp_etichette') || '[]');
        stored.push({ id: crypto.randomUUID(), ...etichettaRecord, created_at: new Date().toISOString() });
        localStorage.setItem('risto_haccp_etichette', JSON.stringify(stored));
      } else {
        await supabase.from('haccp_etichette').insert([etichettaRecord]);
      }

      addToast({ type: 'success', title: `${qty > 1 ? qty + ' etichette stampate' : 'Etichetta stampata'}`, message: p.nome_prodotto });
      setPrintLotto(generateLotto());
    } catch (err) {
      addToast({ type: 'error', title: 'Errore stampa', message: String(err) });
    } finally {
      setIsPrinting(false);
    }
  }

  /** true se l'elenco comune è stato salvato */
  async function updateQuickButtons(cambia: (elenco: string[]) => string[]): Promise<boolean> {
    if (savingQuick) return false;
    setSavingQuick(true);
    const elenco = await modificaRapide(cambia);
    setSavingQuick(false);
    if (!elenco) {
      addToast({ type: 'error', title: 'Non salvato', message: 'Server non raggiungibile: riprova quando torna la rete.' });
      return false;
    }
    setQuickButtons(elenco);
    return true;
  }

  async function addQuickButton() {
    const name = quickNewName.trim();
    if (!name) return;
    if (await updateQuickButtons(elenco => unisciElenchi(elenco, [name]))) setQuickNewName('');
  }

  async function removeQuickButton(name: string) {
    const ok = await confirm({ title: 'Elimina pulsante', message: `Togliere "${name}" dalle etichette rapide? Sparisce da tutti i dispositivi.`, destructive: true });
    if (ok) await updateQuickButtons(elenco => elenco.filter(b => b !== name));
  }

  async function quickPrint(nome: string) {
    if (quickPrinting) return;
    setQuickPrinting(nome);
    try {
      await printQuickLabelViaAgent(nome, getPrintAgentUrl());
      addToast({ type: 'success', title: 'Etichetta stampata', message: nome });
    } catch (err) {
      addToast({ type: 'error', title: 'Errore stampa', message: String(err) });
    } finally {
      setQuickPrinting(null);
    }
  }

  const selectedProdotto = prodotti.find(x => x.id === printProdottoId);
  const urgenti = ordinaPerScadenza(storico.filter(et => isUrgente(scadenzaStato(et.data_scadenza))));
  const scadOggi = urgenti.filter(et => { const st = scadenzaStato(et.data_scadenza); return st === 'scaduto' || st === 'oggi'; });
  const nowDate = new Date();
  const scadDate = selectedProdotto ? new Date(nowDate.getTime() + selectedProdotto.giorni_scadenza * 86400000) : null;

  const content = (
    <div>
      {!isEmbedded && (
        <div className="flex items-center gap-3 mb-8">
          <button
            onClick={() => navigate(-1)}
            className="p-2.5 bg-surface border border-surface-light rounded-xl text-gray-400 hover:text-white transition-colors"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-black text-white uppercase tracking-tight">HACCP</h1>
            <p className="text-xs text-gray-500 mt-0.5">Etichette & Tracciabilità</p>
          </div>
        </div>
      )}

      {/* Schede: Stampa (rapide + etichette complete), Scadenze, Ricette, Fornitori */}
      <div className="flex gap-1 mb-5 p-1 rounded-2xl border border-surface-light bg-surface overflow-x-auto hide-scrollbar">
        {([['stampa', 'Stampa', Printer], ['scadenze', 'Scadenze', History], ['recipes', 'Ricette', Package], ['fornitori', 'Fornitori', Truck]] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            onClick={() => { setSubTab(key); if (key === 'scadenze') fetchStorico(); }}
            className={`flex-1 min-w-fit flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl font-bold text-sm whitespace-nowrap transition-all ${subTab === key ? 'bg-charcoal text-white shadow' : 'text-gray-400 hover:text-white'}`}
          >
            <Icon size={16} className="hidden sm:inline" /> {label}
            {key === 'scadenze' && urgenti.length > 0 && (
              <span className="min-w-5 h-5 px-1 rounded-full bg-rose-500 text-white text-[11px] font-black flex items-center justify-center">{urgenti.length}</span>
            )}
          </button>
        ))}
      </div>

      {/* Quick label tab */}
      {subTab === 'stampa' && !printProdottoId && (
        <div className="max-w-3xl">
          {scadOggi.length > 0 && (
            <button onClick={() => setSubTab('scadenze')} className="w-full mb-5 p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-left flex items-center gap-3 active:scale-[0.99]">
              <History size={20} className="text-rose-400 shrink-0" />
              <span className="text-sm font-bold text-rose-200">{scadOggi.length} {scadOggi.length === 1 ? 'etichetta scaduta o in scadenza oggi' : 'etichette scadute o in scadenza oggi'} · controlla</span>
            </button>
          )}
          <h3 className="text-xs font-bold text-gray-400 mb-2">Etichette rapide · un tocco e stampa</h3>
          {/* Quick buttons grid */}
          {quickButtons.length > 0 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-8">
              {quickButtons.map(name => (
                <div key={name} className="relative">
                  <button
                    onClick={() => quickPrint(name)}
                    disabled={quickPrinting !== null}
                    className={`w-full bg-surface border border-surface-light hover:border-gold/50 rounded-2xl p-5 text-left transition-all active:scale-[0.97] disabled:opacity-50 ${quickPrinting === name ? 'border-gold/60 animate-pulse' : ''}`}
                  >
                    <Printer size={18} className="text-gold mb-3" />
                    <p className="text-white font-black text-lg uppercase tracking-tight leading-tight">{name}</p>
                    <p className="text-gray-400 text-xs mt-1">
                      {quickPrinting === name ? 'Stampa...' : 'Tocca per stampare'}
                    </p>
                  </button>
                  <button
                    onClick={() => void removeQuickButton(name)}
                    disabled={savingQuick}
                    aria-label={`Elimina ${name}`}
                    className="absolute top-2 right-2 w-11 h-11 rounded-full bg-charcoal text-gray-400 hover:text-red-400 active:scale-90 transition-all flex items-center justify-center disabled:opacity-40"
                  >
                    <X size={18} />
                  </button>
                </div>
              ))}
            </div>
          )}

          {quickButtons.length === 0 && (
            <p className="text-sm text-gray-500 mb-6">Nessuna etichetta rapida: aggiungine una in fondo alla pagina.</p>
          )}

          <h3 className="text-xs font-bold text-gray-400 mb-2">Etichetta completa · scegli il prodotto</h3>
          {prodotti.length === 0 ? (
            <p className="text-sm text-gray-500 mb-6">Nessun prodotto: crealo nella scheda Ricette.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mb-8">
              {prodotti.map(p => (
                <button
                  key={p.id}
                  onClick={() => { setPrintProdottoId(p.id); setPrintLotto(generateLotto()); setPrintQuantity(1); }}
                  className="bg-surface border border-surface-light hover:border-gold/50 rounded-2xl p-3.5 text-left active:scale-[0.97] transition-all"
                >
                  <p className="text-white font-bold leading-tight">{p.nome_prodotto}</p>
                  <p className="text-xs text-gray-400 mt-1">Scade tra {p.giorni_scadenza} {p.giorni_scadenza === 1 ? 'giorno' : 'giorni'}</p>
                </button>
              ))}
            </div>
          )}

          {/* Add new button */}
          <div className={`bg-surface border border-surface-light rounded-2xl p-5`}>
            <p className="text-xs font-black text-gray-500 uppercase tracking-widest mb-3">Aggiungi pulsante</p>
            <div className="flex gap-3">
              <input
                type="text"
                value={quickNewName}
                onChange={e => setQuickNewName(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') void addQuickButton(); }}
                placeholder="es. Pomodorini, Ragù, Besciamella..."
                className="flex-1 min-w-0 bg-charcoal border border-surface-light rounded-xl p-3 text-white font-bold text-sm outline-none focus:border-gold transition-colors"
              />
              <button
                onClick={() => void addQuickButton()}
                disabled={!quickNewName.trim() || savingQuick}
                className="shrink-0 px-4 bg-gold hover:bg-gold-hover text-black font-black rounded-xl flex items-center gap-2 disabled:opacity-40 transition-all"
              >
                <Plus size={18} /> Aggiungi
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Print sub-tab */}
      {subTab === 'stampa' && printProdottoId && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          <div className={`bg-surface border border-surface-light rounded-[32px] p-8`}>
            <h3 className="text-xs font-bold text-gray-400 mb-2">Etichetta completa</h3>
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xl font-black text-white">{selectedProdotto?.nome_prodotto}</p>
                  <button onClick={() => setPrintProdottoId('')} className="shrink-0 px-3 py-2 rounded-xl border border-surface-light text-sm font-bold text-gray-300 hover:text-white">
                    Cambia
                  </button>
                </div>
              </div>

              {selectedProdotto && (
                <div className={`bg-charcoal rounded-2xl p-6 space-y-3`}>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Data preparazione</p>
                      <p className="text-white font-bold text-lg">{formatDateTime(nowDate)}</p>
                    </div>
                    <div>
                      <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Data scadenza</p>
                      <p className="text-amber-400 font-bold text-lg">{scadDate ? formatDate(scadDate) : ''}</p>
                    </div>
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Allergeni</p>
                    <p className="text-white font-bold">{selectedProdotto.allergeni || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Ingredienti</p>
                    <p className="text-gray-300 text-sm">{selectedProdotto.ingredienti || '—'}</p>
                  </div>
                  {selectedProdotto.conservazione && (
                    <div>
                      <p className="text-[10px] font-black text-gray-500 uppercase tracking-widest mb-1">Conservazione</p>
                      <p className="text-gray-300 text-sm">{selectedProdotto.conservazione}</p>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="text-xs font-black text-gray-400 tracking-widest uppercase mb-2 block">Lotto</label>
                <div className="flex gap-3">
                  <input
                    type="text"
                    value={printLotto}
                    onChange={e => setPrintLotto(e.target.value)}
                    className="flex-1 bg-charcoal border border-surface-light rounded-2xl p-4 text-white font-bold outline-none focus:border-gold transition-colors"
                    placeholder="L.shdg"
                  />
                  <button
                    onClick={() => setPrintLotto(generateLotto())}
                    className={`px-4 rounded-2xl font-bold text-xs border border-surface-light text-gray-400 hover:text-white transition-all`}
                  >
                    <Copy size={18} />
                  </button>
                </div>
              </div>

              <div>
                <label className="text-xs font-black text-gray-400 tracking-widest uppercase mb-2 block">Numero copie</label>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setPrintQuantity(q => Math.max(1, q - 1))}
                    className="w-12 h-12 rounded-2xl border border-surface-light text-white font-black text-xl hover:border-gold/40 transition-all"
                  >−</button>
                  <span className="flex-1 text-center text-white font-black text-2xl">{printQuantity}</span>
                  <button
                    onClick={() => setPrintQuantity(q => Math.min(20, q + 1))}
                    className="w-12 h-12 rounded-2xl border border-surface-light text-white font-black text-xl hover:border-gold/40 transition-all"
                  >+</button>
                </div>
              </div>

              <button
                onClick={handlePrint}
                disabled={isPrinting || !printProdottoId}
                className="w-full bg-gold hover:bg-gold-hover text-black font-black py-4 rounded-2xl flex items-center justify-center gap-3 transition-all active:scale-[0.98] disabled:opacity-40 disabled:pointer-events-none shadow-xl"
              >
                <Printer size={20} />
                {isPrinting ? 'Stampa in corso...' : printQuantity > 1 ? `STAMPA ${printQuantity} ETICHETTE` : 'STAMPA ETICHETTA'}
              </button>
            </div>
          </div>

          {/* Preview */}
          <div className={`bg-surface border border-surface-light rounded-[32px] p-6 flex flex-col items-center`}>
            <h3 className="text-xs font-black text-gray-500 uppercase tracking-widest mb-4">Anteprima Etichetta</h3>
            <div className="w-[80mm] bg-white text-black text-[10px] leading-tight font-mono shadow-2xl rounded-sm overflow-hidden">
              <div className="px-3 py-3 space-y-1 text-[9px]">
                <div className="flex justify-between items-start gap-2">
                  <p className="text-sm font-black uppercase tracking-tight leading-tight flex-1">
                    {selectedProdotto?.nome_prodotto || 'PRODOTTO'}
                  </p>
                  {printLotto && (
                    <QRCodeCanvas value={`${window.location.origin}/etichetta/${printLotto}`} size={52} bgColor="#ffffff" fgColor="#000000" level="M" className="shrink-0" />
                  )}
                </div>
                {selectedProdotto?.allergeni && (
                  <p><span className="font-black">Allergeni: </span>{selectedProdotto.allergeni}</p>
                )}
                {selectedProdotto?.ingredienti && (
                  <p className="leading-snug"><span className="font-black">INGREDIENTI: </span>{selectedProdotto.ingredienti}</p>
                )}
                {selectedProdotto?.conservazione && (
                  <p className="leading-snug"><span className="font-black">Conservazione: </span>{selectedProdotto.conservazione}</p>
                )}
                <div className="border-t border-dashed border-gray-400 my-1.5" />
                <div className="flex justify-between text-[8px]">
                  <div>
                    {selectedProdotto && <p><span className="font-black">Preparato il</span> {formatDateTime(nowDate)}</p>}
                    <p><span className="font-black">Scadenza</span> <span className="font-black text-[10px]">{scadDate ? formatDate(scadDate) : ''}</span></p>
                  </div>
                  {printLotto && (
                    <p className="font-black text-[8px]">Lotto: {printLotto}</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Recipes sub-tab */}
      {subTab === 'recipes' && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <div className={`xl:col-span-2 bg-surface border border-surface-light rounded-[32px] p-6 h-fit`}>
            <h3 className="text-lg font-black italic uppercase tracking-tighter text-white mb-6">
              {editingId ? 'Modifica Ricetta' : 'Nuova Ricetta'}
            </h3>
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Nome Prodotto *</label>
                <input type="text" value={formNome} onChange={e => setFormNome(e.target.value)} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" placeholder="es. Acciughe sotto sale" />
              </div>
              <div>
                <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Ingredienti</label>
                <textarea value={formIngredienti} onChange={e => setFormIngredienti(e.target.value)} rows={3} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors resize-none" placeholder="es. Acciughe, Sale marino. Può contenere lische." />
              </div>
              <div>
                <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Allergeni</label>
                <input type="text" value={formAllergeni} onChange={e => setFormAllergeni(e.target.value)} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" placeholder="es. Pesce, Latte" />
              </div>
              <div>
                <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Fornitori</label>
                {fornitori.length === 0 ? (
                  <p className="text-gray-500 text-xs italic">Nessun fornitore salvato. Vai alla sezione Fornitori per aggiungerne.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {fornitori.map(f => {
                      const checked = formFornitoriIds.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          onClick={() => toggleFornitoreId(f.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all ${checked ? 'bg-gold text-black' : 'bg-charcoal border border-surface-light text-gray-400 hover:text-white'}`}
                        >
                          {f.nome}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Scade tra (giorni)</label>
                  <input type="number" min={1} value={formGiorni} onChange={e => setFormGiorni(Math.max(1, parseInt(e.target.value) || 1))} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Conservazione</label>
                  <input type="text" value={formConservazione} onChange={e => setFormConservazione(e.target.value)} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" placeholder="es. Frigo 0/+6°C" />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={saveProdotto} className="flex-1 bg-gold hover:bg-gold-hover text-black font-black py-3.5 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg">
                  <Save size={18} /> {editingId ? 'AGGIORNA' : 'SALVA RICETTA'}
                </button>
                {editingId && (
                  <button onClick={resetForm} className="px-4 rounded-2xl border border-surface-light text-gray-400 hover:text-white font-bold text-xs transition-all">
                    <X size={18} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="xl:col-span-3 space-y-3">
            {prodotti.length === 0 && (
              <div className={`bg-surface border border-surface-light rounded-[32px] p-12 text-center`}>
                <Package size={40} className="mx-auto mb-4 text-gray-500" />
                <p className="text-gray-500 font-bold">Nessuna ricetta HACCP salvata.</p>
                <p className="text-gray-600 text-sm mt-1">Creane una usando il form a fianco.</p>
              </div>
            )}
            {prodotti.map(p => {
              const linkedFornitori = (prodottiFornitori[p.id] || []).map(fid => fornitori.find(f => f.id === fid)).filter(Boolean) as HaccpFornitore[];
              return (
                <div key={p.id} className={`bg-surface border border-surface-light rounded-[24px] p-5 flex items-start gap-4 hover:border-gold/30 transition-all group`}>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-white font-black italic text-lg uppercase tracking-tighter">{p.nome_prodotto}</h4>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs font-bold text-gray-500">
                      <span>Scade tra <span className="text-amber-400">{p.giorni_scadenza} giorni</span></span>
                      {p.allergeni && <span>Allergeni: <span className="text-red-400">{p.allergeni}</span></span>}
                    </div>
                    {linkedFornitori.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {linkedFornitori.map(f => (
                          <span key={f.id} className="text-[10px] bg-charcoal text-white font-bold px-2 py-0.5 rounded-full">{f.nome}</span>
                        ))}
                      </div>
                    )}
                    {p.ingredienti && <p className="text-gray-500 text-xs mt-1 line-clamp-1">{p.ingredienti}</p>}
                    {p.conservazione && <p className="text-gray-600 text-xs">{p.conservazione}</p>}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => editProdotto(p)} className={`p-2.5 bg-charcoal text-gray-500 hover:text-white rounded-xl transition-all`}>
                      <Edit2 size={16} />
                    </button>
                    <button onClick={() => deleteProdotto(p.id)} className="p-2.5 bg-charcoal text-gray-500 hover:text-red-400 rounded-xl transition-all">
                      <Trash2 size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Storico Etichette sub-tab */}
      {subTab === 'scadenze' && (
        <div>
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex gap-1.5">
              {([['urgenti', `Da controllare${urgenti.length ? ` (${urgenti.length})` : ''}`], ['tutte', `Tutte (${storico.length})`]] as const).map(([k, l]) => (
                <button key={k} onClick={() => setScadFilter(k)} className={`px-3.5 py-2 rounded-full text-sm font-bold border ${scadFilter === k ? 'bg-gold border-gold text-black' : 'bg-surface border-surface-light text-gray-300'}`}>{l}</button>
              ))}
            </div>
            <button
              onClick={fetchStorico}
              disabled={loadingStorico}
              className="text-xs font-bold text-gray-500 hover:text-white transition-all disabled:opacity-40"
            >
              {loadingStorico ? 'Caricamento...' : 'Aggiorna'}
            </button>
          </div>
          {scadFilter === 'urgenti' && urgenti.length === 0 && storico.length > 0 && (
            <p className="py-10 text-center text-emerald-400 font-bold">Nessuna etichetta scaduta o in scadenza tra oggi e domani.</p>
          )}
          {storico.length === 0 && !loadingStorico && (
            <div className={`bg-surface border border-surface-light rounded-[32px] p-12 text-center`}>
              <History size={40} className="mx-auto mb-4 text-gray-500" />
              <p className="text-gray-500 font-bold">Nessuna etichetta stampata.</p>
              <p className="text-gray-600 text-sm mt-1">Le etichette appaiono qui dopo la stampa.</p>
            </div>
          )}
          <div className="space-y-3">
            {(scadFilter === 'urgenti' ? urgenti : ordinaPerScadenza(storico)).map(et => {
              const prod = prodotti.find(p => p.id === et.prodotto_id);
              // date locali YYYY-MM-DD: il giorno di scadenza è ancora valido fino a sera
              const stato = scadenzaStato(et.data_scadenza);
              const isScaduto = stato === 'scaduto';
              const isInScadenza = stato === 'oggi' || stato === 'domani';
              return (
                <div key={et.id} className={`bg-surface border ${isScaduto ? 'border-rose-500/40' : isInScadenza ? 'border-amber-500/40' : 'border-surface-light'} rounded-[20px] p-4 flex items-start gap-4`}>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h4 className="text-white font-black text-base">{prod?.nome_prodotto || et.prodotto_id}</h4>
                      {isScaduto && <span className="text-[10px] font-black bg-rose-500/20 text-rose-400 px-2 py-0.5 rounded-full">SCADUTO</span>}
                      {isInScadenza && <span className="text-[10px] font-black bg-amber-500/20 text-amber-400 px-2 py-0.5 rounded-full">{stato === 'oggi' ? 'SCADE OGGI' : 'SCADE DOMANI'}</span>}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs font-bold text-gray-500">
                      <span className="font-mono text-gold text-[11px]">{et.lotto}</span>
                      <span>Prep: {et.data_preparazione ? new Date(et.data_preparazione).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                      <span className={isScaduto ? 'text-rose-400' : isInScadenza ? 'text-amber-400' : ''}>
                        Scad: {et.data_scadenza ? new Date(et.data_scadenza).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—'}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Fornitori sub-tab */}
      {subTab === 'fornitori' && (
        <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
          <div className={`xl:col-span-2 bg-surface border border-surface-light rounded-[32px] p-6 h-fit`}>
            <h3 className="text-lg font-black italic uppercase tracking-tighter text-white mb-6">
              {fornEditId ? 'Modifica Fornitore' : 'Nuovo Fornitore'}
            </h3>
            <div className="space-y-4">
              <div>
                <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Nome *</label>
                <input type="text" value={fNome} onChange={e => setFNome(e.target.value)} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" placeholder="es. Agricola Rossi" />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">P. IVA</label>
                  <input type="text" value={fPiva} onChange={e => setFPiva(e.target.value)} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" placeholder="IT01234567890" />
                </div>
                <div>
                  <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Telefono</label>
                  <input type="text" value={fTel} onChange={e => setFTel(e.target.value)} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" placeholder="+39 333 1234567" />
                </div>
              </div>
              <div>
                <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Indirizzo</label>
                <input type="text" value={fInd} onChange={e => setFInd(e.target.value)} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors" placeholder="es. Via Roma 1, Milano" />
              </div>
              <div>
                <label className="text-[10px] font-black text-gray-400 tracking-widest uppercase mb-1.5 block">Note</label>
                <textarea value={fNote} onChange={e => setFNote(e.target.value)} rows={2} className="w-full bg-charcoal border border-surface-light rounded-2xl p-3.5 text-white font-bold text-sm outline-none focus:border-gold transition-colors resize-none" placeholder="es. Prodotti biologici certificati" />
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={saveFornitore} className="flex-1 bg-gold hover:bg-gold-hover text-black font-black py-3.5 rounded-2xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg">
                  <Save size={18} /> {fornEditId ? 'AGGIORNA' : 'SALVA FORNITORE'}
                </button>
                {fornEditId && (
                  <button onClick={resetFornForm} className="px-4 rounded-2xl border border-surface-light text-gray-400 hover:text-white font-bold text-xs transition-all">
                    <X size={18} />
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="xl:col-span-3 space-y-3">
            {fornitori.length === 0 && (
              <div className={`bg-surface border border-surface-light rounded-[32px] p-12 text-center`}>
                <Truck size={40} className="mx-auto mb-4 text-gray-500" />
                <p className="text-gray-500 font-bold">Nessun fornitore salvato.</p>
                <p className="text-gray-600 text-sm mt-1">Aggiungi un fornitore usando il form a fianco.</p>
              </div>
            )}
            {fornitori.map(f => (
              <div key={f.id} className={`bg-surface border border-surface-light rounded-[24px] p-5 flex items-start gap-4 hover:border-gold/30 transition-all group`}>
                <div className="flex-1 min-w-0">
                  <h4 className="text-white font-black italic text-lg uppercase tracking-tighter">{f.nome}</h4>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1 text-xs font-bold text-gray-500">
                    {f.partita_iva && <span>P.IVA: {f.partita_iva}</span>}
                    {f.telefono && <span>Tel: {f.telefono}</span>}
                    {f.indirizzo && <span>{f.indirizzo}</span>}
                  </div>
                  {f.note && <p className="text-gray-500 text-xs mt-1">{f.note}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => editFornitore(f)} className={`p-2.5 bg-charcoal text-gray-500 hover:text-white rounded-xl transition-all`}>
                    <Edit2 size={16} />
                  </button>
                  <button onClick={() => deleteFornitore(f.id)} className="p-2.5 bg-charcoal text-gray-500 hover:text-red-400 rounded-xl transition-all">
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );

  if (!isEmbedded) {
    return (
      <div className="min-h-screen bg-charcoal text-white font-sans">
        <div className="max-w-6xl mx-auto px-4 md:px-8 py-6">
          {content}
        </div>
      </div>
    );
  }

  return content;
}
