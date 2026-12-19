  // ==================================================================================================
  // ULTRA-MATERIAL (v1.7.116, WIP) - Oberflaechen, Zimmerlicht und Abnutzung wie auf einem Foto
  // ==================================================================================================
  // BESTELLT (04.12.2026): "Implement ranks 1-5" der Vorschlagsliste fuer fotorealistische Ultra-Grafik:
  //   1. Licht ueber Weiss (60l-foto.js: Halbfloat-Puffer, Lichthof, Spitzlichter; hier: der Anteil ueber Weiss, ueberK).
  //   2. Das Zimmer in den Spiegelungen: Bahn und Boden lesen die Umgebungskarte (Waende, Fenster, Decke) kastenkorrigiert
  //      (box-projected: der Strahl trifft die Zimmerwand, dann erst die Karte), so liegt das Fensterbild an der richtigen
  //      Stelle im Laminat. Die Fenster sind in der Karte die hellsten blaeulichen Flaechen und werden dort heller gerechnet.
  //   3. Fenster als grosse, weiche Lichtquellen: die Autos bekommen Licht von jedem Fenster (Flaeche, Abstand, Winkel).
  //   4. Abnutzung: Staubkoerner und Fusseln, matte und glaenzende Flecken, auf der Rasenmatte Knickfalten.
  //   5. Normalen- und Rauheitskarten fuer Bahn, Randstein und Boden (aus der Textur abgeleitet: Fugen, Maserung, feines
  //      Korn wie bei gespritztem Kunststoff); Glanz und Spiegelung folgen ihnen.
  // Nur Ultra (Quality-Programm mit ULTRA-Teil, beim Bau der Fahrt entschieden); faellt die Bildraten-Wache auf Stufe 1,
  // schalten die Uniforms das alles ab. Kompiliert der Ultra-Teil nicht, laeuft das Quality-Programm wie bisher.

  // Materialien je Flaeche: Relief (Staerke der Normalen aus der Helligkeit), Rauheit (Grund, Anteil aus dem Glanzkanal),
  // feines Korn der Normalen, Abnutzung.
  const VF_MATERIAL = {
    // v1.7.119 BESTELLT: "reduce the dirt on the track ... should mainly be dust": Koerner und Fusseln auf Bahn und Rand
    // stark zurueck (abnutz 1,0 -> 0,25), dafuer Staub (vfBahnStaub*), der mit der Zeit zunimmt und auf der Ideallinie fehlt.
    // v1.7.124 BESTELLT: "The plastic track should also be a bit darker and the reflection a bit more matte not that clear
    // (i mean reflections should be a bit blurred)". dunkel = Anteil, um den die Flaeche dunkler wird; rau0 hoeher
    // (breiterer Glanz), dazu die Zimmer-Spiegelung unschaerfer (VF_ULTRA_UMW_LOD) und die Bildschirm-Spiegelung (60l)
    // breiter verwischt und schwaecher.
    // v1.8.203 BESTELLT: glatt-satinierte Carrera-Kunststoffbahn ohne grobes Sandpapier-Glitzern (Fotos Image 2-4),
    // damit das Trapezmuster in der Spiegelung ruhig durchschimmert und weisse Randstreifen hell bleiben.
    bahn: { relief: 0.02, rau0: 0.28, rauVar: 0.46, korn: 0.008, abnutz: 0.06, staub: 1.0, dunkel: 0.32 },
    echtBahn: { relief: 0.44, rau0: 0.44, rauVar: 0.32, korn: 0.028, abnutz: 0.14, staub: 0.0, dunkel: 0.0 },
    karussell: { relief: 0.72, rau0: 0.76, rauVar: 0.16, korn: 0.024, abnutz: 0.05, staub: 0.0, dunkel: 0.0 },
    rand: { relief: 0.05, rau0: 0.33, rauVar: 0.32, korn: 0.0, abnutz: 0.06, staub: 0.35, dunkel: 0.02 },
    boden: { relief: 1.6, rau0: 0.28, rauVar: 0.55, korn: 0.02, abnutz: 0.9 },
    rasen: { relief: 1.0, rau0: 0.85, rauVar: 0.1, korn: 0.0, abnutz: 0.35 },
  };
  // Helligkeit der Fenster in der Umgebungskarte und als Licht (mal Himmelsfarbe).
  const VF_FENSTER_LICHT = 1.4, VF_FENSTER_SPIEGEL = 3.0;
  // Grund-Unschaerfe (Mip-Stufe) der Zimmer-Spiegelung auf Bahn und Boden; v1.7.124 3,0 statt 1,6 (matter).
  const VF_ULTRA_UMW_LOD = 3.0;
  // v1.8.45: Anteil der Feinnormalen (Sandkorn) an der Richtung der Zimmer-Spiegelung; 0,12 liess die Fensterbilder koernig flimmern.
  const VF_ULTRA_UMW_NORMAL = 0.02;

  // Normalen (RGB) und Rauheit (A) aus einer RGBA-Textur {w, h, d}: Sobel auf der Helligkeit, Rauheit aus dem Glanzkanal.
  function vfNormalKarteDaten(t, M, periodisch) {
    // Grosse Texturen auf halber Kantenlaenge (2x2 gemittelt): ein Viertel der Rechenzeit, Relief bleibt gleich stark.
    const st = t.w * t.h > 1 << 20 ? 2 : 1, w = Math.max(1, t.w / st | 0), h = Math.max(1, t.h / st | 0), n = w * h, tw = t.w, td = t.d;
    const L = new Float32Array(n), A = new Uint8Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let l = 0, a = 0;
      for (let yy = 0; yy < st; yy++) for (let xx = 0; xx < st; xx++) { const j = ((y * st + yy) * tw + x * st + xx) * 4; l += td[j] * 0.299 + td[j + 1] * 0.587 + td[j + 2] * 0.114; a += td[j + 3]; }
      L[y * w + x] = l / (255 * st * st); A[y * w + x] = a / (st * st);
    }
    const relief = M.relief / st;
    // Erst glaetten (3er-Kasten waagerecht und senkrecht); bei periodischen Texturen (Rasen) umlaufend ueber den Rand.
    const Z = new Float32Array(n);
    for (let y = 0; y < h; y++) {
      const y0 = y * w;
      for (let x = 0; x < w; x++) {
        const xm = periodisch ? (x + w - 1) % w : (x > 0 ? x - 1 : 0);
        const xp = periodisch ? (x + 1) % w : (x < w - 1 ? x + 1 : w - 1);
        Z[y0 + x] = (L[y0 + xm] + L[y0 + x] + L[y0 + xp]) / 3;
      }
    }
    for (let y = 0; y < h; y++) {
      const ym = (periodisch ? (y + h - 1) % h : (y > 0 ? y - 1 : 0)) * w;
      const y0 = y * w;
      const yp = (periodisch ? (y + 1) % h : (y < h - 1 ? y + 1 : h - 1)) * w;
      for (let x = 0; x < w; x++) L[y0 + x] = (Z[ym + x] + Z[y0 + x] + Z[yp + x]) / 3;
    }
    const o = new Uint8Array(n * 4);
    let s = 0x2f6b1;
    const zuf = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s / 0x7fffffff - 0.5; };
    const k8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < h; y++) {
      const ym = (periodisch ? (y + h - 1) % h : (y > 0 ? y - 1 : y)) * w, y0 = y * w;
      const yp = (periodisch ? (y + 1) % h : (y < h - 1 ? y + 1 : y)) * w;
      for (let x = 0; x < w; x++) {
        const xm = periodisch ? (x + w - 1) % w : (x > 0 ? x - 1 : x);
        const xp = periodisch ? (x + 1) % w : (x < w - 1 ? x + 1 : x);
        const gx = (L[ym + xp] + 2 * L[y0 + xp] + L[yp + xp]) - (L[ym + xm] + 2 * L[y0 + xm] + L[yp + xm]);
        const gy = (L[yp + xm] + 2 * L[yp + x] + L[yp + xp]) - (L[ym + xm] + 2 * L[ym + x] + L[ym + xp]);
        const nx = -gx * relief + zuf() * M.korn, ny = -gy * relief + zuf() * M.korn;
        const k = 1 / Math.sqrt(nx * nx + ny * ny + 1), q = (y0 + x) * 4;
        o[q] = k8(nx * k * 0.5 + 0.5); o[q + 1] = k8(ny * k * 0.5 + 0.5); o[q + 2] = k8(k * 0.5 + 0.5);
        o[q + 3] = k8(M.rau0 + M.rauVar * (1 - A[y0 + x] / 255) + zuf() * Math.min(0.05, M.korn * 0.7));
      }
    }
    return { w, h, d: o };
  }
  // Blender Cycles Tangent-Space Normalmaps (nur im Ultra-Modus geladen -> 0 % Kosten fuer Performance/Quality).
  const VF_ULTRA_NM_TEX = {
    asphalt: 'img/tex/asphalt_n.webp',
    kies: 'img/tex/kies_n.webp',
    beton: 'img/tex/beton_n.webp',
    teppich: 'img/tex/teppich_n.webp',
  };
  const vfUltraNmCache = Object.create(null);
  function vfUltraNormalWebpLaden(gl, nmTex, key, kacheln, alphaSrc, M) {
    if (typeof vfUltraAn !== 'function' || !vfUltraAn() || !VF_ULTRA_NM_TEX[key] || !nmTex) return false;
    const url = VF_ULTRA_NM_TEX[key];
    if (!vfUltraNmCache[key]) {
      vfUltraNmCache[key] = new Promise((res) => {
        const img = new Image(); img.decoding = 'async';
        img.onload = () => res(img); img.onerror = () => res(null); img.src = url;
      });
    }
    vfUltraNmCache[key].then((img) => {
      if (!img || !gl || typeof VF === 'undefined' || VF.gl !== gl || !vfUltraAn()) return;
      const W = 512, cv = document.createElement('canvas'); cv.width = W; cv.height = W;
      const cx = cv.getContext('2d'); if (!cx) return;
      const k = kacheln || 1, s = W / k;
      for (let ty = 0; ty < k; ty++) for (let tx = 0; tx < k; tx++) cx.drawImage(img, tx * s, ty * s, s, s);
      const d = cx.getImageData(0, 0, W, W).data;
      const rau0 = M ? M.rau0 : 0.44, rauVar = M ? M.rauVar : 0.32;
      for (let i = 0; i < d.length; i += 4) {
        const a = alphaSrc ? alphaSrc[i + 3] : 24;
        d[i + 3] = Math.max(0, Math.min(255, Math.round((rau0 + rauVar * (1 - a / 255)) * 255)));
      }
      if (typeof vfPbrHoch === 'function') vfPbrHoch(gl, nmTex, W, W, d, true, true, true, 16);
    });
    return true;
  }
  // Die drei Karten einer Fahrt (gleiche Wiederholung und Filterung wie die Farbtexturen).
  function vfUltraNormalKarten(gl, art, TB) {
    const t0 = performance.now(), K = {}, echt = !!(typeof VF !== 'undefined' && VF.gel && typeof vfEchtTexturDaten === 'function');
    const infoE = echt && VF.frei && VF.frei.echt && VF.frei.echt.info ? VF.frei.echt.info : null;
    const bahnArt = infoE && infoE.belagStil === 'nordschleife' ? 'bahnNord' : 'bahn';
    try {
      K.bahn = echt
        ? vfTexturHoch(gl, vfNormalKarteDaten(vfEchtTexturDaten(bahnArt), VF_MATERIAL.echtBahn, true), true, 16, true, true)
        : vfTexturHoch(gl, vfNormalKarteDaten(vfBahnTexturDaten(), VF_MATERIAL.bahn), false, 16, true);
      if (echt && infoE && Array.isArray(infoE.bankSonder) && infoE.bankSonder.length) {
        K.karussell = vfTexturHoch(gl, vfNormalKarteDaten(vfEchtTexturDaten('karussell'), VF_MATERIAL.karussell, true), true, 16, true, true);
      }
      K.rand = vfTexturHoch(gl, vfNormalKarteDaten(vfRandTexturDaten(), VF_MATERIAL.rand), true, 16, true);
      K.boden = vfTexturHoch(gl, vfNormalKarteDaten(TB, art.art === 'rasen' ? VF_MATERIAL.rasen : VF_MATERIAL.boden, art.art === 'rasen'), art.art === 'rasen', 8, true, art.art === 'rasen');
    } catch (e) { log('Virtuell: Normalenkarten: ' + e.message, 'warn'); return null; }
    log('Virtuell: Normalenkarten (' + Math.round(performance.now() - t0) + ' ms).', 'info');
    return K;
  }
  // Zimmer als Kasten (Spiegelungen) und die Fenster als Lichtflaechen (Mitte, halbe Breite waagerecht, Normale nach innen).
  function vfUltraRaum(pts, art) {
    const K = vfRaumKasten(pts, art), cm = K.cm;
    const R = { min: [K.x0, -1, K.z0], max: [K.x1, K.H, K.z1], m: new Float32Array(24), t: new Float32Array(24), n: new Float32Array(24), anz: 0, hh: 0, falten: 0 };
    if (!K.zimmer) { R.min = [K.x0 - 3000, -1, K.z0 - 3000]; R.max = [K.x1 + 3000, 3000, K.z1 + 3000]; }   // Leitplanken: weit offen
    if (K.fenster) {
      const F = VF_FENSTER;
      R.hh = (F.oben - F.unten) / 2 * cm;
      for (const [p0, p1, nn] of K.seiten) {
        const dx = p1[0] - p0[0], dz = p1[1] - p0[1], len = Math.hypot(dx, dz);
        if (!(len > 0)) continue;
        for (const tt of VF_FENSTER_T) {
          if (R.anz >= 8) break;
          const i = R.anz * 3, m = len * tt, hb = (F.b / 2 - F.rahmen) * cm;
          R.m[i] = p0[0] + dx / len * m + nn[0] * 0.9; R.m[i + 1] = (F.unten + F.oben) / 2 * cm; R.m[i + 2] = p0[1] + dz / len * m + nn[1] * 0.9;
          R.t[i] = dx / len * hb; R.t[i + 2] = dz / len * hb;
          R.n[i] = nn[0]; R.n[i + 2] = nn[1];
          R.anz++;
        }
      }
    }
    if (art.flock) R.falten = 60 * cm;   // Rasenmatte: Knickfalten alle 60 cm (gerollt geliefert)
    return R;
  }
  // Fensterlicht: Himmelsfarbe linear, nachts dunkel.
  function vfFensterFarbe() {
    const z = vfTz(), h = z.horizont, k = VF_FENSTER_LICHT;
    return [Math.pow(h[0], 2.2) * k, Math.pow(h[1], 2.2) * k, Math.pow(h[2], 2.2) * k];
  }
  // Licht ueber Weiss nur in den Halbfloat-Fotopuffer (8-Bit-Ziele schneiden es ohnehin ab; Spiegelkarte, Rueckspiegel).
  function vfUeberK() { return VF.zielFb && !VF.umwPass && VF.foto && VF.foto.hdr && vfUltraAn() ? 1 : 0; }

  // GLSL: Fenster in der Umgebungskarte erkennen (hell, blaeulich; Waende und Decke sind warm) und heller rechnen.
  const VF_UMW_FENSTER_GLSL = 'vec3 umwLin(vec3 e){ float fe = smoothstep(0.86, 0.97, e.b) * smoothstep(0.02, 0.12, e.b - e.r);'
    + ' return pow(e, vec3(2.2)) * (1.0 + ' + VF_FENSTER_SPIEGEL.toFixed(1) + ' * fe); }';
  function vfUltraFlaecheUniforms() {
    return 'uniform sampler2D nmTx; uniform float nmAn; uniform samplerCube umwU; uniform float umwUAn; uniform float boxAn; uniform HP vec3 boxMin; uniform HP vec3 boxMax;'
      + 'uniform HP vec3 umwOrt; uniform float ueberK; uniform float abnutz; uniform HP float falten;'
      + 'uniform sampler2D staubTx; uniform HP vec4 staubBox; uniform float staubZeit; uniform float staub; uniform float dunkel;' + VF_UMW_FENSTER_GLSL;
  }
  // Licht der Flaeche (Ultra), ersetzt Grundlicht, Glanz und Relief des Quality-Programms. Davor: t (Textur), glanz;
  // danach wie bisher Lichtbild, Wolken, Naesse, Tonemapping, Schatten.
  function vfUltraFlaecheGlsl(glanzFarbe) {
    const NL = String.fromCharCode(10);
    return ' vec3 V = normalize(vv); HP vec3 P = vec3(vwp.x, 0.0, vwp.y); vec3 n = vec3(0.0, 1.0, 0.0);'
      + ' float rau = 0.45; float gl2 = glanz * t.a; float stb = 0.0; float sd = 0.0;'
      // Ableitungen ausserhalb jeder Verzweigung (in ungleichmaessigen Zweigen undefiniert).
      + ' HP vec3 d1 = dFdx(P); HP vec3 d2 = dFdy(P); HP vec2 u1 = dFdx(vuv); HP vec2 u2 = dFdy(vuv);'
      + ' HP float pxw = max(abs(d1.x) + abs(d2.x), abs(d1.z) + abs(d2.z));'
      // Normalenkarte im Kotangentenraum aus den Ableitungen (keine Tangenten in den Puffern noetig).
      + NL + '#ifdef GL_FRAGMENT_PRECISION_HIGH' + NL
      + ' if (nmAn > 0.5 && vuv.y > -0.5) { vec4 nm = texture2D(nmTx, vuv); rau = nm.a;'
      + '  HP vec3 q2 = cross(d2, n); HP vec3 q1 = cross(n, d1); HP vec3 T = q2 * u1.x + q1 * u2.x; HP vec3 B = q2 * u1.y + q1 * u2.y;'
      + '  HP float im = inversesqrt(max(max(dot(T, T), dot(B, B)), 1e-30)); vec3 m = nm.xyz * 2.0 - 1.0;'
      + '  n = normalize(vec3(T * im) * m.x + vec3(B * im) * m.y + n * m.z);'
      // Toksvig: gemittelte (kurze) Normalen der fernen Mipstufen = rauere Flaeche, sonst glitzert der Glanz.
      + '  rau = clamp(rau + (1.0 - length(m)) * 4.0, 0.0, 1.0); }'
      + NL + '#endif' + NL
      // Abnutzung: matte/glaenzende Flecken; feine Tisch-/Boden-Staubkoerner nur drinnen (studio > 0,5) im Nahbereich rechnen (v1.8.220: spart 16x sin-Hash je Pixel auf 1:1-Strecken und Rasen).
      + ' if (abnutz > 0.0) { float fl = rausch(vwp * 0.045) * 0.65 + rausch(vwp * 0.16) * 0.35;'
      + '  rau = clamp(rau + (fl - 0.45) * 0.55 * abnutz, 0.02, 1.0); gl2 *= 1.0 - 0.4 * abnutz * smoothstep(0.5, 0.85, fl);'
      + '  if (studio > 0.5 && pxw < 0.75) { for (int k = 0; k < 2; k++) { float sk = k == 0 ? 1.5 : 0.28; float aa = pxw * sk; if (aa > 0.34) continue;'
      + '   float pr = (k == 0 ? 0.03 : 0.02) * abnutz * (0.5 + fl);'
      + '   HP vec2 g = vwp * sk + float(k) * 31.7; HP vec2 gi = floor(g); vec2 gf = fract(g);'
      + '   float hz = h21(gi); vec2 mp = vec2(h21(gi + 17.3), h21(gi + 41.9)) * 0.7 + 0.15; float rr = (0.05 + 0.12 * h21(gi + 5.1)) * (k == 0 ? 1.0 : 0.55);'
      + '   float sp = (1.0 - smoothstep(rr - aa, rr + aa, length(gf - mp))) * step(1.0 - pr, hz) * (1.0 - smoothstep(rr * 0.6, rr * 2.0, aa));'
      + '   stb = max(stb, sp * (k == 0 ? 0.55 : 0.45)); } } }'
      // Rasenmatte: Knickfalten quer zur Rollrichtung (schmaler Grat, eine Seite heller, die andere dunkler).
      + ' if (falten > 0.0) { HP float fz = vwp.y / falten; float ph = fract(fz + rausch(vec2(vwp.x * 0.004, floor(fz) * 3.1)) * 0.3) - 0.5;'
      + '  float rd = exp(-ph * ph * 160.0); n = normalize(n + vec3(0.0, 0.0, -sign(ph) * rd * 0.35)); }'
      // v1.7.119: Staubfilm (feiner grauer Belag, matt). Menge = Zeit der Fahrt mal (1 - gewischt), leicht wolkig.
      + ' if (staub > 0.0) { HP vec2 sq = (P.xz - staubBox.xy) * staubBox.zw; float sw = texture2D(staubTx, vec2(sq)).r;'
      + '  sd = clamp(staubZeit * staub * (1.0 - sw) * (0.7 + 0.6 * rausch(vwp * 0.02)), 0.0, 1.0);'
      + '  rau = mix(rau, 0.85, sd * 0.85); gl2 *= 1.0 - 0.8 * sd; }'
      // Glanz nach Pixelgroesse breiter (Spiegel-Kantenglaettung): ein Pixel deckt in der Ferne viele Millimeter ab.
      + ' rau = clamp(sqrt(rau * rau + min(pxw, 2.0) * 0.35), 0.0, 1.0);'
      + ' vec3 L = vec3(0.35088, 0.90226, 0.25063); float nl = max(dot(n, L), 0.0);'
      + ' vec3 c = pow(t.rgb, vec3(2.2)) * vc * (1.0 - dunkel) * (vec3(0.32, 0.32, 0.34) + 0.85 * nl);'
      + ' float fr = 1.0 - max(dot(n, V), 0.0); float e3 = fr * fr * fr;'
      // Sonnenglanz + v1.8.203 seidige Satin-Spiegelung (Fotos Image 2-4): nur die schwarze Fahrbahn (glanz > 0,59) wird
      // tiefschwarz gehalten (weisse Randstreifen mit 0,56 bleiben strahlend weiss); das Trapezmuster (t.a) schimmert nur im Glanz sanft durch.
      // v1.8.220 (Leistung): Glanz-Pows, Kasten-Projektion und Cubemap-Zugriff auf matten Flaechen (Rasen, Poster: glanz = 0) komplett ueberspringen.
      + ' float istBahn = step(0.59, glanz);'
      + ' c *= mix(1.0, 0.72, studio * istBahn);'
      + ' c = mix(c, vec3(0.36, 0.34, 0.31) * (0.32 + 0.85 * nl), stb * 0.55);'
      + ' c = mix(c, vec3(0.46, 0.45, 0.43) * (0.32 + 0.85 * nl), sd * 0.24);'
      + ' if (glanz > 0.005) {'
      + '  vec3 hs = normalize(L + V); float nh = max(dot(n, hs), 0.0); float ex = mix(190.0, 26.0, rau);'
      + '  c += vec3(0.96, 0.97, 1.0) * pow(nh, ex) * gl2 * mix(2.6, 0.78, studio) * (ex / 90.0);'
      + '  c += vec3(0.92, 0.96, 1.0) * pow(nh, 13.0) * gl2 * mix(0.26, 0.11, studio);'
      + '  { vec3 Rw = reflect(-V, normalize(mix(vec3(0.0, 1.0, 0.0), n, 0.025)));'
      + '    float wx = abs(Rw.x * 0.81 - Rw.z * 0.59), wz = abs(-Rw.x * 0.59 - Rw.z * 0.81);'
      + '    float rs = 0.06 * rau; float wF = smoothstep(0.76 - rs, 0.985, max(wx, wz)) * smoothstep(0.07, 0.25, Rw.y) * (1.0 - smoothstep(0.48, 0.76, Rw.y));'
      + '    wF *= 0.60 + 0.40 * clamp(Rw.x * 0.6 - Rw.z * 0.8, 0.0, 1.0);'
      + '    c += vec3(0.88, 0.93, 1.0) * (wF * 0.50) * gl2 * studio * (1.0 - boxAn); }'
      + '  vec3 env = ' + glanzFarbe + ' * mix(1.0, 0.085, studio);'
      + '  float rauG = mix(rau, 0.38, 0.25);'
      + '  if (umwUAn > 0.5) { vec3 R = reflect(-V, normalize(mix(vec3(0.0, 1.0, 0.0), n, mix(0.06, ' + VF_ULTRA_UMW_NORMAL.toFixed(3) + ', studio)))); R.y = max(R.y, 0.02); R += vec3(1e-4, 0.0, 1e-4);'
      + '   HP vec3 D = vec3(R); if (boxAn > 0.5) { HP vec3 tA = (boxMax - P) / R; HP vec3 tB = (boxMin - P) / R; HP vec3 tm = max(tA, tB); HP float tt = min(min(tm.x, tm.y), tm.z); D = P + R * tt - umwOrt; }'
      + '   vec3 eS = textureCube(umwU, vec3(D), mix(1.85, ' + VF_ULTRA_UMW_LOD.toFixed(1) + ', studio) + rauG * mix(2.2, 3.0, studio)).rgb;'
      + '   float feS = smoothstep(0.55, 1.0, eS.b) * smoothstep(0.0, 0.15, eS.b - eS.r);'
      + '   env = pow(eS, vec3(2.2)) * (boxAn > 0.5 ? (1.0 + 2.0 * feS) : mix(1.18, 0.085, studio)); }'
      + '  float gl2S = mix(gl2, glanz * (1.0 - 0.8 * sd), 0.18);'
      + '  float frS = 1.0 - max(dot(normalize(mix(vec3(0.0, 1.0, 0.0), n, mix(0.05, ' + VF_ULTRA_UMW_NORMAL.toFixed(3) + ', studio))), V), 0.0); float e3S = frS * frS * frS;'
      + '  c += env * gl2S * (e3S * (1.0 - 0.46 * rauG) * mix(0.92, 0.55, studio) + mix(0.022, 0.008, studio));'
      + '  c += vec3(1.0, 0.96, 0.88) * pow(nh, 36.0) * gl2 * (1.0 - studio) * (1.0 - istBahn) * 0.52; }'
      + '';
  }
  // Ende des Flaechenprogramms: Tonemapping wie bisher, dazu der Anteil ueber Weiss (nur im Halbfloat-Puffer).
  const VF_ULTRA_FLAECHE_TON = ' vec3 cl = max(c, vec3(0.0)) * belichtung; c = (foto(pow(filmic(cl), vec3(1.0/2.2))) + max(cl - vec3(2.0), vec3(0.0)) * ueberK) * sonne;';

  // Je Bild (vfFlaechenMalen, Quality-Programm mit Ultra-Teil): Umgebungskarte (Einheit 5), Zimmerkasten, Falten.
  function vfUltraFlaecheSetzen(gl, F, u) {
    const an = vfUltraAn(), R = F.raum, U = VF.umw;
    const umw = an && U && U.fertig && !VF.umwPass && !U.ultraKaputt ? U.tex : null;
    gl.uniform1f(u.umwUAn, umw ? 1 : 0);
    if (u.boxAn) gl.uniform1f(u.boxAn, (umw && R) ? 1 : 0);
    gl.uniform1i(u.umwU, 5); gl.uniform1i(u.nmTx, 4);
    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_CUBE_MAP, umw);
    gl.activeTexture(gl.TEXTURE0);
    if (R) {
      gl.uniform3f(u.boxMin, R.min[0], R.min[1], R.min[2]); gl.uniform3f(u.boxMax, R.max[0], R.max[1], R.max[2]);
      const o = (U && U.ort) || [VF.x, 2.2, VF.y];
      gl.uniform3f(u.umwOrt, o[0], o[1], o[2]);
      // v1.8.210: Keine kuenstlichen 60-cm-Knickfalten-Linien mehr quer ueber den Rasen zeichnen.
      gl.uniform1f(u.falten, 0);
    } else gl.uniform1f(u.falten, 0);
    gl.uniform1f(u.ueberK, vfUeberK());
    vfBahnStaubSetzen(gl, u);
  }
  // Je Flaeche: Normalenkarte (Einheit 4), Abnutzung und Staubanteil.
  function vfUltraFlaecheTeil(gl, F, u, nm, ab, st, dk) {
    const an = vfUltraAn() && !!nm;
    gl.uniform1f(u.dunkel, vfUltraAn() ? (dk || 0) : 0);
    gl.uniform1f(u.nmAn, an ? 1 : 0);
    gl.uniform1f(u.abnutz, vfUltraAn() ? ab : 0);
    gl.uniform1f(u.staub, vfUltraAn() && VF.bahnStaub && VF.bahnStaub.tex && !VF.umwPass ? (st || 0) : 0);
    gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, an ? nm : null);
    gl.activeTexture(gl.TEXTURE0);
  }

  // ---- Staub auf der Bahn (v1.7.119, nur Ultra, rein optisch) ----
  // BESTELLT: "reduce the dirt on the track or make it become more over time (should mainly be dust and there could be a
  // racing line where there is no dust; no effect on driving, just cosmetic) - dust is a well known problem for this
  // type of track". Ein Gitter ueber der Strecke merkt, wo Autos gefahren sind (0 = staubig, 255 = frisch gewischt).
  // Jedes Auto (Spieler und NPCs) wischt beim Fahren eine Spur in Wagenbreite; so entsteht die Ideallinie dort, wo das
  // Feld wirklich faehrt. Die Staubmenge waechst mit der Fahrzeit (VF_BSTAUB_START -> 1 nach VF_BSTAUB_VOLL_S), und
  // gewischte Stellen stauben langsam wieder ein. Die Physik liest davon nichts.
  const VF_BSTAUB_N = 256, VF_BSTAUB_START = 0.18, VF_BSTAUB_VOLL_S = 1500, VF_BSTAUB_WISCH = 0.3, VF_BSTAUB_ZURUECK_S = 4;
  function vfBahnStaubNeu() {
    const pts = VF.pts;
    if (!pts || pts.length < 2) return null;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < z0) z0 = p.y; if (p.y > z1) z1 = p.y; }
    const m = 40 * TRACK_UNITS_PER_CM;
    x0 -= m; x1 += m; z0 -= m; z1 += m;
    return { x0, z0, sx: 1 / (x1 - x0), sz: 1 / (z1 - z0), d: new Uint8Array(VF_BSTAUB_N * VF_BSTAUB_N), tex: null, gl: null,
             zeit: 0, zurueck: 0, hoch: 0, schmutzig: true, letzt: new Map() };
  }
  function vfBahnStaubMenge() { const S = VF.bahnStaub; return S ? Math.min(1, VF_BSTAUB_START + (1 - VF_BSTAUB_START) * S.zeit / VF_BSTAUB_VOLL_S) : 0; }
  // Eine Wischspur von a nach b (Weltkoordinaten), halbe Breite r: jede ueberfahrene Zelle bekommt wisch dazu.
  function vfBahnStaubWischen(S, ax, az, bx, bz, r, wisch) {
    const N = VF_BSTAUB_N, len = Math.hypot(bx - ax, bz - az);
    const zw = Math.min(1 / (S.sx * N), 1 / (S.sz * N));   // Zellgroesse
    const schritte = Math.max(1, Math.ceil(len / zw));
    const ri = Math.max(1, Math.round(r * S.sx * N)), rj = Math.max(1, Math.round(r * S.sz * N));
    const add = Math.max(1, Math.round(255 * wisch * Math.min(1, zw / (2 * r))));   // eine Zelle liegt etwa 2r/zw Schritte unter dem Auto
    for (let k = 1; k <= schritte; k++) {
      const f = k / schritte, x = ax + (bx - ax) * f, z = az + (bz - az) * f;
      const ci = Math.floor((x - S.x0) * S.sx * N), cj = Math.floor((z - S.z0) * S.sz * N);
      for (let j = cj - rj; j <= cj + rj; j++) {
        if (j < 0 || j >= N) continue;
        for (let i = ci - ri; i <= ci + ri; i++) {
          if (i < 0 || i >= N) continue;
          const di = (i - ci) / ri, dj = (j - cj) / rj, q = di * di + dj * dj;
          if (q > 1) continue;
          const o = j * N + i, v = S.d[o] + Math.round(add * (1 - q * 0.6));
          S.d[o] = v > 255 ? 255 : v;
        }
      }
    }
    S.schmutzig = true;
  }
  // Je Fahrschritt (nach der Physik): Zeit zaehlen, alle Autos wischen, langsam wieder einstauben.
  function vfBahnStaubSchritt(dt) {
    if (!vfUltraAn() || VF.hubschrauber) return;
    const S = VF.bahnStaub || (VF.bahnStaub = vfBahnStaubNeu());
    if (!S || !(dt > 0)) return;
    S.zeit += Math.min(dt, 0.1);
    const r = (VF_AUTO.B || 0.5) * 0.45, L = VF_AUTO.L || 1;
    const autos = [VF].concat(VF.npcs || []);
    for (const a of autos) {
      if (!a || a.koAus || a.derbyAus || !isFinite(a.x) || !isFinite(a.y)) continue;
      const v = S.letzt.get(a);
      if (v) {
        const d = Math.hypot(a.x - v[0], a.y - v[1]);
        if (d > L * 0.25 && d < L * 3) { vfBahnStaubWischen(S, v[0], v[1], a.x, a.y, r, VF_BSTAUB_WISCH); v[0] = a.x; v[1] = a.y; }
        else if (d >= L * 3) { v[0] = a.x; v[1] = a.y; }   // Sprung (Neustart, Box): nicht wischen
      } else S.letzt.set(a, [a.x, a.y]);
    }
    S.zurueck += dt;
    if (S.zurueck >= VF_BSTAUB_ZURUECK_S) {
      S.zurueck = 0;
      const d = S.d;
      for (let i = 0; i < d.length; i++) if (d[i]) d[i]--;
      S.schmutzig = true;
    }
  }
  // Je Bild (vfUltraFlaecheSetzen): Gitter auf Einheit 6, hoechstens 4x je Sekunde neu hochladen.
  function vfBahnStaubSetzen(gl, u) {
    if (!u.staubTx) return;
    const S = VF.bahnStaub, an = !!(vfUltraAn() && S && !VF.umwPass);
    gl.uniform1i(u.staubTx, 6);
    if (an && S.gl !== gl) { S.tex = null; S.gl = gl; }
    gl.activeTexture(gl.TEXTURE6);
    if (an && !S.tex) {
      S.tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, S.tex);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, VF_BSTAUB_N, VF_BSTAUB_N, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, S.d);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      S.schmutzig = false; S.hoch = performance.now();
    }
    gl.bindTexture(gl.TEXTURE_2D, an ? S.tex : null);
    if (an && S.schmutzig && performance.now() - S.hoch > 250) {
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, VF_BSTAUB_N, VF_BSTAUB_N, gl.LUMINANCE, gl.UNSIGNED_BYTE, S.d);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
      S.schmutzig = false; S.hoch = performance.now();
    }
    gl.activeTexture(gl.TEXTURE0);
    if (an) {
      gl.uniform4f(u.staubBox, S.x0, S.z0, S.sx, S.sz);
      gl.uniform1f(u.staubZeit, vfBahnStaubMenge());
    } else gl.uniform1f(u.staubZeit, 0);
  }

  // ---- Autos (Quality-Autoprogramm mit Ultra-Teil) ----
  function vfUltraAutoUniforms() {
    return 'uniform HP vec3 fzM[8]; uniform vec3 fzT[8]; uniform vec3 fzN[8]; uniform HP float fzHH; uniform float fzAnz; uniform vec3 fzFarbe;'
      + 'uniform float ueberK; uniform float umwSchaerfe; varying HP vec3 vwq;'
      + 'uniform HP vec3 boxMin; uniform HP vec3 boxMax; uniform HP vec3 umwOrt; uniform float boxAn;' + VF_UMW_FENSTER_GLSL;
  }
  // v1.7.119 BESTELLT: "Reflective mat looks good. Now also get that plastic look on the cars." Die echten Autos sind
  // gespritzter, bedruckter Kunststoff mit glattem Druck: ein Dielektrikum (F0 6 %), sehr glatt. Von vorn spiegelt der Lack wenig, an den
  // Kanten fast ganz (Schlick-Fresnel); die Grundfarbe bleibt satt (Energie: Farbe mal 1 - F). Das Zimmer erscheint wie
  // auf der Matte am richtigen Ort (Kasten-Projektion der Umgebungskarte, Fenster hell), dazu ein harter, kleiner
  // Sonnenpunkt und ein schwacher breiter Schimmer der Spritzgussform. Nur Karosserieteile (klar 0,5); Raeder (0,2) und
  // Scheiben (0) wie bisher. Davor: N, V, L, R, rv, sheen, klar, lack, nass, c; danach: env (fuer die Scheiben).
  const VF_ULTRA_AUTO_PLASTIK = ' vec3 Rv = reflect(-V, N); vec3 env = pow(mix(horizont, zenit, clamp(Rv.y * 1.5 + 0.1, 0.0, 1.0)), vec3(2.2));'
    + ' vec3 envP = env; if (umwAn > 0.5) { HP vec3 Rb = vec3(Rv);'
    + '  if (boxAn > 0.5) { HP vec3 a1 = (boxMax - vwq) / Rb; HP vec3 a2 = (boxMin - vwq) / Rb; HP vec3 tf = max(a1, a2);'
    + '   HP float tt = min(min(tf.x, tf.y), tf.z); if (tt > 0.0 && tt < 1e6) Rb = vwq + Rb * tt - umwOrt; }'
    // Scheiben wie bisher (umwLin); der Kunststoff sieht die Fenster heller (echte Fenster sind viel heller als die Wand,
    // im Achtbit-Bild der Karte stehen sie nur knapp ueber Weiss) - so erscheinen sie als klare Spiegelbilder auf Dach und Tueren.
    + '  vec3 eR = textureCube(umw, vec3(Rb), umwSchaerfe).rgb; float feA = smoothstep(0.86, 0.97, eR.b) * smoothstep(0.02, 0.12, eR.b - eR.r);'
    + '  env = umwLin(eR) * mix(1.15, 0.62, studio * (1.0 - boxAn));'
    + '  envP = pow(eR, vec3(2.2)) * (boxAn > 0.5 ? (1.0 + 10.0 * feA) * 1.15 : mix(1.15, 0.52, studio)); }'
    // v1.8.197: definierte Zimmerfenster-Glanzbaender im Klarlack (Fotos 18056/22587/22588), ohne dunkles Dachdekor auszuwaschen
    + ' { float sw1 = smoothstep(0.76, 0.95, dot(Rv, vec3(0.42, 0.70, 0.58)));'
    + '   float sw2 = smoothstep(0.80, 0.97, dot(Rv, vec3(-0.55, 0.64, -0.54)));'
    + '   envP += vec3(0.95, 0.98, 1.0) * (sw1 * 1.15 + sw2 * 0.55) * studio * (1.0 - boxAn); }'
    + ' float pk = smoothstep(0.3, 0.5, klar) * (1.0 - 0.35 * lack);'
    // v1.8.105: Lackierung mit Glanz (auto.json list[].glanz, klar ueber 0,5): hoeherer Grundreflex (F0 bis 12 %), hellere
    // Spiegelung und Sonnenpunkt ("sehr glänzend (glänzender Lack)"). klar 0,5 (alle anderen Autos): pg = 0, wie bisher.
    + ' float pg = clamp((klar - 0.5) / 0.4, 0.0, 1.0);'
    + ' float NV = max(dot(N, V), 0.0); float Fp = 0.06 + 0.06 * pg + (0.94 - 0.06 * pg) * pow(1.0 - NV, 5.0);'
    + ' HP vec3 Hh = normalize(vec3(L) + vec3(V)); HP float nh = max(dot(vec3(N), Hh), 0.0);'
    + ' c *= 1.0 - Fp * pk;'
    + ' c += envP * pk * Fp * (1.0 + 1.3 * nass) * (1.0 + 0.5 * pg);'
    + ' c += sonne * licht * pk * float(pow(nh, 260.0) * 2.4 + pow(nh, 36.0) * 0.24) * (1.0 + pg);'
    // v1.8.197: matte Anbauteile/Reifen (klar <= 0,2: pk = 0) mit breitem, satiniertem Kunststoffschimmer statt Spiegelglanz (Foto 22587).
    + ' c += vec3((pow(rv, 16.0) * (0.14 + 0.45 * klar) + sheen * klar * 1.4) * licht) * (1.0 - pk);'
    + ' c += env * klar * (1.0 - pk) * (1.0 - 0.5 * lack) * (0.04 + 0.45 * pow(1.0 - NV, 5.0)) * 0.75 * (1.0 + 1.3 * nass);';
  // Weiches Licht der Fenster: Flaeche mal Kosinus an beiden Enden durch (Abstand^2 + Flaeche), je Fenster.
  const VF_ULTRA_AUTO_FENSTER = ' vec3 fzL = vec3(0.0);'
    + ' if (fzAnz > 0.5) { for (int i = 0; i < 8; i++) { if (float(i) >= fzAnz) break;'
    + '  HP vec3 Lc = fzM[i] - vwq; HP float d2 = dot(Lc, Lc); vec3 Ld = vec3(Lc * inversesqrt(d2));'
    + '  HP float A = 4.0 * length(fzT[i]) * fzHH; HP float ff = A * max(dot(fzN[i], -Ld), 0.0) * max(dot(N, Ld), 0.0) / (d2 + A);'
    + '  fzL += fzFarbe * float(ff); } }';
  function vfUltraAutoSetzen(gl, u) {
    const uAn = vfUltraAn(), R = VF.flaeche && VF.flaeche.raum, an = uAn && R;
    gl.uniform1f(u.fzAnz, an ? R.anz : 0);
    if (an && R.anz) {
      gl.uniform3fv(u.fzM, R.m); gl.uniform3fv(u.fzT, R.t); gl.uniform3fv(u.fzN, R.n); gl.uniform1f(u.fzHH, R.hh);
      const f = vfFensterFarbe(); gl.uniform3f(u.fzFarbe, f[0], f[1], f[2]);
    }
    gl.uniform1f(u.ueberK, vfUeberK());
    gl.uniform1f(u.umwSchaerfe, uAn ? 0.45 : 1.5);
    // v1.7.119: Zimmerkasten und Ort der Umgebungskarte (wie vfUltraFlaecheSetzen) fuer die Spiegelung im Kunststoff.
    const U = VF.umw;
    gl.uniform1f(u.boxAn, an && U && U.ort ? 1 : 0);
    if (an && U && U.ort) {
      gl.uniform3f(u.boxMin, R.min[0], R.min[1], R.min[2]); gl.uniform3f(u.boxMax, R.max[0], R.max[1], R.max[2]);
      gl.uniform3f(u.umwOrt, U.ort[0], U.ort[1], U.ort[2]);
    }
  }
