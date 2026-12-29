import { useState } from 'react';
import { AlertTriangle, ArrowLeft, DoorOpen, Minus, Percent, Plus, SquareSplitHorizontal, X } from 'lucide-react';
import type { CustomizedItem, Order, Pagamento, Reservation, Tavolo } from '../../types/entities';
import { supabase, IS_DEMO_MODE } from '../../lib/supabase';
import { syncManager } from '../../lib/OfflineSync';
import { newUniqueId } from '../../lib/id';
import { roundCents } from '../../lib/priceUtils';
import { daPagare, giaPagato, righeConto, romanaInCorso, totalePieno } from '../../lib/conto';
import { applySconto, NESSUNO_SCONTO, sameSconto, scontoFromOrder, scontoLabel, scontoToOrder, type Sconto } from '../../lib/sconto';
import { STATO_TAVOLO, statoTavolo, durataBreve } from '../../lib/tableStatus';
import { printPreContoViaAgent, printErrorMessage } from '../../lib/lanPrint';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../../lib/printConfig';
import { requireManagerPin } from '../../lib/staffAuth';
import { useRearScreen } from '../../lib/rearScreen';
import { useToast } from '../Toast';
import { useConfirm } from '../ConfirmModal';
import CashPaymentModal from '../CashPaymentModal';
import CardPaymentModal from '../CardPaymentModal';
import NumericKeypad from '../NumericKeypad';
import DividiConto, { type ParteDaPagare } from './DividiConto';
import { btn, btnOro, euro } from './ui';

type Modo = 'conto' | 'dividi' | 'paga' | 'altro' | 'sconto';

interface Props {
  titolo: string;
  /** assente = conto senza tavolo (asporto o sospeso) */
  tavolo?: Tavolo;
  ordine?: Order;
  mins: number | null;
  prenotazione?: Reservation;
  /** Arrivi e asporti che non possono aspettare: il pannello li copre, il numero sulla X li ricorda */
  urgenti: number;
  onChiudi: () => void;
  onAggiungi: () => void;
  onSposta: () => void;
  onApri: (coperti: number) => void;
  /** Dividi in due un tavolo grande, o riunisci le due metà. Assente = non si può */
  divisione?: { nome: string; onCambia: () => void; inCorso: boolean };
  onSalvaOrdine: (ordine: Order, updates: Partial<Order>, incasso?: Pagamento) => void;
  /** Conto saldato (o tavolo senza comanda da liberare) */
  onSaldato: () => void;
  onElimina: () => void;
}

/** Riga d'ordine nella forma usata da stampa e schermo posteriore. Il prezzo comprende già le aggiunte. */
function comeCarrello(ordine: Order): CustomizedItem[] {
  return (ordine.carrello || []).map((i, n) => ({
    id: i.nome, nome: i.nome, prezzo: i.prezzo_unitario ?? 0, categoria: i.categoria || '', disponibile: true, ingredienti: [],
    quantity: i.quantity, portata: i.portata, uniqueId: String(n), notes: i.modifiche?.note || '',
    addedIngredients: (i.modifiche?.aggiunte || []).map(nome => ({ nome, prezzo: 0 })),
    removedIngredients: i.modifiche?.rimozioni || [],
  }));
}

/** Il conto sul server è ancora quello a schermo? Senza rete si va avanti con quello che si vede. */
async function contoCambiato(o: Order): Promise<boolean> {
  if (IS_DEMO_MODE || !supabase || !navigator.onLine || syncManager.getPendingCount() > 0) return false;
  const lettura = supabase.from('ordini').select('status, totale, pagamenti').eq('id', o.id).maybeSingle();
  const attesa = new Promise<null>(r => setTimeout(() => r(null), 2500));
  const res = await Promise.race([lettura, attesa]);
  if (!res || res.error) return false;
  const s = res.data as Pick<Order, 'status' | 'totale' | 'pagamenti'> | null;
  return !s || s.status !== 'IN_ATTESA' || daPagare(s) !== daPagare(o);
}

export default function PannelloConto(props: Props) {
  const { titolo, tavolo, ordine, mins, prenotazione, urgenti, onChiudi, onAggiungi, onSposta, onApri, divisione, onSalvaOrdine, onSaldato, onElimina } = props;
  const { addToast } = useToast();
  const { confirm } = useConfirm();
  const [modo, setModo] = useState<Modo>('conto');
  const [coperti, setCoperti] = useState(prenotazione?.persone || 2);
  const [stampa, setStampa] = useState(false);
  const [verifica, setVerifica] = useState(false);
  const [bozzaSconto, setBozzaSconto] = useState<{ tipo: 'percentuale' | 'fisso'; valore: string }>({ tipo: 'percentuale', valore: '' });
  /** Pagamento in corso: l'ordine è quello del momento in cui si è premuto Contanti/Carta */
  const [pagamento, setPagamento] = useState<{ metodo: Pagamento['metodo']; parte: ParteDaPagare; ordine: Order } | null>(null);

  const occupato = tavolo?.status === 'OCCUPATO';
  const righe = ordine ? righeConto(ordine) : [];
  const saldo = ordine ? daPagare(ordine) : 0;
  const pagato = ordine ? giaPagato(ordine) : 0;
  const pieno = ordine ? totalePieno(ordine) : 0;
  const sconto: Sconto = ordine ? scontoFromOrder(ordine) : NESSUNO_SCONTO;
  const stato = tavolo ? STATO_TAVOLO[statoTavolo(tavolo, mins)] : null;

  const [carrelloSchermo, setCarrelloSchermo] = useState<{ di?: Order['carrello']; items: CustomizedItem[] }>({ items: [] });
  if (carrelloSchermo.di !== ordine?.carrello) setCarrelloSchermo({ di: ordine?.carrello, items: ordine ? comeCarrello(ordine) : [] });
  const schermo = useRearScreen({
    table: ordine ? titolo : null, cart: carrelloSchermo.items, total: saldo, status: pagamento?.metodo === 'carta' ? 'paying' : null,
  });

  async function avvia(metodo: Pagamento['metodo'], parte: ParteDaPagare) {
    if (!ordine || verifica) return;
    setVerifica(true);
    const cambiato = await contoCambiato(ordine);
    setVerifica(false);
    if (cambiato) {
      addToast({ type: 'warning', title: 'Conto appena cambiato', message: 'È stato modificato da un altro dispositivo. Controlla l\'importo e riprova.', duration: 5000 });
      window.dispatchEvent(new CustomEvent('sync-status-changed'));   // fa rileggere la sala
      return;
    }
    setPagamento({ metodo, parte, ordine });
  }

  function registra() {
    if (!pagamento) return;
    const { metodo, parte, ordine: base } = pagamento;
    // Se nel frattempo è arrivato un aggiornamento dello stesso ordine si parte da quello
    const o = ordine?.id === base.id ? ordine : base;
    const nuovo: Pagamento = {
      id: newUniqueId(), importo: parte.importo, metodo, at: new Date().toISOString(),
      ...(parte.righe?.length ? { righe: parte.righe } : {}),
      ...(parte.restanti ? { restanti: parte.restanti } : {}),
    };
    const pagamenti = [...(o.pagamenti || []), nuovo];
    const resto = daPagare({ totale: o.totale, pagamenti });
    setPagamento(null);
    if (resto > 0) {
      onSalvaOrdine(o, { pagamenti }, nuovo);
      addToast({ type: 'success', title: `Pagato ${euro(parte.importo)}`, message: `Restano ${euro(resto)} su ${titolo}.`, duration: 3000 });
      return;
    }
    onSalvaOrdine(o, { pagamenti, status: 'COMPLETATO' }, nuovo);
    schermo.pulse('paid', o.totale);
    addToast({ type: 'success', title: 'Conto chiuso', message: `${titolo}: ${euro(o.totale)}`, duration: 3000 });
    onSaldato();
  }

  /** Niente da incassare (sconto totale, o tavolo aperto senza comanda) */
  async function chiudiSenzaIncasso() {
    if (!await confirm({ title: `Chiudi ${titolo}`, message: ordine ? 'Non c\'è nulla da incassare. Chiudere il conto?' : 'Non ci sono piatti sul conto. Liberare il tavolo?' })) return;
    if (ordine) onSalvaOrdine(ordine, { status: 'COMPLETATO' });
    onSaldato();
  }

  async function preConto() {
    if (!ordine || stampa) return;
    setStampa(true);
    try {
      await printPreContoViaAgent(comeCarrello(ordine), titolo, Number(ordine.totale), getPrintAgentUrl(), getPrinterIp(), getPrinterPort(), tavolo?.clienti, undefined,
        { discount: roundCents(pieno - Number(ordine.totale)), discountLabel: scontoLabel(sconto), paid: pagato });
      addToast({ type: 'success', title: 'Pre-conto stampato', message: titolo, duration: 2500 });
    } catch (e) {
      addToast({ type: 'error', title: 'Stampa non riuscita', message: printErrorMessage(e), duration: 4500 });
    } finally {
      setStampa(false);
    }
  }

  function salvaSconto(nuovo: Sconto) {
    if (ordine && !sameSconto(nuovo, sconto)) onSalvaOrdine(ordine, { totale: applySconto(pieno, nuovo), ...scontoToOrder(nuovo) });
    setModo('conto');
  }

  async function elimina() {
    if (!(await requireManagerPin(tavolo ? 'liberare il tavolo senza vendita' : 'eliminare il conto'))) return;
    const ok = await confirm({
      title: tavolo ? 'Libera tavolo' : 'Elimina conto',
      message: `${pagato > 0 ? `ATTENZIONE: su questo conto sono già stati pagati ${euro(pagato)}, che spariranno dai report. ` : ''}La comanda viene CANCELLATA: non resta nei report né nello storico. Se è stata pagata usa invece Chiudi conto. Continuare?`,
      destructive: true,
    });
    if (ok) onElimina();
  }

  const info = occupato
    ? [`${tavolo.clienti} coperti`, mins !== null && (mins < 1 ? 'appena aperto' : `aperto da ${durataBreve(mins)}`)].filter(Boolean).join(', ')
    : prenotazione ? `${prenotazione.nome}, ${prenotazione.persone} persone alle ${prenotazione.ora?.slice(0, 5)}`
      : tavolo ? 'Nessuna prenotazione in arrivo'
        : ordine?.tipo === 'asporto' ? `Asporto, ritiro alle ${ordine.orario_ritiro?.slice(0, 5)}` : 'Conto sospeso';
  const sotto = modo !== 'conto';

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-3">
      <div className="shrink-0 flex items-center gap-3">
        {sotto && modo !== 'dividi' && (
          <button onClick={() => setModo(modo === 'sconto' ? 'altro' : 'conto')} aria-label="Torna al conto" className={`${btn} w-12 h-12 shrink-0 flex items-center justify-center`}><ArrowLeft size={20} /></button>
        )}
        <h1 className="min-w-0 truncate text-[28px] font-bold text-white leading-tight">{titolo}</h1>
        {stato && <span className={`shrink-0 text-[15px] font-semibold ${stato.testo}`}>{stato.label}</span>}
        <button onClick={onChiudi} aria-label={urgenti ? `Torna agli arrivi, ${urgenti} da guardare` : 'Torna agli arrivi'} className={`${btn} relative ml-auto w-12 h-12 shrink-0 flex items-center justify-center`}>
          <X size={22} />
          {urgenti > 0 && <span className="absolute -top-1.5 -right-1.5 min-w-6 h-6 px-1 rounded-full bg-sky-400 text-black text-[13px] font-bold flex items-center justify-center">{urgenti}</span>}
        </button>
      </div>

      {modo === 'conto' && <p className="shrink-0 text-base text-gray-300">{info}</p>}
      {tavolo?.allergie && modo === 'conto' && (
        <p className="shrink-0 px-3.5 py-2.5 rounded-xl bg-red-900 text-white font-semibold flex items-center gap-2"><AlertTriangle size={18} className="shrink-0" /> <span className="min-w-0 break-words">Allergie: {tavolo.allergie}</span></p>
      )}

      {/* ── Tavolo libero o prenotato: coperti e apri ── */}
      {tavolo && !occupato && (
        <>
          <div className="flex-1 min-h-0 overflow-y-auto pt-2 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <span className="text-[17px] font-semibold text-white">Quanti coperti?</span>
              <span className="flex items-center gap-3">
                <button onClick={() => setCoperti(c => Math.max(0, c - 1))} aria-label="Meno coperti" className={`${btn} w-12 h-12 flex items-center justify-center`}><Minus size={20} /></button>
                <span className="w-9 text-center text-3xl font-bold text-white tabular-nums">{coperti}</span>
                <button onClick={() => setCoperti(c => c + 1)} aria-label="Più coperti" className={`${btn} w-12 h-12 flex items-center justify-center`}><Plus size={20} /></button>
              </span>
            </div>
            <div className="grid grid-cols-4 portrait:grid-cols-8 gap-2.5">
              {[1, 2, 3, 4, 5, 6, 7, 8].map(n => (
                <button key={n} onClick={() => setCoperti(n)} aria-pressed={coperti === n} className={`h-14 rounded-2xl border text-xl font-semibold active:scale-95 ${coperti === n ? 'bg-white border-white text-black' : 'bg-surface-light/60 border-surface-light text-white'}`}>{n}</button>
              ))}
              <button onClick={() => setCoperti(0)} aria-pressed={coperti === 0} className={`col-span-full h-14 rounded-2xl border text-[17px] font-semibold active:scale-[0.98] ${coperti === 0 ? 'bg-white border-white text-black' : 'bg-surface-light/60 border-surface-light text-white'}`}>0, senza coperto</button>
            </div>
            {divisione && (
              <button onClick={divisione.onCambia} disabled={divisione.inCorso} className={`${btn} shrink-0 h-14 px-4 text-[17px] flex items-center justify-center gap-2.5`}><SquareSplitHorizontal size={20} /> {divisione.nome}</button>
            )}
          </div>
          <button onClick={() => onApri(coperti)} className={`${btnOro} shrink-0 h-16 text-xl`}>{prenotazione ? 'Check-in e apri' : 'Apri tavolo'}</button>
        </>
      )}

      {/* ── Aperto ma senza comanda ── */}
      {occupato && !ordine && modo === 'conto' && (
        <>
          <p className="flex-1 flex items-center justify-center text-center text-gray-400 font-medium">Nessuna comanda inviata</p>
          <div className="shrink-0 grid grid-cols-2 gap-2.5">
            <button onClick={onSposta} className={`${btn} h-[54px]`}>Sposta</button>
            <button onClick={() => void chiudiSenzaIncasso()} className={`${btn} h-[54px]`}>Libera tavolo</button>
          </div>
          <button onClick={onAggiungi} className={`${btnOro} shrink-0 h-16 text-xl`}>Aggiungi piatti</button>
        </>
      )}

      {!tavolo && !ordine && <p className="flex-1 flex items-center justify-center text-center text-gray-400 font-medium">Questo conto è stato chiuso</p>}

      {/* ── Conto ── */}
      {ordine && (occupato || !tavolo) && (modo === 'conto' || modo === 'paga') && (
        <>
          {modo === 'conto' && (
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
              {righe.map(r => (
                <div key={r.k} className={`min-h-[38px] py-1.5 flex items-start gap-2.5 border-b border-surface-light text-base ${r.restano === 0 ? 'opacity-45' : ''}`}>
                  <span className="w-6 shrink-0 font-semibold text-gray-400 tabular-nums">{r.quantity}</span>
                  <span className="flex-1 min-w-0 text-white">
                    {r.nome}
                    {r.dettagli.length > 0 && <span className="block text-sm text-amber-300/90">{r.dettagli.join(', ')}</span>}
                    {r.restano < r.quantity && <span className="block text-sm text-emerald-400">{r.restano === 0 ? 'pagato' : 'pagato in parte'}</span>}
                  </span>
                  <span className="shrink-0 font-medium text-white tabular-nums">{euro(r.prezzo * r.quantity)}</span>
                </div>
              ))}
            </div>
          )}
          {modo === 'paga' && <p className="flex-1 min-h-0 flex items-center justify-center text-lg text-gray-300">Come paga?</p>}
          <div className="shrink-0">
            {sconto.tipo && <p className="flex justify-between text-[15px] text-gray-400"><span>Sconto {scontoLabel(sconto)?.replace('.', ',')}</span><span className="tabular-nums">-{euro(roundCents(pieno - Number(ordine.totale)))}</span></p>}
            {pagato > 0 && <p className="flex justify-between text-[15px] text-emerald-400"><span>Già pagato</span><span className="tabular-nums">-{euro(pagato)}</span></p>}
            <p className="flex items-baseline justify-between"><span className="text-[17px] text-gray-300">{pagato > 0 ? 'Da pagare' : 'Totale'}</span><span className="text-4xl font-bold text-white tabular-nums">{euro(saldo)}</span></p>
          </div>
          {modo === 'conto' ? (
            <>
              <div className="shrink-0 grid grid-cols-2 portrait:grid-cols-4 gap-2.5">
                <button onClick={onAggiungi} className={`${btn} h-[52px]`}>Aggiungi piatti</button>
                <button onClick={() => void preConto()} disabled={stampa} className={`${btn} h-[52px]`}>{stampa ? 'Stampo…' : 'Pre-conto'}</button>
                <button onClick={() => setModo('dividi')} disabled={saldo <= 0} className={`${btn} h-[52px]`}>{romanaInCorso(ordine) ? 'Continua a dividere' : 'Dividi'}</button>
                <button onClick={() => setModo('altro')} className={`${btn} h-[52px]`}>Altro</button>
              </div>
              <button onClick={() => (saldo > 0 ? setModo('paga') : void chiudiSenzaIncasso())} className={`${btnOro} shrink-0 h-16 text-xl`}>Chiudi conto</button>
            </>
          ) : (
            <div className="shrink-0 grid grid-cols-2 gap-2.5">
              <button onClick={() => void avvia('contanti', { importo: saldo })} disabled={verifica} className={`${btnOro} h-20 text-xl`}>Contanti</button>
              <button onClick={() => void avvia('carta', { importo: saldo })} disabled={verifica} className={`${btnOro} h-20 text-xl`}>Carta</button>
            </div>
          )}
        </>
      )}

      {ordine && modo === 'dividi' && (
        <DividiConto key={(ordine.pagamenti || []).length} ordine={ordine} coperti={tavolo?.clienti || 2} bloccato={verifica || !!pagamento}
          onPaga={(m, p) => void avvia(m, p)} onIndietro={() => setModo('conto')} />
      )}

      {ordine && modo === 'altro' && (
        <div className="flex-1 min-h-0 flex flex-col gap-2.5 pt-2">
          <button onClick={() => { setBozzaSconto({ tipo: sconto.tipo || 'percentuale', valore: sconto.tipo ? String(sconto.valore) : '' }); setModo('sconto'); }} className={`${btn} h-14 px-4 flex items-center gap-3`}>
            <Percent size={18} className="text-gold" /> {sconto.tipo ? `Sconto ${scontoLabel(sconto)?.replace('.', ',')}, modifica` : 'Applica sconto'}
          </button>
          {tavolo && <button onClick={onSposta} className={`${btn} h-14 px-4 text-left`}>Sposta su un altro tavolo</button>}
          <button onClick={() => void elimina()} className="mt-auto h-14 px-4 rounded-2xl border border-rose-500/40 text-rose-300 font-semibold flex items-center gap-3 active:scale-[0.97]">
            <DoorOpen size={18} /> {tavolo ? 'Libera tavolo, cancella la comanda' : 'Elimina conto'}
          </button>
        </div>
      )}

      {ordine && modo === 'sconto' && (
        <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {(['percentuale', 'fisso'] as const).map(t => (
              <button key={t} onClick={() => setBozzaSconto({ tipo: t, valore: '' })} aria-pressed={bozzaSconto.tipo === t} className={`h-12 rounded-2xl border font-semibold ${bozzaSconto.tipo === t ? 'bg-white border-white text-black' : 'bg-charcoal border-surface-light text-gray-300'}`}>{t === 'percentuale' ? 'Percentuale' : 'In euro'}</button>
            ))}
          </div>
          <p className="text-right text-4xl font-bold text-white tabular-nums">{bozzaSconto.tipo === 'fisso' && '€'}{bozzaSconto.valore.replace('.', ',') || '0'}{bozzaSconto.tipo === 'percentuale' && '%'}</p>
          <NumericKeypad value={bozzaSconto.valore} onChange={valore => setBozzaSconto(b => ({ ...b, valore }))} allowDecimal={bozzaSconto.tipo === 'fisso'} />
          <div className="mt-auto grid grid-cols-2 gap-2.5">
            <button onClick={() => salvaSconto(NESSUNO_SCONTO)} disabled={!sconto.tipo} className={`${btn} h-14`}>Togli</button>
            <button
              onClick={() => { const v = parseFloat(bozzaSconto.valore); salvaSconto({ tipo: bozzaSconto.tipo, valore: bozzaSconto.tipo === 'percentuale' ? Math.min(100, v) : v }); }}
              disabled={!(parseFloat(bozzaSconto.valore) > 0)} className={`${btnOro} h-14`}>Applica</button>
          </div>
        </div>
      )}

      <CashPaymentModal open={pagamento?.metodo === 'contanti'} total={pagamento?.parte.importo ?? 0} onClose={() => setPagamento(null)} onConfirm={registra} />
      <CardPaymentModal
        open={pagamento?.metodo === 'carta'}
        totalAmount={pagamento?.parte.importo ?? 0}
        label={titolo}
        fiscalItems={!pagamento ? [] : pagamento.parte.importo === Number(pagamento.ordine.totale)
          ? righeConto(pagamento.ordine).map(r => ({ nome: r.nome, prezzo: roundCents(r.prezzo * r.quantity), quantita: r.quantity, iva: '10' as const }))
          : [{ nome: 'Quota conto', prezzo: pagamento.parte.importo, quantita: 1, iva: '10' as const }]}
        onClose={() => setPagamento(null)}
        onAllPaid={registra}
      />
    </div>
  );
}
