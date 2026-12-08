  // ===== v1.8.78: kleinere App (APK unter 50 MB) ===================================================================
  // BESTELLT: "the new app is over 100mb big ... Can you not simplify it? Should be less than 50 mb ideally".
  // Werkzeuge (alle in tools/): modell_klein.py (gt3, amggt, caravelle: volle Fassung 2,0 / 0,5 / 1,7 Mio. -> 0,25-0,28 Mio.
  // Dreiecke, leichte Fassungen 60-75 Tsd.), bin_kompakt.py (leichte Fassungen im Eckenformat k16, vfBinEntpacken),
  // bilder_klein.py (Auto-Texturen PNG -> WebP, JPG und Hintergruende neu kodiert), audio_klein.py (Sprachansagen mit
  // Vorbis-Qualitaet 0, Motorschleifen mit gleicher Laenge und
  // Naht, Puffer per tonSchleifeKuerzen auf die genaue Laenge), apk_www.py (keine volle Fassung mit leichter in der APK).
  stAdd('Klein v1.8.78: Automodelle verkleinert, leichte Fassungen kompakt (k16), Texturen als WebP da, Motorschleifen genau lang', async () => {
    if (location.protocol === 'file:') return { skip: true, mass: 'file://, der Browser verbietet das Laden' };
    const f = [], mass = [];
    const hol = async (u, art) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(u + ' ' + r.status); return art === 'bin' ? r.arrayBuffer() : r.json(); };
    // 1. Entpacken: ein kuenstliches k16-Modell mit bekannten Werten
    try {
      const n = 2, buf = new ArrayBuffer(n * 14 + 6), P = new Int16Array(buf, 0, 6), N = new Int8Array(buf, 12, 8), U = new Int16Array(buf, 20, 4), I = new Uint16Array(buf, 28, 3);
      P.set([0, 100, -100, 32767, -32767, 1]); N.set([127, 0, 0, 0, 0, -127, 0, 0]); U.set([0, 10, -20, 30]); I.set([0, 1, 1]);
      const g = { format: 'k16', ecken: n, indizes: 3, indexAb: 28, quant: { pos: [1, 2, 3, 0.01, 0.02, 0.03], uv: [0.5, 0.5, 0.001, 0.002] } };
      const e = vfBinEntpacken(g, buf), E = e.ecken, nah = (a, b) => Math.abs(a - b) < 1e-4 * Math.max(1, Math.abs(b));
      if (!(E.length === 16 && nah(E[0], 1) && nah(E[1], 4) && nah(E[2], 0) && nah(E[3], 1) && nah(E[12], -1) && nah(E[8], 1 + 327.67) && nah(E[6], 0.5) && nah(E[7], 0.52) && nah(E[14], 0.48) && nah(E[15], 0.56))) f.push('k16 falsch entpackt ' + Array.from(E).map((x) => x.toFixed(3)).join(','));
      if (e.indizes.length !== 3 || e.indizes[1] !== 1) f.push('k16 Indizes');
      // ohne Merker bleibt float32
      const fb = new ArrayBuffer(32 + 6); new Float32Array(fb, 0, 8).set([1, 2, 3, 0, 1, 0, 0.25, 0.75]);
      const e2 = vfBinEntpacken({ ecken: 1, indizes: 3, indexAb: 32 }, fb);
      if (!(e2.ecken.length === 8 && e2.ecken[6] === 0.25 && e2.ecken[2] === 3)) f.push('float32 nicht durchgereicht');
    } catch (e) { f.push('Entpacken: ' + String(e && e.message || e).slice(0, 120)); }
    // 2. Die drei grossen Autos: Dreieckszahlen, Dateilaengen, Teile und Abmessungen der leichten = der vollen Fassung
    for (const a of ['gt3', 'amggt', 'caravelle', 'spider']) {
      try {
        const O = vfModellPfad(a), A = await hol(O + 'auto.json'), L = await hol(O + 'auto_perf.json');
        const B = await hol(O + 'auto.bin', 'bin'), Bl = await hol(O + 'auto_perf.bin', 'bin');
        const dv = A.indizes / 3, dl = L.indizes / 3;
        if (a !== 'spider' && !(dv <= 320000 && dv >= 150000)) f.push(a + ' voll ' + dv + ' Dreiecke');
        if (!(dl <= 90000 && dl >= 30000)) f.push(a + ' leicht ' + dl + ' Dreiecke');
        if (L.format !== 'k16') f.push(a + ' leicht nicht kompakt');
        if (B.byteLength !== A.indexAb + A.indizes * 2 || Bl.byteLength !== L.indexAb + L.indizes * 2) f.push(a + ' Dateilaenge');
        const box = (g, bin) => {
          const { ecken: E, indizes: I } = vfBinEntpacken(g, bin), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
          for (const t of g.teile) {
            if (t.ecken > 65535 || t.index0 + t.indizes > g.indizes || t.ecke0 + t.ecken > g.ecken) throw new Error(t.name + ' ausserhalb');
            for (let i = t.index0; i < t.index0 + t.indizes; i++) if (I[i] >= t.ecken) throw new Error(t.name + ' Index ' + I[i]);
          }
          for (let i = 0; i < g.ecken; i++) for (let k = 0; k < 3; k++) { const v = E[i * 8 + k]; if (!isFinite(v)) throw new Error('NaN'); lo[k] = Math.min(lo[k], v); hi[k] = Math.max(hi[k], v); }
          return hi.map((h, k) => h - lo[k]);
        };
        const gv = box(A, B), gl2 = box(L, Bl);
        if (gv.some((x, k) => Math.abs(x - gl2[k]) > 0.03 * Math.max(...gv))) f.push(a + ' Abmessungen voll ' + gv.map((x) => x.toFixed(2)) + ' / leicht ' + gl2.map((x) => x.toFixed(2)));
        for (const g of [A, L]) {
          if (!g.teile.some((t) => t.rolle === 'karosserie') || !g.teile.some((t) => t.gruppe === 'rad' && t.achse === 'vorn') || !g.teile.some((t) => t.gruppe === 'rad' && t.achse === 'hinten')) f.push(a + ' Teile fehlen');
        }
        mass.push(a + ' ' + Math.round(dv / 1000) + 'k/' + Math.round(dl / 1000) + 'k');
      } catch (e) { f.push(a + ': ' + String(e && e.message || e).slice(0, 120)); }
    }
    // 3. Jede Textur, die ein Auto nennt, ist da; WebP laedt mit voller Groesse
    let nTex = 0;
    for (const a of Object.keys(VF_MODELL_PFADE)) {
      try {
        const O = VF_MODELL_PFADE[a], A = await hol(O + 'auto.json');
        const namen = new Set(), sammle = (x) => { if (typeof x === 'string' && /\.(png|jpe?g|webp)$/i.test(x)) namen.add(x); else if (x && typeof x === 'object') Object.entries(x).forEach(([k, v]) => { sammle(k); sammle(v); }); };
        sammle(A);
        if (A.perf) sammle(await hol(O + A.perf + '.json'));
        for (const d of namen) { const r = await fetch(O + d, { method: 'HEAD', cache: 'no-store' }); nTex++; if (!r.ok) f.push(a + '/' + d + ' fehlt'); }
      } catch (e) { f.push(a + ': ' + String(e && e.message || e).slice(0, 100)); }
    }
    try {
      const b = await new Promise((ok, nein) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => nein(new Error('WebP laedt nicht')); im.src = 'img/autos/archerr9/ls1-archer-r9-taiyaki.webp'; });
      if (b.naturalWidth !== 1024 || b.naturalHeight !== 1024) f.push('WebP ' + b.naturalWidth + 'x' + b.naturalHeight);
    } catch (e) { f.push(e.message); }
    // 4. Motorschleifen: jede hat in loops.json ihre genaue Laenge ("samples"/"rate", tools/audio_klein.py). Chrome haengt
    // beim Dekodieren den ganzen letzten Vorbis-Block an (schon vor v1.8.78: capri_zakspeed_idle 44 416 statt 44 100);
    // tonSchleifeKuerzen schneidet genau auf "samples". Sprachansagen dekodierbar.
    try {
      const L = await hol('audio/loops.json'), C = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const alle = Object.values(L).flatMap((e) => Object.values(e.loops || {}));
      const ohne = alle.filter((x) => !(x.samples > 0 && x.rate > 0));
      if (ohne.length) f.push(ohne.length + ' Schleifen ohne samples, z. B. ' + ohne[0].file);
      for (const p of alle.filter((x, i) => i % 40 === 0).concat([{ file: 'zahl_minute_de.ogg' }, { file: 'tutorial_abschluss_de.ogg' }])) {
        const ctx = new C(1, 22050, 22050), roh = await ctx.decodeAudioData(await hol('audio/' + p.file, 'bin'));
        if (!(roh.length > 2000)) f.push(p.file + ' leer');
        if (!p.samples) continue;
        const buf = tonSchleifeKuerzen(roh, p, ctx);
        if (buf.length !== Math.round(p.samples * 22050 / p.rate)) f.push(p.file + ' ' + buf.length + ' statt ' + p.samples + ' Samples');
        const a = roh.getChannelData(0), b = buf.getChannelData(0);
        if (b[0] !== a[0] || b[b.length - 1] !== a[b.length - 1]) f.push(p.file + ' Anfang verschoben');
      }
      const leer = tonSchleifeKuerzen(null, { samples: 5 });
      if (leer !== null) f.push('Kuerzen ohne Puffer');
    } catch (e) { f.push('Klang: ' + String(e && e.message || e).slice(0, 120)); }
    return { ok: !f.length, mass: f.length ? f.join(' | ') : mass.join(', ') + '; ' + nTex + ' Texturen da, WebP 1024 px, Schleifen genau lang' };
  });
