import type { ReactNode } from 'react';

/** Pulsante che apre la fotocamera (`scatta`) o la galleria. */
export default function SceltaFoto({ nome, icona, scatta, className, onFoto }: { nome: string; icona: ReactNode; scatta?: boolean; className: string; onFoto: (f: File) => void }) {
  return (
    <label className={`${className} h-14 px-5 flex-1 flex items-center justify-center gap-2 cursor-pointer text-base`}>
      {icona} {nome}
      <input
        type="file" accept="image/*" capture={scatta ? 'environment' : undefined} className="hidden"
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFoto(f); }}
      />
    </label>
  );
}
