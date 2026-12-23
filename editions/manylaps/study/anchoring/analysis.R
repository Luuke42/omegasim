# ManyLaps, study 2: anchoring of lap time estimates. Analysis code for preregistration.qmd (base R plus pwr).
#
# Data: one row per completed run, as stored by the ManyLaps app (field names as in the app).
#   code, zeit, alter, geschlecht, auto, eingabe   as in study 1
#   bedingung        anchor condition: niedrig (0.7 x practice lap) or hoch (1.5 x practice lap), randomly assigned
#   uebung_ms        practice lap time (ms)
#   anker_s          the anchor shown, in seconds (rounded)
#   anker_antwort    answer to the comparison question: schneller (faster) or langsamer (slower)
#   schaetzung_s     estimate of the best of the three timed laps (seconds)
#   runde1_ms ... runde3_ms, beste_ms, mittel_ms   timed laps
#   gewertet         TRUE only for the first run of a participant in this study, and only if the participant had
#                    not opened the explanation of this study before
#   kurse_vorher     number of other studies whose explanation the participant had opened before this run

simulate_mock_data <- function(n = 220, seed = 2027) {
  set.seed(seed)
  practice <- rlnorm(n, log(62000), 0.12)
  cond <- sample(c("niedrig", "hoch"), n, replace = TRUE)
  anchor <- round(practice / 1000 * ifelse(cond == "hoch", 1.5, 0.7))
  # Estimates are pulled towards the anchor (multiplicative effect of about 10 %).
  estimate <- round(practice / 1000 * exp(log(0.95) + ifelse(cond == "hoch", 0.05, -0.05) + rnorm(n, 0, 0.12)), 1)
  laps <- sapply(1:3, function(k) practice * exp(rnorm(n, log(0.93) - 0.01 * k, 0.04)))
  answer <- ifelse(estimate < anchor, "schneller", "langsamer")
  data.frame(
    code = sprintf("ML-%06d", seq_len(n)),
    zeit = format(as.POSIXct("2027-03-01", tz = "UTC") + sort(runif(n, 0, 90 * 86400)), "%Y-%m-%dT%H:%M:%SZ"),
    alter = pmin(99, pmax(18, round(rgamma(n, shape = 6, rate = 0.22)))),
    geschlecht = sample(c("w", "m", "d", "k"), n, replace = TRUE, prob = c(0.38, 0.55, 0.03, 0.04)),
    auto = sample(c("v5r", "archerr9", "nsx", "cavallo360", "lynx220"), n, replace = TRUE),
    eingabe = sample(c("tastatur", "gamepad", "touch"), n, replace = TRUE, prob = c(0.45, 0.25, 0.30)),
    bedingung = cond, uebung_ms = round(practice), anker_s = anchor, anker_antwort = answer, schaetzung_s = estimate,
    runde1_ms = round(laps[, 1]), runde2_ms = round(laps[, 2]), runde3_ms = round(laps[, 3]),
    beste_ms = round(apply(laps, 1, min)), mittel_ms = round(rowMeans(laps)),
    gewertet = runif(n) > 0.08,
    kurse_vorher = rbinom(n, 5, 0.1),
    stringsAsFactors = FALSE
  )
}

apply_exclusions <- function(d) {
  steps <- list()
  keep <- d$gewertet %in% TRUE;                                  steps[["not the first run, or explanation read first"]] <- sum(!keep)
  k2 <- keep & d$alter >= 18;                                    steps[["younger than 18"]] <- sum(keep & !k2); keep <- k2
  complete <- stats::complete.cases(d[, c("uebung_ms", "schaetzung_s", "beste_ms")])
  k3 <- keep & complete;                                         steps[["incomplete"]] <- sum(keep & !k3); keep <- k3
  m <- median(d$uebung_ms[keep]); s <- mad(d$uebung_ms[keep])
  k4 <- keep & d$uebung_ms <= m + 3.5 * s;                       steps[["practice lap > median + 3.5 MAD"]] <- sum(keep & !k4); keep <- k4
  ratio <- d$schaetzung_s * 1000 / d$uebung_ms
  k5 <- keep & ratio >= 0.2 & ratio <= 5;                        steps[["estimate below 0.2 or above 5 x practice lap"]] <- sum(keep & !k5); keep <- k5
  list(data = d[keep, ], steps = unlist(steps))
}

# H1: estimates relative to the own practice lap (log ratio) are higher with the high anchor (one-sided Welch t test).
test_h1 <- function(d) {
  d$log_ratio <- log(d$schaetzung_s * 1000 / d$uebung_ms)
  tt <- t.test(log_ratio ~ factor(bedingung, levels = c("hoch", "niedrig")), data = d, alternative = "greater")
  g <- split(d$log_ratio, d$bedingung)
  sp <- sqrt(((length(g$hoch) - 1) * var(g$hoch) + (length(g$niedrig) - 1) * var(g$niedrig)) / (length(g$hoch) + length(g$niedrig) - 2))
  list(t = tt, d = (mean(g$hoch) - mean(g$niedrig)) / sp,
       median_ratio = tapply(exp(d$log_ratio), d$bedingung, median))
}

# H2 (exploratory): the signed error of the estimate (estimate minus actual best lap) is larger with the high anchor.
test_h2 <- function(d) {
  d$fehler_s <- d$schaetzung_s - d$beste_ms / 1000
  list(t = t.test(fehler_s ~ factor(bedingung, levels = c("hoch", "niedrig")), data = d, alternative = "greater"),
       mean_error = tapply(d$fehler_s, d$bedingung, mean))
}

# Sensitivity analysis: H1 again, only with participants who had not opened the explanation of another study before.
without_explanations <- function(d) d[d$kurse_vorher %in% 0, ]

fmt_p <- function(p) ifelse(p < .001, "< .001", sprintf("= %.3f", p))
