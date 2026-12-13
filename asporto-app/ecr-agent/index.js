/**
 * ECR Agent — Nexi PAX A35 (ECR17) + Custom Big Plus RT (scontrino fiscale)
 *
 * Espone un'API HTTP locale per:
 *   POST /pay          — avvia pagamento carta sul terminale PAX A35
 *   POST /cancel       — storna una transazione PAX (richiede STAN)
 *   POST /print-receipt — stampa scontrino fiscale su cassa Custom Big Plus RT
 *   GET  /status       — verifica connettività terminale PAX
 *   GET  /health       — health check agente
 */

'use strict';

require('dotenv').config();
const net  = require('node:net');
const http = require('node:http');
const fs   = require('node:fs');
const path = require('node:path');
const { URL } = require('node:url');

// ---------------------------------------------------------------------------
// Configurazione
// ---------------------------------------------------------------------------

const PAX_HOST         = process.env.PAX_HOST         || '192.168.1.50';
const PAX_PORT         = Number(process.env.PAX_PORT   || 10009);
const SERVER_PORT      = Number(process.env.ECR_PORT   || 8788);
const CONNECT_TIMEOUT  = Number(process.env.PAX_CONNECT_TIMEOUT  || 5000);   // ms
const RESPONSE_TIMEOUT = Number(process.env.PAX_RESPONSE_TIMEOUT || 90000);  // ms (90 s — tempo per inserire carta)

// IDs — 8 cifre numeriche, '00000000' = accettato da qualsiasi terminale
const TERMINAL_ID = (process.env.PAX_TERMINAL_ID || '00000000').padStart(8, '0');
const CASH_REG_ID = (process.env.ECR_CASH_REG_ID || '00000001').padStart(8, '0');

// Cassa fiscale Custom Big Plus RT
const CUSTOM_HOST      = process.env.CUSTOM_HOST      || '192.168.1.51';
const CUSTOM_PORT      = Number(process.env.CUSTOM_PORT || 9100);
const CUSTOM_TIMEOUT   = Number(process.env.CUSTOM_TIMEOUT || 10000);        // ms

// Accesso: token dello staff (PIN nel gestionale), verificato col JWT secret di Supabase.
// Pagamenti/stato: qualsiasi operatore. Storno e diagnosi: solo amministratore.
const { staffFromRequest, isConfigured: staffAuthConfigured } = require(path.join(__dirname, '..', '..', 'shared', 'staff-token.js'));

// ---------------------------------------------------------------------------
// Costanti protocollo ECR17 (Nexi LAN Integration)
// ---------------------------------------------------------------------------

const STX = 0x02; // Start of Text
const ETX = 0x03; // End of Text
const ACK = 0x06; // Acknowledgement
const NAK = 0x15; // Negative Acknowledgement
const SOH = 0x01; // Start of Heading (progress update packets)
const EOT = 0x04; // End of Transmission (fine progress update)
const MAX_RETRIES = 3;
// 'X' = pagamento con esito esteso (importo host, action code); 'P' = pagamento base
const PAY_CODE = process.env.PAX_PAY_CODE === 'P' ? 'P' : 'X';

// LRC = XOR dei byte con valore base 0x7F. La doc Nexi ("any message byte") non chiarisce
// se STX/ETX sono inclusi: variante configurabile, verificabile con GET /diag (solo stato, niente soldi).
//   etx   → messaggio + ETX           (default)
//   noetx → solo messaggio
//   stx   → STX + messaggio + ETX
const LRC_MODES = ['etx', 'noetx', 'stx'];
const LRC_MODE  = LRC_MODES.includes(process.env.PAX_LRC_MODE) ? process.env.PAX_LRC_MODE : 'etx';

function calcLRC(bytes) {
  return bytes.reduce((acc, b) => acc ^ b, 0x7F);
}

function frameLRC(body, mode = LRC_MODE) {
  if (mode === 'noetx') return calcLRC([...body]);
  if (mode === 'stx')   return calcLRC([STX, ...body, ETX]);
  return calcLRC([...body, ETX]);
}

// Frame applicativo: [STX][payload][ETX][LRC]
function buildFrame(payload, mode = LRC_MODE) {
  const payloadBuf = Buffer.from(payload, 'latin1');
  const frame = Buffer.alloc(payloadBuf.length + 3);
  frame[0] = STX;
  payloadBuf.copy(frame, 1);
  frame[payloadBuf.length + 1] = ETX;
  frame[payloadBuf.length + 2] = frameLRC(payloadBuf, mode);
  return frame;
}

// ACK/NAK: [ACK|NAK][ETX][LRC] (niente STX, quindi 'stx' equivale a 'etx')
function buildControl(code, mode = LRC_MODE) {
  return Buffer.from([code, ETX, mode === 'noetx' ? calcLRC([code]) : calcLRC([code, ETX])]);
}
const buildAck = () => buildControl(ACK);
const buildNak = () => buildControl(NAK);

// ---------------------------------------------------------------------------
// Costruzione messaggi ECR → Terminale
// ---------------------------------------------------------------------------

/**
 * Terminal Status Request
 * Pos 1-8:  Terminal ID (8 cifre)
 * Pos 9:    Reserved '0'
 * Pos 10:   Message code 's' (0x73)
 */
function buildStatusRequest() {
  return buildFrame(TERMINAL_ID + '0s');
}

/**
 * Payment Request
 * Pos 1-8:   Terminal ID
 * Pos 9:     Reserved '0'
 * Pos 10:    Message code 'P' (0x50)
 * Pos 11-18: Cash register ID (8 cifre)
 * Pos 19:    Additional data '0' (non presente)
 * Pos 20-21: Reserved '00'
 * Pos 22:    Card present flag '0' (carta non ancora inserita)
 * Pos 23:    Payment type '0' (riconoscimento automatico)
 * Pos 24-31: Amount in cents, 8 cifre, zero-padded a sinistra
 * Pos 32-159: Testo da stampare (128 char, space-padded a sinistra)
 * Pos 160-167: Reserved '00000000'
 */
function buildPurchaseRequest(amountCents) {
  const amount  = String(amountCents).padStart(8, '0');
  const textPad = ''.padStart(128, ' ');
  // Usa 'X' (Extended Payment) invece di 'P': stessa struttura request ma
  // la risposta include anche action code e importo confermato dall'host.
  const payload = TERMINAL_ID + '0' + PAY_CODE + CASH_REG_ID + '0' + '00' + '0' + '0' + amount + textPad + '00000000';
  return buildFrame(payload);
}

/**
 * Reversal (storno) — doc Nexi "Reversal", 26 caratteri
 * Pos 1-8:   Terminal ID
 * Pos 9:     Reserved '0'
 * Pos 10:    Message code 'S'
 * Pos 11-18: Cash register ID
 * Pos 19-24: STAN della transazione da stornare (6 cifre, restituito nella risposta 'E')
 * Pos 25:    Additional data '0'
 * Pos 26:    Reserved '0'
 */
function buildCancelRequest(stan) {
  if (!/^\d{1,6}$/.test(String(stan || ''))) throw new Error('STAN mancante o non valido (6 cifre)');
  const payload = TERMINAL_ID + '0S' + CASH_REG_ID + String(stan).padStart(6, '0') + '0' + '0';
  return buildFrame(payload);
}

/**
 * Send Last Result 'G' — doc Nexi "Send last result", 22 caratteri.
 * Il terminale rimanda ESATTAMENTE l'ultimo messaggio di esito salvato (stesso formato di 'E').
 * Serve quando la risposta a un pagamento si è persa.
 * Pos 1-8:   Terminal ID
 * Pos 9:     Reserved '0'
 * Pos 10:    Message code 'G'
 * Pos 11-18: Cash register ID
 * Pos 19:    Additional data '0'
 * Pos 20-22: Reserved '000'
 */
function buildLastResultRequest() {
  return buildFrame(TERMINAL_ID + '0G' + CASH_REG_ID + '0' + '000');
}

// ---------------------------------------------------------------------------
// Ultimo STAN visto (persistito): serve a capire se l'esito recuperato con 'G'
// riguarda il pagamento appena tentato o uno precedente
// ---------------------------------------------------------------------------
const STATE_FILE = path.join(__dirname, 'ecr-state.json');

function loadLastStan() {
  try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')).lastStan || null; } catch { return null; }
}

function saveLastStan(stan) {
  if (!stan) return;
  try { fs.writeFileSync(STATE_FILE, JSON.stringify({ lastStan: stan, at: new Date().toISOString() })); }
  catch (e) { console.warn('[ECR] Impossibile salvare ecr-state.json:', e.message); }
}

// ---------------------------------------------------------------------------
// Parser risposta Terminale → ECR
// ---------------------------------------------------------------------------

/**
 * Analizza il payload (stringa tra STX e ETX) in base al codice messaggio.
 *
 * Payment response ('E' o 'V'):
 *   Pos 1-8:   Terminal ID
 *   Pos 9:     Reserved
 *   Pos 10:    Message code ('E' normale, 'V' con currency exchange)
 *   Pos 11-12: Result code: "00" = OK, "01" = KO, "05" = carta assente, "09" = tag sconosciuto
 *   Se OK:
 *     Pos 13-31: PAN carta (19 char, zero-padded a sinistra)
 *     Pos 32-34: Tipo transazione (ICC/MAG/MAN/CLM/CLI)
 *     Pos 35-40: Codice autorizzazione (6 char)
 *     Pos 41-47: Data/ora host (DDDHHMM)
 *   Se KO:
 *     Pos 13-36: Descrizione errore (24 char)
 *   Comuni:
 *     Pos 48:    Tipo carta ('1'=Bancomat, '2'=Credito, '3'=Altro)
 *     Pos 49-59: Acquirer ID (11 char)
 *     Pos 60-65: STAN (6 cifre)
 *     Pos 66-71: ID online (6 cifre)
 *
 * Status response ('s'):
 *   Pos 1-8:   Terminal ID
 *   Pos 9:     Reserved
 *   Pos 10:    's'
 *   Pos 11-20: Reserved ('0' x10)
 *   Pos 21-30: Data/ora terminale (DDMMYYhhmm)
 *   Pos 31:    Status ('2' = operativo)
 *   Pos 32+:   SW release
 */
function parseResponse(payload) {
  if (payload.length < 10) {
    return { ok: false, error: 'Risposta troppo corta dal terminale' };
  }

  const msgCode = payload[9]; // posizione 10 (1-indexed)

  // Status response
  if (msgCode === 's') {
    const status    = payload[30] || '0'; // posizione 31
    const datetime  = payload.substring(20, 30); // posizione 21-30
    const swRelease = payload.substring(31).trim();
    const operative = status === '2';
    return {
      ok: operative,
      msgCode,
      status,
      datetime,
      swRelease,
      error: operative ? null : `Terminale non operativo (status: ${status})`,
    };
  }

  // Payment response ('E' = normale, 'V' = currency exchange)
  if (msgCode === 'E' || msgCode === 'V') {
    const resultCode = payload.substring(10, 12); // posizione 11-12
    const approved   = resultCode === '00';

    // Campi comuni (disponibili se il payload è abbastanza lungo)
    const cardType   = payload[47]                || '';          // pos 48
    const stan       = payload.substring(59, 65).trim();         // pos 60-65
    const actionCode = payload.substring(71, 74).trim();         // pos 72-74 (extended)
    const hostAmount = payload.length >= 82                       // pos 75-82 (extended, solo 'X')
      ? payload.substring(74, 82).replace(/^0+/, '') || '0'
      : null;

    if (approved) {
      const pan      = payload.substring(12, 31).replace(/^0+/, ''); // pos 13-31
      const txType   = payload.substring(31, 34).trim();              // pos 32-34
      const authCode = payload.substring(34, 40).trim();              // pos 35-40
      return { ok: true, resultCode, authCode, pan, txType, cardType, stan, actionCode, hostAmount, error: null };
    } else {
      const errorDesc = payload.substring(12, 36).trim();  // pos 13-36
      return {
        ok: false,
        resultCode,
        stan,
        actionCode,
        error: errorDesc || `Transazione rifiutata (codice: ${resultCode})`,
      };
    }
  }

  // Risposta sconosciuta — log grezzo
  console.warn(`[ECR] Codice risposta sconosciuto: '${msgCode}', payload grezzo: ${payload}`);
  return { ok: false, error: `Codice risposta sconosciuto: '${msgCode}'`, rawPayload: payload };
}

// ---------------------------------------------------------------------------
// Comunicazione TCP con il terminale (con ACK/NAK e retry)
// ---------------------------------------------------------------------------

/**
 * Invia un frame al terminale PAX e attende la risposta applicativa.
 *
 * Flusso:
 *   1. ECR invia frame → Terminale risponde con ACK o NAK
 *   2. Se NAK → ritrasmette (max 3 volte)
 *   3. Terminale elabora ed invia progress updates (SOH...EOT) → ignorati
 *   4. Terminale invia risposta applicativa (STX...ETX) → ECR risponde con ACK
 */
function sendToTerminal(message, timeoutMs = RESPONSE_TIMEOUT) {
  return new Promise((resolve, reject) => {
    const socket  = new net.Socket();
    let buf       = Buffer.alloc(0);
    let settled   = false;
    let retries   = 0;
    // 'waiting_ack'      — aspetto ACK/NAK dopo il mio invio
    // 'waiting_response' — aspetto la risposta applicativa del terminale
    let state     = 'waiting_ack';
    // true appena il messaggio è stato scritto sul socket: da lì in poi un errore
    // NON garantisce che il terminale non abbia eseguito l'operazione
    let delivered = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(globalTimer);
      socket.destroy();
      if (result instanceof Error) {
        result.delivered = delivered;
        reject(result);
      } else {
        resolve(result);
      }
    };

    const globalTimer = setTimeout(() => {
      finish(new Error(`Timeout: il terminale non ha risposto entro ${Math.round(timeoutMs / 1000)} secondi`));
    }, timeoutMs);

    const sendMsg = () => {
      state = 'waiting_ack';
      delivered = true;
      socket.write(message);
    };

    socket.setTimeout(CONNECT_TIMEOUT);

    socket.connect(PAX_PORT, PAX_HOST, () => {
      socket.setTimeout(0);
      console.log(`[ECR] Connesso a ${PAX_HOST}:${PAX_PORT} (${message.length} byte)`);
      sendMsg();
    });

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);

      // Processa tutti i pacchetti completi nel buffer
      let progress = true;
      while (progress && buf.length > 0 && !settled) {
        progress = false;
        const first = buf[0];

        // Progress update: SOH (0x01) + 20 char + EOT (0x04)
        if (first === SOH) {
          if (buf.length >= 22) {
            const msg = buf.slice(1, 21).toString('latin1').trim();
            console.log(`[ECR] Progress: ${msg}`);
            buf = buf.slice(22);
            progress = true;
          }
          continue;
        }

        // ACK dal terminale (conferma ricezione del nostro frame)
        if (first === ACK && state === 'waiting_ack') {
          if (buf.length >= 3) {
            buf = buf.slice(3);
            state = 'waiting_response';
            console.log('[ECR] ACK ricevuto, attendo risposta...');
            progress = true;
          }
          continue;
        }

        // NAK dal terminale (rifiuto del nostro frame)
        if (first === NAK && state === 'waiting_ack') {
          if (buf.length >= 3) {
            buf = buf.slice(3);
            retries++;
            if (retries >= MAX_RETRIES) {
              const e = new Error(`Terminale ha risposto con NAK dopo ${MAX_RETRIES} tentativi (messaggio rifiutato: LRC, codice messaggio o Terminal ID)`);
              e.rejected = true; // il terminale non ha elaborato il messaggio → nessun addebito
              finish(e);
              return;
            }
            console.warn(`[ECR] NAK ricevuto, ritento (${retries}/${MAX_RETRIES})`);
            sendMsg();
            progress = true;
          }
          continue;
        }

        // Risposta applicativa: STX + payload + ETX + LRC
        if (first === STX && state === 'waiting_response') {
          const etxIdx = buf.indexOf(ETX, 1);
          if (etxIdx !== -1 && buf.length >= etxIdx + 2) {
            const lrcReceived = buf[etxIdx + 1];
            const body        = buf.slice(1, etxIdx);
            const lrcExpected = frameLRC(body);
            const matchMode   = LRC_MODES.find(m => frameLRC(body, m) === lrcReceived);
            if (matchMode && matchMode !== LRC_MODE) {
              console.warn(`[ECR] LRC del terminale in variante '${matchMode}' (configurata '${LRC_MODE}'): imposta PAX_LRC_MODE=${matchMode}`);
            }
            if (!matchMode) {
              console.warn(`[ECR] LRC errato: ricevuto 0x${lrcReceived.toString(16)}, atteso 0x${lrcExpected.toString(16)}`);
              // Invia NAK e attendi ritrasmissione
              socket.write(buildNak());
              buf = buf.slice(etxIdx + 2);
              progress = true;
              continue;
            }

            const payload = buf.slice(1, etxIdx).toString('latin1');
            buf = buf.slice(etxIdx + 2);

            // Invia ACK al terminale
            socket.write(buildAck());

            finish(parseResponse(payload));
            return;
          }
          continue;
        }

        // Byte inatteso — skip
        console.warn(`[ECR] Byte inatteso 0x${first.toString(16)} in stato '${state}', scartato`);
        buf = buf.slice(1);
        progress = true;
      }
    });

    socket.on('timeout', () => finish(new Error('Timeout di connessione al terminale PAX')));
    socket.on('error',   (err) => finish(err));
    socket.on('close',   () => {
      if (!settled) finish(new Error('Connessione chiusa prima della risposta'));
    });
  });
}

/**
 * Dopo un pagamento con esito perso, chiede al terminale l'ultimo esito ('G').
 * - STAN nuovo (diverso da quello visto prima del pagamento) e importo coerente → è il nostro esito
 * - STAN uguale a prima → il terminale non ha registrato nessuna nuova transazione → nessun addebito
 * - altrimenti → esito non verificabile
 */
async function recoverLastResult(txId, amountCents, stanBefore) {
  // Breve pausa: il terminale potrebbe essere ancora in chiusura della transazione
  await new Promise(r => setTimeout(r, 2000));
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      console.log(`[ECR] ${txId}: recupero ultimo esito ('G'), tentativo ${attempt}`);
      const last = await sendToTerminal(buildLastResultRequest(), 8000);
      if (!last.stan) return {};
      if (stanBefore && last.stan === stanBefore) {
        console.log(`[ECR] ${txId}: ultimo esito è ancora STAN ${last.stan} (precedente) → nessuna nuova transazione`);
        return { notCharged: true };
      }
      const hostAmount = last.hostAmount != null ? Number(last.hostAmount) : null;
      if (hostAmount != null && hostAmount !== amountCents && last.ok) {
        console.warn(`[ECR] ${txId}: esito recuperato con importo diverso (${hostAmount} vs ${amountCents}), non attribuibile`);
        return {};
      }
      if (!stanBefore) {
        // Nessun riferimento precedente (primo pagamento o stato perso): non possiamo esserne certi
        console.warn(`[ECR] ${txId}: STAN precedente sconosciuto, esito recuperato non attribuibile con certezza`);
        return {};
      }
      console.log(`[ECR] ${txId}: esito recuperato — ${last.ok ? 'APPROVATO' : 'RIFIUTATO'} (STAN ${last.stan})`);
      return { result: last };
    } catch (e) {
      console.warn(`[ECR] ${txId}: recupero fallito (${e.message})`);
      await new Promise(r => setTimeout(r, 2000));
    }
  }
  return {};
}

// ---------------------------------------------------------------------------
// Protocollo Custom Big Plus RT
// ---------------------------------------------------------------------------
//
// Frame: [STX][CNT 2 cifre][IDENT 1 char][CMD 4 char + params][CKS 2 cifre][ETX]
//
// - STX  = 0x02
// - CNT  = contatore frame 00-99 (due cifre ASCII decimali)
// - IDENT= tipo pacchetto: 'A' = comando, 'B' = risposta
// - CMD  = 4 caratteri codice comando + parametri separati da FS (0x1C)
// - CKS  = checksum: somma di (CNT + IDENT + CMD) modulo 100, due cifre decimali
// - ETX  = 0x03
//
// Comandi fiscali Custom (da verificare sul manuale Big Plus RT):
// [TODO-CUSTOM] Cercare nel manuale tecnico la sezione "Comandi ECR" o "Protocollo ECR":
//   - Comando apertura scontrino
//   - Comando vendita articolo (nome, prezzo, quantità, IVA)
//   - Comando tipo pagamento (contanti / carta)
//   - Comando chiusura scontrino
//
// I codici qui sotto sono placeholder da sostituire con i valori corretti.

let customFrameCounter = 0;

function nextCustomCnt() {
  const cnt = customFrameCounter % 100;
  customFrameCounter++;
  return String(cnt).padStart(2, '0');
}

/**
 * Calcola il checksum Custom: somma dei byte ASCII di CNT+IDENT+CMD, modulo 100.
 */
function customChecksum(cnt, ident, cmd) {
  const raw = cnt + ident + cmd;
  let sum = 0;
  for (let i = 0; i < raw.length; i++) sum += raw.charCodeAt(i);
  return String(sum % 100).padStart(2, '0');
}

/**
 * Costruisce un frame Custom completo.
 */
function buildCustomFrame(ident, cmd) {
  const cnt = nextCustomCnt();
  const cks = customChecksum(cnt, ident, cmd);
  return Buffer.from(`\x02${cnt}${ident}${cmd}${cks}\x03`, 'latin1');
}

/**
 * Invia un frame alla cassa Custom e attende la risposta.
 */
function sendToCustom(frame, timeoutMs = CUSTOM_TIMEOUT) {
  return new Promise((resolve, reject) => {
    const socket = new net.Socket();
    let buf      = Buffer.alloc(0);
    let settled  = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      socket.destroy();
      result instanceof Error ? reject(result) : resolve(result);
    };

    const timer = setTimeout(() => finish(new Error(`Timeout cassa Custom (${timeoutMs}ms)`)), timeoutMs);

    socket.setTimeout(CONNECT_TIMEOUT);
    socket.connect(CUSTOM_PORT, CUSTOM_HOST, () => {
      socket.setTimeout(0);
      socket.write(frame);
    });

    socket.on('data', (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      // La risposta Custom termina con ETX
      if (buf.includes(0x03)) finish({ raw: buf.toString('latin1'), ok: true });
    });

    socket.on('timeout', () => finish(new Error('Timeout connessione cassa Custom')));
    socket.on('error',   (err) => finish(err));
    socket.on('close',   () => { if (!settled) finish(new Error('Connessione cassa chiusa prima della risposta')); });
  });
}

/**
 * Rapporto X — lettura parziale senza azzeramento (non fiscale).
 * Utile per controllare i totali a metà giornata senza chiudere.
 *
 * [TODO-CUSTOM] Verificare nel manuale Custom Big Plus RT il codice corretto.
 * Il comando è tipicamente nella sezione "Rapporti" del protocollo ECR.
 * Codici comuni (da verificare): X-report potrebbe essere '6300' o 'RPTX'.
 */
async function performXReport() {
  // [TODO-CUSTOM] Sostituire '6300' con il codice X-report corretto dal manuale.
  console.log('[CUSTOM] Avvio Rapporto X...');
  const resp = await sendToCustom(buildCustomFrame('A', '6300'));
  console.log('[CUSTOM] Rapporto X completato:', resp.raw?.substring(0, 60));
  return resp;
}

/**
 * Chiusura Z — chiusura fiscale giornaliera obbligatoria (DM 7/12/2016).
 * Azzera i contatori giornalieri e trasmette i corrispettivi all'AdE.
 * OPERAZIONE IRREVERSIBILE — eseguire una sola volta al giorno, fine serata.
 *
 * [TODO-CUSTOM] Verificare nel manuale Custom Big Plus RT il codice corretto.
 * Sezione del manuale: "Chiusura Fiscale" o "Invio Corrispettivi".
 * Codici comuni (da verificare): Z-report potrebbe essere '6400' o 'RPTZ'.
 */
async function performZReport() {
  // [TODO-CUSTOM] Sostituire '6400' con il codice Z-report corretto dal manuale.
  console.log('[CUSTOM] Avvio Chiusura Z (OPERAZIONE FISCALE IRREVERSIBILE)...');
  const resp = await sendToCustom(buildCustomFrame('A', '6400'));
  console.log('[CUSTOM] Chiusura Z completata:', resp.raw?.substring(0, 60));
  return resp;
}

/**
 * Stampa uno scontrino fiscale sulla cassa Custom Big Plus RT.
 *
 * @param {object} receipt
 * @param {Array}  receipt.items     - Array di { nome, prezzo, quantita, iva }
 * @param {number} receipt.total     - Totale da pagare
 * @param {string} receipt.payment   - 'carta' | 'contanti'
 * @param {string} [receipt.authCode] - Codice autorizzazione carta (facoltativo)
 */
async function printFiscalReceipt(receipt) {
  const { items = [], total, payment = 'carta', authCode } = receipt;

  // [TODO-CUSTOM] Sostituire i codici comando con quelli corretti dal manuale Big Plus RT.
  // Il manuale tecnico di Custom si chiama tipicamente "Manuale Programmazione" o
  // "Interfaccia ECR". I comandi fiscali sono nella sezione "Scontrino Fiscale".
  //
  // Sequenza tipica per uno scontrino:
  //   1. Apertura scontrino  (es. comando "3010" o "OPEN")
  //   2. Articolo per riga   (es. comando "3401" con nome;prezzo;qta;iva)
  //   3. Tipo pagamento       (es. comando "3402" con tipo;importo)
  //   4. Chiusura scontrino  (es. comando "3501" o "CLOSE")

  console.log(`[CUSTOM] Stampa scontrino: ${items.length} articoli, totale €${total.toFixed(2)}, pagamento ${payment}`);

  // --- Apertura scontrino ---
  // [TODO-CUSTOM] Sostituire '3010' con il codice apertura corretto
  await sendToCustom(buildCustomFrame('A', '3010'));

  // --- Articoli ---
  for (const item of items) {
    const nome     = String(item.nome     || 'Articolo').substring(0, 32).padEnd(32, ' ');
    const prezzo   = Math.round((item.prezzo   || 0) * 100); // in centesimi
    const quantita = Math.round((item.quantita || 1) * 1000); // in millesimi
    const iva      = String(item.iva || '10');   // aliquota IVA % — [TODO-CUSTOM] verificare formato

    // [TODO-CUSTOM] Verificare formato esatto parametri articolo (separatore, ordine campi)
    const cmdArticolo = `3401${nome}\x1C${prezzo}\x1C${quantita}\x1C${iva}`;
    await sendToCustom(buildCustomFrame('A', cmdArticolo));
  }

  // --- Pagamento ---
  const paymentCode = payment === 'carta' ? '1' : '0'; // [TODO-CUSTOM] verificare codici pagamento Custom
  const totalCents  = Math.round(total * 100);
  const cmdPagamento = `3402${paymentCode}\x1C${totalCents}`;
  if (authCode) {
    // [TODO-CUSTOM] verificare se e come passare il codice auth carta alla cassa
    console.log(`[CUSTOM] Auth code carta: ${authCode}`);
  }
  await sendToCustom(buildCustomFrame('A', cmdPagamento));

  // --- Chiusura scontrino ---
  // [TODO-CUSTOM] Sostituire '3501' con il codice chiusura corretto
  await sendToCustom(buildCustomFrame('A', '3501'));

  console.log('[CUSTOM] Scontrino stampato con successo');
}

// ---------------------------------------------------------------------------
// Stato transazione corrente
// ---------------------------------------------------------------------------

let currentTx = null; // { id, amount, startedAt }

// ---------------------------------------------------------------------------
// HTTP Server
// ---------------------------------------------------------------------------

function jsonResponse(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => { body += c; if (body.length > 50_000) req.destroy(); });
    req.on('end',  () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin',  '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') { res.statusCode = 204; return res.end(); }

  const url      = new URL(req.url || '/', `http://${req.headers.host || '127.0.0.1'}`);
  const pathname = url.pathname;

  // GET /health
  if (req.method === 'GET' && pathname === '/health') {
    return jsonResponse(res, 200, {
      ok:      true,
      paxHost: PAX_HOST,
      paxPort: PAX_PORT,
      busy:    !!currentTx,
      staffAuth: staffAuthConfigured(),   // false = JWT secret non trovato: tutto il resto risponde 401
    });
  }

  // Tutto il resto solo per lo staff collegato col PIN
  if (!staffFromRequest(req)) {
    return jsonResponse(res, 401, { ok: false, error: 'Accesso non autorizzato: rientra col PIN nel gestionale' });
  }

  // GET /diag — prova ogni variante di LRC con la richiesta di stato 's' (NON muove soldi)
  if (req.method === 'GET' && pathname === '/diag') {
    if (!staffFromRequest(req, ['admin'])) {
      return jsonResponse(res, 401, { ok: false, error: 'Serve il PIN di un amministratore' });
    }
    if (currentTx) return jsonResponse(res, 409, { ok: false, error: 'Transazione in corso' });
    const results = {};
    for (const mode of LRC_MODES) {
      try {
        const r = await sendToTerminal(buildFrame(TERMINAL_ID + '0s', mode), 8000);
        results[mode] = { esito: 'ACK + risposta', stato: r.status, operativo: r.ok, data: r.datetime, sw: r.swRelease };
      } catch (e) {
        results[mode] = { esito: e.rejected ? 'NAK (rifiutato)' : 'errore', dettaglio: e.message };
      }
    }
    const good = LRC_MODES.find(m => results[m].esito.startsWith('ACK'));
    return jsonResponse(res, 200, {
      terminalId: TERMINAL_ID, host: `${PAX_HOST}:${PAX_PORT}`, lrcConfigurato: LRC_MODE, codicePagamento: PAY_CODE,
      risultati: results,
      consiglio: good
        ? `Usa PAX_LRC_MODE=${good} nel .env${good === LRC_MODE ? ' (già impostato)' : ''}`
        : 'Nessuna variante accettata: controlla Terminal ID (stesso del terminale) e "Controllo ID terminale"',
    });
  }

  // GET /status — verifica connettività terminale
  if (req.method === 'GET' && pathname === '/status') {
    try {
      const msg    = buildStatusRequest();
      const result = await sendToTerminal(msg, 5000);
      return jsonResponse(res, 200, { ok: true, terminal: result });
    } catch (err) {
      console.error('[ECR] Status check fallito:', err.message);
      return jsonResponse(res, 503, { ok: false, error: err.message });
    }
  }

  // POST /pay — avvia pagamento
  if (req.method === 'POST' && pathname === '/pay') {
    if (currentTx) {
      return jsonResponse(res, 409, {
        ok:    false,
        error: `Transazione in corso (${currentTx.id}). Attendere il completamento.`,
      });
    }

    const body        = await readBody(req);
    const rawAmount   = parseFloat(body.amount);
    const partNumber  = body.partNumber  || null;
    const totalParts  = body.totalParts  || null;
    const description = body.description || null;

    if (!rawAmount || isNaN(rawAmount) || rawAmount <= 0) {
      return jsonResponse(res, 400, { ok: false, error: 'Importo non valido o mancante' });
    }

    const amountCents = Math.round(rawAmount * 100);
    const txId        = `TX-${Date.now()}`;

    currentTx = { id: txId, amount: amountCents, startedAt: new Date().toISOString() };

    const partLabel = partNumber && totalParts ? ` [quota ${partNumber}/${totalParts}]` : '';
    console.log(`[ECR] Avvio pagamento ${txId}: €${rawAmount.toFixed(2)}${partLabel}`);

    let stanBefore = loadLastStan();
    if (!stanBefore) {
      // Nessun riferimento: leggi l'ultimo esito PRIMA di pagare, per poter riconoscere dopo quello nuovo
      try {
        const last = await sendToTerminal(buildLastResultRequest(), 5000);
        if (last.stan) { stanBefore = last.stan; saveLastStan(last.stan); }
      } catch (e) {
        console.warn(`[ECR] Riferimento STAN non disponibile (${e.message})`);
      }
    }
    const reply = (code, result, extra = {}) => jsonResponse(res, code, {
      ok:           result.ok,
      txId,
      amount:       rawAmount,
      amountCents,
      authCode:     result.authCode,
      responseCode: result.resultCode,
      stan:         result.stan || null,
      description,
      partNumber,
      totalParts,
      completedAt:  new Date().toISOString(),
      error:        result.error || null,
      ...extra,
    });

    try {
      const result = await sendToTerminal(buildPurchaseRequest(amountCents));
      saveLastStan(result.stan);
      console.log(`[ECR] ${txId}: ${result.ok ? 'APPROVATO' : 'RIFIUTATO'} (esito ${result.resultCode}, auth ${result.authCode}, STAN ${result.stan})`);
      return reply(result.ok ? 200 : 402, result, { outcome: result.ok ? 'approved' : 'declined' });
    } catch (err) {
      console.error(`[ECR] Errore ${txId}:`, err.message);

      // Il terminale non ha mai ricevuto la richiesta: sicuramente nessun addebito
      if (err.rejected) {
        return reply(502, { ok: false, error: 'Il terminale ha rifiutato la richiesta (NAK). Nessun addebito. Esegui la diagnosi: GET /ecr-agent/diag' }, { outcome: 'not_executed' });
      }
      if (!err.delivered) {
        return reply(503, { ok: false, error: `Terminale non raggiungibile: ${err.message}. Nessun addebito.` }, { outcome: 'not_executed' });
      }

      // Richiesta consegnata ma esito perso: chiedi l'ultimo esito al terminale ('G')
      const recovered = await recoverLastResult(txId, amountCents, stanBefore);
      if (recovered.result) {
        saveLastStan(recovered.result.stan);
        return reply(recovered.result.ok ? 200 : 402, recovered.result, { recovered: true, outcome: recovered.result.ok ? 'approved' : 'declined' });
      }
      if (recovered.notCharged) {
        return reply(402, { ok: false, error: 'Pagamento non completato sul terminale. Nessun addebito.' }, { recovered: true, outcome: 'not_executed' });
      }
      // Esito impossibile da verificare: NON far ripetere il pagamento alla cieca
      return reply(409, {
        ok: false,
        error: `Esito sconosciuto (${err.message}). Controlla sul terminale o sullo scontrino del POS se il pagamento è passato PRIMA di riprovare.`,
      }, { uncertain: true, outcome: 'unknown' });
    } finally {
      currentTx = null;
    }
  }

  // POST /cancel — storna una transazione (serve lo STAN restituito da /pay)
  if (req.method === 'POST' && pathname === '/cancel') {
    if (!staffFromRequest(req, ['admin'])) {
      return jsonResponse(res, 401, { ok: false, error: 'Lo storno richiede il PIN di un amministratore' });
    }
    if (currentTx) {
      return jsonResponse(res, 409, { ok: false, error: 'Transazione in corso, impossibile stornare ora' });
    }
    const body = await readBody(req);
    const stan = String(body.stan ?? '').trim();
    if (!/^\d{1,6}$/.test(stan)) {
      return jsonResponse(res, 400, { ok: false, error: 'Serve lo STAN della transazione da stornare (6 cifre)' });
    }
    try {
      const msg    = buildCancelRequest(stan);
      const result = await sendToTerminal(msg, 15000);
      return jsonResponse(res, result.ok ? 200 : 422, { ok: result.ok, ...result });
    } catch (err) {
      return jsonResponse(res, 503, { ok: false, error: err.message });
    }
  }

  // GET /x-report — rapporto X (lettura senza azzeramento)
  if (req.method === 'GET' && pathname === '/x-report') {
    try {
      const result = await performXReport();
      return jsonResponse(res, 200, { ok: true, raw: result.raw });
    } catch (err) {
      console.error('[CUSTOM] Errore Rapporto X:', err.message);
      return jsonResponse(res, 503, { ok: false, error: err.message });
    }
  }

  // POST /z-report — chiusura Z fiscale (irreversibile, una volta al giorno)
  if (req.method === 'POST' && pathname === '/z-report') {
    if (currentTx) {
      return jsonResponse(res, 409, { ok: false, error: 'Transazione carta in corso. Attendere il completamento prima di eseguire la Chiusura Z.' });
    }
    console.warn('[CUSTOM] *** CHIUSURA Z RICHIESTA — operazione fiscale irreversibile ***');
    try {
      const result = await performZReport();
      const ts = new Date().toISOString();
      console.log(`[CUSTOM] Chiusura Z eseguita alle ${ts}`);
      return jsonResponse(res, 200, { ok: true, raw: result.raw, executedAt: ts });
    } catch (err) {
      console.error('[CUSTOM] Errore Chiusura Z:', err.message);
      return jsonResponse(res, 503, { ok: false, error: err.message });
    }
  }

  // POST /print-receipt — stampa scontrino fiscale sulla cassa Custom
  if (req.method === 'POST' && pathname === '/print-receipt') {
    const body = await readBody(req);
    const { items, total, payment, authCode } = body;

    if (!total || isNaN(parseFloat(total)) || parseFloat(total) <= 0) {
      return jsonResponse(res, 400, { ok: false, error: 'Totale mancante o non valido' });
    }

    try {
      await printFiscalReceipt({
        items:    items    || [],
        total:    parseFloat(total),
        payment:  payment  || 'carta',
        authCode: authCode || null,
      });
      return jsonResponse(res, 200, { ok: true });
    } catch (err) {
      console.error('[CUSTOM] Errore stampa scontrino:', err.message);
      return jsonResponse(res, 503, { ok: false, error: err.message });
    }
  }

  res.statusCode = 404;
  res.end('Not found');
});

server.listen(SERVER_PORT, '0.0.0.0', () => {
  console.log('=== ECR Agent Avviato ===');
  console.log(`HTTP bridge su :${SERVER_PORT}`);
  console.log(`Terminale PAX A35: ${PAX_HOST}:${PAX_PORT} (TID ${TERMINAL_ID}, LRC '${LRC_MODE}', pagamento '${PAY_CODE}')`);
  console.log('Endpoints: GET /health  GET /status  POST /pay  POST /cancel');
});

process.on('SIGINT', () => {
  if (currentTx) {
    console.warn(`[ATTENZIONE] Transazione ${currentTx.id} in corso durante lo spegnimento!`);
  }
  server.close(() => process.exit(0));
});
