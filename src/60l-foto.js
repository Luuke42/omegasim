  // ==================================================================================================
  // FOTOLOOK ULTRA (v1.7.115, WIP) - Nachbearbeitung wie ein Foto der echten Bahn
  // ==================================================================================================
  // BESTELLT (04.12.2026): "Improve the graphics of virtual driving in the ultra mode further. They should be photorealistic,
  // that is, a screenshot of the game should look indistinguishable from a real photograph of a Carrera Hybrid track that
  // would be on a Rollrennstrecke/racing mat or a floor of a house. let me know if this creates issues for other aims (e.g.,
  // performance on a good computer) and maybe we can prioritize visuals."
  //
  // Was ein Foto von einem Spielzeugauto auf dem Boden von einem Spielbild unterscheidet und was hier dazukommt (nur Ultra,
  // nur ganzes Bild, nicht AR, nicht geteilter Bildschirm; die Bildraten-Wache nimmt es mit ihrer ersten Stufe weg):
  //   1. Die Szene wird in einen eigenen Puffer mit Tiefe gezeichnet (WEBGL_depth_texture), auf kleinen Schirmen bis
  //      1,5-fach ueberabgetastet (glatte Kanten ohne MSAA, das ein eigener Puffer in WebGL1 nicht hat).
  //   2. Umgebungsverdeckung aus der Tiefe (Bodenkontakt der Autos, Radhaeuser, Ecken des Zimmers, Fuss der Bahn).
  //   3. Spiegelungen im Bild (Screen-Space): Fahrbahn (glatter Kunststoff) und Boden (Laminat, Holz, Stein) spiegeln
  //      Autos, Waende und Fenster mit Fresnel, weich je nach Glanz. Welche Pixel spiegeln, steht nach der Szene im
  //      Alphakanal (vfFotoMaske: Bahn, Randstein und Boden noch einmal, nur Alpha, mit dem Tiefentest der Szene).
  //   4. (v1.7.115 Tiefenunschaerfe mit Option "Fotolinse"; v1.7.116 BESTELLT: "remove the depth-of-field in ultra it blurs
  //      everything except the car" - entfernt, samt Option.)
  //   4a. v1.7.116 BESTELLT (Rang 1 der Vorschlagsliste): helle Lichter ueber Weiss. Wo es geht (Halbfloat-Puffer, nicht auf
  //      Touch-Geraeten) behalten Bahn, Boden und Autos den Teil ihres Lichts ueber 1 (Sonnenglanz, Fenster im Lack). Daraus
  //      entsteht ein weicher Lichthof (Streulicht der Linse), und Spitzlichter laufen wie bei einer Kamera ins Weisse aus.
  //   5. Linse und Sensor: leichte Vignette, Farbsaum am Rand, feines Korn.
  //   6. Das Zimmer hat in Ultra eine Decke (vfDeckeDaten), statt dass ueber den Waenden der Himmel zu sehen ist.
  // Ideen nach bekannten freien Verfahren (Alchemy/HBAO-artige Verdeckung, Screen-Space-Reflexionen nach McGuire,
  // Tiefenunschaerfe in einem Durchgang nach Dennis Gustafsson); der Code ist hier neu geschrieben.
  // Spiegelstaerke je Flaeche (mal Glanz der Textur im Alphakanal): Bahn = glatter Kunststoff, Randstein etwas matter.
  const VF_FOTO_GLANZ = { bahn: 0.74, rand: 0.64, boden: 1.45 };
  // Lichthof aus dem Licht ueber Weiss: Staerke in der Ausgabe.
  const VF_FOTO_HOF = 0.52;
  // v1.7.124 / v1.8.197: Bildschirm-Spiegelung satiniert wie Foto 21657.jpg (Auto- und Ruecklichtspiegelung auf schwarzem ABS lesbar, weich verwischt).
  const VF_FOTO_SSR_STAERKE = 0.88, VF_FOTO_SSR_WEICH = [1.8, 3.6, 6.2], VF_FOTO_SSR_WEICH_IGPU = [2.6];
  const VF_TAA_IGPU_PIXEL = 1.00e6;
  // Glanzkegel der Spiegelung in Bildkoordinaten: Grundbreite, Zuwachs je Abstand zum Treffer, hoechstens.
  const VF_FOTO_SSR_KEGEL = [0.004, 0.07, 0.035];
  function vfFotoAn() { return !!(vfUltraAn() && !VF.p2 && !VF.fotoKaputt && VF.gl); }

  // TX: Lesen ohne Ableitungen (texture2DLodEXT). Texturzugriffe in Schleifen mit Abbruch zwingen den D3D-Uebersetzer
  // (ANGLE) sonst zum Ausrollen aller Schleifen; das dauerte auf Intel-Grafik Sekunden und riss den GPU-Prozess mit.
  function vfFotoKopf(gl) {
    const NL = String.fromCharCode(10);
    return gl.getExtension('EXT_shader_texture_lod') ? '#extension GL_EXT_shader_texture_lod : enable' + NL + '#define TX(s, u) texture2DLodEXT(s, u, 0.0)' + NL
      : '#define TX(s, u) texture2D(s, u)' + NL;
  }
  function vfFotoProg(gl, frag) {
    const p = vfProgHolen(gl, 'attribute vec2 a; varying vec2 vuv; void main(){ vuv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }', vfFotoKopf(gl) + VF_ROH + 'precision highp float; varying vec2 vuv;' + frag);
    if (!p) return { p, u: {}, a: -1 };   // Vorlauf (vfU3Vorab)
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const inf = gl.getActiveUniform(p, i); u[inf.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, inf.name); }
    return { p, u, a: gl.getAttribLocation(p, 'a') };
  }
  // Gemeinsame GLSL-Teile: lineare Tiefe und Ort im Blickraum aus der Tiefentextur.
  const VF_FOTO_GLSL = 'uniform sampler2D tiefe; uniform vec2 nf; uniform vec2 tanH;'
    + 'float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * nf.x * nf.y / (nf.y + nf.x - z * (nf.y - nf.x)); }'
    + 'float tz(vec2 uv){ return lin(TX(tiefe, uv).r); }'
    + 'vec3 ort(vec2 uv){ float z = tz(uv); return vec3((uv * 2.0 - 1.0) * tanH * z, -z); }'
    + 'float h12(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }'
    + 'float ign(vec2 q){ return fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715)))); }';

  function vfFotoBauen(gl) {
    const ext = gl.getExtension('WEBGL_depth_texture') || gl.getExtension('WEBKIT_WEBGL_depth_texture');
    if (!ext) throw new Error('keine Tiefentextur');
    const igpu = vfU3IstIgpu(gl);
    const F = { ext, quad: gl.createBuffer(), W: 0, H: 0, w: 0, h: 0, tw: 0, th: 0, hdr: vfFotoHdrTyp(gl), igpu };
    gl.bindBuffer(gl.ARRAY_BUFFER, F.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    // Umgebungsverdeckung + Screen-Space Contact Shadows (SSCS, halbe Aufloesung): R = HBAO, G = Sonnen-Kontaktschatten (4-Schritt-Raymarch).
    const aoN = igpu ? 5 : 7, aoInv = (1 / aoN).toFixed(6), aoSk = (0.365 * 7 / aoN).toFixed(4);
    F.ao = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform vec2 px; uniform float rad; uniform float fpx; uniform float bildNr; uniform vec3 sonV; uniform float sscsAn;'
      + 'vec2 projV(vec3 q){ return (q.xy / (-q.z) / tanH) * 0.5 + 0.5; }'
      + 'void main(){ float d0 = texture2D(tiefe, vuv).r; if (d0 > 0.99999) { gl_FragColor = vec4(1.0); return; }'
      // Weit weg ist der Umkreis kleiner als ein Pixel, und die Tiefe reicht fuer die Neigung nicht mehr (Streifen auf Waenden): dort aus.
      + ' vec3 P = ort(vuv); float fe = 1.0 - smoothstep(220.0, 520.0, -P.z); if (fe <= 0.0) { gl_FragColor = vec4(1.0); return; }'
      + ' vec3 pr = ort(vuv + vec2(px.x, 0.0)), pl = ort(vuv - vec2(px.x, 0.0)), pu = ort(vuv + vec2(0.0, px.y)), pd = ort(vuv - vec2(0.0, px.y));'
      + ' vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl; vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;'
      + ' vec3 N = normalize(cross(dx, dy)); if (dot(N, P) > 0.0) N = -N;'
      + ' float rpx = min(rad * fpx / -P.z, -P.z < 2.5 ? 20.0 : 96.0); float w = ign(gl_FragCoord.xy + 5.588238 * bildNr) * 6.2832; float j = ign(gl_FragCoord.yx + 7.0 + 3.1711 * bildNr); float s = 0.0;'
      // v1.8.220 / v2.1.51: 7 Spiralproben auf diskreten GPUs, 5 auf iGPUs vor dem Tiefen-Weichzeichner.
      + ' for (int i = 0; i < ' + aoN + '; i++) { float fi = float(i); float r = (fi + j) * ' + aoInv + '; float an = w + fi * 2.39996;'
      + '  vec3 v = ort(vuv + vec2(cos(an), sin(an)) * r * rpx * px) - P; float vv = dot(v, v);'
      + '  s += max(dot(v, N) * inversesqrt(vv + 1e-6) - 0.085, 0.0) * max(1.0 - vv / (rad * rad * 1.75), 0.0); }'
      + ' float ao = clamp(1.0 - s * ' + aoSk + ' * fe, 0.0, 1.0), cs = 1.0;'
      // v2.1.49 (Paket 4 SSCS): 4-Schritt-Tiefenraymarch zur Sonne fuer gestochen scharfe Mikro-Kontaktschatten (Leitplankenpfosten, Kerbs, Splitter).
      + (igpu ? '' : ' if (sscsAn > 0.02 && -P.z > 2.2 && -P.z < 92.0 && dot(N, sonV) > 0.04) {'
      + '  float distF = 1.0 - smoothstep(42.0, 92.0, -P.z), stepL = mix(0.28, 0.95, clamp(-P.z / 70.0, 0.0, 1.0)), hit = 0.0;'
      + '  for (int k = 0; k < 4; k++) { float fk = (float(k) + 0.35 + 0.65 * j) * 0.25; vec3 Q = P + sonV * (fk * stepL * 2.2);'
      + '   if (-Q.z <= nf.x) break; vec2 qu = projV(Q); if (qu.x <= 0.002 || qu.x >= 0.998 || qu.y <= 0.002 || qu.y >= 0.998) break;'
      + '   float dz = (-Q.z) - tz(qu); if (dz > 0.032 && dz < 0.68) hit = max(hit, (1.0 - smoothstep(0.32, 0.68, dz)) * (1.0 - fk * 0.45)); }'
      + '  cs = 1.0 - hit * distF * sscsAn; }')
      + ' gl_FragColor = vec4(ao, cs, 1.0, 1.0); }');
    // v2.1.51: Nur die im aktiven Pfad benoetigten Shader sofort bauen; 8-Bit-Rueckfall, SSR, God-Rays, Debug & Maske bei Bedarf (halbiert D3D11-Kaltstart auf Frame 1).
    F.weich = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D tx; uniform vec2 dir;'
      + 'void main(){ float z0 = tz(vuv), iz = 1.0 / max(z0 * 0.03, 1e-4); vec4 s = texture2D(tx, vuv) * 0.28; float g = 0.28;'
      + ' vec2 o1 = dir * 1.38, o2 = dir * 3.25;'
      + ' float w1a = 0.25 / (1.0 + abs(tz(vuv + o1) - z0) * iz), w1b = 0.25 / (1.0 + abs(tz(vuv - o1) - z0) * iz);'
      + ' float w2a = 0.11 / (1.0 + abs(tz(vuv + o2) - z0) * iz), w2b = 0.11 / (1.0 + abs(tz(vuv - o2) - z0) * iz);'
      + ' s += TX(tx, vuv + o1) * w1a + TX(tx, vuv - o1) * w1b + TX(tx, vuv + o2) * w2a + TX(tx, vuv - o2) * w2b;'
      + ' g += w1a + w1b + w2a + w2b; gl_FragColor = s / g; }');
    F.streu = vfFotoProg(gl, 'uniform sampler2D tx; uniform vec2 dir;'
      + 'void main(){ vec3 s = texture2D(tx, vuv).rgb * 0.2270;'
      + ' s += (texture2D(tx, vuv + dir * 1.3846).rgb + texture2D(tx, vuv - dir * 1.3846).rgb) * 0.3162;'
      + ' s += (texture2D(tx, vuv + dir * 3.2308).rgb + texture2D(tx, vuv - dir * 3.2308).rgb) * 0.0703;'
      + ' gl_FragColor = vec4(s, 1.0); }');
    // v2.0.8 / v2.1.49: Lineare HDR-Pipeline mit SSCS, 4-Stufen-Multi-Mip-Bloom (+ Anamorphic Streak), Radial-God-Rays, Motion Blur & Foto-Look!
    if (F.hdr) {
      try {
      F.mischL = vfFotoProg(gl, 'uniform sampler2D szene; uniform sampler2D ao; uniform sampler2D refl; uniform float aoK; uniform float reflAn;'
        + 'void main(){ vec4 s = texture2D(szene, vuv); vec2 aoS = texture2D(ao, vuv).rg; float o = aoS.r; float lumM = max(max(s.r, s.g), s.b);'
        + ' vec3 c = s.rgb * mix(1.0, o * o, aoK * (1.0 - smoothstep(1.6, 4.5, lumM))) * mix(1.0, aoS.g, 0.38 * (1.0 - smoothstep(1.4, 3.8, lumM)));'
        + ' if (reflAn > 0.5) { vec4 r = texture2D(refl, vuv); float ra = clamp(r.a, 0.0, 0.6); c = c * (1.0 - ra * 0.55) + r.rgb * ra * mix(1.0, o, 0.4); }'
        // Alpha: Spiegelstaerke der Flaeche (Autos und alles Matte 0) fuer das Spiegelbild in der Ausgabe.
        + ' gl_FragColor = vec4(min(c, vec3(60.0)), s.a > 1.0 ? 0.0 : (1.0 - s.a) * mix(1.0, o, 0.4)); }');
      // Karis-gewichtete HDR-Helligkeitsextraktion (kein Firefly-Flimmern; weisse Fahrbahnlinien bleiben sauber, Scheinwerfer/Bremslichter/Sonne/Flammen leuchten satt).
      F.hellL = vfFotoProg(gl, 'uniform sampler2D bild; uniform vec2 px;'
        + 'vec4 karis(vec2 uv){ vec3 c = min(texture2D(bild, uv).rgb, vec3(28.0)); float m = max(max(c.r, c.g), c.b); vec3 b = c * smoothstep(1.72, 4.7, m); float w = 1.0 / (1.0 + dot(b, vec3(0.2126, 0.7152, 0.0722))); return vec4(b * w, w); }'
        + 'void main(){ vec4 s = karis(vuv + px * vec2(-0.5, -0.5)) + karis(vuv + px * vec2(0.5, -0.5)) + karis(vuv + px * vec2(-0.5, 0.5)) + karis(vuv + px * vec2(0.5, 0.5));'
        + ' gl_FragColor = vec4(s.rgb / max(s.w, 1e-4), 1.0); }');
      // 9-Tap-Pyramiden-Downsample (1/4 -> 1/8 -> 1/16 -> 1/32) & 9-Tap-Zelt-Upsample (additiv).
      F.bDown = vfFotoProg(gl, 'uniform sampler2D tx; uniform vec2 px;'
        + 'void main(){ vec3 c = texture2D(tx, vuv).rgb * 0.25;'
        + ' c += (texture2D(tx, vuv + vec2(-px.x, -px.y)).rgb + texture2D(tx, vuv + vec2(px.x, -px.y)).rgb + texture2D(tx, vuv + vec2(-px.x, px.y)).rgb + texture2D(tx, vuv + vec2(px.x, px.y)).rgb) * 0.125;'
        + ' c += (texture2D(tx, vuv + vec2(-px.x * 2.0, 0.0)).rgb + texture2D(tx, vuv + vec2(px.x * 2.0, 0.0)).rgb + texture2D(tx, vuv + vec2(0.0, -px.y * 2.0)).rgb + texture2D(tx, vuv + vec2(0.0, px.y * 2.0)).rgb) * 0.0625;'
        + ' gl_FragColor = vec4(c, 1.0); }');
      F.bUp = vfFotoProg(gl, 'uniform sampler2D tx; uniform vec2 px; uniform float wgt;'
        + 'void main(){ vec3 c = texture2D(tx, vuv).rgb * 0.25;'
        + ' c += (texture2D(tx, vuv + vec2(-px.x, 0.0)).rgb + texture2D(tx, vuv + vec2(px.x, 0.0)).rgb + texture2D(tx, vuv + vec2(0.0, -px.y)).rgb + texture2D(tx, vuv + vec2(0.0, px.y)).rgb) * 0.125;'
        + ' c += (texture2D(tx, vuv + vec2(-px.x, -px.y)).rgb + texture2D(tx, vuv + vec2(px.x, -px.y)).rgb + texture2D(tx, vuv + vec2(-px.x, px.y)).rgb + texture2D(tx, vuv + vec2(px.x, px.y)).rgb) * 0.0625;'
        + ' gl_FragColor = vec4(c * wgt, 1.0); }');
      // Ausgabe: TAA-Decompress, Per-Pixel Shutter Motion Blur (aus TAA-Wegpuffer F.V!), FSR-1.0-RCAS adaptives Schaerfen, Multi-Mip HDR Bloom + Wet-Lens Glare,
      // God Rays, Auto-Exposure, AgX-Tonwertkurve, Foto-Look Grading (Foto ACC / Cineastisch / TV-Onboard), Vignette & Korn.
      const mbLoop = igpu
        ? ' for (int k = -1; k <= 1; k += 2) { vec2 su = clamp(vuv + mv * (float(k) * 0.48), vec2(0.002), vec2(0.998));'
          + ' vec4 Ws = texture2D(weg, su); float sv = length(Ws.xy * 0.015625 / max(px, vec2(1e-5))); float wt = (Ws.z < 0.5 && Ws.w < 0.5 ? smoothstep(0.30, 1.4, sv) : 0.0) * 0.65;'
          + ' acc += L(su) * wt; wSum += wt; }'
        : ' for (int k = -2; k <= 2; k++) { if (k == 0) continue; vec2 su = clamp(vuv + mv * (float(k) * 0.34), vec2(0.002), vec2(0.998));'
          + ' vec4 Ws = texture2D(weg, su); float sv = length(Ws.xy * 0.015625 / max(px, vec2(1e-5))); float wt = (Ws.z < 0.5 && Ws.w < 0.5 ? smoothstep(0.30, 1.4, sv) : 0.0) * (abs(k) == 1 ? 0.72 : 0.42);'
          + ' acc += L(su) * wt; wSum += wt; }';
      const scharfCode = ' if (scharf > 0.0) { vec3 a = L(vuv + vec2(px.x, 0.0)), b = L(vuv - vec2(px.x, 0.0)), e = L(vuv + vec2(0.0, px.y)), f = L(vuv - vec2(0.0, px.y));'
        + '  vec3 lo = min(c, min(min(a, b), min(e, f))), hi = max(c, max(max(a, b), max(e, f)));'
        + '  c = clamp(c + (c - 0.25 * (a + b + e + f)) * scharf, lo, hi); }';
      F.ausL = vfFotoProg(gl, 'uniform sampler2D bild; uniform sampler2D hof; uniform sampler2D weg; uniform sampler2D god; uniform float hofK; uniform float godK; uniform float mblurK; uniform float nassG; uniform vec2 px; uniform float gestaucht; uniform float scharf;'
        + 'uniform float asp; uniform float zeit; uniform float korn; uniform float vign; uniform float bel; uniform float saum; uniform vec3 grade;' + (igpu ? vfKameraGlslFast() : vfKameraGlsl()) + vfSpbGlsl('0.72')
        + 'float h12(vec2 q){ vec3 p = fract(vec3(q.xyx) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }'
        + 'vec3 L(vec2 uv){ vec3 c = texture2D(bild, uv).rgb; return gestaucht > 0.5 ? c : c / (1.0 + max(max(c.r, c.g), c.b)); }'
        + 'void main(){ vec2 d = vuv - 0.5; vec4 b0 = texture2D(bild, vuv); vec3 c = gestaucht > 0.5 ? b0.rgb : b0.rgb / (1.0 + max(max(b0.r, b0.g), b0.b));'
        // Per-Pixel Shutter Motion Blur aus dem TAA-Geschwindigkeitspuffer (W.w > 0.5 = Auto/Cockpit/Screen/Spiegel -> strikt ausgenommen, gestochen scharf!).
        + ' if (mblurK > 0.01) { vec4 W = texture2D(weg, vuv); if (W.z < 0.5 && W.w < 0.5) { vec2 vel = W.xy * (0.015625 * mblurK); float vPx = length(vel / max(px, vec2(1e-5)));'
        + '  if (vPx > 0.65) { vec2 mv = vel * (min(vPx, 14.0) / vPx); float wSum = 1.0; vec3 acc = c;'
        + mbLoop + ' c = acc / wSum; } } }'
        + scharfCode
        + ' c = c / max(1.0 - max(max(c.r, c.g), c.b), 0.012);'
        + ' if (saum > 1e-5) { vec2 ca = d * saum; vec3 cR = L(clamp(vuv + ca, vec2(0.002), vec2(0.998))), cB = L(clamp(vuv - ca, vec2(0.002), vec2(0.998)));'
        + '  c.r = mix(c.r, cR.r / max(1.0 - max(max(cR.r, cR.g), cR.b), 0.012), 0.65); c.b = mix(c.b, cB.b / max(1.0 - max(max(cB.r, cB.g), cB.b), 0.012), 0.65); }'
        + ' if (spAn > 0.5 && b0.a > 0.004) c = spiegelbild(c, b0.a, d);'
        + ' vec3 bloom = texture2D(hof, vuv).rgb; c += bloom * (hofK * (1.0 + 0.55 * nassG));'
        + ' if (godK > 0.005) c += texture2D(god, vuv).rgb * godK;'
        + ' float v = dot(d * vec2(asp, 1.0), d * vec2(asp, 1.0)) / dot(vec2(asp, 1.0) * 0.5, vec2(asp, 1.0) * 0.5); c *= bel * (1.0 - vign * v * (1.0 + v));'
        + ' c = kamera(c);'
        // Foto-Look Feinschliff (grade.x = Kontrast, grade.y = Saettigung, grade.z = Film-Split-Tone warm/kuehl)
        + ' if (abs(grade.x - 1.0) > 0.005 || abs(grade.y - 1.0) > 0.005 || abs(grade.z) > 0.005) {'
        + '  float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));'
        + '  c = clamp((c - 0.5) * grade.x + 0.5, 0.0, 1.0);'
        + '  c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, grade.y);'
        + '  vec3 split = grade.z >= 0.0 ? mix(vec3(0.95, 0.98, 1.05), vec3(1.06, 1.01, 0.93), smoothstep(0.18, 0.78, lum)) : vec3(0.98, 1.00, 1.03);'
        + '  c = clamp(mix(c, c * split, clamp(abs(grade.z) * 14.0, 0.0, 1.0)), 0.0, 1.0); }'
        + ' if (korn > 1e-5) { float g = h12(gl_FragCoord.xy + vec2(zeit * 37.0, zeit * 91.0)) * 1.6 - 0.8; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c += g * korn * (0.35 + 2.4 * l * (1.0 - l)); }'
        + ' gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }');
      if (igpu) F.blit = vfFotoBlitProg(gl);
      try { F.wegP = vfTaaWegProg(gl); F.taaP = vfTaaProg(gl); } catch (e) { F.taaP = null; log('Virtuell: Kantenglaettung aus (' + String(e && e.message || e).slice(0, 160) + ').', 'warn'); }
      } catch (e) {
        F.hdr = 0; F.ausL = null; F.mischL = null; F.taaP = null; VF.fotoOhneHdr = true;
        log('Virtuell: HDR-Foto Rueckfall auf 8-Bit (' + String(e && e.message || e).slice(0, 160) + ').', 'warn');
      }
    }
    if (!F.hdr) vfFotoLdrProgs(gl, F);
    return F;
  }
  function vfFotoBlitProg(gl) {
    // v2.1.69: Natives CAS-Nachschaerfen beim Hochskalieren von F.U auf w x h (schaerft erst NACH der Skalierung statt davor).
    return vfFotoProg(gl, 'uniform sampler2D tx; uniform vec2 px; uniform float scharf; uniform float zeit; uniform float korn;'
      + 'float h12(vec2 q){ vec3 p = fract(vec3(q.xyx) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }'
      + 'void main(){ vec3 c = texture2D(tx, vuv).rgb;'
      + ' if (scharf > 0.0) { vec3 a = texture2D(tx, vuv + vec2(px.x, 0.0)).rgb, b = texture2D(tx, vuv - vec2(px.x, 0.0)).rgb,'
      + '  e = texture2D(tx, vuv + vec2(0.0, px.y)).rgb, f = texture2D(tx, vuv - vec2(0.0, px.y)).rgb;'
      + '  vec3 lo = min(c, min(min(a, b), min(e, f))), hi = max(c, max(max(a, b), max(e, f)));'
      + '  c = clamp(c + (c - 0.25 * (a + b + e + f)) * scharf, lo, hi); }'
      + ' if (korn > 1e-5) { float g = h12(gl_FragCoord.xy + vec2(zeit * 37.0, zeit * 91.0)) * 1.6 - 0.8; float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c += g * korn * (0.35 + 2.4 * l * (1.0 - l)); }'
      + ' gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }');
  }
  function vfFotoSsrProg(gl, igpu) {
    const ssrSteps = igpu ? 10 : 20, ssrGrow = igpu ? '1.34' : '1.185';
    return vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D szene; uniform vec3 oben; uniform float bildNr; uniform vec2 weit; uniform vec2 jit; uniform float autos; uniform vec4 kugel[' + VF_SPB.autos + '];'
      + 'vec2 proj(vec3 q){ return (q.xy / (-q.z) / tanH) * 0.5 + 0.5; }'
      + 'void main(){ vec2 uvJ = clamp(vuv + jit, vec2(0.001), vec2(0.999)); float m = 1.0 - texture2D(szene, uvJ).a; if (m < 0.01) { gl_FragColor = vec4(0.0); return; }'
      + ' float zP = tz(uvJ); vec3 P = vec3((vuv * 2.0 - 1.0) * tanH * zP, -zP); vec3 V = normalize(P); vec3 R = reflect(V, oben);'
      + ' float c = max(dot(-V, oben), 0.0); float fr = 0.16 + 0.72 * pow(1.0 - c, 3.0);'
      + ' float st = zP * 0.014 * (0.90 + 0.20 * ign(gl_FragCoord.xy + 5.588238 * bildNr)), t = 0.0; vec2 tr = vec2(-1.0); float vor = 0.0;'
      + ' for (int i = 0; i < ' + ssrSteps + '; i++) { vor = t; t += st; st *= ' + ssrGrow + '; vec3 Q = P + R * t; if (-Q.z < nf.x) break;'
      + '  vec2 uv = proj(Q); if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;'
      + '  float dz = -Q.z - tz(clamp(uv + jit, vec2(0.001), vec2(0.999))); if (dz > 0.0 && dz < max(st * 2.8, zP * 0.032)) { tr = vec2(vor, t); break; } }'
      + ' if (tr.x < 0.0) { gl_FragColor = vec4(0.0); return; }'
      + ' float a = tr.x, b = tr.y; for (int k = 0; k < 4; k++) { float mi = 0.5 * (a + b); vec3 M = P + R * mi; if (-M.z - tz(clamp(proj(M) + jit, vec2(0.001), vec2(0.999))) > 0.0) b = mi; else a = mi; }'
      + ' vec3 Qhit = P + R * b; tr = proj(Qhit); vec2 trJ = clamp(tr + jit, vec2(0.001), vec2(0.999));'
      + ' float thk = max(st * 2.8, zP * 0.032), hitW = 1.0 - smoothstep(thk * 0.55, thk * 1.15, max(0.0, -Qhit.z - tz(trJ)));'
      + ' if (autos > 0.5) { if (texture2D(szene, trJ).a > 1.05) { gl_FragColor = vec4(0.0); return; } for (int k = 0; k < ' + VF_SPB.autos + '; k++) { if (distance(Qhit, kugel[k].xyz) < kugel[k].w) { gl_FragColor = vec4(0.0); return; } } }'
      + ' vec2 e = smoothstep(vec2(0.0), vec2(0.08), tr) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - tr);'
      + ' float st2 = clamp(m, 0.0, 1.0) * fr * e.x * e.y * hitW * (1.0 - smoothstep(0.72, 1.0, length(tr - vuv) * 1.25)) * (1.0 - smoothstep(weit.x, weit.y, b));'
      + ' float br = min(' + VF_FOTO_SSR_KEGEL[0].toFixed(4) + ' + length(tr - vuv) * ' + VF_FOTO_SSR_KEGEL[1].toFixed(3) + ', ' + VF_FOTO_SSR_KEGEL[2].toFixed(3) + ');'
      + ' float wk = ign(gl_FragCoord.xy + 5.588238 * bildNr) * 6.2832; vec3 sc = vec3(0.0); float wtSum = 0.0;'
      + ' for (int k = 0; k < 4; k++) { float fk = float(k); float an = wk + fk * 2.39996; float rr = sqrt((fk + 0.5) * 0.25);'
      + '  vec4 cTap = TX(szene, clamp(trJ + vec2(cos(an) * 0.85, sin(an) * 1.85) * rr * br, vec2(0.001), vec2(0.999)));'
      + '  float wt = (autos > 0.5 && cTap.a > 1.05) ? 0.0 : 1.0; sc += cTap.rgb * wt; wtSum += wt; }'
      + ' if (wtSum < 0.01) { gl_FragColor = vec4(0.0); return; }'
      + ' gl_FragColor = vec4(sc / wtSum, st2 * ' + VF_FOTO_SSR_STAERKE.toFixed(2) + '); }');
  }
  function vfFotoGodProg(gl, igpu) {
    const godN = igpu ? 10 : 14, godStep = (0.86 / godN).toFixed(6), godGain = igpu ? '0.112' : '0.088', godDec = igpu ? '0.865' : '0.895';
    return vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D bild; uniform vec2 sunUv; uniform vec3 sunCol; uniform float bildNr;'
      + 'void main(){ vec2 delta = (sunUv - vuv) * ' + godStep + '; float jit = ign(gl_FragCoord.xy + 5.588238 * bildNr);'
      + ' vec2 uv = vuv + delta * jit; float decay = 1.0; vec3 acc = vec3(0.0);'
      + ' for (int i = 0; i < ' + godN + '; i++) { uv += delta; if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;'
      + '  float d = TX(tiefe, uv).r; float sky = step(0.9992, d);'
      + '  if (sky > 0.5) { vec3 bc = min(TX(bild, uv).rgb, vec3(6.0)); float rS = length((uv - sunUv) * vec2(tanH.x / max(tanH.y, 0.1), 1.0));'
      + '   float halo = exp(-rS * 3.1) + 0.35 * exp(-rS * 1.1); acc += (bc * 0.35 + sunCol * 0.75) * halo * decay; } decay *= ' + godDec + '; }'
      + ' gl_FragColor = vec4(acc * ' + godGain + ', 1.0); }');
  }
  function vfFotoZeigProg(gl) {
    return vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D tx; uniform float art;'
      + 'void main(){ vec4 c = texture2D(tx, vuv); if (art > 1.5) c = vec4(vec3(fract(tz(vuv) / 50.0)), 1.0); else if (art > 0.5) c = vec4(vec3(c.a), 1.0); else if (art < -0.5) c = vec4(pow(c.rgb / (1.0 + c.rgb), vec3(0.45)), 1.0); gl_FragColor = vec4(c.rgb, 1.0); }');
  }
  function vfFotoMaskeProg(gl) {
    const p = vfProgHolen(gl, 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv; void main(){ vuv = uv; gl_Position = m * vec4(p, 1.0); }',
      'precision mediump float; varying vec2 vuv; uniform sampler2D tx; uniform float g;'
      + 'void main(){ float a = vuv.y < -0.5 ? 1.0 : texture2D(tx, vuv).a; gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - clamp(g * a, 0.0, 1.0)); }');
    if (!p) return null;
    return { p, m: gl.getUniformLocation(p, 'm'), tx: gl.getUniformLocation(p, 'tx'), g: gl.getUniformLocation(p, 'g'),
      ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), f16: new Float32Array(16) };
  }
  function vfFotoLdrProgs(gl, F) {
    if (F.misch && F.hell && F.aus) return;
    F.misch = vfFotoProg(gl, 'uniform sampler2D szene; uniform sampler2D ao; uniform sampler2D refl; uniform float aoK; uniform float reflAn;' + vfSpbGlsl('0.55')
      + 'void main(){ vec4 q = texture2D(szene, vuv); vec3 c = q.rgb; vec2 aoS = texture2D(ao, vuv).rg; float o = aoS.r * mix(1.0, aoS.g, 0.36); c *= mix(1.0, o, aoK);'
      + ' if (reflAn > 0.5) { vec4 r = texture2D(refl, vuv); float ra = clamp(r.a, 0.0, 0.56);'
      + ' c = c * (1.0 - ra * 0.42) + r.rgb * mix(1.0, o, aoK * 0.35) * ra; } if (spAn > 0.5 && q.a < 0.995) c = spiegelbild(c, 1.0 - q.a, vuv - 0.5); gl_FragColor = vec4(c, 1.0); }');
    F.hell = vfFotoProg(gl, 'uniform sampler2D bild; uniform vec2 px;'
      + 'vec3 ueber(vec2 uv){ vec3 c = texture2D(bild, uv).rgb; return max(c - vec3(1.0), vec3(0.0)) + max(c - vec3(0.96), vec3(0.0)) * 0.45; }'
      + 'void main(){ vec3 c = ueber(vuv + px * vec2(-0.5, -0.5)) + ueber(vuv + px * vec2(0.5, -0.5)) + ueber(vuv + px * vec2(-0.5, 0.5)) + ueber(vuv + px * vec2(0.5, 0.5));'
      + ' gl_FragColor = vec4(min(c * 0.25, vec3(16.0)), 1.0); }');
    F.aus = vfFotoProg(gl, 'uniform sampler2D bild; uniform sampler2D hof; uniform float hofK; uniform vec2 px;'
      + 'uniform float asp; uniform float zeit; uniform float korn; uniform float saum; uniform float msaaAn;'
      + 'float h12(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233))) * 43758.5453); }'
      + 'vec3 fxaa(vec2 uv){ vec3 lw = vec3(0.2126, 0.7152, 0.0722);'
      + ' vec3 cM = TX(bild, uv).rgb;'
      + ' vec3 cNW = TX(bild, uv + vec2(-0.5, -0.5) * px).rgb, cNE = TX(bild, uv + vec2(0.5, -0.5) * px).rgb;'
      + ' vec3 cSW = TX(bild, uv + vec2(-0.5, 0.5) * px).rgb, cSE = TX(bild, uv + vec2(0.5, 0.5) * px).rgb;'
      + ' float lM = dot(cM, lw), lNW = dot(cNW, lw), lNE = dot(cNE, lw), lSW = dot(cSW, lw), lSE = dot(cSE, lw);'
      + ' float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE))), lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));'
      + ' if (lMax - lMin < max(0.028, lMax * 0.085)) return cM;'
      + ' vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));'
      + ' float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125));'
      + ' dir = clamp(dir * rcp, vec2(-8.0), vec2(8.0)) * px;'
      + ' vec3 cA = 0.5 * (TX(bild, uv - dir * 0.1667).rgb + TX(bild, uv + dir * 0.1667).rgb);'
      + ' vec3 cB = cA * 0.5 + 0.25 * (TX(bild, uv - dir * 0.5).rgb + TX(bild, uv + dir * 0.5).rgb);'
      + ' float lB = dot(cB, lw); return (lB < lMin || lB > lMax) ? cA : cB; }'
      + 'void main(){ vec2 d = vuv - 0.5; vec2 ca = d * saum;'
      + ' vec3 c = saum > 1e-5 ? vec3(fxaa(vuv + ca).r, fxaa(vuv).g, fxaa(vuv - ca).b) : (msaaAn > 0.5 ? TX(bild, vuv).rgb : fxaa(vuv));'
      + ' c += texture2D(hof, vuv).rgb * hofK;'
      + ' float m = max(max(c.r, c.g), c.b); if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.6, 0.0, 1.0));'
      + ' float v = length(d * vec2(asp, 1.0)) / length(vec2(asp, 1.0) * 0.5); c *= 1.0 - 0.10 * pow(v, 2.4);'
      + ' float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); float g = h12(gl_FragCoord.xy + vec2(zeit * 37.0, zeit * 91.0)) - 0.5;'
      + ' c += g * korn * (1.0 - 0.6 * l); gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }');
  }
  // v1.7.116: Halbfloat-Farbpuffer, wenn der Treiber darin zeichnen und linear filtern kann (sonst 0: wie bisher 8 Bit).
  // Nicht auf Handys und Tablets (Speicher und Bandbreite). v2.0.8: Rechner mit Touch-Bildschirm zaehlen als Rechner (bis 2.0.3 bekamen sie die
  // Handy-Fassung).
  function vfHandy() { return /Android|iPhone|iPad|iPod|Mobile|Quest|Oculus/i.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); }
  function vfFotoHdrTyp(gl) {
    if (vfHandy() || VF.fotoOhneHdr) return 0;
    if (vfGlIst2(gl)) {
      return (gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float')) ? gl.HALF_FLOAT : 0;
    }
    const hf = gl.getExtension('OES_texture_half_float');
    if (!hf || !gl.getExtension('OES_texture_half_float_linear')) return 0;
    gl.getExtension('EXT_color_buffer_half_float');
    return hf.HALF_FLOAT_OES;
  }
  function vfFotoTex(gl, w, h, tiefe, typ) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (tiefe) gl.texImage2D(gl.TEXTURE_2D, 0, vfGlIst2(gl) ? gl.DEPTH_COMPONENT24 : gl.DEPTH_COMPONENT, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, vfGlIst2(gl) ? (typ === gl.HALF_FLOAT ? gl.RGBA16F : gl.RGBA8) : gl.RGBA, w, h, 0, gl.RGBA, typ || gl.UNSIGNED_BYTE, null);
    const f = tiefe ? gl.NEAREST : gl.LINEAR;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  function vfFotoFb(gl, tex, tiefe) {
    const fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    if (tiefe) gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, tiefe, 0);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!ok) throw new Error('Foto-Puffer unvollstaendig');
    return { fb, tex };
  }
  // WebGL 2 Hardware-MSAA fuer den Foto-Szenenpuffer (aktiv wenn TAA aus ist, z. B. Mobil-Ultra oder VF.taaAus,
  // da TAA bei mehreren fahrenden Autos exakte objId_-Kanten im Alpha-Kanal braucht). Loest Farbe + Tiefe per blitFramebuffer in F.S auf.
  function vfFotoMsaaFb(gl, w, h, typ) {
    if (!vfGlIst2(gl)) return null;
    const colorFmt = typ === gl.HALF_FLOAT ? gl.RGBA16F : gl.RGBA8;
    const samples = vfGl2MsaaSamples(gl, colorFmt, vfHandy() ? 2 : 4);
    if (samples < 2) return null;
    let fb = null, cb = null, db = null;
    try {
      fb = gl.createFramebuffer();
      cb = gl.createRenderbuffer();
      db = gl.createRenderbuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, cb);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, colorFmt, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, cb);
      gl.bindRenderbuffer(gl.RENDERBUFFER, db);
      gl.renderbufferStorageMultisample(gl.RENDERBUFFER, samples, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, db);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (!ok) { gl.deleteRenderbuffer(cb); gl.deleteRenderbuffer(db); gl.deleteFramebuffer(fb); return null; }
      return { fb, cb, db, samples, colorFmt, ok: false };
    } catch (e) {
      try { gl.bindRenderbuffer(gl.RENDERBUFFER, null); gl.bindFramebuffer(gl.FRAMEBUFFER, null); } catch (e2) { /* egal */ }
      try { if (cb) gl.deleteRenderbuffer(cb); if (db) gl.deleteRenderbuffer(db); if (fb) gl.deleteFramebuffer(fb); } catch (e2) { /* egal */ }
      return null;
    }
  }
  function vfFotoMsaaWeg(gl, F) {
    if (!F || !F.Sm) return;
    try {
      if (F.Sm.cb) gl.deleteRenderbuffer(F.Sm.cb);
      if (F.Sm.db) gl.deleteRenderbuffer(F.Sm.db);
      if (F.Sm.fb) gl.deleteFramebuffer(F.Sm.fb);
    } catch (e) { /* egal */ }
    F.Sm = null;
  }
  function vfFotoResolve(gl, F) {
    if (!F || !F.Sm || !F.S) return false;
    const sc = gl.isEnabled(gl.SCISSOR_TEST);
    if (sc) gl.disable(gl.SCISSOR_TEST);
    gl.colorMask(true, true, true, true);
    gl.depthMask(true);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, F.Sm.fb);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, F.S.fb);
    gl.blitFramebuffer(0, 0, F.W, F.H, 0, 0, F.W, F.H, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    if (sc) gl.enable(gl.SCISSOR_TEST);
    if (!F.Sm.ok) {
      const err = gl.getError();
      if (err !== gl.NO_ERROR) {
        vfFotoMsaaWeg(gl, F);
        F.msaaAus = true; F.msaa = false;
        log('Virtuell: Foto-MSAA Rueckfall (' + err + ').', 'warn');
        return false;
      }
      F.Sm.ok = true;
    }
    if (gl.__gl2Stats) gl.__gl2Stats.msaaResolves++;
    return true;
  }
  // Ueberabtastung: kleine Schirme bis 1,5-fach, grosse nicht ueber ~5 Mio. Pixel.
  // Handy/Tablet (Touch): keine Ueberabtastung, Ultra rechnet dort schon mit bis zu 2-facher Aufloesung (vfMalen).
  // v1.8.12 (Leistung): Pixelbudget 3,6 Mio. statt 5 Mio.; sehr grosse Leinwaende (4K) rechnen mit 0,75-fach und werden beim
  // Ausgeben hochskaliert (Bild bleibt scharf genug, Kosten sinken auf die Haelfte).
  // v1.8.220 (Leistung): seit FXAA im Ausgabeshader (1.8.203) die Kanten glaettet, rendert Ultra nativ 1:1 bis Full-HD (~2,1 Mio.
  // Pixel) statt mit 1,5-facher SSAA-Ueberabtastung (4,5 Mio. Halbfloat-Pixel); 1440p/4K skalieren sanft bis 0,75x herunter.
  // Das halbiert die Fragment- und Bandbreitenlast auf normalen PCs (z. B. Intel Iris Xe) bei gleich scharfen Kanten.
  const VF_FOTO_PIXEL = 2.1e6;
  function vfFotoFaktor(w, h, touch) {
    const px = Math.max(1, w * h), ziel = touch ? 1.6e6 : VF_FOTO_PIXEL;
    return Math.max(0.75, Math.min(1, Math.sqrt(ziel / px)));
  }
  // Puffer fuer ein Bild w x h (Leinwand). Liefert F oder null (dann zeichnet vfMalen wie bisher).
  function vfFotoZiel(gl, w, h) {
    if (VF.foto === undefined || (VF.foto && VF.foto.gl !== gl)) {
      try { VF.foto = vfFotoBauen(gl); VF.foto.gl = gl; } catch (e) { VF.foto = null; VF.fotoKaputt = true; log('Virtuell: Fotolook aus (' + e.message + ').', 'info'); }
    }
    const F = VF.foto;
    if (!F) return null;
    // v2.0.8 / v2.1.51: mit Kantenglaettung (vfTaaAn) kleinere Szene, Verlauf in Ausgabegroesse (auf iGPU bis ~0,88 MP gedeckelt + FSR-RCAS in F.ausL).
    const spar = vfU3SparModus(gl), taa = vfTaaAn(F), kT = taa ? vfAuflFaktor() * Math.min(1, Math.sqrt(VF_FOTO_PIXEL * 1.25 / Math.max(1, w * h))) : vfFotoFaktor(w, h, vfHandy()) * vfAuflFaktor(true);
    const msaa = !!(vfGlIst2(gl) && !F.msaaAus && !VF.fotoMsaaAus && (!taa || VF.fotoMsaa));
    if (F.w !== w || F.h !== h || F.kT !== kT || F.msaa !== msaa || F.spar !== spar) {
      const k = kT, max = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      const kH = spar ? Math.min(1, Math.sqrt(VF_TAA_IGPU_PIXEL / Math.max(1, w * h))) : 1;
      const tw = Math.min(max, Math.max(1, Math.round(w * kH))), th = Math.min(max, Math.max(1, Math.round(h * kH)));
      const kMin = (spar && taa && h >= 540) ? Math.min(kH, 512 / h) : 0;
      const kEff = Math.max(k, kMin);
      const W = Math.min(max, spar && taa ? Math.min(tw, Math.round(w * kEff)) : Math.round(w * k));
      const H = Math.min(max, spar && taa ? Math.min(th, Math.round(h * kEff)) : Math.round(h * k));
      const hw = Math.max(1, W >> 1), hh = Math.max(1, H >> 1);
      const qw = Math.max(1, W >> 2), qh = Math.max(1, H >> 2);
      const weg = () => {
        vfFotoMsaaWeg(gl, F);
        [F.tz, F.S && F.S.tex, F.C && F.C.tex, F.A1 && F.A1.tex, F.A2 && F.A2.tex, F.R1 && F.R1.tex, F.R2 && F.R2.tex, F.H1 && F.H1.tex, F.H2 && F.H2.tex, F.B1 && F.B1.tex, F.B2 && F.B2.tex, F.B3 && F.B3.tex, F.G1 && F.G1.tex, F.V && F.V.tex, F.U && F.U.tex].concat(F.T ? F.T.map((x) => x.tex) : []).forEach((x) => { if (x) gl.deleteTexture(x); });
        [F.S, F.C, F.A1, F.A2, F.R1, F.R2, F.H1, F.H2, F.B1, F.B2, F.B3, F.G1, F.V, F.U].concat(F.T || []).forEach((x) => { if (x) gl.deleteFramebuffer(x.fb); });
        F.tz = F.S = F.C = F.A1 = F.A2 = F.R1 = F.R2 = F.H1 = F.H2 = F.B1 = F.B2 = F.B3 = F.G1 = F.V = F.U = F.T = null;
      };
      const baue = (typ) => {
        F.tz = vfFotoTex(gl, W, H, true);
        F.S = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ), F.tz);
        F.Sm = msaa ? vfFotoMsaaFb(gl, W, H, typ) : null;
        F.C = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ));
        F.A1 = vfFotoFb(gl, vfFotoTex(gl, hw, hh)); F.A2 = vfFotoFb(gl, vfFotoTex(gl, hw, hh));
        F.R1 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ)); F.R2 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ));   // v1.8.12: Viertelaufloesung
        F.H1 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ)); F.H2 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ));
        if (typ) {
          const bw1 = Math.max(1, qw >> 1), bh1 = Math.max(1, qh >> 1);
          const bw2 = Math.max(1, bw1 >> 1), bh2 = Math.max(1, bh1 >> 1);
          const bw3 = Math.max(1, bw2 >> 1), bh3 = Math.max(1, bh2 >> 1);
          F.B1 = vfFotoFb(gl, vfFotoTex(gl, bw1, bh1, false, typ)); F.B1.w = bw1; F.B1.h = bh1;
          F.B2 = vfFotoFb(gl, vfFotoTex(gl, bw2, bh2, false, typ)); F.B2.w = bw2; F.B2.h = bh2;
          if (!spar) { F.B3 = vfFotoFb(gl, vfFotoTex(gl, bw3, bh3, false, typ)); F.B3.w = bw3; F.B3.h = bh3; }
          const gw = spar ? bw1 : qw, gh = spar ? bh1 : qh;
          F.G1 = vfFotoFb(gl, vfFotoTex(gl, gw, gh, false, typ)); F.G1.w = gw; F.G1.h = gh;
          if (spar && (tw < w || th < h)) F.U = vfFotoFb(gl, vfFotoTex(gl, tw, th, false, 0));
        }
        if (taa && typ) { F.V = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ)); F.T = [vfFotoFb(gl, vfFotoTex(gl, tw, th, false, typ)), vfFotoFb(gl, vfFotoTex(gl, tw, th, false, typ))]; F.ti = 0; F.taaNeu = true; }
      };
      weg();
      try {
        try { baue(F.hdr); }
        catch (e) {
          if (!F.hdr) throw e;
          // Halbfloat nicht zeichenbar: 8 Bit wie bisher (ohne Licht ueber Weiss).
          weg(); F.hdr = 0; VF.fotoOhneHdr = true; vfFotoLdrProgs(gl, F); baue(0);
        }
      } catch (e) { VF.foto = null; VF.fotoKaputt = true; log('Virtuell: Fotolook aus (' + e.message + ').', 'info'); return null; }
      F.w = w; F.h = h; F.tw = tw; F.th = th; F.kT = kT; F.msaa = msaa; F.spar = spar; F.W = W; F.H = H; F.hw = hw; F.hh = hh; F.qw = qw; F.qh = qh;
    }
    return F;
  }
  // Maske der spiegelnden Flaechen in den Alphakanal von S (nach der Szene, gleicher Tiefenpuffer).
  function vfFotoMaske(gl, F, pv) {
    const FL = VF.flaeche, M = F.maske || (F.maske = vfFotoMaskeProg(gl));
    if (!FL || !FL.strasse) return;
    gl.useProgram(M.p);
    for (let i = 0; i < 16; i++) M.f16[i] = pv[i];
    gl.uniformMatrix4fv(M.m, false, M.f16);
    gl.uniform1i(M.tx, 0);
    gl.activeTexture(gl.TEXTURE0);
    const gl2M = vfGlIst2(gl), pidM = gl2M ? vfGl2ProgId(M.p) : 0;
    if (!gl2M) { gl.enableVertexAttribArray(M.ap); gl.enableVertexAttribArray(M.auv); }
    const zeichne = (pu, tx, g, o1, o2) => {
      if (!pu || g <= 0) return;
      gl.polygonOffset(o1, o2);
      gl.uniform1f(M.g, g);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      if (gl2M) {
        vfGl2VaoHolen(gl, pu, pidM, () => {
          gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
          gl.enableVertexAttribArray(M.ap); gl.vertexAttribPointer(M.ap, 3, gl.FLOAT, false, 32, 0);
          gl.enableVertexAttribArray(M.auv); gl.vertexAttribPointer(M.auv, 2, gl.FLOAT, false, 32, 12);
        });
        gl.drawArrays(gl.TRIANGLES, 0, pu.n);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
        gl.vertexAttribPointer(M.ap, 3, gl.FLOAT, false, 32, 0);
        gl.vertexAttribPointer(M.auv, 2, gl.FLOAT, false, 32, 12);
        gl.drawArrays(gl.TRIANGLES, 0, pu.n);
      }
    };
    // v1.7.116: kein getParameter(DEPTH_FUNC) je Bild (synchrone GPU-Abfrage, kostete rund die Haelfte der Hauptthread-Zeit); die Szene zeichnet mit LESS.
    const war = { tiefe: gl.isEnabled(gl.DEPTH_TEST), blend: gl.isEnabled(gl.BLEND), func: gl.LESS };
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(false); gl.disable(gl.BLEND);
    gl.colorMask(false, false, false, true);
    // v1.7.116: Alpha erst auf 1 setzen; normales Alpha-Mischen (Scheiben, Zaun, Rauch) senkt sonst das Alpha und diese
    // Flaechen bekaemen Spiegelungen. vfMalen setzt die Loeschfarbe jedes Bild neu.
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.POLYGON_OFFSET_FILL);
    const art = FL.art || {};
    // Boden: in der Szene mit polygonOffset(2, 16) gezeichnet; hier etwas weiter vorn, damit er den eigenen Tiefenwert trifft.
    if (art.art !== 'rasen') zeichne(FL.boden, FL.txBoden, (art.glanz || 0) * VF_FOTO_GLANZ.boden, 1, 8);
    zeichne(FL.strasse, FL.txBahn, VF_FOTO_GLANZ.bahn, -1, -4);
    zeichne(FL.rand, FL.txRand, VF_FOTO_GLANZ.rand, -1, -4);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.depthFunc(war.func);
    if (!war.tiefe) gl.disable(gl.DEPTH_TEST); if (war.blend) gl.enable(gl.BLEND);
    if (!gl2M) { gl.disableVertexAttribArray(M.ap); gl.disableVertexAttribArray(M.auv); }
  }
  function vfFotoZug(gl, F, P, ziel, w, h, tex, setze) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, ziel ? ziel.fb : null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(P.p);
    const tu = P._tu || (P._tu = Object.create(null));
    for (let i = 0; i < tex.length; i++) {
      const nm = tex[i][0];
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex[i][1]);
      if (P.u[nm] && tu[nm] !== i) { gl.uniform1i(P.u[nm], i); tu[nm] = i; }
    }
    setze(P.u);
    if (vfGl2VaoHolen(gl, F, P.a, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, F.quad);
      gl.enableVertexAttribArray(P.a);
      gl.vertexAttribPointer(P.a, 2, gl.FLOAT, false, 8, 0);
    })) {
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      vfGl2VaoEnde(gl);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, F.quad);
      gl.enableVertexAttribArray(P.a);
      gl.vertexAttribPointer(P.a, 2, gl.FLOAT, false, 8, 0);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
      gl.disableVertexAttribArray(P.a);
    }
  }
  // Nach der Szene (in F.S): alle Durchgaenge, Ausgabe auf die Leinwand w x h.
  function vfFotoNach(gl, F, w, h) {
    const K = VF.fotoKam;
    if (!K) return;
    // Zustand der Szene merken und am Ende genau so zurueck (die Szene laeuft ohne Rueckseiten-Weglassen).
    const war = { tiefe: gl.isEnabled(gl.DEPTH_TEST), cull: gl.isEnabled(gl.CULL_FACE), blend: gl.isEnabled(gl.BLEND) };
    const zurueck = () => {
      for (let i = 4; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
      if (war.tiefe) gl.enable(gl.DEPTH_TEST); if (war.cull) gl.enable(gl.CULL_FACE); if (war.blend) gl.enable(gl.BLEND);
      gl.viewport(0, 0, w, h);
    };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    const n = K.nah, f = K.fern, ty = Math.tan(K.fov * Math.PI / 360), tx = ty * F.W / F.H;
    const fpx = F.H / 2 / ty;
    const allg = (u) => { gl.uniform2f(u.nf, n, f); gl.uniform2f(u.tanH, tx, ty); };
    const T = ['tiefe', F.tz], hdr = !!(F.hdr && F.ausL), bildNr = hdr && VF.taa && VF.taa.an ? VF.taa.n : 0;
    const b = K.blick, sd = typeof vfSonne === 'function' ? vfSonne() : [0.35088, 0.90226, 0.25063];
    const svx = b[0] * sd[0] + b[4] * sd[1] + b[8] * sd[2], svy = b[1] * sd[0] + b[5] * sd[1] + b[9] * sd[2], svz = b[2] * sd[0] + b[6] * sd[1] + b[10] * sd[2];
    const svl = Math.hypot(svx, svy, svz) || 1;
    const L3 = typeof vfU3Licht === 'function' ? vfU3Licht() : null;
    const tzId = (typeof vfTz === 'function' && vfTz() && vfTz().id) || 'mittag';
    const spar = !!(F.spar || vfU3SparModus(gl));
    const sscsSt = (spar || tzId === 'nacht' || (typeof vfU3Raum === 'function' && vfU3Raum())) ? 0 : Math.max(0, 1 - (L3 ? L3.k : 0) * 0.90);
    // 1. Verdeckung + SSCS (halbe Aufloesung), 2. Spiegelung (Viertelaufloesung), je bilateral weichgezeichnet.
    const aoRad = (VF.gel || VF.frei || (VF.flaeche && VF.flaeche.echt) ? 2.15 : 1.75) * TRACK_UNITS_PER_CM;
    vfFotoZug(gl, F, F.ao, F.A1, F.hw, F.hh, [T], (u) => {
      allg(u); gl.uniform2f(u.px, 1 / F.W, 1 / F.H); gl.uniform1f(u.rad, aoRad); gl.uniform1f(u.fpx, fpx); gl.uniform1f(u.bildNr, bildNr);
      if (u.sonV) gl.uniform3f(u.sonV, svx / svl, svy / svl, svz / svl);
      if (u.sscsAn) gl.uniform1f(u.sscsAn, sscsSt);
    });
    // v2.0.14: Autos spiegeln sich als eigenes Bild (60p-spiegelbild.js). Die Suche im Bild laeuft nur noch, wenn die Fahrbahn nass ist (Baeume, Banden, Lichter
    // im Wasser) oder das Spiegelbild aus ist, und mit festem Muster: ein je Bild neues Muster liess die Flecken zucken.
    const nassJ = vfRegenStaerke(), spb = !VF.spbKaputt && !VF.spbAus, suche = !spb || nassJ > 0.03, taaAn = !!(hdr && F.T && VF.taa && VF.taa.an);
    if (suche) {
      if (!F.ssr) F.ssr = vfFotoSsrProg(gl, F.igpu);
      vfFotoZug(gl, F, F.ssr, F.R1, F.qw, F.qh, [T, ['szene', F.S.tex]], (u) => { allg(u); gl.uniform3f(u.oben, b[4], b[5], b[6]); gl.uniform1f(u.bildNr, 0); gl.uniform2f(u.jit, taaAn ? VF.taa.jit[0] / F.W : 0, taaAn ? VF.taa.jit[1] / F.H : 0); const n = hdr ? nassJ : 1; gl.uniform2f(u.weit, hdr ? 5 + 90 * n : 1e5, hdr ? 17 + 500 * n : 2e5); vfSpbKugeln(gl, u, b, true); });
    }
    // v1.7.116: die Spiegelung zweimal (ohne die Tiefenunschaerfe fiel ihr Treffer/Fehltreffer-Rauschen auf).
    // v1.7.124: die Spiegelung dreimal und breiter (matter, "reflections should be a bit blurred").
    // v1.8.12: Spiegelung + Weichzeichner in Viertelaufloesung (Schritte halbiert, gleiche Breite im Bild).
    const ssrWeich = spar ? VF_FOTO_SSR_WEICH_IGPU : VF_FOTO_SSR_WEICH;
    for (const [A, B, d, bw, bh] of [[F.A1, F.A2, 1.5, F.hw, F.hh]].concat(suche ? ssrWeich.map((w) => [F.R1, F.R2, w * 0.5, F.qw, F.qh]) : [])) {
      vfFotoZug(gl, F, F.weich, B, bw, bh, [T, ['tx', A.tex]], (u) => { allg(u); gl.uniform2f(u.dir, d / bw, 0); });
      vfFotoZug(gl, F, F.weich, A, bw, bh, [T, ['tx', B.tex]], (u) => { allg(u); gl.uniform2f(u.dir, 0, d / bh); });
    }
    if (!hdr) vfFotoLdrProgs(gl, F);
    // 3. Zusammensetzen in C.
    vfFotoZug(gl, F, hdr ? F.mischL : F.misch, F.C, F.W, F.H, [['szene', F.S.tex], ['ao', F.A1.tex], ['refl', F.R1.tex]].concat(hdr ? [] : [['spiegel', VF.spb && VF.spb.an ? VF.spb.C.tex : null]]), (u) => { gl.uniform1f(u.aoK, hdr ? 0.78 : 0.90); gl.uniform1f(u.reflAn, suche ? 1 : 0); if (!hdr) vfSpbSetzen(gl, u, K, w, h, true); });
    // 3b. Zeitliche Kantenglaettung (60o-kamera.js): aus der kleineren, versetzten Szene wird das volle Bild.
    const taa = !!(hdr && F.T && VF.taa && VF.taa.an);
    if (taa) vfTaaMalen(gl, F, K);
    // 4. Multi-Mip HDR-Bloom-Pyramide (diskret: 1/4->1/8->1/16->1/32 + Streak; iGPU: 1/4->1/8->1/16 -> 5 statt 9 Paesse) bzw. 8-Bit-Hof.
    const look = typeof vfLookProfil === 'function' ? vfLookProfil() : { hof: VF_KAMERA.hof, god: 0.30, vign: VF_KAMERA.vignette, korn: VF_KAMERA.korn, scharf: VF_KAMERA.scharf, saum: 0, kontrast: 1, satt: 1, warm: 0 };
    vfFotoZug(gl, F, hdr ? F.hellL : F.hell, F.H1, F.qw, F.qh, [['bild', F.C.tex]], (u) => { gl.uniform2f(u.px, 1 / F.qw, 1 / F.qh); });
    if (hdr && F.bDown && F.bUp && F.B1 && F.B2) {
      vfFotoZug(gl, F, F.bDown, F.B1, F.B1.w, F.B1.h, [['tx', F.H1.tex]], (u) => { gl.uniform2f(u.px, 1 / F.qw, 1 / F.qh); });
      vfFotoZug(gl, F, F.bDown, F.B2, F.B2.w, F.B2.h, [['tx', F.B1.tex]], (u) => { gl.uniform2f(u.px, 1 / F.B1.w, 1 / F.B1.h); });
      if (!spar && F.B3) {
        vfFotoZug(gl, F, F.bDown, F.B3, F.B3.w, F.B3.h, [['tx', F.B2.tex]], (u) => { gl.uniform2f(u.px, 1 / F.B2.w, 1 / F.B2.h); });
        // Progressives additives Tent-Upsample B3 -> B2 -> B1 -> H1 (erhaelt knackigen Kern + breiten kinoreifen Halo)
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        vfFotoZug(gl, F, F.bUp, F.B2, F.B2.w, F.B2.h, [['tx', F.B3.tex]], (u) => { gl.uniform2f(u.px, 1.15 / F.B3.w, 1.15 / F.B3.h); gl.uniform1f(u.wgt, 0.72); });
        vfFotoZug(gl, F, F.bUp, F.B1, F.B1.w, F.B1.h, [['tx', F.B2.tex]], (u) => { gl.uniform2f(u.px, 1.15 / F.B2.w, 1.15 / F.B2.h); gl.uniform1f(u.wgt, 0.65); });
        vfFotoZug(gl, F, F.bUp, F.H1, F.qw, F.qh, [['tx', F.B1.tex]], (u) => { gl.uniform2f(u.px, 1.15 / F.B1.w, 1.15 / F.B1.h); gl.uniform1f(u.wgt, 0.56); });
        gl.disable(gl.BLEND);
        // Subtiler waagerechter Anamorphic-Linsenstreifen nur fuer extrem helle HDR-Quellen (Scheinwerfer, Bremslichter, Sonne) aus B2 (1/16).
        vfFotoZug(gl, F, F.streu, F.H2, F.qw, F.qh, [['tx', F.B2.tex]], (u) => { gl.uniform2f(u.dir, 2.6 / F.qw, 0); });
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        vfFotoZug(gl, F, F.bUp, F.H1, F.qw, F.qh, [['tx', F.H2.tex]], (u) => { gl.uniform2f(u.px, 1.5 / F.qw, 0.25 / F.qh); gl.uniform1f(u.wgt, look.idx === 1 ? 0.10 : 0.045); });
        gl.disable(gl.BLEND);
      } else {
        gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
        vfFotoZug(gl, F, F.bUp, F.B1, F.B1.w, F.B1.h, [['tx', F.B2.tex]], (u) => { gl.uniform2f(u.px, 1.25 / F.B2.w, 1.25 / F.B2.h); gl.uniform1f(u.wgt, 0.78); });
        vfFotoZug(gl, F, F.bUp, F.H1, F.qw, F.qh, [['tx', F.B1.tex]], (u) => { gl.uniform2f(u.px, 1.25 / F.B1.w, 1.25 / F.B1.h); gl.uniform1f(u.wgt, 0.62); });
        gl.disable(gl.BLEND);
      }
    } else {
      for (const s2 of [1, 2.5]) {
        vfFotoZug(gl, F, F.streu, F.H2, F.qw, F.qh, [['tx', F.H1.tex]], (u) => { gl.uniform2f(u.dir, s2 / F.qw, 0); });
        vfFotoZug(gl, F, F.streu, F.H1, F.qw, F.qh, [['tx', F.H2.tex]], (u) => { gl.uniform2f(u.dir, 0, s2 / F.qh); });
      }
    }
    // 4b. Screen-Space Radial God Rays (nur HDR, wenn Sonne vor der Kamera & nicht bedeckt/Nacht/Zimmer).
    let godVis = 0;
    if (hdr && F.G1 && tzId !== 'nacht' && !(typeof vfU3Raum === 'function' && vfU3Raum())) {
      const klarG = Math.max(0, 1 - (L3 ? L3.k : 0) * 0.92);
      const pvO = K.pvOhne;
      if (klarG > 0.04 && pvO) {
        const sx = K.auge[0] + sd[0] * 4000, sy = K.auge[1] + sd[1] * 4000, sz = K.auge[2] + sd[2] * 4000;
        const cw = pvO[3] * sx + pvO[7] * sy + pvO[11] * sz + pvO[15];
        if (cw > 1.0) {
          const cx = (pvO[0] * sx + pvO[4] * sy + pvO[8] * sz + pvO[12]) / cw;
          const cy = (pvO[1] * sx + pvO[5] * sy + pvO[9] * sz + pvO[13]) / cw;
          const su = cx * 0.5 + 0.5, sv = cy * 0.5 + 0.5;
          const edgeD = Math.hypot((su - 0.5) * 1.15, (sv - 0.5) * 1.15);
          const inView = Math.max(0, Math.min(1, (1.42 - edgeD) / 0.85));
          const golden = (tzId === 'abend' || tzId === 'morgen') ? 1.55 : 0.72;
          godVis = klarG * inView * inView * golden * look.god;
          if (godVis > 0.008) {
            if (!F.god) F.god = vfFotoGodProg(gl, F.igpu);
            const sCol = (L3 && L3.d) ? L3.d : [1.0, 0.85, 0.65];
            const gw = F.G1.w || F.qw, gh = F.G1.h || F.qh;
            vfFotoZug(gl, F, F.god, F.G1, gw, gh, [T, ['bild', F.C.tex]], (u) => {
              allg(u); gl.uniform2f(u.sunUv, su, sv); gl.uniform3f(u.sunCol, sCol[0], sCol[1], sCol[2]); gl.uniform1f(u.bildNr, bildNr);
            });
            const tmpG = (spar && F.B1 && F.B1.w === gw && F.B1.h === gh) ? F.B1 : F.H2;
            vfFotoZug(gl, F, F.streu, tmpG, gw, gh, [['tx', F.G1.tex]], (u) => { gl.uniform2f(u.dir, 1.35 / gw, 0); });
            vfFotoZug(gl, F, F.streu, F.G1, gw, gh, [['tx', tmpG.tex]], (u) => { gl.uniform2f(u.dir, 0, 1.35 / gh); });
          }
        }
      }
    }
    if (VF.fotoDebug) {
      if (!F.zeig) F.zeig = vfFotoZeigProg(gl);
      const dbg = VF.fotoDebug, t = { s: F.S.tex, a: F.S.tex, t: F.S.tex, o: F.A1.tex, r: F.R1.tex, c: F.C.tex, h: F.H1.tex, g: F.G1 ? F.G1.tex : F.H1.tex, v: F.T ? F.T[F.ti].tex : null }[dbg] || F.C.tex;
      vfFotoZug(gl, F, F.zeig, null, w, h, [T, ['tx', t]], (u) => { allg(u); gl.uniform1f(u.art, dbg === 'a' ? 1 : dbg === 't' ? 2 : hdr && dbg !== 'o' ? -1 : 0); });
      zurueck();
      return;
    }
    // 5. Ausgabe (auf iGPU bei Hochskalierung zweistufig: 5-Tap-RCAS + AgX + Bloom 1:1 in F.U RGBA8, dann 1-Tap-Blit + natives Korn auf w x h).
    if (hdr) {
      const belAuto = typeof vfAutoBelichtung === 'function' ? vfAutoBelichtung(K, VF.dtBild || 0.016) : (VF.belKam || 1);
      const mbRaw = (taa && F.V && !(typeof rennPauseAktiv === 'function' && rennPauseAktiv()) && typeof vfMotionBlurStufe === 'function') ? vfMotionBlurStufe() : 0;
      const mbStufe = (spar && mbRaw < 0.45) ? 0 : mbRaw;
      const nassLens = vfSchneeAktiv() ? 0 : nassJ;
      const bw = taa ? (F.tw || w) : F.W, bh = taa ? (F.th || h) : F.H;
      const zeitS = (VF.frameZeitS !== undefined ? VF.frameZeitS : (performance.now() / 1000)) % 100;
      const zweiSt = !!(spar && F.U && ((F.tw || w) < w || (F.th || h) < h));
      const ausZiel = zweiSt ? F.U : null, ausW = zweiSt ? (F.tw || w) : w, ausH = zweiSt ? (F.th || h) : h;
      vfFotoZug(gl, F, F.ausL, ausZiel, ausW, ausH, [['bild', taa ? F.T[F.ti].tex : F.C.tex], ['hof', F.H1.tex], ['spiegel', VF.spb && VF.spb.an ? VF.spb.C.tex : null], ['weg', F.V ? F.V.tex : F.H1.tex], ['god', F.G1 ? F.G1.tex : F.H1.tex]], (u) => {
        vfSpbSetzen(gl, u, K, w, h, false);
        gl.uniform1f(u.hofK, look.hof); if (u.godK) gl.uniform1f(u.godK, godVis);
        if (u.mblurK) gl.uniform1f(u.mblurK, mbStufe); if (u.nassG) gl.uniform1f(u.nassG, nassLens);
        gl.uniform2f(u.px, 1 / Math.max(1, bw), 1 / Math.max(1, bh)); gl.uniform1f(u.gestaucht, taa ? 1 : 0); gl.uniform1f(u.scharf, zweiSt ? 0 : (taa ? look.scharf : look.scharf * 0.45));
        gl.uniform1f(u.asp, w / Math.max(1, h)); gl.uniform1f(u.zeit, zeitS); gl.uniform1f(u.korn, zweiSt ? 0 : look.korn);
        gl.uniform1f(u.vign, look.vign); gl.uniform1f(u.bel, belAuto * vfBlitzLicht());   // v2.1.9 / v2.1.49: Auto-Exposure + Blitz
        if (u.saum) gl.uniform1f(u.saum, look.saum);
        if (u.grade) gl.uniform3f(u.grade, look.kontrast, look.satt, look.warm);
      });
      if (zweiSt) {
        if (!F.blit) F.blit = vfFotoBlitProg(gl);
        vfFotoZug(gl, F, F.blit, null, w, h, [['tx', F.U.tex]], (u) => {
          if (u.px) gl.uniform2f(u.px, 1 / Math.max(1, F.tw || w), 1 / Math.max(1, F.th || h));
          if (u.scharf) gl.uniform1f(u.scharf, taa ? Math.min(1.15, look.scharf * 1.12) : look.scharf * 0.55);
          gl.uniform1f(u.zeit, zeitS); gl.uniform1f(u.korn, look.korn);
        });
      }
      zurueck();
      return;
    }
    vfFotoZug(gl, F, F.aus, null, w, h, [['bild', F.C.tex], ['hof', F.H1.tex]], (u) => {
      gl.uniform1f(u.hofK, VF_FOTO_HOF);
      if (u.px) gl.uniform2f(u.px, 1 / Math.max(1, F.W), 1 / Math.max(1, F.H));
      gl.uniform1f(u.asp, w / Math.max(1, h)); gl.uniform1f(u.zeit, (VF.frameZeitS !== undefined ? VF.frameZeitS : (performance.now() / 1000)) % 100);
      gl.uniform1f(u.korn, look.korn * 0.65); gl.uniform1f(u.saum, look.saum);
      if (u.msaaAn) gl.uniform1f(u.msaaAn, F.Sm ? 1 : 0);
    });
    zurueck();
  }

  // ---- Decke des Zimmers (nur Ultra) ----
  // Weisse Decke auf Wandhoehe, zu den Waenden hin etwas dunkler (wie die Wandecken, vfWandEcke), ueber den Fenstern
  // heller. 6 Zahlen je Ecke wie die Waende (Ort, Farbe), ein Raster aus 12 x 12 Feldern.
  function vfDeckeDaten(pts, art) {
    const K = vfRaumKasten(pts, art);
    if (!K.zimmer) return [];
    const a = [], N = 12, H = K.H, cm = K.cm;
    const hell = (x, z) => {
      const d = Math.min(x - K.x0, K.x1 - x, z - K.z0, K.z1 - z) / cm;
      return 0.80 * (1 - 0.28 * Math.exp(-Math.max(0, d) / 60)) * (0.92 + 0.08 * Math.min(1, d / 200));
    };
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
      const xa = K.x0 + (K.x1 - K.x0) * i / N, xb = K.x0 + (K.x1 - K.x0) * (i + 1) / N;
      const za = K.z0 + (K.z1 - K.z0) * j / N, zb = K.z0 + (K.z1 - K.z0) * (j + 1) / N;
      [[xa, za], [xb, za], [xb, zb], [xa, za], [xb, zb], [xa, zb]].forEach(([x, z]) => { const k = hell(x, z); a.push(x, H, z, k * 0.98, k * 0.97, k * 0.95); });
    }
    return a;
  }
