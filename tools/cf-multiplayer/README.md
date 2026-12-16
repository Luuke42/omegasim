# OmegaSim Cloudflare EU Multiplayer Server (`omegasim-mp`)

Free ($0/month, no credit card), GDPR/DSGVO-compliant WebSocket multiplayer server for OmegaSim using Cloudflare Workers + EU Durable Objects + WebSocket Hibernation. Works for **both virtual cars and real-car synchronization** on 100% of networks (`wss://` port 443: PC browsers, mobile 4G/5G, university Wi-Fi, and Android APK WebView).

---

## GDPR / DSGVO Compliance by Design

1. **Strict EU data residency:** Both Durable Object namespaces (`ROOM` and `LOBBY`) use `jurisdiction("eu")` so all room compute and in-memory state stay strictly inside the EU.
2. **Zero IP sharing between players:** Clients connect only to the Cloudflare Worker (never peer-to-peer). Other players never see your IP address. Cloudflare processes the IP address solely to deliver the encrypted HTTPS/WSS connection.
3. **Zero persistent personal data (RAM-only):** `new_sqlite_classes` is declared in `wrangler.jsonc` only because Cloudflare's Free plan requires SQLite-backed DO classes. The server **never writes any room or player data to SQLite or disk** (`storage.sql.exec` and `storage.put` are never called). All room state lives strictly in RAM (+ minimal ephemeral WebSocket attachments for hibernation, cleared on close) with an automatic 1-hour inactivity cleanup alarm.
4. **Zero IP reading, zero server logs, zero cookies:** The Worker never reads `CF-Connecting-IP` or `X-Forwarded-For`, disables Cloudflare observability (`"observability": { "enabled": false }`), sets no cookies, and rate-limits strictly per WebSocket connection in memory.
5. **Immediate deletion on host leave:** When the host leaves (or disconnects for more than 15 s without reconnecting), the room is immediately deleted from RAM and the public `LOBBY` index, all guests receive `raum_zu`, and all WebSockets are closed.
6. **Track photo (v1.9.31, optional):** In a printed-track room the host can share one small photo (JPEG re-encoded in the app, so no EXIF/GPS; max. 64,000 characters as data URL). `POST /rooms/<code>/foto` sets it (host only) or returns it (room members only). It is kept in RAM, is never part of broadcasts or the room list (these only carry a version number or a flag) and is deleted together with the room.

---

## Datenschutz / DSGVO (Deutsch)

- **EU-Standort:** Alle Raum- und Lobby-Instanzen laufen mit `jurisdiction("eu")` ausschliesslich in der EU.
- **Keine IP-Weitergabe:** Mitspieler sehen deine IP-Adresse nie; die Verbindung laeuft ausschliesslich verschluesselt ueber den Cloudflare-Worker.
- **Nur Arbeitsspeicher (RAM):** Keine Datenbank- oder Festplattenspeicherung von Raum- oder Spielerdaten, keine Server-Logs (`observability: false`), keine Cookies. Beim Verlassen des Hosts wird der Raum sofort geloescht (sonst spaetestens nach 1 Stunde Inaktivitaet).
- **Streckenfoto (v1.9.31, freiwillig):** Im Raum auf Ausdruck kann der Host ein kleines Foto der Strecke teilen (in der App neu kodiert, also ohne Aufnahmeort und Kameradaten). Nur Mitglieder des Raums koennen es abrufen, es liegt nur im RAM und wird mit dem Raum geloescht.

---

## Free-Tier Daily Quota Math ($0/month)

Cloudflare Workers Free plan includes **100,000 billable Durable Object requests/day** and **13,000 GB-s/day** duration:

- **WebSocket Hibernation 20:1 incoming billing:** 20 incoming WebSocket messages count as **1** billable request -> **2,000,000 incoming WS messages/day** free.
- **Outgoing broadcasts are FREE** (0 billable requests).
- **2 players driving virtually at 30 Hz:** ~60 incoming msgs/s = ~3 billable req/s -> **~9.2 hours/day** of non-stop racing on the Free tier.
- **2 players driving real cars at ~22 Hz (45 ms BLE cadence):** ~44 incoming msgs/s = ~2.2 billable req/s -> **~12.6 hours/day** of non-stop racing on the Free tier.
- **Idle lobbies hibernate at 0 GB-s/day** (only active rooms consume ~0.125 GB-s/s -> ~28.8 hours/day active room budget).
- If the daily Free-tier quota is ever exhausted (HTTP 429/503), OmegaSim automatically falls back to Google Apps Script.

---

## 2-Step Deploy

Prerequisites: free Cloudflare account (no credit card needed) and Node.js 18+.

```bash
cd tools/cf-multiplayer
npx wrangler login
npx wrangler deploy
```

Wrangler prints your live URL, e.g. `https://omegasim-mp.<your-subdomain>.workers.dev`.

1. Quick test without rebuilding OmegaSim: open **Options > Online > EU-Mehrspieler-Server URL** (`#on-cf-url`), paste your URL, and click **Testen**.
2. To make it the built-in default for all OmegaSim users: set `IM_CF_STANDARD_URL` in `src/97c-internet.js` and rebuild with `python tools/build.py`.

---

## Local Unit & GDPR Audit Tests

No Cloudflare login or npm install required:

```bash
node tools/cf-multiplayer/test_worker.mjs
```
