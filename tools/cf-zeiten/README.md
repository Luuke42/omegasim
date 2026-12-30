# OmegaSim Zeiten & Telemetrie (Cloudflare Worker + D1)

100 % API-kompatibler Ersatz für das Google Apps Script (`tools/challenges-apps-script.gs`) für:
- **Challenges** (echt & virtuell)
- **Community-Strecken & Zeiten**
- **Eigene Streckenzeiten** (echt & virtuell)
- **Telemetrie-Spuren & Online-Drivatare** (`?spurstrecke=`, `?spurliste=`, `?spur=`)
- **Studie** (`art: 'studie'`, `?studie=zusammenfassung`, `?studie=daten`)
- **Datenschutz (v2.1.39):** alle Zeitstempel werden tagesgenau anonymisiert (`YYYY-MM-DD` UTC, keine Uhrzeit)

Läuft komplett im kostenlosen **Cloudflare Workers + D1 Free Plan** (100.000 Requests/Tag, 5 GB SQLite-Speicher, keine Google-Echo-404s, volle CORS-Header).

## Verlustfreie Migration & Deployment in einem Befehl

```powershell
cd tools/cf-zeiten
.\deploy_and_migrate.ps1 -SwitchApp
```

Das Skript:
1. Prüft die Cloudflare-Anmeldung (`npx wrangler whoami` / startet `npx wrangler login` falls nötig).
2. Exportiert über `export_google_to_d1.mjs` **alle** historischen Datensätze aus dem bisherigen Google Apps Script (Challenges, Community-Strecken & Zeiten, echte & virtuelle Streckenzeiten, alle Drivatar-Spuren) inkl. Vollständigkeitsprüfung in `migration/backup_google_export.json` und ein idempotentes `migration/migration_from_google.sql`.
3. Legt die D1-Datenbank `omegasim-zeiten` (Region `weur`) an (falls noch nicht vorhanden) und trägt die `database_id` in `wrangler.jsonc` ein.
4. Spielt `schema.sql` und `migration_from_google.sql` auf Cloudflare D1 ein und deployt den Worker.
5. Verifiziert alle Zeilenzahlen live gegen das Google-Backup und stellt mit `-SwitchApp` anschließend `CH_STANDARD_URL` in `src/72-challenges.js` und `tools/challenges_sync.py` um (danach `python tools/build.py` ausführen).

## Nur Export & lokale End-to-End-Prüfung (ohne Cloudflare-Login)

```powershell
cd tools/cf-zeiten
node export_google_to_d1.mjs
node test_worker.mjs
```
