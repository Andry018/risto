import { useState } from 'react';
import { X, CheckCircle, Zap, Bug, TrendingUp, MessageSquare, Bell } from 'lucide-react';
import { useConfirm } from './ConfirmModal';
import Dialog from './Dialog';

type ChangeType = 'feature' | 'fix' | 'improvement' | 'breaking';

interface ChangeEntry {
  version: string;
  date: string;
  type: ChangeType;
  title: string;
  description: string;
  details?: string[];
}

const CHANGELOG: ChangeEntry[] = [
  {
    version: '2.8.0',
    date: '2026-12-28',
    type: 'feature',
    title: 'Fogli stampati più chiari e completi',
    description: 'Comande, conti ed etichette non tagliano più niente: quello che non ci sta va a capo',
    details: [
      'Le allergie escono intere e in grande, anche sul foglio di sala dove ci sono i dolci',
      'I nomi lunghi dei piatti si leggono per intero, in cucina e sul conto',
      'Tavolo e ora in grande in alto; "AGGIUNTA" ha la sua riga',
      'Pizza bianca o rossa si legge anche quando è scritta nelle note',
    ],
  },
  {
    version: '2.7.0',
    date: '2026-12-28',
    type: 'feature',
    title: 'Tavoli grandi divisi in due',
    description: 'Un tavolo rettangolare diventa due tavoli piccoli, per esempio 6A e 6B, e poi si riunisce',
    details: [
      'Tocca il tavolo libero e poi "Dividi in 6A e 6B": da telefono, tablet e mappa',
      'Le due metà hanno coperti, comanda e conto separati',
      'Per tornare indietro: tocca una metà libera e poi "Riunisci il tavolo 6". Devono essere libere tutte e due',
      'Una prenotazione resta sulla prima metà; riunendo, le prenotazioni delle due metà tornano sul tavolo intero',
      'Cassa: dopo Invia tornano subito i pulsanti per inviare ancora o chiudere il conto',
    ],
  },
  {
    version: '2.6.0',
    date: '2026-12-28',
    type: 'improvement',
    title: 'Magazzino, HACCP e Impostazioni rifatti',
    description: 'Stesso stile di sala e telefono: scritte più grandi e pulsanti più facili da toccare',
    details: [
      'Magazzino: per eliminare un articolo si tocca il nome e poi "Elimina articolo" (con PIN)',
      'HACCP: ricette e fornitori si aggiungono da "Nuova ricetta" e "Nuovo fornitore"; il telefono del fornitore si tocca per chiamare',
      'Impostazioni, Stampa: "Prova la stampante" è in cima',
      'Turni: tabella della settimana con pulsanti grandi, giallo per pranzo e azzurro per sera',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-12-28',
    type: 'fix',
    title: 'Cassa e camerieri insieme sullo stesso tavolo',
    description: 'Due dispositivi sullo stesso conto non si cancellano più i piatti',
    details: [
      'I piatti aggiunti da un altro dispositivo entrano da soli nel conto aperto, senza toccare quelli ancora da inviare',
      'Tavolo aperto da due dispositivi: il conto resta uno solo e il coperto non raddoppia',
      'Se il conto cresce mentre si incassa, il tavolo resta aperto con segnato quanto è già stato pagato e quanto resta',
      'Conto chiuso mentre il cameriere ordina: i piatti non inviati restano in bozza sul tavolo, quello pagato non si tocca',
      'Conto incassato da due dispositivi: arriva un avviso e il secondo incasso resta scritto',
      'Report, scheda Registro (solo admin): chi ha aperto, cambiato, scontato, chiuso o cancellato ogni conto',
    ],
  },
  {
    version: '2.4.1',
    date: '2026-12-27',
    type: 'fix',
    title: 'Turni, etichette rapide e impostazioni',
    description: 'Correzioni in Impostazioni, HACCP e PIN',
    details: [
      'Turni, tabella Settimana: P e S segnano il giorno toccato, non quello scelto sopra',
      'Etichette rapide: i pulsanti sono gli stessi su tutti i dispositivi e la X per toglierli si vede anche col dito',
      'Impostazioni: tolti "Svuota Database" e "Ripristina Dati Demo"',
      'PIN del responsabile: si apre la tastiera con i soli numeri',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-12-27',
    type: 'feature',
    title: 'Nuovo telefono cameriere e nuova sala sul tablet',
    description: 'Schermate rifatte, conto diviso per piatto, tutte le azioni del tavolo a portata di mano',
    details: [
      'Telefono: si apre subito sulla sala, con conto, coperti, piatti, minuti e allergie di ogni tavolo',
      'Telefono: in basso Tavoli, Arrivi, WhatsApp e Altro (turno, conti di oggi, cucina, magazzino, report)',
      'Telefono: presa ordine compatta, categorie su una riga con le pizze per prime, uscite in alto',
      'Telefono: la matita su ogni piatto apre modifiche, varianti e note; un piatto sul conto si tocca per cambiarlo o toglierlo',
      'Telefono, menu ⋮ del tavolo: pre-conto, ristampa, sposta, cambia coperti, allergie, conti passati, chiudi, libera (con PIN)',
      'Telefono: Chiudi tavolo avvisa se resta qualcosa da incassare o ci sono piatti non inviati',
      'Tablet: la home è la mappa della sala; a destra arrivi, asporti e conti in sospeso, oppure il conto del tavolo toccato',
      'Tablet: conto diviso per piatto (anche un piatto in più persone) o alla romana, contanti o carta, con quanto resta da pagare',
      'Prenotazioni: "Arrivato" apre il tavolo già con le persone giuste',
      'Se la rete manca, tavoli e conti mostrano comunque le ultime modifiche fatte da quel dispositivo',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-12-26',
    type: 'fix',
    title: 'Tavoli, sconti, allergie e coda offline',
    description: 'Correzioni ai tavoli e regole chiare tra Chiudi e Libera',
    details: [
      'Chiudi tavolo registra sempre la vendita nei report; solo Libera tavolo, con PIN, cancella senza lasciare traccia',
      'Le allergie restano salvate sul tavolo e le vedono cassa e telefoni',
      'Lo sconto resta sul conto anche riaprendolo e compare sul pre-conto',
      'I tavoli diventano rossi dopo 60 minuti, con gli stessi colori ovunque',
      'Con il server spento le comande si stampano lo stesso e si salvano appena torna',
    ],
  },
  {
    version: '2.2.0',
    date: '2026-10-29',
    type: 'feature',
    title: 'WhatsApp nel gestionale',
    description: 'Chat WhatsApp stile WhatsApp Web con azioni rapide per prenotazioni e asporto',
    details: [
      'Nuova pagina /whatsapp (icona fumetto in dashboard, con badge messaggi non letti)',
      'Elenco chat, conversazione in tempo reale, spunte di lettura, foto su richiesta',
      'Pannello laterale: nuova prenotazione precompilata da nome e numero, con messaggio di conferma pronto',
      'Ordine asporto dalla chat: al salvataggio torna alla chat con la conferma (orario + totale) da inviare',
      'Prossime prenotazioni del cliente riconosciute dal numero di telefono',
      'Risposte rapide modificabili e link al menu',
    ],
  },
  {
    version: '2.1.1',
    date: '2026-09-28',
    type: 'feature',
    title: 'UX Tablet: meno click, più velocità',
    description: 'Apertura tavolo inline, swipe per tornare, touch target ≥44px',
    details: [
      'Apri tavolo libero → picker coperti inline (bottom sheet) invece di modal full-screen',
      'Swipe right da comanda → torna a mappa tavoli (salva bozza automatica)',
      'Pulsanti azione (STAMPA/AGGIORNA/CONTO) ora min-h-[44px] per touch target',
      'Add-to-cart single tap confermato (double tap = personalizza)',
      'Turni: toggle async con rollback su errore DB, toast "Sync fallito", reload da Reports',
      'Export PDF turni mensile da Impostazioni → Personale',
    ],
  },
  {
    version: '2.1.0',
    date: '2026-09-16',
    type: 'feature',
    title: 'Stampa differenziale (Delta) & Ristampa completa',
    description: 'Aggiorna e Stampa ora funzionano in modo intelligente su Waiter e POS',
    details: [
      'AGGIORNA / Salva Comanda: salva e stampa SOLO le novità (es. Antipasto da 1→2 stampa solo +1)',
      'STAMPA: ristampa SEMPRE tutto l\'ordine da capo (cucina + sala)',
      'Rimosso timeout automatico su "Aggiorna" (Waiter) - il badge "INVIATO!" resta visibile',
      'Logica delta: confronta quantità attuale vs ultima salvata per ogni piatto (nome + portata + modifiche + note)',
      'Opzione "Stampa solo delta quantità" in localStorage (risto_print_delta_qty)',
    ],
  },
  {
    version: '2.0.5',
    date: '2026-09-10',
    type: 'improvement',
    title: 'Migliorie UI/UX generali',
    description: 'Ottimizzazioni interfaccia e gestione stati',
    details: [
      'Pulsanti azione sticky in basso su WaiterMobileView',
      'Gestione allergeni per tavolo persistente',
      'Trasferimento tavolo con ordini, bozza e orario apertura',
    ],
  },
  {
    version: '2.0.0',
    date: '2026-09-01',
    type: 'feature',
    title: 'Ristrutturazione completa app',
    description: 'Nuova architettura modulare e componenti moderni',
    details: [
      'Migrazione a React 19 + Vite 5 + Tailwind 4',
      'Offline-first con IndexedDB e sync automatica',
      'Print Agent LAN per stampanti termiche ESC/POS',
      'Cassa fiscale Custom Big Plus RT integrata',
      'HACCP con etichette e tracciabilità lotti',
    ],
  },
];

const typeConfig: Record<ChangeType, { icon: typeof Zap; color: string; bg: string; label: string }> = {
  feature:    { icon: Zap,        color: 'text-sky-400',     bg: 'bg-sky-500/10',     label: 'Novità' },
  fix:        { icon: Bug,        color: 'text-emerald-400', bg: 'bg-emerald-500/10', label: 'Fix' },
  improvement:{ icon: TrendingUp, color: 'text-amber-400',   bg: 'bg-amber-500/10',   label: 'Miglioria' },
  breaking:   { icon: MessageSquare, color: 'text-red-400',  bg: 'bg-red-500/10',     label: 'Breaking' },
};

export default function ChangelogModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { confirm } = useConfirm();
  const [expandedVersion, setExpandedVersion] = useState<string | null>(null);

  if (!isOpen) return null;

  return (
    <Dialog
      open
      onClose={onClose}
      label="Changelog"
      closeOnOverlay={false}
      overlayClassName="z-[150] items-center p-4 bg-black/90 backdrop-blur-xl animate-in fade-in duration-200"
      panelClassName="bg-surface border border-surface-light w-full max-w-2xl max-h-[85vh] rounded-[32px] shadow-2xl overflow-hidden flex flex-col animate-in zoom-in-95 duration-200"
    >
        {/* Header */}
        <div className="p-6 border-b border-surface-light bg-surface-light/5 flex justify-between items-start">
          <div>
            <h2 className="text-2xl font-black italic uppercase text-white tracking-tighter flex items-center gap-2">
              <Bell size={28} className="text-gold" />
              Changelog
            </h2>
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mt-1">
              Storico modifiche e nuove funzionalità
            </p>
          </div>
          <button onClick={onClose} aria-label="Chiudi" className="p-2 bg-charcoal rounded-xl text-gray-400 hover:text-white border border-surface-light active:scale-90 transition">
            <X size={20} />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6 custom-scrollbar">
          {CHANGELOG.map((entry) => {
            const config = typeConfig[entry.type];
            const Icon = config.icon;
            const isExpanded = expandedVersion === entry.version;
            
            return (
              <div key={entry.version} className="border border-surface-light rounded-2xl overflow-hidden group">
                <button
                  onClick={() => setExpandedVersion(isExpanded ? null : entry.version)}
                  className="w-full p-5 flex items-start gap-4 text-left transition-colors hover:bg-charcoal/50"
                >
                  <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${config.bg} ${config.color}`}>
                    <Icon size={20} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-3 mb-1">
                      <span className="text-xl font-black text-white">{entry.version}</span>
                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider ${config.bg} ${config.color} border border-current/30`}>
                        {config.label}
                      </span>
                      <span className="text-[10px] font-black text-gray-400 uppercase tracking-widest">{entry.date}</span>
                    </div>
                    <p className="font-bold text-white text-base pr-8">{entry.title}</p>
                    <p className="text-[11px] text-gray-400 mt-1">{entry.description}</p>
                  </div>
                  <div className="text-gold">
                    {isExpanded ? <CheckCircle size={20} /> : <Zap size={20} className="rotate-45" />}
                  </div>
                </button>
                
                {isExpanded && entry.details && (
                  <div className="border-t border-surface-light bg-charcoal/50 p-5 animate-in slide-in-from-top-2 duration-200">
                    <ul className="space-y-2">
                      {entry.details.map((detail, dIdx) => (
                        <li key={dIdx} className="flex items-start gap-3 text-[11px] text-gray-300 leading-relaxed">
                          <span className="text-gold shrink-0 mt-0.5">→</span>
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            );
          })}

          {/* Version info */}
          <div className="pt-4 border-t border-surface-light text-center">
            <p className="text-[10px] font-black text-gray-400 uppercase tracking-widest mb-2">Versione corrente</p>
            <p className="text-lg font-black text-gold italic">2.1.0</p>
            <p className="text-[10px] text-gray-400 mt-2">
              Build: {new Date().toLocaleDateString('it-IT')}
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-surface-light bg-surface-light/5 flex justify-end gap-3">
          <button
            onClick={async () => {
              const ok = await confirm({
                title: 'Pulisci changelog locale?',
                message: 'Questo rimuoverà il flag "nuova versione" e nasconderà il badge di notifica.',
                confirmLabel: 'Sì, pulisci',
                cancelLabel: 'Annulla',
              });
              if (ok) {
                localStorage.removeItem('risto_changelog_seen');
                onClose();
              }
            }}
            className="px-4 py-2 bg-charcoal border border-surface-light text-gray-400 font-black text-[10px] uppercase tracking-widest rounded-xl hover:text-white hover:border-white/20 transition active:scale-95"
          >
            Segna come lette
          </button>
          <button
            onClick={onClose}
            className="px-6 py-2 bg-gold text-black font-black text-sm rounded-xl shadow-lg shadow-gold/20 hover:bg-gold-hover active:scale-95 transition"
          >
            Chiudi
          </button>
        </div>
    </Dialog>
  );
}