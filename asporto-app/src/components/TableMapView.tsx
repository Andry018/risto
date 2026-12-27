import { useEffect, useState, useRef, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Tavolo, Reservation } from '../types/entities';
import { MOCK_TABLES } from '../lib/MockData';
import { Map as MapIcon, List, Edit2, Users, Save, X, Plus, Trash2, ShoppingCart, LayoutDashboard, BookOpen, Minus, MapPin, CheckCircle2, Lock, Unlock, AlertTriangle, ArrowRightLeft } from 'lucide-react';
import { useConfirm } from './ConfirmModal';
import { usePrompt } from './PromptModal';
import { useToast } from './Toast';
import { toLocalISODate } from '../lib/dateUtils';

import { SALE } from '../lib/salas';
import { STATO_TAVOLO, statoTavolo, minutiDa, durataBreve, nomeCorto, type StatoTavolo } from '../lib/tableStatus';
import { cambiaDivisione, divisionePossibile } from '../lib/tavoliDivisi';
import { syncManager } from '../lib/OfflineSync';
import { confirmedFor, pickReservation, desiredTableState, syncTableReservationStatus } from '../lib/tableReservations';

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
  const [reservationModal, setReservationModal] = useState<{ table?: Tavolo; reservation?: Reservation; open: boolean }>({ open: false });
  const [resForm, setResForm] = useState<Partial<Reservation>>({ nome: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '' });
  const [now, setNow] = useState(Date.now());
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
    } catch (err: any) {
      console.error('[TableMapView] Exception during fetchTavoli:', err.message || err);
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

  function openReservationModal(table: Tavolo) {
    const existing = tableReservation(table.id);
    if (existing) {
      setResForm({ ...existing });
      setReservationModal({ open: true, table, reservation: existing });
    } else {
      setResForm({ nome: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '', tavolo_id: table.id });
      setReservationModal({ open: true, table, reservation: undefined });
    }
  }

  function openNewReservationModal() {
    setResForm({ nome: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '' });
    setReservationModal({ open: true, reservation: undefined });
  }

  async function handleSaveReservation() {
    if (!supabase || !resForm.nome || !resForm.data || !resForm.ora) return;
    const payload = { ...resForm };
    if (!payload.tavolo_id) delete payload.tavolo_id;
    if (reservationModal.reservation) {
      const oldRes = reservationModal.reservation;
      await supabase.from('prenotazioni').update(payload).eq('id', oldRes.id);
      await syncTableReservationStatus(oldRes.tavolo_id, payload.tavolo_id);
    } else {
      await supabase.from('prenotazioni').insert([payload]);
      await syncTableReservationStatus(payload.tavolo_id);
    }
    setReservationModal({ open: false });
    void fetchReservationsForDate();
    void fetchTavoli();
  }

  async function handleDeleteReservation() {
    if (!supabase || !reservationModal.reservation) return;
    const ok = await confirm({ title: 'Elimina prenotazione', message: `Eliminare la prenotazione per ${reservationModal.reservation.nome}?`, destructive: true });
    if (!ok) return;
    await supabase.from('prenotazioni').delete().eq('id', reservationModal.reservation.id);
    await syncTableReservationStatus(reservationModal.reservation.tavolo_id);
    setReservationModal({ open: false });
    void fetchReservationsForDate();
    void fetchTavoli();
  }

  async function handleDeleteReservationById(res: Reservation) {
    if (!supabase) return;
    const ok = await confirm({ title: 'Elimina prenotazione', message: `Eliminare la prenotazione per ${res.nome}?`, destructive: true });
    if (!ok) return;
    await supabase.from('prenotazioni').delete().eq('id', res.id);
    await syncTableReservationStatus(res.tavolo_id);
    void fetchReservationsForDate();
    void fetchTavoli();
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

  return (
    <div className="h-dvh min-h-0 flex flex-col bg-charcoal text-white overflow-hidden p-3 sm:p-5">

      {/* View Header & Toggles */}
      <header className="flex flex-col gap-3 lg:flex-row lg:justify-between lg:items-start shrink-0 mb-2 sm:mb-3 lg:mb-4">
        <div className="flex gap-3">
          {onNavigateHome ? (
            <button onClick={onNavigateHome} className="p-2.5 bg-surface border border-surface-light rounded-xl text-gray-500 hover:text-white transition-all shadow-xl lg:p-3">
               <LayoutDashboard className="w-5 h-5 lg:w-6 lg:h-6" />
            </button>
          ) : (
            <Link to="/" className="p-2.5 bg-surface border border-surface-light rounded-xl text-gray-500 hover:text-white transition-all shadow-xl lg:p-3">
               <LayoutDashboard className="w-5 h-5 lg:w-6 lg:h-6" />
            </Link>
          )}
          <div>
            <h2 className="text-xs lg:text-sm text-gray-400 font-bold tracking-widest uppercase">Gestione Sala</h2>
            <h1 className="text-2xl font-black text-white mt-0.5 whitespace-nowrap">Mappa tavoli</h1>
          </div>
        </div>

        {/* Sala Selector Tabs */}
        <div className="flex items-center gap-1.5 bg-surface p-1 rounded-xl lg:rounded-2xl border border-surface-light shadow-xl lg:shadow-none">
          {SALE.map(sala => (
            <button
              key={sala}
              onClick={() => setActiveSala(sala)}
              className={`min-h-11 px-4 lg:px-3 xl:px-4 rounded-lg lg:rounded-xl font-bold text-sm transition-all ${activeSala === sala ? 'bg-charcoal text-gold border border-gold/20 shadow-lg' : 'text-gray-300 hover:text-white'}`}
            >
              {sala}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 lg:gap-3 bg-surface p-1 lg:p-1.5 rounded-xl lg:rounded-2xl border border-surface-light shadow-xl lg:shadow-none w-full lg:w-auto justify-center lg:justify-end">
          <button
            onClick={() => setViewMode('MAP')}
            aria-label="Vista mappa"
            className={`flex items-center gap-1.5 min-h-11 px-4 rounded-lg lg:rounded-xl font-bold text-xs lg:text-sm transition-all ${viewMode === 'MAP' ? 'bg-gold text-black' : 'text-gray-400 hover:text-white'}`}
          >
            <MapIcon className="w-4 h-4 lg:w-4.5 lg:h-4.5" /> <span className="hidden sm:inline lg:hidden xl:inline">Mappa</span>
          </button>
          <button
            onClick={() => setViewMode('LIST')}
            aria-label="Vista lista"
            className={`flex items-center gap-1.5 min-h-11 px-4 rounded-lg lg:rounded-xl font-bold text-xs lg:text-sm transition-all ${viewMode === 'LIST' ? 'bg-gold text-black' : 'text-gray-400 hover:text-white'}`}
          >
            <List className="w-4 h-4 lg:w-4.5 lg:h-4.5" /> <span className="hidden sm:inline lg:hidden xl:inline">Lista</span>
          </button>
          <div className="hidden lg:block w-px h-6 lg:h-8 bg-surface-light mx-1" />
          <button
            onClick={() => setIsReservationsOpen(true)}
            className="flex items-center gap-1.5 min-h-11 px-3 lg:px-4 bg-surface border border-surface-light text-gold rounded-lg lg:rounded-xl font-bold text-xs lg:text-sm transition-all shadow-lg active:scale-95"
          >
            <BookOpen className="w-4 h-4 lg:w-4.5 lg:h-4.5" /> <span className="hidden sm:inline lg:max-[1100px]:hidden">Prenotazioni</span>
          </button>
          <button
            onClick={addTable}
            className="flex items-center gap-1.5 min-h-11 px-3 lg:px-4 bg-emerald-500 hover:bg-emerald-600 text-white rounded-lg lg:rounded-xl font-bold text-xs lg:text-sm transition-all shadow-lg active:scale-95"
          >
            <Plus className="w-4 h-4 lg:w-4.5 lg:h-4.5" /> <span className="hidden sm:inline">Aggiungi</span>
          </button>
        </div>
      </header>

      {/* Transfer Mode Indicator */}
      {(transferTable || pickTransfer) && (
        <div className="fixed top-24 left-1/2 -translate-x-1/2 z-[110] bg-blue-600 text-white px-8 py-4 rounded-3xl shadow-2xl flex items-center gap-6">
           <div className="flex flex-col">
              <span className="text-[12px] font-black uppercase tracking-widest opacity-70">Modalità Spostamento</span>
              <span className="text-sm font-bold">{transferTable ? `Tocca il tavolo libero dove spostare ${transferTable.nome}` : 'Tocca il tavolo da spostare'}</span>
           </div>
           <button 
             onClick={() => { setTransferTable(null); setPickTransfer(false); }}
             aria-label="Annulla spostamento"
             className="bg-white/20 hover:bg-white/30 w-11 h-11 flex items-center justify-center rounded-xl transition-all"
           >
             <X size={20} />
           </button>
        </div>
      )}

      {/* Main View Area — adatta al viewport tablet senza doppio scroll */}
      <div className="flex-1 min-h-0 relative bg-surface/50 rounded-[24px] lg:rounded-[40px] border border-surface-light overflow-hidden shadow-inner flex flex-col">
        
        {viewMode === 'MAP' ? (
          <div className="flex-1 min-h-0 flex items-center justify-center p-2 sm:p-4 overflow-hidden">
            <div 
              ref={mapRef}
              onPointerMove={handlePointerMove}
              className="relative touch-none shadow-2xl rounded-[16px] sm:rounded-[20px] bg-charcoal/50 w-full max-w-[1600px] aspect-[12/7]"
              style={{ 
                maxHeight: '100%',
                backgroundImage: 'radial-gradient(#2A2A2A 1.5px, transparent 0)',
                backgroundSize: '40px 40px',
                border: '1px solid rgba(207, 160, 85, 0.1)'
              }}
            >
              {displayTavoli.map(tavolo => {
                const mins = minutiDa(tableApertura[tavolo.id], now);
                const stato = statoTavolo(tavolo, mins);
                return (
                <div
                  key={tavolo.id}
                  onPointerDown={(e) => handlePointerDown(tavolo.id, e)}
                  onPointerUp={handlePointerUp}
                  className={`absolute transition-transform duration-75 select-none ${tavolo.shape === 'RECTANGLE' ? 'w-[17.4%] max-w-48 aspect-[2/1]' : 'w-[8.7%] max-w-24 aspect-square'} ${draggingId === tavolo.id ? 'scale-105 z-50 cursor-grabbing' : dragLocked ? 'cursor-pointer z-10' : 'cursor-grab z-10'}`}
                  style={{ 
                    left: `${tavolo.x}%`, 
                    top: `${tavolo.y}%`,
                    touchAction: 'none'
                  }}
                >
                  <div 
                    onClick={(e) => {
                      e.stopPropagation();
                      // Only open modal if it was a quick click, not a significant drag
                      const dist = Math.sqrt(
                        Math.pow(e.clientX - pointerDownPos.current.x, 2) + 
                        Math.pow(e.clientY - pointerDownPos.current.y, 2)
                      );
                      const duration = e.timeStamp - pointerDownTime.current;
                      if (dist < 10 && duration < 500) {
                          if (transferTable) {
                            handleTransfer(transferTable, tavolo);
                            return;
                          }
                          if (pickTransfer) {
                            if (tavolo.status !== 'OCCUPATO') {
                              addToast({ type: 'info', title: 'Sposta conto', message: `${tavolo.nome} non ha un conto aperto` });
                              return;
                            }
                            setTransferTable(tavolo);
                            setPickTransfer(false);
                            return;
                          }
                          if (tavolo.status === 'OCCUPATO') {
                           if (onSelectTable) onSelectTable(tavolo.id, tavolo.nome, tavolo.status);
                           else navigate(`/pos?tableId=${tavolo.id}&tableName=${encodeURIComponent(tavolo.nome)}`);
                         } else {
                           setQuickCoversModal(tavolo);
                         }
                      }
                    }}
                    className={`group relative w-full h-full overflow-visible
                      ${tavolo.shape === 'ROUND' ? 'rounded-full' : 'rounded-2xl'}
                      ${STATO_TAVOLO[stato].box}
                      flex flex-col items-center justify-center px-1 shadow-2xl border-2 transition-all
                      ${transferTable?.id === tavolo.id ? 'ring-4 ring-blue-500 animate-pulse' : ''}
                      active:scale-95
                    `}
                  >
                    <div className={`max-w-full truncate font-black text-white leading-none ${nomeCorto(tavolo.nome).length <= 3 ? 'text-3xl' : 'text-base'}`}>
                      {nomeCorto(tavolo.nome)}
                    </div>
                    {tavolo.status === 'OCCUPATO' && (
                      <div className={`mt-1 flex items-center gap-1 text-[12px] font-bold leading-none tabular-nums whitespace-nowrap ${STATO_TAVOLO[stato].testo}`}>
                        <Users size={12} className="max-xl:hidden" /> {tavolo.clienti}{mins !== null && <> · {durataBreve(mins)}</>}
                      </div>
                    )}
                    {tavolo.status === 'PRENOTATO' && tableReservation(tavolo.id) && (
                      <div className="mt-1 max-w-full text-center text-[12px] font-bold leading-tight text-sky-300">
                        <div>{tableReservation(tavolo.id)!.ora?.slice(0, 5)}{tableReservationCount(tavolo.id) > 1 && ` +${tableReservationCount(tavolo.id) - 1}`}</div>
                        <div className="truncate portrait:hidden">{tableReservation(tavolo.id)!.nome}</div>
                      </div>
                    )}
                    {tavolo.allergie && (
                      <span title={`Allergie: ${tavolo.allergie}`} className="absolute -top-2 -left-2 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center shadow-lg">
                        <AlertTriangle size={13} />
                      </span>
                    )}
                    {/* Prenotazione badge / button on table card */}
                    {tavolo.status === 'PRENOTATO' || (tavolo.status !== 'OCCUPATO' && tableReservation(tavolo.id)) ? (
                      <button
                        onClick={(e) => { e.stopPropagation(); openReservationModal(tavolo); }}
                        aria-label={`Prenotazione ${tavolo.nome}`}
                        className="absolute -top-3 -right-3 flex items-center w-7 h-7 justify-center bg-sky-400 rounded-full text-black shadow-lg hover:scale-110 transition-all active:scale-95 z-20"
                      >
                        <BookOpen size={14} />
                      </button>
                    ) : tavolo.status === 'LIBERO' && (
                      <button
                        onClick={(e) => { e.stopPropagation(); openReservationModal(tavolo); }}
                        aria-label={`Prenotazione ${tavolo.nome}`}
                        className="absolute -top-2 -right-2 hidden [@media(hover:hover)]:flex items-center w-7 h-7 justify-center bg-charcoal border border-sky-400/40 rounded-full text-sky-300 shadow-lg hover:bg-sky-400 hover:text-black transition-all active:scale-95 z-20 opacity-0 group-hover:opacity-100"
                      >
                        <BookOpen size={14} />
                      </button>
                    )}
                    {!dragLocked && (
                      <button
                        onClick={(e) => { e.stopPropagation(); setEditingTable(tavolo); }}
                        className="absolute -bottom-3 -left-3 w-10 h-10 bg-surface border border-gold/50 rounded-full flex items-center justify-center text-gold shadow-lg active:scale-90 z-20"
                        aria-label={`Configura ${tavolo.nome}`}
                      >
                        <Edit2 size={16} />
                      </button>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="p-4 sm:p-6 flex-1 min-h-0 overflow-y-auto custom-scrollbar">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 sm:gap-6">
              {displayTavoli.map(tavolo => (
                <div key={tavolo.id} className="bg-surface border border-surface-light p-6 rounded-3xl flex items-center justify-between hover:border-gold/30 transition-all shadow-xl group">
                  <div className="flex items-center gap-6">
                    <div className={`w-16 h-16 rounded-2xl flex items-center justify-center text-2xl font-black border-2 text-white ${STATO_TAVOLO[statoTavolo(tavolo, minutiDa(tableApertura[tavolo.id], now))].box}`}>
                      {tavolo.nome.match(/\d+/)?.[0] || 'T'}
                    </div>
                    <div>
                      <h3 className="text-xl font-bold text-white">
                        {tavolo.nome}
                      </h3>
                      <p className="flex items-center gap-2 text-gray-400 font-medium">
                        <span className={`w-2 h-2 rounded-full ${STATO_TAVOLO[statoTavolo(tavolo, minutiDa(tableApertura[tavolo.id], now))].pieno}`}></span>
                        {STATO_TAVOLO[statoTavolo(tavolo, minutiDa(tableApertura[tavolo.id], now))].label}{tavolo.clienti > 0 && ` · ${tavolo.clienti} coperti`}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2">
                    {onSelectTable && (
                      <button 
                        onClick={() => onSelectTable(tavolo.id, tavolo.nome, tavolo.status)}
                        className={`p-3 rounded-xl transition-all ${tavolo.status === 'LIBERO' ? 'bg-gold text-black' : 'bg-emerald-500 text-black'}`}
                      >
                        {tavolo.status === 'LIBERO' ? <Plus size={20} /> : <ShoppingCart size={20} />}
                      </button>
                    )}
                    <button onClick={() => setEditingTable(tavolo)} className="p-3 bg-surface-light hover:bg-gold hover:text-black rounded-xl text-gray-400 transition-all"><Edit2 size={20} /></button>
                    <button onClick={() => deleteTable(tavolo.id)} className="p-3 bg-surface-light hover:bg-red-500 hover:text-white rounded-xl text-gray-400 transition-all"><Trash2 size={20} /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {viewMode === 'MAP' && (
          <div className="shrink-0 flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 border-t border-surface-light">
            {(Object.keys(STATO_TAVOLO) as StatoTavolo[]).map(k => (
              <span key={k} className="flex items-center gap-1.5 text-[13px] font-bold text-gray-300">
                <span className={`w-3 h-3 rounded-full ${STATO_TAVOLO[k].pieno}`} /> {STATO_TAVOLO[k].label}
              </span>
            ))}
            <div className="ml-auto flex gap-2">
              <button
                onClick={() => setPickTransfer(true)}
                className="min-h-11 px-4 rounded-xl bg-charcoal border border-surface-light text-gray-200 text-sm font-bold flex items-center gap-2 active:scale-95"
              >
                <ArrowRightLeft size={16} /> Sposta conto
              </button>
              <button
                onClick={() => setDragLocked(!dragLocked)}
                className={`min-h-11 px-4 rounded-xl border text-sm font-bold flex items-center gap-2 active:scale-95 ${dragLocked ? 'bg-charcoal text-gray-200 border-surface-light' : 'bg-gold text-black border-gold'}`}
              >
                {dragLocked ? <><Lock size={16} /> Modifica mappa</> : <><Unlock size={16} /> Fine modifiche</>}
              </button>
            </div>
          </div>
        )}

      </div>

      {/* Quick Covers Modal */}
      {quickCoversModal && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center p-6 bg-black/90 backdrop-blur-xl animate-in zoom-in duration-200">
          <div className="bg-surface border border-surface-light w-full max-w-sm rounded-[40px] shadow-2xl overflow-hidden p-8 text-center">
            <h2 className="text-2xl font-black italic uppercase text-white mb-2">{quickCoversModal.nome}</h2>
            <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mb-8">Inserisci numero di coperti</p>
            
            <div className="flex items-center justify-between bg-charcoal border border-surface-light rounded-3xl p-4 mb-4">
              <button 
                onClick={() => setQuickCoversModal({...quickCoversModal, clienti: Math.max(1, (quickCoversModal.clienti || 2) - 1)})}
                className="w-12 h-12 flex items-center justify-center bg-surface rounded-2xl text-gold"
              ><Minus /></button>
              <span className="text-5xl font-black text-white italic">{quickCoversModal.clienti || 2}</span>
              <button 
                onClick={() => setQuickCoversModal({...quickCoversModal, clienti: (quickCoversModal.clienti || 2) + 1})}
                className="w-12 h-12 flex items-center justify-center bg-surface rounded-2xl text-gold"
              ><Plus /></button>
            </div>

            <div className="grid gap-3">
              {quickCoversModal.status === 'PRENOTATO' ? (
                <>
                  <button 
                    onClick={async () => {
                      const covers = quickCoversModal.clienti || 2;
                      await updateTable(quickCoversModal.id, { status: 'OCCUPATO', clienti: covers });
                      if (onSelectTable) onSelectTable(quickCoversModal.id, quickCoversModal.nome, 'OCCUPATO');
                      else navigate(`/pos?tableId=${quickCoversModal.id}&tableName=${encodeURIComponent(quickCoversModal.nome)}`);
                      setQuickCoversModal(null);
                    }}
                    className="w-full bg-emerald-500 text-black font-black py-5 rounded-2xl text-lg shadow-xl shadow-emerald-500/20 active:scale-95 transition-all"
                  >
                    APRI TAVOLO
                  </button>
                  <button 
                    onClick={async () => {
                      const covers = quickCoversModal.clienti || 2;
                      const res = tableReservation(quickCoversModal.id);
                      await updateTable(quickCoversModal.id, { status: 'OCCUPATO', clienti: covers });
                      if (res && supabase) {
                        await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', res.id);
                        void fetchReservationsForDate();
                      }
                      if (onSelectTable) onSelectTable(quickCoversModal.id, quickCoversModal.nome, 'OCCUPATO');
                      else navigate(`/pos?tableId=${quickCoversModal.id}&tableName=${encodeURIComponent(quickCoversModal.nome)}`);
                      setQuickCoversModal(null);
                      void fetchTavoli();
                    }}
                    className="w-full bg-amber-500 text-black font-black py-5 rounded-2xl text-lg shadow-xl shadow-amber-500/20 active:scale-95 transition-all"
                  >
                    CHECK-IN
                  </button>
                </>
              ) : (
                <button 
                  onClick={async () => {
                    const covers = quickCoversModal.clienti || 2;
                    await updateTable(quickCoversModal.id, { status: 'OCCUPATO', clienti: covers });
                    if (onSelectTable) onSelectTable(quickCoversModal.id, quickCoversModal.nome, 'OCCUPATO');
                    else navigate(`/pos?tableId=${quickCoversModal.id}&tableName=${encodeURIComponent(quickCoversModal.nome)}`);
                    setQuickCoversModal(null);
                  }}
                  className="w-full bg-emerald-500 text-black font-black py-5 rounded-2xl text-lg shadow-xl shadow-emerald-500/20 active:scale-95 transition-all"
                >
                  APRI TAVOLO
                </button>
              )}
              <button 
                onClick={() => { const t = quickCoversModal; setQuickCoversModal(null); openReservationModal(t); }}
                className="w-full bg-amber-500 text-black font-black py-5 rounded-2xl text-lg shadow-xl shadow-amber-500/20 active:scale-95 transition-all"
              >
                {tableReservation(quickCoversModal.id) ? 'MODIFICA PRENOTAZIONE' : 'PRENOTAZIONE'}
              </button>
              {divisionePossibile(quickCoversModal) && (
                <button onClick={() => void dividiTavolo(quickCoversModal)} className="w-full bg-charcoal border border-surface-light text-white font-bold py-4 rounded-2xl text-base active:scale-95 transition-all">
                  {divisionePossibile(quickCoversModal)?.nome}
                </button>
              )}
              <button onClick={() => setQuickCoversModal(null)} className="text-gray-500 font-black text-xs uppercase tracking-widest py-2">Annulla</button>
            </div>
          </div>
        </div>
      )}

      {/* Technical Edit Modal */}
      {editingTable && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-6 bg-black/60 backdrop-blur-md">
          <div className="bg-surface border border-surface-light w-full max-w-md rounded-[40px] shadow-[0_0_100px_rgba(0,0,0,0.5)] overflow-hidden">
            <div className="p-10">
              <div className="flex justify-between items-center mb-10">
                <div>
                  <h2 className="text-3xl font-black italic uppercase tracking-tighter text-white">Configurazione <span className="text-gold">{editingTable.nome}</span></h2>
                  <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mt-1">Impostazioni Tecniche Layout</p>
                </div>
                <button onClick={() => setEditingTable(null)} className="p-4 bg-charcoal rounded-2xl text-gray-500 hover:text-white border border-surface-light">
                  <X size={24} />
                </button>
              </div>

              <div className="space-y-8">
                <div className="space-y-3">
                  <label className="text-xs font-black text-gray-400 tracking-widest uppercase">Nome Tavolo</label>
                  <input
                    type="text"
                    value={editingTable.nome}
                    onChange={e => setEditingTable({ ...editingTable, nome: e.target.value })}
                    className="w-full bg-charcoal border border-surface-light rounded-2xl p-4 text-white font-bold outline-none focus:border-gold transition-colors"
                  />
                </div>

                <div className="space-y-3">
                  <label className="text-xs font-black text-gray-400 tracking-widest uppercase">Forma Tavolo</label>
                  <div className="grid grid-cols-3 gap-3">
                    <button onClick={() => setEditingTable({...editingTable, shape: 'SQUARE'})} className={`p-4 rounded-2xl border ${editingTable.shape === 'SQUARE' ? 'bg-gold/10 border-gold text-gold' : 'bg-charcoal border-surface-light text-gray-500'} transition-all flex flex-col items-center gap-2`}>
                       <div className="w-8 h-8 bg-current opacity-50 rounded-md" />
                       <span className="text-[12px] font-black">QUADRATO</span>
                    </button>
                    <button onClick={() => setEditingTable({...editingTable, shape: 'ROUND'})} className={`p-4 rounded-2xl border ${editingTable.shape === 'ROUND' ? 'bg-gold/10 border-gold text-gold' : 'bg-charcoal border-surface-light text-gray-500'} transition-all flex flex-col items-center gap-2`}>
                       <div className="w-8 h-8 bg-current opacity-50 rounded-full" />
                       <span className="text-[12px] font-black">ROTONDO</span>
                    </button>
                    <button onClick={() => setEditingTable({...editingTable, shape: 'RECTANGLE'})} className={`p-4 rounded-2xl border ${editingTable.shape === 'RECTANGLE' ? 'bg-gold/10 border-gold text-gold' : 'bg-charcoal border-surface-light text-gray-500'} transition-all flex flex-col items-center gap-2`}>
                       <div className="w-12 h-6 bg-current opacity-50 rounded-sm" />
                       <span className="text-[12px] font-black">RETTANGOLO</span>
                    </button>
                  </div>
                 </div>

                 <button
                   onClick={() => { setTransferTable(editingTable); setEditingTable(null); }}
                   className="w-full bg-blue-500 text-white font-black py-4 rounded-2xl flex items-center justify-center gap-3 transition-opacity active:opacity-80 mt-10 shadow-xl"
                 >
                   <MapPin size={20} /> SPOSTA ORDINE / TAVOLO
                 </button>
                 <button
                    onClick={() => void saveTableConfig(editingTable)}
                    className="w-full bg-gold text-black font-black py-4 rounded-2xl flex items-center justify-center gap-3 transition-opacity active:opacity-80 mt-2 shadow-xl"
                  >
                    <Save size={20} /> SALVA CONFIGURAZIONE
                  </button>
                <button
                  onClick={() => { deleteTable(editingTable.id); setEditingTable(null); }}
                  className="w-full bg-red-500/10 text-red-500 font-black py-3 rounded-2xl text-xs uppercase tracking-widest mt-2"
                >
                  <Trash2 size={16} className="inline mr-2" /> ELIMINA TAVOLO
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Reservation Create/Edit Modal */}
      {reservationModal.open && (
        <div className="fixed inset-0 z-[140] flex items-center justify-center p-6 bg-black/90 backdrop-blur-xl animate-in zoom-in duration-200">
          <div className="bg-surface border border-surface-light w-full max-w-3xl rounded-[40px] shadow-2xl overflow-hidden">
            <div className="p-6 md:p-8">
              <div className="flex justify-between items-center mb-6">
                <div>
                  <h2 className="text-xl md:text-2xl font-black italic uppercase tracking-tighter text-white">{reservationModal.reservation ? 'Modifica' : 'Nuova'} <span className="text-gold">Prenotazione</span></h2>
                  <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest mt-1">
                    {reservationModal.table ? `Tavolo: ${reservationModal.table.nome}` : 'Nessun tavolo assegnato'}
                  </p>
                </div>
                <button onClick={() => setReservationModal({ open: false })} className="p-3 bg-charcoal rounded-2xl text-gray-500 hover:text-white border border-surface-light">
                  <X size={22} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-4">
                <div className="md:col-span-2 space-y-2">
                  <label className="text-[12px] font-black text-gray-500 uppercase tracking-widest ml-1">Nome Cliente</label>
                  <input type="text" placeholder="es. Mario Rossi" value={resForm.nome} onChange={e => setResForm({...resForm, nome: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3.5 text-white font-bold outline-none focus:border-gold transition-all" />
                </div>

                <div className="space-y-2">
                  <label className="text-[12px] font-black text-gray-500 uppercase tracking-widest ml-1">Data</label>
                  <input type="date" value={resForm.data} onChange={e => setResForm({...resForm, data: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3.5 text-white font-bold outline-none focus:border-gold transition-all" />
                </div>
                <div className="space-y-2">
                  <label className="text-[12px] font-black text-gray-500 uppercase tracking-widest ml-1">Ora</label>
                  <input type="time" value={resForm.ora} onChange={e => setResForm({...resForm, ora: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3.5 text-white font-bold outline-none focus:border-gold transition-all" />
                </div>

                <div className="space-y-2">
                  <label className="text-[12px] font-black text-gray-500 uppercase tracking-widest ml-1">Persone</label>
                  <div className="flex items-center justify-between bg-charcoal border border-surface-light rounded-xl p-1.5 px-3">
                    <button onClick={() => setResForm({...resForm, persone: Math.max(1, (resForm.persone || 2) - 1)})} className="w-11 h-11 bg-surface rounded-xl text-gold active:scale-90">-</button>
                    <span className="text-xl font-black text-white">{resForm.persone}</span>
                    <button onClick={() => setResForm({...resForm, persone: (resForm.persone || 2) + 1})} className="w-11 h-11 bg-surface rounded-xl text-gold active:scale-90">+</button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="text-[12px] font-black text-gray-500 uppercase tracking-widest ml-1">Assegna Tavolo (Opzionale)</label>
                  <select
                    value={resForm.tavolo_id || ''}
                    onChange={e => setResForm({...resForm, tavolo_id: e.target.value || undefined})}
                    className="w-full bg-charcoal border border-surface-light rounded-xl p-3.5 text-white font-bold outline-none focus:border-gold transition-all appearance-none"
                  >
                    <option value="">Nessun tavolo</option>
                    {tavoli.map(t => (
                      <option key={t.id} value={t.id}>{t.nome} ({t.sala})</option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-2 space-y-2">
                  <label className="text-[12px] font-black text-gray-500 uppercase tracking-widest ml-1">Note</label>
                  <textarea placeholder="Opzionale..." value={resForm.note || ''} onChange={e => setResForm({...resForm, note: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3.5 text-white font-bold outline-none focus:border-gold transition-all h-16" />
                </div>
              </div>

              <div className="flex items-center gap-3 mt-6">
                <button onClick={handleSaveReservation} className="flex-1 bg-gold text-black font-black py-4 rounded-2xl text-base shadow-xl active:scale-95 transition-all">
                  {reservationModal.reservation ? 'SALVA MODIFICHE' : 'CONFERMA PRENOTAZIONE'}
                </button>
                {reservationModal.reservation && (
                  <button onClick={handleDeleteReservation} className="bg-red-500/10 text-red-500 font-black py-4 px-6 rounded-2xl text-xs uppercase tracking-widest">
                    ELIMINA
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Reservations Modal */}
      {isReservationsOpen && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-6 bg-black/95 backdrop-blur-2xl animate-in fade-in duration-300">
          <div className="bg-surface border border-surface-light w-full max-w-4xl rounded-[50px] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            <div className="p-10 border-b border-surface-light flex justify-between items-center bg-surface-light/5">
              <div>
                <h2 className="text-4xl font-black italic uppercase tracking-tighter text-white">Libro <span className="text-gold">Prenotazioni</span></h2>
                <p className="text-[12px] font-black text-gray-500 uppercase tracking-[0.3em] mt-1">Prenotazioni di oggi</p>
              </div>
              <div className="flex items-center gap-3">
                <button onClick={() => { setIsReservationsOpen(false); openNewReservationModal(); }} className="p-4 bg-gold text-black rounded-3xl hover:brightness-110 transition-all shadow-lg shadow-gold/20">
                  <Plus size={28} />
                </button>
                <button onClick={() => setIsReservationsOpen(false)} className="p-4 bg-charcoal rounded-3xl text-gray-500 hover:text-white border border-surface-light">
                  <X size={28} />
                </button>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-10 custom-scrollbar">
               {reservations.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-gray-600 opacity-50 py-20">
                    <BookOpen size={60} strokeWidth={1} className="mb-4" />
                    <p className="font-black uppercase tracking-widest text-sm mb-6">Nessuna prenotazione oggi</p>
                    <button onClick={() => { setIsReservationsOpen(false); openNewReservationModal(); }} className="bg-gold text-black font-black py-3 px-6 rounded-2xl text-sm uppercase tracking-widest shadow-lg shadow-gold/20 hover:brightness-110 transition-all">
                      NUOVA PRENOTAZIONE
                    </button>
                  </div>
               ) : (
                 <div className="grid gap-4">
                    {reservations.map(res => (
                      <div key={res.id} className="bg-charcoal border border-surface-light p-6 rounded-[32px] flex items-center justify-between group hover:border-gold/30 transition-all">
                         <div className="flex items-center gap-8">
                            <div className="text-center min-w-[80px]">
                               <p className="text-[12px] font-black text-gray-500 uppercase tracking-widest">Orario</p>
                               <p className="text-3xl font-black text-white italic">{res.ora}</p>
                            </div>
                            <div className="w-px h-10 bg-surface-light" />
                            <div>
                               <p className="text-2xl font-black text-white">{res.nome}</p>
                               <p className="text-[12px] font-black text-gold uppercase tracking-widest">
                                 {res.persone} Persone
                                 {res.tavolo_id && tavoli.find(t => t.id === res.tavolo_id) && ` • ${tavoli.find(t => t.id === res.tavolo_id)!.nome}`}
                               </p>
                            </div>
                         </div>
                          {res.status === 'ARRIVATA' ? (
                            <div className="flex items-center gap-2 px-6 py-3 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl text-emerald-500 font-black text-xs uppercase tracking-widest shrink-0">
                              <CheckCircle2 size={16} /> ARRIVATO
                            </div>
                          ) : (
                            <button
                              onClick={(e) => { e.stopPropagation(); handleCheckIn(res); }}
                              className="bg-emerald-500 hover:bg-emerald-400 text-black px-8 py-3 rounded-2xl font-black text-xs uppercase tracking-widest shadow-lg shadow-emerald-500/20 active:scale-95 transition-all shrink-0"
                            >
                              CHECK-IN
                            </button>
                          )}
                          <button
                            onClick={(e) => { e.stopPropagation(); handleDeleteReservationById(res); }}
                            className="p-3 bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-2xl transition-all shrink-0"
                            title="Elimina prenotazione"
                          >
                            <Trash2 size={18} />
                          </button>
                      </div>
                    ))}
                 </div>
               )}
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
