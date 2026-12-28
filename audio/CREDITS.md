# Klangquellen

## Motorklang beim Fahren: live berechnet, ohne Tondatei — seit v2.0.9

Den Motor des eigenen Autos und die Motoren der Gegner rechnet die App waehrend der Fahrt. Seit v2.0.12 folgt die Rechnung
**engine-sim** von Ange Yaghi (AngeTheGreat), https://github.com/ange-yaghi/engine-sim, MIT-Lizenz:

* `src/80f-motor-synth.js`: je Zylinder Druck, Temperatur und Gemisch ueber Kolbenweg, Ventile und Verbrennung (Ansatz und
  Gasgleichungen nach engine-sim, neu geschrieben fuer den AudioWorklet). Kruemmer, Sammler und Endrohre sind digitale
  Wellenleiter, das ist eigene Arbeit. Schaltpause, Zwischengas, Begrenzer, Traktionskontrolle und Schubblubbern entstehen im
  gerechneten Motor.
* `src/80f1-auspuff-ir.js`: sieben Auspuffantworten aus `es/sound-library` von engine-sim (Dateinamen in
  `tools/auspuff_ir.py`), gekuerzt und als 16 Bit gepackt. Der Browser faltet damit.
* `src/80f2-motorenkatalog.js`: ein Datenblatt je Motor. Bauart, Hubraum, Bohrung, Hub und Drehzahlen sind die des Vorbilds,
  soweit bekannt; Auspuff und Feinabgleich sind gewaehlt. Die Drehzahlbaender sind die aus `loops.json`, bei den Rallyeautos die
  der Fahrphysik.

Es wird keine Aufnahme eines Motors abgespielt. Die Hoehen und Tiefen sind einmal fuer alle Motoren gemeinsam an freien
Aufnahmen (CC0, unten genannt) ausgerichtet. Eigener Code: Lizenz wie OmegaSim (AGPL-3.0-or-later). Lizenztext von engine-sim:

> Copyright 2022 AngeTheGreat (Ange Yaghi)
>
> Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:
>
> The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
>
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

Die Schleifen `<motor>_idle.ogg`, `_low`, `_mid`, `_high`, `_over` bleiben im Ordner: Sie spielen, wenn ein Geraet
kein AudioWorklet hat oder zu langsam rechnet, in der Motorwerkstatt und mit dem Schalter "Motorklang: alte
Schleifen" (Optionen, Ton). Fuer sie gilt alles, was unten steht.

## Die Dateien in diesem Ordner

Drei klar getrennte Gruppen. Der Unterschied ist wichtig, weil nur eine davon
fremdes Aufnahmematerial enthaelt, und eine dritte weder das eine noch das
andere ist - eine Systemstimme, kein Mensch und keine Physik.

## Aufnahmen aus Speed Dreams (CC0) — seit v1.0.13

Sechs Motoren sind echte Aufnahmen. Sie stammen aus den Spieldaten von Speed Dreams 2.4
(`data/sound/`), und verwendet werden nur die Proben, die dort in `SoundCredits.txt`
ausdruecklich als CC0 gekennzeichnet sind (Zusammenstellung June Ravenmoon, 29.11.2024,
nach den Freesound-Nutzungsbedingungen fuer CC0-Werke):

| Motor in der App | Datei in Speed Dreams | Quelle |
|---|---|---|
| Nissan GT-R GT500 2013, 3,4 l V8 (Vorbeifahrt; Freesound: japanischer GT-V8) | `v8_formula.wav` | Heigh-hoo, https://freesound.org/people/Heigh-hoo/sounds/128611/ (CC0) |
| Audi R8 LMS, 5,2 l V10 (Freesound: deutscher V10-Sportwagen) | `v10_raw.wav` | kevp888, https://freesound.org/people/kevp888/sounds/649889/ (CC0) |
| Holden Commodore VF V8 Supercar, 5,0 l V8 (Freesound: australische Muscle Cars) | `v8-ears68.wav` | Ears68, https://freesound.org/people/Ears68/sounds/260445/ (CC0) |
| Shelby GT350 1965, 4,7 l V8 (Freesound: alter amerikanischer V8) | `v8-cr4sht3st.wav` | cr4sht3st, https://freesound.org/people/cr4sht3st/sounds/157144/ (CC0) |
| Ferrari 575 GTC / Ferrari 599 GTB Fiorano, 6,0 l V12 (Freesound: italienische V12, roh / weich) | `v12_raw.wav`, `v12_smooth2.wav` | cheesepuff, https://freesound.org/people/cheesepuff/sounds/112075/ (CC0) |
| Rollen neben der Bahn (Gras/Schotter, `sd_offroad.ogg`) | `grass_ride.wav` | Bidone, https://freesound.org/people/Bidone/sounds/66048/ (CC0) |
| Aufprall (`sd_crash_0..3.ogg`, seit v1.0.21) | `crash1.wav` .. `crash4.wav` | SuperSouper https://freesound.org/people/SuperSouper/sounds/681461/, Feedbackdesignz https://freesound.org/people/Feedbackdesignz/sounds/245714/, BehanSean https://freesound.org/people/BehanSean/sounds/422438/, fiezewarthog https://freesound.org/people/fiezewarthog/sounds/504921/ (alle CC0) |

`tools/sd_engines.py` macht aus jeder Schleife mehrere Drehzahlbaender: dieselbe Aufnahme
mit veraenderter Abspielrate (wie Speed Dreams selbst es zur Laufzeit tut), dazu ein
gedaempftes Schubband und eine Lautstaerkeangleichung an die uebrigen Motoren. Seit v1.0.21
steht jede Aufnahme fuer ein bestimmtes Auto (vom Nutzer zugeordnet); Leerlauf und Begrenzer
sind die dieses Autos. Die Aufnahmen selbst stammen nicht nachweislich von genau diesen Autos. Die
Aufnahmedrehzahl ist aus der Zuendfrequenz geschaetzt (seit v1.0.21 die staerkste Linie des
Spektrums); die Motoren sind deshalb WIP.

### Toro R-GT und Auspuffknall (Free Art License 1.3) — seit v1.0.18 / v1.0.21

| Motor in der App | Datei in Speed Dreams | Quelle und Lizenz |
|---|---|---|
| Lamborghini Murciélago R-GT (Toro R-GT), 6,0 l V12 | `data/sound/toro-rgt.wav` | Speed-Dreams-Team; ohne Einzelangabe, also nach der Vorgabe der Speed-Dreams-Daten unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |
| Auspuffknall (`sd_backfire_0.ogg`, seit v1.0.21) | `data/sound/backfire.wav` | ebenso: ohne Einzelangabe, **Free Art License 1.3** |

Die Dateien `audio/sd_toro_*.ogg` und `audio/sd_backfire_0.ogg` sind aus dieser Aufnahme gerechnet (Abspielrate je
Drehzahlband, Schubband gedaempft, Lautstaerke angeglichen; `tools/sd_engines.py`) und
stehen damit ebenfalls unter der Free Art License 1.3. Das Original liegt in den
Spieldaten von Speed Dreams 2.4 (https://www.speed-dreams.net). Der Code von OmegaSim
steht unter der GNU AGPL (Version 3 oder neuer); die Klangdateien werden nur mitgeliefert und geladen.

### Vulture V5.R (Free Art License 1.3) — seit v1.1.9

| Motor in der App | Datei in Speed Dreams | Quelle und Lizenz |
|---|---|---|
| Vulture V5.R, 7,0 l V8 (`sd_v5r_*.ogg`) | `data/cars/models/ls1-vulture-v5r/v5r-v8.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |

Gerechnet wie die anderen mit `tools/sd_engines.py <Ordner des Autos> sd_v5r`. Das Auto selbst liegt
umgewandelt in `img/autos/v5r/` mit eigener `LIZENZ.txt` (`tools/sd_auto.py`): Modell und Texturen
stehen unter der Free Art License 1.3, die Fahrzeugdaten unter GPL-2.0-or-later. Der Code von OmegaSim
steht unter der GNU AGPL (Version 3 oder neuer).

### Cavallo 360, Murasama NSX und Spirit 300 (Free Art License 1.3) — seit v1.6.92

| Motor in der App | Datei in Speed Dreams | Quelle und Lizenz |
|---|---|---|
| Cavallo 360 (Ferrari 360 Modena), 3,6 l V8 (`sd_cavallo_*.ogg`) | `data/sound/f360.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |
| Murasama NSX (Honda NSX), 3,0 l V6 (`sd_nsx_*.ogg`) | `data/cars/models/sc-murasama-nsx/sc-murasama-nsx.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |
| Spirit 300 (3,0 l V6, `sd_spirit_*.ogg`) | `data/sound/lotus.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |

Gerechnet wie die anderen mit `tools/sd_engines.py`; Leerlauf und Begrenzer stammen aus den
`.xml` der Autos (`tickover` / `revs limiter`). Die drei Autos liegen umgewandelt in
`img/autos/{cavallo360,nsx,spirit300}/` mit eigener `LIZENZ.txt` (`tools/sd_auto.py`): Modell
und Texturen stehen unter der Free Art License 1.3, die Fahrzeugdaten unter GPL-2.0-or-later.
Die beiden Aufnahmen `f360.wav` und `lotus.wav` liegen in `data/sound/` und sind dort nicht
einzeln ausgewiesen; sie sind die Klaenge dieser Autos und werden deshalb wie diese unter der
Free Art License 1.3 gefuehrt.

### Archer R-9 (Free Art License 1.3) — seit v1.6.96

| Motor in der App | Datei in Speed Dreams | Quelle und Lizenz |
|---|---|---|
| Archer R-9 (Aston Martin DBR9), 6,0 l V12 (`sd_archer_*.ogg`) | `data/cars/models/ls1-archer-r9/archer-r9-v12.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |

Gerechnet wie die anderen mit `tools/sd_engines.py`; Leerlauf (900) und Begrenzer (9000)
stammen aus der `.xml` des Autos (`tickover` / `revs limiter`). Das Auto liegt umgewandelt in
`img/autos/archerr9/` mit eigener `LIZENZ.txt` (`tools/sd_auto.py`): Modell und Texturen stehen
unter der Free Art License 1.3, die Fahrzeugdaten unter GPL-2.0-or-later. Die Aufnahme
`archer-r9-v12.wav` liegt im Ordner des Autos und ist als Teil des Autos ebenfalls unter der
Free Art License 1.3 lizenziert.

### Vortex GT, Kongei KK8S und Boxer 96 Carson Tuners Edition (Free Art License 1.3) — seit v1.6.99

| Motor in der App | Datei in Speed Dreams | Quelle und Lizenz |
|---|---|---|
| Vortex GT, 3,2 l V6 (`sd_vortex_*.ogg`) | `data/cars/models/ls2-vortex-gt/venturi.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |
| Kongei KK8S (Koenigsegg CC8S), 4,7 l V8 (`sd_kongei_*.ogg`) | `data/cars/models/sc-kongei-kk8s/cc8s.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |
| Boxer 96 Carson Tuners Edition (Porsche 911 GT3), 3,6 l Boxer-6 (`sd_carson_*.ogg`) | `data/cars/models/sc-carson-96/996.wav` | Speed-Dreams-Team, mit dem Auto unter der **Free Art License 1.3** (https://artlibre.org/licence/lal/en/) |

Gerechnet wie die anderen mit `tools/sd_engines.py`; Leerlauf und Begrenzer stammen aus den
`.xml` der Autos (`tickover` / `revs limiter`). Die Autos liegen umgewandelt in
`img/autos/{vortexgt,kongei,carson96}/` mit eigener `LIZENZ.txt` (`tools/sd_auto.py`): Modell
und Texturen stehen unter der Free Art License 1.3, die Fahrzeugdaten unter GPL-2.0-or-later
(beim Kongei kommt CC-BY fuer das Originalmodell von Alex P/ANP hinzu). Die Aufnahmen
`venturi.wav`, `cc8s.wav` und `996.wav` liegen im Ordner des jeweiligen Autos und sind als
Teil des Autos ebenfalls unter der Free Art License 1.3 lizenziert.

Der **Morley R900** (7,0 l V8) nennt in seiner `.xml` als `engine sample` `v8-ears68.wav` -
dieselbe Aufnahme, aus der `sd_v8muscle` gerechnet wurde (siehe oben, CC0). Er bekommt deshalb
keinen eigenen Motor, sondern spielt `sd_v8muscle`. **FMC Centre RS1** (Ford Focus WRC, 2,0 l
Reihen-4) und **Saxxon Hatcho RS2** (2,0 l Reihen-4) haben ihre Aufnahme (`ford2c.wav` bzw.
`206_engine.wav`) nur in der geteilten `data/sound`; sie liegt hier nicht vor. Beide laufen
mit dem gerechneten Ford-Reihenmotor `capri_zakspeed` (siehe den Abschnitt der synthetischen
Motoren).


Nicht verwendet: `v6_raw.wav` und `rotary2.wav` (als "CC-BY" aus YouTube-Videos
angegeben, Rechte unklar), `skid_metal.wav` (ohne Lizenzangabe) und die uebrigen
aelteren Fahrzeugklaenge der Spieldaten.

## Vollstaendig synthetisch — kein Aufnahmematerial

Siebenundzwanzig Motoren, und jeder gehoert zu einem wirklichen Auto (oder in zwei
neuen Faellen: gehoeren sollte - siehe der WIP-Abschnitt weiter unten):

* **GT- und GT3-Rennmotoren:** Porsche 911 GT3 R, BMW M4 GT3, Ford Mustang GT3,
  Ferrari 296 GT3, Mercedes-AMG GT3, Corvette C6.R, Corvette C5-R,
  Corvette Z06 GT3.R, Aston Martin Vantage GT3, Huracan GT3 / R8 LMS
* **Formel 1:** ein Motor nach dem Reglement 2026 (1,6-l-V6 Turbo-Hybrid)
* **Langstrecken-Prototyp:** Lister Storm LMP (Jaguar-V12)
* **Tourenwagen, DTM und NASCAR:** Audi RS5 DTM 2019, Chevrolet Impala SS NASCAR 2010
* **Historische Rennwagen:** Ford GT40 Mk I, Lola T70 Mk3B, Ferrari 330 P4 / 412P,
  Maserati MC12, Ford Capri Zakspeed Turbo 1981, Porsche 935 K4 Kremer 1981
* **Strassen- und Rallyeklassiker:** Lamborghini Countach LP500,
  Subaru Impreza WRX STI 1999
* **Amerikanische Strassenmotoren:** Dodge Challenger SRT Demon 2018,
  Ford Mustang 390 GT 1968, Chevrolet Blazer 1990

Sie und der Motorstart sind von Grund auf gerechnet, es wird nichts aus einer
Aufnahme abgespielt. Gerechnet sind auch die aelteren Effekte (`brake_squeal`, `tyre_squeal`,
`crash_0` bis `crash_3`, `pit_wrench`, `pit_fuel`, `pit_repair`). Sie spielen nur noch, solange die
Aufnahmen fehlen: Boxenstopp und Crash kommen seit v2.1.6, Boden, Randstein, Wetter, Reifen und
Bremsen seit v2.1.9 aus gemeinfreien Aufnahmen, siehe die beiden Abschnitte "Rennstrecke" unten.

Jeder der urspruenglichen 25 Motoren klingt seit v0.6.35 ungleichmaessiger und mechanischer als in
seiner ersten Fassung: staerker gestreute Zuendungleichheit von Takt zu Takt
(`gain_wobble`), ein Ventiltrieb-Klick, der bei JEDEM einzelnen Klicken neu berechnet
wird statt denselben Abdruck nur unterschiedlich laut zu stempeln (`clatter_variiert`),
dazu mehr Klappern, tieferes Klappern, mehr Saettigung, ungleichere Zuendung, weniger
Glanz, breitere Resonanz und mehr Knallen im Schiebebetrieb - jeder Regler um einen
festen Anteil des Abstands zu dem Rand verschoben, den diese 25 Motoren zusammen fuer
diesen Regler aufspannen (siehe der Kommentar vor `CARS` in `tools/engine_synth.py`).
Kein Wert verlaesst dabei den Bereich, den ein anderer wirklicher Motor in diesem Satz
schon belegt. Auch das bleibt eine reine Rechnung ueber dieselbe Klangerzeugung - keine
Aufnahme, keine neue Klangquelle.

Jeder dieser Motoren hat **fuenf bis sieben** Schleifen: die drei verankerten Drehzahlbaender
(`idle`, `mid`, `high`), dazu so viele Zwischenbaender, wie `band_ladder()` noetig findet —
zwischen zwei Nachbarn darf hoechstens der Faktor 2,2 liegen, sonst hoert man den Sprung.
Beim Formel 1 sind das zwei Zwischenbaender, bei Countach, Impreza und der NASCAR-Impala je
drei, sonst eines. Zusammen sind es 142 Schleifen bei den siebenundzwanzig Motoren
(inklusive der zwei WIP-Alltagsklassiker weiter unten).
Sie werden nach Drehzahl ueberblendet. Dazu kommt eine Schubschleife (`over`) am mittleren
Band, die
parallel dazu nach **Last** eingeblendet wird. Voll auf Zug ab 36 % Gas, voller Schub unter
6 %, dazwischen linear; die Summe aller Stimmen ist immer genau 1, damit im Uebergang kein
Loch und keine Beule entsteht.

Jeder Motor fuehrt sein eigenes **Drehzahlband** mit (`idleRpm` und `limiterRpm` in
`loops.json`). Die Physik der App rechnet fuer alle Autos von 1500 bis 9000 Umdrehungen;
das Vorbild dreht aber bis 5000 (Blazer) oder bis 12500 (Formel 1). Ohne dieses Band wurde
jede Schleife auf 9000 gestreckt — beim BMW M4 GT3 um den Faktor 1,25, also knapp vier
Halbtoene zu hoch, und beim Formel 1 um 0,72 nach unten. Anzeige und Ton benutzen jetzt
dieselbe abgebildete Zahl, die Abspielrate liegt oben bei 1,03 bis 1,16, und der
Drehzahlmesser zeigt, was beim Vorbild wirklich dort steht. Die Fahrphysik ist davon
unberuehrt: es aendert sich eine Skala und kein Fahrverhalten.

Die Hubraum- und Auspuffdaten sind nicht geraten: die Laenge des Kruemmerprimaerrohrs
bestimmt die Resonanz physikalisch als `c / (4 L)`, und die Zylinderzahlen, Drehzahlgrenzen
und Kurbelwellenwinkel stammen aus den Motordefinitionen von engine-sim. Die drei
urspruenglichen Motoren behielten ihren Klang: fuer sie wurde die Rohrlaenge so gesetzt,
dass sie die vorher von Hand eingestellten Resonanzen (148 / 150 / 95 Hz) genau trifft.

### Was in v0.4.54 dazugekommen ist — vier historische Rennwagen, als WIP

| Schluessel | Motor | Was Angabe ist | Zuendfolge, Bankaufteilung |
|---|---|---|---|
| `gt40` | Ford GT40 Mk I | 4,7-l-V8 (289), 90 Grad, Cross-Plane, ~6500/min | 1-5-4-2-6-3-7-8, Haelften (Ford zaehlt 1–4 rechts) |
| `lolat70` | Lola T70 Mk3B | Chevrolet 5,0-l-V8, Cross-Plane, ~7000/min | 1-8-4-3-6-5-7-2, ungerade/gerade (GM) |
| `f330p4` | Ferrari 330 P4 / 412P | 4,0-l-V12, 60 Grad, ~8200/min | 1-7-5-11-3-9-6-12-2-8-4-10, Haelften |
| `mc12` | Maserati MC12 | 6,0-l-V12, 65 Grad, ~7800/min | 1-12-5-8-3-10-6-7-2-11-4-9, Haelften |

**Alle vier sind als WIP gekennzeichnet, und zwar aus zwei verschiedenen Gruenden.**

Der erste gilt fuer alle: nach Gehoer geprueft ist keiner. Die Geometrie stimmt — die
Bankaufteilung ist nachgerechnet, die zwei V12 zuenden je Bank gleichmaessig alle 120 Grad
mit 60 Grad Bankversatz, die drei Cross-Plane-V8 lumpig mit 90/180/270 —, aber die sieben
Klangregler (Rohrlaenge, Guete, Impulsbreite, Helligkeit, Rauschen, Klappern, Saettigung)
sind gesetzt und nicht gemessen.

Der zweite gilt fuer den Maserati und ist der ehrlichere. `banks_from_order()` legt
Zuendereignis *i* immer auf `i · 720/n`, **unabhaengig vom Bankwinkel**. Die 65 Grad des
MC12 gegen die 60 Grad des Ferrari sind also genau das, was dieses Modell nicht darstellen
kann; die beiden V12 unterscheiden sich hier nur in Drehzahl, Rohrlaenge und den
Klangreglern. Abgeschwaecht gilt dasselbe fuer die zwei neuen Cross-Plane-V8: bei einem
90-Grad-V8 mit gerader Nummerierung hat jede Bank zwangslaeufig dieselbe Folge von
Zuendabstaenden, nur anders gedreht — was sie unterscheidet, ist welche Zylinder sich einen
Kruemmer teilen, also die Phase der beiden Baenke gegeneinander, dazu Rohrlaenge und
Drehzahl. Sie werden sich untereinander und zur Corvette C6.R aehneln.

Gemessen an den erzeugten Dateien: alle sechzehn Schleifen sind nahtlos (Zyklusbindung
unter 2 %), ohne Gleichanteil und ohne Kodierungsdrift. Bei den V12 liegt im Leerlauf 43
bzw. 64 Prozent der Energie auf der Zuendrate, bei den V8 auf der Rohrresonanz — die
Rollenverteilung, die lange Rohre gegen einen hochdrehenden V12 erwarten lassen.

Damit waren es 86 statt 70 `.ogg`-Dateien. Die Zahl, die frueher hier stand ("sind es
101"), war schon damals falsch und ist seither nicht mitgewachsen; nachgezaehlt aus
`audio/loops.json` sind es heute **85 Motorschleifen bei 16 Motoren**. Die Zahl steht ab
jetzt nur noch an EINER Stelle, im Abschnitt zu v0.5.18 — zwei Orte fuer eine Zahl waren
genau der Grund, warum sie auseinanderliefen.

### Was in v0.5.18 dazugekommen ist — zwei Strassen- und Rallyeklassiker, als WIP

| Schluessel | Motor | Was Angabe ist | Zuendfolge, Bankaufteilung |
|---|---|---|---|
| `countach` | Lamborghini Countach LP500 | 5,0-l-V12, 60 Grad, sechs Weber-Doppelvergaser, ~7500/min | 1-7-4-10-2-8-6-12-3-9-5-11, Haelften |
| `impreza99` | Subaru Impreza WRX STI 1999 | EJ20 2,0-l-Boxer-4, Turbo, ~7500/min | 1-3-2-4, ungerade/gerade |

**Beide sind als WIP gekennzeichnet: nach Gehoer geprueft ist keiner.**

**Was am Subaru gerechnet ist und was gewaehlt.** Der Boxer-Rumpel kommt beim Vorbild aus
UNGLEICH LANGEN Kruemmerrohren — das Rohr von Zylinder 1 laeuft um den Motor herum zum
Sammler, das von Zylinder 2 nicht, und deshalb kommen zwei gleich weit auseinanderliegende
Zuendungen ungleich am Sammler an. `cylinder_scatter()` traegt genau diese Art von Versatz:
fest je Zylinder statt zufaellig je Ereignis, also lernbar fuers Ohr. Gewaehlt ist die
Streuung — `scatter_t` 0,030, das sind drei Prozent eines 720-Grad-Zyklus oder gut 21 Grad
Kurbelwinkel bei einem Ereignisraster von 180 Grad. **Das Modell wuerfelt dieses Muster (fest
verankert am Seed), es rechnet es nicht aus Rohrlaengen.** Die Art der Unregelmaessigkeit
stimmt, ihr genaues Muster nicht.

Die Bankaufteilung dagegen ist Angabe und keine Wahl: 1 und 3 auf der einen Seite, 2 und 4
auf der anderen ergibt je Bank zwei Zuendungen im Abstand von 180 Grad und dann 540 Grad
Pause. Eine Bank redet, dann die andere — nachgerechnet als `[[0, 180], [360, 540]]`.

**Und beim Countach gilt derselbe Vorbehalt wie beim Maserati:** `banks_from_order()` legt
Zuendereignis *i* immer auf *i* · 720/n, unabhaengig vom Bankwinkel. Die 60 Grad des Countach
und die 60 Grad des 330 P4 sind fuer dieses Modell dieselbe Zahl; die beiden V12
unterscheiden sich in Drehzahl (7500 gegen 8200), Rohrlaenge (26 gegen 20 Zoll, also 130
gegen 169 Hz Resonanz) und Saettigung — nicht im Bankwinkel.

Gewaehlt und als solches benannt: `primary_in` (26 Zoll fuer einen Strassenauspuff mit
Daempfer gegen 20 Zoll fuer einen Rennkruemmer), `noise` 0,14 fuer sechs Weber ohne
gemeinsamen Sammler, `pulse_ms` 4,6 und `bright` 0,38 beim Turbo — ein Lader daempft die
Druckspitze, und genau darum klingt ein aufgeladener Motor dumpfer als ein Sauger gleicher
Groesse.

Damit sind es **16 Motoren mit 85 Schleifendateien**.

### Was in v0.7.10 dazugekommen ist — zwei Alltagsklassiker, als WIP

BESTELLT: "motorsounds: ford tudor slantback 1937 und vw käfer 1300 (herbie)."

| Schluessel | Motor | Was Angabe ist | Zuendfolge, Bankaufteilung |
|---|---|---|---|
| `fordtudor37` | Ford Tudor Slantback 1937 | 3,6-l-Flathead-V8 (221 ci), 90 Grad, Cross-Plane, ~85 PS, ~3800/min | 1-5-4-8-6-3-7-2, Haelften (dieselbe Folge wie `cross_plane_v8()`) |
| `kaefer1300` | VW Kaefer 1300 | 1,3-l-Boxer-4, luftgekuehlt, ~40 PS, ~4200/min | 1-4-3-2, Haelften (VW-Zaehlung: 1/2 eine Bank, 3/4 die andere) |
| `boxster986` | Porsche Boxster 986 | 2,5-l-Boxer-6, Saugmotor, ~204 PS, Begrenzer ~6900/min | 1-6-2-4-3-5, Haelften |

**Beide sind als WIP gekennzeichnet, und zwar staerker als die bisherigen WIP-Eintraege
oben.** Bei jenen war zumindest die Geometrie (Zylinderzahl, Zuendfolge, Bankaufteilung)
einer mitgelieferten technischen Tabelle entnommen. Hier gibt es keine solche Tabelle -
die Geometrie stammt aus allgemein bekannten Angaben zu diesen beiden Motorenfamilien
(Ford-Flathead-V8, VW-Typ-1-Boxer), recherchiert und nicht gemessen. Die sieben
Klangregler sind, wie bei allen 25 Motoren zuvor, nach Gehoer gesetzt - nur eben noch
nicht GEHOERT: diese Umgebung kann keinen Ton abspielen. Beide Eintraege sollten nach dem
ersten Anhoeren nachgezogen werden, bevor sie als fertig gelten.

**Der Flathead-V8** teilt sich Zuendfolge und Bankmuster mit `cross_plane_v8()` - der Ford
Flathead ist ein Motor aus derselben 90-Grad-Cross-Plane-Familie wie die spaeteren
amerikanischen Small-Blocks, nur mit seitlichen statt obenliegenden Ventilen. Genau diese
seitliche Ventilanordnung fuehrt beide Auspuffkanaele einer Bank siamesisch durch den
Motorblock zueinander, bevor sie den Kopf verlassen - der bekannte Grund, warum ein
Flathead gedaempft statt scharf klingt, umgesetzt als die niedrigste Helligkeit
(`bright` 0,26) im ganzen Satz.

**Der Kaefer-Boxer** bekommt denselben Bauartcharakter wie der Subaru oben (siehe die
Begruendung bei `impreza99`): zwei Zuendungen je Bank im Abstand von 180 Grad, dann 540
Grad Pause, weil auch hier zwei ungleich lange Kruemmerrohre zu einem gemeinsamen Sammler
fuehren. Die VW-eigene Zylinderzaehlung (1/2 eine Bank, 3/4 die andere) unterscheidet sich
von der des Subaru (1/3 eine Bank, 2/4 die andere), ergibt aber dieselbe physikalische
Bankstruktur. Das bekannte Kaefer-Klappern - Luftkuehlung ohne daempfenden Wassermantel,
dazu das Luefterrad auf der Kurbelwelle - ist hier nur als erhoehter `clatter`-Wert
angenaehert; das Luefterraeuschen selbst kennt dieses Modell nicht.

Damit sind es **27 Motoren mit 142 Schleifendateien**.

### Was in v0.4.52 herausgefallen ist

Bis dahin waren es siebzehn Motoren mit 68 Schleifendateien. Acht sind heraus, und der
Grund ist bei beiden Gruppen derselbe: sie benannten kein Auto, das man kennt.

* **Sechs generische, gerechnete** — ein Strassen-Porsche (Boxer-6), ein Turbo-Reihensechser,
  ein Flat-Plane-V8, ein V10, ein Dreizylinder-Turbo und ein Formel-1-V12 nach dem Ferrari
  412 T2. Der V12 ist durch den 2026er V6 ersetzt: ein aktuelles Auto statt eines aus 1995.
* **Zwei Aufnahmen** — die Corvette C6 und ein zweiter Porsche, beide aus Aufnahmematerial
  geschnitten. Damit ist jetzt **jeder** Motor in diesem Ordner synthetisch, und der
  Unterschied, den dieses Dokument aufmacht, betrifft nur noch die Umgebungsgeraeusche.

Dazu sechs weitere Dateien, die von nichts gelesen wurden: drei `*_accel.ogg`, die in keiner
Datei standen, und drei `*_demo.ogg`, die nur ein `accel`-Block in `fx.json` nannte — den
kein Code las. Gefunden bei der Durchsicht auf nicht verdrahtete Teile, nicht beim Aufraeumen
der Motoren.

Damit waren es 70 statt 106 `.ogg`-Dateien. Mit den vier historischen Motoren oben waren es 86, mit der Baenderleiter sind es 101.

### Die zwei Quietschtoene, und warum es zwei sind

Seit v2.1.9 nur noch der Ersatz, solange die Aufnahmen `reifen_*.ogg` und `bremse_*.ogg` nicht geladen
sind (siehe "Rennstrecke: Boden, Randstein, Wetter, Natur, Reifen und Bremsen").

Bremse und Reifen quietschen nicht gleich, und ein Ton fuer beides waere fuer eines von
beiden falsch. Gemessen an ihrem eigenen Material:

| Ton | Laenge | Frequenzschwerpunkt | Naht (Verhaeltnis zum mittleren Schritt) |
|---|---|---|---|
| `brake_squeal.ogg` | 1,40 s | 3382 Hz | 1,41 |
| `tyre_squeal.ogg` | 1,60 s | 1473 Hz | 0,57 |

Das Bremsenquietschen ist **tonal und schmal**: drei enge Resonanzen bei 2,85 / 4,18 /
5,62 kHz mit Guete um 50, wie die Reibpaarung Belag gegen Scheibe. Es pfeift.

Das Reifenquietschen ist eine Groessenordnung tiefer und **breit**: Resonanzen bei 620 / 980 /
1650 Hz mit Guete um 12, dazu ein deutlich schwererer Rauschanteil (0,42 gegen 0,18), weil
der breitbandige Teil beim Reifen der Klang SELBST ist - Gummi, das auf Asphalt schert - und
nicht Fuellung unter einem Ton. Es scheuert.

Die **Tonhoehe ist absichtlich nicht eingebacken.** Der Spieler veraendert die
Abspielgeschwindigkeit mit der Reibkreis-Ausnutzung, so wie ein echtes Quietschen steigt,
wenn der Reifen sich seiner Grenze naehert. Ein eingebackener Verlauf wuerde dagegen
arbeiten und die Naht der Schleife hoerbar machen.

Beide sind zirkular konstruiert, im Frequenzbereich statt mit einem Zeitfilter: ein
Zeitfilter liesse die zwei Enden der Schleife nicht zusammenpassen, und eine Naht in einem
Ton, der ueber ganze Kurven laeuft, faellt weit mehr auf als eine in einem Einzelschlag.

### Die Rennmotoren, und was an ihnen Angabe ist und was Wahl

Aus den technischen Angaben kommen Zylinderzahl, Bauart, Kurbelwelle, Drehzahl und die
Zuendfolge. Aus der Zuendfolge folgt die Bankaufteilung, und daraus kommt der Charakter,
weil jede Bank ihren eigenen Kruemmer hat. Dabei entscheidet die Nummerierung des
Herstellers mit: GM zaehlt ungerade Zylinder links, Mercedes und BMW die erste Haelfte.
Unter der falschen Konvention wird aus der Ferrari-Folge `1-2-3-4-5-6` Unsinn
(120/120/480 Grad je Bank statt gleichmaessig 240).

**Nicht** aus den Angaben kommen Hubraum, Bohrung und Hub: das Modell synthetisiert
Zuendereignisse und rechnet keine Gasdynamik, es gibt also keine Groesse, in die ein
Hubraum eingehen koennte. Rohrlaenge, Impuls, Helligkeit, Rauschen, Klappern und Saettigung
sind nach Gehoer gesetzt.

Der achte, der Porsche 911 GT3 R, kam mit v0.4 dazu. An ihm ist die Bankaufteilung der
ganze Charakter, und sie ist nachgerechnet: Porsche zaehlt 1-2-3 auf der einen und 4-5-6 auf
der anderen Bank, und die Zuendfolge 1-6-2-4-3-5 ergibt damit zwei EXAKT gleichmaessige
Baenke im strengen Wechsel (0/240/480 gegen 120/360/600, Abstaende jeweils 240 Grad). Genau
deshalb klingt ein Boxer-6 hart und sauber und blubbert nicht - es gibt nichts Ungleiches zu
mischen. Unter der GM-Zaehlweise ergaebe dieselbe Zuendfolge 480/120/120 Grad je Bank, also
einen Motor, der dreimal kurz hintereinander auf einer Bank zuendet und dann eine
dreiviertel Umdrehung schweigt: zweiter bestaetigter Fall dieser Falle nach dem Ferrari 296.

Bei ihm sind zwei der gewaehlten Werte begruendet und nicht nur nach Gehoer gesetzt. Die
Rohrlaenge 20,5 Zoll (165 Hz) ist kuerzer als beim vorhandenen synthetischen Porsche mit
22,81 Zoll (148 Hz), weil DER ein Strassenmotor ist - ein Rennkruemmer ist kuerzer, und
kuerzer heisst hoeher; 165 Hz liegt dabei noch unter der Zuendrate bei 5500/min (275 Hz), es
droehnt also nicht. Und der Rauschanteil 0,17 ist der hoechste aller acht: das sind die
sechs Einzeldrosseln, die keinen gemeinsamen Sammler haben, der das Ansauggeraeusch daempft.
Hubraum, Bohrung, Hub und Verdichtung (4194 cm3, 104,5 x 81,5 mm, 13,2:1) gehen wie bei allen
anderen NICHT ein und stehen nur nachrichtlich im Namen.

Drei der sieben aelteren sind im Original aufgeladen (Ferrari 296 GT3, BMW M4 GT3, Aston Martin
Vantage GT3). Dieses Modell hat **keinen Lader**: Geometrie, Kurbelwelle und Zuendfolge
stimmen, der Ladedruck fehlt. Der Charakter der Bauart bleibt, das Pfeifen nicht.

Beim Corvette Z06 GT3.R widersprechen sich zwei gelieferte Angaben: die Kurbelwelle ist als
Flat-Plane (180 Grad) angegeben, die Zuendfolge `1-4-3-6-8-5-2-7` ergibt unter
GM-Nummerierung aber 180/270/180/90 Grad je Bank — die Signatur einer Cross-Plane, und
zeichengleich mit dem LS7.R des C6.R. Gebaut ist er nach der **Kurbelwelle**, weil die den
Klang entscheidet und weil sonst zwei Motoren identisch klingen wuerden und der Name
„Flat-Plane“ falsch waere.

Das Modell folgt dem Ansatz von ange-yaghi/engine-sim (MIT-Lizenz):
Zuendereignisse als Druckimpulse, gefaltet mit der Resonanz des
Auspuffkruemmers, dazu Ventiltrieb-Klappern im Nockenwellentakt,
Zuendungenauigkeit, Saettigung und Fehlzuendungen im Schubbetrieb. Der
Charakter entsteht aus den Zuendabstaenden: ein gleichmaessig zuendender
Sechszylinder klingt anders als ein V8 mit Cross-Plane-Kurbelwelle, dessen
Baenke ungleich zuenden — daher das Blubbern.

Die Fahrzeugnamen bezeichnen das nachempfundene Motorkonzept, nicht eine
Aufnahme des jeweiligen Fahrzeugs.

## Ansagen: eine Windows-Systemstimme, keine Aufnahme eines Menschen

BESTELLT: "Kannst du die englischen und deutschen Ansagen zu Regen usw. aufnehmen
und dann einen Funk-Filter draufsetzen, sodass es auch klappt, wenn ein Browser es
nicht unterstuetzt? Rundenzeiten geht natuerlich nicht, das kann computergeneriert
bleiben." "Aufgenommen" heisst hier: vorab in eine Datei gerendert, nicht von einem
Menschen gesprochen. `tools/voice_synth.py` erzeugt die fuenf festen Meldungen
(Schaden kritisch, Tank fast leer, Reifen abgefahren, Regen an, Regen aus) je
einmal auf Deutsch und Englisch ueber die zwei auf dem Baurechner installierten
Windows-Stimmen (`Microsoft Hedda Desktop` fuer Deutsch, `Microsoft Zira Desktop`
fuer Englisch, ueber .NET System.Speech), dann durch einen Bandpass (320-3000 Hz),
eine leichte Saettigung und einen Auf-/Abschaltklick, alles in `tools/voice_synth.py`
selbst (numpy, keine weitere Bibliothek).

Das ist derselbe Funk-Effekt, den ein fruehrer, inzwischen wieder entfernter
Live-Filter in `ansage()` (`src/80-sound.js`) auf der ECHTEN Browserstimme
versucht hatte - siehe der Kommentar dort. Er scheiterte an genau einer Stelle:
`SpeechSynthesisUtterance` gibt der Seite keinen Audioknoten, es gibt also nichts,
wo ein Filter dazwischen koennte. Eine vorab gerenderte Datei hat dieses Problem
nicht - sie ist ein ganz normaler `AudioBuffer`, geladen und abgespielt genau wie
jeder Motor- oder Effektton (`loadVoiceSamples()`/`playAnsageClip()` in
`src/80-sound.js`, `audio/voice.json`).

**Sie ersetzen die live gesprochene Ansage nicht.** Jeder Browser mit
`speechSynthesis` hoert weiterhin die echte, live erzeugte Stimme wie bisher,
unveraendert - die Aufnahmen greifen nur als Fallback, wenn es `speechSynthesis`
gar nicht gibt. Rundenzeiten haben aus demselben Grund keine Aufnahme: sie tragen
eine Zahl, die sich jede Runde aendert, eine feste Datei kann sie nicht sagen -
sie bleiben live und fallen ohne `speechSynthesis` einfach aus, wie zuvor.

## Aus Pixabay-Aufnahmen geschnitten (lizenzfrei)

Hier wird tatsaechlich Aufnahmematerial verwendet — die Pixabay-Lizenz erlaubt
das, und es gab keinen Grund zu modellieren, was eine gute Aufnahme schon
liefert.

- **Corvette C6** (`corvette_idle/mid/high.ogg`) — aus
  `astonmartinvantagev12-chevrolet-corvette-c6-sound-effect-360531.mp3`.
  Basisdrehzahlen aus der gemessenen Zuendfrequenz abgeleitet (V8, vier
  Zuendungen je Kurbelwellenumdrehung). Zwei Korrekturen nach einer Rueckmeldung, sie klinge
  zu hoch: die Zuendfrequenzen von `mid` und `high` waren um rund 10 Prozent zu tief
  deklariert (gemessen 303 und 332 statt 269 und 301 Hz). Die eigentliche Ursache war aber
  die Streckung - `high` stand bei 4522/min, also lief die Schleife bei 9000 Redline am
  2.0-Anschlag. Der Faktor `rpmScale` 0,62 ist eine ausdrueckliche
  Geschmacksentscheidung und keine Messung; er weicht bewusst von der geometrischen
  Zentrierung ab, die beim Porsche verwendet wird, weil die Corvette danach immer noch zu
  hoch klang. Was NICHT zutraf: eine Oktavverwechslung. Gemessen traegt 118,4 Hz bei
  `idle` allein 40 Prozent der Energie, f0/2 und f0/4 je 0,01 Prozent.
- **Porsche (Aufnahme)** (`porsche_rec_idle/mid/high.ogg`) — aus einer eigenen Aufnahme
  des Nutzers (`porschesound/Porsche sounds.m4a`, nicht Teil dieses Repos, nicht Pixabay).
  Geschnitten von `tools/porsche_rec.py`. Die Aufnahme deckt nur 3230 bis 4522/min ab, also
  1:1,40 gegen die 1:6 der App; der Faktor `rpmScale` 0,961 zentriert sie geometrisch auf
  den Bereich der App, damit sie an beiden Enden etwa gleich stark klemmt. Ein erster
  Versuch nagelte stattdessen das obere Band an die Drehzahlgrenze und schob damit alles
  nach unten, bis die Schleife am unteren Ende eine Oktave zu tief lief.
  Steht als eigenes Profil neben dem synthetischen Porsche, damit beide vergleichbar sind.
- **Strecken-Ambience** (`amb_bed.ogg`, `amb_pass_0..4.ogg`) — aus
  `fjc_media-sounds-of-nuerburgring-engines-of-classic-race-cars-234929.mp3`.
  Der Teppich ist der Abschnitt mit der geringsten Energieschwankung, die
  Vorbeifahrten sind die mit der hoechsten.
- **Hupen f&uuml;r die Lichthupe** (`horn_car`, `horn_ship`, `horn_donkey`, `horn_goat`,
  `horn_fart`, `horn_fart2`) — aus sechs Pixabay-Aufnahmen, geschnitten von
  `tools/horn_sounds.py`.
  Zwei Entscheidungen dabei, beide gemessen begruendet: geschnitten wird auf das LAUTE
  EREIGNIS und nicht auf die erste Nicht-Stille (die Ziege meckert in der Quelldatei erst
  nach 3,3 s, ein Schnitt auf 2 s Hoechstdauer behielt also nur den Vorlauf und das Meckern
  war weg), und angepasst wird auf gleichen RMS statt gleiche Spitze (bei
  Spitzennormalisierung verschwindet der kurze Furz gegen die durchgehend laute
  Schiffshupe). Ergebnis: alle sechs bei RMS 0,130, Anschlagzeiten 60 bis 648 ms.

  Der sechste, `horn_fart2`, kam mit v0.4 dazu und wurde vom Nutzer geliefert
  (`freesound_community-fart-83471.mp3`, freesound community ueber Pixabay). Dieselbe
  Behandlung. Er ist mit 0,163 s der kuerzeste von allen, und das ist geprueft und kein
  Schnittfehler: die Rohdatei hat 0,24 s Vorlaufstille, und die gesamte Energie liegt
  gemessen zwischen 0,244 und 0,41 s. Der Schnitt enthaelt also 100 Prozent davon - der Ton
  IST so kurz.
- **Boxenstopp-Schlagschrauber je Radpaar** (`pit_wrench_paar.ogg`, seit v1.1.42) — aus
  `soundeffectsparty-pneumatic-impact-wrench-loosening-bolts-502995.mp3`:
  Sound Effect by [Jun Su](https://pixabay.com/de/users/soundeffectsparty-54949351/?utm_source=link-attribution&utm_medium=referral&utm_campaign=music&utm_content=502995)
  from [Pixabay](https://pixabay.com//?utm_source=link-attribution&utm_medium=referral&utm_campaign=music&utm_content=502995),
  Pixabay-Inhaltslizenz (https://pixabay.com/service/license-summary/).
  Bearbeitet mit `tools/pit_wrench_pixabay.py`: vier der fuenf Schrauberstoesse ausgeschnitten
  (7,27 s, 11,25 s, 13,39 s, 17,28 s der Quelle), Hochpass 120 Hz und Tiefpass 9 kHz, Blenden
  4 ms/60 ms, je zwei Stoesse leicht versetzt uebereinandergelegt (zwei Mechaniker: loesen bei 0 s,
  anziehen bei 1,28 s), auf -3 dBFS. Die App spielt die 2-s-Folge je Radpaar einmal (erst hinten,
  dann vorn). Die Lizenz erlaubt Nutzung und Bearbeitung ohne Namensnennung, verbietet aber die
  Weitergabe als Einzeldatei: das Original liegt deshalb NICHT im Repo, und `pit_wrench_paar.ogg` ist
  nur als Teil von OmegaSim gedacht, nicht zur Weitergabe fuer sich allein.

Die unbearbeiteten Quelldateien sind nicht Teil dieses Repos.

### Boxenstopp-Schleifen (`pit_wrench`, `pit_fuel`, `pit_repair`)

Seit v1.1.42 ersetzt der aufgenommene Schrauber je Radpaar (`pit_wrench_paar.ogg`, oben unter
Pixabay) die gerechnete Schleife `pit_wrench`; die bleibt als Rueckfall, falls die Datei fehlt.

Erzeugt von `tools/pit_sounds.py` (Tanken und Reparatur) bzw. `tools/engine_fx.py`
(Schlagschrauber). Alle drei sind Schleifen, weil sie so lange laufen wie ihre
Aufgabe. Schleifen werden **zirkular** im Frequenzbereich gebaut, sonst klickt die
Naht bei jedem Durchlauf; das Skript gibt den gemessenen Nahtsprung mit aus
(0,74 bzw. 0,25 relativ zum mittleren Schrittbetrag).

Reparatur und Schlagschrauber laufen absichtlich gleichzeitig und wurden deshalb
unterscheidbar angelegt: der Schrauber ist ein schneller, gleichmaessiger
Hammerzug (~26 Hz), die Reparatur wechselt zwischen Klopfen und Ratschenzuegen.

**Die Reparatur klang zweimal nach einem Lied**, und zweimal war die Ursache dieselbe:
jeder Schlag bekam eine gewuerfelte Grundfrequenz zwischen 150 und 240 Hz, und das sind
acht Halbtoene. Zwoelf Schlaege in einer Schleife von 2,4 s, die sich ewig wiederholt,
sind damit eine zwoelftoenige Melodie. Der erste Versuch behandelte das Abklingen - das
nimmt dem EINZELNEN Schlag die Tonhoehe, aber die Melodie steckt zwischen den Schlaegen.

Jetzt schlagen alle Klopfer auf **eine** Grundfrequenz (196 Hz, Streuung 0,18 Halbtoene;
ein Viertelton sind 0,5), weil ein Blechner auf dasselbe Blech schlaegt. Dazu kommen
Ratschenzuege: Transienten von ein bis zwei Millisekunden, die grundsaetzlich keine
Tonhoehe tragen koennen.

Der ausgegebene Pruefwert ist ausdruecklich das **Protokoll des Erzeugers** und keine
Spektralschaetzung. Der Grund ist gemessen: ein Schlag klingt in rund 6 ms ab, ein
Fenster von 40 ms gibt 25-Hz-Koerbe, und bei 196 Hz sind das 2,2 Halbtoene. Ein
Schaetzer, der groeber aufloest als der Effekt, den er messen soll, lieferte 4,16
Halbtoene Streuung fuer Schlaege, die alle auf derselben Frequenz erzeugt wurden.


## Rennstrecke: Boxenstopp, Crash, Fanfare, Flugzeuge und Hubschrauber (v2.1.6)

Aus echten, gemeinfreien Aufnahmen (CC0) geschnitten und gemischt von `tools/strecken_klang.py`; dort stehen die Zeiten der
Ausschnitte und jeder Filter. Die Rohdateien liegen nicht im Repo. Drei Sammlungen, alle auf archive.org bzw. GitHub als
CC0 1.0 / gemeinfrei gekennzeichnet:

* **SSE**: Sunset Editorial Sound Effects Library, USC School of Cinematic Arts,
  `https://archive.org/details/SSE_Library_<GRUPPE>` (Gruppen AIR, AIRCRAFT, CROWDS, DESTRUCTION, GLASS, MECHANICAL, METAL, TOOLS,
  VEHICLES)
* **GOLD**: USC Optical Sound Effects Library, "Gold Tape",
  `https://archive.org/details/GOLD_TAPE_03_Aircraft-Light_Planes`, `GOLD_TAPE_04_Aircraft-WWII_Fighters`,
  `GOLD_TAPE_08_09_10_11_Aircraft-Jets`, `GOLD_TAPE_28_29_30_Crowds`, `GOLD_TAPE_36_Helicopters`
* **VSCO**: VSCO 2 Community Edition, Versilian Studios (Sam Gossner), `https://github.com/sgossner/VSCO-2-CE`

| Klang | Quelle |
|---|---|
| `box_hoch.ogg`, `box_runter.ogg` (Druckluftheber) | SSE AIR "Carbon dioxide fire extinguisher, long blast", "Steam or fire extinguisher blasts"; MECHANICAL "Lock opens, could be door, gun or other small"; METAL "Metal hits against metal, foley"; VEHICLES "Car door movement" |
| `box_schrauber_auf_*.ogg`, `box_schrauber_zu_*.ogg` (Schlagschrauber) | SSE AIR "Carbon dioxide fire extinguisher, long blast"; METAL "Metal hits against metal, foley"; darunter leise `pit_wrench_paar.ogg` (Pixabay, siehe oben: nur als Teil von OmegaSim, nicht einzeln weitergeben) |
| `box_rad_ab.ogg`, `box_rad_an.ogg` (Raeder) | SSE METAL "Sliding metal scrapes", "Metal hits against metal, foley"; MECHANICAL "Lock opens ..." |
| `box_tank_an.ogg`, `box_tank.ogg`, `box_tank_ab.ogg` (Tankkupplung und Schlauch) | SSE AIR "Air nozzle spraying this way and that", "Steam or fire extinguisher blasts"; MECHANICAL "Lock opens ..."; METAL "Metal hits against metal, foley" |
| `box_haube_auf.ogg`, `box_haube_zu.ogg`, `box_klaps.ogg` | SSE VEHICLES "Car door movement"; MECHANICAL "Lock opens ..." |
| `box_reparatur.ogg` | SSE TOOLS "Riveting gun"; METAL "Metal hits against metal, foley"; MECHANICAL "Lock opens ..." |
| `box_spiel_gut.ogg`, `box_spiel_fehler.ogg` (Boxen-Minigame) | wie die Schlagschrauber (`pit_wrench_paar.ogg` auch hier) |
| `crash_leicht_*.ogg` | SSE DESTRUCTION "Huge skid and good crash bits"; METAL "Two cars crash foley, good metallic bump", "Car crash sweetener, sideswiping fender" |
| `crash_mittel_*.ogg` | SSE DESTRUCTION "Various side swipes and metallic crashes", "Huge skid and good crash bits", "Car hits two phone booths, metal & glass"; METAL "Two cars crash foley ...", "Car crash metal sweetener", "Car Crashes, four versions" |
| `crash_schwer_*.ogg` | SSE VEHICLES "Heavy short car crash", "Heavy automobile crash"; DESTRUCTION "Big heavy car crash", "Big auto car crash with glass", "Various side swipes ..."; METAL "Car Crashes, four versions", "Small metal and glass objects fall onto hard" |
| `crash_glas_*.ogg`, `crash_truemmer_*.ogg` | SSE GLASS "Large pane of glass breaks, dull, sweetener", "Small & medium glass breaking, many takes"; METAL "Small metal and glass objects fall onto hard", "Metal objects hitting and fall" |
| `crash_reifen.ogg` (Reifenstapel) | SSE DESTRUCTION "Car drives fast, crash into a pile of tires" |
| `crash_schleifen.ogg` (Leitplanke) | SSE METAL "Sliding metal scrapes" |
| `flug_trainer_*.ogg` | GOLD 03 "Ryan Light Plane Engine Idles"; SSE AIRCRAFT "Gas powered model airplane flies until motor" |
| `flug_p51_*.ogg` | GOLD 04 "P-51 Mustang By Multiple Times", "TBF Avenger Engine Drone", "WWII Fighters Engine Idle", "WWII Fighter Revs Engine" |
| `flug_stunt_*.ogg` | GOLD 03 "Light Plane Takeoff and Fly", "Light Plane Cessna Idles" |
| `flug_jet_*.ogg` | GOLD 08-11 "Constant Jet Noise", "F-105 Jet Constant Whine", "Jet Idles", "Jet Idle or Taxi" |
| `heli_h135_*.ogg`, `heli_rc_*.ogg` | GOLD 36 "Helicopter In Hovering", "Helicopter Idles-2 Speeds", "Small Helicopter Idle and Away"; SSE AIRCRAFT "Helicopter fly by" |
| `fanfare_sieg.ogg`, `fanfare_ziel.ogg` | VSCO: Trompeten, Posaunen, Hoerner, Tuba, Pauken, kleine Trommel, grosse Trommel, Becken. Die Melodie ist fuer OmegaSim gesetzt |
| `jubel.ogg` | GOLD 28-30 "Giant Crowd Cheering"; SSE CROWDS "Outdoor crowd reactions, cheering, very happy" |
| `glocke_letzte.ogg`, `drohne.ogg` | gerechnet (Glocke der letzten Runde aus ihren Teiltoenen; vier Rotoren mit Motorsummen), keine Aufnahme. Ebenso die Tiefen im Aufprall |

`audio/strecke.json` nennt je Klang Laenge und, bei Schleifen, den gemessenen Takt (Zuendungen oder Blattschlaege je Sekunde). Danach
stellt die App das Tempo der Schleife (`src/80j-strecken-klang.js`). Der gemeinsame Ausgang mit Raum, Kompressor und dem Platz im
Cockpit (`src/80i-klangraum.js`) ist gerechnet, ohne fremde Dateien.

## Rennstrecke: Boden, Randstein, Wetter, Natur, Reifen und Bremsen (v2.1.9)

Geschnitten und gemischt von `tools/strecken_boden.py`; dort stehen die Zeiten der Ausschnitte und jeder Filter. Die Rohdateien
liegen nicht im Repo. Alle Aufnahmen sind auf archive.org als CC0 1.0 (gemeinfrei) gekennzeichnet:

* **SSE**: Sunset Editorial Sound Effects Library, USC School of Cinematic Arts,
  `https://archive.org/details/SSE_Library_<GRUPPE>` (Gruppen METAL, RAIN, VEHICLES, WEATHER)
* **GOLD**: USC Optical Sound Effects Library, "Gold Tape", `https://archive.org/details/GOLD_TAPE_13_13.1_Cars`,
  `GOLD_TAPE_16_17_18_Ambience`, `GOLD_TAPE_46_Thunderstorm_Rain`, `GOLD_TAPE_55_56_Weather-Wind`
* **RED**: USC Optical Sound Effects Library, "Red Library", `https://archive.org/details/Red_Library_<GRUPPE>` (Gruppen Animals_Birds,
  Cars_1, Foley_Props_2, Foley_Props_3, Foley_Props_5, Footsteps_1 bis Footsteps_4, Nature_Rain, Water_1)

Die Bodenschleifen sind aus vielen kurzen Koernern dieser Aufnahmen neu gestreut (Schritte auf Kies werden so zu einem Reifen auf Kies),
darunter liegt gerechnetes Rollen. Die App mischt sie nach Boden, Tempo, Naesse und Rutschen (`src/80k-boden-wetter.js`,
`src/80l-reifen-bremsen.js`).

| Klang | Quelle |
|---|---|
| `boden_asphalt.ogg`, `wind_fahrt.ogg` (Abrollen, Fahrtwind) | gerechnet, keine Aufnahme |
| `boden_nass.ogg` | RED Nature_Rain "Rain on Hard Surface" (R22-16), "Steady Heavy Rain" (R30-25a) |
| `boden_kies_l.ogg`, `boden_kies_s.ogg`, `rally_steine.ogg` | RED Footsteps_3 "Footsteps on Gravel" (R11-01), Footsteps_1 "Running On Gravel" (R10-17) |
| `boden_erde.ogg` | RED Footsteps_4 "Slow Footsteps Deep Dirt" (R19-19), Foley_Props_2 "Much Movement in Dirt" (R19-20); dazu etwas Kies wie oben |
| `boden_matsch.ogg` | RED Footsteps_4 "Muddy Footsteps with Bridle Rattles" (R25-21), "Slow Footsteps Deep Dirt" (R19-19); Nature_Rain "Rain on Hard Surface" (R22-16) |
| `boden_schnee.ogg`, `boden_eis.ogg` | RED Footsteps_2 "Footsteps in Deep Snow" (R10-35); Eis dazu "Footsteps on Gravel" (R11-01), hoch gefiltert |
| `boden_gras.ogg` | RED Footsteps_2 "Footsteps in Leaves" (R10-44), Foley_Props_2 "Straw or Brush Rattles and Crackles" (R18-06) |
| `boden_steine.ogg` (Steine am Unterboden) | SSE METAL "Metal hits against metal, foley" |
| `boden_platsch_*.ogg` (Pfuetze) | RED Water_1 "Water Splashes" (R23-09) |
| `kerb_10.ogg`, `kerb_20.ogg`, `kerb_40.ogg`, `kerb_stoss.ogg` (Randstein) | gerechnete dumpfe Schlaege; das Klappern des Autos aus SSE VEHICLES "Car door movement" und METAL "Metal hits against metal, foley" |
| `rally_landung.ogg` | wie der Randstein |
| `rally_pfosten.ogg`, `rally_schild.ogg` | RED Foley_Props_5 "Break Sticks and Twigs" (R27-14); SSE METAL "Metal hits against metal, foley" |
| `rally_band.ogg` (Flatterband) | RED Foley_Props_5 "Heavy Cloth Fluttering or Torch" (R27-32), "Break Sticks and Twigs" (R27-14); Foley_Props_3 "Tent or Tarp Whoosh" (R24-18) |
| `regen_leicht.ogg` | RED Nature_Rain "Rain on Hard Surface" (R22-16) |
| `regen_stark.ogg` | RED Nature_Rain "Steady Heavy Rain" (R30-25a), "Rain Downpour" (R23-32) |
| `regen_dach.ogg` | SSE RAIN "Rain on a flat roof" |
| `donner_nah_*.ogg` | GOLD 46 "Treble-Heavy Thunder Crack" (G46-06), "Thunderclap and Roll" (G46-10); SSE WEATHER "Thunderclap; strong but dull", "Thunderclap; strong; distant" |
| `donner_fern_*.ogg` | SSE WEATHER "Thunderclap; strong; distant"; GOLD 46 "Rolling Thunder" (G46-11), "Thunder Roll with Wind" (G46-05) |
| `wind_baeume.ogg` | GOLD 55 "Wind in Trees" (G55-03) |
| `laub.ogg` | RED Footsteps_2 "Footsteps in Leaves" (R10-44), Foley_Props_3 "Crush Leaves and Twigs" (R22-38) |
| `laub_durch_*.ogg` (durch die Krone) | wie `laub.ogg`, dazu RED Foley_Props_2 "Straw or Brush Rattles and Crackles" (R18-06), Foley_Props_5 "Break Sticks and Twigs" (R27-14) |
| `voegel.ogg` | RED Animals_Birds "Bird Songs" (R04-34), "Small Bird Singing" (R30-35), "Small Bird Calling" (R30-38) |
| `grillen.ogg` | GOLD 16 "Noisy Crickets" (G16-06) |
| `reifen_schub.ogg` (Gummi schabt) | SSE VEHICLES "Choice heavy car skids, medium distance", "Big optical car skids", "Car skids around corner, multiple takes", "Ford fast in & skid in parking garage"; davon nur das Reibgeraeusch ohne den Ton |
| `reifen_quietsch_*.ogg` | SSE VEHICLES "Big optical car skids", "Car skids around corner, multiple takes", "Ford fast in & skid in parking garage", "Dull car skids, might work as sweeteners", "Several skids in parking structure, small"; auf eine gemeinsame, tiefere Tonhoehe gezogen |
| `reifen_abs.ogg` | wie `reifen_schub.ogg`; das Klopfen der Ventile gerechnet und aus SSE METAL "Metal hits against metal, foley" |
| `bremse_reib.ogg` (Belaege an der Scheibe) | SSE METAL "Sliding metal scrapes" |
| `bremse_quietsch_*.ogg` (kurz vor dem Stehen) | GOLD 13 "Old Car In and Squeak" (G13.1-20), "Squeaky Brakes" (G13-37); RED Cars_1 "Large Old Car Starts and Stops with Brake Squeaks and Gears" (R03-34) |

## Nachpruefbarkeit der synthetischen Motoren

`tools/engine_synth.py` gibt fuer jede erzeugte Schleife vier Messwerte aus — ohne Zahl im
Text, weil eben diese Zahl schon dreimal veraltet ist. Jeder
einzelne pruefte eine Behauptung, die ohne ihn nur eine Absicht gewesen waere:

- **Zyklus-Verriegelung** — die Schleife ist per Konstruktion ueber ganze 720-Grad-Zyklen
  periodisch, also *muss* alle Spektralenergie auf ganzzahligen Vielfachen von `rpm/120`
  liegen. Trifft bei allen 28 zu. Zwei frueher benutzte Pruefungen waren falsch: "der
  lauteste Peak ist die Zuendfrequenz" (ist er nicht, und muss er nicht sein — welche
  Harmonische gewinnt, haengt an der Impulsschaerfe und daran, wie die Baenke eines V
  verschraenkt zuenden) und eine Autokorrelation der Huellkurve, die schlicht beliebige
  Werte lieferte.
- **Gleichanteil** — bei sechs der 28 Schleifen war der Gleichanteil die *staerkste*
  Spektralkomponente. Er verschenkt Aussteuerung und kann an der Naht ticken. Jetzt 0,000
  ueberall.
- **Kodierdrift** (`dn`, `err`) — Vorbis arbeitet blockweise, und der Browser legt die
  *dekodierte* Laenge in die Schleife. Ueberzaehlige Abtastwerte landen genau am Uebergang.
  Gemessen: `dn = 0` bei allen 28, die Laenge uebersteht den Kodierzyklus also exakt; die
  Wellenformabweichung liegt bei 0,05–0,11 vom Vollausschlag, die normale gehoerangepasste
  Vorbis-Abweichung bei q4.
- **Reproduzierbarkeit** — der Seed kam vorher aus `hash()`, das Python pro Prozess
  zufaellig macht: jeder Lauf erzeugte andere Sounds, und die eingecheckten Dateien waren
  nie reproduzierbar. Jetzt `zlib.crc32` ueber den Namen; zwei Laeufe liefern
  byte-identische WAVs. Die `.ogg` unterscheiden sich trotzdem, weil libvorbis eine
  zufaellige Bitstream-Seriennummer in den Container stempelt — dafuer sind die WAVs in
  `audio-work/` da.

Was **nicht** geprueft ist: wie es klingt. Dass die Zuendstruktur richtig ist, sagt nichts
darueber, ob ein Motor ueberzeugt.

## Rundenzeit-Ansage (seit v0.8.43)

`audio/zahl_*.ogg` (Zahlen 0-60, "Komma", "Minute(n)", "Bestzeit", je Deutsch und Englisch),
erzeugt mit `tools/voice_zahlen.py`, danach band-begrenzt wie die anderen Ansagen:

* **Piper TTS** 2023.11.14-2, MIT-Lizenz, https://github.com/rhasspy/piper
* **Deutsch:** Stimme `de_DE-thorsten-medium`, Datensatz Thorsten-Voice von Thorsten Mueller,
  CC0 (https://github.com/thorstenMueller/Thorsten-Voice). Laut Modellkarte ist das Modell von
  der englischen Piper-Stimme "lessac" feinabgestimmt, deren Datensatz (Blizzard Challenge 2013)
  eigene Bedingungen hat.
* **Englisch:** Stimme `en_US-ljspeech-medium`, Datensatz LJ Speech, gemeinfrei
  (https://keithito.com/LJ-Speech-Dataset/), von Grund auf trainiert.

Beide Stimmmodelle stammen von https://huggingface.co/rhasspy/piper-voices und sind nicht
im Repository, nur die erzeugten Clips.

## Rennstand-Ansage

78 vorproduzierte Clips (`rennstand_ext_*.ogg`, 39 pro Sprache DE/EN).
Erzeugung: `tools/voice_rennstand_erweitert.py`; Manifest:
`audio/rennstand-erweitert.json`. Zahlenclips aus `audio/zahlen.json`
werden wiederverwendet. Keine Stimmmodelle oder Roh-WAVs im PR.

Stimmen und Funkfilter wie bei der Rundenzeit-Ansage: Piper,
`de_DE-thorsten-medium` und `en_US-ljspeech-medium`. Die vorstehenden
Herkunfts- und Lizenzhinweise zu Piper, Thorsten/lessac und LJ Speech gelten
auch fuer diese erzeugten Aufnahmen. Modelle:
https://huggingface.co/rhasspy/piper-voices

Der deutsche Rundenanfang wird mit „Nach Runde.“ erzeugt. Fahrzeugmodelle
umfassen auch VW Kaefer. Herstellerbezeichnungen dienen nur der vom Benutzer
gewaehlten Fahrzeugkennung; keine Beteiligung oder Unterstuetzung der Hersteller.

## Tiefer Schaltklang (v1.2.24)

`shift_up_tief.ogg` und `shift_down_tief.ogg` erzeugt `tools/shift_tief.py`: der synthetische
Schaltschlag `paddle_shift()` aus `tools/engine_fx.py` (eigene Rechnung, AGPL wie OmegaSim) plus
12 ms später der Auspuffknall `sd_backfire_0.ogg` (Speed Dreams, **Free Art License 1.3**, siehe
oben). Die bisherigen `shift_up.ogg` / `shift_down.ogg` bleiben für den Schalter „Schaltklang: alt“.

## Tutorial-Stimme (v1.3.15, erweitert v1.3.31)

32 Sprachclips je Sprache (`tutorial_*_de.ogg`; seit 1.3.94 auch `tutorial_*_en.ogg`, siehe unten; seit v1.3.31 auch Rolle, Bahn/Boden, Licht, Regen und Regenreifen; seit v1.3.66 ein Boxenstopp statt zwei, dazu Rueckwaertsgang und Handschaltung), Manifest mit Datei, Dauer und Wortlaut:
`audio/tutorial.json`. Erzeugung: `tools/voice_tutorial.py` (Piper, danach ffmpeg: Stille
abschneiden, Hochpass 70 Hz, Lautheit auf -16 LUFS, Ogg Vorbis). Kein Funkfilter.
Piper bekommt je Clip einen eigenen Sprechtext mit Lautschreibung fuer englische Woerter
(Einfuehrung statt Tutorial, Aepp, Ahkehd, Omega-ssimm, Mass-taeng, Kontroller, Mannschaft),
der Schirm zeigt die normale Schreibung. Seit der Nachbesserung zu 1.3.24 laeuft Piper mit
UTF-8-Eingabe; vorher wurden die Umlaute unter Windows als Zeichensalat gesprochen.

* **Software:** piper-tts 1.8.0 (https://github.com/OHF-voice/piper1-gpl, GPL-3.0). Die Lizenz
  des Programms erstreckt sich nicht auf die damit erzeugten Aufnahmen.
* **Stimme:** `de_DE-kerstin-low` von https://huggingface.co/rhasspy/piper-voices (Modell MIT),
  Datensatz "Kerstin", CC0. Das Modell ist nicht im Repository, nur die erzeugten Clips.

* **Englische Stimme (seit 1.3.94, jetzt ljspeech):** `en_US-ljspeech-medium` von https://huggingface.co/rhasspy/piper-voices,
  32 Clips `tutorial_*_en.ogg`, Abschnitt `en` in `audio/tutorial.json` (`en_stimme`). Erzeugung:
  `tools/voice_tutorial.py --sprache en` (dieselbe Kette wie Deutsch; die englischen Texte stehen nur
  im Manifest). Das Modell ist nicht im Repository.
  Datensatz LJ Speech, gemeinfrei (https://keithito.com/LJ-Speech-Dataset/), von Grund auf trainiert;
  dieselbe Stimme wie die englischen Rennansagen (Rundenzeit, Rennstand, Rennereignisse, Zufallsevents).

Spanisch hat keine eigenen Aufnahmen: dort zeigt die App den uebersetzten Text und spricht ihn,
wenn vorhanden, mit der Sprachausgabe des Geraets (speechSynthesis). Englisch ohne Clip ebenso;
Deutsch ohne Clip bleibt still (der Text steht da).
Die Nennung "Ford Mustang" bezeichnet nur den gewaehlten Motorklang; keine Beteiligung oder
Unterstuetzung des Herstellers.

## Erweiterte Rennereignis-Ansagen

`rennereignis_*.ogg` werden lokal mit `tools/voice_rennereignisse.py` erzeugt:
Piper und die bereits fuer `voice_zahlen.py` verwendeten Modelle
`de_DE-thorsten-medium` / `en_US-ljspeech-medium`. Herkunft und Modellkarten
wie im bestehenden Abschnitt zu den Zahlenclips. Funkfilter ohne Knacken
aus `voice_zahlen.py`; keine Nutzerstimme und kein Onlinedienst.
116 neue Satz-/Zahlbausteine; die bestehenden Zahlen- und Fahrzeugclips
bleiben unveraendert. Die erzeugten Sprachdateien gehoeren in den PR.

## Zufallsevent-Ansagen

`zufallsevent_*.ogg` (Manifest `zufallsevents.json`) werden lokal mit
`tools/voice_zufallsevents.py` erzeugt: Piper (MIT) mit denselben Stimmen wie die
Zahlen- und Rennereignis-Clips, `de_DE-thorsten-medium` (Datensatz Thorsten-Voice,
CC0) und `en_US-ljspeech-medium` (Datensatz LJ Speech, gemeinfrei). Herkunft und
Modellkarten wie im Abschnitt zu den Zahlenclips. Dieselbe Nachbearbeitung
(Funkfilter ohne Knacken aus `voice_zahlen.py`, Spitzenpegel 0,85) und dasselbe
Format (22,05 kHz Mono-Vorbis) wie die Rennereignis-Clips; keine Nutzerstimme und
kein Onlinedienst. 91 Saetze je Sprache (Verschmutzung, Oelspur, Gelbe Flagge,
Truemmer links/rechts je Sektor 1-10 oder ganze Bahn, Durchfahrtsstrafe und
Tank-Leck je Spieler).

## Meisterschafts-Ansagen

`meister_*.ogg` (Manifest `meisterschaft.json`) werden lokal mit
`tools/voice_meisterschaft.py` erzeugt: Piper (MIT) mit denselben Stimmen wie die
Zahlen-, Rennereignis- und Zufallsevent-Clips, `de_DE-thorsten-medium` (Datensatz
Thorsten-Voice, CC0) und `en_US-ljspeech-medium` (Datensatz LJ Speech, gemeinfrei).
Dieselbe Nachbearbeitung (Funkfilter ohne Knacken aus `voice_zahlen.py`) und dasselbe
Format wie die Rennereignis-Clips; keine Nutzerstimme und kein Onlinedienst.
21 feste Bausteine je Sprache (Willkommen, Event-Intro, Sieger, Meister); Zahlen und
Autonamen setzt die App aus den vorhandenen Zahlen- und Rennstand-Clips zusammen.

## Abgeleitete Klaenge fuer die Eigenbauten von Gnen54 (PR vom 07.12.2026)

`audio/sd_boxer_dunkel_*.ogg` (Porsche 911 GT3 von Gnen54) sind aus `sd_boxer_*.ogg` gerechnet (Speed Dreams 2.4,
`sc-boxer-96.wav`, Speed-Dreams-Team, gleiche Lizenz wie die Quelle, siehe `audio/loops.json` „sd_boxer“): um den
Faktor 0,84 tiefer gestimmt, Hoehen ab 2,6 kHz gedaempft, Bass +3 dB (ffmpeg, Schleifen nahtlos aus der dreifach
wiederholten Schleife geschnitten).
