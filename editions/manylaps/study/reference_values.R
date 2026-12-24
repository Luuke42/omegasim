# ManyLaps: reference values of the preregistered analyses on the mock data (one JSON file for all studies).
#
#   Rscript reference_values.R        (in this folder; needs the packages pwr and jsonlite)
#
# The explanation pages in the app ("What was it about?") compute the same numbers again in JavaScript from the same
# mock_data.csv files. The test of the app compares them with this file, so both always tell the same story.
suppressPackageStartupMessages({ library(pwr); library(jsonlite) })

load_study <- function(folder) {
  e <- new.env()
  sys.source(file.path(folder, "analysis.R"), envir = e)
  e$d_all <- read.csv(file.path(folder, "mock_data.csv"), stringsAsFactors = FALSE)
  e$ex <- e$apply_exclusions(e$d_all)
  e$d <- e$ex$data
  e
}
steps <- function(e) as.list(unname(e$ex$steps))
ci2 <- function(diff, se, df) c(diff - qt(.975, df) * se, diff + qt(.975, df) * se)

# Study 1: better than average
s <- load_study("btae"); d <- s$d; d$actual <- s$actual_percentile(d$mittel_ms)
r1 <- s$test_h1(d); r2 <- s$test_h2(d); r3 <- s$test_h3(d); x <- d$einschaetzung_vorher; n <- length(x)
btae <- list(rows = nrow(s$d_all), steps = steps(s), n = n, mean = mean(x), sd = sd(x), t = unname(r1$t$statistic),
  df = unname(r1$t$parameter), p = r1$t$p.value, ci = ci2(mean(x), sd(x) / sqrt(n), n - 1), d = r1$d,
  above = sum(x > 50), below = sum(x < 50), p_binom = r1$binom$p.value,
  h2 = list(before = r2$mean_before, after = r2$mean_after, t = unname(r2$t$statistic), p = r2$t$p.value),
  h3 = list(r = unname(r3$r$estimate)), mean_actual = mean(d$actual))

# Study 2: anchoring
s <- load_study("anchoring"); d <- s$d; r1 <- s$test_h1(d); g <- split(log(d$schaetzung_s * 1000 / d$uebung_ms), d$bedingung)
two <- t.test(g$hoch, g$niedrig)
anchoring <- list(rows = nrow(s$d_all), steps = steps(s), n = nrow(d), n_low = length(g$niedrig), n_high = length(g$hoch),
  mean_low = mean(g$niedrig), mean_high = mean(g$hoch), diff = mean(g$hoch) - mean(g$niedrig), t = unname(r1$t$statistic),
  df = unname(r1$t$parameter), p = r1$t$p.value, ci = as.numeric(two$conf.int), d = r1$d,
  median_ratio_low = unname(r1$median_ratio["niedrig"]), median_ratio_high = unname(r1$median_ratio["hoch"]))

# Studies 3 and 4: ANCOVA on log lap times
ancova <- function(folder, treat) {
  s <- load_study(folder); d <- s$d; r1 <- s$test_h1(d); co <- r1$fit$coefficients; k <- grep("^cond", rownames(co))
  df <- r1$fit$df[2]; ci <- ci2(co[k, 1], co[k, 2], df); tr <- d$bedingung == treat
  raw <- t.test(log(d$mittel_ms[tr]), log(d$mittel_ms[!tr]))
  list(rows = nrow(s$d_all), steps = steps(s), n = nrow(d), n_control = sum(!tr), n_treat = sum(tr), estimate = co[k, 1], se = co[k, 2],
    t = co[k, 3], df = df, p = r1$p, percent = unname(r1$percent), ci_percent = 100 * (exp(ci) - 1), slope = co["log(uebung_ms)", 1],
    mean_control_ms = mean(d$mittel_ms[!tr]), mean_treat_ms = mean(d$mittel_ms[tr]),
    raw_percent = 100 * (exp(unname(diff(rev(raw$estimate)))) - 1), raw_ci_percent = 100 * (exp(as.numeric(raw$conf.int)) - 1),
    raw_p = pt(unname(raw$statistic), unname(raw$parameter)), h1b_p = s$test_h1b(d)$p.value)
}
competition <- ancova("competition", "gegner")
goal <- ancova("goal-setting", "ziel")

# Study 5: chosen or drawn
s <- load_study("illusion-of-control"); d <- s$d; r1 <- s$test_h1(d); r2 <- s$test_h2(d)
g <- d$gefallen[d$bedingung == "gewaehlt"]; z <- d$gefallen[d$bedingung == "zugelost"]; two <- t.test(g, z)
illusion <- list(rows = nrow(s$d_all), steps = steps(s), n = nrow(d), n_chosen = length(g), n_drawn = length(z),
  mean_chosen = mean(g), mean_drawn = mean(z), diff = mean(g) - mean(z), t = unname(r1$test$statistic), df = unname(r1$test$parameter),
  p = r1$test$p.value, ci = as.numeric(two$conf.int), d = r1$d, swap_chosen = unname(r2$rates["chosen"]), swap_drawn = unname(r2$rates["drawn"]),
  swap_p = r2$test$p.value, swap_h = r2$h)

out <- list(btae = btae, anchoring = anchoring, competition = competition, `goal-setting` = goal, `illusion-of-control` = illusion)
write(toJSON(out, auto_unbox = TRUE, digits = 10, pretty = TRUE), "reference_values.json")
cat("reference_values.json written\n")
