import type { Product } from '../types/entities';
import { staffAuthHeaders } from './supabase';
import { newUniqueId } from './id';
import { CUCINA_DEL_GIORNO, GRUPPI } from './categorieMenu';

/** Un piatto letto dalla foto, come lo manda il server (admin-server/lavagnetta.js). */
export interface PiattoLetto { nome: string; prezzo: number | null; nomeMenu: string; categoria: string; gruppo?: string; sicuro: boolean }

/** Una riga da controllare prima di salvare. */
export interface RigaLavagnetta {
  /** id del piatto nuovo, se lo diventa: generato qui, così un secondo tentativo non lo raddoppia */
  id: string;
  letto: string;
  nome: string;
  prezzo: string;
  categoria: string;
  /** solo per bevande e liquori: Acqua, Bibite… */
  gruppo: string;
  /** piatto del menu a cui corrisponde; '' = piatto nuovo */
  prodottoId: string;
  sicuro: boolean;
  accettata: boolean;
}

const NON_PIATTI = ['Servizio', 'EXTRA'];
export const piattiDelMenu = (prodotti: Product[]) => prodotti.filter(p => !NON_PIATTI.includes(p.categoria));
export const categorieDeiPiatti = (categorie: string[]) => categorie.filter(c => !NON_PIATTI.includes(c));

const chiave = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const scritto = (n: number) => n.toFixed(2).replace('.', ',');
export const prezzoRiga = (r: Pick<RigaLavagnetta, 'prezzo'>) => (/^\d+([.,]\d{1,2})?$/.test(r.prezzo.trim()) ? parseFloat(r.prezzo.replace(',', '.')) : NaN);
export const rigaValida = (r: RigaLavagnetta) => prezzoRiga(r) > 0 && (!!r.prodottoId || (!!r.nome.trim() && !!r.categoria));

/** Abbina i piatti letti a quelli del menu. Parte già accettato solo quello che si è letto bene. */
export function righeDaFoto(letti: PiattoLetto[], prodotti: Product[], categorie: string[]): RigaLavagnetta[] {
  const menu = piattiDelMenu(prodotti);
  const usati = new Set<string>();
  return letti.map(l => {
    const trova = (nome: string) => (nome ? menu.find(p => chiave(p.nome) === chiave(nome)) : undefined);
    const piatto = trova(l.nome) ?? trova(l.nomeMenu);
    const doppio = !!piatto && usati.has(piatto.id);
    if (piatto) usati.add(piatto.id);
    const riga: RigaLavagnetta = {
      id: newUniqueId(),
      letto: l.nome,
      nome: l.nome,
      prezzo: l.prezzo !== null ? scritto(l.prezzo) : piatto && piatto.prezzo > 0 ? scritto(piatto.prezzo) : '',
      categoria: categorie.includes(l.categoria) ? l.categoria : '',
      gruppo: GRUPPI[l.categoria]?.includes(l.gruppo ?? '') ? l.gruppo! : '',
      prodottoId: piatto?.id ?? '',
      sicuro: l.sicuro && !doppio,
      accettata: false,
    };
    return { ...riga, accettata: riga.sicuro && rigaValida(riga) };
  });
}

/** I piatti di cucina disponibili che non sono tra quelli da tenere: con la foto di oggi si segnano esauriti. */
export const nonScritti = (prodotti: Product[], tenuti: Set<string>) =>
  prodotti.filter(p => CUCINA_DEL_GIORNO.includes(p.categoria) && p.disponibile && !tenuti.has(p.id));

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

export async function leggiFoto(foto: string, prodotti: Product[], categorie: string[]): Promise<PiattoLetto[]> {
  let res: Response;
  try {
    res = await fetch('/admin/api/lavagnetta', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...staffAuthHeaders() },
      body: JSON.stringify({ foto, menu: piattiDelMenu(prodotti).map(p => p.nome.trim()), categorie, gruppi: GRUPPI }),
    });
  } catch { throw new Error('Non c\'è rete. Riprova.'); }
  if (res.status === 401) throw new Error('Serve il PIN di un responsabile: esci e rientra.');
  const dati = await res.json().catch(() => null) as { ok?: boolean; error?: string; piatti?: PiattoLetto[] } | null;
  if (!res.ok || !dati?.ok) throw new Error(dati?.error || 'Il server non risponde. Riprova tra poco.');
  return dati.piatti ?? [];
}
