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
import { Printer, Trash2, Pencil, X, RefreshCw, BookOpen, Truck, History, Plus, Minus } from 'lucide-react';
import Foglio from './cameriere/Foglio';
import { Campo, Schede, Testata, Vuoto } from './gestione/Pezzi';
import { btnElimina, btnTesta, campo, riquadro, scelta } from './gestione/stile';
import { btn, btnOro } from './sala/ui';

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
  const [foglio, setFoglio] = useState<'ricetta' | 'fornitore' | null>(null);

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
    setFoglio(null);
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
    setFoglio('ricetta');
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
    setFoglio(null);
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
    setFoglio('fornitore');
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
    <div className="flex flex-col gap-4 text-white">
      {!isEmbedded && <Testata titolo="HACCP" sotto="Etichette e scadenze" onIndietro={() => navigate(-1)} />}

      <Schede
        attiva={subTab}
        onScegli={key => { setSubTab(key); if (key === 'scadenze') fetchStorico(); }}
        voci={[
          { id: 'stampa', nome: 'Stampa', icona: <Printer size={18} /> },
          { id: 'scadenze', nome: 'Scadenze', icona: <History size={18} />, numero: urgenti.length },
          { id: 'recipes', nome: 'Ricette', icona: <BookOpen size={18} /> },
          { id: 'fornitori', nome: 'Fornitori', icona: <Truck size={18} /> },
        ]}
      />

      {/* ── Stampa: rapide e scelta del prodotto ─────────────── */}
      {subTab === 'stampa' && !printProdottoId && (
        <>
          {scadOggi.length > 0 && (
            <button onClick={() => setSubTab('scadenze')} className="w-full min-h-[60px] px-4 py-3 rounded-[20px] bg-[#4A1717] text-[#FCA5A5] text-left text-base font-semibold flex items-center gap-3 active:scale-[0.99] transition">
              <History size={22} className="shrink-0" />
              <span>{scadOggi.length} {scadOggi.length === 1 ? 'etichetta scaduta o in scadenza oggi' : 'etichette scadute o in scadenza oggi'}: controlla</span>
            </button>
          )}

          <section>
            <h2 className="text-lg font-bold">Etichette rapide</h2>
            <p className="text-[15px] text-gray-400 mb-3">Un tocco e stampa nome, data e ora.</p>
            {quickButtons.length === 0 && <p className="text-[15px] text-gray-300 mb-3">Nessuna etichetta rapida: aggiungine una in fondo alla pagina.</p>}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
              {quickButtons.map(name => (
                <div key={name} className="relative">
                  <button
                    onClick={() => quickPrint(name)}
                    disabled={quickPrinting !== null}
                    className={`w-full h-full min-h-[104px] p-3.5 rounded-[20px] bg-[#43330D] text-left flex flex-col justify-between gap-3 active:scale-[0.97] transition disabled:opacity-50 ${quickPrinting === name ? 'animate-pulse' : ''}`}
                  >
                    <Printer size={24} className="text-[#FCD34D]" />
                    <span className="text-[17px] font-bold leading-tight text-white break-words">{name}{quickPrinting === name && <span className="block text-sm font-medium text-gray-300">Stampa in corso…</span>}</span>
                  </button>
                  <button
                    onClick={() => void removeQuickButton(name)}
                    disabled={savingQuick}
                    aria-label={`Elimina ${name}`}
                    className="absolute top-1.5 right-1.5 w-11 h-11 rounded-2xl text-gray-300 active:scale-90 transition flex items-center justify-center disabled:opacity-40"
                  >
                    <X size={20} />
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2 className="text-lg font-bold">Etichetta completa</h2>
            <p className="text-[15px] text-gray-400 mb-3">Con scadenza, ingredienti e allergeni. Scegli il prodotto.</p>
            {prodotti.length === 0 ? (
              <p className="text-[15px] text-gray-300">Nessun prodotto: crealo nella scheda Ricette.</p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                {prodotti.map(p => (
                  <button
                    key={p.id}
                    onClick={() => { setPrintProdottoId(p.id); setPrintLotto(generateLotto()); setPrintQuantity(1); }}
                    className={`${riquadro} min-h-[76px] p-3.5 text-left active:scale-[0.97] transition`}
                  >
                    <p className="text-[17px] font-bold leading-tight">{p.nome_prodotto}</p>
                    <p className="text-sm text-gray-400 mt-1">Scade in {p.giorni_scadenza} {p.giorni_scadenza === 1 ? 'giorno' : 'giorni'}</p>
                  </button>
                ))}
              </div>
            )}
          </section>

          <section className={`${riquadro} p-4`}>
            <Campo nome="Nuova etichetta rapida" gruppo>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Nuova etichetta rapida"
                  value={quickNewName}
                  onChange={e => setQuickNewName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') void addQuickButton(); }}
                  placeholder="es. Pomodorini"
                  className={`${campo} flex-1 min-w-0`}
                />
                <button onClick={() => void addQuickButton()} disabled={!quickNewName.trim() || savingQuick} className={`${btnOro} shrink-0 px-5 text-base`}>Aggiungi</button>
              </div>
            </Campo>
          </section>
        </>
      )}

      {/* ── Stampa: etichetta completa ───────────────────────── */}
      {subTab === 'stampa' && printProdottoId && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <div className={`${riquadro} p-4 flex flex-col gap-4`}>
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-[22px] font-bold leading-tight">{selectedProdotto?.nome_prodotto}</h2>
              <button onClick={() => setPrintProdottoId('')} className={`${btn} shrink-0 h-12 px-4 text-[15px]`}>Cambia</button>
            </div>

            {selectedProdotto && (
              <div className="bg-charcoal rounded-2xl p-4 grid grid-cols-2 gap-x-3 gap-y-3.5 text-base">
                <div>
                  <p className="text-sm text-gray-400">Preparato</p>
                  <p className="font-semibold">{formatDateTime(nowDate)}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-400">Scade</p>
                  <p className="font-bold text-amber-300 text-xl leading-tight">{scadDate ? formatDate(scadDate) : ''}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-sm text-gray-400">Allergeni</p>
                  <p className="font-semibold text-rose-300">{selectedProdotto.allergeni || '—'}</p>
                </div>
                <div className="col-span-2">
                  <p className="text-sm text-gray-400">Ingredienti</p>
                  <p className="text-gray-200">{selectedProdotto.ingredienti || '—'}</p>
                </div>
                {selectedProdotto.conservazione && (
                  <div className="col-span-2">
                    <p className="text-sm text-gray-400">Conservazione</p>
                    <p className="text-gray-200">{selectedProdotto.conservazione}</p>
                  </div>
                )}
              </div>
            )}

            <Campo nome="Lotto" gruppo>
              <div className="flex gap-2">
                <input type="text" aria-label="Lotto" value={printLotto} onChange={e => setPrintLotto(e.target.value)} placeholder="es. L.261226.K7P" className={`${campo} flex-1 min-w-0`} />
                <button onClick={() => setPrintLotto(generateLotto())} aria-label="Nuovo lotto" title="Nuovo lotto" className={`${btn} w-[52px] shrink-0 flex items-center justify-center`}><RefreshCw size={20} /></button>
              </div>
            </Campo>

            <Campo nome="Copie" gruppo>
              <div className="flex items-center gap-3">
                <button onClick={() => setPrintQuantity(q => Math.max(1, q - 1))} disabled={printQuantity <= 1} aria-label="Una copia in meno" className={`${btn} w-14 h-14 flex items-center justify-center`}><Minus size={22} /></button>
                <span className="flex-1 text-center text-3xl font-bold tabular-nums">{printQuantity}</span>
                <button onClick={() => setPrintQuantity(q => Math.min(20, q + 1))} disabled={printQuantity >= 20} aria-label="Una copia in più" className={`${btn} w-14 h-14 flex items-center justify-center`}><Plus size={22} /></button>
              </div>
            </Campo>

            <button onClick={handlePrint} disabled={isPrinting || !printProdottoId} className={`${btnOro} w-full h-14 text-[17px] flex items-center justify-center gap-2.5`}>
              <Printer size={21} />
              {isPrinting ? 'Stampa in corso…' : printQuantity > 1 ? `Stampa ${printQuantity} etichette` : 'Stampa etichetta'}
            </button>
          </div>

          <div className={`${riquadro} p-4 flex flex-col items-center overflow-hidden`}>
            <h2 className="self-start text-lg font-bold mb-3">Come uscirà</h2>
            <div className="w-[80mm] max-w-full bg-white text-black text-[10px] leading-tight font-mono rounded-sm overflow-hidden">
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

      {/* ── Scadenze ─────────────────────────────────────────── */}
      {subTab === 'scadenze' && (
        <>
          <div className="flex items-center gap-2">
            <div className="flex-1 min-w-0 flex gap-2 overflow-x-auto hide-scrollbar">
              {([['urgenti', `Da controllare${urgenti.length ? ` (${urgenti.length})` : ''}`], ['tutte', `Tutte (${storico.length})`]] as const).map(([k, l]) => (
                <button key={k} onClick={() => setScadFilter(k)} aria-pressed={scadFilter === k} className={scelta(scadFilter === k)}>{l}</button>
              ))}
            </div>
            <button onClick={fetchStorico} disabled={loadingStorico} aria-label="Aggiorna" title="Aggiorna" className={btnTesta}>
              <RefreshCw size={20} className={loadingStorico ? 'animate-spin' : ''} />
            </button>
          </div>
          {scadFilter === 'urgenti' && urgenti.length === 0 && storico.length > 0 && (
            <p className="py-10 text-center text-emerald-300 text-base font-semibold">Niente di scaduto o in scadenza tra oggi e domani.</p>
          )}
          {storico.length === 0 && !loadingStorico && (
            <Vuoto icona={<History size={52} strokeWidth={1.4} />} titolo="Nessuna etichetta stampata" testo="Le etichette complete compaiono qui dopo la stampa." />
          )}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {(scadFilter === 'urgenti' ? urgenti : ordinaPerScadenza(storico)).map(et => {
              const prod = prodotti.find(p => p.id === et.prodotto_id);
              // date locali YYYY-MM-DD: il giorno di scadenza è ancora valido fino a sera
              const stato = scadenzaStato(et.data_scadenza);
              const isScaduto = stato === 'scaduto';
              const isInScadenza = stato === 'oggi' || stato === 'domani';
              return (
                <div key={et.id} className={`rounded-[20px] border bg-surface p-4 ${isScaduto ? 'border-rose-500/50' : isInScadenza ? 'border-amber-500/40' : 'border-surface-light'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <h4 className="text-[17px] font-bold leading-snug min-w-0">{prod?.nome_prodotto || 'Prodotto eliminato'}</h4>
                    {isScaduto && <span className="shrink-0 text-sm font-bold bg-[#4A1717] text-[#FCA5A5] px-3 py-1 rounded-full">Scaduto</span>}
                    {isInScadenza && <span className="shrink-0 text-sm font-bold bg-[#43330D] text-[#FCD34D] px-3 py-1 rounded-full">{stato === 'oggi' ? 'Scade oggi' : 'Scade domani'}</span>}
                  </div>
                  <p className={`mt-1 text-base font-semibold ${isScaduto ? 'text-rose-300' : isInScadenza ? 'text-amber-300' : 'text-gray-200'}`}>
                    Scadenza {et.data_scadenza ? new Date(et.data_scadenza).toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—'}
                  </p>
                  <p className="mt-1 text-sm text-gray-400 flex flex-wrap gap-x-3">
                    <span>Preparato {et.data_preparazione ? new Date(et.data_preparazione).toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
                    <span className="font-mono text-gold">{et.lotto}</span>
                  </p>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ── Ricette ──────────────────────────────────────────── */}
      {subTab === 'recipes' && (
        <>
          <button onClick={() => { resetForm(); setFoglio('ricetta'); }} className={`${btnOro} h-14 px-5 text-[17px] flex items-center justify-center gap-2 sm:self-start`}><Plus size={21} /> Nuova ricetta</button>
          {prodotti.length === 0 && <Vuoto icona={<BookOpen size={52} strokeWidth={1.4} />} titolo="Nessuna ricetta" testo="Aggiungi le preparazioni: l’etichetta si compilerà da sola." />}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {prodotti.map(p => {
              const linkedFornitori = (prodottiFornitori[p.id] || []).map(fid => fornitori.find(f => f.id === fid)).filter(Boolean) as HaccpFornitore[];
              return (
                <div key={p.id} className={`${riquadro} p-4 flex items-start gap-3`}>
                  <div className="flex-1 min-w-0 text-[15px] text-gray-300">
                    <h4 className="text-[17px] font-bold text-white leading-snug">{p.nome_prodotto}</h4>
                    <p>Scade in <span className="font-semibold text-amber-300">{p.giorni_scadenza} {p.giorni_scadenza === 1 ? 'giorno' : 'giorni'}</span>{p.conservazione && `, ${p.conservazione}`}</p>
                    {p.allergeni && <p>Allergeni: <span className="font-semibold text-rose-300">{p.allergeni}</span></p>}
                    {p.ingredienti && <p className="text-gray-400 line-clamp-2">{p.ingredienti}</p>}
                    {linkedFornitori.length > 0 && <p className="text-gray-400 flex items-center gap-1.5"><Truck size={15} className="shrink-0" /> {linkedFornitori.map(f => f.nome).join(', ')}</p>}
                  </div>
                  <div className="flex gap-2 shrink-0">
                    <button onClick={() => editProdotto(p)} aria-label={`Modifica ${p.nome_prodotto}`} className={btnTesta}><Pencil size={19} /></button>
                    <button onClick={() => deleteProdotto(p.id)} aria-label={`Elimina ${p.nome_prodotto}`} className={btnElimina}><Trash2 size={19} /></button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {/* ── Fornitori ────────────────────────────────────────── */}
      {subTab === 'fornitori' && (
        <>
          <button onClick={() => { resetFornForm(); setFoglio('fornitore'); }} className={`${btnOro} h-14 px-5 text-[17px] flex items-center justify-center gap-2 sm:self-start`}><Plus size={21} /> Nuovo fornitore</button>
          {fornitori.length === 0 && <Vuoto icona={<Truck size={52} strokeWidth={1.4} />} titolo="Nessun fornitore" testo="Servono per le ricette e per la lista da ordinare in magazzino." />}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-2.5">
            {fornitori.map(f => (
              <div key={f.id} className={`${riquadro} p-4 flex items-start gap-3`}>
                <div className="flex-1 min-w-0 text-[15px] text-gray-300">
                  <h4 className="text-[17px] font-bold text-white leading-snug">{f.nome}</h4>
                  {f.telefono && <p><a href={`tel:${f.telefono.replace(/\s/g, '')}`} className="inline-flex items-center min-h-[44px] font-semibold text-gold">{f.telefono}</a></p>}
                  {f.partita_iva && <p>P. IVA {f.partita_iva}</p>}
                  {f.indirizzo && <p>{f.indirizzo}</p>}
                  {f.note && <p className="text-gray-400">{f.note}</p>}
                </div>
                <div className="flex gap-2 shrink-0">
                  <button onClick={() => editFornitore(f)} aria-label={`Modifica ${f.nome}`} className={btnTesta}><Pencil size={19} /></button>
                  <button onClick={() => deleteFornitore(f.id)} aria-label={`Elimina ${f.nome}`} className={btnElimina}><Trash2 size={19} /></button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {foglio === 'ricetta' && (
        <Foglio
          centrato
          titolo={editingId ? 'Modifica ricetta' : 'Nuova ricetta'}
          onChiudi={() => { setFoglio(null); resetForm(); }}
          piede={<button onClick={saveProdotto} className={`${btnOro} flex-1 h-14 text-[17px]`}>Salva ricetta</button>}
        >
          <Campo nome="Nome">
            <input type="text" value={formNome} onChange={e => setFormNome(e.target.value)} className={campo} placeholder="es. Acciughe sotto sale" />
          </Campo>
          <Campo nome="Ingredienti">
            <textarea value={formIngredienti} onChange={e => setFormIngredienti(e.target.value)} rows={3} className={`${campo} resize-none`} placeholder="es. Acciughe, Sale marino. Può contenere lische." />
          </Campo>
          <Campo nome="Allergeni">
            <input type="text" value={formAllergeni} onChange={e => setFormAllergeni(e.target.value)} className={campo} placeholder="es. Pesce, Latte" />
          </Campo>
          <div className="grid grid-cols-2 gap-3">
            <Campo nome="Giorni di durata">
              <input type="number" inputMode="numeric" min={1} value={formGiorni} onChange={e => setFormGiorni(Math.max(1, parseInt(e.target.value) || 1))} className={campo} />
            </Campo>
            <Campo nome="Conservazione">
              <input type="text" value={formConservazione} onChange={e => setFormConservazione(e.target.value)} className={campo} placeholder="es. Frigo 0/+6°C" />
            </Campo>
          </div>
          <Campo nome="Fornitori" gruppo>
            {fornitori.length === 0 ? (
              <p className="text-[15px] text-gray-400">Nessun fornitore: si aggiungono nella scheda Fornitori.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {fornitori.map(f => (
                  <button key={f.id} onClick={() => toggleFornitoreId(f.id)} aria-pressed={formFornitoriIds.includes(f.id)} className={scelta(formFornitoriIds.includes(f.id))}>{f.nome}</button>
                ))}
              </div>
            )}
          </Campo>
        </Foglio>
      )}

      {foglio === 'fornitore' && (
        <Foglio
          centrato
          titolo={fornEditId ? 'Modifica fornitore' : 'Nuovo fornitore'}
          onChiudi={() => { setFoglio(null); resetFornForm(); }}
          piede={<button onClick={saveFornitore} className={`${btnOro} flex-1 h-14 text-[17px]`}>Salva fornitore</button>}
        >
          <Campo nome="Nome">
            <input type="text" value={fNome} onChange={e => setFNome(e.target.value)} className={campo} placeholder="es. Agricola Rossi" />
          </Campo>
          <Campo nome="Telefono">
            <input type="tel" value={fTel} onChange={e => setFTel(e.target.value)} className={campo} placeholder="es. 333 1234567" />
          </Campo>
          <Campo nome="P. IVA">
            <input type="text" value={fPiva} onChange={e => setFPiva(e.target.value)} className={campo} placeholder="es. 01234567890" />
          </Campo>
          <Campo nome="Indirizzo">
            <input type="text" value={fInd} onChange={e => setFInd(e.target.value)} className={campo} placeholder="es. Via Roma 1, Milano" />
          </Campo>
          <Campo nome="Note">
            <textarea value={fNote} onChange={e => setFNote(e.target.value)} rows={2} className={`${campo} resize-none`} placeholder="es. Consegna il martedì" />
          </Campo>
        </Foglio>
      )}
    </div>
  );

  if (!isEmbedded) {
    return (
      <div className="min-h-screen bg-charcoal text-white font-sans">
        <div className="max-w-6xl mx-auto px-4 md:px-8 pt-4 pb-8">
          {content}
        </div>
      </div>
    );
  }

  return content;
}
