import { useState } from 'react';
import { MapPin, MessageCircle, X } from 'lucide-react';
import type { Reservation, Tavolo } from '../../types/entities';
import { phoneToJid } from '../../lib/reservationWhatsapp';
import { salaDi } from '../../lib/salas';
import { nearbyReservations } from '../../lib/tableReservations';
import Foglio from '../cameriere/Foglio';
import { Campo, Contatore } from '../gestione/Pezzi';
import { btnTesta, campo } from '../gestione/stile';
import MiniTableMap from '../MiniTableMap';
import { btn, btnOro } from '../sala/ui';

/** Nuova prenotazione, o modifica di `prenotazione`: la stessa finestra per libro, mappa e telefono. */
export default function FinestraPrenotazione({ prenotazione, iniziale, tavoli, delGiorno = [], giorno, conMappa, conWhatsapp, salvando, onSalva, onElimina, onChiudi }: {
  prenotazione?: Reservation;
  /** I campi già compilati */
  iniziale: Partial<Reservation>;
  tavoli: Tavolo[];
  /** Le prenotazioni del giorno `giorno`: servono per avvisare se il tavolo è già preso */
  delGiorno?: Reservation[]; giorno?: string;
  /** Il tavolo si sceglie sulla mappa invece che da un elenco */
  conMappa?: boolean;
  /** Offre di mandare la conferma su WhatsApp */
  conWhatsapp?: boolean;
  salvando?: boolean;
  onSalva: (dati: Partial<Reservation>, conferma: boolean) => void; onElimina: () => void; onChiudi: () => void;
}) {
  const [form, setForm] = useState(iniziale);
  const [conferma, setConferma] = useState(true);
  const [mappa, setMappa] = useState(false);
  const cambia = (dati: Partial<Reservation>) => setForm(f => ({ ...f, ...dati }));

  const tavolo = tavoli.find(t => t.id === form.tavolo_id);
  const altre = form.data === giorno ? delGiorno.filter(r => r.id !== prenotazione?.id && r.status !== 'ANNULLATA') : [];
  const vicine = tavolo && form.ora ? nearbyReservations(altre, tavolo.id, form.ora) : [];
  const note: Record<string, string> = {};
  for (const r of altre) {
    if (r.tavolo_id) note[r.tavolo_id] = note[r.tavolo_id] ? `${note[r.tavolo_id]} +` : `${r.ora?.slice(0, 5) ?? ''} ${r.nome}`.trim();
  }
  const cellulare = !!phoneToJid(form.telefono);
  const persone = form.persone || 2;

  return (
    <>
      <Foglio
        titolo={prenotazione ? 'Modifica prenotazione' : 'Nuova prenotazione'}
        sotto={tavolo ? tavolo.nome : 'Senza tavolo'}
        onChiudi={onChiudi}
        centrato largo fermo
        piede={<>
          {prenotazione && <button onClick={onElimina} className="h-14 px-5 rounded-2xl bg-[#4A1717] text-[#FCA5A5] font-bold active:scale-[0.97]">Elimina</button>}
          <button onClick={() => onSalva(form, conferma && cellulare)} disabled={salvando || !form.nome?.trim() || !form.data || !form.ora} className={`${btnOro} flex-1 h-14 text-lg`}>
            {salvando ? 'Salvo…' : prenotazione ? 'Salva' : 'Prenota'}
          </button>
        </>}
      >
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <div className="col-span-2 sm:col-span-1">
            <Campo nome="Nome"><input type="text" placeholder="Mario Rossi" value={form.nome || ''} onChange={e => cambia({ nome: e.target.value })} className={campo} /></Campo>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <Campo nome="Telefono"><input type="tel" placeholder="333 1234567" value={form.telefono || ''} onChange={e => cambia({ telefono: e.target.value })} className={campo} /></Campo>
            {conWhatsapp && !prenotazione && (
              <label className={`mt-2 min-h-11 flex items-center gap-2.5 text-[15px] font-medium ${cellulare ? 'text-emerald-300' : 'text-gray-400'}`}>
                <input type="checkbox" checked={conferma && cellulare} disabled={!cellulare} onChange={e => setConferma(e.target.checked)} className="w-6 h-6 accent-emerald-500" />
                <MessageCircle size={18} /> Manda la conferma su WhatsApp
              </label>
            )}
          </div>
          <Campo nome="Giorno"><input type="date" value={form.data || ''} onChange={e => cambia({ data: e.target.value })} className={campo} /></Campo>
          <Campo nome="Ora"><input type="time" value={form.ora || ''} onChange={e => cambia({ ora: e.target.value.slice(0, 5) })} className={campo} /></Campo>
          <div className="col-span-2 sm:col-span-1">
            <Campo nome="Persone" gruppo><Contatore valore={persone} nome="persone" onCambia={n => cambia({ persone: n })} /></Campo>
          </div>
          <div className="col-span-2 sm:col-span-1">
            {conMappa ? (
              <Campo nome="Tavolo" gruppo>
                <div className="flex gap-2">
                  <button type="button" onClick={() => setMappa(true)} className={`${btn} flex-1 min-w-0 min-h-[52px] px-4 flex items-center gap-2.5 text-left`}>
                    <MapPin size={20} className="text-gold shrink-0" />
                    <span className="truncate">{tavolo ? `${tavolo.nome}, ${salaDi(tavolo)}` : 'Scegli sulla mappa'}</span>
                  </button>
                  {tavolo && <button type="button" onClick={() => cambia({ tavolo_id: undefined })} aria-label="Togli tavolo" className={btnTesta}><X size={20} /></button>}
                </div>
              </Campo>
            ) : (
              <Campo nome="Tavolo">
                <select value={form.tavolo_id || ''} onChange={e => cambia({ tavolo_id: e.target.value || undefined })} className={campo}>
                  <option value="">Nessun tavolo</option>
                  {tavoli.map(t => <option key={t.id} value={t.id}>{t.nome} ({salaDi(t)})</option>)}
                </select>
              </Campo>
            )}
          </div>
          {vicine.length > 0 && (
            <p className="col-span-2 px-4 py-3 rounded-2xl bg-[#43330D] text-[#FCD34D] text-[15px] font-medium">
              Sul {tavolo?.nome} c'è già {vicine.map(r => `${r.nome} alle ${r.ora?.slice(0, 5)}`).join(', ')}
            </p>
          )}
          <div className="col-span-2">
            <Campo nome="Note"><textarea rows={2} placeholder="Allergie, seggiolone, richieste" value={form.note || ''} onChange={e => cambia({ note: e.target.value })} className={`${campo} resize-none`} /></Campo>
          </div>
        </div>
      </Foglio>
      {mappa && (
        <Foglio titolo="Scegli il tavolo" sotto={`${persone} ${persone === 1 ? 'persona' : 'persone'}`} onChiudi={() => setMappa(false)} centrato largo>
          <MiniTableMap tables={tavoli} selectedId={form.tavolo_id} notes={note} onSelect={t => { cambia({ tavolo_id: t.id }); setMappa(false); }} />
        </Foglio>
      )}
    </>
  );
}
