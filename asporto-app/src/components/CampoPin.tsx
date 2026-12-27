/** Dove si scrive il PIN: tastiera con i soli numeri, uguale all'accesso e nelle richieste. */
export default function CampoPin({ valore, errore, onCambia, onInvio }: {
  valore: string; errore: string | null; onCambia: (pin: string) => void; onInvio: () => void;
}) {
  return (
    <>
      <input
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        aria-label="PIN"
        value={valore}
        onChange={e => onCambia(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') onInvio(); }}
        className={`w-full h-16 bg-charcoal border rounded-2xl px-4 text-center text-3xl font-bold text-white outline-none ${errore ? 'border-red-500' : 'border-surface-light focus:border-gold'}`}
        autoFocus
      />
      {errore && <span role="alert" className="block mt-2 text-base font-semibold text-center text-[#FCA5A5]">{errore}</span>}
    </>
  );
}
