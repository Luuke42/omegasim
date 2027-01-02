  // ==== NATUR UND HIMMEL (nur Ultra): WOLKEN, WALDRAND, BAEUME, SCHATTEN AM BODEN ====
  // BESTELLT (22.12.2026): "Mach die Grafik im Ulta-Modus fotorealistisch. Es sollte trotzdem noch flüssig laufen."
  //
  // Baeume: sieben Arten, aus Aesten und Blaettern aufgebaut und mit unserem Sonnenstand aus acht Richtungen durchgerechnet
  // (tools/foto_natur, laeuft nur beim Entwickeln). In der App liegt davon je Bildpunkt: wie viel Sonne, wie viel Himmel, Blatt
  // oder Rinde, Deckung. Daraus wird je Tageszeit und Wetter die Farbe; im Spiel sind es Tafeln zum Auge (vier Ecken je Baum).
  // Himmel: Wolken als durchgerechnetes Panorama (Sonnenlicht, Himmelslicht, Durchsicht getrennt), dahinter der Himmel als Formel.
  // Waldrand: beim Start aus denselben Baeumen zu einem Rundumbild zusammengesetzt (kein eigenes Bild in der App).
  // Bodenkarte: Schatten der Baeume, Dunkel unter den Kronen und Naehe zur Strecke von oben, in zwei Groessen (vfU3KarteGlsl).
  // Fehlen die Bilder, bleiben Himmel und Baeume wie bisher.
  const VF_U3_NATUR = {
    pfad: 'img/natur/',
    // Kasten eines Baums im Atlas (4096 x 2048): Breite, Hoehe, halbe Breite in Baumhoehen, Ecken der acht Ansichten; kasten = Schatten am
    // Boden in Baumhoehen, r = Kronenradius. huelle: halbe Breite der Tafel in vier Hoehen (0, 1/3, 2/3, 1), so eng wie das Bild es erlaubt;
    // ein Viertel bis die Haelfte der Tafel war durchsichtig und wurde trotzdem gerechnet (v2.0.14).
    arten: [
      { id: 'eiche', w: 416, h: 448, halb: 0.5, huelle: [0.1, 0.98, 1.0, 0.26], xy: [[0, 0], [416, 0], [832, 0], [1248, 0], [1664, 0], [2080, 0], [2496, 0], [2912, 0]], kasten: [-0.9052, -0.9052, 0.5163, 0.5163], r: 0.506 },
      { id: 'linde', w: 320, h: 448, halb: 0.385, huelle: [0.29, 1.0, 1.0, 0.25], xy: [[3328, 0], [3648, 0], [0, 448], [320, 448], [640, 448], [960, 448], [1280, 448], [1600, 448]], kasten: [-0.8173, -0.8173, 0.4284, 0.4284], r: 0.418 },
      { id: 'birke', w: 256, h: 448, halb: 0.3, huelle: [0.08, 1.0, 1.0, 0.3], xy: [[288, 896], [544, 896], [800, 896], [1056, 896], [1312, 896], [1568, 896], [1824, 896], [2080, 896]], kasten: [-0.6992, -0.6992, 0.3103, 0.3103], r: 0.3 },
      { id: 'fichte', w: 224, h: 448, halb: 0.255, huelle: [1.0, 0.89, 0.59, 0.2], xy: [[2336, 896], [2560, 896], [2784, 896], [3008, 896], [3232, 896], [3456, 896], [3680, 896], [0, 1344]], kasten: [-0.6443, -0.6443, 0.2554, 0.2554], r: 0.245 },
      { id: 'fichte2', w: 192, h: 448, halb: 0.22, huelle: [0.74, 0.9, 0.67, 0.27], xy: [[3904, 896], [224, 1344], [416, 1344], [608, 1344], [800, 1344], [992, 1344], [1184, 1344], [1376, 1344]], kasten: [-0.5745, -0.5745, 0.1856, 0.1856], r: 0.176 },
      { id: 'kiefer', w: 288, h: 448, halb: 0.33, huelle: [0.13, 0.14, 1.0, 0.76], xy: [[1920, 448], [2208, 448], [2496, 448], [2784, 448], [3072, 448], [3360, 448], [3648, 448], [0, 896]], kasten: [-0.7409, -0.7409, 0.352, 0.352], r: 0.342 },
      { id: 'busch', w: 448, h: 256, halb: 0.9, huelle: [0.9, 1.0, 0.83, 0.26], xy: [[1568, 1344], [2016, 1344], [2464, 1344], [2912, 1344], [3360, 1344], [0, 1792], [448, 1792], [896, 1792]], kasten: [-1.2274, -1.2274, 0.8385, 0.8385], r: 0.829 },
    ],
    // Farben (linear): sattes europaeisches Waldlaub im Auflicht, Durchlicht, Rinde; Abweichung je Art (dunkle Kiefern/Fichten).
    laub: [0.062, 0.106, 0.029], durch: [0.128, 0.186, 0.032], rinde: [0.135, 0.112, 0.086],
    ton: [[0.96, 1.02, 0.94], [1.06, 1.08, 0.92], [1.14, 1.08, 0.98], [0.62, 0.76, 0.92], [0.56, 0.72, 0.96], [0.76, 0.86, 0.96], [0.92, 1.02, 0.88]],
    // Natuerliche Fruehsommer-Eifelwald-Toene (weniger Smaragd, warmes Buchen-/Eichen-Oliv & dunkles Schiefer-Fichtengruen fuer ACES).
    tonEifel: [[1.14, 0.90, 1.18], [1.24, 0.96, 1.12], [1.32, 1.02, 1.24], [0.76, 0.72, 1.16], [0.70, 0.68, 1.22], [0.92, 0.80, 1.18], [1.12, 0.88, 1.14]],
    sicht: 1950, dicht: 2800,
  };
  function vfU3Mobil() { return vfHandy(); }   // Handy und Tablet: kleinere Bilder, weniger Halme
  function vfU3Klein(gl) { return vfU3Mobil() || vfU3IstIgpu(gl || VF.gl); }   // v2.1.51: auch Desktop-iGPUs (Intel UHD/Iris/Vega) nutzen 2K-Atlas & 4K-Ring (4x weniger VRAM/Startzeit, kein WDDM-TDR)
  const VF_U3_KLEIN = { baeume_s: 2048, baeume_h: 2048, baeume_r: 1024, himmel_heiter: 2048, himmel_bedeckt: 2048 };
  // Bild holen und ausserhalb des Hauptfadens entpacken; bleibt nicht im Speicher liegen (nach dem Hochladen geschlossen).
  async function vfU3BildHolen(name) {
    const url = VF_U3_NATUR.pfad + name + '.webp';
    try {
      if (typeof createImageBitmap === 'function' && typeof fetch === 'function') {
        const r = await fetch(url), b = r.ok || r.status === 0 ? await r.blob() : null;
        const o = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
        // v2.0.14 / v2.1.51: auf Handy & Desktop-iGPU gleich halb so gross entpacken (ein Viertel des Speichers & 4x schnellerer Start).
        if (b && b.size && vfU3Klein() && VF_U3_KLEIN[name]) { try { return await createImageBitmap(b, Object.assign({ resizeWidth: VF_U3_KLEIN[name], resizeQuality: 'medium' }, o)); } catch (e) { /* ohne Verkleinern */ } }
        if (b && b.size) return await createImageBitmap(b, o);
      }
    } catch (e) { /* alte WebView oder file: weiter als Bild */ }
    return await new Promise((res) => { const im = new Image(); im.decoding = 'async'; im.onload = () => res(im); im.onerror = () => res(null); im.src = url; });
  }
  function vfU3NaturStart(gl) {
    if (!VF.u3 || VF.u3N || typeof Image === 'undefined') return;
    const N = VF.u3N = { gl, stand: 'laedt', da: {}, P: {}, atlas: null, sch: null, wolken: null, wolkenB: null, ring: null, baeume: null, t0: performance.now() };
    const hol = (n) => vfU3BildHolen(n).then((b) => { if (VF.u3N !== N || VF.gl !== gl) { if (b && b.close) b.close(); return; } if (b) N.da[n] = b; else vfU3NaturAus(gl, n); }, () => { if (VF.u3N === N) vfU3NaturAus(gl, n); });
    hol('baeume_s'); hol('baeume_h'); hol('himmel_heiter');
  }
  function vfU3Hoch(gl, bild) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bild);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (bild.close) bild.close();
    return t;
  }
  // Je Bild ein Schritt (Hochladen, Umpacken, Waldrand), damit nichts ruckelt. true, sobald alles da ist.
  function vfU3NaturTakt(gl) {
    const N = VF.u3N;
    if (!N || N.gl !== gl || N.stand === 'fehlt') return false;
    return vfU3OhneSchere(gl, () => vfU3NaturSchritt(gl, N));
  }
  function vfU3NaturSchritt(gl, N) {
    if (N.stand === 'laedt') {
      try {
        const D = N.da, klein = vfU3Klein(gl);
        if (D.himmel_heiter) { N.wolken = vfU3WolkenPacken(gl, D.himmel_heiter, klein); D.himmel_heiter = null; return false; }
        if (D.baeume_s) { N.ts = vfU3Hoch(gl, D.baeume_s); D.baeume_s = null; return false; }
        if (D.baeume_h) { N.th = vfU3Hoch(gl, D.baeume_h); D.baeume_h = null; return false; }
        // v2.1.51: Atlas- und Schatten-Bake auf zwei getrennte Bilder verteilen (verhindert Windows-WDDM-TDR auf iGPUs & Laptops).
        if (N.ts && N.th && !N.atlas) {
          N.atlas = vfU3Backen(gl, klein ? 2048 : 4096, klein ? 1024 : 2048, 'uniform sampler2D q2; void main(){ vec4 s = texture2D(q, uv); gl_FragColor = vec4(s.r, texture2D(q2, vec2(uv.x, uv.y * 0.6666667)).r, texture2D(q2, vec2(min(uv.x * 0.5, 0.4998), 0.6666667 + uv.y * 0.3333333)).r, s.a); }', 1, [N.ts, N.th]);
          return false;
        }
        if (N.atlas && N.ts && N.th && !N.sch) {
          // Schattenbilder: 4 x 2 Kacheln mit leerem Rand (fuer die Mipmaps).
          N.sch = vfU3Backen(gl, klein ? 512 : 1024, klein ? 256 : 512, 'uniform sampler2D q2; void main(){ vec2 c = uv * vec2(4.0, 2.0), z = floor(c), f = (fract(c) * 256.0 - 8.0) / 240.0; float k = z.x + z.y * 4.0;'
            + ' vec2 o = vec2(2056.0 + mod(k, 6.0) * 200.0, 2056.0 + floor(k / 6.0 + 0.01) * 200.0) + f * 192.0; float a = k < 6.5 && f.x > 0.0 && f.x < 1.0 && f.y > 0.0 && f.y < 1.0 ? texture2D(q2, o / vec2(4096.0, 3072.0)).r : 0.0; gl_FragColor = vec4(a, a, a, 1.0); }', 1, [N.ts, N.th]);
          gl.deleteTexture(N.ts); gl.deleteTexture(N.th); N.ts = N.th = null;
          return false;
        }
        if (N.atlas && N.sch && !N.ring) { N.ring = vfU3RingBauen(gl, N, klein); return false; }
        if (N.atlas && N.ring && N.wolken) {
          N.stand = 'fertig';
          log('Virtuell: Ultra-Natur bereit (' + Math.round(performance.now() - N.t0) + ' ms).', 'info');
        }
      } catch (e) { vfU3NaturAus(gl, e); return false; }
    }
    // Bedeckter Himmel erst, wenn er gebraucht wird.
    if (N.stand === 'fertig' && !N.wolkenB && vfU3Licht().k > 0.02) {
      if (!N.holB) { N.holB = true; vfU3BildHolen('himmel_bedeckt').then((b) => { if (VF.u3N === N && VF.gl === gl && b) N.da.b = b; }, () => {}); }
      if (N.da.b) { try { N.wolkenB = vfU3WolkenPacken(gl, N.da.b, true); } catch (e) { /* heiterer Himmel bleibt */ } N.da.b = null; }
    }
    // Raeumliche Baeume, sobald eine Kamera von oben schaut (vfU3RaumWahl, 60r3-raumbaum.js).
    if (N.stand === 'fertig' && N.da.raum) { const b = N.da.raum; N.da.raum = null; try { N.raum = vfU3RaumBauen(gl, b); } catch (e) { N.raum = null; log('Virtuell: Raumbaeume aus: ' + String(e && e.message || e).slice(0, 200), 'warn'); } }
    return N.stand === 'fertig';
  }
  // Rueckfall auf Himmel und Baeume wie bisher (Bilder fehlen, Karte zu klein).
  function vfU3NaturAus(gl, e) {
    if (VF.u3N) { VF.u3N.stand = 'fehlt'; VF.u3Karte = null; }
    vfU3Zurueck();
    log('Virtuell: Ultra-Natur aus: ' + String(e && e.message || e || 'Bilder fehlen').slice(0, 200), 'warn');
  }
  // Einmal je Fahrt, nach dem laufenden Bild: Baeume und Grasbueschel des bisherigen Ultra nachbauen (beim Start weggelassen).
  function vfU3Zurueck() {
    const gl = VF.gl;
    if (VF.u3Zur === gl) return;
    VF.u3Zur = gl;
    setTimeout(() => {
      if (!VF.aktiv || VF.gl !== gl) return;
      // Etappe: Abschnitte mit den bisherigen Baeumen neu bauen (vfRallyeChunksAktualisieren im naechsten Bild).
      if (VF.rallye) { const R = VF.rallye; R.ohneFoto = true; vfRallyeBauWeg(R); R.chunks.forEach((ch) => vfRallyeChunkFrei(gl, ch)); R.chunks.clear(); return; }
      if (!VF.flaeche) return;
      try {
        if (!VF.u3) vfAutoMauernSetzen(gl, VF.tiles, VF.boxSeite || VF_BOX_SEITE);   // Leitplanken ohne Zink-Merkmal
        vfBaeumeUmschalten();
        const A = VF.flaeche.art;
        if (VF.weh && A && A.art === 'rasen' && A.id !== 'teppich' && !(VF.frei && (VF.frei.flugplatz || VF.frei.openWorld))) { const G = vfGrasBueschel(VF.pts, VF.nrm, VF.boxBucht ? VF.boxBucht.b : null); if (VF.gel) { G.daten = vfGelNurRasen(G.daten, 7); vfGelAnheben(G.daten, 7, 'g'); } VF.weh.gras = vfPufferTeilen(gl, G.daten, 7); }
      } catch (e) { log('Virtuell: Baeume: ' + e.message, 'warn'); }
    }, 0);
  }
  function vfU3NaturDa() { return !!(VF.u3 && VF.u3N && VF.u3N.stand !== 'fehlt'); }
  function vfU3WolkenPacken(gl, bild, klein) {
    const t = vfU3Hoch(gl, bild), W = klein ? 2048 : 4096, H = klein ? 512 : 1024, m = (0.5 / H).toFixed(6);
    const aus = vfU3Backen(gl, W, H, 'void main(){ float y = clamp(uv.y, ' + m + ', 1.0 - ' + m + '); gl_FragColor = vec4(texture2D(q, vec2(uv.x, y * 0.4)).r, texture2D(q, vec2(uv.x, 0.4 + y * 0.4)).r, texture2D(q, vec2(uv.x * 0.5, 0.8 + y * 0.2)).r, 1.0); }', 1, t);
    gl.deleteTexture(t);
    gl.bindTexture(gl.TEXTURE_2D, aus); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return aus;
  }

  // ---- Waldrand rundum ----
  // Bild in Winkeln: waagerecht 360 Grad (u = atan2(x, z)), senkrecht von e0 bis e1 Grad ueber dem Horizont. r Sonne, g Himmel (Wurzel),
  // b Wurzel(Entfernung / 9000), a Deckung (Farben mit der Deckung malgenommen).
  const VF_U3_RING = { e0: -1.6, e1: 9.6, garten1: 21 };
  function vfU3Wellen(rnd, n, von) { const W = []; for (let i = 0; i < n; i++) W.push([von + i, rnd() * 6.2832, 1 / (1 + i * 0.55)]); const s = W.reduce((a, w) => a + w[2], 0); return (g) => { let v = 0; for (const w of W) v += Math.sin(g * 0.0174533 * w[0] + w[1]) * w[2]; return 0.5 + 0.5 * v / s * 1.6; }; }
  function vfU3RingBauen(gl, N, klein) {
    const garten = !!(VF.flaeche && VF.flaeche.terr), berg = !!(VF.gel || VF.autobahn || (VF.frei && (VF.frei.mxCompound || VF.frei.openWorld))), flug = !!(VF.frei && VF.frei.flugplatz);
    const W = Math.min(klein ? 4096 : 8192, gl.getParameter(gl.MAX_TEXTURE_SIZE)), H = (garten || berg || flug) ? (klein ? 384 : 512) : 256;
    const E0 = berg ? -4.5 : (flug ? -2.4 : VF_U3_RING.e0), E1 = garten ? VF_U3_RING.garten1 : (flug ? 7.6 : VF_U3_RING.e1), A = VF_U3_NATUR.arten, rnd = vfZufall(garten ? 2207 : flug ? 3207 : 1207), a = [];
    const X = (g) => g / 180, Y = (e) => (e - E0) / (E1 - E0) * 2 - 1, code = (D) => Math.sqrt(D / 9000);
    // Rechteck mit linkem/rechtem Winkel, unten/oben; Bild u0..u1 (u0 beim groesseren Winkel: im Blick links), an der Naht doppelt.
    const rechteck = (g0, g1, un, ob, u0, v0, u1, v1, D, hell, typ) => {
      for (const v of [-360, 0, 360]) {
        const x0 = X(g0 + v), x1 = X(g1 + v);
        if (x1 < -1 || x0 > 1) continue;
        const y0 = Y(un), y1 = Y(ob), c = code(D);
        for (const e of [[x0, y0, u1, v1], [x1, y0, u0, v1], [x1, y1, u0, v0], [x0, y0, u1, v1], [x1, y1, u0, v0], [x0, y1, u1, v0]]) a.push(e[0], e[1], e[2], e[3], c, hell, typ);
      }
    };
    const baum = (g, D, hoch, art, hell, basisE) => {
      const M = A[art], br = Math.atan(M.halb * hoch / D) * 57.2958, ob = Math.atan(1.01 * hoch / D) * 57.2958, k = Math.round((((g + 180) % 360 + 360) % 360) / 45) % 8, q = M.xy[k];
      const b0 = basisE || 0;
      rechteck(g - br, g + br, b0 - 0.05 - 0.012 * ob, b0 + ob, (q[0] + 0.5) / 4096, (q[1] + 0.5) / 2048, (q[0] + M.w - 0.5) / 4096, (q[1] + M.h - 0.5) / 2048, D, hell, 0);
    };
    // Huegel in der Ferne: auf echten Bergstrecken (Nordschleife) mehrschichtige bewaldete Eifel-Hoehenzuege bis E0 = -4.5 Grad;
    // auf dem Modellflugplatz weite, sanft im Dunst gestaffelte Mittelgebirgskuppen am fernen Horizont (kein uebergrosser Nah-Baumwall).
    const huegel = garten ? [] : (berg
      ? [[5200, 1.5, 2.8], [3600, 0.85, 2.1], [2400, 0.15, 1.45], [1650, -0.55, 1.0]]
      : flug
        ? [[8600, 0.55, 1.65], [7100, 0.20, 1.15], [5600, -0.15, 0.70]]
        : [[8600, 1.0, 2.5], [6400, 0.7, 1.9], [4700, 0.35, 1.35]]);
    const bergKamm = [];
    huegel.forEach(([D, grund, hub], j) => { const w = vfU3Wellen(rnd, 9, 1 + j); bergKamm.push(w); for (let g = -180; g < 180; g += 0.5) { const ob = grund + hub * w(g + 0.25); rechteck(g, g + 0.502, E0, ob, g + 0.5, 0, g, ob - E0, D, (berg ? 0.52 : flug ? 0.74 : 0.85) + 0.22 * w(g * 3), 1); } });
    // Waldstreifen, hinten dicht, vorn mit Luecken. Arten in Gruppen (Nadelwald, Laubwald).
    const nadel = vfU3Wellen(rnd, 7, 2), streifen = garten
      ? [[7000, 900, 1.0, 1, 0.36], [5200, 950, 0.9, 2, 0.45], [4100, 1000, 0.66, 2, 0.62]]
      : berg
        ? [[3400, 56, 1.0, 2, 0.26], [2500, 52, 0.96, 3, 0.30], [1850, 48, 0.86, 3, 0.34]]
        : flug
          ? [[7400, 58, 0.90, 2, 0.38], [6000, 48, 0.76, 2, 0.42]]
          : [[3300, 46, 1.0, 2, 0.30], [2450, 44, 0.80, 3, 0.34], [1750, 42, 0.56, 3, 0.40], [1250, 40, 0.34, 3, 0.48]];
    streifen.forEach(([D0, H0, voll, reihen, eng], j) => {
      const da = vfU3Wellen(rnd, 8, 2 + j);
      const kammW = (berg || flug) && bergKamm.length ? bergKamm[Math.min(bergKamm.length - 1, j + 1)] : null;
      for (let r = 0; r < reihen; r++) {
        const D = D0 * (1 + 0.05 * (reihen - 1 - r)), schritt = H0 * eng * (klein ? 1.32 : 1.08) / D * 57.2958;
        for (let g = -180; g < 180; g += schritt * (0.6 + 0.8 * rnd())) {
          if (da(g) > voll * 1.15) continue;
          const n = nadel(g + j * 9) + (rnd() - 0.5) * 0.5, art = n > (berg ? 0.48 : flug ? 0.58 : 0.62) ? (rnd() < 0.55 ? 3 : rnd() < 0.6 ? 4 : 5) : (rnd() < 0.46 ? 0 : rnd() < 0.82 ? 1 : 2);
          const bE = berg && kammW ? (-0.75 + 1.15 * kammW(g) - j * 0.25) : (flug && kammW ? (-0.30 + 0.55 * kammW(g) - j * 0.14) : 0);
          baum(g, D * (0.985 + 0.03 * rnd()), H0 * (0.72 + 0.5 * rnd()) * (art >= 3 ? 1.12 : 1), art, 0.76 + 0.32 * rnd(), bE);
        }
      }
    });
    // Fuss: nur auf flachen Strecken Wiesenband im Dunst; auf Bergstrecken & Modellflugplatz decken die bewaldeten Huegel lueckenlos.
    if (!berg && !flug) rechteck(-180, 180, E0, garten ? 0.35 : 0.03, 0, 0, 0, 0, garten ? 5000 : 2000, 1, 2);   // gleiche Ferne wie der Boden (vfU3GrasProg: hoechstens 2000)
    const P = vfU3Prog(gl, 'attribute vec4 p; attribute vec3 k; varying vec2 vu; varying vec3 vk; varying float vy; void main(){ gl_Position = vec4(p.xy, 0.0, 1.0); vu = p.zw; vk = k; vy = p.y; }',
      'varying vec2 vu; varying vec3 vk; varying float vy; uniform sampler2D atlas; uniform sampler2D rausch;'
      + 'void main(){ if (vk.z < 0.5) { vec4 t = texture2D(atlas, vu, -0.6); gl_FragColor = vec4(t.r * vk.y, t.g * (0.5 + 0.5 * vk.y), vk.x, smoothstep(0.08, 0.62, t.a)); }'
      + ' else if (vk.z < 1.5) { vec4 n = texture2D(rausch, vec2(vu.x * 0.09, vu.y * 0.31)), m = texture2D(rausch, vec2(vu.x * 0.027, vu.y * 0.10)); float r = vu.y; gl_FragColor = vec4((0.52 + 0.34 * n.b + 0.30 * (m.r - 0.5)) * vk.y, 0.66 + 0.2 * m.g, vk.x, 1.0); }'
      + ' else gl_FragColor = vec4(0.45, 0.55, vk.x, 1.0); }');
    const t = vfU3Kachel(gl, W, H), fb = gl.createFramebuffer(), b = gl.createBuffer(), war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    gl.viewport(0, 0, W, H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(P.p);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vfU3Texturen(gl).rausch); gl.uniform1i(P.u.rausch, 1);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, N.atlas); gl.uniform1i(P.u.atlas, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(P.a.p); gl.vertexAttribPointer(P.a.p, 4, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(P.a.k); gl.vertexAttribPointer(P.a.k, 3, gl.FLOAT, false, 28, 16);
    gl.drawArrays(gl.TRIANGLES, 0, a.length / 7);
    gl.disableVertexAttribArray(P.a.p); gl.disableVertexAttribArray(P.a.k);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteBuffer(b); gl.deleteProgram(P.p);
    if (!war[2]) gl.disable(gl.BLEND); if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE);
    vfU3Fertig(gl, t, 1); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return { tex: t, e0: E0, e1: E1, garten, flug };
  }

  // ---- Himmel ----
  // backen: statt des Bildes ein Rundbild (waagerecht 360 Grad, senkrecht eb.x bis eb.y), fuer die Kuppel der leichten Stufen (60v2-himmelskuppel.js).
  function vfU3HimmelProg(gl, backen) {
    const NL = String.fromCharCode(10), lod = gl.getExtension('EXT_shader_texture_lod'), n3 = (v) => 'vec3(' + v.map((x) => x.toFixed(4)).join(', ') + ')', fbmOct = vfU3IstIgpu(gl) ? 3 : 4;
    const hol = (t, uv, l) => lod ? 'texture2DLodEXT(' + t + ', ' + uv + ', ' + l + ')' : 'texture2D(' + t + ', ' + uv + ')';
    return vfU3Prog(gl, backen ? 'attribute vec3 p; uniform vec2 eb; varying vec2 vq; void main(){ gl_Position = vec4(p.xy, 0.0, 1.0); vq = vec2(p.x * 3.14159265, mix(eb.x, eb.y, p.y * 0.5 + 0.5)); }'
      : 'attribute vec3 p; uniform vec3 right; uniform vec3 up; uniform vec3 fwd; uniform vec2 halb; uniform float ez; varying vec3 vdir; void main(){ gl_Position = vec4(p.xy, ez, 1.0); vdir = fwd + right * (p.x * halb.x) + up * (p.y * halb.y); }',
      (backen ? 'varying vec2 vq;' : 'varying vec3 vdir;') + vfU3Glsl(gl) + (vfGl2UboAktiv(gl) ? '' : 'uniform vec3 zenF; ') + 'uniform sampler2D wolk; uniform sampler2D wolkB; uniform sampler2D ring; uniform vec4 an; uniform vec4 ringE; uniform vec2 lodK; uniform float nachtK; uniform float umwelt; uniform vec3 unten;'
      + 'float hz1(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }'
      + 'float cHash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }'
      + 'float cNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(cHash(i), cHash(i + vec2(1.0, 0.0)), f.x), mix(cHash(i + vec2(0.0, 1.0)), cHash(i + vec2(1.0, 1.0)), f.x), f.y); }'
      + 'float cFbm(vec2 p){ float v = 0.0, a = 0.52; mat2 m = mat2(0.80, -0.60, 0.60, 0.80); for (int i = 0; i < ' + fbmOct + '; i++) { v += a * cNoise(p); p = m * p * 2.06 + vec2(13.7, 7.3); a *= 0.48; } return v' + (fbmOct < 4 ? ' * 1.055' : '') + '; }'
      // Wolkenbild (bedeckt/Regen): Sonnenanteil, Durchsicht, Himmelsanteil; zum Horizont im Dunst.
      + 'vec3 wolken(vec3 c, vec4 k, float hz, float hb){ return c * k.g + mix(k.r * k.r * 2.8125 * sonF + k.b * hb * himF, horF * 0.98 * (1.0 - k.g), hz); }'
      + 'void main(){ vec3 d = ' + (backen ? 'vec3(sin(vq.x) * cos(vq.y), sin(vq.y), cos(vq.x) * cos(vq.y))' : 'normalize(vdir)') + '; float dipR = ringE.w * 0.0174533, yH = max(d.y + dipR * smoothstep(0.45, 0.0, max(d.y, 0.0)), 0.0), y = yH, g = max(dot(d, SONNE), 0.0); vec2 hd = d.xz * inversesqrt(dot(d.xz, d.xz) + 1e-5), sAz = normalize(SONNE.xz + vec2(1e-5)); float s = max(dot(hd, sAz), 0.0);'
      + ' float f = 0.78 * exp(-4.4 * y) + 0.22 * exp(-20.0 * y); vec3 c = mix(zenF, horF, f) * mix(1.0, 0.88 + 0.28 * g * g, smoothstep(0.0, 0.35, y)); c = mix(c, dunF, s * s * 0.62 * exp(-7.5 * y));'
      + ' c += dunF * (0.24 * pow(g, 24.0) + 0.55 * pow(g, 96.0) + 1.6 * pow(g, 360.0)) * (1.0 - an.y); if (umwelt < 0.5) c += sonF * 30.0 * smoothstep(0.999984, 0.999992, g) * (1.0 - an.y);' + (vfU3Leicht() ? '' : ' else if (hdrAus_ > 0.5) c += sonF * (18.0 * smoothstep(0.9965, 0.9994, g) + 4.5 * pow(g, 96.0)) * (1.0 - an.y);')
      // Sterne: ein runder Punkt in wenigen Zellen eines Gitters am Himmel.
      + ' if (nachtK > 0.0 && d.y > 0.02) { vec2 q = d.xz / (d.y + 0.25) * 170.0; float r = hz1(floor(q)); c += vec3(0.75, 0.83, 1.0) * (step(0.993, r) * smoothstep(0.42, 0.05, length(fract(q) - 0.5)) * smoothstep(0.02, 0.25, d.y) * nachtK * (0.05 + 0.40 * pow(fract(r * 977.0), 3.0))); }'
      + ' float u = atan(d.x, d.z) * 0.15915494; if (y > 0.002) { vec2 q = vec2(u, 1.0 - sqrt(asin(min(y, 1.0)) * 0.63661977)); float hz = (1.0 - exp(-0.070 / max(y, 0.004))) * 0.85; vec3 b = c;'
      + '  if (an.x > 0.5) {'
      + '   float wk = ' + hol('wolk', 'q', 'lodK.x') + '.g;'
      + '   vec2 drift = vec2(uZeitG * 0.0022, uZeitG * 0.0012);'
      + '   vec2 cw = d.xz / (y + 0.24) + drift, cRot = vec2(cw.x * 0.82 - cw.y * 0.57, cw.x * 0.57 + cw.y * 0.82);'
      + '   float cWarp = cFbm(cRot * 0.42 + vec2(1.7, 3.1));'
      + '   float cir1 = cFbm(vec2(cRot.x * 0.55, cRot.y * 1.85) + cWarp * 1.15), cir2 = cNoise(vec2(cRot.x * 1.35, cRot.y * 4.2) + cWarp * 1.8);'
      + '   float cirrus = smoothstep(0.45, 0.84, cir1 * 0.76 + cir2 * 0.24) * smoothstep(0.02, 0.17, y) * (1.0 - an.y * 0.85);'
      + '   vec3 cirCol = mix(sonF * (0.94 + 0.34 * pow(g, 6.0)) + mix(himF, horF, 0.55) * 0.92, horF * 0.98, hz * 0.78);'
      + '   c = mix(c, cirCol, cirrus * 0.56);'
      + '   vec2 mp = d.xz / (y + 0.17) + drift * 1.4; float mBase = cFbm(mp * 0.70 + vec2(4.2, -2.6)) + (1.0 - wk) * 0.06 * smoothstep(0.18, 0.42, y);'
      + '   float mDet = cFbm(mp * 1.90 + vec2(-3.1, 5.4));'
      + '   float mDen = smoothstep(0.57, 0.84, mBase * 0.74 + mDet * 0.26) * smoothstep(0.08, 0.28, y) * (1.0 - an.y);'
      + '   if (mDen > 0.002) { float mSun = cFbm((mp + SONNE.xz * 0.18) * 0.70 + vec2(4.2, -2.6));'
      + '    float lit = clamp(0.58 + (mBase - mSun) * 2.5 + y * 0.34, 0.10, 1.0), hg = 0.20 * pow(g, 8.0) + 0.34 * pow(g, 32.0);'
      + '    vec3 cTop = sonF * (1.26 + hg) + himF * 0.80, cBot = sonF * 0.12 + himF * 1.15 + horF * 0.18;'
      + '    vec3 cumCol = mix(mix(cBot, cTop, lit), horF * 0.96, hz * 0.72); c = mix(c, cumCol, mDen * 0.84); }'
      + '  }'
      + '  if (an.y > 0.0) c = mix(c, wolken(b, ' + hol('wolkB', 'q', 'max(lodK.x - 1.0, 0.0)') + ', hz, 3.6), an.y);'
      + '  if (uBlitz > 0.01) { float bf = smoothstep(0.02, 0.42, y) * (0.45 + 0.55 * cNoise(d.xz / (y + 0.22) * 1.8)); c += vec3(0.65, 0.78, 1.05) * (uBlitz * 1.85 * bf * (0.35 + 0.65 * an.y)); } }'
      // v2.0.41: Waldrand-Ring ohne vertikales Verschmieren unterhalb E0 (nahtloser Uebergang in fernen Erddunst erdHz) und mit Hoehenflug-Horizontabsenkung (ringE.w).
      + ' float deg = asin(clamp(d.y, -1.0, 1.0)) * 57.29578, e = (deg + ringE.w - ringE.x) * ringE.y;'
      + ' bool istFlug = ringE.z > 15000.0;'
      + ' vec3 erdHz = dunst(' + n3(VF_U3_NATUR.laub) + ' * (sonF * 0.34 + himF * 0.54), d, 54000.0);'
      + ' if (istFlug) c = mix(c, erdHz, smoothstep(0.15, -0.35, deg + ringE.w));'
      + ' float bFade = istFlug ? smoothstep(0.02, 0.22, e) : smoothstep(-0.06, 0.02, e);'
      + ' if (an.z > 0.5 && bFade > 0.002 && e < 0.998) { vec4 r = ' + hol('ring', 'vec2(u + 0.5, clamp(e, 0.004, 0.996))', 'lodK.y') + '; if (r.a > 0.004) { r.rgb /= r.a;'
      + '  vec3 w = ' + n3(VF_U3_NATUR.laub) + ' * vec3(0.96, 1.02, 1.08) * (sonF * (r.r * r.r * 1.45) + himF * (0.05 + 1.32 * r.g * r.g));'
      + '  vec3 rc = dunst(w, d, r.b * r.b * ringE.z); if (istFlug) rc = mix(erdHz, rc, smoothstep(0.02, 0.28, e));'
      + '  c = mix(c, rc, r.a * bFade); } }'
      + ' if (umwelt > 0.5 && d.y < 0.0) c = mix(c, unten, smoothstep(0.0, 0.06, -d.y));'
      + ' gl_FragColor = vec4(raus(c), 1.0); }', lod ? '#extension GL_EXT_shader_texture_lod : enable' + NL : '');
  }
  // Horizontabsenkung beim Hoehenflug auf dem Modellflugplatz (Radiant): exakt passend zur Bodenkante bei vfFern().
  function vfU3HorizontDipRad() {
    if (!(VF.frei && (VF.frei.flugplatz || VF.frei.openWorld) && VF.augeJetzt)) return 0;
    const h = Math.max(0, (VF.augeJetzt[1] || 0) - 10);
    if (h <= 0) return 0;
    return Math.min(8.0 * Math.PI / 180, Math.atan2(h, vfFern()));
  }
  // Licht, Wolken, Waldrand und Stufen des Himmelsprogramms (Texturen 0 bis 2).
  function vfU3HimmelSetzen(gl, N, u, umwelt, backen) {
    const L = vfU3LichtSetzen(gl, u), tz = vfTz(), ringDa = vfU3RingDa(N) && !(VF.frei && VF.frei.openWorld), bed = N.wolkenB ? Math.min(1, L.k * 1.2) : 0;
    gl.uniform4f(u.an, N.wolken ? 1 : 0, bed, ringDa ? 1 : 0, 0);
    if (u.ringE) {
      const flug = !!(N.ring && N.ring.flug);
      const dipAn = flug || !!(VF.frei && VF.frei.openWorld);
      const dipDeg = (!umwelt && !backen && dipAn) ? vfU3HorizontDipRad() * 57.29578 : 0;
      gl.uniform4f(u.ringE, N.ring ? N.ring.e0 : 0, N.ring ? 1 / (N.ring.e1 - N.ring.e0) : 1, flug ? 62000 : 9000, dipDeg);
    }
    if (u.lodK) gl.uniform2f(u.lodK, umwelt ? 2 : 0, umwelt ? 3 : 0);
    if (u.nachtK) gl.uniform1f(u.nachtK, (tz.nacht || 0) * (1 - L.k));
    if (u.umwelt) gl.uniform1f(u.umwelt, umwelt ? 1 : 0);
    if (u.unten) { const g = VF.flaeche && VF.flaeche.art && VF.flaeche.art.art !== 'rasen' && !VF.flaeche.terr ? [0.20, 0.15, 0.10] : [0.080, 0.105, 0.040], w = (i) => g[i] * (L.s[i] * 0.9 + L.h[i]) * 0.72 + L.hz[i] * 0.10; gl.uniform3f(u.unten, w(0), w(1), w(2)); }
    const bind = (e, t, n) => { if (!u[n]) return; gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, t || null); gl.uniform1i(u[n], e); };
    bind(1, N.wolkenB || N.wolken, 'wolkB'); bind(2, N.ring && N.ring.tex, 'ring'); bind(0, N.wolken, 'wolk');
  }
  // Himmel als Vollbild; B = { f, r, o, hx, hy } Blick, rechts, oben, halbe Oeffnung (tiefe: nur wo noch nichts steht, fuer runde Spiegel).
  // umwelt: Seite der Umgebungskarte. false = alter Himmel.
  function vfU3HimmelMalen(gl, B, umwelt) {
    const N = VF.u3N;
    if (!vfU3NaturDa() || !VF.himmel) return false;
    if (!umwelt && vfU3KuppelMalen(gl, B)) return true;   // 60v2-himmelskuppel.js
    if (!N.P.himmel) { try { N.P.himmel = vfU3HimmelProg(gl); } catch (e) { vfU3NaturAus(gl, e); return false; } }
    const P = N.P.himmel, u = P.u;
    gl.useProgram(P.p); vfU3HimmelSetzen(gl, N, u, umwelt);
    gl.uniform3f(u.fwd, B.f[0], B.f[1], B.f[2]); gl.uniform3f(u.right, B.r[0], B.r[1], B.r[2]); gl.uniform3f(u.up, B.o[0], B.o[1], B.o[2]); gl.uniform2f(u.halb, B.hx, B.hy);
    if (u.ez) gl.uniform1f(u.ez, B.spaet ? 1 : 0);   // v2.0.14: nach dem Boden auf der Fernebene (vfU3HimmelSpaet, 60v-leichte-werkstoffe.js)
    if (B.spaet) { gl.enable(gl.DEPTH_TEST); gl.depthMask(false); gl.depthFunc(gl.LEQUAL); } else if (B.tiefe) { gl.enable(gl.DEPTH_TEST); gl.depthMask(false); } else gl.disable(gl.DEPTH_TEST);
    if (vfGl2VaoHolen(gl, VF.himmel, vfGl2ProgId(P.p), () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
      gl.enableVertexAttribArray(P.a.p); gl.vertexAttribPointer(P.a.p, 3, gl.FLOAT, false, 12, 0);
    })) {
      gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
      vfGl2VaoEnde(gl);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, VF.himmel.b);
      gl.enableVertexAttribArray(P.a.p); gl.vertexAttribPointer(P.a.p, 3, gl.FLOAT, false, 12, 0);
      gl.drawArrays(gl.TRIANGLES, 0, VF.himmel.n);
      gl.disableVertexAttribArray(P.a.p);
    }
    for (const e of [2, 1]) { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, null); }
    gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.DEPTH_TEST); if (B.tiefe || B.spaet) gl.depthMask(true); if (B.spaet) gl.depthFunc(gl.LESS);
    return true;
  }
  // Blick einer Kamera als Vollbild-Basis.
  function vfU3Blick(k, w, h) {
    const ob = k.oben || VF_OBEN, n = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; }, x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const f = n([k.ziel[0] - k.auge[0], k.ziel[1] - k.auge[1], k.ziel[2] - k.auge[2]]), r = n(x(f, ob)), t = Math.tan((k.fov * Math.PI / 180) / 2);
    return { f, r, o: x(r, f), hx: t * w / Math.max(1, h), hy: t };
  }

  // ---- Baeume: Orte, Arten, Verdeckung ----
  // Weiches Zufallsfeld 0..1 (Gruppen gleicher Baeume).
  function vfU3Feld(x, z, s) {
    const h = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
    const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
    return (h(i, j) * (1 - u) + h(i + 1, j) * u) * (1 - v) + (h(i, j + 1) * (1 - u) + h(i + 1, j + 1) * u) * v;
  }
  // Abstand zur Mittellinie (Raumgitter, bis 160 Einheiten).
  function vfU3Bahnabstand() {
    const G = new Map(), Z = 80, pts = VF.pts || [];
    for (let i = 0; i < pts.length; i++) { const k = Math.floor(pts[i].x / Z) + ',' + Math.floor(pts[i].y / Z); let l = G.get(k); if (!l) G.set(k, l = []); l.push(i); }
    const ab = (x, z) => {
      let m = 160 * 160; ab.idx = -1; const a = Math.floor(x / Z), b = Math.floor(z / Z);
      for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const l = G.get((a + i) + ',' + (b + j)); if (l) for (const q of l) { const dx = x - pts[q].x, dz = z - pts[q].y, d = dx * dx + dz * dz; if (d < m) { m = d; ab.idx = q; } } }
      return Math.sqrt(m);
    };
    return ab;
  }
  // Baeume aus dem Deko-Editor und die Miniaturen des Teppichs (Arten 0 bis 2) werden Fotobaeume, solange der Stil "Modell" gewaehlt ist
  // (Low-Poly und Laubbaeume bleiben, wie gewaehlt). vfKbaumAktualisieren (60d) laesst sie dann weg.
  function vfU3DekoBaum(o) { return vfU3NaturDa() && vfBaumStil() !== 'lowpoly' && vfBaumStil() !== 'laub' && (!o[5] || (o[5] === 'teppich' && (o[4] | 0) <= 2)); }
  function vfU3BaumListe() {
    const F = VF.flaeche, L = [], A = VF_U3_NATUR.arten, stil = vfBaumStil(), terr = F && F.terr, rnd = vfZufall(9182), klein = vfU3Mobil();
    const istMxW = !!(VF.frei && VF.frei.mxCompound);
    const istOwW = !!(VF.frei && VF.frei.openWorld);
    const hy = (x, z) => {
      if (terr) return VF_U3_TERRASSE.tief;
      if (istMxW && typeof vfMxBoden === 'function') {
        const b = vfMxBoden(x, z);
        return b.z - 0.65 - Math.max(0, 1.0 - (b.ny || 1)) * 7.5;
      }
      if ((istOwW || (typeof vfOwAktiv === 'function' && vfOwAktiv())) && typeof vfOwBoden === 'function') {
        const b = vfOwBoden(x, z);
        const slope = Math.hypot(b.nx || 0, b.nz || 0);
        return b.z - 0.55 - slope * 6.0;
      }
      return VF.gel ? vfGelG(x, z) - 0.05 : -0.05;
    };
    const setz = (x, z, h, art, gSk) => {
      const gRoh = (rnd() - 0.5) * 1.1 + (vfU3Feld(x / 90, z / 90, 5) - 0.5) * 0.9;
      const gelb = gSk ? Math.max(-1.42, Math.min(1.42, gRoh * gSk)) : gRoh;
      return L.push({ x, z, y: hy(x, z) - (art === 6 ? h * 0.17 : 0), h, art, hell: 0.84 + rnd() * 0.30, gelb, z0: rnd() });
    };
    const artWahl = (x, z) => { const n = vfU3Feld(x / 150, z / 150, 1) * 0.72 + rnd() * 0.42, q = rnd(); return n > 0.66 ? (q < 0.5 ? 3 : q < 0.75 ? 4 : 5) : (q < 0.42 ? 0 : q < 0.74 ? 1 : 2); };
    for (const o of VF.kbaumDeko || []) if (vfU3DekoBaum(o) && (o[5] !== 'teppich' || stil !== 'aus')) {
      const tep = o[5] === 'teppich', art = tep ? ((o[4] | 0) === 2 ? 6 : (o[4] | 0) === 1 ? (rnd() < 0.6 ? 3 : 4) : artWahl(o[0], o[1])) : artWahl(o[0], o[1]);
      setz(o[0], o[1], o[3] * (art === 6 ? 1 : 1.12), art); const b = L[L.length - 1], mU = VF.frei && VF.frei.matteUeber > 0 ? VF.frei.matteUeber : 0;
      if (terr) b.y = -0.05; else if (mU) b.y = (VF.gel ? vfGelH(o[0], o[1]) : 0) + mU;
    }
    if (terr) {
      // Garten um die Terrasse: Hecke aus Bueschen, dahinter und davor Baeume in wirklicher Groesse (1 Einheit ~ 1 cm).
      const cx = (terr[0] + terr[2]) / 2, cz = (terr[1] + terr[3]) / 2, ex = (terr[2] - terr[0]) / 2 + 1080, ez = (terr[3] - terr[1]) / 2 + 940;
      for (let r = 0; r < 2; r++) for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
        const l = Math.hypot((bx - ax) * ex, (bz - az) * ez), n = Math.round(l / 92);
        for (let i = 0; i < n; i++) { const t = (i + rnd() * 0.6) / n, k = 1 + r * 0.045; setz(cx + (ax + (bx - ax) * t) * ex * k + (rnd() - 0.5) * 26, cz + (az + (bz - az) * t) * ez * k + (rnd() - 0.5) * 26, 118 + rnd() * 46 + r * 34, 6); }
      }
      for (let i = 0; i < 34; i++) { const g = rnd() * 6.2832, k = 1.10 + Math.pow(rnd(), 1.2) * 1.0, art = artWahl(i * 97, i * 31); setz(cx + Math.cos(g) * ex * k * 1.18, cz + Math.sin(g) * ez * k * 1.18, 420 + rnd() * 520, art); }
      for (let i = 0; i < 9; i++) { const g = rnd() * 6.2832, k = 0.62 + rnd() * 0.28; setz(cx + Math.cos(g) * ex * k, cz + Math.sin(g) * ez * k, i < 4 ? 340 + rnd() * 160 : 60 + rnd() * 50, i < 4 ? (i % 2 ? 1 : 2) : 6); }
      return L;
    }
    const zi = vfU3Raum();
    if (zi) for (const [x, z] of vfU3PflanzenOrte(zi)) L.push({ x, z, y: 26 * TRACK_UNITS_PER_CM, h: (92 + rnd() * 40) * TRACK_UNITS_PER_CM, art: 6, hell: 0.95, gelb: -0.3, z0: rnd() });   // Zimmerpflanzen (60u)
    const ab = vfU3Bahnabstand(), rand = vfHalbW() + TRACK_KERB_W + 2.5;
    // Orte der Szene (Zufall an gebauten Strecken, Waelder aus den Karten an echten). Kronen ragen nie ueber die Bahn.
    const istNordW = !!(VF.gel && (vfIstNordschleife() || (VF.frei && VF.frei.baumMax > 2500)));
    const istFlugW = !!(VF.frei && VF.frei.flugplatz);
    const eifelArt = (x, z) => {
      const n = vfU3Feld(x / 165, z / 165, 1) * 0.70 + rnd() * 0.42, q = rnd();
      return n > 0.46 ? (q < 0.46 ? 3 : q < 0.84 ? 4 : 5) : (q < 0.30 ? 0 : q < 0.68 ? 1 : 2);
    };
    const flugArt = (x, z) => {
      const n = vfU3Feld(x / 520, z / 520, 3) * 0.74 + rnd() * 0.36, q = rnd();
      return n > 0.60 ? (q < 0.48 ? 3 : q < 0.78 ? 4 : 5) : (q < 0.44 ? 0 : q < 0.82 ? 1 : 2);
    };
    const mxArt = (x, z) => {
      const n = vfU3Feld(x / 170, z / 170, 7) * 0.70 + rnd() * 0.40, q = rnd();
      return n > 0.78 ? (q < 0.55 ? 5 : 3) : (q < 0.46 ? 0 : q < 0.76 ? 1 : 2);
    };
    if (stil === 'modell' && F && F.art && F.art.art === 'rasen') {
      for (const o of VF.baumOrte || []) {
        if (istFlugW) {
          // v2.0.38: Modellflugplatz (S_M = 8.5 u/m) - Unterholz-Buesche (< 75 u) & gemischter Kulturlandschafts-Wald ohne Schrumpfung an der Luft-Platzrunde.
          if (o[2] < 75.0) setz(o[0], o[1], o[2] * 0.82, 6);
          else setz(o[0], o[1], o[2] * 1.18, flugArt(o[0], o[1]));
          continue;
        }
        if (istMxW) {
          // v2.1.52 / v2.1.75: MX Freestyle Compound (1:1,845) - trockene kalifornische Kiefern, Zypressen & Wacholder-Buesche (o[3] aus 60d7).
          const rohH = o[2] || 18;
          const artHint = (o.length >= 4 && o[3] !== undefined && o[3] !== null) ? (o[3] | 0) : -1;
          if (artHint >= 0) {
            setz(o[0], o[1], rohH * (artHint === 6 ? 0.92 : 1.24), artHint);
          } else if (rohH < 11.2 || (Math.abs(rohH - 18) < 0.01 && rnd() < 0.26)) {
            setz(o[0], o[1], (rohH < 11.2 ? rohH : (6.8 + rnd() * 5.2)) * 0.92, 6);
          } else {
            const hMx = Math.abs(rohH - 18) < 0.01 ? (16.5 + rnd() * 15.5) : (rohH * 1.48);
            setz(o[0], o[1], hMx, mxArt(o[0], o[1]));
          }
          continue;
        }
        if (istOwW) {
          // v2.2.0: Costa Corsa Open World - 5 Mittelmeer-/Alpen-Baumarten ueber Fotobaeume & 3D-Raumbaeume.
          const k = (o.length >= 4 && o[3] !== undefined && o[3] !== null) ? (o[3] | 0) : 0;
          const rohH = o[2] || 18;
          let art = 0, hOw = rohH * 1.16;
          if (k === 0) { const q = rnd(); art = q < 0.56 ? 5 : (q < 0.86 ? 3 : 0); hOw = rohH * 1.18; }
          else if (k === 1) { art = 4; hOw = rohH * 1.24; }
          else if (k === 2) { const q = rnd(); art = q < 0.44 ? 6 : (q < 0.78 ? 1 : 0); hOw = rohH * (art === 6 ? 0.92 : 1.05); }
          else if (k === 3) { const q = rnd(); art = q < 0.58 ? 3 : 4; hOw = rohH * 1.20; }
          else { const q = rnd(); art = q < 0.50 ? 2 : 0; hOw = rohH * 1.12; }
          setz(o[0], o[1], hOw, art, 1.15);
          continue;
        }
        const d = ab(o[0], o[1]) - rand;
        const hint = (istNordW && o.length >= 4 && o[3] !== undefined && o[3] !== null) ? (o[3] | 0) : -1;
        let art;
        if (hint === 0) { const q = rnd(); art = q < 0.38 ? 0 : q < 0.78 ? 1 : 2; }
        else if (hint === 1) { const q = rnd(); art = q < 0.46 ? 3 : q < 0.84 ? 4 : 5; }
        else if (hint === 2) art = 6;
        else art = istNordW ? eifelArt(o[0], o[1]) : artWahl(o[0], o[1]);
        let h = o[2] * (VF.gel ? (istNordW ? 1.24 : 1.55) : 1.25);
        if (istNordW && (hint === 2 || (hint < 0 && o[2] < 10.5))) {
          // v2.0.37: Waldsaum-Unterholz & dichte Buesche schliessen Luecken zwischen den Staemmen der vordersten Reihe.
          art = 6;
          h = o[2] * 0.94;
        } else if (!VF.gel && (o[2] < 13.5 || h * A[art].r > d)) {
          if (o[2] < 13.5) { art = 6; h = o[2] * 0.36; } else if (rnd() < 0.6) art = rnd() < 0.5 ? 4 : 2;
        }
        h = Math.min(h, Math.max(art === 6 ? 4.5 : 3, (d + (istNordW && art === 6 ? 1.8 : 0)) / A[art].r));
        setz(o[0], o[1], h, art, istNordW ? 1.38 : 0);
      }
      // Gebaute Strecke: einzelne Gruppen in der Weite bis zum Waldrand, dazu Straeucher.
      if (!VF.gel && VF.himmelRaum && !VF.frei && VF.pts && VF.pts.length) {
        let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const p of VF.pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.y); z1 = Math.max(z1, p.y); }
        const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rx = (x1 - x0) / 2, rz = (z1 - z0) / 2, n = klein ? 34 : 74;
        for (let i = 0; i < n; i++) {
          const g = rnd() * 6.2832, w = 60 + 1050 * Math.pow(rnd(), 1.25), gx = cx + Math.cos(g) * (rx + w), gz = cz + Math.sin(g) * (rz + w), m = w < 200 ? 1 + Math.floor(rnd() * 3) : 3 + Math.floor(rnd() * 8), sp = 12 + rnd() * 26;
          const leit = artWahl(gx, gz);
          for (let k = 0; k < m; k++) {
            const x = gx + (rnd() - 0.5) * sp * 2.6, z = gz + (rnd() - 0.5) * sp * 2.6, art = rnd() < 0.72 ? leit : artWahl(x, z), h = 24 + rnd() * 20, d = ab(x, z) - rand;
            if (d < h * A[art].r + 6) continue;
            setz(x, z, h, art);
            if (rnd() < 0.5) { const bx = x + (rnd() - 0.5) * 22, bz = z + (rnd() - 0.5) * 22, bh = 3.5 + rnd() * 4; if (ab(bx, bz) - rand > bh * A[6].r) setz(bx, bz, bh, 6); }
          }
        }
      }
    }
    return L;
  }
  // Wie viel Sonne und Himmel ein Baum unten und oben noch bekommt (Nachbarn davor bzw. ringsum).
  function vfU3BaumLicht(L) { vfRallyeFertig(vfU3BaumLichtSchritte(L)); }
  function* vfU3BaumLichtSchritte(L) {
    const A = VF_U3_NATUR.arten, G = new Map(); let hm = 1; for (const b of L) hm = Math.max(hm, b.h);
    const Z = hm * 0.95; L.forEach((b, i) => { const k = Math.floor(b.x / Z) + ',' + Math.floor(b.z / Z); let l = G.get(k); if (!l) G.set(k, l = []); l.push(i); });
    for (let i = 0; i < L.length; i++) {
      const b = L[i], a = Math.floor(b.x / Z), c = Math.floor(b.z / Z), v = [1, 1]; let dicht = 0;
      for (let p = -1; p <= 1; p++) for (let q = -1; q <= 1; q++) {
        const l = G.get((a + p) + ',' + (c + q)); if (!l) continue;
        for (const j of l) {
          if (j === i) continue;
          const o = L[j], R = o.h * A[o.art].r, dx = o.x - b.x, dz = o.z - b.z, d = Math.hypot(dx, dz);
          if (d < (R + b.h * A[b.art].r) * 1.5) dicht += Math.min(1.4, o.h / b.h);
          [0.28, 0.78].forEach((f, n) => { const y = b.y + b.h * f, m = o.y + o.h * 0.6; if (m < y) return; const w = Math.hypot(dx - 0.3889 * (m - y), dz - 0.2778 * (m - y)), t = Math.max(0, Math.min(1, (R * 1.15 - w) / (R * 0.85))); v[n] = Math.max(0.22, v[n] * (1 - (b.art === 6 && o.art === 6 ? 0.25 : 0.62) * t)); });
        }
      }
      b.li = [v[0], v[1], 1 / (1 + dicht * 0.17), 1 / (1 + dicht * 0.04)];
      if ((i & 7) === 7) yield;
    }
  }
  // raum: Karten im Raum statt Tafeln (60r3-raumbaum.js); Licht und Farbe sind dieselben.
  function vfU3BaumProg(gl, raum) {
    const n3 = (v) => 'vec3(' + v.map((x) => x.toFixed(4)).join(', ') + ')', V = VF_U3_NATUR, leicht = vfU3Leicht(), lod = !!gl.getExtension('EXT_shader_texture_lod');
    // Feste Stufe der Mipmap: nur so ueberspringt die Karte die zweite Ansicht und das Nahrauschen dort, wo sie nichts beitragen (v2.0.14).
    const hol = (t, u, l) => lod ? 'texture2DLodEXT(' + t + ', ' + u + ', ' + l + ')' : 'texture2D(' + t + ', ' + u + ')';
    return vfU3Prog(gl, (raum ? 'attribute vec4 e0; attribute vec4 e1; ' : 'attribute vec2 e; ') + VF_U3_RAUM_GLSL + 'attribute vec4 i0; attribute vec4 i1; attribute vec4 i2; uniform mat4 m; uniform vec3 auge; uniform vec2 orte[56]; uniform vec3 masse[7]; uniform vec3 toene[7]; uniform vec4 hue[7]; uniform float zeit; uniform float fern;'
      + (vfGl2UboAktiv(gl) ? vfGl2LichtUboGlsl(gl) : (leicht ? ' uniform vec3 horF; uniform vec3 dunF; uniform float dunstK; uniform vec3 uSonD_; uniform float uWind; #define SONNE uSonD_\n' : ' uniform float uWind;'))
      + 'varying vec4 vt; varying vec4 vl; varying vec3 vw; varying vec3 vton; varying vec2 vsn;' + (leicht ? ' varying vec4 vdu;' + (vfU3Dunkel() ? ' varying vec3 vstr;' + vfU3StrahlGlsl() : '') : '')
      + (raum ? 'void main(){ float h = i0.w, kr = raumK(auge - vec3(i0.x, i0.y + 0.5 * h, i0.z), h), hy = clamp(e0.y, 0.0, 1.0); if (kr < 0.004) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; } int n = int(i1.x + 0.5);'
      + ' vec3 p = i0.xyz + e0.xyz * h; float wSp = clamp(uWind, 0.45, 1.50); p.xz += vec2(sin(zeit * (0.72 + 0.16 * wSp) + i1.w * 40.0 + i0.x * 0.04), cos(zeit * (0.54 + 0.12 * wSp) + i1.w * 23.0 + i0.z * 0.04)) * (hy * hy * h * 0.0030 * wSp); float nl = length(e1.yzw), kn = dot(e1.yzw, normalize(auge - p)) / nl;'
      // Eine Karte, die man fast von der Kante sieht, wird durchsichtig (sonst ein langer Strich); der Stamm hat vier Karten, sichtbar nur von vorn.
      + ' vt = vec4(e0.w, e1.x, 0.0, 0.0); vl = vec4(mix(i2.x, i2.y, hy), mix(i2.z, i2.w, hy), 0.0, min(1.0, 2.0 * kr) * (nl > 1.5 ? smoothstep(0.02, 0.22, kn) : smoothstep(' + (leicht ? '0.12, 0.40' : '0.16, 0.52') + ', abs(kn))));'
      : 'void main(){ vec3 q = auge - i0.xyz; float d = max(length(q.xz), 0.001); vec2 c = q.xz / d; float h = i0.w, kr = raumK(q - vec3(0.0, 0.5 * h, 0.0), h), hy = e.y; if (d > fern || d < h * 0.22 || kr > 0.996) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }'
      + ' float a = atan(c.x, c.y) * 1.2732395; a = a < 0.0 ? a + 8.0 : a; float k0 = floor(a), f = a - k0; k0 = k0 > 7.5 ? 0.0 : k0; float k1 = k0 > 6.5 ? 0.0 : k0 + 1.0;'
      + ' int s = int(i1.x * 8.0 + k0 + 0.5), t = int(i1.x * 8.0 + k1 + 0.5), n = int(i1.x + 0.5); vec3 M = masse[n]; float ex = e.x * dot(hue[n], step(abs(vec4(0.0, 1.0, 2.0, 3.0) - e.y * 3.0), vec4(0.5))); vec2 g = vec2(ex * 0.5 + 0.5, 1.0 - e.y) * M.xy; vt = vec4(orte[s] + g, orte[t] + g);'
      // Von oben gesehen kippt die Tafel etwas nach hinten, sonst wuerde sie zum Strich (zu sehen nur noch beim Wechsel und ohne Raumbaeume).
      + ' float b = clamp(atan(q.y - 0.5 * h, d) * 0.42, 0.0, 0.62); vec3 r = vec3(c.y, 0.0, -c.x), o = vec3(-c.x * sin(b), cos(b), -c.y * sin(b));'
      + ' vec3 p = i0.xyz + r * (ex * M.z * h) + o * ((e.y * 1.02 - 0.01) * h); float wSp = clamp(uWind, 0.45, 1.50); p.xz += vec2(sin(zeit * (0.72 + 0.16 * wSp) + i1.w * 40.0 + i0.x * 0.04), cos(zeit * (0.54 + 0.12 * wSp) + i1.w * 23.0 + i0.z * 0.04)) * (e.y * e.y * h * 0.0030 * wSp);'
      + ' vl = vec4(mix(i2.x, i2.y, e.y), mix(i2.z, i2.w, e.y), smoothstep(' + (vfU3Stufe() > 1 ? '0.25, 0.75' : '0.38, 0.62') + ', f), smoothstep(0.22, 0.42, d / h) * min(1.0, 2.0 - 2.0 * kr));') + ' gl_Position = m * vec4(p, 1.0); vw = p;'
      + ' float gb = i1.z > 5.0 ? -0.3 : i1.z; vsn = vec2(i1.z > 5.0 ? clamp(i1.z - 10.0, 0.0, 1.0) * (i1.x > 5.5 ? 1.0 + 0.7 * hy : 1.0) : 0.0, hy); vton = toene[n] * i1.y * vec3(1.0 + 0.13 * gb, 1.0 + 0.02 * gb, 1.0 - 0.22 * gb);'
      + (leicht ? ' vec3 bl = p - auge; float w = length(bl), x = w * dunstK, s2 = max(dot(bl.xz, normalize(SONNE.xz + vec2(1e-5))) / w, 0.0); vdu = vec4(mix(horF, dunF, s2 * s2 * 0.8), ' + VF_U3_DUNST_L + ');' + (vfU3Dunkel() ? ' vstr = strahl(p, vec3(0.0, 1.0, 0.0), 1.0);' : '') : '') + ' }',
      'varying vec4 vt; varying vec4 vl; varying vec3 vw; varying vec3 vton; varying vec2 vsn; uniform vec3 auge; uniform sampler2D atlas; uniform sampler2D rausch; uniform vec2 atlasPx; uniform float zitter; uniform float bildNr;' + (leicht ? ' varying vec4 vdu;' + (vfU3Dunkel() ? ' varying vec3 vstr;' : '') : '') + vfU3Glsl(gl) + (leicht ? '' : vfU3StrahlGlsl())
      + 'void main(){ vec2 px = vt.xy * atlasPx; float fw = max(fwidth(px.x), fwidth(px.y)), lo = log2(max(fw, 0.01));' + (raum ? ' vec4 a = texture2D(atlas, vt.xy); float al = a.a; vec3 k = a.rgb;'
      : ' vec4 a = vec4(0.0), b = vec4(0.0); if (vl.z < 1.0) a = ' + hol('atlas', 'vt.xy', 'lo') + '; if (vl.z > 0.0) b = ' + hol('atlas', 'vt.zw', 'lo') + '; float al = mix(a.a, b.a, vl.z); vec3 k = mix(a.rgb * a.a, b.rgb * b.a, vl.z) / max(al, 0.004);')
      // Naeher als die Aufloesung der Bilder: feines Rauschen als Blattwerk, statt weicher Flecken.
      + ' float nah = clamp(1.4 - 2.0 * fw, 0.0, 1.0); if (nah > 0.0) { float n = ' + hol('rausch', 'px * 0.0071', 'lo + 1.86') + '.a, n2 = ' + hol('rausch', 'px * 0.0032 + 0.3', 'lo + 0.71') + '.a; al += (n - 0.5) * 0.75 * nah * step(0.02, al); k.rg *= 1.0 + (n2 + n - 1.0) * 0.7 * nah; }'
      // Stamm-Erhalt auf Distanz (ab 150-450 E): schmale Pinien-/Kiefernstaemme verschwinden nicht im Mipmap unter al <= 0.5 ("schwebende Kronen").
      + (raum ? '' : ' al += 0.22 * smoothstep(0.45, 0.15, vsn.y) * smoothstep(150.0, 450.0, length(vw.xz - auge.xz)) * smoothstep(0.02, 0.12, al);')
      + ' al = clamp((al - ' + (raum ? '0.36' : '0.46') + ') / max(fwidth(al) * 1.1, 0.06) + 0.5, 0.0, 1.0) * vl.w;'
      + (leicht ? ' if (al <= mix(0.5, 0.10, zitter)) discard;' : ' if (al <= mix(0.5, fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * bildNr, vec2(0.06711056, 0.00583715)))) * 0.98 + 0.01, zitter)) discard;')
      + ' float ri = clamp(1.0 - k.b * 3.3333, 0.0, 1.0), du = clamp((k.b - 0.3) * 1.42857, 0.0, 1.0); vec3 lb = ' + n3(V.laub) + ' * vton, ri3 = ' + n3(V.rinde) + ';'
      // Schnee liegt dort, wo der Himmel hinkommt (Oberseite der Aeste).
      + ' if (vsn.x > 0.0) { float sf = smoothstep(0.50, 0.78, k.g + max(vsn.x - 1.0, 0.0) * 0.8 + (' + hol('rausch', 'px * 0.011', 'lo + 2.5') + '.b - 0.5) * 0.5) * min(vsn.x, 1.0) * 0.85; lb = mix(lb, vec3(0.80, 0.83, 0.87), sf); ri3 = mix(ri3, vec3(0.80, 0.83, 0.87), sf); du *= 1.0 - sf; }'
      + ' float krRim = smoothstep(0.45, 0.95, k.r) * (1.0 - ri);'
      + (leicht ? ' float wSch = 1.0; vec3 sss = vec3(0.0);' : ' vec3 rDir = vw - auge; float wDist = length(rDir); rDir /= max(wDist, 1e-4); float wSch = wolkenSchatten(vw.xz); float back0 = max(dot(rDir, SONNE), 0.0); float back = back0 * back0; back *= back; vec3 sss = ' + n3(V.durch) + ' * vton * sonF * (back * (1.0 - ri) * (0.28 + 0.72 * k.g) * vl.x * wSch * 0.95);')
      + ' vec3 c = mix(mix(lb, ' + n3(V.durch) + ' * vton, du), ri3, ri) * sonF * (k.r * k.r * (1.42 + 0.22 * krRim) * vl.x * wSch) + sss + mix(lb * 1.12, ri3, ri) * (himF * ((0.045 + 1.38 * k.g * k.g * (0.35 + 0.65 * k.g)) * vl.y) + vec3(0.35, 0.42, 0.56) * (uBlitz * 0.30 * k.g)' + (leicht ? (vfU3Dunkel() ? ' + vstr * (0.15 + 0.95 * k.g)' : '') : ' + (slN > 0.5 ? strahl(vw, vec3(0.0, 1.0, 0.0), 1.0) * (0.15 + 0.95 * k.g) : vec3(0.0))') + ');'
      + (leicht ? ' gl_FragColor = vec4(raus(mix(c, vdu.rgb, vdu.a)), mix(1.0, al, zitter)); }' : ' gl_FragColor = vec4(raus(dunst(c, rDir, wDist)), 1.0); }'), '#extension GL_OES_standard_derivatives : enable' + String.fromCharCode(10) + (lod ? '#extension GL_EXT_shader_texture_lod : enable' + String.fromCharCode(10) : ''));
  }
  // Liste und Puffer der Fahrt (nach dem Umschalten der Baeume neu).
  function vfU3BaeumeBereit(gl, N) {
    if (VF.rallye) return vfU3RallyeBaeume(gl, N, VF.rallye);   // 60t-ultra-rallye.js
    if (VF.autobahn) return vfU3RallyeBaeume(gl, N, VF.autobahn);
    if (N.baeume) return N.baeume;
    const L = vfU3BaumListe(); vfU3BaumLicht(L);
    const D = new Float32Array(Math.max(1, L.length) * 12);
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, hoch = 1;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      D.set([b.x, b.y, b.z, b.h, b.art, b.hell, b.gelb, b.z0, b.li[0], b.li[1], b.li[2], b.li[3]], i * 12);
      if (b.x < minX) minX = b.x; if (b.x > maxX) maxX = b.x;
      if (b.z < minZ) minZ = b.z; if (b.z > maxZ) maxZ = b.z;
      if (b.h > hoch) hoch = b.h;
    }
    // 16x16 Raumgitter fuer grosse Waelder (> 1.500 Baeume wie Costa Corsa / Nordschleife): 5-9x schnelleres Sortieren & Schattenkarte!
    let grid = null;
    if (L.length > 1500 && maxX > minX && maxZ > minZ) {
      const G = 16, pad = 2, x0 = minX - pad, z0 = minZ - pad;
      const invW = G / (maxX - minX + pad * 2), invH = G / (maxZ - minZ + pad * 2);
      const cnt = new Int32Array(G * G);
      const cid = new Uint8Array(L.length);
      for (let i = 0; i < L.length; i++) {
        const cx = Math.max(0, Math.min(G - 1, Math.floor((D[i * 12] - x0) * invW)));
        const cz = Math.max(0, Math.min(G - 1, Math.floor((D[i * 12 + 2] - z0) * invH)));
        const c = cz * G + cx; cid[i] = c; cnt[c]++;
      }
      const cells = new Array(G * G);
      for (let c = 0; c < G * G; c++) cells[c] = cnt[c] ? new Int32Array(cnt[c]) : null;
      cnt.fill(0);
      for (let i = 0; i < L.length; i++) { const c = cid[i]; cells[c][cnt[c]++] = i; }
      grid = { G, x0, z0, invW, invH, cells };
    }
    N.baeume = { L, D, n: L.length, grid, S: new Float32Array(D.length), schl: new Float64Array(L.length), zahl: 0, x: 1e9, z: 1e9, b: gl.createBuffer(), hoch };
    return N.baeume;
  }
  // Von vorn nach hinten sortiert: verdeckte Pixel fallen frueh weg. Neu, wenn das Auge weitergezogen oder gedreht ist.
  function vfU3BaeumeSortieren(gl, B, auge, fern, pv) {
    const dx = auge[0] - B.x, dz = auge[2] - B.z, weit = Math.max(16, B.hoch * 0.6);
    let fx = 0, fz = 0, hatDir = false;
    if (pv && pv.length >= 16 && !VF.umwPass) {
      const rx = pv[3], rz = pv[11], rl = Math.hypot(rx, rz);
      if (rl > 0.2) { fx = rx / rl; fz = rz / rl; hatDir = true; }
    }
    const fid = VF.frameId || 0;
    const neben = !!(VF.umwPass || VF.spiegelPass);
    // v2.1.72 (Cockpit-Leistung): Spiegel-/Umwelt-Durchgaenge duerfen die Haupt-Baumsortierung & B._fid niemals ueberschreiben!
    if (neben && B.zahl > 0) return;
    if (B.zahl > 0 && B.fern === fern && dx * dx + dz * dz < weit * weit) {
      if (!hatDir || !B.hatDir || fx * B.fx + fz * B.fz > 0.95) return;
      if (fid && B._fid === fid) return;
    }
    B.x = auge[0]; B.z = auge[2]; B.fern = fern; B.fx = fx; B.fz = fz; B.hatDir = hatDir; B._fid = fid; B.raumX = undefined;   // Raumbaeume neu waehlen (60r3-raumbaum.js)
    let n = 0; const K = B.schl, fR = fern + 40, f2 = fR * fR;
    // Sichtkegel-Filter (~148 Grad vorwaerts + 25 m Rundum-Blase fuer Rueckspiegel/Reflexionen) VOR dichtMax -> ~2,5x dichterer sichtbarer Wald!
    const nahR = Math.max(46, (VF.frei && VF.frei.massstab > 0 ? 25 * VF.frei.massstab : 46));
    const nahR2 = nahR * nahR, cosMin2 = 0.275 * 0.275;
    // v2.0.37: 65536 statt 16384 -> sicher fuer >20.000 mehrreihige Eifelwald-Baeume auf der Nordschleife ohne Index-Ueberlauf.
    const gr = B.grid;
    if (gr) {
      const c0x = Math.max(0, Math.floor((B.x - fR - gr.x0) * gr.invW));
      const c1x = Math.min(gr.G - 1, Math.floor((B.x + fR - gr.x0) * gr.invW));
      const c0z = Math.max(0, Math.floor((B.z - fR - gr.z0) * gr.invH));
      const c1z = Math.min(gr.G - 1, Math.floor((B.z + fR - gr.z0) * gr.invH));
      for (let cz = c0z; cz <= c1z; cz++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const cell = gr.cells[cz * gr.G + cx];
          if (!cell) continue;
          for (let ci = 0; ci < cell.length; ci++) {
            const i = cell[ci];
            const x = B.D[i * 12] - B.x, z = B.D[i * 12 + 2] - B.z, d = x * x + z * z;
            if (d >= f2) continue;
            if (hatDir && d > nahR2) {
              const dot = x * fx + z * fz + 18;
              if (dot < 0 || dot * dot < cosMin2 * d) continue;
            }
            K[n++] = Math.floor(d) * 65536 + i;
          }
        }
      }
    } else {
      for (let i = 0; i < B.n; i++) {
        const x = B.D[i * 12] - B.x, z = B.D[i * 12 + 2] - B.z, d = x * x + z * z;
        if (d >= f2) continue;
        if (hatDir && d > nahR2) {
          const dot = x * fx + z * fz + 18;
          if (dot < 0 || dot * dot < cosMin2 * d) continue;
        }
        K[n++] = Math.floor(d) * 65536 + i;
      }
    }
    const istFlugS = !!(VF.frei && VF.frei.flugplatz), kleinB = vfU3Klein(gl);
    const dichtMax = B.n > 20000 ? (kleinB ? 2500 : (vfU3Leicht() ? 3200 : 5600)) : (B.n > 8000 ? (kleinB ? 1500 : (vfU3Leicht() ? 1850 : 3400)) : (B.n > 1500 ? (kleinB ? 1500 : (vfU3Leicht() ? 1850 : 3000)) : (istFlugS ? (kleinB ? 1200 : (vfU3Leicht() ? 2000 : 2800)) : (kleinB ? 1600 : VF_U3_NATUR.dicht))));
    const S = K.subarray(0, n).sort(), m = Math.min(n, dichtMax);
    for (let i = 0; i < m; i++) { const o = (S[i] % 65536) * 12; for (let j = 0; j < 12; j++) B.S[i * 12 + j] = B.D[o + j]; }
    B.zahl = m;
    gl.bindBuffer(gl.ARRAY_BUFFER, B.b); gl.bufferData(gl.ARRAY_BUFFER, B.S.subarray(0, m * 12), gl.DYNAMIC_DRAW);
  }
  // Programm einschalten: Kamera, Licht, Wind, Bild. R = Raumbaeume dieses Bildes oder null (dann bleiben alle Tafeln).
  function vfU3BaumEinsatz(gl, P, pv, auge, B, R, atlas, px, deck) {
    const u = P.u, taa = VF.taa && VF.taa.an && VF.hdrZiel;
    gl.useProgram(P.p);
    for (let i = 0; i < 16; i++) P.f16[i] = pv[i];
    gl.uniformMatrix4fv(u.m, false, P.f16); gl.uniform3f(u.auge, auge[0], auge[1], auge[2]);
    vfU3LichtSetzen(gl, u);
    gl.uniform1f(u.zeit, (typeof VF.frameZeitS === 'number' ? VF.frameZeitS : (performance.now() / 1000)) % 1000); if (u.fern) gl.uniform1f(u.fern, B.fern);
    if (R) gl.uniform4f(u.raum, R.u[0], R.u[1], R.u[2], R.u[3]); else gl.uniform4f(u.raum, 1, 2, 1, 0);
    if (u.atlasPx) gl.uniform2f(u.atlasPx, px[0], px[1]);
    gl.uniform1f(u.zitter, taa || deck ? 1 : 0); gl.uniform1f(u.bildNr, taa ? VF.taa.n : 0);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, vfU3Texturen(gl).rausch); if (u._ru !== 1) { gl.uniform1i(u.rausch, 1); u._ru = 1; }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, atlas); if (u._au !== 0) { gl.uniform1i(u.atlas, 0); u._au = 0; }
  }
  function vfU3BaeumeMalen(gl, pv, auge) {
    const N = VF.u3N, ext = gl.getExtension('ANGLE_instanced_arrays');
    if (!N || !N.atlas || !ext || N.stand !== 'fertig' || (!VF.flaeche && !vfU3RallyeFoto(VF.rallye) && !VF.autobahn)) return;
    const istEifelTon = vfIstNordschleife(), tonMode = istEifelTon ? 'eifel' : 'std';
    const tonDaten = () => new Float32Array([].concat(...(istEifelTon ? VF_U3_NATUR.tonEifel : VF_U3_NATUR.ton)));
    if (!N.P.baum) {
      try {
        const P = N.P.baum = vfU3BaumProg(gl), A = VF_U3_NATUR.arten, o = [], m = [];
        A.forEach((a) => { a.xy.forEach((q) => o.push((q[0] + 1) / 4096, (q[1] + 1) / 2048)); m.push((a.w - 2) / 4096, (a.h - 2) / 2048, a.halb); });
        gl.useProgram(P.p); gl.uniform2fv(P.u.orte, new Float32Array(o)); gl.uniform3fv(P.u.masse, new Float32Array(m)); gl.uniform3fv(P.u.toene, tonDaten()); gl.uniform4fv(P.u.hue, new Float32Array([].concat(...A.map((a) => a.huelle))));
        P._tonMode = tonMode;
        P.ecken = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, P.ecken); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 1, 2, 3].reduce((l, i) => l.concat([-1, i / 3, 1, i / 3]), [])), gl.STATIC_DRAW);
      } catch (e) { vfU3NaturAus(gl, e); return; }
    }
    const P = N.P.baum, B = vfU3BaeumeBereit(gl, N);
    if (!B.n) return;
    if (P._tonMode !== tonMode) { gl.useProgram(P.p); gl.uniform3fv(P.u.toene, tonDaten()); P._tonMode = tonMode; }
    vfU3BaeumeSortieren(gl, B, auge, VF.flaeche && VF.flaeche.terr ? 5200 : ((VF.frei && VF.frei.flugplatz) ? 4800 : (B.n > 8000 ? 2250 : (B.n > 1500 ? 2050 : VF_U3_NATUR.sicht))), pv);
    if (!B.zahl) return;
    let R = null;
    try {
      R = vfU3RaumWahl(gl, N, B, auge, pv);
      if (R && !N.P.raum) { const Q = N.P.raum = vfU3BaumProg(gl, true); gl.useProgram(Q.p); gl.uniform3fv(Q.u.toene, tonDaten()); Q._tonMode = tonMode; }
      else if (R && N.P.raum && N.P.raum._tonMode !== tonMode) { gl.useProgram(N.P.raum.p); gl.uniform3fv(N.P.raum.u.toene, tonDaten()); N.P.raum._tonMode = tonMode; }
    } catch (e) { R = N.raum = null; log('Virtuell: Raumbaeume aus: ' + String(e && e.message || e).slice(0, 200), 'warn'); }
    const deck = vfU3Deckung(gl, true), cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    if (R && R.n) { vfU3BaumEinsatz(gl, N.P.raum, pv, auge, B, R, R.t, R.px, deck); vfU3RaumMalen(gl, N, R, ext); }
    vfU3BaumEinsatz(gl, P, pv, auge, B, R, N.atlas, [4096, 2048], deck);
    const baumAnz = VF.spiegelPass ? Math.min(B.zahl, 420) : B.zahl;
    if (vfGl2VaoHolen(gl, B, P.p, () => {
      gl.bindBuffer(gl.ARRAY_BUFFER, P.ecken); gl.enableVertexAttribArray(P.a.e); gl.vertexAttribPointer(P.a.e, 2, gl.FLOAT, false, 8, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, B.b);
      ['i0', 'i1', 'i2'].forEach((n, i) => { const a = P.a[n]; if (!(a >= 0)) return; gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 48, i * 16); ext.vertexAttribDivisorANGLE(a, 1); });
    })) {
      ext.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 8, baumAnz);
      vfGl2VaoEnde(gl);
      if (deck) vfU3Deckung(gl, false);
    } else {
      gl.bindBuffer(gl.ARRAY_BUFFER, P.ecken); gl.enableVertexAttribArray(P.a.e); gl.vertexAttribPointer(P.a.e, 2, gl.FLOAT, false, 8, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, B.b);
      ['i0', 'i1', 'i2'].forEach((n, i) => { const a = P.a[n]; if (!(a >= 0)) return; gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 4, gl.FLOAT, false, 48, i * 16); ext.vertexAttribDivisorANGLE(a, 1); });
      ext.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 8, baumAnz);
      if (deck) vfU3Deckung(gl, false);
      ['i0', 'i1', 'i2'].forEach((n) => { const a = P.a[n]; if (!(a >= 0)) return; ext.vertexAttribDivisorANGLE(a, 0); gl.disableVertexAttribArray(a); });
      gl.disableVertexAttribArray(P.a.e);
    }
    if (cull) gl.enable(gl.CULL_FACE);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
  }

  // ---- Bodenkarte: Schatten der Baeume, Dunkel unter Kronen, Naehe zur Strecke ----
  // Eine Textur, links der nahe Ausschnitt, rechts der weite; neu gezeichnet nur, wenn die Kamera weitergezogen ist.
  const VF_U3_KARTE = { n: 1024, nah: 48, fern: 420, erde: 8 };
  function vfU3KarteProg(gl) {
    return vfU3Prog(gl, 'attribute vec4 a; attribute float t; uniform vec4 b; varying vec2 vu; varying float vt; void main(){ gl_Position = vec4((a.xy - b.xy) * b.zw * 2.0 - 1.0, 0.0, 1.0); vu = a.zw; vt = t; }',
      'varying vec2 vu; varying float vt; uniform sampler2D tx; uniform float plus; void main(){ float r = dot(vu, vu), k = exp(-r * 2.6) * (1.0 - smoothstep(0.7, 1.0, r));'
      + ' if (vt > 2.5) gl_FragColor = vec4(0.0, 0.0, 0.0, (vt - 3.0) * (1.0 - smoothstep(0.0, 1.0, r)) / (1.0 + 2.2 * r)); else if (plus > 0.5) gl_FragColor = vec4(0.0, 0.0, vt > 1.5 ? vu.x * vu.x : 0.75 * k, 1.0);'
      + ' else if (vt < 0.5) gl_FragColor = vec4(1.0 - 0.97 * texture2D(tx, vu).r, 1.0, 1.0, 1.0); else gl_FragColor = vec4(1.0, 1.0 - 0.62 * k, 1.0, 1.0); }');
  }
  function vfU3KarteTakt(gl, auge, f) {
    const N = VF.u3N;
    if (!N || N.stand !== 'fertig' || !N.sch || !(VF.rallye ? vfU3RallyeFoto(VF.rallye) : VF.autobahn ? true : VF.flaeche && VF.pts)) return;
    if (VF.rallye || VF.autobahn) vfU3BaeumeBereit(gl, N);   // neue Abschnitte: Schatten neu
    let K = VF.u3Karte;
    if (!K) {
      const n = vfU3Klein(gl) ? VF_U3_KARTE.n / 2 : VF_U3_KARTE.n, tex = vfU3Kachel(gl, n * 2, n, false), fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      K = VF.u3Karte = { tex, fb, n, P: vfU3KarteProg(gl), buf: gl.createBuffer(), b: [0, 0, 1, 1], w: [0, 0, 1, 1], nx: 1e9, nz: 1e9, wx: 1e9, wz: 1e9, fertig: false, rand: vfU3KarteRand(gl) };
      gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null);
    }
    const terr = VF.flaeche && VF.flaeche.terr, istFlugK = !!(VF.frei && VF.frei.flugplatz), istOwK = !!(VF.frei && VF.frei.openWorld), gross = terr ? 3 : (istFlugK ? 3.2 : (istOwK ? 2.8 : 1)), cx = auge[0] + f[0] * 26 * gross, cz = auge[2] + f[2] * 26 * gross, far = (a, b, d) => a * a + b * b > d * d;
    const nah = far(cx - K.nx, cz - K.nz, 10 * gross), weit = far(cx - K.wx, cz - K.wz, 70 * gross);
    if (!nah && !weit) return;
    const war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND), gl.isEnabled(gl.SCISSOR_TEST)];
    vfGl2VaoEnde(gl);
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, null);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, K.fb); gl.colorMask(true, true, true, true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.enable(gl.SCISSOR_TEST);
    if (weit) { K.wx = cx; K.wz = cz; vfU3KarteMalen(gl, N, K, 1, cx, cz, VF_U3_KARTE.fern * (terr ? 1.6 : (istFlugK ? 3.4 : (istOwK ? 1.9 : 1)))); }
    if (nah) { K.nx = cx; K.nz = cz; vfU3KarteMalen(gl, N, K, 0, cx, cz, VF_U3_KARTE.nah * gross); }
    gl.colorMask(true, true, true, true); gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
    if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE); if (war[2]) gl.enable(gl.BLEND); if (war[3]) gl.enable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null);
    K.fertig = true;
  }
  // Streifen beidseits der Bahn (1 an der Kante, 0 nach VF_U3_KARTE.erde bzw. 4.2 E auf echten Strecken): natuerliches Erd-Bankett an Kerbs & Armco.
  function vfU3KarteRand(gl) {
    const a = [], p = VF.rallye ? [] : VF.pts, m = VF.nrm, gel = !!VF.gel, hw0 = vfHalbW() + (gel ? TRACK_KERB_W - 0.25 : 0.2), w = gel ? 4.2 : VF_U3_KARTE.erde;
    const bucht = gel && VF.boxBucht && VF.boxBucht.b ? VF.boxBucht.b : null, gasse = gel && VF.tiles && (VF.tiles.find((x) => x && x.gasse) || {}).gasse;
    const st = p && p.length > 3000 ? 2 : 1;
    if (m && p && p.length > 2 && !(VF.flaeche && VF.flaeche.terr) && !(VF.frei && (VF.frei.flugplatz || VF.frei.mxCompound || VF.frei.openWorld))) for (let i = 0; i + st < p.length; i += st) for (const s of [1, -1]) {
      const hw = (k) => hw0 + (bucht && !gasse && s === VF_BOX_SEITE ? (bucht[k] || 0) : 0);
      const e = (k, d, u) => [p[k].x + m[k].x * d * s, p[k].y + m[k].y * d * s, u, 0, 2];
      const h0 = hw(i), h1 = hw(i + st);
      a.push(...e(i, h0, 1), ...e(i + st, h1, 1), ...e(i + st, h1 + w, 0), ...e(i, h0, 1), ...e(i + st, h1 + w, 0), ...e(i, h0 + w, 0));
    }
    const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    return { b, n: a.length / 5 };
  }
  function vfU3KarteMalen(gl, N, K, seite, cx, cz, h) {
    const A = VF_U3_NATUR.arten, P = K.P, b = [cx - h, cz - h, 0.5 / h, 0.5 / h], B = vfU3BaeumeBereit(gl, N);
    if (seite) K.w = b; else K.b = b;
    gl.viewport(seite * K.n, 0, K.n, K.n); gl.scissor(seite * K.n, 0, K.n, K.n);
    gl.clearColor(1, 1, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);   // Alpha: Streckenlicht (60k5-streckenlicht.js)
    let vBuf = K._vBuf || (K._vBuf = new Float32Array(90000)), vLen = 0;
    const q = (x0, z0, x1, z1, u0, v0, u1, v1, t) => {
      if (x1 < cx - h || x0 > cx + h || z1 < cz - h || z0 > cz + h) return;
      if (vLen + 30 > vBuf.length) { const nb = new Float32Array(vBuf.length * 2); nb.set(vBuf); vBuf = K._vBuf = nb; }
      vBuf[vLen++] = x0; vBuf[vLen++] = z0; vBuf[vLen++] = u0; vBuf[vLen++] = v0; vBuf[vLen++] = t;
      vBuf[vLen++] = x1; vBuf[vLen++] = z0; vBuf[vLen++] = u1; vBuf[vLen++] = v0; vBuf[vLen++] = t;
      vBuf[vLen++] = x1; vBuf[vLen++] = z1; vBuf[vLen++] = u1; vBuf[vLen++] = v1; vBuf[vLen++] = t;
      vBuf[vLen++] = x0; vBuf[vLen++] = z0; vBuf[vLen++] = u0; vBuf[vLen++] = v0; vBuf[vLen++] = t;
      vBuf[vLen++] = x1; vBuf[vLen++] = z1; vBuf[vLen++] = u1; vBuf[vLen++] = v1; vBuf[vLen++] = t;
      vBuf[vLen++] = x0; vBuf[vLen++] = z1; vBuf[vLen++] = u0; vBuf[vLen++] = v1; vBuf[vLen++] = t;
    };
    const emitTree = (t) => {
      if (Math.abs(t.x - cx) > h + t.h * 1.3 || Math.abs(t.z - cz) > h + t.h * 1.3) return;
      const a = A[t.art], k = a.kasten, u = (t.art % 4) * 0.25, w = Math.floor(t.art / 4) * 0.5, r = t.h * a.r * 1.15;
      q(t.x + k[0] * t.h, t.z + k[1] * t.h, t.x + k[2] * t.h, t.z + k[3] * t.h, u + 0.0078125, w + 0.015625, u + 0.2421875, w + 0.484375, 0);
      q(t.x - r, t.z - r, t.x + r, t.z + r, -1, -1, 1, 1, 1);
    };
    const gr = B.grid;
    if (gr) {
      const mH = h + B.hoch * 1.35;
      const c0x = Math.max(0, Math.floor((cx - mH - gr.x0) * gr.invW));
      const c1x = Math.min(gr.G - 1, Math.floor((cx + mH - gr.x0) * gr.invW));
      const c0z = Math.max(0, Math.floor((cz - mH - gr.z0) * gr.invH));
      const c1z = Math.min(gr.G - 1, Math.floor((cz + mH - gr.z0) * gr.invH));
      for (let cz0 = c0z; cz0 <= c1z; cz0++) for (let cx0 = c0x; cx0 <= c1x; cx0++) {
        const cell = gr.cells[cz0 * gr.G + cx0];
        if (!cell) continue;
        for (let ci = 0; ci < cell.length; ci++) emitTree(B.L[cell[ci]]);
      }
    } else {
      for (const t of B.L) emitTree(t);
    }
    // v2.0.38: Weiche Kontaktschatten unter den geparkten Speed-Dreams-Autos auf dem Flugplatz-Parkplatz (auch aus der Luft).
    if (VF.parkAutos) {
      for (const pa of VF.parkAutos) {
        if (!pa.modell) continue;
        if (Math.abs(pa.x - cx) > h + 30 || Math.abs(pa.y - cz) > h + 30) continue;
        q(pa.x - 11.5, pa.y - 21.5, pa.x + 11.5, pa.y + 21.5, -1, -1, 1, 1, 1);
      }
    }
    gl.useProgram(P.p); gl.uniform4f(P.u.b, b[0], b[1], b[2], b[3]);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, N.sch); if (P.u.tx) gl.uniform1i(P.u.tx, 0);
    gl.enable(gl.BLEND); gl.enableVertexAttribArray(P.a.a); gl.enableVertexAttribArray(P.a.t);
    const los = (buf, n) => { if (!n) return; gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.vertexAttribPointer(P.a.a, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribPointer(P.a.t, 1, gl.FLOAT, false, 20, 16); gl.drawArrays(gl.TRIANGLES, 0, n); };
    gl.bindBuffer(gl.ARRAY_BUFFER, K.buf); gl.bufferData(gl.ARRAY_BUFFER, vBuf.subarray(0, vLen), gl.DYNAMIC_DRAW);
    gl.uniform1f(P.u.plus, 0); gl.blendFunc(gl.ZERO, gl.SRC_COLOR); los(K.buf, vLen / 5);
    // Naehe zur Strecke und Boden unter den Kronen: aufaddiert, nur im Blaukanal.
    gl.colorMask(false, false, true, false); gl.uniform1f(P.u.plus, 1); gl.blendFunc(gl.ONE, gl.ONE); los(K.rand.b, K.rand.n);
    if (!seite || vLen < 60000) vfU3KarteKronen(gl, K, vBuf, vLen, los);
    { const sl = vfStrLichtKarte(cx, cz, h); if (sl.length) { gl.colorMask(false, false, false, true); gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ONE, gl.ONE); gl.bindBuffer(gl.ARRAY_BUFFER, K.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(sl), gl.DYNAMIC_DRAW); los(K.buf, sl.length / 5); } }
    gl.colorMask(true, true, true, true);
    gl.disableVertexAttribArray(P.a.a); gl.disableVertexAttribArray(P.a.t);
  }
  // Nur die runden Flecken unter den Kronen (Typ 1) noch einmal, fuer den Blaukanal.
  function vfU3KarteKronen(gl, K, vBuf, vLen, los) {
    let kBuf = K._kBuf || (K._kBuf = new Float32Array(45000)), kLen = 0;
    for (let i = 0; i < vLen; i += 5) if (vBuf[i + 4] === 1) {
      if (kLen + 5 > kBuf.length) { const nb = new Float32Array(kBuf.length * 2); nb.set(kBuf); kBuf = K._kBuf = nb; }
      kBuf[kLen++] = vBuf[i]; kBuf[kLen++] = vBuf[i + 1]; kBuf[kLen++] = vBuf[i + 2]; kBuf[kLen++] = vBuf[i + 3]; kBuf[kLen++] = 1;
    }
    if (!kLen) return;
    gl.bindBuffer(gl.ARRAY_BUFFER, K.buf); gl.bufferData(gl.ARRAY_BUFFER, kBuf.subarray(0, kLen), gl.DYNAMIC_DRAW); los(K.buf, kLen / 5);
  }

  // ---- Halme rund um die Kamera ----
  // Breite, niedrige Bueschel (vier Bilder aus je 150 Halmen, beim Start gemalt) in Zellen von 36 Einheiten: am Streckenrand kurz und dicht
  // wie gemaeht, in der Wiese hoeher und fleckig. Farbe, Erde und Schatten rechnet der Eckenshader je Bueschel aus derselben Formel wie der
  // Boden (wiese()), daher stehen sie nicht als Fremdkoerper darauf und kosten je Pixel nur einen Texturzugriff.
  // Zellen entstehen beim Naeherkommen (hoechstens zwei je Bild) und werden nach VF_U3_HALME.sicht Einheiten weggelassen.
  const VF_U3_HALME = { zelle: 12, sicht: 50, je: 1080, rand: 10 };
  function vfU3HalmeBacken(gl) {
    const P = vfU3Prog(gl, 'attribute vec4 a; attribute vec2 b; varying vec4 v; void main(){ gl_Position = vec4(a.xy * 2.0 - 1.0, 0.0, 1.0); v = vec4(a.zw, b); }',
      'varying vec4 v; void main(){ float t = v.x, s = v.y; gl_FragColor = vec4((0.16 + 0.84 * pow(t, 0.75)) * (1.0 - 0.26 * abs(s) - 0.10 * step(s, 0.0)) * v.w, v.z, t, 1.0); }');
    const rnd = vfZufall(515), a = [], W = 1024, H = 512;
    // Vier Bilder 512 x 256 (zwei mal zwei), Seitenverhaeltnis im Spiel etwa 4 : 1 (Halme entsprechend schmal gemalt).
    for (let k = 0; k < 4; k++) for (let i = 0; i < 96; i++) {
      const vorn = i / 96, x0 = 0.04 + rnd() * 0.92, rand = Math.min(1, Math.min(x0, 1 - x0) / 0.16), l = (0.34 + 0.62 * Math.pow(rnd(), 1.25)) * (0.45 + 0.55 * rand), nei = (rnd() - 0.5) * 0.16, br = 0.0052 + 0.0046 * rnd(), dreh = rnd(), hell = 0.60 + 0.40 * vorn + 0.12 * (rnd() - 0.5);
      const pt = (t) => [x0 + nei * (0.3 * t + 0.7 * t * t) * l, 0.008 + l * t * (1 - 1.2 * Math.abs(nei) * t)];
      const q = (p, s, t) => { const w = br * (1 - Math.pow(t, 1.8) * 0.92); a.push(((k & 1) + Math.max(0.004, Math.min(0.996, p[0] + s * w))) / 2, ((k >> 1) + Math.min(0.985, p[1])) / 2, t, s, dreh, hell); };
      for (let n = 0; n < 5; n++) { const t0 = n / 5, t1 = (n + 1) / 5, p0 = pt(t0), p1 = pt(t1); q(p0, -1, t0); q(p0, 1, t0); q(p1, 1, t1); q(p0, -1, t0); q(p1, 1, t1); q(p1, -1, t1); }
    }
    const t = vfU3Kachel(gl, W, H, false), fb = gl.createFramebuffer(), b = gl.createBuffer(), war = [gl.isEnabled(gl.DEPTH_TEST), gl.isEnabled(gl.CULL_FACE), gl.isEnabled(gl.BLEND)];
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); gl.viewport(0, 0, W, H);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.BLEND); gl.clearColor(0.55, 0.5, 0.5, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(P.p); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(P.a.a); gl.vertexAttribPointer(P.a.a, 4, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(P.a.b); gl.vertexAttribPointer(P.a.b, 2, gl.FLOAT, false, 24, 16);
    gl.drawArrays(gl.TRIANGLES, 0, a.length / 6); gl.disableVertexAttribArray(P.a.a); gl.disableVertexAttribArray(P.a.b);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(fb); gl.deleteBuffer(b); gl.deleteProgram(P.p);
    if (war[0]) gl.enable(gl.DEPTH_TEST); if (war[1]) gl.enable(gl.CULL_FACE); if (war[2]) gl.enable(gl.BLEND);
    return vfU3Fertig(gl, t, 1);
  }
  function vfU3HalmeProg(gl) {
    if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 2) throw new Error('keine Texturen im Eckenshader');
    const leicht = vfU3Leicht();
    return vfU3Prog(gl, 'attribute vec2 e; attribute vec4 i0; attribute vec4 i1; uniform mat4 m; uniform vec3 auge; uniform float zeit; uniform float sicht; uniform float nass; uniform sampler2D rausch;' + (vfGl2UboAktiv(gl) ? vfGl2LichtUboGlsl(gl) : ' uniform vec3 sonF; uniform vec3 himF; uniform vec3 uSonD_; uniform float uWind; #define SONNE uSonD_\n') + ' varying vec2 vt; varying vec3 vw; varying vec3 vf; varying vec3 vd; varying vec4 vk; varying vec3 vs;'
      + vfU3KarteGlsl(gl) + vfU3StrahlGlsl() + ((leicht || vfU3IstIgpu(gl)) ? VF_U3_WIESE_GLSL_L : VF_U3_WIESE_GLSL)
      + 'void main(){ vec2 c = auge.xz - i0.xz; float d = max(length(c), 0.001); c /= d; float h = i0.w * (1.0 - smoothstep(0.55, 1.0, d / sicht)); if (h < 0.01) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }'
      + ' vec2 r = normalize(vec2(c.y, -c.x) + c * (i1.z - 0.5) * 1.1); vec3 p = i0.xyz + vec3(r.x, 0.0, r.y) * (e.x * i1.y) + vec3(0.0, e.y * h, 0.0);'
      + ' float wSp = clamp(uWind, 0.55, 1.75); p.xz += vec2(sin(zeit * (1.1 + 0.28 * wSp) + i0.x * 0.11 + i0.z * 0.07), cos(zeit * (0.80 + 0.22 * wSp) + i0.x * 0.05)) * (e.y * e.y * h * 0.055 * wSp); gl_Position = m * vec4(p, 1.0); vw = p;'
      + ' vt = vec2(mod(i1.x, 2.0) + 0.5 + e.x * 0.497, floor(i1.x * 0.5) + e.y * 0.985 + 0.004) * 0.5;'
      + ' float er; vec3 k = karte(vec3(i0.x, 0.0, i0.z), 0.0), to = wiese(i0.xz, k.b, er); to = mix(to, vec3(to.g) * vec3(1.16, 1.06, 0.56), clamp(0.46 * er + 0.20 * i1.w, 0.0, 1.0)); to *= mix(1.0, 0.62, nass) * (0.88 + 0.24 * fract(i1.w * 7.0));'
      + ' vec3 bl = normalize(p - auge); float gegen = pow(max(dot(bl, SONNE), 0.0), 2.0), fl = pow(1.0 - max(-bl.y, 0.0), 4.0); to = mix(to, vec3(to.g) * vec3(0.92, 0.98, 0.60), 0.20 * fl);'
      + ' vf = to; vd = to * vec3(1.22, 1.32, 0.48) * sonF * (gegen * k.r * 0.42); vk = vec4(k.r, k.g, clamp(1.25 - 0.80 * er, 0.0, 1.0), i1.w); vs = strahl(vec3(i0.x, i0.y + 0.1, i0.z), vec3(0.0, 1.0, 0.0), 0.75)' + vfStrLichtGlsl() + '; }',
      'varying vec2 vt; varying vec3 vw; varying vec3 vf; varying vec3 vd; varying vec4 vk; varying vec3 vs; uniform vec3 auge; uniform sampler2D halme; uniform float zitter; uniform float bildNr;' + vfU3Glsl(gl)
      + 'void main(){ vec4 a = texture2D(halme, vt, -0.7); float al = clamp((a.a - 0.40) / max(fwidth(a.a) * 1.1, 0.10) + 0.5, 0.0, 1.0) * vk.z;'
      + (leicht ? ' if (al <= mix(0.5, 0.10, zitter)) discard;' : ' if (al <= mix(0.5, fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * bildNr, vec2(0.06711056, 0.00583715)))) * 0.98 + 0.01, zitter)) discard;')
      + ' vec3 r = vw - auge; float w = length(r); r /= w; vec3 g = mix(vf, vec3(vf.g) * vec3(1.24, 1.16, 0.62), smoothstep(0.76, 0.96, a.g)) * mix(0.62, 1.38, a.r);'
      + ' vec3 c = g * (sonF * (vk.x * (0.76 + 0.34 * a.b)) + himF * (vk.y * (0.56 + 0.64 * a.b)) + sonF.g * 0.04 + vs * (0.45 + 0.65 * a.b)) + vd * (a.b * 1.35);'
      + ' gl_FragColor = vec4(raus(dunst(c, r, w)), ' + (leicht ? 'mix(1.0, al, zitter)' : '1.0') + '); }', '#extension GL_OES_standard_derivatives : enable' + String.fromCharCode(10));
  }
  function vfU3HalmeSicht() {
    const L = VF_U3_L[vfU3Stufe()];
    const s = L.sicht === undefined ? VF_U3_HALME.sicht : L.sicht;
    const istOw = typeof vfOwAktiv === 'function' && vfOwAktiv();
    if (istOw) return s ? Math.min(s, (!vfU3Leicht() && vfU3IstIgpu(VF.gl)) ? 26 : 36) : 0;
    return (s && !vfU3Leicht() && vfU3IstIgpu(VF.gl)) ? Math.min(s, 34) : s;
  }
  function vfU3HalmeAn() {
    const F = VF.flaeche;
    const istOw = typeof vfOwAktiv === 'function' && vfOwAktiv();
    return !!(vfU3HalmeSicht() && F && (istOw || (F.art && F.art.art === 'rasen' && F.art.id !== 'teppich')) && !F.terr && !VF.umwPass && !VF.spiegelPass && !(VF.frei && (VF.frei.flugplatz || VF.frei.matteUeber > 0)));
  }
  // Eine Zelle: Orte aus acht festen Mustern (gespiegelt, gedreht), nie auf Bahn, Randstein, Boxenbucht oder befestigtem Boden. Abstand zur
  // Bahn und Rauschen stehen auf einem Gitter aus 7 x 7 Punkten und laufen dazwischen gerade: eine Zelle kostet damit unter einer halben
  // statt fuenf Millisekunden Rechenzeit, sonst ruckelte es beim Fahren auf langsamen Geraeten.
  const VF_U3_HZ = { g: 7, d: new Float32Array(49), q: new Int32Array(49), f: new Float32Array(49), muster: [], aus: new Float32Array(VF_U3_HALME.je * 8) };
  function vfU3HalmMuster(k) {
    const M = VF_U3_HZ.muster; if (M[k]) return M[k];
    const rnd = vfZufall(4711 + k * 977), f = new Float32Array(VF_U3_HALME.je * 7); for (let i = 0; i < f.length; i++) f[i] = rnd();
    return (M[k] = f);
  }
  function vfU3HalmZelle(gl, N, i, j) {
    const Z = VF_U3_HALME.zelle, H = VF_U3_HZ, g = H.g, D = H.aus, zw = vfZufall(((i * 73856093) ^ (j * 19349663)) & 0x7fffffff), M = vfU3HalmMuster(Math.floor(zw() * 7.999)), sx = zw() < 0.5, sz = zw() < 0.5, dreh = zw() < 0.5;
    const istOw = typeof vfOwAktiv === 'function' && vfOwAktiv() && typeof vfOwBoden === 'function';
    if (istOw) {
      // Schneller 9-Punkt-Zelltest: ueberspringt Wasser, Strassen, Straende, Staedte und roten Lehm in Mikrosekunden.
      let hatWiese = false;
      for (let sy = 0; sy <= 2 && !hatWiese; sy++) for (let sx0 = 0; sx0 <= 2 && !hatWiese; sx0++) {
        const b0 = vfOwBoden((i + sx0 * 0.5) * Z, (j + sy * 0.5) * Z);
        if (b0 && (b0.mat === 1 || b0.mat === 2) && !b0.onRoad && !b0.inWater && b0.zM >= 0.05) hatWiese = true;
      }
      if (!hatWiese) return { i, j, n: 0, b: null, y: 0, y0: 0, y1: 0, bild: 0 };
    }
    const ab = istOw ? null : (N.bahnAb || (N.bahnAb = vfU3Bahnabstand())), rand = vfHalbW() + TRACK_KERB_W, bucht = istOw ? null : (VF.boxBucht && VF.boxBucht.b), gel = !istOw && !!VF.gel, gras = !istOw && !!(VF.frei && VF.frei.raster), kb = !istOw && !gras && VF.flaeche.u3Kies && VF.flaeche.u3Kies.pu ? VF.flaeche.u3Kies.breite : null;
    const n = Math.round(VF_U3_HALME.je * (vfU3Mobil() ? 0.3 : (!vfU3Leicht() && vfU3IstIgpu(gl)) ? 0.55 : (VF_U3_L[vfU3Stufe()].je || 1)) * (istOw ? 0.44 : 1));
    const weit = istOw ? true : (ab((i + 0.5) * Z, (j + 0.5) * Z) > Z + rand + 12);
    for (let v = 0, k = 0; v < g; v++) for (let u = 0; u < g; u++, k++) {
      const x = (i + u / (g - 1)) * Z, z = (j + v / (g - 1)) * Z;
      if (weit) { H.d[k] = 99; H.q[k] = -1; } else { H.d[k] = ab(x, z) - rand; H.q[k] = ab.idx; }
      H.f[k] = vfU3Feld(x / 15, z / 15, 3) * 0.7 + vfU3Feld(x / 5, z / 5, 8) * 0.3;
    }
    let m = 0, yMin = 1e9, yMax = -1e9;
    for (let k = 0, o = 0; k < n; k++, o += 7) {
      let u = M[o], v = M[o + 1]; if (dreh) { const t = u; u = v; v = t; } if (sx) u = 1 - u; if (sz) v = 1 - v;
      const gu = u * (g - 1), gv = v * (g - 1), a = Math.min(g - 2, gu | 0), b = Math.min(g - 2, gv | 0), fu = gu - a, fv = gv - b, e = b * g + a, w0 = (1 - fu) * (1 - fv), w1 = fu * (1 - fv), w2 = (1 - fu) * fv, w3 = fu * fv;
      const d = weit ? 99 : H.d[e] * w0 + H.d[e + 1] * w1 + H.d[e + g] * w2 + H.d[e + g + 1] * w3, r0 = M[o + 2], r1 = M[o + 3];
      if (d < 0.12 + 0.2 * r1) continue;
      const x = (i + u) * Z, z = (j + v) * Z, q = weit ? -1 : H.q[e + (fu > 0.5 ? 1 : 0) + (fv > 0.5 ? g : 0)];
      if (kb && q >= 0 && d < 12) { const w = kb[q]; if (w !== 0 && d < Math.abs(w) + 0.1 - 0.5 * r0 && ((x - VF.pts[q].x) * VF.nrm[q].x + (z - VF.pts[q].y) * VF.nrm[q].y) * w > 0) continue; }
      if (bucht && q >= 0 && d < 40 && bucht[q] > 0 && d < bucht[q] + 1) continue;
      const f = H.f[e] * w0 + H.f[e + 1] * w1 + H.f[e + g] * w2 + H.f[e + g + 1] * w3, wild = Math.max(0, Math.min(1, (d - VF_U3_HALME.rand) / 14)) * Math.max(0, Math.min(1, (f - 0.42) * 3.2));
      let h = 0.11 + 0.12 * r1, br = 0.30 + 0.18 * M[o + 5], y = -0.05;
      if (wild > 0) { h += wild * (0.06 + 0.16 * r1); br *= 1 + wild * 0.4; }
      if (istOw) {
        const ob = vfOwBoden(x, z);
        // Strikte Maskierung auf Mittelmeer-Wiese (mat 1) & Pinienwaldboden (mat 2) + 1.6 m Randabstand zu Strassen/Felsen!
        if (!ob || (ob.mat !== 1 && ob.mat !== 2) || ob.onRoad || ob.inWater || ob.zM < 0.25) continue;
        const slope = Math.hypot(ob.nx || 0, ob.nz || 0);
        if (slope > 0.40) continue;
        const padW = 2.8;
        if (vfOwBoden(x + padW, z).onRoad || vfOwBoden(x - padW, z).onRoad || vfOwBoden(x, z + padW).onRoad || vfOwBoden(x, z - padW).onRoad) continue;
        y = ob.z - 0.02;
        h *= ob.mat === 2 ? 0.86 : 1.04;
        br *= 0.72;
      } else {
        if (gras && !vfRasterRasenAn(x, z)) continue;   // Gravel Park: kein Gras auf der Matte
        if (gras && VF.frei.relief) y = vfGpReliefH(x, z) - 0.05;
        if (gel) { if (vfGelBelag(x, z) !== 0) continue; y = vfGelG(x, z) - 0.05; h *= 1.38; br *= 1.08; }
      }
      const py = y - 0.01;
      if (py < yMin) yMin = py;
      if (py + h > yMax) yMax = py + h;
      D[m] = x; D[m + 1] = py; D[m + 2] = z; D[m + 3] = h; D[m + 4] = Math.min(3, Math.floor(M[o + 4] * 4)); D[m + 5] = br; D[m + 6] = M[o + 6]; D[m + 7] = r0; m += 8;
    }
    const Q = { i, j, n: m / 8, b: null, y: m ? D[1] : 0, y0: m ? yMin - 1.5 : 0, y1: m ? yMax + 2.5 : 0, bild: 0 };
    if (m) { Q.b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, Q.b); gl.bufferData(gl.ARRAY_BUFFER, D.subarray(0, m), gl.STATIC_DRAW); }
    return Q;
  }
  function vfU3HalmeMalen(gl, pv, auge) {
    const N = VF.u3N, ext = gl.getExtension('ANGLE_instanced_arrays');
    if (!N || N.stand !== 'fertig' || !ext || !vfU3HalmeAn()) return;
    if (!N.halme) { try { N.halme = { tex: vfU3OhneSchere(gl, () => vfU3HalmeBacken(gl)), P: vfU3HalmeProg(gl), Z: new Map(), e: gl.createBuffer(), bild: 0 }; gl.bindBuffer(gl.ARRAY_BUFFER, N.halme.e); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, 0, 1, 0, -1, 1, 1, 1]), gl.STATIC_DRAW); gl.bindFramebuffer(gl.FRAMEBUFFER, VF.zielFb || null); } catch (e) { N.halme = { aus: true }; log('Virtuell: Halme aus: ' + e.message, 'warn'); } return; }
    const G = N.halme; if (G.aus) return;
    const Z = VF_U3_HALME.zelle, S = vfU3HalmeSicht(), ci = Math.floor(auge[0] / Z), cj = Math.floor(auge[2] / Z), R = Math.ceil(S / Z), L = []; let neu = 0; G.bild++;
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const dx = Math.max(i * Z - auge[0], 0, auge[0] - (i + 1) * Z), dz = Math.max(j * Z - auge[2], 0, auge[2] - (j + 1) * Z), d = Math.hypot(dx, dz);
      if (d < S) L.push([d, i, j]);
    }
    const istOwM = typeof vfOwAktiv === 'function' && vfOwAktiv();
    L.sort((a, b) => a[0] - b[0]); const jeBild = istOwM ? (G.bild < 2 ? 6 : 2) : (G.bild < 3 || G.fehlt > 16 ? 24 : 2); G.fehlt = 0;
    const P = G.P, u = P.u, eb = vfFrustumEbenen(pv, G.eb || (G.eb = new Float32Array(24))); let an = false;
    for (const [d, i, j] of L) {
      const key = (i + 32768) * 65536 + j + 32768; let Q = G.Z.get(key);
      if (!Q) { if (neu >= jeBild) { G.fehlt++; continue; } neu++; Q = vfU3HalmZelle(gl, N, i, j); G.Z.set(key, Q); }
      Q.bild = G.bild;
      if (!Q.n || !vfBoxImFrustum(eb, [i * Z, Q.y0 !== undefined ? Q.y0 : Q.y - 6, j * Z, (i + 1) * Z, Q.y1 !== undefined ? Q.y1 : Q.y + 8, (j + 1) * Z])) continue;
      if (!an) {
        an = true;
        gl.useProgram(P.p); for (let q = 0; q < 16; q++) P.f16[q] = pv[q];
        gl.uniformMatrix4fv(u.m, false, P.f16); gl.uniform3f(u.auge, auge[0], auge[1], auge[2]); vfU3LichtSetzen(gl, u); vfU3WieseSetzen(gl, u, VF_U3_RASEN[istOwM ? 'mediterran' : (vfIstNordschleife() ? 'eifel' : (VF.flaeche && VF.flaeche.art ? VF.flaeche.art.id : 'rasen'))] || VF_U3_RASEN.rasen);
        const taa = VF.taa && VF.taa.an && VF.hdrZiel; G.deck = vfU3Deckung(gl, true); gl.uniform1f(u.zitter, taa || G.deck ? 1 : 0); gl.uniform1f(u.bildNr, taa ? VF.taa.n : 0); gl.uniform1f(u.zeit, (performance.now() / 1000) % 1000); gl.uniform1f(u.sicht, S); gl.uniform1f(u.nass, vfRegenStaerke());
        vfU3KarteBinden(gl, u, 3); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, vfU3Texturen(gl).rausch); if (u.rausch) gl.uniform1i(u.rausch, 2); if (u.wies) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, vfU3Texturen(gl).wies); gl.uniform1i(u.wies, 4); } gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, G.tex); gl.uniform1i(u.halme, 0);
        G.cull = gl.isEnabled(gl.CULL_FACE); if (G.cull) gl.disable(gl.CULL_FACE);
        if (!vfGlIst2(gl)) {
          gl.bindBuffer(gl.ARRAY_BUFFER, G.e); gl.enableVertexAttribArray(P.a.e); gl.vertexAttribPointer(P.a.e, 2, gl.FLOAT, false, 8, 0);
          for (const n of ['i0', 'i1']) { gl.enableVertexAttribArray(P.a[n]); ext.vertexAttribDivisorANGLE(P.a[n], 1); }
        }
      }
      const anz = Math.max(1, Math.round(Q.n * Math.max(0.14, Math.min(1, 1.12 - d / S * 1.5))));
      if (vfGl2VaoHolen(gl, Q, P.p, () => {
        gl.bindBuffer(gl.ARRAY_BUFFER, G.e); gl.enableVertexAttribArray(P.a.e); gl.vertexAttribPointer(P.a.e, 2, gl.FLOAT, false, 8, 0);
        gl.bindBuffer(gl.ARRAY_BUFFER, Q.b);
        gl.enableVertexAttribArray(P.a.i0); gl.vertexAttribPointer(P.a.i0, 4, gl.FLOAT, false, 32, 0); ext.vertexAttribDivisorANGLE(P.a.i0, 1);
        gl.enableVertexAttribArray(P.a.i1); gl.vertexAttribPointer(P.a.i1, 4, gl.FLOAT, false, 32, 16); ext.vertexAttribDivisorANGLE(P.a.i1, 1);
      })) {
        ext.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, anz);
      } else {
        gl.bindBuffer(gl.ARRAY_BUFFER, Q.b); gl.vertexAttribPointer(P.a.i0, 4, gl.FLOAT, false, 32, 0); gl.vertexAttribPointer(P.a.i1, 4, gl.FLOAT, false, 32, 16);
        ext.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, anz);
      }
    }
    if (an) {
      if (vfGlIst2(gl)) vfGl2VaoEnde(gl);
      else {
        for (const n of ['i0', 'i1']) { ext.vertexAttribDivisorANGLE(P.a[n], 0); gl.disableVertexAttribArray(P.a[n]); }
        gl.disableVertexAttribArray(P.a.e);
      }
      if (G.cull) gl.enable(gl.CULL_FACE); if (G.deck) vfU3Deckung(gl, false);
      for (const e of [4, 3, 2]) { gl.activeTexture(gl.TEXTURE0 + e); gl.bindTexture(gl.TEXTURE_2D, null); } gl.activeTexture(gl.TEXTURE0);
    }
    if (G.Z.size > 420) for (const [k, Q] of G.Z) if (Q.bild < G.bild - 600) { vfGl2VaoWeg(gl, Q); if (Q.b) gl.deleteBuffer(Q.b); G.Z.delete(k); }
  }
