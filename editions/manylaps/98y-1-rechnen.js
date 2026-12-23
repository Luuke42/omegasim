  // ============================== MANYLAPS: WAS STECKT DAHINTER? (Citizen Science, WIP) ==============================
  //
  // BESTELLT (22.12.2026): "Zusaetzlich soll manylaps ein citizen science projekt sein, bei dem Versuchspersonen nach
  // Durchfuehrung einer Studie lernen, was es damit auf sich hat. Hier sollst du geeignete Dinge einbauen."
  // Vorher schon gewuenscht: "... einen citizen science ansatz, der erklaert, was mit den daten passiert und wie forschung
  // ausgewertet wird usw. Bitte alles einbauen".
  //
  // Aufbau (nur in der Ausgabe ManyLaps, tools/build_manylaps.py setzt alle 98y-*.js vor 98z-manylaps.js):
  //   98y-1-rechnen.js   Statistik, Lesen der simulierten Daten, vorab festgelegte Regeln und Auswertungen (dieselben Zahlen
  //                      wie analysis.R; der Test vergleicht sie mit study/reference_values.json)
  //   98y-2-bilder.js    Diagramme als SVG (jedes mit Zahlentabelle und Hinweis beim Zeigen)
  //   98y-3-inhalte.js   Texte, Quellen, Woerter, Fragen je Studie
  //   98y-4-seiten.js    Kurs in sechs Schritten, Seiten hinter den Studien, Speicher, Klicks
  // Alles laeuft auf dem Geraet: kein Senden, keine echten Daten anderer Menschen. Die Auswertung rechnet mit den simulierten
  // Daten der Praeregistrierungen (study/<ordner>/mock_data.csv) und sagt das ueberall dazu.
  // Texte nur Englisch (BESTELLT: "Make all of manylaps only available in english"), kurze Saetze, ohne Gedankenstriche.

  // ---- Statistik ----
  function mlsMittel(a) { let s = 0; for (const x of a) s += x; return a.length ? s / a.length : NaN; }
  function mlsVar(a) { const m = mlsMittel(a); let s = 0; for (const x of a) s += (x - m) * (x - m); return a.length > 1 ? s / (a.length - 1) : NaN; }
  function mlsSd(a) { return Math.sqrt(mlsVar(a)); }
  function mlsMedian(a) { const s = a.slice().sort((x, y) => x - y), n = s.length; return !n ? NaN : n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; }
  // Wie mad() in R: mittlere absolute Abweichung vom Median mal 1,4826.
  function mlsMad(a) { const m = mlsMedian(a); return 1.4826 * mlsMedian(a.map((x) => Math.abs(x - m))); }
  // Logarithmus der Gammafunktion (Lanczos).
  function mlsLnGamma(x) {
    const c = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.abs(Math.sin(Math.PI * x))) - mlsLnGamma(1 - x);
    const y = x - 1, t = y + 7.5;
    let s = 0.99999999999980993;
    for (let i = 0; i < 8; i++) s += c[i] / (y + i + 1);
    return 0.5 * Math.log(2 * Math.PI) + (y + 0.5) * Math.log(t) - t + Math.log(s);
  }
  // Unvollstaendige Betafunktion I_x(a, b) (Kettenbruch nach Lentz).
  function mlsBetaI(x, a, b) {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    const vor = Math.exp(mlsLnGamma(a + b) - mlsLnGamma(a) - mlsLnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    const bruch = (x1, a1, b1) => {
      const klein = 1e-300;
      let c = 1, d = 1 - (a1 + b1) * x1 / (a1 + 1);
      d = 1 / (Math.abs(d) < klein ? klein : d);
      let h = d;
      for (let m = 1; m <= 300; m++) {
        const m2 = 2 * m;
        let z = m * (b1 - m) * x1 / ((a1 + m2 - 1) * (a1 + m2));
        d = 1 + z * d; d = 1 / (Math.abs(d) < klein ? klein : d); c = 1 + z / c; if (Math.abs(c) < klein) c = klein; h *= d * c;
        z = -(a1 + m) * (a1 + b1 + m) * x1 / ((a1 + m2) * (a1 + m2 + 1));
        d = 1 + z * d; d = 1 / (Math.abs(d) < klein ? klein : d); c = 1 + z / c; if (Math.abs(c) < klein) c = klein;
        const del = d * c; h *= del;
        if (Math.abs(del - 1) < 1e-14) break;
      }
      return h;
    };
    return x < (a + 1) / (a + b + 2) ? vor * bruch(x, a, b) / a : 1 - vor * bruch(1 - x, b, a) / b;
  }
  // P(T > t) der t-Verteilung mit df Freiheitsgraden; das Quantil dazu durch Halbieren.
  function mlsTOben(t, df) { const h = 0.5 * mlsBetaI(df / (df + t * t), df / 2, 0.5); return t >= 0 ? h : 1 - h; }
  function mlsTQuantil(p, df) { let a = -200, b = 200; for (let i = 0; i < 200 && b - a > 1e-12; i++) { const m = (a + b) / 2; if (1 - mlsTOben(m, df) < p) a = m; else b = m; } return (a + b) / 2; }
  // P(X >= k) bei n Muenzwuerfen.
  function mlsBinomOben(k, n) { let s = 0; for (let i = k; i <= n; i++) s += Math.exp(mlsLnGamma(n + 1) - mlsLnGamma(i + 1) - mlsLnGamma(n - i + 1) - n * Math.LN2); return Math.min(1, s); }

  // Mittelwert gegen einen festen Wert (einseitig: groesser), mit 95-%-Bereich.
  function mlsEinStich(a, mu) {
    const n = a.length, m = mlsMittel(a), sd = mlsSd(a), se = sd / Math.sqrt(n), df = n - 1, t = (m - mu) / se, q = mlsTQuantil(0.975, df);
    return { n, mittel: m, sd, se, df, t, p: mlsTOben(t, df), ki: [m - q * se, m + q * se], d: (m - mu) / sd };
  }
  // Zwei Gruppen nach Welch (a minus b, einseitig: groesser), Cohens d mit gemeinsamer Streuung.
  function mlsWelch(a, b) {
    const na = a.length, nb = b.length, ma = mlsMittel(a), mb = mlsMittel(b), va = mlsVar(a) / na, vb = mlsVar(b) / nb, se = Math.sqrt(va + vb);
    const df = (va + vb) * (va + vb) / (va * va / (na - 1) + vb * vb / (nb - 1)), t = (ma - mb) / se, q = mlsTQuantil(0.975, df);
    const sp = Math.sqrt(((na - 1) * mlsVar(a) + (nb - 1) * mlsVar(b)) / (na + nb - 2));
    return { na, nb, ma, mb, diff: ma - mb, se, df, t, p: mlsTOben(t, df), ki: [ma - mb - q * se, ma - mb + q * se], d: (ma - mb) / sp };
  }
  // Zwei Gruppen mit einem Vorwert (Kovarianzanalyse): y1, x1 die Gruppe mit der Bedingung, y0, x0 die Vergleichsgruppe.
  // Einseitig: kleiner. Rechnet dasselbe wie lm(y ~ gruppe + x).
  function mlsAncova(y1, x1, y0, x0) {
    const n1 = y1.length, n0 = y0.length, my1 = mlsMittel(y1), my0 = mlsMittel(y0), mx1 = mlsMittel(x1), mx0 = mlsMittel(x0);
    let sxx = 0, sxy = 0, syy = 0;
    const dazu = (y, x, my, mx) => { for (let i = 0; i < y.length; i++) { const a = x[i] - mx, b = y[i] - my; sxx += a * a; sxy += a * b; syy += b * b; } };
    dazu(y1, x1, my1, mx1); dazu(y0, x0, my0, mx0);
    const k = sxy / sxx, df = n1 + n0 - 3, s2 = (syy - k * sxy) / df, dx = mx1 - mx0;
    const diff = my1 - my0 - k * dx, se = Math.sqrt(s2 * (1 / n1 + 1 / n0 + dx * dx / sxx)), t = diff / se, q = mlsTQuantil(0.975, df);
    return { n1, n0, diff, se, df, t, p: 1 - mlsTOben(t, df), ki: [diff - q * se, diff + q * se], steigung: k, rest: Math.sqrt(s2) };
  }
  // Zufall mit Startwert (fuer den Test wiederholbar) und normalverteilte Zahlen daraus.
  function mlsZufall(saat) {
    let a = saat >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  function mlsNormal(r) { let u = 0; while (u === 0) u = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * r()); }
  function mlsMischen(a, r) { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)), x = b[i]; b[i] = b[j]; b[j] = x; } return b; }

  // ---- Simulierte Daten lesen und auswerten ----
  const MLW_ORDNER = { btae: 'btae', anker: 'anchoring', gegner: 'competition', ziel: 'goal-setting', wahl: 'illusion-of-control', bigfive: 'big-five' };
  // CSV aus R (write.csv): Texte in Anfuehrungszeichen, NA, TRUE und FALSE.
  function mlwCsv(text) {
    const teile = (z) => z.split(',').map((x) => (x[0] === '"' ? { t: x.slice(1, -1) } : x));
    const zeilen = String(text).split(/\r?\n/).filter((z) => z.trim()), kopf = teile(zeilen[0]).map((x) => x.t || x);
    return zeilen.slice(1).map((z) => {
      const o = {};
      teile(z).forEach((x, i) => { o[kopf[i]] = x && x.t !== undefined ? x.t : x === 'NA' || x === '' ? null : x === 'TRUE' ? true : x === 'FALSE' ? false : Number(x); });
      return o;
    });
  }
  // Die vorab festgelegten Regeln je Studie (wie apply_exclusions in analysis.R), der Reihe nach.
  const MLW_LANGSAM = 3.5;   // mal MAD ueber dem Median
  function mlwRegeln(id) {
    const da = (felder) => (d) => felder.every((f) => d[f] !== null && d[f] !== undefined);
    const grenze = (feld) => (rest) => { const w = rest.map((d) => d[feld]), g = mlsMedian(w) + MLW_LANGSAM * mlsMad(w); return (d) => d[feld] <= g; };
    const R = [['Not the first run, or explanation read first', () => (d) => d.gewertet === true], ['Younger than 18', () => (d) => d.alter >= 18]];
    const runden = ['runde1_ms', 'runde2_ms', 'runde3_ms'];
    if (id === 'btae') R.push(['Something is missing', () => da(['einschaetzung_vorher', 'einschaetzung_nachher'].concat(runden))], ['Extremely slow laps', grenze('mittel_ms')]);
    if (id === 'anker') R.push(['Something is missing', () => da(['uebung_ms', 'schaetzung_s', 'beste_ms'])], ['Extremely slow practice lap', grenze('uebung_ms')],
      ['Impossible estimate', () => (d) => { const q = d.schaetzung_s * 1000 / d.uebung_ms; return q >= 0.2 && q <= 5; }]);
    if (id === 'gegner' || id === 'ziel') R.push(['Something is missing', () => da(['uebung_ms'].concat(runden))], ['Extremely slow practice lap', grenze('uebung_ms')], ['Extremely slow timed laps', grenze('mittel_ms')]);
    if (id === 'wahl') R.push(['Something is missing', () => da(['gefallen', 'tausch', 'uebung_ms'])]);
    return R;
  }
  function mlwAussortieren(id, alle) {
    let rest = alle;
    const schritte = mlwRegeln(id).map(([name, bauen]) => { const gut = bauen(rest), neu = rest.filter(gut), weg = rest.length - neu.length; rest = neu; return [name, weg]; });
    return { alle: alle.length, schritte, rest };
  }
  // Tatsaechlicher Prozentrang: Anteil der anderen mit langsamerem Mittel, Gleichstand zaehlt halb.
  function mlwRang(mittel) { const n = mittel.length; return mittel.map((m, i) => { let s = 0; for (let j = 0; j < n; j++) if (j !== i) s += mittel[j] > m ? 1 : mittel[j] === m ? 0.5 : 0; return 100 * s / (n - 1); }); }
  const mlwProzent = (x) => 100 * (Math.exp(x) - 1);   // Unterschied zweier Logarithmen in Prozent

  // Alles, was die Seiten zeigen, aus den Zeilen einer mock_data.csv.
  function mlwRechnen(id, alle) {
    const A = mlwAussortieren(id, alle), D = A.rest, teil = (b) => D.filter((d) => d.bedingung === b);
    const E = { alle: A.alle, schritte: A.schritte, n: D.length };
    if (id === 'btae') {
      const v = D.map((d) => d.einschaetzung_vorher), na = D.map((d) => d.einschaetzung_nachher), rang = mlwRang(D.map((d) => d.mittel_ms));
      Object.assign(E, mlsEinStich(v, 50), { werte: v, rang, ueber: v.filter((x) => x > 50).length, unter: v.filter((x) => x < 50).length,
        fehlerVorher: mlsMittel(v.map((x, i) => Math.abs(x - rang[i]))), fehlerNachher: mlsMittel(na.map((x, i) => Math.abs(x - rang[i]))) });
      E.pMuenze = mlsBinomOben(E.ueber, E.ueber + E.unter);
    }
    if (id === 'anker') {
      const q = (d) => Math.log(d.schaetzung_s * 1000 / d.uebung_ms), h = teil('hoch').map(q), n = teil('niedrig').map(q);
      Object.assign(E, mlsWelch(h, n), { hoch: h, niedrig: n });
      E.prozent = mlwProzent(E.diff); E.kiProzent = E.ki.map(mlwProzent);
    }
    if (id === 'gegner' || id === 'ziel') {
      const mit = teil(id === 'gegner' ? 'gegner' : 'ziel'), ohne = teil(id === 'gegner' ? 'allein' : 'bestes');
      const y = (d) => Math.log(d.mittel_ms), x = (d) => Math.log(d.uebung_ms);
      const roh = mlsWelch(mit.map(y), ohne.map(y)), c = mlsAncova(mit.map(y), mit.map(x), ohne.map(y), ohne.map(x));
      Object.assign(E, c, { prozent: mlwProzent(c.diff), kiProzent: c.ki.map(mlwProzent), roh, rohProzent: mlwProzent(roh.diff), rohKiProzent: roh.ki.map(mlwProzent), rohP: 1 - roh.p,
        mitMs: mit.map((d) => d.mittel_ms), ohneMs: ohne.map((d) => d.mittel_ms),
        mitAenderung: mit.map((d) => 100 * (d.mittel_ms / d.uebung_ms - 1)), ohneAenderung: ohne.map((d) => 100 * (d.mittel_ms / d.uebung_ms - 1)) });
    }
    if (id === 'wahl') {
      const g = teil('gewaehlt'), z = teil('zugelost');
      Object.assign(E, mlsWelch(g.map((d) => d.gefallen), z.map((d) => d.gefallen)), { gewaehlt: g.map((d) => d.gefallen), zugelost: z.map((d) => d.gefallen) });
      const xg = g.filter((d) => d.tausch).length, xz = z.filter((d) => d.tausch).length, pg = xg / g.length, pz = xz / z.length, p = (xg + xz) / (g.length + z.length);
      E.tausch = { gewaehlt: pg, zugelost: pz, p: mlB5Phi((pg - pz) / Math.sqrt(p * (1 - p) * (1 / g.length + 1 / z.length))) };
    }
    return E;
  }
