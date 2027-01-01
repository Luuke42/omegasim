# OmegaSim Open-Source Firmware — Installationsanleitung (nRF52832)

> **Wichtiger Sicherheitshinweis vor dem Start:**
> Die werkseitige Firmware auf einem originalen Carrera-Hybrid-Fahrzeug ist mit sehr hoher Wahrscheinlichkeit durch **nRF52 `APPROTECT`** (Ausleseschutz) geschützt. Ein Zurücksetzen über `ERASEALL` / `--recover` **löscht die Original-Firmware unwiderruflich**, und es gibt keinen öffentlichen Werks-Download.
> **Teste daher unbedingt zuerst an einem einzigen Ersatz- oder Zweitfahrzeug** und prüfe vor jedem Löschen, ob ein Flash-Backup möglich ist!

---

## 1. Benötigte Hardware (~10 bis 25 €)

| Komponente | Empfehlung | Zweck |
|---|---|---|
| **SWD-Debugger** | **SEGGER J-Link EDU Mini**, **Nordic nRF52-DK** (integrierter J-Link, empfohlen!) oder **ST-Link V2 Klon** (~5 € + OpenOCD) | Programmiert den nRF52832 über die 4 SWD-Leitungen |
| **Kontaktierung** | **4-Pin-Pogo-Pin-Klemme (1,27 mm Raster)** oder feine **30-AWG-Litze** (Kynar/Silikon) | Verbindung zu `SWDIO`, `SWCLK`, `GND`, `VDD` auf der Auto-Platine |
| **Spannungsversorgung** | **Strikt 3,3 V** (oder der eingebaute 1S-LiPo des Autos) | **NIEMALS 5 V anlegen — zerstört den nRF52832 sofort!** |
| **Optional: Multimeter / Logikanalysator** | Einfaches Multimeter (Durchgangsprüfer) | Einmaliges Ausmessen der `TODO_PINOUT`-Pins in `src/board_pins.h` |

---

## 2. Software auf dem PC installieren (Windows / Linux / macOS)

1. **nRF Connect for Desktop** herunterladen und installieren (`nordicsemi.com/Products/Development-tools/nRF-Connect-for-Desktop`).
2. Darin den **Toolchain Manager** öffnen und **nRF Connect SDK v2.7.0** (oder neuer) installieren (bringt Zephyr RTOS, `west`, ARM-GCC-Compiler und `nrfjprog` automatisch mit).
3. Für den **ST-Link V2 Klon** zusätzlich **OpenOCD** installieren (bei J-Link / nRF52-DK reicht `nrfjprog` aus dem Nordic Command Line Tools Paket).
4. Optional für das Smartphone: **nRF Connect Device Manager** (Android / iOS) für spätere kabellose **Bluetooth-OTA-Updates** (MCUboot).

---

## 3. Auto öffnen & SWD-Anschluss verdrahten

1. Karosserie vorsichtig vom Chassis lösen (Schrauben am Unterboden entfernen).
2. Akku-Schalter auf **AUS** stellen (oder Akku kurz abstecken, während du lötest).
3. Auf der Hauptplatine die 4 SWD-Testpads neben dem **nRF52832** suchen (typischerweise 4 kleine runde Goldpads in einer Reihe):
   - **`VDD` (3,3 V)** → an Debugger `VTref` / `3V3`
   - **`GND`** → an Debugger `GND`
   - **`SWDIO`** → an Debugger `SWDIO`
   - **`SWCLK`** → an Debugger `SWCLK`
4. Doppelcheck mit dem Multimeter: **Kein Kurzschluss zwischen `VDD` und `GND`**, Spannung liegt bei **3,0–3,7 V** (niemals 5 V!).

---

## 4. Schritt 1 (Pflicht!): Backup-Versuch vor dem Löschen

Bevor du irgendetwas überschreibst, prüfe ob die Original-Firmware auslesbar ist:

### Mit J-Link / nRF52-DK (`nrfjprog`):
```bash
nrfjprog --family nRF52 --readcode original_backup.hex
```

### Mit ST-Link V2 (`openocd`):
```bash
openocd -f interface/stlink.cfg -f target/nrf52.cfg \
  -c "init; halt; dump_image original_backup.bin 0x00000000 0x80000; exit"
```

- **Falls `original_backup.hex` / `.bin` echte Daten enthält (nicht nur `0xFF`):** Sichere diese Datei gut! Damit kannst du jederzeit mit `--program original_backup.hex --chiperase` zur Original-Firmware zurückkehren.
- **Falls `ERROR: Readback protection is enabled` (`APPROTECT`):** Die Original-Firmware kann nicht gesichert werden. Ab dem nächsten Befehl (`--recover` / `ERASEALL`) ist der Wechsel auf OmegaSim-Firmware auf diesem Chassis dauerhaft.

---

## 5. Pinout anpassen (`src/board_pins.h` & `boards/omega_ch_nrf52832.overlay`)

Vor dem ersten produktiven Build auf deiner konkreten Hardware-Revision:
1. Öffne `firmware/src/board_pins.h` und `firmware/boards/omega_ch_nrf52832.overlay`.
2. Alle mit `TODO_PINOUT` markierten GPIO-Nummern (H-Brücke `IN1`/`IN2`, Lenkservo-PWM, Scheinwerfer/Bremslicht, optischer Sensor, I2C-IMU, Akku-Spannungsteiler) per Multimeter-Durchgangsprüfung gegen deine Platine abgleichen.
3. Optional in `firmware/prj.conf` den eindeutigen BLE-Namen pro Auto festlegen (z. B. `CONFIG_BT_DEVICE_NAME="HYBRID-OMEGA01"`, `"HYBRID-OMEGA02"`, …).

---

## 6. Firmware bauen (empfohlen: direkt mit Bluetooth-OTA!)

Öffne das **nRF Connect SDK Terminal** (über den Toolchain Manager → „Open Terminal“) und wechsle in `OmegaSim/firmware`:

### Variante A: Standard-Build (klein, direkt über SWD)
```bash
cd <OmegaSim>/firmware
west build -b nrf52dk/nrf52832 -- \
  -DDTC_OVERLAY_FILE=boards/omega_ch_nrf52832.overlay
```

### Variante B: Empfohlen — Mit MCUboot & Bluetooth-OTA (`prj_ota.conf`)
Einmal über SWD flashen — **danach gehen alle zukünftigen Updates kabellos per Handy/PC über Bluetooth!**
```bash
cd <OmegaSim>/firmware
west build -b nrf52dk/nrf52832 --sysbuild -- \
  -DDTC_OVERLAY_FILE=boards/omega_ch_nrf52832.overlay \
  -DOVERLAY_CONFIG=prj_ota.conf
```

---

## 7. Einmalig per SWD flashen

### Mit J-Link / nRF52-DK:
```bash
# Nur falls APPROTECT aktiv war (löscht den gesamten Chip!):
nrfjprog --family nRF52 --recover

# Firmware flashen & verifizieren:
west flash
# (oder manuell: nrfjprog --family nRF52 --program build/merged.hex --chiperase --verify --reset)
```

### Mit ST-Link V2 (`openocd`):
```bash
# Falls APPROTECT aktiv war:
openocd -f interface/stlink.cfg -f target/nrf52.cfg \
  -c "init; nrf52.dap apreg 1 0x04 0x01; sleep 200; reset; exit"

# Flashen (Variante B mit --sysbuild / MCUboot: build/merged.hex; Variante A ohne MCUboot: build/zephyr/zephyr.hex):
openocd -f interface/stlink.cfg -f target/nrf52.cfg \
  -c "program build/merged.hex verify reset exit"
```

---

## 8. Funktionstest in OmegaSim

1. SWD-Stecker abziehen, Auto einschalten → die Status-LED blinkt langsam (`500 ms` Takt = BLE-Advertising aktiv).
2. **OmegaSim** öffnen → **Garage** → **Auto verbinden** → das Auto erscheint als **`HYBRID-OMEGA01`** (kompatibel mit dem `HYBRID-`-Filter).
3. Sobald verbunden:
   - Status-LED leuchtet dauerhaft.
   - **Sicherheitstest:** Auto hochheben, kurz Gas antippen → Motor läuft weich an; App schließen oder Bluetooth ausschalten → nach maximal **250 ms** greift der Hardware-Watchdog (aktive H-Brücken-Bremse + Warnblinker!).
   - **Funktionstest:** Licht, Bremslicht, Rückwärtsgang (mit Brake-before-Reverse-Schutz), Spurhalten / Pit-Limiter-Querlage, Start/Ziel-Erkennung (`0x01` Schiene / `0x0A` Ausdruck), **echte Querlage-Rückmeldung** (Telemetrie-Byte 6 + Konfidenz Byte 7 mit `0x4F`-Kennung in Byte 4) und **ausdruckbare Boxengassen-Muster** (`0x0E` / `0x0F`).

---

## 9. Zukünftige Updates komplett kabellos (BLE-OTA)

Wenn du nach **Variante B (`prj_ota.conf`)** geflasht hast:
1. Nach jeder Code-Änderung einfach `west build` erneut ausführen → erzeugt `build/firmware/zephyr/zephyr.signed.bin`.
2. Datei aufs Handy kopieren, **nRF Connect Device Manager** öffnen, `HYBRID-OMEGA01` verbinden → **Image → Test & Confirm** → Auto startet in wenigen Sekunden mit der neuen Firmware (mit automatischem Rollback bei Fehler!).
