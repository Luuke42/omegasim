# OmegaSim Zeiten & Telemetrie — Cloudflare Worker + D1

100 % API-kompatibler Ersatz für das Google Apps Script (`tools/challenges-apps-script.gs`) für:
- **Challenges** (echt & virtuell)
- **Community-Strecken & Zeiten**
- **Eigene Streckenzeiten** (echt & virtuell)
- **Telemetrie-Spuren & Online-Drivatare** (`?spurstrecke=`, `?spurliste=`, `?spur=`)

Läuft komplett im kostenlosen **Cloudflare Workers + D1 Free Plan** (100.000 Requests/Tag, 5 GB SQLite-Speicher, keine Google-Echo-404s, volle CORS-Header).

## Deployment in 3 Schritten

```powershell
cd tools/cf-zeiten
npx wrangler login
npx wrangler d1 create omegasim-zeiten
```

1. Die ausgegebene `database_id` in `wrangler.jsonc` eintragen.
2. Schema einspielen und Worker deployen:

```powershell
npx wrangler d1 execute omegasim-zeiten --remote --file=schema.sql
npx wrangler deploy
```

3. Die ausgegebene URL (`https://omegasim-zeiten.<dein-konto>.workers.dev`) in OmegaSim unter **Optionen > Online > Adresse der Web-App** eintragen (oder in `src/72-challenges.js` als `CH_STANDARD_URL` übernehmen).

## Lokaler Unit-Test

```powershell
node test_worker.mjs
```
