  // ==== LEICHTE WERKSTOFFE (Quality und Performance): DASSELBE LICHT WIE ULTRA, MIT EINEM BRUCHTEIL DER RECHNUNG ====
  // BESTELLT (23.12.2026): "Danach probier, die Grafik der anderen modi (performance, quality) auf etwas zu verbessern, ohne dass dabei fps einbrechen."
  //
  // Seit v2.0.8 rechnet Ultra mit einem gemeinsamen Licht (60q-ultra-werkstoff.js): Sonne, Himmel, Dunst, Tonwertkurve, gebackene Kacheln, Fotobaeume. Hier
  // stehen die Fassungen fuer die anderen beiden Stufen. VF.u3S: 3 Ultra, 2 Quality, 1 Performance; die Bauer in 60q bis 60u fragen vfU3Leicht() und nehmen
  // dann diese Texte. Gespart wird, wo man es nicht sieht:
  //  - Tonwertkurve als Bruch statt log2 und pow (Fehler hoechstens 0,007), Dunst mit einer Exponentialfunktion;
  //  - Schatten, Dunkel unter dem Wagen und Lampen rechnet der Boden nur dort, wo ein Auto in der Naehe steht (vfU3NahGlsl, auch in Ultra);
  //  - der Schatten der Autos liegt weichgezeichnet in einer eigenen kleinen Karte: ein Zugriff statt acht, ohne Rauschen (vfU3SchattenWeich);
  //  - 3 bis 6 Texturzugriffe je Bildpunkt statt 13 bis 19;
  //  - der Himmel kommt nach dem Boden und nur dorthin, wo noch nichts steht (vfU3HimmelSpaet, auch in Ultra).
  const VF_U3_L = {
    3: { aniso: 16 },
    2: { aniso: 4, sicht: 30, je: 0.55 },
    1: { aniso: 2, sicht: 0, je: 0 },
  };
  function vfU3Stufe() { return VF.u3S || 3; }
  function vfU3Leicht() { return vfU3Stufe() < 3; }
  function vfU3StufeSetzen() { VF.u3S = VF.ultra ? 3 : vfGrafikQual() ? 2 : 1; }
  // Rechnet der Boden Schatten und Lampen der Autos selbst (vfU3AutosGlsl)? Dann keine Flecken darueber.
  function vfU3BodenDa() { return !!(VF.u3 && ((VF.u3P && (VF.flaeche || (VF.rallye && VF.rallye.res && VF.rallye.res.prog.u3) || (VF.autobahn && VF.autobahn.res && VF.autobahn.res.u3Prog))) || (VF.flaeche && VF.flaeche.openWorld && VF.ow && VF.ow.terrProg && VF.ow.terrProg.u3))); }
  // Scheinwerfer auf Boden, Baeumen und Autos: in den leichten Stufen nur abends und nachts uebersetzt (die Tageszeit steht fuer die ganze Fahrt fest).
  function vfU3Dunkel() { const id = vfTz().id; return id === 'nacht' || id === 'abend'; }

  // Dunst: Naeherung von 1 - exp(-x hoch 1,15) (Fehler hoechstens 0,005).
  const VF_U3_DUNST_L = '1.0 - exp2(-x * (0.83377 + 3.51598 * x) / (1.0 + 1.97511 * x))';
  // Grundtexte. Tonwertkurve: Naeherung von kamera() (60o-kamera.js) samt Belichtung und Saettigung, die Umkehrung ist genau (quadratische Gleichung).
  function vfU3GlslL(gl) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    const lUbo = vfGl2UboAktiv(g)
      ? vfGl2LichtUboGlsl(g)
      : 'uniform vec3 sonF; uniform vec3 himF; uniform vec3 horF; uniform vec3 dunF; uniform float dunstK; uniform vec3 uSonD_; uniform float uZeitG; uniform float uNassG; uniform float uWolkeG; uniform float uNebelH; uniform float uBlitz; uniform float uWind; uniform float uBodenH; uniform float uCine; #define SONNE uSonD_\n';
    return lUbo
      + 'vec3 kamera(vec3 c){ c = mat3(1.836604, 0.092275, 0.092380, 0.170986, 1.915062, 0.170986, 0.172708, 0.172582, 1.916532) * max(c, vec3(0.0)); c = c * (5.02351 * c + 3.18155) / (c * (4.88748 * c + 6.00079) + 1.0);'
      + ' return clamp(mat3(1.413428, -0.111308, -0.111401, -0.276903, 1.247971, -0.276966, -0.136698, -0.136617, 1.388425) * c, 0.0, 1.0); }'
      + 'vec3 raus(vec3 c){ return kamera(c); }'
      + 'vec3 lin(vec3 c){ return c * (c * (c * 0.305306 + 0.682171) + 0.012523); }'
      + (vfU3Raum() ? 'vec3 dunst(vec3 c, vec3 r, float w){ return c; }' : 'vec3 dunst(vec3 c, vec3 r, float w){ float x = w * dunstK, s = max(dot(r.xz, normalize(SONNE.xz + vec2(1e-5))), 0.0); return mix(c, mix(horF, dunF, s * s * 0.8), ' + VF_U3_DUNST_L + '); }')
      + 'vec3 vonBild(vec3 d){ d = min(d, vec3(0.97)); vec3 a = 5.02351 - 4.88748 * d, b = 3.18155 - 6.00079 * d; return (sqrt(b * b + 4.0 * a * d) - b) / (4.36 * a); }';
  }
  // Dieselbe Naeherung fuer einen Grauwert (Selbsttest).
  function vfU3GrauL(x) { const c = Math.max(0, x) * VF_KAMERA.ev; return Math.max(0, Math.min(1, c * (5.02351 * c + 3.18155) / (c * (4.88748 * c + 6.00079) + 1))); }
  // Bodenkarte mit einem Zugriff: nah oder weit, nicht beides. Im Zimmer steht nichts darin, was man sieht (vier Topfpflanzen in den Ecken).
  function vfU3KarteGlslL() {
    if (vfU3Raum()) return 'float klB; vec3 karte(vec3 p, float h){ klB = 0.0; return vec3(1.0, 1.0, 0.0); }';
    return 'uniform sampler2D sbTx; uniform vec4 sbB; uniform vec4 sbF; uniform float sbAn; float klB;'
      + 'vec3 karte(vec3 p, float h){ vec2 q = p.xz - vec2(0.388888, 0.277777) * h, a = (q - sbB.xy) * sbB.zw, b = (q - sbF.xy) * sbF.zw, r = abs(a - 0.5), s = abs(b - 0.5);'
      + ' vec2 u = max(r.x, r.y) < 0.49 ? vec2(a.x * 0.5, a.y) : vec2(0.5 + clamp(b.x, 0.001, 0.999) * 0.5, b.y); vec4 c = mix(vec4(1.0, 1.0, 0.0, 0.0), texture2D(sbTx, u), sbAn * (1.0 - smoothstep(0.44, 0.49, max(s.x, s.y)))); klB = c.a; return c.rgb; }';
  }

  // ---- Autos auf dem Boden ----
  // Abstand (zum Quadrat) des Bodenpunkts zur naechsten Wagenmitte, acht Autos mit wenigen Vektorbefehlen. nR: ab hier kein Schatten mehr.
  // eng: dasselbe fuer die leichten Stufen (dort laeuft der Schatten schon vorher auf null aus); lampe: ab hier wirft (in Ultra) kein Auto mehr Licht auf den Boden.
  const VF_U3_NAH = { n: 8, r2: 60, eng: 42, lampe: 175 };
  function vfU3NahGlsl() {
    return 'uniform vec4 nX[2]; uniform vec4 nZ[2]; uniform float nR; float nah2(vec2 p){ vec4 a = p.x - nX[0], b = p.y - nZ[0], c = p.x - nX[1], d = p.y - nZ[1]; a = min(a * a + b * b, c * c + d * d); a.xy = min(a.xy, a.zw); return min(a.x, a.y); }';
  }
  // Fuer vfU3AutosSammeln: Orte aller Autos (nach Abstand sortiert) fuer nah2(). Fliegt etwas, liegt der Schatten weit weg: ueberall rechnen.
  function vfU3NahSetzen(A, alle) {
    const X = A.nX || (A.nX = new Float32Array(8)), Z = A.nZ || (A.nZ = new Float32Array(8));
    for (let i = 0; i < 8; i++) { const o = alle[i]; X[i] = o ? o.c.x : 1e5; Z[i] = o ? o.c.y : 1e5; }
    A.nR = VF.flieger || VF.hubschrauber ? 1e12 : vfU3Leicht() && !VF.rallye ? VF_U3_NAH.eng : VF_U3_NAH.r2;   // Rallye: im Sprung liegt der Schatten weiter weg
  }
  function vfU3NahUniform(gl, u, A) {
    if (!u.nX) return;
    if (!A) { if (!vfU3NahUniform.leer) vfU3NahUniform.leer = new Float32Array(8).fill(1e5); gl.uniform4fv(u.nX, vfU3NahUniform.leer); gl.uniform4fv(u.nZ, vfU3NahUniform.leer); gl.uniform1f(u.nR, -1); return; }
    gl.uniform4fv(u.nX, A.nX); gl.uniform4fv(u.nZ, A.nZ); gl.uniform1f(u.nR, A.nR);
  }
  // autos(): Himmel, den der Wagenkasten verdeckt (wie in Ultra), und der Schatten der Sonne: in Quality aus der weichen Karte, sonst als weicher Kasten,
  // der entlang der Sonne verschoben ist (halbe Wagenhoehe).
  function vfU3AutosGlslL(S, lod) {
    const m = VF_U3_AUTOS.autos, ox = (-0.388888 * 0.95).toFixed(4), oz = (-0.277777 * 0.95).toFixed(4);
    return 'uniform vec4 au[' + m + ']; uniform float auY[' + m + ']; uniform float auN; uniform vec2 auM;' + (S > 1 ? 'uniform sampler2D schw; uniform float schatt;' : '')
      + 'void autos(vec3 p, inout float ao, inout float so){ float g = 1.0; for (int i = 0; i < ' + m + '; i++) { vec2 d = p.xz - au[i].xy; if (float(i) < auN && dot(d, d) < nR) { vec2 l = vec2(d.x * au[i].w + d.y * au[i].z, d.x * au[i].z - d.y * au[i].w), a = abs(l), q = a - auM;'
      + '  float e = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0), hy = 1.0 - smoothstep(0.65, 1.9, abs(p.y - auY[i])), k = e < 0.0 ? 0.82 + 0.16 * (1.0 - smoothstep(-0.72, 0.0, e)) : max(0.76 * exp2(-3.10 * e) + 0.14 * exp2(-1.04 * e) - 0.02, 0.0);'
      + '  vec2 tp = (a - vec2(auM.x * 0.86, auM.y * 0.62)) / vec2(max(auM.x * 0.28, 0.15), max(auM.y * 0.22, 0.20)); k = max(k, 0.88 * exp2(-dot(tp, tp) * 2.38)); ao *= 1.0 - k * hy;'
      + '  vec2 o = vec2(' + ox + ' * au[i].w + ' + oz + ' * au[i].z, ' + ox + ' * au[i].z - ' + oz + ' * au[i].w); q = abs(l - o) - auM - abs(o) * 0.8; g *= 1.0 - hy * (1.0 - smoothstep(-0.55, 0.30, length(max(q, 0.0)) + min(max(q.x, q.y), 0.0))); } }'
      + (S > 1 ? ' if (schatt > 0.5) { vec2 w = ' + (lod ? 'texture2DLodEXT(schw, vsp.xy, 0.0)' : 'texture2D(schw, vsp.xy)') + '.rg; g = 1.0 - w.r * smoothstep(-0.055, -0.025, vsp.z - w.g / max(w.r, 0.004)); }' : '') + ' so *= g; }';
  }
  // Weicher Schatten: aus der Schattenkarte (Tiefe von der Sonne aus) wird je Auto ein kleiner Ausschnitt "hier wirft etwas Schatten" (r) samt dessen Tiefe
  // (g = r mal Tiefe) und zweimal weichgezeichnet. Der Boden braucht dann einen Zugriff. Die Tiefe haelt Bruecken frei, unter denen ein Auto faehrt.
  function vfU3SchattenWeich(gl) {
    const S = VF.schatte, B = S && S.belegt;
    if (!B || !VF.u3 || vfU3Stufe() !== 2 || S.weichAus) return;
    const n = S.size;
    let W = S.weich;
    if (!W) {
      try {
        const g = [0, 1, 2, 3].map((i) => Math.exp(-i * i / 3.6)), s = g[0] + 2 * (g[1] + g[2] + g[3]), vs = 'attribute vec2 p; uniform float n; varying vec2 uv; void main(){ uv = p / n; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }';
        const mach = (kopf, hol) => vfU3Prog(gl, vs, 'varying vec2 uv; uniform sampler2D tx; uniform vec2 e;' + kopf + 'void main(){ vec2 s = vec2(0.0);' + [-3, -2, -1, 0, 1, 2, 3].map((i) => ' s += ' + hol + '(uv + e * ' + i.toFixed(1) + ') * ' + (g[Math.abs(i)] / s).toFixed(5) + ';').join('') + ' gl_FragColor = vec4(s, 0.0, 1.0); }');
        W = { n: 0, voll: true, r: new Int32Array(96), ecken: new Float32Array(24 * 12), b: gl.createBuffer(),
          P: [mach(S.hwDepth
            ? 'vec2 hol(vec2 u){ float d = texture2D(tx, u).r, k = step(d, 0.9995); return vec2(k, k * d); }'
            : 'vec2 hol(vec2 u){ float d = dot(texture2D(tx, u), vec4(1.0, 0.003921569, 0.0000153787, 0.0000000603086)), k = step(d, 0.9995); return vec2(k, k * d); }', 'hol'),
            mach('vec2 hol(vec2 u){ return texture2D(tx, u).rg; }', 'hol')], Z: [] };
        for (let i = 0; i < 2; i++) {
          const t = vfU3Kachel(gl, n, n, false), fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
          if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Puffer');
          W.Z.push({ t, fb });
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, W.b); gl.bufferData(gl.ARRAY_BUFFER, W.ecken.byteLength, gl.DYNAMIC_DRAW);
        S.weich = W;
      } catch (e) { S.weichAus = true; log('Virtuell: weicher Schatten aus: ' + String(e && e.message || e).slice(0, 200), 'warn'); return; }
    }
    const voll = B.voll || B.n > 24, m = voll ? 1 : B.n, E = W.ecken, rand = 9, weite = 1 + 1.3 * vfU3Licht().k;
    for (let i = 0; i < m; i++) {
      const o = i * 4, x0 = voll ? 0 : Math.max(0, B.r[o] - rand), y0 = voll ? 0 : Math.max(0, B.r[o + 1] - rand), x1 = voll ? n : Math.min(n, B.r[o] + B.r[o + 2] + rand), y1 = voll ? n : Math.min(n, B.r[o + 1] + B.r[o + 3] + rand);
      E.set([x0, y0, x1, y0, x1, y1, x0, y0, x1, y1, x0, y1], i * 12);
    }
    vfGl2VaoEnde(gl);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.colorMask(true, true, true, true);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    gl.viewport(0, 0, n, n); gl.clearColor(0, 0, 0, 0); gl.activeTexture(gl.TEXTURE0);
    gl.bindBuffer(gl.ARRAY_BUFFER, W.b); if (m) gl.bufferSubData(gl.ARRAY_BUFFER, 0, E.subarray(0, m * 12));
    for (let z = 0; z < 2; z++) {
      const P = W.P[z];
      gl.bindFramebuffer(gl.FRAMEBUFFER, W.Z[z].fb);
      if (W.voll) gl.clear(gl.COLOR_BUFFER_BIT);
      else if (W.n) { gl.enable(gl.SCISSOR_TEST); for (let i = 0; i < W.n; i++) { const o = i * 4; gl.scissor(W.r[o], W.r[o + 1], W.r[o + 2], W.r[o + 3]); gl.clear(gl.COLOR_BUFFER_BIT); } gl.disable(gl.SCISSOR_TEST); }
      if (!m) continue;
      gl.useProgram(P.p); gl.uniform1f(P.u.n, n); gl.uniform1i(P.u.tx, 0); gl.uniform2f(P.u.e, z ? 0 : weite / n, z ? weite / n : 0);
      gl.bindTexture(gl.TEXTURE_2D, z ? W.Z[0].t : S.tex);
      const rawHw = !z && !!S.hwDepth;
      if (rawHw) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.NONE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      }
      try {
        gl.enableVertexAttribArray(P.a.p); gl.vertexAttribPointer(P.a.p, 2, gl.FLOAT, false, 8, 0); gl.drawArrays(gl.TRIANGLES, 0, m * 6); gl.disableVertexAttribArray(P.a.p);
      } finally {
        if (rawHw) {
          gl.bindTexture(gl.TEXTURE_2D, S.tex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        }
      }
    }
    W.n = m; W.voll = voll; for (let i = 0; i < m; i++) { const o = i * 12, q = i * 4; W.r[q] = E[o]; W.r[q + 1] = E[o + 1]; W.r[q + 2] = E[o + 2] - E[o]; W.r[q + 3] = E[o + 5] - E[o + 1]; }
    gl.bindTexture(gl.TEXTURE_2D, null); gl.enable(gl.DEPTH_TEST); if (cull) gl.enable(gl.CULL_FACE);
  }

  // ---- Flaechen ----
  function vfU3KopfL(gl, S, nacht) {
    const NL = String.fromCharCode(10), lod = !!gl.getExtension('EXT_shader_texture_lod'); gl.getExtension('OES_standard_derivatives');
    return { lod, kopf: '#extension GL_OES_standard_derivatives : enable' + NL + (lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : ''),
      gem: 'varying vec2 vuv; varying vec3 vc; varying vec3 vw; ' + (S > 1 ? 'varying vec3 vsp; ' : '') + 'uniform vec3 auge; uniform sampler2D rausch;' + vfU3Glsl(gl) + (nacht ? vfU3LampenKGlsl() : '') + vfU3KarteGlsl() + VF_U3_GLANZ_GLSL + vfU3NahGlsl() + vfU3AutosGlslL(S, lod) };
  }
  const VF_U3_FLAECHE_VS_L = 'attribute vec3 p; attribute vec2 uv; attribute vec3 c; uniform mat4 m; varying vec2 vuv; varying vec3 vc; varying vec3 vw; void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vc = c; vw = p; }';
  // Werkstoffe wie VF_U3_WERK, mit weniger Zugriffen; S = Stufe. Was hier fehlt (Druckbild, Flugplatz, Poster, Matte), nimmt den Text von Ultra. Vorhanden
  // sind t, al (Bild), r1 (Rauschen), lin(); gesetzt werden al, ra, f0, nd, es.
  const VF_U3_WERK_L = {
    bahn: (S) => 'al = al * 0.36 + vec3(0.0090, 0.0086, 0.0081); float st = smoothstep(0.35, 0.85, r1.r * 0.5 + r1.b * 0.5); al += vec3(0.0060, 0.0057, 0.0050) * st; f0 = 0.042; es = 0.25; ra = 0.295 - 0.12 * (t.a - 0.74) + 0.05 * st;'
      + (S > 1 ? ' vec4 n = texture2D(rausch, P * 1.7, -0.8); ra += 0.05 * (n.a - 0.5); nd = (n.gb - 0.5) * 0.016 * exp2(-w * 0.036); al += vec3(0.055, 0.053, 0.049) * (smoothstep(0.80, 0.90, n.a) * exp2(-w * 0.07));' : ''),
    asphalt: (S) => 'vec4 a1 = texture2D(korn, P * 0.31, -0.8); float h = a1.r * 0.75 + ' + (S > 1 ? 'texture2D(korn, vec2(P.x * 0.8 - P.y * 0.6, P.x * 0.6 + P.y * 0.8) * 0.077, -0.8).r * 0.35' : '0.17') + ', ma = rein ? 1.0 : (1.0 - geo) * smoothstep(0.50, 0.66, dot(t.rgb, vec3(0.3, 0.6, 0.1)));'
      + ' vec3 gr = vec3(0.128, 0.126, 0.124) * h * (0.72 + 0.40 * r1.r + 0.30 * r1.g) * mix(vec3(1.0), clamp(vc * 1.15, 0.0, 1.4), 0.7); al = mix(gr, (rein ? vc : lin(t.rgb)) * 0.62 * (0.72 + 0.5 * a1.r), ma); ra = mix(a1.a, 0.55, ma); nd = (a1.gb - 0.5) * (0.9 * exp2(-w * 0.043)); f0 = 0.035;',
    kies: (S) => 'vec4 k1 = texture2D(korn, P * 0.23); vec3 st = mix(vec3(0.33, 0.29, 0.235), vec3(0.50, 0.475, 0.43), k1.r) * mix(vec3(1.0), vec3(1.10, 0.98, 0.84), k1.g);'
      + ' al = st * k1.a * mix(0.55 + 0.75 * k1.b, 1.0, smoothstep(40.0, 260.0, w)) * (0.72 + 0.5 * ' + (S > 1 ? 'texture2D(korn, vec2(P.x * 0.6 + P.y * 0.8, P.y * 0.6 - P.x * 0.8) * 0.071).r' : '(0.3 + 0.8 * r1.b)') + ') * (0.84 + 0.32 * r1.r) * clamp(vc * 1.1, 0.4, 1.3); ra = 0.9; f0 = 0.03;',
    beton: () => 'vec4 b1 = texture2D(korn, P * 0.12); al = mix(al, vec3(0.36, 0.35, 0.33) * clamp(vc, 0.2, 1.2), 0.55) * (0.70 + 0.32 * r1.r + 0.22 * r1.b) * (0.86 + 0.24 * b1.r); ra = 0.78; nd = (b1.gb - 0.5) * (0.3 * exp2(-w * 0.043));',
    rand: () => 'al = min(al, vec3(0.78)); al = mix(vec3(dot(al, vec3(0.2126, 0.7152, 0.0722))), al, 0.90) * (0.86 + 0.18 * r1.b) + 0.006; ra = 0.40 + 0.14 * (r1.g - 0.5); if (gel > 0.5) { al *= (0.62 + 0.5 * texture2D(korn, P * 0.2).r) * (0.80 + 0.36 * r1.g); ra = 0.68; }',
    // Holz: Diele oder Fischgraet wie in Ultra, Maserung und Fasern aus zwei (Performance: einem) gestreckten Zugriffen.
    holz: (S) => 'vec2 lo, id, br = mass.xy, fu = fwidth(P); float fw; if (mass.z < 0.5) { vec2 q = P.yx / br; float i = floor(q.x); q.y += h1(vec2(i, 3.0)) * 7.0; id = vec2(i, floor(q.y)); lo = fract(q) * br; }'
      + ' else { vec2 a = vec2(P.x + P.y, P.y - P.x) * 0.70710678 / br.x, z = floor(a); float k = floor(br.y / br.x + 0.5), m = mod(z.x - z.y, 2.0 * k); vec2 f = a - z;'
      + '  if (m < k) { lo = vec2(f.y, f.x + m) * br.x; id = vec2(z.x - m, z.y); } else { m = 2.0 * k - 1.0 - m; lo = vec2(f.x, f.y + m) * br.x; id = vec2(z.x, z.y - m) + 511.0; } }'
      + ' vec2 zz = h2(id + 11.0); float z1 = zz.x, z2 = zz.y, z3 = fract(z1 * 7.31 + z2 * 3.17); vec2 g = lo + vec2(z1 * 97.0, z2 * 211.0);'
      + ' float bo = lo.x - br.x * (0.30 + 0.4 * z3), yb = (lo.y - br.y * z2) * 0.045, rg = mix(g.x * 0.55 + 1.3 * sin(g.y * 0.05 + z3 * 6.0), sqrt(bo * bo + yb * yb + 0.4) + z1 * 50.0, step(0.60, z3));'
      + ' vec4 fa = texture2D(rausch, vec2(g.x * 0.024, g.y * 0.0016), -0.8); float j1 = ' + (S > 1 ? 'texture2D(rausch, vec2(rg * 0.090, g.y * 0.0011 + z3), -0.8).b' : 'fa.b') + ', po = smoothstep(0.62, 0.80, fa.a) * (0.4 + 0.6 * j1);'
      + ' al = mix(tonA, tonB, 0.15 + 0.7 * z1) * (0.90 + 0.20 * z2); al *= mix(vec3(1.0), tonC, 0.30 * smoothstep(0.44, 0.76, j1)); al *= (0.95 + 0.10 * fa.a) * (1.0 - 0.17 * po);'
      + ' vec2 e = min(lo, br - lo); fw = max(fu.x, fu.y); float l1 = clamp(0.5 + (0.11 - min(e.x, e.y)) / fw, 0.0, 1.0) * min(1.0, 0.34 / fw); al *= 1.0 - 0.80 * l1;'
      + ' al *= 0.94 + 0.12 * r1.b; ra = 0.27 + 0.10 * (0.5 - fa.a) + 0.16 * po + 0.04 * (r1.r - 0.5) + 0.3 * l1 + 0.07 * (z2 - 0.5); nd = (mass.z < 0.5 ? vec2(0.0, 1.0) : vec2(0.7071, 0.7071)) * ((fa.a - 0.5) * 0.045) + (vec2(z1, z3) - 0.5) * 0.030; f0 = 0.045; es = 0.60;',
    platten: (S) => 'vec2 q = P / mass.x; q.x += 0.5 * mod(floor(q.y), 2.0); vec2 id = floor(q), lo = fract(q) * mass.x, e = min(lo, mass.x - lo), fu = fwidth(P), zz = h2(id + 5.0); float z1 = zz.x, z2 = zz.y, fw = max(fu.x, fu.y);'
      + ' vec4 s1 = texture2D(rausch, P * 0.045 + z1), s2 = ' + (S > 1 ? 'texture2D(rausch, P * 0.0125 + z2)' : 'r1') + '; al = mix(tonA, tonB, z1) * (0.80 + 0.40 * s2.r) * (0.84 + 0.32 * s1.b) * (0.78 + 0.44 * mix(s1.a, 0.5, 0.35));'
      + ' al = mix(al, tonC, smoothstep(0.60, 0.66, s2.g + 0.12 * (s1.b - 0.5)) * 0.18); float l1 = clamp((0.22 + 0.5 * fw - min(e.x, e.y)) / fw, 0.0, 1.0) * min(1.0, 0.44 / fw); al *= 1.0 - 0.62 * l1; ra = 0.55 + 0.25 * (s1.b - 0.5) + 0.3 * l1; nd = (s1.rg - 0.5) * 0.05;',
  };
  // Spiegelung des Zimmers ohne Fenstersuche (Performance): Wand, Decke, Fensterschein als breites Band.
  function vfU3HartProgL(gl, werk) {
    const S = vfU3Stufe(), nacht = vfU3Dunkel(), K = vfU3KopfL(gl, S, nacht), eigen = werk === 'holz' || werk === 'platten', zi = !!vfU3Raum(), eig = VF_U3_WERK_L[werk], wuerfel = S > 1 && !zi && (werk === 'bahn' || werk === 'matte');
    return vfU3Prog(gl, S > 1 ? VF_U3_FLAECHE_VS : VF_U3_FLAECHE_VS_L, K.gem + (eigen ? VF_U3_RAUSCH_GLSL : '') + (zi ? vfU3ZimmerGlsl(nacht) : '')
      + 'uniform sampler2D tx; uniform sampler2D korn; uniform float nass; uniform float gel; uniform float geo; uniform vec3 mass; uniform vec3 tonA; uniform vec3 tonB; uniform vec3 tonC;'
      // Himmel in der Flaeche: auf der glatten Bahn aus der Umgebungskarte (sehr unscharf, ein Zugriff), sonst als Verlauf.
      + (wuerfel ? 'uniform samplerCube umwU; uniform float umwAn; ' + vfU3RundumGlsl(gl) + 'vec3 himmelIn(vec3 r, float ra, float es){ vec3 h = rundum(r.y, 1.5); if (umwAn > 0.5) h = vonBild(' + (K.lod ? 'textureCubeLodEXT(umwU, r + vec3(0.0, ra * 0.2, 0.0), clamp(log2(ra * ra * 330.0), 0.0, 6.0))' : 'textureCube(umwU, r, 4.0)') + '.rgb); return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.96), h, es); }'
        : zi ? '' : '' + vfU3RundumGlsl(gl) + 'vec3 himmelIn(vec3 r, float ra, float es){ vec3 h = rundum(r.y + ra * 0.07, 1.28); return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.03, 1.0, 0.96), h, es); }')
      + 'void main(){ vec3 V = auge - vw; float w = length(V); V /= w; vec2 P = vw.xz; bool rein = vuv.y < -0.5;'
      + (eigen ? ' vec4 t = vec4(0.5); vec3 al = vec3(0.3);' : ' vec4 t = rein ? vec4(0.90, 0.90, 0.90, 0.3) : texture2D(tx, vuv); vec3 al = lin(t.rgb) * vc;')
      + ' vec3 N = vec3(0.0, 1.0, 0.0); vec4 r1 = texture2D(rausch, P * 0.0123)' + (eig ? '' : ', r2 = texture2D(rausch, P * 0.171 + 0.31), r3 = r1.gbra') + '; float ra = 0.5, f0 = 0.04, mk = 0.0, es = 0.70, gummi = 0.0; vec2 nd = vec2(0.0);'
      + (eigen ? '' : ' if (geo > 0.5) { vec3 g = cross(dFdy(vw), dFdx(vw)); N = normalize(g * (dot(g, V) < 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-7, 0.0)); }')
      + ' { ' + (eig ? eig(S) : VF_U3_WERK[werk]) + ' }'
      + ' if (nass > 0.0) { float pf = smoothstep(0.52, 0.70, texture2D(rausch, P * 0.021 + 0.13).r + 0.10 * r1.b) * nass; al *= mix(1.0, ' + (werk === 'asphalt' ? '0.48' : '0.72') + ', nass); ra = mix(mix(ra, ra * 0.55, nass), 0.05, pf); nd *= 1.0 - 0.6 * nass - 0.4 * pf; f0 = mix(f0, 0.025, nass); }'
      + ' N = normalize(N + vec3(nd.x, 0.0, nd.y) * max(N.y, 0.0)); ra = clamp(sqrt(ra * ra + min(w * 0.0006, 0.10)), 0.05, 1.0); float nv = max(dot(N, V), 0.03), nl = max(dot(N, SONNE), 0.0);'
      + ' vec3 k = karte(vw, 0.0); float ao = 1.0, so = k.r, nq = nah2(P); if (nq < nR) autos(vw, ao, so);'
      + (zi ? ' { vec2 q = min(P - rMin.xz, rMax.xz - P); ao *= (1.0 - 0.34 * exp(-max(q.x, 0.0) / 20.0)) * (1.0 - 0.34 * exp(-max(q.y, 0.0) / 20.0)); }' : '')
      + ' vec3 li = sonF * (nl * so) + himF * (k.g * ao) + vec3(0.02, 0.018, 0.014) * (sonF.g * ao)' + (zi ? ' + solF * (nl * so * sonneZ(vw))' : '') + ';' + (nacht ? ' vec4 lk = lampenK(P); li += lk.rgb' + vfStrLichtGlsl() + ';' : '')
      + ' vec3 di = al * li' + (nacht ? ' + (al + 0.028) * KEGEL * (lk.a * (1.6 - 0.6 * N.y))' : '') + ', R = reflect(-V, N); R.y = mix(R.y, max(R.y, 0.03), step(0.5, N.y)); float F = fres(f0, nv, ra); vec3 sp = ' + (zi ? 'zimmerIn(vw, R, ra, nv)' : 'himmelIn(R, ra, es)') + ' * (F * mix(0.72, 1.0, k.g) * ao * (1.0 - 0.35 * ra));'
      + ' vec3 H = normalize(V + SONNE); sp += sonF * (3.14159 * nl * so * min(ggx(max(dot(N, H), 0.0), ra) * sicht(nl, nv, ra), 40.0) * fres(f0, max(dot(H, V), 0.0), 0.0));'
      + ' gl_FragColor = vec4(raus(dunst(di * (1.0 - F) + sp, -V, w)), 1.0); }', K.kopf);
  }
  // Himmel und Waldrand ohne Umgebungskarte, je Hoehe gemittelt wie in der Karte von Ultra gemessen: ueber dem Horizont stehen Baeume, dann kommt der
  // helle Dunst, oben der Himmel mit seinen Wolken.
  function vfU3RundumGlsl(gl) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    return (vfGl2UboAktiv(g) ? '' : 'uniform vec3 zenF; ') + 'vec3 rundum(float y, float hell){ return mix(' + vec3Text(VF_U3_NATUR.laub.map((x) => x * 1.1)) + ' * (sonF * 0.27 + himF * 0.50) + horF * 0.10, mix(horF * 0.25 + zenF * 0.42, zenF * hell, smoothstep(0.30, 0.70, y)), smoothstep(0.12, 0.42, y)); }';
  }
  // Wiese aus zwei Zugriffen in eine eigene Kachel (T.wies): r, g Wolken in zwei Groessen, b fertiges Relief (Neigung der Bueschel zur Sonne), a kleine
  // Flecken. Dieselbe Rechnung fuer Boden und Halme, Namen wie VF_U3_WIESE_GLSL.
  const VF_U3_WIESE_GLSL_L = 'uniform vec3 tonA; uniform vec3 tonB; uniform float erdeK; uniform sampler2D wies; float wRel;'
    + 'vec3 wiese(vec2 P, float kb, out float er){ vec4 A = texture2D(wies, P * 0.00185), B = texture2D(wies, vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829) * 0.0131); wRel = B.b * 1.0039 - 0.5;'
    + ' vec3 to = mix(tonA, tonB, smoothstep(0.44, 0.68, A.r * 0.50 + B.g * 0.32 + B.a * 0.18)) * (0.74 + 0.52 * B.r) * vec3(0.94 + 0.12 * B.a, 1.0, 0.92 + 0.16 * A.g);'
    + ' er = clamp(max(smoothstep(0.60, 0.80, B.g * 0.55 + B.a * 0.45) * 0.45, kb * (0.95 * smoothstep(0.43, 0.60, B.a * 0.72 + B.g * 0.28) + 0.20 * kb)), 0.0, 1.0) * erdeK; return to; }'
    + 'const vec3 ERDE = vec3(0.205, 0.158, 0.105);';
  function vfU3WiesBacken(gl, N) {
    // Sonne im gedrehten Bild der zweiten Lage: (0.350, 0.937); Bueschel in zwei Groessen (1,6 und 0,5 Einheiten).
    return vfU3Backen(gl, N, N, 'float re(vec2 u){ vec2 s = vec2(0.350, 0.937); return (fbm(u, vec2(48.0), 31.0) - fbm(u + s * 0.0046, vec2(48.0), 31.0)) * 3.2 + (fbm(u, vec2(150.0), 37.0) - fbm(u + s * 0.0015, vec2(150.0), 37.0)) * 2.6; }'
      + 'void main(){ gl_FragColor = vec4(fbm(uv, vec2(4.0), 1.0), fbm(uv, vec2(5.0), 7.0), clamp(0.5 + re(uv), 0.05, 0.95), fbm(uv, vec2(23.0), 11.0)); }', vfU3Stufe() > 1 ? 4 : 2);
  }
  function vfU3GrasProgL(gl) {
    const S = vfU3Stufe(), nacht = vfU3Dunkel(), K = vfU3KopfL(gl, S, nacht), M = vec3Text(VF_U3_NATUR.laub);
    return vfU3Prog(gl, S > 1 ? VF_U3_FLAECHE_VS : VF_U3_FLAECHE_VS_L, K.gem + VF_U3_WIESE_GLSL_L + 'uniform sampler2D korn; uniform float mass; uniform float nass; uniform float gel; uniform float filz; uniform vec3 mittel;'
      + 'void main(){ vec3 V = auge - vw; float w = length(V); V /= w; vec2 P = vw.xz / mass, R = vec2(P.x * 0.829 - P.y * 0.559, P.x * 0.559 + P.y * 0.829); float wm = w / mass, er; vec3 k = karte(vw, 0.0), to = wiese(P, k.b, er), al;'
      + ' vec4 g1 = texture2D(korn, P * ' + (1 / VF_U3_GRAS.kachel).toFixed(5) + ', -1.0); vec3 q1 = g1.rgb / mittel; float s1 = dot(q1, vec3(0.3, 0.6, 0.1)), s2 = ' + (S > 1 ? 'dot(texture2D(korn, R * ' + (0.37 / VF_U3_GRAS.kachel).toFixed(5) + ', -0.8).rgb / mittel, vec3(0.3, 0.6, 0.1))' : '1.0') + ', st = mix(s1, sqrt(max(s1 * s2, 0.0)), 0.45);'
      + ' al = to * (st * sqrt(sqrt(st))) * mix(vec3(1.0), clamp(q1 / max(s1, 0.05), 0.6, 1.5), 0.55) * (1.0 + wRel * (1.0 - smoothstep(60.0, 420.0, wm)));'
      + ' er = clamp(er * (1.25 - 0.8 * g1.a), 0.0, 1.0); al = mix(al, ERDE * (0.56 + 0.30 * s2 + 0.20 * s1) * (0.80 + 0.55 * wRel + 0.5 * g1.a), er); al *= 1.0 - 0.34 * nass;'
      + ' if (filz > 0.5) { vec4 f = texture2D(rausch, P * 0.93, -1.0); al = to * (0.52 + 0.80 * f.a + 0.30 * f.b) * (1.0 + 0.5 * wRel); }'
      + ' vec3 N = vec3(0.0, 1.0, 0.0); if (gel > 0.5) { vec3 g = cross(dFdy(vw), dFdx(vw)); g = normalize(g * (g.y < 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-7, 0.0)); if (g.y > 0.5) N = g; }'
      + ' float nl = max(dot(N, SONNE), 0.0), ao = 1.0, so = k.r, nq = nah2(vw.xz); if (nq < nR) autos(vw, ao, so);'
      + ' float gegen = max(dot(-V, SONNE), 0.0), fl = 1.0 - max(V.y, 0.0); gegen *= gegen * gegen; fl *= fl; fl *= fl; al = mix(al, vec3(al.g) * vec3(1.02, 1.0, 0.66), 0.34 * fl * (1.0 - er));'
      + ' float wFern = gel > 0.5 ? smoothstep(520.0, 2100.0, w) : 0.0;'
      + ' if (wFern > 0.002) { vec4 wf = texture2D(wies, P * 0.0014); vec3 krone = mix(' + M + ' * vec3(0.56, 0.72, 0.76), ' + M + ' * vec3(1.16, 1.14, 0.88), smoothstep(0.32, 0.72, wf.r * 0.65 + wf.g * 0.35)) * (0.68 + 0.55 * wf.a); al = mix(al, krone, wFern * 0.88); }'
      + ' if (mass > 3.0 && mass < 10.0) { float mp = (1.0 - smoothstep(420.0, 560.0, abs(vw.x))) * (1.0 - smoothstep(135.0, 265.0, abs(vw.z - 25.0))); al *= 1.0 + mp * (0.045 * sin(vw.z * 0.145) + 0.04);'
      + '  float rAir = length(vw.xz), fLand = smoothstep(2100.0, 3900.0, rAir);'
      + '  if (fLand > 0.002) { vec2 fr = vec2(vw.x * 0.00023 - vw.z * 0.00017, vw.x * 0.00017 + vw.z * 0.00023); vec4 lp = texture2D(wies, vw.xz * 0.00037), l2 = texture2D(wies, fr * 2.3);'
      + '   vec3 wK = mix(' + M + ' * vec3(0.52, 0.70, 0.74), ' + M + ' * vec3(1.04, 1.10, 0.80), smoothstep(0.28, 0.72, l2.g)) * (0.60 + 0.68 * l2.a);'
      + '   vec3 feld = mix(vec3(0.088, 0.128, 0.036) * (0.80 + 0.36 * l2.r), vec3(0.175, 0.148, 0.064) * (0.80 + 0.34 * lp.a), smoothstep(0.54, 0.78, l2.g * 0.65 + lp.r * 0.35));'
      + '   float waldM = smoothstep(0.35, 0.58, lp.r * 0.55 + l2.g * 0.45 + smoothstep(6000.0, 18000.0, rAir) * 0.22);'
      + '   al = mix(al, mix(feld, wK, waldM), fLand * 0.92); } }'
      + ' vec3 li = sonF * ((nl * so) * (0.96 + 0.26 * fl * (1.0 - wFern))) + himF * (k.g * ao) + sonF.g * 0.03;' + (nacht ? ' vec4 lk = lampenK(vw.xz); li += lk.rgb * 0.62 + KEGEL * (lk.a * 0.48)' + vfStrLichtGlsl() + ';' : '')
      + ' vec3 c = al * li + al * vec3(1.25, 1.30, 0.50) * sonF * (gegen * so * 0.55 * (1.0 - wFern)) + himF * ((0.022 + 0.045 * nass) * fl * k.g);'
      + ' if (gel < 0.5 && !(mass > 3.0 && mass < 10.0)) c = mix(c, ' + M + ' * (sonF * 0.34 + himF * 0.54), mass > 1.5 ? smoothstep(2800.0, 4600.0, w) : smoothstep(700.0, 1500.0, w));'
      + ' if (mass > 3.0 && mass < 10.0) c = mix(c, ' + M + ' * (sonF * 0.34 + himF * 0.54), smoothstep(14000.0, 32000.0, w) * 0.85);'
      + ' float wD = gel > 0.5 ? min(w, 3400.0) : ((mass > 3.0 && mass < 10.0) ? min(54000.0, w + pow(max(w - 11000.0, 0.0) / 26000.0, 2.0) * 24000.0) : (mass > 1.5 ? w : min(w, 2000.0)));'
      + ' gl_FragColor = vec4(raus(dunst(c, -V, wD)), 1.0); }', K.kopf);
  }
  function vec3Text(v) { return 'vec3(' + v.map((x) => x.toFixed(4)).join(', ') + ')'; }

  // ---- Bauten aus Eckfarben ----
  // Wie vfU3FarbProg (60t-ultra-rallye.js): Lichtkegel je Ecke statt je Bildpunkt, Potenzen als Produkte, im Zimmer ohne Bodenkarte und Dunst.
  function vfU3FarbProgL(gl) {
    const nacht = vfU3Dunkel(), zi = !!vfU3Raum();
    return vfU3Prog(gl, 'attribute vec3 p; attribute vec3 c; uniform mat4 m; uniform mat4 w; varying vec3 vf; varying vec3 vw;' + (nacht ? ' varying vec3 vstr;' + vfU3StrahlGlsl() : '') + ' void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vf = c; vw = q.xyz;' + (nacht ? ' vstr = strahl(vw, vec3(0.0, 1.0, 0.0), 0.5);' : '') + ' }',
      'varying vec3 vf; varying vec3 vw;' + (nacht ? ' varying vec3 vstr;' : '') + ' uniform vec3 aug; uniform float alf; uniform float roh; uniform float gitter;' + vfU3Glsl(gl) + (zi ? '' : vfU3KarteGlsl())
      + 'void main(){ vec3 r = vw - aug; float w = length(r); r /= w; vec3 N = cross(dFdx(vw), dFdy(vw)); N = normalize(N * (dot(N, r) > 0.0 ? -1.0 : 1.0) + vec3(0.0, 1e-9, 0.0)); float me = step(1.5, vf.r); vec3 al = lin(clamp(vf - 2.0 * me, 0.0, 1.0)) * 0.92 + 0.003, k = ' + (zi ? 'vec3(1.0, 1.0, 0.0)' : 'karte(vw, roh)') + ';'
      + ' float nl = max(dot(N, SONNE), 0.0), ob = 0.5 + 0.5 * N.y; vec3 un = sonF * (0.85 * k.r) + himF, di = al * (sonF * (nl * k.r) + himF * ((0.36 + 0.64 * ob) * k.g) + un * vec3(0.110, 0.112, 0.080) * (1.0 - ob)' + (nacht ? ' + vstr' + (zi ? '' : vfStrLichtGlsl('ob')) : '') + ');'
      + ' float x = 1.0 - max(dot(N, -r), 0.0), x2 = x * x, F = 0.035 + 0.40 * x2 * x2 * x; vec3 c = mix(di, mix(horF, himF, 0.5) * k.g, F * 0.8);'
      + (zi ? '' : ' if (me > 0.5) { vec3 q = reflect(r, N); float g = max(dot(q, SONNE), 0.0), g2 = g * g; g2 *= g2; c = di * 0.55 + al * (mix(un * vec3(0.150, 0.150, 0.115), mix(horF, himF, clamp(q.y * 1.6, 0.0, 1.0)) * 1.25, smoothstep(-0.12, 0.10, q.y)) * k.g * (0.75 + 0.25 * x) + sonF * (k.r * 0.9 * g2 * g2 * g)); }')
      + ' float a = alf;' + (zi ? '' : ' if (gitter > 0.5) { vec2 t = normalize(vec2(-N.z, N.x) + 1e-5); float s = dot(vw.xz, t); vec2 q = vec2(s + vw.y, s - vw.y) * 6.6, f = fwidth(q), z = clamp((abs(fract(q) - 0.5) - 0.446) / max(f, vec2(1e-4)) + 0.5, 0.0, 1.0); z = mix(z, vec2(0.108), smoothstep(vec2(0.30), vec2(0.75), f)); a = 1.0 - (1.0 - z.x) * (1.0 - z.y); if (a < 0.01) discard; }')
      + ' gl_FragColor = vec4(raus(' + (zi ? 'c' : 'dunst(c, r, w)') + '), a); }', '#extension GL_OES_standard_derivatives : enable' + String.fromCharCode(10));
  }

  // ---- Autos ----
  // Wie vfU3AutoProg (60s-ultra-auto.js), ohne Staubrauschen auf dem Lack; Quality mit Umgebungskarte und Selbstschatten (5 Zugriffe), Performance ohne beides.
  function vfU3AutoProgL(gl, mitRegen) {
    const mitR = mitRegen !== false;
    const S = vfU3Stufe(), NL = String.fromCharCode(10), lod = !!gl.getExtension('EXT_shader_texture_lod'), n3 = vec3Text, q = S > 1, zi = !q && !!vfU3Raum(); gl.getExtension('OES_standard_derivatives');
    const vs = 'attribute vec3 p; attribute vec3 n; attribute vec2 uv; uniform mat4 m; uniform mat4 w; uniform mat3 nm;' + (q ? ' uniform mat4 schM; varying vec3 vsp;' : '') + ' varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying vec3 vlp; varying vec3 vln;'
      + 'void main(){ vec4 q = w * vec4(p, 1.0); gl_Position = m * q; vuv = uv; vn = nm * n; vw = q.xyz; vlp = p; vln = n;' + (q ? ' vec3 g = vn * inversesqrt(dot(vn, vn) + 1e-12); vsp = (schM * vec4(q.xyz + g * 0.09, 1.0)).xyz * 0.5 + 0.5;' : '') + ' }';
    const fs = 'varying vec2 vuv; varying vec3 vn; varying vec3 vw; varying vec3 vlp; varying vec3 vln; uniform vec3 auge;' + vfU3Glsl(gl) + vfU3StrahlGlsl() + vfU3KarteGlsl() + VF_U3_GLANZ_GLSL
      + 'uniform sampler2D tx; uniform vec3 tint; uniform float emis; uniform float alpha; uniform float am; uniform float licht; uniform float klar; uniform float glas; uniform float lack; uniform float dreck; uniform float nass; uniform float haubeNah; uniform float bodenY; uniform vec3 bodF; uniform vec4 uVrCut; uniform float spbPass; uniform float ckPass; uniform float uInnenPass; uniform float uBremsGlut;'
      + (mitR ? 'uniform float uZeit; uniform vec2 uRegenOff; uniform vec2 uRegenVel; uniform vec4 uWischer; uniform vec4 uWischerGeo; uniform vec4 uWischerGeo2; uniform vec4 uWischerB; uniform vec4 uWischerGeo2B;'
        + (typeof vfRegenGlasGlsl === 'function' ? vfRegenGlasGlsl(false) : 'vec4 wischMaske(vec3 lp, vec3 ln, vec4 uW, vec4 g1, vec4 g2, vec4 uWB, vec4 g2B, float ns){ return vec4(1.0, 0.0, 0.0, 0.0); } vec4 regenGlasOptik(vec3 lp, vec3 ln, float t, vec2 rO, vec2 rV, float ww, float bw, float ar, float ns, vec4 g1){ return vec4(0.0); }') : '')
      + (q ? (vfGl2HwSchatten(gl)
        ? 'varying vec3 vsp; uniform highp sampler2DShadow sch; uniform float schatt; uniform vec2 schG; uniform samplerCube umw; uniform float umwAn;'
          + (vfU3IstIgpu(gl)
            ? 'float autoSchatten(vec3 s){ if (s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998 || s.z > 1.0) return 0.0; float t = 0.5 / schG.x, z = s.z - schG.y;'
              + ' return 1.0 - (texture(sch, vec3(s.xy + vec2(-t, -t), z)) + texture(sch, vec3(s.xy + vec2(t, t), z))) * 0.5; }'
            : 'float autoSchatten(vec3 s){ if (s.x < 0.002 || s.x > 0.998 || s.y < 0.002 || s.y > 0.998 || s.z > 1.0) return 0.0; float t = 0.5 / schG.x, z = s.z - schG.y;'
              + ' return 1.0 - (texture(sch, vec3(s.xy + vec2(-t, -t), z)) + texture(sch, vec3(s.xy + vec2(t, -t), z)) + texture(sch, vec3(s.xy + vec2(-t, t), z)) + texture(sch, vec3(s.xy + vec2(t, t), z))) * 0.25; }')
        : 'varying vec3 vsp; uniform sampler2D sch; uniform float schatt; uniform vec2 schG; uniform samplerCube umw; uniform float umwAn;'
          + 'float hol(vec2 u){ return dot(' + (lod ? 'texture2DLodEXT(sch, u, 0.0)' : 'texture2D(sch, u)') + ', vec4(1.0, 0.003921569, 0.0000153787, 0.0000000603086)); }'
          // Selbstschatten: Fenster von zwei Texeln ueber 3 x 3 Vergleichen, stufenlos gewichtet. Ohne Zufall, denn hier mittelt nichts ueber die Zeit.
          + 'float autoSchatten(vec3 s){ vec2 q = s.xy * schG.x, f = fract(q), t = vec2(1.0 / schG.x, 0.0); q = (floor(q) + 0.5) * t.x; s.z -= schG.y; vec3 g = vec3(1.0 - f.x, 1.0, f.x), h = vec3(1.0 - f.y, 1.0, f.y), z;'
          + ' z.x = dot(g, step(vec3(hol(q - t.xx), hol(q - t.yx), hol(q + vec2(t.x, -t.x))), s.zzz)); z.y = dot(g, step(vec3(hol(q - t.xy), hol(q), hol(q + t.xy)), s.zzz)); z.z = dot(g, step(vec3(hol(q + vec2(-t.x, t.x)), hol(q + t.yx), hol(q + t.xx)), s.zzz));'
          + ' return dot(h, z) * 0.25; }') : '')
      + (zi ? vfU3ZimmerGlsl(vfU3Dunkel()) : vfU3RundumGlsl(gl) + 'vec3 matt(vec3 h){ return mix(vec3(dot(h, vec3(0.2126, 0.7152, 0.0722))), h, 0.68); }') + 'vec3 umgeb(vec3 r, float ra, vec3 un){ ' + (q ? 'if (umwAn > 0.5) { float lv = (haubeNah > 0.5 && ra < 0.03) ? 0.0 : max(0.0, log2(ra * ra * 300.0)); vec3 c = vonBild(' + (lod ? 'textureCubeLodEXT(umw, r, lv)' : 'textureCube(umw, r, ra < 0.04 ? -1.5 : max(0.0, lv - 1.0))') + '.rgb); float satR = mix(0.88, 1.04, haubeNah * (1.0 - smoothstep(0.02, 0.12, ra))); return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, satR); } ' : '')
      + 'return mix(un * (1.0 - 0.85 * smoothstep(0.04, 0.35, -r.y)), ' + (zi ? 'zimmerIn(vw, r, ra, 1.0)' : 'matt(rundum(r.y, 1.5))') + ', smoothstep(-0.10, 0.10, r.y)); }'
      + 'void main(){ if (uVrCut.w > 0.5 && vlp.y > uVrCut.y && vlp.z > uVrCut.x && vlp.z < uVrCut.z) discard; vec4 t = texture2D(tx, vuv, haubeNah > 0.5 ? -0.55 : 0.0); vec3 V = auge - vw; float w = length(V); V /= w; float opak = step(1.5, am), amK = clamp(am * (1.0 - opak), 0.0, 1.0), a = mix(alpha, alpha * t.a, amK);'
      + ' if (licht < 0.5) { gl_FragColor = vec4(raus(lin(t.rgb) * tint * 1.6), a); return; }'
      + ' vec3 N = normalize(vn), gn = cross(dFdx(vw), dFdy(vw)); bool innenRueck = uInnenPass > 0.5 && ckPass < 0.5 && glas < 0.05 && opak < 0.5 && dot(N, V) < -0.05 && vlp.y > 0.45 && vlp.z > -1.45 && vlp.z < 1.15; if (dot(N, gn) * dot(gn, V) < 0.0) N = -N;'
      + ' vec3 tb = mix(t.rgb, vec3(min(dot(t.rgb, vec3(0.299, 0.587, 0.114)) * 1.7, 0.62)), lack); float gum = 1.0 - smoothstep(0.045, 0.07, klar), lk = smoothstep(0.30, 0.50, klar), gl2 = clamp((klar - 0.5) * 2.5, 0.0, 1.0);'
      + ' if (opak > 0.5) { float tm = max(t.r, max(t.g, t.b)), be = max(1.0 - smoothstep(0.05, 0.13, tm), smoothstep(0.14, 0.30, t.r - max(t.g, t.b))); tb = mix(vec3(0.395, 0.440, 0.505), t.rgb, be); lk = 1.0; gum = 0.0; }'
      + ' vec3 al = lin(tb) * tint; al = min(al, vec3(0.76)) * 0.92 + 0.0015; al = mix(vec3(dot(al, vec3(0.2126, 0.7152, 0.0722))), al, 1.02);'
      + ' float ra = mix(0.44, mix(0.20, 0.09, gl2), lk), f0 = mix(0.040, mix(0.048, 0.076, gl2), lk); if (opak > 0.5) ra = 0.24;'
      + ' float hPol = haubeNah * lk * (1.0 - opak) * (1.0 - gum); ra = mix(ra, min(ra, 0.12), hPol); f0 = mix(f0, max(f0, 0.065), hPol);'
      + ' al = mix(al, min(al, vec3(0.022)) + vec3(0.0038, 0.0036, 0.0034), gum); ra = mix(ra, 0.74, gum); f0 = mix(f0, 0.028, gum);'
      + ' float dz = dreck * (1.0 - smoothstep(0.12, 0.75, vlp.y)); al = mix(al, vec3(0.180, 0.143, 0.100), dz * 0.8); ra = mix(ra, 0.80, dz * 0.8); al *= 1.0 - 0.18 * nass; ra = mix(ra, min(ra, 0.13), nass * (1.0 - 0.6 * gum)); if (spbPass > 0.5) ra = max(ra, 0.30);'
      + ' if (glas > 0.0 && opak < 0.5 && emis > 0.01) { ra = 0.024; f0 = 0.068; }'
      + (mitR
        ? ' float dropMask = 0.0; float dropRim = 0.0; float dropWet = 0.0; vec2 dropN = vec2(0.0); vec3 dropTr = vec3(1.0, 0.0, 0.0); vec3 dropBr = vec3(0.0, 1.0, 0.0);'
          + ' float klebeFolie = (uInnenPass > 0.5 && glas > 0.05 && opak < 0.5) ? (1.0 - smoothstep(0.045, 0.085, max(t.r, max(t.g, t.b)))) * smoothstep(0.72, 0.88, t.a) : 0.0;'
          + ' if (nass > 0.02 && glas > 0.05 && ckPass < 0.5 && opak < 0.5 && spbPass < 0.5 && w < 36.0 && klebeFolie < 0.98) {'
          + '  float dFade = (1.0 - smoothstep(14.0, 36.0, w)) * (1.0 - klebeFolie);'
          + '  vec4 wm = wischMaske(vlp, vln, uWischer, uWischerGeo, uWischerGeo2, uWischerB, uWischerGeo2B, nass);'
          + '  vec4 dr = regenGlasOptik(vlp, vln, uZeit, uRegenOff, uRegenVel, wm.x, wm.y, wm.z, nass, uWischerGeo);'
          + '  vec3 upR = abs(N.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(0.0, 0.0, 1.0); dropTr = normalize(cross(upR, N)); dropBr = cross(N, dropTr);'
          + '  N = normalize(N + (dropTr * dr.x + dropBr * dr.y) * (0.40 * nass * dFade));'
          + '  dropN = dr.xy * nass * dFade; dropMask = dr.z * nass * dFade; dropRim = dr.w * nass * dFade;'
          + '  dropWet = clamp(wm.x * nass + wm.y * 0.7 + wm.z * 0.45, 0.0, 1.0) * dFade; ra = mix(ra, 0.02, dropMask * 0.85); }'
        : '')
      + ' float nv = max(dot(N, V), 0.02), nl = max(dot(N, SONNE), 0.0), h = max(vw.y - bodenY, 0.0); vec3 k = karte(vw, h); float so = k.r;' + (q ? ' if (nl > 0.0 && schatt > 0.5) so *= 1.0 - autoSchatten(vsp);' : '')
      + ' float ckDeck = ckPass > 0.5 ? smoothstep(-0.20, -0.68, N.y) : 0.0; float ckAo = 1.0;'
      + ' if (ckPass > 0.5) { float ckF = smoothstep(0.18, 0.68, vlp.y), ckU = 1.0 - 0.52 * (1.0 - smoothstep(0.42, 0.85, vlp.y)) * smoothstep(0.20, 0.92, vlp.z) * smoothstep(0.30, -0.40, N.y);'
      + '  float ckS = 1.0 - 0.30 * smoothstep(0.35, 0.72, abs(vlp.x)) * (1.0 - smoothstep(0.35, 0.88, vlp.y)), ckR = 1.0 - 0.44 * ckDeck - 0.18 * smoothstep(0.88, 1.15, vlp.y);'
      + '  ckAo = clamp(mix(0.45, 1.0, ckF) * ckU * ckS * ckR, 0.26, 1.0); so *= (1.0 - 0.65 * ckDeck) * mix(0.40, 1.0, ckF); }'
      + ' if (innenRueck) { al = mix(al * 0.14, vec3(0.018, 0.019, 0.022), 0.72); ra = max(ra, 0.80); f0 = 0.032; lk = 0.0; so *= 0.12; ckAo *= 0.48; ckDeck = max(ckDeck, smoothstep(-0.15, -0.60, N.y)); }'
      + ' float ob = 0.5 + 0.5 * N.y, ho = smoothstep(0.0, 1.85, h), ra2 = mix(1.0, 1.0 - 0.68 * smoothstep(0.70, 1.45, h), max(gum, step(0.505, klar) * step(klar, 0.535))) * ckAo;'
      + ' vec3 himmel = himF * (ob * (0.56 + 0.44 * ob) * mix(0.58, 1.0, max(ho, ob)) * k.g) + mix(horF, himF, 0.5) * (0.20 * (1.0 - N.y * N.y) * k.g * mix(0.50, 1.0, ho)), un = bodF * (sonF * (0.72 * mix(0.22, 1.0, k.r)) + himF * 0.85);'
      + ' vec3 di = al * (sonF * (nl * so) + (himmel + un * ((1.0 - ob) * mix(mix(0.06, 0.68, ho), 1.0, clamp(1.0 + N.y, 0.0, 1.0) * 0.42))) * ra2' + (vfU3Dunkel() ? ' + strahl(vw, N, 0.06)' + vfStrLichtGlsl('ob') : '') + ');'
      + ' vec3 R = reflect(-V, N); float F = fres(f0, nv, ra), oc = mix(mix(0.20, 0.84, ho), 1.0, smoothstep(-0.35, 0.12, R.y)) * mix(0.60, 1.0, k.g) * ra2 * (1.0 - 0.88 * ckDeck); vec3 sp = umgeb(R, ra, un) * (F * oc * (1.0 + 0.8 * nass * (1.0 - gum)));'
      + ' float cc = lk * (1.0 - opak) * (1.0 - gum) * (1.0 - step(0.05, glas)) * (1.0 - ckPass) * (1.0 - dz * 0.85); float ccF = 0.0;'
      + ' if (cc > 0.02) { float ccRa = mix(0.055, 0.012, haubeNah); float ccF0 = mix(0.045, 0.085, haubeNah); ccF = (ccF0 + (1.0 - ccF0) * pow(1.0 - nv, mix(4.6, 3.8, haubeNah))) * cc * mix(0.82, 1.0, haubeNah); float ccOc = mix(oc, max(oc, 0.82), haubeNah * 0.65); sp += umgeb(R, ccRa, un) * (ccF * ccOc * mix(1.0, 1.45, haubeNah)); }'
      + ' if (nl * so > 0.0) { vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0), fh = fres(f0, max(dot(H, V), 0.0), 0.0), rk = max(mix(ra * 0.45, 0.032, haubeNah), 0.030); sp += sonF * (3.14159 * nl * so * fh * (0.68 * min(ggx(nh, ra) * sicht(nl, nv, ra), spbPass > 0.5 ? 10.0 : 46.0) + (0.36 + 0.24 * cc) * lk * min(ggx(nh, rk) * sicht(nl, nv, rk), spbPass > 0.5 ? 10.0 : 220.0))); }'
      + ' vec3 c = di * (1.0 - clamp(max(F, ccF * 0.90), 0.0, 0.76)) + sp;'
      + ' if (glas > 0.0 && opak < 0.5) {'
      + (mitR
        ? '  if (dropMask > 0.01 || dropWet > 0.08) {'
          + '   vec3 refrD = normalize(-V + (dropTr * dropN.x + dropBr * dropN.y) * 1.10);'
          + '   vec3 refrCol = umgeb(refrD, 0.05, un);'
          + '   vec3 skyBright = horF * 0.85 + himF * 0.62;'
          + '   float tirEdge = dropRim * (0.48 + 0.52 * smoothstep(-0.20, 0.55, dropN.y));'
          + '   float caustic = smoothstep(0.04, 0.70, -dropN.y) * dropMask;'
          + '   float glitz = exp(-dot(dropN - vec2(-0.18, -0.36), dropN - vec2(-0.18, -0.36)) * 26.0) * dropMask;'
          + '   vec3 dropCol = mix(refrCol * 1.24 + skyBright * 0.36, skyBright * 0.14, clamp(tirEdge * 1.15, 0.0, 0.88));'
          + '   vec3 specDot = (himF * 1.05 + horF * 0.95 + sonF * (0.60 * so + 0.25)) * (glitz * 2.10 + caustic * 0.70);'
          + '   vec3 mistCol = skyBright * 0.94 + vec3(0.035, 0.042, 0.052);'
          + '   float innenBoost = uInnenPass > 0.5 ? 1.18 : 0.86;'
          + '   float mistA = smoothstep(0.25, 0.95, dropWet) * (uInnenPass > 0.5 ? 0.045 : 0.055);'
          + '   float beadA = clamp((dropRim * 0.52 + glitz * 0.65 + caustic * 0.25 + dropMask * 0.11) * innenBoost, 0.0, 0.68);'
          + '   vec3 wetC = mix(mistCol, dropCol + specDot, clamp(beadA * 1.85, 0.0, 1.0));'
          + '   float baseA = uInnenPass > 0.5 ? min(a, 0.035) : mix(a, 1.0, clamp(F * 1.1, 0.0, 1.0));'
          + '   c = mix(glas > 0.5 ? (al * 0.30 * himmel + sp) : (al * 0.16 * himmel + sp * 0.60), wetC + sp * 0.38, clamp(beadA + mistA, 0.0, 0.95));'
          + '   a = clamp(baseA + beadA * 0.82 + mistA * 0.96, 0.0, 0.78);'
          + '  } else { a = uInnenPass > 0.5 ? min(a, 0.03) : mix(a, 1.0, clamp(F * 1.1, 0.0, 1.0)); if (glas > 0.5) c = al * 0.30 * himmel + sp; } }'
        : '  a = uInnenPass > 0.5 ? min(a, 0.03) : mix(a, 1.0, clamp(F * 1.1, 0.0, 1.0)); if (glas > 0.5) c = al * 0.30 * himmel + sp; }')
      + ' if (uBremsGlut > 0.005) { float bg = clamp(uBremsGlut, 0.0, 1.35), rr = length(vlp.yz), rg = smoothstep(0.152, 0.185, rr) * (1.0 - smoothstep(0.266, 0.280, rr)) * (0.84 + 0.16 * sin(rr * 170.0)) * (0.35 + 0.85 * clamp(tb.r * 1.6, 0.0, 1.0));'
      + '  vec3 bc = mix(vec3(0.75, 0.015, 0.002), vec3(2.2, 0.16, 0.008), smoothstep(0.0, 0.45, bg)); bc = mix(bc, vec3(5.0, 0.92, 0.045), smoothstep(0.40, 0.85, bg)); bc = mix(bc, vec3(8.5, 2.75, 0.30), smoothstep(0.82, 1.25, bg)); c += bc * (bg * bg * 0.92 * rg); }'
      + ' if (emis > 0.0) { float txMx = max(tb.r, max(tb.g, tb.b)), optK = smoothstep(0.06, 0.72, txMx), hell = 0.16 + 1.06 * optK, colli = 0.44 + 0.56 * pow(nv, 1.85), kern = pow(nv, 4.2) * (0.35 + 0.65 * optK);'
      + '  if (tint.r > 0.7 && tint.g < 0.3) { float brK = smoothstep(2.45, 3.1, emis); vec3 bR = mix(' + n3(VF_U3_AUTO.rueck) + ', ' + n3(VF_U3_AUTO.brems) + ', brK), kR = mix(vec3(5.4, 0.20, 0.04), vec3(16.5, 1.15, 0.20), brK); c += mix(bR, kR, kern * (0.45 + 0.55 * brK)) * (min(emis * 0.46, 1.08) * hell * colli); }'
      + '  else { vec3 bF = ' + n3(VF_U3_AUTO.front) + ' * tint, kF = mix(bF, vec3(14.8, 14.5, 14.0), 0.58); c += mix(bF, kF, kern * 0.72) * (min(emis * 0.44, 1.24) * hell * colli); } }'
      + ' gl_FragColor = vec4(raus(dunst(c, -V, w)), a); }';
    return vfU3Prog(gl, vs, fs, '#extension GL_OES_standard_derivatives : enable' + NL + (lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : ''));
  }

  // ---- Himmel nach dem Boden ----
  // Der Himmel lief als Vollbild vor allem anderen, gut die Haelfte lag danach unter Boden und Strecke (im Zimmer fast alles unter den Waenden). Jetzt kommt er
  // nach den Flaechen (im Zimmer nach den Waenden) auf die Fernebene und rechnet nur noch die freien Bildpunkte. Vor allem, was durchscheint.
  function vfU3HimmelVormerken(k, w, h) { if (!vfU3NaturDa()) return false; const B = vfU3Blick(k, w, h); B.spaet = true; VF.u3Spaet = B; return true; }
  function vfU3HimmelSpaet(gl, ende) {
    const B = VF.u3Spaet;
    if (!B || (!ende && vfU3Raum() && VF.waende)) return;
    VF.u3Spaet = null; if (vfU3ImZimmer(VF.augeJetzt)) return;   // 60v4-zimmer-leicht.js
    vfPassZeit('himmel', () => vfU3HimmelMalen(gl, B, false)); gl.useProgram(VF.prog);
  }
  // Kanten von Baeumen und Halmen: mit der Mehrfachabtastung der Leinwand wird aus der Deckung ein weicher Rand (Alpha to Coverage). 0 = harte Schwelle.
  function vfU3Deckung(gl, an) {
    const m = gl.__proben === undefined ? (gl.__proben = gl.getParameter(gl.SAMPLES) || 0) : gl.__proben, ja = m > 1 && !VF.zielFb && !VF.umwPass && vfU3Leicht();
    if (ja) { if (an) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); else gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); }
    return ja ? 1 : 0;
  }
