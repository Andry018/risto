import { staffAuthHeaders } from './supabase';

/** Rimpicciolisce la foto quanto serve: il server accetta fino a 1 MB, e un menu stampato fitto vuole più dettaglio possibile. Restituisce il JPEG in base64. */
export async function preparaFoto(file: File): Promise<string> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const tela = document.createElement('canvas');
  for (const [lato, qualita] of [[2400, 0.8], [2000, 0.75], [1600, 0.7], [1200, 0.6]]) {
    const scala = Math.min(1, lato / Math.max(img.width, img.height));
    tela.width = Math.round(img.width * scala);
    tela.height = Math.round(img.height * scala);
    tela.getContext('2d')!.drawImage(img, 0, 0, tela.width, tela.height);
    const dati = tela.toDataURL('image/jpeg', qualita).split(',')[1];
    if (dati.length < 800_000) return dati;
  }
  throw new Error('La foto è troppo grande. Fanne un\'altra.');
}

/** Chiede al server (admin-server) di leggere una foto. L'errore ha già un testo da mostrare. */
export async function chiediLettura<T>(rotta: 'lavagnetta' | 'biglietti', corpo: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/admin/api/${rotta}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...staffAuthHeaders() }, body: JSON.stringify(corpo) });
  } catch { throw new Error('Non c\'è rete. Riprova.'); }
  if (res.status === 401) throw new Error(rotta === 'lavagnetta' ? 'Serve il PIN di un responsabile: esci e rientra.' : 'Accesso scaduto: esci e rientra con il PIN.');
  const dati = await res.json().catch(() => null) as (T & { ok?: boolean; error?: string }) | null;
  if (!res.ok || !dati?.ok) throw new Error(dati?.error || 'Il server non risponde. Riprova tra poco.');
  return dati;
}
