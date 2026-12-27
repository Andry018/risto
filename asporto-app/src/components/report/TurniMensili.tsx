import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, RefreshCw, Users } from 'lucide-react';
import { toLocalISODate } from '../../lib/dateUtils';
import { getStaffUsers } from '../../lib/staffAuth';
import { supabase } from '../../lib/supabase';
import { reloadTurniFromDb } from '../../lib/turni';
import { Vuoto } from '../gestione/Pezzi';
import { btnTesta, riquadro } from '../gestione/stile';
import { useToast } from '../Toast';

const RUOLI: Record<string, string> = { admin: 'Amministratore', waiter: 'Sala', kitchen: 'Cucina' };

/** Quanti pranzi e quante sere ha fatto ognuno nel mese. */
export default function TurniMensili() {
  const { addToast } = useToast();
  const [mese, setMese] = useState(() => toLocalISODate().slice(0, 7));
  const [turni, setTurni] = useState<{ user_id: string; data: string; turno: string }[]>([]);
  const [anno, m] = mese.split('-').map(Number);
  const giorni = new Date(anno, m, 0).getDate();

  async function carica(quale: string, ultimo: number) {
    if (!supabase) return;
    const { data } = await supabase.from('turni').select('user_id, data, turno').gte('data', `${quale}-01`).lte('data', `${quale}-${String(ultimo).padStart(2, '0')}`);
    if (data) setTurni(data as { user_id: string; data: string; turno: string }[]);
  }
  useEffect(() => { void carica(mese, giorni); }, [mese, giorni]);

  async function ricarica() {
    const esito = await reloadTurniFromDb();
    if (!esito.success) { addToast({ type: 'error', title: 'Turni non ricaricati', message: 'Controlla la connessione e riprova.' }); return; }
    await carica(mese, giorni);
    addToast({ type: 'success', title: 'Turni ricaricati', message: `${esito.count} turni dal database` });
  }
  const sposta = (delta: number) => setMese(toLocalISODate(new Date(anno, m - 1 + delta, 1)).slice(0, 7));

  const persone = getStaffUsers().map(u => {
    const suoi = turni.filter(t => t.user_id === u.id);
    return {
      ...u,
      giorni: new Set(suoi.map(t => t.data)).size,
      pranzi: suoi.filter(t => t.turno === 'pranzo').length,
      sere: suoi.filter(t => t.turno === 'sera').length,
    };
  });

  return (
    <section className="max-w-3xl mx-auto flex flex-col gap-4 pb-4">
      <div className="flex items-center gap-2">
        <button onClick={() => sposta(-1)} aria-label="Mese prima" className={btnTesta}><ChevronLeft size={20} /></button>
        <h2 className="flex-1 text-center text-lg font-semibold first-letter:uppercase">{new Date(anno, m - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' })}</h2>
        <button onClick={() => sposta(1)} aria-label="Mese dopo" className={btnTesta}><ChevronRight size={20} /></button>
        <button onClick={() => void ricarica()} aria-label="Ricarica i turni" className={btnTesta}><RefreshCw size={19} /></button>
      </div>
      {persone.length === 0 ? (
        <Vuoto icona={<Users size={40} />} titolo="Nessun operatore" testo="Aggiungi il personale da Impostazioni." />
      ) : (
        <ul className="flex flex-col gap-2.5">
          {persone.map(u => (
            <li key={u.id} className={`${riquadro} p-4 flex flex-wrap items-center gap-x-6 gap-y-3`}>
              <div className="flex-1 min-w-[150px]">
                <p className="text-lg font-bold leading-tight break-words">{u.name}</p>
                <p className="text-[15px] text-gray-400">{RUOLI[u.role] ?? u.role}, {u.giorni} {u.giorni === 1 ? 'giorno' : 'giorni'} su {giorni}</p>
              </div>
              <dl className="flex gap-5 text-center">
                {([['Pranzi', u.pranzi, 'text-[#FCD34D]'], ['Sere', u.sere, 'text-[#7DD3FC]'], ['Turni', u.pranzi + u.sere, 'text-white']] as const).map(([nome, n, tono]) => (
                  <div key={nome} className="w-14 flex flex-col-reverse">
                    <dt className="text-[15px] text-gray-300">{nome}</dt>
                    <dd className={`text-2xl font-bold tabular-nums ${n ? tono : 'text-gray-500'}`}>{n}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
