  // ==================================================================================================
  // DEKO-EDITOR (v1.7.64, WIP)
  // ==================================================================================================
  // BESTELLT (02.12.2026): "zusaetzlich zum streckeneditor bitte einen deko-editor einfuegen, bei dem 3d assets auf der
  // gebauten strecke gewaehlt, rotiert, platziert werden, mit denen autos kollidieren koennen: startampel, mauer,
  // flutlicht, Tribuene erstmal".
  //
  // Daten: je Strecke eine Liste { art, k, a, b, w }: art = DEKO_ARTEN-Schluessel, k = Teil (Index in den Kacheln),
  // a/b = Versatz vom Anfang des Teils laengs (a, in Fahrtrichtung) und quer (b, nach rechts) in Bahneinheiten, w = Drehung
  // in Grad gegen die Fahrtrichtung des Teils. Am Teil verankert, weil die virtuelle Fahrt die Strecke etwas anders
  // schliesst als der Editor (trackGeschlossen) - so steht jedes Stueck an beiden Orten am selben Teil.
  // Gespeichert unter DEKO_STORE je Strecke (Kachelfolge ohne Drehung als Schluessel) und beim Speichern einer Strecke
  // mit in ihrem Eintrag (deko). Der Streckencode selbst bleibt unveraendert (Community, Bestzeiten haengen daran).
  //
  // Editor: Knopf "Deko" in der Aktionsleiste -> eigene Leiste (body.track-deko, wie die Sektorwahl): Objekt waehlen und
  // auf die Karte tippen = setzen; ein Objekt antippen = auswaehlen; dann setzt ein Tipp auf die Karte es dorthin,
  // drehen in 15-Grad-Schritten, loeschen. Nicht auf Fahrbahn und Randstein (rot, wird nicht gesetzt); die Startampel
  // rastet quer ueber der Fahrbahn ein (ihre Pfosten stehen neben dem Randstein).
  // Virtuell: Kaesten aus Dreiecken (x y z r g b) im Farbprogramm, Kollision Auto gegen gedrehte Kaesten (Pfosten,
  // Mauer, Mastfuss, Tribuenensockel) mit Abprallen, Bremsen, Ton und Rumpeln. NPCs fahren auf Schienen auf der
  // Fahrbahn - dort steht keine Deko.
  const DEKO_STORE = 'omegasim-deko-v1';
  const DEKO_M = 1.86;   // Bahneinheiten je Meter am Vorbild (1:50, wie VF_EINHEITEN_JE_M)
  // Kaesten je Objekt im eigenen System: x quer (rechts), z laengs (vorn), y0 Unterkante, sx/sy/sz Groesse, c Farbe,
  // kol = Auto stoesst daran. Funktion von der halben Fahrbahnbreite (nur die Ampel braucht sie).
  const DEKO_ARTEN = {
    // v2.1.52: Fotorealistische 3D-gedruckte & handbemalte 1:50 Carrera-Hybrid-Startampel (img/deko/ampel_ch/)
    // mit 5x2 runden 28-Segment-LED-Linsen. Die Kaesten liefern Grundriss (Editor) und die 2 Pfosten-Stosskaesten.
    ampel: { name: 'Startampel', farbe: '#e0463c', quer: true, modell: { id: 'ampel_ch', hoch: 12.40, gedreht: true }, kaesten: (halb) => {
      const kerb = typeof TRACK_KERB_W === 'number' ? TRACK_KERB_W : 2.2093;
      const W = halb + kerb + 2.5, K = [];
      for (const sx of [-W, W]) K.push({ x: sx, z: 0, y0: 0, sx: 1.1, sy: 12.4, sz: 1.2, c: [0.32, 0.34, 0.38], kol: true, unsichtbar: true });
      K.push({ x: 0, z: 0, y0: 9.65, sx: 2 * W + 1.5, sy: 2.75, sz: 1.4, c: [0.22, 0.24, 0.28], unsichtbar: true });
      for (let i = 0; i < 5; i++) K.push({ x: -4.2 + i * 2.1, z: -0.52, y0: 7.12, sx: 0.72, sy: 1.70, sz: 0.22, c: [0.95, 0.12, 0.1], licht: true, unsichtbar: true });
      return K;
    } },
    mauer: { name: 'Mauer', farbe: '#b9bcc2', kaesten: () => {
      const K = [{ x: 0, z: 0, y0: 0, sx: 1.2, sy: 2.0, sz: 20, c: [0.72, 0.72, 0.7], kol: true }];
      for (let i = 0; i < 5; i++) K.push({ x: 0, z: -8 + i * 4, y0: 2.0, sx: 1.25, sy: 0.3, sz: 4, c: i % 2 ? [0.95, 0.95, 0.95] : [0.85, 0.12, 0.12] });
      return K;
    } },
    flutlicht: { name: 'Flutlicht', farbe: '#f2d64b', kaesten: () => {
      const K = [{ x: 0, z: 0, y0: 0, sx: 1.8, sy: 0.6, sz: 1.8, c: [0.62, 0.62, 0.6], kol: true },
        { x: 0, z: 0, y0: 0.6, sx: 0.6, sy: 22, sz: 0.6, c: [0.5, 0.52, 0.55] },
        { x: -0.5, z: 0, y0: 20.5, sx: 0.4, sy: 3.4, sz: 5.4, c: [0.15, 0.15, 0.17] }];
      for (let r = 0; r < 2; r++) for (let s = 0; s < 3; s++) K.push({ x: -0.8, z: -1.8 + s * 1.8, y0: 21 + r * 1.5, sx: 0.2, sy: 1.1, sz: 1.5, c: [1, 0.97, 0.82], licht: true });
      return K;
    } },
    tribuene: { name: 'Tribüne', farbe: '#3f6fd8', kaesten: () => {
      const D = 12, L = 34, K = [{ x: 0, z: 0, y0: 0, sx: D, sy: 0.4, sz: L, c: [0.6, 0.6, 0.58], kol: true }];
      for (let i = 0; i < 4; i++) {
        const x0 = -D / 2 + i * D / 4;
        K.push({ x: (x0 + D / 2) / 2, z: 0, y0: 0.4, sx: D / 2 - x0, sy: 1.6 * (i + 1), sz: L, c: [0.66, 0.66, 0.64] });
        K.push({ x: x0 + D / 8, z: 0, y0: 0.4 + 1.6 * (i + 1), sx: D / 4 * 0.7, sy: 0.35, sz: L - 1, c: [0.13, 0.32, 0.78] });
      }
      K.push({ x: D / 2 - 0.3, z: 0, y0: 0.4, sx: 0.6, sy: 11.6, sz: L, c: [0.58, 0.58, 0.56] });
      for (const z of [-L / 2 + 0.4, L / 2 - 0.4]) K.push({ x: 0, z, y0: 0.4, sx: D, sy: 11.6, sz: 0.4, c: [0.58, 0.58, 0.56] });
      K.push({ x: -0.5, z: 0, y0: 12, sx: D + 3, sy: 0.5, sz: L + 1, c: [0.86, 0.87, 0.89] });
      return K;
    } },
    // v1.7.88 BESTELLT: "add these trees" - Low-Poly-Baum von 00amza (CC BY 4.0), gezeichnet von vfKbaumMalen (60d). Die Kaesten
    // sind unsichtbar: der Stamm stoesst, die Krone zeigt den Platz in der Karte.
    baum: { name: 'Baum', farbe: '#3f8f3a', baum: { hoch: 18 }, kaesten: () => [
      { x: 0, z: 0, y0: 0, sx: 0.9, sy: 5, sz: 0.9, c: [0.4, 0.3, 0.2], kol: true, unsichtbar: true },
      { x: 0, z: 0, y0: 6, sx: 9, sy: 0.1, sz: 9, c: [0.25, 0.5, 0.2], unsichtbar: true }] },
    // v1.7.90 BESTELLT: "Stadium and tire wall as deko". Stadion = "Race Track/ Stadium Viewing Stand and Seating" von William
    // Prosser (Sketchfab, CC BY 4.0, img/deko/stadion/LIZENZ.txt), Reifenstapel = selbst gebaut nach dem Vorbild von "Race
    // track tire wall" von Jack Kelly (tools/reifenstapel.py). Beide gezeichnet von vfKbaumMalen (60d) aus ihren Modelldateien
    // (Hoehe 1, skaliert auf modell.hoch); gedreht: Vorderseite des Modells bei -x wie die Tribuene. Die Kaesten sind
    // unsichtbar: Grundriss in der Karte und Stosskasten.
    stadion: { name: 'Stadion', farbe: '#7d8fb0', modell: { id: 'stadion', hoch: 16, gedreht: true }, kaesten: () => [
      { x: 0, z: 0, y0: 0, sx: 16.2, sy: 16, sz: 39.3, c: [0.6, 0.6, 0.62], kol: true, unsichtbar: true }] },
    reifen: { name: 'Reifenstapel', farbe: '#c8403a', modell: { id: 'reifen', hoch: 1.8, gedreht: true }, kaesten: () => [
      { x: 0, z: 0, y0: 0, sx: 1.25, sy: 1.8, sz: 20, c: [0.7, 0.2, 0.2], kol: true, unsichtbar: true }] },
    // v1.8.13 BESTELLT: "Build in the Shell petrol pump (attached file)". Deko-GLB (img/deko/tanksaeule/, Lader in 60k2-deko-glb.js):
    // Masse in Metern, Stosskasten aus extras.kollision der Datei, Massstab DEKO_M wie alle Deko.
    tanksaeule: { name: 'Tanksäule (Shell)', farbe: '#e8c53a', modell: { id: 'tanksaeule', gedreht: true, get hoch() { return dekoGlbHoch('tanksaeule'); } },
      kaesten: () => dekoGlbKaesten('tanksaeule') },
  };
  const DEKO_REIHE = ['ampel', 'mauer', 'flutlicht', 'tribuene', 'baum', 'stadion', 'reifen', 'tanksaeule'];
  // v1.7.70 BESTELLT: "Die Richtung, in die Deko-Assets aufgestellt werden, sollte im Editor klar werden." Vorderseite im
  // eigenen System (x quer, z laengs): Tribuene und Flutlicht schauen nach -x (zur Fahrbahn), die Lampen der Startampel
  // nach -z (zu den anfahrenden Autos). Die Mauer hat keine Vorderseite (Linie in Laengsrichtung).
  // v1.7.78 GEMELDET: "Ampel mit Pfeil entgegen Startrichtung ist sehr verwirrend" - der Pfeil der Startampel zeigt jetzt in
  // Fahrtrichtung (wie die Strecke laeuft), nicht mehr dorthin, wohin die Lampen leuchten.
  const DEKO_VORN = { ampel: [0, 1], tribuene: [-1, 0], flutlicht: [-1, 0], mauer: null, baum: null, stadion: [-1, 0], reifen: null, tanksaeule: null };
  var dekoModus = null;   // { typ, sel } im Editor; var: der Klick-Handler in 60-track.js liest es

  function dekoSchluessel(tiles) {
    try { return String(trackToCode(tiles || [], 0)).split('@')[0]; } catch (e) { return ''; }
  }
  function dekoAlle() { try { const v = JSON.parse(localStorage.getItem(DEKO_STORE) || '{}'); return v && typeof v === 'object' ? v : {}; } catch (e) { return {}; } }
  function dekoListe(tiles) {
    const l = dekoAlle()[dekoSchluessel(tiles)];
    return Array.isArray(l) ? l.filter((d) => d && DEKO_ARTEN[d.art] && d.k >= 0 && d.k < (tiles || []).length) : [];
  }
  function dekoSpeichern(tiles, liste) {
    const a = dekoAlle(), k = dekoSchluessel(tiles);
    if (!k) return;
    if (liste && liste.length) a[k] = liste; else delete a[k];
    try { localStorage.setItem(DEKO_STORE, JSON.stringify(a)); } catch (e) { /* voll/privat */ }
  }
  // Wird die Strecke im Editor geaendert, wandert die Deko mit (Teile, die es noch gibt).
  let dekoLetzterSchluessel = null;
  function dekoStreckeGeaendert(tiles) {
    const k = dekoSchluessel(tiles);
    if (dekoLetzterSchluessel && k && k !== dekoLetzterSchluessel) {
      const a = dekoAlle(), alt = a[dekoLetzterSchluessel];
      if (Array.isArray(alt) && alt.length && !(Array.isArray(a[k]) && a[k].length)) dekoSpeichern(tiles, alt.filter((d) => d.k < tiles.length));
    }
    dekoLetzterSchluessel = k;
  }

  // Bezug eines Teils k in der Punktfolge pts (Editor oder virtuell): Anfangspunkt, Richtung (Grad, vorn = sin/-cos).
  function dekoBezug(pts, k) {
    let i0 = -1;
    for (let i = 0; i < pts.length; i++) if (pts[i].tile === k) { i0 = i; break; }
    if (i0 < 0) return null;
    const p = pts[i0], q = pts[Math.min(pts.length - 1, i0 + 1)];
    const h = (q.x !== p.x || q.y !== p.y) ? Math.atan2(q.x - p.x, -(q.y - p.y)) * 180 / Math.PI : (p.heading || 0);
    return { x: p.x, y: p.y, h };
  }
  // Weltort eines Stuecks: Mitte (x, y der Karte) und Richtung h (Grad).
  function dekoOrt(d, pts) {
    const B = dekoBezug(pts, d.k);
    if (!B) return null;
    const r = B.h * Math.PI / 180, F = [Math.sin(r), -Math.cos(r)], R = [Math.cos(r), Math.sin(r)];
    return { x: B.x + F[0] * d.a + R[0] * d.b, y: B.y + F[1] * d.a + R[1] * d.b, h: B.h + (d.w || 0) };
  }
  // Grundriss-Kaesten eines Stuecks in der Karte: [{ ecken: [[x, y] x4], kol, c }].
  function dekoGrundriss(d, pts, halb) {
    const o = dekoOrt(d, pts);
    if (!o) return [];
    const r = o.h * Math.PI / 180, F = [Math.sin(r), -Math.cos(r)], R = [Math.cos(r), Math.sin(r)];
    return DEKO_ARTEN[d.art].kaesten(halb).map((K) => {
      const cx = o.x + R[0] * K.x + F[0] * K.z, cy = o.y + R[1] * K.x + F[1] * K.z;
      const e = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, v]) => [cx + R[0] * u * K.sx / 2 + F[0] * v * K.sz / 2, cy + R[1] * u * K.sx / 2 + F[1] * v * K.sz / 2]);
      return { ecken: e, kol: !!K.kol, c: K.c, x: cx, y: cy, h: o.h, L: K.sz, B: K.sx, hoch: K.y0 + K.sy };
    });
  }
  // Kleinster Abstand des Punkts (qx, qy) zur Mittellinie pts (Strecken zwischen den Punkten, nicht nur die Punkte).
  function dekoAbstBahn(qx, qy, pts) {
    let best = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[i + 1 < pts.length ? i + 1 : i];
      const ux = b.x - a.x, uy = b.y - a.y, l2 = ux * ux + uy * uy;
      const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((qx - a.x) * ux + (qy - a.y) * uy) / l2)) : 0;
      const dx = a.x + ux * t - qx, dy = a.y + uy * t - qy, d2 = dx * dx + dy * dy;
      if (d2 < best) best = d2;
    }
    return Math.sqrt(best);
  }
  // Steht ein Stueck auf Fahrbahn oder Randstein? (Ampel: nur ihre Pfosten zaehlen.)
  // v1.7.93 BESTELLT: "Make sure deko/props cannot be placed on the track". Vorher wurden nur Mitte und Rand jedes Kastens mit den
  // Punkten der Mittellinie verglichen - bei langen geraden Teilen liegen die Punkte weit auseinander, und ein Kasten konnte
  // dazwischen auf die Fahrbahn ragen. Jetzt: ein Raster ueber den ganzen Grundriss (alle 2 Einheiten, Rand eingeschlossen)
  // gegen die Strecken zwischen den Punkten.
  function dekoAufBahn(d, pts, halb, kerb) {
    const grenze = halb + kerb + 0.6;
    for (const K of dekoGrundriss(d, pts, halb)) {
      if (d.art === 'ampel' && !K.kol) continue;
      const e = K.ecken, nu = Math.max(1, Math.ceil(K.B / 2)), nv = Math.max(1, Math.ceil(K.L / 2));
      for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
        // bilinear zwischen den vier Ecken (Reihenfolge wie dekoGrundriss: [-1,-1], [1,-1], [1,1], [-1,1])
        const u = i / nu, v = j / nv;
        const qx = (e[0][0] * (1 - u) + e[1][0] * u) * (1 - v) + (e[3][0] * (1 - u) + e[2][0] * u) * v;
        const qy = (e[0][1] * (1 - u) + e[1][1] * u) * (1 - v) + (e[3][1] * (1 - u) + e[2][1] * u) * v;
        if (dekoAbstBahn(qx, qy, pts) < grenze) return true;
      }
    }
    return false;
  }
  // Neues Stueck aus einem Kartenpunkt (x, y): naechstes Teil, Versatz dazu. Die Ampel rastet quer auf der Mitte ein.
  function dekoAusPunkt(art, x, y, pts) {
    let best = -1, bd = Infinity;
    for (let i = 0; i < pts.length; i++) { if (pts[i].tile < 0) continue; const d = (pts[i].x - x) ** 2 + (pts[i].y - y) ** 2; if (d < bd) { bd = d; best = i; } }
    if (best < 0) return null;
    const k = pts[best].tile, B = dekoBezug(pts, k);
    if (!B) return null;
    const r = B.h * Math.PI / 180, F = [Math.sin(r), -Math.cos(r)], R = [Math.cos(r), Math.sin(r)];
    if (DEKO_ARTEN[art].quer) {
      // Auf die Mittellinie am naechsten Punkt, quer zu ihrer Richtung dort.
      const p = pts[best], q = pts[Math.min(pts.length - 1, best + 1)], hp = Math.atan2(q.x - p.x, -(q.y - p.y)) * 180 / Math.PI;
      return { art, k, a: (p.x - B.x) * F[0] + (p.y - B.y) * F[1], b: (p.x - B.x) * R[0] + (p.y - B.y) * R[1], w: Math.round(hp - B.h) };
    }
    const a = (x - B.x) * F[0] + (y - B.y) * F[1], b = (x - B.x) * R[0] + (y - B.y) * R[1];
    // Tribuene und Flutlicht schauen zur Fahrbahn (ihre Vorderseite ist links im eigenen System).
    const w = (art === 'tribuene' || art === 'flutlicht' || art === 'stadion') && b < 0 ? 180 : 0;
    return { art, k, a, b, w };
  }

  // ---- Editor ----
  function dekoPts() { return trackEditorGeo && trackEditorGeo.pts ? trackEditorGeo.pts : null; }
  function dekoHalb() { return trackEditorGeo && trackEditorGeo.half ? trackEditorGeo.half : TRACK_HALF_W; }
  function dekoSvgEinfuegen() {
    const svg = $('track-preview-svg') && $('track-preview-svg').querySelector('svg'), pts = dekoPts();
    if (!svg || !pts) return;
    try { dekoStreckeGeaendert(currentTrackTiles); } catch (e) { /* egal */ }
    const liste = dekoListe(currentTrackTiles);
    if (!liste.length && !dekoModus) return;
    const g = trackEditorGeo, halb = dekoHalb(), sel = dekoModus ? dekoModus.sel : -1;
    let h = '<g class="tp-deko" transform="translate(' + g.ox.toFixed(2) + ' ' + g.oy.toFixed(2) + ')">';
    liste.forEach((d, i) => {
      // v1.7.93: Stuecke, die (nach einer Aenderung der Strecke) auf der Fahrbahn liegen, rot gestrichelt - sie werden in der
      // virtuellen Fahrt nicht gebaut (vfDekoBauen).
      const auf = dekoAufBahn(d, pts, halb, TRACK_KERB_W);
      const fb = auf ? '#e0463c' : DEKO_ARTEN[d.art].farbe;
      for (const K of dekoGrundriss(d, pts, halb)) {
        const pkt = K.ecken.map((e) => e[0].toFixed(1) + ',' + e[1].toFixed(1)).join(' ');
        h += '<polygon' + (auf ? ' class="tp-deko-aufbahn"' : '') + ' points="' + pkt + '" fill="' + fb + '" fill-opacity="' + (auf ? 0.35 : K.kol ? 0.95 : 0.55) + '" stroke="' + (i === sel ? '#ffe14d' : auf ? '#e0463c' : '#0b0d12') + '" stroke-width="' + (i === sel ? 1.2 : auf ? 0.8 : 0.4) + '"' + (auf ? ' stroke-dasharray="1.5 1"' : '') + '/>';
      }
    });
    // Richtung: Pfeil von der Mitte zur Vorderseite (weiss auf dunklem Rand), bei der Mauer eine Linie in Laengsrichtung.
    liste.forEach((d, i) => {
      const o = dekoOrt(d, pts);
      if (!o) return;
      const r = o.h * Math.PI / 180, F = [Math.sin(r), -Math.cos(r)], R = [Math.cos(r), Math.sin(r)], v = DEKO_VORN[d.art];
      const p2 = (x, y) => x.toFixed(1) + ',' + y.toFixed(1);
      const breit = i === sel ? 1.5 : 1.1;
      if (!v) {
        const a = [o.x - F[0] * 8, o.y - F[1] * 8], b = [o.x + F[0] * 8, o.y + F[1] * 8];
        h += '<polyline class="tp-deko-pfeil" points="' + p2(a[0], a[1]) + ' ' + p2(b[0], b[1]) + '" fill="none" stroke="#0b0d12" stroke-width="' + (breit + 1.2) + '" stroke-linecap="round"/>'
          + '<polyline points="' + p2(a[0], a[1]) + ' ' + p2(b[0], b[1]) + '" fill="none" stroke="#fff" stroke-width="' + breit + '" stroke-linecap="round" stroke-dasharray="2 1.6"/>';
        return;
      }
      const dx = R[0] * v[0] + F[0] * v[1], dy = R[1] * v[0] + F[1] * v[1], qx = -dy, qy = dx, L = 9;
      const spitze = [o.x + dx * L, o.y + dy * L], fuss = [o.x + dx * (L - 3.2), o.y + dy * (L - 3.2)];
      const kopf = p2(spitze[0], spitze[1]) + ' ' + p2(fuss[0] + qx * 2.2, fuss[1] + qy * 2.2) + ' ' + p2(fuss[0] - qx * 2.2, fuss[1] - qy * 2.2);
      h += '<polyline class="tp-deko-pfeil" points="' + p2(o.x, o.y) + ' ' + p2(fuss[0], fuss[1]) + '" fill="none" stroke="#0b0d12" stroke-width="' + (breit + 1.2) + '" stroke-linecap="round"/>'
        + '<polyline points="' + p2(o.x, o.y) + ' ' + p2(fuss[0], fuss[1]) + '" fill="none" stroke="#fff" stroke-width="' + breit + '" stroke-linecap="round"/>'
        + '<polygon points="' + kopf + '" fill="#fff" stroke="#0b0d12" stroke-width="0.6"/>';
    });
    h += '</g>';
    svg.insertAdjacentHTML('beforeend', h);
  }
  function dekoLeisteZeigen() {
    const l = $('track-deko-leiste');
    if (!l || !dekoModus) return;
    l.querySelectorAll('[data-deko]').forEach((b) => { const an = dekoModus.typ === b.dataset.deko; b.classList.toggle('primary', an); b.setAttribute('aria-pressed', String(an)); });
    const aus = dekoModus.sel < 0;
    ['track-deko-links', 'track-deko-rechts', 'track-deko-weg'].forEach((id) => { const b = $(id); if (b) b.disabled = aus; });
    const z = $('track-deko-info');
    if (z) {
      const n = dekoListe(currentTrackTiles).length;
      const pts = dekoPts(), halb = dekoHalb();
      const auf = pts ? dekoListe(currentTrackTiles).filter((d) => dekoAufBahn(d, pts, halb, TRACK_KERB_W)).length : 0;
      z.textContent = (dekoModus.sel >= 0 ? t('Ausgewählt: tippe auf die Karte, um es dorthin zu setzen.') : dekoModus.typ ? t('Tippe auf die Karte, um es zu setzen.') : t('Objekt wählen oder antippen.')) + ' ' + t('{n} Objekte').replace('{n}', n)
        + (auf ? ' ' + t('{n} auf der Fahrbahn (rot, wird nicht gebaut)').replace('{n}', auf) : '');
    }
  }
  function dekoStart() {
    if (dekoModus || !currentTrackTiles || currentTrackTiles.length < 3) return false;
    if (typeof sekWahl !== 'undefined' && sekWahl) return false;
    dekoModus = { typ: 'mauer', sel: -1 };
    document.body.classList.add('track-deko');
    const l = $('track-deko-leiste'); if (l) l.hidden = false;
    refreshTrackPreview();
    dekoLeisteZeigen();
    return true;
  }
  function dekoEnde() {
    dekoModus = null;
    document.body.classList.remove('track-deko');
    const l = $('track-deko-leiste'); if (l) l.hidden = true;
    refreshTrackPreview();
  }
  // Tipp auf die Karte (Kartenkoordinaten). true = verarbeitet.
  function dekoKlick(x, y) {
    const pts = dekoPts();
    if (!dekoModus || !pts) return false;
    const liste = dekoListe(currentTrackTiles), halb = dekoHalb();
    // Ein Stueck getroffen? (Punkt im Grundriss, mit 1,5 Einheiten Spiel)
    let treffer = -1;
    liste.forEach((d, i) => {
      for (const K of dekoGrundriss(d, pts, halb)) {
        const r = K.h * Math.PI / 180, F = [Math.sin(r), -Math.cos(r)], R = [Math.cos(r), Math.sin(r)];
        const u = (x - K.x) * R[0] + (y - K.y) * R[1], v = (x - K.x) * F[0] + (y - K.y) * F[1];
        if (Math.abs(u) <= K.B / 2 + 1.5 && Math.abs(v) <= K.L / 2 + 1.5) { treffer = i; return; }
      }
    });
    if (treffer >= 0 && treffer !== dekoModus.sel) { dekoModus.sel = treffer; dekoModus.typ = null; refreshTrackPreview(); dekoLeisteZeigen(); return true; }
    const art = dekoModus.sel >= 0 ? liste[dekoModus.sel].art : dekoModus.typ;
    if (!art) return true;
    const neu = dekoAusPunkt(art, x, y, pts);
    if (!neu) return true;
    if (dekoModus.sel >= 0 && !DEKO_ARTEN[art].quer) neu.w = liste[dekoModus.sel].w;   // beim Versetzen die Drehung behalten
    if (dekoAufBahn(neu, pts, halb, TRACK_KERB_W)) { showHudToast(t('Nicht auf die Fahrbahn')); return true; }
    if (dekoModus.sel >= 0) liste[dekoModus.sel] = neu; else { liste.push(neu); dekoModus.sel = liste.length - 1; }
    dekoSpeichern(currentTrackTiles, liste);
    refreshTrackPreview(); dekoLeisteZeigen();
    return true;
  }
  function dekoDrehen(grad) {
    if (!dekoModus || dekoModus.sel < 0) return;
    const liste = dekoListe(currentTrackTiles), d = liste[dekoModus.sel], pts = dekoPts();
    if (!d || !pts) return;
    const neu = Object.assign({}, d, { w: (((d.w || 0) + grad) % 360 + 360) % 360 });
    if (dekoAufBahn(neu, pts, dekoHalb(), TRACK_KERB_W)) { showHudToast(t('Nicht auf die Fahrbahn')); return; }
    liste[dekoModus.sel] = neu;
    dekoSpeichern(currentTrackTiles, liste); refreshTrackPreview(); dekoLeisteZeigen();
  }
  // v1.7.78 BESTELLT: "alle zu entfernen" / "reset all Knopf". Zweimal tippen (der erste Tipp fragt nach).
  let dekoAlleFrage = 0;
  function dekoAlleLoeschen() {
    if (!dekoModus) return;
    const n = dekoListe(currentTrackTiles).length;
    if (!n) { showHudToast(t('Keine Deko auf dieser Strecke')); return; }
    if (Date.now() - dekoAlleFrage > 3000) { dekoAlleFrage = Date.now(); showHudToast(t('Nochmal tippen: alle {n} Objekte entfernen').replace('{n}', n)); return; }
    dekoAlleFrage = 0;
    dekoModus.sel = -1;
    dekoSpeichern(currentTrackTiles, []);
    refreshTrackPreview(); dekoLeisteZeigen();
    showHudToast(t('Alle Deko entfernt'));
  }
  // v1.7.78 BESTELLT: "beim Leeren der Strecke oder Zufallsbutton soll auch Deko verschwinden". Vor dem Wechsel gerufen: die
  // Deko der bisherigen Strecke faellt weg und wandert nicht auf die neue mit (dekoStreckeGeaendert).
  function dekoVerwerfen() {
    try { dekoSpeichern(currentTrackTiles, []); } catch (e) { /* egal */ }
    dekoLetzterSchluessel = null;
    if (dekoModus) dekoModus.sel = -1;
  }
  function dekoLoeschen() {
    if (!dekoModus || dekoModus.sel < 0) return;
    const liste = dekoListe(currentTrackTiles);
    liste.splice(dekoModus.sel, 1);
    dekoModus.sel = -1;
    dekoSpeichern(currentTrackTiles, liste); refreshTrackPreview(); dekoLeisteZeigen();
  }
  function dekoTyp(art) {
    if (!dekoModus || !DEKO_ARTEN[art]) return;
    if (typeof dekoGlbVorladen === 'function') dekoGlbVorladen();   // v1.8.13
    dekoModus.typ = art; dekoModus.sel = -1;
    refreshTrackPreview(); dekoLeisteZeigen();
  }
  if ($('track-deko')) $('track-deko').onclick = () => { if (!dekoStart()) showHudToast(t('Erst eine Strecke bauen')); };
  if ($('track-deko-fertig')) $('track-deko-fertig').onclick = () => dekoEnde();
  if ($('track-deko-links')) $('track-deko-links').onclick = () => dekoDrehen(-15);
  if ($('track-deko-rechts')) $('track-deko-rechts').onclick = () => dekoDrehen(15);
  if ($('track-deko-weg')) $('track-deko-weg').onclick = () => dekoLoeschen();
  if ($('track-deko-alle')) $('track-deko-alle').onclick = () => dekoAlleLoeschen();   // v1.7.78
  document.querySelectorAll('#track-deko-leiste [data-deko]').forEach((b) => { b.onclick = () => dekoTyp(b.dataset.deko); });
  window.addEventListener('keydown', (e) => {
    if (!dekoModus || !document.body.classList.contains('track-fs')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); dekoEnde(); }
    else if ((e.key === 'q' || e.key === 'Q') && dekoModus.sel >= 0) { e.preventDefault(); e.stopImmediatePropagation(); dekoDrehen(-15); }
    else if ((e.key === 'e' || e.key === 'E') && dekoModus.sel >= 0) { e.preventDefault(); e.stopImmediatePropagation(); dekoDrehen(15); }
    else if ((e.key === 'Delete' || e.key === 'Backspace') && dekoModus.sel >= 0) { e.preventDefault(); e.stopImmediatePropagation(); dekoLoeschen(); }
  }, true);

  // ---- Virtuelle Fahrt ----
  // Dreiecke (x y z r g b, wie die Baeume) und Stosskaesten fuer die Strecke tiles; null ohne Deko.
  function vfDekoBauen(tiles) {
    const liste = dekoListe(tiles);
    if (!liste.length) return null;
    if (typeof dekoGlbVorladen === 'function') dekoGlbVorladen();   // v1.8.13: Deko-GLB-Masse fuer den naechsten Aufbau
    const pts = trackGeschlossen(trackCenterline(tiles)), halb = typeof vfHalbW === 'function' ? vfHalbW() : TRACK_HALF_W;
    const a = [], kasten = [], orte = [], baeume = [], lampen = { an: [[], [], [], [], []], aus: [[], [], [], [], []] }, licht = { punkte: [], flecken: [] };
    let ziel = a;   // v1.7.68: Lampen der Startampel in eigene Felder (an/aus je Lampe)
    const flaeche = (P, c) => { for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(P[i][0], P[i][1], P[i][2], c[0], c[1], c[2]); };
    const kasten6 = (ecke, y0, y1, s) => {
      flaeche([ecke(-1, y1, -1), ecke(1, y1, -1), ecke(1, y1, 1), ecke(-1, y1, 1)], s(1.0));
      flaeche([ecke(-1, y0, -1), ecke(1, y0, -1), ecke(1, y1, -1), ecke(-1, y1, -1)], s(0.78));
      flaeche([ecke(-1, y0, 1), ecke(1, y0, 1), ecke(1, y1, 1), ecke(-1, y1, 1)], s(0.86));
      flaeche([ecke(-1, y0, -1), ecke(-1, y0, 1), ecke(-1, y1, 1), ecke(-1, y1, -1)], s(0.7));
      flaeche([ecke(1, y0, -1), ecke(1, y0, 1), ecke(1, y1, 1), ecke(1, y1, -1)], s(0.92));
    };
    const kerb = typeof TRACK_KERB_W === 'number' ? TRACK_KERB_W : 2.2;
    for (const d of liste) {
      const o = dekoOrt(d, pts);
      if (!o) continue;
      // v1.7.93 BESTELLT: "Make sure deko/props cannot be placed on the track" - auch alte oder nach einer Streckenaenderung
      // verrutschte Stuecke: was in der virtuellen Strecke auf Fahrbahn oder Randstein laege, wird nicht gebaut.
      if (dekoAufBahn(d, pts, halb, kerb)) continue;
      const r = o.h * Math.PI / 180, F = [Math.sin(r), -Math.cos(r)], R = [Math.cos(r), Math.sin(r)];
      let rad = 0;
      // v2.1.52: Skalierungsfaktor der CH-Startampel bei abweichender Fahrbahnbreite (auf Standard-CH exakt 1.0).
      const ampelRefW = (typeof TRACK_HALF_W === 'number' ? TRACK_HALF_W : 11.6279) + kerb + 2.5;
      const ampelSk = d.art === 'ampel' ? ((halb + kerb + 2.5) / ampelRefW) : 1;
      // 28-Segment-Kuppel fuer runde LED-Linsen der Startampel (2 gestapelte Linsen je Pod, Blick Richtung -z).
      const ledKuppel = (arr, cx, cy, cz, rad, cKern, cRand) => {
        const N = 28, r1 = rad * 0.56, dz1 = 0.075 * ampelSk, dz0 = 0.115 * ampelSk;
        const pt = (lx, ly, lz) => [o.x + R[0] * lx + F[0] * lz, ly, o.y + R[1] * lx + F[1] * lz];
        const p0 = pt(cx, cy, cz - dz0);
        const cMid = [(cKern[0] + cRand[0]) * 0.55, (cKern[1] + cRand[1]) * 0.45, (cKern[2] + cRand[2]) * 0.42];
        const dr = (A, B, C, ca, cb, cc) => {
          arr.push(A[0], A[1], A[2], ca[0], ca[1], ca[2], B[0], B[1], B[2], cb[0], cb[1], cb[2], C[0], C[1], C[2], cc[0], cc[1], cc[2]);
        };
        for (let k = 0; k < N; k++) {
          const w0 = (k / N) * Math.PI * 2, w1 = ((k + 1) / N) * Math.PI * 2;
          const ca0 = Math.cos(w0), sa0 = Math.sin(w0), ca1 = Math.cos(w1), sa1 = Math.sin(w1);
          const m0 = pt(cx + ca0 * r1, cy + sa0 * r1, cz - dz1);
          const m1 = pt(cx + ca1 * r1, cy + sa1 * r1, cz - dz1);
          const e0 = pt(cx + ca0 * rad, cy + sa0 * rad, cz);
          const e1 = pt(cx + ca1 * rad, cy + sa1 * rad, cz);
          dr(p0, m0, m1, cKern, cMid, cMid);
          dr(m0, e0, e1, cMid, cRand, cRand);
          dr(m0, e1, m1, cMid, cRand, cMid);
        }
      };
      for (const K of DEKO_ARTEN[d.art].kaesten(halb)) {
        const ecke = (u, y, v) => { const lx = K.x + u * K.sx / 2, lz = K.z + v * K.sz / 2; return [o.x + R[0] * lx + F[0] * lz, y, o.y + R[1] * lx + F[1] * lz]; };
        const y0 = K.y0, y1 = K.y0 + K.sy, c = K.c, hell = K.licht ? 1.25 : 1;
        const s = (f) => [Math.min(1, c[0] * f * hell), Math.min(1, c[1] * f * hell), Math.min(1, c[2] * f * hell)];
        if (d.art === 'ampel' && K.licht) {
          // Lampe i (von links, 0..4): 2 gestapelte 28-Segment-Rund-LEDs je Pod im 3D-Druck-Gehaeuse.
          const li = Math.max(0, Math.min(4, Math.round((K.x + 4.2) / 2.1)));
          const lx = (-4.20 + li * 2.10) * ampelSk, lz = -0.52 * ampelSk, rad = 0.34 * ampelSk;
          for (const ly of [8.48 * ampelSk, 7.46 * ampelSk]) {
            ledKuppel(lampen.an[li], lx, ly, lz, rad, [1.0, 0.36, 0.16], [0.92, 0.08, 0.05]);
            ledKuppel(lampen.aus[li], lx, ly, lz, rad, [0.22, 0.04, 0.04], [0.10, 0.02, 0.02]);
          }
        } else if (!K.unsichtbar) kasten6(ecke, y0, y1, s);
        if (K.kol) {
          const cx = o.x + R[0] * K.x + F[0] * K.z, cy = o.y + R[1] * K.x + F[1] * K.z;
          kasten.push({ x: cx, y: cy, h: o.h, L: K.sz, B: K.sx, r: Math.hypot(K.sx, K.sz) / 2, art: d.art });
        }
        rad = Math.max(rad, Math.hypot(K.x, K.z) + Math.hypot(K.sx, K.sz) / 2);
      }
      orte.push([o.x, o.y, rad]);
      if (DEKO_ARTEN[d.art].baum) baeume.push([o.x, o.y, o.h, DEKO_ARTEN[d.art].baum.hoch, (d.k + Math.round(Math.abs(d.a))) % 2, null]);   // v1.7.88
      // v1.7.90: Modelle aus Dateien; Winkel im Sinn des Shaders (Modell +x = rechts im eigenen System).
      const M = DEKO_ARTEN[d.art].modell;
      if (M) baeume.push([o.x, o.y, M.gedreht ? -o.h : o.h, d.art === 'ampel' ? M.hoch * ampelSk : M.hoch, 0, M.id]);
      // v1.7.70 BESTELLT: "Flutlichter sollten richtiges Licht haben (so wie Autos)": Leuchtpunkte an den Lampen und ein
      // Lichtfleck auf dem Boden vor dem Mast (additiv, wie Scheinwerfer und Lichtkegel der Autos).
      if (d.art === 'flutlicht') {
        for (const K of DEKO_ARTEN.flutlicht.kaesten(halb)) if (K.licht) {
          const lx = K.x - K.sx / 2 - 0.05, lz = K.z;
          licht.punkte.push([o.x + R[0] * lx + F[0] * lz, K.y0 + K.sy / 2, o.y + R[1] * lx + F[1] * lz]);
        }
        licht.flecken.push({ x: o.x + R[0] * -15 + F[0] * 0, y: o.y + R[1] * -15, R, F, quer: 17, laengs: 23 });
      }
    }
    return (a.length || baeume.length) ? { daten: a, kasten, orte, baeume, lampen: lampen.an.some((x) => x.length) ? lampen : null, licht: licht.punkte.length ? licht : null } : null;
  }
  // Auto (Mitte, Kurs, Laenge, Breite) gegen Kasten k: Eindringtiefe und Normale vom Kasten zum Auto, sonst null.
  function vfDekoKontakt(ax, ay, ah, L, B, k) {
    const ra = ah * Math.PI / 180, rb = k.h * Math.PI / 180;
    const fa = [Math.sin(ra), -Math.cos(ra)], la = [Math.cos(ra), Math.sin(ra)];
    const fb = [Math.sin(rb), -Math.cos(rb)], lb = [Math.cos(rb), Math.sin(rb)];
    const dx = ax - k.x, dy = ay - k.y;
    let best = Infinity, nx = 0, ny = 0;
    for (const e of [fa, la, fb, lb]) {
      const ra2 = L / 2 * Math.abs(fa[0] * e[0] + fa[1] * e[1]) + B / 2 * Math.abs(la[0] * e[0] + la[1] * e[1]);
      const rb2 = k.L / 2 * Math.abs(fb[0] * e[0] + fb[1] * e[1]) + k.B / 2 * Math.abs(lb[0] * e[0] + lb[1] * e[1]);
      const ab = dx * e[0] + dy * e[1], ueber = ra2 + rb2 - Math.abs(ab);
      if (ueber <= 0) return null;
      if (ueber < best) { best = ueber; const sg = ab >= 0 ? 1 : -1; nx = e[0] * sg; ny = e[1] * sg; }
    }
    return { pen: best, nx, ny };
  }
  // Je Physikschritt nach vfFahrPhysik: herausschieben, Tempo nach dem Auftreffwinkel (frontal fast Stillstand, streifend
  // wenig), Seitenstoss wie beim Zusammenstoss mit einem NPC, aber gegen eine feste Masse.
  function vfDekoStoss(st, nr, dt) {
    const K = VF.dekoKasten;
    if (!K || !K.length) return;
    const L = VF_AUTO.L * 0.92, B = VF_AUTO.B * 0.92, rAuto = Math.hypot(L, B) / 2;
    for (const k of K) {
      if (Math.abs(VF.x - k.x) > k.r + rAuto || Math.abs(VF.y - k.y) > k.r + rAuto) continue;
      const c = vfDekoKontakt(VF.x, VF.y, VF.h, L, B, k);
      if (!c) continue;
      VF.x += c.nx * (c.pen + 0.02); VF.y += c.ny * (c.pen + 0.02);   // knapp ueber die Kante (Rundung)
      const kmh = st.speedKmh || 0, r = VF.h * Math.PI / 180, f = [Math.sin(r), -Math.cos(r)];
      const fahrt = kmh >= 0 ? 1 : -1;
      const auf = Math.max(0, -(f[0] * c.nx + f[1] * c.ny) * fahrt);   // 1 = frontal, 0 = streifend/weg
      const rechts = -(c.nx * Math.cos(r) + c.ny * Math.sin(r));       // auf welcher Seite des Autos es anliegt
      if (nr === 1 && auf < 0.5 && (k.art === 'mauer' || k.art === 'leitplanke')) schleifKlang(Math.abs(kmh) * REAL_SCALE / 3.6 * (1 - auf), rechts);   // v2.1.6 (80j)
      if (auf <= 0.02) continue;
      const kmhNeu = kmh * (1 - 0.92 * auf);
      st.speedKmh = kmhNeu;
      vfDriftExtern(kmh ? kmhNeu / kmh : 1, 0, 0);
      if (nr === 1 && VF.dp) VF.dpKmh = st.speedKmh;
      const vnMs = Math.abs(kmh) * auf * REAL_SCALE / 3.6;
      if (VF.dekoStossAt === undefined || rennZeitJetzt() - VF.dekoStossAt > 350) {
        VF.dekoStossAt = rennZeitJetzt();
        padRumble(Math.min(1, 0.25 + vnMs * 0.04), Math.min(1, 0.25 + vnMs * 0.04), 60, 'crash', nr);
        if (vnMs > 0.8 && typeof playCrashFxStaerke === 'function') playCrashFxStaerke(vnMs, { woran: { reifen: 'reifen', baum: 'baum', leitplanke: 'schiene' }[k.art], richtung: Math.abs(rechts) > 0.7 ? (rechts > 0 ? 'rechts' : 'links') : fahrt > 0 ? 'vorn' : 'hinten' });
        if (typeof vfUltraFunken === 'function') vfUltraFunken(VF.x - c.nx * VF_AUTO.B * 0.5, VF.y - c.ny * VF_AUTO.B * 0.5, 6 + vnMs * 2, Math.min(1, vnMs / 10));
        if (vnMs > 3 && typeof damage === 'number' && vfSchadenAn()) damage = Math.min(100, damage + Math.min(30, 3 + vnMs * 0.9));
      }
    }
  }

  // ---- Licht der Flutlichter (v1.7.70) ----
  // Staerke nach Tageszeit: mittags schwach, morgens mittel, abends voll (Nacht gibt es nicht).
  function vfDekoLichtStaerke() {
    const z = typeof vfTz === 'function' ? vfTz() : { id: 'mittag' };
    return z.id === 'nacht' || z.id === 'abend' ? 1 : Math.min(1, (z.id === 'morgen' ? 0.6 : 0.35) + (z.bedeckt ? 0.2 : 0));
  }
  // Lichtflecken auf dem Boden: Faecher (Ellipse), Mitte hell, Rand schwarz - additiv gezeichnet bleibt Schwarz unsichtbar.
  function vfDekoFleckenDaten(licht, k) {
    const a = [], N = 28, y = 0.12, c = [0.5 * k, 0.48 * k, 0.4 * k];
    for (const f of licht.flecken) {
      const pt = (w) => [f.x + f.R[0] * Math.cos(w) * f.quer + f.F[0] * Math.sin(w) * f.laengs, y, f.y + f.R[1] * Math.cos(w) * f.quer + f.F[1] * Math.sin(w) * f.laengs];
      for (let i = 0; i < N; i++) {
        const p = pt(i / N * 2 * Math.PI), q = pt((i + 1) / N * 2 * Math.PI);
        a.push(f.x, y, f.y, c[0], c[1], c[2], p[0], p[1], p[2], 0, 0, 0, q[0], q[1], q[2], 0, 0, 0);
      }
    }
    return a;
  }
  // Leuchtpunkte: zur Kamera gedrehte Faecher je Lampe (Groesse r), je Bild neu.
  function vfDekoPunkteDaten(punkte, blick, r, k) {
    const a = [], N = 12, re = [blick[0], blick[4], blick[8]], ob = [blick[1], blick[5], blick[9]], c = [1 * k, 0.96 * k, 0.82 * k];
    for (const p of punkte) {
      const e = (w) => [p[0] + (re[0] * Math.cos(w) + ob[0] * Math.sin(w)) * r, p[1] + (re[1] * Math.cos(w) + ob[1] * Math.sin(w)) * r, p[2] + (re[2] * Math.cos(w) + ob[2] * Math.sin(w)) * r];
      for (let i = 0; i < N; i++) {
        const q0 = e(i / N * 2 * Math.PI), q1 = e((i + 1) / N * 2 * Math.PI);
        a.push(p[0], p[1], p[2], c[0], c[1], c[2], q0[0], q0[1], q0[2], 0, 0, 0, q1[0], q1[1], q1[2], 0, 0, 0);
      }
    }
    return a;
  }
  // Gezeichnet in vfSzeneMalen nach der Deko (Farbprogramm aktiv): additiv, ohne Tiefe zu schreiben, ohne Dunst.
  function vfDekoLichtMalen(gl, L, zeichne, blick) {
    const D = VF.dekoLicht;
    if (!D) return;
    const k = vfDekoLichtStaerke();
    if (!VF.dekoFleck) {
      const f = vfDekoFleckenDaten(D, k), b = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(f), gl.STATIC_DRAW);
      VF.dekoFleck = { b, n: f.length / 6 };
    }
    if (!VF.dekoGlanz) VF.dekoGlanz = { b: gl.createBuffer(), n: 0 };
    const g = vfDekoPunkteDaten(D.punkte, blick, 2.4, Math.min(1, 0.55 + k * 0.45));
    gl.bindBuffer(gl.ARRAY_BUFFER, VF.dekoGlanz.b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(g), gl.DYNAMIC_DRAW);
    VF.dekoGlanz.n = g.length / 6;
    gl.uniform3f(L.nebel, 0, 0, 0); if (L.dunst) gl.uniform3f(L.dunst, 0, 0, 0); gl.uniform3f(L.sonne, 1, 1, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.depthMask(false);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    zeichne(VF.dekoFleck, VF_EINS);
    zeichne(VF.dekoGlanz, VF_EINS);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.depthMask(true); gl.disable(gl.BLEND);
    gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
    vfTzSetzen(gl, L);
  }

  // ---- Mauern an der Strecke (v1.7.93, v1.7.95 echter) ----
  // BESTELLT (v1.7.93): "Include an option where walls are automatically placed close to the track". Auf Wunsch (Optionen >
  // Strecke und Umgebung > Mauern an der Strecke) laeuft auf beiden Seiten eine Begrenzung hinter dem Randstein mit, mit
  // Stosskaesten wie die Deko (vfDekoStoss). Ausgelassen wird, wo sie auf eine andere Stelle der Bahn kaeme (enge
  // Innenkurven, nahe Geraden, Kreuzungen) und wo Deko steht. In der Boxenbucht rueckt sie um die Buchttiefe nach aussen.
  // v1.7.95 BESTELLT: "the walls should be a bit further away and look much more realistic. Eg you can remove the white/red
  // arrows on the top. Should be a wall as you would expect it on a race track (can also be a security fence like on
  // Nordschleife)". Zwei Arten, beide 3 Einheiten (gut 1,6 m) hinter dem Randstein:
  //   'beton'      Betonmauer (gut 1,1 m, Vorderseite leicht geneigt, Fugen alle 4 m mit etwas anderem Grau, Reifenspuren
  //                unten) mit Fangzaun darauf (Pfosten alle 3 m, oben zur Bahn geneigt, drei Seile, Gitter durchscheinend).
  //   'leitplanke' doppelte Stahlleitplanke wie an der Nordschleife (zwei W-Profile auf Pfosten alle 2 m) und dahinter ein
  //                Fangzaun.
  // Ecke: x y z r g b. 'daten' undurchsichtig, 'gitter' halbdurchsichtig (Zaungitter, gezeichnet mit VF_AUTOMAUER.gitterAlf).
  const VF_MAUERN_STORE = 'omegasim-vf-mauern';
  const VF_MAUERN_ARTEN = [{ id: 'aus', name: 'Aus' }, { id: 'an', name: 'Betonmauer mit Fangzaun' }, { id: 'leitplanke', name: 'Leitplanke mit Fangzaun' }];
  const VF_AUTOMAUER = { abstand: 3.0, gitterAlf: 0.42,
    beton: { hoch: 2.1, fuss: 0.95, neig: 0.12, fuge: 7.4, grau: [0.71, 0.71, 0.69], schmutz: [0.47, 0.46, 0.44], tief: 0.95 },
    planke: { takt: 3.7, y: [0.72, 1.42], hoch: 0.58, stahl: [0.76, 0.78, 0.8], pfosten: [0.42, 0.44, 0.47], tief: 0.6 },
    zaun: { takt: 5.6, hoch: 5.2, neig: 0.7, dick: 0.14, stahl: [0.5, 0.52, 0.55], seil: [0.3, 0.31, 0.33], gitter: [0.2, 0.21, 0.22] } };
  function vfMauernArt() {
    if (typeof vfMpUmgWert === 'function') { const m = vfMpUmgWert('ma'); if (m) return m; }
    try { const v = localStorage.getItem(VF_MAUERN_STORE); return v === 'an' || v === 'leitplanke' ? v : 'aus'; } catch (e) { return 'aus'; }
  }
  function vfAutoMauernAn() { return vfMauernArt() !== 'aus'; }
  // Wie weit Baeume von der Mittellinie bleiben muessen, wenn Mauern stehen (vfBaeumeBauen): bis hinter den Zaun.
  function vfAutoMauernRand() { return vfAutoMauernAn() ? VF_AUTOMAUER.abstand + (vfMauernArt() === 'leitplanke' ? 2.2 : 1.6) : 0; }
  // pts/nrm: Mittellinie und Normalen der Fahrt, bucht: Buchttiefe je Punkt (oder null), halb: halbe Fahrbahnbreite,
  // frei: Kaesten der Deko, die frei bleiben sollen, boxSeite: Seite der Bucht (+-1), art: 'an' (Beton) oder 'leitplanke'.
  // Liefert { daten, gitter, kasten } oder null.
  function vfAutoMauernBauen(pts, nrm, bucht, halb, frei, boxSeite, art) {
    const n = pts.length;
    if (n < 4) return null;
    art = art === 'leitplanke' ? 'leitplanke' : 'an';
    const M = VF_AUTOMAUER, B = M.beton, P = M.planke, Z = M.zaun, kerb = typeof TRACK_KERB_W === 'number' ? TRACK_KERB_W : 2.2;
    // grenze: so nah darf keine Stelle der Bahn kommen (enge Innenkurven, andere Abschnitte) - sonst eine Luecke.
    const vorn0 = halb + kerb + M.abstand, grenze = halb + kerb + Math.min(2.4, M.abstand);
    const tief = art === 'leitplanke' ? P.tief : B.tief;
    const leicht = (() => { try { return typeof vfGrafikQual === 'function' && !vfGrafikQual(); } catch (e) { return false; } })();
    const a = [], gitter = [], kasten = [];
    const zink = vfU3Zink();   // v2.0.8 (Ultra): Farbe + 2 = verzinkter Stahl (60t-ultra-rallye.js)
    const vier = (ziel, q, c, f) => { const z = c === P.stahl ? zink : 0; for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(q[i][0], q[i][1], q[i][2], Math.min(1, c[0] * f) + z, Math.min(1, c[1] * f) + z, Math.min(1, c[2] * f) + z); };
    // Pseudo-Zufall je Zahl (gleiche Mauer bei jedem Start).
    const rnd = (k) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
    // Liegt (x, y) in einem Deko-Kasten (mit Rand)?
    const inDeko = (x, y) => (frei || []).some((k) => {
      if (Math.abs(x - k.x) > k.r + 3 || Math.abs(y - k.y) > k.r + 3) return false;
      const r = k.h * Math.PI / 180, dx = x - k.x, dy = y - k.y;
      const l = dx * Math.sin(r) - dy * Math.cos(r), q = dx * Math.cos(r) + dy * Math.sin(r);
      return Math.abs(l) < k.L / 2 + 1.0 && Math.abs(q) < k.B / 2 + 1.0;
    });
    for (const sg of [1, -1]) {
      // Vorderkante (zur Bahn) je Punkt und Richtung nach aussen; gueltig, wenn keine andere Stelle der Bahn zu nah ist.
      const V = [], E = [], ok = [];
      for (let i = 0; i < n; i++) {
        const d = vorn0 + ((bucht && sg === boxSeite) ? (bucht[i] || 0) : 0);
        const ex = nrm[i].x * sg, ey = nrm[i].y * sg;
        V.push([pts[i].x + ex * d, pts[i].y + ey * d]); E.push([ex, ey]);
        const hx = V[i][0] + ex * (tief + 1.4), hy = V[i][1] + ey * (tief + 1.4);   // hinten samt Zaun
        ok.push(dekoAbstBahn(V[i][0], V[i][1], pts) >= grenze && dekoAbstBahn(hx, hy, pts) >= grenze && !inDeko(V[i][0] + ex * tief / 2, V[i][1] + ey * tief / 2));
      }
      // Punkt im Abschnitt i..i+1 bei Anteil t, "off" Einheiten hinter der Vorderkante.
      let i0 = 0, i1 = 1;
      const ort = (t, off) => [V[i0][0] + E[i0][0] * off + (V[i1][0] + E[i1][0] * off - V[i0][0] - E[i0][0] * off) * t,
                               V[i0][1] + E[i0][1] * off + (V[i1][1] + E[i1][1] * off - V[i0][1] - E[i0][1] * off) * t];
      // Streifen laengs von t0 bis t1, im Querschnitt von (off0, y0) bis (off1, y1).
      const band = (ziel, t0, t1, off0, y0, off1, y1, c, f) => {
        const p0 = ort(t0, off0), p1 = ort(t1, off0), q1 = ort(t1, off1), q0 = ort(t0, off1);
        vier(ziel, [[p0[0], y0, p0[1]], [p1[0], y0, p1[1]], [q1[0], y1, q1[1]], [q0[0], y1, q0[1]]], c, f);
      };
      // Pfosten bei t: Querschnitt-Mitte unten (offU, yU), oben (offO, yO), Kantenlaenge w (laengs) mal w2 (quer).
      const pfosten = (t, offU, yU, offO, yO, w, w2, c) => {
        const u = [V[i1][0] - V[i0][0], V[i1][1] - V[i0][1]], ul = Math.hypot(u[0], u[1]) || 1; u[0] /= ul; u[1] /= ul;
        const e = E[i0], ecke = (off, y, su, se) => { const m = ort(t, off); return [m[0] + u[0] * su * w / 2 + e[0] * se * w2 / 2, y, m[1] + u[1] * su * w / 2 + e[1] * se * w2 / 2]; };
        const S = [[-1, -1], [1, -1], [1, 1], [-1, 1]], f = [0.72, 0.9, 1.0, 0.82];
        for (let k = 0; k < 4; k++) {
          const s0 = S[k], s1 = S[(k + 1) % 4];
          vier(a, [ecke(offU, yU, s0[0], s0[1]), ecke(offU, yU, s1[0], s1[1]), ecke(offO, yO, s1[0], s1[1]), ecke(offO, yO, s0[0], s0[1])], c, f[k]);
        }
        vier(a, [ecke(offO, yO, -1, -1), ecke(offO, yO, 1, -1), ecke(offO, yO, 1, 1), ecke(offO, yO, -1, 1)], c, 1.05);
      };
      // Fangzaun auf (offU, yU) bis yU + Z.hoch, oben Z.neig zur Bahn: Gitter und drei Seile fuer t0..t1.
      const zaunStueck = (t0, t1, offU, yU) => {
        const yO = yU + Z.hoch, offO = offU - Z.neig, h = Z.hoch;
        band(gitter, t0, t1, offU, yU + 0.05, offO, yO, Z.gitter, 1);
        for (const r of [0.06, 0.5, 0.98]) {
          const y = yU + h * r, off = offU - Z.neig * r;
          band(a, t0, t1, off - 0.03, y - 0.05, off - 0.03, y + 0.05, Z.seil, 0.9);
        }
      };
      let lauf = 0, offen = false, pfostenB = 0, pfostenZ = 0;
      const zaunPfosten = (t0, t1, lV, offU, yU) => {
        while (pfostenZ <= lauf + (t1 - t0) * lV + 1e-6) {
          const tp = t0 + (lV > 1e-6 ? (pfostenZ - lauf) / lV : 0);
          if (tp >= t0 - 1e-6 && tp <= t1 + 1e-6) pfosten(Math.min(1, Math.max(0, tp)), offU, yU, offU - Z.neig, yU + Z.hoch, Z.dick, Z.dick, Z.stahl);
          pfostenZ += Z.takt;
        }
      };
      const deckel = (k) => {
        if (art === 'leitplanke') return;
        i0 = k; i1 = Math.min(n - 1, k + 1);
        const p = ort(0, 0), q = ort(0, B.fuss), r = ort(0, B.neig);
        vier(a, [[p[0], 0, p[1]], [q[0], 0, q[1]], [q[0], B.hoch, q[1]], [r[0], B.hoch, r[1]]], B.grau, 0.8);
      };
      for (let i = 0; i + 1 < n; i++) {
        i0 = i; i1 = i + 1;
        let gut = ok[i] && ok[i1];
        if (gut) {
          // Abschnitt selbst pruefen (Mitte), und nicht rueckwaerts laufen (ueberschlagene Innenkante).
          const mx = (V[i][0] + V[i1][0]) / 2, my = (V[i][1] + V[i1][1]) / 2;
          const tx = pts[i1].x - pts[i].x, ty = pts[i1].y - pts[i].y, ux = V[i1][0] - V[i][0], uy = V[i1][1] - V[i][1];
          gut = dekoAbstBahn(mx, my, pts) >= grenze && ux * tx + uy * ty > 0 && Math.hypot(ux, uy) < 4 * (Math.hypot(tx, ty) + 1);
        }
        if (!gut) { if (offen) deckel(i); offen = false; continue; }
        if (!offen) { deckel(i); offen = true; pfostenB = lauf; pfostenZ = lauf; }
        i0 = i; i1 = i + 1;
        const lV = Math.hypot(V[i1][0] - V[i][0], V[i1][1] - V[i][1]);
        const takt = art === 'leitplanke' ? P.takt : B.fuge;
        let t0 = 0;
        while (t0 < 1 - 1e-6) {
          // Rest bis zur naechsten Fuge; Rundungsreste (fast 0 oder fast takt) nicht als eigenes Stueck.
          let rest = takt - (lauf % takt); if (rest < 1e-3) rest = takt;
          const t1 = lV > 1e-6 ? Math.min(1, Math.max(t0 + 1e-4, t0 + rest / lV)) : 1;
          const stk = Math.floor(lauf / takt + 1e-3);   // Nummer des Stuecks (Fuge bzw. Pfostenfeld)
          if (art === 'leitplanke') {
            // Zwei W-Profile: Querschnitt (off, y) von unten nach oben; Licht nach der Neigung der Flaeche.
            // Performance (Handy): vereinfachtes Profil mit 3 statt 6 Flaechen.
            const W = leicht ? [[0.16, 0], [0.02, 0.18], [0.02, 0.4], [0.16, 0.58]] : [[0.16, 0], [0.02, 0.12], [0.02, 0.2], [0.13, 0.29], [0.02, 0.38], [0.02, 0.46], [0.16, 0.58]];
            for (const y0 of P.y) {
              for (let k = 0; k + 1 < W.length; k++) {
                const A = W[k], C = W[k + 1], dy = C[1] - A[1], doff = C[0] - A[0], l = Math.hypot(dy, doff) || 1;
                const f = 0.78 + 0.3 * (-doff / l) + 0.12 * (dy / l);   // nach oben gewandt heller
                band(a, t0, t1, A[0], y0 + A[1] * P.hoch / 0.58, C[0], y0 + C[1] * P.hoch / 0.58, P.stahl, f);
              }
              band(a, t0, t1, 0.2, y0, 0.2, y0 + P.hoch, P.stahl, 0.6);   // Rueckseite
              band(a, t0, t1, 0.02, y0 + P.hoch, 0.2, y0 + P.hoch, P.stahl, 1.05);   // Oberkante
            }
            // Pfosten (Sigma-Profil, hier ein Kasten) hinter den Planken.
            while (pfostenB <= lauf + (t1 - t0) * lV + 1e-6) {
              const tp = t0 + (lV > 1e-6 ? (pfostenB - lauf) / lV : 0);
              if (tp >= t0 - 1e-6 && tp <= t1 + 1e-6) pfosten(Math.min(1, Math.max(0, tp)), 0.36, 0, 0.36, P.y[1] + P.hoch + 0.05, 0.2, 0.3, P.pfosten);
              pfostenB += P.takt;
            }
            zaunPfosten(t0, t1, lV, P.tief + 1.0, 0);   // Zaun hinter der Leitplanke
            zaunStueck(t0, t1, P.tief + 1.0, 0);
          } else {
            // Beton: Vorderseite (unten Reifenabrieb und Schmutz), Oberseite, Rueckseite; jedes Stueck etwas anderes Grau.
            const g = 0.95 + 0.1 * rnd(stk * 7 + sg), c = [B.grau[0] * g, B.grau[1] * g, B.grau[2] * g];
            const yS = 0.38, nS = B.neig * yS / B.hoch;
            band(a, t0, t1, 0, 0, nS, yS, B.schmutz, 0.92);
            band(a, t0, t1, nS, yS, B.neig, B.hoch, c, 0.9);
            band(a, t0, t1, B.neig, B.hoch, B.fuss - 0.08, B.hoch, c, 1.08);
            band(a, t0, t1, B.fuss - 0.08, B.hoch, B.fuss, B.hoch - 0.15, c, 0.95);
            band(a, t0, t1, B.fuss, 0, B.fuss, B.hoch - 0.15, c, 0.74);
            // Fuge am Anfang eines Stuecks: schmaler dunkler Streifen.
            if (((lauf % takt) < 1e-3 || takt - (lauf % takt) < 1e-3) && lV > 0.2) {
              const tf = Math.min(t1, t0 + 0.06 / lV);
              band(a, t0, tf, -0.012, 0, B.neig - 0.012, B.hoch, c, 0.55);
            }
            // Reifenspur (jedes dritte Stueck ungefaehr): dunkler Wisch unten vorn.
            if (rnd(stk * 13 + sg * 5) < 0.33 && t1 - t0 > 0.05) {
              const ta = t0 + (t1 - t0) * 0.15, tb = t0 + (t1 - t0) * (0.5 + 0.4 * rnd(stk));
              const y1 = 0.18 + 0.35 * rnd(stk * 3), y2 = y1 + 0.18;
              band(a, ta, tb, B.neig * y1 / B.hoch - 0.015, y1, B.neig * y2 / B.hoch - 0.015, y2, [0.16, 0.16, 0.17], 1);
            }
            zaunPfosten(t0, t1, lV, B.fuss * 0.55, B.hoch);   // Zaun auf der Mauer
            zaunStueck(t0, t1, B.fuss * 0.55, B.hoch);
          }
          // Stosskasten: Mitte des Stuecks, laengs entlang der Begrenzung.
          const v0 = ort(t0, 0), v1 = ort(t1, 0), h0 = ort(t0, tief), h1 = ort(t1, tief);
          const cx = (v0[0] + v1[0] + h0[0] + h1[0]) / 4, cy = (v0[1] + v1[1] + h0[1] + h1[1]) / 4;
          const dx = (v1[0] + h1[0] - v0[0] - h0[0]) / 2, dy = (v1[1] + h1[1] - v0[1] - h0[1]) / 2, l = Math.hypot(dx, dy);
          if (l > 1e-4) kasten.push({ x: cx, y: cy, h: Math.atan2(dx, -dy) * 180 / Math.PI, L: l + 0.1, B: tief, r: l / 2 + tief, art: art === 'leitplanke' ? art : 'mauer' });
          lauf += (t1 - t0) * lV; t0 = t1;
        }
      }
      if (offen) deckel(n - 1);
    }
    return a.length ? { daten: a, gitter, kasten } : null;
  }

  // ---- Boxenmauer der Rollrennstrecken (v1.7.76) ----
  // BESTELLT: "toernerring pit wall: fuege auf dem weissen Streifen zwischen Fahrbahn und Boxengasse eine graue Mauer ein".
  // Auf dem Steg (steg.pts, Breite steg.b) eine graue Mauer, gut 1 m hoch (1:50), schmaler als der Steg, an beiden Enden
  // etwas kuerzer (Ein-/Ausfahrt bleibt frei). Stosskaesten je Abschnitt wie die Deko-Mauer (vfDekoStoss).
  const VF_BOXMAUER = { hoch: 2.0, anteil: 0.55, maxDick: 1.3, kurz: 0.6, farbe: [0.56, 0.57, 0.59] };
  function vfBoxMauerBauen(tiles) {
    const steg = (tiles.find((x) => x && x.steg) || {}).steg;
    if (!steg || !steg.pts || steg.pts.length < 2) return null;
    const P = steg.pts.map((q) => [q[0], q[1]]), dick = Math.min(VF_BOXMAUER.maxDick, (steg.b || 2) * VF_BOXMAUER.anteil), h = dick / 2;
    // Enden kuerzen
    const kuerzen = (a, b, k) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) / l * k, a[1] + (b[1] - a[1]) / l * k]; };
    P[0] = kuerzen(P[0], P[1], VF_BOXMAUER.kurz); P[P.length - 1] = kuerzen(P[P.length - 1], P[P.length - 2], VF_BOXMAUER.kurz);
    const a = [], kasten = [], H = VF_BOXMAUER.hoch, c = VF_BOXMAUER.farbe;
    const vier = (q, f) => { for (const i of [0, 1, 2, 0, 2, 3]) a.push(q[i][0], q[i][1], q[i][2], c[0] * f, c[1] * f, c[2] * f); };
    for (let i = 0; i + 1 < P.length; i++) {
      const p0 = P[i], p1 = P[i + 1], dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy);
      if (l < 1e-6) continue;
      const nx = -dy / l * h, ny = dx / l * h;
      const L0 = [p0[0] + nx, p0[1] + ny], L1 = [p1[0] + nx, p1[1] + ny], R0 = [p0[0] - nx, p0[1] - ny], R1 = [p1[0] - nx, p1[1] - ny];
      vier([[L0[0], 0, L0[1]], [L1[0], 0, L1[1]], [L1[0], H, L1[1]], [L0[0], H, L0[1]]], 0.82);
      vier([[R0[0], 0, R0[1]], [R1[0], 0, R1[1]], [R1[0], H, R1[1]], [R0[0], H, R0[1]]], 0.72);
      vier([[L0[0], H, L0[1]], [L1[0], H, L1[1]], [R1[0], H, R1[1]], [R0[0], H, R0[1]]], 1.0);
      if (i === 0) vier([[L0[0], 0, L0[1]], [R0[0], 0, R0[1]], [R0[0], H, R0[1]], [L0[0], H, L0[1]]], 0.9);
      if (i + 2 === P.length) vier([[L1[0], 0, L1[1]], [R1[0], 0, R1[1]], [R1[0], H, R1[1]], [L1[0], H, L1[1]]], 0.9);
      kasten.push({ x: (p0[0] + p1[0]) / 2, y: (p0[1] + p1[1]) / 2, h: Math.atan2(dx, -dy) * 180 / Math.PI, L: l + 0.05, B: dick, r: l / 2 + dick, art: 'mauer' });
    }
    return a.length ? { daten: a, kasten } : null;
  }
