  // ==================================================================================================
  // INDEQ GRAVEL PARK: FREIE FLAECHE, SAND, POLLER, STARTAMPEL (Gnen54, 22.12.2026, WIP)
  // ==================================================================================================
  // BESTELLT (Gnen54, 22.12.2026): "Das heisst jetzt InDeQ Gravel Park ... eine Mischung aus Asphalt und Naturstrecke",
  // "Streckenlayout so, wie es in der DXF-Datei dargestellt wird", "kein Kiesbett, sondern einfach lose Strecke wie
  // festgefahrener Sand ... Richtung Rallye-Strecke". "Dort, wo die Poller sitzen, soll der Startpunkt sein. Auf dem mittleren
  // Poller eine simple Startampel in der Form der bisherigen Boxenampel, also nur rot und unten gruen." Mittlerer Poller =
  // festes Hindernis (Entscheidung 22.12.).
  //
  // Die Bahn ist unterschiedlich breit (16-37 Einheiten), eine feste halbe Breite um die Mittellinie passt nicht. Darum traegt
  // die Strecken-JSON (tools/strecken/gravelpark_bau.py) ein Raster der DXF-Flaeche: 0 = neben der Bahn, 1 = Asphalt,
  // 2 = Sand (nach dem Druckbild). "Neben der Bahn" heisst hier: die Wagenmitte liegt ausserhalb der DXF-Flaeche. Sand hat
  // weniger Griff (VF_GP.sandGriff), bremst aber nicht (kein Kiesbett). Die Poller sind feste Kaesten (VF.dekoKasten, wie die
  // Boxenmauer); die NPCs fahren durch eine der beiden Gassen zwischen den Pollern (vfNpcKorridor).
  // 25.12.2026 BESTELLT (Gnen54): "upgrade InDeQ Gravel Park um Panzerstrecke", "Gelaendestruktur mit tiefen Panzerspuren". Raster 6 =
  // Panzerstrecke (tools/strecken/gravelpark_panzer.py): nie "neben der Bahn". NPCs bleiben auf der bisherigen Runde (vfGpRand).
  const VF_GP = { sandGriff: 0.74, pollerH: 1.3, rand: 0.35, panzerGriff: 0.70, federung: 0.05 };

  // RLE (Wert, Anzahl, ...) -> Uint8Array; einmal beim Laden.
  function vfRasterDekodieren(r) {
    if (!r || !Array.isArray(r.rle) || !(r.nx > 0) || !(r.ny > 0)) return null;
    const b = new Uint8Array(r.nx * r.ny);
    let k = 0;
    for (let i = 0; i + 1 < r.rle.length; i += 2) { const v = r.rle[i], z = r.rle[i + 1]; b.fill(v, k, Math.min(b.length, k + z)); k += z; }
    return { x0: r.x0, y0: r.y0, d: r.d || 1, nx: r.nx, ny: r.ny, b };
  }
  // Belag an (x, y): -1 ohne Raster, 0 neben der Bahn, 1 Asphalt, 2 Sand.
  function vfRasterBelag(x, y) {
    const R = VF.frei && VF.frei.raster;
    if (!R) return -1;
    const ix = Math.round((x - R.x0) / R.d), iy = Math.round((y - R.y0) / R.d);
    return ix >= 0 && iy >= 0 && ix < R.nx && iy < R.ny ? R.b[iy * R.nx + ix] : 0;
  }
  // 22.12.2026 (Servicebereich, Karte "Curb wie Toerner, Ein-/Ausfahrt an Enden"): 3 = Servicebereich (Asphalt, Boxengasse),
  // 4 = Platte des Steg-Curbs (rattert). Beides ist nicht "neben der Bahn".
  function vfRasterGasse(x, y) { return vfRasterBelag(x, y) === 3; }
  function vfRasterSteg(x, y) { return vfRasterBelag(x, y) === 4; }
  // Griff-Faktor fuer das Spielerauto (1 ausser auf Sand).
  // 23.12.2026: Raster 5 = Auslauf neben Sand (Gnen54: "zu frueh abgebremst"): keine Abseitsbremse, Griff wie Sand.
  function vfSandGriff(x, y) {
    const b = vfRasterBelag(x, y);
    if (b === 6) return VF_GP.panzerGriff;
    return b === 2 || b === 5 ? VF_GP.sandGriff : 1;
  }

  // Poller als Stosskaesten (Format VF.dekoKasten: Mitte, Richtung h in Grad, Laenge L laengs h, Breite B), aus der JSON
  // (kaesten, von gravelpark_bau.py aus den Poller-Umrissen der DXF angenaehert).
  function vfHindernisKaesten(kaesten) {
    return (kaesten || []).filter((k) => k && k.L > 0 && k.B > 0)
      .map((k) => ({ x: k.x, y: k.y, h: k.h || 0, L: k.L, B: k.B, r: Math.hypot(k.L, k.B) / 2, gp: true }));
  }

  // Freie Querlagen der NPCs je Mittellinienpunkt an den Pollern: Liste von [lo, hi] (Wagenmitte, mit halber Wagenbreite und
  // Rand), null wo nichts im Weg steht. iv: zum Lenken, laengs grosszuegig (2,5 Wagenlaengen, die Gasse wird frueh gewaehlt);
  // eng: nur neben den Pollern (halbe Wagenlaenge), dort haelt vfNpcKorridorHalt den Wagen physisch in der Gasse.
  // Rechnet einmal je Strecke (Index-unabhaengig, auch in der Gegenrichtung).
  function vfNpcKorridor(pts, nrm) {
    const K = (VF.dekoKasten || []).filter((k) => k.gp);
    if (!K.length || !pts || !nrm) return null;
    if (VF.npcKorr && VF.npcKorr.pts === pts) return VF.npcKorr;
    const n = pts.length, w = VF_AUTO.B * 0.5 + VF_GP.rand, Q = 22, st = 0.2;
    const innen = (x, y, k, laengs) => {
      const r = k.h * Math.PI / 180, fx = Math.sin(r), fy = -Math.cos(r), lx = Math.cos(r), ly = Math.sin(r);
      const dx = x - k.x, dy = y - k.y;
      return Math.abs(dx * fx + dy * fy) <= k.L / 2 + laengs && Math.abs(dx * lx + dy * ly) <= k.B / 2 + w;
    };
    const gassen = (laengs) => {
      const iv = new Array(n).fill(null);
      for (let i = 0; i < n; i++) {
        const p = pts[i], nr = nrm[i];
        const nah = K.filter((k) => Math.hypot(p.x - k.x, p.y - k.y) < k.r + laengs + 4);
        if (!nah.length) continue;
        const L = [];
        let a = null;
        for (let q = -Q; q <= Q + 1e-9; q += st) {
          const x = p.x + nr.x * q, y = p.y + nr.y * q;
          const frei = !nah.some((k) => innen(x, y, k, laengs)) && vfRasterBelag(x, y) !== 0;
          if (frei && a === null) a = q;
          if ((!frei || q + st > Q) && a !== null) { const b = frei ? q : q - st; if (b - a > 0.15) L.push([a, b]); a = null; }
        }
        if (L.length) iv[i] = L;
      }
      return iv;
    };
    VF.npcKorr = { pts, iv: gassen(VF_AUTO.L * 2.5), eng: gassen(VF_AUTO.L * 0.5) };
    return VF.npcKorr;
  }
  // q auf die naechste freie Gasse am Punkt j ziehen (wahl: Querlage, nach der die Gasse gewaehlt wird; liste: iv oder eng).
  function vfNpcKorridorKlemmen(j, q, wahl, liste) {
    const Kr = VF.npcKorr, L = Kr && Kr.pts === VF.pts && (liste || Kr.iv)[j];
    if (!L) return q;
    let best = L[0], bd = Infinity;
    for (const g of L) { const d = wahl < g[0] ? g[0] - wahl : wahl > g[1] ? wahl - g[1] : 0; if (d < bd) { bd = d; best = g; } }
    return Math.max(best[0], Math.min(best[1], q));
  }
  // Nach dem Fahrschritt: neben den Pollern den Wagen in seiner Gasse halten (wie eine Wand: Querbewegung weg). prj wie in
  // vfNpcSteuern (idx, q, cx, cy, nx, ny).
  function vfNpcKorridorHalt(npc, prj) {
    const Kr = VF.npcKorr;
    if (!Kr || Kr.pts !== VF.pts || !Kr.eng[prj.idx]) return;
    const q = vfNpcKorridorKlemmen(prj.idx, prj.q, prj.q, Kr.eng);
    if (Math.abs(q - prj.q) < 1e-4) return;
    npc.x = prj.cx + prj.nx * q; npc.y = prj.cy + prj.ny * q; prj.q = q;
    npc.vy = 0; npc.r *= 0.5;
  }

  // ---- Flatterband und Leitpfosten an den Sandabschnitten (22.12.2026, Gnen54: "Flatterband und diese Pfosten" wie bei der
  // Infinite Rallye, "kannst du das von dort uebernehmen?" - "ok") ----
  // Ketten aus der JSON (baender, gravelpark_bau.py: Knoten 3 Einheiten, 1,3 vor der DXF-Kante, wo innen Sand liegt), Pfosten an
  // jedem 2. Knoten. Aussehen aus der Rallye (vfRallyePollerMeshAdd 'leit', vfRallyeBandMeshAdd). Der Spieler schleudert Pfosten
  // weg (Flug wie in der Rallye) und reisst das Band an den Stuecken, die er beruehrt.
  const VF_GP_BAND = { hoehe: 0.9, pfostenH: 0.52, rad: 0.22 };
  function vfGpBandStart() {
    VF.gpBand = null;
    const K = VF.frei && Array.isArray(VF.frei.baender) ? VF.frei.baender : null;
    if (!K || !K.length || typeof vfRallyeBandMeshAdd !== 'function' || typeof vfRallyePollerMeshAdd !== 'function') return;
    const ketten = [], pfosten = [], C = VF_GP_BAND;
    for (const k of K) {
      if (!Array.isArray(k) || k.length < 2) continue;
      const kette = { nodes: k.map((p) => ({ x: p[0], y: C.hoehe, z: p[1] })), riss: new Uint8Array(k.length) };
      ketten.push(kette);
      for (let i = 0; i < k.length; i += 2) {
        const a = k[Math.max(0, i - 1)], b = k[Math.min(k.length - 1, i + 1)];
        let fx = b[0] - a[0], fz = b[1] - a[1]; const l = Math.hypot(fx, fz) || 1; fx /= l; fz /= l;
        pfosten.push({ typ: 'leit', x: k[i][0], z: k[i][1], cy: C.pfostenH, hh: C.pfostenH, rad: C.rad, fx, fz, rx: -fz, rz: fx,
          hit: false, settled: false, vx: 0, vy: 0, vz: 0, angX: 0, angY: 0, angZ: 0, wx: 0, wy: 0, wz: 0, kette, i });
      }
    }
    VF.gpBand = { ketten, pfosten, t: 0, lx: null, ly: null, gl: null, buf: null };
  }
  // Je Physikschritt (Spieler 1): Treffer und Flug der Pfosten, Risse im Band.
  function vfGpBandSchritt(dt, nr) {
    const B = VF.gpBand;
    if (!B || !(dt > 0) || !isFinite(VF.x)) return;
    B.t += dt;
    const vx = B.lx === null ? 0 : (VF.x - B.lx) / dt, vz = B.ly === null ? 0 : (VF.y - B.ly) / dt;
    B.lx = VF.x; B.ly = VF.y;
    const v = Math.min(200, Math.hypot(vx, vz));
    const rad = (VF.h || 0) * Math.PI / 180, fx = Math.sin(rad), fz = -Math.cos(rad), rx = Math.cos(rad), rz = Math.sin(rad);
    const hw = VF_AUTO.B * 0.56, hl = VF_AUTO.L * 0.54;
    const ton = (typ) => { if (typeof vfRallyePollerTon === 'function') vfRallyePollerTon(B, typ); };
    for (const p of B.pfosten) {
      if (p.hit) continue;
      const dx = p.x - VF.x, dz = p.z - VF.y;
      if (Math.abs(dx) > 12 || Math.abs(dz) > 12) continue;
      const lx = dx * rx + dz * rz, lz = dx * fx + dz * fz;
      if (Math.abs(lx) < hw + p.rad && Math.abs(lz) < hl + p.rad && v > 0.5) {
        p.hit = true;
        const sg = lx >= 0 ? 1 : -1, imp = Math.max(8, v), j = Math.random() - 0.5;
        p.vx = vx * 1.24 + (rx * sg * (0.36 + Math.abs(j) * 0.35) + fx * 0.25) * imp * 0.45;
        p.vz = vz * 1.24 + (rz * sg * (0.36 + Math.abs(j) * 0.35) + fz * 0.25) * imp * 0.45;
        p.vy = 4.6 + Math.min(14.5, imp * 0.34) + Math.random() * 2.8;
        p.wx = (6 + Math.random() * 8) * (Math.random() < 0.5 ? 1 : -1); p.wy = (4 + Math.random() * 7) * sg; p.wz = (6 + Math.random() * 8) * (Math.random() < 0.5 ? 1 : -1);
        if (p.i > 0) p.kette.riss[p.i - 1] = 1;
        p.kette.riss[p.i] = 1;
        if (typeof padRumble === 'function') padRumble(0.28, 0.22, 70, 'kerb', nr);
        ton('leit');
      }
    }
    for (const K of B.ketten) {
      const N = K.nodes;
      for (let i = 0; i + 1 < N.length; i++) {
        if (K.riss[i]) continue;
        const a = N[i], b = N[i + 1];
        if (Math.abs(a.x - VF.x) > 12 || Math.abs(a.z - VF.y) > 12) continue;
        const ex = b.x - a.x, ez = b.z - a.z, l2 = ex * ex + ez * ez || 1;
        const u = Math.max(0, Math.min(1, ((VF.x - a.x) * ex + (VF.y - a.z) * ez) / l2));
        if (Math.hypot(a.x + ex * u - VF.x, a.z + ez * u - VF.y) < hw) { K.riss[i] = 1; ton('band'); }
      }
    }
    for (const p of B.pfosten) {
      if (!p.hit || p.settled) continue;
      p.vy -= 18 * dt;
      const air = Math.exp(-0.35 * dt);
      p.vx *= air; p.vz *= air;
      p.x += p.vx * dt; p.cy += p.vy * dt; p.z += p.vz * dt;
      p.angX += p.wx * dt; p.angY += p.wy * dt; p.angZ += p.wz * dt;
      const gY = Math.min(0.18, p.hh * 0.26);
      if (p.cy <= gY) {
        p.cy = gY;
        if (Math.abs(p.vy) > 1.4) { p.vy = -p.vy * 0.36; p.vx *= 0.62; p.vz *= 0.62; p.wx *= 0.55; p.wy *= 0.55; p.wz *= 0.55; }
        else {
          p.vy = 0; p.vx *= 0.72; p.vz *= 0.72; p.wx *= 0.5; p.wy *= 0.5; p.wz *= 0.5;
          if (Math.hypot(p.vx, p.vz) < 0.25) { p.vx = 0; p.vz = 0; p.wx = 0; p.wy = 0; p.wz = 0; p.settled = true; }
        }
      }
    }
  }
  // Aus vfSzeneMalen: Pfosten und flatterndes Band in einem Puffer (je Bild neu, das Band bewegt sich im Wind).
  function vfGpBandMalen(gl, L, zeichne) {
    const B = VF.gpBand;
    if (!B) return;
    const a = B.arr || (B.arr = []);
    a.length = 0;
    for (const p of B.pfosten) vfRallyePollerMeshAdd(a, p);
    let k = 0;
    for (const K of B.ketten) {
      let lauf = [K.nodes[0]];
      for (let i = 0; i + 1 < K.nodes.length; i++) {
        if (K.riss[i]) { if (lauf.length > 1) vfRallyeBandMeshAdd(a, lauf, B.t * 6 + k++); lauf = [K.nodes[i + 1]]; }
        else lauf.push(K.nodes[i + 1]);
      }
      if (lauf.length > 1) vfRallyeBandMeshAdd(a, lauf, B.t * 6 + k++);
    }
    if (a.length < 18) return;
    if (B.gl !== gl || !B.buf) { B.gl = gl; B.buf = gl.createBuffer(); }
    gl.bindBuffer(gl.ARRAY_BUFFER, B.buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.DYNAMIC_DRAW);
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    zeichne({ b: B.buf, n: a.length / 6 }, VF_EINS);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
  }

  // ---- Fahrzeuge: nur Rallye-/Offroad-Autos (22.12.2026, Gnen54: "Diese Strecke dann nur fuer solche Fahrzeuge oder auch 4WD
  // oder Rallye Fahrzeuge freigeben") - dieselbe Liste und Wahl wie die Infinite Rallye (VF_RALLYE_AUTOS, eigene Modelle kommen
  // dort dazu).
  function vfIstGravelModus() {
    try {
      if (typeof fahrModusVirtuell === 'function' && !fahrModusVirtuell()) return false;
      if (typeof im !== 'undefined' && im && im.raum) return false;
      return typeof vfFreiWahl === 'function' && vfFreiWahl() === 'gravelpark' && typeof VF_RALLYE_AUTOS !== 'undefined';
    } catch (e) { return false; }
  }

  // ---- Startampel auf dem mittleren Poller: Form der Boxenampel, oben Rot, unten Gruen ----
  // Rot, solange die Startampel der Fahrt laeuft (VF.ampel), sonst Gruen.
  function vfStartAmpelBereit(gl) {
    const A = VF.frei && VF.frei.startAmpel;
    if (!A || typeof vfBoxAmpelDaten !== 'function') return null;
    const B = VF.gpAmpel;
    if (B && B.gl === gl && B.frei === VF.frei) return B.puffer ? B : null;
    VF.gpAmpel = { gl, frei: VF.frei, puffer: null };
    try {
      const f = A.f || [-1, 0], fl = Math.hypot(f[0], f[1]) || 1, F = [f[0] / fl, f[1] / fl];
      const D = vfBoxAmpelDaten({ x: A.x, y: A.y, F, Q: [-F[1], F[0]] });
      const h = typeof A.h === 'number' && A.h >= 0 ? A.h + vfGpReliefH(A.x, A.y) : VF_GP.pollerH;   // 23.12.2026: h 0 = bodengleich
      const puffer = (arr) => {
        for (let i = 1; i < arr.length; i += 6) arr[i] += h;
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b, n: arr.length / 6 };
      };
      VF.gpAmpel.puffer = { koerper: puffer(D.koerper), rotAn: puffer(D.lampen.rotAn), rotAus: puffer(D.lampen.rotAus),
        gruenAn: puffer(D.lampen.gruenAn), gruenAus: puffer(D.lampen.gruenAus) };
    } catch (e) { VF.gpAmpel.puffer = null; log('Startampel Poller: ' + e.message, 'warn'); return null; }
    return VF.gpAmpel;
  }
  function vfStartAmpelMalen(gl, L, zeichne) {
    const B = vfStartAmpelBereit(gl);
    if (!B) return;
    const rot = !!VF.ampel, P = B.puffer;
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    zeichne(P.koerper, VF_EINS);
    zeichne(rot ? P.rotAn : P.rotAus, VF_EINS);
    zeichne(rot ? P.gruenAus : P.gruenAn, VF_EINS);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
  }

  // Grasbueschel (Dreiecke, stride Werte je Ecke, x/z an 0/2) nur, wo alle Ecken mit etwas Abstand neben der DXF-Flaeche stehen.
  function vfRasterRasenAn(x, y) {   // wie vfRasterNurRasen, fuer einen Punkt (Halme der neuen Grafik, 60r)
    const n = (px, py) => { const b = vfRasterBelag(px, py); return b === 0 || b === 5; };
    return n(x, y) && n(x + 0.9, y) && n(x - 0.9, y) && n(x, y + 0.9) && n(x, y - 0.9);
  }
  function vfRasterNurRasen(a, stride) {
    if (!a || !(VF.frei && VF.frei.raster)) return a;
    const aus = [], T = stride * 3, R = 0.9;
    const nb = (x, y) => { const b = vfRasterBelag(x, y); return b === 0 || b === 5; };
    const frei = (x, y) => nb(x, y) && nb(x + R, y) && nb(x - R, y) && nb(x, y + R) && nb(x, y - R);
    for (let i = 0; i + T <= a.length; i += T) {
      if (frei(a[i], a[i + 2]) && frei(a[i + stride], a[i + stride + 2]) && frei(a[i + 2 * stride], a[i + 2 * stride + 2])) for (let k = 0; k < T; k++) aus.push(a[i + k]);
    }
    return aus;
  }

  // Abstand der Wagenmitte bis zur DXF-Kante je Mittellinienpunkt und Seite (plus = in nrm-Richtung), fuer die Sicherheitsgrenze
  // der NPCs (sonst halb + 3,2: auf der breiten Bahn klebten sie in der Sandkehre an einer unsichtbaren Wand).
  function vfGpRand(pts, nrm) {
    if (!(VF.frei && VF.frei.raster) || !pts || !nrm) return null;
    if (VF.gpRand && VF.gpRand.pts === pts) return VF.gpRand;
    const n = pts.length, plus = new Float32Array(n), minus = new Float32Array(n), w = VF_AUTO.B * 0.5;
    for (let i = 0; i < n; i++) {
      const p = pts[i], nr = nrm[i];
      for (const sg of [1, -1]) {
        let q = 0;
        while (q < 40) {   // nur Fahrbahn (Asphalt, Sand) - Steg und Servicebereich sind fuer Rennlinien Rand
          const b = vfRasterBelag(p.x + nr.x * sg * (q + 0.25), p.y + nr.y * sg * (q + 0.25));
          if (b !== 1 && b !== 2) break;
          q += 0.25;
        }
        (sg > 0 ? plus : minus)[i] = Math.max(1, q - w);
      }
    }
    VF.gpRand = { pts, plus, minus };
    return VF.gpRand;
  }

  // ---- 23.12.2026 (Gnen54): Gelaende in den Sandpassagen ----------------------------------------------------------
  // BESTELLT: "Die Sandpassagen muessten wesentlich mehr ausgefahren sein, zum Beispiel Spurrillen ... ein bisschen mehr
  // Gelaende, aber nicht so extrem wie in Lukes Rallye." Hoehenfeld aus gravelpark_bau.py (relief: uint8 * skala, Einheiten),
  // nur auf Sand, zum Asphalt hin 0. Die Matte-Szene ist mit demselben Feld angehoben; Autos und NPCs stehen ueber vier
  // Radpunkte darauf (Nicken, Rollen wie vfGelHz).
  function vfGpReliefDekodieren(r) {
    if (!r || !r.daten || !(r.nx > 1) || !(r.ny > 1)) return null;
    try {
      const b = atob(r.daten), n = r.nx * r.ny;
      if (b.length !== n) return null;
      const h = new Float32Array(n), k = r.skala || 0.004, b0 = r.basis || 0;
      let lo = Infinity, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (let i = 0; i < n; i++) {
        const v = b.charCodeAt(i) * k + b0; h[i] = v;
        if (v < -0.02) { const ix = i % r.nx, iy = (i - ix) / r.nx; lo = Math.min(lo, v); x0 = Math.min(x0, ix); x1 = Math.max(x1, ix); y0 = Math.min(y0, iy); y1 = Math.max(y1, iy); }
      }
      // 23.12.2026 Senke am Start: Bereich unter 0, dort wird der Rasenboden mit abgesenkt (vfGpBodenY)
      // 25.12.2026 Panzerstrecke: sie liegt auch unter 0, deckt aber einen viel groesseren Kasten ab. Dann nennt die JSON den Kasten der
      // Startsenke (r.senke), und der Wiesenboden unter der Panzerstrecke kommt aus vfGpTiefBauen.
      const senke = Array.isArray(r.senke) ? { x0: r.senke[0], x1: r.senke[1], y0: r.senke[2], y1: r.senke[3] } : lo < 0 ? { x0: r.x0 + (x0 - 1) * r.d, x1: r.x0 + (x1 + 1) * r.d, y0: r.y0 + (y0 - 1) * r.d, y1: r.y0 + (y1 + 1) * r.d } : null;
      const aus = { x0: r.x0, y0: r.y0, d: r.d, nx: r.nx, ny: r.ny, h, senke, tief: null };
      if (Array.isArray(r.senke)) aus.tief = vfGpTiefBauen(aus);
      return aus;
    } catch (e) { return null; }
  }
  function vfGpReliefH(x, y) {
    const R = VF.frei && VF.frei.relief;
    if (!R) return 0;
    const fx = (x - R.x0) / R.d, fy = (y - R.y0) / R.d;
    if (!(fx >= 0 && fy >= 0 && fx < R.nx - 1 && fy < R.ny - 1)) return 0;
    const ix = Math.floor(fx), iy = Math.floor(fy), ux = fx - ix, uy = fy - iy, k = iy * R.nx + ix, A = R.h;
    return A[k] * (1 - ux) * (1 - uy) + A[k + 1] * ux * (1 - uy) + A[k + R.nx] * (1 - ux) * uy + A[k + R.nx + 1] * ux * uy;
  }
  const vfGpHzMerk = { x: NaN, y: NaN, h: NaN, r: null };
  // PR Gnen54 (27.12.2026): Standhoehe eines Rads = Gelaende plus Matte, wo Matte liegt (Raster 0 = Wiese daneben).
  function vfGpStandH(x, y) { return vfGpReliefH(x, y) + (vfRasterBelag(x, y) > 0 ? vfMatteHoch() : 0); }
  function vfGpHz(x, y, hGrad) {
    const M = vfGpHzMerk;
    if (M.x === x && M.y === y && M.h === hGrad && M.r) return M.r;
    const w = hGrad * Math.PI / 180, fx = Math.sin(w), fy = -Math.cos(w), rx = -fy, ry = fx;
    const L2 = VF_AUTO.L * 0.36, B2 = VF_AUTO.B * 0.42;
    const zFL = vfGpStandH(x + fx * L2 - rx * B2, y + fy * L2 - ry * B2);
    const zFR = vfGpStandH(x + fx * L2 + rx * B2, y + fy * L2 + ry * B2);
    const zRL = vfGpStandH(x - fx * L2 - rx * B2, y - fy * L2 - ry * B2);
    const zRR = vfGpStandH(x - fx * L2 + rx * B2, y - fy * L2 + ry * B2);
    const p = Math.max(-0.2, Math.min(0.2, Math.atan2(((zFL + zFR) - (zRL + zRR)) * 0.5, 2 * L2)));
    const r = Math.max(-0.2, Math.min(0.2, Math.atan2(((zFR + zRR) - (zFL + zRL)) * 0.5, 2 * B2)));
    const o = { z: (zFL + zFR + zRL + zRR) * 0.25, p, r };
    M.x = x; M.y = y; M.h = hGrad; M.r = o;
    return o;
  }
  // Rasenboden (vfBodenGeometrie) in der Senke: unter die Matte (UEBER 0,08) absenken, sonst deckt der ebene Boden sie zu.
  // 25.12.2026 Wiesenboden unter der Panzerstrecke: Ecken im Abstand 1 Einheit auf dem tiefsten Gelaendepunkt ihrer Umgebung (0 = Wiese
  // bleibt eben). Der Randstreifen der Panzerstrecke ist breiter als eine Ecke plus eine Zelle, daneben sinkt die Wiese also nie ab.
  function vfGpTiefBauen(R) {
    const st = Math.round(1 / R.d), nx = Math.floor((R.nx - 1) / st) + 1, nz = Math.floor((R.ny - 1) / st) + 1, v = new Float32Array(nx * nz), S = R.senke;
    let i0 = nx, i1 = -1, j0 = nz, j1 = -1;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const X = R.x0 + i, Z = R.y0 + j;
      if (S && X >= S.x0 && X <= S.x1 && Z >= S.y0 && Z <= S.y1) continue;   // dort vfGpBodenY
      let t = 0;
      for (let b = Math.max(0, j * st - st); b <= Math.min(R.ny - 1, j * st + st); b++) for (let a = Math.max(0, i * st - st); a <= Math.min(R.nx - 1, i * st + st); a++) t = Math.min(t, R.h[b * R.nx + a]);
      if (t > -0.02) continue;
      v[j * nx + i] = t - 0.12; i0 = Math.min(i0, i); i1 = Math.max(i1, i); j0 = Math.min(j0, j); j1 = Math.max(j1, j);
    }
    if (i1 < 0) return null;
    // Kasten um alles Abgesenkte samt Startsenke, ganze Zellen
    let x0 = R.x0 + i0 - 1, x1 = R.x0 + i1 + 1, y0 = R.y0 + j0 - 1, y1 = R.y0 + j1 + 1;
    if (S) { x0 = Math.min(x0, S.x0); x1 = Math.max(x1, S.x1); y0 = Math.min(y0, S.y0); y1 = Math.max(y1, S.y1); }
    return { x0, x1, y0, y1, gx: R.x0, gy: R.y0, nx, nz, v };
  }
  // Wiesenboden im Kasten T (vfGpTiefBauen), Ausschnitt [xa, xb] x [za, zb]: aus(x0, z0, x1, z1, y00, y10, y11, y01) je Viereck.
  // Ebene Zellen einer Reihe werden zusammengefasst.
  function vfGpTiefFeld(y, xa, za, xb, zb, aus) {
    const R = VF.frei.relief, T = R.tief, S = R.senke;
    const E = (i, j) => (i < 0 || j < 0 || i >= T.nx || j >= T.nz ? 0 : T.v[j * T.nx + i]);
    const inS = (x, z) => S && x >= S.x0 && x < S.x1 && z >= S.y0 && z < S.y1;
    for (let z = Math.floor(za); z < zb; z++) {
      const z0 = Math.max(z, za), z1 = Math.min(z + 1, zb), j = z - T.gy;
      if (!(z1 > z0)) continue;
      let lauf = null;
      const zu = (x) => { if (lauf !== null && x > lauf) aus(lauf, z0, x, z1, y, y, y, y); lauf = null; };
      for (let x = Math.floor(xa); x < xb; x++) {
        const x0 = Math.max(x, xa), x1 = Math.min(x + 1, xb), i = x - T.gx;
        if (!(x1 > x0)) continue;
        if (inS(x, z)) {   // Startsenke mit steilen Raendern: halbe Zellen
          zu(x0);
          const xm = (x0 + x1) / 2, zm = (z0 + z1) / 2;
          for (const [p, q] of [[x0, xm], [xm, x1]]) for (const [r, s] of [[z0, zm], [zm, z1]]) aus(p, r, q, s, vfGpBodenY(p, r, y), vfGpBodenY(q, r, y), vfGpBodenY(q, s, y), vfGpBodenY(p, s, y));
          continue;
        }
        const a = E(i, j), b = E(i + 1, j), c = E(i + 1, j + 1), e = E(i, j + 1);
        if (!a && !b && !c && !e) { if (lauf === null) lauf = x0; continue; }
        zu(x0);
        const h = (X, Z) => { const u = X - x, w = Z - z; return Math.min(y, y + (a * (1 - u) + b * u) * (1 - w) + (e * (1 - u) + c * u) * w); };
        aus(x0, z0, x1, z1, h(x0, z0), h(x1, z0), h(x1, z1), h(x0, z1));
      }
      zu(xb);
    }
  }
  // Karte der Strecke (vfLadeKarteSvg bekommt nur Punkte): Mittellinie der Panzerstrecke, wenn die Punkte zu dieser Strecke gehoeren.
  function vfGpKarteNeben(pts) {
    const D = typeof vfFreiCache !== 'undefined' ? vfFreiCache.gravelpark : null, p = pts && pts[0], q = D && D.pts && D.pts[0];
    return D && D.panzer && p && q && p.x === q.x && p.y === q.y ? D.panzer.map((m) => ({ x: m[0], y: m[1] })) : null;
  }
  function vfGpTief() { const R = VF.frei && VF.frei.relief; return R && R.tief ? R.tief : null; }
  // Federung auf der Panzerstrecke: die tiefen Spuren wuerden Auto und Kamera beim Queren von einem Bild aufs naechste versetzen.
  // Zeitlich geglaettet (VF_GP.federung Sekunden), nur auf Raster 6; nach Sprung oder Pause sofort neu.
  function vfGpFedern(H) {
    const F = VF.gpFeder, t = performance.now();
    if (vfRasterBelag(VF.x, VF.y) !== 6) { VF.gpFeder = null; return H; }
    if (!F || t - F.t > 250 || Math.hypot(VF.x - F.x, VF.y - F.y) > 12) { VF.gpFeder = { t, x: VF.x, y: VF.y, z: H.z, p: H.p, r: H.r }; return H; }
    const a = 1 - Math.exp(-(t - F.t) / 1000 / VF_GP.federung);
    F.t = t; F.x = VF.x; F.y = VF.y; F.z += (H.z - F.z) * a; F.p += (H.p - F.p) * a; F.r += (H.r - F.r) * a;
    return { z: F.z, p: F.p, r: F.r };
  }
  function vfGpSenke() { const R = VF.frei && VF.frei.relief; return R && R.senke ? R.senke : null; }
  function vfGpBodenY(x, z, y) { return Math.min(y, vfGpReliefH(x, z) + 0.08 - 0.14); }
