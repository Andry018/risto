import { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import Foglio from './cameriere/Foglio';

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
    version: '2.15.0',
    date: '2027-01-02',
    type: 'feature',
    title: 'Asporto dalla foto del bigliettino',
    description: 'In "Nuovo asporto" il pulsante Foto legge i bigliettini di carta e prepara l\'ordine',
    details: [
      'Legge nome, orario, piatti, aggiunte e cose da togliere. I prezzi sono quelli del menu',
      'In una foto ci possono stare più bigliettini: si controllano e si salvano uno alla volta',
      'Quello che si legge male è in giallo, e finché non lo confermi l\'ordine non si salva',
      'Le allergie scritte sul bigliettino escono in grande sulla comanda',
      'Si può salvare senza stampare, se in cucina c\'è già il bigliettino',
      'Se c\'è già un asporto aperto con lo stesso nome, chiede prima di salvarne un altro',
    ],
  },
  {
    version: '2.14.0',
    date: '2027-01-01',
    type: 'improvement',
    title: 'Menu del giorno più veloce e menu dei clienti nuovo',
    description: '"Tutto esaurito" non tocca più le pizze, e la foto del menu può spegnere i piatti che non ci sono',
    details: [
      '"Tutto esaurito" vale solo per antipasti, primi, secondi e contorni',
      'Menu dei clienti rifatto: ogni pizza è disegnata con i suoi ingredienti, le bibite hanno tutti i formati su una riga',
      'Menu dei clienti: nella cucina un avviso dice di chiedere sempre cosa c\'è oggi',
      'Dopo la foto del menu puoi segnare esauriti in un colpo gli altri piatti di cucina',
      'File Manager: si caricano file fino a 22 MB, prima si fermava a 100 KB',
    ],
  },
  {
    version: '2.13.0',
    date: '2027-01-01',
    type: 'improvement',
    title: 'Ricerca che capisce gli errori di battitura',
    description: 'Scrivendo "mozarela" o "parmigano" si trova lo stesso il piatto o l\'aggiunta',
    details: [
      'Vale quando si prende l\'ordine da telefono, cassa e asporto, nelle aggiunte e in Cucina',
      'Accenti, maiuscole e ordine delle parole non contano',
      'Telefono, tavoli e asporto: la barra di ricerca è in basso, sopra la tastiera. La X svuota, e toccata di nuovo chiude',
      'Il tondo con il punto interrogativo, in alto su telefono e tablet, apre la guida',
      '"Foto del menu" (prima "Foto lavagnetta") legge anche il menu di carta, bevande comprese',
    ],
  },
  {
    version: '2.12.0',
    date: '2027-01-01',
    type: 'feature',
    title: 'Menu dalla foto della lavagnetta',
    description: 'In Cucina, Menu, "Foto lavagnetta" legge piatti e prezzi scritti a mano',
    details: [
      'Ogni piatto si controlla e si accetta: prima non cambia niente',
      'I piatti che ci sono già tornano disponibili con il prezzo della lavagnetta, gli altri si creano',
      'Serve la chiave di Google Gemini, da mettere nel Pannello Sistema',
    ],
  },
  {
    version: '2.11.0',
    date: '2026-12-31',
    type: 'feature',
    title: 'Ordini a Planet dal Magazzino',
    description: 'In Magazzino, "Da ordinare", il pulsante "Apri il portale" porta al sito degli ordini di Planet',
  },
  {
    version: '2.10.0',
    date: '2026-12-29',
    type: 'feature',
    title: 'Asporto dal telefono e tavoli senza coperti',
    description: 'I camerieri possono prendere un asporto dal telefono, e un tavolo si può aprire con 0 coperti',
    details: [
      'Telefono: "Nuovo asporto" si trova in Arrivi e in Altro. Esce in cucina con nome e ora di ritiro',
      'Con 0 coperti il conto non ha la riga del coperto. Si può cambiare anche dopo, da "Cambia coperti"',
      '"Metti sul conto senza stampare": aggiunge i piatti al conto del tavolo senza mandare il foglio in cucina (telefono e cassa)',
      'Comande: aggiunte, tolti e note escono grandi come il nome del piatto',
    ],
  },
  {
    version: '2.9.0',
    date: '2026-12-27',
    type: 'improvement',
    title: 'Grafica nuova in tutta l\'app',
    description: 'Cassa, prenotazioni, mappa, asporto, cucina, report, fatture, WhatsApp e menu dei clienti hanno lo stesso stile della sala',
    details: [
      'Scritte più grandi, pulsanti più facili da toccare, prezzi con la virgola',
      'Prenotazioni: una sola finestra, uguale da libro, mappa e telefono; per eliminarne una si tocca "Modifica"',
      'Mappa: a una prenotazione si può togliere il tavolo',
      'Asporto: funziona anche dal telefono, con + e − per le quantità',
      'Cucina: tocca il nome di un piatto per cambiarlo; "Tutto esaurito" chiede conferma',
      'Report: le vendite per categoria sono divise davvero per categoria',
      'Menu dei clienti: ora si vedono i vini della casa, che prima non comparivano',
    ],
  },
  {
    version: '2.8.0',
    date: '2026-12-27',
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

const TIPI: Record<ChangeType, string> = { feature: 'Novità', fix: 'Correzione', improvement: 'Miglioria', breaking: 'Cambiamento' };

export default function ChangelogModal({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const [aperta, setAperta] = useState<string | null>(null);
  if (!isOpen) return null;
  return (
    <Foglio titolo="Novità" sotto="Cosa è cambiato nell'app" onChiudi={onClose} centrato largo>
      {CHANGELOG.map(voce => {
        const espansa = aperta === voce.version;
        const Freccia = espansa ? ChevronUp : ChevronDown;
        return (
          <article key={voce.version} className="rounded-[20px] bg-charcoal">
            <button onClick={() => setAperta(espansa ? null : voce.version)} aria-expanded={espansa} className="w-full p-4 flex items-start gap-3 text-left">
              <span className="flex-1 min-w-0">
                <span className="block text-[15px] text-gray-400">{TIPI[voce.type]}, {new Date(`${voce.date}T12:00:00`).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
                <span className="block text-lg font-bold leading-tight">{voce.title}</span>
                <span className="mt-0.5 block text-base text-gray-300">{voce.description}</span>
              </span>
              {voce.details && <Freccia size={22} className="mt-1 shrink-0 text-gray-300" />}
            </button>
            {espansa && voce.details && <ul className="px-4 pb-4 pl-9 list-disc flex flex-col gap-1.5 text-base marker:text-gold">{voce.details.map(d => <li key={d}>{d}</li>)}</ul>}
          </article>
        );
      })}
    </Foglio>
  );
}
