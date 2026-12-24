  // ==== NPCs DER ANDEREN SPIELER (v1.9.32, WIP) ==========================================================================
  //
  // BESTELLT: "Falls der Host oder jemand anderes NPCs hat, sollten die auch angezeigt werden auf der Strecke (markiere jeweils,
  // welche Autos bei einem selbst mitfahren und welche nicht)"
  //
  // NUR ANZEIGE. Die NPCs der anderen stehen auf den Karten, als Autos ohne Kollision im virtuellen Bild und unter der Tabelle
  // der Rennuebersicht. Sie kommen nie in garage, VF.npcs, raceAllCars() oder ovDaten(): kein Platz, keine Rennlaenge, keine
  // Ansage, keine gespeicherte Sitzung und keine Bestzeit haengt an ihnen.
  //
  // UEBERTRAGUNG OHNE NEUEN SERVER. Ein NPC-Paket hat die Form einer Positionsprobe, [t, a, b, c], aber mit NEGATIVER Zeit.
  // Der EU-Server (sanitizePos: 3 bis 4 endliche Zahlen), der WebRTC-Host (reicht Proben roh weiter) und das Apps Script
  // (s.p, gerundet auf 3 Stellen) lassen es unveraendert durch, es ist also KEIN Deploy noetig. Alte Fassungen verwerfen es als
  // veraltet (imGeistProbe: t <= letzte Probe); gesendet wird deshalb erst, nachdem die eigene Position schon unterwegs war.
  //
  //   t = -(Zeit in ms * 4 + Art)
  //   Art 0, Orte:   a, b, c = je ein NPC:  Ort (15 Bit) + Runde (8) + Nummer (3) + steht (1) + virtuell (1) + gueltig (1) + Querlage (8)
  //                  Ort echt: Teil (7) + Anteil (8); virtuell: Rundenanteil. Querlage nur virtuell, in 0,1 Einheiten.
  //   Art 1, Wagen:  a = Nummer (3) + Farbe (24) + Modell (5) + virtuell (1);  b, c = Name, je 8 Zeichen zur Basis 38
  //   Art 2, Zeiten: a = Nummer (3) + Runden (12);  b = Summe in ms;  c = letzte (20 Bit) + beste Runde (20 Bit)
  //
  // Im WLAN stehen die NPCs schon laenger im Feld fahrer[].pos (g: 1), dort kommen nur Runden und Zeiten dazu (n, l, b).
  const EO_NPC_MAX = 10;             // v1.9.52: bis zu 10 synchrone Host-NPCs (entspricht VF_NPC_MAX)
  const EO_NPC_TAKT_MS = 95;         // ~10,5 Pakete/s fuer fluessige Host-NPC-Synchronisation (Host-Pos 32 ms + NPC 95 ms < 45/s)
  const EO_NPC_STALE_MS = 4000;      // so lange ohne Paket, dann verschwindet er
  const EO_NPC_HORIZONT_MS = 900;    // so weit wird zwischen zwei Paketen hochgerechnet
  const EO_NPC_ZEICHEN = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
  const eoNpc = { fern: {}, uhr: { zuletzt: 0 }, schritt: 0, takt: 0, infoNr: 0, syncAt: 0, letzteUhr: 0, stand: null, runden: new Map(), grafik: {} };

  function eoNpcStimmeWeg(e) {
    if (e && e.stimme && typeof vfNpcStimmeStopp === 'function') { try { vfNpcStimmeStopp(e); } catch (err) { /* egal */ } }
  }
  function eoNpcZuruecksetzen() {
    Object.keys(eoNpc.fern || {}).forEach((k) => eoNpcStimmeWeg(eoNpc.fern[k]));
    eoNpc.fern = {}; eoNpc.grafik = {}; eoNpc.schritt = 0; eoNpc.takt = 0; eoNpc.infoNr = 0; eoNpc.syncAt = 0; eoNpc.letzteUhr = 0; eoNpc.stand = null;
    eoNpc.runden.clear();
  }

  // ---- Packen und Lesen (rein) --------------------------------------------------------------------------------------------
  function eoNpcIstPaket(a) { return Array.isArray(a) && Number(a[0]) < 0; }
  function eoNpcNameZahl(s) {
    let z = 0;
    for (let i = 0; i < 8; i++) z = z * 38 + Math.max(0, EO_NPC_ZEICHEN.indexOf(s[i] || ' '));
    return z;
  }
  function eoNpcZahlName(z) {
    let s = '';
    for (let i = 0, r = Math.max(0, Math.floor(Number(z) || 0)); i < 8; i++) { s = EO_NPC_ZEICHEN[r % 38] + s; r = Math.floor(r / 38); }
    return s;
  }
  function eoNpcNamePacken(name) {
    const s = String(name || '').replace(/ä/gi, 'AE').replace(/ö/gi, 'OE').replace(/ü/gi, 'UE').replace(/ß/g, 'SS')
      .toUpperCase().replace(/[^A-Z0-9-]+/g, ' ').trim().slice(0, 16).padEnd(16, ' ');
    return [eoNpcNameZahl(s.slice(0, 8)), eoNpcNameZahl(s.slice(8))];
  }
  function eoNpcNameLesen(b, c) {
    return (eoNpcZahlName(b) + eoNpcZahlName(c)).trim().toLowerCase().replace(/(^|[ -])([a-z])/g, (m, v, x) => v + x.toUpperCase());
  }
  function eoNpcOrtPacken(x, n) {
    const v = x.virt ? Math.round((((x.v % 1) + 1) % 1) * 32767)
      : Math.max(0, Math.min(127, Math.floor(x.v))) * 256 + Math.max(0, Math.min(255, Math.floor((x.v - Math.floor(x.v)) * 256)));
    const q = x.virt ? Math.max(0, Math.min(255, Math.round((x.q || 0) * 10) + 128)) : 128;
    const nr = (x.nr | 0) & 15;
    return v + 32768 * ((x.runde || 0) & 255) + 8388608 * (nr & 7) + 67108864 * (x.steht ? 1 : 0) + 134217728 * (x.virt ? 1 : 0)
      + 268435456 + 536870912 * q + (nr >= 8 ? 137438953472 : 0);
  }
  function eoNpcOrtLesen(z) {
    z = Math.floor(Number(z) || 0);
    if (!(Math.floor(z / 268435456) % 2)) return null;
    const p = z % 32768, virt = !!(Math.floor(z / 134217728) % 2);
    const nrHi = (Math.floor(z / 137438953472) % 2) ? 8 : 0;
    return { v: virt ? p / 32767 : Math.floor(p / 256) + (p % 256) / 256, runde: Math.floor(z / 32768) % 256, nr: (Math.floor(z / 8388608) % 8) + nrHi,
             steht: !!(Math.floor(z / 67108864) % 2), virt, q: virt ? (Math.floor(z / 536870912) % 256 - 128) / 10 : 0 };
  }
  function eoNpcPaket(art, ts, a, b, c) { return [-(Math.round(ts) * 4 + art), a || 0, b || 0, c || 0]; }
  function eoNpcLesen(p) {
    if (!eoNpcIstPaket(p)) return null;
    const t = -Number(p[0]), art = t % 4, ts = Math.floor(t / 4), a = Number(p[1]) || 0, b = Number(p[2]) || 0, c = Number(p[3]) || 0;
    if (!Number.isFinite(t)) return null;
    if (art === 0) return { art, ts, orte: [a, b, c].map(eoNpcOrtLesen).filter(Boolean) };
    if (art === 1) {
      const nrHi = (Math.floor(a / 274877906944) % 2) ? 8 : 0;
      const mHi = Math.floor(a / 549755813888) % 8;
      const lv = Math.floor(a / 8589934592) % 32;
      return { art, ts, nr: (a % 8) + nrHi, farbe: '#' + (Math.floor(a / 8) % 16777216).toString(16).padStart(6, '0'),
               modell: (Math.floor(a / 134217728) % 32) + mHi * 32, virt: !!(Math.floor(a / 4294967296) % 2), lv, name: eoNpcNameLesen(b, c) };
    }
    if (art === 2) {
      const nrHi = (Math.floor(a / 32768) % 2) ? 8 : 0;
      return { art, ts, nr: (a % 8) + nrHi, runden: Math.floor(a / 8) % 4096, summe: b, letzte: c % 1048576, beste: Math.floor(c / 1048576) % 1048576 };
    }
    return null;
  }
  function eoNpcModelle(virt) {
    if (virt) {
      const basis = typeof VF_MODELL_PFADE !== 'undefined' ? Object.keys(VF_MODELL_PFADE) : [];
      const rally = typeof VF_RALLYE_MODELL_PFADE !== 'undefined' ? Object.keys(VF_RALLYE_MODELL_PFADE) : [];
      return rally.length ? basis.concat(rally) : basis;
    }
    return typeof CAR_MODELLE !== 'undefined' ? CAR_MODELLE.map((m) => m.id) : [];
  }

  // ---- Die eigenen NPCs ---------------------------------------------------------------------------------------------------
  // Runden und Zeiten eines virtuellen NPC misst hier der Sender (npc.weg kennt nur die Strecke).
  // Zwischen zwei Takten wird der Moment der Linie aus dem Weg gerechnet, sonst waere jede Rundenzeit auf 0,25 s gerundet.
  function eoNpcVirtRunden(k, weg, L, jetzt) {
    const runde = L > 0 ? Math.max(0, Math.floor(weg / L)) : 0;
    let m = eoNpc.runden.get(k);
    if (!m || runde < m.n) { m = { n: runde, ab: runde > 0 ? 0 : jetzt, start: jetzt, letzte: 0, beste: 0, weg, at: jetzt }; eoNpc.runden.set(k, m); }
    if (runde > m.n) {
      const dw = weg - m.weg, linie = dw > 0 ? jetzt - (jetzt - m.at) * Math.min(1, (weg - runde * L) / dw) : jetzt;
      if (m.ab && runde === m.n + 1) { m.letzte = Math.round(linie - m.ab); m.beste = m.beste ? Math.min(m.beste, m.letzte) : m.letzte; }
      m.n = runde; m.ab = linie;
    }
    m.weg = weg; m.at = jetzt;
    return m;
  }
  function eoNpcEigene() {
    const out = [];
    try {
      if (typeof vfAktiv === 'function' && vfAktiv()) {
        if (typeof VF === 'undefined' || !Array.isArray(VF.npcs) || !VF.pts || !VF.nrm || typeof imBogen !== 'function') return out;
        const IB = imBogen(VF.pts), n = VF.pts.length, L = VF.npcRunde > 0 ? VF.npcRunde : 0;
        if (!(IB.runde > 0)) return out;
        const modelle = eoNpcModelle(true), jetzt = performance.now();
        for (let k = 0; k < VF.npcs.length && out.length < EO_NPC_MAX; k++) {
          const c = VF.npcs[k];
          if (!c || c.koAus || c.derbyAus) continue;
          const j = (((c.idx || 0) % n) + n) % n, p = VF.pts[j], q = VF.pts[(j + 1) % n], N = VF.nrm[j];
          if (!p || !q || !N || !Number.isFinite(c.x)) continue;
          const dx = q.x - p.x, dy = q.y - p.y, l2 = dx * dx + dy * dy;
          const f = l2 > 0 ? Math.max(0, Math.min(1, ((c.x - p.x) * dx + (c.y - p.y) * dy) / l2)) : 0;
          const s = IB.bogen[j] + f * (IB.bogen[j + 1] - IB.bogen[j]);
          const m = eoNpcVirtRunden(k, c.weg || 0, L, jetzt), runde = m.n;
          const lvListe = typeof VF_LIVREES !== 'undefined' && VF_LIVREES[c.auto] ? VF_LIVREES[c.auto] : null;
          const lvId = typeof c.livree === 'string' ? c.livree : (c.modell && typeof c.modell.livreeFest === 'string' ? c.modell.livreeFest : '');
          const lvIdx = lvListe && lvId ? (lvListe.findIndex((x) => (Array.isArray(x) ? x[0] : x && x.id) === lvId) + 1) : 0;
          // Der Name ist das Modell (steht beim Empfaenger in seiner Liste). Namen von Drivataren gehen NICHT raus: das sind Personen.
          out.push({ nr: k & 15, virt: true, v: s / IB.runde, q: (c.x - p.x - dx * f) * N.x + (c.y - p.y - dy * f) * N.y, runde, steht: !(c.kmh > 0.5),
                     farbe: eoFarbeFuer('npc' + k), modell: Math.max(0, modelle.indexOf(c.auto)), lv: Math.max(0, Math.min(31, lvIdx)), name: '', runden: runde,
                     summe: runde && m.ab ? Math.round(m.ab - m.start) : 0, letzte: m.letzte, beste: m.beste });
        }
        return out;
      }
      if (typeof trackMode !== 'undefined' && trackMode !== 'on') return out;   // ohne Bahn kennt kein NPC seinen Ort
      const modelle = eoNpcModelle(false);
      for (const c of garage) {
        if (out.length >= EO_NPC_MAX) break;
        if (!c || !c.ghost || (c.role !== 'ghost' && c.role !== 'safetycar' && c.role !== 'reinig')) continue;
        const ort = ghostOrt(c);
        if (ort === null) continue;
        const ms = c.race && Array.isArray(c.race.laps) ? c.race.laps.map((l) => l.ms) : [];
        out.push({ nr: out.length, virt: false, v: ort, q: 0, runde: c.ghost.laps || 0, steht: !!c.parked, farbe: carColor(c).hex,
                   modell: Math.max(0, modelle.indexOf(carModellWert(c.modellId))), name: c.alias || c.tag || '', runden: ms.length,
                   summe: ms.reduce((a, b) => a + b, 0), letzte: ms.length ? ms[ms.length - 1] : 0, beste: ms.length ? Math.min.apply(null, ms) : 0 });
      }
    } catch (e) { /* nur Anzeige bei anderen: im Zweifel keine */ }
    return out;
  }
  function eoNpcInfoPaket(x, ts) {
    const nm = eoNpcNamePacken(x.name), rgb = parseInt(String(x.farbe || '').slice(1, 7), 16) || 0;
    const nr = (x.nr | 0) & 15, lv = Math.max(0, Math.min(31, x.lv | 0));
    const mIdx = Math.max(0, Math.min(255, x.modell | 0));
    return eoNpcPaket(1, ts, (nr & 7) + 8 * rgb + 134217728 * (mIdx & 31) + 4294967296 * (x.virt ? 1 : 0)
      + 8589934592 * lv + (nr >= 8 ? 274877906944 : 0) + 549755813888 * ((mIdx >> 5) & 7), nm[0], nm[1]);
  }
  function eoNpcZeitPaket(x, ts) {
    const r = (z) => Math.max(0, Math.min(1048575, Math.round(z || 0)));
    const nr = (x.nr | 0) & 15;
    return eoNpcPaket(2, ts, (nr & 7) + 8 * Math.min(4095, x.runden || 0) + (nr >= 8 ? 32768 : 0), Math.max(0, Math.round(x.summe || 0)), r(x.letzte) + 1048576 * r(x.beste));
  }
  // Das naechste Paket der Reihe: Orte reihum (je 3 NPCs), dazwischen jedes vierte Mal Wagen oder Zeiten.
  function eoNpcNaechstes(liste, ts) {
    if (!liste.length) return null;
    const k = eoNpc.schritt++;
    if (k % 4 === 0) {
      const i = eoNpc.infoNr++ % (2 * liste.length), x = liste[i % liste.length];
      return i < liste.length ? eoNpcInfoPaket(x, ts) : eoNpcZeitPaket(x, ts);
    }
    const teile = Math.ceil(liste.length / 3), ab = (k % teile) * 3;
    const o = liste.slice(ab, ab + 3).map((x) => eoNpcOrtPacken(x));
    return eoNpcPaket(0, ts, o[0], o[1], o[2]);
  }
  // Eigener Takt, unabhaengig von BLE und Fahrphysik. Gibt die Zahl der Empfangswege zurueck.
  function eoNpcSenden() {
    if (typeof im === 'undefined' || !im || !im.an || !im.rennen || !imImRennen() || imIstZuschauer()) return 0;
    const virt = typeof vfAktiv === 'function' && vfAktiv();
    const istVirtHost = virt && typeof imIstHost === 'function' && imIstHost();
    // v1.9.52: Virtueller Host sendet gemeinsame NPCs schon im Countdown/auf der Startaufstellung mit vollem Takt!
    if (!istVirtHost && typeof raceState !== 'undefined' && raceState === 'countdown') return 0;
    if (!im.raum || !((im.raum.spieler || []).length > 1)) return 0;   // allein im Raum: nichts zu senden
    if (virt && !istVirtHost && eoNpc.takt++ % 2) return 0;
    if (imCf.aktiv) {
      if (!imCfIstOffen() || !imCf.clockReady) return 0;
      if (virt && !imCf.lastPosSendAt) return 0;
      if (typeof imCf.ws.bufferedAmount === 'number' && imCf.ws.bufferedAmount > 2048) return 0;
      const p = eoNpcNaechstes(eoNpcEigene(), imCfJetzt());
      return p && imCfSenden(JSON.stringify(['p', p])) ? 1 : 0;
    }
    if (!imP2pHatOffene() || !imP2p.lastPosSendAt || (!imIstHost() && !imP2p.clockReady)) return 0;
    const p = eoNpcNaechstes(eoNpcEigene(), imP2pJetzt());
    if (!p) return 0;
    if (imIstHost()) return imP2pRelaySample(im.pid, p, imP2p.peers);
    const h = imP2p.peers[imP2p.hostPid];
    if (!h || !h.pos || h.pos.readyState !== 'open' || h.pos.bufferedAmount > 2048) return 0;
    try { h.pos.send(JSON.stringify([im.pid, p])); return 1; } catch (e) { return 0; }
  }
  setInterval(() => { try { eoNpcSenden(); } catch (e) { /* nur Anzeige bei anderen */ } }, EO_NPC_TAKT_MS);
  // Apps-Script-Weg (Abruf etwa 1 je s): ein NPC-Paket als letzter der vier Probenplaetze, aus imStandJetzt (97c).
  function eoNpcInProben(p) {
    if (!Array.isArray(p) || !p.length || imCf.aktiv) return p;
    const n = eoNpcNaechstes(eoNpcEigene(), imServerJetzt());
    return n ? p.slice(-3).concat([n]) : p;
  }
  // WLAN, virtuelle Fahrt: die eigenen virtuellen NPCs als Kartenpunkte (die echten liefert trackCarMarks() ohnehin).
  function eoNpcTeilOrt(v) {
    const B = imBogen(VF.pts), n = B.teilS.length, R = B.runde, s = (((v % 1) + 1) % 1) * R;
    for (let k = 0; k < n; k++) {
      if (B.teilS[k] === undefined || B.teilS[(k + 1) % n] === undefined) continue;
      const laenge = (((B.teilS[(k + 1) % n] - B.teilS[k]) % R) + R) % R || R, d = (((s - B.teilS[k]) % R) + R) % R;
      if (d < laenge) return { index: k, phase: Math.min(0.999, d / laenge) };
    }
    return null;
  }
  function eoNpcWlanPunkte() {
    if (typeof vfAktiv !== 'function' || !vfAktiv()) return [];
    if (String(imStrecke().c || '').replace(/\|g$/, '') !== mpStreckenCode()) return [];
    const out = [];
    eoNpcEigene().forEach((x) => {
      const o = eoNpcTeilOrt(x.v);
      if (o) out.push({ index: o.index, phase: o.phase, farbe: x.farbe, kuerzel: 'NPC', rolle: 'ghost', nRunden: x.runden, nLetzte: x.letzte, nBeste: x.beste });
    });
    return out;
  }

  // ---- Empfang ------------------------------------------------------------------------------------------------------------
  function eoNpcEintrag(key, pid, quelle, besitzer, nr) {
    const e = eoNpc.fern[key] || (eoNpc.fern[key] = {
      key, pid, quelle, nr, besitzer: '', name: '', farbe: eoFarbeFuer(key), modell: '', auto: '', g: imGeistNeu(key), at: 0, steht: false,
      ort: null, ortGes: null, index: 0, phase: 0, rate: 0, rateMittel: 0, verzug: 0, abseits: false, laps: [], vorlauf: 0, rundenN: 0,
      runden: 0, letzte: 0, beste: 0, summe: 0,
    });
    e.besitzer = besitzer;
    return e;
  }
  // Ein Paket eines Mitspielers (97c: imCfGeistFuettern, imP2pGeistFuettern, imGeisterAktualisieren; dort sind Absender und
  // gleiche Strecke schon geprueft). tJetzt = Uhr der Quelle, direkt = EU-Server oder WebRTC statt Apps Script.
  function eoNpcEmpfang(p, paket, tJetzt, direkt) {
    const d = eoNpcLesen(paket);
    if (!d || !p || !p.pid) return false;
    const besitzer = (imSchildName(p.name) || 'Online'), mono = performance.now(), basis = 'im:' + p.pid + ':n';
    const meins = imStrecke(), n = meins.n || (typeof currentTrackTiles !== 'undefined' && currentTrackTiles ? currentTrackTiles.length : 0);
    if (d.art === 0) {
      for (const o of d.orte) {
        if (o.nr >= 16 || (!o.virt && !(n >= 3 && o.v < n))) continue;
        const e = eoNpcEintrag(basis + o.nr, String(p.pid), 'im', besitzer, o.nr);
        e.at = mono; e.steht = o.steht;
        const g = e.g;
        g.echt = !o.virt;
        if (direkt) { if (!g.p2pClock) { g.p2pClock = true; g.proben.length = 0; g.lags.length = 0; } g.p2pAt = mono; }
        else if (g.p2pClock) { g.p2pClock = false; g.proben.length = 0; g.lags.length = 0; }
        imGeistFuettern(g, [{ t: d.ts, v: o.v, q: o.q }], o.virt ? 1 : n, tJetzt);
        g.horizont = direkt ? EO_NPC_HORIZONT_MS : Math.max(EO_NPC_HORIZONT_MS, g.horizont || 0);
      }
      return true;
    }
    let e = eoNpc.fern[basis + d.nr];
    if (!e) {
      if (d.art !== 1 || d.nr >= 16) return false;
      e = eoNpcEintrag(basis + d.nr, String(p.pid), 'im', besitzer, d.nr);
      e.at = mono;
      e.g.echt = !d.virt;
    }
    if (d.art === 1) {
      e.name = d.name; e.farbe = d.farbe;
      const m = eoNpcModelle(d.virt)[d.modell] || '';
      e.auto = d.virt ? m : (((typeof VF_MODELL_PFADE !== 'undefined' && VF_MODELL_PFADE[m]) || (typeof VF_RALLYE_MODELL_PFADE !== 'undefined' && VF_RALLYE_MODELL_PFADE[m])) ? m : '');
      e.modell = typeof carModellWert === 'function' ? carModellWert(m) : '';
      const lvL = e.auto && typeof VF_LIVREES !== 'undefined' ? VF_LIVREES[e.auto] : null;
      const lvE = lvL && d.lv > 0 && lvL[d.lv - 1];
      e.lv = lvE ? (Array.isArray(lvE) ? lvE[0] : (lvE.id || '')) : '';
      if (!e.name && d.virt && m && typeof vfAutoName === 'function') e.name = vfAutoName(m);
      if (e.auto && typeof vfMotorVon === 'function' && vfMotorVon(e.auto) && typeof vfNpcStimmeVorladen === 'function') {
        vfNpcStimmeVorladen([vfMotorVon(e.auto)]);
      }
    } else { e.runden = d.runden; e.summe = d.summe; e.letzte = d.letzte; e.beste = d.beste; }
    return true;
  }
  // WLAN: die NPC-Punkte (g: 1) aus fahrer[].pos. Punkte mit o: 1 sind selbst nur weitergereicht (Internet-Gegner eines anderen).
  function eoNpcWlanLesen(d, n, code) {
    const tMp = mgHostJetzt(), mono = performance.now();
    for (const f of ((d && d.fahrer) || [])) {
      if (!f || !f.id || f.id === mp.id || !Array.isArray(f.pos) || !(Number(f.posAlter) <= EO_NPC_STALE_MS / 1000)) continue;
      const w = mgProbeLesen(f), strecke = w ? String(w.c).replace(/\|g$/, '') : String(d.strecke || '');
      if (strecke !== String(code).replace(/\|g$/, '')) continue;
      let nr = 0;
      for (const p of f.pos) {
        if (!p || !p.g || p.o || p.w || !Number.isFinite(Number(p.i)) || !(p.i >= 0 && p.i < n) || nr >= EO_NPC_MAX) continue;
        const e = eoNpcEintrag('mp:' + f.id + ':n' + nr, String(f.id), 'mp', imSchildName(f.name) || 'WLAN', nr);
        nr++;
        e.at = mono;
        e.name = String(p.k || '').slice(0, 3);
        if (/^#[0-9a-fA-F]{3,8}$/.test(p.c || '')) e.farbe = p.c;
        e.runden = Number(p.n) || 0; e.letzte = Number(p.l) || 0; e.beste = Number(p.b) || 0;
        e.g.echt = true;
        imGeistFuettern(e.g, [{ t: tMp - Number(f.posAlter) * 1000, v: Number(p.i) + Math.max(0, Math.min(0.999, Number(p.f) || 0)), q: 0 }], n, tMp);
        e.g.horizont = 1500;
      }
    }
  }
  // Alle NPCs der anderen auf derselben Strecke, mit geglaettetem Ort (Karte). Im Takt von eoQuellenSync.
  function eoNpcListe(erzwingen) {
    const mono = performance.now();
    if (erzwingen || !eoNpc.syncAt || mono - eoNpc.syncAt >= EO_SYNC_MS) {
      const dt = eoNpc.letzteUhr ? Math.max(0, Math.min(0.25, (mono - eoNpc.letzteUhr) / 1000)) : 0.05;
      eoNpc.syncAt = mono; eoNpc.letzteUhr = mono;
      const imAn = typeof im !== 'undefined' && im && im.an && im.raum, wlanAn = typeof mp !== 'undefined' && mp && mp.an;
      const meins = imAn || wlanAn ? imStrecke() : { c: '', n: 0 }, n = meins.n || 0;
      if (wlanAn && meins.c && n >= 3 && mpLetzterStand && mpLetzterStand !== eoNpc.stand) {
        eoNpc.stand = mpLetzterStand;
        eoNpcWlanLesen(mpLetzterStand, n, meins.c);
      }
      const tIm = imAn ? imRennenServerJetzt() : 0, tDirekt = imAn ? imP2pJetzt() : 0, tMp = wlanAn ? mgHostJetzt() : 0;
      Object.keys(eoNpc.fern).forEach((k) => {
        const e = eoNpc.fern[k];
        const da = e.quelle === 'mp' ? wlanAn : (imAn && im.rennen && im.raum.spieler.some((p) => p && String(p.pid) === e.pid && (p.info || {}).c === meins.c));
        if (!da || mono - e.at > EO_NPC_STALE_MS || !meins.c) { eoNpcStimmeWeg(e); delete eoNpc.fern[k]; return; }
        e.da = n >= 3 && eoGegnerSchritt(e, e.g, e.quelle === 'mp' ? tMp : e.g.p2pClock ? tDirekt : tIm, dt, n, mono);
      });
    }
    return Object.keys(eoNpc.fern).map((k) => eoNpc.fern[k]);
  }
  function eoNpcTitel(e) {
    return (e.name && e.name.toUpperCase() !== 'NPC' ? e.name + ', ' : '') + 'NPC (' + e.besitzer + ')';
  }

  // ---- Anzeige ------------------------------------------------------------------------------------------------------------
  // Kartenpunkte fuer trackCarMarks() (60-track.js): hohles Auto mit gestricheltem Ring.
  function eoNpcMarken() {
    if (!eoOptionAn()) return [];
    return eoNpcListe(false).filter((e) => e.da).map((e) => ({
      index: e.index, phase: e.phase, farbe: e.farbe, modell: e.modell, kuerzel: eoKartenKuerzel({ name: e.name || 'NPC' }), quer: 0, rolle: 'online',
      fern: true, npcFern: true, quelle: e.quelle, onlineId: e.key, besitzer: e.besitzer, titel: eoNpcTitel(e) + ', ' + t('nur online'),
    }));
  }
  // Zeilen unter der Rangliste der Rennuebersicht: gemeldete Runden und Zeiten, OHNE Platz.
  function eoNpcZeilenHtml() {
    if (!eoOptionAn()) return '';
    const zeit = (ms) => (ms > 0 ? formatLapTime(ms) : '&ndash;');
    return eoNpcListe(false).map((e) => '<div class="ov-zeile ov-online ov-npc-fern"><span class="ov-pos">&middot;</span>'
      + '<span class="ov-farbe" style="background:transparent;box-shadow:inset 0 0 0 2px ' + eoEsc(e.farbe) + '"></span>'
      + '<span class="ov-name" data-i18n-skip>' + eoEsc(e.name || 'NPC') + ' ' + eoBadgeHtml(e.quelle) + eoWoHtml(false)
      + '<small class="ov-npc-vr">NPC (' + eoEsc(e.besitzer) + ')</small></span>'
      + '<span class="ov-runden">' + (e.runden || 0) + '</span><span class="ov-pit"></span><span class="ov-mix ov-mix-leer"></span>'
      + '<span class="ov-zeit ov-letzte">' + zeit(e.letzte) + '</span><span class="ov-zeit">' + zeit(e.beste) + '</span>'
      + '<span class="ov-luecke"></span><span class="ov-fehlles">&ndash;</span><span class="ov-abseits">&ndash;</span><span class="ov-strafe"></span></div>').join('');
  }
  // Kennzeichen "faehrt bei dir" / "nur online" an jeder Zeile, nur solange ueberhaupt jemand online dabei ist.
  function eoWoHtml(lokal) {
    return '<small class="eo-wo' + (lokal ? ' eo-wo-hier' : '') + '">' + t(lokal ? 'fährt bei dir' : 'nur online') + '</small>';
  }
  function eoNpcFernDa() { return eoOptionAn() && eoNpcListe(false).length > 0; }

  // Virtuelles Fahren: wie die Mitspieler (imGeisterZeichnen); bei gemeinsamen Host-NPCs (VF.mpHostNpc) mit eigener Lackierung, Kollision & Sound.
  function eoNpcGrafikListe() {
    const alt = eoNpc.grafik, neu = {};
    const gemeinsam = typeof VF !== 'undefined' && !!VF.mpHostNpc;
    eoNpcListe(false).forEach((e) => {
      const g = e.g;
      imGeistInfoSetzen(g, { m: 'v', a: e.auto, l: e.auto ? '' : e.farbe, lv: e.lv || '' });
      g.name = gemeinsam ? imSchildName(e.name || 'NPC') : imSchildName('NPC (' + e.besitzer + ')');
      neu[e.key] = g;
    });
    eoNpc.grafik = neu;
    return Object.keys(neu).length || Object.keys(alt).length ? neu : null;
  }
  // v1.9.52: Aktuelle 3D-Weltlagen der synchronisierten Host-NPCs fuer Gast-Kollision und Gegner-Sounds.
  function eoNpcWeltListe() {
    const out = [];
    if (typeof VF === 'undefined' || !VF.pts) return out;
    const K = typeof vfPfadK === 'function' ? vfPfadK() : 1;
    const R = typeof imBogen === 'function' ? (imBogen(VF.pts).runde || 0) : 0;
    Object.keys(eoNpc.fern || {}).forEach((k) => {
      const e = eoNpc.fern[k], g = e && e.g, o = g && g.o;
      if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.y)) return;
      const rate = Math.max(0, Number(g.rateMittel || g.rate || 0));
      const kmh = e.steht ? 0 : (K > 0 && R > 0 ? Math.min(340, (rate * R) / K) : 0);
      out.push({ key: e.key, x: o.x, y: o.y, h: o.h || 0, kmh, auto: e.auto || 'v5r', e });
    });
    return out;
  }
  function eoNpcVirtMoeglich() {
    return typeof VF !== 'undefined' && (VF.tprog || VF.prog) && VF.pts && ((im && im.an && im.rennen) || (mp && mp.an));
  }
  function eoNpcMalen(gl, pv, blick, auge) {
    if (!eoNpcVirtMoeglich()) return;
    const L = eoNpcGrafikListe();
    if (L) eoNpcJeQuelle(L, (teil, tS, tP) => imGeisterZeichnen(gl, pv, blick, auge, teil, tS, eoNpc.uhr, tP));
  }
  function eoNpcSchatten(gl, SP) {
    if (!eoNpcVirtMoeglich()) return;
    const L = eoNpcGrafikListe();
    if (L) eoNpcJeQuelle(L, (teil, tS, tP) => imGeisterSchattenQuelle(gl, SP, teil, tS, eoNpc.uhr, tP));
  }
  // Internet und WLAN haben verschiedene Uhren; gleichzeitig kommen sie praktisch nie vor, die Bilduhr darf also eine sein.
  function eoNpcJeQuelle(L, fn) {
    const a = {}, b = {};
    Object.keys(L).forEach((k) => { (k.slice(0, 3) === 'mp:' ? b : a)[k] = L[k]; });
    if (Object.keys(a).length) fn(a, imRennenServerJetzt(), imP2pJetzt());
    if (Object.keys(b).length) fn(b, mgHostJetzt(), undefined);
  }

  // ==== ZEITEN ALLER VERBUNDENEN AUTOS EINES SPIELERS (v1.9.79) ==========================================================
  //
  // Uebertraegt alle zusaetzlich mit einem Spieler verbundenen echten Autos (player2..player4, reine Zeitnahme 'none',
  // sowie 'ghost' im Ausdruck-Modus) ueber dasselbe negative Probenformat wie die NPCs (art = 3):
  //   t = -(Zeit in ms * 4 + 3)
  //   sub = 0 (Info): a = 0 + 2*slot + 32*nurZusatz + 64*rolleIdx + 512*(raceNr&63) + 32768*rgb;  b, c = Name (Basis 38)
  //   sub = 1 (Zeit): a = 1 + 2*slot + 32*fertig + 64*(raceNr&63) + 4096*runden + 16777216*anz;
  //                   b = Summe ms (0..86400000);  c = letzte (20 Bit) + 1048576 * beste (20 Bit)
  // Alle Werte bleiben auch nach Apps-Script-Rundung auf 3 Nachkommastellen verlustfrei (<= 9e12 * 1000 < MAX_SAFE_INTEGER).
  // Kein Server-Redeploy noetig; alte Clients verwerfen art === 3 (eoNpcLesen -> null, imGeistProbe -> t <= last.t).
  const EO_AUTO_MAX = 15;
  const EO_AUTO_BAHN_SLOT = 15;
  const EO_AUTO_STALE_MS = 15000;
  const EO_AUTO_ROLLEN = ['none', 'player2', 'player3', 'player4', 'ghost', 'player'];
  var eoAuto = { fern: {}, bahnStat: {}, gesendet: {}, bahnSig: '', rrIdx: 0, letzteAnz: 0, rennenSchl: '' };

  function eoAutoZuruecksetzen() {
    eoAuto.fern = {};
    eoAuto.bahnStat = {};
    eoAuto.gesendet = {};
    eoAuto.bahnSig = '';
    eoAuto.rrIdx = 0;
    eoAuto.letzteAnz = 0;
    eoAuto.rennenSchl = '';
  }
  function eoAutoRennenNr() {
    if (typeof im === 'undefined' || !im) return 0;
    if (im.rennen && im.rennen.nr) return (im.rennen.nr | 0);
    if (im.raum && im.raum.phase === 'rennen' && im.raum.start && im.raum.start.nr) return (im.raum.start.nr | 0);
    return 0;
  }
  function eoAutoRennenKey() {
    const nr = eoAutoRennenNr();
    if (!nr || typeof im === 'undefined' || !im) return '';
    return String(im.code || '') + ':' + String(nr);
  }
  function eoAutoRennenPruefen() {
    const schl = eoAutoRennenKey();
    if (schl !== eoAuto.rennenSchl) {
      eoAuto.fern = {};
      eoAuto.bahnStat = {};
      eoAuto.gesendet = {};
      eoAuto.bahnSig = '';
      eoAuto.rrIdx = 0;
      eoAuto.letzteAnz = 0;
      eoAuto.rennenSchl = schl;
    }
  }
  function eoAutoBahnStatFuerPid(pid) {
    eoAutoRennenPruefen();
    return eoAuto.bahnStat[String(pid || '')] || null;
  }
  function eoAutoBahnStatPaket(ts, raceNr) {
    if (typeof raceWarBahnModus === 'undefined' || !raceWarBahnModus) return null;
    if (typeof bahnStatP1Stand !== 'function') return null;
    const bs = bahnStatP1Stand();
    if (!bs || (bs.fl === null && bs.ab === null)) return null;
    const fl = bs.fl === null ? 0 : Math.max(0, Math.min(999, bs.fl | 0));
    const ab = bs.ab === null ? 1023 : Math.max(0, Math.min(1000, Math.round(bs.ab * 10)));
    const a = 1 + 2 * EO_AUTO_BAHN_SLOT + 64 * (raceNr & 63);
    return eoNpcPaket(3, ts, a, fl, ab);
  }
  function eoAutoIstPaket(a) {
    if (!Array.isArray(a) || a.length < 4) return false;
    const t0 = Number(a[0]);
    return Number.isFinite(t0) && t0 < 0 && ((-Math.round(t0)) % 4) === 3;
  }
  function eoAutoFarbeRgb(hex) {
    const s = String(hex || '').trim().replace(/^#/, '');
    if (/^[0-9a-fA-F]{3}$/.test(s)) return parseInt(s[0] + s[0] + s[1] + s[1] + s[2] + s[2], 16) & 0xffffff;
    if (/^[0-9a-fA-F]{6}/.test(s)) return parseInt(s.slice(0, 6), 16) & 0xffffff;
    return 0;
  }
  function eoAutoInfoPaket(x, ts, raceNr) {
    const slot = Math.max(0, Math.min(EO_AUTO_MAX - 1, (x.slot | 0)));
    const nurZusatz = x.nurZusatz ? 1 : 0;
    const rIdx = EO_AUTO_ROLLEN.indexOf(x.rolle);
    const rolleIdx = rIdx >= 0 ? rIdx : 0;
    const rgb = eoAutoFarbeRgb(x.farbe);
    const a = 0 + 2 * (slot & 15) + 32 * nurZusatz + 64 * (rolleIdx & 7) + 512 * (raceNr & 63) + 32768 * (rgb & 0xffffff);
    const nm = eoNpcNamePacken(x.name || '');
    return eoNpcPaket(3, ts, a, nm[0], nm[1]);
  }
  function eoAutoZeitPaket(x, ts, raceNr, anz) {
    const slot = Math.max(0, Math.min(EO_AUTO_MAX - 1, (x.slot | 0)));
    const fertig = x.fertig ? 1 : 0;
    const runden = Math.max(0, Math.min(4095, Math.floor(Number(x.runden) || 0)));
    const nAnz = Math.max(0, Math.min(15, Math.floor(Number(anz) || 0)));
    const a = 1 + 2 * (slot & 15) + 32 * fertig + 64 * (raceNr & 63) + 4096 * runden + 16777216 * nAnz;
    const b = Math.max(0, Math.min(86400000, Math.round(Number(x.summe) || 0)));
    const clamp20 = (v) => Math.max(0, Math.min(1048575, Math.round(Number(v) || 0)));
    const c = clamp20(x.letzte) + 1048576 * clamp20(x.beste);
    return eoNpcPaket(3, ts, a, b, c);
  }
  function eoAutoLesen(p) {
    if (!eoAutoIstPaket(p)) return null;
    const t = -Math.round(Number(p[0]));
    if (!Number.isFinite(t) || t % 4 !== 3) return null;
    const ts = Math.floor(t / 4);
    const a = Math.floor(Number(p[1]) || 0), b = Math.floor(Number(p[2]) || 0), c = Math.floor(Number(p[3]) || 0);
    if (!Number.isFinite(a) || a < 0) return null;
    const sub = a % 2;
    const slot = Math.floor(a / 2) % 16;
    if (slot === EO_AUTO_BAHN_SLOT && sub === 1) {
      const raceNrMod = Math.floor(a / 64) % 64;
      const fl = Math.max(0, Math.min(999, b));
      const ab = c >= 0 && c <= 1000 ? c : null;
      return { sub: 2, ts, slot, raceNrMod, fl, ab };
    }
    if (slot >= EO_AUTO_MAX) return null;
    if (sub === 0) {
      const nurZusatz = !!(Math.floor(a / 32) % 2);
      const rolleIdx = Math.floor(a / 64) % 8;
      const raceNrMod = Math.floor(a / 512) % 64;
      const rgb = Math.floor(a / 32768) % 16777216;
      return {
        sub: 0, ts, slot, nurZusatz,
        rolle: EO_AUTO_ROLLEN[rolleIdx] || 'none',
        raceNrMod,
        farbe: '#' + rgb.toString(16).padStart(6, '0'),
        name: eoNpcNameLesen(b, c),
      };
    }
    const fertig = !!(Math.floor(a / 32) % 2);
    const raceNrMod = Math.floor(a / 64) % 64;
    const runden = Math.floor(a / 4096) % 4096;
    const anz = Math.floor(a / 16777216) % 16;
    const summe = Math.max(0, Math.min(86400000, b));
    const letzte = Math.max(0, c % 1048576);
    const beste = Math.max(0, Math.floor(c / 1048576) % 1048576);
    return { sub: 1, ts, slot, fertig, raceNrMod, runden, anz, summe, letzte, beste };
  }
  function eoAutoEigene() {
    const out = [];
    try {
      if (typeof vfAktiv === 'function' && vfAktiv()) return out;
      if (typeof garage === 'undefined' || !Array.isArray(garage)) return out;
      const hatP1 = !!(typeof playerCar !== 'undefined' && playerCar && garage.indexOf(playerCar) >= 0)
        || (typeof raceLapTimes !== 'undefined' && Array.isArray(raceLapTimes) && raceLapTimes.length > 0);
      const aufBahn = typeof trackMode === 'undefined' || trackMode === 'on';
      const minMs = typeof rundeMinMs === 'function' ? rundeMinMs() : 0;
      const rennenFertig = typeof raceState !== 'undefined' && raceState === 'finished'
        && typeof im !== 'undefined' && im && im.rennen && !!im.rennen.gestartet;
      const rundenRennen = typeof raceMode !== 'undefined' && raceMode === 'laps'
        && typeof raceLimit !== 'undefined' && Number(raceLimit) > 0;
      for (let i = 0; i < garage.length && out.length < EO_AUTO_MAX; i++) {
        const c = garage[i];
        if (!c) continue;
        if ((typeof playerCar !== 'undefined' && c === playerCar) || c.role === 'player') continue;
        if (c.role === 'safetycar' || c.role === 'reinig' || c.role === 'online') continue;
        if (c.role === 'ghost' && aufBahn) continue;
        const rolle = EO_AUTO_ROLLEN.indexOf(c.role) >= 0 ? c.role : 'none';
        const nrSp = typeof spielerNrVon === 'function' ? spielerNrVon(c) : 0;
        const zielPlus = (nrSp >= 2 && typeof fruehstartZielPlus === 'function') ? fruehstartZielPlus(nrSp) : 0;
        const lapsArr = (c.race && Array.isArray(c.race.laps)) ? c.race.laps : [];
        const ms = lapsArr.map((l) => Number(l && l.ms) || 0).filter((v) => v > 0);
        const runden = Math.max(0, ms.length - zielPlus);
        const vorlauf = (c.race && Number.isFinite(c.race.vorlauf) && c.race.vorlauf > 0) ? c.race.vorlauf : 0;
        const summe = ms.length ? Math.round(ms.reduce((s, v) => s + v, 0) + vorlauf) : 0;
        const letzte = ms.length ? Math.round(ms[ms.length - 1]) : 0;
        const gueltig = ms.filter((v) => v >= minMs);
        const beste = gueltig.length ? Math.round(Math.min.apply(null, gueltig)) : 0;
        const fertig = (rennenFertig || (rundenRennen && runden >= Number(raceLimit))) ? 1 : 0;
        const name = (typeof garageLabel === 'function' ? String(garageLabel(c) || '') : String(c.alias || c.tag || '')).trim();
        let farbe = '';
        try { farbe = (typeof carColor === 'function' && carColor(c) && carColor(c).hex) || ''; } catch (e) { farbe = ''; }
        out.push({
          slot: out.length,
          rolle,
          nurZusatz: !hatP1,
          name: name || ('Auto ' + (out.length + 1)),
          farbe,
          runden,
          summe,
          letzte,
          beste,
          fertig,
        });
      }
    } catch (e) { /* nur Anzeige bei anderen */ }
    return out;
  }
  function eoAutoSig(x, anz) {
    return [x.slot, x.rolle, x.nurZusatz ? 1 : 0, x.name, x.farbe, x.runden, x.summe, x.letzte, x.beste, x.fertig, anz].join('|');
  }
  function eoAutoPaketeZumSenden(ts, forceAll, mitHeartbeat, maxCars) {
    eoAutoRennenPruefen();
    if (typeof im === 'undefined' || !im || !im.rennen) return [];
    const raceNr = (im.rennen.nr || 0) | 0;
    const eigene = eoAutoEigene();
    const anz = eigene.length;
    const out = [];
    const bahnPkt = eoAutoBahnStatPaket(ts, raceNr);
    if (bahnPkt) {
      const bSig = bahnPkt[2] + '|' + bahnPkt[3];
      if (forceAll || eoAuto.bahnSig !== bSig) {
        out.push(bahnPkt);
        eoAuto.bahnSig = bSig;
      }
    }
    if (!anz) {
      if (eoAuto.letzteAnz > 0) {
        eoAuto.letzteAnz = 0;
        eoAuto.gesendet = {};
        out.push(eoAutoZeitPaket({ slot: 0, fertig: 0, runden: 0, summe: 0, letzte: 0, beste: 0 }, ts, raceNr, 0));
      }
      return out;
    }
    // Alte Slots jenseits der aktuellen Anzahl im Cache aufraeumen.
    Object.keys(eoAuto.gesendet).forEach((k) => {
      if (Number(k) >= anz) delete eoAuto.gesendet[k];
    });
    const zuSenden = [];
    for (let i = 0; i < anz; i++) {
      const x = eigene[i];
      const sig = eoAutoSig(x, anz);
      if (forceAll || eoAuto.gesendet[i] !== sig) {
        zuSenden.push(i);
        if (maxCars && zuSenden.length >= maxCars) break;
      }
    }
    if (!zuSenden.length && mitHeartbeat) {
      zuSenden.push(eoAuto.rrIdx++ % anz);
    }
    for (const idx of zuSenden) {
      const x = eigene[idx];
      out.push(eoAutoInfoPaket(x, ts, raceNr));
      out.push(eoAutoZeitPaket(x, ts, raceNr, anz));
      eoAuto.gesendet[idx] = eoAutoSig(x, anz);
    }
    eoAuto.letzteAnz = anz;
    return out;
  }
  function eoAutoSendenCf(sofort) {
    if (typeof im === 'undefined' || !im || !im.an || !im.rennen || !im.raum) return 0;
    if (!((im.raum.spieler || []).length > 1)) return 0;
    if (!imCf.aktiv || !imCfIstOffen()) return 0;
    if (typeof imCf.ws.bufferedAmount === 'number' && imCf.ws.bufferedAmount > 4096) return 0;
    const pkts = eoAutoPaketeZumSenden(imCfJetzt(), !!sofort, !sofort);
    let sent = 0;
    for (const p of pkts) {
      if (imCfSenden(JSON.stringify(['p', p]))) sent++;
    }
    return sent;
  }
  function eoAutoSendenP2p(sofort) {
    if (typeof im === 'undefined' || !im || !im.an || !im.rennen || !im.raum) return 0;
    if (!((im.raum.spieler || []).length > 1)) return 0;
    if (imCf.aktiv || !imP2pHatOffene()) return 0;
    const pkts = eoAutoPaketeZumSenden(imP2pJetzt(), !!sofort, !sofort);
    let sent = 0;
    for (const p of pkts) {
      if (imIstHost()) {
        sent += imP2pRelaySample(im.pid, p, imP2p.peers);
      } else {
        const h = imP2p.peers[imP2p.hostPid];
        if (!h || !h.pos || h.pos.readyState !== 'open' || h.pos.bufferedAmount > 4096) break;
        try { h.pos.send(JSON.stringify([im.pid, p])); sent++; } catch (e) { break; }
      }
    }
    return sent;
  }
  // Apps-Script-Weg: bis zu 2 Pakete (1 Auto: Info + Zeit) auch bei leerem p (Ausdruck-Modus).
  function eoAutoInProben(p) {
    if (typeof imCf !== 'undefined' && imCf && imCf.aktiv) return p;
    if (typeof im === 'undefined' || !im || !im.an || !im.rennen || !im.raum) return p;
    const pkt = eoAutoPaketeZumSenden(imServerJetzt(), false, true, 1).slice(0, 2);
    if (!pkt.length) return p;
    const basis = Array.isArray(p) ? p.slice(-(4 - pkt.length)) : [];
    return basis.concat(pkt);
  }
  function eoAutoEmpfang(p, paket, tJetzt) {
    if (!eoAutoIstPaket(paket) || !p || !p.pid) return false;
    const aktivNr = eoAutoRennenNr();
    if (typeof im === 'undefined' || !im || !im.an || !aktivNr || !im.raum) return false;
    const pid = String(p.pid);
    if (pid === String(im.pid)) return false;
    eoAutoRennenPruefen();
    const d = eoAutoLesen(paket);
    if (!d) return false;
    if (d.raceNrMod !== (aktivNr & 63)) return false;
    if (d.sub === 2) {
      const alt = eoAuto.bahnStat[pid];
      if (!alt || alt.fl !== d.fl || alt.ab !== d.ab) {
        eoAuto.bahnStat[pid] = { fl: d.fl, ab: d.ab };
        if (typeof imStandNachEmpfang === 'function') imStandNachEmpfang();
      }
      return true;
    }
    const mono = performance.now();
    // Loeschpaket: der Spieler hat keine zusaetzlichen verbundenen Autos mehr.
    if (d.sub === 1 && d.anz === 0) {
      let entfernt = false;
      Object.keys(eoAuto.fern).forEach((k) => {
        if (eoAuto.fern[k] && eoAuto.fern[k].pid === pid) {
          delete eoAuto.fern[k];
          if (typeof eo !== 'undefined' && eo && eo.rundenCache && typeof eoRennenCacheKey === 'function') {
            delete eo.rundenCache[eoRennenCacheKey('im', k)];
          }
          entfernt = true;
        }
      });
      if (entfernt && typeof imStandNachEmpfang === 'function') imStandNachEmpfang();
      return true;
    }
    const key = 'im:' + pid + ':a' + d.slot;
    let e = eoAuto.fern[key];
    const neu = !e;
    if (!e) {
      e = eoAuto.fern[key] = {
        key, pid, slot: d.slot, nurZusatz: false, rolle: 'none', name: '', farbe: '',
        runden: 0, summe: 0, letzte: 0, beste: 0, fertig: 0, anz: 0,
        laps: [], vorlauf: 0, rundenN: 0, letzteMs: 0, besteMs: 0,
        at: mono, letzteInfoTs: 0, letzteZeitTs: 0,
      };
    }
    let geaendert = neu;
    if (d.sub === 0) {
      if (e.letzteInfoTs && d.ts + 2000 < e.letzteInfoTs) return false;
      if (e.nurZusatz !== d.nurZusatz || e.rolle !== d.rolle || e.farbe !== d.farbe || e.name !== d.name) geaendert = true;
      e.nurZusatz = d.nurZusatz;
      e.rolle = d.rolle;
      e.farbe = d.farbe;
      e.name = d.name;
      e.letzteInfoTs = Math.max(e.letzteInfoTs || 0, d.ts);
      e.at = mono;
    } else {
      if (e.letzteZeitTs && d.ts + 2000 < e.letzteZeitTs && !(d.runden > e.runden || (d.fertig && !e.fertig))) return false;
      if (e.runden !== d.runden || e.summe !== d.summe || e.letzte !== d.letzte || e.beste !== d.beste || e.fertig !== d.fertig || e.anz !== d.anz) {
        geaendert = true;
      }
      e.runden = d.runden;
      e.summe = d.summe;
      e.letzte = d.letzte;
      e.beste = d.beste;
      e.fertig = d.fertig;
      e.anz = d.anz;
      e.letzteZeitTs = Math.max(e.letzteZeitTs || 0, d.ts);
      e.at = mono;
      if (typeof eoRundenMitCache === 'function' && typeof eoRennenCacheKey === 'function') {
        eoRundenMitCache(e, eoRennenCacheKey('im', key), d.runden, d.summe, d.letzte, d.beste);
      }
      Object.keys(eoAuto.fern).forEach((k) => {
        const o = eoAuto.fern[k];
        if (o && o.pid === pid && o.slot >= d.anz && o.runden === 0 && !o.fertig) {
          delete eoAuto.fern[k];
          geaendert = true;
        }
      });
    }
    if (geaendert && typeof imStandNachEmpfang === 'function') imStandNachEmpfang();
    return true;
  }
  function eoAutoListeFuerPid(pid) {
    eoAutoRennenPruefen();
    const sPid = String(pid || ''), mono = performance.now();
    const out = [];
    Object.keys(eoAuto.fern).forEach((k) => {
      const e = eoAuto.fern[k];
      if (!e || e.pid !== sPid) return;
      if (mono - e.at > EO_AUTO_STALE_MS && !(e.runden > 0 || e.fertig)) return;
      out.push(e);
    });
    out.sort((a, b) => a.slot - b.slot);
    return out;
  }
  function eoAutoStandListe() {
    eoAutoRennenPruefen();
    if (typeof im === 'undefined' || !im || !im.an || !im.rennen || !im.raum) return [];
    const out = [];
    const eigene = eoAutoEigene();
    for (const x of eigene) {
      out.push(Object.assign({ key: 'local:a' + x.slot, pid: im.pid }, x));
    }
    const spieler = im.raum.spieler || [];
    for (const p of spieler) {
      if (!p || !p.pid || String(p.pid) === String(im.pid)) continue;
      const fern = eoAutoListeFuerPid(p.pid);
      for (const e of fern) out.push(e);
    }
    return out;
  }
