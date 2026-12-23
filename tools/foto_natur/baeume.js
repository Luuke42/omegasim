// Baeume fuer die Ultra-Grafik, vollstaendig gerechnet (keine fremden Dateien): Astwerk (Raumbesiedlung), einzelne Blaetter
// und Nadelzweige, Licht je Blatt (Sonne mit Schatten und Durchscheinen, Himmel aus vielen Richtungen verdeckt).
// Laeuft in WebGL2 im kopflosen Browser (baeume.py); Ergebnis je Baum: Ansichten rundum, dazu der Schattenwurf auf den Boden.
'use strict';
const SONNE = (() => { const v = [0.35, 0.9, 0.25], l = Math.hypot(...v); return v.map((x) => x / l); })();   // wie im Spiel (vfSonne)
function zufall(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], kreuz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const kugel = (R) => { const z = R() * 2 - 1, w = R() * 6.28318, r = Math.sqrt(1 - z * z); return [r * Math.cos(w), z, r * Math.sin(w)]; };
const mix = (a, b, t) => a + (b - a) * t;

class Baum {
  constructor() { this.b = []; this.s = []; }   // Blaetter: Mitte3 u3 v3 Farbe Art; Aeste: Dreiecke p3 n3
  blatt(p, u, v, farbe, art) { this.b.push(p[0], p[1], p[2], u[0], u[1], u[2], v[0], v[1], v[2], farbe, art || 0); }
  ast(a, b, ra, rb, n) {
    const d = norm(sub(b, a)), h = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0], x = norm(kreuz(d, h)), y = kreuz(d, x);
    n = n || (ra > 0.012 ? 14 : ra > 0.004 ? 8 : 5);
    for (let i = 0; i < n; i++) {
      const w0 = i / n * 6.28318, w1 = (i + 1) / n * 6.28318, n0 = add(mul(x, Math.cos(w0)), mul(y, Math.sin(w0))), n1 = add(mul(x, Math.cos(w1)), mul(y, Math.sin(w1)));
      const p = [add(a, mul(n0, ra)), add(a, mul(n1, ra)), add(b, mul(n1, rb)), add(b, mul(n0, rb))], q = [n0, n1, n1, n0];
      for (const k of [0, 1, 2, 0, 2, 3]) this.s.push(...p[k], ...q[k]);
    }
  }
}
// Astwerk als Roehren: je Knoten ein Ring quer zur mittleren Richtung, die Rahmen laufen vom Elternknoten mit (keine Spalte an den Gelenken).
function roehren(B, P, par, r, dickAb, fuss) {
  const n = P.length, T = new Array(n), X = new Array(n), haupt = new Int32Array(n).fill(-1);
  for (let i = 1; i < n; i++) { const p = par[i]; if (p >= 0 && (haupt[p] < 0 || r[i] > r[haupt[p]])) haupt[p] = i; }
  for (let i = 0; i < n; i++) {
    const a = par[i] >= 0 ? norm(sub(P[i], P[par[i]])) : null, b = haupt[i] >= 0 ? norm(sub(P[haupt[i]], P[i])) : null;
    T[i] = norm(a && b ? add(a, b) : a || b || [0, 1, 0]);
    let x = par[i] >= 0 ? X[par[i]] : [1, 0, 0]; x = sub(x, mul(T[i], dot(x, T[i])));
    if (Math.hypot(x[0], x[1], x[2]) < 0.05) x = kreuz(T[i], [0.3, 0.2, 0.93]);
    X[i] = norm(x);
  }
  const f = fuss || (() => 1);
  for (let i = 1; i < n; i++) {
    const p = par[i]; if (p < 0 || r[i] < dickAb) continue;
    const ra = Math.min(r[p], r[i] * 1.6) * f(P[p][1]), rb = r[i] * f(P[i][1]), m = ra > 0.012 ? 16 : ra > 0.004 ? 9 : 5, y0 = kreuz(T[p], X[p]), y1 = kreuz(T[i], X[i]);
    for (let k = 0; k < m; k++) {
      const w0 = k / m * 6.28318, w1 = (k + 1) / m * 6.28318;
      const ri = (x, y, w) => add(mul(x, Math.cos(w)), mul(y, Math.sin(w))), a0 = ri(X[p], y0, w0), a1 = ri(X[p], y0, w1), b0 = ri(X[i], y1, w0), b1 = ri(X[i], y1, w1);
      const q = [[add(P[p], mul(a0, ra)), a0], [add(P[p], mul(a1, ra)), a1], [add(P[i], mul(b1, rb)), b1], [add(P[i], mul(b0, rb)), b0]];
      for (const e of [0, 1, 2, 0, 2, 3]) B.s.push(...q[e][0], ...q[e][1]);
    }
  }
}
// Raumbesiedlung (Runions u. a. 2007): Aeste wachsen auf Anziehungspunkte zu und lassen sich davon ab, wo schon welche sind.
function wachsen(R, P, par, attr, D, di, dk, zug) {
  const na = attr.length, nn = new Int32Array(na).fill(-1), nd = new Float32Array(na).fill(1e9), lebt = new Uint8Array(na).fill(1), kind = P.map(() => 0);
  par.forEach((p) => { if (p >= 0) kind[p]++; });
  const neu = (von) => { for (let a = 0; a < na; a++) { if (!lebt[a]) continue; const q = attr[a]; for (let j = von; j < P.length; j++) { const p = P[j], x = p[0] - q[0], y = p[1] - q[1], z = p[2] - q[2], d = x * x + y * y + z * z; if (d < nd[a]) { nd[a] = d; nn[a] = j; } } } };
  neu(0);
  for (let it = 0; it < 260; it++) {
    const S = new Map();
    for (let a = 0; a < na; a++) {
      if (!lebt[a] || nd[a] > di * di) continue;
      const j = nn[a], p = P[j], q = attr[a], l = Math.sqrt(nd[a]) || 1; let s = S.get(j); if (!s) { s = [0, 0, 0]; S.set(j, s); }
      s[0] += (q[0] - p[0]) / l; s[1] += (q[1] - p[1]) / l; s[2] += (q[2] - p[2]) / l;
    }
    if (!S.size) break;
    const von = P.length;
    for (const [j, s] of S) {
      if (kind[j] > 3) continue;
      const g = par[j] >= 0 ? norm(sub(P[j], P[par[j]])) : [0, 1, 0], k = kugel(R), d = norm([s[0] + g[0] * 0.35 + k[0] * 0.25 + zug[0], s[1] + g[1] * 0.35 + k[1] * 0.25 + zug[1], s[2] + g[2] * 0.35 + k[2] * 0.25 + zug[2]]);
      P.push(add(P[j], mul(d, D))); par.push(j); kind[j]++; kind.push(0);
    }
    if (P.length === von) break;
    neu(von);
    for (let a = 0; a < na; a++) if (lebt[a] && nd[a] < dk * dk) lebt[a] = 0;
    if (P.length > 26000) break;
  }
}
function dicken(P, par, r0, rStamm) {
  const n = P.length, spitz = new Float32Array(n);
  const kinder = new Int32Array(n); for (let i = 0; i < n; i++) if (par[i] >= 0) kinder[par[i]]++;
  for (let i = n - 1; i >= 0; i--) { if (!kinder[i]) spitz[i] = 1; if (par[i] >= 0) spitz[par[i]] += spitz[i]; }
  const e = Math.log(rStamm / r0) / Math.log(spitz[0]);
  const r = new Float32Array(n); for (let i = 0; i < n; i++) r[i] = r0 * Math.pow(spitz[i], e);
  return { r, spitz, kinder };
}
function glaetten(P, par, mal) {
  for (let m = 0; m < mal; m++) {
    const n = P.length, k = P.map(() => [0, 0, 0, 0]);
    for (let i = 0; i < n; i++) if (par[i] >= 0) { const p = P[i], q = P[par[i]]; const a = k[par[i]]; a[0] += p[0]; a[1] += p[1]; a[2] += p[2]; a[3]++; const b = k[i]; b[0] += q[0]; b[1] += q[1]; b[2] += q[2]; b[3] += 1; }
    for (let i = 1; i < n; i++) if (k[i][3] > 1) P[i] = [mix(P[i][0], k[i][0] / k[i][3], 0.45), mix(P[i][1], k[i][1] / k[i][3], 0.45), mix(P[i][2], k[i][2] / k[i][3], 0.45)];
  }
}
// Laubbaum: Krone aus Ballen (die Hauptaeste tragen je einen), daraus die Anziehungspunkte.
function laubbaum(o) {
  const R = zufall(o.seed), B = new Baum(), P = [], par = [];
  const lehn = [(R() - 0.5) * 0.05, 0, (R() - 0.5) * 0.05], hs = o.stamm;
  const nS = Math.round(hs / 0.014);
  for (let i = 0; i <= nS; i++) { const t = i / nS; P.push([lehn[0] * t * t + 0.006 * Math.sin(t * 5 + o.seed), t * hs, lehn[2] * t * t + 0.006 * Math.cos(t * 4 + o.seed)]); par.push(i - 1); }
  const ballen = [], prof = (t) => o.breit * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(Math.min(1, t * 0.94 + 0.06), o.schief))), o.voll);
  for (let i = 0; i < o.ballen; i++) {
    const t = Math.pow((i + 0.5) / o.ballen, 0.86), w = i * 2.39996 + R() * 0.9, pr = prof(t), rr = o.ball * (0.72 + 0.5 * R()) * (0.55 + 0.45 * pr / o.breit), a = Math.max(0, pr - rr * 0.75) * (0.8 + 0.25 * R());
    ballen.push([a * Math.cos(w) + lehn[0], mix(hs * o.unten + rr * 0.6, 1 - rr * 0.8, t), a * Math.sin(w) + lehn[2], rr]);
  }
  const attr = [];
  while (attr.length < o.punkte) { const b = ballen[Math.floor(R() * ballen.length)], d = kugel(R), r = b[3] * Math.pow(R(), 0.42); const q = [b[0] + d[0] * r, b[1] + d[1] * r * 0.82, b[2] + d[2] * r]; if (q[1] > hs * o.unten * 0.9) attr.push(q); }
  wachsen(R, P, par, attr, 0.0125, 0.30, 0.021, [0, 0.10, 0]);
  glaetten(P, par, 3);
  const { r, spitz } = dicken(P, par, 0.0009, o.dick);
  const wurzel = (y) => 1 + 0.55 * Math.exp(-y * 42);
  roehren(B, P, par, r, 0.0011, wurzel);
  for (let i = nS; i < P.length; i++) {
    if (spitz[i] > o.laubAb) continue;
    const p = P[i], g = norm(sub(p, P[par[i]]));
    let bb = null, bd = 1e9; for (const b of ballen) { const d = Math.hypot(p[0] - b[0], p[1] - b[1], p[2] - b[2]) / b[3]; if (d < bd) { bd = d; bb = b; } }
    const aus = norm(sub(p, [bb[0], bb[1] - bb[3] * 0.25, bb[2]])), nZ = spitz[i] <= 1 ? o.zweige + 1 : o.zweige;
    for (let z = 0; z < nZ; z++) {
      const k = kugel(R), d = norm([g[0] * 0.5 + aus[0] * 0.45 + k[0] * 0.85, g[1] * 0.5 + aus[1] * 0.45 + k[1] * 0.7 + 0.10, g[2] * 0.5 + aus[2] * 0.45 + k[2] * 0.85]), l = o.zweig * (0.6 + 0.8 * R()), nB = o.blaetter;
      const farbe = R();
      for (let j = 0; j < nB; j++) {
        const t = (j + 0.6) / nB, q = add(p, mul(d, l * t)); q[1] -= l * t * t * 0.18;
        const k2 = kugel(R), n = norm([aus[0] * 0.42 + k2[0] * o.wirr, 0.72 + aus[1] * 0.25 + k2[1] * o.wirr, aus[2] * 0.42 + k2[2] * o.wirr]);
        const seite = norm(kreuz(d, n)), sg = j % 2 ? 1 : -1; let u = norm([d[0] * 0.55 + seite[0] * sg * 0.85, d[1] * 0.55 + seite[1] * sg * 0.85 - 0.22, d[2] * 0.55 + seite[2] * sg * 0.85]);
        const v = norm(kreuz(n, u)), gr = o.blatt * (0.7 + 0.6 * R()); u = norm(kreuz(v, n));
        B.blatt(add(q, mul(u, gr * 0.9)), mul(u, gr), mul(v, gr * o.schmal), Math.min(1, Math.max(0, farbe * 0.6 + R() * 0.4)), 0);
      }
    }
  }
  return B;
}
// Fichte: Quirle von Aesten, unten haengend, oben steigend; Seitenzweige haengen kammartig herab.
function fichte(o) {
  const R = zufall(o.seed), B = new Baum(), lehn = (R() - 0.5) * 0.02;
  const mitte = (y) => [lehn * y * y + 0.003 * Math.sin(y * 9 + o.seed), y, 0.003 * Math.cos(y * 7 + o.seed)], rS = (y) => o.dick * Math.pow(1 - y * 0.985, 0.92) + 0.0009;
  function zweig(p, d, l, farbe) {
    const n = Math.max(1, Math.round(l / 0.0075));
    for (let j = 0; j < n; j++) {
      const t = (j + 0.5) / n, q = add(p, mul(d, l * t)); q[1] -= l * t * t * 0.35 * o.kamm;
      const k = kugel(R), nn = norm([k[0] * 0.55, 0.8 + k[1] * 0.4, k[2] * 0.55]), v = norm(kreuz(nn, d)), h = 1 - 0.45 * t;
      B.blatt(q, mul(d, 0.0075), mul(v, 0.0052 * h * (0.8 + 0.4 * R())), Math.min(1, farbe * 0.5 + 0.35 * R() + (t > 0.8 ? 0.15 : 0)), 1);
    }
  }
  { const P = [], par = [], r = []; for (let i = 0; i <= 60; i++) { P.push(mitte(i / 60)); par.push(i - 1); r.push(rS(i / 60)); } roehren(B, P, par, r, 0, (yy) => 1 + 0.5 * Math.exp(-yy * 40)); }
  for (let j = 0; j < 14; j++) { const yy = 0.965 + 0.035 * j / 14, k = kugel(R); zweig(mitte(yy), norm([k[0] * 0.5, 1, k[2] * 0.5]), 0.009, 0.5); }   // Leittrieb
  let y = o.unten;
  while (y < 0.985) {
    const f = 1 - y, nB = Math.round(mix(4, 6.5, R()) + (y < 0.9 ? 1 : 0)), w0 = R() * 6.283, quirl = 0.86 + 0.28 * R();
    for (let i = 0; i < nB; i++) {
      const w = w0 + (i + (R() - 0.5) * 0.7) / nB * 6.283, sp = Math.min(1, 0.22 + f / 0.22), L = (o.breit * Math.pow(f, o.form) * (0.62 + 0.52 * R()) + 0.008 * sp) * quirl * (y < o.unten + 0.06 ? 0.75 : 1);
      const c = Math.cos(w), s = Math.sin(w), m = mitte(y + (R() - 0.5) * 0.010), st = mix(o.steigU, o.steigO, Math.pow(y, 1.4)) + (R() - 0.5) * 0.16, haeng = mix(0.42, 0.05, y);
      const ort = (t) => [m[0] + c * L * t, m[1] + L * (st * t - haeng * t * t + 0.30 * haeng * t * t * t * t), m[2] + s * L * t];
      const nS = Math.max(3, Math.round(L / 0.02)), dk = 0.0032 * Math.sqrt(L / 0.2);
      for (let k = 0; k < nS; k++) B.ast(ort(k / nS), ort((k + 1) / nS), dk * (1 - k / nS) + 0.0006, dk * (1 - (k + 1) / nS) + 0.0006, 5);
      const nT = Math.max(2, Math.round(L / o.abstand)), farbe = R();
      for (let k = 0; k <= nT; k++) {
        const t = 0.10 + 0.90 * k / nT, p = ort(t), v = norm(sub(ort(t + 0.01), ort(t - 0.01)));
        const sL = (o.seit * L * Math.pow(1 - t, 0.75) * (0.45 + 0.9 * R()) + 0.011 * (0.6 + 0.8 * R())) * sp;
        for (const sg of [-1, 1]) {
          const quer = [-s * sg, 0, c * sg], wo = 0.35 + 0.9 * R(), d = norm([v[0] * wo + quer[0], v[1] * wo - o.kamm * (0.35 + 0.95 * R()) * (0.4 + f), v[2] * wo + quer[2]]);
          zweig(p, d, sL, farbe);
        }
        if (k === nT) zweig(p, v, (0.016 + 0.01 * R()) * sp, farbe);
        if (k % 2 === 0) zweig(p, norm([v[0], v[1] + 0.5, v[2]]), (0.012 + 0.014 * R() * f) * sp, farbe);
      }
    }
    y += mix(0.027, 0.011, y) * (0.75 + 0.5 * R());
  }
  return B;
}
// Kiefer: lichter Schirm aus flachen Ballen, Nadelbueschel an den Zweigenden.
function kiefer(o) {
  const R = zufall(o.seed), B = new Baum(), P = [], par = [], hs = o.stamm, nS = Math.round(hs / 0.014), a0 = (R() - 0.5) * 0.10, a1 = (R() - 0.5) * 0.08;
  for (let i = 0; i <= nS; i++) { const t = i / nS; P.push([a0 * t * t + 0.012 * Math.sin(t * 4.2 + o.seed), t * hs, a1 * t * t + 0.010 * Math.sin(t * 3.1)]); par.push(i - 1); }
  const top = P[P.length - 1], ballen = [];
  for (let i = 0; i < o.ballen; i++) { const t = (i + 0.5) / o.ballen, w = i * 2.39996 + R(), pr = o.breit * Math.pow(Math.sin(Math.PI * Math.min(1, 0.22 + t * 0.70)), 0.8), rr = o.ball * (0.7 + 0.6 * R()); ballen.push([top[0] + Math.max(0, pr - rr * 0.5) * Math.cos(w), mix(hs * 0.93, 0.965, t), top[2] + Math.max(0, pr - rr * 0.5) * Math.sin(w), rr]); }
  const attr = []; while (attr.length < o.punkte) { const b = ballen[Math.floor(R() * ballen.length)], d = kugel(R), r = b[3] * Math.pow(R(), 0.45); attr.push([b[0] + d[0] * r, b[1] + d[1] * r * 0.45, b[2] + d[2] * r]); }
  wachsen(R, P, par, attr, 0.0125, 0.30, 0.022, [0, 0.16, 0]);
  glaetten(P, par, 3);
  const { r, spitz } = dicken(P, par, 0.0010, o.dick);
  roehren(B, P, par, r, 0, (y) => 1 + 0.4 * Math.exp(-y * 42));
  for (let i = nS; i < P.length; i++) {
    if (spitz[i] > 3) continue;
    const p = P[i], g = norm(sub(p, P[par[i]])), farbe = R();
    for (let z = 0; z < (spitz[i] <= 1 ? 3 : 1); z++) {
      const k = kugel(R), q = add(p, mul(norm([k[0] + g[0], k[1] * 0.5 + 0.35, k[2] + g[2]]), 0.012 + 0.010 * R())), a = norm([g[0] * 0.6 + k[0] * 0.5, 0.75, g[2] * 0.6 + k[2] * 0.5]);
      for (let j = 0; j < 26; j++) {
        const e = kugel(R), u = norm([a[0] * 0.55 + e[0], a[1] * 0.55 + e[1], a[2] * 0.55 + e[2]]), v = norm(kreuz(u, kugel(R))), l = 0.0085 * (0.8 + 0.5 * R());
        B.blatt(add(q, mul(u, l)), mul(u, l), mul(v, 0.0011), Math.min(1, farbe * 0.5 + 0.5 * R()), 2);
      }
    }
  }
  return B;
}
function busch(o) {
  const R = zufall(o.seed), B = new Baum(), P = [[0, 0, 0]], par = [-1];
  for (let s = 0; s < o.triebe; s++) { const w = s * 2.39996, r = o.breit * 0.55 * Math.sqrt((s + 0.5) / o.triebe); let j = 0; for (let i = 1; i <= 7; i++) { P.push([Math.cos(w) * r * i / 7 + (R() - 0.5) * 0.01, 0.045 * i, Math.sin(w) * r * i / 7]); par.push(j); j = P.length - 1; } }
  const ballen = []; for (let i = 0; i < o.ballen; i++) { const w = i * 2.39996, t = Math.sqrt((i + 0.5) / o.ballen), rr = o.ball * (0.7 + 0.6 * R()); ballen.push([Math.cos(w) * o.breit * t * 0.8, Math.max(rr * 0.7, (1 - rr) * (1 - 0.55 * t * t) * (0.7 + 0.35 * R())), Math.sin(w) * o.breit * t * 0.8, rr]); }
  const attr = []; while (attr.length < o.punkte) { const b = ballen[Math.floor(R() * ballen.length)], d = kugel(R), r = b[3] * Math.pow(R(), 0.42), q = [b[0] + d[0] * r, b[1] + d[1] * r, b[2] + d[2] * r]; if (q[1] > 0.02) attr.push(q); }
  wachsen(R, P, par, attr, 0.025, 0.5, 0.040, [0, 0.12, 0]);
  const { r, spitz } = dicken(P, par, 0.0018, 0.03);
  roehren(B, P, par, r, 0);
  for (let i = 8; i < P.length; i++) {
    if (spitz[i] > 9) continue;
    const p = P[i], aus = norm([p[0], p[1] - 0.25, p[2]]);
    for (let z = 0; z < o.zweige; z++) {
      const k = kugel(R), d = norm([aus[0] * 0.6 + k[0], aus[1] * 0.6 + k[1] * 0.8 + 0.2, aus[2] * 0.6 + k[2]]), l = 0.075 * (0.6 + 0.8 * R()), farbe = R();
      for (let j = 0; j < 8; j++) {
        const q = add(p, mul(d, l * (j + 0.6) / 8)), k2 = kugel(R), n = norm([aus[0] * 0.4 + k2[0] * 0.6, 0.7 + k2[1] * 0.6, aus[2] * 0.4 + k2[2] * 0.6]), se = norm(kreuz(d, n)), sg = j % 2 ? 1 : -1;
        const u = norm([d[0] * 0.5 + se[0] * sg, d[1] * 0.5 + se[1] * sg - 0.2, d[2] * 0.5 + se[2] * sg]), v = norm(kreuz(n, u)), gr = o.blatt * (0.7 + 0.6 * R());
        B.blatt(add(q, mul(u, gr * 0.9)), mul(u, gr), mul(v, gr * 0.55), Math.min(1, farbe * 0.6 + R() * 0.4), 0);
      }
    }
  }
  return B;
}

// ---- Rechnen auf der Grafikkarte ----
const cv = document.createElement('canvas'); cv.width = cv.height = 64;
const gl = cv.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_float_blend');
function prog(vs, fs) {
  const p = gl.createProgram();
  for (const [t, q] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
    const s = gl.createShader(t); gl.shaderSource(s, '#version 300 es\nprecision highp float; precision highp sampler2D; precision highp int;\n' + q); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + '\n' + q);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}
const FORM = 'bool form(vec2 q, float art){ if (art < 0.5) { float x = q.x, b = (1.0 - x * x) * (1.0 - 0.28 * x); return abs(q.y) < b; }'
  + ' if (art < 1.5) { float y = abs(q.y); float k = fract(q.x * 3.2 - y * 1.1 + 0.25); return y < 0.16 || (k < 0.52 && y < 1.0 - 0.25 * (q.x * 0.5 + 0.5)); } return true; }';
const VS_BLATT = 'layout(location=0) in vec2 e; layout(location=1) in vec3 c; layout(location=2) in vec3 u; layout(location=3) in vec3 v; layout(location=4) in vec2 fa; uniform mat4 m; out vec3 wp; out vec3 wn; out vec2 q; flat out vec2 f;'
  + 'void main(){ wp = c + u * e.x + v * e.y; wn = normalize(cross(v, u)); q = e; f = fa; gl_Position = m * vec4(wp, 1.0); }';
const VS_AST = 'layout(location=0) in vec3 p; layout(location=1) in vec3 n; uniform mat4 m; out vec3 wp; out vec3 wn; void main(){ wp = p; wn = n; gl_Position = m * vec4(p, 1.0); }';
const P_TB = prog(VS_BLATT, FORM + 'in vec2 q; flat in vec2 f; out vec4 o; void main(){ if (!form(q, f.y)) discard; o = vec4(1.0); }');
const P_TA = prog(VS_AST, 'out vec4 o; void main(){ o = vec4(1.0); }');
const P_GB = prog(VS_BLATT, FORM + 'in vec3 wp; in vec3 wn; in vec2 q; flat in vec2 f; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; void main(){ if (!form(q, f.y)) discard; o0 = vec4(wp, 1.0); o1 = vec4(normalize(wn), f.y > 0.5 ? 1.0 + f.x * 0.9 : f.x * 0.9 + 0.05); }');
const P_GA = prog(VS_AST, 'in vec3 wp; in vec3 wn; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;'
  + 'float h(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }'
  + 'float vn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }'
  + 'void main(){ vec3 q = wp * vec3(420.0, 70.0, 420.0) + 50.0; float a = vn(q), b = vn(q * 2.3 + 9.0), c = vn(wp * 38.0 + 20.0); float r = a * 0.6 + b * 0.4; vec3 n = normalize(wn + (vec3(vn(q + vec3(1.2, 0, 0)), 0.5, vn(q + vec3(0, 0, 1.2))) - a) * vec3(1.1, 0.0, 1.1));'
  + ' o0 = vec4(wp, 1.0); o1 = vec4(n, -1.0 - clamp(0.12 + 0.62 * r * (0.55 + 0.9 * c), 0.0, 0.95)); }');
const VS_VOLL = 'out vec2 uv; void main(){ vec2 a = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0); uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }';
// Eine Lichtrichtung: Sichtbarkeit aus ihrer Tiefenkarte. art 0 Himmel, 1 Sonne, 2 Bodenlicht. Ausgabe r Himmel, g Sonne vorn, b Sonne durchscheinend.
const P_LI = prog(VS_VOLL, 'in vec2 uv; uniform sampler2D gp; uniform sampler2D gn; uniform highp sampler2DShadow tk; uniform mat4 lm; uniform vec3 l; uniform vec3 blick; uniform float w; uniform int art; uniform float vor; uniform float texel; out vec4 o;'
  + 'void main(){ vec4 p = texture(gp, uv); if (p.a < 0.5) discard; vec4 n = texture(gn, uv); vec3 N = normalize(n.xyz); float s = 0.0; vec3 q = p.xyz + l * vor; vec3 h = (lm * vec4(q, 1.0)).xyz * 0.5 + 0.5;'
  + ' if (art == 1) { for (int i = 0; i < 12; i++) { float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 12.0) * texel * 2.2; s += texture(tk, vec3(h.xy + vec2(cos(a), sin(a)) * r, h.z)); } s /= 12.0; } else s = texture(tk, h);'
  + ' float nl = dot(N, l), nv = dot(N, blick); bool blatt = n.a > -0.5; float c = blatt ? abs(nl) : max(nl * (nv < 0.0 ? -1.0 : 1.0), 0.0); bool durch = blatt && nl * nv < 0.0;'
  + ' if (art == 1) o = durch ? vec4(0.0, 0.0, c * s * w, 0.0) : vec4(0.0, c * s * w, 0.0, 0.0); else o = vec4(c * s * w * (durch ? 0.85 : 1.0), 0.0, 0.0, 0.0); }');
// Verkleinern (Kasten F x F): r Wurzel Sonne, g Wurzel Himmel, b Anteil (0 Rinde, 0.3..1 Laub: Durchscheinen), a Deckung
const P_AUS = prog(VS_VOLL, 'in vec2 uv; uniform sampler2D gp; uniform sampler2D gn; uniform sampler2D li; uniform int F; out vec4 o; void main(){ ivec2 b = ivec2(gl_FragCoord.xy) * F; vec4 s = vec4(0.0); float a = 0.0;'
  + ' for (int y = 0; y < F; y++) for (int x = 0; x < F; x++) { ivec2 q = b + ivec2(x, y); vec4 p = texelFetch(gp, q, 0); if (p.a < 0.5) continue; vec4 l = texelFetch(li, q, 0); float m = texelFetch(gn, q, 0).a; a += 1.0;'
  + '  float v = m < -0.5 ? 0.35 + 1.35 * (-1.0 - m) : 0.80 + 0.40 * fract(m); s += vec4(l.g + l.b, l.r, l.b, m < -0.5 ? 1.0 : 0.0) * vec4(v, v, v, 1.0); }'
  + ' if (a < 0.5) { o = vec4(0.0); return; } s /= a; float su = max(s.x, 1e-4), tr = clamp(s.z / su, 0.0, 1.0); o = vec4(sqrt(clamp(s.x / 1.25, 0.0, 1.0)), sqrt(clamp(s.y / 1.25, 0.0, 1.0)), mix(0.30 + 0.70 * tr, 0.0, s.w), a / float(F * F)); }');
const P_DECK = prog(VS_VOLL, 'in vec2 uv; uniform sampler2D gp; uniform int F; out vec4 o; void main(){ ivec2 b = ivec2(gl_FragCoord.xy) * F; float a = 0.0; for (int y = 0; y < F; y++) for (int x = 0; x < F; x++) a += texelFetch(gp, b + ivec2(x, y), 0).a; o = vec4(vec3(a / float(F * F)), 1.0); }');
const U = (p, n) => gl.getUniformLocation(p, n);
function tex(w, h, i, f, t, filt) {
  const x = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, x); gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, t, null);
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, filt || gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  return x;
}
function tiefenkarte(N) {
  const t = tex(N, N, gl.DEPTH_COMPONENT32F, gl.DEPTH_COMPONENT, gl.FLOAT, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
  const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0);
  return { t, fb, N };
}
// Orthografisch: Achsen r, o (Bild), t (vom Betrachter weg), Mitte m, halbe Masse
function ortho(r, o, t, m, hx, hy, hz) { return new Float32Array([r[0] / hx, o[0] / hy, t[0] / hz, 0, r[1] / hx, o[1] / hy, t[1] / hz, 0, r[2] / hx, o[2] / hy, t[2] / hz, 0, -dot(r, m) / hx, -dot(o, m) / hy, -dot(t, m) / hz, 1]); }
function laden(B) {
  const b = new Float32Array(B.b), s = new Float32Array(B.s), G = { nb: b.length / 11, ns: s.length / 6 };
  const e = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, e); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
  G.vb = gl.createVertexArray(); gl.bindVertexArray(G.vb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const i = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, i); gl.bufferData(gl.ARRAY_BUFFER, b, gl.STATIC_DRAW);
  [[1, 3, 0], [2, 3, 12], [3, 3, 24], [4, 2, 36]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 44, o); gl.vertexAttribDivisor(l, 1); });
  const a = gl.createBuffer(); G.va = gl.createVertexArray(); gl.bindVertexArray(G.va); gl.bindBuffer(gl.ARRAY_BUFFER, a); gl.bufferData(gl.ARRAY_BUFFER, s, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12);
  let r = 0, h = 0; for (let k = 0; k < b.length; k += 11) { r = Math.max(r, Math.hypot(b[k], b[k + 2])); h = Math.max(h, b[k + 1]); }
  G.r = r; G.h = h; G.frei = () => { [e, i, a].forEach((x) => gl.deleteBuffer(x)); gl.deleteVertexArray(G.vb); gl.deleteVertexArray(G.va); };
  return G;
}
function geometrie(G, pb, pa, m) {
  gl.useProgram(pb); gl.uniformMatrix4fv(U(pb, 'm'), false, m); gl.bindVertexArray(G.vb); gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, G.nb);
  gl.useProgram(pa); gl.uniformMatrix4fv(U(pa, 'm'), false, m); gl.bindVertexArray(G.va); gl.drawArrays(gl.TRIANGLES, 0, G.ns);
}
function karteMalen(G, K, d) {
  const h = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0], r = norm(kreuz(h, d)), o = kreuz(d, r), R = Math.max(0.56, Math.hypot(G.r, 0.5) + 0.02), m = ortho(r, o, mul(d, -1), [0, 0.5, 0], R, R, R * 1.3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, K.fb); gl.viewport(0, 0, K.N, K.N); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
  geometrie(G, P_TB, P_TA, m); gl.disable(gl.POLYGON_OFFSET_FILL);
  return m;
}
const himmel = (n) => { const a = []; for (let i = 0; i < n; i++) { const y = (i + 0.5) / n, w = i * 2.39996323, r = Math.sqrt(1 - y * y); a.push([r * Math.cos(w), y, r * Math.sin(w)]); } return a; };
// Alle Ansichten eines Baums: Bilder (RGBA, unten zuerst) und Schattenwurf
function ansichten(B, o) {
  const G = laden(B), F = o.F || 4, w = o.w, h = o.h, W = w * F, H = h * F, n = o.n || 8, halbB = o.halb, hoch = o.hoch || 1.02;
  const gp = tex(W, H, gl.RGBA32F, gl.RGBA, gl.FLOAT), gn = tex(W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), li = tex(W, H, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), rb = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, W, H);
  const fg = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fg);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gp, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, gn, 0); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb); gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  const fl = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fl); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, li, 0);
  const at = tex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), fa = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fa); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, at, 0);
  const TS = tiefenkarte(4096), TH = tiefenkarte(1024), leer = gl.createVertexArray(), bilder = [], nh = o.nh || 96;
  const licht = [[SONNE, 1, 1, TS]].concat(himmel(nh).map((d) => [d, 0, 2 / nh, TH])).concat(himmel(20).map((d) => [[d[0], -d[1], d[2]], 2, 2 / 20 * 0.34, TH]));
  for (let k = 0; k < n; k++) {
    const f = k / n * 6.2831853, c = [Math.sin(f), 0, Math.cos(f)], r = [Math.cos(f), 0, -Math.sin(f)];
    const m = ortho(r, [0, 1, 0], mul(c, -1), [0, hoch / 2 - 0.01, 0], halbB, hoch / 2, 1.2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fg); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); gl.clearBufferfv(gl.COLOR, 1, [0, 0, 0, 0]); gl.clear(gl.DEPTH_BUFFER_BIT);
    geometrie(G, P_GB, P_GA, m);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fl); gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]);
    for (const [d, art, g, K] of licht) {
      const lm = karteMalen(G, K, d);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fl); gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(P_LI); gl.bindVertexArray(leer);
      [[0, gp, 'gp'], [1, gn, 'gn'], [2, K.t, 'tk']].forEach(([e, t, na]) => { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(U(P_LI, na), e); });
      gl.uniformMatrix4fv(U(P_LI, 'lm'), false, lm); gl.uniform3fv(U(P_LI, 'l'), d); gl.uniform3fv(U(P_LI, 'blick'), c); gl.uniform1f(U(P_LI, 'w'), g); gl.uniform1i(U(P_LI, 'art'), art);
      gl.uniform1f(U(P_LI, 'vor'), art === 1 ? 0.0028 : 0.006); gl.uniform1f(U(P_LI, 'texel'), 1 / K.N);
      gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disable(gl.BLEND);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fa); gl.viewport(0, 0, w, h); gl.useProgram(P_AUS); gl.bindVertexArray(leer);
    [[0, gp, 'gp'], [1, gn, 'gn'], [2, li, 'li']].forEach(([e, t, na]) => { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(U(P_AUS, na), e); });
    gl.uniform1i(U(P_AUS, 'F'), F); gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (const e of [0, 1, 2]) { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, null); }
    const px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); bilder.push(px);
  }
  // Schattenwurf: schraeg entlang der Sonne auf den Boden y = 0. Kasten in Bodenkoordinaten [x0, z0, x1, z1].
  const kx = SONNE[0] / SONNE[1], kz = SONNE[2] / SONNE[1], R = G.r + 0.01, ks = [-R - kx, -R - kz, R, R], N = o.schatten || 192, sm = Math.max(ks[2] - ks[0], ks[3] - ks[1]);
  ks[0] = ks[2] - sm; ks[1] = ks[3] - sm;
  const sx = 2 / sm, ms = new Float32Array([sx, 0, 0, 0, -kx * sx, -kz * sx, -0.7, 0, 0, sx, 0, 0, -(ks[0] + ks[2]) / 2 * sx, -(ks[1] + ks[3]) / 2 * sx, 0.5, 1]);
  const FS = 6, gs = tex(N * FS, N * FS, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), fs = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fs); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gs, 0);
  gl.viewport(0, 0, N * FS, N * FS); gl.disable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); geometrie(G, P_TB, P_TA, ms);
  const st = tex(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE), fst = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fst); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, st, 0);
  gl.viewport(0, 0, N, N); gl.useProgram(P_DECK); gl.bindVertexArray(leer); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, gs); gl.uniform1i(U(P_DECK, 'gp'), 0); gl.uniform1i(U(P_DECK, 'F'), FS); gl.drawArrays(gl.TRIANGLES, 0, 3);
  const ps = new Uint8Array(N * N * 4); gl.readPixels(0, 0, N, N, gl.RGBA, gl.UNSIGNED_BYTE, ps);
  const err = gl.getError();
  [gp, gn, li, at, TS.t, TH.t, gs, st].forEach((t) => gl.deleteTexture(t)); [fg, fl, fa, TS.fb, TH.fb, fs, fst].forEach((f) => gl.deleteFramebuffer(f)); gl.deleteRenderbuffer(rb); G.frei();
  return { bilder, schatten: ps, kasten: ks, N, r: G.r, h: G.h, nb: G.nb, ns: G.ns, err };
}
const b64 = (a) => { let s = ''; for (let i = 0; i < a.length; i += 32768) s += String.fromCharCode.apply(null, a.subarray(i, i + 32768)); return btoa(s); };
const ARTEN = { laubbaum, fichte, kiefer, busch };
window.rechne = (art, o, v) => {
  const t0 = performance.now(), B = ARTEN[art](o), t1 = performance.now(), A = ansichten(B, v);
  return { bilder: A.bilder.map(b64), schatten: b64(A.schatten), kasten: A.kasten, N: A.N, r: A.r, h: A.h, nb: A.nb, ns: A.ns, err: A.err, ms: [Math.round(t1 - t0), Math.round(performance.now() - t1)] };
};
