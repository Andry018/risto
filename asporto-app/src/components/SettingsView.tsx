import React, { useState, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Palette, Printer, KeyRound, BarChart3, Trash2, Sun, Store, UtensilsCrossed,
  Smartphone, MonitorCog, Check, FileText, Users, Plus, Pencil,
  ChevronLeft, ChevronRight, Globe, UploadCloud, Download, FolderOpen,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import FileManagerView from './FileManagerView';
import {
  requireManagerPin, requestManagerPin, setManagerPin,
  getStaffUsers, saveStaffUser, deleteStaffUser, newStaffId, syncStaffUsersFromDb,
  type StaffUser, type StaffRole,
} from '../lib/staffAuth';
import { hasTurno, toggleTurno, loadTurniFromDb, readTurni, type TurnoTipo, type TurnoEntry } from '../lib/turni';
import { useConfirm } from './ConfirmModal';
import { useToast } from './Toast';
import { getPrintAgentUrl, getPrinterIp, getPrinterPort } from '../lib/printConfig';
import { setWakeLockEnabled } from '../hooks/useWakeLock';
import RearScreenSettings from './admin/RearScreenSettings';
import { THEMES, applyTheme, getThemeId } from '../lib/theme';
import { SETTINGS_KEYS, useSetting, useBooleanSetting } from '../lib/appSettings';
import { toLocalISODate } from '../lib/dateUtils';
import { publishMenu } from '../lib/publicMenuSync';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Foglio from './cameriere/Foglio';
import { Campo, Testata } from './gestione/Pezzi';
import { btnElimina, btnTesta, campo, riquadro } from './gestione/stile';
import { btn, btnOro } from './sala/ui';

const SECTIONS = [
  { id: 'ristorante', label: 'Ristorante', icon: Store, desc: 'Nome e sottotitolo', tono: 'bg-[#43330D] text-[#FCD34D]' },
  { id: 'aspetto', label: 'Aspetto', icon: Palette, desc: 'Colori dell’app', tono: 'bg-[#3F1A47] text-[#F0ABFC]' },
  { id: 'stampa', label: 'Stampa', icon: Printer, desc: 'Stampante e POS', tono: 'bg-[#123449] text-[#7DD3FC]' },
  { id: 'comande', label: 'Comande', icon: UtensilsCrossed, desc: 'Ordini in cucina', tono: 'bg-[#42260F] text-[#FDBA74]' },
  { id: 'schermo', label: 'Schermo', icon: Smartphone, desc: 'Sempre acceso, schermo dietro', tono: 'bg-[#123B2E] text-[#6EE7B7]' },
  { id: 'sicurezza', label: 'Sicurezza', icon: KeyRound, desc: 'PIN del responsabile', tono: 'bg-[#4A1717] text-[#FCA5A5]' },
  { id: 'personale', label: 'Personale', icon: Users, desc: 'Operatori e turni', tono: 'bg-[#16351F] text-[#86EFAC]' },
  { id: 'menu-online', label: 'Menu online', icon: Globe, desc: 'Il menu su internet', tono: 'bg-[#123449] text-[#7DD3FC]' },
  { id: 'sistema', label: 'Sistema', icon: MonitorCog, desc: 'Report, documenti e servizi', tono: 'bg-surface-light text-gray-200' },
  { id: 'files', label: 'File del server', icon: FolderOpen, desc: 'Solo per chi è pratico', tono: 'bg-surface-light text-gray-200' },
] as const;

type SectionId = typeof SECTIONS[number]['id'];

const COLLEGAMENTI = [
  { nome: 'Report e statistiche', info: 'Vendite, incassi e chiusure', icona: BarChart3, path: '/reports', tono: 'bg-[#3F1A47] text-[#F0ABFC]' },
  { nome: 'Documenti emessi', info: 'Ricevute e fatture', icona: FileText, path: '/fatture', tono: 'bg-[#43330D] text-[#FCD34D]' },
  { nome: 'Pannello servizi', info: 'Stampante, server e aggiornamenti', icona: MonitorCog, path: '/servizi', tono: 'bg-[#123449] text-[#7DD3FC]' },
];

const soloCifre = (v: string) => v.replace(/\D/g, '').slice(0, 6);

function Interruttore({ nome, info, checked, onChange }: { nome: string; info: string; checked: boolean; onChange: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p className="text-base font-semibold text-white">{nome}</p>
        <p className="text-[15px] text-gray-400">{info}</p>
      </div>
      <button
        role="switch"
        aria-checked={checked}
        aria-label={nome}
        onClick={onChange}
        className={`relative w-16 h-10 rounded-full transition-colors shrink-0 ${checked ? 'bg-gold' : 'bg-surface-light'}`}
      >
        <span className={`absolute top-1 w-8 h-8 bg-white rounded-full shadow transition-all ${checked ? 'left-7' : 'left-1'}`} />
      </button>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, type = 'text', nota }: {
  label: string; value: string; onChange: (v: string) => void;
  placeholder?: string; type?: string; nota?: string;
}) {
  return (
    <Campo nome={label} nota={nota}>
      <input type={type} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={campo} />
    </Campo>
  );
}

const SECTION_IDS = SECTIONS.map(s => s.id);

function Card({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  return (
    <section className={`${riquadro} p-4 md:p-5`}>
      <h2 className="text-xl font-bold text-white">{title}</h2>
      {subtitle && <p className="text-[15px] text-gray-400 mt-0.5">{subtitle}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function CampiOperatore({ nome, onNome, pin, onPin, pinTesto, ruolo, onRuolo }: {
  nome: string; onNome: (v: string) => void; pin: string; onPin: (v: string) => void; pinTesto: string;
  ruolo: StaffRole; onRuolo: (r: StaffRole) => void;
}) {
  return (
    <>
      <Campo nome="Nome">
        <input type="text" placeholder="Nome operatore" value={nome} onChange={e => onNome(e.target.value)} className={campo} />
      </Campo>
      <Campo nome="PIN">
        <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={6} placeholder={pinTesto} value={pin} onChange={e => onPin(soloCifre(e.target.value))} className={campo} />
      </Campo>
      <Campo nome="Ruolo">
        <select value={ruolo} onChange={e => onRuolo(e.target.value as StaffRole)} className={campo}>
          <option value="waiter">Cameriere</option>
          <option value="kitchen">Cucina</option>
          <option value="admin">Amministratore / Cassa</option>
        </select>
      </Campo>
    </>
  );
}

export default function SettingsView() {
  const navigate = useNavigate();
  const { confirm } = useConfirm();
  const { addToast } = useToast();
  const [searchParams] = useSearchParams();

  const sectionFromUrl = searchParams.get('section');
  const [section, setSection] = useState<SectionId>(
    sectionFromUrl && (SECTION_IDS as string[]).includes(sectionFromUrl) ? (sectionFromUrl as SectionId) : 'ristorante'
  );
  const [mobileShowContent, setMobileShowContent] = useState(
    !!(sectionFromUrl && (SECTION_IDS as string[]).includes(sectionFromUrl))
  );

  const [restaurantName, setRestaurantName] = useSetting(SETTINGS_KEYS.restaurantName, 'IL GIRASOLE');
  const [restaurantTagline, setRestaurantTagline] = useSetting(SETTINGS_KEYS.restaurantTagline, 'Ristorante Italiano');
  const [themeId, setThemeId] = useState<string>(getThemeId());

  const [agentUrl, setAgentUrl] = useSetting(SETTINGS_KEYS.printAgentUrl, getPrintAgentUrl());
  const [printerIp, setPrinterIp] = useSetting(SETTINGS_KEYS.printerIp, getPrinterIp());
  const [printerPort, setPrinterPort] = useSetting(SETTINGS_KEYS.printerPort, String(getPrinterPort()));
  const [ecrAgentUrl, setEcrAgentUrl] = useSetting(SETTINGS_KEYS.ecrAgentUrl, '/ecr-agent');
  const [isTestingConnection, setIsTestingConnection] = useState(false);
  const [connectionTestMessage, setConnectionTestMessage] = useState<string | null>(null);

  const [printDeltaQty, setPrintDeltaQty] = useBooleanSetting(SETTINGS_KEYS.printDeltaQty, false);
  const [wakeLockEnabled, setWakeLockLocal] = useBooleanSetting(SETTINGS_KEYS.wakeLock, false);
  const wakeLockSupported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;

  const [newPin, setNewPin] = useState('');
  const [confirmNewPin, setConfirmNewPin] = useState('');

  const [turniDate, setTurniDate] = useState(() => toLocalISODate());
  const [turniTick, setTurniTick] = useState(0);

  useEffect(() => {
    void loadTurniFromDb().then(() => setTurniTick(t => t + 1));
  }, []);
  const handleToggleTurno = async (userId: string, turno: TurnoTipo, data = turniDate) => {
    const ok = await toggleTurno(userId, data, turno);
    if (!ok) addToast({ type: 'error', title: 'Sync fallito', message: 'Impossibile salvare il turno sul server. Riprova.' });
    setTurniTick(t => t + 1);
  };
  const shiftTurniDate = (days: number) => {
    const [y, m, d] = turniDate.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + days);
    setTurniDate(toLocalISODate(dt));
  };

  const [publishUrl, setPublishUrl] = useSetting(SETTINGS_KEYS.publishMenuUrl, '');
  const [publishSecret, setPublishSecret] = useSetting(SETTINGS_KEYS.publishMenuSecret, '');
  const [isPublishing, setIsPublishing] = useState(false);
  const handlePublishMenu = async () => {
    setIsPublishing(true);
    const result = await publishMenu(publishUrl, publishSecret);
    setIsPublishing(false);
    addToast({ type: result.ok ? 'success' : 'error', title: result.ok ? 'Menu pubblicato' : 'Errore', message: result.message });
  };

  const [staffUsers, setStaffUsers] = useState<StaffUser[]>(() => getStaffUsers());
  const [isAddingUser, setIsAddingUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserPin, setNewUserPin] = useState('');
  const [newUserRole, setNewUserRole] = useState<StaffRole>('waiter');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserName, setEditUserName] = useState('');
  const [editUserPin, setEditUserPin] = useState('');
  const [editUserRole, setEditUserRole] = useState<StaffRole>('waiter');

  const refreshStaffUsers = () => setStaffUsers(getStaffUsers());
  useEffect(() => { void syncStaffUsersFromDb().then(() => setStaffUsers(getStaffUsers())); }, []);

  // Gli operatori si gestiscono sul server (PIN salvati solo come hash): ogni modifica chiede il PIN di un amministratore
  const handleAddUser = async () => {
    if (!newUserName.trim()) { addToast({ type: 'error', title: 'Nome mancante', message: 'Inserisci un nome per l\'operatore' }); return; }
    if (newUserPin.trim().length < 4) { addToast({ type: 'error', title: 'PIN troppo corto', message: 'Minimo 4 cifre' }); return; }
    const adminPin = await requestManagerPin('aggiungere un operatore');
    if (adminPin === null) return;
    const error = await saveStaffUser(adminPin, { id: newStaffId(), name: newUserName, role: newUserRole }, newUserPin);
    if (error) { addToast({ type: 'error', title: 'Operatore non salvato', message: error }); return; }
    refreshStaffUsers();
    setNewUserName('');
    setNewUserPin('');
    setNewUserRole('waiter');
    setIsAddingUser(false);
    addToast({ type: 'success', title: 'Operatore aggiunto' });
  };

  const startEditUser = (user: StaffUser) => {
    setEditingUserId(user.id);
    setEditUserName(user.name);
    setEditUserPin('');
    setEditUserRole(user.role);
  };

  const handleSaveEditUser = async (id: string) => {
    if (!editUserName.trim()) { addToast({ type: 'error', title: 'Nome mancante', message: 'Inserisci un nome per l\'operatore' }); return; }
    if (editUserPin.trim() && editUserPin.trim().length < 4) { addToast({ type: 'error', title: 'PIN troppo corto', message: 'Minimo 4 cifre' }); return; }
    const adminPin = await requestManagerPin('modificare un operatore');
    if (adminPin === null) return;
    const error = await saveStaffUser(adminPin, { id, name: editUserName, role: editUserRole }, editUserPin.trim() || null);
    if (error) { addToast({ type: 'error', title: 'Operatore non salvato', message: error }); return; }
    refreshStaffUsers();
    setEditingUserId(null);
    addToast({ type: 'success', title: 'Operatore aggiornato' });
  };

  const handleRemoveUser = async (user: StaffUser) => {
    const ok = await confirm({ title: 'Elimina operatore', message: `Eliminare "${user.name}"? Dovrà reinserire i dati per accedere di nuovo.`, destructive: true });
    if (!ok) return;
    const adminPin = await requestManagerPin('eliminare un operatore');
    if (adminPin === null) return;
    const error = await deleteStaffUser(adminPin, user.id);
    if (error) { addToast({ type: 'error', title: 'Operatore non eliminato', message: error }); return; }
    refreshStaffUsers();
    addToast({ type: 'success', title: 'Operatore eliminato' });
  };

  // --- Turni Report PDF Export ---
  const exportTurniMonthPDF = async (month: string) => {
    const [y, monthNum] = month.split('-').map(Number);
    const start = `${month}-01`;
    const endDay = new Date(y, monthNum, 0).getDate();
    const end = `${month}-${String(endDay).padStart(2, '0')}`;

    let turniData: { user_id: string; data: string; turno: string }[] = [];
    try {
      if (supabase) {
        const { data, error } = await supabase.from('turni').select('user_id, data, turno').gte('data', start).lte('data', end);
        if (error) throw error;
        turniData = data as { user_id: string; data: string; turno: string }[];
      }
    } catch {
      // fallback to localStorage
      const allTurni = readTurni();
      turniData = allTurni
        .filter((t: TurnoEntry) => t.data >= start && t.data <= end)
        .map(t => ({ user_id: t.userId, data: t.data, turno: t.turno }));
    }

    const staffUsersList = getStaffUsers();
    const monthLabel = new Date(y, monthNum - 1, 1).toLocaleDateString('it-IT', { month: 'long', year: 'numeric' });

    // Build summary per user
    const summary = staffUsersList.map(u => {
      const userTurni = turniData.filter(t => t.user_id === u.id);
      const pranzi = userTurni.filter(t => t.turno === 'pranzo').length;
      const sere = userTurni.filter(t => t.turno === 'sera').length;
      const giorni = new Set(userTurni.map(t => t.data)).size;
      return { ...u, pranzi, sere, giorni };
    });

    // Create PDF
    const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
    const pw = 190;
    const margin = 10;

    // Title
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(18);
    pdf.setTextColor(20, 20, 20);
    pdf.text('Report Turni Mensile', pw / 2, 20, { align: 'center' });

    pdf.setFontSize(12);
    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(80, 80, 80);
    pdf.text(monthLabel, pw / 2, 28, { align: 'center' });

    pdf.setFontSize(9);
    pdf.setTextColor(120, 120, 120);
    pdf.text(`Generato il ${new Date().toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}`, pw / 2, 34, { align: 'center' });

    // Summary table
    const tableHead = [['Operatore', 'Ruolo', 'Giorni', 'Pranzi', 'Sere', 'Tot. Turni']];
    const tableBody = summary.map(u => [
      u.name,
      u.role === 'admin' ? 'Admin/Cassa' : u.role === 'waiter' ? 'Cameriere' : 'Cucina',
      u.giorni.toString(),
      u.pranzi.toString(),
      u.sere.toString(),
      (u.pranzi + u.sere).toString(),
    ]);

    autoTable(pdf, {
      head: tableHead,
      body: tableBody,
      startY: 40,
      theme: 'striped',
      headStyles: { fillColor: [255, 193, 7], textColor: [0, 0, 0], fontStyle: 'bold' },
      styles: { fontSize: 9, cellPadding: 3 },
      columnStyles: {
        0: { cellWidth: 45 },
        1: { cellWidth: 30 },
        2: { cellWidth: 20, halign: 'center' },
        3: { cellWidth: 20, halign: 'center' },
        4: { cellWidth: 20, halign: 'center' },
        5: { cellWidth: 25, halign: 'center' },
      },
    });

    // Daily detail table
    const daysInMonth = endDay;
    const dayHeaders = Array.from({ length: daysInMonth }, (_, i) => {
      const d = new Date(y, monthNum - 1, i + 1);
      return `${String(i + 1).padStart(2, '0')}\n${['Dom','Lun','Mar','Mer','Gio','Ven','Sab'][d.getDay()]}`;
    });

    const detailHead = [['Operatore', ...dayHeaders]];
    const detailBody = staffUsersList.map(u => {
      const userTurni = turniData.filter(t => t.user_id === u.id);
      const row = [u.name];
      for (let day = 1; day <= daysInMonth; day++) {
        const dayStr = `${month}-${String(day).padStart(2, '0')}`;
        const hasPranzo = userTurni.some(t => t.data === dayStr && t.turno === 'pranzo');
        const hasSera = userTurni.some(t => t.data === dayStr && t.turno === 'sera');
        let cell = '';
        if (hasPranzo && hasSera) cell = 'P+S';
        else if (hasPranzo) cell = 'P';
        else if (hasSera) cell = 'S';
        row.push(cell);
      }
      return row;
    });

    const finalY = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY || 40;
    autoTable(pdf, {
      head: detailHead,
      body: detailBody,
      startY: finalY + 10,
      theme: 'grid',
      headStyles: { fillColor: [50, 50, 50], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7 },
      styles: { fontSize: 7, cellPadding: 1.5, halign: 'center' },
      columnStyles: {
        0: { cellWidth: 30, halign: 'left', fontStyle: 'bold' },
      },
    });

    // Legend
    const legendY = (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable?.finalY + 5 || finalY + 10;
    pdf.setFontSize(8);
    pdf.setTextColor(100, 100, 100);
    pdf.text('Legenda: P = Pranzo, S = Sera, P+S = Entrambi', margin, legendY);

    // Save
    const fileName = `Turni_${month.replace('-', '-')}.pdf`;
    pdf.save(fileName);
    addToast({ type: 'success', title: 'PDF generato', message: `Report turni ${monthLabel} scaricato.` });
  };

  const ROLE_LABELS: Record<StaffRole, string> = { admin: 'Amministratore / Cassa', waiter: 'Cameriere', kitchen: 'Cucina' };

  const handleTestConnection = async () => {
    setIsTestingConnection(true);
    setConnectionTestMessage(null);
    try {
      const normalizedAgentUrl = getPrintAgentUrl().trim().replace(/\/+$/, '');
      if (!normalizedAgentUrl) throw new Error('Print Agent URL mancante');

      const healthResponse = await fetch(`${normalizedAgentUrl}/health`, { method: 'GET' });
      if (!healthResponse.ok) {
        throw new Error(`Print Agent non raggiungibile (${healthResponse.status})`);
      }

      const payload = {
        kind: 'kitchen',
        tableName: 'TEST STAMPA',
        orderTime: new Date().toLocaleString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }),
        printerIp: getPrinterIp(),
        printerPort: getPrinterPort(),
        items: [
          {
            nome: 'TEST STAMPA',
            quantity: 1,
            prezzo: 0,
            categoria: 'Generale',
            disponibile: true,
            ingredienti: [],
            addedIngredients: [],
            removedIngredients: [],
            notes: '',
            uniqueId: 'printer-test',
            portata: '1',
          },
        ],
      };

      const printResponse = await fetch(`${normalizedAgentUrl}/print`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!printResponse.ok) {
        const text = await printResponse.text().catch(() => '');
        throw new Error(text || `Errore stampa test (${printResponse.status})`);
      }

      setConnectionTestMessage('Connessione OK. Test stampato.');
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Connessione non riuscita';
      setConnectionTestMessage(message);
    } finally {
      setIsTestingConnection(false);
    }
  };

  const chiudiNuovo = () => { setIsAddingUser(false); setNewUserName(''); setNewUserPin(''); };

  const oggi = toLocalISODate();
  const settimana = (() => {
    const [y, m, d] = turniDate.split('-').map(Number);
    const dow = new Date(y, m - 1, d).getDay(); // 0 = domenica
    const lunedi = d + (dow === 0 ? -6 : 1 - dow);
    return Array.from({ length: 7 }, (_, i) => new Date(y, m - 1, lunedi + i));
  })();
  const attuale = SECTIONS.find(s => s.id === section);

  return (
    <div className="h-dvh overflow-hidden bg-charcoal text-white font-sans flex flex-col">
      {/* Su telefono, dentro una sezione, 'indietro' torna all'elenco */}
      <div className="shrink-0 px-4 pt-4 pb-3 md:px-6">
        <Testata
          titolo={<><span className="md:hidden">{mobileShowContent ? attuale?.label : 'Impostazioni'}</span><span className="hidden md:inline">Impostazioni</span></>}
          sotto={<><span className="md:hidden">{mobileShowContent ? attuale?.desc : 'Si salvano da sole'}</span><span className="hidden md:inline">Si salvano da sole appena le cambi</span></>}
          onIndietro={() => {
            if (mobileShowContent && window.matchMedia('(max-width: 767px)').matches) setMobileShowContent(false);
            else navigate('/');
          }}
        />
      </div>

      <div className="flex flex-1 min-h-0">
        <aside className={`w-full md:w-80 shrink-0 overflow-y-auto custom-scrollbar px-4 pb-6 md:pl-6 md:pr-2 ${mobileShowContent ? 'hidden md:block' : ''}`}>
          <nav className="flex flex-col gap-1.5">
            {SECTIONS.map((s) => {
              const Icon = s.icon;
              const isActive = section === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => { setSection(s.id); setMobileShowContent(true); }}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full min-h-[64px] flex items-center gap-3 p-2.5 rounded-[20px] bg-surface text-left active:scale-[0.98] transition ${isActive ? 'md:bg-white' : 'md:bg-transparent'}`}
                >
                  <span className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${s.tono}`}><Icon size={22} /></span>
                  <span className="flex-1 min-w-0">
                    <span className={`block text-[17px] font-semibold leading-tight text-white ${isActive ? 'md:text-black' : ''}`}>{s.label}</span>
                    <span className={`block text-sm truncate text-gray-400 ${isActive ? 'md:text-gray-600' : ''}`}>{s.desc}</span>
                  </span>
                  <ChevronRight size={20} className="md:hidden text-gray-500 shrink-0" />
                </button>
              );
            })}
          </nav>
        </aside>

        <main className={`flex-1 min-w-0 overflow-y-auto custom-scrollbar px-4 pb-8 md:px-6 ${!mobileShowContent ? 'hidden md:block' : ''}`}>
          <div className={`${section === 'files' ? '' : 'max-w-3xl'} space-y-4`} key={section}>

            {/* ===== RISTORANTE ===== */}
            {section === 'ristorante' && (
              <>
                <Card title="Nome del locale" subtitle="Compare nella schermata principale e sulle stampe.">
                  <div className="space-y-4">
                    <Field label="Nome ristorante" value={restaurantName} onChange={setRestaurantName} placeholder="IL GIRASOLE" />
                    <Field label="Sottotitolo" value={restaurantTagline} onChange={setRestaurantTagline} placeholder="Ristorante Italiano" />
                  </div>
                </Card>
                <Card title="Come si vede">
                  <div className="flex items-center gap-3 bg-charcoal rounded-2xl p-4">
                    <Sun size={32} strokeWidth={1.5} className="text-gold shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xl font-serif tracking-widest text-[#f5f5f5] leading-tight">{restaurantName || 'IL GIRASOLE'}</p>
                      <p className="text-xs tracking-[0.2em] text-gold uppercase font-semibold">{restaurantTagline || 'Ristorante Italiano'}</p>
                    </div>
                  </div>
                </Card>
              </>
            )}

            {/* ===== ASPETTO ===== */}
            {section === 'aspetto' && (
              <Card title="Colori" subtitle="Cambiano subito in tutta l’app.">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {THEMES.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => { applyTheme(t.id); setThemeId(t.id); }}
                      aria-pressed={themeId === t.id}
                      className={`min-h-[64px] flex items-center gap-3 p-4 rounded-2xl border-2 bg-charcoal text-left active:scale-[0.98] transition ${themeId === t.id ? 'border-white' : 'border-transparent'}`}
                    >
                      <span className="flex gap-1.5 shrink-0">
                        <span className="w-6 h-6 rounded-full border border-white/20" style={{ background: t.colors.charcoal }} />
                        <span className="w-6 h-6 rounded-full border border-white/20" style={{ background: t.colors.surface }} />
                        <span className="w-6 h-6 rounded-full border border-white/20" style={{ background: t.colors.gold }} />
                      </span>
                      <span className="flex-1 text-base font-semibold text-white">{t.label}</span>
                      {themeId === t.id && <Check size={20} className="shrink-0" />}
                    </button>
                  ))}
                </div>
              </Card>
            )}

            {/* ===== STAMPA ===== */}
            {section === 'stampa' && (
              <>
                <Card title="Prova stampante" subtitle="Esce un foglio di prova in cucina.">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                    <button onClick={handleTestConnection} disabled={isTestingConnection} className={`${btnOro} h-14 px-6 text-[17px] shrink-0`}>
                      {isTestingConnection ? 'Prova in corso…' : 'Prova la stampante'}
                    </button>
                    {connectionTestMessage && <p role="status" className="flex-1 min-w-0 text-base font-medium text-white break-words">{connectionTestMessage}</p>}
                  </div>
                </Card>
                <Card title="Stampante" subtitle="Non cambiare questi indirizzi se la stampa funziona.">
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-3">
                      <Field label="IP stampante" value={printerIp} onChange={setPrinterIp} placeholder="192.168.1.100" />
                      <Field label="Porta" value={printerPort} onChange={(v) => setPrinterPort(v.replace(/\D/g, '').slice(0, 5))} placeholder="9100" />
                    </div>
                    <Field label="Indirizzo del servizio di stampa" value={agentUrl} onChange={setAgentUrl} placeholder="http://127.0.0.1:8787" />
                  </div>
                </Card>
                <Card title="POS e cassa fiscale" subtitle="Terminale carta PAX A35 e cassa Custom.">
                  <Field
                    label="Indirizzo del servizio POS"
                    value={ecrAgentUrl}
                    onChange={setEcrAgentUrl}
                    placeholder="/ecr-agent"
                    nota="Consigliato /ecr-agent. In rete locale diretta: http://IP:8788."
                  />
                </Card>
              </>
            )}

            {/* ===== COMANDE ===== */}
            {section === 'comande' && (
              <Card title="Comande in cucina">
                <Interruttore
                  nome="Ristampa quantità"
                  info="Se aumenti un piatto già inviato, la cucina riceve la stampa dell’aggiunta."
                  checked={printDeltaQty}
                  onChange={() => setPrintDeltaQty(!printDeltaQty)}
                />
              </Card>
            )}

            {/* ===== SCHERMO ===== */}
            {section === 'schermo' && (
              <Card title="Schermo">
                <div className="space-y-5">
                  <Interruttore
                    nome="Schermo sempre acceso"
                    info="Il dispositivo non si spegne mentre l’app è aperta."
                    checked={wakeLockEnabled}
                    onChange={() => {
                      const next = !wakeLockEnabled;
                      setWakeLockLocal(next);
                      setWakeLockEnabled(next);
                    }}
                  />
                  {wakeLockEnabled && !wakeLockSupported && (
                    <p className="text-[15px] text-[#FCD34D] bg-[#43330D] rounded-2xl p-4">
                      Questo dispositivo non può tenere lo schermo acceso. Su iPad serve iOS 16.4 o più recente e l’app aperta dalla schermata Home, non da una scheda di Safari.
                    </p>
                  )}

                  <RearScreenSettings />
                </div>
              </Card>
            )}

            {/* ===== SICUREZZA ===== */}
            {section === 'sicurezza' && (
              <Card title="PIN di prima configurazione" subtitle="Vale solo finché non esiste un operatore amministratore. Dopo, per le azioni sensibili si usa il PIN di un amministratore.">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Campo nome="Nuovo PIN">
                    <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={6} placeholder="4-6 cifre" value={newPin} onChange={e => setNewPin(soloCifre(e.target.value))} className={campo} />
                  </Campo>
                  <Campo nome="Ripeti il PIN">
                    <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={6} placeholder="4-6 cifre" value={confirmNewPin} onChange={e => setConfirmNewPin(soloCifre(e.target.value))} className={campo} />
                  </Campo>
                </div>
                <button
                  onClick={async () => {
                    if (newPin.length < 4) { addToast({ type: 'error', title: 'PIN troppo corto', message: 'Minimo 4 cifre' }); return; }
                    if (newPin !== confirmNewPin) { addToast({ type: 'error', title: 'PIN non corrispondono', message: 'I due PIN non coincidono' }); return; }
                    if (await requireManagerPin('cambiare il PIN')) {
                      setManagerPin(newPin);
                      setNewPin('');
                      setConfirmNewPin('');
                      addToast({ type: 'success', title: 'PIN cambiato' });
                    }
                  }}
                  className={`${btnOro} mt-4 w-full sm:w-auto h-14 px-8 text-[17px]`}
                >
                  Salva PIN
                </button>
              </Card>
            )}

            {/* ===== PERSONALE ===== */}
            {section === 'personale' && (
              <>
                <Card title="Operatori" subtitle="Ognuno sceglie il suo nome e mette il PIN una volta sola: resta collegato finché non esce.">
                  {staffUsers.length === 0 && (
                    <p className="text-[15px] text-gray-300 pb-4">Nessun operatore. Per ora si entra con il PIN della sezione Sicurezza.</p>
                  )}
                  <div className="space-y-2">
                    {staffUsers.map(user => (
                      <div key={user.id} className="border border-surface-light bg-charcoal rounded-2xl p-3 flex items-center gap-3">
                        <span className="w-11 h-11 bg-surface-light rounded-full flex items-center justify-center text-lg text-gold font-bold shrink-0">{user.name.charAt(0).toUpperCase()}</span>
                        <div className="flex-1 min-w-0">
                          <p className="text-[17px] font-semibold text-white truncate">{user.name}</p>
                          <p className="text-sm text-gray-400">{ROLE_LABELS[user.role]}</p>
                        </div>
                        <button onClick={() => startEditUser(user)} aria-label={`Modifica ${user.name}`} title="Modifica" className={btnTesta}><Pencil size={19} /></button>
                        <button onClick={() => handleRemoveUser(user)} aria-label={`Elimina ${user.name}`} title="Elimina" className={btnElimina}><Trash2 size={19} /></button>
                      </div>
                    ))}
                  </div>
                  <button onClick={() => setIsAddingUser(true)} className={`${btnOro} mt-3 w-full h-14 text-[17px] flex items-center justify-center gap-2`}><Plus size={21} /> Aggiungi operatore</button>
                </Card>

                <Card title="Turni" subtitle="Tocca chi ha lavorato a pranzo o a sera.">
                  <div className="flex items-center gap-2 mb-3">
                    <button onClick={() => shiftTurniDate(-1)} aria-label="Giorno prima" className={btnTesta}><ChevronLeft size={22} /></button>
                    <div className="flex-1 min-w-0 text-center">
                      <p className="text-[17px] font-bold text-white first-letter:uppercase">
                        {new Date(turniDate + 'T00:00:00').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' })}
                      </p>
                      {turniDate !== oggi && (
                        <button onClick={() => setTurniDate(oggi)} className="min-h-[44px] px-3 text-[15px] font-semibold text-gold">Torna a oggi</button>
                      )}
                    </div>
                    <button onClick={() => shiftTurniDate(1)} aria-label="Giorno dopo" className={btnTesta}><ChevronRight size={22} /></button>
                  </div>

                  <div key={turniTick} className="space-y-2">
                    {staffUsers.length === 0 && (
                      <p className="text-[15px] text-gray-400 py-4 text-center">Prima aggiungi gli operatori qui sopra.</p>
                    )}
                    {staffUsers.map(user => (
                      <div key={user.id} className="border border-surface-light bg-charcoal rounded-2xl p-3 flex items-center justify-between gap-3">
                        <p className="min-w-0 text-[17px] font-semibold text-white truncate">{user.name}</p>
                        <div className="flex gap-2 shrink-0">
                          {(['pranzo', 'sera'] as const).map(t => {
                            const segnato = hasTurno(user.id, turniDate, t);
                            return (
                              <button
                                key={t}
                                onClick={() => handleToggleTurno(user.id, t)}
                                aria-pressed={segnato}
                                className={`h-12 px-4 rounded-2xl text-[15px] font-bold active:scale-[0.97] transition ${segnato ? (t === 'pranzo' ? 'bg-[#FCD34D] text-black' : 'bg-[#7DD3FC] text-black') : 'bg-surface-light text-gray-300'}`}
                              >
                                {t === 'pranzo' ? 'Pranzo' : 'Sera'}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>

                {staffUsers.length > 0 && (
                  <Card
                    title="Settimana"
                    subtitle={`${settimana[0].toLocaleDateString('it-IT', { day: 'numeric', month: 'long' })} – ${settimana[6].toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })}. P è pranzo, S è sera.`}
                  >
                    <div key={turniTick} className="overflow-x-auto -mx-4 px-4 md:mx-0 md:px-0">
                      <table className="w-full min-w-[520px]">
                        <thead>
                          <tr>
                            <th className="text-left text-[15px] font-semibold text-gray-300 pb-2">Nome</th>
                            {settimana.map(d => {
                              const giorno = toLocalISODate(d);
                              return (
                                <th key={giorno} className={`pb-2 text-center text-[15px] font-semibold ${giorno === oggi ? 'text-gold' : giorno === turniDate ? 'text-white' : 'text-gray-400'}`}>
                                  <span className="block first-letter:uppercase">{d.toLocaleDateString('it-IT', { weekday: 'short' })}</span>{d.getDate()}
                                </th>
                              );
                            })}
                          </tr>
                        </thead>
                        <tbody>
                          {staffUsers.map(user => (
                            <tr key={user.id} className="border-t border-surface-light">
                              <td className="py-2 pr-2"><span className="block max-w-[96px] truncate text-base font-semibold text-white">{user.name}</span></td>
                              {settimana.map(d => {
                                const giorno = toLocalISODate(d);
                                return (
                                  <td key={giorno} className="py-2 px-0.5">
                                    <div className="flex flex-col items-center gap-1.5">
                                      {(['pranzo', 'sera'] as const).map(t => {
                                        const segnato = hasTurno(user.id, giorno, t);
                                        return (
                                          <button
                                            key={t}
                                            onClick={() => void handleToggleTurno(user.id, t, giorno)}
                                            aria-label={`${user.name}, ${t} ${giorno.slice(8)}/${giorno.slice(5, 7)}`}
                                            aria-pressed={segnato}
                                            className={`w-12 h-11 rounded-xl text-base font-bold active:scale-90 transition ${segnato ? (t === 'pranzo' ? 'bg-[#FCD34D] text-black' : 'bg-[#7DD3FC] text-black') : 'bg-surface-light text-gray-400'}`}
                                          >
                                            {t === 'pranzo' ? 'P' : 'S'}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </td>
                                );
                              })}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button onClick={() => exportTurniMonthPDF(turniDate.slice(0, 7))} title="Esporta report mensile PDF" className={`${btn} mt-4 w-full h-14 text-base flex items-center justify-center gap-2`}>
                      <Download size={20} /> Scarica il PDF di {new Date(turniDate + 'T00:00:00').toLocaleDateString('it-IT', { month: 'long' })}
                    </button>
                  </Card>
                )}
              </>
            )}

            {/* ===== MENU ONLINE ===== */}
            {section === 'menu-online' && (
              <Card title="Menu online" subtitle="Si vede da internet, anche senza il WiFi del locale. Non si aggiorna da solo: dopo ogni modifica premi Pubblica.">
                <div className="space-y-4">
                  <button onClick={handlePublishMenu} disabled={isPublishing || !publishUrl.trim() || !publishSecret.trim()} className={`${btnOro} w-full h-14 text-[17px] flex items-center justify-center gap-2.5`}>
                    <UploadCloud size={21} /> {isPublishing ? 'Pubblicazione in corso…' : 'Pubblica menu online'}
                  </button>
                  <Field label="Indirizzo di pubblicazione" value={publishUrl} onChange={setPublishUrl} placeholder="https://tuo-menu.vercel.app/api/publish-menu" />
                  <Field label="Chiave di pubblicazione" value={publishSecret} onChange={setPublishSecret} type="password" placeholder="La stessa impostata su Vercel" nota="Resta solo su questo dispositivo." />
                </div>
              </Card>
            )}

            {/* ===== SISTEMA ===== */}
            {section === 'sistema' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {COLLEGAMENTI.map(({ nome, info, icona: Icona, path, tono }) => (
                  <button key={path} onClick={() => navigate(path)} className={`min-h-[104px] p-4 rounded-[20px] flex flex-col justify-between gap-3 text-left active:scale-[0.97] transition ${tono}`}>
                    <Icona size={28} />
                    <span className="text-[17px] font-bold leading-tight text-white">{nome}<span className="block text-[15px] font-medium text-gray-300">{info}</span></span>
                  </button>
                ))}
              </div>
            )}

            {/* ===== FILE DEL SERVER ===== */}
            {section === 'files' && (
              <FileManagerView />
            )}

          </div>
        </main>
      </div>

      {isAddingUser && (
        <Foglio
          centrato
          titolo="Nuovo operatore"
          onChiudi={chiudiNuovo}
          piede={<button onClick={() => void handleAddUser()} className={`${btnOro} flex-1 h-14 text-[17px]`}>Aggiungi</button>}
        >
          <CampiOperatore nome={newUserName} onNome={setNewUserName} pin={newUserPin} onPin={setNewUserPin} pinTesto="PIN (4-6 cifre)" ruolo={newUserRole} onRuolo={setNewUserRole} />
        </Foglio>
      )}

      {editingUserId && (
        <Foglio
          centrato
          titolo="Modifica operatore"
          onChiudi={() => setEditingUserId(null)}
          piede={<button onClick={() => void handleSaveEditUser(editingUserId)} className={`${btnOro} flex-1 h-14 text-[17px]`}>Salva</button>}
        >
          <CampiOperatore nome={editUserName} onNome={setEditUserName} pin={editUserPin} onPin={setEditUserPin} pinTesto="Vuoto per non cambiarlo" ruolo={editUserRole} onRuolo={setEditUserRole} />
        </Foglio>
      )}
    </div>
  );
}
