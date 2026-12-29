import { useEffect, useState } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import type { CustomizedItem, Product } from '../types/entities';
import { newUniqueId } from '../lib/id';
import { useRearScreen } from '../lib/rearScreen';
import BillsHistoryModal from './BillsHistoryModal';
import BillReviewPanel from './BillReviewPanel';
import ProductCustomizationModal from './ProductCustomizationModal';
import PaninoBuilderModal from './PaninoBuilderModal';
import CustomItemModal from './CustomItemModal';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';
import ColonnaCategorie from './pos/ColonnaCategorie';
import FinestraSconto from './pos/FinestraSconto';
import FinestrePagamento from './pos/FinestrePagamento';
import GrigliaProdotti from './pos/GrigliaProdotti';
import Scontrino from './pos/Scontrino';
import TestataCassa, { type ElencoConti } from './pos/TestataCassa';
import { useAzioniConto } from './pos/useAzioniConto';
import { useCatalogo } from './pos/useCatalogo';
import { useConto } from './pos/useConto';
import { usePagamenti } from './pos/usePagamenti';
import { useStampaCassa } from './pos/useStampaCassa';

/**
 * La Cassa. Qui stanno solo la disposizione dello schermo e quale finestra è aperta:
 * conto, scritture, pagamenti e stampe sono negli hook di `pos/`.
 */
export default function POSView({ tableId: propTableId, tableName: propTableName, onOrderFinished, onNavigateHome }: { tableId?: string, tableName?: string, onOrderFinished?: () => void, onNavigateHome?: () => void }) {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { confirm } = useConfirm();
  const tableId = propTableId || searchParams.get('tableId');
  const tableName = propTableName || searchParams.get('tableName');
  /** Aperta dalla Sala per aggiungere piatti: niente riepilogo davanti e, finito, si torna lì */
  const daSala = searchParams.get('da') === 'sala';
  const orderId = searchParams.get('orderId');

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<string | null>(null);
  const [showBillReview, setShowBillReview] = useState(false);
  const [discountModalOpen, setDiscountModalOpen] = useState(false);
  const [elencoConti, setElencoConti] = useState<Record<ElencoConti, boolean>>({ tavolo: false, oggi: false, sospesi: false });
  const mostraElenco = (quale: ElencoConti, aperto: boolean) => setElencoConti(prima => ({ ...prima, [quale]: aperto }));
  /** Piatto aperto nella finestra di personalizzazione: resta anche mentre si chiude */
  const [editingItem, setEditingItem] = useState<CustomizedItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [paninoModalOpen, setPaninoModalOpen] = useState(false);
  const [customItemModalOpen, setCustomItemModalOpen] = useState(false);

  const { products, ingredients, magazzino, loading, fetchMagazzino } = useCatalogo();
  const conto = useConto({
    tableId, tableName, orderId, daSala, products, ingredients,
    onRiepilogo: () => setShowBillReview(true),
    onCaricato: () => setElencoConti({ tavolo: false, oggi: false, sospesi: false }),
  });
  const { cart, sconto, giaPagato, tableClienti, tableAllergie, currentPortata, total, discountedTotal, pending } = conto;

  const tornaInSala = () => navigate(tableId ? `/?tavolo=${tableId}` : orderId ? `/?conto=${orderId}` : '/', { replace: true });
  const azioni = useAzioniConto(conto, { tableId, tableName, daSala, ingredients, fetchMagazzino, onTornaInSala: tornaInSala, onOrderFinished });
  const stampa = useStampaCassa(conto, ingredients, tableName);
  const pagamenti = usePagamenti(conto, ingredients);
  const rearScreen = useRearScreen({
    table: tableName || 'Banco',
    cart,
    total: discountedTotal,
    status: pagamenti.cardOpen ? 'paying' : null,
  });

  useEffect(() => {
    if (searchParams.get('showHold') === 'true') mostraElenco('sospesi', true);
    if (searchParams.get('showBills') === 'day') mostraElenco('oggi', true);
  }, [searchParams]);

  async function handleBack() {
    if (cart.length > 0 && conto.hasUnsavedChanges()) {
      const ok = await confirm({
        title: 'Modifiche non salvate',
        message: 'Nel carrello ci sono articoli non ancora salvati. Uscire ora li perderà. Continuare?',
        confirmLabel: 'Esci',
        cancelLabel: 'Rimani',
        destructive: true,
      });
      if (!ok) return;
    }
    if (daSala) {
      tornaInSala();
    } else if (onNavigateHome) {
      onNavigateHome();
    } else if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/');
    }
  }

  const apriPersonalizza = (item: CustomizedItem) => { setEditingItem(item); setIsModalOpen(true); };
  const chiudiPersonalizza = () => { setIsModalOpen(false); setEditingItem(null); };
  const nuovaRiga = (product: Product): CustomizedItem => ({
    ...product, quantity: 1, addedIngredients: [], removedIngredients: [], notes: '', portata: currentPortata, uniqueId: newUniqueId(),
  });

  const apriDivisione = () => {
    // Le quote già pagate sono scritte sull'ordine e le conosce la Sala: qui si incassa solo il saldo
    if (giaPagato > 0) { toast.addToast({ type: 'info', title: 'Conto già diviso', message: 'Continua la divisione dalla Sala, toccando il tavolo.', duration: 4000 }); return; }
    pagamenti.setDividiAperto(true);
  };

  if (loading) return <div className="flex-1 flex justify-center items-center bg-charcoal"><div className="w-12 h-12 border-4 border-gold border-t-transparent rounded-full animate-spin"></div></div>;

  return (
    <>
      {showBillReview && (
        <BillReviewPanel
          cart={cart}
          ingredients={ingredients}
          tableName={tableName}
          covers={tableClienti}
          allergie={tableAllergie}
          total={total}
          discountedTotal={discountedTotal}
          scontoTipo={sconto.tipo}
          scontoValore={sconto.valore}
          pending={pending}
          isTable={!!tableId}
          busy={azioni.finishingOrder}
          printBusy={!!stampa.printBusy}
          giaPagato={giaPagato}
          onClose={() => setShowBillReview(false)}
          onDiscount={() => setDiscountModalOpen(true)}
          onPrintReceipt={() => void stampa.stampaRicevuta()}
          onSend={() => void azioni.inviaComanda()}
          onSendNoPrint={() => void azioni.inviaComanda(false)}
          onSplit={apriDivisione}
          onHold={() => void azioni.sospendi()}
          onFreeTable={() => void azioni.liberaTavolo(() => { setShowBillReview(false); pagamenti.azzeraDivisione(); })}
          onCheckout={() => pagamenti.setSceltaAperta(true)}
        />
      )}

      <div className="h-dvh flex bg-charcoal text-white overflow-hidden">
        <ColonnaCategorie
          products={products}
          activeCategory={activeCategory}
          onScegli={setActiveCategory}
          onPanino={() => setPaninoModalOpen(true)}
          onExtra={() => setCustomItemModalOpen(true)}
        />

        <div className="flex-1 flex flex-col min-w-0 p-4 lg:p-6 min-h-0">
          <TestataCassa
            tableId={tableId}
            tableName={tableName}
            tableClienti={tableClienti}
            pendingSyncCount={conto.pendingSyncCount}
            searchQuery={searchQuery}
            currentPortata={currentPortata}
            onIndietro={() => void handleBack()}
            onStorico={quale => mostraElenco(quale, true)}
            onCerca={setSearchQuery}
            onUscita={conto.setCurrentPortata}
          />
          <GrigliaProdotti
            products={products}
            ingredients={ingredients}
            magazzino={magazzino}
            cart={cart}
            activeCategory={activeCategory}
            searchQuery={searchQuery}
            onAggiungi={conto.addToCart}
            onPersonalizza={p => apriPersonalizza(nuovaRiga(p))}
          />
        </div>

        <Scontrino
          cart={cart}
          ingredients={ingredients}
          pending={pending}
          total={total}
          discountedTotal={discountedTotal}
          sconto={sconto}
          giaPagato={giaPagato}
          daIncassare={conto.daIncassare}
          tableAllergie={tableAllergie}
          isTable={!!tableId}
          contoAperto={!!conto.activeOrderId}
          orderSuccess={azioni.orderSuccess}
          finishingOrder={azioni.finishingOrder}
          printBusy={stampa.printBusy}
          onRiepilogo={() => setShowBillReview(true)}
          onSvuota={conto.clearCart}
          onModifica={item => apriPersonalizza({ ...item })}
          onTogliUno={conto.removeFromCart}
          onAggiungi={conto.addToCart}
          onElimina={conto.removeEntireItem}
          onSconto={() => setDiscountModalOpen(true)}
          onRistampa={cosa => void stampa.ristampa(cosa)}
          onInvia={() => void azioni.inviaComanda()}
          onSenzaStampa={() => void azioni.inviaComanda(false)}
          onSospendi={() => void azioni.sospendi()}
          onChiudi={() => pagamenti.setSceltaAperta(true)}
        />
      </div>

      {discountModalOpen && (
        <FinestraSconto
          sconto={sconto}
          onSconto={s => { conto.setSconto(s); setDiscountModalOpen(false); }}
          onClose={() => setDiscountModalOpen(false)}
        />
      )}

      <ProductCustomizationModal
        isOpen={isModalOpen}
        editingItem={editingItem}
        ingredients={ingredients}
        products={products}
        variant="desktop"
        inCarrello={!!editingItem && cart.some(i => i.uniqueId === editingItem.uniqueId)}
        onClose={() => setIsModalOpen(false)}
        onSave={item => { conto.saveCustomization(item); chiudiPersonalizza(); }}
        onDuettoSave={(item, pairedId) => {
          const product = products.find(p => p.id === pairedId);
          if (product) {
            const pairedItem: CustomizedItem = { ...nuovaRiga(product), notes: `DUETTO CON: ${item.nome}`, portata: item.portata ?? currentPortata };
            conto.setCart(prev => [...prev, item, pairedItem]);
          }
          chiudiPersonalizza();
        }}
      />
      <PaninoBuilderModal
        isOpen={paninoModalOpen}
        products={products}
        currentPortata="1"
        variant="pos"
        onClose={() => setPaninoModalOpen(false)}
        onSave={conto.addPaninoToCart}
      />
      <CustomItemModal
        isOpen={customItemModalOpen}
        currentPortata={currentPortata}
        onClose={() => setCustomItemModalOpen(false)}
        onSave={conto.addPaninoToCart}
      />

      <BillsHistoryModal open={elencoConti.oggi} onClose={() => mostraElenco('oggi', false)} variant="day" onSelect={conto.resumeOrder} />
      <BillsHistoryModal open={elencoConti.tavolo} onClose={() => mostraElenco('tavolo', false)} variant="table" tableName={tableName} onSelect={conto.resumeOrder} />
      <BillsHistoryModal open={elencoConti.sospesi} onClose={() => mostraElenco('sospesi', false)} variant="suspended" onSelect={conto.resumeOrder} />

      <FinestrePagamento
        conto={conto}
        pagamenti={pagamenti}
        ingredients={ingredients}
        tableName={tableName}
        finishingOrder={azioni.finishingOrder}
        onChiudi={incassato => void azioni.chiudiConto(incassato, totale => rearScreen.pulse('paid', totale))}
        onPagaPiatti={pay => void azioni.pagaPiatti(pay, pagamenti.piattiPagati)}
      />
    </>
  );
}
