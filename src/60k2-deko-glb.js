  // ==================================================================================================
  // DEKO-GLB-LADER (v1.8.13, WIP)
  // ==================================================================================================
  // BESTELLT: "Build in the Shell petrol pump (attached file)." Die Datei kommt von einem Mitentwickler und folgt dem
  // vereinbarten Deko-GLB-Format (HANDOVER 4.6): glTF 2.0 Binary, Einheit Meter, x quer, y oben, z laengs, Nullpunkt = Mitte der
  // Grundflaeche am Boden, Farben als LINEARE baseColorFactor je Material (keine Texturen, keine Normalen), Stosskasten im
  // extras des Knotens unter "kollision" ([{ x, z, y0, sx, sy, sz }] in Metern).
  // Gewaehlt: Laden zur Laufzeit statt Umwandeln im Build. Gruende: die Datei ist mit 85 KB kleiner als die fertigen Puffer
  // (rund 660 KB), neue Deko-Dateien des Mitentwicklers brauchen kein Werkzeug, und der Stosskasten steht dort, wo er
  // gepflegt wird (in der Datei selbst). Ergebnis hat dieselbe Gestalt wie vfKbaumDaten (60d), also zeichnet der vorhandene
  // Modell-Zeichner (vfKbaumMalen) es ohne eigenen Pfad. Massstab: DEKO_M (1,86 Bahneinheiten je Meter) wie alle Deko.
  const DEKO_GLB = {
    // Datei je Modell-Kennung; mass = Rueckfall (Meter), solange die Datei noch nicht geladen ist (Werte der mitgelieferten Datei).
    tanksaeule: { pfad: 'img/deko/tanksaeule/tanksaeule.glb', mass: { breite: 2.624, hoehe: 9.219, tiefe: 2.624 },
      kollision: [{ x: 0, z: 0, y0: 0, sx: 2.624, sy: 9.219, sz: 2.624 }], geladen: null, lauf: null },
  };
  function dekoLinearZuSrgb(c) { return c <= 0.0031308 ? 12.92 * c : 1.055 * Math.pow(c, 1 / 2.4) - 0.055; }
  // GLB-Bytes -> { titel, einheit, abm: [x, y, z] (m), kollision: [..], mats: [{ name, lin: [r, g, b], srgb: [0..255 x3] }],
  // teile: [{ mat, pos: Float32Array, idx: Uint32Array }] }. Wirft bei Formfehlern; fuehrt nichts aus der Datei aus.
  function dekoGlbLesen(buf) {
    const dv = new DataView(buf);
    if (buf.byteLength < 20 || dv.getUint32(0, true) !== 0x46546C67 || dv.getUint32(4, true) !== 2) throw new Error('kein GLB 2.0');
    let off = 12, J = null, BIN = null;
    while (off + 8 <= buf.byteLength) {
      const n = dv.getUint32(off, true), t = dv.getUint32(off + 4, true);
      if (t === 0x4E4F534A) J = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, off + 8, n)));
      else if (t === 0x004E4942 && !BIN) BIN = off + 8;
      off += 8 + n;   // Bloecke sind in GLB schon auf 4 Byte aufgefuellt
    }
    if (!J || BIN === null) throw new Error('JSON oder BIN fehlt');
    const lies = (ai) => {
      const A = J.accessors[ai], V = J.bufferViews[A.bufferView], n = A.count;
      const komp = { 'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4 }[A.type], gr = { 5126: 4, 5123: 2, 5125: 4, 5121: 1 }[A.componentType];
      if (!komp || !gr) throw new Error('Accessor ' + ai);
      const start = BIN + (V.byteOffset || 0) + (A.byteOffset || 0), st = V.byteStride || komp * gr;
      const out = A.componentType === 5126 ? new Float32Array(n * komp) : new Uint32Array(n * komp);
      for (let i = 0; i < n; i++) for (let k = 0; k < komp; k++) {
        const p = start + i * st + k * gr;
        out[i * komp + k] = A.componentType === 5126 ? dv.getFloat32(p, true) : gr === 4 ? dv.getUint32(p, true) : gr === 2 ? dv.getUint16(p, true) : dv.getUint8(p);
      }
      return out;
    };
    const mats = (J.materials || []).map((m, i) => {
      const f = (m.pbrMetallicRoughness && m.pbrMetallicRoughness.baseColorFactor) || [0.8, 0.8, 0.8, 1];
      return { name: m.name || ('mat' + i), lin: [f[0], f[1], f[2]], srgb: [f[0], f[1], f[2]].map((c) => Math.round(255 * Math.max(0, Math.min(1, dekoLinearZuSrgb(c))))) };
    });
    const teile = [];
    let kn = null;
    for (const nd of (J.nodes || [])) {
      if (nd.extras && !kn) kn = nd.extras;
      if (nd.mesh === undefined) continue;
      for (const P of J.meshes[nd.mesh].primitives) {
        if ((P.mode === undefined ? 4 : P.mode) !== 4 || P.attributes.POSITION === undefined || P.indices === undefined) continue;
        teile.push({ mat: P.material === undefined ? 0 : P.material, pos: lies(P.attributes.POSITION), idx: lies(P.indices) });
      }
    }
    if (!teile.length) throw new Error('keine Dreiecke');
    if (!mats.length) mats.push({ name: 'grau', lin: [0.5, 0.5, 0.5], srgb: [188, 188, 188] });
    const ex = kn || {};
    // Masse aus den Punkten (die Angabe im extras wird nur als Gegenprobe benutzt).
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const T of teile) for (let i = 0; i < T.pos.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], T.pos[i + k]); hi[k] = Math.max(hi[k], T.pos[i + k]); }
    const kol = Array.isArray(ex.kollision) ? ex.kollision.filter((k) => k && k.sx > 0 && k.sz > 0 && k.sy > 0).map((k) => ({ x: +k.x || 0, z: +k.z || 0, y0: +k.y0 || 0, sx: +k.sx, sy: +k.sy, sz: +k.sz })) : [];
    return { titel: (J.nodes[0] && J.nodes[0].name) || '', einheit: ex.einheit || 'm', abm: [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], lo, hi,
      kollision: kol, mats, teile, dreiecke: teile.reduce((s, T) => s + T.idx.length / 3, 0) };
  }
  // Gelesene Datei -> Daten im Format von vfKbaumDaten (Hoehe auf 1 normiert, je Material ein Teil, Eckfarbe ueber eine
  // Farbtafel als Textur: jedes Material ein 4 x 4 Block, alle Ecken zeigen auf dessen Mitte; Normalen je Dreieck mit
  // Glaettung bis 40 Grad, harte Kanten bleiben hart). Die Farben gehen als sRGB in die Textur, denn der Zeichner rechnet wie
  // alle Texturen der Szene im Gamma-Raum (die baseColorFactor der Datei sind linear).
  function dekoGlbZuModell(G, id) {
    const hoch = Math.max(1e-6, G.hi[1]), CO = Math.cos(40 * Math.PI / 180);
    const nM = G.mats.length;
    let bw = 4; while (bw < nM * 4) bw *= 2;
    const tex = { d: new Uint8Array(bw * 4 * 4), w: bw, h: 4 };
    G.mats.forEach((m, i) => { for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const p = (y * bw + i * 4 + x) * 4; tex.d[p] = m.srgb[0]; tex.d[p + 1] = m.srgb[1]; tex.d[p + 2] = m.srgb[2]; tex.d[p + 3] = 255; } });
    // Teile je Material zusammenfassen.
    const proMat = G.mats.map(() => []);
    G.teile.forEach((T) => { (proMat[Math.min(nM - 1, T.mat)] || proMat[0]).push(T); });
    const E = [], I = [], teile = [];
    // Umlaufsinn: das Gesamtvolumen soll positiv sein (Aussenflaechen gegen den Uhrzeigersinn von aussen gesehen).
    let vol = 0;
    G.teile.forEach((T) => { for (let t = 0; t < T.idx.length; t += 3) {
      const a = T.idx[t] * 3, b = T.idx[t + 1] * 3, c = T.idx[t + 2] * 3, P = T.pos;
      vol += (P[a] * (P[b + 1] * P[c + 2] - P[b + 2] * P[c + 1]) - P[a + 1] * (P[b] * P[c + 2] - P[b + 2] * P[c]) + P[a + 2] * (P[b] * P[c + 1] - P[b + 1] * P[c])) / 6;
    } });
    const dreh = vol < 0;
    proMat.forEach((liste, mi) => {
      if (!liste.length) return;
      const ecke0 = E.length / 8, index0 = I.length;
      let lokal = 0;
      for (const T of liste) {
        const nT = T.idx.length / 3, P = T.pos, fn = new Float32Array(nT * 3), fl = new Float32Array(nT), an = new Map();
        for (let t = 0; t < nT; t++) {
          let a = T.idx[t * 3] * 3, b = T.idx[t * 3 + 1] * 3, c = T.idx[t * 3 + 2] * 3;
          if (dreh) { const x = b; b = c; c = x; }
          const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
          const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
          fn[t * 3] = nx / l; fn[t * 3 + 1] = ny / l; fn[t * 3 + 2] = nz / l; fl[t] = l;
          for (let k = 0; k < 3; k++) { const vi = T.idx[t * 3 + k]; (an.get(vi) || an.set(vi, []).get(vi)).push(t); }
        }
        const u = (mi * 4 + 2) / bw, vv = 0.5;
        for (let t = 0; t < nT; t++) {
          for (let k = 0; k < 3; k++) {
            const kk = dreh ? [0, 2, 1][k] : k, vi = T.idx[t * 3 + kk];
            let sx = 0, sy = 0, sz = 0;
            for (const f of an.get(vi)) {
              if (fn[f * 3] * fn[t * 3] + fn[f * 3 + 1] * fn[t * 3 + 1] + fn[f * 3 + 2] * fn[t * 3 + 2] < CO) continue;
              sx += fn[f * 3] * fl[f]; sy += fn[f * 3 + 1] * fl[f]; sz += fn[f * 3 + 2] * fl[f];
            }
            const l = Math.hypot(sx, sy, sz) || 1;
            E.push(P[vi * 3] / hoch, P[vi * 3 + 1] / hoch, P[vi * 3 + 2] / hoch, sx / l, sy / l, sz / l, u, vv);
            I.push(lokal++);
          }
        }
      }
      teile.push({ name: G.mats[mi].name, variante: 0, tex: 0, ecke0, ecken: lokal, index0, indizes: lokal });
    });
    if (E.length / 8 > 65535) throw new Error('zu viele Ecken (' + E.length / 8 + ')');
    const meta = { v: 2, titel: G.titel || id, varianten: 1, ecken: E.length / 8, indizes: I.length,
      groesse: { breite: G.abm[0], tiefe: G.abm[2], hoehe: G.abm[1] }, kollision: G.kollision, dreiecke: G.dreiecke };
    return { id, meta, teile, nVar: 1, ecken: new Float32Array(E), idx: new Uint16Array(I), tex, texs: [tex], wdh: [false] };
  }
  // Datei laden (einmal je Modell). Ergebnis im Zwischenspeicher DEKO_GLB[id].geladen = { G, modell }.
  function dekoGlbLaden(id) {
    const D = DEKO_GLB[id];
    if (!D) return Promise.reject(new Error('Deko-GLB ' + id));
    if (!D.lauf) {
      D.lauf = fetch(D.pfad).then((r) => { if (!r.ok) throw new Error(D.pfad + ' ' + r.status); return r.arrayBuffer(); }).then((buf) => {
        const G = dekoGlbLesen(buf);
        D.geladen = { G, modell: dekoGlbZuModell(G, id) };
        return D.geladen;
      });
      D.lauf.catch(() => { D.lauf = null; });
    }
    return D.lauf;
  }
  function dekoGlbVorladen() { Object.keys(DEKO_GLB).forEach((id) => { dekoGlbLaden(id).catch(() => { /* offline: Rueckfallmasse */ }); }); }
  // Masse und Stosskaesten in Bahneinheiten (aus der geladenen Datei, sonst die Rueckfallwerte). Gibt Kaesten wie DEKO_ARTEN.
  function dekoGlbMass(id) {
    const D = DEKO_GLB[id], G = D.geladen && D.geladen.G;
    return G ? { hoehe: G.hi[1], kollision: G.kollision.length ? G.kollision : D.kollision } : { hoehe: D.mass.hoehe, kollision: D.kollision };
  }
  function dekoGlbKaesten(id) {
    return dekoGlbMass(id).kollision.map((k) => ({ x: k.x * DEKO_M, z: k.z * DEKO_M, y0: k.y0 * DEKO_M, sx: k.sx * DEKO_M, sy: k.sy * DEKO_M, sz: k.sz * DEKO_M,
      c: [0.9, 0.78, 0.2], kol: true, unsichtbar: true }));
  }
  function dekoGlbHoch(id) { return dekoGlbMass(id).hoehe * DEKO_M; }
