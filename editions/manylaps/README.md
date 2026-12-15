# manylaps

A set of replication studies of psychological findings using an online racing game setting.

**ManyLaps: Play a virtual racing game for science!**

ManyLaps runs in the browser only. There is nothing to install. Players give consent, age and gender once on the start
page, then choose a study from the list. The start page lists every study they have played and shows their results.
Only the first run of each study counts; players may play again, but repeated runs are marked as not counted.

Everyone drives under the same conditions: the same track (study 6: a straight corridor with gates instead; otherwise Balkonia with two straights instead of the pit lane, asphalt, red and yellow kerbs on both sides), the
same handling for every car, dry weather at midday, no other cars (except the opponent in study 3). Players choose a car model from Speed Dreams by its picture (in study 5 half of them get one drawn by lot); all
models drive exactly the same. There are no settings to change and nothing is heard except the car.

## Studies

| Study | Original | Preregistration |
|---|---|---|
| 1. Do players think they drive better than average? | Svenson (1981) | [study/btae/preregistration.html](study/btae/preregistration.html) |
| 2. Does a random number change how fast players expect to be? | Tversky & Kahneman (1974) | [study/anchoring/preregistration.html](study/anchoring/preregistration.html) |
| 3. Do players drive faster with an opponent? | Triplett (1898) | [study/competition/preregistration.html](study/competition/preregistration.html) |
| 4. Does a clear goal make players faster? | Locke & Latham (2002) | [study/goal-setting/preregistration.html](study/goal-setting/preregistration.html) |
| 5. Do players value a car more when they chose it? | Langer (1975) | [study/illusion-of-control/preregistration.html](study/illusion-of-control/preregistration.html) |
| 6. The Big Five by car: can players answer a personality questionnaire by driving through gates? | Donnellan et al. (2006), Mini-IPIP | Draft, no preregistration yet: [study/big-five/README.md](study/big-five/README.md) |

The `study` folder holds one folder per study with the preregistration (HTML with table of contents), the Quarto
source, the analysis code in R and mock data. See [study/README.md](study/README.md).

## Test mode

There is no ethics approval yet, so ManyLaps collects nothing. No data is sent anywhere. Records stay in the player's
browser and can be deleted on the start page. The page enforces this three times: a Content-Security-Policy
(connections only to this site), a guard that refuses every POST and every request to another host, and
`MANYLAPS_SENDEN = false` in the study code. There is no analytics, no service worker, no Bluetooth and no speech
output.

## Studies 2 to 6 (draft)

- **Study 2, anchoring.** After the practice lap, players are randomly shown a low or a high number (0.7 or 1.5 times
  their practice lap) and asked whether their best timed lap will be faster or slower. Then they estimate their best
  lap in seconds and drive three timed laps. The results show the estimate next to the best lap.
- **Study 3, competition.** Players drive the practice lap alone, then three timed laps either alone or with one
  opponent car (randomly assigned).
- **Study 4, goal setting.** After the practice lap, players randomly get either a specific target time for the three
  timed laps (90 % of their practice lap, also shown next to the lap counter while driving) or the instruction to do
  their best.
- **Study 5, illusion of control.** Players either choose their car or get one drawn by lot (randomly assigned). After
  the practice lap they rate how much they like driving it (0 to 100) and are offered to swap it for a random other
  car before the three timed laps.
- **Study 6, the Big Five by car.** Instead of the race track, a long straight corridor (asphalt, walls left and right)
  with one row of five gates at a time. A practice run through gates 1, 5, 3 checks whether players hit the gate
  they mean to (errors are counted, nobody is excluded). Then 20 statements of the Mini-IPIP (IPIP, public domain), each
  answered by driving through gate 1 (disagree strongly) to 5 (agree strongly); no time limit, braking and stopping
  allowed, speed limited; the study ends with a big green finish gate. This study is the first card on the start page. The results show the five scores with percentiles and 95 % ranges against the norms of
  Donnellan et al. (2006, Study 1, N = 2,663 US students), see [study/big-five/README.md](study/big-five/README.md).

Each study card on the start page shows a picture from the game (`img/`, taken on the ManyLaps track).

## Study 1: procedure (draft)

1. Start page: consent (placeholder text until the ethics approval), 18+ confirmation, age, gender (only once)
2. Choose a car model
3. Track and controls (keyboard, gamepad, touch)
4. One practice lap (not counted)
5. Rating before: "How well do you drive on this track compared with the other participants?" as a slider from 0 to
   100 (% of the others who drive worse; 50 means average)
6. Three timed laps
7. The same rating again
8. Results: lap times, best and mean lap, both ratings, a short explanation of the effect; back to the start page

Stored per run (local only): study, participant code, time, version, language, age, gender, car model, both ratings,
practice lap, the three laps, best and mean lap, input device, screen size class, number of aborted drives, counted
(first run) or not.

Language: ManyLaps is available in English only (portal, consent, all studies, results and the game's own menus), whatever
the browser or device language is. There is no language switch. The language field of a stored run is always `en`.

## Version history

- **0.6.2**: rebuilt on OmegaSim 1.9.15. Driving is unchanged for the studies: with the same scripted input, lap times, top
  speed, acceleration, braking distance and the Big Five corridor speed match 0.6.1 within 1 %. The kerbs stay raised (with
  rumble) as in 0.6.1; OmegaSim now defaults to flat kerbs. No new OmegaSim features are shown (no multiplayer, daily rooms,
  new cars or new displays).
- **0.6.1**: fixed speed and handling, no startup popup or image flash, Big Five banner at the bottom, closer gates.
- **0.6**: English only; Big Five first in the list, practice run through gates 1, 5, 3, full-sentence statements, car
  displays hidden, automatic gearbox downshifts when braking.
- **0.5**: study 6, the Big Five by car (Mini-IPIP answered by driving through gates 1 to 5).
- **0.4**: studies goal setting and illusion of control. **0.3**: studies anchoring and competition.
- **0.2**: start page with all studies, consent once, own results; car model chosen by picture (all drive the same).
- **0.1**: better-than-average study (test mode, no data collection).

## How this is built

This repository is generated; do not edit it by hand. The source lives in
[LukasRoeseler/btsr](https://github.com/LukasRoeseler/btsr) (OmegaSim), folder `editions/manylaps/`:

```
python tools/build_manylaps.py      # manylaps/index.html from src/ plus editions/manylaps/
python tools/manylaps_dateien.py    # records which files the page loads (editions/manylaps/dateien.txt)
python tools/manylaps_export.py --ziel <this folder>
python tools/manylaps_test.py --ordner <this folder>
```

`BUILD.txt` names the btsr commit. Run it locally with any static web server (for example `python -m http.server`),
not from `file://`.

## Licences

- Code: OmegaSim, GNU Affero General Public License v3.0 (`LICENSE`). The complete source is in the btsr repository.
- Car models and textures (Speed Dreams): Free Art License 1.3; vehicle data GPL-2.0-or-later (`LIZENZ.txt` in each
  folder under `img/autos/`).
- Sounds: see `audio/CREDITS.md`.
