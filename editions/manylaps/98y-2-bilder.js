  // ---- ManyLaps, Lernteil: Diagramme (SVG) ----
  // Bildsprache: ein Punkt ist ein Mensch (oder eine Studie, dann steht es dabei). Weiss ist immer die eigene Person. Farben auf
  // dem dunklen Kartengrund geprueft (Farbfehlsichtigkeit, Kontrast): Blau, Orange, Gruen; Schrift nie in der Farbe der Reihe.
  // Jede Funktion bekommt die Breite in Pixeln (die Schrift bleibt so auch auf dem Handy gleich gross) und liefert
  // { svg, tabelle: [[Kopf ...], [Zeile ...] ...] }.
  const MLC = { blau: '#338ced', orange: '#e76624', gruen: '#00a888', grau: '#5d6c80', matt: '#324154', linie: '#2a3646', text: '#e6edf3', leise: '#9aa7b4', flaeche: '#111821', ich: '#ffffff' };
  const mlcR = (x) => Math.round(x * 10) / 10;
  // Zahl fuer die Texte: englisch, feste Nachkommastellen, richtiges Minuszeichen, wahlweise mit Pluszeichen.
  function mlwZ(x, n, plus) {
    if (x === null || x === undefined || !Number.isFinite(+x)) return '?';
    const k = n === undefined ? 0 : n, s = Math.abs(+x).toLocaleString('en', { minimumFractionDigits: k, maximumFractionDigits: k });
    return (+x < 0 && Number(s.replace(/,/g, '')) !== 0 ? '−' : plus && +x > 0 ? '+' : '') + s;
  }
  let mlcCtx = null;
  function mlcBreite(s, gr, fett) {
    if (!mlcCtx) mlcCtx = document.createElement('canvas').getContext('2d');
    mlcCtx.font = (fett ? '700 ' : '') + gr + 'px system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
    return mlcCtx.measureText(String(s)).width;
  }
  function mlcSvg(b, h, inhalt, sagt) {
    return '<svg class="mlw-svg" width="' + b + '" height="' + Math.ceil(h) + '" viewBox="0 0 ' + b + ' ' + Math.ceil(h) + '" role="img" aria-label="' + mlEsc(sagt) + '">' + inhalt + '</svg>';
  }
  // o: anker (start, middle, end), farbe, gr, fett, rand (dunkler Rand, damit die Schrift ueber Punkten lesbar bleibt),
  // grund (Kartengrund hinter der Schrift, damit keine Linie durch sie laeuft)
  function mlcText(x, y, s, o) {
    const p = o || {}, gr = p.gr || 13;
    let g = '';
    if (p.grund) { const w = mlcBreite(s, gr, p.fett); g = '<rect x="' + mlcR(x - (p.anker === 'end' ? w : p.anker === 'middle' ? w / 2 : 0) - 3) + '" y="' + mlcR(y - gr) + '" width="' + mlcR(w + 6) + '" height="' + (gr + 4) + '" fill="' + MLC.flaeche + '"/>'; }
    return g + '<text x="' + mlcR(x) + '" y="' + mlcR(y) + '" text-anchor="' + (p.anker || 'start') + '" fill="' + (p.farbe || MLC.text) + '" font-size="' + gr + '"' + (p.fett ? ' font-weight="700"' : '')
      + (p.rand ? ' paint-order="stroke" stroke="' + MLC.flaeche + '" stroke-width="4" stroke-linejoin="round"' : '') + '>' + mlEsc(s) + '</text>';
  }
  function mlcLinie(x1, y1, x2, y2, farbe, dicke, strich) {
    return '<line x1="' + mlcR(x1) + '" y1="' + mlcR(y1) + '" x2="' + mlcR(x2) + '" y2="' + mlcR(y2) + '" stroke="' + farbe + '" stroke-width="' + (dicke || 1) + '"' + (strich ? ' stroke-dasharray="5 4"' : '') + '/>';
  }
  function mlcKreis(x, y, r, farbe, hohl) {
    return '<circle cx="' + mlcR(x) + '" cy="' + mlcR(y) + '" r="' + mlcR(r) + '"' + (hohl ? ' fill="' + MLC.flaeche + '" stroke="' + farbe + '" stroke-width="2"' : ' fill="' + farbe + '"') + '/>';
  }
  // Die eigene Person: weisser Punkt mit dunklem Ring.
  function mlcIch(x, y, r) { return '<circle cx="' + mlcR(x) + '" cy="' + mlcR(y) + '" r="' + (r || 6) + '" fill="' + MLC.ich + '" stroke="' + MLC.flaeche + '" stroke-width="2"/>'; }
  function mlcZeig(x, y, w, h, tipp) { return '<rect class="mlw-zeig" x="' + mlcR(x) + '" y="' + mlcR(y) + '" width="' + mlcR(w) + '" height="' + mlcR(h) + '" fill="transparent" tabindex="0" data-tipp="' + mlEsc(tipp) + '"/>'; }
  // Beschriftungen auf Reihen verteilen, damit sich keine zwei ueberdecken: [{ x, text }] -> dazu links, w, reihe.
  function mlcReihen(marken, b, gr) {
    const ende = [], l = marken.map((m) => { const w = mlcBreite(m.text, gr, m.fett); return Object.assign({}, m, { w, links: Math.max(0, Math.min(b - w, m.x - w / 2)) }); }).sort((p, q) => p.links - q.links);
    l.forEach((m) => { let r = 0; while (ende[r] !== undefined && ende[r] > m.links - 10) r++; m.reihe = r; ende[r] = m.links + m.w; });
    return { l, n: ende.length };
  }
  // Runde Teilstriche.
  function mlcTicks(min, max, n) {
    const roh = (max - min) / Math.max(1, n), p = Math.pow(10, Math.floor(Math.log10(roh))), s = [1, 2, 2.5, 5, 10].map((k) => k * p).find((k) => k >= roh) || 10 * p, a = [];
    for (let v = Math.ceil(min / s - 1e-9) * s; v <= max + 1e-9 * s; v += s) a.push(Math.round(v * 1e6) / 1e6);
    return a;
  }
  function mlcAchse(X, y, ticks, tick, b, hoch) {
    let s = '';
    ticks.forEach((v) => { if (hoch) s += mlcLinie(X(v), y - hoch, X(v), y, MLC.linie, 1); });
    s += mlcLinie(X(ticks[0]) < 14 ? 0 : 6, y, b - 4, y, MLC.grau, 1);
    ticks.forEach((v) => { const t = tick(v), w = mlcBreite(t, 12) / 2, x = X(v); s += mlcText(Math.max(w, Math.min(b - w, x)), y + 16, t, { anker: 'middle', gr: 12, farbe: MLC.leise }); });
    return s;
  }
  // Senkrechte gestrichelte Bezugslinien mit Namen ueber dem Bild. Gibt { kopf: Hoehe, zeichnen(y0, y1) } zurueck.
  function mlcBezug(refs, X, b) {
    const R = mlcReihen((refs || []).map((r) => ({ x: X(r.wert), text: r.text, voll: r.voll })), b, 12);
    return { kopf: R.n ? R.n * 17 + 5 : 0, zeichnen: (y1) => R.l.map((m) => mlcLinie(m.x, m.reihe * 17 + 16, m.x, y1, MLC.leise, 1.5, !m.voll) + mlcText(m.links, m.reihe * 17 + 12, m.text, { gr: 12, farbe: MLC.leise, rand: true })).join('') };
  }
  function mlcPfad(x, y, w, h, r) {   // Balken nach rechts, nur am Ende abgerundet
    const q = Math.min(r, w, h / 2);
    return 'M' + mlcR(x) + ' ' + mlcR(y) + 'h' + mlcR(w - q) + 'q' + q + ' 0 ' + q + ' ' + q + 'v' + mlcR(h - 2 * q) + 'q0 ' + q + ' -' + q + ' ' + q + 'h-' + mlcR(w - q) + 'z';
  }

  // Waagrechte Balken. o: { reihen: [{ name, wert, bis, farbe, text, ich: { wert, text } }], max, ticks, tick, ref: { wert, text }, spalten, sagt }
  function mlcBalken(b, o) {
    const L = 2, R = 12, w = b - L - R, X = (v) => L + v / o.max * w, bez = mlcBezug(o.ref ? [o.ref] : [], X, b);
    let y = bez.kopf, s = '', zeig = '';
    o.reihen.forEach((r) => {
      s += mlcText(L, y + 14, r.name, { gr: 13, grund: true });
      const x1 = X(r.wert), xe = r.bis ? X(r.bis) : x1;
      s += '<path d="' + mlcPfad(L, y + 21, Math.max(2, x1 - L), 18, r.bis ? 0 : 4) + '" fill="' + r.farbe + '"/>';
      if (r.bis) s += '<path d="' + mlcPfad(x1 + 2, y + 21, Math.max(2, xe - x1 - 2), 18, 4) + '" fill="' + r.farbe + '" opacity=".45"/>';
      // Der Wert steht rechts neben dem Balken, sonst (dunkel) in ihm; der weisse Punkt der eigenen Schaetzung bleibt frei.
      const tw = mlcBreite(r.text, 13, true), xp = r.ich ? X(r.ich.wert) : -99, xr = xp > xe - 7 && xp < xe + 16 + tw ? Math.max(xe + 8, xp + 12) : xe + 8, rechts = xr + tw < b;
      const xl = xp > xe - 16 - tw && xp < xe + 7 ? Math.min(xe - 8, xp - 12) : xe - 8;
      s += mlcText(rechts ? xr : xl, y + 35, r.text, { gr: 13, fett: true, anker: rechts ? 'start' : 'end', farbe: rechts ? MLC.text : MLC.flaeche, grund: rechts });
      zeig += mlcZeig(0, y, b, 44, r.name + ': ' + r.text);
      y += 46;
      if (r.ich) {
        const xi = X(r.ich.wert), tb = mlcBreite(r.ich.text, 12), li = Math.max(0, Math.min(b - tb, xi - tb / 2));
        s += mlcIch(xi, y - 16, 6) + mlcText(li, y + 6, r.ich.text, { gr: 12, farbe: MLC.text, grund: true });
        y += 14;
      }
      y += 4;
    });
    const unten = y + 2;
    s = bez.zeichnen(unten) + s + mlcAchse(X, unten, o.ticks, o.tick || ((v) => mlwZ(v)), b) + zeig;
    return { svg: mlcSvg(b, unten + 22, s, o.sagt), tabelle: [o.spalten || ['', 'Value']].concat(o.reihen.map((r) => [r.name, r.text])) };
  }

  // Zahlenstrahl mit benannten Marken. o: { min, max, ticks, tick, marken: [{ wert, text, art: 'voll' | 'hohl' | 'ich' | 'strich', farbe }], titel, sagt }
  function mlcStrahl(b, o) {
    const L = 12, w = b - 24, X = (v) => L + (Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min) * w;
    const R = mlcReihen(o.marken.map((m) => Object.assign({ x: X(m.wert) }, m)), b, 13), y = R.n * 20 + 22;
    let s = '<rect x="' + (L - 6) + '" y="' + (y - 3) + '" width="' + (w + 12) + '" height="6" rx="3" fill="' + MLC.matt + '"/>', punkte = '';
    const hoehe = (m) => (R.n - 1 - m.reihe) * 20 + 14;   // erst alle Striche, dann die Schrift: kein Strich laeuft durch einen Namen
    R.l.forEach((m) => { s += mlcLinie(m.x, hoehe(m) + 5, m.x, m.art === 'strich' ? y + 9 : y - 8, m.art === 'strich' ? MLC.leise : MLC.grau, m.art === 'strich' ? 1.5 : 1, m.art === 'strich'); });
    R.l.forEach((m) => {
      s += mlcText(m.links, hoehe(m), m.text, { gr: 13, fett: m.art === 'ich' || m.fett, farbe: m.art === 'strich' ? MLC.leise : MLC.text, grund: true });
      if (m.art === 'ich') punkte += mlcIch(m.x, y, 8); else if (m.art !== 'strich') punkte += m.art === 'hohl' ? mlcKreis(m.x, y, 6, m.farbe || MLC.leise, true) : '<circle cx="' + mlcR(m.x) + '" cy="' + y + '" r="7" fill="' + (m.farbe || MLC.blau) + '" stroke="' + MLC.flaeche + '" stroke-width="2"/>';
    });
    s += punkte;
    o.ticks.forEach((v) => { const t = (o.tick || ((q) => mlwZ(q)))(v), tw = mlcBreite(t, 12) / 2; s += mlcText(Math.max(tw, Math.min(b - tw, X(v))), y + 24, t, { anker: 'middle', gr: 12, farbe: MLC.leise }); });
    return { svg: mlcSvg(b, y + 30, s, o.sagt), tabelle: [['', o.titel || 'Value']].concat(o.marken.map((m) => [m.text, (o.tick || ((q) => mlwZ(q)))(m.wert)])) };
  }

  // Menschen als Punkte in Bloecken (zum Beispiel 40 Kinder). o: { teile: [{ n, name, farbe }], spalten, sagt }
  function mlcLeute(b, o) {
    const S = o.spalten || 10, text = Math.max(...o.teile.map((t) => mlcBreite(t.n + ' ' + t.name, 14, true))) + 14, d = Math.max(10, Math.min(22, (b - text) / S));
    let y = 2, s = '';
    o.teile.forEach((t) => {
      const zeilen = Math.ceil(t.n / S);
      for (let i = 0; i < t.n; i++) s += mlcKreis(d / 2 + (i % S) * d, y + d / 2 + Math.floor(i / S) * d, d / 2 - 1.5, t.farbe);
      s += mlcText(S * d + 12, y + zeilen * d / 2 + 5, t.n + ' ' + t.name, { gr: 14, fett: true });
      y += zeilen * d + 6;
    });
    return { svg: mlcSvg(b, y, s, o.sagt), tabelle: [['', o.was || 'People']].concat(o.teile.map((t) => [t.name, String(t.n)])) };
  }

  // Gestapelte Punkte. o: { gruppen: [{ name, rechts, werte, farbe, farben(i), mittel, ki, ich: { wert, text } }], min, max, ticks, tick,
  //   refs, hoehe, was: ['person', 'people'], achse: Titel der Achse, klassen, sagt }
  function mlcPunkte(b, o) {
    const L = 8, w = b - 16, X = (v) => L + (Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min) * w, G = o.gruppen, H = o.hoehe || (G.length > 1 ? 84 : 120);
    const tick = o.tick || ((v) => mlwZ(v)), bez = mlcBezug(o.refs, X, b), was = o.was || ['person', 'people'];
    // Punktgroesse: so gross, dass der hoechste Stapel noch passt.
    let d = 10, F = [], n = 1;
    for (; d >= 2.5; d -= 0.5) {
      n = Math.max(1, Math.floor(w / d));
      F = G.map((g) => { const f = Array.from({ length: n }, () => []); g.werte.forEach((v, i) => f[Math.max(0, Math.min(n - 1, Math.floor((X(v) - L) / w * n)))].push(i)); return f; });
      if (Math.max(...F.map((f) => Math.max(...f.map((x) => x.length)))) * d <= H) break;
    }
    const sp = w / n;
    let y = bez.kopf, s = '', zeig = '';
    G.forEach((g, k) => {
      if (g.name) {
        s += mlcKreis(L + 1, y + 10, 5, g.farbe) + mlcText(L + 12, y + 15, g.name, { gr: 13, fett: true, grund: true });
        if (g.rechts) s += mlcText(b - 2, y + 15, g.rechts, { gr: 13, anker: 'end', farbe: MLC.leise, grund: true });
        y += 22;
      }
      const hoch = Math.max(14, ...F[k].map((x) => x.length * d)), ichPlatz = g.ich ? 26 : 4, grund = y + ichPlatz + hoch;
      F[k].forEach((f, i) => f.forEach((nr, j) => { s += mlcKreis(L + (i + 0.5) * sp, grund - (j + 0.5) * d, d / 2 - 0.5, g.farben ? g.farben(nr) : g.farbe); }));
      s += mlcLinie(L - 4, grund + 0.5, b - 4, grund + 0.5, MLC.grau, 1);
      if (g.ki) s += '<rect x="' + mlcR(X(g.ki[0])) + '" y="' + (grund + 4) + '" width="' + mlcR(Math.max(3, X(g.ki[1]) - X(g.ki[0]))) + '" height="6" rx="3" fill="' + g.farbe + '" opacity=".55"/>';
      if (g.mittel !== undefined) s += mlcLinie(X(g.mittel), grund - hoch - 2, X(g.mittel), grund + 12, MLC.text, 2);
      if (g.ich) {
        // Ueber dem hoechsten Stapel unter Punkt und Schrift, mit einer duennen Linie hinunter zur eigenen Stelle.
        const xi = X(g.ich.wert), tw = mlcBreite(g.ich.text, 13, true), rechts = xi + 13 + tw < b, xa = rechts ? xi - 8 : xi - 13 - tw, xe = rechts ? xi + 13 + tw : xi + 8;
        let frei = Math.max(0, ...F[k].map((f, i) => (L + (i + 1) * sp > xa && L + i * sp < xe ? f.length * d : 0)));
        if (g.mittel !== undefined && X(g.mittel) > xa - 2 && X(g.mittel) < xe + 2) frei = Math.max(frei, hoch + 2);
        const yi = grund - frei - 9, eigen = F[k][Math.max(0, Math.min(n - 1, Math.floor((xi - L) / w * n)))].length * d;
        if (frei - eigen > 4) s += mlcLinie(xi, yi, xi, grund - eigen, MLC.ich, 1);
        s += mlcText(rechts ? xi + 11 : xi - 11, yi + 4, g.ich.text, { gr: 13, fett: true, anker: rechts ? 'start' : 'end', grund: true }) + mlcIch(xi, yi, 6);
      }
      const sN = Math.max(1, Math.floor(w / 30));
      for (let i = 0; i < sN; i++) {
        const v0 = o.min + (o.max - o.min) * i / sN, v1 = o.min + (o.max - o.min) * (i + 1) / sN, z = g.werte.filter((v) => { const p = Math.max(o.min, Math.min(o.max, v)); return p >= v0 && (p < v1 || (i === sN - 1 && p <= v1)); }).length;
        zeig += mlcZeig(L + w * i / sN, y, w / sN, grund - y + 12, (g.name ? g.name + ', ' : '') + tick(v0) + ' to ' + tick(v1) + ': ' + z + ' ' + (z === 1 ? was[0] : was[1]));
      }
      y = grund + (g.ki || g.mittel !== undefined ? 18 : 10) + (k < G.length - 1 ? 6 : 0);
    });
    s = bez.zeichnen(y) + s + mlcAchse(X, y, o.ticks, tick, b);
    let h = y + 22;
    if (o.achse) { s += mlcText(b / 2, h + 12, o.achse, { anker: 'middle', gr: 12, farbe: MLC.leise }); h += 18; }
    const K = o.klassen || 10, stufe = (o.max - o.min) / K, zeilen = [];
    for (let i = 0; i < K; i++) {
      const v0 = o.min + stufe * i, v1 = v0 + stufe;
      zeilen.push([tick(v0) + ' to ' + tick(v1)].concat(G.map((g) => String(g.werte.filter((v) => { const p = Math.max(o.min, Math.min(o.max, v)); return p >= v0 && (p < v1 || (i === K - 1 && p <= v1)); }).length))));
    }
    return { svg: mlcSvg(b, h, s + zeig, o.sagt), tabelle: [[o.achse || 'Value'].concat(G.map((g) => g.name || (was[1][0].toUpperCase() + was[1].slice(1))))].concat(zeilen) };
  }

  // Ergebnisse mit 95-%-Bereich. o: { reihen: [{ name, wert, ki, farbe, text }], min, max, ticks, tick, ref: { wert, text }, sagt }
  function mlcBereiche(b, o) {
    const L = 14, w = b - 28, X = (v) => L + (Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min) * w, bez = mlcBezug(o.ref ? [o.ref] : [], X, b);
    let y = bez.kopf, s = '', zeig = '';
    o.reihen.forEach((r) => {
      s += mlcText(2, y + 14, r.name, { gr: 13, grund: true });
      const eng = mlcBreite(r.name, 13) + mlcBreite(r.text, 13, true) + 16 > b;
      if (eng) y += 17;
      s += mlcText(eng ? 2 : b - 2, y + 14, r.text, { gr: 13, fett: true, anker: eng ? 'start' : 'end', grund: true });
      const ym = y + 30;
      s += mlcLinie(X(r.ki[0]), ym, X(r.ki[1]), ym, r.farbe, 3) + mlcLinie(X(r.ki[0]), ym - 5, X(r.ki[0]), ym + 5, r.farbe, 2) + mlcLinie(X(r.ki[1]), ym - 5, X(r.ki[1]), ym + 5, r.farbe, 2)
        + '<circle cx="' + mlcR(X(r.wert)) + '" cy="' + ym + '" r="6" fill="' + r.farbe + '" stroke="' + MLC.flaeche + '" stroke-width="2"/>';
      zeig += mlcZeig(0, y, b, 42, r.name + ': ' + r.text);
      y += 46;
    });
    s = bez.zeichnen(y) + s + mlcAchse(X, y, o.ticks, o.tick, b) + zeig;
    return { svg: mlcSvg(b, y + 22, s, o.sagt), tabelle: [['', o.spalte || 'Result (95% range)']].concat(o.reihen.map((r) => [r.name, r.text])) };
  }

  // Die eigenen Runden. o: { punkte: [{ name, wert (Sekunden), uebung }], ziel: { wert, text }, sagt }
  function mlcRunden(b, o) {
    const alle = o.punkte.map((p) => p.wert).concat(o.ziel ? [o.ziel.wert] : []), lo = Math.min(...alle), hi = Math.max(...alle), pad = Math.max(1, (hi - lo) * 0.25), min = lo - pad, max = hi + pad;
    const T = 30, H = 150, L = 46, Y = (v) => T + (max - v) / (max - min) * H, X = (i) => L + (b - L - 10) * (i + 0.5) / o.punkte.length, ticks = mlcTicks(min, max, 4);
    const komma = ticks.length > 1 && ticks[1] - ticks[0] < 1 ? 1 : 0;
    let s = '';
    ticks.forEach((v) => { s += mlcLinie(L, Y(v), b - 4, Y(v), MLC.linie, 1) + mlcText(L - 8, Y(v) + 4, mlwZ(v, komma) + ' s', { anker: 'end', gr: 12, farbe: MLC.leise }); });
    const g = o.punkte.map((p, i) => ({ p, i })).filter((q) => !q.p.uebung);
    if (o.ziel) {
      // Name der Ziellinie rechts oder links, darunter oder darueber: dort, wo er am wenigsten verdeckt (Punkte, Zeiten, Kurve).
      const yz = Y(o.ziel.wert), tw = mlcBreite(o.ziel.text, 12), dinge = [];
      o.punkte.forEach((p, i) => { for (let dx = -22; dx <= 22; dx += 4) for (let dy = -24; dy <= 8; dy += 4) dinge.push([X(i) + dx, Y(p.wert) + dy, 1]); });
      for (let k = 1; k < g.length; k++) for (let t = 0; t <= 1; t += 0.05) dinge.push([X(g[k - 1].i) + (X(g[k].i) - X(g[k - 1].i)) * t, Y(g[k - 1].p.wert) + (Y(g[k].p.wert) - Y(g[k - 1].p.wert)) * t, 1]);
      const platz = [[b - 4 - tw, yz + 16], [b - 4 - tw, yz - 7], [L + 4, yz - 7], [L + 4, yz + 16]].filter((q) => q[1] > 12 && q[1] < T + H + 6)
        .map(([x, y]) => ({ x, y, n: dinge.filter((d) => d[0] > x - 4 && d[0] < x + tw + 4 && d[1] > y - 12 && d[1] < y + 5).length })).sort((p, q) => p.n - q.n)[0];
      s += mlcLinie(L, yz, b - 4, yz, MLC.text, 1.5, true) + mlcText(platz.x, platz.y, o.ziel.text, { gr: 12, rand: true });
    }
    s += '<polyline fill="none" stroke="' + MLC.blau + '" stroke-width="2" points="' + g.map((q) => mlcR(X(q.i)) + ',' + mlcR(Y(q.p.wert))).join(' ') + '"/>';
    let zeig = '';
    o.punkte.forEach((p, i) => {
      s += p.uebung ? mlcKreis(X(i), Y(p.wert), 7, MLC.leise, true) : '<circle cx="' + mlcR(X(i)) + '" cy="' + mlcR(Y(p.wert)) + '" r="7" fill="' + MLC.blau + '" stroke="' + MLC.flaeche + '" stroke-width="2"/>';
      s += mlcText(X(i), Y(p.wert) - 13, mlwZ(p.wert, 1) + ' s', { anker: 'middle', gr: 13, fett: true, grund: true }) + mlcText(X(i), T + H + 22, p.name, { anker: 'middle', gr: 12, farbe: MLC.leise });
      zeig += mlcZeig(X(i) - 24, T - 20, 48, H + 30, p.name + ': ' + mlwZ(p.wert, 3) + ' seconds');
    });
    return { svg: mlcSvg(b, T + H + 30, s + zeig, o.sagt), tabelle: [['', 'Seconds']].concat(o.punkte.map((p) => [p.name, mlwZ(p.wert, 3)]), o.ziel ? [[o.ziel.text, mlwZ(o.ziel.wert, 0)]] : []) };
  }

  // Saeulen fuer sehr viele Werte (1000 mal gemischt). o: { werte, min, max, klassen, ticks, tick, refs, ab: Wert, ab dem die Saeule orange ist, was, achse, sagt }
  function mlcSaeulen(b, o) {
    const L = 8, w = b - 16, X = (v) => L + (Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min) * w, bez = mlcBezug(o.refs, X, b), K = o.klassen, sp = w / K, z = new Array(K).fill(0), H = 120;
    o.werte.forEach((v) => { z[Math.max(0, Math.min(K - 1, Math.floor((Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min) * K)))]++; });
    const hoch = Math.max(1, ...z), y0 = bez.kopf + H + 6, tick = o.tick || ((v) => mlwZ(v)), stufe = (o.max - o.min) / K;
    let s = '', zeig = '';
    z.forEach((n, i) => {
      const h = n / hoch * H, v0 = o.min + stufe * i, x = L + i * sp + 1, bw = Math.max(1, sp - 2), r = Math.min(4, bw / 2, h);
      if (n) s += '<path d="M' + mlcR(x) + ' ' + y0 + 'v-' + mlcR(h - r) + 'q0 -' + r + ' ' + r + ' -' + r + 'h' + mlcR(bw - 2 * r) + 'q' + r + ' 0 ' + r + ' ' + r + 'v' + mlcR(h - r) + 'z" fill="' + (o.ab !== undefined && v0 + stufe / 2 >= o.ab ? MLC.orange : MLC.blau) + '"/>';
    });
    const sN = Math.max(1, Math.min(K, Math.floor(w / 26))), je = K / sN;
    for (let i = 0; i < sN; i++) {
      const a = Math.round(i * je), e = Math.round((i + 1) * je); let n = 0;
      for (let q = a; q < e; q++) n += z[q];
      zeig += mlcZeig(L + a * sp, bez.kopf, (e - a) * sp, H + 6, tick(o.min + stufe * a) + ' to ' + tick(o.min + stufe * e) + ': ' + n + ' ' + (o.was || 'times'));
    }
    s = bez.zeichnen(y0) + s + mlcAchse(X, y0, o.ticks, tick, b);
    let h = y0 + 22;
    if (o.achse) { s += mlcText(b / 2, h + 12, o.achse, { anker: 'middle', gr: 12, farbe: MLC.leise }); h += 18; }
    return { svg: mlcSvg(b, h, s + zeig, o.sagt), tabelle: [[o.achse || 'Value', 'Number']].concat(z.map((n, i) => [tick(o.min + stufe * i) + ' to ' + tick(o.min + stufe * (i + 1)), String(n)]).filter((r) => r[1] !== '0')) };
  }

  // Glockenkurve der Vergleichsgruppe mit dem eigenen Wert. o: { m, sd, min, max, wert, ki, ticks, tick, text, achse, punkte: [Werte], sagt, tabelle }
  function mlcKurve(b, o) {
    const L = 8, w = b - 16, X = (v) => L + (Math.max(o.min, Math.min(o.max, v)) - o.min) / (o.max - o.min) * w, T = 26, H = 120, y0 = T + H, f = (v) => Math.exp(-0.5 * Math.pow((v - o.m) / o.sd, 2));
    const flaeche = (a, e) => { let p = 'M' + mlcR(X(a)) + ' ' + y0; for (let i = 0; i <= 60; i++) { const v = a + (e - a) * i / 60; p += 'L' + mlcR(X(v)) + ' ' + mlcR(y0 - f(v) * H); } return p + 'L' + mlcR(X(e)) + ' ' + y0 + 'Z'; };
    let s = '<path d="' + flaeche(o.min, o.max) + '" fill="' + MLC.matt + '"/>' + (o.wert > o.min ? '<path d="' + flaeche(o.min, o.wert) + '" fill="' + MLC.blau + '" opacity=".75"/>' : '');
    s += mlcLinie(L - 4, y0 + 0.5, b - 4, y0 + 0.5, MLC.grau, 1);
    if (o.ki) s += '<rect x="' + mlcR(X(o.ki[0])) + '" y="' + (y0 + 5) + '" width="' + mlcR(Math.max(3, X(o.ki[1]) - X(o.ki[0]))) + '" height="8" rx="4" fill="' + MLC.blau + '"/>';
    let y = y0 + 18;
    if (o.punkte) {
      const d = 6, n = Math.floor(w / d), F = Array.from({ length: n }, () => 0);
      o.punkte.forEach((v) => { F[Math.max(0, Math.min(n - 1, Math.floor((X(v) - L) / w * n)))]++; });
      const hoch = Math.max(1, ...F) * d;
      F.forEach((z, i) => { for (let j = 0; j < z; j++) s += mlcKreis(L + (i + 0.5) * w / n, y + (j + 0.5) * d, d / 2 - 0.5, MLC.gruen); });
      y += hoch + 6;
    }
    const xi = X(o.wert), tw = mlcBreite(o.text, 13, true);
    s += mlcLinie(xi, T - 6, xi, y0 + 14, MLC.text, 2) + mlcIch(xi, y0 - f(o.wert) * H, 6) + mlcText(Math.max(0, Math.min(b - tw, xi - tw / 2)), 14, o.text, { gr: 13, fett: true, rand: true });
    s += mlcAchse(X, y, o.ticks, o.tick || ((v) => mlwZ(v)), b);
    let h = y + 22;
    if (o.achse) { s += mlcText(b / 2, h + 12, o.achse, { anker: 'middle', gr: 12, farbe: MLC.leise }); h += 18; }
    return { svg: mlcSvg(b, h, s, o.sagt), tabelle: o.tabelle };
  }
