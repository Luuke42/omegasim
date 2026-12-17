# OmegaSim — Blender-Grafikplan (PC + Mobil, ohne Performance-Verlust)

Dieses Dokument ist ein eigenständiger Arbeitsplan für einen separaten PC mit **Blender** (empfohlen: Blender 4.2+ LTS mit Cycles CPU/GPU) und Zugang zum Repository **`Luuke42/omegasim`**.

> **Ziel:** Maximale visuelle Aufwertung (Plastizität, Tiefenwirkung, Licht-/Schatten-Realismus, hochwertige Gebäude, Bäume, Texturen und Fahrzeug-Shading) **ohne** die Framerate auf Mobilgeräten (Performance-Modus) oder PC (Quality / Ultra, inkl. 10 NPCs) zu verschlechtern — und bei gleichbleibender oder kleinerer App-/APK-Größe.

---

## 1. Harte Budgets & Grundregeln (nicht verhandelbar!)

Damit jede grafische Verbesserung garantiert schnell bleibt, gelten für alle Phasen folgende Grenzwerte:

| Kennzahl | Zielwert (Budget) | Begründung |
|---|---|---|
| **PC Ultra (10 NPCs, Hockenheim)** | `>= 58 FPS` (`<= 17 ms` Framezeit) | Aktuelle Baseline (v1.9.58): `59,9 FPS / 16,7 ms` |
| **Mobil / Performance-Modus** | `>= 45–60 FPS` | Keine neuen teuren Fragment-Shader-Pässe im Performance-Profil |
| **Draw-Calls pro Fahrzeug / Szene** | `<=` bisherige Teile-Anzahl (`teile.length`) | Materialien weiterhin nach Textur/Shader gruppieren, **nicht** in Dutzende Einzel-Meshes zerlegen |
| **APK- / Repo-Größenzuwachs** | `<= +5 MB` netto (Ziel: **kleiner als heute**!) | Hockenheim-Decimation + WebP spart ca. `2–3 MB`, High-Poly-Auto-Bereinigung bis zu `30+ MB` |
| **Ecken je Teil (`teil`)** | `<= 65.535` Vertices (`uint16`-Indizes) | Festes Limit des binären Mesh-Formats (`<H`) |
| **Rechte / Lizenzen** | 100 % selbst erstellt / CC0 / sauber dokumentiert | **Keine** geschützten Marken-/Sponsorenlogos auf Strecken/Banden/Gebäuden |

### Goldene Performance-Regel für Blender → WebGL
**Realismus vorrechnen (Cycles-Baking), nicht zur Laufzeit bezahlen!**
- Statt teurer Echtzeit-Schatten, SSR oder höherer Polygonzahlen auf Mobilgeräten backen wir **Ambient Occlusion (AO)**, **Cavity/Schmutzkanten**, **sanftes Himmelslicht (Hemisphere-Bake)** und **Material-Mikrodetails (Albedo + Normal/Roughness)** in Blender Cycles direkt in kompakte **WebP-Texturen** (und für Performance-Meshes direkt in saubere Geometrie + gewichtete Normalen).
- **Profil-Trennung konsequent nutzen:**
  - `Performance` (Mobil + schwache PCs): nutzt `auto_perf.bin` (`k16`, 14 Byte/Ecke), `szene.bin` Teile mit `stufe: "p"`, kompakte Albedo-WebP (keine teuren Normal-/Parallax-Lookups).
  - `Quality` / `Ultra` (PC): nutzt `auto.bin`, `szene.bin` Teile mit `stufe: "p"` + `"q"`, optionale Normal-/Roughness-Karten und feinere Deko-LODs.

---

## 2. Ist-Zustand & Dateiformate im Repo (Stand v1.9.58)

### Bestandsaufnahme der Assets
- **Fahrzeuge (`img/autos/`, 26 Modelle, gesamt `92,1 MB`):**
  - **11 High-Poly-Modelle (bereits mit `auto_perf.bin`, zusammen `86,0 MB`):**
    `amggt` (250k Tris / 10,3 MB), `audirs5` (107k / 5,0 MB), `caravelle` (280k / 7,9 MB), `formel26` (167k / 5,7 MB), `fusca` (340k / 9,4 MB), `gt3` (280k / 10,4 MB), `kaefer` (213k / 7,0 MB), `mc12gt1` (113k / 4,6 MB), `mustanggt3` (156k / 6,7 MB), `p992gt3r` (233k / 10,4 MB), `spider` (197k / 8,5 MB).
  - **15 Low-Poly-/LibreCorsa-Modelle (ohne `auto_perf.bin`, `3k–13k` Tris, zusammen `6,1 MB`):**
    `archerr9` (6,9k), `boxer96` (6,0k), `carson96` (10,8k), `cavallo360` (5,6k), `fmccentre04` (6,2k), `fmcgt4` (4,9k), `kongei` (9,3k), `lynx220` (6,0k), `morley900` (5,4k), `nsx` (4,3k), `rcflug` (1,1k), `saxxon` (6,5k), `spirit300` (4,3k), `v5r` (12,9k), `vortexgt` (3,1k).
- **Echte Rennstrecken (`img/strecken/`, gesamt `7,9 MB`):**
  - `hockenheim`: `szene.bin = 3,76 MB`, **109.663 Tris (Q) / 30.544 Tris (P)**, **22 alte `.jpg`/`.png`-Texturen** → **größter Hebel für Optik UND Performance!**
  - `nordschleife`: `szene.bin = 701 KB`, `7.533 Tris (Q) / 2.556 Tris (P)`, 8 Texturen.
  - `zolder`: `szene.bin = 363 KB`, `3.121 Tris (Q) / 2.584 Tris (P)`, 9 Texturen.
  - `sachsenring`: `szene.bin = 305 KB`, `2.477 Tris (Q) / 2.127 Tris (P)`, 9 Texturen.
  - `meppen`: `szene.bin = 199 KB`, `1.794 Tris (Q) / 1.230 Tris (P)`, 6 Texturen.
- **Geteilte Strecken-/Gebäude-Texturen (`img/tex/`, `0,45 MB`):**
  13 nahtlose `512×512` WebP-Karten: `asphalt`, `beton`, `eiche`, `kies`, `rasen`, `stein`, `b_dach`, `b_dachrot`, `b_fassade`, `b_glas`, `b_pit`, `b_tribuene`, `b_ziegel`.
- **Deko-Meshes (`img/deko/`, `0,92 MB`):**
  `reifen` (149 KB), `stadion` (709 KB), `tanksaeule` (84 KB).

### Exakte OmegaSim-Binärformate (für Blender-Python-Skripte)
1. **Koordinatensystem (App-Welt):** `+X` links, `+Y` oben, `+Z` vorn (siehe `tools/blend_to_vf.py`: Blender `(tx, ty, tz)` mit Nase `+Y`, Oben `+Z` → App `(tx, tz, ty)`).
2. **Fahrzeuge (`auto.bin` + `auto.json` / `auto_perf.bin` + `auto_perf.json`):**
   - `auto.bin` (`schritt: 32`): `ecken` Vertices als `<8f` (`px, py, pz, nx, ny, nz, u, v`), danach ab Byte `indexAb = ecken * 32` insgesamt `indizes` `uint16`-Indizes (`<H`). Referenz: `tools/mc12_auto.py`, `tools/glb_auto.py`.
   - `auto_perf.bin`: kompaktes `k16`-Format (14 Byte/Ecke), wird für die APK verwendet! Zum Bearbeiten/Erzeugen immer `python tools/bin_kompakt.py <ordner> --zurueck` (entpacken) bzw. `python tools/bin_kompakt.py <ordner>` (packen) verwenden.
   - `auto.json` Metadaten (`lichter`, `haube`, `physik`, `schatten`, `name`, `kennung`, ...) **unbedingt beibehalten** — nur Geometrie-Felder (`ecken`, `indizes`, `indexAb`, `teile`) aktualisieren!
3. **Streckenszenerie (`img/strecken/<name>/szene.bin` + `szene.json`):**
   - `szene.bin`: `<8f` (`px, py, pz, nx, ny, nz, u, v`, Maßstab `Meter / 100`, die App skaliert beim Rendern mit `* 100`), gefolgt von `<H` `uint16`-Indizes.
   - `szene.json`: `teile[]` mit `stufe: "p"` (immer sichtbar: Performance + Quality + Ultra) oder `stufe: "q"` (nur Quality + Ultra), `tex` als Index in `texturen[]`.
   - `texturen[]` unterstützt direkte gemeinsame Pfade wie `"img/tex/b_fassade.webp"` mit `wdh: true` (Wiederholungskachelung) sowie streckenspezifische gebackene WebP-Atlanten im jeweiligen `img/strecken/<name>/`-Ordner. Referenz: `tools/strecken/gebaeude_texturieren.py` und `src/60d3-echt-strecke.js`.
4. **Build & Service-Worker:**
   - Nach jeder Änderung an `src/`, `img/tex/`, `img/autos/` oder `img/strecken/` **`python tools/build.py`** ausführen! Das Script aktualisiert `index.html`, `sw.js`, `app-update.json` und prüft Syntax, Klammern, IDs und Verweise.

---

## 3. Priorisierte Arbeitsphasen (Schritt für Schritt)

Jede Phase ist in sich abgeschlossen und liefert ein messbares Ergebnis. **Nach jeder Phase testen und separat committen!**

### Phase 0 — Blender-Werkzeugkasten (Import/Export-Brücke)
Bevor Assets bearbeitet werden, lege einmalig 2 wiederverwendbare Skripte unter `tools/blender/` an (werden später mit zurück auf `btsr` übernommen):
1. `tools/blender/szene_io.py` — verlustfreier Importer & Exporter `szene.bin` + `szene.json` ↔ Blender-Szene (erhält `stufe: "p"/"q"`, Material-/Texturnamen, UVs, Maßstab `* 100` / `/ 100`).
2. `tools/blender/auto_io.py` — verlustfreier Importer & Exporter `auto.bin` + `auto.json` ↔ Blender-Szene (erhält Teile-Reihenfolge, Glas-/Leuchten-/Rad-Zuordnung, UVs, prüft `<= 65.535` Vertices je Teil).

> **Tipp für Automatisierung:** Alle folgenden Phasen lassen sich als Headless-Skripte via `blender --background --python tools/blender/<script>.py` reproduzierbar ausführen (und bei Bedarf in der Blender-GUI nachjustieren).

---

### Phase 1 — Hockenheimring-Szenerie-Overhaul (`img/strecken/hockenheim/`) ★ Höchster Gesamtnutzen
Aktuell verbraucht Hockenheim allein **3,76 MB**, **109.663 Tris** und **22 alte JPG/PNG-Dateien**, wirkt aber an vielen Kanten noch flach/kastenförmig.

**Aufgaben in Blender:**
1. `img/strecken/hockenheim/szene.bin` mit `szene_io.py` in Blender importieren.
2. **Geometrie aufräumen & gezielt ausdünnen:**
   - Überflüssige Innenflächen, doppelte Vertices (`Merge by Distance`), unsichtbare Rückseiten und über-tesselierte Details reduzieren.
   - Zielbudget: **`~38.000–45.000 Tris` (Quality/Ultra)** und **`~15.000–20.000 Tris` (Performance `stufe: "p"`)** — über **55 % weniger Dreiecke!**
3. **Architektur-Plastizität & Cycles-AO-Bake:**
   - Haupttribüne, Südtribüne (Motodrom), Mercedes-Tribüne, Boxengebäude und Race-Control-Tower: saubere Dachüberstände, Stützen und abgesetzte Brüstungen (mit sehr wenigen Tris), dazu **Cycles Ambient Occlusion + sanftes Sky-Light** (128 Samples, Denoise) in **1–2 gemeinsame WebP-Atlanten** (z. B. `1024×1024` WebP q85) oder direkt als multiplizierte AO-Kontaktschatten in die Gebäudetexturen backen.
   - Bodenkontakt-Schatten unter Tribünen und Boxenmauer berücksichtigen (keine schwebende Optik!).
4. **Textur-Modernisierung:**
   - Alle 22 alten `.jpg`/`.png` in `img/strecken/hockenheim/` auf saubere `.webp` (q82–86, max. `512×512` für Kacheln, max. `1024×1024` für gebackene Hero-Atlanten) umstellen und ungenutzte Dateien entfernen.
5. **Sicht- & Höhenprüfung:**
   - Sicherstellen, dass **kein** Gebäude oder Sockel in Fahrbahn oder Boxengasse ragt (inkl. der neuen Beton-Boxengasse aus v1.9.58!).

**Erwartetes Ergebnis:** Deutlich realistischeres Motodrom & Start/Ziel mit echten Kontaktschatten, ca. **−1,8 bis −2,5 MB** kleiner und spürbar schnellere GPU-Zeit auf PC & Mobil.

---

### Phase 2 — Cycles-gebackene Textur-Bibliothek (`img/tex/*.webp`) + optionale Ultra-Normalmaps
Alle echten Rennstrecken und der virtuelle Boden teilen sich `img/tex/*.webp` — jede Verbesserung hier wertet **das gesamte Spiel** auf, bei minimalen Bytes!

**Aufgaben in Blender:**
1. Für jede Schlüsseltextur ein kleines kachelbares 3D-Diorama (orthografische Kamera, `Array`-Tiling für 100 % nahtlose Ränder, **kein** sichtbares Kachelmuster!) bauen und in **Cycles** auf `512×512` (Albedo WebP q85) baken:
   - `asphalt.webp`: feines Mineral-Aggregat mit subtilen Gummiabrieb-Mikrovariationen (keine groben Flecken, die Kachelung verraten!).
   - `beton.webp`: gebürsteter Boxengassen-Beton mit feinen Dehnungsfugen und dezenter AO in den Fugen.
   - `kies.webp`: echte 3D-Kiesbett-Rillen (geharkter Motorsport-Schotter) mit feiner Selbstverschattung — wirkt um Welten echter als Rauschen!
   - `rasen.webp`: 3D-Grashalme + Erd-Untergrund orthografisch gerendert, farblich harmonisch, völlig nahtlos ohne Linien/Streifen.
   - `b_pit.webp`, `b_tribuene.webp`, `b_fassade.webp`, `b_glas.webp`, `b_ziegel.webp`, `b_dach.webp`, `b_dachrot.webp`: echte 3D-Modellierung von Rolltoren, Sitzreihen, Fassadenfugen, Fensterrahmen-Tiefe und Dachziegeln mit Cycles-AO in den Vertiefungen!
2. **Optional für Ultra (PC):**
   - Passende `512×512` Tangent-Space-Normalmaps (`*_n.webp`) für `asphalt`, `kies`, `beton`, `b_tribuene`, `b_pit` baken (`<= 30 KB` pro Datei) und in `src/60m-material.js` **ausschließlich im Ultra-Modus** einbinden (Quality/Performance laden sie gar nicht → **0 % Performance-Verlust auf Mobil**).
3. **Größen-Check:** Gesamter Ordner `img/tex/` bleibt unter `<= 1,0 MB`.

---

### Phase 3 — Fotorealistische Low-Poly-Bäume & Strecken-Deko (`img/deko/` + Baum-Rendering)
Bäume und Reifenstapel sind permanent im Sichtfeld (besonders Nordschleife, Zolder, Sachsenring).

**Aufgaben in Blender:**
1. **Botanische Baum-Karten & Low-Poly-Kronen (Cycles-Render):**
   - In Blender 2–3 glaubwürdige Baum-Archetypen modellieren (Eifel-Fichte/Nadelbaum, dichter europäischer Laubbaum, kleiner Strauch) und in Cycles als **vorgeschattete, transparente WebP-Karten** (`256×256` / `512×512` RGBA WebP mit sanftem Lichtverlauf von oben nach unten + interner AO) rendern.
   - Als gekreuzte Low-Poly-Foliage-Cluster (z. B. 6–10 Quads = `12–20 Tris` pro Baum statt massiver Kegel-Meshes) exportieren bzw. in `src/60k-deko.js` / `src/60d-virtuell.js` als instanzierte Geometrie einbinden (weiterhin **1 Draw-Call** via Instancing!).
   - **Alpha-Test (`alphaTest: 0.45`) statt Alpha-Blending** verwenden, damit keine Sortier-Artefakte und kein Overdraw-Stau auf Mobil entstehen!
2. **Deko-Meshes (`img/deko/`):**
   - `reifen` (Reifenstapel): sauberes Profil + Cycles-AO zwischen den Reifenlagen (Kontaktschatten zwischen Reifen und am Boden), Ziel `<= 150 KB`.
   - `tanksaeule` / Boxen-Equipment: scharfe Bevels + Cycles-AO, Ziel `<= 100 KB`.
   - Optional 1–2 leichte Motorsport-Props für Boxenmauer/Streckenrand (Startampel-Gantry-Details, Streckenposten-Häuschen mit `stufe: "q"`), instanziiert gerendert.

---

### Phase 4 — Hero-Landmarks & Cycles-AO für Zolder, Sachsenring, Meppen & Nordschleife
Alle 4 weiteren echten Strecken sind heute extrem leicht (`199–701 KB`, `1,8k–7,5k Tris`), haben also viel gestalterischen Spielraum im Budget!

**Ziel pro Strecke:** Gesamt `<= 12.000 Tris (Q)` / `<= 5.000 Tris (P)`, je Strecke `<= 900 KB`:
- **Zolder (`img/strecken/zolder/`):**
  - Boxengebäude mit echter Garagentiefe (zurückgesetzte Rolltore + Dachüberstand), VIP-Tower an Start/Ziel mit Glas-Spiegelung und Rahmenprofilen, Fußgängerbrücke mit sauberem Fachwerk, Cycles-AO auf allen Kontaktkanten.
- **Sachsenring (`img/strecken/sachsenring/`):**
  - Markanter Start-Ziel-Turm, charakteristische blaue Fußgängerbrücke (Fachwerk-Silhouette), Tribünen entlang Start/Ziel und Omega-Senke mit abgestuften Sitzblöcken + Cycles-AO.
- **Meppen (`img/strecken/meppen/`):**
  - Ikonischer Kühlturm (hyperbolische Form mit sauberen V-Stützen unten + gebackener Beton-Verwitterung/AO) und Kraftwerks-Hallenblock mit markanter Industrie-Silhouette.
- **Nordschleife (`img/strecken/nordschleife/`):**
  - Burg Nürburg als wiedererkennbare Low-Poly-Silhouette auf dem Hügel, T13-Tribüne, Breidscheid-Brücke und Döttinger-Höhe-Gantry mit gebackener AO und sauberem Terrain-Anschluss (keine schwebenden Sockel auf steilen Hängen!).

---

### Phase 5 — Fahrzeug-Optik & High-Poly-Diät (`img/autos/`)
Hier steckt der größte **Speicher- und VRAM-Gewinn** (aktuell `92,1 MB`) plus ein enormer **Shading-Sprung** für alle 26 Autos!

**Aufgaben in Blender:**
1. **Die 11 High-Poly-Autos (heute `107k–340k Tris`, `86 MB`):**
   - Import mit `auto_io.py`.
   - **Intelligente Bereinigung ohne sichtbaren Qualitätsverlust:**
     - Unsichtbare Innenraum-/Unterboden-Polygone entfernen.
     - Flache Flächen sanft per Blender `Decimate` (mit Delimit: `UV`, `Seam`, `Sharp`!) vereinfachen, Rundungen (Radläufe, Dachlinie, Spoiler) hochauflösend behalten.
     - **`Weighted Normal` Modifier** (Keep Sharp) auf Karosserieteile anwenden → spiegelglatte Lack-Reflexionen ohne Facetten oder Dellen!
     - Ziel `auto.bin`: **`65.000–95.000 Tris`** (sieht dank Weighted Normals *besser* aus als 280k Roh-Tris, spart ca. `35–45 MB`!).
     - Saubere `auto_perf.bin` (`18.000–28.000 Tris`) direkt aus Blender mit UV-erhaltendem Decimate + Weighted Normals (viel sauberere Lackierungen/Decals als automatischer Kantenkollaps!) und danach mit `python tools/bin_kompakt.py <ordner>` in `k16` packen.
2. **Die 15 Low-Poly-/LibreCorsa-Autos (heute `3k–13k Tris`, ohne `auto_perf.bin`):**
   - Karosserie-Normalen in Blender glätten (`Auto Smooth` / `Weighted Normal` + sauber markierte Sharp Edges an Türfugen, Fensterrahmen, Diffusor, Spoiler).
   - **Cycles-AO & Cavity in die Karosserie-Textur (bzw. getrennte Schatten-Ebene) baken:** Radkästen, Türspalte, Lufteinlässe, Kühlergrill und Diffusor bekommen echte Tiefe — bei **0 zusätzlichen Dreiecken**!
   - Optional: Scheiben-Reflexions-Finish und Scheinwerfer-Reflektortiefe prüfen (Standard: dunkle realistische Rennscheiben, Option für transparente Scheiben in der App bleibt erhalten).
3. **Unterboden-Kontaktschatten (`schatten`):**
   - Prüfen, ob weiche, fahrzeugspezifische Cycles-Boden-AO-Schatten (1 Quad unter dem Auto, weicher Verlauf) die Straßenhaftung optisch noch realistischer machen — praktisch 0 GPU-Kosten!

---

### Phase 6 — Lichtstimmung, Skybox & Feinschliff (`src/60g-ultra.js`, `src/60m-material.js`) — optional
Nur falls nach Phasen 1–5 noch Zeit und Budget vorhanden sind:
- In Blender eine realistische **360°-HDRI-/Equirectangular-Tageslicht-Skybox** (klarer Renntag mit realistischen Kumuluswolken im DTM-Race-Driver-3-Stil, sanfter Horizontdunst) als kompakte `1024×512` oder `2048×1024` WebP (`<= 180 KB`) rendern, die gleichzeitig als konsistente Umgebungs-Reflexion für Lack und Asphalt dient.
- Lichtfarben (Sonnenlicht + Himmels-Hemisphere + Nebelfarbe) exakt auf diese Skybox abstimmen.

---

## 4. Verifikation & Qualitäts-Gates (auf dem Blender-PC vor jedem Push)

Vor jedem Commit/Push auf `Luuke42/omegasim` bitte folgende Prüfungen durchführen:

1. **App bauen & statische Checks:**
   ```bash
   python tools/build.py
   ```
   Muss mit **0 Fehlern** durchlaufen (aktualisiert auch `index.html`, `sw.js`, `app-update.json`).
2. **Binärformat- & Größen-Audit:**
   - Alle `auto_perf.bin` mit `python tools/bin_kompakt.py` gepackt (`format: "k16"`).
   - Kein einzelnes Teil (`teil`) hat `> 65.535` Vertices.
   - Gesamtgröße von `img/` im Vergleich zum Ausgangsstand (`~101,4 MB`) dokumentieren (Ziel: kleiner oder maximal `+5 MB`).
3. **Sicht- & FPS-Test im Browser (Chrome/Edge):**
   - Hockenheimring mit **10 NPCs** im Modus **Ultra** (`>= 58 FPS`) und **Performance** (`>= 60 FPS` am PC, flüssig im mobilen DevTools-Viewport).
   - Alle 5 echten Strecken (Hockenheim, Zolder, Sachsenring, Meppen, Nordschleife) kurz anfahren:
     - Keine flackernden Flächen (Z-Fighting), keine Lücken unter Gebäuden, keine Texturen mit harten Kachelkanten.
     - **Kein** Objekt/Baum/Gebäude auf Fahrbahn oder Boxengasse.
     - Autos (inkl. 2 High-Poly wie `audirs5`/`p992gt3r` und 2 Low-Poly wie `carson96`/`v5r`) im Modus **Performance**, **Quality** und **Ultra** prüfen (Lackierung verzerrungsfrei, Glas/Lichter korrekt, Räder rund).
4. **Temporäre Dateien sauber halten:**
   - Keine riesigen `.blend`-Rohdateien (Multi-100-MB) oder Test-Screenshots ins Git committen! (Blender-Skripte unter `tools/blender/*.py` dagegen **sehr gern** committen, damit alles reproduzierbar bleibt.)

---

## 5. Git-Workflow: Blender-PC ↔ `Luuke42/omegasim` ↔ `LukasRoeseler/btsr`

### Auf dem Blender-PC (Einrichtung & Arbeiten)
1. **Repository klonen / aktualisieren:**
   ```bash
   git clone https://github.com/Luuke42/omegasim.git
   cd omegasim
   git checkout -b blender-grafik
   ```
   *(Ein eigener Branch `blender-grafik` ist am saubersten — alternativ geht auch direkt `main` auf `Luuke42/omegasim`, solange die geschützten Dateien unten unberührt bleiben.)*
2. **Diese 3 Mirror-Dateien auf `Luuke42/omegasim` NICHT anfassen:**
   - `README.md`
   - `.github/workflows/release.yml`
   - `apk/OmegaSim.apk`
3. **Pro abgeschlossener Phase committen & pushen:**
   ```bash
   python tools/build.py
   git status
   git add tools/blender img src index.html sw.js app-update.json
   git commit -m "grafik(phase 1): Hockenheim Szenerie Decimate + Cycles-AO + WebP"
   git push -u origin blender-grafik
   ```
   *(Keine `v*`-Tags auf `Luuke42/omegasim` pushen — Tags lösen dort automatisch ein APK-Release mit der bestehenden APK aus!)*

### Rück-Integration auf den Haupt-PC (`LukasRoeseler/btsr`)
Sobald du auf dem Blender-PC fertig bist und gepusht hast, sag mir hier einfach Bescheid (mit Branch-Name, z. B. `blender-grafik` oder `main`). Ich übernehme dann hier komplett automatisch:
1. `git fetch omegasim` (holt alle Commits von `Luuke42/omegasim`).
2. Sauberes Übernehmen aller geänderten Assets, Skripte und `src/`-Änderungen auf `btsr` `main` (**ohne** `README.md`, `release.yml` oder `apk/OmegaSim.apk` aus dem Mirror zu übernehmen).
3. Vollständige Prüfung mit `python tools/build.py`, der kompletten Selbsttest-Suite (`selftest_head.py`, inkl. Kollisions-, Strecken- und FPS-Tests) und Sichtprüfung im Browser.
4. Sauberer Versions-Bump (ab Montag, 21.12.2026 im neuen Format `2.0`, `2.1`, ...), Push + APK-Build auf `LukasRoeseler/btsr` und danach vollständiger Release-Sync inklusive neuer APK zurück auf `Luuke42/omegasim`.
