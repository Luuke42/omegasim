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
    const p = gl.createProgram();
    gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, 'attribute vec2 a; varying vec2 vuv; void main(){ vuv = a * 0.5 + 0.5; gl_Position = vec4(a, 0.0, 1.0); }'));
    gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, vfFotoKopf(gl) + 'precision highp float; varying vec2 vuv;' + frag));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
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
    F.ao = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform vec2 px; uniform float rad; uniform float fpx;'
      + 'void main(){ float d0 = texture2D(tiefe, vuv).r; if (d0 > 0.99999) { gl_FragColor = vec4(1.0); return; }'
      + ' vec3 P = ort(vuv);'
      + ' vec3 pr = ort(vuv + vec2(px.x, 0.0)), pl = ort(vuv - vec2(px.x, 0.0)), pu = ort(vuv + vec2(0.0, px.y)), pd = ort(vuv - vec2(0.0, px.y));'
      + ' vec3 dx = abs(pr.z - P.z) < abs(P.z - pl.z) ? pr - P : P - pl; vec3 dy = abs(pu.z - P.z) < abs(P.z - pd.z) ? pu - P : P - pd;'
      + ' vec3 N = normalize(cross(dx, dy)); if (dot(N, P) > 0.0) N = -N;'
      + ' float rpx = min(rad * fpx / -P.z, 90.0); float w = ign(gl_FragCoord.xy) * 6.2832; float j = ign(gl_FragCoord.yx + 7.0); float s = 0.0;'
      // v1.8.220 (Leistung): 7 statt 10 IGN-gedrehte Spiralproben vor dem Tiefen-Weichzeichner (-30 % AO-Texturzugriffe bei gleicher Qualitaet)
      + ' for (int i = 0; i < 7; i++) { float fi = float(i); float r = (fi + j) * 0.142857; float an = w + fi * 2.39996;'
      + '  vec3 v = ort(vuv + vec2(cos(an), sin(an)) * r * rpx * px) - P; float vv = dot(v, v);'
      + '  s += max(dot(v, N) * inversesqrt(vv + 1e-6) - 0.11, 0.0) * max(1.0 - vv / (rad * rad * 1.6), 0.0); }'
      + ' gl_FragColor = vec4(vec3(clamp(1.0 - s * 0.29286, 0.0, 1.0)), 1.0); }');
    // Spiegelungen (Viertelaufloesung): Strahl im Blickraum an der Senkrechten (alle spiegelnden Flaechen sind waagerecht).
    F.ssr = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D szene; uniform vec3 oben;'
      + 'vec2 proj(vec3 q){ return (q.xy / (-q.z) / tanH) * 0.5 + 0.5; }'
      + 'void main(){ float m = 1.0 - texture2D(szene, vuv).a; if (m < 0.01) { gl_FragColor = vec4(0.0); return; }'
      + ' vec3 P = ort(vuv); vec3 V = normalize(P); vec3 R = reflect(V, oben);'
      // v1.8.197: Mikrofacetten-Fresnel fuer Satin-Kunststoff (Foto 21657.jpg: rote Karosserie und Ruecklichter spiegeln sich
      // auch bei Verfolgerwinkel weich und senkrecht gestreckt im schwarzen ABS, ohne bei flachem Blick zum Spiegel zu werden).
      + ' float c = max(dot(-V, oben), 0.0); float fr = 0.16 + 0.72 * pow(1.0 - c, 3.0);'
      + ' float zP = -P.z, st = zP * 0.014 * (0.75 + 0.5 * ign(gl_FragCoord.xy)), t = 0.0; vec2 tr = vec2(-1.0); float vor = 0.0;'
      + ' for (int i = 0; i < 20; i++) { vor = t; t += st; st *= 1.185; vec3 Q = P + R * t; if (-Q.z < nf.x) break;'
      + '  vec2 uv = proj(Q); if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) break;'
      + '  float dz = -Q.z - tz(uv); if (dz > 0.0 && dz < max(st * 2.6, zP * 0.024)) { tr = vec2(vor, t); break; } }'
      + ' if (tr.x < 0.0) { gl_FragColor = vec4(0.0); return; }'
      + ' float a = tr.x, b = tr.y; for (int k = 0; k < 4; k++) { float mi = 0.5 * (a + b); vec3 M = P + R * mi; if (-M.z - tz(proj(M)) > 0.0) b = mi; else a = mi; }'
      + ' tr = proj(P + R * b);'
      + ' vec2 e = smoothstep(vec2(0.0), vec2(0.08), tr) * smoothstep(vec2(0.0), vec2(0.08), 1.0 - tr);'
      + ' float st2 = clamp(m, 0.0, 1.0) * fr * e.x * e.y * (1.0 - smoothstep(0.72, 1.0, length(tr - vuv) * 1.25));'
      // v1.8.220 (Leistung): 4 Kegelproben vor dem 3x2 Tiefen-Weichzeichner (-36 % SSR-Texturzugriffe, gleiches Satin-Spiegelbild).
      + ' float br = min(' + VF_FOTO_SSR_KEGEL[0].toFixed(4) + ' + length(tr - vuv) * ' + VF_FOTO_SSR_KEGEL[1].toFixed(3) + ', ' + VF_FOTO_SSR_KEGEL[2].toFixed(3) + ');'
      + ' float wk = ign(gl_FragCoord.xy) * 6.2832; vec3 sc = vec3(0.0);'
      + ' for (int k = 0; k < 4; k++) { float fk = float(k); float an = wk + fk * 2.39996; float rr = sqrt((fk + 0.5) * 0.25);'
      + '  sc += TX(szene, clamp(tr + vec2(cos(an) * 0.85, sin(an) * 1.85) * rr * br, vec2(0.001), vec2(0.999))).rgb; }'
      + ' gl_FragColor = vec4(sc * 0.25, st2 * ' + VF_FOTO_SSR_STAERKE.toFixed(2) + '); }');
    // Weichzeichnen (getrennt waagerecht/senkrecht), mit Tiefe als Kante: v1.8.197 ausgerollt (5 statt 9 Taps, ohne exp()).
    F.weich = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D tx; uniform vec2 dir;'
      + 'void main(){ float z0 = tz(vuv), iz = 1.0 / max(z0 * 0.03, 1e-4); vec4 s = texture2D(tx, vuv) * 0.28; float g = 0.28;'
      + ' vec2 o1 = dir * 1.38, o2 = dir * 3.25;'
      + ' float w1a = 0.25 / (1.0 + abs(tz(vuv + o1) - z0) * iz), w1b = 0.25 / (1.0 + abs(tz(vuv - o1) - z0) * iz);'
      + ' float w2a = 0.11 / (1.0 + abs(tz(vuv + o2) - z0) * iz), w2b = 0.11 / (1.0 + abs(tz(vuv - o2) - z0) * iz);'
      + ' s += TX(tx, vuv + o1) * w1a + TX(tx, vuv - o1) * w1b + TX(tx, vuv + o2) * w2a + TX(tx, vuv - o2) * w2b;'
      + ' g += w1a + w1b + w2a + w2b; gl_FragColor = s / g; }');
    // Zusammensetzen (volle Pufferaufloesung): Verdeckung + physikalisch addierte Satin-Spiegelung (erhaelt LED-Lichtflecken darunter).
    F.misch = vfFotoProg(gl, 'uniform sampler2D szene; uniform sampler2D ao; uniform sampler2D refl; uniform float aoK;'
      + 'void main(){ vec3 c = texture2D(szene, vuv).rgb; float o = texture2D(ao, vuv).r; c *= mix(1.0, o, aoK);'
      + ' vec4 r = texture2D(refl, vuv); float ra = clamp(r.a, 0.0, 0.56);'
      + ' c = c * (1.0 - ra * 0.42) + r.rgb * mix(1.0, o, aoK * 0.35) * ra; gl_FragColor = vec4(c, 1.0); }');
    // v1.7.116: Lichthof. hell: Licht ueber Weiss auf Viertelaufloesung (4 Proben), streu: breite Gauss-Unschaerfe.
    F.hell = vfFotoProg(gl, 'uniform sampler2D bild; uniform vec2 px;'
      + 'vec3 ueber(vec2 uv){ vec3 c = texture2D(bild, uv).rgb; return max(c - vec3(1.0), vec3(0.0)) + max(c - vec3(0.92), vec3(0.0)) * 0.6; }'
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
      + 'uniform float asp; uniform float zeit; uniform float korn; uniform float saum;'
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
      + ' vec3 c = saum > 1e-5 ? vec3(fxaa(vuv + ca).r, fxaa(vuv).g, fxaa(vuv - ca).b) : fxaa(vuv);'
      + ' c += texture2D(hof, vuv).rgb * hofK;'
      // Spitzlicht wie ein Sensor: ueber 1 laeuft die Farbe ins Weisse, statt je Kanal hart abgeschnitten zu werden.
      + ' float m = max(max(c.r, c.g), c.b); if (m > 1.0) c = mix(c / m, vec3(1.0), clamp((m - 1.0) * 0.6, 0.0, 1.0));'
      + ' float v = length(d * vec2(asp, 1.0)) / length(vec2(asp, 1.0) * 0.5); c *= 1.0 - 0.22 * pow(v, 2.4);'
      + ' float l = dot(c, vec3(0.2126, 0.7152, 0.0722)); float g = h12(gl_FragCoord.xy + vec2(zeit * 37.0, zeit * 91.0)) - 0.5;'
      + ' c += g * korn * (1.0 - 0.6 * l); gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0); }');
    // Pruefansicht (VF.fotoDebug): eine Zwischenstufe direkt zeigen ('a' = Alpha, 't' = Tiefe).
    F.zeig = vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D tx; uniform float art;'
      + 'void main(){ vec4 c = texture2D(tx, vuv); if (art > 1.5) c = vec4(vec3(fract(tz(vuv) / 50.0)), 1.0); else if (art > 0.5) c = vec4(vec3(c.a), 1.0); gl_FragColor = vec4(c.rgb, 1.0); }');
    // Maske der spiegelnden Flaechen: nur Alpha (1 - Spiegelstaerke), Glanz der Textur im Alphakanal.
    {
      const p = gl.createProgram();
      gl.attachShader(p, vfShader(gl, gl.VERTEX_SHADER, 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; varying vec2 vuv; void main(){ vuv = uv; gl_Position = m * vec4(p, 1.0); }'));
      gl.attachShader(p, vfShader(gl, gl.FRAGMENT_SHADER, 'precision mediump float; varying vec2 vuv; uniform sampler2D tx; uniform float g;'
        + 'void main(){ float a = vuv.y < -0.5 ? 1.0 : texture2D(tx, vuv).a; gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0 - clamp(g * a, 0.0, 1.0)); }'));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      F.maske = { p, m: gl.getUniformLocation(p, 'm'), tx: gl.getUniformLocation(p, 'tx'), g: gl.getUniformLocation(p, 'g'),
        ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), f16: new Float32Array(16) };
    }
    return F;
  }
  // v1.7.116: Halbfloat-Farbpuffer, wenn der Treiber darin zeichnen und linear filtern kann (sonst 0: wie bisher 8 Bit).
  // Nicht auf Touch-Geraeten (Speicher und Bandbreite).
  function vfFotoHdrTyp(gl) {
    if (navigator.maxTouchPoints > 0 || VF.fotoOhneHdr) return 0;
    const hf = gl.getExtension('OES_texture_half_float');
    if (!hf || !gl.getExtension('OES_texture_half_float_linear')) return 0;
    gl.getExtension('EXT_color_buffer_half_float');
    return hf.HALF_FLOAT_OES;
  }
  function vfFotoTex(gl, w, h, tiefe, typ) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (tiefe) gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT, w, h, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, typ || gl.UNSIGNED_BYTE, null);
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
    if (F.w !== w || F.h !== h) {
      const k = vfFotoFaktor(w, h, navigator.maxTouchPoints > 0), max = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 4096;
      const W = Math.min(max, Math.round(w * k)), H = Math.min(max, Math.round(h * k)), hw = Math.max(1, W >> 1), hh = Math.max(1, H >> 1);
      const qw = Math.max(1, W >> 2), qh = Math.max(1, H >> 2);
      const weg = () => {
        [F.tz, F.S && F.S.tex, F.C && F.C.tex, F.A1 && F.A1.tex, F.A2 && F.A2.tex, F.R1 && F.R1.tex, F.R2 && F.R2.tex, F.H1 && F.H1.tex, F.H2 && F.H2.tex].forEach((x) => { if (x) gl.deleteTexture(x); });
        [F.S, F.C, F.A1, F.A2, F.R1, F.R2, F.H1, F.H2].forEach((x) => { if (x) gl.deleteFramebuffer(x.fb); });
        F.tz = F.S = F.C = F.A1 = F.A2 = F.R1 = F.R2 = F.H1 = F.H2 = null;
      };
      const baue = (typ) => {
        F.tz = vfFotoTex(gl, W, H, true);
        F.S = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ), F.tz);
        F.C = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ));
        F.A1 = vfFotoFb(gl, vfFotoTex(gl, hw, hh)); F.A2 = vfFotoFb(gl, vfFotoTex(gl, hw, hh));
        F.R1 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ)); F.R2 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ));   // v1.8.12: Viertelaufloesung
        F.H1 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ)); F.H2 = vfFotoFb(gl, vfFotoTex(gl, qw, qh, false, typ));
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
      F.w = w; F.h = h; F.W = W; F.H = H; F.hw = hw; F.hh = hh; F.qw = qw; F.qh = qh;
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
    gl.enableVertexAttribArray(M.ap); gl.enableVertexAttribArray(M.auv);
    const zeichne = (pu, tx, g, o1, o2) => {
      if (!pu || g <= 0) return;
      gl.polygonOffset(o1, o2);
      gl.uniform1f(M.g, g);
      gl.bindTexture(gl.TEXTURE_2D, tx);
      gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
      gl.vertexAttribPointer(M.ap, 3, gl.FLOAT, false, 32, 0);
      gl.vertexAttribPointer(M.auv, 2, gl.FLOAT, false, 32, 12);
      gl.drawArrays(gl.TRIANGLES, 0, pu.n);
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
    gl.disableVertexAttribArray(M.ap); gl.disableVertexAttribArray(M.auv);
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
    gl.bindBuffer(gl.ARRAY_BUFFER, F.quad);
    gl.enableVertexAttribArray(P.a);
    gl.vertexAttribPointer(P.a, 2, gl.FLOAT, false, 8, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 6);
    gl.disableVertexAttribArray(P.a);
  }
  // Nach der Szene (in F.S): alle Durchgaenge, Ausgabe auf die Leinwand w x h.
  function vfFotoNach(gl, F, w, h) {
    const K = VF.fotoKam;
    if (!K) return;
    // Zustand der Szene merken und am Ende genau so zurueck (die Szene laeuft ohne Rueckseiten-Weglassen).
    const war = { tiefe: gl.isEnabled(gl.DEPTH_TEST), cull: gl.isEnabled(gl.CULL_FACE), blend: gl.isEnabled(gl.BLEND) };
    const zurueck = () => {
      for (let i = 2; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
      if (war.tiefe) gl.enable(gl.DEPTH_TEST); if (war.cull) gl.enable(gl.CULL_FACE); if (war.blend) gl.enable(gl.BLEND);
      gl.viewport(0, 0, w, h);
    };
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.disable(gl.SCISSOR_TEST);
    const n = K.nah, f = K.fern, ty = Math.tan(K.fov * Math.PI / 360), tx = ty * F.W / F.H;
    const fpx = F.H / 2 / ty;
    const allg = (u) => { gl.uniform2f(u.nf, n, f); gl.uniform2f(u.tanH, tx, ty); };
    const T = ['tiefe', F.tz];
    // 1. Verdeckung, 2. Spiegelung (halbe Aufloesung), je zweimal weich.
    vfFotoZug(gl, F, F.ao, F.A1, F.hw, F.hh, [T], (u) => { allg(u); gl.uniform2f(u.px, 1 / F.W, 1 / F.H); gl.uniform1f(u.rad, 1.6 * TRACK_UNITS_PER_CM); gl.uniform1f(u.fpx, fpx); });
    const b = K.blick;
    vfFotoZug(gl, F, F.ssr, F.R1, F.qw, F.qh, [T, ['szene', F.S.tex]], (u) => { allg(u); gl.uniform3f(u.oben, b[4], b[5], b[6]); });
    // v1.7.116: die Spiegelung zweimal (ohne die Tiefenunschaerfe fiel ihr Treffer/Fehltreffer-Rauschen auf).
    // v1.7.124: die Spiegelung dreimal und breiter (matter, "reflections should be a bit blurred").
    // v1.8.12: Spiegelung + Weichzeichner in Viertelaufloesung (Schritte halbiert, gleiche Breite im Bild).
    for (const [A, B, d, bw, bh] of [[F.A1, F.A2, 1.5, F.hw, F.hh]].concat(VF_FOTO_SSR_WEICH.map((w) => [F.R1, F.R2, w * 0.5, F.qw, F.qh]))) {
      vfFotoZug(gl, F, F.weich, B, bw, bh, [T, ['tx', A.tex]], (u) => { allg(u); gl.uniform2f(u.dir, d / bw, 0); });
      vfFotoZug(gl, F, F.weich, A, bw, bh, [T, ['tx', B.tex]], (u) => { allg(u); gl.uniform2f(u.dir, 0, d / bh); });
    }
    // 3. Zusammensetzen in C.
    vfFotoZug(gl, F, F.misch, F.C, F.W, F.H, [['szene', F.S.tex], ['ao', F.A1.tex], ['refl', F.R1.tex]], (u) => { gl.uniform1f(u.aoK, 0.85); });
    // 4. Lichthof (Viertelaufloesung): Licht ueber Weiss, zweimal breit verwischt (H1 <-> H2).
    vfFotoZug(gl, F, F.hell, F.H1, F.qw, F.qh, [['bild', F.C.tex]], (u) => { gl.uniform2f(u.px, 1 / F.qw, 1 / F.qh); });
    for (const s2 of [1, 2.5]) {
      vfFotoZug(gl, F, F.streu, F.H2, F.qw, F.qh, [['tx', F.H1.tex]], (u) => { gl.uniform2f(u.dir, s2 / F.qw, 0); });
      vfFotoZug(gl, F, F.streu, F.H1, F.qw, F.qh, [['tx', F.H2.tex]], (u) => { gl.uniform2f(u.dir, 0, s2 / F.qh); });
    }
    if (VF.fotoDebug) {
      const dbg = VF.fotoDebug, t = { s: F.S.tex, a: F.S.tex, t: F.S.tex, o: F.A1.tex, r: F.R1.tex, c: F.C.tex, h: F.H1.tex }[dbg] || F.C.tex;
      vfFotoZug(gl, F, F.zeig, null, w, h, [T, ['tx', t]], (u) => { allg(u); gl.uniform1f(u.art, dbg === 'a' ? 1 : dbg === 't' ? 2 : 0); });
      zurueck();
      return;
    }
    // 5. Ausgabe.
    vfFotoZug(gl, F, F.aus, null, w, h, [['bild', F.C.tex], ['hof', F.H1.tex]], (u) => {
      gl.uniform1f(u.hofK, VF_FOTO_HOF);
      if (u.px) gl.uniform2f(u.px, 1 / Math.max(1, F.W), 1 / Math.max(1, F.H));
      gl.uniform1f(u.asp, w / Math.max(1, h)); gl.uniform1f(u.zeit, (performance.now() / 1000) % 100);
      gl.uniform1f(u.korn, 0.002); gl.uniform1f(u.saum, 0.0);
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
