import { useState, useCallback, useEffect, type ReactNode } from 'react';
import { Outlet, useNavigate, useLocation } from 'react-router-dom';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import {
  isStaffSessionValid,
  setStaffSessionValid,
  verifyStaffPin,
  getStaffUsers,
  getDefaultStaffPin,
  legacyStaffUser,
  getDefaultRouteForRole,
  getCurrentUser,
  hasPermission,
  clearStaffSession,
  syncStaffUsersFromDb,
  refreshStaffTokenIfNeeded,
  type StaffUser,
  type StaffRole,
} from '../lib/staffAuth';
import { STAFF_TOKEN_INVALID_EVENT } from '../lib/supabase';
import CampoPin from './CampoPin';
import { btnTesta } from './gestione/stile';
import { btnOro } from './sala/ui';

const RUOLI: Record<StaffRole, string> = { admin: 'Amministratore', waiter: 'Cameriere', kitchen: 'Cucina' };

interface StaffPinGuardProps {
  children?: ReactNode;
  /** Se presente, oltre al login viene richiesto che l'operatore abbia uno di questi ruoli (admin passa sempre). */
  requiredRoles?: StaffRole[];
}

/** Usabile sia come layout route (con <Outlet/>) sia wrappando direttamente un componente con `children`. */
export default function StaffPinGuard({ children, requiredRoles }: StaffPinGuardProps = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [authed, setAuthed] = useState(() => isStaffSessionValid());
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [users, setUsers] = useState<StaffUser[]>(() => getStaffUsers());
  const defaultPin = getDefaultStaffPin();

  useEffect(() => { setAuthed(isStaffSessionValid()); }, []);
  useEffect(() => {
    // Carica prima da localStorage, poi sincronizza dal DB (cross-device)
    setUsers(getStaffUsers());
    syncStaffUsersFromDb().then(() => {
      setUsers(getStaffUsers());
      setAuthed(isStaffSessionValid());   // es. operatore eliminato da un altro dispositivo
    });
    void refreshStaffTokenIfNeeded();
    // Il DB ha rifiutato il token (scaduto / revocato): torna la schermata PIN
    const onInvalid = () => { setAuthed(false); setSelectedUserId(null); setPin(''); };
    window.addEventListener(STAFF_TOKEN_INVALID_EVENT, onInvalid);
    return () => window.removeEventListener(STAFF_TOKEN_INVALID_EVENT, onInvalid);
  }, []);

  useEffect(() => {
    if (authed) {
      const user = getCurrentUser();
      if (user) {
        const target = getDefaultRouteForRole(user.role);
        if (location.pathname === '/' || location.pathname === '') {
          navigate(target, { replace: true });
        }
      }
    }
  }, [authed]);

  const submit = useCallback(async () => {
    if (checking) return;
    setError(null);
    if (selectedUserId) {
      // PIN verificato sul server (hash nel DB); offline solo se già usato su questo dispositivo
      setChecking(true);
      const check = await verifyStaffPin(selectedUserId, pin);
      setChecking(false);
      const user = users.find(u => u.id === selectedUserId);
      if (!check.ok || !user) {
        setError(check.error || 'PIN non valido');
        setPin('');
        return;
      }
      setStaffSessionValid(user);
      setAuthed(true);
      setPin('');
    } else if (users.length === 0 && defaultPin) {
      // Prima configurazione: nessun operatore ancora creato
      if (pin.trim() !== defaultPin) {
        setError('PIN non valido');
        setPin('');
        return;
      }
      setStaffSessionValid(legacyStaffUser());
      setAuthed(true);
      setPin('');
    } else {
      setError('Nessun utente configurato. Contatta l\'amministratore.');
    }
  }, [pin, selectedUserId, defaultPin, users, checking]);

  const cambia = (id: string | null) => { setSelectedUserId(id); setError(null); setPin(''); };
  const scelto = users.find(u => u.id === selectedUserId);

  if (!authed) {
    return (
      <div className="min-h-dvh bg-charcoal text-white flex flex-col items-center justify-center p-4">
        <div className="w-full max-w-md">
          {selectedUserId ? (
            <>
              <div className="mb-5 flex items-center gap-3">
                <button onClick={() => cambia(null)} aria-label="Cambia utente" className={btnTesta}><ArrowLeft size={22} /></button>
                <div className="min-w-0">
                  <h1 className="text-[26px] font-bold leading-tight truncate">Ciao {scelto?.name || 'operatore'}</h1>
                  <p className="text-base text-gray-300">Scrivi il tuo PIN</p>
                </div>
              </div>
              <CampoPin valore={pin} errore={error} onCambia={v => { setPin(v); setError(null); }} onInvio={() => void submit()} />
              <button onClick={() => void submit()} disabled={checking} className={`${btnOro} mt-4 w-full h-16 text-xl`}>{checking ? 'Verifico…' : 'Accedi'}</button>
            </>
          ) : (
            <>
              <h1 className="mb-5 text-[28px] font-bold leading-tight">Chi sei?</h1>
              <div className="flex flex-col gap-2.5">
                {users.map(user => (
                  <button key={user.id} onClick={() => cambia(user.id)} className="w-full min-h-[72px] px-4 py-3 rounded-[20px] bg-surface flex items-center gap-4 text-left active:scale-[0.98] transition">
                    <span aria-hidden className="w-12 h-12 shrink-0 rounded-2xl bg-surface-light text-gold text-xl font-bold flex items-center justify-center">{user.name.charAt(0).toUpperCase()}</span>
                    <span className="min-w-0">
                      <span className="block text-xl font-bold leading-tight break-words">{user.name}</span>
                      <span className="block text-[15px] text-gray-300">{RUOLI[user.role]}</span>
                    </span>
                  </button>
                ))}
                {/* Prima configurazione: nessun operatore ancora creato */}
                {users.length === 0 && defaultPin && (
                  <>
                    <p className="text-base text-gray-300">Non c'è ancora nessun operatore: entra con il PIN iniziale.</p>
                    <CampoPin valore={pin} errore={error} onCambia={v => { setPin(v); setError(null); }} onInvio={() => void submit()} />
                    <button onClick={() => void submit()} className={`${btnOro} h-16 text-xl`}>Accedi</button>
                  </>
                )}
                {users.length === 0 && !defaultPin && <p className="text-base text-gray-300">Nessun operatore configurato. Chiedi all'amministratore.</p>}
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (requiredRoles && requiredRoles.length > 0) {
    const current = getCurrentUser();
    if (current && !hasPermission(current.role, requiredRoles)) {
      return (
        <div className="min-h-dvh bg-charcoal text-white flex flex-col items-center justify-center p-6 text-center">
          <ShieldAlert size={44} className="text-[#FCA5A5]" />
          <h1 className="mt-4 text-[26px] font-bold leading-tight">Qui non puoi entrare</h1>
          <p className="mt-2 mb-7 max-w-sm text-[17px] text-gray-300">{current.name}, questa sezione non è per il ruolo {RUOLI[current.role]}.</p>
          <button onClick={() => { clearStaffSession(); setSelectedUserId(null); setPin(''); setAuthed(false); }} className={`${btnOro} h-14 px-7 text-lg`}>Cambia operatore</button>
        </div>
      );
    }
  }

  return children ? <>{children}</> : <Outlet />;
}
