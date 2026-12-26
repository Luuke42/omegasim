  // ==================================================================================================
  // BOXENAMPEL AN DER BOXENAUSFAHRT (Gnen54, 14.12.2026, WIP)
  // ==================================================================================================
  // BESTELLT (Gnen54, 14.12.2026): "am Ausgang der Boxengasse eine Ampel, die zwischen Gruen und Rot wechselt: sind auf der
  // Strecke neben der Boxengasse Fahrzeuge, springt sie auf Rot, sonst steht sie auf Gruen" - weniger Unfaelle beim
  // Herausfahren aus der Box.
  //
  // Nur Rollrennstrecken mit echter Boxengasse aus der DXF (Kachel mit steg, z. B. Toernerschleifen). Die Ampel
  // steht am Ende der Boxenmauer (vfBoxMauerBauen, 60k-deko.js), das in Fahrtrichtung hinten liegt, auf der Seite der
  // Boxengasse, und leuchtet den Autos in der Gasse entgegen: oben Rot, unten Gruen.
  //
  // Rot, solange ein Auto (Spieler, Spieler 2, NPCs) auf der Fahrbahn auf Hoehe der Boxengasse ist (Abschnitt der
  // Mittellinie neben der Boxenmauer, dazu VF_BOXAMPEL.vorlauf Punkte davor). Autos in der Gasse selbst (jenseits der
  // Fahrbahnkante auf der Boxenseite) zaehlen nicht. Gruen erst VF_BOXAMPEL.gruenNachMs nach dem letzten Auto (kein Flackern).
  // Die Ampel zeigt nur an - den Spieler haelt sie nicht auf.
  // 18.12.2026 GEMELDET (Gnen54): "Die NPCs muessen auch die rote Boxenampel beachten" - NPCs in der Gasse halten bei Rot
  // vor der Ampel (vfNpcBoxAmpelHalt, aus vfNpcBoxZiel/vfNpcBoxWeg in 60d) und fahren bei Gruen weiter. Wer beim Umspringen
  // auf Rot nicht mehr vor der Linie anhalten kann, faehrt durch (kein Vollbremsen auf der Linie).
  //
  // Gebaut wird beim ersten Malen der Fahrt (dann steht die Fahrtrichtung fest, auch in der Gegenrichtung).
  const VF_BOXAMPEL = {
    vorlauf: 0,           // Mittellinienpunkte vor dem Beginn der Boxenmauer, die noch zum Rot-Abschnitt zaehlen
    spaeter: 0.35,        // 14.12.2026 GEMELDET (Gnen54): "kann etwas spaeter auf Rot schalten" - das erste Drittel neben der
                          // Gasse zaehlt nicht (wer dort ist, ist noch weit genug weg zum Herausfahren)
    gruenNachMs: 600,     // so lange bleibt sie nach dem letzten Auto noch rot
    mast: 0.45,           // Mast (Bahneinheiten, 1:50 wie DEKO_M)
    hoch: 6.2,            // Oberkante des Gehaeuses
    gehB: 1.3, gehH: 2.7, gehT: 0.8,   // Gehaeuse (Breite, Hoehe, Tiefe)
    lampe: 0.95,          // Kantenlaenge einer Lampe
    seitlich: 0.9,        // Mast so weit neben der Mauerachse zur Gasse hin
    gross: 0.8,           // 14.12.2026 GEMELDET (Gnen54): ganze Ampel auf etwa vier Fuenftel verkleinert
    halt: 1.0,            // 18.12.2026: Haltelinie der NPCs so viele Autolaengen vor dem Ende der Gasse (Ampel)
  };
  var vfBoxAmpelZustand = { rot: false, rotBis: 0 };

  // Index des naechsten Mittellinienpunkts (ganze Runde, einmal beim Bau).
  function vfBoxAmpelNaechster(pts, x, y) {
    let best = 0, bd = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const d = (pts[i].x - x) * (pts[i].x - x) + (pts[i].y - y) * (pts[i].y - y);
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  // Lage der Ampel und Rot-Abschnitt aus Steg und Mittellinie (rein, fuer den Selbsttest): null ohne Boxengasse.
  // Liefert { x, y, F (Fahrtrichtung der Gasse an der Ausfahrt), Q (quer zur Gasse hin), von, bis (Mittellinienindizes,
  // in Fahrtrichtung), seite (+1/-1: Boxenseite bezogen auf nrm) }.
  function vfBoxAmpelOrt(pts, nrm, steg, vorlauf) {
    if (!steg || !steg.pts || steg.pts.length < 2 || !pts || pts.length < 8) return null;
    const P = steg.pts, n = pts.length, A = P[0], E = P[P.length - 1];
    const iA = vfBoxAmpelNaechster(pts, A[0], A[1]), iE = vfBoxAmpelNaechster(pts, E[0], E[1]);
    // Welches Ende liegt in Fahrtrichtung hinten? Das, zu dem es vorwaerts der kuerzere Weg ist.
    const vor = ((iE - iA) % n + n) % n;
    const ausEnde = vor <= n / 2;            // true: P[letzter] ist die Ausfahrt
    const von0 = ausEnde ? iA : iE, bis = ausEnde ? iE : iA;
    let S = ausEnde ? P[P.length - 1] : P[0], S2 = ausEnde ? P[P.length - 2] : P[1];
    // 19.12.2026 GEMELDET (Gnen54): "Die Ampel fuer den Boxenausgang sollte ein Stueck zurueckgesetzt
    // werden ... auf Hoehe der markierten Linie vor dem Boxenausgang" - steg.ampel [x, y]: Mast am naechsten Stegpunkt.
    let zurueck = false;
    if (Array.isArray(steg.ampel) && steg.ampel.length === 2) {
      let j = 0, bd = Infinity;
      for (let k = 0; k < P.length; k++) { const d = (P[k][0] - steg.ampel[0]) ** 2 + (P[k][1] - steg.ampel[1]) ** 2; if (d < bd) { bd = d; j = k; } }
      const k2 = ausEnde ? Math.max(0, j - 1) : Math.min(P.length - 1, j + 1);
      if (k2 !== j) { S = P[j]; S2 = P[k2]; zurueck = true; }
    }
    let fx = S[0] - S2[0], fy = S[1] - S2[1];
    const fl = Math.hypot(fx, fy) || 1; fx /= fl; fy /= fl;
    // Zur Gasse hin: weg von der Mittellinie (die Gasse liegt jenseits des Stegs).
    const m = pts[bis];
    let qx = -fy, qy = fx;
    if ((S[0] - m.x) * qx + (S[1] - m.y) * qy < 0) { qx = -qx; qy = -qy; }
    // Boxenseite bezogen auf die Normalen der Mittellinie (Mitte des Stegs).
    const M = P[Math.floor(P.length / 2)], iM = vfBoxAmpelNaechster(pts, M[0], M[1]);
    const seite = ((M[0] - pts[iM].x) * nrm[iM].x + (M[1] - pts[iM].y) * nrm[iM].y) >= 0 ? 1 : -1;
    // Mast: am hinteren Ende der Mauer (die ist dort um VF_BOXMAUER.kurz kuerzer), etwas zur Gasse hin.
    const kurz = zurueck ? 0 : (typeof VF_BOXMAUER !== 'undefined' ? VF_BOXMAUER.kurz : 0.6) + 0.2;
    const sl = VF_BOXAMPEL.seitlich;
    const spanne = ((bis - von0) % n + n) % n, spaet = Math.round(spanne * (VF_BOXAMPEL.spaeter || 0));
    // 19.12.2026 GEMELDET (Gnen54): "muss die Ampel zur Boxengasse gedreht werden ... zwischen 20 und 30 Grad,
    // sonst sieht der Fahrer aus der Boxengasse die Ampel nicht" - steg.ampelDreh (Grad): Lampen um diesen Winkel zur Gasse hin.
    let F = [fx, fy], Q = [qx, qy];
    // 23.12.2026 GEMELDET (Gnen54, Gravel Park): "die Ampelerkennung fuer Rot muss ein ganzes Stueck vorverlegt werden" -
    // steg.rotVor: so viele Mittellinienpunkte frueher beginnt der Rot-Abschnitt auf der Strecke.
    if (steg.rotVor > 0) vorlauf = (vorlauf || 0) + steg.rotVor;
    if (steg.ampelDreh) {
      const w = steg.ampelDreh * Math.PI / 180, c = Math.cos(w), s = Math.sin(w);
      F = [c * fx - s * qx, c * fy - s * qy]; Q = [c * qx + s * fx, c * qy + s * fy];
    }
    // 23.12.2026 GEMELDET (Gnen54, Gravel Park): "die Boxenampel muss ganz rechts am Ende des Servicebereichs ...
    // sonst sieht Platz eins die Ampel nicht" - steg.ampelXY [x, y]: Mast frei gesetzt, steg.ampelBlick [x, y]: Punkt, von dem
    // aus die Lampen zu sehen sein sollen (Fahrerbox); F zeigt vom Blickpunkt zum Mast (wie die Fahrtrichtung auf die Ampel zu).
    if (Array.isArray(steg.ampelXY) && steg.ampelXY.length === 2) {
      const ax = steg.ampelXY[0], ay = steg.ampelXY[1];
      if (Array.isArray(steg.ampelBlick) && steg.ampelBlick.length === 2) {
        let gx = ax - steg.ampelBlick[0], gy = ay - steg.ampelBlick[1]; const gl = Math.hypot(gx, gy) || 1; gx /= gl; gy /= gl;
        let hx = -gy, hy = gx; if (hx * Q[0] + hy * Q[1] < 0) { hx = -hx; hy = -hy; }
        F = [gx, gy]; Q = [hx, hy];
      }
      return { x: ax, y: ay, F, Q, von: ((von0 + spaet - (vorlauf || 0)) % n + n) % n, bis, seite };
    }
    return { x: S[0] - fx * kurz + qx * sl, y: S[1] - fy * kurz + qy * sl, F, Q,
      von: ((von0 + spaet - (vorlauf || 0)) % n + n) % n, bis, seite };
  }

  // Liegt Mittellinienindex i im Abschnitt von..bis (in Fahrtrichtung, ueber den Rundenanfang hinweg)?
  function vfBoxAmpelImAbschnitt(i, von, bis, n) {
    return ((i - von) % n + n) % n <= ((bis - von) % n + n) % n;
  }

  // Rein (Selbsttest): ist eines der Autos { idx, quer } auf der Fahrbahn neben der Boxengasse?
  function vfBoxAmpelBelegt(O, autos, n, halb) {
    for (const a of autos) {
      if (!a || !(a.idx >= 0)) continue;
      if (a.quer * O.seite > halb * 1.02) continue;   // in der Gasse bzw. auf dem Steg: zaehlt nicht
      if (vfBoxAmpelImAbschnitt(a.idx, O.von, O.bis, n)) return true;
    }
    return false;
  }

  // Dreiecke (x y z r g b): Mast und Gehaeuse in einem Puffer, die beiden Lampen je an/aus.
  function vfBoxAmpelDaten(O) {
    const C = VF_BOXAMPEL, koerper = [], lampen = { rotAn: [], rotAus: [], gruenAn: [], gruenAus: [] };
    // eigenes System: x quer (Q), z laengs (F, Vorderseite der Lampen = -z, zu den Autos in der Gasse)
    const G = C.gross || 1;   // Massstab der ganzen Ampel (um ihren Fusspunkt)
    const pkt = (lx, y, lz) => [O.x + (O.Q[0] * lx + O.F[0] * lz) * G, y * G, O.y + (O.Q[1] * lx + O.F[1] * lz) * G];
    const kasten = (ziel, x, z, y0, sx, sy, sz, c) => {
      const e = (u, y, v) => pkt(x + u * sx / 2, y, z + v * sz / 2);
      const y1 = y0 + sy;
      const fl = (Pt, f) => { for (const i of [0, 1, 2, 0, 2, 3]) ziel.push(Pt[i][0], Pt[i][1], Pt[i][2], Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)); };
      fl([e(-1, y1, -1), e(1, y1, -1), e(1, y1, 1), e(-1, y1, 1)], 1.0);
      fl([e(-1, y0, -1), e(1, y0, -1), e(1, y1, -1), e(-1, y1, -1)], 0.9);
      fl([e(-1, y0, 1), e(1, y0, 1), e(1, y1, 1), e(-1, y1, 1)], 0.8);
      fl([e(-1, y0, -1), e(-1, y0, 1), e(-1, y1, 1), e(-1, y1, -1)], 0.72);
      fl([e(1, y0, -1), e(1, y0, 1), e(1, y1, 1), e(1, y1, -1)], 0.86);
    };
    const gy0 = C.hoch - C.gehH;
    kasten(koerper, 0, 0, 0, 0.9, 0.25, 0.9, [0.5, 0.5, 0.52]);                       // Fuss
    kasten(koerper, 0, 0, 0.25, C.mast, gy0 - 0.25, C.mast, [0.55, 0.57, 0.6]);       // Mast
    kasten(koerper, 0, 0, gy0, C.gehB, C.gehH, C.gehT, [0.08, 0.08, 0.09]);           // Gehaeuse
    // Schirme ueber den Lampen
    const zL = -C.gehT / 2 - 0.06, yRot = gy0 + C.gehH * 0.72, yGruen = gy0 + C.gehH * 0.28;
    for (const y of [yRot, yGruen]) kasten(koerper, 0, -C.gehT / 2 - 0.25, y + C.lampe / 2 + 0.02, C.lampe + 0.2, 0.08, 0.5, [0.06, 0.06, 0.07]);
    // 14.12.2026 GEMELDET (Gnen54): "Signale der Ampel rund, nicht quadratisch" - jede Lampe ist eine runde Scheibe
    // (flacher Zylinder mit 24 Seiten, Achse laengs), davor ein schwarzer Ring als Fassung.
    const r = C.lampe / 2, N = 24;
    const scheibe = (ziel, cy, z0, z1, rad, c) => {
      const p = (k, z) => { const w = k / N * 2 * Math.PI; return pkt(Math.cos(w) * rad, cy + Math.sin(w) * rad, z); };
      const m0 = pkt(0, cy, z0), m1 = pkt(0, cy, z1);
      const dr = (A, B, Cc, f) => { for (const P of [A, B, Cc]) ziel.push(P[0], P[1], P[2], Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)); };
      for (let k = 0; k < N; k++) {
        dr(m0, p(k, z0), p(k + 1, z0), 1.0);                          // Vorderseite (zu den Autos)
        dr(m1, p(k + 1, z1), p(k, z1), 0.6);                          // Rueckseite
        const fs = 0.7 + 0.2 * Math.sin((k + 0.5) / N * 2 * Math.PI);  // Mantel, oben heller
        dr(p(k, z0), p(k + 1, z0), p(k + 1, z1), fs); dr(p(k, z0), p(k + 1, z1), p(k, z1), fs);
      }
    };
    for (const y of [yRot, yGruen]) scheibe(koerper, y, zL + 0.02, -C.gehT / 2 + 0.01, r + 0.12, [0.03, 0.03, 0.035]);   // Fassung
    scheibe(lampen.rotAn, yRot, zL - 0.04, zL + 0.02, r, [1.0, 0.13, 0.08]);
    scheibe(lampen.rotAus, yRot, zL - 0.04, zL + 0.02, r, [0.24, 0.04, 0.04]);
    scheibe(lampen.gruenAn, yGruen, zL - 0.04, zL + 0.02, r, [0.15, 1.0, 0.3]);
    scheibe(lampen.gruenAus, yGruen, zL - 0.04, zL + 0.02, r, [0.03, 0.2, 0.06]);
    return { koerper, lampen };
  }

  // Beim ersten Malen (bzw. nach Streckenwechsel oder neuem Grafikkontext) bauen; null ohne Boxengasse.
  function vfBoxAmpelBereit(gl) {
    const B = VF.boxAmpel;
    if (B && B.pts === VF.pts && B.gl === gl) return B.puffer ? B : null;
    const steg = VF.tiles && VF.tiles[0] && VF.tiles[0].frei ? (VF.tiles.find((x) => x && x.steg) || {}).steg : null;
    const O = steg ? vfBoxAmpelOrt(VF.pts, VF.nrm, steg, VF_BOXAMPEL.vorlauf) : null;
    VF.boxAmpel = { pts: VF.pts, gl, O, puffer: null };
    vfBoxAmpelZustand = { rot: false, rotBis: 0 };
    if (!O) return null;
    try {
      const D = vfBoxAmpelDaten(O);
      const puffer = (arr) => {
        if (VF.gel && typeof vfGelAnheben === 'function') vfGelAnheben(arr, 6, 'h');   // echte Strecken: auf Hoehe der Bahn
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW); return { b, n: arr.length / 6 };
      };
      VF.boxAmpel.puffer = { koerper: puffer(D.koerper), rotAn: puffer(D.lampen.rotAn), rotAus: puffer(D.lampen.rotAus),
        gruenAn: puffer(D.lampen.gruenAn), gruenAus: puffer(D.lampen.gruenAus) };
    } catch (e) { VF.boxAmpel.puffer = null; log('Boxenampel: ' + e.message, 'warn'); return null; }
    return VF.boxAmpel;
  }

  // Je Bild: alle Autos auf der Strecke einsammeln und Rot/Gruen bestimmen.
  function vfBoxAmpelSchritt(O) {
    const n = VF.pts.length, autos = [];
    const ort = (x, y, idx) => { try { return vfOrt(VF.pts, VF.nrm, x, y, idx || 0); } catch (e) { return null; } };
    if (isFinite(VF.x) && isFinite(VF.y)) autos.push(ort(VF.x, VF.y, VF.idx));
    if (VF.p2 && VF.p2.s && isFinite(VF.p2.s.x)) autos.push(ort(VF.p2.s.x, VF.p2.s.y, VF.p2.s.idx));
    for (const npc of (VF.npcs || [])) {
      if (!npc || npc.koAus || npc.derbyAus || npc.raus || !isFinite(npc.x)) continue;
      autos.push(ort(npc.x, npc.y, npc.idx));
    }
    const jetzt = performance.now(), Z = vfBoxAmpelZustand;
    if (vfBoxAmpelBelegt(O, autos, n, vfHalbW())) { Z.rot = true; Z.rotBis = jetzt + VF_BOXAMPEL.gruenNachMs; }
    else if (Z.rot && jetzt >= Z.rotBis) Z.rot = false;
    return Z.rot;
  }

  // NPC in der Gasse (Phase 'raus'): Weg bis zur Haltelinie vor der Ampel, solange er dort halten muss, sonst -1.
  // G = Box-Geometrie des NPCs (vfNpcBoxGeo), K = km/h -> Bahneinheiten/s, aB = Bremsverzoegerung (Einheiten/s^2).
  function vfNpcBoxAmpelHalt(npc, X, G, v, K, aB) {
    const A = VF.boxAmpel;
    if (!A || !A.O || !G || !G.B || A.pts !== VF.pts) { X.ampelWart = false; return -1; }
    if (G.haltO !== A.O) {
      const B = G.B, n = B.lauf.length, R = G.R;
      G.halt = ((B.bogen[((A.O.bis % n) + n) % n] - VF_AUTO.L * VF_BOXAMPEL.halt) % R + R) % R;
      G.haltFenster = vfNpcBoxVor(G.ein, G.halt, R);
      G.haltO = A.O;
    }
    if (!vfBoxAmpelZustand.rot) { X.ampelWart = false; return -1; }
    let d = vfNpcBoxVor(npc.s, G.halt, G.R);
    if (d > G.haltFenster) {
      if (X.ampelWart && vfNpcBoxVor(G.halt, npc.s, G.R) < VF_AUTO.L) return 0;   // knapp ueber die Linie gerollt: stehen bleiben
      X.ampelWart = false; return -1;                                  // schon an der Linie vorbei
    }
    if (!X.ampelWart) {
      const vv = Math.max(0, v) * K;
      if (vv * vv > 2 * aB * d * 1.2) return -1;                    // reicht nicht mehr zum Anhalten: durchfahren
      X.ampelWart = true;
    }
    return d;
  }

  // Aus vfSzeneMalen (60d): Ampel zeichnen (zeichne und VF_EINS von dort).
  function vfBoxAmpelMalen(gl, L, zeichne) {
    if (!VF.pts || !VF.nrm) return;
    const B = vfBoxAmpelBereit(gl);
    if (!B) return;
    const rot = vfBoxAmpelSchritt(B.O), P = B.puffer;
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    zeichne(P.koerper, VF_EINS);
    zeichne(rot ? P.rotAn : P.rotAus, VF_EINS);
    zeichne(rot ? P.gruenAus : P.gruenAn, VF_EINS);
    if (cull) gl.enable(gl.CULL_FACE);
    gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c);
  }

  // ==================================================================================================
  // KENNZEICHNUNG DER NPC-BOXEN (Gnen54, 19.12.2026)
  // ==================================================================================================
  // BESTELLT (Gnen54, 19.12.2026): "die Boxen der NPCs sollten gekennzeichnet werden, damit reelle Fahrer nicht aus der Box
  // gekickt werden koennen" - "bei Toerner V1 - 3". Auf Toernerschleife 2.0, 2.0 Bruecke und V3 (VF.frei.stegCurb) bekommen
  // die Boxenfelder, in denen NPCs halten (vfNpcBoxGeo: Box 2, 3, 5 je nach Zahl der NPCs), ein rotes Kreuz auf dem Boden
  // (zwei Diagonalen). Box 4 (Banner) bleibt frei fuer den Fahrer.
  const VF_NPC_MARKE = { farbe: [0.8, 0.08, 0.06], hoehe: 0.14, laenge: 0.8, breite: 0.75, linie: 0.45,
    druck: [0.5, 1.35], tiefer: 0.5 };   // Versatz der gedruckten Boxenfelder (Druckbild) gegen die Querstriche der DXF, Toernerschleifen 2.0/V3 (am Plan gemessen)
  function vfNpcMarkeDaten(anzahl) {
    if (!VF.pts || !VF.nrm || typeof vfNpcBoxOrt !== 'function') return null;
    const O = vfNpcBoxOrt(VF.pts), F = O && O.felder;
    if (!O || !O.bucht || !F || F.length < 2) return null;
    const P = VF.pts, N = VF.nrm, n = P.length, C = Object.assign({}, VF_NPC_MARKE, VF.frei.npcDruck || {}),   // 19.12.2026: Druckversatz je Strecke (npcDruck)
      bb = VF.boxBucht && VF.boxBucht.b;
    const seite = VF.boxSeite || VF_BOX_SEITE, halb = vfHalbW();
    const rand = Math.max(0, Math.min(halb * VF_NPC_BOX.rand, halb - VF_AUTO.B * 0.55));
    const lage = (f) => {   // Mittellinie bei Index mit Bruchteil
      const i = Math.floor(f), t = f - i, a = ((i % n) + n) % n, b = (a + 1) % n;
      return { x: P[a].x + (P[b].x - P[a].x) * t, y: P[a].y + (P[b].y - P[a].y) * t, nx: N[a].x + (N[b].x - N[a].x) * t, ny: N[a].y + (N[b].y - N[a].y) * t,
        bb: bb ? (bb[a] || 0) + ((bb[b] || 0) - (bb[a] || 0)) * t : 0 };
    };
    const d = [], felder = new Set();
    for (let platz = 0; platz < Math.min(3, anzahl); platz++) {
      felder.add(vfNpcFeldK(platz, F.length));
    }
    for (const k of felder) {
      const f = F[k], q = lage(f), q2 = lage(f + 0.5);
      let tx = q2.x - q.x, ty = q2.y - q.y; const tl = Math.hypot(tx, ty) || 1; tx /= tl; ty /= tl;   // laengs
      let nx = q.nx, ny = q.ny; const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
      const quer = seite * (rand + q.bb), mx = q.x + nx * quer, my = q.y + ny * quer;
      // Feldlaenge aus dem Abstand der Nachbarfelder (Weg entlang der Mittellinie, auf die Feldmitte umgerechnet)
      const fn = k + 1 < F.length ? F[k + 1] : F[k - 1], qn = lage(fn), qnx = qn.x + qn.nx * seite * (rand + qn.bb), qny = qn.y + qn.ny * seite * (rand + qn.bb);
      const feldL = Math.hypot(qnx - mx, qny - my);
      const hl = feldL * C.laenge / 2, hq = VF_AUTO.B * 1.6 * C.breite + 0.2;
      // eigenes System: u laengs (tx, ty), v quer zur Box hin (seite * n)
      const vx = nx * seite, vy = ny * seite, y0 = C.hoehe;
      const pkt = (u, v, y) => [mx + tx * u + vx * v, y, my + ty * u + vy * v];
      // 19.12.2026 GEMELDET (Gnen54): "ich wuerde es nicht so auffaellig machen, zwei diagonale rote Linien tun es auch" -
      // statt Platte mit Schrift ein rotes Kreuz von Ecke zu Ecke des Feldes.
      // 19.12.2026 GEMELDET (Gnen54): "die Linien sollten bei der Boxmarkierung enden" - Ecken aus den beiden Querstrichen der
      // DXF, die das Feld begrenzen (vfNpcBoxFelder, F.striche); ohne sie das Rechteck um den Halteplatz.
      const sb = C.linie / 2, S = F.striche && F.striche[k];
      let diag;
      if (S && S[0] && S[1]) {
        const dv = C.druck || [0, 0], mv = (L) => L.map((p) => [p[0] + dv[0], p[1] + dv[1]]);
        const A = mv(S[0]), B = mv(S[1]);
        // Enden zuordnen: je Strich das Ende zur Gasse (naeher an der Mittellinie) und das zur Box
        const qa = (p) => (p[0] - q.x) * nx + (p[1] - q.y) * ny;
        const sortiert = (L) => (qa(L[0]) * seite <= qa(L[1]) * seite ? [L[0], L[1]] : [L[1], L[0]]);
        const a = sortiert(A), b = sortiert(B), ex = (p) => [p[0] + nx * seite * (C.tiefer || 0), p[1] + ny * seite * (C.tiefer || 0)];
        a[1] = ex(a[1]); b[1] = ex(b[1]);   // Box-Ende bis an die weisse Linie (Druckbild)
        diag = [[a[0], b[1]], [a[1], b[0]]];
      } else {
        const e = (u, v) => { const r = pkt(u, v, 0); return [r[0], r[2]]; };
        diag = [[e(-hl, -hq), e(hl, hq)], [e(-hl, hq), e(hl, -hq)]];
      }
      for (const [p0, p1] of diag) {
        const dx = p1[0] - p0[0], dy = p1[1] - p0[1], l = Math.hypot(dx, dy) || 1, ox = -dy / l * sb, oy = dx / l * sb;
        const kz = sb * 1.2, ux = dx / l * kz, uy = dy / l * kz;   // an den Enden etwas kuerzen, damit die Ecke auf dem Strich endet
        const Q = [[p0[0] + ux + ox, p0[1] + uy + oy], [p1[0] - ux + ox, p1[1] - uy + oy], [p1[0] - ux - ox, p1[1] - uy - oy], [p0[0] + ux - ox, p0[1] + uy - oy]];
        for (const k2 of [0, 1, 2, 0, 2, 3]) d.push(Q[k2][0], y0, Q[k2][1], C.farbe[0], C.farbe[1], C.farbe[2]);
      }
    }
    return d.length ? d : null;
  }
  function vfNpcMarkeMalen(gl, zeichne, L) {
    if (!VF.frei || !VF.frei.stegCurb || !VF.npcBoxAn) return;
    const anzahl = (VF.npcs || []).length;
    if (!anzahl) return;
    let M = VF.npcMarke;
    if (!M || M.pts !== VF.pts || M.gl !== gl || M.anzahl !== anzahl) {
      let puffer = null;
      try {
        const D = vfNpcMarkeDaten(anzahl);
        if (D) { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.STATIC_DRAW); puffer = { b, n: D.length / 6 }; }
      } catch (e) { puffer = null; log('NPC-Boxen: ' + e.message, 'warn'); }
      M = VF.npcMarke = { pts: VF.pts, gl, anzahl, puffer };
    }
    if (!M.puffer) return;
    const cull = gl.isEnabled(gl.CULL_FACE); if (cull) gl.disable(gl.CULL_FACE);
    zeichne(M.puffer, VF_EINS);
    if (cull) gl.enable(gl.CULL_FACE);
    if (L) { gl.disableVertexAttribArray(L.p); gl.disableVertexAttribArray(L.c); }
  }
