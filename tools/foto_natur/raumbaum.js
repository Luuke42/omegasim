// Raeumliche Baeume fuer Blicke von oben (TV-Kamera, Nebensteher, von oben): dieselben gerechneten Baeume wie in baeume.js, aber
// nicht als Ansicht, sondern als feste Karten im Raum. Das Laub wird zu Bueschel zusammengefasst; je Bueschel entsteht eine Karte
// schraeg nach oben und aussen (wie eine Schindel auf der Krone) und eine senkrechte quer dazu, der Stamm bekommt vier Karten rundum.
// Jede Karte hat ihr eigenes Bild mit dem Licht der einzelnen Blaetter an ihrem wirklichen Ort. Wird nach baeume.js geladen (raumbaum.py).
'use strict';
const VS_BLATT_K = VS_BLATT.replace('uniform mat4 m;', 'uniform mat4 m; uniform vec3 vorn;').replace('wn = normalize(cross(v, u));', 'wn = normalize(cross(v, u)); if (dot(wn, vorn) < 0.0) wn = -wn;');
const P_GBK = prog(VS_BLATT_K, FORM + 'in vec3 wp; in vec3 wn; in vec2 q; flat in vec2 f; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; void main(){ if (!form(q, f.y)) discard; o0 = vec4(wp, 1.0); o1 = vec4(normalize(wn), f.y > 0.5 ? 1.0 + f.x * 0.9 : f.x * 0.9 + 0.05); }');
// Wie P_LI, nur zeigen die Blaetter schon alle zur Vorderseite ihrer Karte (die Blickrichtung ist je Karte eine andere).
const P_LIK = prog(VS_VOLL, 'in vec2 uv; uniform sampler2D gp; uniform sampler2D gn; uniform highp sampler2DShadow tk; uniform mat4 lm; uniform vec3 l; uniform float w; uniform int art; uniform float vor; uniform float texel; out vec4 o;'
  + 'void main(){ vec4 p = texture(gp, uv); if (p.a < 0.5) discard; vec4 n = texture(gn, uv); vec3 N = normalize(n.xyz); float s = 0.0; vec3 q = p.xyz + l * vor; vec3 h = (lm * vec4(q, 1.0)).xyz * 0.5 + 0.5;'
  + ' if (art == 1) { for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 12.0) * texel * 2.2; s += texture(tk, vec3(h.xy + vec2(cos(a), sin(a)) * r, h.z)); } s /= 12.0; } else s = texture(tk, h);'
  + ' float nl = dot(N, l); bool blatt = n.a > -0.5; float c = blatt ? abs(nl) : max(nl, 0.0); bool durch = blatt && nl < 0.0;'
  + ' if (art == 1) o = durch ? vec4(0.0, 0.0, c * s * w, 0.0) : vec4(0.0, c * s * w, 0.0, 0.0); else o = vec4(c * s * w * (durch ? 0.85 : 1.0), 0.0, 0.0, 0.0); }');

// Blaetter zu K Bueschel (k-Mittel, Start gleichmaessig verteilt). Zurueck: Nummer je Blatt.
function bueschel(P, n, K, R) {
  const M = [], nah = new Float32Array(n).fill(1e9), wer = new Int32Array(n);
  let q = Math.floor(R() * n);
  for (let k = 0; k < K; k++) {   // je neuer Mittelpunkt der entfernteste aus einer Stichprobe
    M.push([P[q * 3], P[q * 3 + 1], P[q * 3 + 2]]); const m = M[k]; let best = -1, bd = -1;
    for (let i = 0; i < n; i++) { const d = (P[i * 3] - m[0]) ** 2 + (P[i * 3 + 1] - m[1]) ** 2 + (P[i * 3 + 2] - m[2]) ** 2; if (d < nah[i]) nah[i] = d; }
    for (let v = 0; v < 400; v++) { const i = Math.floor(R() * n); if (nah[i] > bd) { bd = nah[i]; best = i; } }
    q = best;
  }
  for (let it = 0; it < 24; it++) {
    const S = M.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2]; let b = 0, bd = 1e9;
      for (let k = 0; k < K; k++) { const m = M[k], d = (x - m[0]) ** 2 + (y - m[1]) ** 2 + (z - m[2]) ** 2; if (d < bd) { bd = d; b = k; } }
      wer[i] = b; const s = S[b]; s[0] += x; s[1] += y; s[2] += z; s[3]++;
    }
    S.forEach((s, k) => { if (s[3]) M[k] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]; });
  }
  return { M, wer };
}
// Kleinste Hauptachse einer Punktwolke (Jacobi) und wie flach sie ist (0 rund, 1 ganz flach).
function flachachse(P, liste, m) {
  const A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (const i of liste) { const d = [P[i * 3] - m[0], P[i * 3 + 1] - m[1], P[i * 3 + 2] - m[2]]; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) A[a][b] += d[a] * d[b]; }
  for (let s = 0; s < 24; s++) for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
    if (Math.abs(A[p][q]) < 1e-14) continue;
    const t = 0.5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = Math.cos(t), si = Math.sin(t);
    for (let k = 0; k < 3; k++) { const x = A[k][p], y = A[k][q]; A[k][p] = c * x - si * y; A[k][q] = si * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = A[p][k], y = A[q][k]; A[p][k] = c * x - si * y; A[q][k] = si * x + c * y; }
    for (let k = 0; k < 3; k++) { const x = V[k][p], y = V[k][q]; V[k][p] = c * x - si * y; V[k][q] = si * x + c * y; }
  }
  const o = [0, 1, 2].sort((a, b) => A[a][a] - A[b][b]), e = o.map((i) => Math.max(0, A[i][i]));
  return { n: [V[0][o[0]], V[1][o[0]], V[2][o[0]]], flach: 1 - Math.sqrt(e[0] / Math.max(1e-12, e[1])) };
}
// Kasten der Punkte in der Ebene quer zu n: die Drehung mit der kleinsten Flaeche, Ausreisser (1 %) abgeschnitten.
function kasten(P, liste, n, rand, hoch) {
  const h = Math.abs(n[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], a = norm(kreuz(h, n)), b = kreuz(n, a); let best = null;
  const X = new Float32Array(liste.length), Y = new Float32Array(liste.length), sch = liste.length > 60 ? 0.008 : 0;
  for (let w = 0; w < (hoch ? 1 : 18); w++) {
    const c = Math.cos(w * Math.PI / 36), s = Math.sin(w * Math.PI / 36), u = add(mul(a, c), mul(b, s)), v = add(mul(a, -s), mul(b, c));
    liste.forEach((i, k) => { X[k] = P[i * 3] * u[0] + P[i * 3 + 1] * u[1] + P[i * 3 + 2] * u[2]; Y[k] = P[i * 3] * v[0] + P[i * 3 + 1] * v[1] + P[i * 3 + 2] * v[2]; });
    X.sort(); Y.sort(); const L = X.length - 1, i0 = Math.floor(L * sch), i1 = Math.ceil(L * (1 - sch)), x0 = X[i0] - rand, x1 = X[i1] + rand, y0 = Y[i0] - rand, y1 = Y[i1] + rand, f = (x1 - x0) * (y1 - y0);
    if (!best || f < best.f) best = { f, u, v, x0, x1, y0, y1 };
  }
  let t0 = 1e9, t1 = -1e9; for (const i of liste) { const t = P[i * 3] * n[0] + P[i * 3 + 1] * n[1] + P[i * 3 + 2] * n[2]; t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
  const K = best, tm = (t0 + t1) / 2, xm = (K.x0 + K.x1) / 2, ym = (K.y0 + K.y1) / 2;
  return { u: K.u, v: K.v, n, hx: (K.x1 - K.x0) / 2, hy: (K.y1 - K.y0) / 2, hz: (t1 - t0) / 2 + 0.05, m: add(add(mul(K.u, xm), mul(K.v, ym)), mul(n, tm)) };
}
// Roehren mit Halbmesser je Viereck (fuer die Aufteilung dick/duenn): die Reihenfolge des Zufalls bleibt unberuehrt.
function halbmesser(B) {
  const n = B.s.length / 36, r = new Float32Array(n);   // je Viereck zwei Dreiecke, Ecken 0..3 (Reihenfolge 0 1 2 0 2 3)
  for (let i = 0; i < n; i++) { const o = i * 36, e = (k) => [B.s[o + k * 6], B.s[o + k * 6 + 1], B.s[o + k * 6 + 2]], N0 = [B.s[o + 3], B.s[o + 4], B.s[o + 5]], N1 = [B.s[o + 9], B.s[o + 10], B.s[o + 11]], a = sub(e(1), e(0)), b = sub(N1, N0), l = Math.hypot(...b); r[i] = l > 1e-6 ? Math.hypot(...a) / l : 0; }
  return r;
}
// o.K Bueschel, o.ppu Bildpunkte je Baumhoehe, o.dick Grenze Stamm/Zweig, o.W Seitenbreite
function raumbaum(B, o) {
  const R = zufall(o.seed * 7 + 1), n = B.b.length / 11, P = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { P[i * 3] = B.b[i * 11]; P[i * 3 + 1] = B.b[i * 11 + 1]; P[i * 3 + 2] = B.b[i * 11 + 2]; }
  const { M, wer } = bueschel(P, n, o.K, R), K = M.length, L = M.map(() => []); for (let i = 0; i < n; i++) L[wer[i]].push(i);
  let rMax = 0, blattR = 0; for (let i = 0; i < n; i++) rMax = Math.max(rMax, Math.hypot(P[i * 3], P[i * 3 + 2])); for (let i = 0; i < n; i += 97) blattR = Math.max(blattR, Math.hypot(B.b[i * 11 + 3], B.b[i * 11 + 4], B.b[i * 11 + 5]));
  // Aeste: dicke zum Stamm, duenne zum naechsten Bueschel
  const r = halbmesser(B), nq = r.length, AL = M.map(() => []), stamm = [];
  for (let i = 0; i < nq; i++) {
    let x = 0, y = 0, z = 0; for (let k = 0; k < 6; k++) { x += B.s[i * 36 + k * 6] / 6; y += B.s[i * 36 + k * 6 + 1] / 6; z += B.s[i * 36 + k * 6 + 2] / 6; }
    let b = 0, bd = 1e9; for (let k = 0; k < K; k++) { const m = M[k], d = (x - m[0]) ** 2 + (y - m[1]) ** 2 + (z - m[2]) ** 2; if (d < bd) { bd = d; b = k; } }
    if (r[i] >= o.dick || bd > 0.02) stamm.push(i); else AL[b].push(i);
  }
  // Puffer nach Bueschel geordnet
  const nb = new Float32Array(B.b.length), ns = new Float32Array(B.s.length), teil = []; let pb = 0, ps = 0;
  const legen = (blaetter, aeste) => { const t = { b0: pb, bn: blaetter.length, s0: ps, sn: aeste.length }; for (const i of blaetter) { for (let k = 0; k < 11; k++) nb[pb * 11 + k] = B.b[i * 11 + k]; pb++; } for (const i of aeste) { for (let k = 0; k < 36; k++) ns[ps * 36 + k] = B.s[i * 36 + k]; ps++; } return t; };
  L.forEach((l, k) => teil.push(legen(l, AL[k]))); const stammTeil = legen([], stamm);
  // Karten
  const karten = [], w = () => (R() - 0.5) * (o.wirr || 0.36);
  L.forEach((l, k) => {
    if (l.length < 8) return;
    const m = M[k], rho = Math.min(1, Math.hypot(m[0], m[2]) / rMax), aus = norm([m[0] + 1e-4, 0, m[2]]), F = flachachse(P, l, m); let e = F.n; if (e[1] < 0) e = mul(e, -1);
    const nA = norm([aus[0] * o.aussen * rho + e[0] * F.flach * o.eigen + w(), 1 + e[1] * F.flach * o.eigen, aus[2] * o.aussen * rho + e[2] * F.flach * o.eigen + w()]);
    // senkrecht dazu: Nadelbaeume quer zur Richtung nach aussen (Aeste stehen strahlenfoermig), Laubbaeume in beliebiger Richtung (sonst Schindeln)
    const quer = rho > 0.15 && o.strahl ? [-aus[2], 0, aus[0]] : (() => { const g = R() * 6.28318; return [Math.cos(g), 0, Math.sin(g)]; })(), g0 = add(quer, [w(), w() * 0.6, w()]), nB = norm(sub(g0, mul(nA, dot(g0, nA)))), sg = R() < 0.5 ? -1 : 1;
    karten.push(Object.assign(kasten(P, l, nA, blattR * 0.7), { t: teil[k], ein: 0 }), Object.assign(kasten(P, l, mul(nB, sg), blattR * 0.7), { t: teil[k], ein: 0 }));
    if (o.drei) karten.push(Object.assign(kasten(P, l, mul(norm(kreuz(nA, nB)), R() < 0.5 ? -1 : 1), blattR * 0.7), { t: teil[k], ein: 0, dritte: 1 }));   // so steht von jeder Seite eine Karte gut im Blick
  });
  if (stamm.length) {
    const E = new Float32Array(stamm.length * 18), li = []; stamm.forEach((i, j) => { for (let k = 0; k < 6; k++) { for (let c = 0; c < 3; c++) E[(j * 6 + k) * 3 + c] = B.s[i * 36 + k * 6 + c]; li.push(j * 6 + k); } });
    for (let k = 0; k < 4; k++) { const g = Math.PI / 4 + k * Math.PI / 2, q = kasten(E, li, [Math.sin(g), 0, Math.cos(g)], 0.004, true); q.hz += 0.2; karten.push(Object.assign(q, { t: stammTeil, ein: 1 })); }
  }
  // Reihenfolge beim Zeichnen: aussen zuerst (verdeckt das Innere, die Grafikkarte spart sich dessen Pixel), der Stamm danach, ganz hinten die
  // dritten Karten: die leichten Grafikstufen lassen sie weg.
  let ym = 0; for (let i = 0; i < n; i++) ym += P[i * 3 + 1] / n;
  for (const q of karten) q.rang = q.dritte ? 20 - Math.hypot(q.m[0], (q.m[1] - ym) * 1.2, q.m[2]) : q.ein ? 10 : -Math.hypot(q.m[0], (q.m[1] - ym) * 1.2, q.m[2]);
  karten.sort((a, b) => a.rang - b.rang);
  // Packen: hohe zuerst, liegende Karten werden gestellt, vier Bildpunkte Abstand.
  const Z = 4, W = o.W; for (const q of karten) { if (q.hx > q.hy && !q.ein) { const u = q.u, hx = q.hx; q.u = q.v; q.v = mul(u, -1); q.hx = q.hy; q.hy = hx; } q.w = Math.max(6, Math.ceil(q.hx * 2 * o.ppu)); q.h = Math.max(6, Math.ceil(q.hy * 2 * o.ppu)); }
  const reihe = karten.map((_, i) => i).sort((a, b) => karten[b].h - karten[a].h || karten[b].w - karten[a].w), S = new Int32Array(W / 2); let unten = 0;
  for (const i of reihe) {   // jede Karte an die tiefste freie Stelle (Umriss in Spalten zu zwei Bildpunkten)
    const q = karten[i], b = Math.ceil((q.w + Z) / 2); let bx = 0, by = 1e9;
    for (let x = 0; x + b <= S.length; x++) { let y = 0; for (let k = x; k < x + b && y < by; k++) if (S[k] > y) y = S[k]; if (y < by) { by = y; bx = x; } }
    q.x = bx * 2 + Z / 2; q.y = by + Z / 2; for (let k = bx; k < bx + b; k++) S[k] = by + q.h + Z; unten = Math.max(unten, by + q.h + Z);
  }
  const H = Math.ceil(unten / 4) * 4, F = o.F || 4, WF = W * F, HF = H * F;
  const G = laden({ b: nb, s: ns });
  const gp = tex(WF, HF, gl.RGBA32F, gl.RGBA, gl.FLOAT), gn = tex(WF, HF, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), li = tex(WF, HF, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, WF, HF);
  const fg = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fg);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gp, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, gn, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  const fl = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fl); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, li, 0);
  const at = tex(W, H, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), fa = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fa); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, at, 0);
  // 1. Alle Karten auf eine Seite
  gl.bindFramebuffer(gl.FRAMEBUFFER, fg); gl.viewport(0, 0, WF, HF); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.depthMask(true);
  gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.bindVertexArray(G.vb); const inst = gl.getVertexAttrib(1, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING);
  for (const q of karten) {
    const m = ortho(q.u, q.v, mul(q.n, -1), q.m, q.hx, q.hy, q.hz); gl.viewport(q.x * F, q.y * F, q.w * F, q.h * F);
    if (q.t.bn) {
      gl.useProgram(P_GBK); gl.uniformMatrix4fv(U(P_GBK, 'm'), false, m); gl.uniform3fv(U(P_GBK, 'vorn'), q.n); gl.bindVertexArray(G.vb); gl.bindBuffer(gl.ARRAY_BUFFER, inst);
      [[1, 3, 0], [2, 3, 12], [3, 3, 24], [4, 2, 36]].forEach(([l, z, of]) => gl.vertexAttribPointer(l, z, gl.FLOAT, false, 44, q.t.b0 * 44 + of)); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, q.t.bn);
    }
    if (q.t.sn) { gl.useProgram(P_GA); gl.uniformMatrix4fv(U(P_GA, 'm'), false, m); gl.bindVertexArray(G.va); gl.drawArrays(gl.TRIANGLES, q.t.s0 * 6, q.t.sn * 6); }
  }
  gl.bindVertexArray(G.vb); gl.bindBuffer(gl.ARRAY_BUFFER, inst); [[1, 3, 0], [2, 3, 12], [3, 3, 24], [4, 2, 36]].forEach(([l, z, of]) => gl.vertexAttribPointer(l, z, gl.FLOAT, false, 44, of));
  // 2. Licht: Sonne, Himmel, Bodenlicht (Schatten vom ganzen Baum)
  const TS = tiefenkarte(4096), TH = tiefenkarte(1024), leer = gl.createVertexArray(), nh = o.nh || 96;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fl); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
  for (const [d, art, g, T] of [[SONNE, 1, 1, TS]].concat(himmel(nh).map((q) => [q, 0, 2 / nh, TH])).concat(himmel(20).map((q) => [[q[0], -q[1], q[2]], 2, 2 / 20 * 0.34, TH]))) {
    const lm = karteMalen(G, T, d);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fl); gl.viewport(0, 0, WF, HF); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.useProgram(P_LIK); gl.bindVertexArray(leer);
    [[0, gp, 'gp'], [1, gn, 'gn'], [2, T.t, 'tk']].forEach(([e, t, na]) => { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(U(P_LIK, na), e); });
    gl.uniformMatrix4fv(U(P_LIK, 'lm'), false, lm); gl.uniform3fv(U(P_LIK, 'l'), d); gl.uniform1f(U(P_LIK, 'w'), g); gl.uniform1i(U(P_LIK, 'art'), art); gl.uniform1f(U(P_LIK, 'vor'), art === 1 ? 0.0028 : 0.006); gl.uniform1f(U(P_LIK, 'texel'), 1 / T.N);
    gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
  }
  // 3. Verkleinern
  gl.bindFramebuffer(gl.FRAMEBUFFER, fa); gl.viewport(0, 0, W, H); gl.useProgram(P_AUS); gl.bindVertexArray(leer);
  [[0, gp, 'gp'], [1, gn, 'gn'], [2, li, 'li']].forEach(([e, t, na]) => { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(U(P_AUS, na), e); });
  gl.uniform1i(U(P_AUS, 'F'), F); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); const err = gl.getError();
  return { bild: px, w: W, h: H, nb: n, ns: nq, stamm: stamm.length, err, karten: karten.map((q) => [...q.m, ...mul(q.u, q.hx), ...mul(q.v, q.hy), q.x, q.y, q.w, q.h, q.ein]), leicht: karten.filter((q) => !q.dritte).length };
}
window.rechneRaum = (art, o, v) => { const t0 = performance.now(), B = ARTEN[art](o), t1 = performance.now(), A = raumbaum(B, Object.assign({ seed: o.seed }, v)); return Object.assign(A, { bild: b64(A.bild), ms: [Math.round(t1 - t0), Math.round(performance.now() - t1)] }); };
