  // ==== WERKSTOFFE UND LICHT (nur Ultra): BAHN, BODEN, RAENDER WIE AUF EINEM FOTO ====
  // BESTELLT (22.12.2026): "Mach die Grafik im Ulta-Modus fotorealistisch. Es sollte trotzdem noch flüssig laufen."
  //
  // Eigene Shader fuer die Flaechen, alle mit demselben Licht: Sonne (warm, wirft Schatten), Himmel (kuehl, kommt von
  // ueberall, spiegelt sich flach) und Dunst nach Entfernung. Gerechnet wird in linearem Licht (1 = weisses Papier in der
  // Sonne); die Ausgabe ist im Fotopuffer lineares Licht, sonst (Rueckspiegel, geteiltes Bild, Umgebungskarte, Handy ohne
  // Halbfloat) das fertige Bild mit derselben Tonwertkurve (kamera(), 60o-kamera.js).
  // Feine Strukturen (Asphaltkorn, Halme, Holzfasern) malt die Grafikkarte einmal je Fahrt in Kacheln (vfU3Backen): scharf aus
  // der Naehe, mit Mipmaps ruhig in der Ferne, und die App wird davon nicht groesser.
  // VF.u3 gilt fuer die ganze Fahrt (nicht in AR und VR). Kompiliert etwas nicht, bleibt der bisherige Ultra-Shader.

  function vfU3Moeglich() { return !!(!VF.ar && !VF.marker && !VF.vr && !VF.u3Aus); }   // v2.0.14: auch in Quality und Performance, dort leichter (60v-leichte-werkstoffe.js)
  // Licht je Tageszeit (linear, samt Belichtung): s Sonne (Flaeche senkrecht zur Sonne), h Himmel von oben, hz Horizont, z Zenit,
  // d Dunst zur Sonne. Bewoelkt und Regen nehmen die Sonne weg und machen den Himmel grau (vfU3Licht).
  const VF_U3_LICHT = {
    mittag: { s: [1.24, 1.15, 1.00], h: [0.155, 0.228, 0.355], hz: [0.49, 0.69, 0.93], z: [0.030, 0.128, 0.492], d: [0.96, 0.94, 0.90] },
    morgen: { s: [1.12, 0.86, 0.57], h: [0.158, 0.205, 0.295], hz: [0.84, 0.72, 0.64], z: [0.078, 0.175, 0.43], d: [1.22, 0.91, 0.63] },
    abend: { s: [1.12, 0.60, 0.27], h: [0.152, 0.158, 0.225], hz: [1.02, 0.575, 0.355], z: [0.062, 0.102, 0.265], d: [1.55, 0.78, 0.35] },
    nacht: { s: [0.074, 0.094, 0.134], h: [0.0275, 0.0360, 0.0570], hz: [0.050, 0.063, 0.100], z: [0.0092, 0.0143, 0.0305], d: [0.060, 0.074, 0.114] },
  };
  function vfU3Licht() {
    const z = vfTz(), R = Math.max(0, Math.min(1, vfRegenStaerke())), k = Math.max(R * 0.95, z.bedeckt ? 0.88 : 0);
    const zi = vfU3Raum(), id = z.id || 'mittag', fog = VF.rallye ? VF.rallye.fogCol : null, W = vfU3Licht.war || (vfU3Licht.war = {});
    // Mehrmals je Bild gefragt: unveraenderte Eingaben, dasselbe Licht (ohne erst den Schluessel zu bauen).
    if (VF.u3L && W.L === VF.u3L && W.id === id && W.k === k && W.zi === zi && W.ra === VF.rallye && (!fog || W.f0 === fog[0] && W.f1 === fog[1] && W.f2 === fog[2])) return VF.u3L;
    const L = vfU3LichtNeu(z, R, k, zi, id);
    W.L = L; W.id = id; W.k = k; W.zi = zi; W.ra = VF.rallye; if (fog) { W.f0 = fog[0]; W.f1 = fog[1]; W.f2 = fog[2]; }
    return L;
  }
  function vfU3LichtNeu(z, R, k, zi, id) {
    const key = id + '|' + k.toFixed(2) + (zi ? '|z' : '|') + (VF.rallye ? 'r' + (VF.rallye.fogCol || []).map((x) => x.toFixed(2)).join() : '');
    const M = VF.u3L;
    if (M && M.key === key) return M;
    if (zi) return (VF.u3L = vfU3ZimmerLicht(id, k, key));   // 60u-ultra-zimmer.js
    const B = VF_U3_LICHT[id] || VF_U3_LICHT.mittag, hell = (v) => v[0] * 0.2126 + v[1] * 0.7152 + v[2] * 0.0722, mix = (a, b, f) => a.map((x, i) => x + (b[i] - x) * f);
    const ls = hell(B.s), lh = hell(B.h), grau = (l, w) => [l * (1 - 0.015 * w), l, l * (1 + 0.035 * w)];
    // Unter Wolken: rund ein Drittel des Sonnenlichts kommt als weiches Himmelslicht an.
    const dicht = 1 - 0.35 * R;
    const L = { key, k, s: mix(B.s, grau(ls * 0.07, 0.6), k), h: mix(B.h, grau((lh + ls * 0.30) * dicht, 1), k), hz: mix(B.hz, grau((lh * 1.05 + ls * 0.36) * dicht, 1), k),
      z: mix(B.z, grau((lh * 0.95 + ls * 0.26) * dicht, 1.3), k), d: null };
    // Unter Wolken belichtet die Kamera laenger (im Regen nicht: der soll duester bleiben).
    const bel = id === 'nacht' ? 1 : 1 + 0.45 * Math.max(0, k - 0.95 * R); for (const n of ['s', 'h', 'hz', 'z']) L[n] = L[n].map((x) => x * bel);
    L.R = R; L.d = mix(B.d, L.hz, k);
    if (VF.rallye && VF.rallye.fogCol) { const f = VF.rallye.fogCol.map((x) => vfVonBild(x)); L.hz = mix(L.hz, f, 0.6); L.d = mix(L.d, f, 0.6); }
    VF.u3L = L;
    return L;
  }
  // v2.1.49 / v2.1.50: Erweiterte Wetter-, Sonnen- und Atmosphaerendaten einmal je Frame cachen (1 UBO-Upload statt 25/Frame).
  const VF_U3_EXT = { sd: [0.350880, 0.902262, 0.250628], zeit: 0, nass: 0, wolke: 0, nebelH: 0, blitz: 0, wind: 1, bodenH: 2, cine: 0, _fid: -1, _key: '', _umw: false, _ay: NaN };
  function vfU3WetterDaten(L) {
    const fid = VF.frameId || 0, lKey = L ? L.key : '', umw = !!VF.umwPass;
    const augY = (VF.augeJetzt && isFinite(VF.augeJetzt[1])) ? VF.augeJetzt[1] : 2.5;
    if (fid && VF_U3_EXT._fid === fid && VF_U3_EXT._key === lKey && VF_U3_EXT._umw === umw && VF_U3_EXT._ay === augY) return VF_U3_EXT;
    const z = vfTz(), id = z.id || 'mittag', zi = vfU3Raum();
    const sd = (typeof vfSonne === 'function') ? vfSonne() : VF_U3_EXT.sd;
    VF_U3_EXT.sd = sd;
    const tSek = (typeof VF.frameZeitS === 'number') ? VF.frameZeitS : ((performance.now() * 0.001) % 3600);
    VF_U3_EXT.zeit = tSek;
    const nass = vfSchneeAktiv() ? 0 : Math.max(0, Math.min(1, vfRegenStaerke()));
    VF_U3_EXT.nass = nass;
    VF_U3_EXT.wolke = zi ? -1 : (L ? L.k : 0);
    // Hoehennebel (Tal-/Waldnebel): morgens, abends und im Regen deutlich, mittags dezent, im Zimmer aus.
    const nhBase = zi ? 0 : (id === 'morgen' ? 0.42 : id === 'abend' ? 0.34 : id === 'nacht' ? 0.24 : 0.04);
    VF_U3_EXT.nebelH = zi ? 0 : Math.min(1, nhBase + nass * 0.62);
    const bl = (typeof blitzHell === 'function' && !zi) ? blitzHell() : 0;
    VF_U3_EXT.blitz = Math.max(0, Math.min(1, bl));
    let wndSk = 1;
    if (typeof vfUmgebungsWind === 'function' && !zi) {
      const wv = vfUmgebungsWind(tSek, nass);
      wndSk = Math.max(0.55, Math.min(1.65, Math.hypot(wv[0], wv[1]) / 5.4 + nass * 0.30));
    } else {
      wndSk = 1 + nass * 0.35;
    }
    VF_U3_EXT.wind = zi ? 0.2 : wndSk;
    const bodY = (VF.gel || VF.rallye || VF.autobahn || (typeof vfOwAktiv === 'function' && vfOwAktiv())) && typeof vfHzSpieler === 'function' ? (vfHzSpieler().z || 0) : 0;
    VF_U3_EXT.bodenH = Math.max(0.2, augY - bodY);
    VF_U3_EXT.cine = typeof vfLookIndex === 'function' ? vfLookIndex() : 0;
    VF_U3_EXT._fid = fid; VF_U3_EXT._key = lKey; VF_U3_EXT._umw = umw; VF_U3_EXT._ay = augY;
    return VF_U3_EXT;
  }
  function vfU3LichtSetzen(gl, u) {
    const L = vfU3Licht();
    const dk = vfU3Raum() ? 0 : VF_U3_DUNST.dichte * (1 + 0.7 * L.k * L.k + 4.3 * (L.R || 0) * (L.R || 0)) * (VF.flaeche && VF.flaeche.terr ? VF_U3_DUNST.garten : VF.rallye ? VF_U3_DUNST.rallye : VF.autobahn ? VF_U3_DUNST.autobahn : (VF.frei && VF.frei.openWorld) ? VF_U3_DUNST.openWorld : VF.frei && VF.frei.flugplatz ? VF_U3_DUNST.flug : 1);
    const ext = vfU3WetterDaten(L);
    const hatUbo = vfGl2UboAktiv(gl);
    if (hatUbo) vfGl2UboSetLicht(gl, L, dk, ext);
    if (!hatUbo) {
      if (u.sonF) gl.uniform3f(u.sonF, L.s[0], L.s[1], L.s[2]);
      if (u.himF) gl.uniform3f(u.himF, L.h[0], L.h[1], L.h[2]);
      if (u.horF) gl.uniform3f(u.horF, L.hz[0], L.hz[1], L.hz[2]);
      if (u.zenF) gl.uniform3f(u.zenF, L.z[0], L.z[1], L.z[2]);
      if (u.dunF) gl.uniform3f(u.dunF, L.d[0], L.d[1], L.d[2]);
      if (u.dunstK) gl.uniform1f(u.dunstK, dk);
      if (u.uSonD_) gl.uniform3f(u.uSonD_, ext.sd[0], ext.sd[1], ext.sd[2]);
      if (u.uZeitG) gl.uniform1f(u.uZeitG, ext.zeit);
      if (u.uNassG) gl.uniform1f(u.uNassG, ext.nass);
      if (u.uWolkeG) gl.uniform1f(u.uWolkeG, ext.wolke);
      if (u.uNebelH) gl.uniform1f(u.uNebelH, ext.nebelH);
      if (u.uBlitz) gl.uniform1f(u.uBlitz, ext.blitz);
      if (u.uWind) gl.uniform1f(u.uWind, ext.wind);
      if (u.uBodenH) gl.uniform1f(u.uBodenH, ext.bodenH);
      if (u.uCine) gl.uniform1f(u.uCine, ext.cine);
    }
    if (u.fenF) vfU3ZimmerSetzen(gl, u);
    if (u.slN) { const A = VF.umwPass ? null : VF.u3A; gl.uniform1f(u.slN, A ? A.s : 0); if (A && A.s) { gl.uniform4fv(u.slp, A.sp); gl.uniform4fv(u.slf, A.sf); gl.uniform4fv(u.slr, A.sr); } }
    return L;
  }
  // Dunst: Anteil 1 - exp(-(Weg * dichte)^hoch); in 1000 Einheiten (500 m) rund ein Achtel, in 5000 zwei Drittel; im Regen das Sechsfache.
  // Im Garten um die Terrasse gilt der wirkliche Massstab (1 Einheit ~ 1 cm), auf dem Modellflugplatz fast (~ 10 cm): dort ist die Luft klar.
  const VF_U3_DUNST = { dichte: 1 / 4700, hoch: 1.18, garten: 0.18, rallye: 1.7, autobahn: 1.15, openWorld: 0.85, flug: 0.15 };
  const VF_U3_SONNE = 'vec3(0.350880, 0.902262, 0.250628)';
  // Gemeinsame GLSL-Teile: Ausgabe, Dunst (inkl. Hoehennebel & Gewitterblitz), Wolkenschatten, Bodenkarte, Glanz.
  function vfU3Glsl(gl) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    if (vfU3Leicht()) return vfU3GlslL(g);
    const igpu = vfU3IstIgpu(g);
    const lUbo = vfGl2UboAktiv(g)
      ? vfGl2LichtUboGlsl(g)
      : 'uniform float hdrAus_; uniform vec3 sonF; uniform vec3 himF; uniform vec3 horF; uniform vec3 dunF; uniform float dunstK; uniform vec3 uSonD_; uniform float uZeitG; uniform float uNassG; uniform float uWolkeG; uniform float uNebelH; uniform float uBlitz; uniform float uWind; uniform float uBodenH; uniform float uCine; #define SONNE uSonD_\n';
    const wolken = igpu
      ? 'float wolkenSchatten(vec2 xz){ if (uWolkeG < -0.5) return 1.0; float wk = clamp(uWolkeG, 0.0, 1.0), k = clamp(wk * (1.0 - wk) * 3.8 + 0.20 * (1.0 - wk), 0.0, 1.0); if (k < 0.01) return 1.0;'
        + ' vec2 p = xz * 0.0022 + vec2(uZeitG * 0.0085, uZeitG * 0.0046); float w1 = sin(p.x * 1.7 + p.y * 0.9) * cos(p.y * 1.5 - p.x * 0.8); return 1.0 - smoothstep(0.10, 0.70, 0.5 + 0.42 * w1) * k * 0.34; }'
      : 'float wolkenSchatten(vec2 xz){ if (uWolkeG < -0.5) return 1.0; float wk = clamp(uWolkeG, 0.0, 1.0), k = clamp(wk * (1.0 - wk) * 3.8 + 0.20 * (1.0 - wk), 0.0, 1.0); if (k < 0.01) return 1.0;'
        + ' vec2 p = xz * 0.0022 + vec2(uZeitG * 0.0085, uZeitG * 0.0046); float w1 = sin(p.x * 1.7 + sin(p.y * 1.3 + 0.6)) * cos(p.y * 1.5 + sin(p.x * 1.1));'
        + ' float w2 = sin(p.x * 3.4 - p.y * 2.1 + 1.9) * cos(p.y * 2.9 + p.x * 1.6); return 1.0 - smoothstep(0.10, 0.70, 0.5 + 0.34 * w1 + 0.18 * w2) * k * 0.34; }';
    const dunstF = igpu
      ? 'vec3 dunst(vec3 c, vec3 r, float w){ float x = w * dunstK, f = 1.0 - exp2(-x * (0.83377 + 3.51598 * x) / (1.0 + 1.97511 * x));'
        + ' if (uNebelH > 0.005) { float avgH = max(0.0, uBodenH + 0.5 * r.y * min(w, 1200.0)); float hf = uNebelH * (1.0 - exp2(-w * (0.00069 + 0.00252 * uNassG) * exp2(-avgH * 0.0433))); f = clamp(1.0 - (1.0 - f) * (1.0 - hf * 0.72), 0.0, 0.96); }'
        + ' vec2 h = r.xz * inversesqrt(dot(r.xz, r.xz) + 1e-4), sDir = normalize(SONNE.xz + vec2(1e-5)); float s = max(dot(h, sDir), 0.0);'
        + ' vec3 fc = mix(horF, dunF, s * s * 0.8) + vec3(0.45, 0.52, 0.68) * (uBlitz * 0.55); return mix(c, fc, f); }'
      : 'vec3 dunst(vec3 c, vec3 r, float w){ float f = 1.0 - exp(-pow(w * dunstK, ' + VF_U3_DUNST.hoch.toFixed(2) + '));'
        + ' if (uNebelH > 0.005) { float avgH = max(0.0, uBodenH + 0.5 * r.y * min(w, 1200.0)); float hf = uNebelH * (1.0 - exp(-w * (0.00048 + 0.00175 * uNassG) * exp(-avgH * 0.030))); f = clamp(1.0 - (1.0 - f) * (1.0 - hf * 0.72), 0.0, 0.96); }'
        + ' vec2 h = r.xz * inversesqrt(dot(r.xz, r.xz) + 1e-4), sDir = normalize(SONNE.xz + vec2(1e-5)); float s = max(dot(h, sDir), 0.0);'
        + ' vec3 fc = mix(horF, dunF, s * s * 0.8) + vec3(0.45, 0.52, 0.68) * (uBlitz * 0.55); return mix(c, fc, f); }';
    return lUbo
      + (igpu ? vfKameraGlslFast() : vfKameraGlsl())
      + 'vec3 raus(vec3 c){ return hdrAus_ > 0.5 ? c : kamera(c); }'
      + wolken + dunstF + vfVonBildGlsl();
  }
  // Lichtkegel der Scheinwerfer bei Nacht (hoechstens vier Autos): auf Boden, Halmen, Baeumen und anderen Autos dieselbe Rechnung. weich: Anteil, der
  // nicht vom Einfallswinkel abhaengt (der Boden bekaeme das flache Licht sonst kaum zu sehen).
  const VF_U3_STRAHL = 4;
  function vfU3StrahlGlsl() {
    if (vfU3Leicht() && !vfU3Dunkel()) return 'const float slN = 0.0; vec3 strahl(vec3 p, vec3 N, float weich){ return vec3(0.0); }';
    const n = VF_U3_STRAHL;
    return 'uniform vec4 slp[' + n + ']; uniform vec4 slf[' + n + ']; uniform vec4 slr[' + n + ']; uniform float slN;'
      + 'vec3 strahl(vec3 p, vec3 N, float weich){ vec3 s = vec3(0.0); if (slN > 0.5) for (int i = 0; i < ' + n + '; i++) { if (float(i) < slN && slp[i].w > 0.5) { vec3 L = slp[i].xyz - p; float invW = 1.0 / max(slp[i].w, 1.0); vec3 Ls = L * invW; float a = 1.0 - dot(Ls, Ls); if (a > 0.0) {'
      + ' float d2 = dot(L, L); L *= inversesqrt(d2 + 0.03); float r = max(-dot(L, slr[i].xyz), 0.0), r2 = r * r, r4 = r2 * r2, r8 = r4 * r4; s += slf[i].rgb * (r8 * r8 * (0.72 + 0.60 * r8 * r8 * r8) * a * a / (1.0 + d2 * 0.0025) * smoothstep(2.0, 20.0, d2) * mix(max(dot(N, L), 0.0), 1.0, weich)); } } } return s; }';
  }
  function vfU3SchattenGlsl(lod, gl) {   // lod: feste Stufe; WebGL 2 nutzt 4x (iGPU: 2x IGN+TAA) Hardware-2x2-PCF
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    if (vfGl2HwSchatten(g)) {
      if (vfU3IstIgpu(g)) {
        return 'uniform highp sampler2DShadow sch; uniform float schatt; uniform vec2 schK; uniform float bildNr;'
          + 'float autoSchatten(vec3 s){ if (schatt < 0.5 || s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998 || s.z > 1.0) return 0.0;'
          + ' float w = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * bildNr, vec2(0.06711056, 0.00583715)))) * 6.2832, z = s.z - schK.y;'
          + ' vec2 d = vec2(cos(w), sin(w)) * (schK.x * 0.62);'
          + ' float lit = texture(sch, vec3(s.xy + d, z)) + texture(sch, vec3(s.xy - d, z));'
          + ' return 1.0 - lit * 0.5; }';
      }
      return 'uniform highp sampler2DShadow sch; uniform float schatt; uniform vec2 schK; uniform float bildNr;'
        + 'float autoSchatten(vec3 s){ if (schatt < 0.5 || s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998 || s.z > 1.0) return 0.0;'
        + ' float w = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * bildNr, vec2(0.06711056, 0.00583715)))) * 6.2832, lit = 0.0, z = s.z - schK.y;'
        + ' for (int i = 0; i < 4; i++) { float f = float(i), r = sqrt((f + 0.5) * 0.25) * schK.x, a = w + f * 2.39996;'
        + '  lit += texture(sch, vec3(s.xy + vec2(cos(a), sin(a)) * r, z)); }'
        + ' return 1.0 - lit * 0.25; }';
    }
    return 'uniform sampler2D sch; uniform float schatt; uniform vec2 schK; uniform float bildNr;'
      + 'float autoSchatten(vec3 s){ if (schatt < 0.5 || s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998 || s.z > 1.0) return 0.0;'
      + ' float w = fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * bildNr, vec2(0.06711056, 0.00583715)))) * 6.2832, g = 0.0;'
      + ' for (int i = 0; i < 8; i++) { float f = float(i), r = sqrt((f + 0.5) * 0.125) * schK.x, a = w + f * 2.39996;'
      + '  g += step(dot(' + (lod ? 'texture2DLodEXT(sch, s.xy + vec2(cos(a), sin(a)) * r, 0.0)' : 'texture2D(sch, s.xy + vec2(cos(a), sin(a)) * r)') + ', vec4(1.0, 0.003921569, 0.0000153787, 0.0000000603086)), s.z - schK.y); }'
      + ' return g * 0.125; }';
  }
  // v2.1.49 (2-Cascade CSM): Fernschatten der Architektur (Startbruecken, Tribuenen, Boxengebaeude, Mauern) auf Einheit 8 (nur Desktop Ultra HW-PCF).
  function vfU3FernSchattenGlsl(gl) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    if (!vfGl2HwSchatten(g) || vfU3Leicht()) return 'float fernSchatten(vec3 p, vec3 N){ return 0.0; }';
    if (vfU3IstIgpu(g)) {
      return 'uniform highp sampler2DShadow sch2; uniform mat4 schM2; uniform float schatt2; uniform vec2 schK2;'
        + 'float fernSchatten(vec3 p, vec3 N){ if (schatt2 < 0.5) return 0.0;'
        + ' vec3 s = (schM2 * vec4(p + N * 0.22 + SONNE * 0.18, 1.0)).xyz * 0.5 + 0.5;'
        + ' float b = min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y)); if (b <= 0.002 || s.z >= 0.999 || s.z <= 0.0) return 0.0;'
        + ' return (1.0 - texture(sch2, vec3(s.xy, s.z - schK2.y))) * smoothstep(0.002, 0.085, b); }';
    }
    return 'uniform highp sampler2DShadow sch2; uniform mat4 schM2; uniform float schatt2; uniform vec2 schK2;'
      + 'float fernSchatten(vec3 p, vec3 N){ if (schatt2 < 0.5) return 0.0;'
      + ' vec3 s = (schM2 * vec4(p + N * 0.22 + SONNE * 0.18, 1.0)).xyz * 0.5 + 0.5;'
      + ' float b = min(min(s.x, 1.0 - s.x), min(s.y, 1.0 - s.y)); if (b <= 0.002 || s.z >= 0.999 || s.z <= 0.0) return 0.0;'
      + ' float fade = smoothstep(0.002, 0.085, b), z = s.z - schK2.y, r = schK2.x;'
      + ' float lit = (texture(sch2, vec3(s.xy + vec2(-r, -r * 0.6), z)) + texture(sch2, vec3(s.xy + vec2(r, -r * 0.6), z))'
      + '  + texture(sch2, vec3(s.xy + vec2(-r * 0.6, r), z)) + texture(sch2, vec3(s.xy + vec2(r * 0.6, r), z))) * 0.25;'
      + ' return (1.0 - lit) * fade; }';
  }
  function vfU3FernSchattenBinden(gl, u, einheit) {
    if (!u || !u.sch2) return;
    const unit = einheit === undefined ? 8 : einheit;
    const S2 = VF.schatte2, hat2 = !!(S2 && S2.fertig && VF.schM2 && !VF.umwPass && !VF.spiegelPass);
    if (u.schatt2) gl.uniform1f(u.schatt2, hat2 ? 1 : 0);
    if (u.schM2) gl.uniformMatrix4fv(u.schM2, false, hat2 ? VF.schM2 : VF_EINS);
    if (u.schK2) gl.uniform2f(u.schK2, hat2 ? (1.45 / S2.size) : 0.001, 0.0016);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, (hat2 ? S2.tex : null) || vfGl2LeerSchatten(gl));
    if (u._s2u !== unit) { gl.uniform1i(u.sch2, unit); u._s2u = unit; }
  }
  // Bodenkarte (vfU3KarteTakt, 60r-ultra-natur.js): r Sonne, g Himmel, b Naehe zur Strecke, je Weltpunkt am Boden; links in der Textur der
  // nahe Ausschnitt (fein), rechts der weite. Hoehere Punkte rutschen entlang der Sonnenrichtung auf den Boden zurueck.
  function vfU3KarteGlsl(gl) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    if (vfU3Leicht() || vfU3IstIgpu(g)) return vfU3KarteGlslL();
    return 'uniform sampler2D sbTx; uniform vec4 sbB; uniform vec4 sbF; uniform float sbAn; float klB;'
      + 'vec3 karte(vec3 p, float h){ vec4 c = vec4(1.0, 1.0, 0.0, 0.0); klB = 0.0; if (sbAn < 0.5) return c.rgb; vec2 q = p.xz - vec2(0.388888, 0.277777) * h, a = (q - sbB.xy) * sbB.zw, b = (q - sbF.xy) * sbF.zw, r = abs(a - 0.5), s = abs(b - 0.5);'
      + ' float ka = 1.0 - smoothstep(0.43, 0.49, max(r.x, r.y)), kb = 1.0 - smoothstep(0.44, 0.49, max(s.x, s.y));'
      + ' c = mix(c, texture2D(sbTx, vec2(0.5 + clamp(b.x, 0.001, 0.999) * 0.5, b.y)), kb); c = mix(c, texture2D(sbTx, vec2(clamp(a.x, 0.001, 0.999) * 0.5, a.y)), ka); klB = c.a; return c.rgb; }';   // klB: Streckenlicht (60k5)
  }
  const VF_U3_GLANZ_GLSL = 'float ggx(float nh, float r){ float a = r * r, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }'
    + 'float sicht(float nl, float nv, float r){ float k = r * r * 0.5; return 0.25 / ((nl * (1.0 - k) + k) * (nv * (1.0 - k) + k)); }'
    + 'float fres(float f0, float c, float r){ float x = 1.0 - c, x2 = x * x; return f0 + (max(1.0 - r, f0) - f0) * x2 * x2 * x; }';

  function vfU3Prog(gl, vs, fs, ext) {
    const NL = String.fromCharCode(10), p = vfProgHolen(gl, 'precision highp float;' + vs, (ext || '') + '#ifdef GL_FRAGMENT_PRECISION_HIGH' + NL + 'precision highp float;' + NL + '#else' + NL + 'precision mediump float;' + NL + '#endif' + NL + VF_ROH + fs);
    if (!p) return { p, u: {}, a: {}, f16: null };   // Vorlauf (vfU3Vorab)
    const u = {}, a = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS), m = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
    for (let i = 0; i < n; i++) { const f = gl.getActiveUniform(p, i); u[f.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, f.name); }
    for (let i = 0; i < m; i++) { const f = gl.getActiveAttrib(p, i); a[f.name] = gl.getAttribLocation(p, f.name); }
    return { p, u, a, f16: new Float32Array(16) };
  }

  // Alle Programme der Fahrt im Voraus anstossen (vfProgHolen, 60o-kamera.js). stufe 0: was von Boden und Strecke nicht abhaengt, gleich am
  // Anfang; stufe 1: der Rest, sobald die Flaechen gebaut sind.
  function vfU3Vorab(gl, stufe) {
    if (!VF.u3 || VF.gl !== gl) return;
    const V = vfVorabStand(gl), tu = (fn) => { try { fn(); } catch (e) { /* meldet sich beim ersten Gebrauch */ } };
    V.an = true;
    try {
      if (!stufe) { tu(() => vfU3TexturenBacken(gl)); if (!vfU3Leicht()) tu(() => vfFotoBauen(gl)); return; }
      const F = VF.flaeche, R = VF.rallye, A = VF.autobahn, W = new Set(), fertig = VF.u3P ? VF.u3P.hart : {};
      if (!F && !R && !A) return;
      const rasen = !!(F && F.art && F.art.art === 'rasen'), ba = F ? (F.echt ? 'asphalt' : vfBahnArt()) : '';
      const kuppelAn = typeof vfU3KuppelAktiv === 'function' ? vfU3KuppelAktiv(gl) : vfU3Leicht();
      const nassJetzt = !vfSchneeAktiv() && vfRegenStaerke() > 0.005;
      tu(() => vfU3AutoProg(gl)); if (vfU3Stufe() > 1 && !kuppelAn) tu(() => vfU3HimmelProg(gl)); if (kuppelAn) { tu(() => vfU3HimmelProg(gl, true)); tu(() => vfU3KuppelProg(gl, !vfU3Leicht() && !!vfFotoHdrTyp(gl))); } if (vfU3Leicht() && vfU3Dunkel()) tu(() => vfU3LampenKProg(gl)); if (vfU3Stufe() > 1 && vfSpbBelag() > 0) tu(() => vfSpbWeichProg(gl));
      if (F && !F.openWorld) {
        W.add('rand'); W.add(ba === 'asphalt' || ba === 'matte' ? ba : 'bahn');
        for (const B of F.belag || []) W.add(B.art === 'kies' || B.art === 'beton' ? B.art : 'asphalt');
        if (rasen && !F.echt) W.add('kies');
        if (!rasen) W.add(F.art.art === 'flaeche' ? 'platten' : 'holz');
        if (F.terr || F.bruecke) W.add('beton');
        if (F.karussell) W.add('karussell');
        if (F.poster) W.add('poster');
        W.forEach((w) => { const wk = (!vfU3Leicht() && !nassJetzt) ? (w + '|t') : w; if (!fertig[wk]) tu(() => vfU3HartProg(gl, w, nassJetzt || vfU3Leicht())); });
        if (rasen || F.terr) tu(() => vfU3GrasProg(gl));
        if (vfU3Raum()) { if (vfU3Leicht()) { tu(() => vfU3WandProg(gl, true)); tu(() => vfU3WandBildProg(gl)); } else tu(() => vfU3WandProg(gl)); }
      }
      if (F && !vfU3Raum() || R || A) { tu(() => vfU3BaumProg(gl)); tu(() => vfU3KarteProg(gl)); }
      if (vfU3HalmeAn()) tu(() => vfU3HalmeProg(gl));
      if (R && !R.res) tu(() => (vfU3Leicht() ? vfU3RallyeProgL(gl) : vfU3RallyeProg(gl)));
    } finally { V.an = false; try { gl.flush(); } catch (e) { /* egal */ } }
  }

  // ---- Kacheln backen ----
  // Im geteilten Bild ist beim Zeichnen nur eine Haelfte freigegeben (Scissor): gebacken wird immer ohne diese Grenze.
  function vfU3OhneSchere(gl, fn) {
    const an = gl.isEnabled(gl.SCISSOR_TEST);
    if (an) gl.disable(gl.SCISSOR_TEST);
    try { return fn(); } finally { if (an) gl.enable(gl.SCISSOR_TEST); }
  }
  // Zufall und Rauschen, das sich nahtlos wiederholt (n = Zellen je Kachel).
  const VF_U3_RAUSCH_GLSL = 'float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }'
    + 'vec2 h2(vec2 p){ vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }'
    + 'float vn(vec2 p, vec2 n, float s){ vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0); vec2 a = mod(i, n), b = mod(i + 1.0, n); s *= 17.13;'
    + ' return mix(mix(h1(a + s), h1(vec2(b.x, a.y) + s), f.x), mix(h1(vec2(a.x, b.y) + s), h1(b + s), f.x), f.y); }'
    + 'float fbm(vec2 u, vec2 n, float s){ float w = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { w += a * vn(u * n, n, s + float(i)); n *= 2.0; a *= 0.5; } return w / 0.96875; }';
  function vfU3Kachel(gl, w, h, wdh) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wdh === false ? gl.CLAMP_TO_EDGE : gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wdh === false ? gl.CLAMP_TO_EDGE : gl.REPEAT);
    return t;
  }
  function vfU3Fertig(gl, t, aniso) {
    gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    const an = gl.getExtension('EXT_texture_filter_anisotropic');
    if (an && aniso > 1) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
    return t;
  }
  // Ein Vollbild-Shader in eine neue Kachel; frag schreibt gl_FragColor aus uv (0..1). eingang: Textur 'q' (z. B. Hoehe fuer Normalen) oder
  // zwei Texturen ['q', 'q2'].
  function vfU3Backen(gl, w, h, frag, aniso, eingang) {
    const P = vfU3Prog(gl, 'attribute vec2 a; varying vec2 uv; void main(){ uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }', 'varying vec2 uv; uniform sampler2D q;' + VF_U3_RAUSCH_GLSL + frag);
    if (!P.p) return null;
    const t = vfU3Kachel(gl, w, h), fb = gl.createFramebuffer(), war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, w, h); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(P.p);
    const ein = Array.isArray(eingang) ? eingang : [eingang];
    if (P.u.q2) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, ein[1] || null); gl.uniform1i(P.u.q2, 1); }
    if (P.u.q) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, ein[0] || null); gl.uniform1i(P.u.q, 0); }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(P.a.a); gl.vertexAttribPointer(P.a.a, 2, gl.FLOAT, false, 8, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(P.a.a);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteBuffer(b); gl.deleteProgram(P.p);
    if (P.u.q2) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); }
    if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE); if (war[2]) gl.enable(gl.BLEND);
    return vfU3Fertig(gl, t, aniso || 1);
  }
  // v2.1.12 (Split-Sum IBL): 128x128 GGX DFG BRDF-Integrationstabelle (einmal beim Start auf der GPU gebacken, ~2 ms).
  // R = F0-Skala, G = Fresnel-Offset fuer Basis- und Klarlack-Spiegelung (ohne Bit-Operatoren fuer WebGL 1 + 2).
  function vfU3BrdfLutBacken(gl) {
    const P = vfU3Prog(gl,
      'attribute vec2 a; varying vec2 uv; void main(){ uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }',
      'varying vec2 uv;'
      + 'float vdc(float n){ float r = 0.0, f = 0.5; for (int k = 0; k < 7; k++) { float h = floor(n * 0.5); r += (n - 2.0 * h) * f; n = h; f *= 0.5; } return r; }'
      + 'void main(){ float nv = clamp(uv.x, 0.004, 1.0), ra = clamp(uv.y, 0.025, 1.0), a = ra * ra, a2 = a * a, k = a * 0.5;'
      + ' vec3 V = vec3(sqrt(max(1.0 - nv * nv, 0.0)), 0.0, nv); float A = 0.0, B = 0.0;'
      + ' for (int i = 0; i < 64; i++) { float fi = float(i); vec2 Xi = vec2((fi + 0.5) * 0.015625, vdc(fi));'
      + '  float phi = 6.2831853 * Xi.x, cosT = sqrt((1.0 - Xi.y) / (1.0 + (a2 - 1.0) * Xi.y)), sinT = sqrt(max(1.0 - cosT * cosT, 0.0));'
      + '  vec3 H = vec3(cos(phi) * sinT, sin(phi) * sinT, cosT), L = normalize(2.0 * dot(V, H) * H - V);'
      + '  if (L.z > 0.0) { float nl = max(L.z, 0.0), nh = max(H.z, 1e-4), vh = max(dot(V, H), 0.0);'
      + '   float g = (nl / (nl * (1.0 - k) + k)) * (nv / (nv * (1.0 - k) + k)), gv = (g * vh) / max(nh * nv, 1e-4), x = 1.0 - vh, x2 = x * x, fc = x2 * x2 * x;'
      + '   A += (1.0 - fc) * gv; B += fc * gv; } }'
      + ' gl_FragColor = vec4(clamp(A * 0.015625, 0.0, 1.0), clamp(B * 0.015625, 0.0, 1.0), 0.0, 1.0); }');
    if (!P.p) return null;
    const t = vfU3Kachel(gl, 128, 128, false), fb = gl.createFramebuffer(), war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, 128, 128); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.useProgram(P.p);
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(P.a.a); gl.vertexAttribPointer(P.a.a, 2, gl.FLOAT, false, 8, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(P.a.a);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteBuffer(b); gl.deleteProgram(P.p);
    if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE); if (war[2]) gl.enable(gl.BLEND);
    return t;
  }
  // Steine einer Schicht: r Entfernung zur Zellgrenze, g Zufall je Stein, b Abstand zur Mitte.
  const VF_U3_STEIN_GLSL = 'vec3 stein(vec2 u, vec2 n){ vec2 p = u * n, i = floor(p), f = fract(p); float d1 = 9.0, d2 = 9.0; vec2 id = vec2(0.0);'
    + ' for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)), z = mod(i + o, n); vec2 r = o + 0.12 + 0.76 * h2(z + 3.7) - f; float d = dot(r, r);'
    + '  if (d < d1) { d2 = d1; d1 = d; id = z; } else if (d < d2) d2 = d; }'
    + ' return vec3(sqrt(d2) - sqrt(d1), h1(id + 9.1), sqrt(d1)); }';
  function vfU3Texturen(gl) { const T = VF.u3T; return T && T.gl === gl ? T : vfU3OhneSchere(gl, () => vfU3TexturenBacken(gl)); }
  function vfU3TexturenBacken(gl) {
    const t0 = performance.now(), igpu = vfU3IstIgpu(gl), klein = vfU3Mobil() || igpu, N = klein ? 512 : 1024;
    const AF = igpu ? Math.min(4, VF_U3_L[vfU3Stufe()].aniso) : VF_U3_L[vfU3Stufe()].aniso;
    const X = { gl };
    // Rauschen: r, g weiche Wolken (verschieden), b mittleres Rauschen, a feines Korn.
    X.rausch = vfU3Backen(gl, 512, 512, 'void main(){ gl_FragColor = vec4(fbm(uv, vec2(4.0), 1.0), fbm(uv, vec2(5.0), 7.0), fbm(uv, vec2(16.0), 13.0), 0.5 * vn(uv * 256.0, vec2(256.0), 21.0) + 0.5 * vn(uv * 128.0, vec2(128.0), 23.0)); }', 4);
    // Asphalt: Splitt in zwei Koernungen im Bitumen + feine Quarz-Glanzkoerner. Erst Hoehe (a) und Helligkeit (r), dann r Helligkeit, gb Neigung, a Rauheit.
    const roh = vfU3Backen(gl, N, N, VF_U3_STEIN_GLSL + 'void main(){ vec3 a = stein(uv, vec2(96.0)), b = stein(uv + 0.37, vec2(190.0)); float g = fbm(uv, vec2(48.0), 5.0);'
      + ' float ha = smoothstep(0.02, 0.42, a.x) * (0.55 + 0.45 * a.y), hb = smoothstep(0.02, 0.5, b.x) * (0.4 + 0.4 * b.y); float da = step(0.34, a.y);'
      + ' float h = max(ha * da, hb * 0.82) * 0.85 + 0.15 * g; float k = ha * da > hb * 0.82 ? a.y * 1.35 : b.y; float qz = step(0.955, fract(k * 19.37)) * smoothstep(0.36, 0.68, h);'
      + ' float c = mix(0.24, 0.38 + 0.52 * fract(k * 7.31), smoothstep(0.16, 0.54, h)) * (0.84 + 0.30 * g) + qz * 0.22; gl_FragColor = vec4(clamp(c, 0.0, 1.0), fract(k * 3.17), g, h); }', 1);
    X.asphalt = vfU3Backen(gl, N, N, 'void main(){ vec2 e = vec2(1.0 / ' + N + '.0, 0.0); vec4 c = texture2D(q, uv); float dx = texture2D(q, uv + e.xy).a - texture2D(q, uv - e.xy).a, dy = texture2D(q, uv + e.yx).a - texture2D(q, uv - e.yx).a;'
      + ' gl_FragColor = vec4(c.r, clamp(vec2(dx, dy) * 0.92 + 0.5, 0.0, 1.0), clamp(0.56 + 0.34 * (1.0 - c.a) + 0.12 * (c.g - 0.5) - step(0.92, c.r) * 0.18, 0.34, 0.94)); }', AF, roh);
    gl.deleteTexture(roh);
    // Kies: runde Steine in drei Groessen, Farbe aus dem Zufall. rg Farbe (hell, warm), b Neigung zur Sonne, a Hoehe.
    const kr = vfU3Backen(gl, N, N, VF_U3_STEIN_GLSL + 'void main(){ vec3 a = stein(uv, vec2(26.0)), b = stein(uv + 0.21, vec2(44.0)), c = stein(uv + 0.63, vec2(80.0));'
      + ' float ha = sqrt(clamp(a.x * 2.2, 0.0, 1.0)) * step(0.52, a.y), hb = sqrt(clamp(b.x * 2.2, 0.0, 1.0)) * 0.74 * step(0.3, b.y), hc = sqrt(clamp(c.x * 2.2, 0.0, 1.0)) * 0.5;'
      + ' float h = max(ha, max(hb, hc)); float k = h == ha ? a.y : h == hb ? b.y : c.y; gl_FragColor = vec4(fract(k * 11.3), fract(k * 5.7), fbm(uv, vec2(8.0), 3.0), h); }', 1);
    X.kies = vfU3Backen(gl, N, N, 'void main(){ vec2 e = vec2(1.0 / ' + N + '.0, 0.0); vec4 c = texture2D(q, uv); float dx = texture2D(q, uv + e.xy).a - texture2D(q, uv - e.xy).a, dy = texture2D(q, uv + e.yx).a - texture2D(q, uv - e.yx).a;'
      + ' float so = 0.0; for (int i = 1; i <= 6; i++) so = max(so, texture2D(q, uv + vec2(0.814, 0.581) * float(i) * e.x * 2.0).a - c.a - float(i) * 0.055);'
      + ' vec3 n = normalize(vec3(-dx * 3.8, 1.0, -dy * 3.8)); float l = max(dot(n, vec3(0.3509, 0.9023, 0.2506)), 0.0) * (1.0 - smoothstep(0.02, 0.16, so));'
      + ' gl_FragColor = vec4(0.45 + 0.55 * c.r, 0.4 + 0.6 * c.g, l * 0.94, 0.22 + 0.78 * smoothstep(0.0, 0.7, c.a)); }', AF, kr);
    gl.deleteTexture(kr);
    if (vfU3Leicht() || igpu) X.wies = vfU3WiesBacken(gl, N);
    X.gras = vfU3GrasBacken(gl, N, klein, AF);
    if (!X.gras) throw new Error('keine Instanzen');
    X.mittel = vfU3Mittel(gl, X.gras);
    if (!X.mittel) return null;   // Vorlauf
    X.brdfLut = vfU3BrdfLutBacken(gl);
    X.ms = Math.round(performance.now() - t0);
    VF.u3T = X;
    log('Virtuell: Ultra-Kacheln gebacken (' + X.ms + ' ms).', 'info');
    return X;
  }
  // Rasen von oben: viele gebogene Halme (Instanzen) in eine nahtlose Kachel, mit Tiefe; Fuss dunkel (Halme verdecken das Licht),
  // Spitzen hell, einzelne trockene Halme und Klee. rgb Farbe samt eigenem Schatten (Mittel etwa 0,5), a Hoehe.
  const VF_U3_GRAS = { n: 26000, kachel: 6.5 };
  function vfU3GrasBacken(gl, N, klein, aniso) {
    const ext = gl.getExtension('ANGLE_instanced_arrays');
    if (!ext) return null;
    const P = vfU3Prog(gl, 'attribute vec2 e; attribute vec4 i0; attribute vec4 i1; varying vec3 vf; varying float vh; varying float vk;'
      + 'void main(){ float t = e.y; float w = i0.z; vec2 d = vec2(cos(w), sin(w)), q = vec2(-d.y, d.x); float l = i1.x, b = i1.y * (1.0 - t * t * 0.92);'
      + ' float hz = sin(t * 1.35) * i1.z; vec2 p = i0.xy + d * (l * (1.0 - cos(t * 1.35)) * 0.95 + l * 0.18 * t) + q * (e.x * b + i0.w * l * t * t * 0.4);'
      + ' gl_Position = vec4(p * 2.0 - 1.0, 0.98 - hz * 1.7, 1.0); vh = hz / 0.95; vk = e.x;'
      + ' float r = i1.w; vec3 g = mix(vec3(0.14, 0.29, 0.068), vec3(0.27, 0.41, 0.105), fract(r * 7.0)); if (r > 0.91) g = vec3(0.52, 0.44, 0.22); else if (r > 0.86) g = vec3(0.34, 0.35, 0.15); vf = g * (0.80 + 0.38 * fract(r * 13.0)); }',
      'varying vec3 vf; varying float vh; varying float vk; void main(){ float k = 0.13 + 1.08 * smoothstep(0.0, 0.85, vh); k *= 1.0 - 0.24 * abs(vk) - 0.10 * step(vk, 0.0); gl_FragColor = vec4(vf * k * 1.18, clamp(vh, 0.0, 1.0)); }');
    if (!P.p) return {};
    let s = 4711; const z = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    const n0 = klein ? 14000 : VF_U3_GRAS.n, D = new Float32Array(n0 * 16); let n = 0;
    for (let i = 0; i < n0; i++) {
      const kurz = i < n0 * 0.45, l = kurz ? 0.018 + z() * 0.022 : 0.032 + z() * 0.045, x = z(), y = z(), r = [z() * 6.2832, (z() - 0.5) * 1.6, l, 0.0011 + z() * 0.0013, kurz ? 0.12 + z() * 0.38 : 0.38 + z() * 0.57, z()], w = l * 1.8;
      // v2.0.14: die Kachel ist nahtlos, also gibt es Halme am Rand auch gegenueber; der Rest nur einmal (vorher zeichnete die Karte alle neunmal).
      for (const u of [0, 1, -1]) for (const v of [0, 1, -1]) { const X = x + u, Y = y + v; if (X > -w && X < 1 + w && Y > -w && Y < 1 + w && n < n0 * 2) { D[n * 8] = X; D[n * 8 + 1] = Y; D.set(r, n * 8 + 2); n++; } }
    }
    const eck = []; for (let k = 0; k < 4; k++) { const a = k / 4, b = (k + 1) / 4; eck.push(-1, a, 1, a, 1, b, -1, a, 1, b, -1, b); }
    const t = vfU3Kachel(gl, N, N), fb = gl.createFramebuffer(), rb = gl.createRenderbuffer(), b0 = gl.createBuffer(), b1 = gl.createBuffer();
    const war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, N, N); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, rb);
    gl.viewport(0, 0, N, N); gl.enable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND);
    gl.clearColor(0.036, 0.032, 0.016, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.useProgram(P.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, b0); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(eck), gl.STATIC_DRAW); gl.enableVertexAttribArray(P.a.e); gl.vertexAttribPointer(P.a.e, 2, gl.FLOAT, false, 8, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b1); gl.bufferData(gl.ARRAY_BUFFER, D.subarray(0, n * 8), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(P.a.i0); gl.vertexAttribPointer(P.a.i0, 4, gl.FLOAT, false, 32, 0); ext.vertexAttribDivisorANGLE(P.a.i0, 1);
    gl.enableVertexAttribArray(P.a.i1); gl.vertexAttribPointer(P.a.i1, 4, gl.FLOAT, false, 32, 16); ext.vertexAttribDivisorANGLE(P.a.i1, 1);
    ext.drawArraysInstancedANGLE(gl.TRIANGLES, 0, eck.length / 2, n);
    ext.vertexAttribDivisorANGLE(P.a.i0, 0); ext.vertexAttribDivisorANGLE(P.a.i1, 0);
    [P.a.e, P.a.i0, P.a.i1].forEach((x) => gl.disableVertexAttribArray(x));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteRenderbuffer(rb); gl.deleteBuffer(b0); gl.deleteBuffer(b1); gl.deleteProgram(P.p);
    if (!war[0]) gl.disable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE); if (war[2]) gl.enable(gl.BLEND);
    return vfU3Fertig(gl, t, aniso || VF_U3_L[vfU3Stufe()].aniso);
  }

  // ---- Autos auf dem Boden: Lampen und Dunkel unter dem Wagen ----
  // Bis 2.0.3 lagen Licht und Schatten der Autos als weiche Flecken auf der Bahn. Jetzt rechnet der Boden sie selbst: jede Lampe ist eine
  // Lichtquelle an ihrem Platz (Spiegelung sitzt dort, wo Auge und Lampe es vorgeben, nah am Stossfaenger), und der Himmel wird
  // unter und neben jedem Wagen vom Wagenkasten verdeckt.
  const VF_U3_AUTOS = { lampen: 12, autos: 6 };
  function vfU3AutosGlsl(gl, mitNass) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null), igpu = vfU3IstIgpu(g);
    const n = igpu ? 6 : VF_U3_AUTOS.lampen, m = igpu ? 4 : VF_U3_AUTOS.autos, nassAn = mitNass !== false;
    return 'uniform vec4 lp[' + n + ']; uniform vec4 lf[' + n + ']; uniform vec4 lr[' + n + ']; uniform float lN; uniform vec4 au[' + m + ']; uniform float auY[' + m + ']; uniform float auN; uniform vec2 auM;'
      // v2.1.12 / v2.1.50 / v2.1.51: engerer Schweller-/Unterboden-Kontaktschatten + 4 Reifen-Aufstandsflaechen (mit Fruehabbruch & iGPU-SIMD16-Registerbudget).
      + 'float unterAuto(vec3 p){ if (auN < 0.5) return 1.0; float o = 1.0; for (int i = 0; i < ' + m + '; i++) { if (float(i) >= auN) break; vec2 d = p.xz - au[i].xy; if (dot(d, d) > 34.0) continue; vec2 l = vec2(d.x * au[i].w + d.y * au[i].z, d.x * au[i].z - d.y * au[i].w), a = abs(l), q = a - auM;'
      + (igpu
        ? '  float e = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), k = e < 0.0 ? 0.82 + 0.16 * (1.0 - smoothstep(-0.72, 0.0, e)) : 0.76 * exp2(-3.10 * e) + 0.14 * exp2(-1.04 * e);'
          + '  vec2 tp = (a - vec2(auM.x * 0.86, auM.y * 0.62)) / vec2(max(auM.x * 0.28, 0.15), max(auM.y * 0.22, 0.20));'
          + '  k = max(k, 0.88 * exp2(-dot(tp, tp) * 2.38)); o *= 1.0 - k * (1.0 - smoothstep(0.65, 1.9, abs(p.y - auY[i]))); } return o; }'
        : '  float e = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), k = e < 0.0 ? 0.82 + 0.16 * (1.0 - smoothstep(-0.72, 0.0, e)) : 0.76 * exp(-e * 2.15) + 0.14 * exp(-e * 0.72);'
          + '  vec2 tp = (a - vec2(auM.x * 0.86, auM.y * 0.62)) / vec2(max(auM.x * 0.28, 0.15), max(auM.y * 0.22, 0.20));'
          + '  k = max(k, 0.88 * exp(-dot(tp, tp) * 1.65)); o *= 1.0 - k * (1.0 - smoothstep(0.65, 1.9, abs(p.y - auY[i]))); } return o; }')
      + 'uniform float lGl; vec3 lDif; vec3 lSpe; void lampen(vec3 p, vec3 N, vec3 V, float nv, float ra, float f0){ lDif = vec3(0.0); lSpe = vec3(0.0); if (lN < 0.5) return;'
      + (nassAn ? ' bool nassSpec = uNassG > 0.08; bool hatSpec = (lGl > 0.5) || nassSpec; vec3 T_ = vec3(1.0, 0.0, 0.0), B_ = vec3(0.0, 0.0, 1.0);'
        + ' if (nassSpec) { T_ = normalize(cross(N, V) + vec3(1e-4, 0.0, 0.0)); B_ = cross(N, T_); }'
        + ' float anisoK = nassSpec ? (uNassG * (0.45 + 0.75 * (1.0 - nv))) : 0.0; float f0L = max(f0, 0.04 * uNassG);'
        : ' bool hatSpec = (lGl > 0.5); float f0L = f0;')
      + ' for (int i = 0; i < ' + n + '; i++) { if (float(i) >= lN) break; if (lp[i].w <= 0.5) continue; vec3 L = lp[i].xyz - p; float invW = 1.0 / max(lp[i].w, 1.0); vec3 Ls = L * invW; float a = 1.0 - dot(Ls, Ls); if (a > 0.0) {'
      + '  float d2 = dot(L, L), id = inversesqrt(d2 + 0.03); L *= id; float nl = max(dot(N, L), 0.0), r = -dot(L, lr[i].xyz), k = smoothstep(-0.35, 0.75, r);'
      + '  if (k > 0.001 && nl > 0.001) { vec3 E = lf[i].rgb * (k * a * a * id * id * nl); lDif += E;'
      + '   if (hatSpec) { vec3 H = normalize(V + L); float nh = max(dot(N, H), 0.0), b = min(1.0, ra + lf[i].w * id);'
      + '    float spec = (lGl > 0.5) ? min(ggx(nh, b) * sicht(nl, nv, b), 30.0) : 0.0;'
      + (nassAn ? '    if (nassSpec) { float ht = dot(H, T_), hb = dot(H, B_); float at = max(0.035, b * 0.42), ab = max(0.16, min(0.75, b * 2.15 + 0.24));'
        + '     float dn = nh * nh + (ht * ht) / (at * at) + (hb * hb) / (ab * ab); spec += min(1.0 / (3.14159 * at * ab * dn * dn) * sicht(nl, nv, max(at, 0.06)), 26.0) * anisoK; }' : '')
      + '    lSpe += E * (3.14159 * spec * fres(f0L, max(dot(H, V), 0.0), 0.0)); } } } } }';
  }
  // Einmal je Bild und Auge: die naechsten Autos mit Umriss, Schein- und Ruecklichtern.
  function vfU3AutosSammeln(auge) {
    const n = VF_U3_AUTOS.lampen, m = VF_U3_AUTOS.autos;
    const A = VF.u3A || (VF.u3A = { lp: new Float32Array(n * 4), lf: new Float32Array(n * 4), lr: new Float32Array(n * 4), au: new Float32Array(m * 4), auY: new Float32Array(m), sp: new Float32Array(VF_U3_STRAHL * 4), sf: new Float32Array(VF_U3_STRAHL * 4), sr: new Float32Array(VF_U3_STRAHL * 4), n: 0, m: 0, s: 0, t: -1, x: 0, z: 0 });
    const t = VF.u3Bild || 0;
    if (A.t === t && A.x === auge[0] && A.z === auge[2]) return A;
    A.t = t; A.x = auge[0]; A.z = auge[2]; A.n = A.m = A.s = 0;
    const L = VF_AUTO.L, B = VF_AUTO.B, dunkel = vfUltraDaemmer(), tag = 1 - Math.min(1, dunkel), S = vfU3Licht(), hell = Math.min(1, (S.s[1] + S.h[1]) / 0.6);
    const alle = vfUltraAutos().map((c) => { const x = c.x - auge[0], z = c.y - auge[2]; return { c, d: x * x + z * z }; }).filter((o) => o.d < 170 * 170).sort((a, b) => a.d - b.d), autos = alle.slice(0, m);
    vfU3NahSetzen(A, alle);
    // Tags sieht man von den Lampen nur einen zarten Glanz auf nassem/glattem Boden, bei Daemmerung/Nacht tragen sie das Bild.
    const nassL = (typeof vfSchneeAktiv === 'function' && vfSchneeAktiv()) ? 0 : (typeof vfRegenStaerke === 'function' ? vfRegenStaerke() : 0);
    const nachtK = Math.max(0, Math.min(1, dunkel));
    const istOwA = typeof vfOwAktiv === 'function' && vfOwAktiv();
    const kV = istOwA ? (0.055 + 0.52 * nachtK + 0.22 * nassL * (1 - nachtK)) : (0.11 + 0.56 * hell + 0.22 * nassL);
    const kR = istOwA ? (0.028 + 0.30 * nachtK + 0.16 * nassL * (1 - nachtK)) : (0.065 + 0.30 * hell + 0.18 * nassL);
    const strahl = Math.max(0, dunkel - 0.22) / 1.28 * 5.8 + nassL * 1.15;
    const strahlWeit = (VF.gel || VF.autobahn || istOwA) ? 145 : 105;
    const lampe = (x, y, z, w, f, r, dx, dy, dz, hoch) => { if (A.n >= n) return; const o = A.n++ * 4; A.lp.set([x, y + hoch, z, w], o); A.lf.set([f[0], f[1], f[2], r], o); A.lr.set([dx, dy, dz, hoch], o); };   // hoch: ueber dem Boden (60v3-lampenkarte.js)
    autos.forEach(({ c, d }, i) => {
      const w = c.h * Math.PI / 180, fx = Math.sin(w), fz = -Math.cos(w), rx = -fz, rz = fx;
      const y = (istOwA && typeof vfOwBoden === 'function')
        ? vfOwBoden(c.x, c.y, i === 0 ? VF.owLastYM : undefined).z
        : (VF.hoehe ? vfHz(c.x, c.y, c.h).z : VF.gel ? vfGelH(c.x, c.y) : 0);
      A.au.set([c.x, c.y, fx, -fz], i * 4); A.auY[i] = y; A.m = i + 1;
      const an = c.licht === true ? 1 : (c.licht || 0), anVorn = c.keinFront ? 0 : an, zwei = i < 2 && d < 45 * 45, sig = zwei ? [-1, 1] : [0];
      const swT = typeof vfSwTintFuer === 'function' ? vfSwTintFuer(c.modell || c.id || (i === 0 ? VF.modell : '')) : [0.88, 0.94, 1.0];
      if (anVorn > 0) for (const s of sig) lampe(c.x + fx * L * 0.5 + rx * B * 0.34 * s, y, c.y + fz * L * 0.5 + rz * B * 0.34 * s, 10, [swT[0] * 1.04 * kV * anVorn / sig.length, swT[1] * 1.04 * kV * anVorn / sig.length, swT[2] * 1.08 * kV * anVorn / sig.length], zwei ? 0.11 : 0.32, fx, -0.24, fz, 1.05);
      if (anVorn > 0 && strahl > 0.02 && A.s < VF_U3_STRAHL) { const o = A.s++ * 4, k = strahl * anVorn; A.sp.set([c.x + fx * L * 0.35, y + 2.0, c.y + fz * L * 0.35, strahlWeit], o); A.sf.set([swT[0] * 1.08 * k, swT[1] * 1.06 * k, swT[2] * 1.06 * k, 0], o); A.sr.set([fx * 0.9925, -0.122, fz * 0.9925, 2.0], o); }
      const rot = (c.bremst ? 3.2 : 1.05) * (an > 0 ? 1 : c.bremst ? 0.95 : 0) * kR;
      if (rot > 0) for (const s of sig) lampe(c.x - fx * L * 0.49 + rx * B * 0.30 * s, y, c.y - fz * L * 0.49 + rz * B * 0.30 * s, 10.5, [1.14 * rot / sig.length, 0.048 * rot / sig.length, 0.016 * rot / sig.length], zwei ? 0.28 : 0.48, -fx, -0.2, -fz, 1.5);
    });
    // v2.1.75: Nahe Verkehrs-Scheinwerfer & Bremslichter auf Autobahn / Costa Corsa in die Bodenbeleuchtung einspeisen.
    if ((VF.autobahn || istOwA) && (nachtK > 0.18 || nassL > 0.18) && A.n < n && typeof vfVerkehrNaechsteLichter === 'function') {
      const vl = vfVerkehrNaechsteLichter(auge[0], auge[2], Math.min(6, n - A.n));
      const vSk = Math.max(nachtK * 0.85, nassL * 0.45);
      for (let i = 0; i < vl.length && A.n < n; i++) {
        const lt = vl[i];
        const p = (lt.power || 1) * vSk * (lt.kind === 'head' ? kV : kR);
        if (p < 0.015) continue;
        lampe(lt.x, lt.y, lt.z, lt.rad || 14, [lt.col[0] * p, lt.col[1] * p, lt.col[2] * p], lt.kind === 'head' ? 0.26 : 0.44, lt.fx || 0, -0.22, lt.fz || 1, lt.kind === 'head' ? 1.05 : 1.35);
      }
    }
    return A;
  }

  // ---- Flaechen: harte Werkstoffe (Kunststoff, Asphalt, Holz, Stein, Beton, Kies, Lack) und Rasen ----
  // Je Werkstoff ein eigener, kleiner Shader (gebaut, wenn er gebraucht wird): der Teil in VF_U3_WERK setzt Farbe al, Rauheit ra, Glanz f0, Neigung nd
  // und Spiegelanteil mk (fuer die Spiegelung im Bild); Licht, Schatten und Dunst sind fuer alle gleich.
  const VF_U3_WERK = {
    // Kunststoffbahn: schwarzes, seidenmattes ABS, hauchduenner Staub. Das Trapezmuster (Glanzkanal der Textur) schimmert nur im Glanz.
    bahn: 'al = al * 0.36 + vec3(0.0090, 0.0086, 0.0081); float st = smoothstep(0.35, 0.85, r1.r * 0.5 + r3.b * 0.5); al += vec3(0.0060, 0.0057, 0.0050) * st; vec4 n = texture2D(rausch, P * 1.7, -0.8), n2 = texture2D(rausch, P * 5.3);'
      + ' ra = 0.295 - 0.12 * (t.a - 0.74) + 0.030 * (r3.r - 0.5) + 0.05 * (n.a - 0.5) + 0.05 * st; f0 = 0.042; es = 0.25; nd = ((n.gb - 0.5) * 0.010 + (vec2(n2.a, n.a) - 0.5) * 0.012) * exp(-w * 0.025); mk = 0.59 + 0.20 * (t.a - 0.74);'
      // Einzelne Staubkoerner und Fussel, nur aus der Naehe zu sehen.
      + ' float ko = smoothstep(0.80, 0.86, n2.b * 0.55 + r2.a * 0.45) * exp(-w * 0.05); al += vec3(0.055, 0.053, 0.049) * ko;'
      // Staubfilm (60m-material.js): waechst mit der Fahrzeit, die Autos wischen die Ideallinie frei.
      + ' if (staubZeit > 0.0) { float sd = clamp(staubZeit * (1.0 - texture2D(staubTx, (P - staubBox.xy) * staubBox.zw).r) * (0.55 + 0.45 * r2.r + 0.45 * n.a), 0.0, 1.0); al += vec3(0.0300, 0.0285, 0.0255) * sd; ra += 0.13 * sd; mk *= 1.0 - 0.45 * sd; }',
    // Asphalt: dunkler Anthrazit-Rennasphalt mit 3-Skalen-Splittkorn, Quarzglitzern, Gummispur-Ideallinie (t.a + vc + laengs
    // gezogene Abriebstreifen), Fertigerbahnen & Teernaehten (t.rgb) sowie realistischem Streiflicht-Himmelsschimmer.
    asphalt: 'vec2 Qp = vec2(P.x * 0.8 - P.y * 0.6, P.x * 0.6 + P.y * 0.8), Rp = vec2(P.x * 0.6 + P.y * 0.8, P.y * 0.6 - P.x * 0.8);'
      + ' vec4 a1 = texture2D(korn, P * 0.33, -0.8), a2 = texture2D(korn, Qp * 0.083, -0.8), a3 = texture2D(korn, Rp * 0.92, -0.6);'
      + ' float h = a1.r * 0.56 + a2.r * 0.28 + a3.r * 0.22, ma = rein ? 1.0 : (1.0 - geo) * smoothstep(0.50, 0.66, dot(t.rgb, vec3(0.3, 0.6, 0.1)));'
      + ' if (gel > 0.5 && !rein) {'
      + '  float tl = dot(t.rgb, vec3(0.299, 0.587, 0.114)), isBahn = smoothstep(0.085, 0.155, t.a);'
      + '  float st1 = texture2D(rausch, vec2(vuv.x * 2.8, vuv.y * 0.085)).b, st2 = texture2D(rausch, vec2(vuv.x * 8.6 + 0.17, vuv.y * 0.23)).a;'
      + '  float skids = smoothstep(0.28, 0.78, st1 * 0.58 + st2 * 0.42);'
      + '  float gum = clamp(smoothstep(0.15, 0.72, t.a) * (0.66 + 0.48 * skids) + clamp((0.96 - vc.r) * 2.15, 0.0, 0.68) * isBahn * (0.72 + 0.36 * st2), 0.0, 1.0); gummi = gum;'
      + '  float tar = smoothstep(0.76, 0.86, t.a) * isBahn;'
      + '  vec3 gr = vec3(0.088, 0.090, 0.096) * h * (0.78 + 0.28 * r1.r + 0.20 * r3.g) * clamp(tl * 3.15, 0.36, 1.38) * clamp(vc, 0.38, 1.16);'
      + '  gr *= mix(1.0, 0.68 + 0.08 * a1.r, gum) * (1.0 - 0.30 * tar);'
      + '  float qz = smoothstep(0.86, 0.97, a3.r * 0.65 + a1.r * 0.35) * (1.0 - 0.55 * gum) * exp(-w * 0.028);'
      + '  al = gr + vec3(0.018, 0.019, 0.021) * qz;'
      + '  ra = mix(clamp(a1.a * 0.90 + 0.08, 0.54, 0.84), 0.48 + 0.08 * a3.r, gum * 0.76); ra = mix(ra, 0.40, tar * 0.85); ra = mix(ra, 0.24, qz * 0.65);'
      + '  nd = ((a1.gb - 0.5) * 1.05 + (a3.gb - 0.5) * 0.44) * exp(-w * 0.026) * (1.0 - 0.38 * gum) + (a2.gb - 0.5) * 0.22;'
      + '  f0 = 0.041 + 0.011 * gum + 0.012 * tar + 0.022 * qz; es = 0.85; mk = 0.0;'
      + ' } else {'
      + '  vec3 gr = vec3(0.096, 0.097, 0.100) * h * (0.74 + 0.38 * r1.r + 0.28 * r3.g) * mix(vec3(1.0), clamp(vc * 1.08, 0.0, 1.3), 0.7);'
      + '  al = mix(gr, (rein ? vc : pow(t.rgb, vec3(2.2))) * 0.58 * (0.74 + 0.48 * a1.r), ma); ra = mix(clamp(a1.a * 0.92 + 0.06, 0.52, 0.86), 0.55, ma);'
      + '  nd = (a1.gb - 0.5) * 0.95 * exp(-w * 0.028) + (a2.gb - 0.5) * 0.18; f0 = 0.040; es = 0.80; mk = 0.0; }',
    // Kies: warm-goldener europaeischer geharkter Kies (Zolder-Referenz) mit parallelen Harkenrillen und plastischem Kiesel-Relief.
    kies: 'vec4 k1 = texture2D(korn, P * 0.25, -0.6), k2 = texture2D(korn, vec2(P.x * 0.6 + P.y * 0.8, P.y * 0.6 - P.x * 0.8) * 0.075);'
      + ' float rPh = (P.x * 1.65 + P.y * 0.82 + r1.r * 2.3 + r3.g * 1.4) * 6.283185, rS = sin(rPh), rC = cos(rPh), rF = 1.0 - smoothstep(45.0, 240.0, w);'
      + ' vec3 st = mix(vec3(0.255, 0.192, 0.110), vec3(0.455, 0.372, 0.236), k1.r) * mix(vec3(0.95, 0.91, 0.82), vec3(1.13, 0.99, 0.78), k1.g);'
      + ' al = st * k1.a * mix(0.50 + 0.82 * k1.b, 1.0, smoothstep(40.0, 260.0, w)) * (0.72 + 0.48 * k2.r) * (0.86 + 0.28 * r1.r) * (1.0 + 0.15 * rS * rF) * clamp(vc * 1.05, 0.45, 1.25);'
      + ' nd = (vec2(k1.r - k2.r, k1.g - 0.5) * 0.74 + vec2(0.89, 0.45) * (rC * 0.44)) * rF; ra = 0.88 - 0.08 * k1.r; f0 = 0.032;',
    beton: 'vec4 b1 = texture2D(korn, P * 0.12); al = mix(al, vec3(0.36, 0.35, 0.33) * clamp(vc, 0.2, 1.2), 0.55) * (0.70 + 0.32 * r1.r + 0.22 * r2.g) * (0.86 + 0.24 * b1.r); ra = 0.78; nd = (b1.gb - 0.5) * 0.3 * exp(-w * 0.03);',
    // Nordschleife Karussell & Kleines Karussell: verwitterte dunkelgraue gerippte Betonplatten mit Querfugen & Gummispur-Glanz.
    karussell: 'vec4 b1 = texture2D(korn, P * 0.24, -0.7), b2 = texture2D(korn, P * 0.068, -0.5);'
      + ' float fv = fract(vuv.y * 2.0), fugeK = 1.0 - smoothstep(0.010, 0.032, min(fv, 1.0 - fv));'
      + ' float gum = clamp(smoothstep(0.14, 0.72, t.a), 0.0, 1.0); gummi = gum;'
      + ' al = al * (0.84 + 0.22 * r1.r + 0.14 * r2.g) * (0.80 + 0.36 * b1.r) * (1.0 - 0.35 * fugeK);'
      + ' ra = mix(clamp(0.76 + 0.10 * (b1.a - 0.5) + 0.12 * fugeK, 0.58, 0.90), 0.44 + 0.08 * b2.r, gum * 0.75);'
      + ' nd = ((b1.gb - 0.5) * 0.58 + (b2.gb - 0.5) * 0.18) * exp(-w * 0.028) * (1.0 - 0.30 * gum);'
      + ' f0 = 0.042 + 0.010 * gum; es = 0.78; mk = 0.0;',
    matte: 'al = al * 0.92 + 0.010; ra = 0.58 + 0.08 * (r2.b - 0.5); vec4 n = texture2D(rausch, P * 1.1); nd = (n.rg - 0.5) * 0.03; mk = 0.10;',
    // Bedruckte Matte (Druckbild): das Foto darauf ist grob, aus der Naehe kommen Splitt (graue Stellen), Druckkorn und leichte Wellen des Stoffs dazu.
    druck: 'float mx = max(al.r, max(al.g, al.b)), mn = min(al.r, min(al.g, al.b)), gr = (1.0 - smoothstep(0.18, 0.42, (mx - mn) / max(mx, 0.004))) * (1.0 - smoothstep(0.22, 0.40, mx)); vec4 a1 = texture2D(korn, P * 0.31, -0.8), n = texture2D(rausch, P * 0.83, -0.8), n2 = texture2D(rausch, vec2(P.x * 0.6 - P.y * 0.8, P.x * 0.8 + P.y * 0.6) * 0.29, -0.6);'
      + ' al = al * 0.64 + 0.004; al *= mix(0.72 + 0.34 * n.a + 0.22 * n2.a, 0.56 + 0.92 * a1.r, gr); ra = 0.52 + 0.10 * (r3.r - 0.5) + 0.08 * (n.a - 0.5); nd = (r2.rg - 0.5) * 0.030 + (a1.gb - 0.5) * (0.35 * gr * exp(-w * 0.04)); es = 0.4; mk = 0.10;',
    // Modellflugplatz (flug_bahn: ein Bild mit vier Streifen): Landebahn, Betonvorfeld, Helipad und Kiesplatz als Werkstoff, aus dem Bild kommen nur die
    // aufgemalten Linien, die Plattenfugen und der Reifenabrieb. Der vierte Streifen (Rasen) entfaellt, dort liegt die Wiese.
    flugfeld: 'float rg = floor(clamp(vuv.y, 0.0, 0.999) * 4.0), lu = dot(t.rgb, vec3(0.3, 0.6, 0.1)), ge = smoothstep(0.24, 0.38, t.r - t.b), pa; vec2 Q = vec2(P.x * 0.8 - P.y * 0.6, P.x * 0.6 + P.y * 0.8);'
      + ' vec4 a1 = texture2D(korn, P * 0.15, -0.8), a2 = texture2D(korn, Q * 0.041, -0.8), n = texture2D(rausch, Q * 0.19, -0.8); float h = a1.r * 0.70 + a2.r * 0.40;'
      + ' if (rg < 0.5) { float gum = clamp(dot(texture2D(tx, vuv, 3.0).rgb, vec3(0.3333)) * 3.4, 0.55, 1.0); al = vec3(0.118, 0.116, 0.114) * h * (0.74 + 0.40 * r1.r + 0.28 * r3.g) * gum; pa = smoothstep(0.52, 0.74, lu); ra = a1.a; nd = (a1.gb - 0.5) * 0.7 * exp(-w * 0.02) + (a2.gb - 0.5) * 0.15; }'
      + ' else if (rg < 1.5) { al = vec3(0.345, 0.335, 0.310) * (0.72 + 0.34 * r1.r + 0.22 * r2.g) * (0.80 + 0.36 * a1.r) * (0.55 + 0.45 * smoothstep(0.50, 0.60, lu)); pa = max(smoothstep(0.80, 0.89, lu), ge); ra = 0.80; }'
      + ' else if (vuv.x < 0.5) { al = vec3(0.205, 0.207, 0.213) * h * (0.76 + 0.36 * r1.r + 0.24 * r2.g); pa = max(smoothstep(0.76, 0.88, lu), ge); ra = a1.a; }'
      + ' else { al = vec3(0.330, 0.285, 0.215) * (0.42 + 0.72 * a1.r + 0.34 * n.a) * (0.80 + 0.40 * r2.b); pa = smoothstep(0.80, 0.90, lu); ra = 0.92; }'
      + ' al = mix(al, mix(vec3(0.66, 0.66, 0.64), vec3(0.62, 0.40, 0.035), ge) * (0.66 + 0.40 * a1.r + 0.14 * r2.r), pa * 0.94); ra = mix(ra, 0.55, pa); f0 = 0.035; mk = 0.0;',
    // Waldposter der Modellanlage: matter Fotodruck an der Wand.
    poster: 'al = al * 0.80 + 0.004; ra = 0.55; f0 = 0.035; mk = 0.0;',
    // Randstreifen: lackierter Kunststoff bzw. verwitterter FIA-Beton-Kerb mit Gummiabrieb & Koernung (nie wie Plastiksticker).
    rand: 'al = min(al, vec3(gel > 0.5 ? 0.58 : 0.78)); al = mix(vec3(dot(al, vec3(0.2126, 0.7152, 0.0722))), al, gel > 0.5 ? 0.86 : 0.90) * (0.86 + 0.18 * r2.r) + 0.005; ra = 0.40 + 0.14 * (r2.g - 0.5); mk = 0.55 * t.a;'
      + ' if (gel > 0.5) { vec4 b1 = texture2D(korn, P * 0.28, -0.7), b2 = texture2D(korn, P * 0.085, -0.5); float scuff = smoothstep(0.44, 0.80, r2.b * 0.50 + r1.g * 0.32 + b2.r * 0.18) * (0.55 + 0.45 * r2.r);'
      + '  al *= (0.64 + 0.46 * b1.r) * (0.84 + 0.28 * r1.r); al = mix(al, vec3(0.036, 0.037, 0.040), scuff * 0.34);'
      + '  nd = (b1.gb - 0.5) * 0.50 * exp(-w * 0.03) + (b2.gb - 0.5) * 0.12; ra = mix(0.66, 0.48, scuff * 0.55) + 0.10 * (b1.a - 0.5); f0 = 0.038; mk = 0.03; }',
    // Holzboden: jede Diele hat ihren Ton und ihre Maserung (Jahresringe laengs, bei manchen als Bogen), Fasern und Poren, Fuge und Stoss.
    holz: 'vec2 lo, id, br = mass.xy, fu = fwidth(P); float fw;'
      + ' if (mass.z < 0.5) { vec2 q = P.yx / br; float i = floor(q.x); q.y += h1(vec2(i, 3.0)) * 7.0; id = vec2(i, floor(q.y)); lo = fract(q) * br; }'
      // Fischgraet: Staebe unter 45 Grad, Laenge = k Breiten.
      + ' else { vec2 a = vec2(P.x + P.y, P.y - P.x) * 0.70710678 / br.x, z = floor(a); float k = floor(br.y / br.x + 0.5), m = mod(z.x - z.y, 2.0 * k); vec2 f = a - z;'
      + '  if (m < k) { lo = vec2(f.y, f.x + m) * br.x; id = vec2(z.x - m, z.y); } else { m = 2.0 * k - 1.0 - m; lo = vec2(f.x, f.y + m) * br.x; id = vec2(z.x, z.y - m) + 511.0; } }'
      + ' float z1 = h1(id + 11.0), z2 = h1(id + 37.0), z3 = h1(id + 71.0); vec2 g = lo + vec2(z1 * 97.0, z2 * 211.0);'
      // wa: Welligkeit der Fasern; rg: Lage im Stamm (gerade oder als Bogen um einen Kern neben der Mitte).
      + ' float wa = texture2D(rausch, vec2(g.x * 0.006, g.y * 0.0021)).r - 0.5, x = g.x + wa * 5.0, bo = lo.x - br.x * (0.30 + 0.4 * z3), yb = (lo.y - br.y * z2) * 0.045;'
      + ' float bogen = step(0.60, z3), rg = mix(x * 0.55, sqrt(bo * bo + yb * yb + 0.4) + z1 * 50.0, bogen);'
      + ' float j1 = texture2D(rausch, vec2(rg * 0.090, g.y * 0.0011 + z3), -0.8).b, fa = texture2D(rausch, vec2(x * 0.024, g.y * 0.0016), -0.8).a, fb = texture2D(rausch, vec2(x * 0.0115 + 0.3, g.y * 0.00075), -0.8).a, fc = texture2D(rausch, vec2(x * 0.055, g.y * 0.0042), -0.8).a;'
      + ' al = mix(tonA, tonB, 0.15 + 0.7 * z1) * (0.90 + 0.20 * z2); al *= mix(vec3(1.0), tonC, 0.30 * smoothstep(0.44, 0.76, j1)); al *= 0.95 + 0.10 * fa; float po = smoothstep(0.62, 0.80, fb) * (0.4 + 0.6 * j1) + 0.45 * smoothstep(0.66, 0.84, fc); al *= 1.0 - 0.17 * min(po, 1.0);'
      + ' vec2 e = min(lo, br - lo); fw = max(fu.x, fu.y); float l1 = clamp(0.5 + (0.11 - min(e.x, e.y)) / fw, 0.0, 1.0) * min(1.0, 0.34 / fw); al *= 1.0 - 0.80 * l1;'
      + ' al *= 0.94 + 0.12 * r2.r; ra = 0.27 + 0.10 * (0.5 - fa) + 0.16 * min(po, 1.0) + 0.04 * (r1.r - 0.5) + 0.3 * l1; nd = (mass.z < 0.5 ? vec2(0.0, 1.0) : vec2(0.7071, 0.7071)) * ((fa - 0.5) * 0.034 + (fc - 0.5) * 0.026) + (vec2(z1, z3) - 0.5) * 0.030; ra += 0.07 * (z2 - 0.5); f0 = 0.045; es = 0.60; mk = 0.55 * (1.0 - l1);',
    // Terrassenplatten aus Stein, 60 x 60 cm, im halben Versatz.
    platten: 'vec2 q = P / mass.x; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 id = floor(q), lo = fract(q) * mass.x, e = min(lo, mass.x - lo), fu = fwidth(P); float z1 = h1(id + 5.0), z2 = h1(id + 23.0), fw = max(fu.x, fu.y);'
      + ' vec4 s1 = texture2D(rausch, P * 0.045 + z1), s2 = texture2D(rausch, P * 0.0125 + z2), s3 = texture2D(rausch, P * 0.021 + z2 * 3.0); al = mix(tonA, tonB, z1) * (0.80 + 0.40 * s2.r) * (0.84 + 0.32 * s1.b) * (0.78 + 0.44 * s3.a);'
      + ' al = mix(al, tonC, smoothstep(0.60, 0.66, s2.g + 0.12 * (s1.b - 0.5)) * 0.18); float l1 = clamp((0.22 + 0.5 * fw - min(e.x, e.y)) / fw, 0.0, 1.0) * min(1.0, 0.44 / fw); al *= 1.0 - 0.62 * l1; ra = 0.55 + 0.25 * (s1.b - 0.5) + 0.3 * l1; nd = (s1.rg - 0.5) * 0.05; mk = 0.16 * (1.0 - l1);',
  };
  const VF_U3_FLAECHE_VS = 'attribute vec3 p; attribute vec2 uv; attribute vec3 c; uniform mat4 m; uniform mat4 schM; varying vec2 vuv; varying vec3 vc; varying vec3 vw; varying vec3 vsp;'
    + 'void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vc = c; vw = p; vsp = (schM * vec4(p, 1.0)).xyz * 0.5 + 0.5; }';
  function vfU3FlaechenKopf(gl, mitNass) {
    const NL = String.fromCharCode(10), lod = gl.getExtension('EXT_shader_texture_lod'), igpu = vfU3IstIgpu(gl);
    gl.getExtension('OES_standard_derivatives');
    const strahlGlsl = (igpu && !vfU3Dunkel()) ? 'const float slN = 0.0; vec3 strahl(vec3 p, vec3 N, float weich){ return vec3(0.0); }' : vfU3StrahlGlsl();
    return { kopf: '#extension GL_OES_standard_derivatives : enable' + NL + (lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : ''), lod: !!lod,
      gem: 'varying vec2 vuv; varying vec3 vc; varying vec3 vw; varying vec3 vsp; uniform vec3 auge; uniform sampler2D rausch;' + vfU3Glsl(gl) + strahlGlsl + vfU3SchattenGlsl(!!lod, gl) + vfU3KarteGlsl(gl) + VF_U3_GLANZ_GLSL + vfU3AutosGlsl(gl, mitNass) + vfU3NahGlsl() };
  }
  // v2.1.51: Schlanke iGPU-Varianten der teuersten Ultra-Werkstoffe (weniger Texturzugriffe, identischer Fotolook + lineares HDR).
  const VF_U3_WERK_IGPU = {
    asphalt: 'vec2 Qp = vec2(P.x * 0.8 - P.y * 0.6, P.x * 0.6 + P.y * 0.8);'
      + ' vec4 a1 = texture2D(korn, P * 0.33, -0.7), a2 = texture2D(korn, Qp * 0.083, -0.6);'
      + ' float h = a1.r * 0.68 + a2.r * 0.36, ma = rein ? 1.0 : (1.0 - geo) * smoothstep(0.50, 0.66, dot(t.rgb, vec3(0.3, 0.6, 0.1)));'
      + ' if (gel > 0.5 && !rein) {'
      + '  float tl = dot(t.rgb, vec3(0.299, 0.587, 0.114)), isBahn = smoothstep(0.085, 0.155, t.a);'
      + '  float st1 = texture2D(rausch, vec2(vuv.x * 2.8, vuv.y * 0.085)).b;'
      + '  float skids = smoothstep(0.28, 0.78, st1 * 0.68 + r2.a * 0.32);'
      + '  float gum = clamp(smoothstep(0.15, 0.72, t.a) * (0.66 + 0.48 * skids) + clamp((0.96 - vc.r) * 2.15, 0.0, 0.68) * isBahn * (0.72 + 0.36 * r2.a), 0.0, 1.0); gummi = gum;'
      + '  float tar = smoothstep(0.76, 0.86, t.a) * isBahn;'
      + '  vec3 gr = vec3(0.088, 0.090, 0.096) * h * (0.78 + 0.28 * r1.r + 0.20 * r1.g) * clamp(tl * 3.15, 0.36, 1.38) * clamp(vc, 0.38, 1.16);'
      + '  gr *= mix(1.0, 0.68 + 0.08 * a1.r, gum) * (1.0 - 0.30 * tar);'
      + '  float qz = smoothstep(0.86, 0.97, a1.r * 0.75 + r2.a * 0.25) * (1.0 - 0.55 * gum) * exp2(-w * 0.040);'
      + '  al = gr + vec3(0.018, 0.019, 0.021) * qz;'
      + '  ra = mix(clamp(a1.a * 0.90 + 0.08, 0.54, 0.84), 0.48 + 0.08 * r2.a, gum * 0.76); ra = mix(ra, 0.40, tar * 0.85); ra = mix(ra, 0.24, qz * 0.65);'
      + '  nd = (a1.gb - 0.5) * 1.10 * exp2(-w * 0.038) * (1.0 - 0.38 * gum) + (a2.gb - 0.5) * 0.22;'
      + '  f0 = 0.041 + 0.011 * gum + 0.012 * tar + 0.022 * qz; es = 0.85; mk = 0.0;'
      + ' } else {'
      + '  vec3 gr = vec3(0.096, 0.097, 0.100) * h * (0.74 + 0.38 * r1.r + 0.28 * r1.g) * mix(vec3(1.0), clamp(vc * 1.08, 0.0, 1.3), 0.7);'
      + '  al = mix(gr, (rein ? vc : (t.rgb * (t.rgb * (t.rgb * 0.305306 + 0.682171) + 0.012523))) * 0.58 * (0.74 + 0.48 * a1.r), ma); ra = mix(clamp(a1.a * 0.92 + 0.06, 0.52, 0.86), 0.55, ma);'
      + '  nd = (a1.gb - 0.5) * 0.95 * exp2(-w * 0.040) + (a2.gb - 0.5) * 0.18; f0 = 0.040; es = 0.80; mk = 0.0; }',
    rand: 'al = min(al, vec3(gel > 0.5 ? 0.58 : 0.78)); al = mix(vec3(dot(al, vec3(0.2126, 0.7152, 0.0722))), al, gel > 0.5 ? 0.86 : 0.90) * (0.86 + 0.18 * r2.r) + 0.005; ra = 0.40 + 0.14 * (r2.g - 0.5); mk = 0.55 * t.a;'
      + ' if (gel > 0.5) { vec4 b1 = texture2D(korn, P * 0.28, -0.6); float scuff = smoothstep(0.44, 0.80, r2.b * 0.55 + r1.g * 0.45) * (0.55 + 0.45 * r2.r);'
      + '  al *= (0.64 + 0.46 * b1.r) * (0.84 + 0.28 * r1.r); al = mix(al, vec3(0.036, 0.037, 0.040), scuff * 0.34);'
      + '  nd = (b1.gb - 0.5) * 0.52 * exp2(-w * 0.043); ra = mix(0.66, 0.48, scuff * 0.55) + 0.10 * (b1.a - 0.5); f0 = 0.038; mk = 0.03; }',
    karussell: 'vec4 b1 = texture2D(korn, P * 0.24, -0.6);'
      + ' float fv = fract(vuv.y * 2.0), fugeK = 1.0 - smoothstep(0.010, 0.032, min(fv, 1.0 - fv));'
      + ' float gum = clamp(smoothstep(0.14, 0.72, t.a), 0.0, 1.0); gummi = gum;'
      + ' al = al * (0.84 + 0.22 * r1.r + 0.14 * r1.g) * (0.80 + 0.36 * b1.r) * (1.0 - 0.35 * fugeK);'
      + ' ra = mix(clamp(0.76 + 0.10 * (b1.a - 0.5) + 0.12 * fugeK, 0.58, 0.90), 0.44 + 0.08 * r2.a, gum * 0.75);'
      + ' nd = (b1.gb - 0.5) * 0.62 * exp2(-w * 0.040) * (1.0 - 0.30 * gum);'
      + ' f0 = 0.042 + 0.010 * gum; es = 0.78; mk = 0.0;',
  };
  function vfU3HartProg(gl, werk, mitNass) {
    if (vfU3Leicht()) return vfU3HartProgL(gl, werk);
    const mitN = mitNass !== false, igpu = vfU3IstIgpu(gl);
    const K = vfU3FlaechenKopf(gl, mitN), eigen = werk === 'holz' || werk === 'platten', zi = !!vfU3Raum();
    const himmelInCode = igpu
      ? 'vec3 himmelIn(vec3 r, float ra, float es){ if (umwAn < 0.5 || ra > 0.44) { vec3 h = mix(horF * 0.92, himF * 1.15, clamp(r.y * 1.4, 0.0, 1.0)); return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.96), h, es); } float st = umwHdr > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : clamp(log2(ra * ra * 330.0), 0.0, 6.0); vec3 q = normalize(r + vec3(0.0, ra * 0.28, 0.0));'
        + (K.lod ? ' vec3 a = textureCubeLodEXT(umwU, q, st).rgb; vec3 h = umwHdr > 0.5 ? a : vonBild(a);' : ' vec3 a = textureCube(umwU, q, st).rgb; vec3 h = umwHdr > 0.5 ? a : vonBild(a);')
        + ' return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.96), h, es); }'
      : 'vec3 himmelIn(vec3 r, float ra, float es){ if (umwAn < 0.5) return mix(horF, himF, clamp(r.y * 1.4, 0.0, 1.0)); float st = umwHdr > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : clamp(log2(ra * ra * 330.0), 0.0, 6.0); vec3 q = normalize(r + vec3(0.0, ra * 0.42, 0.0));'
        + (K.lod ? ' vec3 a = textureCubeLodEXT(umwU, r, st).rgb, b = textureCubeLodEXT(umwU, q, st).rgb; vec3 h = umwHdr > 0.5 ? (0.55 * a + 0.45 * b) : (0.55 * vonBild(a) + 0.45 * vonBild(b));' : ' vec3 a = textureCube(umwU, q, st).rgb; vec3 h = umwHdr > 0.5 ? a : vonBild(a);')
        + ' return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.96), h, es); }';
    const werkBody = (igpu && VF_U3_WERK_IGPU[werk]) || VF_U3_WERK[werk];
    return vfU3Prog(gl, VF_U3_FLAECHE_VS, K.gem + vfU3FernSchattenGlsl(gl) + VF_U3_RAUSCH_GLSL + (zi ? vfU3ZimmerGlsl() : '') + (werk === 'bahn' ? 'uniform sampler2D staubTx; uniform vec4 staubBox; uniform float staubZeit;' : '')
      + 'uniform sampler2D tx; uniform sampler2D korn; uniform samplerCube umwU; uniform float umwAn; uniform float umwHdr; uniform float maske; uniform float nass; uniform float gel; uniform float geo; uniform vec3 mass; uniform vec3 tonA; uniform vec3 tonB; uniform vec3 tonC;'
      // v2.1.49 / v2.1.50: Animierte konzentrische Regentropfen-Ringe nur im Nass-Shader kompilieren (spart Register bei Trockenheit).
      + (mitN ? 'vec2 regenRinge(vec2 p, float t){ vec2 acc = vec2(0.0); for (int k = 0; k < ' + (igpu ? 1 : 2) + '; k++) { float fk = float(k); vec2 sc = p * (1.35 + fk * 0.85) + vec2(fk * 17.3, fk * 31.7); vec2 ci = floor(sc), cf = fract(sc), rn = h2(ci + fk * 13.1); float ph = fract(t * (0.95 + 0.55 * rn.x) + rn.y); vec2 d = cf - (0.22 + 0.56 * rn); float di = length(d) + 1e-4, rd = ph * 0.46; float rg = sin((di - rd) * 44.0) * exp(-abs(di - rd) * 16.0) * (1.0 - ph) * smoothstep(0.0, 0.08, ph) * smoothstep(0.48, 0.12, di); acc += (d / di) * rg; } return acc; }' : '')
      // Spiegelbild des Himmels, je rauer desto weicher; v2.1.12: bei 256-px HDR-IBL direkt lineares Licht (ohne vonBild-Umkehr).
      + himmelInCode
      + 'void main(){ vec3 V = auge - vw; float w = length(V); V /= w; vec2 P = vw.xz; bool rein = vuv.y < -0.5;'
      + (eigen ? ' vec4 t = vec4(0.5); vec3 al = vec3(0.3);' : (igpu ? ' vec4 t = rein ? vec4(0.90, 0.90, 0.90, 0.3) : texture2D(tx, vuv); vec3 al = t.rgb * (t.rgb * (t.rgb * 0.305306 + 0.682171) + 0.012523) * vc;' : ' vec4 t = rein ? vec4(0.90, 0.90, 0.90, 0.3) : texture2D(tx, vuv); vec3 al = pow(t.rgb, vec3(2.2)) * vc;'))
      + ' vec3 N = vec3(0.0, 1.0, 0.0); vec4 r1 = texture2D(rausch, P * 0.0123), r2 = texture2D(rausch, P * 0.171 + 0.31), r3 = ' + (igpu ? 'r1.gbra' : 'texture2D(rausch, P * 0.0031 + 0.17)') + '; float ra = 0.5, f0 = 0.04, mk = 0.0, es = 0.70, gummi = 0.0; vec2 nd = vec2(0.0);'
      // Relief des Gelaendes (echte Strecken): Neigung aus den Ableitungen.
      + ' if (geo > 0.5) { vec3 g = cross(dFdy(vw), dFdx(vw)); N = normalize(g * (dot(g, V) < 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-7, 0.0)); }'
      + ' { ' + werkBody + ' }'
      // v2.1.49 Naesse: dunkler, glatt, stehende Pfuetzen bevorzugt neben der Gummi-Ideallinie, animierte Regentropfen-Ringe & Spiegel-Fresnel!
      + ' float pf = 0.0;'
      + (mitN
        ? ' if (nass > 0.0) { float pfRaw = ' + (igpu ? '(r1.b * 0.68 + r1.g * 0.20 + r2.r * 0.12 - gummi * 0.14)' : '(texture2D(rausch, P * 0.019 + 0.13).r * 0.72 + r1.g * 0.18 + r2.r * 0.12 - gummi * 0.14)') + '; pf = smoothstep(0.46, 0.67, pfRaw) * nass;'
          + '  al *= mix(1.0, ' + (werk === 'asphalt' ? '0.44' : '0.70') + ', nass) * (1.0 - 0.16 * pf); ra = mix(mix(ra, ra * 0.46, nass), 0.028, pf);'
          + '  nd *= (1.0 - 0.62 * nass) * (1.0 - 0.85 * pf);'
          + '  if (pf > 0.06 && w < ' + (igpu ? '46.0' : '72.0') + ') { float rFade = (1.0 - smoothstep(' + (igpu ? '16.0, 46.0' : '20.0, 72.0') + ', w)) * pf * smoothstep(0.15, 0.65, nass); nd += regenRinge(P, uZeitG) * (0.14 * rFade); }'
          + '  f0 = mix(f0, mix(0.032, 0.048, pf), nass); mk = max(mk, nass * (0.44 + 0.52 * pf)); }'
        : '')
      + ' N = normalize(N + vec3(nd.x, 0.0, nd.y) * max(N.y, 0.0));'
      // Ferne: ein Pixel deckt viele Neigungen ab, der Glanz wird breiter statt zu flimmern.
      + ' ra = clamp(sqrt(ra * ra + min(w * 0.0006, 0.10)), 0.028, 1.0); float nv = max(dot(N, V), 0.03), nl = max(dot(N, SONNE), 0.0);'
      + ' vec3 k = karte(vw, 0.0); float ao = 1.0, so = (nl > 0.001 && k.r > 0.001) ? k.r * wolkenSchatten(P) : 0.0, nq = nah2(P); if (nq < nR) { ao = unterAuto(vw); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); } if (so > 0.001' + (igpu ? ' && w < 240.0' : '') + ') so *= 1.0 - fernSchatten(vw, N) * 0.88;'
      + ' lDif = lSpe = vec3(0.0); if (nq < ' + VF_U3_NAH.lampe.toFixed(1) + ') lampen(vw, N, V, nv, ra, f0);'
      // Zimmer: am Fuss der Waende dunkler, unter den Fenstern Sonnenflecken.
      + (zi ? ' { vec2 q = min(P - rMin.xz, rMax.xz - P); ao *= (1.0 - 0.34 * exp(-max(q.x, 0.0) / 20.0)) * (1.0 - 0.34 * exp(-max(q.y, 0.0) / 20.0)); }' : '')
      + ' vec3 di = al * (sonF * (nl * so) + himF * (k.g * ao) + vec3(0.02, 0.018, 0.014) * (sonF.g * ao) + lDif' + vfStrLichtGlsl() + (zi ? ' + solF * (nl * so * sonneZ(vw))' : '') + ' + vec3(0.45, 0.54, 0.72) * (uBlitz * 0.42 * k.g)) + (al + 0.028) * strahl(vw, N, 0.28);'
      + ' vec3 R = reflect(-V, N); R.y = mix(R.y, max(R.y, 0.03), step(0.5, N.y)); float F = fres(f0, nv, ra); vec3 sp = ' + (zi ? 'zimmerIn(vw, R, ra, nv)' : 'himmelIn(R, ra, es)') + ' * F * mix(0.72, 1.0, k.g) * ao * (1.0 - 0.32 * ra) * (1.0 + 0.35 * pf) + lSpe;'
      + ' if (nl * so > 0.001) { vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0); sp += sonF * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(nl, nv, ra), 40.0) * fres(f0, max(dot(H, V), 0.0), 0.0)); }'
      + ' vec3 c = dunst(di * (1.0 - F) + sp, -V, w); gl_FragColor = vec4(raus(c), maske > 0.5 ? 1.0 - clamp(mk, 0.0, 1.0) : 1.0); }', K.kopf);
  }
  // Wiese: sattes europaeisches Wiesen- & Kleegruen mit organischer Moos-/Stroh-Marmorierung und dunklem Erd-Bankett am Streckenrand (Boden + Halme).
  const VF_U3_WIESE_GLSL = 'uniform vec3 tonA; uniform vec3 tonB; uniform float erdeK;'
    + 'vec3 wiese(vec2 P, float kb, out float er){ vec2 R = vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829); vec4 r1 = texture2D(rausch, P * 0.00185), r2 = texture2D(rausch, R * 0.0131), r3 = texture2D(rausch, P * 0.0730);'
    + ' float gr = r1.r * 0.48 + r2.g * 0.34 + r3.b * 0.18; float moos = smoothstep(0.58, 0.84, r1.g * 0.55 + r2.b * 0.45);'
    + ' vec3 to = mix(tonA, tonB, smoothstep(0.42, 0.70, gr)) * (0.68 + 0.56 * r2.r) * vec3(0.92 + 0.14 * r3.r, 1.0, 0.90 + 0.18 * r1.g);'
    + ' to *= mix(vec3(1.0), vec3(0.76, 0.84, 0.72), moos * 0.38);'
    + ' float randE = kb * (0.98 * smoothstep(0.30, 0.58, r3.r * 0.36 + r3.b * 0.40 + r2.b * 0.24) + 0.48 * kb);'
    + ' er = clamp(max(smoothstep(0.58, 0.80, r2.g * 0.55 + r3.r * 0.45) * 0.44 * erdeK, randE * max(erdeK, 0.58)), 0.0, 1.0); return to; }'
    + 'const vec3 ERDE = vec3(0.095, 0.068, 0.042);';
  function vfU3GrasProg(gl) {
    if (vfU3Leicht()) return vfU3GrasProgL(gl);
    const K = vfU3FlaechenKopf(gl, false);
    if (vfU3IstIgpu(gl)) {
      // v2.1.51 (iGPU-Ultra): nutzt vorgebackene Wiesen-Reliefkachel (T.wies: 2 statt 7 Rausch-Zugriffe) + 1 Halmkachel bei vollem linearem Ultra-HDR, Wolken-/Auto-/Fernschatten & Lampen.
      return vfU3Prog(gl, VF_U3_FLAECHE_VS, K.gem + vfU3FernSchattenGlsl(gl) + VF_U3_WIESE_GLSL_L + 'const vec3 WALD = vec3(' + VF_U3_NATUR.laub.map((x) => x.toFixed(4)).join(', ') + '); uniform sampler2D korn; uniform float mass; uniform float nass; uniform float gel; uniform float filz; uniform vec3 mittel;'
        + 'void main(){ vec3 V = auge - vw; float w = length(V); V /= w; vec2 P = vw.xz / mass; float wm = w / mass, er; vec3 k = karte(vw, 0.0), to = wiese(P, k.b, er);'
        + ' vec4 g1 = texture2D(korn, P * ' + (1 / VF_U3_GRAS.kachel).toFixed(5) + ', -0.8); vec3 q1 = g1.rgb / mittel;'
        + ' float s1 = dot(q1, vec3(0.3, 0.6, 0.1)); vec3 al = to * (s1 * sqrt(sqrt(max(s1, 0.02)))) * mix(vec3(1.0), clamp(q1 / max(s1, 0.05), 0.58, 1.55), 0.58) * (1.0 + wRel * (1.0 - smoothstep(60.0, 420.0, wm)));'
        + ' if (gel > 0.5 && w < 380.0) { float maeh = sin((P.x * 0.68 + P.y * 0.73) * 0.52) * (1.0 - smoothstep(140.0, 380.0, w)); al *= 1.0 + 0.048 * maeh * (1.0 - er * 0.8); }'
        + ' er = clamp(er * (1.28 - 0.78 * g1.a), 0.0, 1.0); if (er > 0.02) al = mix(al, vec3(0.095, 0.068, 0.042) * (0.54 + 0.46 * s1) * (0.80 + 0.55 * wRel + 0.5 * g1.a), er); al = mix(al, al * 0.64, nass);'
        + ' if (filz > 0.5) { vec4 f = texture2D(rausch, P * 0.93, -0.8); al = to * (0.52 + 0.80 * f.a + 0.30 * f.b) * (1.0 + 0.5 * wRel); }'
        + ' vec3 N = vec3(0.0, 1.0, 0.0); if (gel > 0.5 && w < 420.0) { vec3 g = cross(dFdy(vw), dFdx(vw)); g = normalize(g * (g.y < 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-7, 0.0)); if (g.y > 0.5) N = g; }'
        + ' float nl = max(dot(N, SONNE), 0.0), ao = 1.0, so = k.r > 0.001 ? k.r * wolkenSchatten(vw.xz) : 0.0, nv = max(V.y, 0.03), nq = nah2(vw.xz); if (nq < nR) { ao = unterAuto(vw); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); } if (so > 0.001 && w < 200.0) so *= 1.0 - fernSchatten(vw, N) * 0.85; lDif = lSpe = vec3(0.0); if (nq < ' + VF_U3_NAH.lampe.toFixed(1) + ') lampen(vw, N, V, nv, 0.9, 0.02);'
        + ' float gegen = max(dot(-V, SONNE), 0.0), fl = 1.0 - max(V.y, 0.0); gegen *= gegen * gegen; fl *= fl; fl *= fl; al = mix(al, vec3(al.g) * vec3(0.90, 0.98, 0.62), 0.22 * fl * (1.0 - er));'
        + ' float wFern = gel > 0.5 ? smoothstep(520.0, 2100.0, w) : 0.0;'
        + ' if (wFern > 0.002) { vec4 wf = texture2D(wies, P * 0.0014); vec3 krone = mix(WALD * vec3(0.56, 0.72, 0.76), WALD * vec3(1.16, 1.14, 0.88), smoothstep(0.32, 0.72, wf.r * 0.65 + wf.g * 0.35)) * (0.66 + 0.58 * wf.a); al = mix(al, krone, wFern * 0.88); }'
        + ' if (gel > 0.5 && k.g < 0.94) { float sch = smoothstep(0.94, 0.38, k.g); al = mix(al, al * vec3(0.72, 0.76, 0.66), sch * 0.45); }'
        + ' if (mass > 3.0 && mass < 10.0) { float mp = (1.0 - smoothstep(420.0, 560.0, abs(vw.x))) * (1.0 - smoothstep(135.0, 265.0, abs(vw.z - 25.0))); al *= 1.0 + mp * (0.048 * sin(vw.z * 0.145) + 0.045);'
        + '  float rAir = length(vw.xz), fLand = smoothstep(2100.0, 3900.0, rAir);'
        + '  if (fLand > 0.002) { vec2 fr = vec2(vw.x * 0.00023 - vw.z * 0.00017, vw.x * 0.00017 + vw.z * 0.00023); vec4 lp = texture2D(wies, vw.xz * 0.00037), l2 = texture2D(wies, fr * 2.3);'
        + '   vec3 wK = mix(WALD * vec3(0.52, 0.70, 0.74), WALD * vec3(1.04, 1.10, 0.80), smoothstep(0.28, 0.72, l2.g)) * (0.60 + 0.68 * l2.a);'
        + '   vec3 feld = mix(vec3(0.088, 0.128, 0.036) * (0.80 + 0.36 * l2.r), vec3(0.175, 0.148, 0.064) * (0.80 + 0.34 * lp.a), smoothstep(0.54, 0.78, l2.g * 0.65 + lp.r * 0.35));'
        + '   float waldM = smoothstep(0.35, 0.58, lp.r * 0.55 + l2.g * 0.45 + smoothstep(6000.0, 18000.0, rAir) * 0.22);'
        + '   al = mix(al, mix(feld, wK, waldM), fLand * 0.92); } }'
        + ' vec3 c = al * (sonF * (nl * so) * (0.96 + 0.26 * fl * (1.0 - wFern)) + himF * (k.g * ao) + sonF.g * 0.03 + lDif * 0.62' + vfStrLichtGlsl() + ' + strahl(vw, N, 0.22) * 0.52) + al * vec3(1.25, 1.30, 0.50) * sonF * (gegen * so * 0.55 * (1.0 - wFern)) + himF * ((0.022 + 0.045 * nass) * fl * k.g);'
        + ' if (gel < 0.5 && !(mass > 3.0 && mass < 10.0)) c = mix(c, WALD * (sonF * 0.34 + himF * 0.54), mass > 1.5 ? smoothstep(2800.0, 4600.0, w) : smoothstep(700.0, 1500.0, w));'
        + ' if (mass > 3.0 && mass < 10.0) c = mix(c, WALD * (sonF * 0.34 + himF * 0.54), smoothstep(14000.0, 32000.0, w) * 0.85);'
        + ' float wD = gel > 0.5 ? min(w, 3400.0) : ((mass > 3.0 && mass < 10.0) ? min(54000.0, w + pow(max(w - 11000.0, 0.0) / 26000.0, 2.0) * 24000.0) : (mass > 1.5 ? w : min(w, 2000.0)));'
        + ' gl_FragColor = vec4(raus(dunst(c, -V, wD)), 1.0); }', K.kopf);
    }
    // Gebackene Halme in zwei Lagen, dazu Bueschel als Relief (Neigung zur Sonne aus dem Rauschen). mass: 1 = Modellmassstab, groesser =
    // echter Garten um eine Terrasse.
    return vfU3Prog(gl, VF_U3_FLAECHE_VS, K.gem + vfU3FernSchattenGlsl(gl) + VF_U3_WIESE_GLSL + 'const vec3 WALD = vec3(' + VF_U3_NATUR.laub.map((x) => x.toFixed(4)).join(', ') + '); uniform sampler2D korn; uniform float mass; uniform float nass; uniform float gel; uniform float filz; uniform vec3 mittel;'
      + 'void main(){ vec3 V = auge - vw; float w = length(V); V /= w; vec2 P = vw.xz / mass, R = vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829); float wm = w / mass, er; vec3 k = karte(vw, 0.0), to = wiese(P, k.b, er);'
      + ' vec4 g1 = texture2D(korn, P * ' + (1 / VF_U3_GRAS.kachel).toFixed(5) + ', -1.0), g2 = texture2D(korn, R * ' + (0.37 / VF_U3_GRAS.kachel).toFixed(5) + ', -0.8); vec3 q1 = g1.rgb / mittel, q2 = g2.rgb / mittel;'
      + ' float s1 = dot(q1, vec3(0.3, 0.6, 0.1)), s2 = dot(q2, vec3(0.3, 0.6, 0.1)), st = mix(s1, sqrt(max(s1 * s2, 0.0)), 0.45); vec3 al = to * pow(max(st, 0.02), 1.38) * mix(vec3(1.0), clamp(q1 / max(s1, 0.05), 0.58, 1.55), 0.60);'
      + ' vec2 so2 = vec2(0.8137, 0.5812); float b1 = texture2D(rausch, P * 0.045).b - texture2D(rausch, P * 0.045 + so2 * 0.014).b, b2 = texture2D(rausch, R * 0.140).b - texture2D(rausch, R * 0.140 + vec2(0.350, 0.937) * 0.014).b, fern = 1.0 - smoothstep(60.0, 440.0, wm);'
      + ' al *= 1.0 + clamp((b1 * 3.6 + b2 * 3.0) * fern, -0.48, 0.48);'
      + ' if (gel > 0.5 && w < 380.0) { float maeh = sin((P.x * 0.68 + P.y * 0.73) * 0.52) * (1.0 - smoothstep(140.0, 380.0, w)); al *= 1.0 + 0.048 * maeh * (1.0 - er * 0.8); }'
      + ' er = clamp(er * (1.28 - 0.78 * g1.a), 0.0, 1.0); if (er > 0.02) { float g3 = texture2D(rausch, P * 0.62, -0.8).a, g4 = texture2D(rausch, R * 0.23, -0.8).a; al = mix(al, ERDE * (0.50 + 0.34 * s2 + 0.22 * s1) * (0.58 + 0.52 * g3 + 0.32 * g4) * mix(vec3(1.0), vec3(0.84, 0.86, 0.88), step(0.72, g4)), er); } al = mix(al, al * 0.64, nass);'
      // Teppich: kurzer Flor statt Halme.
      + ' if (filz > 0.5) { float fl = texture2D(rausch, P * 0.93, -1.0).a, f2 = texture2D(rausch, R * 0.37, -0.8).a, fm = texture2D(rausch, R * 0.21).b, fg = texture2D(rausch, P * 0.023).b; al = to * (0.30 + 0.62 * fl + 0.42 * f2 + 0.22 * fm + 0.30 * fg) * (1.0 + clamp((b1 * 1.6 + b2 * 2.0) * fern, -0.3, 0.3)); }'
      + ' vec3 N = vec3(0.0, 1.0, 0.0); if (gel > 0.5) { vec3 g = cross(dFdy(vw), dFdx(vw)); g = normalize(g * (g.y < 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-7, 0.0)); if (g.y > 0.5) N = g; }'
      + ' float nl = max(dot(N, SONNE), 0.0), ao = 1.0, so = k.r > 0.001 ? k.r * wolkenSchatten(vw.xz) : 0.0, nv = max(V.y, 0.03), nq = nah2(vw.xz); if (nq < nR) { ao = unterAuto(vw); if (so > 0.001) so *= 1.0 - autoSchatten(vsp); } if (so > 0.001) so *= 1.0 - fernSchatten(vw, N) * 0.85; lDif = lSpe = vec3(0.0); if (nq < ' + VF_U3_NAH.lampe.toFixed(1) + ') lampen(vw, N, V, nv, 0.9, 0.02);'
      // Flach gesehen schimmern die Halmspitzen leicht; Halme gegen das Licht leuchten gruengold durch.
      + ' float gegen = pow(max(dot(-V, SONNE), 0.0), 3.0), fl = pow(1.0 - max(V.y, 0.0), 4.0); al = mix(al, vec3(al.g) * vec3(0.90, 0.98, 0.62), 0.22 * fl * (1.0 - er));'
      // v2.0.37: Auf echten Huegelstrecken (gel > 0.5) entfernte Eifelhaenge als beleuchtete, mehrfarbige Waldkronen statt flacher grauer Flaeche.
      + ' float wFern = gel > 0.5 ? smoothstep(520.0, 2100.0, w) : 0.0;'
      + ' if (wFern > 0.002) { float n1 = texture2D(rausch, P * 0.0014).r, n2 = texture2D(rausch, R * 0.0062).g, n3 = texture2D(rausch, P * 0.024).b;'
      + '  vec3 fichte = WALD * vec3(0.56, 0.72, 0.76), buche = WALD * vec3(1.16, 1.14, 0.88);'
      + '  vec3 krone = mix(fichte, buche, smoothstep(0.32, 0.72, n1 * 0.65 + n2 * 0.35)) * (0.64 + 0.62 * n3);'
      + '  al = mix(al, krone, wFern * 0.88); }'
      + ' if (gel > 0.5 && k.g < 0.94) { float sch = smoothstep(0.94, 0.38, k.g); al = mix(al, al * vec3(0.72, 0.76, 0.66), sch * 0.45); }'
      // v2.0.38 / v2.0.41: Auf dem Modellflugplatz (mass ~ 4.8) gemaehte Maehstreifen rund um die Startbahn + weite europaeische Kulturlandschaft
      // (strukturierte Waelder, Wiesen & Felder bis zum fernen Horizont, ohne Kachel-Muster und mit physikalischem Luftperspektiven-Dunst).
      + ' if (mass > 3.0 && mass < 10.0) { float mp = (1.0 - smoothstep(420.0, 560.0, abs(vw.x))) * (1.0 - smoothstep(135.0, 265.0, abs(vw.z - 25.0))); float stM = sin(vw.z * 0.145); al *= 1.0 + mp * (0.048 * stM + 0.045); al = mix(al, al * vec3(0.95, 1.04, 0.90), mp * 0.32);'
      + '  float rAir = length(vw.xz), fLand = smoothstep(2100.0, 3900.0, rAir);'
      + '  if (fLand > 0.002) { vec2 fp = vw.xz * 0.00037, fr = vec2(vw.x * 0.00023 - vw.z * 0.00017, vw.x * 0.00017 + vw.z * 0.00023);'
      + '   float p1 = texture2D(rausch, fp).r, p2 = texture2D(rausch, fr * 2.3).g, p3 = texture2D(rausch, vw.xz * 0.0041 + fr * 0.7).b, p4 = texture2D(rausch, R * 0.0029).r;'
      + '   vec3 fichte = WALD * vec3(0.52, 0.70, 0.74), buche = WALD * vec3(1.04, 1.10, 0.80), wK = mix(fichte, buche, smoothstep(0.28, 0.72, p2)) * (0.58 + 0.72 * p3);'
      + '   vec3 wieseF = vec3(0.088, 0.128, 0.036) * (0.78 + 0.38 * p4), ackerF = vec3(0.175, 0.148, 0.064) * (0.80 + 0.34 * p3);'
      + '   vec3 feld = mix(wieseF, ackerF, smoothstep(0.54, 0.78, p2 * 0.65 + p4 * 0.35));'
      + '   float waldM = smoothstep(0.35, 0.58, p1 * 0.55 + p2 * 0.45 + smoothstep(6000.0, 18000.0, rAir) * 0.22);'
      + '   al = mix(al, mix(feld, wK, waldM), fLand * 0.92); } }'
      + ' vec3 c = al * (sonF * (nl * so) * (0.96 + 0.26 * fl * (1.0 - wFern)) + himF * (k.g * ao) + sonF.g * 0.03 + lDif * 0.62' + vfStrLichtGlsl() + ' + strahl(vw, N, 0.22) * 0.52) + al * vec3(1.25, 1.30, 0.50) * sonF * (gegen * so * 0.55 * (1.0 - wFern)) + himF * ((0.022 + 0.045 * nass) * fl * k.g);'
      + ' if (gel < 0.5 && !(mass > 3.0 && mass < 10.0)) c = mix(c, WALD * (sonF * 0.34 + himF * 0.54), mass > 1.5 ? smoothstep(2800.0, 4600.0, w) : smoothstep(700.0, 1500.0, w));'
      + ' if (mass > 3.0 && mass < 10.0) c = mix(c, WALD * (sonF * 0.34 + himF * 0.54), smoothstep(14000.0, 32000.0, w) * 0.85);'
      + ' float wD = gel > 0.5 ? min(w, 3400.0) : ((mass > 3.0 && mass < 10.0) ? min(54000.0, w + pow(max(w - 11000.0, 0.0) / 26000.0, 2.0) * 24000.0) : (mass > 1.5 ? w : min(w, 2000.0)));'
      + ' gl_FragColor = vec4(raus(dunst(c, -V, wD)), 1.0); }', K.kopf);
  }
  // Farben des Rasens je Boden (linear): sattes europaeisches Wiesen-/Kleegruen; erde = Anteil offener Erde.
  const VF_U3_RASEN = {
    rasen: { a: [0.048, 0.098, 0.024], b: [0.094, 0.118, 0.036], erde: 0.42 },
    eifel: { a: [0.056, 0.086, 0.028], b: [0.124, 0.122, 0.046], erde: 0.56 },
    mediterran: { a: [0.122, 0.146, 0.062], b: [0.228, 0.208, 0.098], erde: 0.30 },
    rore: { a: [0.064, 0.100, 0.030], b: [0.145, 0.140, 0.060], erde: 0.95 },
    teppich: { a: [0.044, 0.098, 0.034], b: [0.056, 0.108, 0.040], erde: 0, filz: 1 },
    garten: { a: [0.046, 0.096, 0.024], b: [0.088, 0.114, 0.036], erde: 0.16 },
  };
  const VF_U3_TERRASSE = { rand: 190, mass: 24, tief: -13 };
  // Holz- und Steinboden ohne Zimmer: eine Terrasse mit Kante, drumherum Garten (sonst liefe das Parkett bis zum Horizont).
  function vfU3Terrasse(pts, art) {
    if (!VF.himmelRaum || VF.frei || VF.gel || !art || art.art === 'rasen' || !pts || !pts.length) return null;
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
    for (const p of pts) { if (p.x < a) a = p.x; if (p.x > c) c = p.x; if (p.y < b) b = p.y; if (p.y > d) d = p.y; }
    const r = VF_U3_TERRASSE.rand;
    return [a - r, b - r, c + r, d + r];
  }
  // Dreiecke (8 Zahlen je Ecke) auf ein Rechteck zuschneiden; Bild- und Farbwerte laufen an der Schnittkante mit.
  function vfU3Zuschnitt(D, t) {
    const aus = [], S = 8;
    const schnitt = (P, i, w, gr) => {
      const Q = [];
      for (let k = 0; k < P.length; k++) {
        const a = P[k], b = P[(k + 1) % P.length], da = gr ? w - a[i] : a[i] - w, db = gr ? w - b[i] : b[i] - w;
        if (da >= 0) Q.push(a);
        if ((da >= 0) !== (db >= 0)) { const f = da / (da - db); Q.push(a.map((x, j) => x + (b[j] - x) * f)); }
      }
      return Q;
    };
    for (let o = 0; o + 3 * S <= D.length; o += 3 * S) {
      const xs = [D[o], D[o + S], D[o + 2 * S]], zs = [D[o + 2], D[o + S + 2], D[o + 2 * S + 2]];
      const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
      if (x1 <= t[0] || x0 >= t[2] || z1 <= t[1] || z0 >= t[3]) continue;
      if (x0 >= t[0] && x1 <= t[2] && z0 >= t[1] && z1 <= t[3]) { for (let k = 0; k < 3 * S; k++) aus.push(D[o + k]); continue; }
      let P = [0, 1, 2].map((k) => Array.prototype.slice.call(D, o + k * S, o + (k + 1) * S));
      P = schnitt(P, 0, t[0], false); if (P.length) P = schnitt(P, 0, t[2], true); if (P.length) P = schnitt(P, 2, t[1], false); if (P.length) P = schnitt(P, 2, t[3], true);
      for (let k = 1; k + 1 < P.length; k++) for (const e of [P[0], P[k], P[k + 1]]) for (const x of e) aus.push(x);
    }
    return aus;
  }
  // Programme und Kacheln der Fahrt; scheitert etwas, faellt Ultra auf den bisherigen Shader zurueck (VF.u3 = false).
  function vfU3Aus(e) { VF.u3 = false; VF.u3P = null; vfU3Zurueck(); log('Virtuell: neue Ultra-Werkstoffe aus: ' + String(e && e.message || e).slice(0, 300), 'warn'); return false; }
  function vfU3Bereit(gl) {
    if (!VF.u3) return false;
    if (VF.u3P) return true;
    try { const T = vfU3Texturen(gl); VF.u3P = { T, hart: {}, gras: null, pv: new Float32Array(16), schM: new Float32Array(16) }; vfU3Werk(gl, 'rand'); return true; } catch (e) { return vfU3Aus(e); }
  }
  // Shader eines Werkstoffs, beim ersten Gebrauch uebersetzt (v2.1.50: trockene Variante ohne Regenringe-Code in Ultra).
  function vfU3Werk(gl, werk, nassAn) {
    const H = VF.u3P.hart, n = nassAn === undefined ? (!vfSchneeAktiv() && vfRegenStaerke() > 0.005) : !!nassAn;
    const k = (!vfU3Leicht() && !n) ? (werk + '|t') : werk;
    return H[k] || (H[k] = vfU3HartProg(gl, werk, n || vfU3Leicht()));
  }
  // Mittlere Farbe einer Kachel (kleinste Mipmap), zum Normieren.
  function vfU3Mittel(gl, tex) {
    const P = vfU3Prog(gl, 'attribute vec2 a; varying vec2 uv; void main(){ uv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }', 'varying vec2 uv; uniform sampler2D q; void main(){ gl_FragColor = vec4(texture2D(q, uv).rgb, 1.0); }');
    if (!P.p) return null;
    const t = vfU3Kachel(gl, 4, 4), fb = gl.createFramebuffer(), b = gl.createBuffer(), px = new Uint8Array(64);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, 4, 4);
    const war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.BLEND)]; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(P.p); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(P.u.q, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(P.a.a); gl.vertexAttribPointer(P.a.a, 2, gl.FLOAT, false, 8, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(P.a.a);
    gl.readPixels(0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteTexture(t); gl.deleteBuffer(b); gl.deleteProgram(P.p);
    if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.BLEND);
    const s = [0, 0, 0]; for (let i = 0; i < 16; i++) for (let k = 0; k < 3; k++) s[k] += px[i * 4 + k] / 4080;
    return s.map((x) => Math.max(0.02, x));
  }
  // Rand der Terrasse: Einfassung aus Stein (oben 5 Einheiten breit, buendig) und die Stirnseite bis zum tieferen Garten.
  function vfU3TerrasseKante(gl, t) {
    const a = [], y1 = -0.03, y0 = VF_U3_TERRASSE.tief - 1, [x0, z0, x1, z1] = t, w = 5, c = [0.82, 0.80, 0.77], d = [0.55, 0.53, 0.50];
    const o = (xa, za, xb, zb) => vfViereck(a, [xa, y1, za, xa / 40, za / 40], [xb, y1, za, xb / 40, za / 40], [xb, y1, zb, xb / 40, zb / 40], [xa, y1, zb, xa / 40, zb / 40], c);
    o(x0 - w, z0 - w, x1 + w, z0); o(x0 - w, z1, x1 + w, z1 + w); o(x0 - w, z0, x0, z1); o(x1, z0, x1 + w, z1);
    const s = (xa, za, xb, zb) => { const l = Math.hypot(xb - xa, zb - za) / 40; vfViereck(a, [xa, y1, za, 0, 0], [xb, y1, zb, l, 0], [xb, y0, zb, l, 0.35], [xa, y0, za, 0, 0.35], d); };
    s(x0 - w, z0 - w, x1 + w, z0 - w); s(x1 + w, z0 - w, x1 + w, z1 + w); s(x1 + w, z1 + w, x0 - w, z1 + w); s(x0 - w, z1 + w, x0 - w, z0 - w);
    return vfPufferF(gl, a);
  }
  // Garten um die Terrasse: etwas tiefer, bis zum Horizont (8 Zahlen je Ecke wie die Flaechen).
  function vfU3Garten(gl, t) {
    const a = [], y = VF_U3_TERRASSE.tief, W = 4200, [x0, z0, x1, z1] = t;
    const q = (xa, za, xb, zb) => vfViereck(a, [xa, y, za, 0, 0], [xb, y, za, 0, 0], [xb, y, zb, 0, 0], [xa, y, zb, 0, 0], [1, 1, 1]);
    q(x0 - W, z0 - W, x1 + W, z0); q(x0 - W, z1, x1 + W, z1 + W); q(x0 - W, z0, x0, z1); q(x1, z0, x1 + W, z1);
    return vfPufferF(gl, a);
  }
  // Wiese einer gebauten Strecke: ein Feld aus grossen Vierecken bis zum Dunst (Farbe und Halme rechnet der Shader aus dem Ort).
  // v2.0.41: Auf dem Modellflugplatz erstreckt sich das Gitter bis +-68000 Einheiten (immer jenseits zFar auch diagonal in 25 m Hoehe).
  function vfU3Feldboden(gl, pts) {
    const a = [], y = -0.05, istFlug = !!(VF.frei && VF.frei.flugplatz);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
    for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const X = istFlug
      ? [cx - 68000, cx - 34000, cx - 14000, cx - 5000, cx - 1600, cx - 450, cx, cx + 450, cx + 1600, cx + 5000, cx + 14000, cx + 34000, cx + 68000]
      : [x0 - 4000, x0 - 700, x0 - 150, cx, x1 + 150, x1 + 700, x1 + 4000];
    const Z = istFlug
      ? [cz - 68000, cz - 34000, cz - 14000, cz - 5000, cz - 1600, cz - 450, cz, cz + 450, cz + 1600, cz + 5000, cz + 14000, cz + 34000, cz + 68000]
      : [z0 - 4000, z0 - 700, z0 - 150, cz, z1 + 150, z1 + 700, z1 + 4000];
    // Gnen54 (24.12.2026): Senke am Start des Gravel Parks - Feld dort in Zellen von ~1 Einheit unter die Matte abgesenkt (vfGpBodenY).
    // 25.12.2026 (Gnen54): mit Panzerstrecke der ganze Kasten aus vfGpTiefBauen, darin die Zellen aus vfGpTiefFeld.
    const gT = typeof vfGpTief === 'function' ? vfGpTief() : null, s = gT || (typeof vfGpSenke === 'function' ? vfGpSenke() : null), in0 = (v, l, h) => v > l + 1e-6 && v < h - 1e-6;
    const teilen = (L, l, h) => { const N = Math.max(1, Math.ceil(h - l)), M = L.filter((v) => !in0(v, l, h)); for (let k = 0; k <= N; k++) M.push(l + (h - l) * k / N); return M.sort((p, q) => p - q).filter((v, k, A) => !k || v - A[k - 1] > 1e-6); };
    const feld = (XX, ZZ, hoch) => { for (let i = 0; i + 1 < XX.length; i++) for (let j = 0; j + 1 < ZZ.length; j++) { const e = (p, q) => [XX[p], hoch ? vfGpBodenY(XX[p], ZZ[q], y) : y, ZZ[q], 0, 0]; vfViereck(a, e(i, j), e(i + 1, j), e(i + 1, j + 1), e(i, j + 1), [1, 1, 1]); } };
    if (!s) feld(X, Z, false);
    else {
      const l = (L, v) => L.filter((w) => w < v - 1e-6).concat(v), r = (L, v) => [v].concat(L.filter((w) => w > v + 1e-6)), mi = [s.x0, ...X.filter((w) => in0(w, s.x0, s.x1)), s.x1];
      feld(l(X, s.x0), Z, false); feld(r(X, s.x1), Z, false); feld(mi, l(Z, s.y0), false); feld(mi, r(Z, s.y1), false);
      if (gT) vfGpTiefFeld(y, s.x0, s.y0, s.x1, s.y1, (xa, za, xb, zb, h00, h10, h11, h01) => vfViereck(a, [xa, h00, za, 0, 0], [xb, h10, za, 0, 0], [xb, h11, zb, 0, 0], [xa, h01, zb, 0, 0], [1, 1, 1]));
      else feld(teilen([], s.x0, s.x1), teilen([], s.y0, s.y1), true);
    }
    const pu = vfPufferF(gl, a);
    pu.span = Math.min(X[X.length - 1] - X[0], Z[Z.length - 1] - Z[0]);
    return pu;
  }
  function vfU3Attribute(gl, P, pu) {
    gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
    gl.vertexAttribPointer(P.a.p, 3, gl.FLOAT, false, 32, 0);
    if (P.a.uv >= 0) gl.vertexAttribPointer(P.a.uv, 2, gl.FLOAT, false, 32, 12);
    if (P.a.c >= 0) gl.vertexAttribPointer(P.a.c, 3, gl.FLOAT, false, 32, 20);
  }
  // Gemeinsame Uniforms eines Flaechenprogramms. Einheiten: 0 Bild, 1 Schatten, 2 Rauschen, 3 Bodenkarte, 4 Korn, 5 Umgebung.
  function vfU3Beginn(gl, F, P, auge) {
    const u = P.u, U = VF.u3P, S = VF.schatte, leichtPass = !!(VF.umwPass || VF.spiegelPass), hat = !!(S && VF.schM && !leichtPass);
    gl.useProgram(P.p);
    gl.uniformMatrix4fv(u.m, false, U.pv);
    if (u.auge) gl.uniform3f(u.auge, auge[0], auge[1], auge[2]);
    const L = vfU3LichtSetzen(gl, u);
    if (u.schM) { if (hat) { for (let i = 0; i < 16; i++) U.schM[i] = VF.schM[i]; gl.uniformMatrix4fv(u.schM, false, U.schM); } else gl.uniformMatrix4fv(u.schM, false, VF_EINS); }
    if (u.schatt) gl.uniform1f(u.schatt, hat ? 1 : 0);
    if (u.schK) gl.uniform2f(u.schK, S ? (vfU3Raum() ? 34 : 2.7 + 8 * L.k) / S.size : 0.001, VF_SCHATTEN_BIAS);   // v2.0.14: 1,7 Texel liessen Treppen am Schattenrand stehen
    if (u.staubTx) vfBahnStaubSetzen(gl, u);
    if (u.bildNr) gl.uniform1f(u.bildNr, VF.taa && VF.taa.an ? VF.taa.n : 0);
    const T = U.T, tu = P._tu || (P._tu = Object.create(null));
    const bind = (e, tex, name, art) => { if (!u[name]) return; gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(art || gl.TEXTURE_2D, tex); if (tu[name] !== e) { gl.uniform1i(u[name], e); tu[name] = e; } };
    bind(1, S ? S.tex : vfGl2LeerSchatten(gl), 'sch'); bind(2, T.rausch, 'rausch');
    if (u.schw) { const W = hat && S.weich && !S.weichAus ? S.weich.Z[1].t : null; bind(1, W, 'schw'); gl.uniform1f(u.schatt, W ? 1 : 0); }   // v2.0.14: 60v-leichte-werkstoffe.js
    bind(6, T.wies, 'wies');
    vfU3FernSchattenBinden(gl, u);
    vfU3LampenKBinden(gl, u, 7);   // 60v3-lampenkarte.js
    vfU3KarteBinden(gl, u, 3);
    const umw = VF.umw && VF.umw.fertig && !leichtPass ? ((VF.umw.prefFertig && VF.umw.prefTex) || VF.umw.tex) : null;
    if (u.umwAn) gl.uniform1f(u.umwAn, umw ? 1 : 0);
    if (u.umwHdr) gl.uniform1f(u.umwHdr, (umw && VF.umw.hdr) ? 1 : 0);
    bind(5, umw, 'umwU', gl.TEXTURE_CUBE_MAP);
    if (u.nass) gl.uniform1f(u.nass, vfSchneeAktiv() ? 0 : vfRegenStaerke());
    if (u.gel) gl.uniform1f(u.gel, F.echt ? 1 : 0);
    if (u.geo) gl.uniform1f(u.geo, F.echt ? 1 : 0);
    if (u.auN) {
      const A = leichtPass ? null : vfU3AutosSammeln(auge); vfU3NahUniform(gl, u, A);
      const maxM = (!vfU3Leicht() && vfU3IstIgpu(gl)) ? 4 : VF_U3_AUTOS.autos;
      const maxN = (!vfU3Leicht() && vfU3IstIgpu(gl)) ? 6 : VF_U3_AUTOS.lampen;
      gl.uniform1f(u.auN, A ? Math.min(A.m, maxM) : 0);
      if (u.lN) gl.uniform1f(u.lN, A ? Math.min(A.n, maxN) : 0);
      if (u.lGl) gl.uniform1f(u.lGl, VF.spbListe ? 0 : 1);
      if (A) {
        gl.uniform4fv(u.au, maxM < VF_U3_AUTOS.autos ? A.au.subarray(0, maxM * 4) : A.au);
        gl.uniform1fv(u.auY, maxM < VF_U3_AUTOS.autos ? A.auY.subarray(0, maxM) : A.auY);
        gl.uniform2f(u.auM, VF_AUTO.B * 0.47, VF_AUTO.L * 0.48);
        if (A.n && u.lp) {
          gl.uniform4fv(u.lp, maxN < VF_U3_AUTOS.lampen ? A.lp.subarray(0, maxN * 4) : A.lp);
          gl.uniform4fv(u.lf, maxN < VF_U3_AUTOS.lampen ? A.lf.subarray(0, maxN * 4) : A.lf);
          gl.uniform4fv(u.lr, maxN < VF_U3_AUTOS.lampen ? A.lr.subarray(0, maxN * 4) : A.lr);
        }
      }
    }
    gl.activeTexture(gl.TEXTURE0);
    return L;
  }
  function vfU3KarteBinden(gl, u, e) {
    const K = VF.u3Karte, an = !!(K && K.fertig);
    if (u.sbAn) gl.uniform1f(u.sbAn, an ? 1 : 0);
    if (an && u.sbB) gl.uniform4f(u.sbB, K.b[0], K.b[1], K.b[2], K.b[3]);
    if (an && u.sbF) gl.uniform4f(u.sbF, K.w[0], K.w[1], K.w[2], K.w[3]);
    if (u.sbTx) { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, an ? K.tex : null); if (u._sbu !== e) { gl.uniform1i(u.sbTx, e); u._sbu = e; } }
  }
  // Ton eines Holz- oder Steinbodens aus seinen Farben (VF_BOEDEN, Bildschirmwerte): hell, dunkel, Maserung als Faktor.
  function vfU3BodenTon(A) {
    const l = (c) => c.map((x) => Math.pow(x / 255, 2.2)), t = A.ton.map(l).sort((a, b) => a[1] - b[1]), a = t[0], b = t[t.length - 1], m = l(A.maser || A.ader || A.ton[0]), g = a.map((x, i) => (x + b[i]) / 2);
    return A.art === 'flaeche' ? { a: a.map((x) => x * 1.5), b: l(A.hell || A.ton[0]).map((x) => x * 1.5), c: m.map((x) => x * 1.4) } : { a: a.map((x) => Math.pow(x, 1.2) * 0.96), b: b.map((x) => Math.pow(x, 1.2)), c: m.map((x, i) => Math.min(0.85, x / g[i] * 1.35)) };
  }
  // Boden, Fahrbahn, Raender je Bild. Reihenfolge und Tiefenversatz wie vfFlaechenMalen. false = bisheriger Shader zeichnet.
  function vfU3FlaechenMalen(gl, pv, auge) {
    const F = VF.flaeche;
    if (!F || !vfU3Bereit(gl)) return false;
    try { vfU3FlaechenZeichnen(gl, pv, auge, F); return true; } catch (e) { return vfU3Aus(e); }
  }
  function vfU3FlaechenZeichnen(gl, pv, auge, F) {
    const U = VF.u3P, T = U.T, eb = vfFrustumEbenen(pv), maske = VF.zielFb && !VF.umwPass && !VF.spiegelPass ? 1 : 0;
    for (let i = 0; i < 16; i++) U.pv[i] = pv[i];
    if (F.terr && !F.garten) { F.garten = vfU3Garten(gl, F.terr); F.kante = vfU3TerrasseKante(gl, F.terr); F.deck = vfU3Deck(gl, F.terr); }
    const rasen = F.art.art === 'rasen', bahnArt = F.u3Bahn || (F.u3Bahn = F.echt ? 'asphalt' : vfBahnArt());
    if (rasen && !F.echt && !F.feld) F.feld = vfU3Feldboden(gl, VF.pts);
    let H = null;
    const gl2 = vfGlIst2(gl);
    const zu = () => { if (!gl2 && H) for (const n of ['p', 'uv', 'c']) if (H.a[n] >= 0) gl.disableVertexAttribArray(H.a[n]); H = null; };
    const auf = (P) => { if (H === P) return; zu(); H = P; vfU3Beginn(gl, F, P, auge); if (!gl2) for (const n of ['p', 'uv', 'c']) if (P.a[n] >= 0) gl.enableVertexAttribArray(P.a[n]); if (P.u.maske) gl.uniform1f(P.u.maske, maske); if (P.u.tx) gl.uniform1i(P.u.tx, 0); if (P.u.korn) gl.uniform1i(P.u.korn, 4); };
    const zeichne = (pu, tx, werk, korn, geo, setze) => {
      if (!pu || !pu.n) return;
      auf(vfU3Werk(gl, werk));
      if (H.u.geo) gl.uniform1f(H.u.geo, geo || F.echt ? 1 : 0);
      if (setze) setze(H.u);
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, korn || T.asphalt); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tx);
      if (gl2 && vfGl2VaoHolen(gl, pu, H.p, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
        gl.enableVertexAttribArray(H.a.p); gl.vertexAttribPointer(H.a.p, 3, gl.FLOAT, false, 32, 0);
        if (H.a.uv >= 0) { gl.enableVertexAttribArray(H.a.uv); gl.vertexAttribPointer(H.a.uv, 2, gl.FLOAT, false, 32, 12); }
        if (H.a.c >= 0) { gl.enableVertexAttribArray(H.a.c); gl.vertexAttribPointer(H.a.c, 3, gl.FLOAT, false, 32, 20); }
      })) { vfZeichneTeile(gl, pu, eb, 0, null); vfGl2VaoEnde(gl); }
      else { vfU3Attribute(gl, H, pu); vfZeichneTeile(gl, pu, eb, 0, null); }
    };
    const flach = vfRandFlach() && !VF.frei && !VF.gel;
    if (VF.kbaum) for (const X of vfU3DruckBauen(gl, F).l) zeichne(X.pu, X.tx, X.werk, null, X.geo);
    if (flach) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-1, -4); }
    // Gnen54 (24.12.2026) GEMELDET: "an Start- und Zielposition die Poller sind komplett weg" - auf Raster-Strecken (Gravel Park) ist die Bahn die
    // Matte der Szene; das Band fester Breite deckte Senke, Poller und Ziellinie zu (wie ohneBand in vfFlaechenMalen).
    const ohneBand = !!(VF.frei && VF.frei.raster);
    if (!ohneBand) zeichne(F.strasse, F.txBahn, bahnArt === 'asphalt' ? 'asphalt' : bahnArt === 'matte' ? 'matte' : 'bahn');
    if (F.karussell && F.txKarussell) zeichne(F.karussell, F.txKarussell, 'karussell');
    if (flach) gl.disable(gl.POLYGON_OFFSET_FILL);
    zeichne(F.rand, F.txRand, 'rand', null, 1);
    if (F.poster && F.poster.tx) zeichne(F.poster.puffer, F.poster.tx, 'poster', null, 1);
    if (F.bruecke) zeichne(F.bruecke, F.txRand, 'beton', null, 1);
    gl.depthMask(!VF.umwPass || !!VF.gel);   // auch ohne Fotopuffer (geteiltes Bild, Spiegel): sonst laege die Wiese ueber Kies und Terrassenrand
    gl.enable(gl.POLYGON_OFFSET_FILL);
    if (F.belag && F.belag.length) {
      gl.polygonOffset(1, 6);
      for (const B of F.belag) zeichne(B.pu, B.tx, B.art === 'kies' ? 'kies' : B.art === 'beton' ? 'beton' : 'asphalt', B.art === 'kies' ? T.kies : null);
    }
    if (rasen && !F.echt) {
      if (!F.u3Kies) F.u3Kies = vfU3Kiesbett(gl);
      if (F.u3Kies.pu && !ohneBand) { gl.polygonOffset(1, 6); zeichne(F.u3Kies.pu, F.txBoden, 'kies', T.kies); }
    }
    gl.polygonOffset(2, 16);
    if (!rasen) {
      const A = F.art, cm = TRACK_UNITS_PER_CM, t = F.u3Ton || (F.u3Ton = vfU3BodenTon(A)), stein = A.art === 'flaeche';
      zeichne(F.deck || F.boden, F.txBoden, stein ? 'platten' : 'holz', null, 0, (u) => {
        gl.uniform3f(u.mass, (stein ? 60 : A.breiteCm) * cm, A.laengeCm * cm, A.art === 'fischgraet' ? 1 : 0);
        gl.uniform3f(u.tonA, t.a[0], t.a[1], t.a[2]); gl.uniform3f(u.tonB, t.b[0], t.b[1], t.b[2]); gl.uniform3f(u.tonC, t.c[0], t.c[1], t.c[2]);
      });
      if (F.kante) zeichne(F.kante, F.txBoden, 'beton', null, 1);
    }
    if (rasen || F.garten) {
      const R = VF_U3_RASEN[F.garten ? 'garten' : (vfIstNordschleife() ? 'eifel' : F.art.id)] || VF_U3_RASEN.rasen;
      if (!U.gras) U.gras = vfU3GrasProg(gl);
      auf(U.gras);
      const u = H.u;
      gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, T.gras); gl.activeTexture(gl.TEXTURE0);
      gl.uniform1f(u.mass, F.garten ? VF_U3_TERRASSE.mass : ((VF.frei && VF.frei.flugplatz) ? 4.8 : 1)); vfU3WieseSetzen(gl, u, R); gl.uniform3f(u.mittel, T.mittel[0], T.mittel[1], T.mittel[2]);
      if (u.filz) gl.uniform1f(u.filz, R.filz ? 1 : 0);
      const pu = F.garten || F.feld || F.boden;
      if (gl2 && vfGl2VaoHolen(gl, pu, H.p, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
        gl.enableVertexAttribArray(H.a.p); gl.vertexAttribPointer(H.a.p, 3, gl.FLOAT, false, 32, 0);
        if (H.a.uv >= 0) { gl.enableVertexAttribArray(H.a.uv); gl.vertexAttribPointer(H.a.uv, 2, gl.FLOAT, false, 32, 12); }
        if (H.a.c >= 0) { gl.enableVertexAttribArray(H.a.c); gl.vertexAttribPointer(H.a.c, 3, gl.FLOAT, false, 32, 20); }
      })) { vfZeichneTeile(gl, pu, eb, 0, null); vfGl2VaoEnde(gl); }
      else { vfU3Attribute(gl, H, pu); vfZeichneTeile(gl, pu, eb, 0, null); }
    }
    zu();
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthMask(true);
    // Einheiten aufraeumen: andere Programme erwarten dort ihre eigenen Texturen.
    for (const e of [8, 7, 6, 5, 4, 3, 2, 1]) { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(e === 5 ? gl.TEXTURE_CUBE_MAP : gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0);
  }
  // Druckbild-Matten und die Bahn des Flugplatzes stecken in der Szenerie (VF.kbaum, laedt im Hintergrund): hier als Flaeche in Weltpunkten, damit
  // Schatten, Lampen und Naesse darauf wirken. vfKbaumMalen laesst diese Teile weg (vfU3DruckTeil).
  const VF_U3_DRUCK = ['matte', 'flug_bahn'];
  function vfU3DruckBauen(gl, F) {
    const K = VF.kbaum;
    if (F.u3Druck && F.u3Druck.von === K) return F.u3Druck;
    const X = F.u3Druck = { von: K, l: [], teile: new Set() }, an = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const L of K.liste) {
      const D = L.daten;
      if (D) for (const T of L.teile) {
        const I = L.inst[T.variante];
        if (VF_U3_DRUCK.indexOf(T.name) < 0 || !I || I.n !== 1) continue;
        const A = I.a, co = Math.cos(A[2]) * A[3], si = Math.sin(A[2]) * A[3], a = [], E = D.ecken;
        const flug = T.name === 'flug_bahn', v7 = (i) => E[(D.idx[T.index0 + i] + T.ecke0) * 8 + 7];
        for (let i = 0; i < T.indizes; i++) {
          if (flug && i % 3 === 0 && v7(i) + v7(i + 1) + v7(i + 2) > 2.25) { i += 2; continue; }   // gemaltes Gras
          const o = (D.idx[T.index0 + i] + T.ecke0) * 8, x = E[o], z = E[o + 2]; a.push(co * x + si * z + A[0], E[o + 1] * A[3] + A[4], co * z - si * x + A[1], E[o + 6], E[o + 7], 1, 1, 1);
        }
        const tx = L.tx[T.tex] || L.tx[0];
        gl.bindTexture(gl.TEXTURE_2D, tx); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(VF_U3_L[vfU3Stufe()].aniso, gl.getParameter(an.MAX_TEXTURE_MAX_ANISOTROPY_EXT) || 1));
        X.l.push({ pu: vfPufferF(gl, a), tx, werk: flug ? 'flugfeld' : 'druck', geo: T.glatt ? 0 : 1 });   // glatt (25.12.2026, Gnen54): Licht der Neigung steckt im Bild (Panzerstrecke), sonst Facetten
        X.teile.add(T);
      }
    }
    return X;
  }
  function vfU3DruckTeil(T) { const X = VF.u3 && VF.flaeche && VF.flaeche.u3Druck; return !!(X && X.von === VF.kbaum && X.teile.has(T)); }
  // Szenerie und Deko aus Modelldateien (Gebaeude, Banden, Reifenstapel, Pylonen): v2.1.49 mit echter HDR-Umgebungskarte (VIP-Glas & Metall),
  // Naesse-Glanz, Wolkenschatten, Architektur-Fernschatten (CSM) und dynamischer Sonne. null = bisheriger Shader.
  function vfU3KbaumProg(gl) {
    if (!VF.u3 || VF.u3KbAus) return null;
    try {
      const NL = String.fromCharCode(10), lod = gl.getExtension('EXT_shader_texture_lod'), leicht = vfU3Leicht(), igpu = !leicht && vfU3IstIgpu(gl);
      const kbStrahl = (igpu && !vfU3Dunkel()) ? 'const float slN = 0.0; vec3 strahl(vec3 p, vec3 N, float w){ return vec3(0.0); }' : vfU3StrahlGlsl();
      gl.getExtension('OES_standard_derivatives');
      const P = vfU3Prog(gl, 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; attribute vec4 inst; attribute float ih; uniform mat4 m; uniform vec4 einzeln; uniform float einzelnH; uniform float instAn; uniform float wind; uniform float zeit; uniform float schatten; uniform vec2 schR; uniform vec3 rotPiv; uniform vec3 rotAx; uniform float rotW; varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying float vh;'
        + 'void main(){ vec3 pL = p, nL = n; if (abs(rotW) > 1e-5) { float cr = cos(rotW), sr = sin(rotW); vec3 dR = p - rotPiv; pL = rotPiv + dR * cr + cross(rotAx, dR) * sr + rotAx * (dot(rotAx, dR) * (1.0 - cr)); nL = n * cr + cross(rotAx, n) * sr + rotAx * (dot(rotAx, n) * (1.0 - cr)); }'
        + ' vec4 I = instAn > 0.5 ? inst : einzeln; float H0 = instAn > 0.5 ? ih : einzelnH, c = cos(I.z), s = sin(I.z); vec3 q = vec3(c * pL.x + s * pL.z, pL.y, -s * pL.x + c * pL.z) * I.w + vec3(I.x, H0, I.y);'
        + ' if (wind > 1e-5) { float ph = I.x * 0.071 + I.y * 0.053; q.xz += wind * I.w * pL.y * pL.y * vec2(sin(zeit * 1.3 + ph) + 0.35 * sin(zeit * 3.1 + ph * 1.7), 0.6 * cos(zeit * 1.1 + ph * 1.3)); } vn = vec3(c * nL.x + s * nL.z, nL.y, -s * nL.x + c * nL.z); vh = max(q.y - H0, 0.0);'
        + ' if (schatten > 0.5) { q.xz -= (q.y - H0) * schR; q.y = H0 + 0.04; } gl_Position = m * vec4(q, 1.0); vuv = uv; vw = q; }',
        'varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying float vh; uniform sampler2D tx; uniform float schatten; uniform vec3 aug; uniform float nass;'
        + (leicht || igpu ? '' : ' uniform samplerCube umwU; uniform float umwAn; uniform float umwHdr;')
        + vfU3Glsl(gl) + kbStrahl + vfU3KarteGlsl(gl) + VF_U3_GLANZ_GLSL + (leicht ? '' : vfU3FernSchattenGlsl(gl))
        + (leicht || igpu ? '' : 'vec3 kbEnv(vec3 rf, float ra){ if (umwAn < 0.5) return mix(horF * 0.85, himF * 1.15, clamp(rf.y * 1.4, 0.0, 1.0)); float lv = umwHdr > 0.5 ? clamp(ra * 5.0, 0.0, 5.0) : clamp(log2(max(ra * ra * 280.0, 1.0)), 0.0, 6.0); vec3 raw = ' + (lod ? 'textureCubeLodEXT(umwU, rf, lv).rgb' : 'textureCube(umwU, rf, lv).rgb') + '; return umwHdr > 0.5 ? raw : vonBild(raw); }')
        + 'void main(){ vec3 r = vw - aug; float w = length(r); r /= w; if (schatten > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 0.78 * sonF.g / (sonF.g + himF.g + 1e-4) * exp(-w * dunstK)); return; }'
        + (igpu
          ? ' vec4 t = texture2D(tx, vuv); if (t.a < 0.45) discard; vec3 N = dot(vn, vn) > 0.25 ? normalize(vn) : normalize(cross(dFdx(vw), dFdy(vw)) + vec3(0.0, 1e-9, 0.0)); if (dot(N, r) > 0.0) N = -N;'
          : ' vec4 t = texture2D(tx, vuv); if (t.a < 0.45) discard; vec3 g = cross(dFdx(vw), dFdy(vw)); g = normalize(g * (dot(g, r) > 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-9, 0.0)); vec3 N = dot(vn, vn) > 0.25 ? normalize(vn) : g; if (dot(N, g) < 0.0) N = -N;')
        + (igpu ? ' vec3 al = min(t.rgb * (t.rgb * (t.rgb * 0.305306 + 0.682171) + 0.012523), vec3(0.86)) * 0.96 + 0.002' : ' vec3 al = min(pow(t.rgb, vec3(2.2)), vec3(0.86)) * 0.96 + 0.002') + ', k = karte(vw, vh); float nl = max(dot(N, SONNE), 0.0), ob = 0.5 + 0.5 * N.y;'
        + ' float bo = smoothstep(0.0, 3.2, vh), boT = smoothstep(0.0, 0.55, vh), gAO = mix(0.32, 1.0, boT) * mix(0.62, 1.0, bo);'
        + ' float lum = dot(t.rgb, vec3(0.299, 0.587, 0.114)); float glas = smoothstep(0.025, 0.095, t.b - t.r) * (1.0 - smoothstep(0.22, 0.52, lum)) * (1.0 - abs(N.y) * 0.65);'
        + ' float met = (1.0 - glas) * smoothstep(0.20, 0.68, lum) * (1.0 - smoothstep(0.05, 0.18, max(abs(t.r - t.g), abs(t.g - t.b))));'
        + ' float ra = mix(mix(0.68, 0.26, met), 0.05, glas), wet = clamp(nass * (0.45 + 0.55 * max(N.y, 0.0)), 0.0, 1.0);'
        + ' al *= 1.0 - 0.24 * wet * (1.0 - glas); ra = mix(ra, min(ra, 0.14), wet);'
        + ' float so = (nl > 0.001 && k.r > 0.001) ? k.r * mix(0.76, 1.0, boT)' + (leicht ? '' : (igpu ? ' * wolkenSchatten(vw.xz) * (w < 220.0 ? (1.0 - fernSchatten(vw, N) * 0.78) : 1.0)' : ' * wolkenSchatten(vw.xz) * (1.0 - fernSchatten(vw, N) * 0.78)')) + ' : 0.0;'
        + ' vec3 di = al * (1.0 - 0.55 * met) * (sonF * (nl * so) + himF * ((0.18 + 0.82 * ob) * gAO * k.g) + (sonF * (0.85 * k.r) + himF) * vec3(0.095, 0.098, 0.072) * ((1.0 - ob) * mix(0.28, 1.0, bo))' + vfStrLichtGlsl('ob') + ' + (slN > 0.5 ? strahl(vw, N, 0.06) : vec3(0.0)) + vec3(0.42, 0.50, 0.66) * (uBlitz * 0.35 * k.g));'
        + ' vec3 Rf = reflect(r, N); float nv = max(dot(N, -r), 0.03);'
        + ' vec3 f0v = mix(vec3(mix(0.032, 0.095, glas)), mix(vec3(0.55), al * 1.15, 0.5), met);'
        + ' float x = 1.0 - nv, x5 = x * x * x * x * x; vec3 F = f0v + (max(vec3(1.0 - ra), f0v) - f0v) * x5;'
        + ' vec3 env = ' + (leicht || igpu ? 'mix(horF * 0.85, himF * 1.15, clamp(Rf.y * 1.4, 0.0, 1.0))' : 'kbEnv(Rf, ra)') + ' * k.g * mix(0.65, 1.0, bo);'
        + ' vec3 sp = env * F * (0.55 + 0.75 * max(glas, max(met, wet * 0.6)));'
        + ' if (nl * so > 0.001) { vec3 H = normalize(SONNE - r); float nh = max(dot(N, H), 0.0); float vh = 1.0 - max(dot(H, -r), 0.0), vh5 = vh * vh; vh5 = vh5 * vh5 * vh; sp += sonF * (3.14159 * nl * so * min(ggx(nh, ra) * sicht(nl, nv, ra), 36.0) * (f0v + (vec3(1.0) - f0v) * vh5)); }'
        + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - clamp(max(F.r, F.b) * 0.65, 0.0, 0.85)) + sp, r, w)), 1.0); }', '#extension GL_OES_standard_derivatives : enable' + NL + (lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : ''));
      const a = P.a, da = (x) => (x === undefined ? -1 : x);
      return { p: P.p, u: P.u, u3: true, ap: da(a.p), an: da(a.n), auv: da(a.uv), ai: da(a.inst), aih: da(a.ih), pv: new Float32Array(16) };
    } catch (e) { VF.u3KbAus = true; log('Virtuell: neue Szenerie aus: ' + String(e && e.message || e).slice(0, 300), 'warn'); return null; }
  }
  // Kiesbett aussen in engen Kurven (Orte wie vfUltraKiesDaten), nur auf Rasen. breite[i]: Breite je Punkt, Vorzeichen = Seite (fuer die Halme).
  function vfU3Kiesbett(gl) {
    const F = VF.flaeche, p = VF.pts, m = VF.nrm, n = p.length, a = [], K = { breite: new Float32Array(n), pu: null };
    if (F.art.id === 'teppich' || F.echt || !VF.kies || !m) return K;
    const k = vfUltraKruemmung(p), g = 0.022, innen = vfHalbW() + TRACK_KERB_W + 0.15, y = -0.045;
    for (let i = 0; i < n; i++) { const t = Math.max(0, Math.min(1, (Math.abs(k[i]) - g) / (g * 0.8))); K.breite[i] = Math.sign(k[i]) * 9.5 * t * t * (3 - 2 * t); }
    for (let i = 0; i + 1 < n; i++) {
      const b0 = K.breite[i], b1 = K.breite[i + 1];
      if (Math.abs(b0) + Math.abs(b1) < 0.05 || b0 * b1 < 0) continue;
      const s = Math.sign(b0 + b1), e = (j, d) => [p[j].x + m[j].x * d * s, y, p[j].y + m[j].y * d * s, 0, 0];
      vfViereck(a, e(i, innen), e(i + 1, innen), e(i + 1, innen + Math.abs(b1)), e(i, innen + Math.abs(b0)), [1, 1, 1]);
    }
    if (a.length) K.pu = vfPufferF(gl, a);
    return K;
  }
  function vfU3WieseSetzen(gl, u, R) { gl.uniform3f(u.tonA, R.a[0], R.a[1], R.a[2]); gl.uniform3f(u.tonB, R.b[0], R.b[1], R.b[2]); gl.uniform1f(u.erdeK, R.erde); }
  // Belag der Terrasse: ein Rechteck (die Dielen rechnet der Shader).
  function vfU3Deck(gl, t) {
    const a = [], y = -0.05, n = 4, X = (i) => t[0] + (t[2] - t[0]) * i / n, Z = (i) => t[1] + (t[3] - t[1]) * i / n;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) vfViereck(a, [X(i), y, Z(j), 0, 0], [X(i + 1), y, Z(j), 0, 0], [X(i + 1), y, Z(j + 1), 0, 0], [X(i), y, Z(j + 1), 0, 0], [1, 1, 1]);
    return vfPufferF(gl, a);
  }
