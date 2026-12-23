# ManyLaps studies

One folder per study. Each folder holds the preregistration as an HTML file with a table of contents, the Quarto source,
the analysis code and mock data.

| Study | Original | Folder | Status |
|---|---|---|---|
| 1. Do players think they drive better than average? | Svenson (1981), better-than-average effect | [btae](btae/) | Draft, test mode, no data collection |
| 2. Does a random number change how fast players expect to be? | Tversky & Kahneman (1974), anchoring | [anchoring](anchoring/) | Draft, test mode, no data collection |
| 3. Do players drive faster with an opponent? | Triplett (1898), competition and social facilitation | [competition](competition/) | Draft, test mode, no data collection |
| 4. Does a clear goal make players faster? | Locke & Latham (2002), goal setting | [goal-setting](goal-setting/) | Draft, test mode, no data collection |
| 5. Do players value a car more when they chose it? | Langer (1975), illusion of control | [illusion-of-control](illusion-of-control/) | Draft, test mode, no data collection |
| 6. The Big Five by car | Donnellan et al. (2006), Mini-IPIP | [big-five](big-five/) | Draft, test mode, no data collection; description only, no preregistration yet |

Files in each study folder (study 6 has only a `README.md` with the description so far):

- `preregistration.html`: description of the original and the replication, a comparison table, hypotheses, design,
  sampling plan, exclusion criteria and the full analysis with results on mock data. Open it in a browser.
- `preregistration.qmd`: the Quarto source of the HTML file.
- `analysis.R`: the analysis functions and the mock data generator.
- `mock_data.csv`: simulated data in the format the app stores. Not real data.

To render a preregistration again: `quarto render preregistration.qmd` (needs R with the packages pwr and knitr).

`reference_values.R` runs the preregistered analyses of all studies on the mock data and writes the results to
`reference_values.json`. The explanations in the app ("What was it about?") calculate the same analyses in the browser from
the same `mock_data.csv` files, and the test of the app compares both. So after a change to an `analysis.R` or to the mock
data, render the preregistration, run `Rscript reference_values.R` and then the test of the app.

Participants can download their own run as a table. It has the same columns as `mock_data.csv` of the study, so the code in
`analysis.R` can read it.
