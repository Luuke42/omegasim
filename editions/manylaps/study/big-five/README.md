# Study 6: The Big Five by car (draft)

**Status: draft, test mode, no data collection.** This folder holds a short description only. A full Quarto
preregistration (like the other study folders: `preregistration.qmd`, `analysis.R`, `mock_data.csv`) is not written yet.

## Purpose

Players answer a short Big Five personality questionnaire by driving: each statement is answered by driving through one
of five gates (1 = disagree strongly, 5 = agree strongly). The study asks whether a questionnaire answered this way
gives usable scores. A practice run before the statements checks whether players hit the gate they mean to hit.
At the end, players drive through a big green finish gate and then see their five scores with percentiles and confidence
intervals. The study is the first card on the start page (its id stays `bigfive`; the documents keep calling it study 6).

## Procedure

1. Start page: consent, 18+, age and gender (once for all studies, as in the other studies).
2. Choose a car model (all drive the same).
3. Instructions: five gates side by side, gate 1 on the left, gate 5 on the right; brake and stop at any time; no time limit.
4. Practice run: drive through gates 1, 5, 3 in this order (three gates). The target is shown at the bottom ("Drive through gate 5")
   and the target gate is yellow. Each pass through a gate is recorded (target and gate actually passed). Passing between
   two gates or outside the row does not count as a trial: the same target comes again (counted as `probefahrt_daneben`).
   Afterwards the result is shown briefly ("Practice run: 2 of 3 correct"). Nobody is excluded in the app.
5. 20 statements, one per gate row. The statement is shown large at the bottom of the screen (clear of top fullscreen notifications and touch controls) as soon as the previous row is passed and stays
   until the car passes the next row (70 units, about 38 m later; at the 75 km/h cruising speed about 2.46 s per row; the player can brake and stop as long as they like). The test
   `tools/manylaps_test.py` checks this rule: noticeably closer than the old 110 units (and 150 before that), roughly 2.0 to 3.0 s per row at cruise, and `#ml-b5` positioned at the bottom clear of the top area. The statement is always shown completely: it wraps, the font size follows the screen width and height
   (`clamp`), nothing is cut off (checked at 960x540, 412x915 and 915x412 with the longest statement). After a gate is passed, the chosen number and its label are shown briefly (0.9 s) right above the next
   statement. Passing between two gates or outside the row: "Missed", the same statement again at the next row.
   After the 20th statement a big green finish gate stands across the whole corridor ("All statements answered. Drive
   through the big green finish gate."); driving through it ends the study.
6. Results: per trait the score, percentile and 95% range (see Scoring), and the practice run accuracy.
7. Explanation (optional, "What was it about?"): where the statements come from, which statement belongs to which trait and
   which ones are reverse-keyed, how the percentile is calculated, how exact four statements can be (a simulation with 4 to
   32 statements per trait), what is stored, download and deletion of the run, three questions and a forecast. The
   participants learn only here which statement measures what. A run that is played after reading the explanation does not
   count (`vorwissen`).

Escape or the close button ends the drive; "Drive again" continues where the player stopped (answers so far are kept;
counted as an aborted drive). Only the first completed run of the study counts (`gewertet`), as in all ManyLaps studies,
and only if the explanation was not opened before.

## Scene

A long, straight corridor: asphalt, concrete walls left and right, no kerbs or scenery inside. Technically a free track of
the virtual engine (`mlkorridor`, built in the edition code as a loop of two 4000-unit straights and two half circles), so
the corridor never ends. Only one row of five gates exists at a time; after each pass the next row is placed 70 units
(about 38 m) ahead on the straight. Gate opening 6.6 units (about 1.8 car widths), posts 0.6 units, 1.6 units between two
gates, 5.6 units high. The gates have no hard edges: round tubes (12-sided, smoothly shaded) for the posts and the top
bar, spheres at the top corners, a soft light gradient (darker below, lighter above), and a rounded capsule sign above
each gate with the number and (if there is room on the screen) the label. The finish gate is a big green version of the
same shape across the whole corridor (9 units high, sign "FINISH").
Posts and walls are solid (the car bounces off and can continue). Speed is smoothly governed to 75 km/h on the speedometer; the
gearbox is stretched during the drive (`ML_B5_GANG_K = 2.1`) so the car shifts smoothly through gears 1 to 4.
The car display (lap box, speed, gear and rev display) is hidden during the drive; the statement, the gate signs and the
buttons for reset and close (and Escape) stay.
Controls: keyboard, gamepad and touch as in the other studies.

## Items, source and licence

Mini-IPIP: Donnellan, M. B., Oswald, F. L., Baird, B. M., & Lucas, R. E. (2006). The Mini-IPIP scales: Tiny-yet-effective
measures of the Big Five factors of personality. *Psychological Assessment, 18*(2), 192–203.
https://doi.org/10.1037/1040-3590.18.2.192

The items come from the International Personality Item Pool (IPIP, https://ipip.ori.org). The home page of the IPIP says:
"The items and scales are in the public domain, which means that one can copy, edit, translate, or use them for any purpose
without asking permission and without paying a fee" (read on 2026-12-22).

Wording and keying below were checked against the IPIP scoring key of the Mini-IPIP (IPIP mirror,
`ipip.ori.org/MiniIPIPKey.htm`, read 2026-12-08). The order 1 to 20 (E, A, C, N, I in turn) follows the questionnaire in
the appendix of Donnellan et al. (2006); wording, keying and order were checked against that appendix on 2026-12-08.
ManyLaps is English only. Each statement is shown as one complete sentence: "I " plus the source wording with a lowercase first
letter (for example "I am the life of the party."). The stored items and records keep the source wording.

| No. | Trait | Key | Item (source wording) |
|---|---|---|---|
| 1 | E | + | Am the life of the party. |
| 2 | A | + | Sympathize with others' feelings. |
| 3 | C | + | Get chores done right away. |
| 4 | N | + | Have frequent mood swings. |
| 5 | I | + | Have a vivid imagination. |
| 6 | E | - | Don't talk a lot. |
| 7 | A | - | Am not interested in other people's problems. |
| 8 | C | - | Often forget to put things back in their proper place. |
| 9 | N | - | Am relaxed most of the time. |
| 10 | I | - | Am not interested in abstract ideas. |
| 11 | E | + | Talk to a lot of different people at parties. |
| 12 | A | + | Feel others' emotions. |
| 13 | C | + | Like order. |
| 14 | N | + | Get upset easily. |
| 15 | I | - | Have difficulty understanding abstract ideas. |
| 16 | E | - | Keep in the background. |
| 17 | A | - | Am not really interested in others. |
| 18 | C | - | Make a mess of things. |
| 19 | N | - | Seldom feel blue. |
| 20 | I | - | Do not have a good imagination. |

E = Extraversion, A = Agreeableness, C = Conscientiousness, N = Neuroticism (the source scores the lexical Emotional
Stability scale in reverse and calls it Neuroticism), I = Intellect/Imagination.

Response scale: 1 disagree strongly, 2 disagree, 3 neutral, 4 agree, 5 agree strongly (as requested). Note: the usual
IPIP instruction uses accuracy anchors ("very inaccurate" to "very accurate"); this deviation should be stated in the
preregistration.

## Scoring

- Reverse-keyed items: 6 minus the answer. Trait score = mean of its four items (1 to 5).
- Percentile against the norm sample with a normal approximation: z = (score - M) / SD, percentile = 100 * Phi(z).
- Standard error of measurement SEM = SD * sqrt(1 - alpha). 95% range = score +- 1.96 * SEM, cut to 1 to 5, also shown
  as a percentile range (Phi of both ends).
- Worked example (checked in `tools/manylaps_test.py`): Extraversion answers 4, 2, 4, 1 for items 1, 6, 11, 16 give
  (4 + 4 + 4 + 5) / 4 = 4.25; z = (4.25 - 3.28) / 0.90 = 1.078, percentile 85.9; SEM = 0.90 * sqrt(0.23) = 0.432;
  range 3.404 to 5 (5.096 cut), percentile 55.5 to 97.2.

## Norms and reliabilities

| Trait | M | SD | alpha |
|---|---|---|---|
| Extraversion | 3.28 | 0.90 | .77 |
| Agreeableness | 4.01 | 0.69 | .70 |
| Conscientiousness | 3.42 | 0.78 | .69 |
| Neuroticism | 2.54 | 0.80 | .68 |
| Intellect/Imagination | 3.70 | 0.73 | .65 |

- Source: Donnellan et al. (2006), Table 1, Study 1, read from the article on 2026-12-08. Sample: N = 2,663 first-year
  college students from 10 US colleges and universities (97% aged 18 or 19, 64% women). M and SD are for the mean of the
  four answers (1 to 5); alpha is Cronbach's alpha. The alphas also match the IPIP page `MiniIPIPKey.htm`.
- Study 2 of the same article (N = 329) gives somewhat higher means (E 3.45, A 4.15, C 3.40, N 2.62, I 3.74); a larger
  adult sample is Baldasaro, Shanahan, & Bauer (2013), *Journal of Personality Assessment, 95*(1), 74–84 (Add Health,
  N = 15,701). ManyLaps uses Study 1, the largest sample in the original article.
- Caveat: the source asked how well each statement describes the person (1 = very inaccurate to 5 = very accurate);
  ManyLaps asks for agreement (1 = disagree strongly to 5 = agree strongly). Percentiles are therefore an approximation,
  and the comparison group is young US students, not the ManyLaps population.

## Data format (local only)

One record per run in `manylaps:manylaps.v1` (same fields as the other studies: `studie: "bigfive"`, code, time,
version, language, age, gender, car, input device, screen size class, `abbrueche`, `strecke: "mlkorridor"`, `bilder_s`,
`grafik_stufe`, `vorwissen`, `kurse_vorher`, `gewertet`, `gesendet: false`), plus `b5`:

| Field | Meaning |
|---|---|
| `fragebogen` | "Mini-IPIP (Donnellan et al., 2006), 20 Aussagen, Antwort 1 bis 5" |
| `antworten` | 20 answers 1 to 5 in item order (raw, not reversed) |
| `zeiten_ms` | per item: ms from showing the statement (after the confirmation) to passing the gate, including repeats |
| `wiederholungen` | per item: how often the row was missed (between gates or outside) |
| `probefahrt` | 3 objects `{ziel, tor}`: target gate and gate actually passed |
| `probefahrt_fehler` | number of practice trials with `tor != ziel` |
| `probefahrt_daneben` | practice passes between gates or outside (repeated, not a trial) |
| `werte` | per trait E, A, C, N, I: `roh` (mean 1 to 5), `z`, `prozentrang`, `sem`, `ki` [low, high], `ki_prozentrang` |
| `norm` | source, `geprueft` (true: M, SD and alpha checked against Table 1 of the source) and the M, SD, alpha used |
| `reihen` | number of gate rows placed in the drive |
| `tempo_max_kmh` | speed limit (75) |

## Test mode

As in all ManyLaps studies: nothing is sent (Content-Security-Policy, fetch/XHR guard, `MANYLAPS_SENDEN = false`), all
storage is namespaced `manylaps:`, and records can be deleted on the start page. The corridor is passed to the engine as a
`data:` URL, so no extra file is loaded.

## Open points

- ManyLaps is English only (decision 2026-12-09); translations of the Mini-IPIP are not used.
- Preregistration (hypotheses, for example agreement between practice accuracy and data quality, sample size, exclusion
  of players with many practice errors) and analysis code still to be written.
