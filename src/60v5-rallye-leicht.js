  // ==== RALLYE IN DEN LEICHTEN STUFEN (Quality und Performance): STRASSE UND LAND MIT JE EINEM KLEINEN SHADER ====
  // BESTELLT (23.12.2026): "Danach probier, die Grafik der anderen modi (performance, quality) auf etwas zu verbessern, ohne dass dabei fps einbrechen."
  //
  // Der Boden der Etappe rechnet in Ultra (60t-ultra-rallye.js) an jedem Bildpunkt Wiese, Fels, Schnee und zwei von sechs Belaegen, rund 20 Zugriffe. Hier:
  //  - Strasse und Land haben eigene Programme;
  //  - je Belag eine Kachel (Quality: zwei Groessen), die zum Abschnitt gebunden wird; der zweite Belag nur im Uebergang, die Wiese nur auf dem Bankett;
  //  - Licht, Schatten und Lampen wie auf den anderen Strecken (60v-leichte-werkstoffe.js, 60v3-lampenkarte.js).

  // Je Belag: Kachel, Massstab gerade, Massstab gedreht (nur Quality).
  const VF_U3_RALLYE_L = [['asphalt', 0.31, 0.077], ['kies', 0.44, 0.142], ['rausch', 0.74, 0.060], ['rausch', 0.52, 0.190], ['eis', 0.115, 0.031], ['rausch', 0.66, 0.230]];

  function vfU3RallyeKopfL(gl) {
    const S = vfU3Stufe(), nacht = vfU3Dunkel(), K = vfU3KopfL(gl, S, nacht), T = VF_U3_RALLYE;
    const hol = (t, uv, l) => (K.lod ? 'texture2DLodEXT(' + t + ', ' + uv + ', ' + l + ')' : 'texture2D(' + t + ', ' + uv + ', -0.8)');
    // Verzweigungen sparen nur, wenn darin keine Ableitung gebraucht wird: lgP ist die Groesse eines Bildpunkts am Boden (log2, Mittel aus kurzer und langer Achse).
    const masse = ' vec2 pX = dFdx(vw.xz), pY = dFdy(vw.xz); lgP = 0.25 * log2(max(dot(pX, pX) * dot(pY, pY), 1e-12));';
    const wiese = VF_U3_WIESE_GLSL_L.replace('texture2D(wies, P * 0.00185)', hol('wies', 'P * 0.00185', 'lgP + 0.92')).replace(/texture2D\(wies, vec2\((.*?)\) \* 0\.0131\)/, (m, p) => hol('wies', 'vec2(' + p + ') * 0.0131', 'lgP + 3.75'));
    const gras = ' vec4 g1 = ' + hol('gras', 'P * ' + (1 / VF_U3_GRAS.kachel).toFixed(5), 'lgP + ' + (Math.log2((vfU3Mobil() ? 512 : 1024) / VF_U3_GRAS.kachel) - 1).toFixed(3)) + '; vec3 q1 = g1.rgb / mittel; float s1 = dot(q1, vec3(0.3, 0.6, 0.1)), s2 = '
      + (S > 1 ? 'dot(' + hol('gras', 'R * ' + (0.37 / VF_U3_GRAS.kachel).toFixed(5), 'lgP + ' + (Math.log2((vfU3Mobil() ? 512 : 1024) * 0.37 / VF_U3_GRAS.kachel) - 0.8).toFixed(3)) + '.rgb / mittel, vec3(0.3, 0.6, 0.1))' : '1.0') + ', st = mix(s1, sqrt(max(s1 * s2, 0.0)), 0.45);'
      + ' vec3 gr = to * uBiomeGrass * (st * sqrt(sqrt(st))) * mix(vec3(1.0), clamp(q1 / max(s1, 0.05), 0.6, 1.5), 0.55) * (1.0 + wRel * (1.0 - smoothstep(60.0, 420.0, w))), erd = ERDE * mix(vec3(1.0), uBiomeRock, 0.45) * (0.56 + 0.30 * s2 + 0.20 * s1) * (0.80 + 0.55 * wRel + 0.5 * g1.a);'
      + ' er = max(clamp(er * (1.25 - 0.8 * g1.a), 0.0, 1.0), smoothstep(0.055, 0.130, hk) * (1.05 - 0.5 * g1.a)); vec3 wi = mix(gr, erd, clamp(er, 0.0, 1.0));';
    const schnee = ' float sM = smoothstep(0.34, 0.60, sw * 1.12 - max(hang - 0.10, 0.0) * 1.5 + (r2.b - 0.5) * 0.34 + (r1.r - 0.5) * 0.16 - 0.10 * g1.a * (1.0 - sw)); wi = mix(wi, ' + vec3Text(T.schnee) + ' * (0.93 + 0.07 * r2.a), sM);';
    // Licht: al, ra, f0, N, hal (Halme), sn (Schnee), mu (Graben/Tunnel), tunSun (Sonne im Tunnel) sind gesetzt. glanz: Spiegelung und Sonnenglanz (nur Strasse).
    const licht = (glanz) => ' ra = clamp(sqrt(ra * ra + min(w * 0.0006, 0.10)), 0.05, 1.0); float nv = max(dot(N, V), 0.03), nr = dot(N, SONNE), nl = mix(max(nr, 0.0), clamp((nr + 0.28) / 1.28, 0.0, 1.0), 0.55 * sn), ao = 1.0, so = k.r * tunSun, nq = nah2(P); if (nq < nR) autos(vw, ao, so);'
      + ' float fl = 1.0 - max(V.y, 0.0), gegen = max(dot(-V, SONNE), 0.0); fl *= fl; fl *= fl * hal; gegen *= gegen * gegen * hal; al = mix(al, vec3(al.g) * vec3(1.02, 1.0, 0.66), 0.34 * fl);'
      + ' vec3 li = sonF * (nl * so * (1.0 + 0.2 * fl) + 0.05 * (1.0 - N.y) * tunSun) + himF * ((0.55 + 0.45 * N.y) * k.g * ao * mu) + 0.025 * sonF.g * tunSun;' + (nacht ? ' vec4 lk = lampenK(P); li += lk.rgb + KEGEL * (lk.a * 1.05);' : '')
      + ' vec3 Q = reflect(-V, N); Q.y = max(Q.y, 0.03); float F = fres(f0, nv, ra) * mix(1.0, 0.35, hal); vec3 sp = ' + (glanz ? 'spiegel(Q, ra)' : 'rundum(Q.y, 1.0)') + ' * (F * mix(0.6, 1.0, k.g) * ao * mu * (1.0 - 0.55 * ra));'
      + (glanz ? ' vec3 H = normalize(V + SONNE); sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(max(nr, 0.02), nv, ra), 40.0) * fres(f0, max(dot(H, V), 0.0), 0.0)) * (1.0 - 0.7 * hal);' : '')
      + (S > 1 ? ' if (sn > 0.4 && w < 40.0) { vec2 z = floor(P * 26.0); float kr = fract(sin(dot(z, vec2(127.1, 311.7))) * 43758.5453), g = fract(kr * 57.0 + dot(floor(V * 23.0), vec3(0.37, 0.71, 0.53))); sp += sonF * (step(0.988, kr) * smoothstep(0.90, 1.0, g) * so * 3.0 * (1.0 - w / 40.0)) * smoothstep(0.5, 0.1, length(fract(P * 26.0) - 0.5)); }' : '')
      + ' vec3 c = dunst(al * li * (1.0 - F) + al * vec3(1.25, 1.30, 0.50) * sonF * (gegen * so * 0.5) + sp, -V, w); c = mix(c, c * uBiomeFog, clamp(w * 0.0014, 0.0, 0.32)); gl_FragColor = vec4(raus(c), 1.0); }';
    const anfang = 'void main(){ vec3 V = auge - vw; float w = length(V); V /= w; vec2 P = vw.xz, R = vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829); vec4 r1 = texture2D(rausch, P * 0.0123), r2 = texture2D(rausch, P * 0.171 + 0.31);' + masse
      + ' vec3 Ng = normalize(vn), k = karte(vw, 0.0); float hang = 1.0 - clamp(Ng.y, 0.0, 1.0), ra = 0.92, f0 = 0.03, sn = 0.0, hal, er, tunSun = 1.0; vec2 nd = vec2(0.0); vec3 al;';
    return { S, K, hol, gras, schnee, licht, anfang, gem: K.gem + vfU3RundumGlsl(gl) + 'varying vec3 vn; varying vec4 vm; uniform sampler2D gras; uniform vec3 mittel; uniform float nass; uniform vec3 uBiomeGrass; uniform vec3 uBiomeRock; uniform vec3 uBiomeRoadTint; uniform vec3 uBiomeFog; float lgP;' + wiese };
  }
  function vfU3RallyeVsL(S, strasse) {
    return 'attribute vec3 p; attribute vec3 n; attribute vec4 mt;' + (strasse ? ' attribute vec2 uv; attribute vec3 c; attribute vec2 sp; varying vec2 vuv; varying vec3 vc; varying vec2 vs_;' : '') + ' uniform mat4 m;' + (S > 1 ? ' uniform mat4 schM; varying vec3 vsp;' : '') + ' varying vec3 vw; varying vec3 vn; varying vec4 vm;'
      + ' void main(){ gl_Position = m * vec4(p, 1.0); vw = p; vn = n; vm = mt;' + (strasse ? ' vuv = uv; vc = c; vs_ = sp;' : '') + (S > 1 ? ' vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5;' : '') + ' }';
  }
  // Land: Wiese, an den Haengen Erde und Fels, darueber Schnee.
  function vfU3RallyeLandL(gl) {
    const X = vfU3RallyeKopfL(gl), h = X.hol;
    return vfU3Prog(gl, vfU3RallyeVsL(X.S, false), X.gem + X.anfang
      + ' float sw = clamp(vm.y, 0.0, 1.0), mu = clamp(vm.w, 0.70, 1.0), hk = hang + (r2.r - 0.5) * 0.11 + (r1.g - 0.5) * 0.07; vec3 to = wiese(P, clamp(k.b, 0.0, 1.0), er);' + X.gras
      + ' float fm = max(step(1.5, vm.x), smoothstep(0.185, 0.285, hk)); if (fm > 0.01) { vec3 fw = abs(vec3(dFdx(vw.y), dFdy(vw.y), 0.0)); float lf = log2(max(max(fw.x, fw.y), exp2(lgP)) + 1e-6); vec4 f1 = ' + h('rausch', 'vec2((P.x + P.y) * 0.031, vw.y * 0.115)', 'lf + 5.1') + (X.S > 1 ? ', f2 = ' + h('rausch', 'vec2((P.x - P.y) * 0.16, vw.y * 0.52 + P.x * 0.07) + 0.3', 'lf + 7.2') : ', f2 = r2') + ';'
      + '  float ri = 1.0 - smoothstep(0.0, 0.055, abs(f1.b - 0.5)); vec3 fe = mix(vec3(0.128, 0.120, 0.108), vec3(0.300, 0.283, 0.252), clamp(f1.b * 0.8 + f2.b * 0.4 - 0.1, 0.0, 1.0)) * uBiomeRock * (0.62 + 0.55 * f2.a) * (1.0 - 0.55 * ri);'
      + '  fe = mix(fe, gr * 0.8, smoothstep(0.80, 0.97, Ng.y + (r2.g - 0.5) * 0.4) * 0.7); wi = mix(wi, fe, fm); nd = (vec2(f2.b, f1.g) - 0.5) * 0.7 * fm; er = mix(er, 1.0, fm); }'
      + ' hal = 1.0 - clamp(er, 0.0, 1.0); if (sw > 0.01) {' + X.schnee + ' ra = mix(ra, 0.72, sM); sn = sM; hal *= 1.0 - sM; nd = mix(nd, (r2.rg - 0.5) * 0.26, sM); }'
      + ' al = wi; float n = nass * (1.0 - sn); al *= 1.0 - 0.18 * n; ra = mix(ra, ra * 0.62, n); vec3 N = normalize(Ng + vec3(nd.x, 0.0, nd.y) * max(Ng.y, 0.2));' + X.licht(false), X.K.kopf);
  }
  // Strasse und Bankett. d1, d2: Kachel des Belags in zwei Groessen.
  function vfU3RallyeStrasseL(gl) {
    const X = vfU3RallyeKopfL(gl), S = X.S, h = X.hol, C = VF_U3_RALLYE, n3 = vec3Text;
    return vfU3Prog(gl, vfU3RallyeVsL(S, true), X.gem + 'varying vec2 vs_; uniform sampler2D txA; uniform sampler2D txB; uniform vec4 mA; uniform vec4 mB; uniform vec2 art;' + (S > 1 ? 'uniform samplerCube umwU; uniform float umwAn; ' : '')
      + 'vec3 spiegel(vec3 r, float ra){ ' + (S > 1 ? 'if (umwAn > 0.5) { vec3 h = vonBild(' + (X.K.lod ? 'textureCubeLodEXT(umwU, r, clamp(log2(ra * ra * 330.0), 0.0, 6.0))' : 'textureCube(umwU, r, 3.0)') + '.rgb); return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))), h, 0.7); } ' : '') + 'return rundum(r.y, 1.2); }'
      + 'vec3 bA; float bR; float bH; vec2 bN; float bF; float bS;'
      + 'void belag(float id, vec4 d1, vec4 d2, float w, float rut, vec4 r1, vec4 r2){ bF = 0.030; bS = 0.0; bN = (r2.rg - 0.5) * 0.28; bH = r2.a;'
      + ' if (id < 0.5) { bA = vec3(0.120, 0.118, 0.115) * (d1.r * 0.72 + ' + (S > 1 ? 'd2.r * 0.38' : '0.186') + ') * (0.68 + 0.42 * r1.r + 0.32 * r1.g) * (1.0 - 0.10 * rut); bR = d1.a; bN = (d1.gb - 0.5) * (0.9 * exp2(-w * 0.043)); bH = d1.r; bF = 0.035; }'
      + ' else if (id < 1.5) { float lo = clamp(0.60 - 0.62 * rut + 0.9 * (r2.b - 0.5), 0.0, 1.0), fe = smoothstep(30.0, 200.0, w), m1 = smoothstep(0.76 - 0.46 * lo, 0.92 - 0.36 * lo, d1.a);'
      + '  vec3 st = mix(vec3(0.250, 0.226, 0.190), vec3(0.455, 0.425, 0.375), d1.r) * mix(vec3(1.0), vec3(1.08, 0.98, 0.86), d1.g) * mix(0.46 + 0.88 * d1.b, 0.95, fe); bA = mix(' + n3(C.schotter) + ' * (0.56 + 0.42 * r2.a + 0.44 * r2.b) * (0.80 + 0.40 * r1.g), st, m1); bH = m1 * d1.a;'
      + (S > 1 ? ' float m2 = smoothstep(0.88, 0.95, d2.a) * step(0.60, d2.g) * lo; bA = mix(bA, mix(vec3(0.23, 0.205, 0.17), vec3(0.47, 0.44, 0.39), d2.r) * mix(0.46 + 0.88 * d2.b, 0.95, fe), m2); bH = max(bH, m2);' : '') + ' bA *= 1.0 - 0.12 * rut; bR = 0.92; }'
      + ' else if (id < 2.5) { bA = ' + n3(C.erde) + ' * (0.48 + 0.36 * d1.a + 0.34 * r2.a + 0.38 * r2.b) * (0.82 + 0.36 * r1.g) * (1.0 - 0.16 * rut);' + (S > 1 ? ' bA = mix(bA, vec3(0.30, 0.255, 0.205) * (0.6 + 0.8 * d2.b), smoothstep(0.70, 0.80, d2.a) * (1.0 - 0.7 * rut) * exp2(-w * 0.02));' : '') + ' bR = 0.94; bN += (vec2(d1.a, r2.a) - 0.5) * (0.14 * exp2(-w * 0.029)); }'
      + ' else if (id < 3.5) { float f = clamp(rut * 0.85 + 0.25 * (r2.g - 0.5), 0.0, 1.0); bA = mix(' + n3(C.schnee) + ' * (0.92 + 0.08 * d1.a), ' + n3(C.fest) + ' * (0.80 + 0.22 * r2.a + 0.10 * d1.a), f); bR = mix(0.72, 0.44, f); bH = 0.5 + 0.3 * r2.a; bN += (vec2(r2.a, d1.a) - 0.5) * (0.16 * exp2(-w * 0.029)); bS = 1.0 - 0.4 * f; }'
      + ' else if (id < 4.5) { float re = max(0.62 * smoothstep(0.60, 0.95, d1.r), 0.75 * smoothstep(0.50, 0.74, r2.b * 0.7 + r1.b * 0.3)) * (1.0 - 0.45 * rut); bA = mix(vec3(0.150, 0.215, 0.262), vec3(0.74, 0.79, 0.84), re); bR = mix(0.09, 0.55, re); bH = 0.4; bN *= 0.18; bF = 0.028; bS = 0.6 * re; }'
      + ' else { float pf = smoothstep(0.50, 0.62, r2.g * 0.62 + 0.22 * rut + 0.24 * r1.r); bA = ' + n3(C.matsch) + ' * (0.60 + 0.40 * d1.a + 0.46 * r2.a) * mix(1.0, 0.55, pf); bR = mix(0.58 + 0.2 * d1.a, 0.06, pf); bH = r2.a * (1.0 - pf); bN = (bN * 1.29 + (vec2(d1.a, r2.a) - 0.5) * (0.18 * exp2(-w * 0.029))) * (1.0 - pf); bF = 0.026; } }'
      + X.anfang + ' float str = clamp(vm.x, 0.0, 1.0), sw = clamp(vm.w, 0.0, 1.0), mu = clamp(vc.g, 0.14, 1.05), e = smoothstep(0.26, 0.66, str + (r2.b - 0.5) * 0.62 + (r2.a - 0.5) * 0.16); tunSun = smoothstep(0.22, 0.68, vc.g); float fordW = clamp(vs_.x - 1.0, 0.0, 1.0);'
      + ' float tr = texture2D(rausch, vec2(vuv.x * 1.35, vuv.y * 0.035)).b, rut = clamp(vm.z + (tr - 0.5) * 1.5 * str, 0.0, 1.0), bT = clamp(vm.y, 0.0, 1.0);'
      + ' belag(art.x, texture2D(txA, P * mA.x, -0.8), ' + (S > 1 ? 'texture2D(txA, R * mA.y + 0.37, -0.7)' : 'vec4(0.5)') + ', w, rut, r1, r2); al = bA; ra = bR; f0 = bF; sn = bS; nd = bN; float ho = bH;'
      + ' if (abs(art.x - art.y) > 0.5 && bT > 0.003) { belag(art.y, ' + h('txB', 'P * mB.x', 'lgP + mB.z') + ', ' + (S > 1 ? h('txB', 'R * mB.y + 0.37', 'lgP + mB.w') : 'vec4(0.5)') + ', w, rut, r1, r2); float x = smoothstep(0.36, 0.64, bT + (r2.r - 0.5) * 0.62 + (bH - ho) * 0.22); al = mix(al, bA, x); ra = mix(ra, bR, x); f0 = mix(f0, bF, x); sn = mix(sn, bS, x); nd = mix(nd, bN, x); }'
      + ' al *= uBiomeRoadTint;'
      + ' al = mix(al, vec3(0.62, 0.61, 0.57), smoothstep(0.925, 0.962, vs_.y) * smoothstep(0.30, 0.52, ho) * (0.55 + 0.45 * r2.r) * 0.85); hal = 0.0;'
      + ' if (e < 0.995) { float hk = hang + (r2.r - 0.5) * 0.11 + (r1.g - 0.5) * 0.07; vec3 to = wiese(P, clamp(max(k.b, smoothstep(0.02, 0.42, str)), 0.0, 1.0), er);' + X.gras + ' hal = 1.0 - clamp(er, 0.0, 1.0); float sq = 0.0, rq = 0.92; if (sw > 0.01) {' + X.schnee + ' sq = sM; rq = mix(rq, 0.72, sM); hal *= 1.0 - sM; }'
      + '  al = mix(wi, al, e); ra = mix(rq, ra, e); f0 = mix(0.03, f0, e); sn = mix(sq, sn, e); nd *= e; hal *= 1.0 - e; }'
      + ' float nEff = max(nass, fordW);'
      + ' if (nEff > 0.0) { float n = nEff * (1.0 - sn), pf = smoothstep(0.52 - 0.22 * fordW, 0.68 - 0.16 * fordW, texture2D(rausch, P * 0.031 + 0.13).r + 0.10 * r2.r + 0.10 * vm.z * str) * n * (0.25 + 0.75 * str); al *= mix(1.0, 0.58, n * (0.4 + 0.6 * e)); ra = mix(mix(ra, ra * 0.58, n), 0.05, pf); nd *= 1.0 - 0.5 * n - 0.5 * pf; }'
      + ' vec3 N = normalize(Ng + vec3(nd.x, 0.0, nd.y) * max(Ng.y, 0.2));' + X.licht(true), X.K.kopf);
  }
  // Wie vfU3RallyeProg: das Programm der Strasse, dazu .land. Fehlt ein Eckenwert im Shader, bekommt er einen freien Platz (vfRallyeMalen schaltet alle ein).
  function vfU3RallyeProgL(gl) {
    const fertig = (P) => {
      const a = P.a, belegt = new Set(Object.values(a)); let f = 0;
      const da = (n) => { if (a[n] !== undefined) return a[n]; while (belegt.has(f)) f++; return f++; };
      return { p: P.p, u: P.u, u3: true, leicht: true, qual: false, ap: da('p'), auv: da('uv'), an: da('n'), ac: da('c'), asp: da('sp'), amt: da('mt'), atg: da('tg'), pv: new Float32Array(16), schM16: new Float32Array(16) };
    };
    const P = fertig(vfU3RallyeStrasseL(gl)); P.land = fertig(vfU3RallyeLandL(gl));
    return P;
  }
  // Kacheln eines Abschnitts binden: Belag A auf Einheit 0, B auf 8 (Performance: 1, dort liegt keine Schattenkarte).
  function vfU3RallyeBelag(gl, P, S, sa, sb) {
    const u = P.u; gl.uniform2f(u.art, sa, sb);
    if (!P.leicht || (P.sa === sa && P.sb === sb)) return;
    const T = VF.u3P.T, tex = (i) => { const n = VF_U3_RALLYE_L[i][0]; return n === 'eis' ? S.texEis : T[n]; }, N = vfU3Mobil() ? 512 : 1024, px = (i, k) => Math.log2(VF_U3_RALLYE_L[i][k] * (VF_U3_RALLYE_L[i][0] === 'rausch' ? 512 : N)) - 0.8;
    const e = vfU3Stufe() > 1 ? 8 : 1; P.sa = sa; P.sb = sb;
    for (const [i, n, m, x] of [[sa, 'txA', 'mA', 0], [sb, 'txB', 'mB', e]]) {
      if (!u[n]) continue;
      gl.activeTexture(gl.TEXTURE0 + x); gl.bindTexture(gl.TEXTURE_2D, tex(i)); gl.uniform1i(u[n], x);
      if (u[m]) gl.uniform4f(u[m], VF_U3_RALLYE_L[i][1], VF_U3_RALLYE_L[i][2], px(i, 1), px(i, 2));
    }
    gl.activeTexture(gl.TEXTURE0);
  }
  // Zeichenliste: nur was im Bild liegt, von vorn nach hinten (Huegel verdecken, was dahinter liegt). L: Eintraege mit .b (Kasten).
  function vfU3RallyeListe(L, eb, auge) {
    const o = [];
    L.forEach((t) => { if (t.b && !vfBoxImFrustum(eb, t.b)) return; t.weg = t.b ? vfBoxDist2XZ(t.b, auge[0], auge[2]) : 0; o.push(t); });
    return o.sort((a, b) => a.weg - b.weg);
  }
  function vfU3RallyeKasten(a, n) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (let i = 0; i + 2 < n; i += VF_RALLYE_TER_FLOATS) for (let j = 0; j < 3; j++) { const x = a[i + j]; if (x < b[j]) b[j] = x; if (x > b[j + 3]) b[j + 3] = x; }
    return b;
  }
