  // ==== KAMERA (nur Ultra): LINEARES LICHT, TONWERTKURVE, ZEITLICHE KANTENGLAETTUNG ====
  // BESTELLT (22.12.2026): "Mach die Grafik im Ulta-Modus fotorealistisch. Es sollte trotzdem noch flüssig laufen."
  //
  // 1. LICHT: Bis 2.0.3 rechnete jeder Werkstoff fuer sich die Tonwerte aus und schrieb fertige Bildschirmfarben; Schatten,
  //    Dunst, Spiegelungen und Lichthof lagen danach darueber. Eine Kamera macht es umgekehrt: erst faellt alles Licht
  //    zusammen, dann kommt EINMAL die Tonwertkurve. In Ultra steht im Halbfloat-Puffer (60l-foto.js) deshalb jetzt lineares
  //    Licht (1 = weisses Papier in der Sonne, Lampen und Sonnenreflexe darueber), und erst die Ausgabe macht daraus Farben.
  // 2. ALTE SHADER (Deko, Schilder, Funken ...) schreiben weiter Bildschirmfarben. vfHdrQuelle haengt an jeden Pixelshader
  //    die Umkehrung der Tonwertkurve: hdrAus_ = 1 -> lineares Licht (Fotopuffer), 0 -> wie immer (Spiegel, geteiltes Bild,
  //    Umgebungskarte, Quality). So sehen sie im fertigen Bild aus wie vorher, mischen sich aber richtig mit dem Licht.
  // 3. KANTEN UND TEMPO: jedes Bild wird mit etwas weniger Pixeln und um Bruchteile eines Pixels versetzt gezeichnet; der
  //    Verlauf der letzten Bilder (mit der Tiefe an die neue Stelle gerechnet, auch auf fahrenden Autos) ergibt daraus das volle Bild.
  //    Das glaettet Kanten, Zweige und Halme besser als FXAA und spart rund die Haelfte der Pixelarbeit. vfAufloesung passt die
  //    Pixelzahl an, bevor die Bildraten-Wache (VF_WACHE) Effekte abschalten muss.
  // v2.1.51: Desktop-iGPU- & Langsam-GPU-Erkennung (diskrete RTX/RX/Arc bleiben 100 % unveraendert auf vollem Ultra;
  // Intel UHD/HD/Iris/Xe-iGPU, AMD APU Vega/Radeon(TM) Graphics & Software-Renderer bekommen bandbreitenschonendes Ultra).
  function vfU3IstIgpu(gl) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    if (typeof VF !== 'undefined' && VF && typeof VF.u3Igpu === 'boolean') return VF.u3Igpu;
    if (!g) return false;
    if (g.__u3Igpu !== undefined) return g.__u3Igpu;
    let ren = '';
    try {
      const dbg = g.getExtension('WEBGL_debug_renderer_info');
      ren = String((dbg ? g.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '') || g.getParameter(g.RENDERER) || '');
    } catch (e) { ren = ''; }
    const istDiskretArc = /\bArc\b.*\b[AB]\d{3}/i.test(ren);
    const istIgpu = !istDiskretArc && (
      /Intel.*(?:UHD|HD\s*Graphics|Iris|Graphics|Xe\b|GMA)/i.test(ren)
      || /AMD\s+Radeon\(TM\)\s+Graphics|Radeon\(TM\)\s+R[2-7]\b|Radeon.*Vega\s*(?:[3-9]|1[01])\b|Radeon\s+(?:6[168]0M|7[468]0M|8[689]0M)/i.test(ren)
      || /SwiftShader|llvmpipe|softpipe|Microsoft\s+Basic|WARP/i.test(ren)
    );
    g.__u3Igpu = istIgpu;
    return istIgpu;
  }
  // Dynamischer Sparmodus: aktiv auf erkannten iGPUs ODER wenn ein maskierter Browser (z. B. Firefox resistFingerprinting)
  // trotz niedriger TAA-Stufe dauerhaft > 28 ms GPU-Zeit meldet (rastet pro Kontext ein, kein Flackern).
  function vfU3SparModus(gl) {
    const g = gl || (typeof VF !== 'undefined' && VF ? VF.gl : null);
    if (vfU3IstIgpu(g)) return true;
    if (g && g.__u3Spar) return true;
    const A = typeof VF !== 'undefined' && VF ? VF.aufl : null;
    if (A && A.stufe <= 1 && (A.seit || 0) >= 2500 && ((A.gpu > 28 && A.n >= 50) || (!(A.gpu > 0) && A.bild > 36 && A.n >= 80))) {
      if (g) g.__u3Spar = true;
      return true;
    }
    return false;
  }
  const VF_KAMERA = { ev: 2.18, kraft: 1.58, satt: 1.22, vignette: 0.12, korn: 0.0045, scharf: 0.78, hof: 0.14 };
  // v2.1.49: Waehlbare Foto-Look-Presets (Foto ACC / Cineastisch / TV-Onboard) & Motion-Blur-Stufen.
  const VF_LOOK_STORE = 'omegasim-vf-look';
  const VF_MBLUR_STORE = 'omegasim-vf-mblur';
  const VF_LOOK_PROFILE = {
    foto: { idx: 0, hof: 0.14, god: 0.30, vign: 0.12, korn: 0.0045, scharf: 0.78, saum: 0.0000, kontrast: 1.00, satt: 1.00, warm: 0.00 },
    kino: { idx: 1, hof: 0.22, god: 0.48, vign: 0.21, korn: 0.0068, scharf: 0.62, saum: 0.0014, kontrast: 1.08, satt: 1.07, warm: 0.06 },
    tv:   { idx: 2, hof: 0.11, god: 0.22, vign: 0.05, korn: 0.0028, scharf: 0.96, saum: 0.0020, kontrast: 1.04, satt: 0.97, warm: -0.02 },
  };
  function vfLookId() {
    try { const v = typeof vfLsLesen === 'function' ? vfLsLesen(VF_LOOK_STORE) : localStorage.getItem(VF_LOOK_STORE); if (v && VF_LOOK_PROFILE[v]) return v; } catch (e) { /* egal */ }
    return 'foto';
  }
  function vfLookSetzen(id) {
    const v = VF_LOOK_PROFILE[id] ? id : 'foto';
    try { localStorage.setItem(VF_LOOK_STORE, v); if (typeof vfLsUngueltig === 'function') vfLsUngueltig(VF_LOOK_STORE); } catch (e) { /* egal */ }
    return v;
  }
  function vfLookProfil() { return VF_LOOK_PROFILE[vfLookId()] || VF_LOOK_PROFILE.foto; }
  function vfLookIndex() { return vfLookProfil().idx; }
  function vfMotionBlurId() {
    try { const v = typeof vfLsLesen === 'function' ? vfLsLesen(VF_MBLUR_STORE) : localStorage.getItem(VF_MBLUR_STORE); if (v === 'aus' || v === 'dezent' || v === 'stark') return v; } catch (e) { /* egal */ }
    return 'dezent';
  }
  function vfMotionBlurSetzen(id) {
    const v = (id === 'aus' || id === 'stark') ? id : 'dezent';
    try { localStorage.setItem(VF_MBLUR_STORE, v); if (typeof vfLsUngueltig === 'function') vfLsUngueltig(VF_MBLUR_STORE); } catch (e) { /* egal */ }
    return v;
  }
  function vfMotionBlurStufe() {
    const id = vfMotionBlurId();
    return id === 'aus' ? 0 : id === 'stark' ? 0.68 : 0.28;
  }
  // v2.1.49: Stall-freie analytische Augen-Adaptation (reagiert weich auf Sonnen-Gegenlicht, Cockpit-Schatten & Regen).
  function vfAutoBelichtung(K, dt) {
    if (!K || !K.k) return 1;
    const f = [K.k.ziel[0] - K.k.auge[0], K.k.ziel[1] - K.k.auge[1], K.k.ziel[2] - K.k.auge[2]];
    const fl = Math.hypot(f[0], f[1], f[2]) || 1;
    const sd = typeof vfSonne === 'function' ? vfSonne() : [0.35088, 0.90226, 0.25063];
    const sunDot = Math.max(0, (f[0] * sd[0] + f[1] * sd[1] + f[2] * sd[2]) / fl);
    const L = typeof vfU3Licht === 'function' ? vfU3Licht() : null;
    const klar = L ? (1 - L.k * 0.85) : 1;
    const id = (typeof vfTz === 'function' && vfTz() && vfTz().id) || 'mittag';
    const istCockpit = typeof vfKameraId === 'function' && vfKameraId() === 'cockpit';
    const zi = typeof vfU3Raum === 'function' && vfU3Raum();
    let ziel = 1.0;
    if (!zi && id !== 'nacht') {
      // Gegen die Sonne schliesst die Blende leicht (-11 %); abgewandt oder im Cockpit oeffnet sie sanft.
      ziel *= 1.0 - 0.11 * Math.pow(sunDot, 3.0) * klar;
      if (id === 'abend' || id === 'morgen') ziel *= 1.05;
    }
    if (istCockpit) ziel *= 1.08;
    const cur = (typeof VF.belAuto === 'number' && isFinite(VF.belAuto)) ? VF.belAuto : ziel;
    const alpha = Math.min(1, Math.max(0.02, (dt || 0.016) * 1.65));
    VF.belAuto = cur + (ziel - cur) * alpha;
    return (VF.belKam || 1) * VF.belAuto;
  }
  const VF_KAMERA_KURVE = [15.5, -40.14, 31.96, -6.868, 0.4298, 0.1191, -0.00232];
  // Tonwertkurve AgX (Troy Sobotka, Naeherung Benjamin Wrensch, MIT): helle Farben laufen wie auf Film ins Weisse aus.
  function vfKameraGlsl() {
    const K = VF_KAMERA, z = (x) => x.toFixed(6), k = VF_KAMERA_KURVE;
    return 'vec3 kamera(vec3 c){ c = mat3(0.842479, 0.042328, 0.042376, 0.078434, 0.878469, 0.078434, 0.079224, 0.079166, 0.879143) * (max(c, vec3(0.0)) * ' + z(K.ev) + ');'
      + ' c = clamp(log2(max(c, vec3(1e-6))) * 0.0606066 + 0.756006, 0.0, 1.0); vec3 c2 = c * c, c4 = c2 * c2;'
      + ' c = ' + z(k[0]) + ' * c4 * c2 - ' + z(-k[1]) + ' * c4 * c + ' + z(k[2]) + ' * c4 - ' + z(-k[3]) + ' * c2 * c + ' + z(k[4]) + ' * c2 + ' + z(k[5]) + ' * c - ' + z(-k[6]) + ';'
      + ' c = pow(max(c, vec3(0.0)), vec3(' + z(K.kraft) + ')); c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, ' + z(K.satt) + ');'
      + ' return clamp(mat3(1.196879, -0.052897, -0.052972, -0.098021, 1.151903, -0.098043, -0.099030, -0.098961, 1.151074) * c, 0.0, 1.0); }';
  }
  // Schnelle rationale AgX-Naeherung fuer Desktop-iGPUs (Fehler <= 0,007, identischer AgX-Farbraum, ohne log2/pow).
  function vfKameraGlslFast() {
    return 'vec3 kamera(vec3 c){ c = mat3(1.836604, 0.092275, 0.092380, 0.170986, 1.915062, 0.170986, 0.172708, 0.172582, 1.916532) * max(c, vec3(0.0));'
      + ' c = c * (5.02351 * c + 3.18155) / (c * (4.88748 * c + 6.00079) + 1.0);'
      + ' return clamp(mat3(1.413428, -0.111308, -0.111401, -0.276903, 1.247971, -0.276966, -0.136698, -0.136617, 1.388425) * c, 0.0, 1.0); }';
  }
  // Dieselbe Kurve fuer einen Grauwert (Umkehrung, Selbsttest).
  function vfKameraGrau(x) {
    const K = VF_KAMERA, k = VF_KAMERA_KURVE;
    let c = Math.max(0, Math.min(1, Math.log2(Math.max(1e-6, x * K.ev * 0.999979)) * 0.0606066 + 0.756006));
    c = k[0] * c ** 6 + k[1] * c ** 5 + k[2] * c ** 4 + k[3] * c ** 3 + k[4] * c * c + k[5] * c + k[6];
    return Math.max(0, Math.min(1, Math.pow(Math.max(0, c), K.kraft)));
  }
  // Umkehrung als Polynom 5. Grades: log2(Licht) aus dem Bildschirmwert (kleinste Quadrate, einmal je Sitzung).
  let vfKameraPolyMerk = null;
  function vfKameraPoly() {
    if (vfKameraPolyMerk) return vfKameraPolyMerk;
    const n = 6, A = Array.from({ length: n }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= 240; i++) {
      const lg = -11 + 13.2 * i / 240, d = vfKameraGrau(Math.pow(2, lg));
      if (d < 0.012 || d > 0.94) continue;
      const t = d * 2 - 1, p = [1]; for (let j = 1; j < n; j++) p.push(p[j - 1] * t);
      const g = d < 0.05 ? 0.35 : 1;
      for (let r = 0; r < n; r++) { for (let c = 0; c < n; c++) A[r][c] += g * p[r] * p[c]; A[r][n] += g * p[r] * lg; }
    }
    for (let c = 0; c < n; c++) {
      let b = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[b][c])) b = r;
      const m = A[c]; A[c] = A[b]; A[b] = m;
      for (let r = 0; r < n; r++) { if (r === c) continue; const f = A[r][c] / A[c][c]; for (let k = c; k <= n; k++) A[r][k] -= f * A[c][k]; }
    }
    vfKameraPolyMerk = A.map((z, i) => z[n] / z[i]);
    return vfKameraPolyMerk;
  }
  const VF_KAMERA_MAX = 0.93;   // hellere Bildschirmwerte (Lampen, Funken) wachsen linear weiter
  function vfVonBild(d) {
    const P = vfKameraPoly(), x = Math.max(0.012, Math.min(VF_KAMERA_MAX, d)), t = x * 2 - 1;
    return Math.pow(2, ((((P[5] * t + P[4]) * t + P[3]) * t + P[2]) * t + P[1]) * t + P[0]) * Math.min(1, Math.max(0, d) / 0.012) + Math.max(0, d - VF_KAMERA_MAX) * 7;
  }
  function vfVonBildGlsl() {
    const P = vfKameraPoly().map((x) => '(' + x.toFixed(6) + ')');
    return 'vec3 vonBild(vec3 d){ vec3 t = clamp(d, 0.012, ' + VF_KAMERA_MAX.toFixed(2) + ') * 2.0 - 1.0;'
      + ' return exp2(((((' + P[5] + ' * t + ' + P[4] + ') * t + ' + P[3] + ') * t + ' + P[2] + ') * t + ' + P[1] + ') * t + ' + P[0] + ') * clamp(d * 83.333, 0.0, 1.0)'
      + ' + max(d - ' + VF_KAMERA_MAX.toFixed(2) + ', vec3(0.0)) * 7.0; }';
  }
  // Pixelshader fuer den Fotopuffer ergaenzen (aufgerufen von vfShader). Shader mit eigener linearer Ausgabe oder ohne
  // Bezug zur Szene (Durchgaenge der Kamera, Schattenkarte) tragen die Marke VF_ROH und bleiben, wie sie sind.
  // Mischen: dunkle halbdurchsichtige Flaechen (Kontaktschatten, Zaun) deckten im Bildschirmwert; im linearen Licht
  // braucht es dafuer mehr Deckkraft (1 - (1 - a)^2,2). objId_: Nummer des fahrenden Autos fuer die Kantenglaettung.
  const VF_ROH = '/*ROH*/';
  function vfHdrQuelle(gl, typ, quelle) {
    if (typ !== gl.FRAGMENT_SHADER || typeof VF === 'undefined' || !VF || !VF.ultra) return quelle;
    const q = String(quelle);
    if (q.indexOf(VF_ROH) >= 0 || q.indexOf('gl_FragColor') < 0 || !/void\s+main\s*\(/.test(q)) return quelle;
    return q.replace(/void\s+main\s*\(\s*(void)?\s*\)/, 'void szene_()')
      + ' uniform float hdrAus_; uniform float objId_; ' + vfVonBildGlsl()
      + ' void main(){ szene_(); if (hdrAus_ > 0.5) { vec3 d_ = gl_FragColor.rgb; float a_ = gl_FragColor.a;'
      + ' float dk_ = 1.0 - smoothstep(0.02, 0.14, max(max(d_.r, d_.g), d_.b)); if (a_ < 0.999) a_ = mix(a_, 1.0 - pow(max(1.0 - a_, 0.0), 2.2), dk_);'
      + ' gl_FragColor = vec4(vonBild(d_), objId_ > 0.5 ? 1.0 + objId_ : a_); } }';
  }
  // ---- Shader im Voraus ----
  // Uebersetzen dauert je Programm 20 bis 400 ms. vfU3Vorab (60q) stoesst alle Programme der Fahrt auf einmal an, ohne auf sie zu warten; der
  // Treiber arbeitet nebenher, waehrend Strecke und Autos gebaut werden. Erst der erste Gebrauch holt das Programm hier ab und prueft es.
  // Vorher stand das erste Bild dafuer rund zwei Sekunden. Im Vorlauf (V.an) kommt null zurueck.
  function vfVorabStand(gl) { return gl.__vorab || (gl.__vorab = { M: new Map(), an: false }); }
  function vfProgHolen(gl, vs, fs) {
    const V = vfVorabStand(gl), key = vs + '|' + fs; let E = V.M.get(key);
    if (!E) {
      const mk = (typ, q) => { const s = gl.createShader(typ); gl.shaderSource(s, vfGlsl300(gl, typ, vfHdrQuelle(gl, typ, q))); gl.compileShader(s); return s; };
      E = { p: gl.createProgram(), v: mk(gl.VERTEX_SHADER, vs), f: mk(gl.FRAGMENT_SHADER, fs) };
      gl.attachShader(E.p, E.v); gl.attachShader(E.p, E.f); gl.linkProgram(E.p);
      if (V.an) V.M.set(key, E);
    }
    if (V.an) return null;
    V.M.delete(key);
    if (!gl.getProgramParameter(E.p, gl.LINK_STATUS)) {
      const t = [E.v, E.f].map((s) => (gl.getShaderParameter(s, gl.COMPILE_STATUS) ? '' : gl.getShaderInfoLog(s) || '')).join(' ').trim();
      throw new Error(t || gl.getProgramInfoLog(E.p) || 'Shader');
    }
    gl.deleteShader(E.v); gl.deleteShader(E.f);
    vfGl2UboBind(gl, E.p);
    return E.p;
  }
  // Programme bekommen hdrAus_/objId_ beim Einschalten (useProgram); das Mischen schaltet die Autonummer aus (sie steht im Alpha).
  function vfHdrHaken(gl) {
    if (gl.__hdrHaken) return;
    gl.__hdrHaken = true;
    const up = gl.useProgram.bind(gl), an = gl.enable.bind(gl), aus = gl.disable.bind(gl);
    let P = null, misch = false;
    const obj = () => { if (P && P.objLoc_) { const v = VF.hdrZiel && !misch ? (VF.objId || 0) : 0; if (P.objWert_ !== v) { gl.uniform1f(P.objLoc_, v); P.objWert_ = v; } } };
    gl.useProgram = (p) => {
      up(p); P = p;
      if (!p) return;
      if (vfGl2UboAktiv(gl)) vfGl2UboSetHdr(gl, VF.hdrZiel);
      if (p.hdrLoc_ === undefined) { p.hdrLoc_ = gl.getUniformLocation(p, 'hdrAus_'); p.objLoc_ = gl.getUniformLocation(p, 'objId_'); }
      if (p.hdrLoc_) { const v = VF.hdrZiel ? 1 : 0; if (p.hdrWert_ !== v) { gl.uniform1f(p.hdrLoc_, v); p.hdrWert_ = v; } }
      obj();
    };
    gl.enable = (c) => { an(c); if (c === gl.BLEND) { misch = true; obj(); } };
    gl.disable = (c) => { aus(c); if (c === gl.BLEND) { misch = false; obj(); } };
    gl.__objNeu = obj;
  }
  // Umschalten zwischen linearem Licht (Fotopuffer) und Bildschirmfarben; das laufende Programm wird neu gesetzt.
  function vfHdrZiel(gl, an) { VF.hdrZiel = !!an; if (vfGl2UboAktiv(gl)) vfGl2UboSetHdr(gl, VF.hdrZiel); }

  // ---- Fahrende Autos fuer die Kantenglaettung ----
  // Jedes gezeichnete Auto bekommt je Bild eine Nummer (1 bis VF_TAA_OBJ) und meldet seine Weltmatrix; aus der Matrix des
  // vorigen Bildes (gleiches Modell, naechster Ort) entsteht der Weg seiner Pixel. Ohne das zoegen Autos Schlieren.
  const VF_TAA_OBJ = 9;
  function vfTaaObjekt(gl, M, w) {
    const T = VF.taa;
    if (!T || !VF.hdrZiel || !T.an || vfGeistA) { VF.objId = 0; return 0; }
    if (T.obj.length >= VF_TAA_OBJ) { VF.objId = 0; return 0; }
    let b = null, bd = 64;
    for (const o of T.objAlt) { if (o.M !== M) continue; const d = (o.w[12] - w[12]) ** 2 + (o.w[13] - w[13]) ** 2 + (o.w[14] - w[14]) ** 2; if (d < bd) { bd = d; b = o; } }
    T.obj.push({ M, w: Array.prototype.slice.call(w), alt: b ? b.w : null });
    VF.objId = T.obj.length;
    return VF.objId;
  }
  // Umkehrung einer 4x4-Matrix ohne Projektion (Drehung/Skalierung + Verschiebung), spaltenweise wie ueberall.
  function vfAffinInvers(m) {
    const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], i = m[10];
    const A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, det = a * A + b * B + c * C, k = det ? 1 / det : 0;
    const r = [A * k, B * k, C * k, 0, (c * h - b * i) * k, (a * i - c * g) * k, (b * g - a * h) * k, 0, (b * f - c * e) * k, (c * d - a * f) * k, (a * e - b * d) * k, 0, 0, 0, 0, 1];
    for (let s = 0; s < 3; s++) r[12 + s] = -(r[s] * m[12] + r[4 + s] * m[13] + r[8 + s] * m[14]);
    return r;
  }

  // ---- Zeitliche Kantenglaettung mit Hochskalieren ----
  const VF_TAA_STUFEN = [0.56, 0.62, 0.68, 0.75, 0.84, 0.92, 1];
  const VF_TAA_STUFEN_IGPU = [0.48, 0.54, 0.60, 0.68, 0.76, 0.84, 0.94];
  const VF_TAA_START = 3;
  const VF_TAA_START_IGPU = 1;
  function vfTaaAn(F) { return !!(F && F.hdr && F.taaP && !VF.taaAus); }
  function vfHalton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  // Vor der Szene: Versatz dieses Bildes (Bruchteil eines Pixels) in die Projektion.
  function vfTaaBeginn(F, k, W, H) {
    const T = VF.taa || (VF.taa = { n: 0, obj: [], objAlt: [], an: false, pvAlt: null, neu: true, jit: [0, 0] });
    T.objAlt = T.obj; T.obj = []; VF.objId = 0;
    T.an = vfTaaAn(F);
    if (!T.an) { T.neu = true; T.jit = [0, 0]; return T; }
    T.n = (T.n % 16) + 1;
    T.jit = [vfHalton(T.n, 2) - 0.5, vfHalton(T.n, 3) - 0.5];
    const id = vfKameraId(), a = k.auge;
    if (T.id !== id || !T.auge || Math.hypot(a[0] - T.auge[0], a[1] - T.auge[1], a[2] - T.auge[2]) > 14 || T.W !== W || T.H !== H) T.neu = true;
    T.id = id; T.auge = [a[0], a[1], a[2]]; T.W = W; T.H = H;
    return T;
  }
  function vfTaaProjektion(P, T, W, H) {
    if (!T || !T.an) return P;
    const p = Array.prototype.slice.call(P);
    p[8] -= 2 * T.jit[0] / W; p[9] -= 2 * T.jit[1] / H;
    return p;
  }
  // Weg je Pixel in der Groesse der Szene (F.V): naechste Tiefe im Kreuz (Kanten der Autos ziehen ihre Glaettung mit), Matrix
  // der Welt oder des Autos. rg = Weg im Bild (uv) mal 64, b = 1 wo es keinen Verlauf gibt.
  function vfTaaWegProg(gl) {
    return vfFotoProg(gl, VF_FOTO_GLSL + 'uniform sampler2D szene; uniform vec2 einG; uniform vec2 jit; uniform mat4 rp; uniform mat4 rpO[' + VF_TAA_OBJ + '];'
      + 'void main(){ vec2 e = 1.0 / einG, ub = vuv, o1 = e, o2 = vec2(e.x, -e.y); float zb = texture2D(tiefe, ub).r;'
      + ' float z1 = texture2D(tiefe, vuv + o1).r, z2 = texture2D(tiefe, vuv - o1).r, z3 = texture2D(tiefe, vuv + o2).r, z4 = texture2D(tiefe, vuv - o2).r;'
      + ' if (z1 < zb) { zb = z1; ub = vuv + o1; } if (z2 < zb) { zb = z2; ub = vuv - o1; } if (z3 < zb) { zb = z3; ub = vuv + o2; } if (z4 < zb) { zb = z4; ub = vuv - o2; }'
      + ' float id = texture2D(szene, ub).a; vec2 uu = ub - jit * e; float z = lin(zb); vec4 h = vec4((uu * 2.0 - 1.0) * tanH * z, -z, zb > 0.999999 ? 0.0 : 1.0);'
      + ' vec4 q = rp * h; if (id > 1.5) { for (int i = 0; i < ' + VF_TAA_OBJ + '; i++) { if (abs(id - 2.0 - float(i)) < 0.5) q = rpO[i] * h; } }'
      + ' gl_FragColor = vec4((q.xy / max(q.w, 1e-5) * 0.5 + 0.5 - uu) * 64.0, q.w <= 0.0 ? 1.0 : 0.0, id > 1.5 ? 1.0 : 0.0); }');
  }
  function vfTaaProg(gl) {
    const igpu = vfU3IstIgpu(gl);
    if (igpu) {
      // v2.1.69 (iGPU-Schaerfe & Leistung): 5-Tap-Kreuz-Varianzbox + scharfer Gauss-Kern + 5-Tap-Catmull-Rom-Verlauf
      // (verhindert rekursiven Bilinear-Matsch bei Bewegung, spart trotzdem 4 Nachbarzugriffe gegenueber 3x3).
      return vfFotoProg(gl, 'uniform sampler2D jetzt; uniform sampler2D alt; uniform sampler2D weg; uniform vec2 einG; uniform vec2 ausG; uniform vec2 jit; uniform float neu; uniform float schaerfe;'
        + 'vec3 ycc(vec3 c){ return vec3(dot(c, vec3(0.25, 0.5, 0.25)), c.r - c.b, dot(c, vec3(-0.5, 1.0, -0.5))); }'
        + 'vec4 lies(vec2 u){ vec4 c = texture2D(jetzt, u); return vec4(ycc(c.rgb / (1.0 + max(max(c.r, c.g), c.b))), c.a); }'
        + 'vec3 rgb(vec3 y){ float t = y.x - y.z * 0.5; return vec3(t + y.y * 0.5, y.x + y.z * 0.5, t - y.y * 0.5); }'
        + 'void main(){ vec2 e = 1.0 / einG, p = vuv * einG + jit, m = floor(p) + 0.5, d = m - p; vec2 um = m * e; float ks = schaerfe;'
        + ' vec4 c0 = lies(um), c1 = lies(um + vec2(e.x, 0.0)), c2 = lies(um - vec2(e.x, 0.0)), c3 = lies(um + vec2(0.0, e.y)), c4 = lies(um - vec2(0.0, e.y));'
        + ' float dd = dot(d, d); vec4 w = exp(-ks * (vec4(dd + 1.0) + 2.0 * vec4(d.x, -d.x, d.y, -d.y))); float w0 = exp(-ks * dd);'
        + ' vec4 s = (c0 * w0 + c1 * w.x + c2 * w.y + c3 * w.z + c4 * w.w) / (w0 + w.x + w.y + w.z + w.w);'
        + ' vec4 W = texture2D(weg, um); vec2 hu = vuv + W.xy * 0.015625;'
        + ' if (neu > 0.5 || W.z > 0.5 || hu.x < 0.0 || hu.x > 1.0 || hu.y < 0.0 || hu.y > 1.0) { gl_FragColor = vec4(max(rgb(s.rgb), vec3(0.0)), s.a); return; }'
        + ' vec4 m1 = (c0 + c1 + c2 + c3 + c4) * 0.2, m2 = (c0 * c0 + c1 * c1 + c2 * c2 + c3 * c3 + c4 * c4) * 0.2;'
        + ' vec4 sg = sqrt(max(m2 - m1 * m1, vec4(0.0)));'
        + ' vec2 hp = hu * ausG, tc = floor(hp - 0.5) + 0.5, f = hp - tc, f2 = f * f, f3 = f2 * f, ia = 1.0 / ausG;'
        + ' vec2 a0 = f2 - 0.5 * (f3 + f), a1 = 1.5 * f3 - 2.5 * f2 + 1.0, a3 = 0.5 * (f3 - f2), a2 = 1.0 - a0 - a1 - a3, am = a1 + a2;'
        + ' vec2 tm = (tc + a2 / am) * ia, t0 = (tc - 1.0) * ia, t3 = (tc + 2.0) * ia; float g0 = am.x * am.y, g1 = am.x * a0.y, g2 = a0.x * am.y, g3 = a3.x * am.y, g4 = am.x * a3.y;'
        + ' vec4 a = (texture2D(alt, tm) * g0 + texture2D(alt, vec2(tm.x, t0.y)) * g1 + texture2D(alt, vec2(t0.x, tm.y)) * g2'
        + '  + texture2D(alt, vec2(t3.x, tm.y)) * g3 + texture2D(alt, vec2(tm.x, t3.y)) * g4) / (g0 + g1 + g2 + g3 + g4);'
        + ' float mv = length(W.xy * ausG) * 0.015625, calm = 1.0 - smoothstep(0.12, 1.20, mv);'
        + ' vec4 v = vec4(ycc(max(a.rgb, vec3(0.0))), a.a), hb = max(sg * mix(1.25, 2.15, calm), vec4(0.004)), r = v - m1, k = abs(r / hb); float mk = max(k.x, max(k.y, k.z)); if (mk > 1.0) v.rgb = m1.rgb + r.rgb / mk; if (k.a > 1.0) v.a = m1.a + r.a / k.a;'
        + ' v = mix(v, s, mix(mix(0.11, 0.22, w0), mix(0.055, 0.12, w0), calm)); gl_FragColor = vec4(max(rgb(v.rgb), vec3(0.0)), clamp(v.a, 0.0, 1.0)); }');
    }
    return vfFotoProg(gl, 'uniform sampler2D jetzt; uniform sampler2D alt; uniform sampler2D weg; uniform vec2 einG; uniform vec2 ausG; uniform vec2 jit; uniform float neu; uniform float schaerfe;'
      + 'vec3 ycc(vec3 c){ return vec3(dot(c, vec3(0.25, 0.5, 0.25)), c.r - c.b, dot(c, vec3(-0.5, 1.0, -0.5))); }'
      + 'vec4 lies(vec2 u){ vec4 c = texture2D(jetzt, u); return vec4(ycc(c.rgb / (1.0 + max(max(c.r, c.g), c.b))), c.a); }'
      + 'vec3 rgb(vec3 y){ float t = y.x - y.z * 0.5; return vec3(t + y.y * 0.5, y.x + y.z * 0.5, t - y.y * 0.5); }'
      + 'void main(){ vec2 e = 1.0 / einG, p = vuv * einG + jit, m = floor(p) + 0.5, d = m - p; vec2 um = m * e; float ks = schaerfe;'
      // 1. Dieses Bild an der Stelle des Ausgabepixels (Kreuz aus 5 Proben, Gauss) und ihre Streuung (Kasten fuer den Verlauf).
      // Alpha: Spiegelstaerke der Flaeche (F.mischL), laeuft geglaettet mit und wird erst in der Ausgabe gebraucht (60p-spiegelbild.js).
      + ' vec4 c0 = lies(um), c1 = lies(um + vec2(e.x, 0.0)), c2 = lies(um - vec2(e.x, 0.0)), c3 = lies(um + vec2(0.0, e.y)), c4 = lies(um - vec2(0.0, e.y));'
      + ' vec4 c5 = lies(um + vec2(e.x, e.y)), c6 = lies(um + vec2(-e.x, e.y)), c7 = lies(um + vec2(e.x, -e.y)), c8 = lies(um + vec2(-e.x, -e.y));'
      + ' float dd = dot(d, d); vec4 w = exp(-ks * (vec4(dd + 1.0) + 2.0 * vec4(d.x, -d.x, d.y, -d.y))); float w0 = exp(-ks * dd);'
      + ' vec4 s = (c0 * w0 + c1 * w.x + c2 * w.y + c3 * w.z + c4 * w.w) / (w0 + w.x + w.y + w.z + w.w);'
      + ' vec4 W = texture2D(weg, um); vec2 hu = vuv + W.xy * 0.015625;'
      + ' if (neu > 0.5 || W.z > 0.5 || hu.x < 0.0 || hu.x > 1.0 || hu.y < 0.0 || hu.y > 1.0) { gl_FragColor = vec4(max(rgb(s.rgb), vec3(0.0)), s.a); return; }'
      + ' vec4 m1 = (c0 + c1 + c2 + c3 + c4 + c5 + c6 + c7 + c8) * 0.1111111;'
      + ' vec4 m2 = (c0 * c0 + c1 * c1 + c2 * c2 + c3 * c3 + c4 * c4 + c5 * c5 + c6 * c6 + c7 * c7 + c8 * c8) * 0.1111111;'
      + ' vec4 sg = sqrt(max(m2 - m1 * m1, vec4(0.0)));'
      // 2. Verlauf mit Catmull-Rom (5 Proben), auf den 3x3-Kasten der Nachbarn begrenzt (ruhiger im Stand, flink in Bewegung).
      + ' vec2 hp = hu * ausG, tc = floor(hp - 0.5) + 0.5, f = hp - tc, f2 = f * f, f3 = f2 * f, ia = 1.0 / ausG;'
      + ' vec2 a0 = f2 - 0.5 * (f3 + f), a1 = 1.5 * f3 - 2.5 * f2 + 1.0, a3 = 0.5 * (f3 - f2), a2 = 1.0 - a0 - a1 - a3, am = a1 + a2;'
      + ' vec2 tm = (tc + a2 / am) * ia, t0 = (tc - 1.0) * ia, t3 = (tc + 2.0) * ia; float g0 = am.x * am.y, g1 = am.x * a0.y, g2 = a0.x * am.y, g3 = a3.x * am.y, g4 = am.x * a3.y;'
      + ' vec4 a = (texture2D(alt, tm) * g0 + texture2D(alt, vec2(tm.x, t0.y)) * g1 + texture2D(alt, vec2(t0.x, tm.y)) * g2'
      + '  + texture2D(alt, vec2(t3.x, tm.y)) * g3 + texture2D(alt, vec2(tm.x, t3.y)) * g4) / (g0 + g1 + g2 + g3 + g4);'
      + ' float mv = length(W.xy * ausG) * 0.015625, calm = 1.0 - smoothstep(0.12, 1.20, mv);'
      + ' vec4 v = vec4(ycc(max(a.rgb, vec3(0.0))), a.a), hb = max(sg * mix(1.35, 2.35, calm), vec4(0.004)), r = v - m1, k = abs(r / hb); float mk = max(k.x, max(k.y, k.z)); if (mk > 1.0) v.rgb = m1.rgb + r.rgb / mk; if (k.a > 1.0) v.a = m1.a + r.a / k.a;'
      + ' v = mix(v, s, mix(mix(0.06, 0.16, w0), mix(0.035, 0.09, w0), calm)); gl_FragColor = vec4(max(rgb(v.rgb), vec3(0.0)), clamp(v.a, 0.0, 1.0)); }');
  }
  // Nach dem Zusammensetzen (F.C, lineares Licht): Verlauf fortschreiben. Ergebnis (gestaucht: c / (1 + max)) in F.T[F.ti].
  function vfTaaMalen(gl, F, K) {
    const T = VF.taa, V = K.blick, iv = vfAffinInvers(V);
    const neu = F.taaNeu || T.neu || !T.pvAlt;
    const zu = F.ti = 1 - (F.ti || 0), von = 1 - zu;
    const M = T.m || (T.m = { rp: new Float32Array(16), o: new Float32Array(16 * VF_TAA_OBJ) });
    M.rp.set(vfMal(T.pvAlt || K.pvOhne, iv));
    for (let i = 0; i < VF_TAA_OBJ; i++) {
      const o = T.obj[i];
      M.o.set(o && o.alt ? vfMal(vfMal(T.pvAlt || K.pvOhne, vfMal(o.alt, vfAffinInvers(o.w))), iv) : M.rp, i * 16);
    }
    const tw = F.tw || F.w, th = F.th || F.h;
    const n = K.nah, f = K.fern, ty = Math.tan(K.fov * Math.PI / 360), tx = ty * F.W / F.H, s = F.W / tw;
    vfFotoZug(gl, F, F.wegP, F.V, F.W, F.H, [['tiefe', F.tz], ['szene', F.S.tex]], (u) => {
      gl.uniform2f(u.nf, n, f); gl.uniform2f(u.tanH, tx, ty); gl.uniform2f(u.einG, F.W, F.H); gl.uniform2f(u.jit, T.jit[0], T.jit[1]);
      gl.uniformMatrix4fv(u.rp, false, M.rp); gl.uniformMatrix4fv(u.rpO, false, M.o);
    });
    vfFotoZug(gl, F, F.taaP, F.T[zu], tw, th, [['jetzt', F.C.tex], ['weg', F.V.tex], ['alt', F.T[von].tex]], (u) => {
      gl.uniform2f(u.einG, F.W, F.H); gl.uniform2f(u.ausG, tw, th); gl.uniform2f(u.jit, T.jit[0], T.jit[1]);
      gl.uniform1f(u.neu, neu ? 1 : 0); gl.uniform1f(u.schaerfe, (F.igpu ? 1.45 : 1.25) / Math.max(0.25, s * s));
    });
    T.pvAlt = K.pvOhne; T.neu = false; F.taaNeu = false;
  }

  // ---- Aufloesung nach Leistung ----
  // Zwei Messungen: die Rechenzeit der Grafikkarte je Bild (EXT_disjoint_timer_query, wo es das gibt) und der Bildabstand.
  // Zu langsam: eine Stufe weniger Pixel (nach 0,7 s); deutlich Luft: eine Stufe mehr (nach 3 s, nur mit gemessener
  // Kartenzeit, hoechstens zweimal je Fahrt nach einem Rueckschritt). Erst wenn die kleinste Stufe nicht reicht, greift VF_WACHE.
  // Ohne zeitliche Kantenglaettung (Handy, kein Halbfloat) gelten eigene Stufen auf den Grundfaktor (vfFotoFaktor). Handys messen die
  // Kartenzeit meist nicht: laeuft es 6 s glatt, wird einmal eine Stufe hoeher versucht, nach dem ersten Rueckschritt nicht mehr.
  const VF_AUFL = { zielMs: 14.2, hochMs: 8.4, igpuZielMs: 24.0, igpuHochMs: 15.0, takt: 1.0, ohne: [0.60, 0.68, 0.77, 0.86, 0.93, 1, 1] };
  function vfAufloesung(gl, roh) {
    const A = VF.aufl || (VF.aufl = { stufe: vfAuflStart(gl), gpu: 0, langsam: 0, schnell: 0, dis: 0, n: 0, q: [], runter: 0 });
    if (A.ext === undefined) A.ext = gl.getExtension('EXT_disjoint_timer_query') || null;
    if (!(roh > 0) || roh > 250) { A.langsam = A.schnell = 0; return A; }
    A.bild = A.bild ? A.bild + (roh - A.bild) * 0.06 : roh;
    A.seit = (A.seit || 0) + roh;
    if (++A.n < 40 && A.seit < 1000) return A;
    const igpu = vfU3IstIgpu(gl);
    const zielMs = igpu ? VF_AUFL.igpuZielMs : VF_AUFL.zielMs;
    const hochMs = igpu ? VF_AUFL.igpuHochMs : VF_AUFL.hochMs;
    const bildZiel = igpu ? 29.0 : 19.5;
    const bildLuft = igpu ? 21.0 : 17.6;
    const stufen = igpu ? VF_TAA_STUFEN_IGPU : VF_TAA_STUFEN;
    const zuViel = A.gpu > 0 ? A.gpu > zielMs : A.bild > bildZiel;
    const blind = !(A.gpu > 0) && !!VF.foto && (vfTaaAn(VF.foto) ? A.runter < 3 : !(A.runter > 0));
    const luft = A.bild < bildLuft && (blind || (A.gpu > 0 && A.gpu < hochMs));
    A.langsam = zuViel ? A.langsam + roh : Math.max(0, A.langsam - roh * 2);
    A.schnell = luft ? A.schnell + roh : 0;
    if (A.langsam > 700 && A.stufe > 0) { A.stufe--; A.langsam = 0; A.schnell = 0; A.n = 0; A.seit = 0; A.runter++; A.gpu = 0; }
    else if (A.schnell > (blind ? 4500 : 3000) && A.stufe < stufen.length - 1 && A.runter < 3) { A.stufe++; A.schnell = 0; A.n = 0; A.seit = 0; A.gpu = 0; }
    return A;
  }
  function vfAuflStart(gl) { return vfU3IstIgpu(gl || VF.gl) ? VF_TAA_START_IGPU : VF_TAA_START; }
  function vfAuflFaktor(ohne) { if (VF.auflFest) return ohne ? Math.min(1, VF.auflFest) : VF.auflFest; const A = VF.aufl, igpu = vfU3IstIgpu(VF.gl), tab = ohne ? VF_AUFL.ohne : (igpu ? VF_TAA_STUFEN_IGPU : VF_TAA_STUFEN); return tab[A ? A.stufe : vfAuflStart()]; }
  // Solange die Aufloesung noch sinken kann, wartet die Bildraten-Wache (vfWacheMessen) mit Schatten und Leuchten.
  function vfAuflReserve() { return !!(VF.ultra && VF.foto && VF.foto.S && VF.aufl && VF.aufl.stufe > 0 && !VF.auflFest && !VF.p2); }
  // Zeitmessung um das ganze Bild; das Ergebnis kommt ein paar Bilder spaeter (kein Warten auf die Karte).
  function vfAuflMessen(gl, start) {
    const A = VF.aufl;
    if (!A || !A.ext || VF.auflAus || !gl || gl.isContextLost()) return;
    const E = A.ext;
    try {
      if (start) {
        while (A.q.length) {
          const q = A.q[0];
          if (!E.getQueryObjectEXT(q, E.QUERY_RESULT_AVAILABLE_EXT)) break;
          A.q.shift();
          const ms = E.getQueryObjectEXT(q, E.QUERY_RESULT_EXT) / 1e6;
          E.deleteQueryEXT(q);
          if (ms > 0.2 && ms < 200) A.gpu = A.gpu ? A.gpu + (ms - A.gpu) * 0.12 : ms;
        }
        // Taktwechsel der Karte (Stromsparen) macht Zeiten ungueltig; selten abfragen, die Abfrage kann warten.
        if (++A.dis > 90) { A.dis = 0; if (gl.getParameter(E.GPU_DISJOINT_EXT)) A.gpu = 0; }
        if (A.q.length < 4 && !A.lauf) { A.lauf = E.createQueryEXT(); E.beginQueryEXT(E.TIME_ELAPSED_EXT, A.lauf); }
      } else if (A.lauf) { E.endQueryEXT(E.TIME_ELAPSED_EXT); A.q.push(A.lauf); A.lauf = null; }
    } catch (e) { A.ext = null; A.lauf = null; A.q.length = 0; }
  }
