import { useCallback, useEffect, useState } from 'react';
import { BookOpen, CalendarPlus, Pencil, ShoppingBag, X } from 'lucide-react';
import { SETTINGS_KEYS, useSetting } from '../../lib/appSettings';
import { toLocalISODate } from '../../lib/dateUtils';
import { newUniqueId } from '../../lib/id';
import { supabase } from '../../lib/supabase';
import { phonesMatch, type WaChat } from '../../lib/whatsapp';
import type { Reservation } from '../../types/entities';
import { Campo, Contatore } from '../gestione/Pezzi';
import { btnTesta, campo, riquadro } from '../gestione/stile';
import { btn, btnOro } from '../sala/ui';
import { useToast } from '../Toast';
import { giornoPrenotazione } from './date';

const DEFAULT_QUICK_REPLIES = [
  'Ciao! Grazie per averci scritto 😊 Come possiamo aiutarti?',
  'Per stasera siamo al completo, ci dispiace! Vuoi prenotare per un altro giorno?',
  'Il tuo ordine è pronto per il ritiro 🍕',
  'Siamo aperti a pranzo e a cena. Ti aspettiamo!',
];

const rispostaPronta = `${riquadro} w-full min-h-12 px-4 py-3 text-left text-base active:scale-[0.98] transition disabled:opacity-40`;

/** Pannello accanto alla chat: prenotazione, asporto e risposte pronte. Scrive nel messaggio, non lo invia. */
export default function AzioniRapide({ chat, onScrivi, onChiudi, onAsporto }: {
  chat: WaChat | null; onScrivi: (testo: string) => void; onChiudi: () => void; onAsporto: (nome: string) => void;
}) {
  const { addToast } = useToast();
  const [restaurantName] = useSetting(SETTINGS_KEYS.restaurantName, 'IL GIRASOLE');
  const [repliesRaw, setRepliesRaw] = useSetting(SETTINGS_KEYS.whatsappQuickReplies, DEFAULT_QUICK_REPLIES.join('\n'));
  const [editingReplies, setEditingReplies] = useState(false);
  const [repliesDraft, setRepliesDraft] = useState('');
  const [showResForm, setShowResForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [upcoming, setUpcoming] = useState<Reservation[]>([]);
  const [form, setForm] = useState({ nome: '', telefono: '', data: toLocalISODate(), ora: '20:00', persone: 2, note: '' });

  const replies = repliesRaw.split('\n').map(r => r.trim()).filter(Boolean);
  const name = chat ? (chat.name || '') : '';
  const phone = chat?.phone || '';

  // Prenotazioni future dello stesso numero
  const loadUpcoming = useCallback(async () => {
    if (!supabase || !phone) { setUpcoming([]); return; }
    const { data } = await supabase.from('prenotazioni')
      .select('*')
      .gte('data', toLocalISODate())
      .neq('status', 'ANNULLATA')
      .not('telefono', 'is', null)
      .order('data').order('ora');
    setUpcoming(((data || []) as Reservation[]).filter(r => phonesMatch(r.telefono, phone)));
  }, [phone]);

  useEffect(() => { void loadUpcoming(); }, [loadUpcoming]);

  useEffect(() => {
    setShowResForm(false);
    setForm(f => ({ ...f, nome: name, telefono: phone ? `+${phone}` : '', data: toLocalISODate(), note: '' }));
  }, [chat?.jid, name, phone]);

  async function salvaPrenotazione() {
    if (!supabase || !form.nome.trim() || !form.data || !form.ora) return;
    setSaving(true);
    const { error } = await supabase.from('prenotazioni').insert([{
      id: newUniqueId(),
      nome: form.nome.trim(),
      telefono: form.telefono.trim() || null,
      data: form.data,
      ora: form.ora,
      persone: form.persone,
      status: 'CONFERMATA',
      note: form.note.trim() || null,
    }]);
    setSaving(false);
    if (error) {
      addToast({ type: 'error', title: 'Prenotazione non salvata', message: 'Riprova tra poco.' });
      return;
    }
    addToast({ type: 'success', title: 'Prenotazione salvata' });
    setShowResForm(false);
    void loadUpcoming();
    if (chat) {
      onScrivi(`Ciao ${form.nome.trim()}! ✅ Prenotazione confermata per ${form.persone} ${form.persone === 1 ? 'persona' : 'persone'} ${giornoPrenotazione(form.data)} alle ${form.ora}. A presto da ${restaurantName}!`);
    }
  }

  return (
    <aside className="absolute right-0 inset-y-0 z-20 w-[min(24rem,92vw)] lg:static lg:w-80 xl:w-96 shrink-0 bg-charcoal border-l border-surface-light flex flex-col min-h-0">
      <div className="shrink-0 px-4 py-3 flex items-center gap-3">
        <h2 className="flex-1 text-xl font-bold">Azioni rapide</h2>
        <button onClick={onChiudi} aria-label="Chiudi azioni rapide" className={`${btnTesta} lg:hidden`}><X size={21} /></button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 pb-8 flex flex-col gap-5">
        <div className="grid grid-cols-2 gap-2.5">
          <button onClick={() => setShowResForm(v => !v)} aria-pressed={showResForm} className={`min-h-24 p-3 rounded-[20px] flex flex-col items-center justify-center gap-2 text-base font-semibold active:scale-[0.97] transition ${showResForm ? 'bg-white text-black' : 'bg-[#123449] text-[#7DD3FC]'}`}>
            <CalendarPlus size={26} /> Prenotazione
          </button>
          <button onClick={() => onAsporto(name)} className="min-h-24 p-3 rounded-[20px] bg-[#43330D] text-[#FCD34D] flex flex-col items-center justify-center gap-2 text-base font-semibold active:scale-[0.97] transition">
            <ShoppingBag size={26} /> Asporto
          </button>
        </div>

        {showResForm && (
          <form onSubmit={e => { e.preventDefault(); void salvaPrenotazione(); }} className={`${riquadro} p-4 flex flex-col gap-3`}>
            <h3 className="text-lg font-bold">Nuova prenotazione</h3>
            <Campo nome="Nome"><input value={form.nome} onChange={e => setForm({ ...form, nome: e.target.value })} required className={campo} /></Campo>
            <Campo nome="Telefono"><input type="tel" value={form.telefono} onChange={e => setForm({ ...form, telefono: e.target.value })} className={campo} /></Campo>
            <Campo nome="Giorno"><input type="date" value={form.data} onChange={e => setForm({ ...form, data: e.target.value })} required className={campo} /></Campo>
            <Campo nome="Ora"><input type="time" value={form.ora} onChange={e => setForm({ ...form, ora: e.target.value.slice(0, 5) })} required className={campo} /></Campo>
            <Campo nome="Persone" gruppo><Contatore valore={form.persone} nome="persone" onCambia={persone => setForm({ ...form, persone })} /></Campo>
            <Campo nome="Note"><input value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="Allergie, seggiolone" className={campo} /></Campo>
            <button type="submit" disabled={saving || !form.nome.trim()} className={`${btnOro} min-h-14 px-4 text-lg`}>{saving ? 'Salvo…' : 'Prenota'}</button>
            {chat && <p className="text-[15px] text-gray-300">Poi trovi la conferma già scritta: rileggila e inviala.</p>}
          </form>
        )}

        {chat && phone && (
          <section className="flex flex-col gap-2">
            <h3 className="text-lg font-bold">Prenotazioni di questo numero</h3>
            {upcoming.length === 0 && <p className="text-[15px] text-gray-300">Nessuna in arrivo</p>}
            {upcoming.map(r => (
              <div key={r.id} className={`${riquadro} px-4 py-3`}>
                <p className="text-base font-semibold first-letter:uppercase">{giornoPrenotazione(r.data)} alle {r.ora?.slice(0, 5)}</p>
                <p className="text-[15px] text-gray-300">{r.nome}, {r.persone} {r.persone === 1 ? 'persona' : 'persone'}{r.note ? `. ${r.note}` : ''}</p>
              </div>
            ))}
          </section>
        )}

        <section className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <h3 className="flex-1 text-lg font-bold">Risposte pronte</h3>
            <button onClick={() => { setRepliesDraft(replies.join('\n')); setEditingReplies(v => !v); }} aria-label="Modifica risposte rapide" aria-pressed={editingReplies} className={btnTesta}><Pencil size={19} /></button>
          </div>
          {editingReplies ? (
            <>
              <Campo nome="Una risposta per riga">
                <textarea value={repliesDraft} onChange={e => setRepliesDraft(e.target.value)} rows={8} className={`${campo} resize-y`} />
              </Campo>
              <div className="flex gap-2.5">
                <button onClick={() => setEditingReplies(false)} className={`${btn} h-14 px-5 text-base`}>Annulla</button>
                <button onClick={() => { setRepliesRaw(repliesDraft); setEditingReplies(false); }} className={`${btnOro} flex-1 h-14 text-lg`}>Salva</button>
              </div>
            </>
          ) : (
            <>
              {!chat && <p className="text-[15px] text-gray-300">Apri una chat per usarle.</p>}
              {replies.map((r, i) => <button key={i} onClick={() => onScrivi(r)} disabled={!chat} className={rispostaPronta}>{r}</button>)}
              <button onClick={() => onScrivi(`Ecco il nostro menu: ${window.location.origin}/menu`)} disabled={!chat} className={`${rispostaPronta} flex items-center gap-2.5 font-semibold`}>
                <BookOpen size={20} className="text-gold shrink-0" /> Link al menu
              </button>
            </>
          )}
        </section>
      </div>
    </aside>
  );
}
