# ManyLaps, study 1: better-than-average effect (BTAE) in a virtual racing game.
# Analysis code for the preregistration (preregistration.qmd). Base R plus pwr and effsize.
#
# Data: one row per completed run, as stored by the ManyLaps app (field names as in the app).
#   code                    random participant code
#   zeit                    time of the run (ISO 8601)
#   alter, geschlecht       age (18 to 99), gender (w, m, d, k = prefer not to say)
#   auto                    car model (all models drive the same)
#   eingabe                 input device (tastatur, gamepad, touch, combinations)
#   einschaetzung_vorher    self-rating before the timed laps: % of others who drive worse (0 to 100)
#   einschaetzung_nachher   the same rating after the timed laps
#   uebung_ms               practice lap time (ms)
#   runde1_ms ... runde3_ms the three timed laps (ms)
#   mittel_ms, beste_ms     mean and best of the three timed laps (ms)
#   abbrueche               number of aborted drives
#   gewertet                TRUE only for the first run of a participant in this study, and only if the participant had
#                           not opened the explanation of this study before
#   kurse_vorher            number of other studies whose explanation the participant had opened before this run

simulate_mock_data <- function(n = 220, seed = 2026) {
  set.seed(seed)
  skill <- rnorm(n)                                   # latent driving skill (higher = faster)
  mean_lap <- 62000 - 4500 * skill + rnorm(n, 0, 1500)
  laps <- sapply(1:3, function(k) mean_lap + rnorm(n, 0, 1200) - 300 * k)
  # Self-ratings: on average above 50 (the effect), weakly related to skill; after driving closer to reality.
  true_pct <- 100 * (rank(-mean_lap) - 1) / (n - 1)
  before <- pmin(100, pmax(0, round(62 + 6 * skill + rnorm(n, 0, 17))))
  after <- pmin(100, pmax(0, round(0.6 * before + 0.4 * true_pct + rnorm(n, 0, 8))))
  repeat_run <- runif(n) < 0.08                       # some players play again or read the explanation first (not counted)
  data.frame(
    code = sprintf("ML-%06d", seq_len(n)),
    zeit = format(as.POSIXct("2027-03-01", tz = "UTC") + sort(runif(n, 0, 90 * 86400)), "%Y-%m-%dT%H:%M:%SZ"),
    alter = pmin(99, pmax(18, round(rgamma(n, shape = 6, rate = 0.22)))),
    geschlecht = sample(c("w", "m", "d", "k"), n, replace = TRUE, prob = c(0.38, 0.55, 0.03, 0.04)),
    auto = sample(c("v5r", "archerr9", "nsx", "cavallo360", "lynx220"), n, replace = TRUE),
    eingabe = sample(c("tastatur", "gamepad", "touch"), n, replace = TRUE, prob = c(0.45, 0.25, 0.30)),
    einschaetzung_vorher = before,
    einschaetzung_nachher = after,
    uebung_ms = round(mean_lap + rnorm(n, 4000, 2500)),
    runde1_ms = round(laps[, 1]), runde2_ms = round(laps[, 2]), runde3_ms = round(laps[, 3]),
    mittel_ms = round(rowMeans(laps)), beste_ms = round(apply(laps, 1, min)),
    abbrueche = rpois(n, 0.2),
    gewertet = !repeat_run,
    kurse_vorher = rbinom(n, 5, 0.1),
    stringsAsFactors = FALSE
  )
}

# Exclusions (preregistered): only counted first runs, adults, complete data, no gross outliers in lap time.
apply_exclusions <- function(d) {
  steps <- list()
  keep <- d$gewertet %in% TRUE;                           steps[["not the first run, or explanation read first"]] <- sum(!keep)
  k2 <- keep & d$alter >= 18;                             steps[["younger than 18"]] <- sum(keep & !k2); keep <- k2
  complete <- stats::complete.cases(d[, c("einschaetzung_vorher", "einschaetzung_nachher", "runde1_ms", "runde2_ms", "runde3_ms")])
  k3 <- keep & complete;                                  steps[["incomplete"]] <- sum(keep & !k3); keep <- k3
  m <- median(d$mittel_ms[keep]); s <- mad(d$mittel_ms[keep])
  k4 <- keep & d$mittel_ms <= m + 3.5 * s;                steps[["mean lap > median + 3.5 MAD"]] <- sum(keep & !k4); keep <- k4
  list(data = d[keep, ], steps = unlist(steps))
}

# Actual percentile: % of the other (included) participants with a slower mean lap; ties count half.
actual_percentile <- function(mean_lap) {
  n <- length(mean_lap)
  sapply(seq_len(n), function(i) {
    other <- mean_lap[-i]
    100 * (sum(other > mean_lap[i]) + 0.5 * sum(other == mean_lap[i])) / (n - 1)
  })
}

# H1: self-rating before the timed laps is above 50 on average (one-sided one-sample t test).
test_h1 <- function(d) {
  tt <- t.test(d$einschaetzung_vorher, mu = 50, alternative = "greater")
  dz <- (mean(d$einschaetzung_vorher) - 50) / sd(d$einschaetzung_vorher)
  above <- sum(d$einschaetzung_vorher > 50); below <- sum(d$einschaetzung_vorher < 50)
  bt <- binom.test(above, above + below, p = 0.5, alternative = "greater")
  list(t = tt, d = dz, share_above = above / nrow(d), binom = bt)
}

# H2: after driving, the ratings are closer to the actual percentile (smaller absolute error; one-sided paired t test).
test_h2 <- function(d) {
  err_before <- abs(d$einschaetzung_vorher - d$actual)
  err_after <- abs(d$einschaetzung_nachher - d$actual)
  tt <- t.test(err_before, err_after, paired = TRUE, alternative = "greater")
  dz <- mean(err_before - err_after) / sd(err_before - err_after)
  list(t = tt, d = dz, mean_before = mean(err_before), mean_after = mean(err_after))
}

# H3 (exploratory): rating and actual percentile correlate; overestimation is larger for slower drivers.
test_h3 <- function(d) {
  r <- cor.test(d$einschaetzung_vorher, d$actual, alternative = "greater")
  over <- d$einschaetzung_vorher - d$actual
  fit <- lm(over ~ actual, data = d)
  list(r = r, fit = summary(fit))
}

# Sensitivity analysis: H1 again, only with participants who had not opened the explanation of another study before.
without_explanations <- function(d) d[d$kurse_vorher %in% 0, ]

fmt_p <- function(p) ifelse(p < .001, "< .001", sprintf("= %.3f", p))
