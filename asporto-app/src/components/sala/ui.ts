/** Importi all'italiana: "€73,50" */
export const euro = (n: number) => `€${n.toFixed(2).replace('.', ',')}`;

export const btn = 'rounded-2xl border border-surface-light bg-surface-light/60 text-white font-semibold active:scale-[0.97] transition disabled:opacity-40 disabled:pointer-events-none';
export const btnOro = 'rounded-2xl bg-gold text-black font-bold active:scale-[0.97] transition disabled:opacity-40 disabled:pointer-events-none';
