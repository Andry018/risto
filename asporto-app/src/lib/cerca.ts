/** Ricerca per nome che perdona accenti, maiuscole ed errori di battitura: "mozarella", "parmigano", "cocacola". */

const pulisci = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** Errori perdonati: nessuno nelle parole corte, dove cambiare una lettera è già un'altra parola. */
const tolleranza = (parola: string) => (parola.length < 4 || /\d/.test(parola) ? 0 : parola.length < 7 ? 1 : 2);

/** Lettere sbagliate, mancanti, in più o scambiate tra `scritto` e l'inizio di `parola` (così funziona mentre si scrive). */
function errori(scritto: string, parola: string): number {
  let prima: number[] = [], sopra = Array.from({ length: parola.length + 1 }, (_, j) => j);
  for (let i = 1; i <= scritto.length; i++) {
    const riga = [i];
    for (let j = 1; j <= parola.length; j++) {
      const uguale = scritto[i - 1] === parola[j - 1];
      riga[j] = Math.min(sopra[j] + 1, riga[j - 1] + 1, sopra[j - 1] + (uguale ? 0 : 1));
      if (i > 1 && j > 1 && scritto[i - 1] === parola[j - 2] && scritto[i - 2] === parola[j - 1]) riga[j] = Math.min(riga[j], prima[j - 2] + 1);
    }
    prima = sopra;
    sopra = riga;
  }
  return Math.min(...sopra);
}

/** Le voci somiglianti, dalla più vicina; quelle molto più lontane della prima si lasciano fuori. */
function somiglianti<T>(voci: { voce: T; nome: string }[], parole: string[], massimo = Infinity): T[] {
  const conPunti = voci.flatMap(({ voce, nome }) => {
    const delNome = nome.split(' ');
    // Anche le coppie attaccate: "cocacolla" è "coca cola"
    const pezzi = [...delNome, ...delNome.slice(1).map((p, k) => delNome[k] + p)];
    let punti = 0;
    for (const p of parole) {
      const limite = Math.min(tolleranza(p), massimo);
      // Nelle parole corte l'iniziale deve essere giusta: "aqua" è acqua, non "quattro"
      const candidati = limite > 1 || p.length > 6 ? pezzi : pezzi.filter(n => n[0] === p[0]);
      const e = nome.includes(p) ? 0 : Math.min(...candidati.map(n => errori(p, n)));
      if (e > limite) return [];
      punti += e;
    }
    return [{ voce, punti }];
  }).sort((x, y) => x.punti - y.punti);
  return conPunti.filter(c => c.punti <= conPunti[0].punti + 1).map(c => c.voce);
}

/**
 * Le voci che corrispondono a `testo`. Prima quelle dove il testo c'è davvero, nell'ordine di partenza; se non è una parola intera
 * si aggiungono in fondo quelle a una lettera di distanza ("parmigiano": Parmigianosa, poi Parmigiana).
 * Se non c'è in nessun nome, le più somiglianti, con `simili` a true.
 */
export function cercaPerNome<T extends { nome: string }>(voci: T[], testo: string): { trovate: T[]; simili: boolean } {
  const cercato = pulisci(testo);
  if (!cercato) return { trovate: voci, simili: false };
  const parole = cercato.split(' '), unito = parole.join('');
  const conNome = voci.map(voce => ({ voce, nome: pulisci(voce.nome) }));

  const esatta = ({ nome }: { nome: string }) => parole.every(p => nome.includes(p)) || (unito.length >= 5 && nome.replace(/ /g, '').includes(unito));
  const esatte = conNome.filter(esatta);
  if (esatte.length === 0) return { trovate: somiglianti(conNome, parole), simili: true };
  const intera = esatte.some(({ nome }) => parole.every(p => nome.split(' ').includes(p)));
  const vicine = intera || unito.length < 7 ? [] : somiglianti(conNome.filter(v => !esatta(v)), parole, 1);
  return { trovate: [...esatte.map(v => v.voce), ...vicine], simili: false };
}
