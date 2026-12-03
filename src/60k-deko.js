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
    ampel: { name: 'Startampel', farbe: '#e0463c', quer: true, kaesten: (halb) => {
      const W = halb + (typeof TRACK_KERB_W === 'number' ? TRACK_KERB_W : 2.2) + 2.5, K = [];
      for (const sx of [-W, W]) K.push({ x: sx, z: 0, y0: 0, sx: 0.9, sy: 11.5, sz: 0.9, c: [0.55, 0.57, 0.6], kol: true });
      K.push({ x: 0, z: 0, y0: 10.6, sx: 2 * W + 0.9, sy: 1.0, sz: 0.9, c: [0.2, 0.21, 0.23] });
      K.push({ x: 0, z: 0, y0: 7.8, sx: 9, sy: 2.6, sz: 0.8, c: [0.07, 0.07, 0.08] });
      for (let i = 0; i < 5; i++) K.push({ x: -3.6 + i * 1.8, z: -0.45, y0: 8.6, sx: 1.0, sy: 1.0, sz: 0.2, c: [0.95, 0.12, 0.1], licht: true });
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
  };
  const DEKO_REIHE = ['ampel', 'mauer', 'flutlicht', 'tribuene'];
  // v1.7.70 BESTELLT: "Die Richtung, in die Deko-Assets aufgestellt werden, sollte im Editor klar werden." Vorderseite im
  // eigenen System (x quer, z laengs): Tribuene und Flutlicht schauen nach -x (zur Fahrbahn), die Lampen der Startampel
  // nach -z (zu den anfahrenden Autos). Die Mauer hat keine Vorderseite (Linie in Laengsrichtung).
  const DEKO_VORN = { ampel: [0, -1], tribuene: [-1, 0], flutlicht: [-1, 0], mauer: null };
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
  // Steht ein Stueck auf Fahrbahn oder Randstein? (Ampel: nur ihre Pfosten zaehlen.)
  function dekoAufBahn(d, pts, halb, kerb) {
    const grenze = halb + kerb + 0.6, g2 = grenze * grenze;
    for (const K of dekoGrundriss(d, pts, halb)) {
      if (d.art === 'ampel' && !K.kol) continue;
      const e = K.ecken, proben = [[K.x, K.y]];
      for (let i = 0; i < 4; i++) {
        const a = e[i], b = e[(i + 1) % 4], n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
        for (let s = 0; s < n; s++) proben.push([a[0] + (b[0] - a[0]) * s / n, a[1] + (b[1] - a[1]) * s / n]);
      }
      for (const q of proben) for (const p of pts) { const dx = p.x - q[0], dy = p.y - q[1]; if (dx * dx + dy * dy < g2) return true; }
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
    const w = (art === 'tribuene' || art === 'flutlicht') && b < 0 ? 180 : 0;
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
      const fb = DEKO_ARTEN[d.art].farbe;
      for (const K of dekoGrundriss(d, pts, halb)) {
        const pkt = K.ecken.map((e) => e[0].toFixed(1) + ',' + e[1].toFixed(1)).join(' ');
        h += '<polygon points="' + pkt + '" fill="' + fb + '" fill-opacity="' + (K.kol ? 0.95 : 0.55) + '" stroke="' + (i === sel ? '#ffe14d' : '#0b0d12') + '" stroke-width="' + (i === sel ? 1.2 : 0.4) + '"/>';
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
      z.textContent = (dekoModus.sel >= 0 ? t('Ausgewählt: tippe auf die Karte, um es dorthin zu setzen.') : dekoModus.typ ? t('Tippe auf die Karte, um es zu setzen.') : t('Objekt wählen oder antippen.')) + ' ' + t('{n} Objekte').replace('{n}', n);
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
  function dekoLoeschen() {
    if (!dekoModus || dekoModus.sel < 0) return;
    const liste = dekoListe(currentTrackTiles);
    liste.splice(dekoModus.sel, 1);
    dekoModus.sel = -1;
    dekoSpeichern(currentTrackTiles, liste); refreshTrackPreview(); dekoLeisteZeigen();
  }
  function dekoTyp(art) {
    if (!dekoModus || !DEKO_ARTEN[art]) return;
    dekoModus.typ = art; dekoModus.sel = -1;
    refreshTrackPreview(); dekoLeisteZeigen();
  }
  if ($('track-deko')) $('track-deko').onclick = () => { if (!dekoStart()) showHudToast(t('Erst eine Strecke bauen')); };
  if ($('track-deko-fertig')) $('track-deko-fertig').onclick = () => dekoEnde();
  if ($('track-deko-links')) $('track-deko-links').onclick = () => dekoDrehen(-15);
  if ($('track-deko-rechts')) $('track-deko-rechts').onclick = () => dekoDrehen(15);
  if ($('track-deko-weg')) $('track-deko-weg').onclick = () => dekoLoeschen();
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
    const pts = trackGeschlossen(trackCenterline(tiles)), halb = typeof vfHalbW === 'function' ? vfHalbW() : TRACK_HALF_W;
    const a = [], kasten = [], orte = [], lampen = { an: [[], [], [], [], []], aus: [[], [], [], [], []] }, licht = { punkte: [], flecken: [] };
    let ziel = a;   // v1.7.68: Lampen der Startampel in eigene Felder (an/aus je Lampe)
    const flaeche = (P, c) => { for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(P[i][0], P[i][1], P[i][2], c[0], c[1], c[2]); };
    const kasten6 = (ecke, y0, y1, s) => {
      flaeche([ecke(-1, y1, -1), ecke(1, y1, -1), ecke(1, y1, 1), ecke(-1, y1, 1)], s(1.0));
      flaeche([ecke(-1, y0, -1), ecke(1, y0, -1), ecke(1, y1, -1), ecke(-1, y1, -1)], s(0.78));
      flaeche([ecke(-1, y0, 1), ecke(1, y0, 1), ecke(1, y1, 1), ecke(-1, y1, 1)], s(0.86));
      flaeche([ecke(-1, y0, -1), ecke(-1, y0, 1), ecke(-1, y1, 1), ecke(-1, y1, -1)], s(0.7));
      flaeche([ecke(1, y0, -1), ecke(1, y0, 1), ecke(1, y1, 1), ecke(1, y1, -1)], s(0.92));
    };
    for (const d of liste) {
      const o = dekoOrt(d, pts);
      if (!o) continue;
      const r = o.h * Math.PI / 180, F = [Math.sin(r), -Math.cos(r)], R = [Math.cos(r), Math.sin(r)];
      let rad = 0;
      for (const K of DEKO_ARTEN[d.art].kaesten(halb)) {
        const ecke = (u, y, v) => { const lx = K.x + u * K.sx / 2, lz = K.z + v * K.sz / 2; return [o.x + R[0] * lx + F[0] * lz, y, o.y + R[1] * lx + F[1] * lz]; };
        const y0 = K.y0, y1 = K.y0 + K.sy, c = K.c, hell = K.licht ? 1.25 : 1;
        const s = (f) => [Math.min(1, c[0] * f * hell), Math.min(1, c[1] * f * hell), Math.min(1, c[2] * f * hell)];
        if (d.art === 'ampel' && K.licht) {
          // Lampe i (von links): an = hellrot, aus = dunkelrot; gezeichnet nach VF.ampelAn.
          const li = Math.max(0, Math.min(4, Math.round((K.x + 3.6) / 1.8)));
          ziel = lampen.an[li]; kasten6(ecke, y0, y1, (f) => [Math.min(1, 1.0 * f), 0.16 * f, 0.1 * f]);
          ziel = lampen.aus[li]; kasten6(ecke, y0, y1, (f) => [0.26 * f, 0.04 * f, 0.04 * f]);
          ziel = a;
        } else kasten6(ecke, y0, y1, s);
        if (K.kol) {
          const cx = o.x + R[0] * K.x + F[0] * K.z, cy = o.y + R[1] * K.x + F[1] * K.z;
          kasten.push({ x: cx, y: cy, h: o.h, L: K.sz, B: K.sx, r: Math.hypot(K.sx, K.sz) / 2 });
        }
        rad = Math.max(rad, Math.hypot(K.x, K.z) + Math.hypot(K.sx, K.sz) / 2);
      }
      orte.push([o.x, o.y, rad]);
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
    return a.length ? { daten: a, kasten, orte, lampen: lampen.an.some((x) => x.length) ? lampen : null, licht: licht.punkte.length ? licht : null } : null;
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
      if (auf <= 0.02) continue;
      const kmhNeu = kmh * (1 - 0.92 * auf);
      st.speedKmh = kmhNeu;
      vfDriftExtern(kmh ? kmhNeu / kmh : 1, 0, 0);
      if (nr === 1 && VF.dp) VF.dpKmh = st.speedKmh;
      const vnMs = Math.abs(kmh) * auf * REAL_SCALE / 3.6;
      if (VF.dekoStossAt === undefined || rennZeitJetzt() - VF.dekoStossAt > 350) {
        VF.dekoStossAt = rennZeitJetzt();
        padRumble(Math.min(1, 0.25 + vnMs * 0.04), Math.min(1, 0.25 + vnMs * 0.04), 60, 'crash', nr);
        if (vnMs > 0.8 && typeof playCrashFxStaerke === 'function') playCrashFxStaerke(vnMs);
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
      kasten.push({ x: (p0[0] + p1[0]) / 2, y: (p0[1] + p1[1]) / 2, h: Math.atan2(dx, -dy) * 180 / Math.PI, L: l + 0.05, B: dick, r: l / 2 + dick });
    }
    return a.length ? { daten: a, kasten } : null;
  }
