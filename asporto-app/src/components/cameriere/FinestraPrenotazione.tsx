import { useState } from 'react';
import { X } from 'lucide-react';
import { nomeCorto } from '../../lib/tableStatus';
import type { Reservation, Tavolo } from '../../types/entities';
import Dialog from '../Dialog';

/** Nuova prenotazione, o modifica di `prenotazione`. `iniziale`: i campi già compilati. */
export default function FinestraPrenotazione({ prenotazione, iniziale, tavoli, onSalva, onElimina, onChiudi }: {
  prenotazione?: Reservation; iniziale: Partial<Reservation>; tavoli: Tavolo[];
  onSalva: (dati: Partial<Reservation>) => void; onElimina: () => void; onChiudi: () => void;
}) {
  const [form, setForm] = useState(iniziale);
  const tavolo = tavoli.find(t => t.id === form.tavolo_id);
  return (
    <Dialog
      open
      onClose={onChiudi}
      label={prenotazione ? 'Modifica prenotazione' : 'Nuova prenotazione'}
      closeOnOverlay={false}
      overlayClassName="z-[140] items-center p-4 bg-black/90 backdrop-blur-xl animate-in zoom-in duration-200"
      panelClassName="bg-surface border border-surface-light w-full max-w-sm rounded-[32px] shadow-2xl overflow-hidden"
    >
        <div className="p-5">
          <div className="flex justify-between items-center mb-5">
            <div>
              <h2 className="text-lg font-black italic uppercase tracking-tighter text-white">{prenotazione ? 'Modifica' : 'Nuova'} <span className="text-gold">Prenotazione</span></h2>
              <p className="text-[12px] font-black text-gray-400 uppercase tracking-widest mt-0.5">
                {tavolo ? `Tavolo assegnato: ${nomeCorto(tavolo.nome)}` : 'Nessun tavolo assegnato'}
              </p>
            </div>
            <button onClick={onChiudi} aria-label="Chiudi" className="p-2 bg-charcoal rounded-xl text-gray-400 hover:text-white border border-surface-light">
              <X size={18} />
            </button>
          </div>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Nome Cliente</label>
              <input type="text" placeholder="es. Mario Rossi" value={form.nome} onChange={e => setForm({...form, nome: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Data</label>
                <input type="date" value={form.data} onChange={e => setForm({...form, data: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
              </div>
              <div className="space-y-1">
                <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Ora</label>
                <input type="time" value={form.ora} onChange={e => setForm({...form, ora: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Persone</label>
              <div className="flex items-center justify-between bg-charcoal border border-surface-light rounded-xl p-1.5 px-3">
                <button onClick={() => setForm({...form, persone: Math.max(1, (form.persone || 2) - 1)})} className="w-8 h-8 bg-surface rounded-lg text-gold active:scale-90 text-sm">-</button>
                <span className="text-xl font-black text-white">{form.persone}</span>
                <button onClick={() => setForm({...form, persone: (form.persone || 2) + 1})} className="w-8 h-8 bg-surface rounded-lg text-gold active:scale-90 text-sm">+</button>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Assegna Tavolo (Opzionale)</label>
              <select
                value={form.tavolo_id || ''}
                onChange={e => setForm({...form, tavolo_id: e.target.value || undefined})}
                className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all appearance-none"
              >
                <option value="">Nessun tavolo</option>
                {tavoli.map(t => (
                  <option key={t.id} value={t.id}>{t.nome} ({t.sala})</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-[12px] font-black text-gray-400 uppercase tracking-widest ml-1">Note</label>
              <input type="text" placeholder="es. un seggiolone" value={form.note || ''} onChange={e => setForm({...form, note: e.target.value})} className="w-full bg-charcoal border border-surface-light rounded-xl p-3 text-sm text-white font-bold outline-none focus:border-gold transition-all" />
            </div>
            <div className="grid gap-2 mt-4">
              <button onClick={() => onSalva(form)} className="w-full bg-gold text-black font-black py-4 rounded-xl text-base shadow-xl active:scale-95 transition-all">
                {prenotazione ? 'SALVA MODIFICHE' : 'CONFERMA PRENOTAZIONE'}
              </button>
              {prenotazione && (
                <button onClick={onElimina} className="w-full bg-red-500/10 text-red-500 font-black py-2.5 rounded-xl text-[12px] uppercase tracking-widest">
                  ELIMINA PRENOTAZIONE
                </button>
              )}
            </div>
          </div>
        </div>
    </Dialog>
  );
}
