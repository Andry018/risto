import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { CustomizedItem, Product, Reservation, Tavolo } from '../types/entities';
import { toLocalISODate } from '../lib/dateUtils';
import { newUniqueId } from '../lib/id';
import { scontoLabel } from '../lib/sconto';
import { staffLogout, getCurrentUser } from '../lib/staffAuth';
import { divisionePossibile } from '../lib/tavoliDivisi';
import { hasTurno } from '../lib/turni';
import AltroTelefono from './cameriere/AltroTelefono';
import ArriviTelefono from './cameriere/ArriviTelefono';
import BarraTelefono, { type SezioneTelefono } from './cameriere/BarraTelefono';
import ContoTelefono from './cameriere/ContoTelefono';
import FinestraPrenotazione from './prenotazioni/FinestraPrenotazione';
import FinestraTurno from './cameriere/FinestraTurno';
import { AzioniTavolo, FoglioAllergie, FoglioCoperti, FoglioSposta, type AzioneTavolo } from './cameriere/FogliTavolo';
import MenuTelefono from './cameriere/MenuTelefono';
import SalaTelefono from './cameriere/SalaTelefono';
import TiraPerAggiornare from './cameriere/TiraPerAggiornare';
import { useAzioniTavolo } from './cameriere/useAzioniTavolo';
import { useContoTelefono } from './cameriere/useContoTelefono';
import { usePrenotazioni } from './cameriere/usePrenotazioni';
import { useSalaTelefono } from './cameriere/useSalaTelefono';
import { useStampaTelefono } from './cameriere/useStampaTelefono';
import { useTiraPerAggiornare } from './cameriere/useTiraPerAggiornare';
import BillsHistoryModal from './BillsHistoryModal';
import ChangelogModal from './ChangelogModal';
import { useConfirm } from './ConfirmModal';
import CustomItemModal from './CustomItemModal';
import PaninoBuilderModal from './PaninoBuilderModal';
import PrinterStatusBadge from './PrinterStatusBadge';
import ProductCustomizationModal from './ProductCustomizationModal';
import SyncStatusIndicator from './SyncStatusIndicator';
import TakeawayTabletView from './TakeawayTabletView';
import { euro } from './sala/ui';

type FoglioAperto = { tipo: 'azioni' | 'coperti' | 'allergie' | 'sposta' | 'storico'; id: string } | { tipo: 'apri'; id: string; coperti: number; prenotazione?: Reservation };

/**
 * Il telefono del cameriere: quale schermata si vede e quali finestre sono aperte.
 * Dati del locale in `useSalaTelefono`, tavolo aperto in `useContoTelefono`, scritture in `useAzioniTavolo`.
 */
export default function WaiterMobileView() {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const currentUser = getCurrentUser();
  const [activeRoom, setActiveRoom] = useState<string>('Principale');
  const [activeSection, setActiveSection] = useState<SezioneTelefono>('sala');
  const [foglio, setFoglio] = useState<FoglioAperto | null>(null);
  const [editingItem, setEditingItem] = useState<CustomizedItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [billsDayOpen, setBillsDayOpen] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);
  const [paninoModalOpen, setPaninoModalOpen] = useState(false);
  const [customItemModalOpen, setCustomItemModalOpen] = useState(false);
  const [turnoModalOpen, setTurnoModalOpen] = useState(false);
  /** Cresce quando si segna un turno: i turni stanno fuori da React */
  const [turnoTick, setTurnoTick] = useState(0);

  const chiediCoperti = (tavolo: Tavolo, coperti: number, prenotazione?: Reservation) => setFoglio({ tipo: 'apri', id: tavolo.id, coperti, prenotazione });
  const sala = useSalaTelefono();
  const conto = useContoTelefono(sala, chiediCoperti);
  /** Nuovo asporto: sta sopra la sala senza cambiare pagina, così le bozze dei tavoli non si perdono */
  const [asporto, setAsporto] = useState(false);
  const puoAsporto = currentUser?.role !== 'kitchen';
  const { orderActionBusy, transferBusy, saveOrder, saveAllergie, closeTable, freeTable, changeCovers, openTable, dividiTavolo, handleTransferTable } = useAzioniTavolo(sala, conto, () => setFoglio(null));
  const { printBusy, handlePrint, handlePreConto } = useStampaTelefono(sala, conto, saveOrder);
  const { modulo, chiudiModulo, openReservation, handleCheckIn, handleSaveReservation, handleDeleteReservation } = usePrenotazioni(sala, chiediCoperti);
  const { tables, products, ingredients, reservations, conti, tableApertura, loading, now, sottoTavolo } = sala;
  const {
    cart, selectedTable, currentPortata, activeTab, pendingSyncCount, tableDrafts, sconto, pagato, fullTotal, total, pending,
    setCurrentPortata, setActiveTab, selectTable, leaveTable,
    addToCart, removeOneOfProduct, togli, saveCustomization, removeFromCart, addPaninoToCart, addDuetto,
  } = conto;
  const { distanza, inCorso, gesti } = useTiraPerAggiornare(!selectedTable, sala.fetchInitialData);

  const apriPrenotazione = (prenotazione?: Reservation, tavolo?: Tavolo) => { setFoglio(null); openReservation(prenotazione, tavolo); };
  const chiudiPiatto = () => { setIsModalOpen(false); setEditingItem(null); };

  const openCustomization = (product: Product) => {
    setEditingItem({
      ...product,
      quantity: 1,
      addedIngredients: [],
      removedIngredients: [],
      notes: '',
      uniqueId: newUniqueId(),
      portata: currentPortata
    });
    setIsModalOpen(true);
  };

  const editCartItem = (item: CustomizedItem) => {
    setEditingItem({ ...item });
    setIsModalOpen(true);
  };

  /** Dal menu del tavolo: ogni voce chiude il menu e apre il suo foglio o la sua conferma. */
  function azioneTavolo(table: Tavolo, azione: AzioneTavolo) {
    if (azione === 'sposta' || azione === 'coperti' || azione === 'allergie' || azione === 'storico') { setFoglio({ tipo: azione, id: table.id }); return; }
    setFoglio(null);
    if (azione === 'preconto') void handlePreConto(table);
    else if (azione === 'ristampa') void handlePrint(table);
    else if (azione === 'chiudi') void closeTable(table);
    else void freeTable(table);
  }

  const tavoloFoglio = foglio && (selectedTable?.id === foglio.id ? selectedTable : tables.find(t => t.id === foglio.id));
  const divisioneFoglio = tavoloFoglio && divisionePossibile(tavoloFoglio);
  const pranzo = !!currentUser && hasTurno(currentUser.id, toLocalISODate(), 'pranzo');
  const sera = !!currentUser && hasTurno(currentUser.id, toLocalISODate(), 'sera');

  if (loading) return (
    <div className="min-h-screen bg-charcoal flex items-center justify-center">
      <div className="relative">
        <div className="w-12 h-12 border-2 border-gold/30 border-t-gold rounded-full animate-spin" />
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="w-2 h-2 bg-gold rounded-full animate-pulse" />
        </div>
      </div>
    </div>
  );

  if (asporto) return <TakeawayTabletView onChiudi={() => setAsporto(false)} />;

  return (
    <div
      {...gesti}
      className="h-dvh overflow-hidden bg-charcoal text-white font-sans flex flex-col max-w-2xl mx-auto relative border-x border-surface"
    >
      {distanza > 0 && !selectedTable && <TiraPerAggiornare distanza={distanza} inCorso={inCorso} />}

      {!selectedTable ? (
        <>
          {activeSection === 'sala' ? (
            <SalaTelefono
              tavoli={tables} sala={activeRoom} conti={conti} bozze={new Set(Object.keys(tableDrafts))} apertura={tableApertura}
              prenotazioni={reservations} now={now} stampante={<PrinterStatusBadge />}
              onSala={setActiveRoom} onTavolo={t => void selectTable(t)} onAzioni={t => setFoglio({ tipo: 'azioni', id: t.id })} onArrivi={() => setActiveSection('arrivi')}
            />
          ) : activeSection === 'arrivi' ? (
            <ArriviTelefono prenotazioni={reservations} tavoli={tables} onAsporto={puoAsporto ? () => setAsporto(true) : undefined} onNuova={() => apriPrenotazione()} onModifica={r => apriPrenotazione(r)} onArrivato={r => void handleCheckIn(r)} />
          ) : (
            <AltroTelefono
              key={turnoTick}
              user={currentUser}
              turno={pranzo && sera ? 'Pranzo e sera' : pranzo ? 'Pranzo' : sera ? 'Sera' : 'Non segnato'}
              inCoda={pendingSyncCount}
              onTurno={() => setTurnoModalOpen(true)}
              onConti={() => setBillsDayOpen(true)}
              onAsporto={puoAsporto ? () => setAsporto(true) : undefined}
              onNovita={() => setShowChangelog(true)}
              onVai={path => navigate(path)}
              onEsci={async () => {
                const ok = await confirm({ title: 'Uscita', message: 'Uscire? Dovrai reinserire il PIN.' });
                if (ok) staffLogout();
              }}
            />
          )}
          <BarraTelefono
            sezione={activeSection}
            arrivi={reservations.filter(r => r.status === 'CONFERMATA').length}
            whatsapp={!currentUser || currentUser.role === 'admin' || currentUser.role === 'waiter'}
            onSezione={setActiveSection}
            onWhatsApp={() => navigate('/whatsapp')}
          />
        </>
      ) : activeTab === 'MENU' ? (
        <MenuTelefono
          tavolo={selectedTable} products={products} ingredients={ingredients} cart={cart} pending={pending} uscita={currentPortata} busy={orderActionBusy}
          onUscita={setCurrentPortata} onIndietro={() => setActiveTab('RIEPILOGO')}
          onAggiungi={addToCart} onTogliUno={removeOneOfProduct} onPersonalizza={openCustomization} onModifica={editCartItem}
          onTogliNuovi={i => togli(i, pending.newQtyById.get(i.uniqueId) || i.quantity)}
          onPanino={() => setPaninoModalOpen(true)} onFuoriMenu={() => setCustomItemModalOpen(true)} onInvia={() => void saveOrder()} onSenzaStampa={() => void saveOrder('senzaStampa')}
        />
      ) : (
        <ContoTelefono
          tavolo={selectedTable} sotto={sottoTavolo(selectedTable)} stato={<SyncStatusIndicator />}
          cart={cart} ingredients={ingredients} pending={pending} totale={total} busy={orderActionBusy} stampa={printBusy === 'conto'}
          note={[
            ...(sconto.tipo ? [`Sconto ${scontoLabel(sconto)}, prezzo pieno ${euro(fullTotal)}`] : []),
            ...(pagato > 0 ? [`Già pagati ${euro(pagato)}, restano ${euro(Math.max(0, total - pagato))}`] : []),
          ]}
          onIndietro={leaveTable} onAllergie={() => setFoglio({ tipo: 'allergie', id: selectedTable.id })} onPiatto={editCartItem}
          onCoperti={() => setFoglio({ tipo: 'coperti', id: selectedTable.id })} onPreConto={() => void handlePreConto(selectedTable)}
          onAzioni={() => setFoglio({ tipo: 'azioni', id: selectedTable.id })}
          onAggiungi={() => { setCurrentPortata('1'); setActiveTab('MENU'); }} onInvia={() => void saveOrder()} onSenzaStampa={() => void saveOrder('senzaStampa')}
        />
      )}

      {foglio && tavoloFoglio && (
        foglio.tipo === 'azioni' ? (
          <AzioniTavolo tavolo={tavoloFoglio} sotto={sottoTavolo(tavoloFoglio) + (conti[tavoloFoglio.nome] ? `, ${euro(conti[tavoloFoglio.nome].totale)}` : '')} onAzione={a => azioneTavolo(tavoloFoglio, a)} onChiudi={() => setFoglio(null)} />
        ) : foglio.tipo === 'apri' ? (
          <FoglioCoperti
            key={foglio.id} apertura tavolo={tavoloFoglio} iniziali={foglio.coperti} prenotazione={foglio.prenotazione}
            divisione={divisioneFoglio ? { nome: divisioneFoglio.nome, onCambia: () => void dividiTavolo(tavoloFoglio, foglio.prenotazione), inCorso: transferBusy } : undefined}
            onConferma={n => void openTable(tavoloFoglio, n, foglio.prenotazione)}
            onPrenotazione={() => apriPrenotazione(foglio.prenotazione, tavoloFoglio)}
            onChiudi={() => setFoglio(null)}
          />
        ) : foglio.tipo === 'coperti' ? (
          <FoglioCoperti key={foglio.id} apertura={false} tavolo={tavoloFoglio} iniziali={tavoloFoglio.clienti ?? 2} onConferma={n => void changeCovers(tavoloFoglio, n)} onChiudi={() => setFoglio(null)} />
        ) : foglio.tipo === 'allergie' ? (
          <FoglioAllergie key={foglio.id} tavolo={tavoloFoglio} onSalva={t => saveAllergie(tavoloFoglio, t)} onChiudi={() => setFoglio(null)} />
        ) : foglio.tipo === 'sposta' ? (
          <FoglioSposta tavolo={tavoloFoglio} tavoli={tables} occupato={transferBusy} onScegli={t => void handleTransferTable(tavoloFoglio, t)} onChiudi={() => setFoglio(null)} />
        ) : (
          <BillsHistoryModal open onClose={() => setFoglio(null)} variant="table" tableName={tavoloFoglio.nome} />
        )
      )}

      <ProductCustomizationModal
        isOpen={isModalOpen}
        editingItem={editingItem}
        ingredients={ingredients}
        products={products}
        variant="mobile"
        inCarrello={!!editingItem && cart.some(i => i.uniqueId === editingItem.uniqueId)}
        onRemove={() => { if (editingItem) removeFromCart(editingItem.uniqueId); chiudiPiatto(); }}
        onClose={() => setIsModalOpen(false)}
        onSave={item => { saveCustomization(item); chiudiPiatto(); }}
        onDuettoSave={(item, pairedId) => { addDuetto(item, pairedId); chiudiPiatto(); }}
      />

      <ChangelogModal isOpen={showChangelog} onClose={() => setShowChangelog(false)} />
      <BillsHistoryModal open={billsDayOpen} onClose={() => setBillsDayOpen(false)} variant="day" />

      <PaninoBuilderModal
        isOpen={paninoModalOpen}
        products={products}
        currentPortata={currentPortata}
        onClose={() => setPaninoModalOpen(false)}
        onSave={addPaninoToCart}
      />

      <CustomItemModal
        isOpen={customItemModalOpen}
        currentPortata={currentPortata}
        onClose={() => setCustomItemModalOpen(false)}
        onSave={addPaninoToCart}
      />

      {turnoModalOpen && currentUser && (
        <FinestraTurno user={currentUser} onCambiato={() => setTurnoTick(t => t + 1)} onChiudi={() => setTurnoModalOpen(false)} />
      )}

      {modulo && (
        <FinestraPrenotazione
          prenotazione={modulo.prenotazione} iniziale={modulo.iniziale} tavoli={tables} delGiorno={reservations} giorno={toLocalISODate()}
          onSalva={dati => void handleSaveReservation(dati)} onElimina={() => void handleDeleteReservation()} onChiudi={chiudiModulo}
        />
      )}
    </div>
  );
}
