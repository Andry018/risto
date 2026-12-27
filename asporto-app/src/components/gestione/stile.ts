/** Stile comune delle schermate di gestione: magazzino, HACCP, impostazioni. */
export const campo = 'w-full min-h-[52px] bg-charcoal border border-surface-light rounded-2xl px-4 py-3 text-base text-white font-medium placeholder:text-gray-500 outline-none focus:border-gold transition-colors';
export const riquadro = 'rounded-[20px] border border-surface-light bg-surface';
const quadrato = 'w-12 h-12 shrink-0 rounded-2xl flex items-center justify-center active:scale-90 transition disabled:opacity-40';
export const btnTesta = `${quadrato} bg-surface-light border border-white/10 text-white`;
export const btnElimina = `${quadrato} bg-[#4A1717] text-[#FCA5A5]`;
/** Pulsante di scelta: bianco quando è attivo. */
export const scelta = (attiva: boolean) =>
  `shrink-0 min-h-[44px] px-4 rounded-2xl border text-[15px] font-semibold whitespace-nowrap active:scale-[0.97] transition ${attiva ? 'bg-white border-white text-black' : 'bg-surface-light/60 border-surface-light text-gray-200'}`;
