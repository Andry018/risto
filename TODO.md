# TODO / HANDOFF — Risto (Il Girasole)

_Ultimo aggiornamento: 2026-12-13. Regole di codice e deploy: vedi `CLAUDE.md`._

---

## 📋 Aperti

### Da fare
- [ ] **Backup fuori dal server**: il backup notturno (`risto-backup.timer`, 04:00) resta sullo stesso mini PC.
      Scegliere una destinazione (disco USB, PC, cloud) e impostare `BACKUP_EXTRA_DIR` per `linux/backup-db.sh`.
- [ ] **Prezzi ingredienti a 0 €**: Prosciutto Cotto, Speck, Tonno, Wurstel, Mozzarella di Bufala, Porchetta…
      Servono per la pizza senza glutine (base 5 € + prezzo aggiunta degli ingredienti). Si cambiano dalla sezione ingredienti.
- [ ] **Storno carta dal gestionale** (/cassa → Pagamenti Carta → Storna): mai provato col terminale vero.
      Prova da €0,01 e storno subito. Anche il recupero esito (comando `G`, risposta persa) è da provare.
- [ ] Aggiornare Node.js sul CT da 20 a 22.
- [ ] HACCP: verificare che il QR stampato apra `/etichetta/{lotto}`.

### Telegram bot (funziona, "rincoglionito ma va")
- LLM `gemma4:e2b` (Q4, tool calling nativo, ~3 GB RAM) + embedding `embeddinggemma:300m` (~200 MB).
  Gemma3n e phi3.5 NON supportano tool calling in Ollama: non usarli.
- 14 tool: tavoli, menu, prezzi, incassi, prenotazioni, magazzino, turni. Ogni scrittura chiede ✅ Conferma.
- Nomi/date/orari li risolve il codice (fuzzy + fallback semantico EmbeddingGemma, `tools/dates.ts`), non il modello.
- [ ] Modifiche locali non ancora committate (embedding, `tools/implementations.ts`, README): rivederle e salvarle.
- [ ] Raccogliere frasi capite male → aggiungerle agli esempi in `telegram-bot/src/llm.ts`
- [ ] Misurare tempi di risposta; se lenti ridurre i tool (prompt ~2200 token, `num_ctx` 4096)
- [ ] Testare su DB reale: magazzino carico/scarico, turni, prenotazioni
- Deploy: `cd /opt/risto/telegram-bot && npm ci && npm run build && systemctl restart telegram-bot`
  (`dist/` non è nel repo: va sempre ricompilato sul CT). Log: `journalctl -u telegram-bot -f`

### File Manager (in sospeso)
Funziona SOLO da indirizzo interno (`http://192.168.1.250/`), MAI da `gestionale.90-minuti.it`:
il dominio passa dal tunnel Cloudflare (192.168.1.106) → 403 (voluto: scrive file in /opt/risto dove girano script come root).
- [ ] Accesso remoto via Tailscale: sull'host Proxmox `tailscale set --advertise-routes=192.168.1.0/24`,
      approvare la route nella console Tailscale → aprire `http://192.168.1.250/`

### Abbandonati / non fare
- Cassa fiscale Custom WINDKEY-N: non integrata, si ribatte a mano. Le fatture si fanno fuori dal gestionale.
- Schermo cucina: la cucina lavora con le comande stampate (niente suoni/notifiche).

---

## ✅ Fatto di recente
- PAX A35 (Nexi ECR17): pagamenti carta funzionanti (`PAX_LRC_MODE=stx`, porta 10009, Terminal ID 34572419).
- Sicurezza DB: RLS su tutte le tabelle, token staff firmato dopo il PIN, JWT secret ruotato, firewall sulle porte.
- **Niente più secret da copiare (2026-12-13)**: Pannello Sistema, File Manager, storno carte e WhatsApp
  usano il token del PIN, verificato dagli agent col JWT secret di Supabase (`shared/staff-token.js`).
  `ADMIN_SECRET` e `WA_ACCESS_TOKEN` non servono più: si possono togliere dai `.env` del CT.
  - Pannello Sistema / File Manager / storno / diagnosi POS: PIN di un **amministratore**
  - Pagamenti carta: qualsiasi operatore collegato · WhatsApp: amministratore o cameriere
- Deploy: `risto-autopull.timer` ogni 2 minuti (il vecchio webhook GitHub è stato tolto).
- Pizza senza glutine: base 5 € + ingredienti (`src/lib/glutenFree.ts`).

---

## 📝 Note operative

### Infrastruttura
| Host | IP | Ruolo |
|---|---|---|
| CT 100 (Ubuntu 24.04) | 192.168.1.250 | Gestionale: nginx, frontend, Supabase locale, agenti, bot, Ollama |
| CT 106 | 192.168.1.106 | cloudflared → `gestionale.90-minuti.it` |
| PAX A35 (Nexi) | 192.168.1.201 | terminale carte, ECR su 10009 |
| Stampante termica | 192.168.1.200 | print agent :8787 |

Tutto gira su un mini PC 16 GB RAM, **senza GPU**. Repo sul CT: `/opt/risto`.

### Servizi sul CT
| Servizio | Porta | Log |
|---|---|---|
| nginx | 80 | `/var/log/nginx/` |
| risto-admin (Pannello Sistema) | 4000 | journalctl |
| risto-print | 8787 | `/opt/risto/logs/print.log` |
| risto-ecr (POS carte) | 8788 | `/opt/risto/logs/ecr.log` |
| risto-wa (WhatsApp) | 8789 | `/opt/risto/logs/wa.log` |
| risto-autopull.timer | — | `/opt/risto/logs/autopull.log` |
| risto-backup.timer | — | `/opt/risto/logs/backup.log` |
| telegram-bot | — | `journalctl -u telegram-bot` |
| ollama | 11434 | `journalctl -u ollama` |
| Supabase | 54321 / 54332 | `supabase status` |

Le porte di Supabase e degli agent sono chiuse alla LAN (`linux/firewall.sh`): tutto passa da nginx :80.

### File locali del CT (NON nel repo, mai committare)
`asporto-app/.env`, `asporto-app/print-agent/.env`, `asporto-app/ecr-agent/.env`, `asporto-app/wa-agent/.env`,
`asporto-app/ecr-agent/ecr-state.json`, `admin-server/secrets.env`, `telegram-bot/.env`, `supabase/.env` (JWT secret).

### Variabili del bot (`telegram-bot/.env`)
```env
BOT_TOKEN=<da @BotFather — MAI committare>
ADMIN_IDS=576950037
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=gemma4:e2b
OLLAMA_EMBED_MODEL=embeddinggemma:300m
SUPABASE_URL=http://localhost:54321      # localhost, NON il dominio
SUPABASE_SERVICE_KEY=<da: supabase status -o env | grep SERVICE_ROLE_KEY>
PRINT_AGENT_URL=http://localhost:8787
```

### Repo / nuova macchina
```bash
git clone https://github.com/Andry018/risto.git && cd risto
cd asporto-app && npm ci && npm run build
cd ../telegram-bot && npm ci && npm run build
```

## 🔗 Link
- Doc Nexi Traditional POS: https://developer.nexigroup.com/traditionalpos/en-EU/docs/
- BotFather: @BotFather — UserInfoBot: @userinfobot
- Ollama models: https://ollama.com/library
