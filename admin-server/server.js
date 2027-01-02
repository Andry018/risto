const http = require('http');
const { exec, spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ── Config ──────────────────────────────────────────────
const PORT       = 4000;
const IS_WIN     = process.platform === 'win32';
const BASE       = process.env.RISTO_BASE || (IS_WIN ? 'C:\\risto' : '/opt/risto');
const LOG_FILE   = path.join(BASE, IS_WIN ? 'log_git.txt' : 'logs/autopull.log');
const NGINX_DIR  = path.join(BASE, 'nginx');
// Script di avvio agenti: .bat su Windows, .sh su Linux
const AGENT_SCRIPT    = IS_WIN ? path.join(BASE, 'avvia_stampante.bat')       : path.join(BASE, 'linux', 'services', '_restart-print.sh');
const AUTOPULL_SCRIPT = IS_WIN ? path.join(BASE, 'autopull.bat')              : path.join(BASE, 'linux', 'autopull.sh');

// ── Auth ────────────────────────────────────────────────
// Token dello staff (PIN di un amministratore nel gestionale): niente più ADMIN_SECRET da copiare.
const { staffFromRequest, isConfigured: staffAuthConfigured } = require(path.join(__dirname, '..', 'shared', 'staff-token.js'));

const { ENV_VUOTO: AI_ENV_VUOTO } = require('./gemini.js');
const { leggiLavagnetta } = require('./lavagnetta.js');
const { leggiBiglietti } = require('./biglietti.js');

function requireAuth(req, res, ruoli = ['admin']) {
  if (staffFromRequest(req, ruoli) === null) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Accesso negato' }));
    return false;
  }
  return true;
}

// ── Helpers ─────────────────────────────────────────────
function json(res, code, data) {
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

function runCmd(cmd, opts = {}) {
  return new Promise((resolve) => {
    exec(cmd, { ...opts, windowsHide: true }, (err, stdout, stderr) => {
      resolve({
        code: err ? err.code || 1 : 0,
        stdout: (stdout || '').trim(),
        stderr: (stderr || '').trim(),
        error: err ? err.message : null,
      });
    });
  });
}

function isRunning(name) {
  return new Promise((resolve) => {
    // Windows: tasklist — Linux: pgrep
    const cmd = IS_WIN
      ? `tasklist /fi "IMAGENAME eq ${name}"`
      : `pgrep -x "${name.replace('.exe', '')}" > /dev/null 2>&1 && echo yes || echo no`;
    exec(cmd, { windowsHide: true }, (err, stdout) => {
      if (IS_WIN) {
        resolve(stdout ? stdout.toLowerCase().includes(name.toLowerCase()) : false);
      } else {
        resolve((stdout || '').trim() === 'yes');
      }
    });
  });
}

function isNodeScriptRunning(pattern) {
  return new Promise((resolve) => {
    const cmd = IS_WIN
      ? `powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='node.exe'\\" | Where-Object { $_.CommandLine -like '*${pattern}*' } | Measure-Object | Select-Object -ExpandProperty Count"`
      : `pgrep -f "${pattern}" | wc -l`;
    exec(cmd, { windowsHide: true }, (err, stdout) => {
      resolve(parseInt((stdout || '0').trim()) > 0);
    });
  });
}

function isPortListening(port) {
  return new Promise((resolve) => {
    const cmd = IS_WIN
      ? `powershell -NoProfile -Command "Get-NetTCPConnection -LocalPort ${port} -ErrorAction SilentlyContinue | Select-Object -ExpandProperty State"`
      : `ss -tlnp 2>/dev/null | grep -q ":${port} " && echo Listen || echo no`;
    exec(cmd, { windowsHide: true }, (err, stdout) => {
      resolve((stdout || '').trim() === 'Listen');
    });
  });
}

function readTailLines(filePath, n = 100) {
  try {
    if (!fs.existsSync(filePath)) return [];
    const content = fs.readFileSync(filePath, 'utf8');
    const lines = content.split(/\r?\n/);
    return lines.filter(Boolean).slice(-n);
  } catch {
    return [];
  }
}

// ── File editor — whitelist percorsi modificabili ───────
const EDITABLE_FILES = {
  'app-env':   path.join(BASE, 'asporto-app', '.env'),
  'ecr-env':   path.join(BASE, 'asporto-app', 'ecr-agent', '.env'),
  'print-env': path.join(BASE, 'asporto-app', 'print-agent', '.env'),
  'wa-env':    path.join(BASE, 'asporto-app', 'wa-agent', '.env'),
  'ai-env':    path.join(BASE, 'admin-server', 'ai.env'),
};

/** Corpo JSON della richiesta. Oltre `max` byte risponde 413: si legge lo stesso fino in fondo, sennò il browser vede solo "rete caduta". */
function readBody(req, max = 100_000) {
  return new Promise((resolve, reject) => {
    const pezzi = []; // Buffer interi: unirli come testo rompeva le accentate a cavallo di due pezzi
    let letti = 0;
    req.on('data', chunk => { letti += chunk.length; if (letti <= max) pezzi.push(chunk); else pezzi.length = 0; });
    req.on('end', () => {
      if (letti > max) { reject(Object.assign(new Error('File troppo grande'), { status: 413 })); return; }
      try { resolve(JSON.parse(Buffer.concat(pezzi).toString('utf8') || '{}')); } catch { resolve({}); }
    });
    req.on('error', reject);
  });
}

// ── Routes ──────────────────────────────────────────────
async function router(req, res) {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const method = req.method;
  const pathname = url.pathname;

  // CORS per sicurezza (tanto passa da nginx)
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  // Non c'e' piu' una UI propria: il frontend e' la pagina "Pannello Sistema"
  // dentro la webapp (vedi src/components/SystemPanelView.tsx), che chiama
  // solo queste API JSON.
  // POST /api/biglietti  { foto: base64 jpeg, menu: [nomi], aggiunte: [nomi] } → asporti letti dai bigliettini, niente viene salvato
  // L'unica rotta aperta anche ai camerieri: gli asporti li prendono pure loro.
  if (method === 'POST' && pathname === '/api/biglietti') {
    if (!requireAuth(req, res, ['admin', 'waiter'])) return;
    try {
      const body = await readBody(req, 1_000_000);
      return json(res, 200, { ok: true, biglietti: await leggiBiglietti(body, { file: EDITABLE_FILES['ai-env'] }) });
    } catch (e) {
      return json(res, e.status || 500, { ok: false, error: e.status ? e.message : 'Errore nella lettura della foto' });
    }
  }

  // ── API routes (auth required) ────────────────
  if (!requireAuth(req, res)) return;

  // GET /api/status
  if (method === 'GET' && pathname === '/api/status') {
    // `webhook` = aggiornamento automatico: su Linux è risto-autopull.timer (controllo GitHub ogni 2 min)
    const [nginx, webhook, adminServer, printAgent, ecrAgent, waAgent] = await Promise.all([
      IS_WIN ? isRunning('nginx.exe')   : isRunning('nginx'),
      IS_WIN ? isRunning('webhook.exe') : runCmd('systemctl is-active risto-autopull.timer').then(r => r.stdout === 'active'),
      isPortListening(4000),
      isNodeScriptRunning('print-agent'),
      isNodeScriptRunning('ecr-agent'),
      isNodeScriptRunning('wa-agent'),
    ]);
    return json(res, 200, { nginx, webhook, adminServer, printAgent, ecrAgent, waAgent });
  }

  // GET /api/log
  if (method === 'GET' && pathname === '/api/log') {
    const lines = readTailLines(LOG_FILE, 200);
    return json(res, 200, { lines, total: lines.length });
  }

  // POST /api/restart-nginx
  if (method === 'POST' && pathname === '/api/restart-nginx') {
    let result;
    if (IS_WIN) {
      await runCmd('taskkill /f /im nginx.exe');
      spawn('cmd.exe', ['/c', 'start', '', 'cmd.exe', '/c', `${NGINX_DIR}\\nginx.exe`], { detached: true, stdio: 'ignore', cwd: NGINX_DIR, windowsHide: true }).unref();
      result = { ok: true };
    } else {
      result = await runCmd('systemctl reload-or-restart nginx');
    }
    return json(res, 200, { ok: true, message: 'Nginx riavviato', ...result });
  }

  // POST /api/autopull
  if (method === 'POST' && pathname === '/api/autopull') {
    const cmd = IS_WIN ? `"${AUTOPULL_SCRIPT}"` : `bash "${AUTOPULL_SCRIPT}"`;
    const result = await runCmd(cmd, { cwd: BASE });
    return json(res, 200, { ok: result.code === 0, ...result });
  }

  // POST /api/restart-print
  if (method === 'POST' && pathname === '/api/restart-print') {
    if (IS_WIN) {
      await runCmd(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='node.exe'\\" | Where-Object { $_.CommandLine -like '*print-agent*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`);
      spawn('cmd.exe', ['/c', 'start', '', 'cmd.exe', '/c', AGENT_SCRIPT], { detached: true, stdio: 'ignore', cwd: BASE, windowsHide: true }).unref();
    } else {
      await runCmd('systemctl restart risto-print');
    }
    return json(res, 200, { ok: true, message: 'Print Agent riavviato' });
  }

  // POST /api/restart-webhook
  if (method === 'POST' && pathname === '/api/restart-webhook') {
    if (IS_WIN) {
      await runCmd('taskkill /f /im webhook.exe');
      const whPath = path.join(BASE, 'webhook.exe');
      if (fs.existsSync(whPath)) {
        spawn('cmd.exe', ['/c', 'start', '', whPath, '-hooks', path.join(BASE, 'hooks.json'), '-verbose', '-port', '9000'], { detached: true, stdio: 'ignore', cwd: BASE, windowsHide: true }).unref();
      }
    } else {
      await runCmd('systemctl restart risto-autopull.timer');
    }
    return json(res, 200, { ok: true, message: 'Aggiornamento automatico riavviato' });
  }

  // POST /api/restart-admin
  if (method === 'POST' && pathname === '/api/restart-admin') {
    if (IS_WIN) {
      spawn('cmd.exe', ['/c', 'timeout', '/t', '1', '&', 'start', '', 'cmd.exe', '/c', path.join(BASE, 'avvia_pannello.bat')], { detached: true, stdio: 'ignore', cwd: BASE, windowsHide: true }).unref();
    } else {
      // Riavvio tramite systemd in background dopo la response
      setTimeout(() => runCmd('systemctl restart risto-admin'), 500);
    }
    setTimeout(() => { process.exit(0); }, 500);
    return json(res, 200, { ok: true, message: 'Admin server in riavvio...' });
  }

  // POST /api/restart-all
  if (method === 'POST' && pathname === '/api/restart-all') {
    if (IS_WIN) {
      await Promise.allSettled([
        runCmd('taskkill /f /im nginx.exe'),
        runCmd('taskkill /f /im webhook.exe'),
        runCmd(`powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \\"name='node.exe'\\" | Where-Object { $_.CommandLine -like '*print-agent*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"`),
      ]);
      spawn('cmd.exe', ['/c', 'start', '', 'cmd.exe', '/c', `${NGINX_DIR}\\nginx.exe`], { detached: true, stdio: 'ignore', cwd: NGINX_DIR, windowsHide: true }).unref();
      const whPath = path.join(BASE, 'webhook.exe');
      if (fs.existsSync(whPath)) {
        spawn('cmd.exe', ['/c', 'start', '', whPath, '-hooks', path.join(BASE, 'hooks.json'), '-verbose', '-port', '9000'], { detached: true, stdio: 'ignore', cwd: BASE, windowsHide: true }).unref();
      }
      spawn('cmd.exe', ['/c', 'start', '', 'cmd.exe', '/c', AGENT_SCRIPT], { detached: true, stdio: 'ignore', cwd: BASE, windowsHide: true }).unref();
    } else {
      await runCmd('systemctl reload-or-restart nginx risto-print risto-ecr risto-wa');
    }
    return json(res, 200, { ok: true, message: 'Tutti i servizi riavviati' });
  }

  // GET /api/file?name=app-env|ecr-env|print-env
  if (method === 'GET' && pathname === '/api/file') {
    const name = url.searchParams.get('name');
    const filePath = EDITABLE_FILES[name];
    if (!filePath) return json(res, 400, { ok: false, error: 'File non consentito' });
    try {
      const content = fs.existsSync(filePath) ? fs.readFileSync(filePath, 'utf8') : name === 'ai-env' ? AI_ENV_VUOTO : '';
      return json(res, 200, { ok: true, content });
    } catch (e) {
      return json(res, 500, { ok: false, error: e.message });
    }
  }

  // POST /api/file?name=app-env|ecr-env|print-env  { content: "..." }
  if (method === 'POST' && pathname === '/api/file') {
    const name = url.searchParams.get('name');
    const filePath = EDITABLE_FILES[name];
    if (!filePath) return json(res, 400, { ok: false, error: 'File non consentito' });
    const body = await readBody(req);
    if (typeof body.content !== 'string') return json(res, 400, { ok: false, error: 'Contenuto mancante' });
    try {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, body.content, { encoding: 'utf8', mode: 0o600 });
      return json(res, 200, { ok: true, message: 'File salvato' });
    } catch (e) {
      return json(res, 500, { ok: false, error: e.message });
    }
  }

  // POST /api/lavagnetta  { foto: base64 jpeg, menu: [nomi], categorie: [nomi] } → piatti letti, niente viene salvato
  if (method === 'POST' && pathname === '/api/lavagnetta') {
    try {
      const body = await readBody(req, 1_000_000);
      return json(res, 200, { ok: true, piatti: await leggiLavagnetta(body, { file: EDITABLE_FILES['ai-env'] }) });
    } catch (e) {
      return json(res, e.status || 500, { ok: false, error: e.status ? e.message : 'Errore nella lettura della foto' });
    }
  }

  // POST /api/files  { action: list|read|write|upload|mkdir|delete, path, content?, encoding? }
  // File Manager della webapp. Solo da LAN/Tailscale: nginx imposta X-Risto-Lan=1 unicamente
  // nella location /admin/api/files (che nega il tunnel Cloudflare) e lo azzera altrove.
  if (method === 'POST' && pathname === '/api/files') {
    if (req.headers['x-risto-lan'] !== '1') {
      return json(res, 403, { ok: false, error: 'File Manager disponibile solo dalla rete del locale o da Tailscale' });
    }
    try {
      const body = await readBody(req, FM_MAX_BODY);
      return json(res, 200, { ok: true, ...fileManager(body) });
    } catch (e) {
      return json(res, e.status || 500, { ok: false, error: e.message });
    }
  }

  // 404
  res.writeHead(404);
  res.end('Not found');
}

// ── File Manager ────────────────────────────────────────
const FM_MAX_BODY = 30 * 1024 * 1024; // come client_max_body_size in nginx: in base64 sono circa 22 MB di file
const FM_MAX_READ = 2 * 1024 * 1024; // 2 MB: oltre non ha senso aprirlo nell'editor

function fmError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

/** Risolve `rel` dentro BASE; rifiuta path traversal anche tramite symlink */
function fmResolve(rel) {
  const root = fs.realpathSync(BASE);
  const full = path.resolve(root, String(rel || '.'));
  const inside = (p) => p === root || p.startsWith(root + path.sep);
  if (!inside(full)) throw fmError(400, 'Percorso fuori dalla cartella consentita');
  let probe = full; // primo antenato esistente: se è un symlink che punta fuori, rifiuta
  while (!fs.existsSync(probe)) probe = path.dirname(probe);
  if (!inside(fs.realpathSync(probe))) throw fmError(400, 'Percorso fuori dalla cartella consentita');
  return { root, full };
}

function fileManager({ action, path: rel, content, encoding }) {
  const { root, full } = fmResolve(rel);
  switch (action) {
    case 'list':
      return {
        files: fs.readdirSync(full, { withFileTypes: true }).map((d) => {
          let st = null;
          try { st = fs.statSync(path.join(full, d.name)); } catch { /* link rotto */ }
          return {
            name: d.name,
            isDirectory: st ? st.isDirectory() : d.isDirectory(),
            size: st ? st.size : 0,
            modified: st ? st.mtime.toISOString() : null,
          };
        }),
      };
    case 'read': {
      const st = fs.statSync(full);
      if (st.isDirectory()) throw fmError(400, 'È una cartella');
      if (st.size > FM_MAX_READ) throw fmError(413, 'File troppo grande per l\'editor (max 2 MB)');
      return { content: fs.readFileSync(full, 'utf8') };
    }
    case 'write':
      if (typeof content !== 'string') throw fmError(400, 'Contenuto mancante');
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, content, 'utf8');
      return {};
    case 'upload':
      if (encoding !== 'base64' || typeof content !== 'string') throw fmError(400, 'Upload richiede contenuto base64');
      fs.mkdirSync(path.dirname(full), { recursive: true });
      fs.writeFileSync(full, Buffer.from(content, 'base64'));
      return {};
    case 'mkdir':
      fs.mkdirSync(full, { recursive: true });
      return {};
    case 'delete':
      if (full === root) throw fmError(400, 'Non posso eliminare la cartella principale');
      fs.rmSync(full, { recursive: true });
      return {};
    default:
      throw fmError(400, 'Azione non valida');
  }
}

// ── Server ──────────────────────────────────────────────
if (!staffAuthConfigured()) {
  // Non blocca l'avvio: il pannello risponde 401 finché il secret di Supabase non è leggibile
  console.error('[ADMIN] JWT secret di Supabase non trovato (supabase/.env o STAFF_JWT_SECRET): ogni richiesta verrà rifiutata.');
}

const server = http.createServer((req, res) => {
  router(req, res).catch((e) => {
    if (!res.headersSent) json(res, e.status || 500, { ok: false, error: e.message });
  });
});

function tryListen(port) {
  server.listen(port, '127.0.0.1', () => {
    console.log(`[ADMIN] Pannello su http://127.0.0.1:${port}`);
  });
  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && port < PORT + 10) {
      console.log(`[ADMIN] Porta ${port} occupata, provo ${port + 1}...`);
      tryListen(port + 1);
    } else {
      console.error('[ADMIN] Errore avvio server:', err.message);
      process.exit(1);
    }
  });
}

tryListen(PORT);

process.on('SIGINT', () => { server.close(); process.exit(); });
process.on('SIGTERM', () => { server.close(); process.exit(); });
