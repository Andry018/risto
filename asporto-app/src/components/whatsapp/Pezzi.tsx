import { useState } from 'react';
import { Check, CheckCheck, Clock, Image as ImageIcon, Loader2, Users } from 'lucide-react';
import { chatTitle, kindLabel, messagePreview, type WaChat, type WaMessage } from '../../lib/whatsapp';
import { oraMessaggio, quando } from './date';

export function Avatar({ nome, foto, gruppo }: { nome: string; foto: string | null; gruppo?: boolean }) {
  const [rotta, setRotta] = useState(false);
  if (foto && !rotta) return <img src={foto} alt="" onError={() => setRotta(true)} className="w-12 h-12 shrink-0 rounded-full object-cover" />;
  const iniziali = nome.replace(/[^\p{L}\p{N} ]/gu, '').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  return (
    <span aria-hidden className="w-12 h-12 shrink-0 rounded-full bg-[#123B2E] text-[#6EE7B7] text-base font-bold flex items-center justify-center">
      {gruppo ? <Users size={22} /> : (iniziali || '#')}
    </span>
  );
}

/** Le spunte di WhatsApp: in invio, inviato, consegnato, letto. */
function Spunte({ stato }: { stato: string }) {
  const s = stato.toUpperCase();
  if (s === 'READ' || s === 'PLAYED' || s === '4' || s === '5') return <CheckCheck size={18} className="text-sky-400 shrink-0" aria-label="Letto" />;
  if (s === 'DELIVERY_ACK' || s === '3') return <CheckCheck size={18} className="text-gray-300 shrink-0" aria-label="Consegnato" />;
  if (s === 'SERVER_ACK' || s === '2') return <Check size={18} className="text-gray-300 shrink-0" aria-label="Inviato" />;
  return <Clock size={16} className="text-gray-300 shrink-0" aria-label="In invio" />;
}

export function RigaChat({ chat, attiva, onApri }: { chat: WaChat; attiva: boolean; onApri: () => void }) {
  const titolo = chatTitle(chat);
  const ultimo = chat.lastMessage;
  return (
    <button
      onClick={onApri}
      aria-current={attiva || undefined}
      className={`w-full min-h-[76px] px-4 py-3 flex items-center gap-3 text-left border-b border-surface-light transition-colors ${attiva ? 'bg-surface-light' : 'active:bg-surface'}`}
    >
      <Avatar nome={titolo} foto={chat.avatar} gruppo={chat.isGroup} />
      <span className="flex-1 min-w-0">
        <span className="flex items-baseline justify-between gap-2">
          <span className="text-[17px] font-semibold truncate">{titolo}</span>
          <span className={`shrink-0 text-[15px] ${chat.unread ? 'text-emerald-300 font-bold' : 'text-gray-400'}`}>{quando(chat.updatedAt)}</span>
        </span>
        <span className="mt-0.5 flex items-center gap-2">
          {ultimo?.fromMe && <Spunte stato={ultimo.status} />}
          <span className="flex-1 min-w-0 text-[15px] text-gray-300 truncate">{ultimo ? messagePreview(ultimo) : ''}</span>
          {chat.unread > 0 && <span className="min-w-6 h-6 px-1.5 shrink-0 rounded-full bg-emerald-400 text-black text-sm font-bold flex items-center justify-center">{chat.unread}</span>}
        </span>
      </span>
    </button>
  );
}

export function Messaggio({ messaggio: m, conNome, foto, onCaricaFoto }: {
  messaggio: WaMessage; conNome: boolean; foto: string | 'loading' | 'error' | undefined; onCaricaFoto: () => void;
}) {
  const conFoto = m.kind === 'image' || m.kind === 'sticker';
  return (
    <div className={`flex ${m.fromMe ? 'justify-end' : 'justify-start'}`}>
      <div className={`max-w-[85%] md:max-w-[70%] rounded-[20px] px-4 py-2.5 ${m.fromMe ? 'bg-[#123B2E] rounded-br-md' : 'bg-surface-light rounded-bl-md'}`}>
        {conNome && m.pushName && <p className="mb-0.5 text-[15px] font-bold text-gold">{m.pushName}</p>}
        {conFoto && (
          foto && foto !== 'loading' && foto !== 'error' ? (
            <img src={foto} alt={m.text || 'Foto'} className={`mb-1 rounded-2xl object-contain ${m.kind === 'sticker' ? 'w-32' : 'max-h-80'}`} />
          ) : (
            <button onClick={onCaricaFoto} disabled={foto === 'loading'} className="mb-1 min-h-12 px-4 rounded-2xl bg-black/25 text-base font-semibold flex items-center gap-2.5 active:scale-[0.97] transition">
              {foto === 'loading' ? <Loader2 size={20} className="animate-spin" /> : <ImageIcon size={20} />}
              {foto === 'error' ? 'Non si apre, riprova' : `Mostra ${m.kind === 'sticker' ? 'lo sticker' : 'la foto'}`}
            </button>
          )
        )}
        {!conFoto && m.kind !== 'text' && <p className="text-base text-gray-300">{kindLabel(m.kind)}{m.kind === 'reaction' ? ` ${m.text}` : ''}</p>}
        {m.text && m.kind !== 'reaction' && <p className="text-base whitespace-pre-wrap break-words">{m.text}</p>}
        <p className="mt-0.5 flex items-center justify-end gap-1.5 text-sm text-gray-300">
          {oraMessaggio(m.timestamp)}
          {m.fromMe && <Spunte stato={m.status} />}
        </p>
      </div>
    </div>
  );
}
