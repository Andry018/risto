import { useEffect, useState, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Tavolo, Reservation } from '../types/entities';
import { MOCK_TABLES } from '../lib/MockData';
import { ArrowRightLeft, BookOpen, List, Lock, Map as MapIcon, Pencil, Plus, ShoppingCart, Trash2, Unlock, X } from 'lucide-react';
import { useConfirm } from './ConfirmModal';
import { usePrompt } from './PromptModal';
import { useToast } from './Toast';
import { toLocalISODate } from '../lib/dateUtils';
import { newUniqueId } from '../lib/id';

import { SALE } from '../lib/salas';
import { STATO_TAVOLO, statoTavolo, minutiDa, nomeCorto, type StatoTavolo } from '../lib/tableStatus';
import { cambiaDivisione, divisionePossibile } from '../lib/tavoliDivisi';
import { syncManager } from '../lib/OfflineSync';
import { btnElimina, btnTesta, riquadro } from './gestione/stile';
import { Schede, Testata } from './gestione/Pezzi';
import { ApriTavolo, ConfiguraTavolo, ElencoPrenotazioni } from './mappa/Finestre';
import TavoloMappa from './mappa/TavoloMappa';
import FinestraPrenotazione from './prenotazioni/FinestraPrenotazione';
import { btn, btnOro } from './sala/ui';
import { confirmedFor, pickReservation, desiredTableState, syncTableReservationStatus } from '../lib/tableReservations';

const VISTE = [
  { id: 'MAP' as const, nome: 'Mappa', icona: <MapIcon size={18} /> },
  { id: 'LIST' as const, nome: 'Lista', icona: <List size={18} /> },
];

export default function TableMapView({ onSelectTable, freedTableIds, onNavigateHome }: { onSelectTable?: (id: string, name: string, status: string) => void; freedTableIds?: Set<string>; onNavigateHome?: () => void }) {
  const { confirm } = useConfirm();
  const { prompt } = usePrompt();
  const { addToast } = useToast();
  const [tavoli, setTavoli] = useState<Tavolo[]>([]);
  const [activeSala, setActiveSala] = useState<string>(SALE[0]);
  const [viewMode, setViewMode] = useState<'MAP' | 'LIST'>('MAP');
  const [editingTable, setEditingTable] = useState<Tavolo | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dragLocked, setDragLocked] = useState(true);
  /** "Sposta conto": in attesa che si tocchi il tavolo di partenza */
  const [pickTransfer, setPickTransfer] = useState(false);
  const [quickCoversModal, setQuickCoversModal] = useState<Tavolo | null>(null);
  const [isReservationsOpen, setIsReservationsOpen] = useState(false);
  const [transferTable, setTransferTable] = useState<Tavolo | null>(null);
  const [reservations, setReservations] = useState<Reservation[]>([]);
  /** Prenotazione aperta nella finestra: nuova, o modifica di `prenotazione` */
  const [modulo, setModulo] = useState<{ prenotazione?: Reservation; iniziale: Partial<Reservation> } | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [tableApertura, setTableApertura] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const mapRef = useRef<HTMLDivElement>(null);
  const pointerDownPos = useRef({ x: 0, y: 0 });
  const pointerDownTime = useRef(0);

  const updateTable = async (id: string, updates: Partial<Tavolo>) => {
    setTavoli(prev => prev.map(t => t.id === id ? { ...t, ...updates } : t));
    if (!IS_DEMO_MODE && supabase) {
      await supabase.from('tavoli').update(updates).eq('id', id);
    }
  };

  /** Salva la configurazione del tavolo. Se cambia il nome sposta anche i conti aperti: gli ordini sono
   *  legati al tavolo tramite `ordini.nome_cliente = tavoli.nome`, e senza questo il conto resterebbe
   *  orfano (il tavolo risulterebbe vuoto e l'ordine "in attesa" per sempre). */
  async function saveTableConfig(edited: Tavolo) {
    const nome = edited.nome.trim();
    if (!nome) { addToast({ type: 'error', title: 'Nome mancante', message: 'Dai un nome al tavolo.' }); return; }
    const dup = tavoli.find(t => t.id !== edited.id && t.nome.trim().toLowerCase() === nome.toLowerCase());
    if (dup) { addToast({ type: 'error', title: 'Nome già esistente', message: `Esiste già un tavolo chiamato "${nome}"` }); return; }
    const oldNome = tavoli.find(t => t.id === edited.id)?.nome;
    if (oldNome && oldNome !== nome && !IS_DEMO_MODE && supabase) {
      const { error } = await supabase.from('ordini').update({ nome_cliente: nome }).eq('nome_cliente', oldNome).eq('status', 'IN_ATTESA');
      if (error) {
        addToast({ type: 'error', title: 'Rinomina non riuscita', message: 'Impossibile spostare il conto aperto sul nuovo nome. Riprova.' });
        return;
      }
    }
    await updateTable(edited.id, { ...edited, nome });
    setEditingTable(null);
  }

  async function fetchTavoli() {
    if (IS_DEMO_MODE) {
      setTavoli(MOCK_TABLES);
      return;
    }
    if (!supabase) {
      return;
    }
    try {
      const { data, error } = await supabase.from('tavoli').select('*').order('nome', { ascending: true });
      if (error) {
        console.error('[TableMapView] Error fetching tables:', error.message, error.details || '');
        return;
      }
      if (data) {
        // Stato prenotato/libero riallineato alle prenotazioni confermate di oggi (anche più d'una per tavolo).
        // Se la lettura delle prenotazioni fallisce non si tocca nulla.
        let cleaned: Tavolo[] = data;
        const { data: resOggi, error: resErr } = await supabase
          .from('prenotazioni')
          .select('tavolo_id, ora, persone')
          .eq('data', toLocalISODate())
          .eq('status', 'CONFERMATA');
        if (!resErr && resOggi) {
          cleaned = [];
          for (const t of data as Tavolo[]) {
            const want = desiredTableState(t, resOggi.filter(r => r.tavolo_id === t.id));
            if (want) await syncManager.pushTableUpdate(t.id, want);
            cleaned.push(want ? { ...t, ...want } : t);
          }
        }
        setTavoli(cleaned);
        const aperturaMap: Record<string, string> = {};
        await Promise.all(cleaned.map(async (t) => {
          if (t.status === 'OCCUPATO') {
            try {
              const { data: ord, error: ordErr } = await supabase!
                .from('ordini')
                .select('created_at')
                .eq('nome_cliente', t.nome)
                .eq('status', 'IN_ATTESA')
                .order('created_at', { ascending: true })
                .limit(1)
                .maybeSingle();
              if (!ordErr && ord?.created_at) {
                aperturaMap[t.id] = ord.created_at;
              }
            } catch { /* skip */ }
          }
        }));
        setTableApertura(prev => ({ ...prev, ...aperturaMap }));
      }
    } catch (err) {
      console.error('[TableMapView] Exception during fetchTavoli:', err);
    }
  }

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);

  async function handleTransfer(from: Tavolo, to: Tavolo) {
     if (to.status !== 'LIBERO') {
       addToast({ type: 'warning', title: 'Trasferimento', message: 'Il tavolo di destinazione deve essere libero' });
       return;
     }
     if (!supabase) return;
     
     // Tutte le comande aperte del tavolo; se non ce ne sono (appena aperto) si spostano solo i coperti
     const { error } = await supabase
       .from('ordini')
       .update({ nome_cliente: to.nome })
       .eq('nome_cliente', from.nome)
       .eq('status', 'IN_ATTESA');
     if (error) {
       addToast({ type: 'error', title: 'Spostamento non riuscito', message: 'Controlla la connessione e riprova' });
       return;
     }
     await updateTable(to.id, { status: 'OCCUPATO', clienti: from.clienti, ...(from.allergie ? { allergie: from.allergie } : {}) });
     await updateTable(from.id, { status: 'LIBERO', clienti: 0 });
     setTransferTable(null);
     addToast({ type: 'success', title: 'Trasferito', message: `Conto spostato da ${from.nome} a ${to.nome}` });
   }

  const deleteTable = async (id: string) => {
    const intero = tavoli.find(t => t.id === id)?.nome_intero;
    if (intero) { addToast({ type: 'warning', title: 'Tavolo diviso', message: `Prima riunisci ${intero}, poi eliminalo.` }); return; }
    const ok = await confirm({ title: 'Elimina tavolo', message: 'Sei sicuro di voler eliminare questo tavolo?', destructive: true });
    if (!ok) return;
    if (!IS_DEMO_MODE && supabase) {
      await supabase.from('tavoli').delete().eq('id', id);
    }
    setTavoli(prev => prev.filter(t => t.id !== id));
  };

  const dividiTavolo = async (t: Tavolo) => {
    setQuickCoversModal(null);
    const r = await cambiaDivisione(t);
    await fetchTavoli();
    addToast({ type: r.ok ? 'success' : 'warning', title: !r.ok ? t.nome : t.nome_intero ? 'Tavoli riuniti' : 'Tavolo diviso', message: r.messaggio });
  };

  const addTable = async () => {
    if (!supabase) return;
    // Anche i nomi dei tavoli divisi: riunendoli tornano a esistere
    const existingNames = tavoli.flatMap(t => (t.nome_intero ? [t.nome, t.nome_intero] : [t.nome]));
    let suggest = 1;
    while (existingNames.includes(`Tavolo ${suggest}`)) suggest++;
    const name = await prompt({ title: 'Nuovo tavolo', message: 'Inserisci il nome del tavolo:', defaultValue: `Tavolo ${suggest}` });
    if (!name) return;
    if (existingNames.includes(name)) {
      addToast({ type: 'error', title: 'Nome già esistente', message: `Esiste già un tavolo chiamato "${name}"` });
      return;
    }
    const { data } = await supabase.from('tavoli').insert([{
      nome: name,
      x: 10,
      y: 10,
      clienti: 0,
      status: 'LIBERO',
      shape: 'SQUARE',
      sala: activeSala
    }]).select().single();
    if (data) setTavoli(prev => [...prev, data]);
  };

  async function fetchReservationsForDate() {
    if (IS_DEMO_MODE || !supabase) return;
    const today = toLocalISODate();
    const { data } = await supabase
      .from('prenotazioni')
      .select('*')
      .eq('data', today)
      .in('status', ['CONFERMATA', 'ARRIVATA'])
      .order('ora', { ascending: true });
    if (data) setReservations(data);
  }

  async function handleCheckIn(res: Reservation) {
    if (!supabase) return;
    await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', res.id);
    if (res.tavolo_id) {
      await supabase.from('tavoli').update({ status: 'OCCUPATO', clienti: res.persone }).eq('id', res.tavolo_id);
    }
    void fetchReservationsForDate();
    void fetchTavoli();
  }

  // Con più prenotazioni sullo stesso tavolo vale quella di adesso (o la prossima)
  const tableReservation = (tableId: string) => pickReservation(confirmedFor(reservations, tableId), new Date(now));
  const tableReservationCount = (tableId: string) => confirmedFor(reservations, tableId).length;

  function openReservationModal(table?: Tavolo) {
    const prenotazione = table && tableReservation(table.id);
    setModulo({
      prenotazione,
      iniziale: prenotazione
        ? { ...prenotazione, ora: prenotazione.ora?.slice(0, 5) }
        : { nome: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '', tavolo_id: table?.id },
    });
  }

  async function handleSaveReservation(dati: Partial<Reservation>) {
    if (!supabase || !dati.nome || !dati.data || !dati.ora) return;
    const vecchia = modulo?.prenotazione;
    const { error } = vecchia
      // tavolo_id esplicitamente null se tolto: un campo undefined non viene inviato e il tavolo resterebbe
      ? await supabase.from('prenotazioni').update({ ...dati, tavolo_id: dati.tavolo_id ?? null }).eq('id', vecchia.id)
      : await supabase.from('prenotazioni').insert([{ ...dati, id: newUniqueId() }]);
    if (error) { addToast({ type: 'error', title: 'Prenotazione non salvata', message: 'Controlla la connessione e riprova.' }); return; }
    await syncTableReservationStatus(vecchia?.tavolo_id, dati.tavolo_id);
    setModulo(null);
    void fetchReservationsForDate();
    void fetchTavoli();
  }

  async function handleDeleteReservation(res: Reservation) {
    if (!supabase) return;
    const ok = await confirm({ title: 'Elimina prenotazione', message: `Eliminare la prenotazione per ${res.nome}?`, destructive: true });
    if (!ok) return;
    await supabase.from('prenotazioni').delete().eq('id', res.id);
    await syncTableReservationStatus(res.tavolo_id);
    setModulo(null);
    void fetchReservationsForDate();
    void fetchTavoli();
  }

  const apriConto = (t: Tavolo) => {
    if (onSelectTable) onSelectTable(t.id, t.nome, 'OCCUPATO');
    else navigate(`/pos?tableId=${t.id}&tableName=${encodeURIComponent(t.nome)}`);
  };

  /** Apre il tavolo con i coperti scelti. `arrivati`: segna anche la sua prenotazione. */
  async function apriTavolo(t: Tavolo, coperti: number, arrivati: boolean) {
    const res = arrivati ? tableReservation(t.id) : undefined;
    await updateTable(t.id, { status: 'OCCUPATO', clienti: coperti });
    if (res && supabase) await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', res.id);
    setQuickCoversModal(null);
    apriConto(t);
  }

  function toccaTavolo(t: Tavolo) {
    if (transferTable) { void handleTransfer(transferTable, t); return; }
    if (pickTransfer) {
      if (t.status !== 'OCCUPATO') {
        addToast({ type: 'info', title: 'Sposta conto', message: `${t.nome} non ha un conto aperto` });
        return;
      }
      setTransferTable(t);
      setPickTransfer(false);
      return;
    }
    if (t.status === 'OCCUPATO') apriConto(t);
    else setQuickCoversModal(t);
  }

  useEffect(() => {
    void fetchTavoli();
    void fetchReservationsForDate();
    if (!IS_DEMO_MODE && supabase) {
      const sb = supabase;
      const tavoliChannel = sb.channel('public:tavoli-map')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'tavoli' }, () => void fetchTavoli())
        .subscribe();
      const prenotazioniChannel = sb.channel('public:prenotazioni-map')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'prenotazioni' }, () => void fetchReservationsForDate())
        .subscribe();
      return () => {
        sb.removeChannel(tavoliChannel);
        sb.removeChannel(prenotazioniChannel);
      };
    }
  }, []);

  const handlePointerDown = (id: string, e: React.PointerEvent) => {
    if (viewMode === 'LIST') return;
    pointerDownPos.current = { x: e.clientX, y: e.clientY };
    pointerDownTime.current = e.timeStamp;
    if (dragLocked) return;
    setDraggingId(id);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!draggingId || !mapRef.current) return;

    const mapRect = mapRef.current.getBoundingClientRect();
    const xPercent = Math.round(((e.clientX - mapRect.left) / mapRect.width) * 100);
    const yPercent = Math.round(((e.clientY - mapRect.top) / mapRect.height) * 100);

    // Constrain within bounds (allowing for shape size)
    const x = Math.max(0, Math.min(85, xPercent));
    const y = Math.max(0, Math.min(85, yPercent));

    // Local state only for smoothness
    setTavoli(prev => prev.map(t => t.id === draggingId ? { ...t, x, y } : t));
  };

  const handlePointerUp = async (e: React.PointerEvent) => {
    if (!draggingId) return;
    const table = tavoli.find(t => t.id === draggingId);
    if (table) {
      await updateTable(draggingId, { x: table.x, y: table.y });
    }
    setDraggingId(null);
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
  };

  const filteredTavoli = tavoli.filter(t => {
    const sala = (t.sala || 'Principale').toUpperCase();
    const active = activeSala.toUpperCase();
    const normalizedSala = sala === 'SALA' ? 'PRINCIPALE' : sala;
    const normalizedActive = active === 'SALA' ? 'PRINCIPALE' : active;
    return normalizedSala === normalizedActive;
  });

  const displayTavoli = useMemo(() =>
    filteredTavoli.map(t => freedTableIds?.has(t.id) ? { ...t, status: 'LIBERO' as Tavolo['status'] } : t),
    [filteredTavoli, freedTableIds]
  );

  const spostamento = !!transferTable || pickTransfer;
  const minuti = (t: Tavolo) => minutiDa(tableApertura[t.id], now);

  return (
    <div className="h-dvh bg-charcoal text-white p-3 sm:p-4 flex flex-col gap-3">
      <Testata titolo="Mappa tavoli" onIndietro={() => (onNavigateHome ? onNavigateHome() : navigate('/'))}>
        <button onClick={() => setIsReservationsOpen(true)} aria-label="Prenotazioni di oggi" className={`${btnTesta} sm:w-auto sm:px-4 gap-2 font-semibold`}><BookOpen size={20} /><span className="hidden sm:inline">Prenotazioni</span></button>
        <button onClick={() => void addTable()} aria-label="Aggiungi tavolo" className={`${btnOro} h-12 px-3.5 sm:px-4 flex items-center gap-1.5`}><Plus size={20} strokeWidth={2.8} /><span className="hidden sm:inline">Tavolo</span></button>
      </Testata>

      {spostamento ? (
        <div role="status" className="shrink-0 min-h-14 pl-4 pr-1 rounded-[20px] bg-sky-400 text-[#0B1A24] flex items-center gap-3">
          <ArrowRightLeft size={20} className="shrink-0" />
          <p className="flex-1 text-[17px] font-semibold leading-tight">{transferTable ? `Tocca il tavolo libero dove spostare ${transferTable.nome}` : 'Tocca il tavolo da spostare'}</p>
          <button onClick={() => { setTransferTable(null); setPickTransfer(false); }} aria-label="Annulla spostamento" className="w-12 h-12 shrink-0 rounded-2xl bg-black/15 flex items-center justify-center active:scale-90"><X size={20} /></button>
        </div>
      ) : (
        <div className="shrink-0 flex flex-col sm:flex-row gap-3">
          <div className="sm:flex-1 min-w-0"><Schede voci={SALE.map(s => ({ id: s as string, nome: s }))} attiva={activeSala} onScegli={setActiveSala} /></div>
          <div className="sm:w-64"><Schede voci={VISTE} attiva={viewMode} onScegli={setViewMode} /></div>
        </div>
      )}

      {viewMode === 'MAP' ? (
        <>
          <div
            ref={mapRef}
            onPointerMove={handlePointerMove}
            className={`relative flex-1 min-h-0 w-full max-w-[1600px] mx-auto touch-none rounded-[24px] bg-surface/50 border overflow-hidden ${dragLocked ? 'border-surface-light' : 'border-gold'}`}
            style={dragLocked ? undefined : { backgroundImage: 'radial-gradient(#3A3A3A 1.5px, transparent 0)', backgroundSize: '40px 40px' }}
          >
            {displayTavoli.map(t => (
              <TavoloMappa
                key={t.id} tavolo={t} mins={minuti(t)}
                prenotazione={tableReservation(t.id)} altre={Math.max(0, tableReservationCount(t.id) - 1)}
                scelto={transferTable?.id === t.id} trascinato={draggingId === t.id} modifica={!dragLocked}
                onPointerDown={e => handlePointerDown(t.id, e)} onPointerUp={e => void handlePointerUp(e)}
                onTocca={e => {
                  // Un tocco, non la fine di un trascinamento
                  const dist = Math.hypot(e.clientX - pointerDownPos.current.x, e.clientY - pointerDownPos.current.y);
                  if (dist < 10 && e.timeStamp - pointerDownTime.current < 500) toccaTavolo(t);
                }}
                onPrenotazione={() => openReservationModal(t)} onConfigura={() => setEditingTable(t)}
              />
            ))}
          </div>
          <div className="shrink-0 flex flex-wrap items-center gap-x-4 gap-y-2">
            {(Object.keys(STATO_TAVOLO) as StatoTavolo[]).map(k => (
              <span key={k} className="flex items-center gap-2 text-[15px] font-medium text-gray-300"><span className={`w-3 h-3 rounded-full ${STATO_TAVOLO[k].pieno}`} />{STATO_TAVOLO[k].label}</span>
            ))}
            <div className="ml-auto flex gap-2 max-sm:w-full">
              <button onClick={() => setPickTransfer(true)} className={`${btn} h-12 px-4 flex items-center justify-center gap-2 max-sm:flex-1`}><ArrowRightLeft size={18} /> Sposta conto</button>
              <button onClick={() => setDragLocked(!dragLocked)} aria-pressed={!dragLocked} className={`${dragLocked ? btn : btnOro} h-12 px-4 flex items-center justify-center gap-2 max-sm:flex-1`}>
                {dragLocked ? <><Lock size={18} /> Modifica mappa</> : <><Unlock size={18} /> Fine modifiche</>}
              </button>
            </div>
          </div>
        </>
      ) : (
        <ul className="flex-1 min-h-0 overflow-y-auto custom-scrollbar grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 content-start">
          {displayTavoli.map(t => {
            const stato = STATO_TAVOLO[statoTavolo(t, minuti(t))];
            const corto = nomeCorto(t.nome);
            return (
              <li key={t.id} className={`${riquadro} p-3 flex items-center gap-3`}>
                <span className={`w-14 h-14 shrink-0 rounded-2xl border-2 px-0.5 flex items-center justify-center font-bold overflow-hidden ${corto.length <= 3 ? 'text-2xl' : 'text-[13px] leading-tight text-center'} ${stato.box}`}>{corto}</span>
                <span className="flex-1 min-w-0">
                  <span className="block text-lg font-bold leading-tight break-words">{t.nome}</span>
                  <span className={`block text-[15px] font-medium ${stato.testo}`}>{stato.label}{t.clienti > 0 && `, ${t.clienti} coperti`}</span>
                </span>
                {onSelectTable && <button onClick={() => onSelectTable(t.id, t.nome, t.status)} aria-label={`Apri ${t.nome}`} className={btnTesta}>{t.status === 'LIBERO' ? <Plus size={20} /> : <ShoppingCart size={20} />}</button>}
                <button onClick={() => setEditingTable(t)} aria-label={`Configura ${t.nome}`} className={btnTesta}><Pencil size={19} /></button>
                <button onClick={() => void deleteTable(t.id)} aria-label={`Elimina ${t.nome}`} className={btnElimina}><Trash2 size={19} /></button>
              </li>
            );
          })}
        </ul>
      )}

      {quickCoversModal && (
        <ApriTavolo
          tavolo={quickCoversModal} prenotazione={tableReservation(quickCoversModal.id)}
          divisione={divisionePossibile(quickCoversModal)?.nome} onDividi={() => void dividiTavolo(quickCoversModal)}
          onApri={(coperti, arrivati) => void apriTavolo(quickCoversModal, coperti, arrivati)}
          onPrenotazione={() => { const t = quickCoversModal; setQuickCoversModal(null); openReservationModal(t); }}
          onChiudi={() => setQuickCoversModal(null)}
        />
      )}

      {editingTable && (
        <ConfiguraTavolo
          tavolo={editingTable} onSalva={t => void saveTableConfig(t)}
          onSposta={() => { setTransferTable(editingTable); setEditingTable(null); }}
          onElimina={() => { void deleteTable(editingTable.id); setEditingTable(null); }}
          onChiudi={() => setEditingTable(null)}
        />
      )}

      {isReservationsOpen && (
        <ElencoPrenotazioni
          prenotazioni={reservations} tavoli={tavoli}
          onNuova={() => { setIsReservationsOpen(false); openReservationModal(); }}
          onArrivati={r => void handleCheckIn(r)} onElimina={r => void handleDeleteReservation(r)}
          onChiudi={() => setIsReservationsOpen(false)}
        />
      )}

      {modulo && (
        <FinestraPrenotazione
          prenotazione={modulo.prenotazione} iniziale={modulo.iniziale} tavoli={tavoli} delGiorno={reservations} giorno={toLocalISODate()} conMappa
          onSalva={dati => void handleSaveReservation(dati)}
          onElimina={() => { if (modulo.prenotazione) void handleDeleteReservation(modulo.prenotazione); }}
          onChiudi={() => setModulo(null)}
        />
      )}
    </div>
  );
}
