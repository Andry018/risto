/**
 * I fogli che escono dalla stampante: ogni funzione riceve il lavoro di stampa e restituisce le righe,
 * già spezzate alla larghezza giusta. Nessun accesso a rete o stampante: `scriviFoglio` le traduce in comandi.
 *
 * La cucina lavora solo su questi fogli, quindi nulla viene mai tagliato: quello che non ci sta va a capo.
 */

/** Caratteri per riga: la carta ne tiene 48, la metà quando il testo è largo il doppio. */
const LARGHEZZA = 48;
/** g = grandezza: 'n' normale · 'l' largo · 'q' largo e alto */
const larghezza = (g) => (g === 'n' ? LARGHEZZA : LARGHEZZA / 2);

const CATEGORIES_NO_KITCHEN = ['Bevande', 'Caffè e Liquori', 'Servizio', 'Dolce', 'Dolci'];
/** Etichette tecniche che non dicono nulla a chi legge il foglio */
const VARIANT_NOISE = ['Pizze', 'Impasto'];
const PRIORITY_MODS = ['Senza Glutine', 'Senza Lattosio'];
/** Nomi interi delle varianti pizza: "Cipolla rossa" o "Rosmarino" non sono varianti. */
const VARIANTI = {
  bianca: 'BIANCA', bianche: 'BIANCA', 'pizze bianca': 'BIANCA', 'pizze bianche': 'BIANCA',
  rossa: 'ROSSA', rosse: 'ROSSA', 'pizze rossa': 'ROSSA', 'pizze rosse': 'ROSSA',
  rosè: 'ROSÈ', rosé: 'ROSÈ', rose: 'ROSÈ',
};

// ---------------------------------------------------------------------------------------------- testo

/** Caratteri accentati e simboli della tabella PC858 usata dalla stampante (oltre a quelli semplici). */
const PC858 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×áíóúñÑªº¿®½¼¡«»ÁÂÀ©¢¥ãÃðÐÊËÈ€ÍÎÏÌÓßÔÒõÕµþÞÚÛÙýÝ±¾§÷°·¹³²';
const SOSTITUTI = { '…': '...', '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-', '•': '-', 'œ': 'oe' };

/** Una riga di solo testo stampabile: senza doppi spazi e senza caratteri che la stampante non ha (emoji). */
function pulito(testo) {
  let out = '';
  for (const c of String(testo ?? '').normalize('NFC').replace(/\s+/g, ' ').trim()) {
    if ((c >= ' ' && c <= '~') || PC858.includes(c)) out += c;
    else out += SOSTITUTI[c] ?? c.normalize('NFD').replace(/[^ -~]/g, '');
  }
  return out.replace(/ +/g, ' ').trim();
}

/** Manda a capo sugli spazi; una parola più lunga della riga viene spezzata, mai persa. */
function aCapo(testo, max) {
  const righe = [];
  let riga = '';
  for (let parola of pulito(testo).split(' ')) {
    if (riga && riga.length + 1 + parola.length <= max) { riga += ` ${parola}`; continue; }
    if (riga) righe.push(riga);
    while (parola.length > max) { righe.push(parola.slice(0, max)); parola = parola.slice(max); }
    riga = parola;
  }
  if (riga) righe.push(riga);
  return righe;
}

const euro = (n) => `€${Number(n || 0).toFixed(2)}`;

function dataOra(d) {
  return {
    data: d.toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric' }),
    ora: d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }),
  };
}

// ---------------------------------------------------------------------------------------------- righe

const LINEA = { linea: true };
const VUOTA = { t: '', g: 'n', a: 's' };

/** Testo su quante righe servono. `segno` sta davanti alla prima ("2x ", "+ "), le altre rientrano sotto il testo. */
function testo(t, { g = 'n', b = false, a = 's', segno = '' } = {}) {
  return aCapo(t, larghezza(g) - segno.length)
    .map((r, i) => ({ t: (i === 0 ? segno : ' '.repeat(segno.length)) + r, g, b, a }));
}

/** Testo a sinistra e valore a destra (prezzo, ora): se il testo è lungo continua sotto, il valore resta sulla prima riga. */
function coppia(sx, dx, { g = 'n', b = false, segno = '' } = {}) {
  const max = larghezza(g);
  const righe = aCapo(sx, max - segno.length - dx.length - 1);
  return (righe.length ? righe : ['']).map((r, i) => (i === 0
    ? { t: (segno + r).padEnd(max - dx.length) + dx, g, b, a: 's' }
    : { t: ' '.repeat(segno.length) + r, g, b, a: 's' }));
}

/** Etichetta in grassetto seguita dal testo sulla stessa riga. */
function campo(nome, valore) {
  return aCapo(`${nome}: ${pulito(valore)}`, LARGHEZZA)
    .map((r, i) => (i === 0 ? { t: r, g: 'n', a: 's', grassettoFino: nome.length + 1 } : { t: r, g: 'n', a: 's' }));
}

// ---------------------------------------------------------------------------------------------- piatti

const variante = (nome) => VARIANTI[pulito(nome).toLowerCase()] ?? null;
const nomePiatto = (item) => pulito(item.nome || item.name || item.title || item.display_name) || 'Articolo';

/**
 * Le modifiche di un piatto. Variante pizza e aggiunte possono comparire anche nelle note ("Bianca, Patatine"):
 * si tolgono da lì solo se sono già scritte altrove sul foglio, il resto della nota resta com'è.
 */
function modifiche(item) {
  const aggiunte = item.addedIngredients || [];
  const pezziNota = pulito(item.notes).split(',').map(p => p.trim()).filter(Boolean);
  const varianti = [...new Set([...aggiunte.map(a => a.nome), ...pezziNota].map(variante).filter(Boolean))];
  const nomi = new Set(aggiunte.map(a => pulito(a.nome).toLowerCase()));
  const doppi = pezziNota.some(p => variante(p) || nomi.has(p.toLowerCase()));
  const extra = aggiunte.filter(a => !variante(a.nome) && !VARIANT_NOISE.includes(a.nome));
  return {
    varianti,
    importanti: extra.filter(a => PRIORITY_MODS.includes(a.nome)),
    extra: extra.filter(a => !PRIORITY_MODS.includes(a.nome)),
    tolti: item.removedIngredients || [],
    nota: doppi ? pezziNota.filter(p => !variante(p) && !nomi.has(p.toLowerCase())).join(', ') : pulito(item.notes),
  };
}

function piattoComanda(item) {
  const m = modifiche(item);
  return [
    ...testo([nomePiatto(item), ...m.varianti].join(' '), { g: 'q', segno: `${item.quantity}x ` }),
    ...(m.importanti.length ? testo(`${m.importanti.map(a => a.nome).join(' / ')} !!`, { g: 'l', b: true, segno: '!! ' }) : []),
    ...testo(m.extra.map(a => a.nome).join(', '), { g: 'l', segno: '+ ' }),
    ...testo(m.tolti.join(', '), { g: 'l', segno: '- ' }),
    ...testo(m.nota, { g: 'l', segno: 'NOTE: ' }),
  ];
}

function perUscita(items) {
  const uscite = new Map();
  for (const item of items) {
    const n = String(item.portata || '1');
    if (!uscite.has(n)) uscite.set(n, []);
    uscite.get(n).push(item);
  }
  return [...uscite].sort(([a], [b]) => parseInt(a, 10) - parseInt(b, 10));
}

// ---------------------------------------------------------------------------------------------- comande

/** "Tavolo 8 (AGGIUNTA)" → tavolo e avviso separati, così l'avviso ha la sua riga. */
function separaAggiunta(nome) {
  const m = /^(.*?)\s*\((AGGIUNTA)\)\s*$/i.exec(nome || '');
  return m ? { tavolo: pulito(m[1]) || 'TAVOLO', avviso: m[2].toUpperCase() } : { tavolo: pulito(nome) || 'TAVOLO', avviso: '' };
}

function comanda(job, items, adesso) {
  const { tavolo, avviso } = separaAggiunta(job.tableName);
  // L'app manda "27/12/2026, 20:45" oppure "RITIRO 20:30": in grande va solo l'ora
  const orario = pulito(job.orderTime);
  const m = /^(\d{1,2}\/\d{1,2}\/\d{4}),? (\d{1,2}[:.]\d{2})$/.exec(orario);
  const { data, ora } = m ? { data: m[1], ora: m[2] } : orario ? { data: '', ora: orario } : dataOra(adesso);
  const allergie = pulito(job.allergieNote);
  const grande = { g: 'q', b: true };

  return [
    VUOTA, VUOTA,
    ...(tavolo.length + 1 + ora.length <= larghezza('q')
      ? coppia(tavolo, ora, grande)
      : [...testo(tavolo, grande), ...testo(ora, grande)]),
    ...(avviso ? testo(avviso, grande) : []),
    ...testo(data, { a: 'd' }),
    LINEA,
    ...(allergie ? [...testo('!!! ALLERGIE !!!', { ...grande, a: 'c' }), ...testo(allergie, grande), LINEA] : []),
    ...perUscita(items).flatMap(([n, piatti]) => [
      ...testo(`[${/^\d+$/.test(n) ? `${n}ª USCITA` : n.toUpperCase()}]`, grande),
      ...piatti.flatMap(piattoComanda),
      LINEA,
    ]),
    ...testo([tavolo, avviso].filter(Boolean).join(' - '), { g: 'l', b: true, a: 'c' }),
  ];
}

function foglioCucina(job, adesso = new Date()) {
  // allItems (asporto): tutto su un foglio, bevande e dolci compresi; resta fuori solo il coperto.
  const items = (job.items || []).filter(i => (job.allItems ? i.categoria !== 'Servizio' : !CATEGORIES_NO_KITCHEN.includes(i.categoria)));
  if (items.length === 0) throw new Error('Nessun piatto da stampare su questa comanda.');
  return comanda(job, items, adesso);
}

function foglioSala(job, adesso = new Date()) {
  return comanda(job, (job.items || []).filter(i => CATEGORIES_NO_KITCHEN.includes(i.categoria)), adesso);
}

// ---------------------------------------------------------------------------------------------- conti

function testataConto(job, adesso) {
  const { data, ora } = dataOra(adesso);
  return [
    VUOTA, VUOTA,
    ...testo(pulito(job.tableName) || 'TAVOLO', { g: 'l', b: true, a: 'c' }),
    ...testo(`${data} ${ora}`, { a: 'c' }),
  ];
}

const conVarianti = (item, m) => nomePiatto(item) + m.varianti.map(v => ` [${v}]`).join('');

function foglioRicevuta(job, adesso = new Date()) {
  const righe = [...testataConto(job, adesso), ...testo('CONTO', { a: 'c' }), LINEA];
  for (const item of job.items || []) {
    const m = modifiche(item);
    const extra = (item.addedIngredients || []).reduce((s, a) => s + Number(a.prezzo || 0), 0);
    const calcolato = ((Number(item.prezzo) || 0) + extra) * (Number(item.quantity) || 1);
    righe.push(
      ...coppia(conVarianti(item, m), euro(Number.isFinite(item.lineTotal) ? item.lineTotal : calcolato), { segno: `${item.quantity}x ` }),
      ...testo([...m.importanti, ...m.extra].map(a => a.nome).join(', '), { segno: '   + ' }),
      ...testo(m.tolti.join(', '), { segno: '   - ' }),
      ...testo(m.nota, { segno: '   ' }),
    );
  }
  righe.push(LINEA);
  const sconto = Number(job.discount || 0);
  if (sconto > 0) {
    righe.push(
      ...coppia('Subtotale', euro(Number.isFinite(job.subtotal) ? job.subtotal : Number(job.total || 0) + sconto)),
      ...coppia(`Sconto${job.discountLabel ? ` (${job.discountLabel})` : ''}`, `-${euro(sconto)}`),
    );
  }
  righe.push(...coppia('TOTALE', euro(job.total), { g: 'l', b: true }));
  return righe;
}

function foglioPreConto(job, adesso = new Date()) {
  const righe = [
    ...testataConto(job, adesso), VUOTA,
    ...testo('IL CONTO', { g: 'l', b: true, a: 'c' }),
    ...testo('- NON FISCALE -', { a: 'c' }),
    LINEA,
  ];
  for (const item of job.items || []) {
    const m = modifiche(item);
    const q = Number(item.quantity) || 1;
    righe.push(...coppia(conVarianti(item, m), euro(Number(item.prezzo || 0) * q), { segno: `${item.quantity}x ` }));
    for (const a of [...m.importanti, ...m.extra]) {
      const prezzo = Number(a.prezzo || 0);
      righe.push(...(prezzo > 0 ? coppia(a.nome, euro(prezzo * q), { segno: '   + ' }) : testo(a.nome, { segno: '   + ' })));
    }
    righe.push(...testo(m.tolti.join(', '), { segno: '   - ' }));
    const tolto = Number(item.removalDiscount || 0);
    if (tolto > 0) righe.push(...coppia('Sconto rimozioni', `-${euro(tolto * q)}`, { segno: '   ' }));
    righe.push(...testo(m.nota, { segno: '   ' }));
  }
  righe.push(LINEA);

  const totale = Number(job.total || 0);
  const sconto = Number(job.discount || 0);
  const pagato = Number(job.paid || 0);
  if (sconto > 0) {
    righe.push(
      ...coppia('Subtotale', euro(totale + sconto)),
      ...coppia(`Sconto${job.discountLabel ? ` (${job.discountLabel})` : ''}`, `-${euro(sconto)}`),
    );
  }
  righe.push(...coppia('TOTALE', euro(totale), { g: 'l', b: true }));
  if (pagato > 0) {
    righe.push(...coppia('Già pagato', `-${euro(pagato)}`), ...coppia('DA PAGARE', euro(Math.max(0, totale - pagato)), { g: 'l', b: true }));
  }
  righe.push(VUOTA);
  if (job.covers > 0) righe.push(...testo(`${job.covers} coperti`, { a: 'c' }));
  righe.push(...testo('Grazie per la visita!', { a: 'c' }), VUOTA);
  return righe;
}

// ---------------------------------------------------------------------------------------------- etichette

function etichettaRapida(job, adesso = new Date()) {
  const { data, ora } = dataOra(adesso);
  return [
    VUOTA, VUOTA,
    ...testo((job.nome || 'PRODOTTO').toUpperCase(), { g: 'q', b: true, a: 'c' }),
    LINEA,
    ...testo(`${data} ${ora}`, { g: 'l', a: 'c' }),
    VUOTA,
  ];
}

function etichettaHaccp(dati) {
  const prodotto = dati.data_preparazione ? `Preparato il ${dati.data_preparazione}` : '';
  const lotto = dati.lotto ? `Lotto: ${pulito(dati.lotto)}` : '';
  return [
    VUOTA, VUOTA,
    ...(dati.lotto ? [{ qr: `https://gestionale.90-minuti.it/etichetta/${dati.lotto}` }] : []),
    ...testo((dati.nome_prodotto || '').toUpperCase(), { g: 'l', b: true }),
    VUOTA,
    ...(dati.allergeni ? campo('Allergeni', dati.allergeni) : []),
    ...(dati.ingredienti ? campo('INGREDIENTI', dati.ingredienti) : []),
    ...(dati.conservazione ? campo('Conservazione', dati.conservazione) : []),
    VUOTA, LINEA,
    ...(prodotto.length + lotto.length < LARGHEZZA ? coppia(prodotto, lotto) : [...testo(prodotto), ...testo(lotto)]),
    ...(dati.data_scadenza ? testo(`Scadenza ${dati.data_scadenza}`, { b: true }) : []),
    VUOTA,
  ];
}

const FOGLI = {
  kitchen: { righe: foglioCucina, nome: j => `Comanda cucina ${j.tableName}` },
  sala: { righe: foglioSala, nome: j => `Comanda sala ${j.tableName}` },
  pre_conto: { righe: foglioPreConto, nome: j => `Pre-conto ${j.tableName}` },
  receipt: { righe: foglioRicevuta, nome: j => `Ricevuta ${j.tableName}` },
  haccp_label: { righe: etichettaHaccp, nome: j => `Etichetta HACCP ${j.nome_prodotto}` },
  quick_label: { righe: etichettaRapida, nome: j => `Etichetta rapida ${j.nome}` },
};

/** Le righe del foglio richiesto e il nome da scrivere nel registro. */
function preparaFoglio(job, adesso) {
  const foglio = FOGLI[job.kind];
  if (!foglio) throw new Error('Unknown print job');
  return { righe: foglio.righe(job, adesso), nome: foglio.nome(job) };
}

/** Traduce le righe in comandi per `printer` (node-thermal-printer) e taglia la carta. */
function scriviFoglio(printer, righe) {
  // ESC/POS GS ( E: imposta densità stampa al massimo (8/8)
  printer.append(Buffer.from([0x1D, 0x28, 0x45, 0x02, 0x00, 0x02, 0x08]));
  const allinea = { s: () => printer.alignLeft(), c: () => printer.alignCenter(), d: () => printer.alignRight() };
  for (const r of righe) {
    if (r.qr) {
      printer.alignRight();
      printer.printQR(r.qr, { cellSize: 3, correction: 'M', model: 2 });
      printer.alignLeft();
      continue;
    }
    if (r.linea) { printer.setTextNormal(); printer.drawLine(); continue; }
    allinea[r.a]();
    // Il grassetto va dopo la grandezza: il comando della grandezza lo spegne
    if (r.g === 'q') printer.setTextQuadArea();
    else if (r.g === 'l') printer.setTextDoubleWidth();
    else printer.setTextNormal();
    if (r.grassettoFino) {
      printer.bold(true);
      printer.print(r.t.slice(0, r.grassettoFino));
      printer.bold(false);
      printer.println(r.t.slice(r.grassettoFino));
      continue;
    }
    printer.bold(!!r.b);
    printer.println(r.t);
  }
  printer.setTextNormal();
  printer.bold(false);
  printer.alignLeft();
  printer.cut();
}

module.exports = { preparaFoglio, scriviFoglio, aCapo, pulito, LARGHEZZA };
