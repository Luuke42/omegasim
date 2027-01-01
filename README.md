# OmegaSim

**The open-source racing simulation for real Bluetooth (Carrera Hybrid) cars and virtual 3D racing.**

[![APK downloads](https://img.shields.io/github/downloads/Luuke42/omegasim/total?label=APK%20downloads&color=00a8e8)](https://github.com/Luuke42/omegasim/releases)
[![Latest Release](https://img.shields.io/github/v/release/Luuke42/omegasim?label=Latest%20APK&color=2ea44f)](https://github.com/Luuke42/omegasim/releases/latest)
[![Play Online](https://img.shields.io/badge/Play%20Online-luuke42.github.io%2Fomegasim-0a84ff)](https://luuke42.github.io/omegasim/)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)

---

### Quick Start

- **Play directly in your browser (PC, Mobile & VR):** [**https://luuke42.github.io/omegasim/**](https://luuke42.github.io/omegasim/)
- **Download the Android App (APK):** [**Latest Release**](https://github.com/Luuke42/omegasim/releases/latest) · [**Direct APK Download (`OmegaSim.apk`)**](https://github.com/Luuke42/omegasim/releases/latest/download/OmegaSim.apk)
  - Open the downloaded APK on your Android device and install it. Subsequent web-layer updates arrive automatically inside the app (only Android-layer changes require a new APK).

---

### Real & Virtual Racing

| Real Bluetooth Racing (from the OmegaSim Trailer) | Virtual 3D Racing (WebGL 2 Ultra · Limburg Circuit) |
| :---: | :---: |
| ![Real Carrera Hybrid racing with OmegaSim start lights](docs/screenshot-real.jpg) | ![Virtual 3D Ultra racing on Limburg Circuit in OmegaSim](docs/screenshot-virtual.jpg) |

**Highlights**
- **Real Bluetooth Cars:** Control real Carrera Hybrid vehicles with scientific vehicle physics, tire temperatures & wear, fuel/pit-stop strategies, live telemetry, AI NPC opponents, cross-track Drivatars, and gamepad / touch / keyboard controls.
- **Virtual 3D & VR Racing:** WebGL 2 PBR & AgX HDR rendering with real-time reflections, dynamic weather & rain, 60+ cars, motorcycles, motocross & RC aircraft, authentic circuits (Limburg Circuit, Hardtwaldring, Eifelschleife, Erzgebirgsring, Emslandring, InDeQ-Ring, Infinite Rally & MX Compound), local split-screen, and online multiplayer.
- **Live Physics Engine Audio:** Real-time AudioWorklet cylinder gas-dynamics synthesizer inspired by `engine-sim`, paired with spatial track, weather, gravel, tire & pit-stop soundscapes.

---

### Contributors

- [**Luuke42**](https://github.com/Luuke42) — Project lead, physics engine, AudioWorklet engine synthesis, WebGL 2 / WebXR renderer, AI/Drivatar systems, online multiplayer, Android & PC apps
- [**gnen54**](https://github.com/gnen54) ([OmegaSim CAD](https://github.com/gnen54/omegasim-cad)) — 3D CAD car models, track conversions (InDeQ-Ring / Törnerschleife / InDeQ Gravel Park), print mats, trackside architecture, pit signals & vehicle audio adaptations

---

### Credits & Licenses

The source code of OmegaSim is licensed under **GNU AGPL-3.0-or-later** (see [`LICENSE`](LICENSE)). Bundled third-party 3D models, tracks, sounds, and geodata carry their respective open licenses (full details in [`img/autos/*/LIZENZ.txt`](img/autos), [`img/strecken/LIZENZ.txt`](img/strecken/LIZENZ.txt), and [`audio/CREDITS.md`](audio/CREDITS.md)):

#### Engine Audio, Soundscapes & Voices
- **[engine-sim](https://github.com/ange-yaghi/engine-sim)** by Ange Yaghi (`AngeTheGreat`) — MIT License (gas-dynamics inspiration for `src/80f-motor-synth.js` and exhaust impulse responses from `es/sound-library`)
- **[Speed Dreams 2.4](https://www.speed-dreams.net)** — Free Art License 1.3 & GPL-2.0-or-later (engine loops, backfire & vehicle data) plus CC0 Freesound samples curated by June Ravenmoon (`Heigh-hoo`, `kevp888`, `Ears68`, `cr4sht3st`, `cheesepuff`, `Bidone`, `SuperSouper`, `Feedbackdesignz`, `BehanSean`, `fiezewarthog`)
- **USC School of Cinematic Arts Sound Effects Libraries** (via [archive.org](https://archive.org), CC0 1.0 Public Domain) — *Sunset Editorial Sound Effects Library (SSE)*, *USC Optical Sound Effects Library (Gold Tape & Red Library)* for pit stops, crashes, surfaces, weather, nature, tires, brakes & aircraft
- **[VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE)** by Versilian Studios / Sam Gossner (CC0 1.0) — victory & finish fanfares
- **[Supertonic 3](https://huggingface.co/Supertone/supertonic-3)** by Supertone Inc. (BigScience Open RAIL-M) — computer-generated race engineer, track announcer, rally co-driver & tutorial voices
- **Pixabay** (Pixabay Content License) — impact wrench (*Jun Su / soundeffectsparty*), track ambience (*fjc_media*), horn effects (*freesound_community*), Corvette sample (*astonmartinvantagev12*)

#### Circuits & Geodata
- **[OpenStreetMap contributors](https://www.openstreetmap.org/copyright)** (ODbL 1.0) — Limburg Circuit, Erzgebirgsring, Emslandring & Eifelschleife track geometry & scenery footprints
- **EU-DEM v1.1 (Copernicus)** via [Open Topo Data](https://www.opentopodata.org) — real-world circuit elevation data
- **Hardtwaldring** — base 3D geometry from [*SidewalkNZ track model*](https://sketchfab.com/3d-models/hockenheimring-baaf504a7b8b4a2aa04e0fde5d6f9866) by [SidewalkNZ](https://sketchfab.com/SidewalkNZ) (Sketchfab, CC BY 4.0)
- **Törnerschleife 2.0 / V3 & InDeQ-Ring** — track layout & print mat by [Driftstrecken.de](https://driftstrecken.de) / Ingo Törner (used with written permission); DXF conversion, banking, 3D structures & **InDeQ Gravel Park** by [Gnen54](https://github.com/gnen54/omegasim-cad)

#### Vehicles & 3D Assets
- **[Gnen54 (OmegaSim CAD)](https://github.com/gnen54/omegasim-cad)** — original VW Käfer & VW Fusca 1500 Oettinger CAD models (CC BY 4.0) and Carrera HYBRID 1:50 builds (Porsche 911 GT3, Mercedes-AMG GT, VW Caravelle, Baja-Käfer, Spider NG1)
- **Vehicle World (Revantika)** — base 1:24 bodies for Porsche 911 GT3, Mercedes-AMG GT, VW Caravelle & Baja-Käfer (used with permission)
- **Sturmkind / MODIplay Racing & Thomas Strobel (FREAKPALACE Customs)** — MODIplay MP-1 Spider base geometry
- **[Speed Dreams 2.4](https://www.speed-dreams.net)** (Free Art License 1.3 / GPL-2.0-or-later) — Vulture V5.R, Lynx 220, FMC GT4, Boxer 96, Boxer 96 Carson Tuners Edition, Cavallo 360, Murasama NSX, Spirit 300, Archer R-9, Morley R900, Vortex GT, Kongei KK8S (base model by Alex P / ANP, CC BY), FMC Centre RS1 & Saxxon Hatcho RS2
- **Sketchfab 3D Artists** (full per-asset attribution and modification notes in `img/autos/*/LIZENZ.txt`):
  - [supercarmodels](https://sketchfab.com/supercarmodels) — *1965-2002 Rally Cars* (17 rally cars, CC BY 4.0)
  - [Dave Love (`Tyler_Dave`)](https://sketchfab.com/Tyler_Dave) — *2019 Audi RS5 DTM* & *2005 Maserati MC12 GT1* (CC BY 4.0)
  - [toddeppe](https://sketchfab.com/toddeppe) — *Mustang GT3-77* (CC BY 4.0)
  - MattDoesBlender — *Ferrari 296 GT3* (CC BY 4.0)
  - [Abu Saif (`abuhossain844`)](https://sketchfab.com/abuhossain844) — *NEW F1 CAR 2026* (CC BY 4.0)
  - [Tiaan.Pretorius](https://sketchfab.com/Tiaan.Pretorius) — *Ford Capri Group B* (CC BY 4.0)
  - [Pooya_dh](https://sketchfab.com/Pooya_dh) — *Nissan GTR R34 Skyline* (CC BY 4.0)
  - `vecarz` — *Porsche 992 GT3 R* (CC BY-NC-SA 4.0) & additional WIP race car models
  - `kowalski_30` — *Cafe Racer Motorcycle* (CC BY 4.0)
  - `Alex.Ka.` — *Honda CB 750 F Super Sport 1970* (CC BY 4.0)
  - `roy.3dartist` — *Race Superbike V4* (CC BY 4.0)
  - `Dorik` (`Dorik153`) — *Yamaha YZ125 2024* & *KTM 450 SX-F 2026* fan models (CC BY 4.0)
  - `Jacobdesigns` — *Honda CRF 450* (CC BY 4.0)
  - Belzar Sirus — *RcHeli (TREX 700)* (CC BY 4.0)
  - Additional Sketchfab CC BY 4.0 / CC BY-NC-SA 4.0 models (Audi R8 LMS, Aston Martin Vantage GTE, Corvette C7 Gr.3, Lamborghini Countach 1989, Lamborghini Huracán GT3 — see each vehicle's `LIZENZ.txt`)
- **Trackside Scenery & Nature:**
  - [RandyGF](https://sketchfab.com/RandyGF) — *Tree Animate* (Sketchfab, CC BY 4.0)
  - `00amza` — *Tree low poly lowpoly* (Sketchfab, CC BY 4.0)
  - [William Prosser (`william.p7`)](https://sketchfab.com/william.p7) — *Race Track / Stadium Viewing Stand and Seating* (Sketchfab, CC BY 4.0)
  - Procedural Ultra nature, skies, rally scenery, RC aircraft & custom Blender assets built for OmegaSim (AGPL-3.0-or-later)

## Legal & Trademark Disclaimer / Rechts- und Markenhinweis

OmegaSim is an independent, non-commercial open-source community project (GNU AGPL-3.0-or-later). It is **not affiliated with, endorsed by, sponsored by, or connected to** any automotive manufacturer, motorsport championship, racetrack operator, or model/hybrid-vehicle manufacturer (including Stadlbauer / Carrera).

- All vehicle, livery, sponsor, team, and circuit names used in virtual driving mode are fictional creations.
- Any real-world brand names or trademarks mentioned in compatibility notes, hardware descriptions, or third-party license credits remain the sole property of their respective owners.
- Bundled third-party 3D models, map data, and audio files remain subject to their respective open licenses (see `img/autos/*/LIZENZ.txt`, `img/strecken/LIZENZ.txt`, and `audio/CREDITS.md`). If you are a rights holder and believe any bundled asset infringes your rights, please open an issue on GitHub and it will be reviewed and removed promptly.
