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
    var grenze = Math.max(65, smax * 0.025), liste = [];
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
  // v1.7.115 BESTELLT (04.12.2026): "Improve the AR-gyro mode and call the other one "AR-printout". The track moves when I
  // move my phone (should be 6dof if possible)." Ursachen im Bestand: (1) die angezeigte Lage wurde zwischen den
  // Bodenmessungen nur mit dem Kreisel GEDREHT, eine Verschiebung des Handys kam erst ueber die Messungen an und wurde dort
  // nur zu 12 bis 40 % je Messung eingemischt (vfGyMischen) - die Strecke lief so mit dem Handy mit und kroch erst danach
  // zurueck; (2) nach einem Aussetzer wurden neue Bodenpunkte von der bis dahin abgedrifteten Lage aus gesetzt, die
  // Strecke blieb dann verschoben liegen. Jetzt: Lage = Drehung + Kameraort auf dem Boden (6 Freiheitsgrade); der Ort
  // kommt aus der Bodenmessung, zwischen den Messungen mit der gemessenen Geschwindigkeit fortgeschrieben, und wird stark
  // eingemischt (vfGyMischen); die Drehung traegt der Kreisel. Die Vorhersage im Worker rechnet die Verschiebung mit
  // (bessere Startwerte fuer den Fluss). Schluesselbilder (S.kf) merken sich Bodenpunkte mit ihren urspruenglichen
  // Bodenkoordinaten: nach einem Aussetzer findet der Worker die Strecke dort wieder (vfGyFlussReloc), und alle paar
  // Bilder gleicht er die laufende Verfolgung an ihnen ab, damit sich keine Drift aufsummiert. Der Beschleunigungssensor
  // taugt nicht fuer den Weg (doppelt integriertes Rauschen: nach 1 s schon Dezimeter daneben) und wird dafuer nicht benutzt.
  // Kameraort auf dem Boden (mm) aus der Lage M (Kamera <- Boden, spaltenweise): C = -R^T t.
  function vfGyZentrum(M) {
    var t0 = M[12], t1 = M[13], t2 = M[14];
    return [-(M[0] * t0 + M[1] * t1 + M[2] * t2), -(M[4] * t0 + M[5] * t1 + M[6] * t2), -(M[8] * t0 + M[9] * t1 + M[10] * t2)];
  }
  // Dieselbe Drehung, Kamera an den Bodenort C: t = -R C.
  function vfGyMitZentrum(M, C) {
    var o = M.slice();
    for (var i = 0; i < 3; i++) o[12 + i] = -(M[i] * C[0] + M[4 + i] * C[1] + M[8 + i] * C[2]);
    return o;
  }
  // Bodenpunkt (X, Y) mit der Lage M ins Bild (Pixel, K: f, cx, cy); null hinter der Kamera.
  function vfGyFlussProj(M, X, Y, K) {
    var x = M[0] * X + M[4] * Y + M[12], y = M[1] * X + M[5] * Y + M[13], z = -(M[2] * X + M[6] * Y + M[14]);
    if (!(z > 1)) return null;
    return [K.cx + K.f * x / z, K.cy - K.f * y / z];
  }
  // Blickrichtung der Kamera in Bodenkoordinaten (Kamera -z).
  function vfGyFlussBlick(M) { return [-M[2], -M[6], -M[10]]; }
  // Schluesselbild merken: Bildpyramide, Punkte (Pixel dieses Bildes + Bodenkoordinaten), Ort und Blick. Das erste bleibt
  // immer (es ist der Bezug der Strecke), sonst hoechstens 10, das aelteste danach faellt weg.
  function vfGyFlussKfNeu(S, P, M) {
    S.kf.push({ P: P, pts: S.punkte.map(function (q) { return { u: q.u, v: q.v, X: q.X, Y: q.Y }; }), C: vfGyZentrum(M), z: vfGyFlussBlick(M) });
    if (S.kf.length > 10) S.kf.splice(1, 1);
  }
  // Braucht es ein neues Schluesselbild? Ja, wenn alle gemerkten mehr als 25 cm entfernt sind oder anders blicken (17 Grad).
  function vfGyFlussKfNoetig(S, M) {
    var C = vfGyZentrum(M), z = vfGyFlussBlick(M);
    for (var i = 0; i < S.kf.length; i++) {
      var k = S.kf[i], d = Math.hypot(k.C[0] - C[0], k.C[1] - C[1], k.C[2] - C[2]), c = k.z[0] * z[0] + k.z[1] * z[1] + k.z[2] * z[2];
      if (d < 250 && c > 0.956) return false;
    }
    return true;
  }
  // Grobsuche fuer das Wiederfinden: wo liegt die Kamera auf dem Boden, wenn sie waehrend eines Aussetzers verschoben wurde
  // (die Drehung kennt der Kreisel)? Kameraort von V in 2-cm-Schritten bis 36 cm verschieben, die Punkte des
  // Schluesselbilds in der groebsten Stufe (1/4) vergleichen (5x5-Flecken, Helligkeit ausgeglichen). Rueckgabe die
  // verschobene Lage, wenn das beste Ergebnis deutlich besser ist als ein typisches, sonst null.
  function vfGyFlussGrob(kf, P, K, V) {
    var L = P.length - 1, sk = 1 / (1 << L), A = kf.P[L], B = P[L], pts = [], i, k;
    var schritt = Math.max(1, Math.floor(kf.pts.length / 60));
    for (i = 0; i < kf.pts.length; i += schritt) {
      var q = kf.pts[i], x = Math.round(q.u * sk), y = Math.round(q.v * sk);
      if (x < 3 || y < 3 || x > A.w - 4 || y > A.h - 4) continue;
      var f = new Float32Array(25), mw = 0, j = 0;
      for (var dy = -2; dy <= 2; dy++) for (var dx = -2; dx <= 2; dx++) { f[j] = A.g[(y + dy) * A.w + x + dx]; mw += f[j]; j++; }
      mw /= 25; for (j = 0; j < 25; j++) f[j] -= mw;
      pts.push({ X: q.X, Y: q.Y, f: f });
    }
    if (pts.length < 15) return null;
    var C = vfGyZentrum(V), best = null, bs = 1e9, alle = [];
    for (var oy = -360; oy <= 360; oy += 20) for (var ox = -360; ox <= 360; ox += 20) {
      var W = vfGyMitZentrum(V, [C[0] + ox, C[1] + oy, C[2]]), su = 0, n = 0;
      for (i = 0; i < pts.length; i++) {
        var pr = vfGyFlussProj(W, pts[i].X, pts[i].Y, K);
        if (!pr) continue;
        var u = Math.round(pr[0] * sk), v = Math.round(pr[1] * sk);
        if (u < 3 || v < 3 || u > B.w - 4 || v > B.h - 4) continue;
        var g = pts[i].f, mb = 0, s = 0;
        for (k = 0, j = 0; k < 5; k++) { var o = (v - 2 + k) * B.w + u - 2; mb += B.g[o] + B.g[o + 1] + B.g[o + 2] + B.g[o + 3] + B.g[o + 4]; }
        mb /= 25;
        for (var yy = -2; yy <= 2; yy++) for (var xx = -2; xx <= 2; xx++) { s += Math.abs(B.g[(v + yy) * B.w + u + xx] - mb - g[j]); j++; }
        su += s; n++;
      }
      if (n < Math.max(12, pts.length * 0.5)) continue;
      var sc = su / n; alle.push(sc);
      if (sc < bs) { bs = sc; best = W; }
    }
    if (!best || alle.length < 20) return null;
    alle.sort(function (a, b) { return a - b; });
    return bs < alle[Math.floor(alle.length / 2)] * 0.7 ? best : null;
  }
  // Wiederfinden: das Schluesselbild, das der Lage V am naechsten ist; seine Punkte mit V ins aktuelle Bild vorhersagen,
  // mit dem Fluss (hin und zurueck) suchen, Homographie (RANSAC) und von V aus verfeinern. Rueckgabe { M, punkte, inl }
  // (Punkte mit den Bodenkoordinaten des Schluesselbilds) oder null.
  function vfGyFlussReloc(S, P, K, V, grav, grob) {
    if (!S.kf || !S.kf.length || !V) return null;
    var C = vfGyZentrum(V), z = vfGyFlussBlick(V), best = null, bs = 1e9, i;
    for (i = 0; i < S.kf.length; i++) {
      var k = S.kf[i], d = Math.hypot(k.C[0] - C[0], k.C[1] - C[1], k.C[2] - C[2]), c = k.z[0] * z[0] + k.z[1] * z[1] + k.z[2] * z[2];
      var sc = d / 300 + Math.acos(Math.max(-1, Math.min(1, c))) / 0.35;
      if (sc < bs) { bs = sc; best = k; }
    }
    if (!best || bs > 2.5) return null;
    var W = vfGyFlussRelocKf(S, best, P, K, V, grav), V2;
    // Nicht gefunden: die Kamera wurde wohl waehrend des Aussetzers verschoben - grob suchen und von dort nochmal.
    if (!W && grob && (V2 = vfGyFlussGrob(best, P, K, V))) W = vfGyFlussRelocKf(S, best, P, K, V2, grav);
    if (W) W.kfi = S.kf.indexOf(best);
    return W;
  }
  function vfGyFlussRelocKf(S, best, P, K, V, grav) {
    var auswahl = [], p0 = [], gs = [], i;
    for (i = 0; i < best.pts.length; i++) {
      var q = best.pts[i], g = vfGyFlussProj(V, q.X, q.Y, K);
      if (!g || g[0] < 8 || g[1] < 8 || g[0] > P[0].w - 9 || g[1] > P[0].h - 9) continue;
      auswahl.push(q); p0.push(q.u, q.v); gs.push(g[0], g[1]);
    }
    if (auswahl.length < 15) return null;
    var a0 = new Float32Array(p0), A = vfGyFlussLK(best.P, P, a0, new Float32Array(gs), 6, 12), B = vfGyFlussLK(P, best.P, A.p, a0, 6, 12);
    var m = [];
    for (i = 0; i < auswahl.length; i++) {
      if (!A.ok[i] || !B.ok[i]) continue;
      if (Math.hypot(B.p[2 * i] - a0[2 * i], B.p[2 * i + 1] - a0[2 * i + 1]) > 1.5) continue;
      m.push({ u: A.p[2 * i], v: A.p[2 * i + 1], X: auswahl[i].X, Y: auswahl[i].Y });
    }
    if (m.length < 15) return null;
    var src = new Float64Array(2 * m.length), dst = new Float64Array(2 * m.length);
    for (i = 0; i < m.length; i++) { src[2 * i] = m[i].X; src[2 * i + 1] = m[i].Y; dst[2 * i] = (m[i].u - K.cx) / K.f; dst[2 * i + 1] = (K.cy - m[i].v) / K.f; }
    S.seed = ((S.seed || 1) * 69069 + 7) >>> 0;
    var E = vfGyFlussH(src, dst, m.length, 3.0 / K.f, 80, S.seed);
    if (!E || E.inl < 15) return null;
    var G = vfGyFlussVerfeinern(V, src, dst, E.liste, grav || null, 0.065 * Math.sqrt(E.liste.length), 10, 2.5 / K.f);
    if (!G || !(G.M[14] < -50) || G.rms > 3 / K.f) {
      var H0 = vfGyFlussPose(E.H);
      G = H0 ? vfGyFlussVerfeinern(H0, src, dst, E.liste, grav || null, 0.065 * Math.sqrt(E.liste.length), 10, 2.5 / K.f) : null;
      if (!G || !(G.M[14] < -50) || G.rms > 3 / K.f) return null;
    }
    return { M: G.M, punkte: E.liste.map(function (j) { return m[j]; }), inl: E.inl, n: m.length };
  }
  // Ein Schritt des Workers. d: { art: 'start' | 'bild', n, t, w, h, f, buf (RGBA), pose (bei start), behalten (bei
  // start: Schluesselbilder behalten, nach einem Aussetzer), dreh (3x3 Zeilen: Drehung der Kamera seit dem vorigen Bild,
  // Punkte p' = R^T p), grav }. S: Zustand zwischen den Bildern.
  function vfGyFlussSchritt(S, d) {
    var t0 = Date.now(), r = { n: d.n, t: d.t, ok: false };
    var g = d.grau || vfGyFlussGrau(new Uint8Array(d.buf), d.w, d.h), P = vfGyFlussPyr(g, d.w, d.h, 3);
    var K = { f: d.f, cx: d.w / 2, cy: d.h / 2 };
    if (d.art === 'start') {
      if (!d.behalten || !S.kf) S.kf = [];
      S.pose = d.pose; S.punkte = []; S.pyr = P; S.seed = S.seed || 1; S.vC = null; S.Cp = null; S.tp = d.t; S.zaehl = 0;
      // v1.7.115: nach einem Aussetzer zuerst an den Schluesselbildern wiederfinden (gleicher Bezug wie vorher).
      var W0 = S.kf.length ? vfGyFlussReloc(S, P, K, S.pose, d.grav, true) : null;
      if (W0) { S.pose = W0.M; S.punkte = W0.punkte; r.wieder = true; }
      vfGyFlussNachfuellen(S, P, K, 150);
      if (!S.kf.length && S.punkte.length >= 12) vfGyFlussKfNeu(S, P, S.pose);
      r.ok = S.punkte.length >= 12; r.pose = S.pose; r.anz = S.punkte.length; r.inl = S.punkte.length; r.ms = Date.now() - t0;
      return r;
    }
    if (!S.pyr || !S.pose || !S.punkte) { r.ms = Date.now() - t0; return r; }
    var R = d.dreh, i;
    // Vorhersage: vorige Lage mit dem Kreisel gedreht (Punkte p' = R^T p) und mit der gemessenen Geschwindigkeit
    // verschoben (hoechstens 6 cm je Bild).
    var V = S.pose.slice();
    if (R) {
      var RT = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]], sp = [[V[0], V[1], V[2]], [V[4], V[5], V[6]], [V[8], V[9], V[10]], [V[12], V[13], V[14]]];
      for (var s = 0; s < 4; s++) { var u = sp[s]; for (var z2 = 0; z2 < 3; z2++) V[s * 4 + z2] = RT[z2 * 3] * u[0] + RT[z2 * 3 + 1] * u[1] + RT[z2 * 3 + 2] * u[2]; }
    }
    if (S.vC && d.t > S.tp) {
      var dtv = d.t - S.tp, w0 = S.vC[0] * dtv, w1 = S.vC[1] * dtv, w2 = S.vC[2] * dtv, wl = Math.hypot(w0, w1, w2), wk = wl > 60 ? 60 / wl : 1, CV = vfGyZentrum(V);
      V = vfGyMitZentrum(V, [CV[0] + w0 * wk, CV[1] + w1 * wk, CV[2] + w2 * wk]);
    }
    var alt = S.punkte, n = alt.length, p0 = new Float32Array(2 * n), rat = new Float32Array(2 * n);
    for (i = 0; i < n; i++) {
      p0[2 * i] = alt[i].u; p0[2 * i + 1] = alt[i].v;
      // Startwert fuer den Fluss: Bewegung des Bodenpunkts von der vorigen Lage zur Vorhersage (6 Freiheitsgrade).
      var qa = vfGyFlussProj(S.pose, alt[i].X, alt[i].Y, K), qv = vfGyFlussProj(V, alt[i].X, alt[i].Y, K);
      if (qa && qv) { rat[2 * i] = alt[i].u + qv[0] - qa[0]; rat[2 * i + 1] = alt[i].v + qv[1] - qa[1]; } else { rat[2 * i] = alt[i].u; rat[2 * i + 1] = alt[i].v; }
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
    var G = (E && E.inl >= 12) ? vfGyFlussVerfeinern(V, src, dst, E.liste, d.grav || null, 0.065 * Math.sqrt(E.liste.length), 8, 2.5 / K.f) : null;
    if (!G || !(G.M[14] < -50) || G.rms > 3 / K.f) {
      // v1.7.115: verloren - an einem Schluesselbild wiederfinden; sonst die Vorhersage (nur gedreht) weiterfuehren.
      S.verlZ = (S.verlZ || 0) + 1;
      var W1 = vfGyFlussReloc(S, P, K, V, d.grav, S.verlZ % 2 === 0);
      if (W1) {
        S.pose = W1.M; S.punkte = W1.punkte; S.vC = null; S.Cp = vfGyZentrum(W1.M); S.tp = d.t;
        vfGyFlussNachfuellen(S, P, K, 150);
        r.ok = true; r.wieder = true; r.pose = W1.M; r.inl = W1.inl; r.anz = S.punkte.length; r.ms = Date.now() - t0;
        return r;
      }
      if (R) S.pose = vfGyMitZentrum(V, vfGyZentrum(S.pose));
      S.vC = null; S.Cp = null;
      S.punkte = bleib; r.anz = m; r.inl = E ? E.inl : 0; r.ms = Date.now() - t0;
      return r;
    }
    var M = G.M, Cn = vfGyZentrum(M);
    // v1.8.214: unphysikalische Einzelsprung-Ausreisser (Kamera springt in einem Bild > 18 cm in der Hoehe oder kippt > 22°
    // gegen das Lot des Lagesensors) abweisen, damit eine mehrdeutige Punktverteilung die Ebene nicht kurz schief kippt.
    var schiefAus = false;
    if (S.Cp && d.t > S.tp && d.t - S.tp < 250 && Math.abs(Cn[2] - S.Cp[2]) > 180) schiefAus = true;
    if (!schiefAus && d.grav) {
      var gl0 = Math.hypot(d.grav[0], d.grav[1], d.grav[2]);
      if (gl0 > 0.5) {
        var cLot = (M[8] * d.grav[0] + M[9] * d.grav[1] + M[10] * d.grav[2]) / gl0;
        if (cLot < 0.927) schiefAus = true;
      }
    }
    if (schiefAus) {
      if (R) S.pose = vfGyMitZentrum(V, vfGyZentrum(S.pose));
      S.vC = null; r.anz = m; r.inl = E ? E.inl : 0; r.ms = Date.now() - t0;
      return r;
    }
    // Geschwindigkeit (mm/ms) aus zwei Messungen, geglaettet; unter 0,03 mm/ms (Handzittern im Stillstand) abdaempfen.
    if (S.Cp && d.t > S.tp && d.t - S.tp < 400) {
      var dt = d.t - S.tp, vi = [(Cn[0] - S.Cp[0]) / dt, (Cn[1] - S.Cp[1]) / dt, (Cn[2] - S.Cp[2]) / dt];
      if (Math.hypot(vi[0], vi[1], vi[2]) < 0.03) vi = [0, 0, 0];
      S.vC = S.vC ? [S.vC[0] + (vi[0] - S.vC[0]) * 0.65, S.vC[1] + (vi[1] - S.vC[1]) * 0.65, S.vC[2] + (vi[2] - S.vC[2]) * 0.65] : vi;
    } else S.vC = null;
    S.Cp = Cn; S.tp = d.t;
    S.pose = M;
    S.punkte = E.liste.map(function (j) { return bleib[j]; });
    // v1.7.115: alle 6 Messungen am naechsten Schluesselbild abgleichen; passt es (20+ Punkte), gelten dessen
    // Bodenkoordinaten, und die verfolgten Punkte werden mit dieser Lage neu auf den Boden gerechnet (keine Drift).
    S.zaehl = (S.zaehl || 0) + 1;
    if (S.kf && S.kf.length && S.zaehl % 6 === 0) {
      var W2 = vfGyFlussReloc(S, P, K, M, d.grav);
      if (W2 && W2.inl >= 20) {
        var Ck = vfGyZentrum(W2.M), sprung = Math.hypot(Ck[0] - Cn[0], Ck[1] - Cn[1], Ck[2] - Cn[2]);
        // Wie weit springt der Boden im Bild (Pixel, Mittel ueber die verfolgten Punkte)? Der Kameraort allein taugt nicht
        // als Mass: entlang der Blickrichtung ist er unsicher, ohne dass sich das Bild aendert. Unter 1,5 Pixel ist es
        // Messrauschen; ueber 10 Pixel (waehrend die Verfolgung lief, ist das viel) erst uebernehmen, wenn der naechste
        // Abgleich denselben Versatz bestaetigt - eine einzelne Fehlzuordnung soll die Strecke nicht versetzen.
        var pxs = 0, pxn = 0, dk = [0, 0];
        for (i = 0; i < S.punkte.length && pxn < 60; i += 2) {
          var pa = vfGyFlussProj(M, S.punkte[i].X, S.punkte[i].Y, K), pb = vfGyFlussProj(W2.M, S.punkte[i].X, S.punkte[i].Y, K);
          if (pa && pb) { pxs += Math.hypot(pb[0] - pa[0], pb[1] - pa[1]); dk[0] += pb[0] - pa[0]; dk[1] += pb[1] - pa[1]; pxn++; }
        }
        var px = pxn ? pxs / pxn : 0;
        if (pxn) { dk[0] /= pxn; dk[1] /= pxn; }
        var bestaetigt = px <= 10 || (S.korrKand && Math.hypot(dk[0] - S.korrKand[0], dk[1] - S.korrKand[1]) < 3);
        S.korrKand = px > 10 && !bestaetigt ? dk : null;
        if (px > 1.5 && bestaetigt) {
          M = W2.M; S.pose = M;
          var neu = [];
          for (i = 0; i < S.punkte.length; i++) {
            var q2 = S.punkte[i], bb = vfGyFlussRueck(M, (q2.u - K.cx) / K.f, (K.cy - q2.v) / K.f);
            if (bb && bb[2] < 5000) neu.push({ u: q2.u, v: q2.v, X: bb[0], Y: bb[1] });
          }
          S.punkte = neu; S.Cp = Ck; r.korr = sprung; r.kfi = W2.kfi;
        }
      }
    }
    if (S.punkte.length < 100) vfGyFlussNachfuellen(S, P, K, 150);
    if (S.kf && E.inl >= 30 && vfGyFlussKfNoetig(S, M)) vfGyFlussKfNeu(S, P, M);
    r.ok = true; r.pose = M; r.inl = E.inl; r.anz = S.punkte.length; r.kf = S.kf ? S.kf.length : 0; r.ms = Date.now() - t0;
    return r;
  }
  // Der Worker: Quelltext der Funktionen oben, je Nachricht ein Schritt; das Bild (RGBA) geht zurueck an den Hauptthread.
  function vfGyFlussWorker(mk) {
    try {
      const fns = [vfGyFlussGrau, vfGyFlussPyr, vfGyFlussEcken, vfGyFlussLK, vfGyFlussLoesen8, vfGyFlussDLT, vfGyFlussAbb, vfGyFlussH,
        vfGyFlussPose, vfGyFlussRueck, vfGyFlussNachfuellen, vfGyFlussSchritt, vfGyFlussLoesenN, vfGyFlussVerfeinern, vfGyFlussGrob,
        vfGyZentrum, vfGyMitZentrum, vfGyFlussProj, vfGyFlussBlick, vfGyFlussKfNeu, vfGyFlussKfNoetig, vfGyFlussReloc, vfGyFlussRelocKf];
      const code = fns.map((f) => f.toString()).join('\n') + '\nvar S = {};\nonmessage = function (e) { var r;\n'
        + '  try { r = vfGyFlussSchritt(S, e.data); } catch (err) { r = { n: e.data.n, t: e.data.t, ok: false, fehler: String(err) }; }\n'
        + '  postMessage(r); };\n';
      const wUrl = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
      const w = new Worker(wUrl);
      URL.revokeObjectURL(wUrl); // v1.7.116: die Blob-Adresse wird nach dem Start nicht mehr gebraucht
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
    // v1.8.214: kein identisches Video-Standbild doppelt mit neuer Kreisel-Drehung auswerten (30-fps-Kamera bei 60/120-Hz-Anzeige).
    const vZeit = typeof v.currentTime === 'number' ? v.currentTime : -1;
    if (!mk.flussStart && vZeit >= 0 && mk.letzteVideoZeit === vZeit && jetzt - (mk.gesendetAt || 0) < 90) return;
    mk.letzteVideoZeit = vZeit;
    const w = VF_GY_FLUSS_BREITE, h = Math.round(w * v.videoHeight / v.videoWidth);
    const f = vfArBrennweite(mk, w, h);   // v1.9.13: Bildwinkel je Kamera (Abgleich), auf die lange Bildseite bezogen
    if (!mk.fcnv) { mk.fcnv = document.createElement('canvas'); mk.fctx = mk.fcnv.getContext('2d', { willReadFrequently: true }); }
    if (mk.fcnv.width !== w || mk.fcnv.height !== h) { mk.fcnv.width = w; mk.fcnv.height = h; }
    // v1.7.66: das Kamerabild wird nicht mehr bis zur Antwort festgehalten (Bildrate des Workers, und der Wechsel
    // zwischen festgehaltenem und neuestem Bild liess es zucken) - gezeigt wird immer das neueste, die Lage folgt dem Kreisel.
    mk.fctx.drawImage(v, 0, 0, w, h);
    const bild = mk.fctx.getImageData(0, 0, w, h);
    let art = 'bild', pose = null, behalten = false;
    if (mk.flussStart) { art = 'start'; pose = mk.flussStart; mk.flussStart = null; behalten = !!mk.flussBehalten; mk.flussBehalten = false; }
    const dreh = (art === 'bild' && mk.tGesendet && vfMkGyroLive(jetzt)) ? vfMkGyroDreh(mk.tGesendet, jetzt) : null;
    // Bodennormale im Kamerasystem aus dem Lagesensor, zum Zeitpunkt des Bildes (Anker gegen das Kippen).
    const o = vfGyProbe(mk.proben, jetzt - vfGyVerzug(mk));
    let grav = null;
    if (o) { const C = vfGyQMat(vfGyLageQ(o, vfMkBildWinkel())); grav = [C[6], C[7], C[8]]; }   // v1.9.13: Quaternion
    mk.tGesendet = jetzt; mk.gesendetAt = jetzt; mk.wartet = true;
    const S = mk.fstat || (mk.fstat = { bilder: 0, ok: 0, inl: 0, anz: 0, ms: 0 });
    S.bilder++;
    mk.worker.postMessage({ art, n: ++mk.n, t: jetzt, w, h, f, pose, behalten, dreh, grav, buf: bild.data.buffer }, [bild.data.buffer]);
  }
  function vfGyFlussAntwort(mk, r) {
    mk.wartet = false;
    if (mk.ignorBis && r.n <= mk.ignorBis) return;   // v1.9.13: Antwort von vor einer Bildschirmdrehung
    const S = mk.fstat || (mk.fstat = { bilder: 0, ok: 0, inl: 0, anz: 0, ms: 0 }), jetzt = performance.now();
    S.inl = r.inl || 0; S.anz = r.anz || 0; S.ms = r.ms || 0;
    if (r.fehler && !mk.fehler) { mk.fehler = r.fehler; log('Gyro-AR Boden: ' + r.fehler, 'warn'); }
    if (r.ok && r.pose) {
      S.ok++;
      if (r.wieder) S.wieder = (S.wieder || 0) + 1;
      if (r.korr) S.korr = (S.korr || 0) + 1;
      // Die Lage gehoert zum Bild von r.t; mit dem Kreisel bis jetzt weiterdrehen und in die angezeigte Lage mischen.
      const L = vfGyVerzug(mk), live = vfMkGyroLive(jetzt);
      let ziel = live ? vfMkGyroVor(r.pose, r.t - L, jetzt - L) : r.pose.slice();
      // v1.7.115: Geschwindigkeit des Kameraorts (mm/ms) aus aufeinanderfolgenden Messungen; damit den Ort vom Zeitpunkt
      // des Bildes bis jetzt fortschreiben (Rechenzeit des Workers), hoechstens 6 cm. Nach Spruengen (Wiederfinden,
      // Abgleich) neu anfangen.
      const Cm = vfGyZentrum(r.pose);
      if (r.wieder || r.korr) { /* Sprung: die Geschwindigkeit bleibt, sie wird diesmal nicht neu gemessen */ }
      else if (mk.vposeC && r.t > mk.vposeT && r.t - mk.vposeT < 400) {
        const dt = r.t - mk.vposeT;
        let vi = [0, 1, 2].map((i) => (Cm[i] - mk.vposeC[i]) / dt);
        if (Math.hypot(vi[0], vi[1], vi[2]) < 0.035) vi = [0, 0, 0];   // v1.8.214: Sub-Pixel-Rauschen im Stillstand nicht als Bewegung fortschreiben
        mk.vC = mk.vC ? mk.vC.map((x, i) => x + (vi[i] - x) * 0.65) : vi;
        if (Math.hypot(mk.vC[0], mk.vC[1], mk.vC[2]) < 0.01) mk.vC = null;
      } else mk.vC = null;
      if (mk.vC) ziel = vfGyMitZentrum(ziel, vfGyVorZentrum(Cm, mk.vC, jetzt - r.t));
      // v1.7.115: die angezeigte Lage stammt vom letzten Bild; erst bis jetzt fortschreiben, dann mischen. Vorher wurde
      // eine Lage von bis zu einem Bild frueher mit dem Ziel von jetzt gemischt: beim Drehen ging so je Messung ein Teil der
      // Drehung des letzten Bildes verloren, und die Strecke schwamm dem Bild hinterher.
      vfGyAnzeigeSchritt(mk, jetzt);
      // v1.9.13: Kameraverzug aus Bild- gegen Kreiseldrehung lernen (nur ruhige Folgemessungen, keine Spruenge).
      if (!(r.wieder || r.korr)) vfGyVerzugLernen(mk, mk.vpose, mk.vposeT, r.pose, r.t);
      // v1.9.13: komplementaer und zeitbasiert mischen (vfGyMischen mit dt). Ein Sprung (Wiederfinden, Abgleich am
      // Schluesselbild, ueber 8 Grad oder 6 cm) wird ganz uebernommen, aber per Sprungdaempfung ausgeglitten.
      const dtM = mk.vposeAt ? jetzt - mk.vposeAt : 33;
      const sprung = mk.anz && (r.wieder || r.korr || vfGyAbstand(mk.anz, ziel).grad > 8 || vfGyAbstand(mk.anz, ziel).mm > 60);
      if (sprung) { const gez = vfGyGezeigt(mk); mk.anz = ziel.slice(); vfGySprungMerken(mk, gez, mk.anz, jetzt); }
      else mk.anz = vfGyMischen(mk.anz, ziel, dtM, mk.vC ? Math.hypot(mk.vC[0], mk.vC[1], mk.vC[2]) * 1000 : 0);
      mk.anzT = jetzt; mk.vpose = r.pose; mk.vposeAt = jetzt; mk.vposeT = r.t; mk.vposeC = Cm; mk.verlorenSeit = 0;
      return;
    }
    // Verloren: die angezeigte Lage laeuft mit dem Kreisel weiter; nach 0,6 s mit ihr neu anfangen. v1.7.115: die
    // Schluesselbilder bleiben dabei (flussBehalten), der Worker sucht die Strecke dort zuerst wieder.
    mk.vC = null; mk.vposeC = null;
    if (!mk.verlorenSeit) mk.verlorenSeit = jetzt;
    if (mk.anz && jetzt - mk.verlorenSeit > 600 && !mk.flussStart) {
      mk.flussStart = mk.anz.slice(); mk.flussBehalten = true;
      mk.verlorenSeit = jetzt;
    }
  }
  // v1.7.115: Kameraort C mit der Geschwindigkeit v (mm/ms) um dt ms fortschreiben, hoechstens 6 cm.
  function vfGyVorZentrum(C, v, dt) {
    if (!v || !(dt > 0)) return C.slice();
    const w = [v[0] * dt, v[1] * dt, v[2] * dt], l = Math.hypot(w[0], w[1], w[2]), k = l > 60 ? 60 / l : 1;
    return [C[0] + w[0] * k, C[1] + w[1] * k, C[2] + w[2] * k];
  }
  // v1.7.115: ein Bild der angezeigten Lage (aus vfGyMalen): mit dem Kreisel drehen, den Kameraort mit der gemessenen
  // Geschwindigkeit verschieben (nur bis 0,3 s nach der letzten Bodenmessung), die Senkrechte zum Lagesensor ziehen.
  function vfGyAnzeigeSchritt(mk, jetzt) {
    if (mk.anz && mk.anzT !== undefined && jetzt > mk.anzT) {
      const L = vfGyVerzug(mk);   // v1.9.13: gemessener Verzug
      if (vfMkGyroLive(jetzt)) { mk.anz = vfMkGyroVor(mk.anz, mk.anzT - L, jetzt - L); vfMkOrtho(mk.anz); }
      if (mk.vC && jetzt - (mk.vposeAt || 0) < 300) mk.anz = vfGyMitZentrum(mk.anz, vfGyVorZentrum(vfGyZentrum(mk.anz), mk.vC, jetzt - mk.anzT));
    }
    mk.anzT = jetzt;
  }
  function vfGyAnzeigeLot(mk, grav, jetzt) {
    // v1.7.78: Senkrechte zum Lagesensor ziehen (8 % je Bild, etwa 0,2 s), gegen Kippen und Wackeln. Dreht um die
    // Kamera, der Kameraort auf dem Boden bleibt.
    // v1.9.13: zeitbasiert (Zeitkonstante 0,2 s): bei 30, 60 oder 120 Bildern/s gleich stark (vorher je Bild 8 %).
    const dt = jetzt !== undefined && mk.lotT !== undefined ? Math.max(0, Math.min(100, jetzt - mk.lotT)) : 16.7;
    if (jetzt !== undefined) mk.lotT = jetzt;
    if (mk.anz && grav && dt > 0) mk.anz = vfGyLot(mk.anz, grav, 1 - Math.exp(-dt / VF_GY_LOT_TAU));
  }
  const VF_GY_LOT_TAU = 200;   // ms
  // v1.9.13: Unterschied zweier Lagen (Drehwinkel in Grad, Abstand der Kameraorte in mm).
  function vfGyAbstand(A, B) {
    const tr = A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[4] * B[4] + A[5] * B[5] + A[6] * B[6] + A[8] * B[8] + A[9] * B[9] + A[10] * B[10];
    const Ca = vfGyZentrum(A), Cb = vfGyZentrum(B);
    return { grad: Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2))) * 180 / Math.PI, mm: Math.hypot(Cb[0] - Ca[0], Cb[1] - Ca[1], Cb[2] - Ca[2]) };
  }
  // Neue Bodenlage in die angezeigte mischen: kleine Unterschiede (Rauschen) zu 30 %, mittlere (Gehen, ~1 cm, ~1 Grad)
  // zu 70 %, grosse sofort - so zittert sie nicht und zieht beim Gehen nicht nach. (v1.7.78 BESTELLT: "gyro noch mehr
  // stabilisieren": der Kreisel traegt die kurzen Drehungen, die Bodenmessung korrigiert langsam. v1.7.115: Drehung und
  // KAMERAORT getrennt; der Ort kommt nur aus der Bodenmessung und muss beim Gehen schnell folgen.)
  // v1.9.13: statt fester Stufen (12/40/100 % Drehung, 18..100 % Ort je Messung) ein Komplementaerfilter mit stetiger,
  // geschwindigkeitsabhaengiger Grenzfrequenz wie beim One-Euro-Filter: fc = fmin + beta * Tempo, Anteil
  // 1 - exp(-2 pi fc dt), zeitbasiert. Tempo des Orts = gemessene Kamerageschwindigkeit (ortTempo, mm/s, aus mk.vC):
  // so ist die Zeitkonstante bei 15 oder 30 Bodenmessungen/s dieselbe. Die Drehung (Kreisel traegt die Bewegung, die
  // Bodenmessung nur die Drift) und Aufrufe ohne ortTempo nehmen die Abweichung je Zeit. Ohne dt wie vorher je Messung
  // (33 ms): Rauschen (1 mm, 0,5 Grad) bleibt weich, Gehen (2 cm je Messung) wird zu gut 90 % uebernommen.
  const VF_GY_MISCH = { drehMin: 0.6, drehBeta: 0.03, ortMin: 0.56, ortBeta: 0.02 };   // Hz, Hz je Grad/s bzw. mm/s
  function vfGyMischen(alt, neu, dtMs, ortTempo) {
    if (!alt) return neu.slice();
    const dt = (dtMs > 0 ? Math.min(dtMs, 200) : 33) / 1000, K = VF_GY_MISCH;
    // Beim Losgehen ist noch keine Geschwindigkeit gemessen: eine Abweichung deutlich ueber dem Rauschen (3 mm) zaehlt
    // dann halb als Tempo, damit die Strecke nicht nachschleppt.
    const ab = vfGyAbstand(alt, neu), tempo = ortTempo >= 0 ? Math.max(ortTempo, Math.max(0, ab.mm - 3) / dt * 0.5) : ab.mm / dt;
    const ar = 1 - Math.exp(-2 * Math.PI * (K.drehMin + K.drehBeta * ab.grad / dt) * dt);
    const ac = 1 - Math.exp(-2 * Math.PI * (K.ortMin + K.ortBeta * tempo) * dt);
    const Ca = vfGyZentrum(alt), Cn = vfGyZentrum(neu);
    const o = alt.map((x, i) => x + (neu[i] - x) * ar);
    vfMkOrtho(o);
    return vfGyMitZentrum(o, [Ca[0] + (Cn[0] - Ca[0]) * ac, Ca[1] + (Cn[1] - Ca[1]) * ac, Ca[2] + (Cn[2] - Ca[2]) * ac]);
  }
  // v1.7.78: Lot-Anker fuer die angezeigte Lage. Die Senkrechte der Strecke (z-Spalte) wird je Bild um einen Anteil a
  // zur Senkrechten des Lagesensors gedreht (Drehung um die Kamera, wie ein Fehler der Kamerahaltung). Der Lagesensor
  // kippt nicht wie ein Kippbild; so kann die Bodenverfolgung die Strecke nicht mehr schief stellen.
  function vfGyLot(pose, g, a) {
    if (!pose || !g) return pose;
    const n = [pose[8], pose[9], pose[10]], gl = Math.hypot(g[0], g[1], g[2]), nl = Math.hypot(n[0], n[1], n[2]);
    if (gl < 1e-6 || nl < 1e-6) return pose;
    const u = [n[0] / nl, n[1] / nl, n[2] / nl], v = [g[0] / gl, g[1] / gl, g[2] / gl];
    const ax = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const s = Math.hypot(ax[0], ax[1], ax[2]), c = u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    if (s < 1e-7) return pose;
    let w = Math.atan2(s, c);
    if (w > 0.35) return pose;   // ueber 20 Grad: eher falscher Sensorwert, nicht anfassen
    w *= a;
    const k = [ax[0] / s, ax[1] / s, ax[2] / s], cw = Math.cos(w), sw = Math.sin(w), t1 = 1 - cw;
    const R = [cw + k[0] * k[0] * t1, k[0] * k[1] * t1 - k[2] * sw, k[0] * k[2] * t1 + k[1] * sw,
      k[1] * k[0] * t1 + k[2] * sw, cw + k[1] * k[1] * t1, k[1] * k[2] * t1 - k[0] * sw,
      k[2] * k[0] * t1 - k[1] * sw, k[2] * k[1] * t1 + k[0] * sw, cw + k[2] * k[2] * t1];
    const o = pose.slice();
    const dreh = (i) => { const x = pose[i], y = pose[i + 1], z = pose[i + 2];
      o[i] = R[0] * x + R[1] * y + R[2] * z; o[i + 1] = R[3] * x + R[4] * y + R[5] * z; o[i + 2] = R[6] * x + R[7] * y + R[8] * z; };
    dreh(0); dreh(4); dreh(8); dreh(12);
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
