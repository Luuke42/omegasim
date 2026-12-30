# Lokales Rennintro (Basis 1.1.44)

## Umfang

- Optionen -> Ansagen -> **Rennintro vor der Ampel** (`setting-announce-intro`).
- Standard AUS, gespeichert in der vorhandenen Selbstsicherung, unabhaengig von Fahrzeugpresets.
- Willkommen, Modus, Rundendistanz bzw. Minutenlimit, Pflichtboxenstopps, Teilnehmerzahl,
  vollstaendige Startaufstellung (Position, Farbe, Modell), Startwetter und Bereitschaft.
- Teilnehmer und Reihenfolge entsprechen dem Startschirm (inklusive NPCs/Spielerautos,
  ohne Safety Car/Reinigungsauto); die Identitaeten werden beim Introstart eingefroren.
- Ohne Farbzuordnung nur der Artikel, ohne Modellzuordnung "Wagen". Ein Teilnehmer wird
  mit "einen Teilnehmer" angekuendigt, bei leerem Feld null Teilnehmer und keine Positionen.
- Es spricht der Streckensprecher ([stimmen.md](stimmen.md)): Deutsch/Englisch; Spanisch nutzt wie bisher Englisch.
- Verwendet Rennstand-Sprechtempo, Lautstaerke und Hall. Ton aus bzw. Lautstaerke 0 ueberspringt das Intro.
- Ampel erst nach dem letzten Clip; Fruehstartueberwachung schon ab Intro-Beginn (raceState ist dann bereits countdown).
- Nicht in Challenges (eigener Ablauf mit Ampel, sonst vor jedem Versuch ein Intro).
- Training mit aktivem Intro bekommt die Ampel, ohne Intro weiter unmittelbarer Start.
- Ein Satz ohne Aufnahme wird ausgelassen (einmal im Protokoll); nur wenn keiner spielbar ist oder der Audiokontext fehlt, Start ohne Ansage.
- Lade-Timeout 20 s (das Paket des Streckensprechers ist eine Datei; nach dem Timeout laedt sie im Hintergrund weiter); maximale Ansagedauer 180 s
  mit Wiedergabe-Watchdog, damit auch groessere Startfelder vollstaendig angesagt werden.
- Abbrechen stoppt Audios und verhindert nachtraegliche Ampeln. Ausschalten waehrend des
  Intros beendet die Ansage und geht zur Ampel weiter.
- WLAN-Mehrspieler, vorgegebener Gruen-Zeitpunkt und Multiplayer-Plan: KEIN Intro.
  `97-sessions.js` und der gemeinsame Startplan werden nicht geaendert.

## Testen

1. Anwendung neu laden, bei lokalem Browser-Betrieb ggf. Strg+F5.
2. Optionen -> Ansagen -> Rennintro vor der Ampel einschalten.
3. Lokales Rundenrennen mit 5 Runden starten.
4. Erwartet: Willkommen, Modus, 5 Runden, trocken/regen, Bereitschaft; danach rote Lampen.
5. Im Intro abbrechen: keine spaetere Ampel und keine weiterlaufende Ansage.
6. Im Intro ausschalten: Ansage endet und die Ampel beginnt genau einmal.
7. Seite neu laden: Schalter bleibt gespeichert.
8. Schalter aus: bisheriger Start; Training weiterhin ohne Ampel.
