# ManyLaps, study 4: a specific hard goal or "do your best" (goal setting, Locke & Latham).
# Analysis code for preregistration.qmd (base R plus pwr).
#
# Data: one row per completed run, as stored by the ManyLaps app (field names as in the app).
#   code, zeit, alter, geschlecht, auto, eingabe   as in study 1
#   bedingung        bestes (do your best) or ziel (specific goal), randomly assigned
#   uebung_ms        practice lap time (ms), driven before the instruction
#   ziel_s           target time in seconds (90 % of the practice lap, rounded), empty in the bestes condition
#   runde1_ms ... runde3_ms, beste_ms, mittel_ms   timed laps
#   abbrueche        number of aborted drives
#   gewertet         TRUE only for the first run of a participant in this study, and only if the participant had
#                    not opened the explanation of this study before
#   kurse_vorher     number of other studies whose explanation the participant had opened before this run

simulate_mock_data <- function(n = 330, seed = 2029) {
  set.seed(seed)
  practice <- rlnorm(n, log(62000), 0.12)
  cond <- sample(c("bestes", "ziel"), n, replace = TRUE)
  # Timed laps: faster than the practice lap; with a specific goal about 1.5 % faster on average.
  mean_lap <- practice * exp(log(0.93) + ifelse(cond == "ziel", -0.015, 0) + rnorm(n, 0, 0.05))
  laps <- sapply(1:3, function(k) mean_lap * exp(rnorm(n, 0, 0.03)))
  data.frame(
    code = sprintf("ML-%06d", seq_len(n)),
    zeit = format(as.POSIXct("2027-03-01", tz = "UTC") + sort(runif(n, 0, 90 * 86400)), "%Y-%m-%dT%H:%M:%SZ"),
    alter = pmin(99, pmax(18, round(rgamma(n, shape = 6, rate = 0.22)))),
    geschlecht = sample(c("w", "m", "d", "k"), n, replace = TRUE, prob = c(0.38, 0.55, 0.03, 0.04)),
    auto = sample(c("v5r", "archerr9", "nsx", "cavallo360", "lynx220"), n, replace = TRUE),
    eingabe = sample(c("tastatur", "gamepad", "touch"), n, replace = TRUE, prob = c(0.45, 0.25, 0.30)),
    bedingung = cond, uebung_ms = round(practice),
    ziel_s = ifelse(cond == "ziel", pmax(5, round(practice / 1000 * 0.9)), NA),
    runde1_ms = round(laps[, 1]), runde2_ms = round(laps[, 2]), runde3_ms = round(laps[, 3]),
    beste_ms = round(apply(laps, 1, min)), mittel_ms = round(rowMeans(laps)),
    abbrueche = rpois(n, 0.2), gewertet = runif(n) > 0.08,
    kurse_vorher = rbinom(n, 5, 0.1),
    stringsAsFactors = FALSE
  )
}

apply_exclusions <- function(d) {
  steps <- list()
  keep <- d$gewertet %in% TRUE;                                  steps[["not the first run, or explanation read first"]] <- sum(!keep)
  k2 <- keep & d$alter >= 18;                                    steps[["younger than 18"]] <- sum(keep & !k2); keep <- k2
  complete <- stats::complete.cases(d[, c("uebung_ms", "runde1_ms", "runde2_ms", "runde3_ms")])
  k3 <- keep & complete;                                         steps[["incomplete"]] <- sum(keep & !k3); keep <- k3
  for (v in c("uebung_ms", "mittel_ms")) {
    m <- median(d[[v]][keep]); s <- mad(d[[v]][keep])
    k <- keep & d[[v]] <= m + 3.5 * s; steps[[paste(v, "> median + 3.5 MAD")]] <- sum(keep & !k); keep <- k
  }
  list(data = d[keep, ], steps = unlist(steps))
}

# H1: with a specific goal the mean timed lap is faster. ANCOVA on the log mean lap with the log practice lap as
# covariate; one-sided test of the condition coefficient (negative = faster with a goal).
test_h1 <- function(d) {
  d$cond <- factor(d$bedingung, levels = c("bestes", "ziel"))
  fit <- lm(log(mittel_ms) ~ cond + log(uebung_ms), data = d)
  co <- summary(fit)$coefficients["condziel", ]
  p_one <- pt(co["t value"], df = fit$df.residual, lower.tail = TRUE)
  list(fit = summary(fit), estimate = co["Estimate"], percent = 100 * (exp(co["Estimate"]) - 1), p = unname(p_one))
}

# H1b: Welch t test on the mean lap without covariate (one-sided).
test_h1b <- function(d) {
  t.test(mittel_ms ~ factor(bedingung, levels = c("ziel", "bestes")), data = d, alternative = "less")
}

# Exploratory: share of timed laps at or below 90 % of the practice lap, by condition (the goal in the ziel condition,
# the same threshold computed for the bestes condition).
goal_reached <- function(d) {
  thr <- round(d$uebung_ms / 1000 * 0.9) * 1000
  hits <- (d$runde1_ms <= thr) + (d$runde2_ms <= thr) + (d$runde3_ms <= thr)
  aggregate(list(laps_at_goal = hits / 3), list(condition = d$bedingung), mean)
}

# Sensitivity analysis: H1 again, only with participants who had not opened the explanation of another study before.
without_explanations <- function(d) d[d$kurse_vorher %in% 0, ]

fmt_p <- function(p) ifelse(p < .001, "< .001", sprintf("= %.3f", p))
