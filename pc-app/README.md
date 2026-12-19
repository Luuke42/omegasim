# OmegaSim Hybride PC-App (Godot 4.8 Vulkan Forward+ & OpenXR VR)

Die hybride PC-App teilt sich **Codebasis, Physik, Rallye-Logik, Bluetooth, Online-Multiplayer und alle Assets** mit der Web-App und der Android-APK im selben Repository.

## Aufbau
- `godot/` - Natives Godot-4.8-Vulkan-Forward+-Projekt mit:
  - **PBR-Rallye-Terrain-Shader** (`shaders/rallye_terrain.gdshader`) mit echten OmegaSim-Texturen & Normalmaps (`asphalt`, `kies`, `rasen`, `beton`), dynamischer Regen-Nässe, Pfützen, Felswänden an steilen Hängen und Schneeglitzer.
  - **Dichter 3D-Vegetation** (`MultiMeshInstance3D` Fichten, Laubbäume mit Wind-Shader `foliage_wind.gdshader`, Felsen, Leitpfosten, Schneepfähle, Kurven-Chevrons).
  - **GPU-Partikel & Licht:** 4-Rad-Staub/Matsch/Schnee/Gischt, 3D-Regen & Schnee, 4096-px-Schatten, ACES Filmic Tonemapping, HDR Glow, SSAO, SSIL, SSR, volumetrischer Nebel und optional SDFGI (Cinematic).
  - **OpenXR VR** (`scripts/vr_controller.gd`): Cockpit (mit Horizont-Sperre gegen Motion Sickness), Verfolger VR, Zuschauer VR sowie 3D-Cockpit-HUD (Tempo, Gang, Drehzahl, Rallye-Pacenote).
  - **Lokaler Web-Server (`127.0.0.1:8990`)** + **Loopback-WebSocket-Bridge (`127.0.0.1:8991`)** + **Delta-Auto-Updater** über dieselbe `app-update.json` wie die Android-APK.
- `dist/web/` (lokal erzeugt, gitignored) - gebündelte Web-Assets inkl. voller High-Poly-`auto.bin`-Modelle (`python tools/pc_dist.py`).
- `build/` (lokal erzeugt, gitignored) - exportiertes Windows-Release.

## Steuerung in der PC-App
- `U` - OmegaSim-UI im Edge/Chrome-App-Modus öffnen (`?pc_bridge=ws://127.0.0.1:8991`)
- `F8` - VR-Sitzposition neu zentrieren
- `F9` - OpenXR-VR ein-/ausschalten
- `F10` - Grafikprofil wechseln (`Hoch`, `Ultra`, `Cinematic`, `VR 90Hz`)
- `F11` - Vollbild
- `C` - Kamera wechseln (in VR: Cockpit / Verfolger VR / Zuschauer VR)

## Release bauen
Die Workflow-Vorlage liegt unter `pc-app/pc-release.workflow.yml` (kann mit `workflow`-Scope oder über die GitHub-Weboberfläche nach `.github/workflows/pc.yml` kopiert werden). Ein Tag `pc-v<Version>` (oder manueller Start des Workflows `PC-App` in GitHub Actions) baut und veröffentlicht `OmegaSim-PC-<Version>-win64.zip` sowie das feste Rolling-Release `pc-latest/OmegaSim-PC-win64.zip` mit `make_latest: false`, sodass das Android-Release `apk-v*` (`releases/latest/download/OmegaSim.apk`) unberührt bleibt.

## Lokal testen
```powershell
godot --headless --xr-mode off --path pc-app/godot --script res://tests/test_headless.gd
```
