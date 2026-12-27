import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Loader2, LogOut, MessageSquarePlus, RefreshCw, Search, Send, Zap } from 'lucide-react';
import { waApi, subscribeWa, getWaToken, WaError, formatPhone, chatTitle, type WaChat, type WaMessage } from '../lib/whatsapp';
import { useToast } from './Toast';
import { useConfirm } from './ConfirmModal';
import { usePrompt } from './PromptModal';
import { Testata } from './gestione/Pezzi';
import { btnElimina, btnTesta, campo } from './gestione/stile';
import AzioniRapide from './whatsapp/AzioniRapide';
import { Collegamento, SenzaAccesso } from './whatsapp/Collegamento';
import { Avatar, Messaggio, RigaChat } from './whatsapp/Pezzi';
import { chiaveGiorno, nomeGiorno } from './whatsapp/date';
import { STATI, type StatoWa } from './whatsapp/stato';

export default function WhatsAppView() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { addToast } = useToast();
  const { confirm } = useConfirm();
  const { prompt } = usePrompt();

  // Token del PIN (amministratore o cameriere): niente token WhatsApp da inserire a mano
  const [token] = useState(getWaToken);
  const [connState, setConnState] = useState<StatoWa>('loading');
  const [connError, setConnError] = useState('');
  const [qr, setQr] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [chats, setChats] = useState<WaChat[]>([]);
  const [search, setSearch] = useState('');
  const activeJid = searchParams.get('jid');
  const [messages, setMessages] = useState<WaMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [media, setMedia] = useState<Record<string, string | 'loading' | 'error'>>({});
  const [showPanel, setShowPanel] = useState(() => window.innerWidth >= 1024);

  const activeJidRef = useRef(activeJid);
  activeJidRef.current = activeJid;
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const activeChat = useMemo<WaChat | null>(() => {
    if (!activeJid) return null;
    return chats.find(c => c.jid === activeJid) ?? {
      jid: activeJid, name: '', phone: activeJid.endsWith('@s.whatsapp.net') ? activeJid.split('@')[0] : '',
      isGroup: activeJid.endsWith('@g.us'), avatar: null, unread: 0, lastMessage: null, updatedAt: 0,
    };
  }, [chats, activeJid]);

  const handleError = useCallback((err: unknown) => {
    if (err instanceof WaError && err.status === 401) {
      setConnState('error');
      setConnError('Accesso non autorizzato: esci e rientra col tuo PIN');
      return;
    }
    setConnState('error');
    setConnError(err instanceof Error ? err.message : 'Errore sconosciuto');
  }, []);

  const loadChats = useCallback(async () => {
    try { setChats(await waApi.chats()); } catch (err) { handleError(err); }
  }, [handleError]);

  const refreshStatus = useCallback(async () => {
    try {
      const { state } = await waApi.status();
      setConnState(state);
      setConnError('');
      return state;
    } catch (err) {
      handleError(err);
      return null;
    }
  }, [handleError]);

  // Stato iniziale + eventi in tempo reale
  useEffect(() => {
    if (!token) return;
    void refreshStatus().then(state => { if (state === 'open') void loadChats(); });

    return subscribeWa(event => {
      if (event.type === 'connection') {
        setConnState(event.state);
        if (event.state === 'open') { setQr(null); void loadChats(); }
      } else if (event.type === 'qr') {
        setQr(event.qr);
      } else if (event.type === 'status') {
        setMessages(prev => prev.map(m => m.id === event.id ? { ...m, status: event.status } : m));
      } else if (event.type === 'message') {
        const m = event.message;
        const isActive = m.jid === activeJidRef.current;
        if (isActive) {
          setMessages(prev => upsertMessage(prev, m));
          if (!m.fromMe && document.visibilityState === 'visible') void waApi.markRead(m.jid, [m.id]).catch(() => {});
        }
        setChats(prev => {
          const existing = prev.find(c => c.jid === m.jid);
          if (!existing) { void loadChats(); return prev; }
          const updated: WaChat = {
            ...existing,
            name: existing.name || (!m.fromMe ? m.pushName : ''),
            lastMessage: m,
            updatedAt: m.timestamp * 1000,
            unread: isActive || m.fromMe ? existing.unread : existing.unread + 1,
          };
          return [updated, ...prev.filter(c => c.jid !== m.jid)];
        });
      }
    }, () => { void refreshStatus(); });
  }, [token, refreshStatus, loadChats]);

  // Finché non è collegato, controlla lo stato ogni 5 s (il webhook potrebbe non essere ancora configurato)
  useEffect(() => {
    if (!token || connState === 'open' || connState === 'loading') return;
    const id = setInterval(() => {
      void refreshStatus().then(state => { if (state === 'open') { setQr(null); void loadChats(); } });
    }, 5000);
    return () => clearInterval(id);
  }, [token, connState, refreshStatus, loadChats]);

  // Apertura chat: carica messaggi e segna come letti
  useEffect(() => {
    if (!activeJid || connState !== 'open') { setMessages([]); return; }
    let cancelled = false;
    setLoadingMessages(true);
    waApi.messages(activeJid)
      .then(list => {
        if (cancelled) return;
        setMessages(list);
        const unreadIds = list.filter(m => !m.fromMe).slice(-20).map(m => m.id);
        if (unreadIds.length) void waApi.markRead(activeJid, unreadIds).catch(() => {});
        setChats(prev => prev.map(c => c.jid === activeJid ? { ...c, unread: 0 } : c));
      })
      .catch(err => { if (!cancelled) handleError(err); })
      .finally(() => { if (!cancelled) setLoadingMessages(false); });
    return () => { cancelled = true; };
  }, [activeJid, connState, handleError]);

  // Ritorno dall'ordine asporto: prepara il messaggio di conferma (non lo invia da solo)
  useEffect(() => {
    const ora = searchParams.get('asporto');
    if (!ora) return;
    const nome = searchParams.get('nome') || '';
    const totale = searchParams.get('totale');
    setDraft(`Ciao${nome ? ` ${nome}` : ''}! ✅ Abbiamo registrato il tuo ordine d'asporto: ritiro alle ${ora.slice(0, 5)}${totale ? `, totale € ${totale.replace('.', ',')}` : ''}. A dopo!`);
    const next = new URLSearchParams(searchParams);
    ['asporto', 'nome', 'totale'].forEach(k => next.delete(k));
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, activeJid]);

  function openChat(jid: string | null) {
    setDraft('');
    setSearchParams(jid ? { jid } : {}, { replace: !!activeJid === !!jid });
  }

  async function handleConnect() {
    setConnecting(true);
    try {
      const res = await waApi.connect();
      setConnState(res.state);
      setConnError('');
      if (res.state === 'open') void loadChats();
      else setQr(res.qr);
    } catch (err) {
      handleError(err);
    } finally {
      setConnecting(false);
    }
  }

  async function handleLogout() {
    const ok = await confirm({
      title: 'Scollega WhatsApp',
      message: 'Il telefono verrà scollegato dal gestionale. Per ricollegarlo servirà scansionare di nuovo il QR.',
      confirmLabel: 'Scollega',
      destructive: true,
    });
    if (!ok) return;
    try {
      await waApi.logout();
      setConnState('close');
      setChats([]);
      openChat(null);
    } catch (err) {
      handleError(err);
    }
  }

  async function handleSend() {
    const text = draft.trim();
    if (!text || !activeJid || sending) return;
    setSending(true);
    try {
      const sent = await waApi.send(activeJid, text);
      setDraft('');
      setMessages(prev => upsertMessage(prev, sent));
      setChats(prev => {
        const existing = prev.find(c => c.jid === activeJid);
        if (!existing) { void loadChats(); return prev; }
        return [{ ...existing, lastMessage: sent, updatedAt: sent.timestamp * 1000 }, ...prev.filter(c => c.jid !== activeJid)];
      });
    } catch (err) {
      addToast({ type: 'error', title: 'Messaggio non inviato', message: err instanceof Error ? err.message : '' });
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  }

  async function handleNewChat() {
    const value = await prompt({
      title: 'Nuova chat',
      message: 'Numero di telefono (con prefisso, es. 39 333 1234567)',
      placeholder: '39 333 1234567',
    });
    if (!value) return;
    let digits = value.replace(/\D/g, '').replace(/^00/, '');
    if (digits.length === 10 && digits.startsWith('3')) digits = `39${digits}`;   // cellulare italiano senza prefisso
    if (digits.length < 8) { addToast({ type: 'warning', title: 'Numero non valido' }); return; }
    openChat(`${digits}@s.whatsapp.net`);
  }

  async function loadMedia(id: string) {
    setMedia(prev => ({ ...prev, [id]: 'loading' }));
    try {
      const url = await waApi.media(id);
      setMedia(prev => ({ ...prev, [id]: url }));
    } catch {
      setMedia(prev => ({ ...prev, [id]: 'error' }));
    }
  }

  function insertText(text: string) {
    setDraft(prev => prev.trim() ? `${prev.trimEnd()}\n${text}` : text);
    inputRef.current?.focus();
  }

  const filteredChats = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return chats;
    const qDigits = q.replace(/\D/g, '');
    return chats.filter(c => c.name.toLowerCase().includes(q) || (qDigits.length >= 3 && c.phone.includes(qDigits)));
  }, [chats, search]);

  if (!token) {
    return <SenzaAccesso onIndietro={() => navigate('/')} />;
  }

  const stato = STATI[connState];
  return (
    <div className="h-dvh flex flex-col bg-charcoal text-white overflow-hidden">
      {/* Sul telefono, con una chat aperta, resta solo la testata della chat */}
      <div className={`shrink-0 px-4 py-3 md:px-6 border-b border-surface-light ${activeJid && connState === 'open' ? 'hidden md:block' : ''}`}>
        <Testata
          titolo="WhatsApp"
          sotto={<><span aria-hidden className={`inline-block w-2.5 h-2.5 mr-2 rounded-full ${stato.punto}`} />{stato.nome}</>}
          onIndietro={() => navigate('/')}
        >
          {connState === 'open' && <>
            <button onClick={() => setShowPanel(v => !v)} aria-label={showPanel ? 'Nascondi azioni rapide' : 'Mostra azioni rapide'} aria-pressed={showPanel} className={btnTesta}><Zap size={21} /></button>
            <button onClick={() => void handleLogout()} aria-label="Scollega WhatsApp" className={btnElimina}><LogOut size={20} /></button>
          </>}
        </Testata>
      </div>

      {connState !== 'open' ? (
        <Collegamento
          stato={connState}
          errore={connError}
          qr={qr}
          collego={connecting}
          onCollega={() => void handleConnect()}
          onRiprova={() => { setConnState('loading'); void refreshStatus(); }}
        />
      ) : (
        <div className="flex-1 min-h-0 flex relative">
          {/* Elenco chat */}
          <div className={`${activeJid ? 'hidden md:flex' : 'flex'} w-full md:w-80 lg:w-96 shrink-0 flex-col border-r border-surface-light min-h-0`}>
            <div className="shrink-0 p-3 flex items-center gap-2">
              <div className="flex-1 min-w-0 relative">
                <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" />
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome o numero" aria-label="Cerca chat" className={`${campo} pl-12`} />
              </div>
              <button onClick={() => void handleNewChat()} aria-label="Nuova chat" className={btnTesta}><MessageSquarePlus size={21} /></button>
              <button onClick={() => void loadChats()} aria-label="Aggiorna chat" className={btnTesta}><RefreshCw size={20} /></button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto custom-scrollbar">
              {filteredChats.map(c => (
                <RigaChat key={c.jid} chat={c} attiva={c.jid === activeJid} onApri={() => openChat(c.jid)} />
              ))}
              {filteredChats.length === 0 && (
                <p className="text-center text-base text-gray-300 py-10">{search ? 'Nessuna chat trovata' : 'Ancora nessuna chat'}</p>
              )}
            </div>
          </div>

          {/* Conversazione */}
          <div className={`${activeJid ? 'flex' : 'hidden md:flex'} flex-1 min-w-0 flex-col min-h-0`}>
            {activeChat ? (
              <>
                <div className="shrink-0 px-4 py-3 flex items-center gap-3 border-b border-surface-light">
                  <button onClick={() => openChat(null)} aria-label="Torna all'elenco chat" className={`${btnTesta} md:hidden`}><ArrowLeft size={22} /></button>
                  <Avatar nome={chatTitle(activeChat)} foto={activeChat.avatar} gruppo={activeChat.isGroup} />
                  <div className="flex-1 min-w-0">
                    <p className="text-lg font-bold leading-tight truncate">{chatTitle(activeChat)}</p>
                    {activeChat.phone && activeChat.name && <p className="text-[15px] text-gray-300 truncate">{formatPhone(activeChat.phone)}</p>}
                  </div>
                  <button onClick={() => setShowPanel(v => !v)} aria-label={showPanel ? 'Nascondi azioni rapide' : 'Mostra azioni rapide'} aria-pressed={showPanel} className={`${btnTesta} md:hidden`}><Zap size={21} /></button>
                </div>

                <div ref={scrollRef} className="flex-1 min-h-0 overflow-y-auto custom-scrollbar px-4 md:px-8 py-4 flex flex-col gap-2 bg-black/20">
                  {loadingMessages && messages.length === 0 && (
                    <div className="flex justify-center py-10 text-gray-300"><Loader2 size={28} className="animate-spin" /></div>
                  )}
                  {!loadingMessages && messages.length === 0 && (
                    <p className="text-center text-base text-gray-300 py-10">Ancora nessun messaggio. Scrivi tu il primo.</p>
                  )}
                  {messages.map((m, i) => (
                    <div key={m.id}>
                      {(i === 0 || chiaveGiorno(messages[i - 1].timestamp) !== chiaveGiorno(m.timestamp)) && (
                        <p className="my-3 mx-auto w-fit px-4 py-1.5 rounded-full bg-surface-light text-[15px] font-semibold text-gray-200 first-letter:uppercase">{nomeGiorno(m.timestamp)}</p>
                      )}
                      <Messaggio
                        messaggio={m}
                        conNome={activeChat.isGroup && !m.fromMe}
                        foto={media[m.id]}
                        onCaricaFoto={() => void loadMedia(m.id)}
                      />
                    </div>
                  ))}
                </div>

                <div className="shrink-0 px-3 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-end gap-2 border-t border-surface-light">
                  <textarea
                    ref={inputRef}
                    value={draft}
                    onChange={e => setDraft(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); void handleSend(); }
                    }}
                    rows={Math.min(5, Math.max(1, draft.split('\n').length))}
                    placeholder="Scrivi un messaggio"
                    aria-label="Messaggio"
                    className={`${campo} flex-1 min-w-0 resize-none custom-scrollbar`}
                  />
                  <button
                    onClick={() => void handleSend()}
                    disabled={!draft.trim() || sending}
                    aria-label="Invia"
                    className="w-[52px] h-[52px] shrink-0 rounded-2xl bg-emerald-600 text-white flex items-center justify-center active:scale-90 transition disabled:opacity-40"
                  >
                    {sending ? <Loader2 size={22} className="animate-spin" /> : <Send size={22} />}
                  </button>
                </div>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-gray-400">
                <MessageSquarePlus size={44} strokeWidth={1.5} />
                <p className="mt-3 text-lg font-bold text-white">Scegli una chat</p>
                <p className="mt-1 text-[15px]">Prenotazioni, asporto e risposte pronte si aprono col fulmine in alto.</p>
              </div>
            )}
          </div>

          {showPanel && (
            <>
              <div className="lg:hidden absolute inset-0 bg-black/70 z-10" onClick={() => setShowPanel(false)} aria-hidden />
              <AzioniRapide
                chat={activeChat}
                onScrivi={insertText}
                onChiudi={() => setShowPanel(false)}
                onAsporto={nome => navigate(
                  `/takeaway?nome=${encodeURIComponent(nome)}&returnTo=${encodeURIComponent(`/whatsapp?jid=${activeJid ?? ''}`)}`,
                )}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function upsertMessage(list: WaMessage[], m: WaMessage): WaMessage[] {
  const idx = list.findIndex(x => x.id === m.id);
  if (idx === -1) return [...list, m].sort((a, b) => a.timestamp - b.timestamp);
  const next = [...list];
  next[idx] = { ...next[idx], ...m, status: m.status || next[idx].status };
  return next;
}
