  // ==================================================================================================
  // STRECKENLICHT: STRAHLER AN DER FAHRERBOX UND AN DER STRECKE (Gnen54, 24.12.2026, WIP)
  // ==================================================================================================
  // BESTELLT (Gnen54, 24.12.2026): "bei dem InDeQ-Ring und bei dem Gravel Park an der Serviceposition des Fahrers einen Strahler ...
  // der den Bereich der Servicebox beleuchten wuerde" und "auf der Strecke verteilt eine Beleuchtung. Nicht zu grell, einfach nur dezent".
  //
  // Nur abends und nachts (vfU3Dunkel). Das Licht steckt im freien Alphakanal der Bodenkarte (vfU3KarteMalen, 60r): sie wird nur neu gemalt,
  // wenn die Kamera weiterzieht, und alle Werkstoffe lesen sie ohnehin (karte(), klB). Es kostet also keinen Texturzugriff und keine
  // Lampenschleife je Bildpunkt; Autos und Bauten im Lichtkreis werden mit beleuchtet. Der alte Shader (AR, VR) hat kein Streckenlicht.
  //
  // strahler: Fahrerbox [x, y] = Mitte des Lichts, fuss [x, y] und h0 = Ort und Hoehe an der Hauswand, wand = Richtung von ihr weg. masten: [x, y, Richtung zur Bahn, Abstand der
  // Lichtmitte]. 24.12.2026 GEMELDET (Gnen54): "Die stehen mitten auf den Curbs ... muessen hinter die Curbs", "ein bisschen weniger Helligkeit":
  // aussen neben der Platte, innen nur auf Rasen, mindestens 5 Einheiten von Asphalt, Curbs und Banden; kraft 1,7 -> 1,2.
  // Die Masten stehen neben Fahrbahn und Boxengasse und sind nur Anzeige (kein Stosskasten).
  const VF_STRLICHT = {
    farbe: [1.0, 0.84, 0.60], kraft: 1.2,        // Lichtfarbe und Helligkeit bei Alpha 1 (linear, Mittagssonne = 1,1)
    mast: { hoch: 8.5, arm: 2.2, hell: 0.30, quer: 26, laengs: 31 },
    box: { hell: 0.80, rad: 18 },
    kranz: { hoch: 25, stahl: [0.52, 0.54, 0.57] },
    fluter: { hoch: 19, holz: [0.33, 0.23, 0.14] },
    strecken: {
      toerner3steil: {
        strahler: { licht: [37.7, -36.5], fuss: [37.7, -30.34], h0: 4.9, wand: [0, -1] },
        // 24.12.2026 BESTELLT (Gnen54): "einen Mast und oben dann eine Aufgabelung von 4 bis 6 Einzelflutern ... saubere Kombination. Mir sind
        // das eigentlich zu viele Masten. Direkt an der Strecke." Sechs hohe Stahlmasten mit je sechs Flutern statt 29 Laternen, abgesetzt von
        // der Bahn (Rasen innen oder neben der Platte); farbe: neutraler als am Gravel Park.
        // 24.12.2026 BESTELLT (Gnen54): "entweder reduzieren wir die Strahler auf 4 Stueck oder wir nehmen weniger Masten": vier Fluter je Mast,
        // Lichtkreise neu verteilt. GEMELDET (Gnen54): "in der neuen Version zu hell", "optimal ausgeleuchtet muss es gar nicht sein ...
        // ein bisschen dunklere Stellen, das ist vielleicht der Reiz": kleinere Kreise, dazwischen dunkel ("der Wechsel zwischen Licht und Schatten").
        masten: [], kranz: true, farbe: [1.0, 0.93, 0.80],
        fluter: [
          { x: -109, y: 12, ziele: [[-151, -24, 22, 31, 0.29], [-152, 31, 22, 31, 0.29], [-126, -65, 22, 24, 0.28], [-120, 68, 22, 27, 0.29]] },
          { x: 58, y: -97, ziele: [[130, -64, 22, 31, 0.26], [26, -66, 22, 31, 0.26], [79, -68, 22, 31, 0.25], [-28, -69, 22, 31, 0.27]] },
          { x: 180, y: 4, ziele: [[152, -23, 22, 24, 0.25], [151, 22, 22, 25, 0.25], [101, -5, 22, 31, 0.27], [138, 71, 22, 31, 0.26]] },
          { x: 80, y: 86, ziele: [[100, 49, 22, 31, 0.26], [64, 26, 22, 26, 0.22], [-6, 76, 22, 30, 0.26], [47, 67, 22, 28, 0.26]] },
          { x: 1, y: 44, ziele: [[-62, 63, 22, 31, 0.29], [50, -26, 22, 30, 0.26], [-31, 24, 22, 30, 0.25], [19, 29, 22, 31, 0.22]] },
          { x: -86, y: -37, ziele: [[-77, 3, 20, 31, 0.26], [0, -10, 22, 27, 0.26], [-46, -27, 21, 26, 0.25], [-80, -69, 22, 31, 0.26]] },
        ] },
      // 24.12.2026 BESTELLT (Gnen54): "da passen die Laternen nicht zu diesem rustikalen Ambiente ... so drei, vier Masten, wo Strahler
      // dranhaengen. So simple, brutale Strahler." Vier hohe Holzmasten auf den Rasenflaechen, je Kopf ein Ziel
      // [x, y, Halbachse quer, laengs, Staerke]; an der Fahrerbox ein kleiner einzelner
      // Kastenstrahler an der Front der Nissenhalle ueber dem Tor (GEMELDET: "ein bisschen zu gross ... nicht so oben raus aus dem Dach gucken").
      gravelpark: {
        strahler: { licht: [-129.2, -67.5], fuss: [-128.4, -75.0], h0: 4.0, wand: [0.574, 0.819] },
        masten: [],
        // GEMELDET (Gnen54): "die muss runtergedimmt werden. Das ist ein altes ehemaliges Militaergelaende ... kann ruhig ein bisschen duster sein"
        dimm: 0.45, glasHell: 0.7,
        // BESTELLT (Gnen54, 24.12.2026): Masten auch tagsueber, Licht aus - "altes Militaeruebungsgelaende und das steht da einfach rum".
        immer: true,
        fluter: [
          { x: -88, y: 4, ziele: [[-119, 2, 34, 40, 0.34], [-105, 55, 34, 42, 0.34], [-104, -48, 34, 42, 0.34], [-52, 6, 34, 38, 0.32]] },
          { x: -15, y: -10, ziele: [[-40, -72, 34, 46, 0.34], [18, -72, 34, 46, 0.34], [-30, -45, 28, 34, 0.24], [2, 14, 34, 36, 0.32]] },
          { x: 97, y: -43, ziele: [[122, -48, 36, 40, 0.34], [72, -72, 34, 42, 0.34], [96, -14, 34, 38, 0.34], [52, -36, 32, 40, 0.30]] },
          { x: 53, y: 75, ziele: [[102, 72, 34, 44, 0.34], [60, 36, 36, 42, 0.32], [16, 64, 34, 42, 0.32], [-38, 74, 30, 44, 0.32]] },
        ] },
    },
  };
  // GLSL: Beitrag des Streckenlichts; oben = Anteil der Flaeche, der nach oben zeigt (0..1). klB setzt karte().
  function vfStrLichtGlsl(oben) {
    if (!vfU3Dunkel()) return '';
    const C = VF_STRLICHT, S = C.strecken[VF.freiId || vfFreiWahl()];
    const istMxL = typeof vfMxAktiv === 'function' && vfMxAktiv();
    const istOwL = typeof vfOwAktiv === 'function' && vfOwAktiv();
    const baseCol = (S && S.farbe) || (istMxL ? [1.0, 0.95, 0.86] : istOwL ? [1.0, 0.84, 0.58] : C.farbe);
    const f = baseCol.map((x) => (x * C.kraft).toFixed(4)).join(', ');
    return ' + vec3(' + f + ') * (klB * ' + (oben ? '(0.35 + 0.65 * ' + oben + ')' : '1.0') + ')';
  }
  function vfStrLichtDa() {
    if (!vfU3Dunkel()) return false;
    if (VF.freiId && VF_STRLICHT.strecken[VF.freiId]) return true;
    if (typeof vfOwAktiv === 'function' && vfOwAktiv() && typeof vfOwLampenListe === 'function') return true;
    if (typeof vfMxAktiv === 'function' && vfMxAktiv() && typeof vfMxLampenListe === 'function') return true;
    return false;
  }
  function vfStrLichtSichtbar() { const S = VF_STRLICHT.strecken[VF.freiId]; return !!(VF.freiId && S && (S.immer || vfU3Dunkel())); }   // Masten; Licht nur vfStrLichtDa
  function vfStrLichtBoden(x, y) { return VF.gel ? vfGelH(x, y) : vfGpReliefH(x, y); }
  // Lichtkreise fuer die Bodenkarte: { x, y (Mitte), ax, ay (Halbachse 1), bx, by (Halbachse 2), k }.
  function vfStrLichtKreise(id) {
    if (typeof vfOwAktiv === 'function' && vfOwAktiv() && typeof vfOwLampenListe === 'function') {
      const owL = vfOwLampenListe() || [];
      return owL.map((l) => ({ x: l.x, y: l.z, ax: l.rad || 22, ay: 0, bx: 0, by: l.rad || 22, k: 0.44 }));
    }
    if (typeof vfMxAktiv === 'function' && vfMxAktiv() && typeof vfMxLampenListe === 'function') {
      const mxL = vfMxLampenListe() || [];
      return mxL.map((l) => ({ x: l.targetX !== undefined ? l.targetX : l.x, y: l.targetZ !== undefined ? l.targetZ : l.z, ax: l.radius || 52, ay: 0, bx: 0, by: l.radius || 52, k: (l.intensity || 0.72) * 0.65 }));
    }
    const S = VF_STRLICHT.strecken[id], M = VF_STRLICHT.mast, B = VF_STRLICHT.box;
    if (!S) return [];
    const L = S.masten.map(([x, y, fx, fy, vor]) => ({ x: x + fx * vor, y: y + fy * vor, ax: fx * M.quer, ay: fy * M.quer, bx: -fy * M.laengs, by: fx * M.laengs, k: M.hell }));
    for (const F of S.fluter || []) for (const [x, y, quer, laengs, k] of F.ziele) {
      const dx = x - F.x, dy = y - F.y, d = Math.hypot(dx, dy) || 1, fx = dx / d, fy = dy / d;
      L.push({ x, y, ax: fx * laengs, ay: fy * laengs, bx: -fy * quer, by: fx * quer, k: k * (S.dimm || 1) });
    }
    L.push({ x: S.strahler.licht[0], y: S.strahler.licht[1], ax: B.rad, ay: 0, bx: 0, by: B.rad, k: B.hell * (S.dimm || 1) });
    return L;
  }
  // Aus vfU3KarteMalen: Vierecke (x, z, u, v, Typ 3 + Staerke) im Ausschnitt cx, cz +- h.
  function vfStrLichtKarte(cx, cz, h) {
    const v = [];
    if (!vfStrLichtDa()) return v;
    for (const l of vfStrLichtKreise(VF.freiId)) {
      const r = Math.hypot(l.ax, l.ay) + Math.hypot(l.bx, l.by);
      if (Math.abs(l.x - cx) > h + r || Math.abs(l.y - cz) > h + r) continue;
      for (const [u, w] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) v.push(l.x + l.ax * u + l.bx * w, l.y + l.ay * u + l.by * w, u, w, 3 + l.k);
    }
    return v;
  }
  // Masten (x y z r g b) und Leuchtpunkte.
  function vfStrLichtDaten(id, boden) {
    const S = VF_STRLICHT.strecken[id], M = VF_STRLICHT.mast, B = VF_STRLICHT.box, a = [], glas = [], punkte = [];
    if (!S) return null;
    const gh = S.glasHell || 1, glasF = [1.0 * gh, 0.95 * gh, 0.80 * gh * gh];
    const mast = (x, y, fx, fy, y0, hoch, arm, koepfe, kopf) => {
      const rx = -fy, ry = fx;
      const kasten = (ziel, l, q, h0, sl, sq, sh, c) => {
        const e = (u, h, w) => [x + fx * (l + u * sl / 2) + rx * (q + w * sq / 2), h, y + fy * (l + u * sl / 2) + ry * (q + w * sq / 2)], h1 = h0 + sh;
        const fl = (P, f) => { for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(P[i][0], P[i][1], P[i][2], c[0] * f, c[1] * f, c[2] * f); };
        fl([e(-1, h1, -1), e(1, h1, -1), e(1, h1, 1), e(-1, h1, 1)], 1.0); fl([e(-1, h0, -1), e(1, h0, -1), e(1, h0, 1), e(-1, h0, 1)], 0.7);
        fl([e(-1, h0, -1), e(1, h0, -1), e(1, h1, -1), e(-1, h1, -1)], 0.8); fl([e(-1, h0, 1), e(1, h0, 1), e(1, h1, 1), e(-1, h1, 1)], 0.86);
        fl([e(-1, h0, -1), e(-1, h0, 1), e(-1, h1, 1), e(-1, h1, -1)], 0.74); fl([e(1, h0, -1), e(1, h0, 1), e(1, h1, 1), e(1, h1, -1)], 0.92);
      };
      const grau = [0.34, 0.36, 0.39], dunkel = [0.13, 0.13, 0.15], o = y0 + hoch;
      kasten(a, 0, 0, y0 - 0.3, 0.7, 0.7, 0.6, grau); kasten(a, 0, 0, y0, 0.28, 0.28, hoch, grau); kasten(a, arm / 2, 0, o - 0.2, arm, 0.2, 0.2, grau);
      if (koepfe.length > 1) kasten(a, arm, 0, o - 0.2, 0.2, koepfe[koepfe.length - 1] - koepfe[0] + 0.4, 0.2, grau);
      for (const q of koepfe) {
        kasten(a, arm, q, o - 0.45, kopf, kopf * 1.25, 0.35, dunkel); kasten(glas, arm, q, o - 0.52, kopf * 0.8, kopf, 0.07, [1.0, 0.93, 0.76]);
        punkte.push([x + fx * arm + rx * q, o - 0.62, y + fy * arm + ry * q]);
      }
    };
    for (const [x, y, fx, fy] of S.masten) mast(x, y, fx, fy, boden(x, y), M.hoch, M.arm, [0], 0.9);
    // Plumper Mast: Holzpfahl, zwei Querhoelzer, Kastenstrahler (Blechkasten, Glas vorn), jeder zu seinem Ziel geneigt.
    const klotz = (ziel, m, A, h, c) => {   // Mitte m, Achsen A (3 Einheitsvektoren), halbe Masse h
      const e = (u, v, w) => [0, 1, 2].map((i) => m[i] + A[0][i] * h[0] * u + A[1][i] * h[1] * v + A[2][i] * h[2] * w);
      const fl = (P, f) => { for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(P[i][0], P[i][1], P[i][2], c[0] * f, c[1] * f, c[2] * f); };
      for (const s of [-1, 1]) {
        fl([e(s, -1, -1), e(s, 1, -1), e(s, 1, 1), e(s, -1, 1)], 0.9); fl([e(-1, s, -1), e(1, s, -1), e(1, s, 1), e(-1, s, 1)], s > 0 ? 1 : 0.7); fl([e(-1, -1, s), e(1, -1, s), e(1, 1, s), e(-1, 1, s)], 0.8);
      }
    };
    const plump = (x, y, y0, hoch, ziele) => {
      const holz = VF_STRLICHT.fluter.holz, AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], n = ziele.length;
      klotz(a, [x, y0 + hoch / 2 - 0.5, y], AX, [0.38, hoch / 2 + 0.5, 0.38], holz);
      // Querholz quer zur mittleren Strahlrichtung
      let sx = 0, sy = 0; for (const z of ziele) { const d = Math.hypot(z[0] - x, z[1] - y) || 1; sx += (z[0] - x) / d; sy += (z[1] - y) / d; }
      const sl = Math.hypot(sx, sy), fx = sl > 0.05 ? sx / sl : 1, fy = sl > 0.05 ? sy / sl : 0, rx = -fy, ry = fx;
      const reihen = n > 2 ? 2 : 1;
      for (let k = 0; k < reihen; k++) klotz(a, [x, y0 + hoch - 0.7 - k * 2.6, y], [[rx, 0, ry], [0, 1, 0], [fx, 0, fy]], [2.5, 0.22, 0.22], holz);
      const nach = ziele.map((z) => ({ z, q: (z[0] - x) * rx + (z[1] - y) * ry })).sort((p, q) => p.q - q.q);   // links haengende Koepfe leuchten nach links
      nach.forEach(({ z }, i) => {
        const re = reihen > 1 ? i % 2 : 0, q = (i < n / 2 ? -1 : 1) * 1.9, d = Math.hypot(z[0] - x, z[1] - y) || 1, dx = (z[0] - x) / d, dy = (z[1] - y) / d;
        const h = y0 + hoch - 0.7 - re * 2.6, w = Math.min(1.2, Math.atan2(h, d)), c = Math.cos(w), s = Math.sin(w);
        const D = [dx * c, -s, dy * c], Q = [-dy, 0, dx], O = [dx * s, c, dy * s];
        const m = [x + rx * q + D[0] * 0.75, h + D[1] * 0.75, y + ry * q + D[2] * 0.75];
        klotz(a, m, [Q, O, D], [1.05, 0.8, 0.4], [0.16, 0.16, 0.17]);
        const v = (t) => [m[0] + D[0] * t, m[1] + D[1] * t, m[2] + D[2] * t];
        klotz(glas, v(0.43), [Q, O, D], [0.9, 0.65, 0.05], glasF);
        punkte.push(v(0.6));
      });
    };
    // Mobiler Flutlichtmast: schlanker Teleskopmast auf einem Anhaenger, oben gegabelt, zwei Traversen mit je zwei Flutern, jeder zu seinem Ziel geneigt.
    const kranz = (x, y, y0, ziele) => {
      const K = VF_STRLICHT.kranz, H = y0 + K.hoch, st = K.stahl, AX = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      let sx = 0, sy = 0; for (const z of ziele) { const d = Math.hypot(z[0] - x, z[1] - y) || 1; sx += (z[0] - x) / d; sy += (z[1] - y) / d; }
      const sl = Math.hypot(sx, sy), fx = sl > 0.05 ? sx / sl : 1, fy = sl > 0.05 ? sy / sl : 0, rx = -fy, ry = fx, R = [rx, 0, ry], F = [fx, 0, fy];
      // 24.12.2026 BESTELLT (Gnen54): "damit sich keiner wundert, warum tagsueber die Flutlichtmasten nicht stehen ... unten eine Box, dass das
      // aussieht wie mobile Masten": Anhaenger mit Stromaggregat, Raedern, Deichsel und vier Abstuetzungen (l laengs = R, q quer = F).
      const P = (l, h, q) => [x + rx * l + fx * q, y0 + h, y + ry * l + fy * q], V = [R, AX[1], F], dunkel = [0.13, 0.13, 0.14], gelb = [0.86, 0.60, 0.08];
      klotz(a, P(0, 0.62, 0), V, [2.5, 0.12, 1.15], dunkel);                                              // Rahmen
      klotz(a, P(0, 1.75, 0), V, [2.2, 1.0, 1.05], gelb); klotz(a, P(0, 2.80, 0), V, [2.3, 0.07, 1.15], dunkel);   // Aggregathaube, Deckel
      for (const q of [-1, 1]) {
        for (let k = 0; k < 4; k++) klotz(a, P(-1.15, 1.35 + k * 0.27, q * 1.06), V, [0.7, 0.07, 0.03], dunkel);   // Lueftungsgitter
        klotz(a, P(0.95, 1.75, q * 1.06), V, [0.75, 0.72, 0.02], [0.74, 0.51, 0.07]);                      // Wartungsklappe
        for (let k = 0; k < 4; k++) { const g = k * Math.PI / 8, c = Math.cos(g), n = Math.sin(g); klotz(a, P(0, 0.58, q * 1.35), [[rx * c, n, ry * c], [-rx * n, c, -ry * n], F], [0.58, 0.24, 0.17], dunkel); }
        klotz(a, P(0, 0.58, q * 1.54), V, [0.2, 0.2, 0.03], st);                                          // Nabe
        for (const l of [-1, 1]) { klotz(a, P(l * 2.3, 0.62, q * 1.65), V, [0.1, 0.1, 0.6], st); klotz(a, P(l * 2.3, 0.33, q * 2.2), V, [0.09, 0.4, 0.09], st); klotz(a, P(l * 2.3, 0.02, q * 2.2), V, [0.32, 0.06, 0.32], dunkel); }
      }
      klotz(a, P(3.3, 0.62, 0), V, [0.9, 0.09, 0.09], st); klotz(a, P(4.1, 0.38, 0), V, [0.07, 0.36, 0.07], st);   // Deichsel, Stuetzrad
      for (let k = 0; k < 3; k++) klotz(a, [x, y0 + (K.hoch - 3.4) * (k + 0.5) / 3, y], [R, AX[1], F], [0.34 - k * 0.07, (K.hoch - 3.4) / 6, 0.34 - k * 0.07], st);
      for (const q of [-1, 1]) { const g = Math.atan2(1.9, 3.4), c = Math.cos(g), n = Math.sin(g) * q; klotz(a, [x + rx * q * 0.95, H - 1.7, y + ry * q * 0.95], [[rx * c, -n, ry * c], [rx * n, c, ry * n], F], [0.13, 1.95, 0.13], st); }
      for (const h of [H, H - 1.9]) klotz(a, [x, h, y], [R, AX[1], F], [2.1, 0.12, 0.12], st);
      const nach = ziele.map((z) => ({ z, w: Math.atan2((z[0] - x) * rx + (z[1] - y) * ry, (z[0] - x) * fx + (z[1] - y) * fy) })).sort((p, q) => p.w - q.w);
      nach.forEach(({ z }, i) => {
        const q = (Math.floor(i / 2) - (Math.ceil(ziele.length / 2) - 1) / 2) * 2.4, h = H - (i % 2) * 1.9, d = Math.hypot(z[0] - x, z[1] - y) || 1, dx = (z[0] - x) / d, dy = (z[1] - y) / d;
        const w = Math.min(1.2, Math.atan2(h, d)), c = Math.cos(w), s = Math.sin(w), D = [dx * c, -s, dy * c], Q = [-dy, 0, dx], O = [dx * s, c, dy * s];
        const m = [x + rx * q + D[0] * 0.55, h + D[1] * 0.55, y + ry * q + D[2] * 0.55], v = (t) => [m[0] + D[0] * t, m[1] + D[1] * t, m[2] + D[2] * t];
        klotz(a, m, [Q, O, D], [0.85, 0.62, 0.26], [0.20, 0.21, 0.23]); klotz(glas, v(0.28), [Q, O, D], [0.74, 0.51, 0.04], [1.0, 0.97, 0.90]);
        punkte.push(v(0.4));
      });
    };
    for (const F of S.fluter || []) if (S.kranz) kranz(F.x, F.y, boden(F.x, F.y), F.ziele); else plump(F.x, F.y, boden(F.x, F.y), VF_STRLICHT.fluter.hoch, F.ziele);
    // Strahler der Fahrerbox: kleiner Kasten an der Hauswand (24.12.2026: am InDeQ-Ring wie am Gravel Park).
    const T = S.strahler, [wx, wy] = T.wand, [x, y] = T.fuss, dx = T.licht[0] - x, dy = T.licht[1] - y, d = Math.hypot(dx, dy) || 1, w = Math.atan2(T.h0, d), c = Math.cos(w), s = Math.sin(w);
    const D = [dx / d * c, -s, dy / d * c], Q = [-dy / d, 0, dx / d], O = [dx / d * s, c, dy / d * s], m = [x + wx * 0.42, T.h0, y + wy * 0.42], v = (t) => [m[0] + D[0] * t, m[1] + D[1] * t, m[2] + D[2] * t];
    klotz(a, [x + wx * 0.15, T.h0 + 0.03, y + wy * 0.15], [[-wy, 0, wx], [0, 1, 0], [wx, 0, wy]], [0.09, 0.09, 0.22], [0.3, 0.3, 0.32]);   // Wandhalter
    klotz(a, m, [Q, O, D], [0.38, 0.26, 0.15], [0.16, 0.16, 0.17]); klotz(glas, v(0.165), [Q, O, D], [0.32, 0.2, 0.025], glasF);
    punkte.push(v(0.22)); return { daten: a, glas, punkte };   // der letzte Punkt bekommt einen kleineren Lichthof
  }
  // Aus vfSzeneMalen (Farbprogramm aktiv). zeichne und blick wie dort.
  function vfStrLichtMalen(gl, L, zeichne, blick, pv, auge) {
    if (!vfStrLichtSichtbar()) { VF.strLicht = null; return; }
    const an = vfStrLichtDa();
    let Z = VF.strLicht;
    if (!Z || Z.gl !== gl || Z.id !== VF.freiId || Z.an !== an) {
      const D = vfStrLichtDaten(VF.freiId, vfStrLichtBoden), pf = (x) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(x), gl.STATIC_DRAW); return { b, n: x.length / 6 }; };
      if (!an) for (let i = 0; i < D.glas.length; i += 6) { D.glas[i + 3] = 0.46; D.glas[i + 4] = 0.49; D.glas[i + 5] = 0.50; }   // Glas ohne Licht
      Z = VF.strLicht = { gl, id: VF.freiId, an, mast: pf(D.daten), glas: pf(D.glas), punkte: D.punkte.slice(0, -1), klein: D.punkte.slice(-1), hell: VF_STRLICHT.strecken[VF.freiId].glasHell || 1, hof: { b: gl.createBuffer(), n: 0 } };
    }
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    if (!vfU3FarbeMalen(gl, pv, auge, Z.mast, 1)) zeichne(Z.mast, VF_EINS);
    if (!an) {
      if (!vfU3FarbeMalen(gl, pv, auge, Z.glas, 1)) zeichne(Z.glas, VF_EINS);
      if (cull) gl.enable(gl.CULL_FACE);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
      return;
    }
    // Leuchtflaeche in voller Helligkeit, darum ein kleiner weicher Lichthof (additiv, ohne Tiefe).
    gl.uniform3f(L.sonne, 1, 1, 1); zeichne(Z.glas, VF_EINS);
    const g = vfDekoPunkteDaten(Z.punkte, blick, 1.2, 0.75 * Z.hell).concat(vfDekoPunkteDaten(Z.klein, blick, 0.75, 0.7 * Z.hell));
    gl.bindBuffer(gl.ARRAY_BUFFER, Z.hof.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g), gl.DYNAMIC_DRAW); Z.hof.n = g.length / 6;
    gl.uniform3f(L.nebel, 0, 0, 0); if (L.dunst) gl.uniform3f(L.dunst, 0, 0, 0);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    zeichne(Z.hof, VF_EINS);
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    vfTzSetzen(gl, L);
  }
