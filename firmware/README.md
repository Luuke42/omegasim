# OmegaSim Open-Source Optical-Track BLE Race Car Firmware (nRF52832 / Zephyr)

> [!CAUTION]
> **Experimentelle Clean-Room-Open-Source-Firmware — NUR für Spender- oder Entwickler-Boards per SWD!**
>
> - **Kein OTA / kein Secure-DFU-Bypass:** Das originale Werks-Bootloader-Image nutzt signiertes Nordic Secure DFU. Diese Firmware umgeht **weder** Secure-DFU-Signaturprüfungen **noch** `APPROTECT` / Readback-Protection.
> - **Irreversibler SWD-Flash (`ERASEALL`):** Das Aufspielen auf ein Spender-Fahrzeug (oder ein nRF52832-Dev-Kit) erfordert einen Hardware-SWD-Debugger (z. B. J-Link, DAPLink, nRF52-DK) und ein vollständiges Löschen des Flashs (`west flash --recover` / `nrfjprog --recover`). Dabei werden Werks-Firmware und Werks-Bootloader **unwiderruflich gelöscht** — eine Rückkehr zum Werks-OTA ist danach nicht mehr möglich!
> - **Rechts- & Markenhinweis:** Eigenständige, herstellerunabhängige Open-Source-Implementierung für 1:50-BLE-Rennfahrzeuge mit optischer Streckenerkennung und OmegaSim-kompatiblem Nordic-UART-Protokoll. Keine fremden Binärdateien, keine Markenlogos, keine Gewährleistung.

---

## English Quick-Start

This directory contains a modular, production-structured **Nordic nRF52832** firmware built on **Zephyr RTOS / nRF Connect SDK (v2.7+)** that implements the 20-byte OmegaSim / optical-track BLE Nordic UART Service (NUS) control and telemetry protocol bit-for-bit.

- **Clean-room open source:** 100% portable C99 protocol, optical 17-element wide/narrow barcode decoder, and 200 Hz onboard vehicle dynamics + 250 ms dead-man safety watchdog, cleanly separated from the Zephyr hardware/BLE drivers.
- **Flashing warning:** Flashing requires a physical SWD probe on a dedicated donor or nRF52832 dev board after `ERASEALL` (`west flash --recover`). This permanently erases any factory bootloader/firmware — do **not** flash a stock car you wish to revert to factory OTA.
- **Immediate OmegaSim compatibility:** Advertises as `HYBRID-OMEGA01` (matching OmegaSim's `{ namePrefix: 'HYBRID' }` Web Bluetooth filter) with Nordic UART Service (`6e400001-b5a3-f393-e0a9-e50e24dcca9e`).
- **Live Querlage Telemetry & Printable Optical Strips (v0.2.0):** Backwards-compatible telemetry extension in bytes `4..8` (`0x4F` magic, capabilities, signed `int8` lateral position `-127..+127`, confidence `0..255`, extended printable tile codes incl. Pit Entry `0x0E`, Pit Bay `0x0F`, Sector 1–3, Wet/Gravel/Boost) — parsed directly by OmegaSim (`src/90-ghosts.js`, `src/20-protocol.js`).
- **Wireless Future Updates (`prj_ota.conf`) & German Setup Guide:** See [`INSTALLATION.md`](INSTALLATION.md) for the complete hardware/SWD flashing and MCUboot BLE-OTA guide.

---

## Systemarchitektur / Architecture

```mermaid
flowchart LR
    App["OmegaSim App (BLE Central)"] -->|"NUS RX 6e400002 (20 B, ~22-45 Hz)"| BLE["ble_nus.c (Zephyr BLE NUS)"]
    BLE --> Proto["protocol_ch.c (Header 0xAF + CRC-8 0x31/0xFF)"]
    Proto -->|"ch_cmd_t + Timestamp"| Ctrl["physics_ctrl.c (200 Hz Loop + 250 ms Watchdog)"]
    OptHW["Optical Sensor (SPI1 / IR ADC / GPIO)"] --> OptDec["optical_sensor.c (17-Elem Barcode + Lateral)"]
    OptDec -->|"Tile, Finish 0x08, Lateral Err"| Ctrl
    IMU["IMU (I2C0) + VBAT (SAADC)"] --> Ctrl
    Ctrl -->|"20 kHz PWM"| Motor["H-Bridge Motor IN1/IN2"]
    Ctrl -->|"50 Hz PWM"| Servo["Steering Servo"]
    Ctrl -->|"1 kHz PWM"| LEDs["Headlights + Auto Brake LED"]
    Ctrl -->|"speed_feedback"| Telem["protocol_ch.c (Telemetry 20 B + CRC-8)"]
    OptDec -->|"tile_counter, wire_code, 0x08"| Telem
    IMU -->|"yaw, accel, battery 111..155"| Telem
    Telem -->|"NUS TX 6e400003 (25 Hz)"| App
```

---

## Verzeichnisstruktur / Module Overview

| Datei | Schicht | Beschreibung |
|---|---|---|
| `CMakeLists.txt` & `prj.conf` | Zephyr / NCS v2.7+ | Projekt-Setup: BLE Peripheral, `CONFIG_BT_NUS=y`, PWM, SAADC, I2C, SPI, Watchdog, FPU |
| `boards/omega_ch_nrf52832.overlay` | Devicetree | Konfliktfreie nRF52832-Peripherie (`pwm0` 20 kHz Motor, `pwm1` 50 Hz Servo, `pwm2` 1 kHz LEDs, `i2c0` IMU, `spi1` Optik, `adc` VBAT) mit klaren `TODO_PINOUT`-Markierungen |
| `src/board_pins.h` | Portables C99 | Zentrale Kalibrier- & Timing-Konstanten (PWM-Perioden, Servo-Trim, Akku-Teiler, 250 ms Watchdog, 1000 ms Finish-Latch) |
| `src/protocol_ch.h/.c` | **Reines C99** | Exakter CRC-8 (`poly=0x31`, `init=0xFF`), 20-Byte-RX-Parser (`0xDF+Δ` Gas `-95..+144`, `int8` Lenkung `-127..+127`, Byte-14-Flags, Lookahead 16–18), getrennte Bahn-/Ausdruck-Kacheltabellen, 20-Byte-TX-Telemetrie |
| `src/optical_sensor.h/.c` | **Reines C99** | 17-Elemente-Strichcode-Dekoder (9 Balken + 8 Lücken, Verhältnis ~1,83, Start/Ziel `000010010` / `00010110`), erweiterbare LUT (`0x02..0x0F`), 1,0 s Re-Trigger-Sperre, Off-Track-Erkennung, `optical_hw_ops_t`-Backend-Schnittstelle |
| `src/physics_ctrl.h/.c` | **Reines C99** | 200-Hz-Regler: Gas-Slew-Rampe, Bremse-vor-Rückwärts-Schutz, aktive H-Brücken-Bremse, automatisches Bremslicht, geschwindigkeitsabhängige Lenk-Dämpfung, lokale 200-Hz-Gyro-Stabilisierung (immer aktiv sobald Motor läuft, leicht geschwindigkeitsabhängige Empfindlichkeit, Vorzeichenumkehr im Rückwärtsgang – zu schnell für BLE-Funkstrecke), PD-Spurhalte-Regler + Lookahead-Vorsteuerung, harter 250-ms-Totmann-Watchdog |
| `src/drive_hw.h/.c` | Zephyr HAL | PWM-Treiber (H-Brücke, Servo, Lichter), SAADC-Akku-Gleitmittel, I2C-IMU-Stub, Hardware-Watchdog, Optik-Backend-Stub |
| `src/ble_nus.h/.c` | Zephyr BLE | BLE-Advertising (`HYBRID-OMEGA01`), Nordic UART Service RX/TX, spinlock-geschützter Kommando-Snapshot, sofortiges Disconnect-Failsafe |
| `src/main.c` | Zephyr App | Deterministische 200-Hz-Hauptschleife + 25-Hz-Telemetrie-Sender + 5-Hz-Akku-Abfrage |
| `tests/test_firmware.c` | Host-Tests (C99) | Standalone-Unit-Tests (CRC-8-Echtauto-Vektoren, Gas/Lenk-Grenzen, Barcode-Dekoder, Lockout, Watchdog, Telemetrie) |
| `tests/verify_protocol_vectors.mjs` | Host-Verifikation | Node.js-Gegenprüfung direkt gegen OmegaSim `src/10-ble-explorer.js` & C99-Hygienecheck |

---

## Protokoll-Kurzreferenz (100 % OmegaSim-kompatibel)

- **BLE Service:** Nordic UART Service (`6e400001-b5a3-f393-e0a9-e50e24dcca9e`)
  - **RX (App → Auto):** `6e400002-b5a3-f393-e0a9-e50e24dcca9e` (20 Byte)
  - **TX (Auto → App):** `6e400003-b5a3-f393-e0a9-e50e24dcca9e` (20 Byte Notify, 25 Hz)
- **CRC-8 (Byte 19):** Polynom `0x31`, Startwert `0xFF`, MSB-first, über Bytes `0..18`.
  Verifizierte Echtauto-Mitschnitte (Leerlauf `0xAF 00 00 00 00 00 DF 00 80 00 60 00 01 00 <b14> 04 00 00 00`):
  - `b14 = 0x80` → CRC **`0xA4`**
  - `b14 = 0x82` → CRC **`0x33`**
  - `b14 = 0x83` → CRC **`0xE0`**
- **RX-Kommandopaket (20 Byte):**
  - `Byte 0`: `0xAF` Header
  - `Byte 6`: Gas `(0xDF + Δ) & 0xFF` (`0xDF` neutral, `+1..+144` → `0xE0..0xFF, 0x00..0x6F`, `-95..-1` → `0x80..0xDE`; Schutzband `0x70..0x7F` → sicher `0`)
  - `Byte 7` & `Byte 9`: Lenkung als vorzeichenbehaftetes `int8_t` (`-127..+127`, `0x00` Mitte, `+` rechts, `-` links)
  - `Byte 10`: Assistenzmodus (`0x60` manuell, `0x20` Auto/Ghost, `0x30` Leitplanke)
  - `Byte 11`: Erweiterungs-/Pit-Modus-Byte
  - `Byte 14`: Flags — Bit 0 (`0x01`) Bremslicht, Bit 1 (`0x02`) Scheinwerfer, Bit 2 (`0x04`) Blinklicht, Bit 5 (`0x20`) Bahn-Modus (Schiene), Bit 7 (`0x80`) Ausdruck-Modus
  - `Byte 15`: Steuer-Flags (`0x04` Basis, Bit 3 `0x08` → `0x0C` Spurhaltung aktiv)
  - `Bytes 16..18`: 3-Kachel-Vorausblick (`[aktuell, +1, +2]`)
- **TX-Telemetriepaket (20 Byte):**
  - `Byte 0`: `0xAF` Header, `Byte 1`: Quersignal (`int8_t`), `Byte 2`: `0x9C`, `Byte 3`: Gierrate (`int8_t`)
  - `Byte 10`: Akku-Rohwert (`111..155`, `138` = niedrig, `155` = voll)
  - `Byte 11`: Kachelzähler (`0..255`, rollend)
  - `Byte 12`: Kachelcode (getrennte Tabelle: Start/Ziel = `0x01` im Bahn-Modus, `0x0A` im Ausdruck-Modus; Engstelle = `0x0A` im Bahn-Modus; Boxengasse `0x0E`/`0x0F`; Abseits `0x00`)
  - `Byte 14`: Geschwindigkeits-Feedback `(0xDF + Δ) & 0xFF`
  - `Byte 15`: Bit 3 (`0x08`) Start/Ziel-Impuls (~1 s gehalten)
  - `Byte 19`: CRC-8

---

## Hardware-Pinout-Checkliste (`TODO_PINOUT`) für ein Spender-Fahrzeug

Bevor die Firmware auf ein echtes Spender-PCB geflasht wird, Fahrzeug stromlos öffnen (Akku abstecken!) und mit einem Multimeter im Durchgangsmodus jede Leitung bis zu den nRF52832-Pins (QFAA/CIAA) nachmessen und in [`boards/omega_ch_nrf52832.overlay`](boards/omega_ch_nrf52832.overlay) anpassen:

- [ ] **SWD-Pads lokalisieren:** `SWDIO`, `SWDCLK`, `GND`, `VDD` (3,3 V) — vor dem Löten Polarität prüfen!
- [ ] **Motor-H-Brücke (`pwm0`):** `IN1` (`P0.11` Platzhalter), `IN2` (`P0.12` Platzhalter), optional `nSLEEP/EN` (`P0.19`). Prüfen, ob die H-Brücke IN1/IN2-PWM oder PH/EN nutzt!
- [ ] **Lenkservo (`pwm1`):** Signalpin (`P0.13` Platzhalter) oder H-Brücke+Potentiometer (falls DC-Lenkmotor statt 50-Hz-Servo verbaut ist, Servo-Treiber in `drive_hw.c` auf Positions-PD + ADC umstellen!).
- [ ] **Beleuchtung (`pwm2`):** Front-LEDs (`P0.14`), Rück-/Brems-LEDs (`P0.15`), Polarität (Active-High vs. Active-Low / N-MOSFET) prüfen.
- [ ] **Akku-Spannungsteiler (`adc` ch 0):** `VBAT_SENSE` (`P0.02 / AIN0`) — Teiler-Widerstände ausmessen und `OMEGA_VBAT_DIVIDER_NUM / DEN` in [`src/board_pins.h`](src/board_pins.h) eintragen.
- [ ] **IMU (`i2c0`):** IC-Beschriftung ablesen, `SDA` (`P0.26`), `SCL` (`P0.27`), I2C-Adresse (`OMEGA_IMU_I2C_ADDR`) prüfen.
- [ ] **Optischer Streckensensor (`spi1` / `adc` ch 1 / GPIO):** Sensor-IC am Unterboden identifizieren (z. B. optischer Flow-Sensor über SPI oder IR-Photodioden-Array), IR-LED-Pin (`P0.18`) messen und den ~60-Zeilen-Adapter `hw_optical_read_sample()` in [`src/drive_hw.c`](src/drive_hw.c) füllen.

---

## Build & Flash (nRF Connect SDK v2.7+ / Zephyr)

Voraussetzung: Installiertes [nRF Connect SDK](https://www.nordicsemi.com/Products/Development-software/nRF-Connect-SDK) (v2.7 oder neuer) mit `west`-Toolchain.

```bash
cd firmware

# 1. Für nRF52-DK / nRF52832 mit unserem Pinout-Overlay bauen:
west build -b nrf52dk/nrf52832 -p always -- -DDTC_OVERLAY_FILE=boards/omega_ch_nrf52832.overlay

# 2. Auf ein nRF52-DK oder ein dediziertes Spender-Board per SWD flashen
#    WARNUNG: --recover führt ERASEALL aus (löscht Werks-Bootloader unwiderruflich!):
west flash --recover
```

Nach dem Reset taucht das Gerät im OmegaSim-BLE-Scanner automatisch als **`HYBRID-OMEGA01`** auf.

---

## Host-Unit-Tests (ohne Hardware)

### 1. C99-Testsuite kompilieren & ausführen (GCC / Clang / MinGW / MSVC)

```bash
cd firmware/tests

# Mit GCC oder Clang:
make test

# Oder direkt ohne Make:
gcc -std=c99 -Wall -Wextra -Wpedantic -Wshadow -Wdouble-promotion -Werror \
    -I../src test_firmware.c ../src/protocol_ch.c ../src/optical_sensor.c \
    ../src/physics_ctrl.c -lm -o test_firmware
./test_firmware
```

### 2. Protokoll- & Vektor-Gegenprüfung direkt gegen OmegaSim (Node.js)

```bash
node firmware/tests/verify_protocol_vectors.mjs
```
