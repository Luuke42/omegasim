  // ==== RALLYE UND STRECKENBAUTEN (nur Ultra): STRASSE, GELAENDE, BAEUME, FELSEN, PLANKEN IM SELBEN LICHT ====
  // BESTELLT (22.12.2026): "Mach die Grafik im Ulta-Modus fotorealistisch. Es sollte trotzdem noch flüssig laufen."
  //
  // Die Etappe (60d4-rallye.js) liefert Dreiecke mit Belag, Spurrillen, Schnee und Hangneigung je Ecke. Hier wird daraus ein Bild wie auf den
  // anderen Strecken: gebackener Splitt, Kies und Rasen (60q-ultra-werkstoff.js), Erde, Schnee, Eis und Matsch als Formel, Fels an steilen
  // Boeschungen, Baumschatten aus der Bodenkarte, Fotobaeume (60r-ultra-natur.js). Kompiliert etwas nicht, zeichnet die Rallye wie bisher.

  // Farben (linear) der losen Belaege.
  const VF_U3_RALLYE = {
    schotter: [0.318, 0.268, 0.200], erde: [0.215, 0.143, 0.085], matsch: [0.112, 0.075, 0.045], schnee: [0.845, 0.872, 0.905], fest: [0.70, 0.745, 0.80],
    wiese: { a: [0.086, 0.120, 0.036], b: [0.170, 0.160, 0.070], erde: 0.60 },
  };
  function vfU3RallyeProg(gl) {
    const K = vfU3FlaechenKopf(gl), n3 = (v) => 'vec3(' + v.map((x) => x.toFixed(4)).join(', ') + ')', C = VF_U3_RALLYE;
    const vs = 'attribute vec3 p; attribute vec2 uv; attribute vec3 n; attribute vec3 c; attribute vec2 sp; attribute vec4 mt; attribute vec2 tg; uniform mat4 m; uniform mat4 schM; varying vec2 vuv; varying vec3 vc; varying vec3 vw; varying vec3 vsp; varying vec3 vn; varying vec4 vm; varying vec2 vs_;'
      + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vc = c; vw = p; vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5; vn = n; vm = mt; vs_ = sp + tg * 0.0; }';
    const fs = K.gem + VF_U3_WIESE_GLSL + 'varying vec3 vn; varying vec4 vm; varying vec2 vs_; uniform sampler2D korn; uniform sampler2D kies; uniform sampler2D gras; uniform sampler2D eis; uniform samplerCube umwU; uniform float umwAn; uniform float maske; uniform float nass; uniform float uLandMode; uniform vec2 art; uniform vec3 mittel; uniform vec3 uBiomeGrass; uniform vec3 uBiomeRock; uniform vec3 uBiomeRoadTint; uniform vec3 uBiomeFog;'
      + 'vec3 spiegel(vec3 r, float ra){ if (umwAn < 0.5) return mix(horF, himF, clamp(r.y * 1.4, 0.0, 1.0)); vec3 h = vonBild(' + (K.lod ? 'textureCubeLodEXT(umwU, r, clamp(log2(ra * ra * 330.0), 0.0, 6.0))' : 'textureCube(umwU, r, 3.0)') + '.rgb); return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))), h, 0.7); }'
      // Ein Belag: 0 Asphalt, 1 Schotter, 2 Erde, 3 Schnee, 4 Eis, 5 Matsch. b: Farbe, Rauheit, Hoehe, Neigung, Grundglanz, Spiegelanteil, Schnee.
      + 'vec3 bA; float bR; float bH; vec2 bN; float bF; float bM; float bS;'
      + 'void belag(float id, vec2 P, vec2 R, float w, float rut, vec4 r1, vec4 r2, vec4 r3){ bF = 0.030; bM = 0.0; bS = 0.0;'
      + ' if (id < 0.5) { vec4 a1 = texture2D(korn, P * 0.31, -0.8), a2 = texture2D(korn, R * 0.077, -0.8); bA = vec3(0.120, 0.118, 0.115) * (a1.r * 0.72 + a2.r * 0.38) * (0.68 + 0.42 * r1.r + 0.32 * r3.g) * (1.0 - 0.10 * rut); bR = a1.a; bN = (a1.gb - 0.5) * 0.9 * exp(-w * 0.03) + (a2.gb - 0.5) * 0.15; bH = a1.r; bF = 0.035; }'
      + ' else if (id < 1.5) { vec4 k1 = texture2D(kies, P * 0.44, -0.7), k2 = texture2D(kies, R * 0.142 + 0.37, -0.7); float g = texture2D(rausch, P * 0.61, -0.8).a, lo = clamp(0.60 - 0.62 * rut + 0.9 * (r2.b - 0.5), 0.0, 1.0), fe = smoothstep(30.0, 200.0, w);'
      + '  vec3 st = mix(vec3(0.250, 0.226, 0.190), vec3(0.455, 0.425, 0.375), k1.r) * mix(vec3(1.0), vec3(1.08, 0.98, 0.86), k1.g) * mix(0.46 + 0.88 * k1.b, 0.95, fe); float m1 = smoothstep(0.76 - 0.46 * lo, 0.92 - 0.36 * lo, k1.a);'
      + '  bA = mix(' + n3(C.schotter) + ' * (0.56 + 0.42 * g + 0.44 * r2.b) * (0.80 + 0.40 * r1.g), st, m1); float m2 = smoothstep(0.88, 0.95, k2.a) * step(0.60, k2.g) * lo; bA = mix(bA, mix(vec3(0.23, 0.205, 0.17), vec3(0.47, 0.44, 0.39), k2.r) * mix(0.46 + 0.88 * k2.b, 0.95, fe), m2);'
      + '  bA *= 1.0 - 0.12 * rut; bR = 0.92; bH = max(m1 * k1.a, m2); bN = (r2.rg - 0.5) * 0.24; }'
      + ' else if (id < 2.5) { float g = texture2D(rausch, P * 0.74, -0.8).a, g2 = texture2D(rausch, R * 0.26, -0.6).a; vec4 k1 = texture2D(kies, R * 0.36, -0.7); bA = ' + n3(C.erde) + ' * (0.48 + 0.36 * g + 0.34 * g2 + 0.38 * r2.b) * (0.82 + 0.36 * r1.g) * (1.0 - 0.16 * rut);'
      + '  float m1 = smoothstep(0.86, 0.94, k1.a) * step(0.58, k1.g) * (1.0 - 0.7 * rut); bA = mix(bA, mix(vec3(0.22, 0.18, 0.14), vec3(0.42, 0.37, 0.31), k1.r) * (0.46 + 0.88 * k1.b), m1); bR = 0.94; bH = g2; bN = (r2.rg - 0.5) * 0.30 + (vec2(g, g2) - 0.5) * 0.14 * exp(-w * 0.02); }'
      + ' else if (id < 3.5) { float g = texture2D(rausch, P * 0.52, -0.8).a, g2 = texture2D(rausch, R * 0.19, -0.6).a; float f = clamp(rut * 0.85 + 0.25 * (r2.g - 0.5), 0.0, 1.0); bA = mix(' + n3(C.schnee) + ' * (0.92 + 0.08 * g), ' + n3(C.fest) + ' * (0.80 + 0.22 * g2 + 0.10 * g), f); bR = mix(0.72, 0.44, f); bH = 0.5 + 0.3 * g2; bN = (r2.rg - 0.5) * 0.30 + (vec2(g2, g) - 0.5) * 0.16 * exp(-w * 0.02); bS = 1.0 - 0.4 * f; }'
      + ' else if (id < 4.5) { float ri = texture2D(eis, P * 0.115).r, re = max(0.62 * smoothstep(0.60, 0.95, ri), 0.75 * smoothstep(0.50, 0.74, r2.b * 0.7 + r1.b * 0.3)) * (1.0 - 0.45 * rut); bA = mix(vec3(0.150, 0.215, 0.262), vec3(0.74, 0.79, 0.84), re); bR = mix(0.09, 0.55, re); bH = 0.4; bN = (r2.rg - 0.5) * 0.05; bF = 0.028; bM = 0.75 * (1.0 - re); bS = 0.6 * re; }'
      + ' else { float g = texture2D(rausch, P * 0.66, -0.8).a, g2 = texture2D(rausch, R * 0.23, -0.6).a, pf = smoothstep(0.50, 0.62, r2.g * 0.62 + 0.22 * rut + 0.24 * r1.r); bA = ' + n3(C.matsch) + ' * (0.60 + 0.40 * g + 0.46 * g2) * mix(1.0, 0.55, pf); bR = mix(0.58 + 0.2 * g, 0.06, pf); bH = g2 * (1.0 - pf); bN = ((r2.rg - 0.5) * 0.36 + (vec2(g, g2) - 0.5) * 0.18 * exp(-w * 0.02)) * (1.0 - pf); bF = 0.026; bM = 0.8 * pf; } }'
      + 'void main(){ vec3 V = auge - vw; float w = length(V); V /= w; vec2 P = vw.xz, R = vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829); vec4 r1 = texture2D(rausch, P * 0.0123), r2 = texture2D(rausch, P * 0.171 + 0.31), r3 = texture2D(rausch, P * 0.0031 + 0.17);'
      + ' vec3 Ng = normalize(vn), k = karte(vw, 0.0); bool land = uLandMode > 0.5; float hang = 1.0 - clamp(Ng.y, 0.0, 1.0), str = land ? 0.0 : clamp(vm.x, 0.0, 1.0), sw = clamp(land ? vm.y : vm.w, 0.0, 1.0), mu = land ? clamp(vm.w, 0.70, 1.0) : clamp(vc.g, 0.14, 1.05), tunSun = land ? 1.0 : smoothstep(0.22, 0.68, vc.g), fordW = land ? 0.0 : clamp(vs_.x - 1.0, 0.0, 1.0);'
      + ' vec3 al = vec3(0.2); float ra = 0.92, f0 = 0.03, mk = 0.0, sn = 0.0, hal = 0.0; vec2 nd = vec2(0.0); float e = land ? 0.0 : smoothstep(0.26, 0.66, str + (r2.b - 0.5) * 0.62 + (r2.a - 0.5) * 0.16);'
      // Gelaende: Wiese (wie an den anderen Strecken), an der Strasse und am Hang Erde, steil Fels, darueber Schnee.
      + ' if (e < 0.995) { float er, felsig = land ? step(1.5, vm.x) : 0.0, hk = hang + (r2.r - 0.5) * 0.11 + (r1.g - 0.5) * 0.07; vec3 to = wiese(P, clamp(max(k.b, smoothstep(0.02, 0.42, str)), 0.0, 1.0), er);'
      + '  vec4 g1 = texture2D(gras, P * ' + (1 / VF_U3_GRAS.kachel).toFixed(5) + ', -1.0), g2 = texture2D(gras, R * ' + (0.37 / VF_U3_GRAS.kachel).toFixed(5) + ', -0.8); vec3 q1 = g1.rgb / mittel; float s1 = dot(q1, vec3(0.3, 0.6, 0.1)), s2 = dot(g2.rgb / mittel, vec3(0.3, 0.6, 0.1)), st = mix(s1, sqrt(max(s1 * s2, 0.0)), 0.45);'
      + '  vec3 gr = to * uBiomeGrass * pow(max(st, 0.02), 1.25) * mix(vec3(1.0), clamp(q1 / max(s1, 0.05), 0.6, 1.5), 0.55); vec2 so2 = vec2(0.8137, 0.5812); float b1 = texture2D(rausch, P * 0.045).b - texture2D(rausch, P * 0.045 + so2 * 0.014).b, b2 = texture2D(rausch, R * 0.140).b - texture2D(rausch, R * 0.140 + vec2(0.350, 0.937) * 0.014).b;'
      + '  gr *= 1.0 + clamp(b1 * 3.2 + b2 * 2.6, -0.45, 0.45); float g3 = texture2D(rausch, P * 0.62, -0.8).a, g4 = texture2D(rausch, R * 0.23, -0.8).a; vec3 erd = ERDE * mix(vec3(1.0), uBiomeRock, 0.45) * (0.52 + 0.42 * g3 + 0.34 * g4 + 0.22 * s2);'
      + '  er = max(clamp(er * (1.25 - 0.8 * g1.a), 0.0, 1.0), smoothstep(0.055, 0.130, hk) * (1.05 - 0.5 * g1.a)); al = mix(gr, erd, clamp(er, 0.0, 1.0));'
      // Fels: Schichten entlang der Hoehe, Risse, oben Moos.
      + '  float fm = max(felsig, smoothstep(0.185, 0.285, hk)); if (fm > 0.01) { vec2 F1 = vec2((P.x + P.y) * 0.031, vw.y * 0.115), F2 = vec2((P.x - P.y) * 0.16, vw.y * 0.52 + P.x * 0.07); vec4 f1 = texture2D(rausch, F1, -0.8), f2 = texture2D(rausch, F2 + 0.3, -0.8); float ri = 1.0 - smoothstep(0.0, 0.055, abs(f1.b - 0.5)) * 1.0;'
      + '   vec3 fe = mix(vec3(0.128, 0.120, 0.108), vec3(0.300, 0.283, 0.252), clamp(f1.b * 0.8 + f2.b * 0.4 - 0.1, 0.0, 1.0)) * uBiomeRock * (0.62 + 0.55 * f2.a) * (1.0 - 0.55 * ri); fe = mix(fe, gr * 0.8, smoothstep(0.80, 0.97, Ng.y + (r2.g - 0.5) * 0.4) * 0.7); al = mix(al, fe, fm); nd += (vec2(f2.b, f1.g) - 0.5) * 0.7 * fm; er = mix(er, 1.0, fm); }'
      + '  hal = 1.0 - clamp(er, 0.0, 1.0); if (sw > 0.01) { float sM = smoothstep(0.34, 0.60, sw * 1.12 - max(hang - 0.10, 0.0) * 1.5 + (r2.b - 0.5) * 0.34 + (r1.r - 0.5) * 0.16 - 0.10 * g1.a * (1.0 - sw)); al = mix(al, ' + n3(C.schnee) + ' * (0.93 + 0.07 * g3), sM); ra = mix(ra, 0.72, sM); sn = sM; hal *= 1.0 - sM; nd = mix(nd, (r2.rg - 0.5) * 0.26 + (vec2(g4, g3) - 0.5) * 0.12 * exp(-w * 0.02), sM); } }'
      // Strasse: einer von zwei Belaegen, dazwischen ein unruhiger Uebergang; Radspuren laengs.
      + ' if (e > 0.005) { float tr = texture2D(rausch, vec2(vuv.x * 1.35, vuv.y * 0.035)).b, rut = clamp(vm.z + (tr - 0.5) * 1.5 * str, 0.0, 1.0), bT = clamp(vm.y, 0.0, 1.0); belag(art.x, P, R, w, rut, r1, r2, r3); vec3 a = bA; float r = bR, h = bH, f = bF, q = bM, s = bS; vec2 d = bN;'
      + '  if (abs(art.x - art.y) > 0.5 && bT > 0.003) { belag(art.y, P, R, w, rut, r1, r2, r3); float x = smoothstep(0.36, 0.64, bT + (r2.r - 0.5) * 0.62 + (bH - h) * 0.22); a = mix(a, bA, x); r = mix(r, bR, x); f = mix(f, bF, x); q = mix(q, bM, x); s = mix(s, bS, x); d = mix(d, bN, x); }'
      + '  a *= uBiomeRoadTint;'
      + '  float li = smoothstep(0.925, 0.962, vs_.y) * smoothstep(0.30, 0.52, h) * (0.55 + 0.45 * r2.r); a = mix(a, vec3(0.62, 0.61, 0.57), li * 0.85); al = mix(al, a, e); ra = mix(ra, r, e); f0 = mix(f0, f, e); mk = q * e; sn = mix(sn, s, e); nd = mix(nd, d, e); hal *= 1.0 - e; }'
      // Naesse (Regen + Furt-Spritzwasser): dunkler, glatt, Pfuetzen in den Spuren; nie auf Schnee.
      + ' float nEff = max(nass, fordW);'
      + ' if (nEff > 0.0) { float n = nEff * (1.0 - sn), pf = smoothstep(0.52 - 0.22 * fordW, 0.68 - 0.16 * fordW, texture2D(rausch, P * 0.031 + 0.13).r + 0.10 * r2.r + 0.10 * vm.z * str) * n * (0.25 + 0.75 * str); al *= mix(1.0, 0.58, n * (0.4 + 0.6 * e)); ra = mix(mix(ra, ra * 0.58, n), 0.05, pf); nd *= 1.0 - 0.5 * n - 0.5 * pf; mk = max(mk, n * (0.15 * e + 0.75 * pf)); }'
      + ' vec3 N = normalize(Ng + vec3(nd.x, 0.0, nd.y) * max(Ng.y, 0.2)); ra = clamp(sqrt(ra * ra + min(w * 0.0006, 0.10)), 0.05, 1.0); float nv = max(dot(N, V), 0.03), nr = dot(N, SONNE), nl = mix(max(nr, 0.0), clamp((nr + 0.28) / 1.28, 0.0, 1.0), 0.55 * sn);'
      + ' float ao = unterAuto(vw), so = k.r * (1.0 - autoSchatten(vsp)) * tunSun; vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0); lampen(vw, N, V, nv, ra, f0); float fl = pow(1.0 - max(V.y, 0.0), 4.0) * hal, gegen = pow(max(dot(-V, SONNE), 0.0), 3.0) * hal; al = mix(al, vec3(al.g) * vec3(1.02, 1.0, 0.66), 0.34 * fl);'
      + ' vec3 di = al * (sonF * (nl * so * (1.0 + 0.2 * fl)) + himF * ((0.55 + 0.45 * N.y) * k.g * ao * mu) + sonF * (0.05 * (1.0 - N.y) * tunSun) + vec3(0.025) * sonF.g * tunSun + lDif + strahl(vw, N, 0.30)) + al * vec3(1.25, 1.30, 0.50) * sonF * (gegen * so * 0.5);'
      + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03); float F = fres(f0, nv, ra) * mix(1.0, 0.35, hal); vec3 sp = spiegel(Q, ra) * (F * mix(0.6, 1.0, k.g) * ao * mu * (1.0 - 0.55 * ra)) + lSpe; sp += sonF * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(max(nr, 0.02), nv, ra), 40.0) * fres(f0, max(dot(H, V), 0.0), 0.0)) * (1.0 - 0.7 * hal);'
      // Schneekristalle glitzern nur nah und in der Sonne.
      + ' if (sn > 0.4 && w < 40.0) { vec2 z = floor(P * 26.0); float kr = fract(sin(dot(z, vec2(127.1, 311.7))) * 43758.5453), g = fract(kr * 57.0 + dot(floor(V * 23.0), vec3(0.37, 0.71, 0.53))); sp += sonF * (step(0.988, kr) * smoothstep(0.90, 1.0, g) * so * 3.0 * (1.0 - w / 40.0)) * smoothstep(0.5, 0.1, length(fract(P * 26.0) - 0.5)); }'
      + ' vec3 c = dunst(di * (1.0 - F) + sp, -V, w); c = mix(c, c * uBiomeFog, clamp(w * 0.0014, 0.0, 0.32)); gl_FragColor = vec4(raus(c), maske > 0.5 ? 1.0 - clamp(mk, 0.0, 1.0) : 1.0); }';
    const P = vfU3Prog(gl, vs, fs, K.kopf), a = P.a, da = (x) => (x === undefined ? -1 : x);
    return { p: P.p, u: P.u, u3: true, qual: false, ap: da(a.p), auv: da(a.uv), an: da(a.n), ac: da(a.c), asp: da(a.sp), amt: da(a.mt), atg: da(a.tg), pv: new Float32Array(16), schM16: new Float32Array(16) };
  }
  // Fuer vfRallyeResInit: neues Programm oder null (dann zeichnet die Rallye wie bisher).
  function vfU3RallyeStart(gl) {
    if (!VF.u3 || !vfU3Bereit(gl)) return null;
    try { return vfU3Leicht() ? vfU3RallyeProgL(gl) : vfU3RallyeProg(gl); } catch (e) { log('Virtuell: neue Rallye-Werkstoffe aus: ' + String(e && e.message || e).slice(0, 300), 'warn'); return null; }
  }
  // Uniforms und Texturen je Bild. Einheiten: 0 Eisrisse, 1 Schatten, 2 Rauschen, 3 Bodenkarte, 4 Splitt, 5 Umgebung, 6 Kies, 7 Rasen.
  function vfU3RallyeBeginn(gl, P, S, auge, pv) {
    const U = VF.u3P, T = U.T, u = P.u;
    for (let i = 0; i < 16; i++) U.pv[i] = pv[i];
    vfU3Beginn(gl, { echt: false }, P, auge);
    const bind = (e, t, n) => { if (!u[n]) return; gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(u[n], e); };
    if (P.leicht) { bind(4, T.gras, 'gras'); P.sa = P.sb = -1; }   // 60v5-rallye-leicht.js
    else { bind(4, T.asphalt, 'korn'); bind(6, T.kies, 'kies'); bind(7, T.gras, 'gras'); bind(0, S.texEis, 'eis'); }
    vfU3WieseSetzen(gl, u, VF_U3_RALLYE.wiese);
    if (u.mittel) gl.uniform3f(u.mittel, T.mittel[0], T.mittel[1], T.mittel[2]);
    if (u.maske) gl.uniform1f(u.maske, VF.zielFb && !VF.umwPass ? 1 : 0);
    vfU3RallyeBiom(gl, P, null, null, null, null);
    gl.activeTexture(gl.TEXTURE0);
  }
  function vfU3RallyeBiom(gl, P, bg, br, brd, bf) {
    const u = P && P.u; if (!u) return;
    if (u.uBiomeGrass) gl.uniform3f(u.uBiomeGrass, bg ? bg[0] : 1, bg ? bg[1] : 1, bg ? bg[2] : 1);
    if (u.uBiomeRock) gl.uniform3f(u.uBiomeRock, br ? br[0] : 1, br ? br[1] : 1, br ? br[2] : 1);
    if (u.uBiomeRoadTint) gl.uniform3f(u.uBiomeRoadTint, brd ? brd[0] : 1, brd ? brd[1] : 1, brd ? brd[2] : 1);
    if (u.uBiomeFog) gl.uniform3f(u.uBiomeFog, bf ? bf[0] : 1, bf ? bf[1] : 1, bf ? bf[2] : 1);
  }
  function vfU3RallyeEnde(gl) { for (const e of vfU3Leicht() ? [8, 7, 6, 5, 4, 3, 2, 1] : [7, 6, 5, 4, 3, 2, 1]) { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(e === 5 ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D, null); } gl.activeTexture(gl.TEXTURE0); }

  // ---- Baeume und Felsen der Etappe ----
  function vfU3RallyeFoto(R) { return !!(R && R.res && R.res.prog && R.res.prog.u3 && vfU3NaturDa() && !R.ohneFoto); }
  // Ein Baum: Art aus Nadel/Laub, Region-Mix und Ort; Kronen ragen nie ueber die Strasse (e = Abstand zur Fahrbahnkante).
  function vfU3RallyeBaum(L, x, y, z, h, nadel, schnee, e, rnd, mix) {
    const A = VF_U3_NATUR.arten, q = rnd();
    let art;
    if (mix && mix.birke > 0.30 && !nadel) art = q < 0.78 ? 2 : (q < 0.90 ? 1 : 0);
    else if (mix && mix.med > 0.45) art = nadel ? (q < 0.72 ? 5 : 4) : (q < 0.65 ? 0 : 1);
    else art = nadel ? (q < 0.55 ? 3 : q < 0.82 ? 4 : 5) : (q < 0.34 ? 0 : q < 0.62 ? 1 : 2);
    h *= nadel ? 1.55 : 1.45;
    if (h * A[art].r > e - 1.5) art = nadel ? 4 : 2;
    h = Math.min(h, Math.max(5, (e - 1.5) / A[art].r));
    const gelbShift = mix && mix.warm ? mix.warm : 0;
    L.push({ x, z, y: y - 0.12, h, art, hell: 0.84 + rnd() * 0.30, gelb: schnee > 0.3 ? 10 + schnee : (rnd() - 0.5) * 1.1 + (vfU3Feld(x / 90, z / 90, 5) - 0.5) * 0.9 + gelbShift, z0: rnd() });
  }
  function vfU3RallyeBusch(L, x, y, z, schnee, rnd) { const h = 1.8 + rnd() * 2.6; L.push({ x, z, y: y - h * 0.17, h, art: 6, hell: 0.84 + rnd() * 0.30, gelb: schnee > 0.3 ? 10 + schnee : (rnd() - 0.5) * 1.2, z0: rnd() }); }
  // Findling: zweimal geteiltes Ikosaeder, mit Rauschen verbeult, unten im Boden; 19 Zahlen je Ecke wie das Gelaende (Merkmal 2 = Fels).
  function vfU3Kugel() {
    if (vfU3Kugel.d) return vfU3Kugel.d;
    const t = (1 + Math.sqrt(5)) / 2, n = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
    const V = [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(n);
    let F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
    const M = new Map(), mi = (a, b) => { const k = a < b ? a + ',' + b : b + ',' + a; if (!M.has(k)) { V.push(n([V[a][0] + V[b][0], V[a][1] + V[b][1], V[a][2] + V[b][2]])); M.set(k, V.length - 1); } return M.get(k); };
    const G = []; for (const [a, b, c] of F) { const x = mi(a, b), y = mi(b, c), z = mi(c, a); G.push([a, x, z], [b, y, x], [c, z, y], [x, y, z]); }
    F = G;
    return (vfU3Kugel.d = { V, F });
  }
  function vfU3FelsAdd(out, x, y, z, r, schnee, rnd) {
    const K = vfU3Kugel(), sx = 0.8 + rnd() * 0.6, sy = 0.55 + rnd() * 0.45, sz = 0.8 + rnd() * 0.6, s = rnd() * 100, c = Math.cos(s), d = Math.sin(s);
    const V = K.V.map((v) => { const k = 0.72 + 0.62 * vfU3Feld(v[0] * 1.7 + s, v[2] * 1.7 + v[1] * 2.3, 3) - 0.16 * Math.max(0, v[1]) * vfU3Feld(v[0] * 4 + s, v[2] * 4, 9), a = v[0] * k * sx * r, b = v[2] * k * sz * r; return [x + a * c - b * d, y + v[1] * k * sy * r + 0.12 * r, z + a * d + b * c]; });
    const N = V.map(() => [0, 0, 0]);
    const nor = K.F.map(([a, b, e]) => { const A = V[a], B = V[b], C = V[e], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; for (const i of [a, b, e]) for (let j = 0; j < 3; j++) N[i][j] += n[j]; const l = Math.hypot(n[0], n[1], n[2]) || 1; return [n[0] / l, n[1] / l, n[2] / l]; });
    N.forEach((n) => { const l = Math.hypot(n[0], n[1], n[2]) || 1; n[0] /= l; n[1] /= l; n[2] /= l; });
    K.F.forEach((f, i) => { if (Math.max(V[f[0]][1], V[f[1]][1], V[f[2]][1]) < y - 0.4 * r) return; for (const j of f) { const p = V[j], q = nor[i], n = N[j]; out.push(p[0], p[1], p[2], 0, 0, q[0] * 0.6 + n[0] * 0.4, q[1] * 0.6 + n[1] * 0.4, q[2] * 0.6 + n[2] * 0.4, 1, 1, 1, 0, 0, 2, schnee * 0.75, 0, Math.min(1, 0.72 + Math.max(0, p[1] - y) / r * 0.5), 1, 0); } });
  }
  // Baumliste aus den Abschnitten der Etappe (neu, sobald ein Abschnitt dazukommt oder wegfaellt).
  function vfU3RallyeBaeume(gl, N, R) {
    let B = N.baeume;
    if (B && B.stand === R.u3Stand) return B;
    const L = []; R.chunks.forEach((ch) => { if (ch.baeume) for (const b of ch.baeume) L.push(b); });
    const D = new Float32Array(Math.max(1, L.length) * 12);
    L.forEach((b, i) => D.set([b.x, b.y, b.z, b.h, b.art, b.hell, b.gelb, b.z0, b.li[0], b.li[1], b.li[2], b.li[3]], i * 12));
    if (!B) B = N.baeume = { b: gl.createBuffer(), zahl: 0 };
    Object.assign(B, { L, D, n: L.length, S: new Float32Array(D.length), schl: new Float64Array(L.length), x: 1e9, z: 1e9, hoch: 28, stand: R.u3Stand });
    if (VF.u3Karte) VF.u3Karte.nx = VF.u3Karte.wx = 1e9;
    return B;
  }

  // Leitplanke mit W-Profil von (x0,y0,z0) nach (x1,y1,z1); (qx,qz) zeigt zur Strasse, u/o = Unter- und Oberkante, t = Tiefe der Sicken.
  // Farbe + 2 heisst fuer vfU3FarbProg: verzinkter Stahl; f = Lack (rot in Kurven) oder null = blankes Zink.
  const VF_U3_PLANKE = [[0, 0], [0.09, 0.86], [0.26, 1], [0.36, 0.28], [0.5, 0.10], [0.64, 0.28], [0.74, 1], [0.91, 0.86], [1, 0]];
  function vfU3Planke(arr, x0, y0, z0, x1, y1, z1, qx, qz, u, o, t, f) {
    const c = f || [2.60, 2.615, 2.62], K = VF_U3_PLANKE;
    for (let i = 0; i + 1 < K.length; i++) {
      const a = u + (o - u) * K[i][0], b = u + (o - u) * K[i + 1][0], p = K[i][1] * t, q = K[i + 1][1] * t;
      vfRallyeQuad6(arr, [x0 + qx * p, y0 + a, z0 + qz * p], [x1 + qx * p, y1 + a, z1 + qz * p], [x1 + qx * q, y1 + b, z1 + qz * q], [x0 + qx * q, y0 + b, z0 + qz * q], c);
    }
  }

  // ---- Bauten aus Eckfarben (Leitplanken, Mauern, Zaeune, Pfosten, Flatterband, Deko) ----
  // Wie VF.prog (Ort und Farbe je Ecke), aber mit Sonne und Schatten der Baeume, Himmel, Rueckwurf und Scheinwerfern. Die Normale kommt aus den Ableitungen.
  function vfU3FarbProg(gl) {
    const Z = VF.u3F;
    if (Z && Z.gl === gl) return Z.P;
    let P = null;
    try {
      gl.getExtension('OES_standard_derivatives');
      const Q = vfU3Leicht() ? vfU3FarbProgL(gl) : vfU3Prog(gl, 'attribute vec3 p; attribute vec3 c; uniform mat4 m; uniform mat4 w; varying vec3 vf; varying vec3 vw; void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vf = c; vw = q.xyz; }',
        'varying vec3 vf; varying vec3 vw; uniform vec3 aug; uniform float alf; uniform float roh; uniform float gitter;' + vfU3Glsl(gl) + vfU3StrahlGlsl() + vfU3KarteGlsl()
        + 'void main(){ vec3 r = vw - aug; float w = length(r); r /= w; vec3 N = cross(dFdx(vw), dFdy(vw)); N = normalize(N * (dot(N, r) > 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-9, 0.0)); float me = step(1.5, vf.r); vec3 al = pow(clamp(vf - 2.0 * me, 0.0, 1.0), vec3(2.2)) * 0.92 + 0.003, k = karte(vw, roh);'
        + ' float nl = max(dot(N, SONNE), 0.0), ob = 0.5 + 0.5 * N.y; vec3 di = al * (sonF * (nl * k.r) + himF * ((0.36 + 0.64 * ob) * k.g) + (sonF * (0.85 * k.r) + himF) * vec3(0.110, 0.112, 0.080) * (1.0 - ob)' + vfStrLichtGlsl('ob') + ' + strahl(vw, N, 0.06));'
        + ' float x = 1.0 - max(dot(N, -r), 0.0), F = 0.035 + 0.40 * x * x * x * x * x; vec3 c = mix(di, mix(horF, himF, 0.5) * k.g, F * 0.8); if (me > 0.5) { vec3 q = reflect(r, N); c = di * 0.55 + al * (mix((sonF * (0.85 * k.r) + himF) * vec3(0.150, 0.150, 0.115), mix(horF, himF, clamp(q.y * 1.6, 0.0, 1.0)) * 1.25, smoothstep(-0.12, 0.10, q.y)) * k.g * (0.75 + 0.25 * x) + sonF * k.r * 0.9 * pow(max(dot(q, SONNE), 0.0), 9.0)); } float a = alf;'
        // Maschendraht: zwei Scharen von Draehten schraeg zur Zaunrichtung; in der Ferne nur noch ihr mittlerer Schleier.
        + ' if (gitter > 0.5) { vec2 t = normalize(vec2(-N.z, N.x) + 1e-5); float s = dot(vw.xz, t); vec2 q = vec2(s + vw.y, s - vw.y) * 6.6, f = fwidth(q), z = clamp((abs(fract(q) - 0.5) - 0.446) / max(f, vec2(1e-4)) + 0.5, 0.0, 1.0); z = mix(z, vec2(0.108), smoothstep(vec2(0.30), vec2(0.75), f)); a = 1.0 - (1.0 - z.x) * (1.0 - z.y); if (a < 0.01) discard; }'
        + ' gl_FragColor = vec4(raus(dunst(c, r, w)), a); }', '#extension GL_OES_standard_derivatives : enable' + String.fromCharCode(10));
      const u = Q.u, n = (x) => u[x] || null;
      P = { p: Q.p, u, loc: { m: n('m'), w: n('w'), nebel: null, alf: n('alf'), sonne: null, dunst: null, aug: n('aug'), p: Q.a.p, c: Q.a.c, pv: new Float32Array(16), w16: new Float32Array(16) } };
    } catch (e) { log('Virtuell: neue Bauten aus: ' + String(e && e.message || e).slice(0, 300), 'warn'); }
    VF.u3F = { gl, P };
    return P;
  }
  function vfU3Zink() { return VF.u3 && VF.gl && vfU3FarbProg(VF.gl) ? 2 : 0; }
  // Programm waehlen und Licht setzen; null = bisheriger Shader. roh: mittlere Hoehe der Teile ueber dem Boden (fuer den Baumschatten).
  function vfU3Farbe(gl, auge, roh) {
    if (!VF.u3 || !VF.u3P) return null;
    const P = vfU3FarbProg(gl);
    if (!P) return null;
    gl.useProgram(P.p); vfU3LichtSetzen(gl, P.u); vfU3KarteBinden(gl, P.u, 3); gl.activeTexture(gl.TEXTURE0);
    gl.uniform3f(P.loc.aug, auge[0], auge[1], auge[2]); gl.uniform1f(P.loc.alf, 1); if (P.u.gitter) gl.uniform1f(P.u.gitter, 0); if (P.u.roh) gl.uniform1f(P.u.roh, roh || 0);
    return P;
  }
  // Ein Puffer in Weltpunkten (24 Byte je Ecke) mit dem neuen Licht. false = bisheriger Weg.
  // gitter: der Puffer ist ein Fangzaun (Maschendraht).
  function vfU3FarbeMalen(gl, pv, auge, pu, roh, gitter) {
    const P = vfU3Farbe(gl, auge, roh);
    if (!P) return false;
    const L = P.loc;
    if (P.u.gitter) gl.uniform1f(P.u.gitter, gitter ? 1 : 0);
    for (let i = 0; i < 16; i++) { L.pv[i] = pv[i]; L.w16[i] = VF_EINS[i]; }
    gl.uniformMatrix4fv(L.m, false, L.pv); gl.uniformMatrix4fv(L.w, false, L.w16);
    if (vfGl2VaoHolen(gl, pu, P.p, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
      gl.enableVertexAttribArray(L.p); gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0);
      gl.enableVertexAttribArray(L.c); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
    })) {
      vfZeichneTeile(gl, pu, vfFrustumEbenen(pv), 0, null);
      vfGl2VaoEnde(gl);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, pu.b); gl.enableVertexAttribArray(L.p); gl.enableVertexAttribArray(L.c);
      gl.vertexAttribPointer(L.p, 3, gl.FLOAT, false, 24, 0); gl.vertexAttribPointer(L.c, 3, gl.FLOAT, false, 24, 12);
      vfZeichneTeile(gl, pu, vfFrustumEbenen(pv), 0, null);
      gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    }
    gl.useProgram(VF.prog);
    return true;
  }
