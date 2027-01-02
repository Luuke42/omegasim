  // ==== SPIEGELBILD DER AUTOS IN DER FAHRBAHN (Ultra und Quality, WIP) ====
  // BESTELLT (23.12.2026): "Außerdem idt das spiegelbild in der strecke am zucken - das stört sehr."
  //
  // Bis 2.0.12 suchte Ultra das Spiegelbild im fertigen Bild (Strahl mit zufaelligem Schritt, Viertelaufloesung): Treffer und Fehltreffer wechselten
  // von Bild zu Bild, der Fleck unter dem Heck aenderte 60-mal je Sekunde seine Form, und die zeitliche Kantenglaettung zog ihn mit der Fahrbahn statt
  // mit dem Auto. Quality malte rote und blaue Lampenflecken auf die Bahn.
  //
  // Jetzt gibt es das Spiegelbild wirklich. Jedes nahe Auto wird ein zweites Mal gezeichnet, an der Fahrbahn unter seinen Raedern gespiegelt, mit der
  // leichten Fassung (M.lod), in einen kleinen Puffer ohne Zufall und ohne Versatz. Seidenmatter Kunststoff streut: am Reifen ist das Spiegelbild
  // scharf, je hoeher der gespiegelte Punkt, desto weicher, und zwar laengs der Blickrichtung viel staerker als quer (deshalb die senkrecht gezogenen
  // Lichter auf Fotos der echten Bahn). Danach legt sich das Bild auf alles, was spiegelt:
  //   Ultra    in der Ausgabe (F.ausL, 60l-foto.js), NACH der zeitlichen Kantenglaettung; die Spiegelstaerke je Pixel reist im Alphakanal mit.
  //   Quality  Fahrbahn, Randstreifen und Boden noch einmal, nur im Bereich der Autos, durchscheinend (vfSpbAuflegen).
  // Geht etwas schief, bleibt alles wie bisher (VF.spbKaputt).
  const VF_SPB = {
    weit: 60, nah: 42,            // ab nah wird es schwaecher, ab weit spiegelt sich kein Auto mehr (Einheiten)
    autos: 5,                     // hoechstens so viele Autos je Bild
    skala: [0.3, 0.3], pixel: [1.7e5, 1.7e5],   // Groesse des weichen Bildes: Ultra, Quality (die Autos werden doppelt so fein gezeichnet: Kantenglaettung 2 x 2)
    kegel: 0.15,                  // Streukegel des Kunststoffs (rad, eine Standardabweichung im Bild fuer einen sehr hohen Punkt)
    hoch: 2.6,                    // hoechster Punkt eines Autos (Einheiten)
    kleinst: 0.8,                 // kleinste Unschaerfe je Durchgang (Pixel des Puffers), nimmt die Treppen der Kanten
    staerke: 0.88, fresnel: [0.16, 0.72],   // wie die bisherige Spiegelung (Foto 21657.jpg)
  };
  // Spiegelt der Belag ueberhaupt? 0 = nein (trockener Asphalt, Schotter), sonst grob die Staerke.
  function vfSpbBelag() {
    const n = vfSchneeAktiv() ? 0 : vfRegenStaerke();
    if (VF.rallye) return VF.ultra ? Math.max(n, 0.3) : 0;
    if (VF.autobahn) return (VF.ultra && n > 0.05) ? n : 0;
    const F = VF.flaeche;
    if (!F) return 0;
    if (VF.frei && (VF.frei.mxCompound || VF.frei.flugplatz)) return 0;
    if (F.echt || (VF.frei && VF.frei.echt) || ((F.glanzBahn || 0) < 0.1 && F.art && F.art.art === 'rasen')) return n > 0.05 ? n : 0;
    return 1;
  }
  // Fuer dieses Bild? Nur das ganze Bild (kein geteilter Bildschirm, kein AR/VR, keine Rueckspiegel), nicht ab Stufe 1 der Bildraten-Wache.
  function vfSpbAn(foto, voll, erste, schere) {
    if (VF.spbKaputt || VF.spbAus || !voll || !erste || schere || VF.p2 || VF.ar || VF.marker || VF.vr) return false;
    if (!VF.tprog || !VF.tprog.qual || !VF.grafik || vfWacheStufe() >= 1) return false;
    return vfSpbBelag() > 0;
  }
  // Aus vfModellZeichnen: jedes Auto, das in diesem Bild gezeichnet wird (eigenes, Gegner, Mitspieler), mit genau seinen Angaben.
  function vfSpbMerken(M, T, x, y, h, fe, lenk, rad, radM, licht, bremst, fs, nick, lackHex, box) {
    if (M.flugW || vfGeistA || VF.spbListe.length > 40) return;
    VF.spbListe.push({ M, T, x, y, h, fe, lenk, rad, radM, licht, bremst, fs, nick, lackHex, box, fest: M.livreeFest });
  }
  // Spiegelung an der Ebene n * p = d (n normiert), spaltenweise.
  function vfSpbMatrix(n, d) {
    const [a, b, c] = n;
    return [1 - 2 * a * a, -2 * a * b, -2 * a * c, 0, -2 * a * b, 1 - 2 * b * b, -2 * b * c, 0, -2 * a * c, -2 * b * c, 1 - 2 * c * c, 0, 2 * d * a, 2 * d * b, 2 * d * c, 1];
  }
  const vfSpbOrt = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
  // Huegel, Bruecken, Rallye: das Spiegelbild liegt vor dem Auto auf der Fahrbahn. Weicht sie dort von der Ebene unter dem Auto ab, wird es ausgeblendet.
  function vfSpbEben(a, auge) {
    if (!VF.hoehe && !VF.gel && !VF.rallye && !VF.autobahn) return 1;
    const dx = auge[0] - a.x, dz = auge[2] - a.y, D = Math.hypot(dx, dz) || 1, w = D * VF_SPB.hoch * 0.7 / Math.max(0.5, a.hy + VF_SPB.hoch * 0.7);
    let ab = 0;
    for (const f of [0.3, 0.65, 1]) {
      const r = Math.min(D, VF_AUTO.L * 0.45 + w * f), px = a.x + dx / D * r, pz = a.y + dz / D * r;
      ab = Math.max(ab, Math.abs(vfHz(px, pz, a.h).z + a.ueber - (a.d - a.n[0] * px - a.n[2] * pz) / a.n[1]));
    }
    return vfSpbWeich(1.0, 0.3, ab);
  }
  function vfSpbWeich(a, b, x) { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }
  // Die Autos dieses Bildes mit Ebene, Staerke und Bildausschnitt (uv 0..1, schon mit Rand fuer die Unschaerfe), nahe zuerst.
  function vfSpbAutos(L, K) {
    const igpu = vfU3SparModus(VF.gl), weit = igpu ? 36 : VF_SPB.weit, nah = igpu ? 24 : VF_SPB.nah, maxA = igpu ? 2 : VF_SPB.autos;
    const auge = K.auge, aus = [], ueber = (VF.frei && VF.frei.matteUeber > 0) ? VF.frei.matteUeber : 0, ty = Math.tan(K.fov * Math.PI / 360);
    for (const a of L) {
      const D = Math.hypot(a.x - auge[0], a.y - auge[2]);
      if (D > weit) continue;
      const m = vfLage(a.x, a.y, a.h), n = [m[4], m[5], m[6]];
      a.ueber = ueber; a.n = n; a.d = n[0] * m[12] + n[1] * (m[13] + ueber) + n[2] * m[14]; a.D = D; a.m = m;
      a.hy = n[0] * auge[0] + n[1] * auge[1] + n[2] * auge[2] - a.d;
      // Kamera im Auto (Motorhaube, Cockpit) oder unter der Fahrbahn: eigenes Auto unter der Kamera ist unsichtbar.
      if (a.M === VF.modell && typeof vfKameraId === 'function' && (vfKameraId() === 'cockpit' || vfKameraId() === 'haube')) continue;
      if (a.hy < 0.35 || (D < VF_AUTO.L * 0.5 && a.hy < VF_AUTO.H * 1.15)) continue;
      a.g = vfSpbWeich(weit, nah, D) * vfSpbEben(a, auge);
      if (a.g < 0.02) continue;
      const bx = VF_AUTO.B * 0.56, bz = VF_AUTO.L * 0.54;
      let x0 = 9, y0 = 9, x1 = -9, y1 = -9, nahe = false;
      for (let i = 0; i < 8; i++) {
        const p = vfSpbOrt(m, [i & 1 ? bx : -bx, i & 4 ? -VF_SPB.hoch : 0.05, i & 2 ? bz : -bz]), q = K.pvOhne, w = q[3] * p[0] + q[7] * p[1] + q[11] * p[2] + q[15];
        if (w < 0.4) { nahe = true; continue; }
        const u = (q[0] * p[0] + q[4] * p[1] + q[8] * p[2] + q[12]) / w, v = (q[1] * p[0] + q[5] * p[1] + q[9] * p[2] + q[13]) / w;
        x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v);
      }
      if (nahe) { y0 = -1; x0 = Math.min(x0, -1); x1 = Math.max(x1, 1); y1 = Math.max(y1, -0.2); }
      const s = VF_SPB.kegel * VF_SPB.hoch / (a.hy + VF_SPB.hoch) / ty * 2.4, sq = s * Math.min(1, a.hy / Math.max(1, D) + 0.12) * 0.5625 + 0.02;
      a.r = [Math.max(0, (x0 - sq) * 0.5 + 0.5), Math.max(0, (y0 - s) * 0.5 + 0.5), Math.min(1, (x1 + sq) * 0.5 + 0.5), Math.min(1, (y1 + Math.max(0.065, s * 0.25)) * 0.5 + 0.5)];
      if (a.r[2] - a.r[0] < 0.004 || a.r[3] - a.r[1] < 0.004) continue;
      aus.push(a);
    }
    aus.sort((p, q) => p.D - q.D);
    return aus.slice(0, maxA);
  }

  // ---- Unschaerfe ----
  // Drei Durchgaenge (senkrecht, waagerecht, senkrecht) mit festem Muster. Die Breite folgt je Pixel aus der Geometrie: der Sehstrahl trifft die Fahrbahn
  // bei G, von dort sind es e Einheiten bis zum naechsten Auto dahinter; der Strahl trifft es in der Hoehe h = e * Steigung. Eine Streuung von kegel rad
  // verschiebt den Punkt im Bild um kegel * h / (Augenhoehe + h), quer zur Blickrichtung nur um den Sinus des Blickwinkels davon.
  // Vorfilter und Halbierung: mode 0 = 2D-Zeltfilter (4x4 Texel aus B.A nach B.P0) mit weicher Spitzlicht-Daempfung gegen Feuerfliegen;
  // mode 1 = senkrechter 4-Tap-Zeltfilter fuer die Pyramide (B.D -> B.V1 -> B.V2), damit grosse Unschaerfen keine Texel ueberspringen.
  function vfSpbDownProg(gl) {
    return vfFotoProg(gl, 'uniform sampler2D tx; uniform vec2 dir; uniform float mode; uniform float knee;'
      + 'vec4 soft(vec4 c){ if (knee < 0.5) return c; float m = max(c.r, max(c.g, c.b)); if (m > 3.5) c.rgb *= (3.5 + (m - 3.5) / (1.0 + (m - 3.5) * 0.45)) / m; return c; }'
      + 'void main(){ if (mode < 0.5) {'
      + ' vec4 s = soft(texture2D(tx, vuv + vec2(-0.5, -0.5) * dir)) + soft(texture2D(tx, vuv + vec2(0.5, -0.5) * dir))'
      + '  + soft(texture2D(tx, vuv + vec2(-0.5, 0.5) * dir)) + soft(texture2D(tx, vuv + vec2(0.5, 0.5) * dir)); gl_FragColor = s * 0.25;'
      + '} else {'
      + ' gl_FragColor = texture2D(tx, vuv - dir * 0.75) * 0.15 + texture2D(tx, vuv - dir * 0.25) * 0.35 + texture2D(tx, vuv + dir * 0.25) * 0.35 + texture2D(tx, vuv + dir * 0.75) * 0.15;'
      + '} }');
  }
  function vfSpbWeichProg(gl) {
    const n = VF_SPB.autos, T = vfU3IstIgpu(gl) ? 3 : 6; let taps = '';
    for (let i = 1; i <= T; i++) taps += ' w = exp(-0.5 * ' + (i * i).toFixed(1) + ' * q); o = dStep * (st * ' + i.toFixed(1) + '); s += (texture2D(t, vuv + o) + texture2D(t, vuv - o)) * w; g += 2.0 * w;';
    return vfFotoProg(gl, 'uniform sampler2D tx; uniform sampler2D tx1; uniform sampler2D tx2; uniform vec2 dir; uniform vec2 dir1; uniform vec2 dir2; uniform float pyr;'
      + 'uniform vec3 auge; uniform vec3 re; uniform vec3 ob; uniform vec3 vo; uniform vec4 au[' + n + ']; uniform vec2 ay[' + n + ']; uniform float auN; uniform vec2 auM; uniform vec4 kf;'
      + 'vec4 blurT(sampler2D t, vec2 dStep, float sgL){ float st = clamp(sgL * ' + (2.4 / T).toFixed(3) + ', 0.75, 1.35), q = st * st / max(sgL * sgL, 1e-4), w, g = 1.0; vec2 o; vec4 s = texture2D(t, vuv);'
      + taps + ' return s / g; }'
      + 'void main(){ vec2 z = vuv * 2.0 - 1.0; vec3 d = vo + re * z.x + ob * z.y; float dh = max(length(d.xz), 1e-4), dn = max(-d.y, 1e-3), e = 1e4, H = 1.0, k = 0.0;'
      + ' for (int i = 0; i < ' + n + '; i++) { if (float(i) < auN) { float hy = max(auge.y - ay[i].x, 0.2); vec2 r = au[i].xy - auge.xz - d.xz * (hy / dn), q = abs(vec2(r.x * au[i].w + r.y * au[i].z, r.x * au[i].z - r.y * au[i].w)) - auM;'
      + '  float a = length(max(q, 0.0)) + 1.5 * max(0.0, -dot(r, d.xz) / dh); if (a < e) { e = a; H = hy; k = ay[i].y; } } }'
      + ' float h = min(e * dn / dh, ' + VF_SPB.hoch.toFixed(2) + '), sg = max(kf.x * h / (H + h) * mix(1.0, dn / length(d), kf.z), kf.y); vec4 s;'
      + ' if (pyr < 0.5) s = blurT(tx, dir, sg);'
      + ' else { float lod = clamp(log2(max(sg, 1.0) / 2.6), 0.0, 2.0);'
      + '  if (lod < 0.001) s = blurT(tx, dir, sg);'
      + '  else if (lod < 1.0) s = mix(blurT(tx, dir, sg), blurT(tx1, dir1, sg * 0.5), lod);'
      + '  else s = mix(blurT(tx1, dir1, sg * 0.5), blurT(tx2, dir2, sg * 0.25), lod - 1.0); }'
      + ' gl_FragColor = s * mix(1.0, k, kf.w); }');
  }
  // Quality: die spiegelnden Flaechen noch einmal, Farbe des Spiegelbilds dazu und den verdeckten Himmelsglanz weg.
  function vfSpbLageProg(gl) {
    const NL = String.fromCharCode(10), F = VF_SPB.fresnel;
    const p = vfProgHolen(gl, 'attribute vec3 p; attribute vec2 uv; uniform mat4 m; uniform vec3 auge; varying vec2 vuv; varying vec3 vv; void main(){ gl_Position = m * vec4(p, 1.0); vuv = uv; vv = auge - p; }',
      VF_ROH + '#ifdef GL_FRAGMENT_PRECISION_HIGH' + NL + 'precision highp float;' + NL + '#else' + NL + 'precision mediump float;' + NL + '#endif' + NL
      + 'varying vec2 vuv; varying vec3 vv; uniform sampler2D tx; uniform sampler2D sp; uniform vec2 e; uniform vec4 k;'
      + 'void main(){ vec4 s = texture2D(sp, gl_FragCoord.xy * e); if (s.a < 0.004 && s.r + s.g + s.b < 0.004) discard; float a = vuv.y < -0.5 ? 0.6 : texture2D(tx, vuv).a, q = 1.0 - max(normalize(vv).y, 0.0), q3 = q * q * q;'
      + ' float m = clamp(k.x + k.y * a, 0.0, 1.0), f = m * (' + F[0].toFixed(3) + ' + ' + F[1].toFixed(3) + ' * q3) * ' + VF_SPB.staerke.toFixed(3) + '; gl_FragColor = vec4(s.rgb * f, min(s.a * m * (0.10 + 0.75 * q3 * q), 0.75)); }');
    if (!p) return null;
    const u = {}; for (const n of ['m', 'auge', 'tx', 'sp', 'e', 'k']) u[n] = gl.getUniformLocation(p, n);
    return { p, u, ap: gl.getAttribLocation(p, 'p'), auv: gl.getAttribLocation(p, 'uv'), f16: new Float32Array(16) };
  }
  // Puffer und Programme (einmal je Fahrt, neu bei anderer Bildgroesse). typ = Halbfloat (Ultra am Rechner) oder 0 (8 Bit).
  function vfSpbBauen(gl, w, h, typ, ultra) {
    let B = VF.spb;
    if (!B || B.gl !== gl) {
      B = VF.spb = { gl, w: 0, h: 0, h1: 0, h2: 0, quad: gl.createBuffer(), down: vfSpbDownProg(gl), weich: vfSpbWeichProg(gl), au: new Float32Array(VF_SPB.autos * 4), ay: new Float32Array(VF_SPB.autos * 2) };
      gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    }
    const i = ultra ? 0 : 1, spar = vfU3SparModus(gl), skMax = spar ? 0.16 : VF_SPB.skala[i], pxMax = spar ? 4.6e4 : VF_SPB.pixel[i];
    const k = Math.min(skMax, Math.sqrt(pxMax / Math.max(1, w * h))), W = Math.max(8, Math.round(w * k)), H = Math.max(8, Math.round(h * k)), H1 = Math.max(4, H >> 1), H2 = Math.max(4, H >> 2);
    if (B.w !== W || B.h !== H || B.typ !== typ) {
      vfSpbWeg(gl, B);
      B.A = vfFotoFb(gl, vfFotoTex(gl, W * 2, H * 2, false, typ)); B.P0 = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ));
      B.C = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ)); B.D = vfFotoFb(gl, vfFotoTex(gl, W, H, false, typ));
      B.V1 = vfFotoFb(gl, vfFotoTex(gl, W, H1, false, typ)); B.V2 = vfFotoFb(gl, vfFotoTex(gl, W, H2, false, typ));
      B.tiefe = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, B.tiefe); gl.renderbufferStorage(gl.RENDERBUFFER, vfGlIst2(gl) ? gl.DEPTH_COMPONENT24 : gl.DEPTH_COMPONENT16, W * 2, H * 2);
      gl.bindFramebuffer(gl.FRAMEBUFFER, B.A.fb); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, B.tiefe);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Spiegelpuffer unvollstaendig');
      B.w = W; B.h = H; B.h1 = H1; B.h2 = H2; B.typ = typ;
    }
    return B;
  }
  function vfSpbWeg(gl, B) {
    for (const x of [B.A, B.P0, B.C, B.D, B.V1, B.V2]) if (x) { gl.deleteTexture(x.tex); gl.deleteFramebuffer(x.fb); }
    if (B.tiefe) gl.deleteRenderbuffer(B.tiefe);
    B.A = B.P0 = B.C = B.D = B.V1 = B.V2 = B.tiefe = null; B.w = B.h = B.h1 = B.h2 = 0;
  }
  // Das Spiegelbild dieses Bildes nach VF.spb.C (Farbe mal Deckung, Deckung). false = kein Auto spiegelt sich. Aufrufer bindet danach sein Ziel neu.
  function vfSpbMalen(gl, K, w, h, typ, ultra) {
    const L = VF.spbListe, B0 = VF.spb;
    VF.spbListe = null; if (B0) B0.an = false;
    if (!L || !L.length || !K) return false;
    const autos = vfSpbAutos(L, K);
    if (!autos.length) return false;
    const B = vfSpbBauen(gl, w, h, typ, ultra), W = B.w, H = B.h, war = { tiefe: gl.isEnabled(gl.DEPTH_TEST), blend: gl.isEnabled(gl.BLEND), cull: gl.isEnabled(gl.CULL_FACE), schere: gl.isEnabled(gl.SCISSOR_TEST) };
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0, fern = 0;
    for (const a of autos) { x0 = Math.min(x0, a.r[0]); y0 = Math.min(y0, a.r[1]); x1 = Math.max(x1, a.r[2]); y1 = Math.max(y1, a.r[3]); fern = Math.max(fern, a.D); }
    B.r = [x0, y0, x1, y1]; B.n = autos.length; B.px = [Math.floor(x0 * W), Math.floor(y0 * H), Math.ceil(x1 * W), Math.ceil(y1 * H)];
    vfSpbZeichnen(gl, B, K, w, h, autos, fern);
    vfSpbWeichen(gl, B, K, w, h, autos);
    gl.disable(gl.SCISSOR_TEST); if (war.schere) gl.enable(gl.SCISSOR_TEST); if (war.tiefe) gl.enable(gl.DEPTH_TEST); if (war.blend) gl.enable(gl.BLEND); if (war.cull) gl.enable(gl.CULL_FACE);
    B.an = true;
    return true;
  }
  // Teile, die im weichen Spiegelbild niemand sieht (unter 200 Dreiecke und unter 1/40 der Liste, keine Lampe, kein Lack): rund ein Drittel der Zeichenaufrufe.
  function vfSpbWinzig(t, liste) {
    if (t._spbWinzig === undefined) {
      let n = 0; for (const x of liste) n += x.indizes;
      for (const x of liste) x._spbWinzig = x.indizes < 600 && x.indizes * 40 < n && !x._lack && x.rolle !== 'ruecklicht' && x.rolle !== 'scheinwerfer';
    }
    return t._spbWinzig;
  }
  // 1. Die Autos, gespiegelt, nach B.A (doppelt so fein wie das weiche Bild). Eigene Nah- und Fernebene (die 16-Bit-Tiefe reicht sonst nicht), gleiches Bild wie die Kamera, ohne Versatz.
  function vfSpbZeichnen(gl, B, K, w, h, autos, fern) {
    const W = B.w * 2, H = B.h * 2, R = B.px.map((x) => x * 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.A.fb); gl.viewport(0, 0, W, H); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.enable(gl.DEPTH_TEST);
    gl.colorMask(true, true, true, true); gl.depthMask(true); gl.depthFunc(gl.LESS); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(R[0], R[1], Math.max(1, R[2] - R[0]), Math.max(1, R[3] - R[1]));
    const proj = vfPerspektive(K.fov * Math.PI / 180, K.asp || (w / Math.max(1, h)), Math.max(0.3, autos[0].D - VF_AUTO.L), fern + VF_AUTO.L * 2 + 20);
    VF.spiegelPass = true;
    try {
      for (const a of autos) {
        const S = vfSpbMatrix(a.n, a.d), blS = vfMal(K.blick, S), M = a.M, da = 'livreeFest' in M, alt = M.livreeFest;
        if (a.fest !== undefined) M.livreeFest = a.fest;
        try { vfModellZeichnen(gl, vfMal(proj, blS), blS, M, a.T, a.x, a.y, a.h, a.fe, a.lenk, a.rad, a.radM, a.licht, a.bremst, a.fs, a.nick, vfSpbOrt(S, K.auge), a.lackHex, a.box); }
        finally { if (a.fest !== undefined) { if (da) M.livreeFest = alt; else delete M.livreeFest; } }
      }
    } finally { VF.spiegelPass = false; }
  }
  // 2. Unschaerfe ueber Zeltfilter-Pyramide: A -> P0 (2D-Vorfilter + Spitzlicht-Daempfung) -> D (waagerecht) -> V1, V2 (senkrechte Pyramide) -> C.
  function vfSpbWeichen(gl, B, K, w, h, autos) {
    const W = B.w, H = B.h, H1 = B.h1, H2 = B.h2, R = B.px;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.depthMask(false);
    gl.bindBuffer(gl.ARRAY_BUFFER, B.quad);
    gl.clearColor(0, 0, 0, 0);
    gl.disable(gl.SCISSOR_TEST);
    for (const [X, tw, th] of [[B.P0, W, H], [B.D, W, H], [B.V1, W, H1], [B.V2, W, H2], [B.C, W, H]]) {
      gl.viewport(0, 0, tw, th); gl.bindFramebuffer(gl.FRAMEBUFFER, X.fb); gl.clear(gl.COLOR_BUFFER_BIT);
    }
    const sc = (x0, y0, x1, y1, tw, th, pad) => {
      const a = Math.max(0, Math.floor(x0) - pad), b = Math.max(0, Math.floor(y0) - pad), c = Math.min(tw, Math.ceil(x1) + pad), d = Math.min(th, Math.ceil(y1) + pad);
      gl.scissor(a, b, Math.max(1, c - a), Math.max(1, d - b));
    };
    const PD = B.down, ud = PD.u, gl2 = vfGlIst2(gl);
    const drawQuad = (attr) => {
      if (gl2 && vfGl2VaoHolen(gl, B, attr, () => { gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.enableVertexAttribArray(attr); gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 8, 0); })) {
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        vfGl2VaoEnde(gl);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, B.quad); gl.enableVertexAttribArray(attr); gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 8, 0); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.disableVertexAttribArray(attr);
      }
    };
    gl.useProgram(PD.p);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(ud.tx, 0);
    gl.enable(gl.SCISSOR_TEST);
    // Pass 0: B.A (2W x 2H) -> B.P0 (W x H) mit 4x4-Zeltfilter und Spitzlicht-Daempfung
    gl.viewport(0, 0, W, H); sc(R[0], R[1], R[2], R[3], W, H, 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.P0.fb); gl.bindTexture(gl.TEXTURE_2D, B.A.tex);
    gl.uniform2f(ud.dir, 1 / W, 1 / H); gl.uniform1f(ud.mode, 0); gl.uniform1f(ud.knee, B.typ ? 1 : 0); drawQuad(PD.a);

    const P = B.weich, u = P.u, bl = K.blick, ty = Math.tan(K.fov * Math.PI / 360), tx = ty * (K.asp || (w / Math.max(1, h))), fpx = H / 2 / ty;
    autos.forEach((a, i) => { const r = a.h * Math.PI / 180; B.au.set([a.x, a.y, Math.sin(r), Math.cos(r)], i * 4); B.ay.set([a.m[13] + a.ueber, a.g], i * 2); });
    gl.useProgram(P.p);
    gl.uniform3f(u.auge, K.auge[0], K.auge[1], K.auge[2]); gl.uniform3f(u.re, bl[0] * tx, bl[4] * tx, bl[8] * tx); gl.uniform3f(u.ob, bl[1] * ty, bl[5] * ty, bl[9] * ty); gl.uniform3f(u.vo, -bl[2], -bl[6], -bl[10]);
    gl.uniform4fv(u.au, B.au); gl.uniform2fv(u.ay, B.ay); gl.uniform1f(u.auN, autos.length); gl.uniform2f(u.auM, VF_AUTO.B * 0.47, VF_AUTO.L * 0.48);
    gl.uniform1i(u.tx, 0); gl.uniform1i(u.tx1, 1); gl.uniform1i(u.tx2, 2);
    // Pass 1: B.P0 -> B.D (waagerecht, kleine Streuung); Einheiten 1 & 2 sauber leeren (kein Schatten-Sampler auf WebGL 2).
    gl.viewport(0, 0, W, H); sc(R[0], R[1], R[2], R[3], W, H, 2);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0); gl.bindFramebuffer(gl.FRAMEBUFFER, B.D.fb); gl.bindTexture(gl.TEXTURE_2D, B.P0.tex);
    gl.uniform2f(u.dir, 1 / W, 0); gl.uniform1f(u.pyr, 0); gl.uniform4f(u.kf, VF_SPB.kegel * fpx, VF_SPB.kleinst, 1, 0); drawQuad(P.a);

    // Pass 2 & 3: senkrechte Pyramide B.D -> B.V1 -> B.V2
    gl.useProgram(PD.p);
    gl.activeTexture(gl.TEXTURE0); gl.uniform1i(ud.tx, 0); gl.uniform1f(ud.mode, 1); gl.uniform1f(ud.knee, 0);
    gl.viewport(0, 0, W, H1); sc(R[0], R[1] * H1 / H, R[2], R[3] * H1 / H, W, H1, 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.V1.fb); gl.bindTexture(gl.TEXTURE_2D, B.D.tex); gl.uniform2f(ud.dir, 0, 1 / H1); drawQuad(PD.a);
    gl.viewport(0, 0, W, H2); sc(R[0], R[1] * H2 / H, R[2], R[3] * H2 / H, W, H2, 2);
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.V2.fb); gl.bindTexture(gl.TEXTURE_2D, B.V1.tex); gl.uniform2f(ud.dir, 0, 1 / H2); drawQuad(PD.a);

    // Pass 4: {B.D, B.V1, B.V2} -> B.C (senkrecht ueber passende Pyramidenstufen ohne Luecken)
    gl.useProgram(P.p);
    gl.viewport(0, 0, W, H); gl.scissor(R[0], R[1], Math.max(1, R[2] - R[0]), Math.max(1, R[3] - R[1]));
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, B.V2.tex);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.V1.tex);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, B.D.tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, B.C.fb);
    gl.uniform2f(u.dir, 0, 1 / H); gl.uniform2f(u.dir1, 0, 1 / H1); gl.uniform2f(u.dir2, 0, 1 / H2);
    gl.uniform1f(u.pyr, 1); gl.uniform4f(u.kf, VF_SPB.kegel * fpx, VF_SPB.kleinst, 0, 1); drawQuad(P.a);
    gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.depthMask(true);
  }
  // Scheitert ein Durchgang, faehrt das Bild ohne Spiegelbild weiter (Ultra sucht wieder im Bild, Quality malt wieder Lampenflecken).
  function vfSpbVersuch(gl, K, w, h, typ, ultra) {
    try { return vfSpbMalen(gl, K, w, h, typ, ultra); }
    catch (e) { VF.spbKaputt = true; VF.spbListe = null; VF.spiegelPass = false; if (VF.spb) VF.spb.an = false; gl.disable(gl.SCISSOR_TEST); gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.depthMask(true); log('Virtuell: Spiegelbild aus: ' + String(e && e.message || e).slice(0, 200), 'warn'); return false; }
  }
  // Quality, nach der Szene auf der Leinwand: nur die Teile der Strecke im Bereich der gespiegelten Autos, Tiefe wie beim ersten Mal.
  function vfSpbAuflegen(gl, pv, auge, w, h) {
    const B = VF.spb, F = VF.flaeche;
    if (!B || !B.an || !F || !F.strasse || VF.rallye) return;
    if (!B.lage) B.lage = vfSpbLageProg(gl);
    const P = B.lage, u = P.u, r = B.r, X0 = Math.floor(r[0] * w), Y0 = Math.floor(r[1] * h), X1 = Math.ceil(r[2] * w), Y1 = Math.ceil(r[3] * h);
    // Sichtpyramide nur um diesen Ausschnitt: ferne und seitliche Streckenteile fallen weg.
    const sx = 1 / Math.max(0.01, r[2] - r[0]), sy = 1 / Math.max(0.01, r[3] - r[1]), eb = vfFrustumEbenen(vfMal([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, 1, 0, (1 - r[0] - r[2]) * sx, (1 - r[1] - r[3]) * sy, 0, 1], pv));
    const nass = vfSchneeAktiv() ? 0 : vfRegenStaerke(), cull = gl.isEnabled(gl.CULL_FACE);
    gl.useProgram(P.p); for (let i = 0; i < 16; i++) P.f16[i] = pv[i];
    gl.uniformMatrix4fv(u.m, false, P.f16); gl.uniform3f(u.auge, auge[0], auge[1], auge[2]); gl.uniform2f(u.e, 1 / w, 1 / h); gl.uniform1i(u.tx, 0); gl.uniform1i(u.sp, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, B.C.tex); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.SCISSOR_TEST); gl.scissor(X0, Y0, Math.max(1, X1 - X0), Math.max(1, Y1 - Y0)); if (cull) gl.disable(gl.CULL_FACE);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.depthFunc(gl.LEQUAL); gl.enable(gl.POLYGON_OFFSET_FILL);
    gl.enableVertexAttribArray(P.ap); gl.enableVertexAttribArray(P.auv);
    const zeichne = (pu, tx, k0, k1, o1, o2) => {
      const n = nass * 0.55; k0 = Math.max(k0, n); k1 = Math.max(k1, n * 0.4);
      if (!pu || !pu.n || k0 + k1 < 0.02) return;
      gl.polygonOffset(o1, o2); gl.uniform4f(u.k, k0, k1, 0, 0); gl.bindTexture(gl.TEXTURE_2D, tx); gl.bindBuffer(gl.ARRAY_BUFFER, pu.b);
      gl.vertexAttribPointer(P.ap, 3, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(P.auv, 2, gl.FLOAT, false, 32, 12); vfZeichneTeile(gl, pu, eb, 0, null);
    };
    const vor = vfRandFlach() && !VF.frei && !VF.gel, gb = F.echt ? 0 : Math.max(0, (F.glanzBahn || 0) - 0.1) / 0.52, rasen = F.art && F.art.art === 'rasen';
    zeichne(F.strasse, F.txBahn, 0.44 * gb, 0.20 * gb, vor ? -2 : -1, vor ? -6 : -2);
    zeichne(F.rand, F.txRand, 0, F.echt ? 0.03 : 0.52, -1, -2);
    if (F.boden && !rasen) zeichne(F.boden, F.txBoden, 0, Math.min(0.6, (F.art.glanz || 0) * 1.6), 2, 12);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.depthFunc(gl.LESS); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST); if (cull) gl.enable(gl.CULL_FACE);
    gl.disableVertexAttribArray(P.ap); gl.disableVertexAttribArray(P.auv);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, null);
  }
  // Fuer die Ausgabe in Ultra (F.ausL, F.misch): Spiegelbild s auf Licht c, m = Spiegelstaerke der Flaeche, d = Ort im Bild (-0,5..0,5).
  // Weg kommt der Himmelsglanz, den das Auto verdeckt: sein Anteil am Licht der Flaeche (aus dem Himmel am Horizont horK geschaetzt, hoechstens hoechst).
  // Als Anteil gerechnet, nicht abgezogen: beim Abziehen wurde aus dem weichen Rand eine harte Kante mit braunem Saum.
  function vfSpbGlsl(hoechst) {
    const F = VF_SPB.fresnel, L = 'vec3(0.2126, 0.7152, 0.0722)';
    return 'uniform sampler2D spiegel; uniform float spAn; uniform vec3 oben; uniform vec2 tanH; uniform vec3 horK;'
      + 'vec3 spiegelbild(vec3 c, float m, vec2 d){ vec4 s = texture2D(spiegel, d + 0.5); vec3 v = normalize(vec3(d * 2.0 * tanH, -1.0)); float q = 1.0 - max(dot(-v, oben), 0.0), q3 = q * q * q;'
      + ' float hi = dot(horK, ' + L + ') * min(1.0, m * 1.7) * (0.042 + 0.958 * q3 * q * q), an = min(1.5 * hi / (hi + dot(c, ' + L + ') + 1e-4), ' + hoechst + ');'
      + ' return c * (1.0 - an * s.a) + s.rgb * (m * (' + F[0].toFixed(3) + ' + ' + F[1].toFixed(3) + ' * q3) * ' + VF_SPB.staerke.toFixed(3) + '); }';
  }
  // Suche im Bild (F.ssr, nur bei Naesse): Autos auslassen, die schon ihr eigenes Spiegelbild haben. Ohne Autonummern im Alphakanal (8 Bit) als Kugeln im Blickraum.
  function vfSpbKugeln(gl, u, b, mitKugeln) {
    const B = VF.spb, an = !!(B && B.an), k = VF.spbKugel || (VF.spbKugel = new Float32Array(VF_SPB.autos * 4)); k.fill(0);
    if (an && mitKugeln) for (let i = 0; i < B.n; i++) { const x = B.au[i * 4], y = B.ay[i * 2] + 1, z = B.au[i * 4 + 1]; k.set([b[0] * x + b[4] * y + b[8] * z + b[12], b[1] * x + b[5] * y + b[9] * z + b[13], b[2] * x + b[6] * y + b[10] * z + b[14], VF_AUTO.L * 0.53], i * 4); }
    gl.uniform1f(u.autos, an ? 1 : 0); gl.uniform4fv(u.kugel, k);
  }
  function vfSpbSetzen(gl, u, K, w, h, bild) {
    const B = VF.spb, an = !!(B && B.an), b = K.blick, ty = Math.tan(K.fov * Math.PI / 360), hz = an ? vfU3Licht().hz : [0, 0, 0];
    gl.uniform1f(u.spAn, an ? 1 : 0); gl.uniform3f(u.oben, b[4], b[5], b[6]); gl.uniform2f(u.tanH, ty * w / Math.max(1, h), ty);
    if (bild) { const z = vfTz().horizont; gl.uniform3f(u.horK, z[0] * 0.8, z[1] * 0.8, z[2] * 0.8); } else gl.uniform3f(u.horK, hz[0], hz[1], hz[2]);
  }
