# manylaps

A set of replication studies of psychological findings using an online racing game setting.

**ManyLaps: Play a virtual racing game for science!**

ManyLaps runs in the browser only. There is nothing to install. Players give consent, age and gender once on the start
page, then choose a study from the list. The start page lists every study they have played and shows their results.
Only the first run of each study counts; players may play again, but repeated runs are marked as not counted. After a
study, players can learn what it was about and how research works (see [Citizen science](#citizen-science)).

Everyone drives under the same conditions: the same track (study 6: a straight corridor with gates instead; otherwise
Balkonia with two straights instead of the pit lane, asphalt, red and yellow kerbs on both sides), the same handling for
every car, dry weather at midday, no other cars (except the opponent in study 3). Players choose a car model from Speed
Dreams by its picture (in study 5 half of them get one drawn by lot); all models drive exactly the same. There are no
settings to change and nothing is heard except the car. Only the quality of the picture depends on the device: every
drive starts with the best graphics, and the game lowers the quality by itself when a device is too slow to show it
smoothly. The quality level and the pictures per second are stored with every run.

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

## Citizen science

ManyLaps is planned as a citizen science project. Participants do not only deliver data, they also learn what their run
was good for. The results page of every study leads to an explanation in six short steps:

1. **The question.** What the original study did. Players guess the result first and then see it, together with what
   later studies found and the references.
2. **Your run.** Their own answers and lap times, the group they were in, and what we did not tell them before
   (debriefing).
3. **How we analyse it.** The plan, sorting out, looking at the data, calculating, interpreting. The page calculates the
   preregistered analysis in the browser from the mock data, which are clearly marked as simulated.
4. **The idea behind it.** One idea of research for each study, with a simulation to try out: sample size (study 1),
   chance and the *p* value (2), power (3), covariates (4), publication bias (5), measurement error (6).
5. **Your data.** What is stored and what for, the way from the run to the published result, download as a table (CSV) or
   complete (JSON), and deleting the run.
6. **Your turn.** Three questions with feedback, a forecast of the result, and a link for own ideas (GitHub issues).

The start page also leads to four pages behind the studies: how a study becomes knowledge, what happens to the data, a
research passport (studies played, ideas learned, forecasts) and a list of words. Underlined words explain themselves
when tapped. Every figure also has a table.

Rules that protect the studies:

- Explanations are offered after the participant's own run. Whoever wants to read first is told that the run will then
  not count (`vorwissen`, `gewertet: false`).
- The number of explanations opened before a run is stored (`kurse_vorher`) and used in a sensitivity analysis.
- Guesses, forecasts, quiz answers and ideas stay in the browser. They are not part of the data of a study.

We try to follow the [ten principles of citizen science](https://doi.org/10.17605/OSF.IO/XPR2N) (European Citizen
Science Association, 2015):

| Principle | In ManyLaps | Still open |
|---|---|---|
| 1 and 4. Active role in several stages | Playing, forecasting, checking the public plans, data and code, suggesting studies | A way to take part in the analysis of the real data |
| 2. A genuine science outcome | Six studies with a research question, five of them with a plan and analysis code | Data collection after the ethics approval |
| 3 and 5. Benefit and feedback | Own results, explanation after every study, the state of the project | Showing the real results on the same pages |
| 6. Limits and biases | Only first runs count, reading first excludes a run, `kurse_vorher`, preregistered exclusions | Who takes part is not representative |
| 7. Open data and open access | Plans, code and mock data are public | Publishing the anonymised data and the results |
| 8. Acknowledgement | | Naming the participants as a group in publications |
| 9. Evaluation | | Asking participants whether the explanations help |
| 10. Law and ethics | Test mode, no names, download and deletion | Ethics approval, final consent text, deleting runs that were already sent |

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
  opponent car (randomly assigned). The opponent is the same for everyone: it starts level with the player, drives about
  42.4 s per lap whatever the player does, and drives around a player who is in its way.
- **Study 4, goal setting.** After the practice lap, players randomly get either a specific target time for the three
  timed laps (90% of their practice lap, also shown next to the lap counter while driving) or the instruction to do
  their best.
- **Study 5, illusion of control.** Players either choose their car or get one drawn by lot (randomly assigned). After
  the practice lap they rate how much they like driving it (0 to 100) and are offered to swap it for a random other
  car before the three timed laps.
- **Study 6, the Big Five by car.** Instead of the race track, a long straight corridor (asphalt, walls left and right)
  with one row of five gates at a time. A practice run through gates 1, 5, 3 checks whether players hit the gate
  they mean to (errors are counted, nobody is excluded). Then 20 statements of the Mini-IPIP (IPIP, public domain), each
  answered by driving through gate 1 (disagree strongly) to 5 (agree strongly); no time limit, braking and stopping
  allowed, speed limited; the study ends with a big green finish gate. This study is the first card on the start page.
  The results show the five scores with percentiles and 95% ranges against the norms of Donnellan et al. (2006, Study 1,
  *N* = 2,663 US students), see [study/big-five/README.md](study/big-five/README.md).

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
8. Results: lap times, best and mean lap, both ratings, and the invitation to the explanation ("What was it about?")

Stored per run (local only): study, participant code, time, version, language, age, gender, car model, both ratings,
practice lap, the three laps, best and mean lap, input device, screen size class, number of aborted drives, pictures per
second and quality level of the picture, whether the explanation of this study was read before, how many explanations were
opened before, counted or not.

Language: ManyLaps is available in English only (portal, consent, all studies, results and the game's own menus), whatever
the browser or device language is. There is no language switch. The language field of a stored run is always `en`.

## Version history

- **0.7.1**: rebuilt on OmegaSim 2.0.14: every car has its own engine sound, without clicks, and cars are mirrored on the
  track as a steady picture. Driving is unchanged. On a slow device the resolution can now also drop in small steps, so
  `grafik_stufe` runs from 0 (full quality) to 5 (smallest resolution).
- **0.7.0**: citizen science: after every study players can learn what it was about, in six steps with their own run, the
  analysis, a simulation and a short quiz; research passport, list of words, download and deletion of single runs (see
  [Citizen science](#citizen-science)). Rebuilt on OmegaSim 2.0.10 with its most realistic graphics (light, reflections,
  materials) and an engine sound that is calculated live. Driving is unchanged for the studies: with the same scripted
  input, lap times match 0.6.2 within 0.3%, acceleration, top speed and braking distance within 0.6%. The opponent in
  study 3 keeps its pace from 0.6.2 (about 42.4 s per lap), but now drives the same for everyone, and players start at the
  same place in both groups. New fields per run: `bilder_s`, `grafik_stufe`, `vorwissen`, `kurse_vorher`.
- **0.6.2**: rebuilt on OmegaSim 1.9.15. Driving is unchanged for the studies: with the same scripted input, lap times, top
  speed, acceleration, braking distance and the Big Five corridor speed match 0.6.1 within 1%. The kerbs stay raised (with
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

The explanations are in `editions/manylaps/98y-1-rechnen.js` (statistics), `98y-2-bilder.js` (figures),
`98y-3-inhalte.js` (texts and references) and `98y-4-seiten.js` (pages). `manylaps_test.py` compares their statistics with
the results of the R code (`study/reference_values.json`).

`BUILD.txt` names the btsr commit. Run it locally with any static web server (for example `python -m http.server`),
not from `file://`.

## Licences

- Code: OmegaSim, GNU Affero General Public License v3.0 (`LICENSE`). The complete source is in the btsr repository.
- Car models and textures (Speed Dreams): Free Art License 1.3; vehicle data GPL-2.0-or-later (`LIZENZ.txt` in each
  folder under `img/autos/`).
- Sounds: see `audio/CREDITS.md`.
