  // ==================================================================================================
  // BODENVERFOLGUNG fuer die Gyro-AR (v1.7.62, WIP)
  // ==================================================================================================
  // GEMELDET (02.12.2026): "die Strecke im ar gyro modus wackelt die ganze zeit. Bitte stabilisieren, aktuell funktioniert
  // es nicht gut. evtl hilft es auch, hier 2 handykameras zu benutzen aber das weisst du besser".
  // Ursache: die Lage kam nur vom Lagesensor, das Kamerabild dahinter ist aber 80-150 ms aelter, der Bildwinkel (63 Grad)
  // ist geschaetzt und Bewegungen der Hand misst der Sensor nicht. Jede kleine Handbewegung verschob so die Strecke gegen
  // den Boden. Zwei Kameras helfen nicht: Browser und WebView oeffnen auf fast keinem Handy zwei Rueckkameras zugleich,
  // und deren Abstand (1-2 cm, verschiedene Brennweiten, nicht kalibriert) reicht nicht fuer Tiefe.
  //
  // Jetzt haftet die Strecke am Boden im Bild: beim Platzieren werden markante Punkte des Bodens gesucht (Shi-Tomasi) und
  // aus der Lage beim Platzieren auf den Boden zurueckgerechnet (Bodenkoordinaten in mm). Je Bild folgt ein Web Worker den
  // Punkten (pyramidaler Lucas-Kanade-Fluss, mit Vorhersage aus dem Kreisel, Hin-und-zurueck-Pruefung), rechnet aus
  // Boden -> Bild eine Homographie (RANSAC) und daraus die Lage der Kamera (wie beim Marker, nur mit vielen natuerlichen
  // Punkten). Verlassen Punkte das Bild, kommen neue dazu - so geht auch Umhergehen, solange der Boden Muster hat.
  // Gezeigt wird genau das Bild, das ausgewertet wurde (zwei Texturen wie bei der Marker-AR), deshalb passt die Strecke
  // zum Bild auch bei falschem Bildwinkel und Verzoegerung. Ohne Muster (glatter einfarbiger Boden) haelt der Kreisel
  // die letzte Lage, danach der Lagesensor wie bisher.
  //
  // Alle Funktionen hier sind in sich geschlossen (nur Math): der Worker bekommt ihren Quelltext (vfGyFlussWorker).
  const VF_GY_FLUSS_BREITE = 320;   // Breite des ausgewerteten Bildes in Pixeln
  function vfGyFlussGrau(rgba, w, h) {
    var g = new Uint8Array(w * h);
    for (var i = 0, j = 0; i < g.length; i++, j += 4) g[i] = (rgba[j] * 77 + rgba[j + 1] * 150 + rgba[j + 2] * 29) >> 8;
    return g;
  }
  function vfGyFlussPyr(g, w, h, n) {
    var L = [{ g: g, w: w, h: h }];
    for (var k = 1; k < n; k++) {
      var a = L[k - 1], w2 = a.w >> 1, h2 = a.h >> 1, b = new Uint8Array(w2 * h2);
      for (var y = 0; y < h2; y++) for (var x = 0; x < w2; x++) {
        var i = 2 * y * a.w + 2 * x;
        b[y * w2 + x] = (a.g[i] + a.g[i + 1] + a.g[i + a.w] + a.g[i + a.w + 1] + 2) >> 2;
      }
      L.push({ g: b, w: w2, h: h2 });
    }
    return L;
  }
  // Markante Punkte (Shi-Tomasi: kleinster Eigenwert des Strukturtensors, 5x5), je Rasterzelle der beste.
  function vfGyFlussEcken(g, w, h, zelle, maxN) {
    var n = w * h, xx = new Float32Array(n), xy = new Float32Array(n), yy = new Float32Array(n), x, y, i;
    for (y = 1; y < h - 1; y++) for (x = 1; x < w - 1; x++) {
      i = y * w + x;
      var gx = (g[i + 1] - g[i - 1]) * 0.5, gy = (g[i + w] - g[i - w]) * 0.5;
      xx[i] = gx * gx; xy[i] = gx * gy; yy[i] = gy * gy;
    }
    var box = function (a) {   // 5er-Summen waagerecht, dann senkrecht
      var t = new Float32Array(n), o = new Float32Array(n), k;
      for (y = 0; y < h; y++) for (x = 2; x < w - 2; x++) { i = y * w + x; t[i] = a[i - 2] + a[i - 1] + a[i] + a[i + 1] + a[i + 2]; }
      for (y = 2; y < h - 2; y++) for (x = 0; x < w; x++) { i = y * w + x; k = w; o[i] = t[i - 2 * k] + t[i - k] + t[i] + t[i + k] + t[i + 2 * k]; }
      return o;
    };
    var A = box(xx), B = box(xy), C = box(yy);
    var nx = Math.floor(w / zelle), ny = Math.floor(h / zelle), bs = new Float32Array(nx * ny), bi = new Int32Array(nx * ny).fill(-1), smax = 0;
    for (y = 8; y < h - 8; y++) for (x = 8; x < w - 8; x++) {
      i = y * w + x;
      var a = A[i], b = B[i], c = C[i], s = (a + c) / 2 - Math.sqrt((a - c) * (a - c) / 4 + b * b);
      var cx = Math.floor(x / zelle), cy = Math.floor(y / zelle);
      if (cx >= nx || cy >= ny) continue;
      var z = cy * nx + cx;
      if (s > bs[z]) { bs[z] = s; bi[z] = i; }
      if (s > smax) smax = s;
    }
    var grenze = Math.max(150, smax * 0.03), liste = [];
    for (var k = 0; k < bs.length; k++) if (bi[k] >= 0 && bs[k] > grenze) liste.push({ u: bi[k] % w, v: Math.floor(bi[k] / w), s: bs[k] });
    liste.sort(function (p, q) { return q.s - p.s; });
    return liste.slice(0, maxN);
  }
  // Pyramidaler Lucas-Kanade (Bouguet): Punkte p (Pixel in A) nach B; g0 = Vorhersage (Pixel in B) oder null.
  function vfGyFlussLK(A, B, p, g0, r, iter) {
    var L = A.length, n = p.length >> 1, q = new Float32Array(n * 2), ok = new Uint8Array(n), N = (2 * r + 1) * (2 * r + 1);
    var ix = new Float32Array(N), iy = new Float32Array(N), i0 = new Float32Array(N);
    var samp = function (im, x, y) {
      var x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * im.w + x0, G = im.g;
      return (G[i] * (1 - fx) + G[i + 1] * fx) * (1 - fy) + (G[i + im.w] * (1 - fx) + G[i + im.w + 1] * fx) * fy;
    };
    for (var k = 0; k < n; k++) {
      var gx = 0, gy = 0, fehl = false, sc = 1 << (L - 1);
      if (g0) { gx = (g0[2 * k] - p[2 * k]) / sc; gy = (g0[2 * k + 1] - p[2 * k + 1]) / sc; }
      for (var lev = L - 1; lev >= 0 && !fehl; lev--) {
        var s = 1 / (1 << lev), px = p[2 * k] * s, py = p[2 * k + 1] * s, I = A[lev], J = B[lev];
        if (px - r - 2 < 0 || py - r - 2 < 0 || px + r + 2 >= I.w || py + r + 2 >= I.h) { fehl = true; break; }
        var a = 0, b = 0, c = 0, m = 0, dx, dy;
        for (dy = -r; dy <= r; dy++) for (dx = -r; dx <= r; dx++) {
          var X = px + dx, Y = py + dy;
          var vx = (samp(I, X + 1, Y) - samp(I, X - 1, Y)) * 0.5, vy = (samp(I, X, Y + 1) - samp(I, X, Y - 1)) * 0.5;
          ix[m] = vx; iy[m] = vy; i0[m] = samp(I, X, Y); a += vx * vx; b += vx * vy; c += vy * vy; m++;
        }
        var det = a * c - b * b;
        if (!(det > N * N * 0.01)) { fehl = true; break; }
        var vxs = 0, vys = 0;
        for (var it = 0; it < iter; it++) {
          var qx = px + gx + vxs, qy = py + gy + vys;
          if (qx - r - 2 < 0 || qy - r - 2 < 0 || qx + r + 2 >= J.w || qy + r + 2 >= J.h) { fehl = true; break; }
          var bx = 0, by = 0; m = 0;
          for (dy = -r; dy <= r; dy++) for (dx = -r; dx <= r; dx++) { var e = i0[m] - samp(J, qx + dx, qy + dy); bx += e * ix[m]; by += e * iy[m]; m++; }
          var ex = (c * bx - b * by) / det, ey = (a * by - b * bx) / det;
          vxs += ex; vys += ey;
          if (ex * ex + ey * ey < 0.0009) break;
        }
        if (fehl) break;
        if (lev > 0) { gx = 2 * (gx + vxs); gy = 2 * (gy + vys); } else { gx += vxs; gy += vys; }
      }
      if (!fehl) { q[2 * k] = p[2 * k] + gx; q[2 * k + 1] = p[2 * k + 1] + gy; ok[k] = 1; }
    }
    return { p: q, ok: ok };
  }
  // 8x8-Gleichungssystem (Gauss mit Spaltenpivot), A zeilenweise (64), b (8). null bei singulaer.
  function vfGyFlussLoesen8(A, b) {
    var M = new Float64Array(72), i, j, k;
    for (i = 0; i < 8; i++) { for (j = 0; j < 8; j++) M[i * 9 + j] = A[i * 8 + j]; M[i * 9 + 8] = b[i]; }
    for (k = 0; k < 8; k++) {
      var p = k, mx = Math.abs(M[k * 9 + k]);
      for (i = k + 1; i < 8; i++) if (Math.abs(M[i * 9 + k]) > mx) { mx = Math.abs(M[i * 9 + k]); p = i; }
      if (mx < 1e-12) return null;
      if (p !== k) for (j = 0; j < 9; j++) { var tt = M[k * 9 + j]; M[k * 9 + j] = M[p * 9 + j]; M[p * 9 + j] = tt; }
      for (i = k + 1; i < 8; i++) { var f = M[i * 9 + k] / M[k * 9 + k]; for (j = k; j < 9; j++) M[i * 9 + j] -= f * M[k * 9 + j]; }
    }
    var x = new Float64Array(8);
    for (i = 7; i >= 0; i--) { var s = M[i * 9 + 8]; for (j = i + 1; j < 8; j++) s -= M[i * 9 + j] * x[j]; x[i] = s / M[i * 9 + i]; }
    return x;
  }
  // Homographie (zeilenweise 9) aus Paaren src (Boden X, Y) -> dst (Bild x, y normiert), Indizes idx; Hartley-normiert.
  function vfGyFlussDLT(src, dst, idx) {
    var n = idx.length, m1x = 0, m1y = 0, m2x = 0, m2y = 0, s1 = 0, s2 = 0, i, k;
    for (k = 0; k < n; k++) { i = idx[k]; m1x += src[2 * i]; m1y += src[2 * i + 1]; m2x += dst[2 * i]; m2y += dst[2 * i + 1]; }
    m1x /= n; m1y /= n; m2x /= n; m2y /= n;
    for (k = 0; k < n; k++) { i = idx[k]; s1 += Math.hypot(src[2 * i] - m1x, src[2 * i + 1] - m1y); s2 += Math.hypot(dst[2 * i] - m2x, dst[2 * i + 1] - m2y); }
    s1 = s1 > 0 ? Math.SQRT2 * n / s1 : 1; s2 = s2 > 0 ? Math.SQRT2 * n / s2 : 1;
    var A = new Float64Array(64), b = new Float64Array(8);
    var add = function (r, v) { for (var a = 0; a < 8; a++) { b[a] += r[a] * v; for (var c = 0; c < 8; c++) A[a * 8 + c] += r[a] * r[c]; } };
    for (k = 0; k < n; k++) {
      i = idx[k];
      var X = (src[2 * i] - m1x) * s1, Y = (src[2 * i + 1] - m1y) * s1, x = (dst[2 * i] - m2x) * s2, y = (dst[2 * i + 1] - m2y) * s2;
      add([X, Y, 1, 0, 0, 0, -X * x, -Y * x], x);
      add([0, 0, 0, X, Y, 1, -X * y, -Y * y], y);
    }
    var h = vfGyFlussLoesen8(A, b);
    if (!h) return null;
    var Hn = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
    var T1 = [s1, 0, -s1 * m1x, 0, s1, -s1 * m1y, 0, 0, 1], T2i = [1 / s2, 0, m2x, 0, 1 / s2, m2y, 0, 0, 1];
    var mul = function (P, Q) { var o = new Array(9); for (var r = 0; r < 3; r++) for (var c = 0; c < 3; c++) o[r * 3 + c] = P[r * 3] * Q[c] + P[r * 3 + 1] * Q[3 + c] + P[r * 3 + 2] * Q[6 + c]; return o; };
    var H = mul(mul(T2i, Hn), T1);
    if (Math.abs(H[8]) > 1e-12) for (k = 0; k < 9; k++) H[k] /= H[8];
    return H;
  }
  function vfGyFlussAbb(H, X, Y) {
    var w = H[6] * X + H[7] * Y + H[8];
    return [(H[0] * X + H[1] * Y + H[2]) / w, (H[3] * X + H[4] * Y + H[5]) / w];
  }
  // RANSAC: thr = erlaubte Abweichung (normierte Bildkoordinaten), Zufall deterministisch (seed).
  function vfGyFlussH(src, dst, n, thr, iter, seed) {
    if (n < 8) return null;
    var z = (seed >>> 0) || 1, zuf = function () { z = (z * 1664525 + 1013904223) >>> 0; return z / 4294967296; };
    var t2 = thr * thr, best = null, bestN = 0, i, k;
    var zaehlen = function (H) {
      var liste = [];
      for (var j = 0; j < n; j++) { var q = vfGyFlussAbb(H, src[2 * j], src[2 * j + 1]), ex = q[0] - dst[2 * j], ey = q[1] - dst[2 * j + 1]; if (ex * ex + ey * ey < t2) liste.push(j); }
      return liste;
    };
    for (var it = 0; it < iter; it++) {
      var s = [];
      while (s.length < 4) { k = Math.floor(zuf() * n); if (s.indexOf(k) < 0) s.push(k); }
      // nicht (fast) auf einer Linie
      var flach = false;
      for (i = 0; i < 4 && !flach; i++) {
        var a = s[i], b = s[(i + 1) % 4], c = s[(i + 2) % 4];
        var fl = (src[2 * b] - src[2 * a]) * (src[2 * c + 1] - src[2 * a + 1]) - (src[2 * b + 1] - src[2 * a + 1]) * (src[2 * c] - src[2 * a]);
        if (Math.abs(fl) < 100) flach = true;   // mm^2
      }
      if (flach) continue;
      var H = vfGyFlussDLT(src, dst, s);
      if (!H) continue;
      var li = zaehlen(H);
      if (li.length > bestN) { bestN = li.length; best = li; }
    }
    if (bestN < 8) return null;
    var Hb = vfGyFlussDLT(src, dst, best);
    if (!Hb) return null;
    var li2 = zaehlen(Hb);
    if (li2.length >= 8) { var H2 = vfGyFlussDLT(src, dst, li2); if (H2) { Hb = H2; li2 = zaehlen(Hb); } }
    return { H: Hb, inl: li2.length, liste: li2 };
  }
  // Lage Kamera <- Boden (GL, spaltenweise, mm) aus H (Boden X, Y -> Bild x rechts, y oben, Blick -z).
  // H ~ diag(1, 1, -1) [r1 r2 t]; der Massstab aus |r1| = |r2| = 1, das Vorzeichen so, dass der Boden vor der Kamera liegt.
  function vfGyFlussPose(H) {
    var h1 = [H[0], H[3], H[6]], h2 = [H[1], H[4], H[7]], h3 = [H[2], H[5], H[8]];
    var nn = Math.hypot(h1[0], h1[1], h1[2]) + Math.hypot(h2[0], h2[1], h2[2]);
    if (!(nn > 1e-12)) return null;
    var l = 2 / nn;
    if (l * h3[2] < 0) l = -l;
    var r1 = [l * h1[0], l * h1[1], -l * h1[2]], r2 = [l * h2[0], l * h2[1], -l * h2[2]], t = [l * h3[0], l * h3[1], -l * h3[2]];
    var n1 = Math.hypot(r1[0], r1[1], r1[2]); r1 = [r1[0] / n1, r1[1] / n1, r1[2] / n1];
    var d = r1[0] * r2[0] + r1[1] * r2[1] + r1[2] * r2[2]; r2 = [r2[0] - d * r1[0], r2[1] - d * r1[1], r2[2] - d * r1[2]];
    var n2 = Math.hypot(r2[0], r2[1], r2[2]); r2 = [r2[0] / n2, r2[1] / n2, r2[2] / n2];
    var r3 = [r1[1] * r2[2] - r1[2] * r2[1], r1[2] * r2[0] - r1[0] * r2[2], r1[0] * r2[1] - r1[1] * r2[0]];
    return [r1[0], r1[1], r1[2], 0, r2[0], r2[1], r2[2], 0, r3[0], r3[1], r3[2], 0, t[0], t[1], t[2], 1];
  }
  // v1.7.66 GEMELDET: "AR Gyro Modus: Zuckt, wackelt, kippt (wie im Kippbild) noch stark." Die Lage kam aus der Zerlegung
  // der Homographie: bei ungünstig verteilten Bodenpunkten gibt es zwei fast gleich gute Neigungen (wie beim Marker), und
  // die Schaetzung sprang zwischen ihnen. Jetzt wird die Lage von der VORHERSAGE aus (vorige Lage plus Kreisel) per
  // Gauss-Newton verfeinert (Huber-Gewichte gegen Ausreisser), und die Bodennormale aus dem Lagesensor zieht die Neigung
  // schwach zu sich - die gespiegelte Loesung ist so nicht mehr erreichbar.
  function vfGyFlussLoesenN(A, b, n) {
    var M = new Float64Array(n * (n + 1)), i, j, k, w = n + 1;
    for (i = 0; i < n; i++) { for (j = 0; j < n; j++) M[i * w + j] = A[i * n + j]; M[i * w + n] = b[i]; }
    for (k = 0; k < n; k++) {
      var p = k, mx = Math.abs(M[k * w + k]);
      for (i = k + 1; i < n; i++) if (Math.abs(M[i * w + k]) > mx) { mx = Math.abs(M[i * w + k]); p = i; }
      if (mx < 1e-18) return null;
      if (p !== k) for (j = 0; j <= n; j++) { var tt = M[k * w + j]; M[k * w + j] = M[p * w + j]; M[p * w + j] = tt; }
      for (i = k + 1; i < n; i++) { var f = M[i * w + k] / M[k * w + k]; for (j = k; j <= n; j++) M[i * w + j] -= f * M[k * w + j]; }
    }
    var x = new Float64Array(n);
    for (i = n - 1; i >= 0; i--) { var s = M[i * w + n]; for (j = i + 1; j < n; j++) s -= M[i * w + j] * x[j]; x[i] = s / M[i * w + i]; }
    return x;
  }
  // M: Startlage (Kamera <- Boden, spaltenweise); src/dst wie bei vfGyFlussH, liste = Indizes; g = Bodennormale im
  // Kamerasystem (Lagesensor) oder null; wg = Gewicht des Ankers; huber in normierten Bildeinheiten.
  // Rueckgabe { M, rms } (rms: mittlere Abweichung der Punkte, normiert) oder null.
  function vfGyFlussVerfeinern(M, src, dst, liste, g, wg, iter, huber) {
    var R = [M[0], M[4], M[8], M[1], M[5], M[9], M[2], M[6], M[10]], t = [M[12], M[13], M[14]], rms = 0;
    for (var it = 0; it < iter; it++) {
      var H = new Float64Array(36), b = new Float64Array(6), q = 0, nq = 0, J0 = new Float64Array(6), J1 = new Float64Array(6), a, k, m;
      for (var li = 0; li < liste.length; li++) {
        var j = liste[li], X = src[2 * j], Y = src[2 * j + 1];
        a = [R[0] * X + R[1] * Y, R[3] * X + R[4] * Y, R[6] * X + R[7] * Y];
        var P = [a[0] + t[0], a[1] + t[1], a[2] + t[2]], z = -P[2];
        if (!(z > 1e-3)) continue;
        var rx = dst[2 * j] - P[0] / z, ry = dst[2 * j + 1] - P[1] / z, e = Math.hypot(rx, ry), w = e <= huber ? 1 : huber / e;
        q += rx * rx + ry * ry; nq++;
        var d0 = [1 / z, 0, P[0] / (z * z)], d1 = [0, 1 / z, P[1] / (z * z)];
        // dP/domega = -[a]x = [[0, a2, -a1], [-a2, 0, a0], [a1, -a0, 0]] (Spalten omega0..2), dP/ddelta = I
        J0[0] = d0[1] * -a[2] + d0[2] * a[1]; J0[1] = d0[0] * a[2] + d0[2] * -a[0]; J0[2] = d0[0] * -a[1] + d0[1] * a[0];
        J1[0] = d1[1] * -a[2] + d1[2] * a[1]; J1[1] = d1[0] * a[2] + d1[2] * -a[0]; J1[2] = d1[0] * -a[1] + d1[1] * a[0];
        J0[3] = d0[0]; J0[4] = d0[1]; J0[5] = d0[2]; J1[3] = d1[0]; J1[4] = d1[1]; J1[5] = d1[2];
        for (k = 0; k < 6; k++) { b[k] += w * (J0[k] * rx + J1[k] * ry); for (m = 0; m < 6; m++) H[k * 6 + m] += w * (J0[k] * J0[m] + J1[k] * J1[m]); }
      }
      if (nq < 6) return null;
      rms = Math.sqrt(q / nq);
      if (g) {
        var n = [R[2], R[5], R[8]], rg = [wg * (g[0] - n[0]), wg * (g[1] - n[1]), wg * (g[2] - n[2])];
        // dn/domega = -[n]x
        var Jg = [[0, wg * n[2], -wg * n[1]], [-wg * n[2], 0, wg * n[0]], [wg * n[1], -wg * n[0], 0]];
        for (var c = 0; c < 3; c++) for (k = 0; k < 3; k++) { b[k] += Jg[c][k] * rg[c]; for (m = 0; m < 3; m++) H[k * 6 + m] += Jg[c][k] * Jg[c][m]; }
      }
      for (k = 0; k < 6; k++) H[k * 7] += H[k * 7] * 1e-6 + 1e-12;
      var D = vfGyFlussLoesenN(H, b, 6);
      if (!D) return null;
      var wx = D[0], wy = D[1], wz = D[2], th = Math.hypot(wx, wy, wz);
      if (th > 1e-12) {
        var ux = wx / th, uy = wy / th, uz = wz / th, cs = Math.cos(th), sn = Math.sin(th), C1 = 1 - cs;
        var Q = [cs + ux * ux * C1, ux * uy * C1 - uz * sn, ux * uz * C1 + uy * sn, uy * ux * C1 + uz * sn, cs + uy * uy * C1, uy * uz * C1 - ux * sn, uz * ux * C1 - uy * sn, uz * uy * C1 + ux * sn, cs + uz * uz * C1];
        var N2 = new Array(9);
        for (var r = 0; r < 3; r++) for (c = 0; c < 3; c++) N2[r * 3 + c] = Q[r * 3] * R[c] + Q[r * 3 + 1] * R[3 + c] + Q[r * 3 + 2] * R[6 + c];
        R = N2;
      }
      t = [t[0] + D[3], t[1] + D[4], t[2] + D[5]];
      // Spalten orthonormal halten
      var c0 = [R[0], R[3], R[6]], c1 = [R[1], R[4], R[7]], l0 = Math.hypot(c0[0], c0[1], c0[2]);
      c0 = [c0[0] / l0, c0[1] / l0, c0[2] / l0];
      var dd = c0[0] * c1[0] + c0[1] * c1[1] + c0[2] * c1[2]; c1 = [c1[0] - dd * c0[0], c1[1] - dd * c0[1], c1[2] - dd * c0[2]];
      var l1 = Math.hypot(c1[0], c1[1], c1[2]); c1 = [c1[0] / l1, c1[1] / l1, c1[2] / l1];
      var c2 = [c0[1] * c1[2] - c0[2] * c1[1], c0[2] * c1[0] - c0[0] * c1[2], c0[0] * c1[1] - c0[1] * c1[0]];
      R = [c0[0], c1[0], c2[0], c0[1], c1[1], c2[1], c0[2], c1[2], c2[2]];
      if (th < 1e-7 && Math.hypot(D[3], D[4], D[5]) < 0.01) break;
    }
    return { M: [R[0], R[3], R[6], 0, R[1], R[4], R[7], 0, R[2], R[5], R[8], 0, t[0], t[1], t[2], 1], rms: rms };
  }
  // Bildpunkt (normiert) -> Bodenpunkt [X, Y, Abstand] mit der Lage M (Kamera <- Boden); null, wenn nicht auf dem Boden.
  function vfGyFlussRueck(M, x, y) {
    var r1 = [M[0], M[1], M[2]], r2 = [M[4], M[5], M[6]], r3 = [M[8], M[9], M[10]], t = [M[12], M[13], M[14]];
    var dot = function (a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; };
    var C = [-dot(r1, t), -dot(r2, t), -dot(r3, t)], v = [x, y, -1], d = [dot(r1, v), dot(r2, v), dot(r3, v)];
    if (!(d[2] < -1e-6) || !(C[2] > 0)) return null;
    var s = -C[2] / d[2];
    return [C[0] + s * d[0], C[1] + s * d[1], s * Math.hypot(x, y, 1)];
  }
  // Neue Punkte suchen, wo noch keine sind, und auf den Boden zurueckrechnen (hoechstens 5 m weit).
  function vfGyFlussNachfuellen(S, P, K, ziel) {
    var L0 = P[0], neu = vfGyFlussEcken(L0.g, L0.w, L0.h, 14, ziel * 2);
    for (var k = 0; k < neu.length && S.punkte.length < ziel; k++) {
      var c = neu[k], frei = true;
      for (var j = 0; j < S.punkte.length; j++) { var q = S.punkte[j]; if (Math.abs(q.u - c.u) < 9 && Math.abs(q.v - c.v) < 9) { frei = false; break; } }
      if (!frei) continue;
      var b = vfGyFlussRueck(S.pose, (c.u - K.cx) / K.f, (K.cy - c.v) / K.f);
      if (!b || b[2] > 5000) continue;
      S.punkte.push({ u: c.u, v: c.v, X: b[0], Y: b[1] });
    }
  }
  // Ein Schritt des Workers. d: { art: 'start' | 'bild', n, t, w, h, f, buf (RGBA), pose (bei start), dreh (3x3 Zeilen:
  // Drehung der Kamera seit dem vorigen Bild, Punkte p' = R^T p) }. S: Zustand zwischen den Bildern.
  function vfGyFlussSchritt(S, d) {
    var t0 = Date.now(), r = { n: d.n, t: d.t, ok: false };
    var g = d.grau || vfGyFlussGrau(new Uint8Array(d.buf), d.w, d.h), P = vfGyFlussPyr(g, d.w, d.h, 3);
    var K = { f: d.f, cx: d.w / 2, cy: d.h / 2 };
    if (d.art === 'start') {
      S.pose = d.pose; S.punkte = []; S.pyr = P; S.seed = 1;
      vfGyFlussNachfuellen(S, P, K, 150);
      r.ok = S.punkte.length >= 12; r.pose = S.pose; r.anz = S.punkte.length; r.inl = S.punkte.length; r.ms = Date.now() - t0;
      return r;
    }
    if (!S.pyr || !S.pose || !S.punkte) { r.ms = Date.now() - t0; return r; }
    var alt = S.punkte, n = alt.length, p0 = new Float32Array(2 * n), rat = d.dreh ? new Float32Array(2 * n) : null, R = d.dreh, i;
    for (i = 0; i < n; i++) {
      p0[2 * i] = alt[i].u; p0[2 * i + 1] = alt[i].v;
      if (rat) {
        var x = (alt[i].u - K.cx) / K.f, y = (K.cy - alt[i].v) / K.f;
        var v0 = R[0] * x + R[3] * y - R[6], v1 = R[1] * x + R[4] * y - R[7], v2 = R[2] * x + R[5] * y - R[8];
        if (v2 < -1e-6) { rat[2 * i] = K.cx + K.f * v0 / -v2; rat[2 * i + 1] = K.cy - K.f * v1 / -v2; } else { rat[2 * i] = alt[i].u; rat[2 * i + 1] = alt[i].v; }
      }
    }
    var A = vfGyFlussLK(S.pyr, P, p0, rat, 6, 10), B = vfGyFlussLK(P, S.pyr, A.p, p0, 6, 10);
    var bleib = [];
    for (i = 0; i < n; i++) {
      if (!A.ok[i] || !B.ok[i]) continue;
      if (Math.hypot(B.p[2 * i] - p0[2 * i], B.p[2 * i + 1] - p0[2 * i + 1]) > 1.0) continue;
      bleib.push({ u: A.p[2 * i], v: A.p[2 * i + 1], X: alt[i].X, Y: alt[i].Y });
    }
    S.pyr = P;
    var m = bleib.length, src = new Float64Array(2 * m), dst = new Float64Array(2 * m);
    for (i = 0; i < m; i++) { src[2 * i] = bleib[i].X; src[2 * i + 1] = bleib[i].Y; dst[2 * i] = (bleib[i].u - K.cx) / K.f; dst[2 * i + 1] = (K.cy - bleib[i].v) / K.f; }
    S.seed = (S.seed * 69069 + 1) >>> 0;
    var E = vfGyFlussH(src, dst, m, 2.0 / K.f, 70, S.seed);
    r.verfolgt = m; r.ms = Date.now() - t0;
    if (!E || E.inl < 12) { S.punkte = bleib; r.anz = m; r.inl = E ? E.inl : 0; return r; }
    // v1.7.66: Vorhersage (vorige Lage, mit dem Kreisel gedreht: Punkte p' = R^T p) und von dort verfeinern.
    var V = S.pose.slice();
    if (R) {
      var RT = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]], sp = [[V[0], V[1], V[2]], [V[4], V[5], V[6]], [V[8], V[9], V[10]], [V[12], V[13], V[14]]];
      for (var s = 0; s < 4; s++) { var u = sp[s]; for (var z2 = 0; z2 < 3; z2++) V[s * 4 + z2] = RT[z2 * 3] * u[0] + RT[z2 * 3 + 1] * u[1] + RT[z2 * 3 + 2] * u[2]; }
    }
    var G = vfGyFlussVerfeinern(V, src, dst, E.liste, d.grav || null, 0.065 * Math.sqrt(E.liste.length), 8, 2.5 / K.f);
    r.ms = Date.now() - t0;
    if (!G || !(G.M[14] < -50) || G.rms > 3 / K.f) { S.punkte = bleib; r.anz = m; r.inl = E.inl; return r; }
    var M = G.M;
    S.pose = M;
    S.punkte = E.liste.map(function (j) { return bleib[j]; });
    if (S.punkte.length < 100) vfGyFlussNachfuellen(S, P, K, 150);
    r.ok = true; r.pose = M; r.inl = E.inl; r.anz = S.punkte.length; r.ms = Date.now() - t0;
    return r;
  }
  // Der Worker: Quelltext der Funktionen oben, je Nachricht ein Schritt; das Bild (RGBA) geht zurueck an den Hauptthread.
  function vfGyFlussWorker(mk) {
    try {
      const fns = [vfGyFlussGrau, vfGyFlussPyr, vfGyFlussEcken, vfGyFlussLK, vfGyFlussLoesen8, vfGyFlussDLT, vfGyFlussAbb, vfGyFlussH,
        vfGyFlussPose, vfGyFlussRueck, vfGyFlussNachfuellen, vfGyFlussSchritt, vfGyFlussLoesenN, vfGyFlussVerfeinern];
      const code = fns.map((f) => f.toString()).join('\n') + '\nvar S = {};\nonmessage = function (e) { var r;\n'
        + '  try { r = vfGyFlussSchritt(S, e.data); } catch (err) { r = { n: e.data.n, t: e.data.t, ok: false, fehler: String(err) }; }\n'
        + '  postMessage(r); };\n';
      const w = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      w.onmessage = (e) => vfGyFlussAntwort(mk, e.data);
      w.onerror = (e) => { log('Gyro-AR: Bodenverfolgung aus (' + (e.message || 'Fehler') + ')', 'warn'); try { w.terminate(); } catch (err) { /* egal */ } mk.worker = null; mk.wartet = false; };
      mk.worker = w;
    } catch (e) { mk.worker = null; }
  }
  // Je Bild (nach dem Platzieren): das aktuelle Kamerabild verkleinert an den Worker, dasselbe Bild in die wartende Textur.
  function vfGyFlussTakt(mk, jetzt) {
    const v = mk.video;
    if (!mk.worker || !(v.readyState >= 2 && v.videoWidth)) return;
    if (mk.wartet && jetzt - (mk.gesendetAt || 0) < 1000) return;
    const w = VF_GY_FLUSS_BREITE, h = Math.round(w * v.videoHeight / v.videoWidth);
    const f = (w / 2) / Math.tan(VF_MK.bildwinkel * Math.PI / 360);
    if (!mk.fcnv) { mk.fcnv = document.createElement('canvas'); mk.fctx = mk.fcnv.getContext('2d', { willReadFrequently: true }); }
    if (mk.fcnv.width !== w || mk.fcnv.height !== h) { mk.fcnv.width = w; mk.fcnv.height = h; }
    // v1.7.66: das Kamerabild wird nicht mehr bis zur Antwort festgehalten (Bildrate des Workers, und der Wechsel
    // zwischen festgehaltenem und neuestem Bild liess es zucken) - gezeigt wird immer das neueste, die Lage folgt dem Kreisel.
    mk.fctx.drawImage(v, 0, 0, w, h);
    const bild = mk.fctx.getImageData(0, 0, w, h);
    let art = 'bild', pose = null;
    if (mk.flussStart) { art = 'start'; pose = mk.flussStart; mk.flussStart = null; }
    const dreh = (art === 'bild' && mk.tGesendet && vfMkGyroLive(jetzt)) ? vfMkGyroDreh(mk.tGesendet, jetzt) : null;
    // Bodennormale im Kamerasystem aus dem Lagesensor, zum Zeitpunkt des Bildes (Anker gegen das Kippen).
    const o = vfGyProbe(mk.proben, jetzt - VF_GY_VERZUG_MS);
    let grav = null;
    if (o) { const C = vfGyDreh(o.a, o.b, o.g, vfMkBildWinkel()); grav = [C[6], C[7], C[8]]; }
    mk.tGesendet = jetzt; mk.gesendetAt = jetzt; mk.wartet = true;
    const S = mk.fstat || (mk.fstat = { bilder: 0, ok: 0, inl: 0, anz: 0, ms: 0 });
    S.bilder++;
    mk.worker.postMessage({ art, n: ++mk.n, t: jetzt, w, h, f, pose, dreh, grav, buf: bild.data.buffer }, [bild.data.buffer]);
  }
  function vfGyFlussAntwort(mk, r) {
    mk.wartet = false;
    const S = mk.fstat || (mk.fstat = { bilder: 0, ok: 0, inl: 0, anz: 0, ms: 0 }), jetzt = performance.now();
    S.inl = r.inl || 0; S.anz = r.anz || 0; S.ms = r.ms || 0;
    if (r.fehler && !mk.fehler) { mk.fehler = r.fehler; log('Gyro-AR Boden: ' + r.fehler, 'warn'); }
    if (r.ok && r.pose) {
      S.ok++;
      // Die Lage gehoert zum Bild von r.t; mit dem Kreisel bis jetzt weiterdrehen und in die angezeigte Lage mischen.
      const L = VF_GY_VERZUG_MS, live = vfMkGyroLive(jetzt);
      const ziel = live ? vfMkGyroVor(r.pose, r.t - L, jetzt - L) : r.pose.slice();
      mk.anz = vfGyMischen(mk.anz, ziel);
      mk.anzT = jetzt; mk.vpose = r.pose; mk.vposeAt = jetzt; mk.vposeT = r.t; mk.verlorenSeit = 0;
      return;
    }
    // Verloren: die angezeigte Lage laeuft mit dem Kreisel weiter; nach 0,6 s mit ihr neu anfangen.
    if (!mk.verlorenSeit) mk.verlorenSeit = jetzt;
    if (mk.anz && jetzt - mk.verlorenSeit > 600 && !mk.flussStart) {
      mk.flussStart = mk.anz.slice();
      mk.verlorenSeit = jetzt;
    }
  }
  // Neue Bodenlage in die angezeigte mischen: kleine Unterschiede (Rauschen) zu 30 %, mittlere (Gehen, ~1 cm, ~1 Grad)
  // zu 70 %, grosse sofort - so zittert sie nicht und zieht beim Gehen nicht nach.
  function vfGyMischen(alt, neu) {
    if (!alt) return neu.slice();
    const dt = Math.hypot(neu[12] - alt[12], neu[13] - alt[13], neu[14] - alt[14]);
    const tr = neu[0] * alt[0] + neu[1] * alt[1] + neu[2] * alt[2] + neu[4] * alt[4] + neu[5] * alt[5] + neu[6] * alt[6] + neu[8] * alt[8] + neu[9] * alt[9] + neu[10] * alt[10];
    const grad = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180 / Math.PI;
    const a = (dt > 120 || grad > 8) ? 1 : (dt > 8 || grad > 0.8) ? 0.7 : 0.3;
    const o = alt.map((x, i) => x + (neu[i] - x) * a);
    vfMkOrtho(o);
    return o;
  }
  // Leichte Glaettung: in Ruhe (unter ~1,5 mm und 0,15 Grad) ein Drittel je Bild gegen das Rauschen, bei Bewegung sofort.
  function vfGyGlaetten(alt, neu) {
    if (!alt) return neu.slice();
    const dt = Math.hypot(neu[12] - alt[12], neu[13] - alt[13], neu[14] - alt[14]);
    const dr = 1 - Math.min(1, (neu[0] * alt[0] + neu[1] * alt[1] + neu[2] * alt[2] + neu[4] * alt[4] + neu[5] * alt[5] + neu[6] * alt[6] + neu[8] * alt[8] + neu[9] * alt[9] + neu[10] * alt[10] - 1) / 2);
    const bew = Math.min(1, dt / 1.5 + Math.sqrt(Math.max(0, dr * 2)) / 0.0026);
    const a = Math.max(0.35, bew);
    const o = alt.map((x, i) => x + (neu[i] - x) * a);
    vfMkOrtho(o);
    return o;
  }
