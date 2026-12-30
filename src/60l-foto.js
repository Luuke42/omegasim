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
  const VF_FOTO_SSR_STAERKE = 0.88, VF_FOTO_SSR_WEICH = [1.8, 3.6, 6.2];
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
    const F = { ext, quad: gl.createBuffer(), W: 0, H: 0, w: 0, h: 0, hdr: vfFotoHdrTyp(gl) };
    gl.bindBuffer(gl.ARRAY_BUFFER, F.quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), gl.STATIC_DRAW);
    // Umgebungsverdeckung (halbe Aufloesung): 12 Proben auf einer Scheibe um den Punkt, Hoehe ueber der Tangentialebene.
    F.ao = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform vec2 px; uniform float rad; uniform float fpx; uniform float bildNr;'
      + 'void main(){ float d0 = texture2D(tiefe, vuv).r; if (d0 > 0.99999) { gl_FragColor = vec4(1.0); return; }'
      // Weit weg ist der Umkreis kleiner als ein Pixel, und die Tiefe reicht fuer die Neigung nicht mehr (Streifen auf Waenden): dort aus.
      + ' vec3 P = ort(vuv); float fe = 1.0 - smoothstep(220.0, 520.0, -P.z); if (fe <= 0.0) { gl_FragColor = vec4(1.0); return; }'
      + ' vec3 pr = ort(vuv + vec2(px.x, 0.0)), pl = ort(vuv - vec2(px.x, 0.0)), pu = ort(vuv + vec2(0.0, px.y)), pd = ort(vuv - vec2(0.0, px.y));'
      + ' vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl; vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;'
      + ' vec3 N = normalize(cross(dx, dy)); if (dot(N, P) > 0.0) N = -N;'
      + ' float rpx = min(rad * fpx / -P.z, 96.0); float w = ign(gl_FragCoord.xy + 5.588238 * bildNr) * 6.2832; float j = ign(gl_FragCoord.yx + 7.0 + 3.1711 * bildNr); float s = 0.0;'
      // v1.8.220 (Leistung): 7 statt 10 IGN-gedrehte Spiralproben vor dem Tiefen-Weichzeichner (-30 % AO-Texturzugriffe bei gleicher Qualitaet)
      + ' for (int i = 0; i < 7; i++) { float fi = float(i); float r = (fi + j) * 0.142857; float an = w + fi * 2.39996;'
      + '  vec3 v = ort(vuv + vec2(cos(an), sin(an)) * r * rpx * px) - P; float vv = dot(v, v);'
      + '  s += max(dot(v, N) * inversesqrt(vv + 1e-6) - 0.085, 0.0) * max(1.0 - vv / (rad * rad * 1.75), 0.0); }'
      + ' gl_FragColor = vec4(vec3(clamp(1.0 - s * 0.365 * fe, 0.0, 1.0)), 1.0); }');
    // Spiegelungen (Viertelaufloesung): Strahl im Blickraum an der Senkrechten (alle spiegelnden Flaechen sind waagerecht).
    // v2.0.14: autos = 1: gespiegelte Autos kommen aus 60p-spiegelbild.js; Treffer auf Autos (Nummer im Alphakanal bzw. Kugel um das Auto) zaehlen nicht.
    F.ssr = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D szene; uniform vec3 oben; uniform float bildNr; uniform vec2 weit; uniform vec2 jit; uniform float autos; uniform vec4 kugel[' + VF_SPB.autos + '];'
      + 'vec2 proj(vec3 q){ return (q.xy / (-q.z) / tanH) * 0.5 + 0.5; }'
      + 'void main(){ vec2 uvJ = clamp(vuv + jit, vec2(0.001), vec2(0.999)); float m = 1.0 - texture2D(szene, uvJ).a; if (m < 0.01) { gl_FragColor = vec4(0.0); return; }'
      + ' float zP = tz(uvJ); vec3 P = vec3((vuv * 2.0 - 1.0) * tanH * zP, -zP); vec3 V = normalize(P); vec3 R = reflect(V, oben);'
      // v1.8.197: Mikrofacetten-Fresnel fuer Satin-Kunststoff (Foto 21657.jpg: rote Karosserie und Ruecklichter spiegeln sich
      // auch bei Verfolgerwinkel weich und senkrecht gestreckt im schwarzen ABS, ohne bei flachem Blick zum Spiegel zu werden).
      + ' float c = max(dot(-V, oben), 0.0); float fr = 0.16 + 0.72 * pow(1.0 - c, 3.0);'
      + ' float st = zP * 0.014 * (0.90 + 0.20 * ign(gl_FragCoord.xy + 5.588238 * bildNr)), t = 0.0; vec2 tr = vec2(-1.0); float vor = 0.0;'
      + ' for (int i = 0; i < 20; i++) { vor = t; t += st; st *= 1.185; vec3 Q = P + R * t; if (-Q.z < nf.x) break;'
      + '  vec2 uv = proj(Q); if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;'
      + '  float dz = -Q.z - tz(clamp(uv + jit, vec2(0.001), vec2(0.999))); if (dz > 0.0 && dz < max(st * 2.8, zP * 0.032)) { tr = vec2(vor, t); break; } }'
      + ' if (tr.x < 0.0) { gl_FragColor = vec4(0.0); return; }'
      + ' float a = tr.x, b = tr.y; for (int k = 0; k < 4; k++) { float mi = 0.5 * (a + b); vec3 M = P + R * mi; if (-M.z - tz(clamp(proj(M) + jit, vec2(0.001), vec2(0.999))) > 0.0) b = mi; else a = mi; }'
      + ' vec3 Qhit = P + R * b; tr = proj(Qhit); vec2 trJ = clamp(tr + jit, vec2(0.001), vec2(0.999));'
      + ' float thk = max(st * 2.8, zP * 0.032), hitW = 1.0 - smoothstep(thk * 0.55, thk * 1.15, max(0.0, -Qhit.z - tz(trJ)));'
      + ' if (autos > 0.5) { if (texture2D(szene, trJ).a > 1.05) { gl_FragColor = vec4(0.0); return; } for (int k = 0; k < ' + VF_SPB.autos + '; k++) { if (distance(Qhit, kugel[k].xyz) < kugel[k].w) { gl_FragColor = vec4(0.0); return; } } }'
      + ' vec2 e = smoothstep(vec2(0.0), vec2(0.08), tr) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - tr);'
      + ' float st2 = clamp(m, 0.0, 1.0) * fr * e.x * e.y * hitW * (1.0 - smoothstep(0.72, 1.0, length(tr - vuv) * 1.25)) * (1.0 - smoothstep(weit.x, weit.y, b));'
      // v1.8.220 (Leistung): 4 Kegelproben vor dem 3x2 Tiefen-Weichzeichner (-36 % SSR-Texturzugriffe, gleiches Satin-Spiegelbild).
      + ' float br = min(' + VF_FOTO_SSR_KEGEL[0].toFixed(4) + ' + length(tr - vuv) * ' + VF_FOTO_SSR_KEGEL[1].toFixed(3) + ', ' + VF_FOTO_SSR_KEGEL[2].toFixed(3) + ');'
      + ' float wk = ign(gl_FragCoord.xy + 5.588238 * bildNr) * 6.2832; vec3 sc = vec3(0.0); float wtSum = 0.0;'
      + ' for (int k = 0; k < 4; k++) { float fk = float(k); float an = wk + fk * 2.39996; float rr = sqrt((fk + 0.5) * 0.25);'
      + '  vec4 cTap = TX(szene, clamp(trJ + vec2(cos(an) * 0.85, sin(an) * 1.85) * rr * br, vec2(0.001), vec2(0.999)));'
      + '  float wt = (autos > 0.5 && cTap.a > 1.05) ? 0.0 : 1.0; sc += cTap.rgb * wt; wtSum += wt; }'
      + ' if (wtSum < 0.01) { gl_FragColor = vec4(0.0); return; }'
      + ' gl_FragColor = vec4(sc / wtSum, st2 * ' + VF_FOTO_SSR_STAERKE.toFixed(2) + '); }');
    // Weichzeichnen (getrennt waagerecht/senkrecht), mit Tiefe als Kante: v1.8.197 ausgerollt (5 statt 9 Taps, ohne exp()).
    F.weich = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D tx; uniform vec2 dir;'
      + 'void main(){ float z0 = tz(vuv), iz = 1.0 / max(z0 * 0.03, 1e-4); vec4 s = texture2D(tx, vuv) * 0.28; float g = 0.28;'
      + ' vec2 o1 = dir * 1.38, o2 = dir * 3.25;'
      + ' float w1a = 0.25 / (1.0 + abs(tz(vuv + o1) - z0) * iz), w1b = 0.25 / (1.0 + abs(tz(vuv - o1) - z0) * iz);'
      + ' float w2a = 0.11 / (1.0 + abs(tz(vuv + o2) - z0) * iz), w2b = 0.11 / (1.0 + abs(tz(vuv - o2) - z0) * iz);'
      + ' s += TX(tx, vuv + o1) * w1a + TX(tx, vuv - o1) * w1b + TX(tx, vuv + o2) * w2a + TX(tx, vuv - o2) * w2b;'
      + ' g += w1a + w1b + w2a + w2b; gl_FragColor = s / g; }');
    // Zusammensetzen (volle Pufferaufloesung): Verdeckung + physikalisch addierte Satin-Spiegelung (erhaelt LED-Lichtflecken darunter).
    F.misch = vfFotoProg(gl, 'uniform sampler2D szene; uniform sampler2D ao; uniform sampler2D refl; uniform float aoK; uniform float reflAn;' + vfSpbGlsl('0.55')
      + 'void main(){ vec4 q = texture2D(szene, vuv); vec3 c = q.rgb; float o = texture2D(ao, vuv).r; c *= mix(1.0, o, aoK);'
      + ' if (reflAn > 0.5) { vec4 r = texture2D(refl, vuv); float ra = clamp(r.a, 0.0, 0.56);'
      + ' c = c * (1.0 - ra * 0.42) + r.rgb * mix(1.0, o, aoK * 0.35) * ra; } if (spAn > 0.5 && q.a < 0.995) c = spiegelbild(c, 1.0 - q.a, vuv - 0.5); gl_FragColor = vec4(c, 1.0); }');
    // v1.7.116: Lichthof. hell: Licht ueber Weiss auf Viertelaufloesung (4 Proben), streu: breite Gauss-Unschaerfe.
    F.hell = vfFotoProg(gl, 'uniform sampler2D bild; uniform vec2 px;'
      + 'vec3 ueber(vec2 uv){ vec3 c = texture2D(bild, uv).rgb; return max(c - vec3(1.0), vec3(0.0)) + max(c - vec3(0.96), vec3(0.0)) * 0.45; }'
      + 'void main(){ vec3 c = ueber(vuv + px * vec2(-0.5, -0.5)) + ueber(vuv + px * vec2(0.5, -0.5)) + ueber(vuv + px * vec2(-0.5, 0.5)) + ueber(vuv + px * vec2(0.5, 0.5));'
      + ' gl_FragColor = vec4(min(c * 0.25, vec3(16.0)), 1.0); }');
    F.streu = vfFotoProg(gl, 'uniform sampler2D tx; uniform vec2 dir;'
      + 'void main(){ vec3 s = texture2D(tx, vuv).rgb * 0.2270;'
      + ' s += (texture2D(tx, vuv + dir * 1.3846).rgb + texture2D(tx, vuv - dir * 1.3846).rgb) * 0.3162;'
      + ' s += (texture2D(tx, vuv + dir * 3.2308).rgb + texture2D(tx, vuv - dir * 3.2308).rgb) * 0.0703;'
      + ' gl_FragColor = vec4(s, 1.0); }');
    // Ausgabe auf den Schirm: v1.8.203 gerichtete FXAA-Kantenglaettung gegen "krizzelige" FBO-Kanten (WebGL1-FBO hat kein MSAA),
    // Lichthof, Spitzlichter ins Weisse, Vignette, kaum Rauschen und ohne Farbsaum.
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
      // Spitzlicht wie ein Sensor: ueber 1 laeuft die Farbe ins Weisse, statt je Kanal hart abgeschnitten zu werden.
      + ' float m = max(max(c.r, c.g), c.b); if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.6, 0.0, 1.0));'
      + ' float v = length(d * vec2(asp, 1.0)) / length(vec2(asp, 1.0) * 0.5); c *= 1.0 - 0.10 * pow(v, 2.4);'
      + ' float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); float g = h12(gl_FragCoord.xy + vec2(zeit * 37.0, zeit * 91.0)) - 0.5;'
      + ' c += g * korn * (1.0 - 0.6 * l); gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }');
    // v2.0.8: Durchgaenge fuer lineares Licht (Halbfloat, 60o-kamera.js). Verdeckung nimmt nur Umgebungslicht weg (aoK klein,
    // dafuer quadratisch: Fugen und Reifen werden satt), Spiegelung ersetzt den Himmel, den der Werkstoff schon spiegelt.
    if (F.hdr) {
      F.mischL = vfFotoProg(gl, 'uniform sampler2D szene; uniform sampler2D ao; uniform sampler2D refl; uniform float aoK; uniform float reflAn;'
        + 'void main(){ vec4 s = texture2D(szene, vuv); float o = texture2D(ao, vuv).r; float lumM = max(max(s.r, s.g), s.b);'
        + ' vec3 c = s.rgb * mix(1.0, o * o, aoK * (1.0 - smoothstep(1.6, 4.5, lumM)));'
        + ' if (reflAn > 0.5) { vec4 r = texture2D(refl, vuv); float ra = clamp(r.a, 0.0, 0.6); c = c * (1.0 - ra * 0.55) + r.rgb * ra * mix(1.0, o, 0.4); }'
        // Alpha: Spiegelstaerke der Flaeche (Autos und alles Matte 0) fuer das Spiegelbild in der Ausgabe.
        + ' gl_FragColor = vec4(min(c, vec3(60.0)), s.a > 1.0 ? 0.0 : (1.0 - s.a) * mix(1.0, o, 0.4)); }');
      F.hellL = vfFotoProg(gl, 'uniform sampler2D bild; uniform vec2 px;'
        + 'vec3 ueber(vec2 uv){ vec3 c = min(texture2D(bild, uv).rgb, vec3(24.0)); float m = max(max(c.r, c.g), c.b); return c * smoothstep(2.05, 6.2, m); }'
        + 'void main(){ vec3 c = ueber(vuv + px * vec2(-0.5, -0.5)) + ueber(vuv + px * vec2(0.5, -0.5)) + ueber(vuv + px * vec2(-0.5, 0.5)) + ueber(vuv + px * vec2(0.5, 0.5));'
        + ' gl_FragColor = vec4(c * 0.25, 1.0); }');
      // Ausgabe: gestauchtes Licht der Kantenglaettung (gestaucht = 1) oder das Licht selbst, leicht geschaerft, Lichthof,
      // Tonwertkurve, natuerlicher Randabfall eines Objektivs, feines Korn (nimmt auch die Stufen im Himmel).
      F.ausL = vfFotoProg(gl, 'uniform sampler2D bild; uniform sampler2D hof; uniform float hofK; uniform vec2 px; uniform float gestaucht; uniform float scharf;'
        + 'uniform float asp; uniform float zeit; uniform float korn; uniform float vign; uniform float bel;' + vfKameraGlsl() + vfSpbGlsl('0.72')
        + 'float h12(vec2 q){ vec3 p = fract(vec3(q.xyx) * 0.1031); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }'
        + 'vec3 L(vec2 uv){ vec3 c = texture2D(bild, uv).rgb; return gestaucht > 0.5 ? c : c / (1.0 + max(max(c.r, c.g), c.b)); }'
        + 'void main(){ vec2 d = vuv - 0.5; vec3 c = L(vuv);'
        + ' if (scharf > 0.0) { vec3 a = L(vuv + vec2(px.x, 0.0)), b = L(vuv - vec2(px.x, 0.0)), e = L(vuv + vec2(0.0, px.y)), f = L(vuv - vec2(0.0, px.y));'
        + '  vec3 lo = min(c, min(min(a, b), min(e, f))), hi = max(c, max(max(a, b), max(e, f)));'
        + '  c = clamp(c + (c - 0.25 * (a + b + e + f)) * scharf, lo, hi); }'
        + ' c = c / max(1.0 - max(max(c.r, c.g), c.b), 0.012); if (spAn > 0.5) { float m = texture2D(bild, vuv).a; if (m > 0.004) c = spiegelbild(c, m, d); } c += texture2D(hof, vuv).rgb * hofK;'
        + ' float v = dot(d * vec2(asp, 1.0), d * vec2(asp, 1.0)) / dot(vec2(asp, 1.0) * 0.5, vec2(asp, 1.0) * 0.5); c *= bel * (1.0 - vign * v * (1.0 + v));'
        + ' c = kamera(c); float g = h12(gl_FragCoord.xy + vec2(zeit * 37.0, zeit * 91.0)) * 1.6 - 0.8;'
        + ' float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); gl_FragColor = vec4(c + g * korn * (0.35 + 2.4 * l * (1.0 - l)), 1.0); }');
      try { F.wegP = vfTaaWegProg(gl); F.taaP = vfTaaProg(gl); } catch (e) { F.taaP = null; log('Virtuell: Kantenglaettung aus (' + String(e && e.message || e).slice(0, 160) + ').', 'warn'); }
    }
    // Pruefansicht (VF.fotoDebug): eine Zwischenstufe direkt zeigen ('a' = Alpha, 't' = Tiefe).
    F.zeig = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D tx; uniform float art;'
      + 'void main(){ vec4 c = texture2D(tx, vuv); if (art > 1.5) c = vec4(vec3(fract(tz(vuv) / 50.0)), 1.0); else if (art > 0.5) c = vec4(vec3(c.a), 1.0); else if (art < -0.5) c = vec4(pow(c.rgb / (1.0 + c.rgb), vec3(0.45)), 1.0); gl_FragColor = vec4(c.rgb, 1.0); }');
    // Maske der spiegelnden Flaechen: nur Alpha (1 - Spiegelstaerke), Glanz der Textur im Alphakanal.
    {
      const p = vfProgHolen(gl, 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv; void main(){ vuv = uv; gl_Position = m * vec4(p, 1.0); }',
        'precision mediump float; varying vec2 vuv; uniform sampler2D tx; uniform float g;'
        + 'void main(){ float a = vuv.y < -0.5 ? 1.0 : texture2D(tx, vuv).a; gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - clamp(g * a, 0.0, 1.0)); }');
      if (!p) { gl.deleteBuffer(F.quad); return F; }
      F.maske = { p, m: gl.getUniformLocation(p, 'm'), tx: gl.getUniformLocation(p, 'tx'), g: gl.getUniformLocation(p, 'g'),
        ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), f16: new Float32Array(16) };
    }
    return F;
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
    // v2.0.8: mit Kantenglaettung (vfTaaAn) kleinere Szene, Verlauf in Ausgabegroesse (F.T); sonst der bisherige Faktor, nach Leistung kleiner.
    const taa = vfTaaAn(F), kT = taa ? vfAuflFaktor() * Math.min(1, Math.sqrt(VF_FOTO_PIXEL * 1.25 / Math.max(1, w * h))) : vfFotoFaktor(w, h, vfHandy()) * vfAuflFaktor(true);
    const msaa = !!(vfGlIst2(gl) && !F.msaaAus && !VF.fotoMsaaAus && (!taa || VF.fotoMsaa));
    if (F.w !== w || F.h !== h || F.kT !== kT || F.msaa !== msaa) {
      const k = kT, max = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      const W = Math.min(max, Math.round(w * k)), H = Math.min(max, Math.round(h * k)), hw = Math.max(1, W >> 1), hh = Math.max(1, H >> 1);
      const qw = Math.max(1, W >> 2), qh = Math.max(1, H >> 2);
      const weg = () => {
        vfFotoMsaaWeg(gl, F);
        [F.tz, F.S && F.S.tex, F.C && F.C.tex, F.A1 && F.A1.tex, F.A2 && F.A2.tex, F.R1 && F.R1.tex, F.R2 && F.R2.tex, F.H1 && F.H1.tex, F.H2 && F.H2.tex, F.V && F.V.tex].concat(F.T ? F.T.map((x) => x.tex) : []).forEach((x) => { if (x) gl.deleteTexture(x); });
        [F.S, F.C, F.A1, F.A2, F.R1, F.R2, F.H1, F.H2, F.V].concat(F.T || []).forEach((x) => { if (x) gl.deleteFramebuffer(x.fb); });
        F.tz = F.S = F.C = F.A1 = F.A2 = F.R1 = F.R2 = F.H1 = F.H2 = F.V = F.T = null;
      };
      const baue = (typ) => {
        F.tz = vfFotoTex(gl, W, H, true);
        F.S = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ), F.tz);
        F.Sm = msaa ? vfFotoMsaaFb(gl, W, H, typ) : null;
        F.C = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ));
        F.A1 = vfFotoFb(gl, vfFotoTex(gl, hw, hh)); F.A2 = vfFotoFb(gl, vfFotoTex(gl, hw, hh));
        F.R1 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ)); F.R2 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ));   // v1.8.12: Viertelaufloesung
        F.H1 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ)); F.H2 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ));
        if (taa && typ) { F.V = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ)); F.T = [vfFotoFb(gl, vfFotoTex(gl, w, h, false, typ)), vfFotoFb(gl, vfFotoTex(gl, w, h, false, typ))]; F.ti = 0; F.taaNeu = true; }
      };
      weg();
      try {
        try { baue(F.hdr); }
        catch (e) {
          if (!F.hdr) throw e;
          // Halbfloat nicht zeichenbar: 8 Bit wie bisher (ohne Licht ueber Weiss).
          weg(); F.hdr = 0; VF.fotoOhneHdr = true; baue(0);
        }
      } catch (e) { VF.foto = null; VF.fotoKaputt = true; log('Virtuell: Fotolook aus (' + e.message + ').', 'info'); return null; }
      F.w = w; F.h = h; F.kT = kT; F.msaa = msaa; F.W = W; F.H = H; F.hw = hw; F.hh = hh; F.qw = qw; F.qh = qh;
    }
    return F;
  }
  // Maske der spiegelnden Flaechen in den Alphakanal von S (nach der Szene, gleicher Tiefenpuffer).
  function vfFotoMaske(gl, F, pv) {
    const FL = VF.flaeche, M = F.maske;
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
    for (let i = 0; i < tex.length; i++) {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, tex[i][1]);
      if (P.u[tex[i][0]]) gl.uniform1i(P.u[tex[i][0]], i);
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
      for (let i = 3; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
      if (war.tiefe) gl.enable(gl.DEPTH_TEST); if (war.cull) gl.enable(gl.CULL_FACE); if (war.blend) gl.enable(gl.BLEND);
      gl.viewport(0, 0, w, h);
    };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    const n = K.nah, f = K.fern, ty = Math.tan(K.fov * Math.PI / 360), tx = ty * F.W / F.H;
    const fpx = F.H / 2 / ty;
    const allg = (u) => { gl.uniform2f(u.nf, n, f); gl.uniform2f(u.tanH, tx, ty); };
    const T = ['tiefe', F.tz], hdr = !!(F.hdr && F.ausL), bildNr = hdr && VF.taa && VF.taa.an ? VF.taa.n : 0;
    // 1. Verdeckung, 2. Spiegelung (halbe Aufloesung), je zweimal weich.
    const aoRad = (VF.gel || VF.frei || (VF.flaeche && VF.flaeche.echt) ? 2.15 : 1.75) * TRACK_UNITS_PER_CM;
    vfFotoZug(gl, F, F.ao, F.A1, F.hw, F.hh, [T], (u) => { allg(u); gl.uniform2f(u.px, 1 / F.W, 1 / F.H); gl.uniform1f(u.rad, aoRad); gl.uniform1f(u.fpx, fpx); gl.uniform1f(u.bildNr, bildNr); });
    // v2.0.14: Autos spiegeln sich als eigenes Bild (60p-spiegelbild.js). Die Suche im Bild laeuft nur noch, wenn die Fahrbahn nass ist (Baeume, Banden, Lichter
    // im Wasser) oder das Spiegelbild aus ist, und mit festem Muster: ein je Bild neues Muster liess die Flecken zucken.
    const b = K.blick, nassJ = vfRegenStaerke(), spb = !VF.spbKaputt && !VF.spbAus, suche = !spb || nassJ > 0.03, taaAn = !!(hdr && F.T && VF.taa && VF.taa.an);
    if (suche) vfFotoZug(gl, F, F.ssr, F.R1, F.qw, F.qh, [T, ['szene', F.S.tex]], (u) => { allg(u); gl.uniform3f(u.oben, b[4], b[5], b[6]); gl.uniform1f(u.bildNr, 0); gl.uniform2f(u.jit, taaAn ? VF.taa.jit[0] / F.W : 0, taaAn ? VF.taa.jit[1] / F.H : 0); const n = hdr ? nassJ : 1; gl.uniform2f(u.weit, hdr ? 5 + 90 * n : 1e5, hdr ? 17 + 500 * n : 2e5); vfSpbKugeln(gl, u, b, true); });
    // v1.7.116: die Spiegelung zweimal (ohne die Tiefenunschaerfe fiel ihr Treffer/Fehltreffer-Rauschen auf).
    // v1.7.124: die Spiegelung dreimal und breiter (matter, "reflections should be a bit blurred").
    // v1.8.12: Spiegelung + Weichzeichner in Viertelaufloesung (Schritte halbiert, gleiche Breite im Bild).
    for (const [A, B, d, bw, bh] of [[F.A1, F.A2, 1.5, F.hw, F.hh]].concat(suche ? VF_FOTO_SSR_WEICH.map((w) => [F.R1, F.R2, w * 0.5, F.qw, F.qh]) : [])) {
      vfFotoZug(gl, F, F.weich, B, bw, bh, [T, ['tx', A.tex]], (u) => { allg(u); gl.uniform2f(u.dir, d / bw, 0); });
      vfFotoZug(gl, F, F.weich, A, bw, bh, [T, ['tx', B.tex]], (u) => { allg(u); gl.uniform2f(u.dir, 0, d / bh); });
    }
    // 3. Zusammensetzen in C.
    vfFotoZug(gl, F, hdr ? F.mischL : F.misch, F.C, F.W, F.H, [['szene', F.S.tex], ['ao', F.A1.tex], ['refl', F.R1.tex]].concat(hdr ? [] : [['spiegel', VF.spb && VF.spb.an ? VF.spb.C.tex : null]]), (u) => { gl.uniform1f(u.aoK, hdr ? 0.78 : 0.90); gl.uniform1f(u.reflAn, suche ? 1 : 0); if (!hdr) vfSpbSetzen(gl, u, K, w, h, true); });
    // 3b. Zeitliche Kantenglaettung (60o-kamera.js): aus der kleineren, versetzten Szene wird das volle Bild.
    const taa = !!(hdr && F.T && VF.taa && VF.taa.an);
    if (taa) vfTaaMalen(gl, F, K);
    // 4. Lichthof (Viertelaufloesung): Licht ueber Weiss, zweimal breit verwischt (H1 <-> H2).
    vfFotoZug(gl, F, hdr ? F.hellL : F.hell, F.H1, F.qw, F.qh, [['bild', F.C.tex]], (u) => { gl.uniform2f(u.px, 1 / F.qw, 1 / F.qh); });
    for (const s2 of [1, 2.5]) {
      vfFotoZug(gl, F, F.streu, F.H2, F.qw, F.qh, [['tx', F.H1.tex]], (u) => { gl.uniform2f(u.dir, s2 / F.qw, 0); });
      vfFotoZug(gl, F, F.streu, F.H1, F.qw, F.qh, [['tx', F.H2.tex]], (u) => { gl.uniform2f(u.dir, 0, s2 / F.qh); });
    }
    if (VF.fotoDebug) {
      const dbg = VF.fotoDebug, t = { s: F.S.tex, a: F.S.tex, t: F.S.tex, o: F.A1.tex, r: F.R1.tex, c: F.C.tex, h: F.H1.tex, v: F.T ? F.T[F.ti].tex : null }[dbg] || F.C.tex;
      vfFotoZug(gl, F, F.zeig, null, w, h, [T, ['tx', t]], (u) => { allg(u); gl.uniform1f(u.art, dbg === 'a' ? 1 : dbg === 't' ? 2 : hdr && dbg !== 'o' ? -1 : 0); });
      zurueck();
      return;
    }
    // 5. Ausgabe.
    if (hdr) {
      vfFotoZug(gl, F, F.ausL, null, w, h, [['bild', taa ? F.T[F.ti].tex : F.C.tex], ['hof', F.H1.tex], ['spiegel', VF.spb && VF.spb.an ? VF.spb.C.tex : null]], (u) => {
        vfSpbSetzen(gl, u, K, w, h, false);
        gl.uniform1f(u.hofK, VF_KAMERA.hof); gl.uniform2f(u.px, 1 / w, 1 / h); gl.uniform1f(u.gestaucht, taa ? 1 : 0); gl.uniform1f(u.scharf, taa ? VF_KAMERA.scharf : VF_KAMERA.scharf * 0.45);
        gl.uniform1f(u.asp, w / Math.max(1, h)); gl.uniform1f(u.zeit, (performance.now() / 1000) % 100); gl.uniform1f(u.korn, VF_KAMERA.korn);
        gl.uniform1f(u.vign, VF_KAMERA.vignette); gl.uniform1f(u.bel, (VF.belKam || 1) * vfBlitzLicht());   // v2.1.9: Blitz (80k)
      });
      zurueck();
      return;
    }
    vfFotoZug(gl, F, F.aus, null, w, h, [['bild', F.C.tex], ['hof', F.H1.tex]], (u) => {
      gl.uniform1f(u.hofK, VF_FOTO_HOF);
      if (u.px) gl.uniform2f(u.px, 1 / Math.max(1, F.W), 1 / Math.max(1, F.H));
      gl.uniform1f(u.asp, w / Math.max(1, h)); gl.uniform1f(u.zeit, (performance.now() / 1000) % 100);
      gl.uniform1f(u.korn, 0.002); gl.uniform1f(u.saum, 0.0);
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
