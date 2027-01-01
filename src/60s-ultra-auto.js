  // ==== AUTOS (nur Ultra): DUAL-LOBE KLARLACK, METALLIC-FLAKES, PBR ORM+NORMAL, HDR SPLIT-SUM IBL, BREMSGLUT & REGENTROPFEN (v2.1.12) ====
  // BESTELLT (22.12.2026 / 28.12.2026): Fotorealistische 5-Saeulen-Architektur in Ultra bei fluessigen FPS.
  // Schlaegt das Uebersetzen fehl, zeichnet der bisherige Ultra-Autoshader (vfProgrammTex).
  const VF_U3_AUTO = {
    // Boden neben dem Auto (linear), fuer das Licht von unten: Bahn plus Umgebung.
    boden: { rasen: [0.070, 0.078, 0.045], holz: [0.105, 0.080, 0.055], stein: [0.150, 0.145, 0.135], asphalt: [0.105, 0.105, 0.102], schnee: [0.62, 0.65, 0.70], kies: [0.20, 0.175, 0.14] },
    // Lampen (linear, 1 = weisses Papier in der Sonne): Scheinwerfer (mit tint fuer Halogen/Xenon/LED), Ruecklicht, Bremslicht (sattes Rubinrot).
    front: [8.6, 8.6, 8.6], rueck: [3.1, 0.026, 0.006], brems: [10.8, 0.095, 0.015],
  };
  function vfU3AutoProg(gl, mitRegen) {
    if (vfU3Leicht()) return vfU3AutoProgL(gl, mitRegen);   // 60v-leichte-werkstoffe.js
    const mitR = mitRegen !== false;
    const vollRegen = !vfU3IstIgpu(gl) && !(typeof vfHandy === 'function' && vfHandy());
    const NL = String.fromCharCode(10), lod = gl.getExtension('EXT_shader_texture_lod'), n3 = (v) => 'vec3(' + v.map((x) => x.toFixed(4)).join(', ') + ')';
    gl.getExtension('OES_standard_derivatives');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; uniform mat4 m; uniform mat4 w; uniform mat3 nm; uniform mat4 schM; varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying vec3 vsp; varying vec3 vlp; varying vec3 vln;'
      + 'void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vuv = uv; vn = nm * n; vw = q.xyz; vlp = p; vln = n; vec3 g = vn * inversesqrt(dot(vn, vn) + 1e-12); vsp = (schM * vec4(q.xyz + g * 0.055, 1.0)).xyz * 0.5 + 0.5; }';
    const fs = 'varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying vec3 vsp; varying vec3 vlp; varying vec3 vln; uniform vec3 auge; uniform float objId_;'
      + vfU3Glsl(gl) + vfU3StrahlGlsl() + vfU3SchattenGlsl(!!lod, gl) + vfU3FernSchattenGlsl(gl) + vfU3KarteGlsl() + VF_U3_GLANZ_GLSL
      + 'uniform sampler2D tx; uniform sampler2D rausch; uniform samplerCube umw; uniform float umwAn; uniform float umwHdr; uniform float umwPref;'
      + 'uniform vec3 tint; uniform float emis; uniform float alpha; uniform float am; uniform float licht; uniform float klar; uniform float glas; uniform float lack; uniform float dreck; uniform float nass; uniform float haubeNah; uniform float bodenY; uniform vec3 bodF; uniform vec4 uVrCut; uniform float spbPass;'
      + 'uniform sampler2D ckNm; uniform float ckNmAn; uniform float ckPass; uniform float uInnenPass; uniform sampler2D pbrOrm; uniform float pbrOrmAn; uniform sampler2D brdfLut; uniform float brdfAn; uniform float uZeit; uniform float uTempo; uniform vec2 uRegenOff; uniform vec2 uRegenVel; uniform float uBremsGlut;'
      + (mitR ? ' uniform vec4 uWischer; uniform vec4 uWischerGeo; uniform vec4 uWischerGeo2; uniform vec4 uWischerB; uniform vec4 uWischerGeo2B;' : '')
      // Spiegelbild der Umgebung: v2.1.12 nutzt 256-px HDR Split-Sum GGX-Prefilter (umwPref/umwHdr) oder knackscharfe Live-Cubemap (Haube: Mip 0).
      + 'vec3 umgeb(vec3 r, float ra){ if (umwAn < 0.5) return mix(horF, himF, clamp(r.y * 1.4, 0.0, 1.0)); float lv = umwPref > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : (haubeNah > 0.5 && ra < 0.03 ? 0.0 : max(0.0, log2(ra * ra * 300.0)));'
      + (lod ? ' vec3 raw = textureCubeLodEXT(umw, r, lv).rgb;' : ' vec3 raw = textureCube(umw, r, ra < 0.04 ? -1.5 : max(0.0, lv - 1.0)).rgb;')
      + ' vec3 c = umwHdr > 0.5 ? raw : vonBild(raw); float satR = mix(umwHdr > 0.5 ? 0.96 : 0.88, 1.06, haubeNah * (1.0 - smoothstep(0.02, 0.12, ra))); return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, satR); }'
      // v2.1.27 / v2.1.50: Fotorealistische 3D-Scheiben-Regentropfen nur im Regen-Shader kompilieren (halbe Registerlast bei Trockenheit/Opak/Spiegel/Fern).
      + (mitR ? (typeof vfRegenGlasGlsl === 'function' ? vfRegenGlasGlsl(vollRegen) : 'vec4 wischMaske(vec3 lp, vec3 ln, vec4 uW, vec4 g1, vec4 g2, vec4 uWB, vec4 g2B, float ns){ return vec4(1.0, 0.0, 0.0, 0.0); } vec4 regenGlasOptik(vec3 lp, vec3 ln, float t, vec2 rO, vec2 rV, float ww, float bw, float ar, float ns, vec4 g1){ return vec4(0.0); }') : '')
      + 'void main(){ if (uVrCut.w > 0.5 && vlp.y > uVrCut.y && vlp.z > uVrCut.x && vlp.z < uVrCut.z) discard; vec4 t = texture2D(tx, vuv, haubeNah > 0.5 ? -0.55 : 0.0); vec3 V = auge - vw; float w = length(V); V /= w; float opak = step(1.5, am), amK = clamp(am * (1.0 - opak), 0.0, 1.0), a = mix(alpha, alpha * t.a, amK);'
      // Lichtpunkte, Flecken, Cockpit-Instrumente und Spiegel (licht 0): eigenes Licht, ohne Beleuchtung; opake Autoteile behalten objId_ gegen TAA-/Motion-Blur-Schlieren.
      + ' if (licht < 0.5) { gl_FragColor = vec4(raus(pow(t.rgb, vec3(2.2)) * tint * 1.6), hdrAus_ > 0.5 && objId_ > 0.5 ? 1.0 + objId_ : a); return; }'
      // Normale zur sichtbaren Seite (einschalige Teile wie Fluegel und Splitter von unten); Kotangentenraum-Normalmap (VR-Cockpit + Aussen-Panel-Fugen).
      + ' vec3 N = normalize(vn), gn = cross(dFdx(vw), dFdy(vw)); bool innenRueck = uInnenPass > 0.5 && ckPass < 0.5 && glas < 0.05 && opak < 0.5 && dot(N, V) < -0.05 && vlp.y > 0.45 && vlp.z > -1.45 && vlp.z < 1.15; gn *= dot(gn, V) < 0.0 ? -1.0 : 1.0; if (dot(N, gn) < 0.0) N = -N;'
      + ' if (ckNmAn > 0.5) { float nmSt = ckPass > 0.5 ? 0.78 : (0.52 * (1.0 - smoothstep(22.0, 56.0, w))); if (nmSt > 0.01) { vec3 dp1 = dFdx(vw), dp2 = dFdy(vw); vec2 du1 = dFdx(vuv), du2 = dFdy(vuv); vec3 q2 = cross(dp2, N), q1 = cross(N, dp1); vec3 T_ = q2 * du1.x + q1 * du2.x, B_ = q2 * du1.y + q1 * du2.y; float invM = inversesqrt(max(max(dot(T_, T_), dot(B_, B_)), 1e-12)); vec3 m = texture2D(ckNm, vuv).xyz * 2.0 - 1.0; N = normalize(N + (T_ * invM * m.x + B_ * invM * m.y) * nmSt); } }'
      + ' vec3 tb = mix(t.rgb, vec3(min(dot(t.rgb, vec3(0.299, 0.587, 0.114)) * 1.7, 0.62)), lack); float gum = 1.0 - smoothstep(0.045, 0.07, klar), lk = smoothstep(0.30, 0.50, klar), gl2 = clamp((klar - 0.5) * 2.5, 0.0, 1.0);'
      // Undurchsichtige Scheiben: seidenmatt graublau bedruckt, schwarze Raender und farbige Streifen der Textur bleiben.
      + ' if (opak > 0.5) { float tm = max(t.r, max(t.g, t.b)), be = max(1.0 - smoothstep(0.05, 0.13, tm), smoothstep(0.14, 0.30, t.r - max(t.g, t.b))); tb = mix(vec3(0.395, 0.440, 0.505), t.rgb, be); lk = 1.0; gum = 0.0; }'
      + ' vec3 al = pow(tb, vec3(2.2)) * tint; al = min(al, vec3(0.76)) * 0.92 + 0.0015; al = mix(vec3(dot(al, vec3(0.2126, 0.7152, 0.0722))), al, 1.03);'
      + ' vec4 r1 = texture2D(rausch, vec2(vlp.x + vlp.y * 0.7, vlp.z - vlp.y * 0.4) * 0.31), r2 = texture2D(rausch, vec2(vlp.x - vlp.y * 0.6, vlp.z + vlp.y * 0.8) * 1.7);'
      // Rauheit, Metallic & gebackene Karosserie-AO (ORM-Textur pro Auto in Ultra; analytischer Rueckfall fuer Felgen/Anbauteile).
      + ' float ra = mix(0.44, mix(0.20, 0.09, gl2), lk), f0 = mix(0.040, mix(0.048, 0.076, gl2), lk), met = 0.0, pbrAo = 1.0;'
      + ' if (opak > 0.5) ra = 0.24; ra += 0.035 * (r1.b - 0.5);'
      + ' if (pbrOrmAn > 0.5 && ckPass < 0.5 && opak < 0.5 && glas < 0.05) { vec3 orm = texture2D(pbrOrm, vuv).rgb; pbrAo = mix(0.24, 1.0, orm.r * (0.65 + 0.35 * orm.r)); ra = mix(ra, clamp(orm.g, 0.055, 0.90), 0.78 * (1.0 - gum)); met = orm.b * (1.0 - gum); }'
      + ' else if (ckPass < 0.5 && glas < 0.05 && opak < 0.5 && klar > 0.505 && klar < 0.535) { met = 0.72; ra = min(ra, 0.20); }'
      + ' float hPol = haubeNah * lk * (1.0 - opak) * (1.0 - gum); ra = mix(ra, min(ra, 0.11), hPol); f0 = mix(f0, max(f0, 0.065), hPol);'
      + ' if (gum > 0.0) { al = mix(al, min(al, vec3(0.022)) * (0.8 + 0.4 * r2.b) + vec3(0.0075, 0.0072, 0.0068) * r1.g, gum); ra = mix(ra, 0.74, gum); f0 = mix(f0, 0.028, gum); met *= (1.0 - gum); }'
      + ' if (glas > 0.0 && opak < 0.5) { ra = mix(0.045, 0.024, nass); f0 = 0.048; met = 0.0; if (emis > 0.01) { ra = 0.022; f0 = 0.068; } }'
      // Staubfilm auf waagerechten Flaechen, Dreck unten, Naesse glatt + animierte Regentropfen.
      + ' float st = clamp(N.y, 0.0, 1.0) * smoothstep(0.48, 0.80, r1.r * 0.6 + r2.b * 0.4) * (1.0 - opak) * 0.045 * (1.0 - 0.90 * haubeNah) * (1.0 - nass); al = mix(al, vec3(0.40, 0.37, 0.32), st); ra += st * 0.55;'
      + ' float dz = dreck * (1.0 - smoothstep(0.12, 0.75, vlp.y)); al = mix(al, vec3(0.180, 0.143, 0.100), dz * 0.8); ra = mix(ra, 0.80, dz * 0.8); al *= 1.0 - 0.18 * nass; ra = mix(ra, min(ra, 0.11), nass * (1.0 - 0.6 * gum)); if (spbPass > 0.5) ra = max(ra, 0.30);'
      + (mitR
        ? ' float dropMask = 0.0; float dropRim = 0.0; float dropWet = 0.0; vec2 dropN = vec2(0.0); vec3 dropTr = vec3(1.0, 0.0, 0.0); vec3 dropBr = vec3(0.0, 1.0, 0.0);'
          // v2.1.30: Schwarz ueberklebte Scheibenteile (dunkler Frit / opaker Sonnenblendstreifen in der Glastextur) zeigen von innen keine Regentropfen!
          + ' float klebeFolie = (uInnenPass > 0.5 && glas > 0.05 && opak < 0.5) ? (1.0 - smoothstep(0.045, 0.085, max(t.r, max(t.g, t.b)))) * smoothstep(0.72, 0.88, t.a) : 0.0;'
          + ' if (nass > 0.02 && ckPass < 0.5 && opak < 0.5 && spbPass < 0.5 && klebeFolie < 0.98) { float istGl = step(0.05, glas), flW = max(istGl * (1.0 - klebeFolie), lk * (1.0 - gum) * smoothstep(0.14, 0.45, N.y)); float dFade = 1.0 - smoothstep(16.0, 44.0, w);'
          + '  if (flW * dFade > 0.02) {'
          + '   vec4 wm = istGl > 0.5 ? wischMaske(vlp, vln, uWischer, uWischerGeo, uWischerGeo2, uWischerB, uWischerGeo2B, nass) : vec4(1.0, 0.0, 0.0, 0.0);'
          + '   vec4 dr = regenGlasOptik(vlp, vln, uZeit, uRegenOff, uRegenVel, wm.x, wm.y, wm.z, nass, uWischerGeo);'
          + '   vec3 upR = abs(N.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0); dropTr = normalize(cross(upR, N)); dropBr = cross(N, dropTr);'
          + '   float dSt = (istGl > 0.5 ? 0.44 : 0.14) * nass * flW * dFade; N = normalize(N + (dropTr * dr.x + dropBr * dr.y) * dSt);'
          + '   dropN = dr.xy * nass * flW * dFade; dropMask = dr.z * nass * flW * dFade; dropRim = dr.w * nass * flW * dFade;'
          + '   dropWet = clamp(wm.x * nass + wm.y * 0.7 + wm.z * 0.45, 0.0, 1.0) * istGl * (1.0 - klebeFolie) * dFade; ra = mix(ra, 0.015, dropMask * 0.90); } }'
          // v2.1.72 (Cockpit-Regen-Leistung): Im Cockpit ueberspringt die Frontscheibe teure Lack-/CSM-/PCF-/BRDF-/Flake-Berechnungen auf ~50 % der Bildschirmflaeche!
          + ' if (uInnenPass > 0.5 && glas > 0.05 && opak < 0.5) {'
          + '  if (dropMask <= 0.01 && dropWet <= 0.08) { discard; }'
          + '  vec3 skyB = horF * 0.85 + himF * 0.62;'
          + '  vec3 refrD = normalize(-V + (dropTr * dropN.x + dropBr * dropN.y) * 1.12);'
          + '  vec3 refrC = umgeb(refrD, 0.05);'
          + '  float tirE = dropRim * (0.48 + 0.52 * smoothstep(-0.20, 0.55, dropN.y));'
          + '  float caust = smoothstep(0.04, 0.70, -dropN.y) * dropMask;'
          + '  float glitz = exp(-dot(dropN - vec2(-0.18, -0.36), dropN - vec2(-0.18, -0.36)) * 26.0) * dropMask;'
          + '  vec3 dCol = mix(refrC * 1.25 + skyB * 0.36, skyB * 0.14, clamp(tirE * 1.15, 0.0, 0.88));'
          + '  vec3 sDot = (himF * 1.05 + horF * 0.95 + sonF * 0.55) * (glitz * 2.15 + caust * 0.72);'
          + '  vec3 mCol = skyB * 0.94 + vec3(0.035, 0.042, 0.052);'
          + '  float mA = smoothstep(0.25, 0.95, dropWet) * 0.045;'
          + '  float bA = clamp((dropRim * 0.52 + glitz * 0.65 + caust * 0.25 + dropMask * 0.11) * 1.18, 0.0, 0.68);'
          + '  vec3 outC = mix(mCol, dCol + sDot, clamp(bA * 1.85, 0.0, 1.0));'
          + '  float outA = clamp(0.03 + bA * 0.82 + mA * 0.96, 0.0, 0.78);'
          + '  gl_FragColor = vec4(raus(outC), outA); return; }'
        : '')
      + ' float nv = max(dot(N, V), 0.02), nl = max(dot(N, SONNE), 0.0), h = max(vw.y - bodenY, 0.0); vec3 k = karte(vw, h); float so = 0.0;'
      + ' if (nl > 0.0 && k.r > 0.001) { so = k.r * wolkenSchatten(vw.xz) * (1.0 - autoSchatten(vsp)); if (so > 0.001) so *= (1.0 - fernSchatten(vw, N) * 0.88); }'
      // v2.1.12: Analytische 3D-Kabinen-AO im VR-Cockpit (Fussraum, Unter-Armaturenbrett, Schweller, Dachhimmel).
      + ' float ckDeck = ckPass > 0.5 ? smoothstep(-0.20, -0.68, N.y) : 0.0; float ckAo = 1.0;'
      + ' if (ckPass > 0.5) { float ckF = smoothstep(0.18, 0.68, vlp.y), ckU = 1.0 - 0.55 * (1.0 - smoothstep(0.42, 0.85, vlp.y)) * smoothstep(0.20, 0.92, vlp.z) * smoothstep(0.30, -0.40, N.y);'
      + '  float ckS = 1.0 - 0.32 * smoothstep(0.35, 0.72, abs(vlp.x)) * (1.0 - smoothstep(0.35, 0.88, vlp.y)), ckR = 1.0 - 0.48 * ckDeck - 0.20 * smoothstep(0.88, 1.15, vlp.y);'
      + '  ckAo = clamp(mix(0.42, 1.0, ckF) * ckU * ckS * ckR, 0.24, 1.0); so *= (1.0 - 0.65 * ckDeck) * mix(0.38, 1.0, ckF); }'
      // v2.1.12: Rueckseite von echtem Aussen-Dach & A-Saeulen im Cockpit wie matter Alcantara-Dachhimmel (kein Klarlack/Sonnendurchschein).
      + ' if (innenRueck) { al = mix(al * 0.14, vec3(0.018, 0.019, 0.022), 0.72); ra = max(ra, 0.80); met = 0.0; f0 = 0.032; lk = 0.0; so *= 0.12; ckAo *= 0.48; ckDeck = max(ckDeck, smoothstep(-0.15, -0.60, N.y)); }'
      // Himmel von oben (Halbkugel), Boden von unten: dicht am Boden liegt er im eigenen Schatten. Raeder stecken oben im Radhaus.
      + ' float ob = 0.5 + 0.5 * N.y, ho = smoothstep(0.0, 1.85, h), ra2 = mix(1.0, 1.0 - 0.68 * smoothstep(0.70, 1.45, h), max(gum, step(0.505, klar) * step(klar, 0.535))) * pbrAo * ckAo;'
      + ' vec3 himmel = himF * (ob * (0.56 + 0.44 * ob) * mix(0.58, 1.0, max(ho, ob)) * k.g) + mix(horF, himF, 0.5) * (0.20 * (1.0 - N.y * N.y) * k.g * mix(0.50, 1.0, ho));'
      + ' vec3 unten = bodF * (sonF * (0.72 * mix(0.22, 1.0, k.r)) + himF * 0.85) * ((1.0 - ob) * mix(mix(0.06, 0.68, ho), 1.0, clamp(1.0 + N.y, 0.0, 1.0) * 0.42));'
      // Split-Sum IBL + Dual-Lobe Klarlack + Metallic-Flakes (v2.1.12 / ACC Haubenpolitur).
      + ' vec3 R = reflect(-V, N), F0 = mix(vec3(f0), al, met);'
      + ' vec2 brdf = brdfAn > 0.5 ? texture2D(brdfLut, vec2(nv, clamp(ra, 0.03, 0.98))).rg : vec2(0.0);'
      + ' vec3 envF = brdfAn > 0.5 ? (F0 * brdf.x + vec3(brdf.y)) : (F0 + (max(vec3(1.0 - ra), F0) - F0) * pow(1.0 - nv, 5.0));'
      + ' float oc = mix(mix(0.20, 0.84, ho), 1.0, smoothstep(-0.35, 0.12, R.y)) * mix(0.60, 1.0, k.g) * ra2 * (1.0 - 0.88 * ckDeck);'
      + ' vec3 di = al * ((vec3(1.0) - envF) * (1.0 - met)) * (sonF * (nl * so) + (himmel + unten) * ra2 + vec3(0.45, 0.54, 0.72) * (uBlitz * 0.40 * k.g * ob) + (slN > 0.5 ? strahl(vw, N, 0.06) : vec3(0.0))' + vfStrLichtGlsl('ob') + ');'
      + ' vec3 baseSp = umgeb(R, ra) * (envF * oc * (1.0 + 0.55 * nass * (1.0 - gum)));'
      + ' float paintMask = lk * (1.0 - opak) * (1.0 - gum) * (1.0 - step(0.05, glas)) * (1.0 - ckPass);'
      + ' float cc = paintMask * mix(mix(0.80, 1.0, gl2), 1.0, haubeNah) * (1.0 - dz * 0.88) * (1.0 - smoothstep(0.42, 0.70, ra));'
      + ' float ccRa = mix(0.042, 0.020, max(gl2, nass * 0.85)); ccRa = mix(ccRa, 0.012, haubeNah);' + (mitR ? ' if (dropMask > 0.04) ccRa = mix(ccRa, 0.012, dropMask);' : '')
      + ' float ccF0 = mix(0.045, 0.085, haubeNah);'
      + ' vec2 ccBrdf = (cc > 0.01 && brdfAn > 0.5) ? texture2D(brdfLut, vec2(nv, max(ccRa, 0.02))).rg : vec2(0.92, 0.04);'
      + ' float ccFr = ccF0 + (1.0 - ccF0) * pow(1.0 - nv, mix(4.6, 3.8, haubeNah));'
      + ' float ccEnvF = mix(ccF0 * ccBrdf.x + ccBrdf.y, ccFr, mix(0.35, 0.85, haubeNah)) * cc;'
      + ' float ccOc = mix(oc, max(oc, mix(0.72, 1.0, pbrAo)), haubeNah * 0.65);'
      + ' vec3 ccSp = cc > 0.01 ? umgeb(R, ccRa) * (ccEnvF * ccOc * mix(1.08, 1.52, haubeNah) * (1.0 + 0.35 * nass)) : vec3(0.0);'
      + ' if (so > 0.0) { vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0), vh = max(dot(H, V), 0.0), fx5 = pow(1.0 - vh, 5.0);'
      + '  vec3 fh = F0 + (vec3(1.0) - F0) * fx5;'
      + '  baseSp += sonF * (3.14159 * nl * so * fh * min(ggx(nh, ra) * sicht(nl, nv, ra), spbPass > 0.5 ? 10.0 : 54.0));'
      + '  if (cc > 0.01) { float ccFh = (ccF0 + (1.0 - ccF0) * fx5) * cc; float ccSpecR = max(ccRa, 0.024); ccSp += sonF * (3.14159 * nl * so * ccFh * min(ggx(nh, ccSpecR) * sicht(nl, nv, ccSpecR), spbPass > 0.5 ? 12.0 : 260.0)); }'
      // Dezente Metallic-Micro-Flakes im Basislack (nur auf Nahdistanz, null Flimmern in der Ferne).
      + '  float flFade = paintMask * (1.0 - smoothstep(10.0, 44.0, w)) * (1.0 - dz);'
      + '  if (flFade > 0.01 && spbPass < 0.5) { vec2 flU = vec2(vlp.x * 18.0 + vlp.y * 12.0, vlp.z * 18.0 - vlp.y * 10.0); vec4 fl1 = texture2D(rausch, flU * 0.45), fl2 = texture2D(rausch, flU * 1.15 + 0.37);'
      + '   vec3 Nf = normalize(N + (fl1.rgb - 0.5) * 0.14 + (fl2.rgb - 0.5) * 0.10); float flG = pow(max(dot(Nf, H), 0.0), 42.0) * smoothstep(0.52, 0.88, fl1.a * 0.55 + fl2.r * 0.45);'
      + '   baseSp += sonF * (nl * so * flG * (0.34 + 1.48 * max(met, 0.18)) * flFade) * mix(al * 1.35 + 0.10, vec3(1.0), 0.36); } }'
      + ' vec3 c = (di + baseSp) * (1.0 - clamp(ccEnvF * mix(0.88, 1.05, haubeNah), 0.0, 0.76)) + ccSp;'
      // Fotorealistisches Glas + kristallklare lichtbrechende 3D-Regentropfen (IOR 1.333 Wasserlinse!) in Aussen- UND Cockpit-Ansicht!
      + ' if (glas > 0.0 && opak < 0.5) {'
      + '  float glF = clamp(max(envF.r, 0.04) * 1.15, 0.0, 1.0);'
      + (mitR
        ? '  if (dropMask > 0.01 || dropWet > 0.08) {'
          + '   vec3 refrD = normalize(-V + (dropTr * dropN.x + dropBr * dropN.y) * 1.12);'
          + '   vec3 refrCol = umgeb(refrD, 0.04);'
          + '   vec3 skyBright = horF * 0.85 + himF * 0.62;'
          + '   float tirEdge = dropRim * (0.48 + 0.52 * smoothstep(-0.20, 0.55, dropN.y));'
          + '   float caustic = smoothstep(0.04, 0.70, -dropN.y) * dropMask;'
          + '   float glitz = exp(-dot(dropN - vec2(-0.18, -0.36), dropN - vec2(-0.18, -0.36)) * 26.0) * dropMask;'
          + '   vec3 dropCol = mix(refrCol * 1.25 + skyBright * 0.36, skyBright * 0.14, clamp(tirEdge * 1.15, 0.0, 0.88));'
          + '   vec3 specDot = (himF * 1.05 + horF * 0.95 + sonF * (0.60 * so + 0.25)) * (glitz * 2.15 + caustic * 0.72);'
          + '   vec3 mistCol = skyBright * 0.94 + vec3(0.035, 0.042, 0.052);'
          + '   float innenBoost = uInnenPass > 0.5 ? 1.18 : 0.86;'
          + '   float mistA = smoothstep(0.25, 0.95, dropWet) * (uInnenPass > 0.5 ? 0.045 : 0.055);'
          + '   float beadA = clamp((dropRim * 0.52 + glitz * 0.65 + caustic * 0.25 + dropMask * 0.11) * innenBoost, 0.0, 0.68);'
          + '   vec3 wetC = mix(mistCol, dropCol + specDot, clamp(beadA * 1.85, 0.0, 1.0));'
          + '   float baseA = uInnenPass > 0.5 ? min(a, 0.035) : mix(a, 1.0, glF);'
          + '   c = mix(glas > 0.5 ? (al * 0.30 * himmel + baseSp) : (al * 0.16 * himmel + baseSp * 0.60), wetC + baseSp * 0.38, clamp(beadA + mistA, 0.0, 0.95));'
          + '   a = clamp(baseA + beadA * 0.82 + mistA * 0.96, 0.0, 0.78);'
          + '  } else {'
          + '   a = uInnenPass > 0.5 ? min(a, 0.03) : mix(a, 1.0, glF); if (glas > 0.5) c = al * 0.30 * himmel + baseSp;'
          + '  } }'
        : '  a = uInnenPass > 0.5 ? min(a, 0.03) : mix(a, 1.0, glF); if (glas > 0.5) c = al * 0.30 * himmel + baseSp; }')
      // v2.1.12: Gluehende Bremsscheiben (Schwarzkoerper-Temperaturrampe 240..900 C, dunkle Kuehlschlitze bleiben sichtbar, HDR-Bloom).
      + ' if (uBremsGlut > 0.005) { float bg = clamp(uBremsGlut, 0.0, 1.35), rr = length(vlp.yz), rg = smoothstep(0.152, 0.185, rr) * (1.0 - smoothstep(0.266, 0.280, rr)) * (0.84 + 0.16 * sin(rr * 170.0)) * (0.35 + 0.85 * clamp(tb.r * 1.6, 0.0, 1.0));'
      + '  vec3 bc = mix(vec3(0.75, 0.015, 0.002), vec3(2.2, 0.16, 0.008), smoothstep(0.0, 0.45, bg)); bc = mix(bc, vec3(5.0, 0.92, 0.045), smoothstep(0.40, 0.85, bg)); bc = mix(bc, vec3(8.5, 2.75, 0.30), smoothstep(0.82, 1.25, bg)); c += bc * (bg * bg * 0.92 * rg); }'
      // v2.1.72: Fotorealistische Projektor-/LED- & Rubin-Optik: Blickwinkel-Kollimation, heller Glühkern (HDR), dunkler Reflektorrahmen.
      + ' if (emis > 0.0) { float txMx = max(tb.r, max(tb.g, tb.b)), optK = smoothstep(0.06, 0.72, txMx), hell = 0.16 + 1.06 * optK, colli = 0.44 + 0.56 * pow(nv, 1.85), kern = pow(nv, 4.2) * (0.35 + 0.65 * optK);'
      + '  if (tint.r > 0.7 && tint.g < 0.3) { float brK = smoothstep(2.45, 3.1, emis); vec3 bR = mix(' + n3(VF_U3_AUTO.rueck) + ', ' + n3(VF_U3_AUTO.brems) + ', brK), kR = mix(vec3(5.4, 0.20, 0.04), vec3(16.5, 1.15, 0.20), brK); c += mix(bR, kR, kern * (0.45 + 0.55 * brK)) * (min(emis * 0.46, 1.08) * hell * colli); }'
      + '  else { vec3 bF = ' + n3(VF_U3_AUTO.front) + ' * tint, kF = mix(bF, vec3(14.8, 14.5, 14.0), 0.58); c += mix(bF, kF, kern * 0.72) * (min(emis * 0.44, 1.24) * hell * colli); } }'
      + ' gl_FragColor = vec4(raus(dunst(c, -V, w)), hdrAus_ > 0.5 && objId_ > 0.5 ? 1.0 + objId_ : a); }';
    return vfU3Prog(gl, vs, fs, '#extension GL_OES_standard_derivatives : enable' + NL + (lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : ''));
  }
  // Fuer vfProgrammTex: dasselbe Gewand wie das Programm dort. null = bisheriger Shader.
  function vfU3AutoProgramm(gl) {
    if (!VF.u3 || VF.u3AutoAus) return null;
    try {
      vfU3Texturen(gl);
      const P = vfU3AutoProg(gl, true);
      return { p: P.p, u: P.u, qual: vfU3Stufe() > 1, ultra: vfU3Stufe() > 2, u3: true, f16: new Float32Array(16), f9: new Float32Array(9), pv: new Float32Array(16), schM: new Float32Array(16), ap: P.a.p, an: P.a.n, auv: P.a.uv, _trocken: undefined };
    } catch (e) { VF.u3AutoAus = true; log('Virtuell: neuer Autoshader aus: ' + String(e && e.message || e).slice(0, 300), 'warn'); return null; }
  }
  // v2.1.50 / v2.1.72 (Leistung): schlanker Autoshader ohne Regentropfen-Code fuer trockenes Wetter, opake Cockpit-Teile, Spiegel & ferne NPCs (auch in Quality/Performance!).
  function vfU3AutoTrocken(gl, T) {
    if (!T || !T.u3) return T;
    if (T._trocken !== undefined) return T._trocken || T;
    try {
      const P = vfU3AutoProg(gl, false);
      if (!P || !P.p) return T;
      T._trocken = { p: P.p, u: P.u, qual: T.qual, ultra: T.ultra, u3: true, trocken: true, f16: new Float32Array(16), f9: new Float32Array(9), pv: new Float32Array(16), schM: new Float32Array(16), ap: P.a.p, an: P.a.n, auv: P.a.uv };
      return T._trocken;
    } catch (e) { T._trocken = null; return T; }
  }
  // v2.1.12: Kontinuierliche G-Kraft- & Wind-Integration fuer Scheiben-/Lack-Regentropfen (kein Springen bei Richtungswechsel).
  // Lokale Autoachsen: +X = links, +Z = vorn. Rechtskurve (ay > 0) drueckt Tropfen nach links (+X); Bremsen (ax < 0) nach vorn (+Z);
  // Fahrtwind (-vMs) und Gegenwind schieben sie nach hinten (-Z) ueber Scheibe und Haube; Seitenwind & Drift-Querschlupf schraeg.
  function vfRegenTropfenFluss(dtTest) {
    const R = VF.regenFluss || (VF.regenFluss = { ox: 0, oz: 0, vx: 0, vz: 0, at: performance.now(), bild: -1, fid: -1 });
    const fid = VF.frameId || 0;
    if (dtTest === undefined && fid && R.fid === fid) return R;
    const jetzt = performance.now(), tSek = (typeof VF.frameZeitS === 'number') ? VF.frameZeitS : ((jetzt * 0.001) % 3600);
    const bild = VF.u3Bild || 0;
    if (dtTest === undefined && !fid && R.bild === bild && jetzt - R.at < 4) return R;
    const dt = dtTest !== undefined ? dtTest : Math.min(0.05, Math.max(0.001, (jetzt - R.at) * 0.001));
    R.at = jetzt; R.bild = bild; R.fid = fid;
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
  // v2.1.50: samePass = Folgewagen im selben Durchgang & Programm -> nur fahrzeugspezifische Uniforms aktualisieren!
  function vfU3AutoSetzen(gl, T, lage, samePass) {
    const u = T.u;
    if (samePass) {
      if (u.slN && vfU3Leicht()) vfU3StrahlFuer(gl, u, lage[12], lage[14]);
      if (u.bodenY) gl.uniform1f(u.bodenY, lage[13]);
      if (u.ckNmAn) gl.uniform1f(u.ckNmAn, 0);
      if (u.ckPass) gl.uniform1f(u.ckPass, 0);
      if (u.pbrOrmAn) gl.uniform1f(u.pbrOrmAn, 0);
      return;
    }
    const L = vfU3LichtSetzen(gl, u), S = VF.schatte, F = VF.flaeche, B = VF_U3_AUTO.boden, X = vfU3Texturen(gl);
    if (u.slN && vfU3Leicht()) vfU3StrahlFuer(gl, u, lage[12], lage[14]);
    vfU3KarteBinden(gl, u, 3);
    vfU3FernSchattenBinden(gl, u, 8);
    if (u.rausch) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, X.rausch); if (u._ru !== 4) { gl.uniform1i(u.rausch, 4); u._ru = 4; } }
    if (u.ckNm && u._cku !== 4) { gl.uniform1i(u.ckNm, 4); u._cku = 4; }
    if (u.ckNmAn) gl.uniform1f(u.ckNmAn, 0);
    if (u.ckPass) gl.uniform1f(u.ckPass, 0);
    if (u.uInnenPass) gl.uniform1f(u.uInnenPass, 0);
    if (u.pbrOrm && u._pou !== 4) { gl.uniform1i(u.pbrOrm, 4); u._pou = 4; }
    if (u.pbrOrmAn) gl.uniform1f(u.pbrOrmAn, 0);
    if (u.brdfLut) {
      gl.activeTexture(gl.TEXTURE7);
      gl.bindTexture(gl.TEXTURE_2D, X.brdfLut || X.rausch);
      if (u._bu !== 7) { gl.uniform1i(u.brdfLut, 7); u._bu = 7; }
    }
    if (u.brdfAn) gl.uniform1f(u.brdfAn, X.brdfLut ? 1 : 0);
    if (u.uZeit) gl.uniform1f(u.uZeit, (typeof VF.frameZeitS === 'number') ? VF.frameZeitS : ((performance.now() * 0.001) % 3600));
    if (u.uTempo) {
      const spd = Math.abs(VF.dp ? VF.dp.vx : ((typeof physEngine !== 'undefined' && physEngine.state ? physEngine.state.speedKmh || 0 : 0) / 3.6));
      gl.uniform1f(u.uTempo, spd);
    }
    if ((u.uRegenOff || u.uRegenVel) && vfRegenStaerke() > 0.02) {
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
