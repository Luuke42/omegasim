# Stimmen: alles, was die App sagt

Vier Computerstimmen (Supertonic 3) haben jeden Satz der App gesprochen, deutsch und englisch. Spanisch nutzt Englisch.

| Stimme | Paket | sagt |
|---|---|---|
| Renningenieur (M1, über Helmfunk) | `stimme_funk_de/en` | Rundenzeiten, Sektorzeiten, Tank, Reifen, Schaden, Akku, Regen, Box, Statusansage |
| Streckensprecher (M3, über die Lautsprecher) | `stimme_sprecher_de/en` | Rennintro, Rennstand, Ergebnis, Flaggen, Strafen, Zufallsereignisse, Meisterschaft, Startruf |
| Rallye-Beifahrer (F4, über Helmfunk) | `stimme_beifahrer_de/en` | Pacenotes |
| Einführung (F2) | `tutorial_*_de/en.ogg` | Tutorial, echt und virtuell |

## Wie ein Satz entsteht

1. Eine Ansage baut nur ihren **Satz** (`lapSpeechText`, `rennstandText`, `zevAnsageText`, `meisterAnsageSatz` ...) und gibt ihn an
   `ansagenSprechen(text, sprache, wer)` in `src/80m-stimmen.js`.
2. `stimmeFolge()` sucht die wenigsten Aufnahmen, die zusammen genau diesen Satz ergeben. Jede wurde aus einem ganzen Satz geschnitten, und es gibt sie getrennt
   für Satzmitte und Satzende ("3" und "3."), damit die Betonung stimmt.
3. Kennt das Paket ein Wort nicht (ein eigener Autoname), spricht die Stimme des Geräts den **ganzen** Satz. Hat das Gerät keine
   (Android-App), kommt der Ersatzsatz ohne den Namen. Optionen, Ansagen, "Ansagestimme" schaltet das um.
4. Der Helmfunk wird beim Abspielen gerechnet (Bässe und Höhen weg, leicht angezerrt), ohne Knacken und Rauschen. Solange jemand spricht, ist der Motor leiser.

## Ein neuer Satz

1. Textfunktion in der App schreiben. Zahlen als Ziffern, Autos über `ansageAuto()` ans Satzende.
2. In `src/98v-stimmen-test.js` (`stimmenAlleSaetze`) den Satz mit aufzählen. Der Selbsttest "Stimmen: jeder Satz der App hat Aufnahmen" nennt dann die
   fehlenden Wörter.
3. In `tools/stimme_texte.py` den Trägersatz eintragen, zum Beispiel `'Noch ~ acht Runden.'`: gesprochen wird alles, behalten wird der Teil vor dem `~`.
4. Rechnen (Python 3.10 oder neuer mit numpy, scipy, onnxruntime und faster-whisper; dazu ffmpeg mit libopus). Es wird nur gesprochen, was im Arbeitsordner fehlt:

```
python tools/stimme.py --modell <supertonic-3> --werk <arbeitsordner> sprechen
python tools/stimme.py --werk <arbeitsordner> hoeren
python tools/stimme.py --werk <arbeitsordner> packen
python tools/build.py
```

`hoeren` lässt jeden Satz von einer Spracherkennung nachschreiben, `packen` nimmt von je drei Versuchen den besten, schneidet, gleicht die Lautstärke an und
schreibt `audio/stimme_*.ogg` (alle Bausteine hintereinander) mit dem Verzeichnis `audio/stimme_*.json`. Beide gehören ins Repository, Modell und
Arbeitsordner nicht. `tutorial` spricht die Einführung neu (`sprech` in `audio/tutorial.json`).

## Eine Automarke umbenennen

`RENNSTAND_MODELLWORT` (src/80c-rennstand.js) und `MODELLE` (tools/stimme_texte.py) gleich schreiben. Spricht man den Namen anders, als er geschrieben wird
("1303"), kommt er auch in `GESPROCHEN`. Danach `sprechen`, `hoeren` und `packen` nur für `sprecher_de sprecher_en`. Bis es die Aufnahme gibt, sagt der
Streckensprecher "der rote Wagen" (`stimmeKennt()`), und der Selbsttest "Stimmen: jeder Satz der App hat Aufnahmen" nennt die fehlende Marke.

Herkunft und Lizenz: `audio/CREDITS.md`, Abschnitt "Alles Gesprochene".
