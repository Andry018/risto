/** Condivide un link col menu del telefono; se il browser non ce l'ha, lo copia negli appunti. */
export async function condividiLink(titolo: string, url: string): Promise<'condiviso' | 'copiato' | 'errore'> {
  if (typeof navigator.share === 'function') {
    try { await navigator.share({ title: titolo, text: titolo, url }); } catch { /* annullato da chi condivide */ }
    return 'condiviso';
  }
  try { await navigator.clipboard.writeText(url); return 'copiato'; } catch { return 'errore'; }
}
