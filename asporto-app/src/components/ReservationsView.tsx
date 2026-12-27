import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, IS_DEMO_MODE } from '../lib/supabase';
import type { Reservation, Tavolo } from '../types/entities';
import { BellRing, Calendar, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { newUniqueId } from '../lib/id';
import { waAvailable, phoneToJid, sendReservationWhatsapp, type WaReservationKind } from '../lib/reservationWhatsapp';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import { toLocalISODate } from '../lib/dateUtils';
import { syncTableReservationStatus } from '../lib/tableReservations';
import { Testata, Vuoto } from './gestione/Pezzi';
import { btnTesta, riquadro } from './gestione/stile';
import Calendario from './prenotazioni/Calendario';
import FinestraPrenotazione from './prenotazioni/FinestraPrenotazione';
import RigaPrenotazione from './prenotazioni/RigaPrenotazione';
import { btnOro } from './sala/ui';

export default function ReservationsView({ onNavigateHome }: { onNavigateHome?: () => void }) {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { addToast } = useToast();
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [tables, setTables] = useState<Tavolo[]>([]);
  const [selectedDate, setSelectedDate] = useState(toLocalISODate());
  const [calMonth, setCalMonth] = useState(() => toLocalISODate().slice(0, 7));
  const [monthReservations, setMonthReservations] = useState<Record<string, number>>({});
  /** Prenotazione aperta nella finestra: nuova, o modifica di `prenotazione` */
  const [modulo, setModulo] = useState<{ prenotazione?: Reservation; iniziale: Partial<Reservation> } | null>(null);
  const [loading, setLoading] = useState(false);
  const [waSending, setWaSending] = useState<string | null>(null); // id prenotazione (o 'all') in invio
  const canWa = waAvailable();

  async function fetchMonthReservations(month: string) {
    if (IS_DEMO_MODE || !supabase) return;
    const [y, m] = month.split('-').map(Number);
    const start = `${month}-01`;
    const end = `${month}-${String(new Date(y, m, 0).getDate()).padStart(2, '0')}`;
    const { data } = await supabase.from('prenotazioni')
      .select('data')
      .gte('data', start)
      .lte('data', end)
      .neq('status', 'ANNULLATA');
    if (data) {
      const counts: Record<string, number> = {};
      (data as { data: string }[]).forEach(r => { counts[r.data] = (counts[r.data] || 0) + 1; });
      setMonthReservations(counts);
    }
  }

  async function fetchReservations() {
    if (IS_DEMO_MODE) {
       setReservations([]);
       return;
    }
    if (!supabase) return;
    const { data } = await supabase
      .from('prenotazioni')
      .select('*')
      .eq('data', selectedDate)
      .order('ora', { ascending: true });
    if (data) setReservations(data);
  }

  /** Dopo una modifica: elenco del giorno e punti sul calendario */
  function ricarica() {
    void fetchReservations();
    void fetchMonthReservations(calMonth);
  }

  async function fetchTables() {
    if (!supabase) return;
    const { data } = await supabase.from('tavoli').select('*').order('nome');
    if (data) setTables(data);
  }

  useEffect(() => { void fetchMonthReservations(calMonth); }, [calMonth]);

  useEffect(() => {
    void fetchReservations();
    void fetchTables();
    
    if (!IS_DEMO_MODE && supabase) {
      const sb = supabase;
      const channel = sb.channel('public:prenotazioni')
        .on('postgres_changes', { event: '*', schema: 'public', table: 'prenotazioni' }, () => void fetchReservations())
        .subscribe();
      return () => { sb.removeChannel(channel); };
    }
  }, [selectedDate]);

  async function handleSaveReservation(dati: Partial<Reservation>, conferma: boolean) {
    if (!dati.nome || !dati.data || !dati.ora || !supabase) return;
    setLoading(true);
    try {
      const vecchia = modulo?.prenotazione;
      if (vecchia) {
        // tavolo_id esplicitamente null se tolto: un campo undefined non viene inviato e il tavolo resterebbe
        const { error } = await supabase.from('prenotazioni').update({ ...dati, tavolo_id: dati.tavolo_id ?? null }).eq('id', vecchia.id);
        if (error) throw error;
        // Vecchio e nuovo tavolo: stato ricalcolato sulle prenotazioni di oggi (possono essercene altre)
        await syncTableReservationStatus(vecchia.tavolo_id, dati.tavolo_id);
      } else {
        const created = { ...dati, id: newUniqueId() } as Reservation;
        const { error } = await supabase.from('prenotazioni').insert([created]);
        if (error) throw error;
        if (canWa && conferma) void sendWa(created, 'conferma');
        await syncTableReservationStatus(dati.tavolo_id);
      }
      setModulo(null);
      ricarica();
    } catch {
      addToast({ type: 'error', title: 'Prenotazione non salvata', message: 'Controlla la connessione e riprova.' });
    } finally {
      setLoading(false);
    }
  }

  async function sendWa(res: Reservation, kind: WaReservationKind, silent = false) {
    setWaSending(res.id);
    try {
      const at = await sendReservationWhatsapp(res, kind);
      const field = kind === 'conferma' ? 'wa_conferma_at' : 'wa_promemoria_at';
      setReservations(prev => prev.map(r => r.id === res.id ? { ...r, [field]: at } : r));
      if (!silent) addToast({ type: 'success', title: kind === 'conferma' ? 'Conferma inviata' : 'Promemoria inviato', message: `WhatsApp a ${res.nome}`, duration: 2500 });
      return true;
    } catch (e) {
      addToast({ type: 'error', title: 'WhatsApp non inviato', message: e instanceof Error ? e.message : 'Errore di invio', duration: 4500 });
      return false;
    } finally {
      setWaSending(null);
    }
  }

  /** Promemoria a tutte le prenotazioni di oggi confermate, con cellulare, non ancora avvisate. */
  async function sendAllReminders() {
    const targets = reservations.filter(r => r.status === 'CONFERMATA' && !r.wa_promemoria_at && phoneToJid(r.telefono));
    if (targets.length === 0) return;
    const ok = await confirm({ title: 'Promemoria WhatsApp', message: `Mandare il promemoria di oggi a ${targets.length} ${targets.length === 1 ? 'cliente' : 'clienti'}?` });
    if (!ok) return;
    let sent = 0;
    for (const r of targets) {
      // uno alla volta, con una piccola pausa: WhatsApp non ama le raffiche
      if (await sendWa(r, 'promemoria', true)) sent++;
      setWaSending('all');
      await new Promise(done => setTimeout(done, 1200));
    }
    setWaSending(null);
    addToast({ type: sent === targets.length ? 'success' : 'warning', title: 'Promemoria inviati', message: `${sent} su ${targets.length}`, duration: 3500 });
  }

  const openNewModal = () => setModulo({ iniziale: { nome: '', telefono: '', data: selectedDate, ora: '20:00', persone: 2, status: 'CONFERMATA', note: '' } });
  const openEditModal = (res: Reservation) => setModulo({ prenotazione: res, iniziale: { ...res, ora: res.ora?.slice(0, 5) ?? res.ora } });

  async function handleCheckIn(res: Reservation) {
    if (!supabase) return;
    const { error } = await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', res.id);
    if (error) { addToast({ type: 'error', title: 'Errore', message: 'Arrivo non segnato. Riprova.' }); return; }
    if (res.tavolo_id) {
      await supabase.from('tavoli').update({ status: 'OCCUPATO', clienti: res.persone }).eq('id', res.tavolo_id);
    }
    fetchReservations();
  }

  async function handleCancel(res: Reservation) {
    const ok = await confirm({ title: 'Disdetta', message: `La prenotazione di ${res.nome} è stata disdetta?`, confirmLabel: 'Sì, disdetta', cancelLabel: 'No' });
    if (!ok) return;
    if (!supabase) return;
    const { error } = await supabase.from('prenotazioni').update({ status: 'ANNULLATA' }).eq('id', res.id);
    if (error) { addToast({ type: 'error', title: 'Errore', message: 'Disdetta non segnata. Riprova.' }); return; }
    await syncTableReservationStatus(res.tavolo_id);
    ricarica();
  }

  async function handleDelete(res: Reservation) {
    const ok = await confirm({ title: 'Elimina prenotazione', message: `Eliminare la prenotazione di ${res.nome}? Non resta traccia: se ha disdetto usa "Disdetta".`, destructive: true });
    if (!ok) return;
    if (!supabase) return;
    const { error } = await supabase.from('prenotazioni').delete().eq('id', res.id);
    if (error) { addToast({ type: 'error', title: 'Errore', message: 'Eliminazione fallita. Riprova.' }); return; }
    // Mai LIBERO a mano: il tavolo può essere occupato o avere altre prenotazioni
    await syncTableReservationStatus(res.tavolo_id);
    setModulo(null);
    ricarica();
  }

  const scegliGiorno = (giorno: string) => {
    setSelectedDate(giorno);
    setCalMonth(giorno.slice(0, 7));
  };

  const changeDate = (days: number) => {
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    scegliGiorno(toLocalISODate(dt));
  };

  const changeMonth = (delta: number) => {
    const [y, m] = calMonth.split('-').map(Number);
    const dt = new Date(y, m - 1 + delta, 1);
    setCalMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`);
  };

  const today = toLocalISODate();

  const [sy, sm, sd] = selectedDate.split('-').map(Number);
  const selectedDateLabel = new Date(sy, sm - 1, sd).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });

  const attive = reservations.filter(r => r.status !== 'ANNULLATA');
  const coperti = (list: Reservation[]) => list.reduce((acc, r) => acc + (r.persone || 0), 0);
  const servizi = [
    { nome: 'Pranzo', lista: attive.filter(r => (r.ora || '') < '16:00') },
    { nome: 'Sera', lista: attive.filter(r => (r.ora || '') >= '16:00') },
  ];
  const arrivati = attive.filter(r => r.status === 'ARRIVATA').length;
  const daAvvisare = reservations.filter(r => r.status === 'CONFERMATA' && !r.wa_promemoria_at && phoneToJid(r.telefono)).length;

  return (
    <div className="h-dvh bg-charcoal text-white p-4 sm:p-5 flex flex-col gap-4">
      <Testata titolo="Prenotazioni" sotto={<span className="block first-letter:uppercase">{selectedDate === today ? `Oggi, ${selectedDateLabel}` : selectedDateLabel}</span>} onIndietro={() => (onNavigateHome ? onNavigateHome() : navigate('/'))}>
        <button onClick={openNewModal} aria-label="Nuova prenotazione" className={`${btnOro} h-12 px-4 text-[17px] flex items-center gap-1.5`}><Plus size={20} strokeWidth={2.8} />Nuova</button>
      </Testata>

      <div className="flex-1 min-h-0 flex flex-col lg:flex-row gap-4 max-lg:overflow-y-auto">
        <div className="shrink-0 lg:w-[360px] lg:overflow-y-auto hide-scrollbar flex flex-col sm:max-lg:grid sm:max-lg:grid-cols-2 sm:max-lg:items-start gap-3">
          <Calendario mese={calMonth} scelto={selectedDate} oggi={today} quante={monthReservations} onMese={changeMonth} onGiorno={scegliGiorno} />
          <section className={`${riquadro} p-3 flex flex-col gap-3`}>
            <div className="flex items-center gap-2">
              <button onClick={() => changeDate(-1)} aria-label="Giorno prima" className={btnTesta}><ChevronLeft size={20} /></button>
              <p className="flex-1 text-center">
                <span className="block text-2xl font-bold tabular-nums">{coperti(attive)} coperti</span>
                <span className="block text-[15px] font-medium text-gray-300">{attive.length} {attive.length === 1 ? 'prenotazione' : 'prenotazioni'}{arrivati > 0 && `, ${arrivati} già arrivate`}</span>
              </p>
              <button onClick={() => changeDate(1)} aria-label="Giorno dopo" className={btnTesta}><ChevronRight size={20} /></button>
            </div>
            {attive.length > 0 && (
              <div className="grid grid-cols-2 gap-2">
                {servizi.map(s => (
                  <p key={s.nome} className="rounded-2xl bg-charcoal px-3.5 py-2.5 text-[15px] font-medium text-gray-300">
                    {s.nome}<span className="block text-lg font-bold text-white tabular-nums">{coperti(s.lista)} coperti</span>
                  </p>
                ))}
              </div>
            )}
            {canWa && selectedDate === today && (
              <button onClick={() => void sendAllReminders()} disabled={daAvvisare === 0 || waSending !== null} className="min-h-[52px] px-4 rounded-2xl bg-[#123B2E] text-[#6EE7B7] font-semibold flex items-center justify-center gap-2 active:scale-[0.97] disabled:opacity-40">
                <BellRing size={18} /> {waSending === 'all' ? 'Invio in corso…' : daAvvisare > 0 ? `Promemoria WhatsApp a ${daAvvisare}` : 'Nessun promemoria da mandare'}
              </button>
            )}
          </section>
        </div>

        <div className="flex-1 min-w-0 lg:overflow-y-auto custom-scrollbar">
          {reservations.length === 0 ? (
            <Vuoto icona={<Calendar size={40} />} titolo="Nessuna prenotazione" testo="Per questo giorno il libro è vuoto." />
          ) : (
            <ul className="flex flex-col gap-2.5">
              {reservations.map(res => {
                const cellulare = canWa && !!phoneToJid(res.telefono);
                return (
                  <RigaPrenotazione
                    key={res.id} res={res} invio={waSending}
                    tavolo={res.tavolo_id ? tables.find(t => t.id === res.tavolo_id)?.nome ?? 'tavolo assegnato' : undefined}
                    conferma={cellulare && res.status !== 'ANNULLATA'}
                    promemoria={cellulare && res.status === 'CONFERMATA' && res.data === today}
                    onArrivati={() => void handleCheckIn(res)} onDisdetta={() => void handleCancel(res)} onModifica={() => openEditModal(res)}
                    onConferma={() => void sendWa(res, 'conferma')} onPromemoria={() => void sendWa(res, 'promemoria')}
                  />
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {modulo && (
        <FinestraPrenotazione
          prenotazione={modulo.prenotazione} iniziale={modulo.iniziale} tavoli={tables} delGiorno={reservations} giorno={selectedDate}
          conMappa conWhatsapp={canWa} salvando={loading}
          onSalva={(dati, conferma) => void handleSaveReservation(dati, conferma)}
          onElimina={() => { if (modulo.prenotazione) void handleDelete(modulo.prenotazione); }}
          onChiudi={() => setModulo(null)}
        />
      )}
    </div>
  );
}
