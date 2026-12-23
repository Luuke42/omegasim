# ManyLaps, study 5: car chosen or drawn by lot (illusion of control, Langer, 1975).
# Analysis code for preregistration.qmd (base R plus pwr).
#
# Data: one row per completed run, as stored by the ManyLaps app (field names as in the app).
#   code, zeit, alter, geschlecht, eingabe   as in study 1
#   bedingung        gewaehlt (player chose the car) or zugelost (car drawn by lot), randomly assigned
#   auto_vorher      the car of the practice lap if the player swapped, else empty
#   auto             the car of the timed laps
#   gefallen         "How much do you like driving your car?" 0 (not at all) to 100 (very much), after the practice lap
#   tausch           TRUE if the player swapped the car for a random other one before the timed laps
#   uebung_ms, runde1_ms ... runde3_ms, beste_ms, mittel_ms   lap times
#   abbrueche        number of aborted drives
#   gewertet         TRUE only for the first run of a participant in this study, and only if the participant had
#                    not opened the explanation of this study before
#   kurse_vorher     number of other studies whose explanation the participant had opened before this run

simulate_mock_data <- function(n = 330, seed = 2030) {
  set.seed(seed)
  cars <- c("v5r", "archerr9", "nsx", "cavallo360", "lynx220", "kongei", "spirit300")
  cond <- sample(c("gewaehlt", "zugelost"), n, replace = TRUE)
  # Liking: chosen cars about 8 points higher (sd 22); swap: 25 % of chosen, 38 % of drawn cars.
  liking <- pmin(100, pmax(0, round(rnorm(n, 62 + ifelse(cond == "gewaehlt", 8, 0), 22))))
  swap <- runif(n) < ifelse(cond == "gewaehlt", 0.25, 0.38)
  car1 <- sample(cars, n, replace = TRUE)
  car2 <- ifelse(swap, sapply(car1, function(x) sample(setdiff(cars, x), 1)), car1)
  practice <- rlnorm(n, log(62000), 0.12)
  mean_lap <- practice * exp(log(0.93) + rnorm(n, 0, 0.05))
  laps <- sapply(1:3, function(k) mean_lap * exp(rnorm(n, 0, 0.03)))
  data.frame(
    code = sprintf("ML-%06d", seq_len(n)),
    zeit = format(as.POSIXct("2027-03-01", tz = "UTC") + sort(runif(n, 0, 90 * 86400)), "%Y-%m-%dT%H:%M:%SZ"),
    alter = pmin(99, pmax(18, round(rgamma(n, shape = 6, rate = 0.22)))),
    geschlecht = sample(c("w", "m", "d", "k"), n, replace = TRUE, prob = c(0.38, 0.55, 0.03, 0.04)),
    eingabe = sample(c("tastatur", "gamepad", "touch"), n, replace = TRUE, prob = c(0.45, 0.25, 0.30)),
    bedingung = cond, auto_vorher = ifelse(swap, car1, NA), auto = car2, gefallen = liking, tausch = swap,
    uebung_ms = round(practice),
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
  complete <- stats::complete.cases(d[, c("gefallen", "tausch", "uebung_ms")])
  k3 <- keep & complete;                                         steps[["incomplete"]] <- sum(keep & !k3); keep <- k3
  list(data = d[keep, ], steps = unlist(steps))
}

# H1: players who chose their car like driving it more. Welch t test, one-sided, with Cohen's d.
test_h1 <- function(d) {
  g <- d$gefallen[d$bedingung == "gewaehlt"]; z <- d$gefallen[d$bedingung == "zugelost"]
  tt <- t.test(g, z, alternative = "greater")
  sp <- sqrt(((length(g) - 1) * var(g) + (length(z) - 1) * var(z)) / (length(g) + length(z) - 2))
  list(test = tt, means = c(chosen = mean(g), drawn = mean(z)), d = (mean(g) - mean(z)) / sp)
}

# H2: players who chose their car swap it less often. Two-proportion test, one-sided, plus Cohen's h.
test_h2 <- function(d) {
  x <- c(sum(d$tausch[d$bedingung == "gewaehlt"]), sum(d$tausch[d$bedingung == "zugelost"]))
  n <- c(sum(d$bedingung == "gewaehlt"), sum(d$bedingung == "zugelost"))
  pt_ <- prop.test(x, n, alternative = "less", correct = FALSE)
  p <- x / n
  list(test = pt_, rates = c(chosen = p[1], drawn = p[2]), h = ES.h(p[1], p[2]))
}

# Sensitivity analysis: H1 again, only with participants who had not opened the explanation of another study before.
without_explanations <- function(d) d[d$kurse_vorher %in% 0, ]

fmt_p <- function(p) ifelse(p < .001, "< .001", sprintf("= %.3f", p))
