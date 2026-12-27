import { useState } from 'react';
import { supabase } from '../../lib/supabase';
import { toLocalISODate } from '../../lib/dateUtils';
import { syncTableReservationStatus } from '../../lib/tableReservations';
import type { Reservation, Tavolo } from '../../types/entities';
import { useConfirm } from '../ConfirmModal';
import { useToast } from '../Toast';
import type { SalaCameriere } from './useSalaTelefono';

/** Prenotazioni dal telefono: nuova, modifica, elimina e "arrivato". `modulo` = quella aperta nella finestra. */
export function usePrenotazioni({ tables, fetchReservationsForDate, fetchTables }: SalaCameriere, onApri: (tavolo: Tavolo, coperti: number, prenotazione: Reservation) => void) {
  const toast = useToast();
  const { confirm } = useConfirm();
  const [modulo, setModulo] = useState<{ prenotazione?: Reservation; iniziale: Partial<Reservation> } | null>(null);

  /** Arrivati: con un tavolo libero si apre subito, altrimenti si segna solo la prenotazione. */
  async function handleCheckIn(res: Reservation) {
    const tavolo = tables.find(t => t.id === res.tavolo_id);
    if (tavolo && tavolo.status !== 'OCCUPATO') {
      onApri(tavolo, res.persone || 2, res);
      return;
    }
    if (!supabase) return;
    const { error } = await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', res.id);
    if (error) toast.addToast({ type: 'error', title: 'Arrivo non segnato', message: 'Controlla la connessione e riprova.' });
    void fetchReservationsForDate();
  }

  function openReservation(prenotazione?: Reservation, table?: Tavolo) {
    setModulo({
      prenotazione,
      iniziale: prenotazione
        ? { nome: prenotazione.nome, telefono: prenotazione.telefono, data: prenotazione.data, ora: (prenotazione.ora || '').slice(0, 5), persone: prenotazione.persone, note: prenotazione.note || '', tavolo_id: prenotazione.tavolo_id || undefined }
        : { nome: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '', tavolo_id: table?.id },
    });
  }

  async function handleSaveReservation(dati: Partial<Reservation>) {
    if (!supabase || !dati.nome || !dati.data || !dati.ora) return;
    const payload = { ...dati };
    const oldRes = modulo?.prenotazione;
    if (!payload.tavolo_id) delete payload.tavolo_id;
    const { error } = oldRes
      ? await supabase.from('prenotazioni').update({ ...payload, tavolo_id: payload.tavolo_id ?? null }).eq('id', oldRes.id)
      : await supabase.from('prenotazioni').insert([payload]);
    if (error) {
      toast.addToast({ type: 'error', title: 'Prenotazione non salvata', message: 'Controlla la connessione e riprova.' });
      return;
    }
    await syncTableReservationStatus(oldRes?.tavolo_id, payload.tavolo_id);
    setModulo(null);
    void fetchReservationsForDate();
    void fetchTables();
  }

  async function handleDeleteReservation() {
    const prenotazione = modulo?.prenotazione;
    if (!supabase || !prenotazione) return;
    const ok = await confirm({ title: 'Elimina prenotazione', message: `Eliminare la prenotazione per ${prenotazione.nome}?`, destructive: true });
    if (!ok) return;
    await supabase.from('prenotazioni').delete().eq('id', prenotazione.id);
    await syncTableReservationStatus(prenotazione.tavolo_id);
    setModulo(null);
    void fetchReservationsForDate();
    void fetchTables();
  }

  return { modulo, chiudiModulo: () => setModulo(null), openReservation, handleCheckIn, handleSaveReservation, handleDeleteReservation };
}
