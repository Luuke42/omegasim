  // ==== ZIMMER (nur Ultra, Option "Zimmerwaende"): FENSTERLICHT, WAENDE, DECKE ====
  // BESTELLT (22.12.2026): "Mach die Grafik im Ulta-Modus fotorealistisch. Es sollte trotzdem noch flüssig laufen."
  //
  // Vorbild sind die Fotos des Nutzers: schwarze Bahn auf braunem Laminat, das Licht kommt weich aus den Fenstern und steht als breiter,
  // heller Schein auf dem Kunststoff. Der Raum ist ein Kasten (vfUltraRaum, 60m-material.js) mit Fenstern an drei Waenden; Boden und Bahn rechnen
  // ihre Spiegelung daraus geschlossen aus (kein Umweg ueber die grobe Umgebungskarte): ein Strahl, ein Treffer auf der Wand, Fenster je nach
  // Rauheit weichgezeichnet. Ebenso die Sonnenflecken unter den Fenstern. Waende, Vorhaenge, Heizkoerper, Tuer und Bilder malt ein Shader.

  // Licht (linear, wie VF_U3_LICHT): s weiches Hauptlicht, h Rundumlicht, hz Wand, z Decke, fen Fensterscheiben, sol Sonne durch die Scheiben,
  // lam Deckenlampe.
  const VF_U3_ZIMMER = {
    mittag: { s: [0.370, 0.362, 0.342], h: [0.245, 0.248, 0.252], hz: [0.242, 0.236, 0.222], z: [0.300, 0.296, 0.284], fen: [2.9, 3.15, 3.5], sol: [1.55, 1.42, 1.20], lam: [0, 0, 0] },
    morgen: { s: [0.365, 0.330, 0.272], h: [0.225, 0.217, 0.206], hz: [0.230, 0.214, 0.190], z: [0.280, 0.264, 0.238], fen: [3.0, 2.75, 2.35], sol: [1.50, 1.12, 0.72], lam: [0, 0, 0] },
    abend: { s: [0.320, 0.240, 0.160], h: [0.176, 0.150, 0.128], hz: [0.186, 0.150, 0.117], z: [0.218, 0.178, 0.141], fen: [2.6, 1.7, 1.05], sol: [1.35, 0.72, 0.31], lam: [0, 0, 0] },
    nacht: { s: [0.215, 0.160, 0.098], h: [0.098, 0.077, 0.052], hz: [0.150, 0.116, 0.077], z: [0.205, 0.160, 0.108], fen: [0.010, 0.015, 0.028], sol: [0, 0, 0], lam: [3.4, 2.6, 1.65] },
  };
  // Der Raumkasten, wenn wirklich in einem Zimmer gefahren wird (Betonplanken um den Steinboden sind keines).
  function vfU3Raum() { const R = VF.flaeche && VF.flaeche.raum; return R && R.max[1] < 1000 ? R : null; }
  // Licht der Fahrt im Zimmer; k: Bewoelkung (0..1). Aufbau wie vfU3Licht.
  function vfU3ZimmerLicht(id, k, key) {
    const B = VF_U3_ZIMMER[id] || VF_U3_ZIMMER.mittag, mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f), hell = (v) => v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722, t = id === 'nacht' ? 0 : k;
    const grau = (v, f) => { const l = hell(v) * f; return [l * 0.99, l, l * 1.02]; };
    const L = { key, k: 0, s: mix(B.s, grau(B.s, 0.62), t), h: mix(B.h, grau(B.h, 0.86), t), hz: mix(B.hz, grau(B.hz, 0.80), t), z: mix(B.z, grau(B.z, 0.80), t), fen: mix(B.fen, grau(B.fen, 0.62), t), sol: B.sol.map((x) => x * (1 - t)), lam: B.lam };
    L.d = L.hz;
    return L;
  }
  function vfU3ZimmerSetzen(gl, u) {
    const R = vfU3Raum(), L = vfU3Licht();
    if (!R) return;
    if (u.rMin) gl.uniform3f(u.rMin, R.min[0], 0, R.min[2]);
    if (u.rMax) gl.uniform3f(u.rMax, R.max[0], R.max[1], R.max[2]);
    const T = vfU3FensterTakt(R); if (u.fenP) gl.uniform2f(u.fenP, T[0], T[1]);
    for (const [n, v] of [['fenF', L.fen], ['solF', L.sol], ['lamF', L.lam], ['deckF', L.z]]) if (u[n]) gl.uniform3f(u[n], v[0], v[1], v[2]);
  }
  // Abstand der Fenster (Welteinheiten) an den Waenden laengs x bzw. z, rund 4,2 m; 0 = Raum ohne Fenster (Modellanlage). Wand 0 (Tuer) hat keine.
  const VF_U3_FENSTER_CM = 420;
  function vfU3FensterTakt(R) { return R.anz ? [R.max[0] - R.min[0], R.max[2] - R.min[2]].map((l) => l / Math.max(2, Math.floor(l / TRACK_UNITS_PER_CM / VF_U3_FENSTER_CM + 0.5))) : [0, 0]; }
  // GLSL fuer Boden und Bahn: zimmerIn = was die Spiegelung sieht (we: Weichheit laengs und in der Hoehe), sonneZ = Sonne durch die Scheiben.
  // lampe false: am Tag brennt die Deckenlampe nicht, die leichten Stufen lassen ihren Teil dann weg.
  function vfU3ZimmerGlsl(lampe = true) {
    const cm = TRACK_UNITS_PER_CM, F = VF_FENSTER, f = (x) => (x * cm).toFixed(3);
    return 'uniform vec3 rMin; uniform vec3 rMax; uniform vec2 fenP; uniform vec3 fenF; uniform vec3 solF; uniform vec3 lamF; uniform vec3 deckF;'
      + 'float kast(float d, float h, float w){ return smoothstep(-w, w, d + h) - smoothstep(-w, w, d - h); }'
      // Anteil Fensterglas um den Wandpunkt H (xw 1: Wand quer zu x); gezaehlt wird das naechste Fenster.
      + 'float glasA(vec3 H, float xw, vec2 we){ float l = mix(fenP.x, fenP.y, xw); if (l < 1.0) return 0.0; float d = abs(mod(mix(H.x - rMin.x, H.z - rMin.z, xw), l) - 0.5 * l);'
      + ' return (kast(d, ' + f(F.b / 2 - F.rahmen) + ', we.x) - kast(d, ' + f(3) + ', we.x)) * kast(H.y - ' + f((F.unten + F.oben) / 2) + ', ' + f((F.oben - F.unten) / 2) + ', we.y); }'
      + 'float sonneZ(vec3 P){ vec3 a = (rMax - P) / SONNE; float t = min(a.x, a.z); return a.y < t ? 0.0 : glasA(P + SONNE * t, step(a.x, a.z), vec2(t * 0.006 + 0.15)); }'
      + 'vec3 zimmerIn(vec3 P, vec3 R, float ra, float nv){ vec3 r = R + vec3(1.3e-4, 0.0, 1.7e-4), m = max((rMax - P) / r, (rMin - P) / r); float tw = min(m.x, m.z), k = ra * ra * 1.15 + 0.012; vec3 H = P + r * tw, de = deckF; vec2 we = tw * vec2(k * clamp(nv * 1.6, 0.30, 1.0), k) + 1.5;'
      + ' float xw = step(m.x, m.z); vec3 wa = mix(horF * (0.52 + 0.48 * smoothstep(' + f(30) + ', ' + f(130) + ', H.y)), fenF, glasA(H, xw, we) * max(xw, step(0.0, r.z)));'
      + (lampe ? ' if (r.y > 0.02) { float ty = (rMax.y - P.y) / r.y, l = length((rMin.xz + rMax.xz) * 0.5 - P.xz - r.xz * ty); de += lamF * (1.0 - smoothstep(' + f(22) + ' - ty * k, ' + f(22) + ' + ty * k + 1.0, l)); }' : '')
      + ' return mix(wa, de, smoothstep(-1.0, 1.0, (H.y - rMax.y) / we.y)); }';
  }

  // ---- Waende und Decke ----
  // Ecke: Ort (3), Wandmass (4): t laengs und y in echten cm, Wandlaenge in cm, Seite (0 bis 3, 4 = Decke mit x und z in cm).
  function vfU3WandDaten(R) {
    const a = [], cm = TRACK_UNITS_PER_CM, x0 = R.min[0], x1 = R.max[0], z0 = R.min[2], z1 = R.max[2], H = R.max[1];
    [[x0, z0, x1, z0], [x1, z0, x1, z1], [x1, z1, x0, z1], [x0, z1, x0, z0]].forEach(([xa, za, xb, zb], s) => {
      const l = Math.hypot(xb - xa, zb - za) / cm, e = (o, y) => a.push(xa + (xb - xa) * o, y * H, za + (zb - za) * o, l * o, y * H / cm, l, s);
      e(0, 0); e(1, 0); e(1, 1); e(0, 0); e(1, 1); e(0, 1);
    });
    const d = (x, z) => a.push(x, H, z, (x - x0) / cm, (z - z0) / cm, (x1 - x0) / cm, 4);
    d(x0, z0); d(x1, z0); d(x1, z1); d(x0, z0); d(x1, z1); d(x0, z1);
    return a;
  }
  // backen: statt der Wand im Raum ein Bild davon (Quality und Performance, 60v4-zimmer-leicht.js), Deckung = 1 - Anteil Fensterglas.
  function vfU3WandProg(gl, backen) {
    const F = VF_FENSTER, f = (x) => x.toFixed(2);
    gl.getExtension('OES_standard_derivatives');
    return vfU3Prog(gl, backen ? 'attribute vec4 q; uniform vec4 von; uniform vec3 mass2; uniform float um; varying vec4 vq; void main(){ gl_Position = vec4((q.w > 3.5 ? q.xy / mass2.xy : vec2((q.x + dot(von, step(abs(vec4(0.0, 1.0, 2.0, 3.0) - q.w), vec4(0.5)))) / um, q.y / mass2.z)) * 2.0 - 1.0, 0.0, 1.0); vq = q; }'
      : 'attribute vec3 p; attribute vec4 q; uniform mat4 m; varying vec3 vw; varying vec4 vq; void main(){ gl_Position = m * vec4(p, 1.0); vw = p; vq = q; }',
      (backen ? '' : 'varying vec3 vw; uniform vec3 aug; ') + 'varying vec4 vq; uniform sampler2D rausch; uniform vec3 fenF; uniform vec3 lamF; uniform vec3 deckF; uniform vec3 masse; uniform float poster;' + vfU3Glsl(gl) + (backen ? '' : vfU3StrahlGlsl())
      + 'float ka(float d, float w){ return clamp(0.5 - d / w, 0.0, 1.0); }'
      + 'vec3 c; float glas_ = 0.0; void auf(vec3 x, float k){ c = mix(c, x, k); glas_ *= 1.0 - k; }'
      + 'void main(){ ' + (backen ? 'vec3 r = vec3(0.0, 0.0, 1.0);' : 'vec3 r = vw - aug; r = normalize(r);') + ' vec2 fw = fwidth(vq.xy) + 0.02; float t = vq.x, y = vq.y, L = vq.z;'
      + ' vec4 g1 = texture2D(rausch, vq.xy * 0.0021), g2 = texture2D(rausch, vq.xy * 0.031), g3 = texture2D(rausch, vq.xy * 0.127); float fein = 1.0 + (g3.b - 0.5) * 0.07 + (g2.b - 0.5) * 0.05 + (g1.r - 0.5) * 0.06;'
      + ' if (vq.w > 3.5) {'
      // Decke: zu den Waenden hin dunkler, vor den Fenstern heller; in der Mitte eine flache Lampe.
      + '  float e = min(min(t, L - t), min(y, masse.y - y)); c = deckF * (1.0 - 0.16 * exp(-e / 30.0) + 0.10 * exp(-e / 160.0)) * mix(1.0, fein, 0.6); vec2 o = vq.xy - masse.xy * 0.5; float l = length(o);'
      + '  c *= 1.0 - 0.20 * exp(-max(l - 22.0, 0.0) / 9.0) * step(22.0, l); c = mix(c, deckF * 1.10 + lamF, ka(l - 22.0, fwidth(l) + 0.05)); c = mix(c, deckF * 0.5, ka(abs(l - 22.4) - 0.5, fwidth(l) + 0.05)); }'
      + ' else { float s = vq.w, ecke = min(t, L - t); c = horF * fein * (1.0 - 0.20 * exp(-ecke / 26.0)) * (1.0 - 0.20 * exp(-y / 22.0)) * (1.0 - 0.12 * exp(-(masse.z - y) / 24.0)) * (0.94 + 0.12 * g1.g);'
      + '  if (poster < 0.5) { float nf = max(2.0, floor(L / ' + VF_U3_FENSTER_CM + '.0 + 0.5)), pe = L / nf, dv = t - 0.5 * L, d = s < 0.5 ? 999.0 : abs(mod(t, pe) - 0.5 * pe), mitte = abs(dv);'
      // Heizkoerper unter dem Fenster: Schatten an der Wand, Rippen, Gitter oben.
      + '   c *= 1.0 - 0.34 * exp(-max(max(d - 56.0, max(8.0 - y, y - 77.0)), 0.0) / 4.0); { float ri = 0.5 + 0.5 * cos(d * 1.9040), un = 1.0 - smoothstep(0.35, 1.1, fw.x); vec3 hk = horF * vec3(1.10, 1.10, 1.09) * (0.98 - 0.20 * (1.0 - ri) * un - 0.10 * (1.0 - un)) * (0.86 + 0.14 * smoothstep(8.0, 70.0, y)); hk *= 1.0 - 0.45 * ka(abs(y - 73.6) - 0.35, fw.y); c = mix(c, hk, ka(max(d - 56.0, max(12.0 - y, y - 76.0)), fw.x + fw.y)); }'
      // Fensterbank, Rahmen, Scheibe mit Blick nach draussen (Hecke und Baeume unten, Himmel oben, ueberstrahlt).
      + '   c *= 1.0 - 0.30 * ka(max(d - 70.0, max(84.0 - y, y - ' + f(F.unten - 7) + ')), fw.x + fw.y + 2.0); float ra = max(d - ' + f(F.b / 2) + ', max(' + f(F.unten - 5) + ' - y, y - ' + f(F.oben + 5) + ')); c *= 1.0 - 0.22 * exp(-max(ra, 0.0) / 3.0);'
      + '   vec3 fr = horF * vec3(0.98, 0.98, 0.99) * (0.90 + 0.20 * smoothstep(-5.0, 0.0, ra)); c = mix(c, fr, ka(ra, fw.x + fw.y));'
      + '   float gx = max(max(d - ' + f(F.b / 2 - F.rahmen) + ', 3.0 - d), max(' + f(F.unten) + ' - y, y - ' + f(F.oben) + ')), az = atan(r.x, r.z), hk2 = 0.03 + 0.17 * texture2D(rausch, vec2(az * 0.62, 0.21)).r + 0.04 * texture2D(rausch, vec2(az * 3.1, 0.47)).b;'
      + '   vec3 dr = mix(fenF * vec3(0.27, 0.31, 0.19) * (0.7 + 0.6 * texture2D(rausch, vec2(az * 2.3, r.y * 3.0)).b), fenF * mix(vec3(1.06, 1.02, 0.96), vec3(0.82, 0.93, 1.06), clamp(r.y * 1.4, 0.0, 1.0)), smoothstep(hk2 - 0.03, hk2 + 0.05, r.y)); ' + (backen ? 'glas_ = ka(gx, fw.x + fw.y);' : 'c = mix(c, dr, ka(gx, fw.x + fw.y));')
      + '   auf(horF * mix(0.72, 1.22, smoothstep(' + f(F.unten - 9) + ', ' + f(F.unten - 5.5) + ', y)), ka(max(d - 68.0, max(' + f(F.unten - 9) + ' - y, y - ' + f(F.unten - 5) + ')), fw.x + fw.y));'
      // Vorhaenge links und rechts, vom Fenster her durchleuchtet; Stange darueber.
      + '   float vd = d - 78.0, fa = d * 0.52 + 1.5 * g1.r + 0.8 * sin(d * 0.137 + 2.0 * s), fo = 0.5 + 0.5 * sin(fa), vu = 1.0 - smoothstep(1.2, 5.0, fw.x); fo = mix(0.55, fo * fo * (3.0 - 2.0 * fo), vu); vec3 vh = (horF * (0.60 + 0.46 * fo) + fenF * 0.055 * (0.35 + 0.65 * fo) * (1.0 - smoothstep(56.0, 100.0, d))) * vec3(0.96, 0.94, 0.90) * (0.94 + 0.12 * g3.a);'
      + '   float vr = max(abs(vd) - 19.0 - 0.5 * sin(y * 0.02 + s), max(5.0 - y, y - 235.0)); c *= 1.0 - 0.26 * exp(-max(vr, 0.0) / 4.0); auf(vh, ka(vr, fw.x + fw.y)); auf(horF * 0.22, ka(max(d - 106.0, abs(y - 236.5) - 1.2), fw.x + fw.y));'
      // Tuer auf der ersten Wand: Zarge, Blatt mit zwei Fuellungen, Druecker.
      + '   if (s < 0.5) { float zr = max(mitte - 53.0, y - 213.0), bl = max(mitte - 45.0, y - 205.0), f1 = max(mitte - 31.0, abs(y - 150.0) - 40.0), f2 = max(mitte - 31.0, abs(y - 53.0) - 33.0), fu = min(abs(f1 + 1.0), abs(f2 + 1.0));'
      + '    c *= 1.0 - 0.24 * exp(-max(zr, 0.0) / 3.0); c = mix(c, horF * vec3(1.13, 1.12, 1.10), ka(zr, fw.x + fw.y)); vec3 tu = horF * vec3(1.08, 1.07, 1.05) * (0.93 + 0.07 * smoothstep(0.0, 200.0, y)) * (1.0 - 0.22 * ka(fu - 1.0, fw.x + fw.y + 0.6)); c = mix(c, tu, ka(bl, fw.x + fw.y)); c *= 1.0 - 0.6 * ka(abs(bl) - 0.35, fw.x + fw.y);'
      + '    c = mix(c, horF * mix(0.45, 1.5, g2.a), ka(max(abs(dv - 34.0) - 6.0, abs(y - 104.0) - 1.2), fw.x + fw.y)); }'
      // Bilder zwischen den Fenstern der anderen Waende.
      + '   else { vec2 b = vec2(44.0, 31.0); float ix = floor(t / pe + 0.5), db = abs(t - ix * pe) + 999.0 * step(0.5, abs(mod(ix, 2.0) - 1.0)) + 999.0 * step(ix, 0.5) + 999.0 * step(nf - 0.5, ix), bi = max(db - b.x, abs(y - 156.0) - b.y); c *= 1.0 - 0.30 * exp(-max(max(db - b.x, abs(y - 154.0) - b.y), 0.0) / 3.5); vec4 m1 = texture2D(rausch, vq.xy * vec2(0.0042, 0.0061) + s * 0.31), m2 = texture2D(rausch, vq.xy * vec2(0.013, 0.021) + s * 0.17);'
      + '    vec3 mo = mix(mix(vec3(0.10, 0.17, 0.24), vec3(0.62, 0.55, 0.42), smoothstep(0.35, 0.62, m1.r + 0.004 * (y - 156.0))), vec3(0.52, 0.22, 0.12), smoothstep(0.58, 0.66, m1.g) * 0.8) * (0.75 + 0.5 * m2.b); c = mix(c, horF * 0.10, ka(bi, fw.x + fw.y)); c = mix(c, horF * 1.12, ka(bi + 2.0, fw.x + fw.y)); c = mix(c, horF * mo, ka(bi + 9.0, fw.x + fw.y)); } }'
      // Sockelleiste mit Lichtkante, dunkle Fuge zum Boden.
      + '  if (poster < 0.5 && !(s < 0.5 && abs(t - 0.5 * L) < 53.0)) { c = mix(c, horF * vec3(1.08, 1.07, 1.05) * (0.84 + 0.16 * smoothstep(0.0, 8.0, y)), ka(y - 9.0, fw.y)); c *= 1.0 - 0.35 * ka(abs(y - 9.4) - 0.5, fw.y + 0.2); c *= 1.0 - 0.7 * ka(y - 0.4, fw.y); }'
      + ' }' + (backen ? ' gl_FragColor = vec4(raus(c), 1.0 - glas_); }' : ' vec3 N = vq.w > 3.5 ? vec3(0.0, -1.0, 0.0) : vq.w < 0.5 ? vec3(0.0, 0.0, 1.0) : vq.w < 1.5 ? vec3(-1.0, 0.0, 0.0) : vq.w < 2.5 ? vec3(0.0, 0.0, -1.0) : vec3(1.0, 0.0, 0.0);'
      + ' c += c * strahl(vw, N, 0.05) * 1.6 / max(horF.g, 0.05); gl_FragColor = vec4(raus(c), 1.0); }'), '#extension GL_OES_standard_derivatives : enable' + String.fromCharCode(10));
  }
  // Moebel an den Waenden (Kaesten in Eckfarben, vfU3FarbProg): Regal mit Buechern, Kommode, Sofas, Sessel, Kuebel fuer die Pflanzen. Masse in cm.
  function vfU3Moebel(R) {
    const a = [], cm = TRACK_UNITS_PER_CM, x0 = R.min[0], x1 = R.max[0], z0 = R.min[2], z1 = R.max[2], rnd = vfZufall(4242), T = vfU3FensterTakt(R).map((x) => x / cm);
    const anf = [], leicht = vfU3Leicht();
    const fertig = () => { const o = []; for (let i = anf.length - 1; i >= 0; i--) { const e = i + 1 < anf.length ? anf[i + 1] : a.length; for (let j = anf[i]; j < e; j++) o.push(a[j]); } return o; };   // v2.0.14: zuletzt gebaute Kaesten (vorn: Buecher, Kissen) zuerst zeichnen, dann faellt Verdecktes weg
    const S = [[x0, z0, 1, 0, 0, 1], [x1, z0, 0, 1, -1, 0], [x1, z1, -1, 0, 0, -1], [x0, z1, 0, -1, 1, 0]], len = [x1 - x0, z1 - z0, x1 - x0, z1 - z0].map((l) => l / cm);
    // Kasten an Wand s: laengs t0..t1, vor der Wand d0..d1, hoch y0..y1; seiten: 1 linke und 2 rechte Flanke zeichnen.
    const kiste = (s, t0, t1, d0, d1, y0, y1, f, seiten = 3) => {
      anf.push(a.length);
      const [px, pz, ux, uz, nx, nz] = S[s], P = (t, d, y) => [px + (ux * t + nx * d) * cm, y * cm, pz + (uz * t + nz * d) * cm];
      const v = (p, q, r, o) => { for (const e of [p, q, r, p, r, o]) a.push(e[0], e[1], e[2], f[0], f[1], f[2]); };
      v(P(t0, d1, y0), P(t1, d1, y0), P(t1, d1, y1), P(t0, d1, y1)); v(P(t0, d0, y1), P(t1, d0, y1), P(t1, d1, y1), P(t0, d1, y1));
      if (seiten & 1) v(P(t0, d0, y0), P(t0, d1, y0), P(t0, d1, y1), P(t0, d0, y1));
      if (seiten & 2) v(P(t1, d0, y0), P(t1, d1, y0), P(t1, d1, y1), P(t1, d0, y1));
    };
    const eiche = [0.56, 0.42, 0.29], weiss = [0.86, 0.85, 0.82], dunkel = [0.13, 0.12, 0.12], stoff = [[0.42, 0.44, 0.46], [0.50, 0.46, 0.40], [0.30, 0.37, 0.42]];
    // Regal: Rueckwand, Seiten, Boeden, Buecher in Gruppen mit Luecken. Leichte Stufen: Flanken nur an den Luecken (rund 500 Buecher kosteten dort 0,4 ms).
    const regal = (s, m, b, h) => {
      const l = m - b / 2, r = m + b / 2, n = Math.round(h / 36);
      kiste(s, l, r, 0, 1.5, 0, h, [0.62, 0.60, 0.56]); kiste(s, l, l + 2.5, 1.5, 30, 0, h, weiss); kiste(s, r - 2.5, r, 1.5, 30, 0, h, weiss);
      for (let i = 0; i <= n; i++) kiste(s, l + 2.5, r - 2.5, 1.5, 30, Math.max(0, i * h / n - 2.5), i * h / n, weiss);
      for (let i = 0; i < n; i++) {
        const B = [];
        for (let t = l + 4; t < r - 9;) {
          if (rnd() < 0.10) { t += 8 + rnd() * 22; continue; }
          const w = 1.8 + rnd() * 3.4, q = rnd(), g = 0.25 + rnd() * 0.5, f = q < 0.30 ? [g, g * 0.95, g * 0.88] : q < 0.48 ? [0.36 * g + 0.2, 0.17, 0.15] : q < 0.66 ? [0.16, 0.22 + 0.16 * g, 0.31 + 0.16 * g] : q < 0.80 ? [0.20, 0.29 + 0.10 * g, 0.22] : [0.62, 0.40 * g + 0.30, 0.32];
          B.push([t, Math.min(r - 3, t + w), 22 + rnd() * 4, i * h / n + 19 + rnd() * 11, f]); t += w + 0.2;
        }
        B.forEach((b, j) => kiste(s, b[0], b[1], 4, b[2], i * h / n, b[3], b[4], !leicht ? 3 : (j && b[0] - B[j - 1][1] < 1 ? 0 : 1) + (j + 1 < B.length && B[j + 1][0] - b[1] < 1 ? 0 : 2)));
      }
    };
    const kommode = (s, m, b) => {
      kiste(s, m - b / 2, m + b / 2, 1, 44, 14, 74, weiss); kiste(s, m - b / 2 - 1.5, m + b / 2 + 1.5, 0, 46, 74, 77, eiche);
      for (const x of [-1, 1]) for (const d of [5, 40]) kiste(s, m + x * (b / 2 - 6) - 2, m + x * (b / 2 - 6) + 2, d - 2, d + 2, 0, 14, eiche);
      for (let i = 1; i < 3; i++) kiste(s, m - b / 2 + b * i / 3 - 0.3, m - b / 2 + b * i / 3 + 0.3, 44, 44.2, 16, 72, [0.30, 0.29, 0.28]);
      kiste(s, m - b / 2 + 2, m + b / 2 - 2, 44, 44.2, 44.6, 45.2, [0.30, 0.29, 0.28]);
      kiste(s, m - b * 0.36, m - b * 0.36 + 13, 14, 27, 77, 101, [0.24, 0.36, 0.40]); kiste(s, m + b * 0.20, m + b * 0.20 + 30, 12, 34, 77, 81, [0.52, 0.20, 0.15]); kiste(s, m + b * 0.21, m + b * 0.20 + 27, 13, 33, 81, 84.5, [0.80, 0.76, 0.66]);
    };
    const sofa = (s, m, b, f) => {
      const k = (x) => f.map((y) => Math.min(1, y * x)), n = Math.max(1, Math.round((b - 40) / 75)), w = (b - 40) / n;
      kiste(s, m - b / 2, m + b / 2, 8, 92, 9, 30, k(0.92)); kiste(s, m - b / 2, m + b / 2, 6, 26, 9, 78, k(0.96));
      for (const x of [-1, 1]) kiste(s, m + x * (b / 2 - 10) - 10, m + x * (b / 2 - 10) + 10, 8, 94, 9, 58, k(1.0));
      for (let i = 0; i < n; i++) { const l = m - b / 2 + 20 + i * w; kiste(s, l + 0.8, l + w - 0.8, 28, 95, 30, 45, k(1.08)); kiste(s, l + 1.5, l + w - 1.5, 24, 42, 45, 82, k(1.04)); }
      if (n > 1) { kiste(s, m - b / 2 + 24, m - b / 2 + 66, 42, 54, 45, 82, [0.70, 0.52, 0.24]); kiste(s, m + b / 2 - 64, m + b / 2 - 24, 42, 53, 45, 80, [0.74, 0.71, 0.64]); }
      for (const x of [-1, 1]) kiste(s, m + x * (b / 2 - 9) - 2.5, m + x * (b / 2 - 9) + 2.5, 82, 87, 0, 9, dunkel);
    };
    if (!R.anz) return a;   // Modellanlage: vor den Waldpostern steht nichts
    regal(0, len[0] * 0.5 + 210, 240, 216); regal(0, len[0] * 0.5 + 460, 160, 216); kommode(0, len[0] * 0.5 - 260, 190); sofa(0, len[0] * 0.5 - 560, 210, stoff[1]);
    // An den Fensterwaenden steht etwas zwischen den Vorhaengen (unter jedem zweiten Bild).
    for (let s = 1; s < 4; s++) { const pe = T[s % 2 ? 1 : 0], n = Math.round(len[s] / pe); for (let i = 1; i < n; i++) { const m = i * pe, q = (i + s) % 4; if (q === 0) sofa(s, m, Math.min(200, pe - 220), stoff[s % 3]); else if (q === 1) kommode(s, m, Math.min(170, pe - 230)); else if (q === 2) sofa(s, m, 96, stoff[(s + 1) % 3]); } }
    for (const [s, t] of vfU3Pflanzen(R)) { const f = [0.80, 0.78, 0.74]; kiste(s, t - 19, t + 19, 21, 59, 0, 36, f); kiste(s, t - 17, t + 17, 23, 57, 35, 36.3, [0.16, 0.12, 0.09]); }
    return fertig();
  }
  // Zimmerpflanzen in den Ecken: [Wand, Ort laengs in cm]; die Pflanze selbst ist ein Fotobusch (vfU3BaumListe, 60r-ultra-natur.js).
  function vfU3Pflanzen(R) { const cm = TRACK_UNITS_PER_CM, l = [(R.max[0] - R.min[0]) / cm, (R.max[2] - R.min[2]) / cm]; return R.anz ? [[0, 62], [0, l[0] - 62], [2, 62], [2, l[0] - 62]] : []; }
  function vfU3PflanzenOrte(R) { const cm = TRACK_UNITS_PER_CM; return vfU3Pflanzen(R).map(([s, t]) => s === 0 ? [R.min[0] + t * cm, R.min[2] + 40 * cm] : [R.max[0] - t * cm, R.max[2] - 40 * cm]); }
  // Waende und Decke zeichnen; false = kein Zimmer oder Shader nicht uebersetzt (dann die bisherigen Waende).
  function vfU3ZimmerMalen(gl, pv, auge) {
    const R = VF.u3 && VF.u3P ? vfU3Raum() : null, U = VF.u3P;
    if (!R || VF.u3WandAus) return false;
    if (!U.moebel) U.moebel = vfPuffer(gl, vfU3Moebel(R));
    const moebel = () => { if (U.moebel.n) vfU3FarbeMalen(gl, pv, auge, U.moebel, 0); };
    if (vfU3Leicht() && VF.u3WandBild && !VF.u3WandBildAus) { moebel(); if (vfU3WandBildMalen(gl, pv, auge)) { gl.useProgram(VF.prog); return true; } }   // 60v4-zimmer-leicht.js
    if (!U.wand) {
      try { const P = vfU3WandProg(gl), D = vfU3WandDaten(R), b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.STATIC_DRAW); U.wand = { P, b, n: D.length / 7 }; } catch (e) { VF.u3WandAus = true; log('Virtuell: neue Waende aus: ' + String(e && e.message || e).slice(0, 300), 'warn'); return false; }
    }
    moebel();
    const W = U.wand, P = W.P, u = P.u, cm = TRACK_UNITS_PER_CM;
    for (let i = 0; i < 16; i++) P.f16[i] = pv[i];
    gl.useProgram(P.p); gl.uniformMatrix4fv(u.m, false, P.f16); gl.uniform3f(u.aug, auge[0], auge[1], auge[2]);
    vfU3LichtSetzen(gl, u);
    if (u.masse) gl.uniform3f(u.masse, (R.max[0] - R.min[0]) / cm, (R.max[2] - R.min[2]) / cm, R.max[1] / cm);
    if (u.poster) gl.uniform1f(u.poster, R.anz ? 0 : 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, U.T.rausch); if (u.rausch) gl.uniform1i(u.rausch, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, W.b); gl.enableVertexAttribArray(P.a.p); gl.enableVertexAttribArray(P.a.q);
    gl.vertexAttribPointer(P.a.p, 3, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(P.a.q, 4, gl.FLOAT, false, 28, 12);
    gl.drawArrays(gl.TRIANGLES, 0, auge[1] < R.max[1] ? W.n : W.n - 6);   // Decke nur von unten
    gl.disableVertexAttribArray(P.a.p); gl.disableVertexAttribArray(P.a.q);
    gl.useProgram(VF.prog);
    return true;
  }
