  // ==== AUTOS (nur Ultra): DUAL-LOBE KLARLACK, METALLIC-FLAKES, PBR ORM+NORMAL, HDR SPLIT-SUM IBL, BREMSGLUT & REGENTROPFEN (v2.1.12) ====
  // BESTELLT (22.12.2026 / 28.12.2026): Fotorealistische 5-Saeulen-Architektur in Ultra bei fluessigen FPS.
  // Schlaegt das Uebersetzen fehl, zeichnet der bisherige Ultra-Autoshader (vfProgrammTex).
  const VF_U3_AUTO = {
    // Boden neben dem Auto (linear), fuer das Licht von unten: Bahn plus Umgebung.
    boden: { rasen: [0.070, 0.078, 0.045], holz: [0.105, 0.080, 0.055], stein: [0.150, 0.145, 0.135], asphalt: [0.105, 0.105, 0.102], schnee: [0.62, 0.65, 0.70], kies: [0.20, 0.175, 0.14] },
    // Lampen (linear, 1 = weisses Papier in der Sonne): Scheinwerfer (mit tint fuer Halogen/Xenon/LED), Ruecklicht, Bremslicht (sattes Rubinrot).
    front: [7.6, 7.6, 7.6], rueck: [2.8, 0.032, 0.008], brems: [8.4, 0.085, 0.015],
  };
  function vfU3AutoProg(gl) {
    if (vfU3Leicht()) return vfU3AutoProgL(gl);   // 60v-leichte-werkstoffe.js
    const NL = String.fromCharCode(10), lod = gl.getExtension('EXT_shader_texture_lod'), n3 = (v) => 'vec3(' + v.map((x) => x.toFixed(4)).join(', ') + ')';
    gl.getExtension('OES_standard_derivatives');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; uniform mat4 m; uniform mat4 w; uniform mat3 nm; uniform mat4 schM; varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying vec3 vsp; varying vec3 vlp;'
      + 'void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vuv = uv; vn = nm * n; vw = q.xyz; vlp = p; vec3 g = vn * inversesqrt(dot(vn, vn) + 1e-12); vsp = (schM * vec4(q.xyz + g * 0.055, 1.0)).xyz * 0.5 + 0.5; }';
    const fs = 'varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying vec3 vsp; varying vec3 vlp; uniform vec3 auge; uniform float objId_;'
      + vfU3Glsl(gl) + vfU3StrahlGlsl() + vfU3SchattenGlsl(!!lod, gl) + vfU3KarteGlsl() + VF_U3_GLANZ_GLSL
      + 'uniform sampler2D tx; uniform sampler2D rausch; uniform samplerCube umw; uniform float umwAn; uniform float umwHdr; uniform float umwPref;'
      + 'uniform vec3 tint; uniform float emis; uniform float alpha; uniform float am; uniform float licht; uniform float klar; uniform float glas; uniform float lack; uniform float dreck; uniform float nass; uniform float haubeNah; uniform float bodenY; uniform vec3 bodF; uniform vec4 uVrCut; uniform float spbPass;'
      + 'uniform sampler2D ckNm; uniform float ckNmAn; uniform float ckPass; uniform float uInnenPass; uniform sampler2D pbrOrm; uniform float pbrOrmAn; uniform sampler2D brdfLut; uniform float brdfAn; uniform float uZeit; uniform float uTempo; uniform vec2 uRegenOff; uniform vec2 uRegenVel; uniform float uBremsGlut;'
      // Spiegelbild der Umgebung: v2.1.12 nutzt 256-px HDR Split-Sum GGX-Prefilter (umwPref/umwHdr) oder klassischen Mip-Rueckfall.
      + 'vec3 umgeb(vec3 r, float ra){ if (umwAn < 0.5) return mix(horF, himF, clamp(r.y * 1.4, 0.0, 1.0)); float lv = umwPref > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : max(0.0, log2(ra * ra * 300.0));'
      + (lod ? ' vec3 raw = textureCubeLodEXT(umw, r, lv).rgb;' : ' vec3 raw = textureCube(umw, r, max(0.0, lv - 1.0)).rgb;')
      + ' vec3 c = umwHdr > 0.5 ? raw : vonBild(raw); return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, umwHdr > 0.5 ? 0.86 : 0.72); }'
      // v2.1.12: Physikalische Regentropfen mit G-Kraeften (Bremsen, Gas, Kurven-Querbeschleunigung) & Fahrt-/Seitenwind (kontinuierlich integriert).
      + 'vec2 rH2(vec2 p){ vec2 q = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(q) * 43758.5453); }'
      + 'vec3 regenTropfen(vec3 lp, vec3 N, float t, vec2 rOff, vec2 rVel){ bool seite = abs(N.x) > 0.72;'
      + ' vec2 uv = seite ? vec2(lp.y, lp.z) : vec2(lp.x, lp.z - lp.y * 0.52);'
      + ' vec2 off = seite ? vec2(-t * 0.24, rOff.y) : rOff; vec2 vel = seite ? vec2(-0.24, rVel.y) : rVel;'
      + ' float spd = length(vel); vec2 dir = spd > 0.08 ? (vel / spd) : vec2(0.0, -1.0), perp = vec2(-dir.y, dir.x);'
      // Schicht 1 & 3: Haftende Mikro-Tropfen (wandern langsam durch Oberflaechenspannung in Richtung Kraft/Wind).
      + ' vec2 g1 = (uv - off * 0.16) * 54.0, id1 = floor(g1), f1 = fract(g1) - 0.5, rn1 = rH2(id1), c1 = (rn1 - 0.5) * 0.58; float r1 = 0.09 + 0.11 * fract(rn1.x * 17.3);'
      + ' float ph1 = fract(t * (0.16 + 0.13 * rn1.y) + rn1.x * 6.0), vis1 = smoothstep(0.0, 0.10, ph1) * (1.0 - smoothstep(0.76, 1.0, ph1));'
      + ' vec2 d1 = f1 - c1; float m1 = smoothstep(r1 * r1, r1 * r1 * 0.12, dot(d1, d1)) * vis1; vec2 n1 = (d1 / max(r1, 0.04)) * m1;'
      + ' vec2 g3 = (uv - off * 0.08) * 92.0 + 3.7, id3 = floor(g3), f3 = fract(g3) - 0.5, rn3 = rH2(id3), c3 = (rn3 - 0.5) * 0.55; float r3 = 0.08 + 0.09 * rn3.y;'
      + ' vec2 d3 = f3 - c3; float m3 = smoothstep(r3 * r3, r3 * r3 * 0.15, dot(d3, d3)) * step(0.45, rn3.x); vec2 n3 = (d3 / max(r3, 0.04)) * m3;'
      // Schicht 2: Laufende Tropfen & Schlieren exakt entlang des resultierenden G-Kraft- + Windvektors (perp/dir).
      + ' vec2 fp = vec2(dot(uv, perp), dot(uv, dir) - dot(off, dir));'
      + ' float stretch = mix(22.0, 11.5, clamp(spd * 0.22, 0.0, 1.0)); vec2 g2 = vec2(fp.x * 38.0, fp.y * stretch);'
      + ' float cr = fract(sin(floor(g2.x) * 91.7) * 43758.5453); g2.y += cr * 11.3; vec2 id2 = floor(g2), f2 = fract(g2) - 0.5;'
      + ' float wig = sin(fp.y * 36.0 + cr * 6.283) * (0.13 / (1.0 + spd * 0.25)), on2 = step(0.34, rH2(id2).x);'
      + ' vec2 dh = vec2((f2.x - wig) * 1.25, (f2.y - 0.24) * 2.4); float m2 = smoothstep(0.14, 0.015, dot(dh, dh)) * on2;'
      + ' float tr = smoothstep(0.068, 0.0, abs(f2.x - wig)) * smoothstep(0.24, -0.04, f2.y) * smoothstep(-0.46, 0.16, f2.y) * smoothstep(0.35, 3.2, spd) * 0.62 * on2;'
      + ' vec2 n2 = (perp * dh.x + dir * dh.y) * (m2 * 1.35);'
      + ' return vec3(n1 * 0.72 + n3 * 0.45 + n2, clamp(m1 * 0.85 + m3 * 0.55 + m2 + tr, 0.0, 1.0)); }'
      + 'void main(){ if (uVrCut.w > 0.5 && vlp.y > uVrCut.y && vlp.z > uVrCut.x && vlp.z < uVrCut.z) discard; vec4 t = texture2D(tx, vuv, haubeNah > 0.5 ? -0.55 : 0.0); vec3 V = auge - vw; float w = length(V); V /= w; float opak = step(1.5, am), amK = clamp(am * (1.0 - opak), 0.0, 1.0), a = mix(alpha, alpha * t.a, amK);'
      // Lichtpunkte, Flecken und Ausgeblendetes (licht 0): eigenes Licht, ohne Beleuchtung.
      + ' if (licht < 0.5) { gl_FragColor = vec4(raus(pow(t.rgb, vec3(2.2)) * tint * 1.6), a); return; }'
      // Normale zur sichtbaren Seite (einschalige Teile wie Fluegel und Splitter von unten); Kotangentenraum-Normalmap (VR-Cockpit + Aussen-Panel-Fugen).
      + ' vec3 N = normalize(vn), gn = cross(dFdx(vw), dFdy(vw)); bool innenRueck = uInnenPass > 0.5 && ckPass < 0.5 && glas < 0.05 && opak < 0.5 && dot(N, V) < -0.05 && vlp.y > 0.45 && vlp.z > -1.45 && vlp.z < 1.15; gn *= dot(gn, V) < 0.0 ? -1.0 : 1.0; if (dot(N, gn) < 0.0) N = -N;'
      + ' if (ckNmAn > 0.5) { float nmSt = ckPass > 0.5 ? 0.78 : (0.52 * (1.0 - smoothstep(22.0, 56.0, w))); if (nmSt > 0.01) { vec3 dp1 = dFdx(vw), dp2 = dFdy(vw); vec2 du1 = dFdx(vuv), du2 = dFdy(vuv); vec3 q2 = cross(dp2, N), q1 = cross(N, dp1); vec3 T_ = q2 * du1.x + q1 * du2.x, B_ = q2 * du1.y + q1 * du2.y; float invM = inversesqrt(max(max(dot(T_, T_), dot(B_, B_)), 1e-12)); vec3 m = texture2D(ckNm, vuv).xyz * 2.0 - 1.0; N = normalize(N + (T_ * invM * m.x + B_ * invM * m.y) * nmSt); } }'
      + ' vec3 tb = mix(t.rgb, vec3(min(dot(t.rgb, vec3(0.299, 0.587, 0.114)) * 1.7, 0.62)), lack); float gum = 1.0 - smoothstep(0.045, 0.07, klar), lk = smoothstep(0.30, 0.50, klar), gl2 = clamp((klar - 0.5) * 2.5, 0.0, 1.0);'
      // Undurchsichtige Scheiben: seidenmatt graublau bedruckt, schwarze Raender und farbige Streifen der Textur bleiben.
      + ' if (opak > 0.5) { float tm = max(t.r, max(t.g, t.b)), be = max(1.0 - smoothstep(0.05, 0.13, tm), smoothstep(0.14, 0.30, t.r - max(t.g, t.b))); tb = mix(vec3(0.395, 0.440, 0.505), t.rgb, be); lk = 1.0; gum = 0.0; }'
      + ' vec3 al = pow(tb, vec3(2.2)) * tint; al = min(al, vec3(0.80)) * 0.94 + 0.004; al = mix(vec3(dot(al, vec3(0.2126, 0.7152, 0.0722))), al, 0.94);'
      + ' vec4 r1 = texture2D(rausch, vec2(vlp.x + vlp.y * 0.7, vlp.z - vlp.y * 0.4) * 0.31), r2 = texture2D(rausch, vec2(vlp.x - vlp.y * 0.6, vlp.z + vlp.y * 0.8) * 1.7);'
      // Rauheit, Metallic & gebackene Karosserie-AO (ORM-Textur pro Auto in Ultra; analytischer Rueckfall fuer Felgen/Anbauteile).
      + ' float ra = mix(0.44, mix(0.235, 0.11, gl2), lk), f0 = mix(0.040, mix(0.046, 0.070, gl2), lk), met = 0.0, pbrAo = 1.0;'
      + ' if (opak > 0.5) ra = 0.26; ra += 0.04 * (r1.b - 0.5);'
      + ' if (pbrOrmAn > 0.5 && ckPass < 0.5 && opak < 0.5 && glas < 0.05) { vec3 orm = texture2D(pbrOrm, vuv).rgb; pbrAo = mix(0.34, 1.0, orm.r); ra = mix(ra, clamp(orm.g, 0.06, 0.90), 0.80 * (1.0 - gum)); met = orm.b * (1.0 - gum); }'
      + ' else if (ckPass < 0.5 && glas < 0.05 && opak < 0.5 && klar > 0.505 && klar < 0.535) { met = 0.68; ra = min(ra, 0.22); }'
      + ' float hPol = haubeNah * lk * (1.0 - opak) * (1.0 - gum); ra = mix(ra, min(ra, 0.14), hPol); f0 = mix(f0, max(f0, 0.056), hPol);'
      + ' if (gum > 0.0) { al = mix(al, min(al, vec3(0.030)) * (0.8 + 0.4 * r2.b) + vec3(0.0105, 0.0100, 0.0090) * r1.g, gum); ra = mix(ra, 0.72, gum); f0 = mix(f0, 0.030, gum); met *= (1.0 - gum); }'
      + ' if (glas > 0.0 && opak < 0.5) { ra = mix(0.055, 0.028, nass); f0 = 0.046; met = 0.0; }'
      // Staubfilm auf waagerechten Flaechen, Dreck unten, Naesse glatt + animierte Regentropfen.
      + ' float st = clamp(N.y, 0.0, 1.0) * smoothstep(0.48, 0.80, r1.r * 0.6 + r2.b * 0.4) * (1.0 - opak) * 0.05 * (1.0 - 0.65 * haubeNah) * (1.0 - nass); al = mix(al, vec3(0.40, 0.37, 0.32), st); ra += st * 0.6;'
      + ' float dz = dreck * (1.0 - smoothstep(0.12, 0.75, vlp.y)); al = mix(al, vec3(0.180, 0.143, 0.100), dz * 0.8); ra = mix(ra, 0.80, dz * 0.8); al *= 1.0 - 0.18 * nass; ra = mix(ra, min(ra, 0.11), nass * (1.0 - 0.6 * gum)); if (spbPass > 0.5) ra = max(ra, 0.30);'
      + ' float dropMask = 0.0; float dropRim = 0.0;'
      + ' if (nass > 0.04 && ckPass < 0.5 && opak < 0.5 && spbPass < 0.5) { float istGl = step(0.05, glas), flW = max(istGl, lk * (1.0 - gum) * smoothstep(0.14, 0.45, N.y)); float dFade = 1.0 - smoothstep(16.0, 44.0, w);'
      + '  if (flW * dFade > 0.02) { vec3 dr = regenTropfen(vlp, N, uZeit, uRegenOff, uRegenVel); vec3 upR = abs(N.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0); vec3 Tr = normalize(cross(upR, N)), Br = cross(N, Tr);'
      + '   float dSt = (istGl > 0.5 ? 0.30 : 0.14) * nass * flW * dFade; N = normalize(N + (Tr * dr.x + Br * dr.y) * dSt); dropMask = dr.z * nass * flW * dFade; dropRim = clamp(length(dr.xy), 0.0, 1.0) * nass * flW * dFade; ra = mix(ra, 0.018, dropMask * 0.85); } }'
      + ' float nv = max(dot(N, V), 0.02), nl = max(dot(N, SONNE), 0.0), h = max(vw.y - bodenY, 0.0); vec3 k = karte(vw, h); float so = nl > 0.0 ? k.r * (1.0 - autoSchatten(vsp)) : 0.0;'
      // v2.1.12: Analytische 3D-Kabinen-AO im VR-Cockpit (Fussraum, Unter-Armaturenbrett, Schweller, Dachhimmel).
      + ' float ckDeck = ckPass > 0.5 ? smoothstep(-0.20, -0.68, N.y) : 0.0; float ckAo = 1.0;'
      + ' if (ckPass > 0.5) { float ckF = smoothstep(0.18, 0.68, vlp.y), ckU = 1.0 - 0.55 * (1.0 - smoothstep(0.42, 0.85, vlp.y)) * smoothstep(0.20, 0.92, vlp.z) * smoothstep(0.30, -0.40, N.y);'
      + '  float ckS = 1.0 - 0.32 * smoothstep(0.35, 0.72, abs(vlp.x)) * (1.0 - smoothstep(0.35, 0.88, vlp.y)), ckR = 1.0 - 0.48 * ckDeck - 0.20 * smoothstep(0.88, 1.15, vlp.y);'
      + '  ckAo = clamp(mix(0.42, 1.0, ckF) * ckU * ckS * ckR, 0.24, 1.0); so *= (1.0 - 0.65 * ckDeck) * mix(0.38, 1.0, ckF); }'
      // v2.1.12: Rueckseite von echtem Aussen-Dach & A-Saeulen im Cockpit wie matter Alcantara-Dachhimmel (kein Klarlack/Sonnendurchschein).
      + ' if (innenRueck) { al = mix(al * 0.14, vec3(0.018, 0.019, 0.022), 0.72); ra = max(ra, 0.80); met = 0.0; f0 = 0.032; lk = 0.0; so *= 0.12; ckAo *= 0.48; ckDeck = max(ckDeck, smoothstep(-0.15, -0.60, N.y)); }'
      // Himmel von oben (Halbkugel), Boden von unten: dicht am Boden liegt er im eigenen Schatten. Raeder stecken oben im Radhaus.
      + ' float ob = 0.5 + 0.5 * N.y, ho = smoothstep(0.0, 1.6, h), ra2 = mix(1.0, 1.0 - 0.62 * smoothstep(0.75, 1.45, h), max(gum, step(0.505, klar) * step(klar, 0.535))) * pbrAo * ckAo;'
      + ' vec3 himmel = himF * (ob * (0.62 + 0.38 * ob) * mix(0.70, 1.0, max(ho, ob)) * k.g) + mix(horF, himF, 0.5) * (0.26 * (1.0 - N.y * N.y) * k.g * mix(0.55, 1.0, ho));'
      + ' vec3 unten = bodF * (sonF * (0.85 * mix(0.30, 1.0, k.r)) + himF) * ((1.0 - ob) * mix(mix(0.10, 0.75, ho), 1.0, clamp(1.0 + N.y, 0.0, 1.0) * 0.5));'
      // Split-Sum IBL + Dual-Lobe Klarlack + Metallic-Flakes (v2.1.12).
      + ' vec3 R = reflect(-V, N), F0 = mix(vec3(f0), al, met);'
      + ' vec2 brdf = brdfAn > 0.5 ? texture2D(brdfLut, vec2(nv, clamp(ra, 0.03, 0.98))).rg : vec2(0.0);'
      + ' vec3 envF = brdfAn > 0.5 ? (F0 * brdf.x + vec3(brdf.y)) : (F0 + (max(vec3(1.0 - ra), F0) - F0) * pow(1.0 - nv, 5.0));'
      + ' float oc = mix(mix(0.25, 0.85, ho), 1.0, smoothstep(-0.35, 0.12, R.y)) * mix(0.62, 1.0, k.g) * ra2 * (1.0 - 0.88 * ckDeck);'
      + ' vec3 di = al * ((vec3(1.0) - envF) * (1.0 - met)) * (sonF * (nl * so) + (himmel + unten) * ra2 + (slN > 0.5 ? strahl(vw, N, 0.06) : vec3(0.0))' + vfStrLichtGlsl('ob') + ');'
      + ' vec3 baseSp = umgeb(R, ra) * (envF * oc * (1.0 + 0.55 * nass * (1.0 - gum)));'
      + ' float paintMask = lk * (1.0 - opak) * (1.0 - gum) * (1.0 - step(0.05, glas)) * (1.0 - ckPass);'
      + ' float cc = paintMask * mix(0.66, 1.0, gl2) * (1.0 - dz * 0.88) * (1.0 - smoothstep(0.36, 0.62, ra));'
      + ' float ccRa = mix(0.055, 0.028, max(gl2, nass * 0.85)); if (dropMask > 0.04) ccRa = mix(ccRa, 0.02, dropMask);'
      + ' vec2 ccBrdf = brdfAn > 0.5 ? texture2D(brdfLut, vec2(nv, ccRa)).rg : vec2(0.92, 0.04);'
      + ' float ccEnvF = (0.04 * ccBrdf.x + ccBrdf.y) * cc;'
      + ' vec3 ccSp = cc > 0.01 ? umgeb(R, ccRa) * (ccEnvF * oc * (1.0 + 0.35 * nass)) : vec3(0.0);'
      + ' if (so > 0.0) { vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0), vh = max(dot(H, V), 0.0), fx5 = pow(1.0 - vh, 5.0);'
      + '  vec3 fh = F0 + (vec3(1.0) - F0) * fx5;'
      + '  baseSp += sonF * (3.14159 * nl * so * fh * min(ggx(nh, ra) * sicht(nl, nv, ra), spbPass > 0.5 ? 10.0 : 48.0));'
      + '  if (cc > 0.01) { float ccFh = (0.04 + 0.96 * fx5) * cc; ccSp += sonF * (3.14159 * nl * so * ccFh * min(ggx(nh, ccRa) * sicht(nl, nv, ccRa), spbPass > 0.5 ? 12.0 : 220.0)); }'
      // Dezente Metallic-Micro-Flakes im Basislack (nur auf Nahdistanz, null Flimmern in der Ferne).
      + '  float flFade = paintMask * (1.0 - smoothstep(10.0, 44.0, w)) * (1.0 - dz);'
      + '  if (flFade > 0.01 && spbPass < 0.5) { vec2 flU = vec2(vlp.x * 18.0 + vlp.y * 12.0, vlp.z * 18.0 - vlp.y * 10.0); vec4 fl1 = texture2D(rausch, flU * 0.45), fl2 = texture2D(rausch, flU * 1.15 + 0.37);'
      + '   vec3 Nf = normalize(N + (fl1.rgb - 0.5) * 0.14 + (fl2.rgb - 0.5) * 0.10); float flG = pow(max(dot(Nf, H), 0.0), 42.0) * smoothstep(0.52, 0.88, fl1.a * 0.55 + fl2.r * 0.45);'
      + '   baseSp += sonF * (nl * so * flG * (0.30 + 1.40 * max(met, 0.16)) * flFade) * mix(al * 1.35 + 0.10, vec3(1.0), 0.36); } }'
      + ' vec3 c = (di + baseSp) * (1.0 - clamp(ccEnvF * 0.85, 0.0, 0.72)) + ccSp;'
      // Glas ueber Lampen und getoente Scheiben: VOR Emission berechnen, damit Lampenglas-Emission nicht ueberschrieben wird!
      + ' if (glas > 0.0 && opak < 0.5) { float glF = clamp(max(envF.r, 0.04) * 1.15 + dropRim * 0.16, 0.0, 1.0); a = mix(a, 1.0, glF); if (glas > 0.5) c = al * 0.32 * himmel + baseSp + (horF * 0.48 + himF * 0.52 + sonF * 0.22) * (dropRim * 0.55); }'
      // v2.1.12: Gluehende Bremsscheiben (Schwarzkoerper-Temperaturrampe 240..900 C, dunkle Kuehlschlitze bleiben sichtbar, HDR-Bloom).
      + ' if (uBremsGlut > 0.005) { float bg = clamp(uBremsGlut, 0.0, 1.35), rr = length(vlp.yz), rg = smoothstep(0.152, 0.185, rr) * (1.0 - smoothstep(0.266, 0.280, rr)) * (0.84 + 0.16 * sin(rr * 170.0)) * (0.35 + 0.85 * clamp(tb.r * 1.6, 0.0, 1.0));'
      + '  vec3 bc = mix(vec3(0.75, 0.015, 0.002), vec3(2.2, 0.16, 0.008), smoothstep(0.0, 0.45, bg)); bc = mix(bc, vec3(5.0, 0.92, 0.045), smoothstep(0.40, 0.85, bg)); bc = mix(bc, vec3(8.5, 2.75, 0.30), smoothstep(0.82, 1.25, bg)); c += bc * (bg * bg * 0.92 * rg); }'
      // Lampen: das Bild der Lampe (Textur) moduliert das Licht; tint bestimmt Halogen/Xenon/LED-Farbtemperatur.
      + ' if (emis > 0.0) { float hell = 0.30 + 0.95 * max(tb.r, max(tb.g, tb.b)); c += (tint.r > 0.7 && tint.g < 0.3 ? mix(' + n3(VF_U3_AUTO.rueck) + ', ' + n3(VF_U3_AUTO.brems) + ', smoothstep(2.45, 3.1, emis)) * min(emis * 0.45, 1.0) : ' + n3(VF_U3_AUTO.front) + ' * tint * min(emis * 0.42, 1.15)) * hell; }'
      + ' gl_FragColor = vec4(raus(dunst(c, -V, w)), hdrAus_ > 0.5 && objId_ > 0.5 ? 1.0 + objId_ : a); }';
    return vfU3Prog(gl, vs, fs, '#extension GL_OES_standard_derivatives : enable' + NL + (lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : ''));
  }
  // Fuer vfProgrammTex: dasselbe Gewand wie das Programm dort. null = bisheriger Shader.
  function vfU3AutoProgramm(gl) {
    if (!VF.u3 || VF.u3AutoAus) return null;
    try {
      vfU3Texturen(gl);
      const P = vfU3AutoProg(gl);
      return { p: P.p, u: P.u, qual: vfU3Stufe() > 1, ultra: vfU3Stufe() > 2, u3: true, f16: new Float32Array(16), f9: new Float32Array(9), pv: new Float32Array(16), schM: new Float32Array(16), ap: P.a.p, an: P.a.n, auv: P.a.uv };
    } catch (e) { VF.u3AutoAus = true; log('Virtuell: neuer Autoshader aus: ' + String(e && e.message || e).slice(0, 300), 'warn'); return null; }
  }
  // v2.1.12: Kontinuierliche G-Kraft- & Wind-Integration fuer Scheiben-/Lack-Regentropfen (kein Springen bei Richtungswechsel).
  // Lokale Autoachsen: +X = links, +Z = vorn. Rechtskurve (ay > 0) drueckt Tropfen nach links (+X); Bremsen (ax < 0) nach vorn (+Z);
  // Fahrtwind (-vMs) und Gegenwind schieben sie nach hinten (-Z) ueber Scheibe und Haube; Seitenwind & Drift-Querschlupf schraeg.
  function vfRegenTropfenFluss(dtTest) {
    const jetzt = performance.now(), tSek = (jetzt * 0.001) % 3600;
    const R = VF.regenFluss || (VF.regenFluss = { ox: 0, oz: 0, vx: 0, vz: 0, at: jetzt, bild: -1 });
    const bild = VF.u3Bild || 0;
    if (dtTest === undefined && R.bild === bild && jetzt - R.at < 4) return R;
    const dt = dtTest !== undefined ? dtTest : Math.min(0.05, Math.max(0.001, (jetzt - R.at) * 0.001));
    R.at = jetzt; R.bild = bild;
    const st = (typeof physEngine !== 'undefined' && physEngine && physEngine.state) ? physEngine.state : null;
    const sc = (typeof REAL_SCALE === 'number' && REAL_SCALE > 0) ? REAL_SCALE : 1;
    const vMs = Math.max(0, Math.min(95, VF.dp ? Math.abs(VF.dp.vx || 0) : (st ? Math.abs(st.speedKmh || 0) * sc / 3.6 : 0)));
    const vyMs = VF.dp ? (VF.dp.vy || 0) : (VF.dyn ? (VF.dyn.vy || 0) : 0);
    const gLong = Math.max(-2.8, Math.min(2.0, (typeof VF.ax === 'number' && Math.abs(VF.ax) > 1e-4) ? (VF.ax / 9.81) : ((st && st.gLong) || 0) * 1.5));
    const gLat = Math.max(-3.0, Math.min(3.0, (typeof VF.ay === 'number' && Math.abs(VF.ay) > 1e-4) ? (VF.ay / 9.81) : ((st && st.gLat) || 0) * 1.6));
    const hr = (VF.h || 0) * Math.PI / 180, sh = Math.sin(hr), ch = Math.cos(hr);
    const wnd = typeof vfUmgebungsWind === 'function' ? vfUmgebungsWind(tSek) : [3.0, 2.0];
    const wLocZ = wnd[0] * sh - wnd[1] * ch, wLocX = -wnd[0] * ch - wnd[1] * sh;
    const airX = -vyMs + wLocX, airZ = -vMs + wLocZ;
    const airMag = Math.hypot(airX, airZ), drag = 0.048 + 0.0024 * airMag;
    let tvx = airX * drag + gLat * 1.55;
    let tvz = airZ * drag - gLong * 1.45 + 0.16;   // +0.16 = Schwerkraft-Ablauf auf der geneigten Frontscheibe im Stand
    const mag = Math.hypot(tvx, tvz);
    if (mag > 8.5) { tvx *= 8.5 / mag; tvz *= 8.5 / mag; }
    const k = Math.min(1, dt * 6.5);
    R.vx += (tvx - R.vx) * k; R.vz += (tvz - R.vz) * k;
    R.ox = (R.ox + R.vx * dt) % 1024; R.oz = (R.oz + R.vz * dt) % 1024;
    return R;
  }
  // Je Auto: Licht, Bodenkarte, BRDF-LUT, Zeit/Tempo, G-Kraft-/Wind-Regenfluss, Hoehe und Farbe des Bodens darunter.
  function vfU3AutoSetzen(gl, T, lage) {
    const u = T.u, L = vfU3LichtSetzen(gl, u), S = VF.schatte, F = VF.flaeche, B = VF_U3_AUTO.boden, X = vfU3Texturen(gl);
    if (u.slN && vfU3Leicht()) vfU3StrahlFuer(gl, u, lage[12], lage[14]);
    vfU3KarteBinden(gl, u, 3);
    if (u.rausch) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, X.rausch); gl.uniform1i(u.rausch, 4); }
    if (u.ckNm) gl.uniform1i(u.ckNm, 4);
    if (u.ckNmAn) gl.uniform1f(u.ckNmAn, 0);
    if (u.ckPass) gl.uniform1f(u.ckPass, 0);
    if (u.uInnenPass) gl.uniform1f(u.uInnenPass, 0);
    if (u.pbrOrm) gl.uniform1i(u.pbrOrm, 4);
    if (u.pbrOrmAn) gl.uniform1f(u.pbrOrmAn, 0);
    if (u.brdfLut) {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, X.brdfLut || X.rausch);
      gl.uniform1i(u.brdfLut, 7);
    }
    if (u.brdfAn) gl.uniform1f(u.brdfAn, X.brdfLut ? 1 : 0);
    if (u.uZeit) gl.uniform1f(u.uZeit, (performance.now() * 0.001) % 3600);
    if (u.uTempo) {
      const spd = Math.abs(VF.dp ? VF.dp.vx : ((typeof physEngine !== 'undefined' && physEngine.state ? physEngine.state.speedKmh || 0 : 0) / 3.6));
      gl.uniform1f(u.uTempo, spd);
    }
    if (u.uRegenOff || u.uRegenVel) {
      const fl = vfRegenTropfenFluss();
      if (u.uRegenOff) gl.uniform2f(u.uRegenOff, fl.ox, fl.oz);
      if (u.uRegenVel) gl.uniform2f(u.uRegenVel, fl.vx, fl.vz);
    }
    if (u.uBremsGlut) gl.uniform1f(u.uBremsGlut, 0);
    gl.activeTexture(gl.TEXTURE0);
    if (u.schK) gl.uniform2f(u.schK, S ? (vfU3Raum() ? 14 : 1.5 + 8 * L.k) / S.size : 0.001, VF_SCHATTEN_BIAS * 0.6);
    if (u.schG) gl.uniform2f(u.schG, S ? S.size : 1, VF_SCHATTEN_BIAS * 0.6);
    if (u.bildNr) gl.uniform1f(u.bildNr, VF.taa && VF.taa.an && VF.hdrZiel && !VF.spiegelPass ? VF.taa.n : 0);
    if (u.spbPass) gl.uniform1f(u.spbPass, VF.spiegelPass ? 1 : 0);
    if (u.bodenY) gl.uniform1f(u.bodenY, lage[13]);
    const b = vfSchneeAktiv() ? B.schnee : VF.rallye ? B.kies : F && F.echt ? B.asphalt : F && F.art && F.art.art !== 'rasen' ? (F.art.art === 'flaeche' ? B.stein : B.holz) : B.rasen;
    if (u.bodF) gl.uniform3f(u.bodF, b[0], b[1], b[2]);
  }
  // Radscheiben fuer die Schattenkarte: ein glatter Zylinder je Rad (dreht nicht, keine Speichen), innen im Rad, damit die Felge frei bleibt.
  function vfU3RadSchatten(gl) {
    if (VF.u3Rad && VF.u3Rad.gl === gl) return VF.u3Rad;
    const a = [], n = 18, x0 = -0.5, x1 = 0.16, p = (i) => [Math.cos(i / n * 6.28318531) * 0.49, Math.sin(i / n * 6.28318531) * 0.49];
    for (let i = 0; i < n; i++) {
      const [y0, z0] = p(i), [y1, z1] = p(i + 1);
      a.push(x0, y0, z0, x1, y0, z0, x1, y1, z1, x0, y0, z0, x1, y1, z1, x0, y1, z1, x0, 0, 0, x0, y1, z1, x0, y0, z0, x1, 0, 0, x1, y0, z0, x1, y1, z1);
    }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    VF.u3Rad = { gl, b, n: a.length / 3 };
    return VF.u3Rad;
  }
