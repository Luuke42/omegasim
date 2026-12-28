  // ==== AUTOS (nur Ultra): LACK, SCHEIBEN, REIFEN UND LAMPEN WIE AUF EINEM FOTO ====
  // BESTELLT (22.12.2026): "Mach die Grafik im Ulta-Modus fotorealistisch. Es sollte trotzdem noch flüssig laufen."
  //
  // Dasselbe Licht wie Boden und Baeume (60q-ultra-werkstoff.js): Sonne mit Schatten (andere Autos, eigene Fluegel, Baeume), Himmel von
  // oben, Rueckwurf vom Boden von unten. Vorbild sind die echten 1:50-Autos (Fotos des Nutzers): gespritzter Kunststoff mit glattem Druck,
  // seidenmatte graublaue Scheiben, matte schwarze Fluegel, Gummireifen, LED-Lampen. Jeder Werkstoff bekommt Rauheit und Glanz aus den Merkmalen,
  // die vfModellZeichnen schon liefert (klar, glas, emis); gespiegelt wird die Umgebungskarte (Himmel, Wolken, Baeume, Bahn).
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
      + 'uniform sampler2D tx; uniform sampler2D rausch; uniform samplerCube umw; uniform float umwAn; uniform vec3 tint; uniform float emis; uniform float alpha; uniform float am; uniform float licht; uniform float klar; uniform float glas; uniform float lack; uniform float dreck; uniform float nass; uniform float haubeNah; uniform float bodenY; uniform vec3 bodF; uniform vec4 uVrCut; uniform float spbPass; uniform sampler2D ckNm; uniform float ckNmAn; uniform float ckPass;'
      // Spiegelbild der Umgebung: je rauer, desto groebere Stufe der Karte.
      + 'vec3 umgeb(vec3 r, float ra){ if (umwAn < 0.5) return mix(horF, himF, clamp(r.y * 1.4, 0.0, 1.0)); ' + (lod ? 'vec3 c = vonBild(textureCubeLodEXT(umw, r, max(0.0, log2(ra * ra * 300.0))).rgb);' : 'vec3 c = vonBild(textureCube(umw, r, max(0.0, log2(ra * ra * 300.0) - 1.0)).rgb);') + ' return mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, 0.72); }'
      + 'void main(){ if (uVrCut.w > 0.5 && vlp.y > uVrCut.y && vlp.z > uVrCut.x && vlp.z < uVrCut.z) discard; vec4 t = texture2D(tx, vuv, haubeNah > 0.5 ? -0.55 : 0.0); vec3 V = auge - vw; float w = length(V); V /= w; float opak = step(1.5, am), amK = clamp(am * (1.0 - opak), 0.0, 1.0), a = mix(alpha, alpha * t.a, amK);'
      // Lichtpunkte, Flecken und Ausgeblendetes (licht 0): eigenes Licht, ohne Beleuchtung.
      + ' if (licht < 0.5) { gl_FragColor = vec4(raus(pow(t.rgb, vec3(2.2)) * tint * 1.6), a); return; }'
      // Normale zur sichtbaren Seite (einschalige Teile wie Fluegel und Splitter von unten); Cockpit-Normalenkarte im Kotangentenraum.
      + ' vec3 N = normalize(vn), gn = cross(dFdx(vw), dFdy(vw)); gn *= dot(gn, V) < 0.0 ? -1.0 : 1.0; if (dot(N, gn) < 0.0) N = -N;'
      + ' if (ckNmAn > 0.5) { vec3 dp1 = dFdx(vw), dp2 = dFdy(vw); vec2 du1 = dFdx(vuv), du2 = dFdy(vuv); vec3 q2 = cross(dp2, N), q1 = cross(N, dp1); vec3 T_ = q2 * du1.x + q1 * du2.x, B_ = q2 * du1.y + q1 * du2.y; float invM = inversesqrt(max(max(dot(T_, T_), dot(B_, B_)), 1e-12)); vec3 m = texture2D(ckNm, vuv).xyz * 2.0 - 1.0; N = normalize(N + (T_ * invM * m.x + B_ * invM * m.y) * 0.72); }'
      + ' vec3 tb = mix(t.rgb, vec3(min(dot(t.rgb, vec3(0.299, 0.587, 0.114)) * 1.7, 0.62)), lack); float gum = 1.0 - smoothstep(0.045, 0.07, klar), lk = smoothstep(0.30, 0.50, klar), gl2 = clamp((klar - 0.5) * 2.5, 0.0, 1.0);'
      // Undurchsichtige Scheiben: seidenmatt graublau bedruckt, schwarze Raender und farbige Streifen der Textur bleiben.
      + ' if (opak > 0.5) { float tm = max(t.r, max(t.g, t.b)), be = max(1.0 - smoothstep(0.05, 0.13, tm), smoothstep(0.14, 0.30, t.r - max(t.g, t.b))); tb = mix(vec3(0.395, 0.440, 0.505), t.rgb, be); lk = 1.0; gum = 0.0; }'
      + ' vec3 al = pow(tb, vec3(2.2)) * tint; al = min(al, vec3(0.80)) * 0.94 + 0.004; al = mix(vec3(dot(al, vec3(0.2126, 0.7152, 0.0722))), al, 0.93);'
      + ' vec4 r1 = texture2D(rausch, vec2(vlp.x + vlp.y * 0.7, vlp.z - vlp.y * 0.4) * 0.31), r2 = texture2D(rausch, vec2(vlp.x - vlp.y * 0.6, vlp.z + vlp.y * 0.8) * 1.7);'
      // Rauheit und Grundglanz: Gummi, matter Kunststoff (Fluegel, Gitter), Anbauteile, Lack, Glanzlack.
      + ' float ra = mix(0.44, mix(0.235, 0.11, gl2), lk), f0 = mix(0.040, mix(0.046, 0.075, gl2), lk); if (opak > 0.5) ra = 0.26; ra += 0.05 * (r1.b - 0.5);'
      + ' float hPol = haubeNah * lk * (1.0 - opak) * (1.0 - gum); ra = mix(ra, min(ra, 0.145), hPol); f0 = mix(f0, max(f0, 0.058), hPol);'
      + ' if (gum > 0.0) { al = mix(al, min(al, vec3(0.030)) * (0.8 + 0.4 * r2.b) + vec3(0.0105, 0.0100, 0.0090) * r1.g, gum); ra = mix(ra, 0.72, gum); f0 = mix(f0, 0.030, gum); }'
      // Staubfilm auf waagerechten Flaechen, Dreck unten, Naesse glatt.
      + ' float st = clamp(N.y, 0.0, 1.0) * smoothstep(0.48, 0.80, r1.r * 0.6 + r2.b * 0.4) * (1.0 - opak) * 0.05 * (1.0 - 0.65 * haubeNah); al = mix(al, vec3(0.40, 0.37, 0.32), st); ra += st * 0.6;'
      + ' float dz = dreck * (1.0 - smoothstep(0.12, 0.75, vlp.y)); al = mix(al, vec3(0.180, 0.143, 0.100), dz * 0.8); ra = mix(ra, 0.80, dz * 0.8); al *= 1.0 - 0.18 * nass; ra = mix(ra, min(ra, 0.13), nass * (1.0 - 0.6 * gum)); if (spbPass > 0.5) ra = max(ra, 0.30);'
      + ' float nv = max(dot(N, V), 0.02), nl = max(dot(N, SONNE), 0.0), h = max(vw.y - bodenY, 0.0); vec3 k = karte(vw, h); float so = nl > 0.0 ? k.r * (1.0 - autoSchatten(vsp)) : 0.0;'
      + ' float ckDeck = ckPass > 0.5 ? smoothstep(-0.20, -0.68, N.y) : 0.0; so *= 1.0 - 0.65 * ckDeck;'
      // Himmel von oben (Halbkugel), Boden von unten: dicht am Boden liegt er im eigenen Schatten. Raeder stecken oben im Radhaus.
      + ' float ob = 0.5 + 0.5 * N.y, ho = smoothstep(0.0, 1.6, h), ra2 = mix(1.0, 1.0 - 0.62 * smoothstep(0.75, 1.45, h), max(gum, step(0.505, klar) * step(klar, 0.535)));'
      + ' vec3 himmel = himF * (ob * (0.62 + 0.38 * ob) * mix(0.70, 1.0, max(ho, ob)) * k.g) + mix(horF, himF, 0.5) * (0.26 * (1.0 - N.y * N.y) * k.g * mix(0.55, 1.0, ho));'
      + ' vec3 unten = bodF * (sonF * (0.85 * mix(0.30, 1.0, k.r)) + himF) * ((1.0 - ob) * mix(mix(0.10, 0.75, ho), 1.0, clamp(1.0 + N.y, 0.0, 1.0) * 0.5));'
      + ' vec3 di = al * (sonF * (nl * so) + (himmel + unten) * ra2 + (slN > 0.5 ? strahl(vw, N, 0.06) : vec3(0.0))' + vfStrLichtGlsl('ob') + ');'
      // Spiegelung: Kunststoff und Glas sind Nichtleiter, von vorn schwach, an den Kanten stark. Nach unten sieht der Lack die Bahn im eigenen Schatten.
      + ' vec3 R = reflect(-V, N); float F = fres(f0, nv, ra), oc = mix(mix(0.25, 0.85, ho), 1.0, smoothstep(-0.35, 0.12, R.y)) * mix(0.62, 1.0, k.g) * ra2 * (1.0 - 0.88 * ckDeck); vec3 sp = umgeb(R, ra) * (F * oc * (1.0 + 0.8 * nass * (1.0 - gum)));'
      // Sonne im Lack: scharfer Kern und breiter Hof (Spritzguss mit glattem Druck).
      + ' if (so > 0.0) { vec3 H = normalize(V + SONNE); float nh = max(dot(N, H), 0.0), fh = fres(f0, max(dot(H, V), 0.0), 0.0), rk = max(ra * 0.5, 0.075); sp += sonF * (3.14159 * nl * so * fh * (0.70 * min(ggx(nh, ra) * sicht(nl, nv, ra), spbPass > 0.5 ? 10.0 : 40.0) + 0.30 * lk * min(ggx(nh, rk) * sicht(nl, nv, rk), spbPass > 0.5 ? 10.0 : 160.0))); }'
      + ' vec3 c = di * (1.0 - F) + sp;'
      // Glas ueber Lampen und getoente Scheiben: VOR Emission berechnen, damit Lampenglas-Emission nicht ueberschrieben wird!
      + ' if (glas > 0.0 && opak < 0.5) { a = mix(a, 1.0, clamp(F * 1.1, 0.0, 1.0)); if (glas > 0.5) c = al * 0.35 * himmel + sp; }'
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
  // Je Auto: Licht, Bodenkarte, Hoehe und Farbe des Bodens darunter.
  function vfU3AutoSetzen(gl, T, lage) {
    const u = T.u, L = vfU3LichtSetzen(gl, u), S = VF.schatte, F = VF.flaeche, B = VF_U3_AUTO.boden;
    if (u.slN && vfU3Leicht()) vfU3StrahlFuer(gl, u, lage[12], lage[14]);
    vfU3KarteBinden(gl, u, 3);
    if (u.rausch) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, vfU3Texturen(gl).rausch); gl.uniform1i(u.rausch, 4); }
    if (u.ckNm) gl.uniform1i(u.ckNm, 4);
    if (u.ckNmAn) gl.uniform1f(u.ckNmAn, 0);
    if (u.ckPass) gl.uniform1f(u.ckPass, 0);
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
