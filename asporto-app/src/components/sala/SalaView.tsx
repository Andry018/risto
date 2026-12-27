import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { LayoutGrid, Map as MapIcon, X } from 'lucide-react';
import type { Order, Reservation, Tavolo } from '../../types/entities';
import { supabase } from '../../lib/supabase';
import { syncManager } from '../../lib/OfflineSync';
import { useSala } from '../../hooks/useSala';
import { SALE, salaDi } from '../../lib/salas';
import { confirmedFor, pickReservation, syncTableReservationStatus } from '../../lib/tableReservations';
import { minutiDa, nomeCorto, STATO_TAVOLO, statoTavolo, type StatoTavolo } from '../../lib/tableStatus';
import { cambiaDivisione, divisionePossibile } from '../../lib/tavoliDivisi';
import { parseAperturaFromNote, setAperturaInNote, clearAperturaInNote } from '../../lib/tableUtils';
import { useToast } from '../Toast';
import { usePrompt } from '../PromptModal';
import BarraSezioni from './BarraSezioni';
import PianoSala, { type TavoloVista } from './PianoSala';
import PannelloArrivi from './PannelloArrivi';
import PannelloConto from './PannelloConto';

const VISTA_KEY = 'risto_sala_vista';
/** Un arrivo o un asporto entro questi minuti (o già in ritardo) è urgente */
const URGENTE_MIN = 15;
/** Una prenotazione non arrivata dopo 90 minuti esce dall'elenco (come in tableReservations) */
const SCADUTA_MIN = 90;

const PLURALE = { libero: 'liberi', occupato: 'occupati', prenotato: 'prenotati' } as const;

const minutiGiorno = (hhmm?: string | null) => { const [h, m] = (hhmm || '').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
const stessaSala = (a: string, b: string) => a.trim().toUpperCase() === b.trim().toUpperCase();

/** Home del tablet: la sala con i tavoli e, a destra, gli arrivi oppure il conto del tavolo toccato. */
export default function SalaView() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { addToast } = useToast();
  const { prompt } = usePrompt();
  const { tavoli, ordini, prenotazioni, caricamento, aggiorna, salvaTavolo, salvaOrdine, eliminaOrdini } = useSala();
  const [now, setNow] = useState(() => new Date());
  const [salaScelta, setSalaScelta] = useState<string | null>(null);
  const [vista, setVista] = useState<'mappa' | 'griglia'>(() => (localStorage.getItem(VISTA_KEY) === 'griglia' ? 'griglia' : 'mappa'));
  /** In attesa che si tocchi un tavolo libero: per spostare un conto, o per dare un tavolo a una prenotazione */
  const [attesa, setAttesa] = useState<{ sposta: Tavolo } | { assegna: Reservation } | null>(null);

  const [dividendo, setDividendo] = useState(false);

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);

  const tavoloId = params.get('tavolo');
  const contoId = params.get('conto');
  const tavolo = tavoli.find(t => t.id === tavoloId);
  // La sala segue il tavolo aperto dal link (es. tornando dalla cassa) finché non se ne tocca un'altra
  const sala = salaScelta ?? (tavolo ? salaDi(tavolo) : SALE[0]);

  const scegli = (p: { tavolo?: string; conto?: string }) => setParams(p, { replace: true });
  const deseleziona = () => scegli({});

  const adessoMin = now.getHours() * 60 + now.getMinutes();
  const perNome = new Map<string, Order>();
  // ordini dal più recente: come la cassa, vale l'ultima comanda aperta del tavolo
  for (const o of ordini) if (!perNome.has(o.nome_cliente)) perNome.set(o.nome_cliente, o);

  const vede = (t: Tavolo): TavoloVista => {
    const ordine = t.status === 'OCCUPATO' ? perNome.get(t.nome) : undefined;
    const prenotazione = t.status === 'OCCUPATO' ? undefined : pickReservation(
      confirmedFor(prenotazioni, t.id).filter(r => minutiGiorno(r.ora) + SCADUTA_MIN >= adessoMin), now);
    return { tavolo: t, ordine, prenotazione, mins: t.status === 'OCCUPATO' ? minutiDa(ordine?.created_at ?? parseAperturaFromNote(t.note), now.getTime()) : null };
  };
  const inSala = tavoli
    .filter(t => stessaSala(salaDi(t), sala))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'it', { numeric: true }))
    .map(vede);

  const nomiTavoli = new Set(tavoli.map(t => t.nome));
  const senzaTavolo = ordini.filter(o => !nomiTavoli.has(o.nome_cliente));
  const asporti = senzaTavolo.filter(o => o.tipo === 'asporto').sort((a, b) => minutiGiorno(a.orario_ritiro) - minutiGiorno(b.orario_ritiro));
  const sospesi = senzaTavolo.filter(o => o.tipo !== 'asporto');
  const arrivi = prenotazioni.filter(r => r.status === 'CONFERMATA' && minutiGiorno(r.ora) + SCADUTA_MIN >= adessoMin);
  const urgenti = [...arrivi.map(r => r.ora), ...asporti.map(o => o.orario_ritiro)].filter(o => minutiGiorno(o) - adessoMin <= URGENTE_MIN).length;

  const conteggi = inSala.reduce<Partial<Record<StatoTavolo, number>>>((acc, v) => {
    const s = statoTavolo(v.tavolo, v.mins); acc[s] = (acc[s] || 0) + 1; return acc;
  }, {});

  function tocca(t: Tavolo) {
    if (attesa && 'sposta' in attesa) {
      if (t.id === attesa.sposta.id) { setAttesa(null); return; }
      sposta(attesa.sposta, t);
      return;
    }
    if (attesa) { void assegna(attesa.assegna, t); return; }
    if (t.id === tavoloId) deseleziona();
    else scegli({ tavolo: t.id });
  }

  function sposta(da: Tavolo, a: Tavolo) {
    if (a.status === 'OCCUPATO') { addToast({ type: 'warning', title: 'Tavolo occupato', message: `${a.nome} non è libero.` }); return; }
    ordini.filter(o => o.nome_cliente === da.nome).forEach(o => salvaOrdine(o, { nome_cliente: a.nome }));
    const apertura = parseAperturaFromNote(da.note);
    salvaTavolo(a.id, {
      status: 'OCCUPATO', clienti: da.clienti, note: apertura ? setAperturaInNote(a.note, apertura) : clearAperturaInNote(a.note),
      ...(da.allergie ? { allergie: da.allergie } : {}),
    });
    salvaTavolo(da.id, { status: 'LIBERO', clienti: 0, note: clearAperturaInNote(da.note), allergie: '' });
    setAttesa(null);
    scegli({ tavolo: a.id });
    addToast({ type: 'success', title: 'Conto spostato', message: `Da ${da.nome} a ${a.nome}.`, duration: 3000 });
  }

  async function assegna(r: Reservation, t: Tavolo) {
    setAttesa(null);
    if (!supabase) return;
    const { error } = await supabase.from('prenotazioni').update({ tavolo_id: t.id }).eq('id', r.id);
    if (error) { addToast({ type: 'error', title: 'Tavolo non assegnato', message: 'Controlla la connessione e riprova.' }); return; }
    await syncTableReservationStatus(t.id);
    addToast({ type: 'success', title: `${r.nome} al ${t.nome}`, message: `${r.persone} persone, ore ${r.ora?.slice(0, 5)}.`, duration: 3000 });
    void aggiorna();
  }

  /** 6 → 6A e 6B, o il contrario */
  async function dividi(t: Tavolo, prenotazione?: Reservation) {
    setDividendo(true);
    const r = await cambiaDivisione(t);
    await aggiorna();
    setDividendo(false);
    if (!r.ok) { addToast({ type: 'warning', title: t.nome, message: r.messaggio, duration: 5000 }); return; }
    scegli({ tavolo: r.id });
    addToast({
      type: 'success', title: t.nome_intero ? 'Tavoli riuniti' : 'Tavolo diviso', duration: 4000,
      message: !t.nome_intero && prenotazione ? `${r.messaggio}. ${prenotazione.nome} resta sul primo.` : r.messaggio,
    });
  }

  const allaCassa = (t: Tavolo) => navigate(`/pos?tableId=${t.id}&tableName=${encodeURIComponent(t.nome)}&da=sala`);

  async function apri(t: Tavolo, coperti: number, r?: Reservation) {
    salvaTavolo(t.id, { status: 'OCCUPATO', clienti: coperti, note: setAperturaInNote(t.note, new Date().toISOString()) });
    if (r && supabase) {
      const { error } = await supabase.from('prenotazioni').update({ status: 'ARRIVATA' }).eq('id', r.id);
      if (error) addToast({ type: 'warning', title: 'Prenotazione da segnare', message: `Il tavolo è aperto, ma ${r.nome} non risulta ancora arrivato.` });
    }
    // La cassa legge i coperti dal tavolo per aggiungere il COPERTO: prima deve essere salvato
    await syncManager.sync();
    allaCassa(t);
  }

  const libera = (t: Tavolo, soloSeChiuso?: string) => salvaTavolo(t.id, { status: 'LIBERO', clienti: 0, note: clearAperturaInNote(t.note), allergie: '' }, soloSeChiuso);

  async function nuovoConto() {
    const nome = (await prompt({ title: 'Nuovo conto', message: 'Per feste, eventi o clienti senza tavolo. Che nome diamo?', defaultValue: '' }))?.trim();
    if (nome) navigate(`/pos?tableName=${encodeURIComponent(nome)}`);
  }

  const cambiaVista = (v: 'mappa' | 'griglia') => { setVista(v); try { localStorage.setItem(VISTA_KEY, v); } catch { /* vale per questa volta */ } };

  const vistaTavolo = tavolo && vede(tavolo);
  const divisione = tavolo && divisionePossibile(tavolo);
  const conto = contoId ? ordini.find(o => o.id === contoId) : undefined;
  const titoloConto = conto?.nome_cliente ?? 'Conto';

  return (
    <div className="h-dvh flex flex-col bg-charcoal text-white overflow-hidden">
      <BarraSezioni now={now} />
      <div className="flex-1 min-h-0 flex portrait:flex-col">
        <main className="flex-1 min-w-0 min-h-0 p-4 flex flex-col gap-3">
          {attesa ? (
            <div className="shrink-0 min-h-12 pl-4 pr-1 rounded-2xl bg-sky-400 text-black flex items-center gap-3">
              <span className="flex-1 font-semibold">{'sposta' in attesa ? `Tocca il tavolo libero dove spostare ${attesa.sposta.nome}` : `Tocca il tavolo per ${attesa.assegna.nome}, ${attesa.assegna.persone} persone`}</span>
              <button onClick={() => setAttesa(null)} aria-label="Annulla" className="w-11 h-11 flex items-center justify-center"><X size={22} /></button>
            </div>
          ) : (
            <div className="shrink-0 flex items-center gap-2">
              <div className="flex gap-2 overflow-x-auto hide-scrollbar">
                {SALE.map(s => (
                  <button key={s} onClick={() => { setSalaScelta(s); }} aria-pressed={stessaSala(s, sala)}
                    className={`h-12 px-4 rounded-2xl border font-semibold text-base whitespace-nowrap active:scale-95 ${stessaSala(s, sala) ? 'bg-white border-white text-black' : 'bg-surface border-surface-light text-gray-300'}`}>{s}</button>
                ))}
              </div>
              <div className="ml-auto shrink-0 flex p-1 rounded-2xl bg-surface border border-surface-light">
                {([['mappa', MapIcon, 'Mappa'], ['griglia', LayoutGrid, 'Griglia']] as const).map(([v, Icona, nome]) => (
                  <button key={v} onClick={() => cambiaVista(v)} aria-pressed={vista === v} aria-label={nome} className={`w-11 h-10 rounded-xl flex items-center justify-center ${vista === v ? 'bg-surface-light text-white' : 'text-gray-400'}`}><Icona size={20} /></button>
                ))}
              </div>
            </div>
          )}
          <div className="shrink-0 flex flex-wrap gap-x-4 gap-y-1 text-[15px] font-medium text-gray-300">
            {(Object.keys(STATO_TAVOLO) as StatoTavolo[]).filter(s => conteggi[s]).map(s => (
              <span key={s} className="flex items-center gap-1.5"><span className={`w-2.5 h-2.5 rounded-full ${STATO_TAVOLO[s].pieno}`} /><b className="text-white tabular-nums">{conteggi[s]}</b> {s === 'ritardo' ? 'da controllare' : conteggi[s] === 1 ? STATO_TAVOLO[s].label.toLowerCase() : PLURALE[s]}</span>
            ))}
          </div>
          {caricamento
            ? <p className="flex-1 flex items-center justify-center text-gray-400">Carico la sala…</p>
            : <PianoSala tavoli={inSala} vista={vista} scelto={tavoloId} soloLiberi={!!attesa} onTocca={tocca} />}
        </main>

        <aside aria-label={tavolo ? tavolo.nome : contoId ? titoloConto : 'Arrivi e conti aperti'}
          className="shrink-0 w-[340px] xl:w-[380px] portrait:w-full portrait:h-[50%] p-4 flex flex-col bg-surface border-l border-surface-light portrait:border-l-0 portrait:border-t">
          {vistaTavolo ? (
            <PannelloConto
              key={vistaTavolo.tavolo.id}
              titolo={/^\d+\w?$/.test(nomeCorto(vistaTavolo.tavolo.nome)) ? `Tavolo ${nomeCorto(vistaTavolo.tavolo.nome)}` : vistaTavolo.tavolo.nome}
              {...vistaTavolo}
              urgenti={urgenti}
              onChiudi={deseleziona}
              onAggiungi={() => allaCassa(vistaTavolo.tavolo)}
              onSposta={() => setAttesa({ sposta: vistaTavolo.tavolo })}
              onApri={c => void apri(vistaTavolo.tavolo, c, vistaTavolo.prenotazione)}
              divisione={divisione ? { nome: divisione.nome, onCambia: () => void dividi(vistaTavolo.tavolo, vistaTavolo.prenotazione), inCorso: dividendo } : undefined}
              onSalvaOrdine={salvaOrdine}
              onSaldato={() => { libera(vistaTavolo.tavolo, vistaTavolo.ordine?.id); deseleziona(); }}
              onElimina={() => { eliminaOrdini({ nome_cliente: vistaTavolo.tavolo.nome }); libera(vistaTavolo.tavolo); deseleziona(); }}
            />
          ) : contoId ? (
            <PannelloConto
              key={contoId}
              titolo={titoloConto}
              ordine={conto}
              mins={null}
              urgenti={urgenti}
              onChiudi={deseleziona}
              onAggiungi={() => navigate(`/pos?tableName=${encodeURIComponent(titoloConto)}&orderId=${contoId}&da=sala`)}
              onSposta={() => {}}
              onApri={() => {}}
              onSalvaOrdine={salvaOrdine}
              onSaldato={deseleziona}
              onElimina={() => { eliminaOrdini({ id: contoId }); deseleziona(); }}
            />
          ) : (
            <PannelloArrivi
              arrivi={arrivi} asporti={asporti} sospesi={sospesi} tavoli={tavoli}
              adesso={now.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' })}
              onArrivo={r => (r.tavolo_id && tavoli.some(t => t.id === r.tavolo_id) ? (setSalaScelta(null), scegli({ tavolo: r.tavolo_id })) : setAttesa({ assegna: r }))}
              onConto={o => scegli({ conto: o.id })}
              onNuovoConto={() => void nuovoConto()}
              onAsporto={() => navigate('/takeaway')}
              onVendita={() => navigate('/pos')}
            />
          )}
        </aside>
      </div>
    </div>
  );
}
