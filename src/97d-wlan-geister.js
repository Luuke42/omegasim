  // ============================== WLAN-MEHRSPIELER: DIE AUTOS DER ANDEREN IN DER VIRTUELLEN FAHRT (v1.8.130, WIP) =========
  // v1.8.136: undurchsichtig wie ein NPC und mit Namensschild (imGeisterZeichnen, imSchildMalen in 97c-internet.js).
  //
  // BESTELLT (2026-12-08): "Multiplayer for virtual driving (where you see each other's cars with the correct livery)
  // should also work - just in case this isn't on your list."
  //
  // Wie im Internet Multiplayer (97c-internet.js): wer virtuell faehrt, sieht die anderen auf GENAU derselben Strecke
  // (Streckencode) als Autos mit ihrem Modell, Lack und ihrer Lackierung; ohne Kollision, nicht in VF.npcs,
  // keine Physik, keine Wertung. Echte Fahrer auf derselben Strecke wie dort: ueber Teil + Anteil, Periode = Teilezahl,
  // Modell v5r. Proben, Verzug, Lage und Zeichnen sind DIESELBEN Funktionen (imGeistNeu, imGeistProbe, imGeistLag,
  // imGeistSchritt, imGeistLage, imGeistInfoSetzen, imGeisterZeichnen); hier steht nur die Quelle.
  //
  // ---- WEG DER DATEN ---------------------------------------------------------------------------------------------
  // Kein neuer Endpunkt, also kein Host-Update: der Bericht POST /mp/report traegt schon `pos` (Kartenpunkte fuer die
  // Info-Screens, mpPositionen), und beide Hosts (tools/omegasim_host.py: melden/zustand_lesen; HostServer.java:
  // melden/zustand) geben die Liste UNVERAENDERT als fahrer[].pos mit posAlter weiter (Python: die ersten 8 Eintraege).
  // Die eigene Probe haengt als Feld w am EIGENEN Kartenpunkt (vorne, mpPunktMitProbe), nicht als eigener Eintrag: ein
  // Info-Screen (auch einer alten Fassung, mpiAufnehmen) zeichnet nur den Punkt des Autos an seiner Stelle, und alte
  // Telefone lesen w nicht. In der virtuellen Fahrt kommt der Ort dieses Punkts aus der Fahrt (Teil + Anteil).
  //   w = { m: 'v'|'r', c: Streckencode, a: Auto, l: Lack, lv: Lackierung, p: [[t, v, q], ...] }
  //   t = Host-Uhr in ms (mp.offset, mpUhrProbe), v/q wie imVfOrt / imEchtOrt, p = die letzten MG_PROBEN Proben.
  // Etwa 200 Byte je Bericht (Grenze der Hosts 16 KiB).
  //
  // ---- TAKT ---------------------------------------------------------------------------------------------------------
  // Senden: virtuell alle MG_SENDE_MS (250 ms), auch ohne Info-Screen. Echt nur, wenn auf derselben Strecke jemand
  // virtuell faehrt (sonst sieht es keiner), dann alle MG_SENDE_ECHT_MS (500 ms wie die Kartenpunkte im Rennen; der
  // 45-ms-Funktakt laeuft auf demselben Faden). Abrufen: alle MG_POLL_MS (400 ms), solange man selbst virtuell faehrt
  // und ein anderer auf derselben Strecke Proben schickt; sonst die alten Takte (1,5 s, im Rennen 3 s).
  // v1.8.175: Im virtuellen Fahren mit anderen virtuellen Mitspielern auf derselben Strecke schneller LAN-Takt
  // (50 ms Senden, 60 ms Abruf, mit In-Flight-Sperre gegen Stau); fuer echte Fahrer/Solo/Zuschauer bleiben alte Takte.
  const MG_SENDE_MS = 250, MG_SENDE_FAST_MS = 50, MG_SENDE_ECHT_MS = 500;
  const MG_POLL_MS = 400, MG_POLL_FAST_MS = 60, MG_POLL_ECHT_MS = 500;
  const MG_FRISCH_S = 5;     // aelter (posAlter) = weg
  const MG_PROBEN = 3;
  const mg = { geister: {}, proben: [], modus: '', code: '', uhr: { zuletzt: 0 }, andereVirtuell: false, andereEcht: false, lastRxMap: {} };

  function mgHostJetzt() { return Date.now() + (mp.offset || 0); }
  function mgVirtuell() { return typeof vfAktiv === 'function' && vfAktiv(); }
  function mgEchtOnlineAn() { return typeof eoOptionAn === 'function' ? eoOptionAn() : true; }
  function mgZuruecksetzen() { mg.geister = {}; mg.proben = []; mg.andereVirtuell = false; mg.andereEcht = false; mg.uhr.zuletzt = 0; mg.lastRxMap = {}; }

  // Der eigene Ort jetzt: { virt, o: { v, q } } oder null (kein Ort, kein Streckencode).
  function mgOrtJetzt() {
    const virt = mgVirtuell();
    const o = virt ? imVfOrt() : imEchtOrt();
    return o && imStrecke().c ? { virt, o } : null;
  }
  function mgSendenSoll() {
    if (!mp.an) return false;
    if (mgVirtuell()) return !!mgOrtJetzt();
    // v1.8.166: im echten Fahren auch senden, wenn ein anderer echter Fahrer auf derselben Strecke ist
    // und die Option Online-Gegner aktiv ist (Takt bleibt MG_SENDE_ECHT_MS = 500 ms, BLE unberuehrt).
    return (mg.andereVirtuell || (mg.andereEcht && mgEchtOnlineAn())) && !!mgOrtJetzt();
  }
  function mgSendeMs() {
    if (!mgVirtuell()) return MG_SENDE_ECHT_MS;
    return mg.andereVirtuell ? MG_SENDE_FAST_MS : MG_SENDE_MS;
  }
  // Schneller Abruf (ms) oder 0 = die alten Takte.
  function mgPollMs() {
    if (!mp.an || !Object.keys(mg.geister).length) return 0;
    if (mgVirtuell()) return mg.andereVirtuell ? MG_POLL_FAST_MS : MG_POLL_MS;
    return mgEchtOnlineAn() ? MG_POLL_ECHT_MS : 0;
  }

  // Teil und Anteil im Teil zu einem Rundenanteil v der virtuellen Fahrt (fuer den Kartenpunkt).
  function mgTeilOrt(v) {
    if (typeof VF !== 'undefined' && VF && VF.autobahn) {
      return { index: 0, phase: Math.max(0, Math.min(0.999, ((v % 1) + 1) % 1)) };
    }
    if (typeof VF === 'undefined' || !VF.pts || !VF.pts.length) return null;
    const p = VF.pts[VF.idx || 0];
    const k = p ? p.tile : undefined;
    if (!(k >= 0)) return null;
    const B = imBogen(VF.pts), n = B.teilS.length, R = B.runde;
    const s0 = B.teilS[k], s1 = B.teilS[(k + 1) % n];
    if (s0 === undefined || s1 === undefined || !(R > 0)) return null;
    const laenge = (((s1 - s0) % R) + R) % R || R;
    const s = (((v * R - s0) % R) + R) % R;
    return { index: k, phase: Math.max(0, Math.min(0.999, s / laenge)) };
  }

  // Die eigene Probe: neue Probe in mg.proben und das Feld w. null, wenn nichts gesendet werden soll.
  function mgEigeneProbe() {
    if (!mgSendenSoll()) return null;
    const ort = mgOrtJetzt();
    if (!ort) return null;
    const c = imStrecke().c, modus = ort.virt ? 'v' : 'r';
    if (mg.modus !== modus || mg.code !== c) mg.proben = [];
    mg.modus = modus; mg.code = c;
    const ortAt = ort.virt && typeof VF !== 'undefined' && VF.ortAt ? VF.ortAt : 0;
    const alterMs = ortAt ? Math.max(0, Math.min(250, Date.now() - ortAt)) : 0;
    const tz = Math.round(mgHostJetzt() - alterMs), letzte = mg.proben[mg.proben.length - 1];
    // v1.8.155/v1.8.175: dieselbe Probe wie im Internet Multiplayer, mit exakter Physik-Geschwindigkeit und VF.ortAt.
    if (!letzte || tz > letzte[0]) mg.proben.push(imSampleEncode(imEigeneProbe(tz, ort.virt, ort.o, ort.virt ? 1 : Math.max(1, imStrecke().n), 'wlan')));
    while (mg.proben.length > MG_PROBEN) mg.proben.shift();
    const w = { m: modus, c, p: mg.proben.map((x) => x.slice()) };
    if (ort.virt && typeof VF !== 'undefined' && VF && VF.autobahn && VF.autobahn.seed) w.s = VF.autobahn.seed >>> 0;
    if (ort.virt) {
      try {
        const wAkt = vfAutoWahl();
        const aktivAuto = (typeof VF !== 'undefined' && VF.aktiv && VF.hubschrauber)
          ? ((typeof vfIstLuftId === 'function' && vfIstLuftId(wAkt)) ? wAkt
            : (VF.flieger && typeof VF_FLUGZEUG !== 'undefined' ? VF_FLUGZEUG : (typeof VF_HELIKOPTER !== 'undefined' ? VF_HELIKOPTER : wAkt)))
          : wAkt;
        w.a = String(aktivAuto || '').slice(0, 24);
        const l = vfLack(), lv = vfLivree(w.a);
        if (l) w.l = l;
        if (lv) w.lv = String(lv).slice(0, 24);
      } catch (e) { /* ohne Auto: v5r beim Empfaenger */ }
    }
    return { w, teil: ort.virt ? mgTeilOrt(ort.o.v) : null };
  }

  // Aus mpPositionen: der eigene Punkt mit w vorne. Gibt es keinen (virtuelle Fahrt ohne Kartenpunkt), entsteht er aus
  // dem Ort der Fahrt; ohne Teil (Strecke ohne Teile) geht keine Probe mit, damit nie ein falscher Punkt entsteht.
  function mgPunktMitProbe(marken) {
    const e = mgEigeneProbe();
    if (!e) return marken;
    const liste = marken.slice();
    const k = liste.findIndex((m) => m.rolle === 'player');
    let ich = k >= 0 ? Object.assign({}, liste.splice(k, 1)[0]) : null;
    // v1.8.130: einen Punkt ERFINDEN nur, wenn ihn kein Info-Screen an falscher Stelle zeichnen kann: ohne Zuschauer,
    // oder der Host zeigt dieselbe Strecke (oder noch keine). Der Info-Screen zeichnet die zuletzt gemeldete Strecke
    // (d.strecke) und darauf JEDEN Punkt; eine alte Fassung kann einen Punkt nicht ueberspringen. Faehrt man virtuell
    // eine andere Strecke, als der Host zeigt, geht mit Zuschauern also keine Probe mit (die Mitspieler auf derselben
    // Strecke sehen das Auto dann nicht), statt dass ein falscher Punkt auf dem Fernseher steht.
    const hostStrecke = (typeof mpLetzterStand !== 'undefined' && mpLetzterStand && mpLetzterStand.strecke) || '';
    const erfinden = !(mp.zuschauer > 0) || !hostStrecke || hostStrecke === mpStreckenCode();
    if (e.teil && (ich || erfinden)) {
      if (!ich) {
        let farbe = '#ffffff';
        try { farbe = vfLack() || farbe; } catch (x) { /* weiss */ }
        ich = { farbe, kuerzel: '', rolle: 'player' };
      }
      ich.index = e.teil.index; ich.phase = e.teil.phase;
    }
    if (!ich) return marken;
    ich.w = e.w;
    liste.unshift(ich);
    return liste;
  }

  // Die Probe eines Fahrers aus dem Host-Stand (fahrer[].pos[].w) oder null. Prueft die Form, nicht den Inhalt.
  function mgProbeLesen(f) {
    if (!f || !Array.isArray(f.pos)) return null;
    const it = f.pos.find((p) => p && p.w && typeof p.w === 'object' && Array.isArray(p.w.p) && typeof p.w.c === 'string');
    return it ? it.w : null;
  }

  // Aus mpHolen: Geister aus dem Host-Stand. Nur andere Fahrer, nur frische Proben, nur GENAU derselbe Streckencode.
  // v1.8.166: im echten Fahren (wenn eoOptionAn) werden echte Mitspieler (w.m === 'r') derselben Strecke in
  // mg.geister aufgenommen und andere echte Fahrer gemerkt (andereEcht), damit beide Seiten ihre Proben senden.
  function mgAufnehmen(d) {
    const meins = imStrecke(), virt = mgVirtuell(), jetzt = mgHostJetzt(), echtAn = !virt && mgEchtOnlineAn();
    const da = {};
    let andere = false, andereEcht = false;
    const hostStrecke = (d && typeof d.strecke === 'string') ? d.strecke : '';
    for (const f of ((d && d.fahrer) || [])) {
      if (!f || !f.id || f.id === mp.id) continue;
      const w = mgProbeLesen(f);
      if (!w) {
        // Noch keine Probe vom anderen Fahrer (z. B. zwei echte Fahrer vor dem ersten Bericht):
        // wenn aktiv und dieselbe (oder noch keine) Host-Strecke, eigene Probe senden, damit die
        // Gegenseite uns sofort sieht.
        if (meins.c && (typeof mpAktiv !== 'function' || mpAktiv(f)) && (!hostStrecke || hostStrecke === meins.c)) {
          andereEcht = true;
        }
        continue;
      }
      if (!(Number(f.posAlter) <= MG_FRISCH_S)) continue;
      if (!meins.c || w.c !== meins.c) continue;
      if (w.m === 'v') andere = true;
      if (w.m === 'r') andereEcht = true;
      if (!virt && !(echtAn && w.m === 'r')) continue;
      const g = mg.geister[f.id] || (mg.geister[f.id] = imGeistNeu(f.id));
      da[f.id] = true;
      g.echt = w.m === 'r';
      g.name = imSchildName(f.name);   // v1.8.136: fuer das Namensschild aufgeraeumt
      imGeistInfoSetzen(g, { m: g.echt ? 'r' : 'v', a: w.a, l: w.l, lv: w.lv });
      const periode = g.echt ? Math.max(1, meins.n) : 1;
      // v1.8.155/v1.8.175: ueber den gemeinsamen Einstieg (97c-internet.js), bei schnellem LAN-Takt (< 150 ms) knackige Glaettung.
      const neu = imGeistFuettern(g, w.p.map((q) => (Array.isArray(q) ? imSampleDecode(q.map(Number)) : null)), periode, jetzt);
      if (neu && !g.echt) {
        const mono = performance.now(), vor = mg.lastRxMap[f.id] || 0;
        mg.lastRxMap[f.id] = mono;
        if ((vor && (mono - vor) < 150) || (mgVirtuell() && andere)) {
          g.lanSchnellAt = mono;
          const rtt = (mp.proben && mp.proben.length) ? mp.proben.reduce((a, x) => (x.weg < a.weg ? x : a)).weg : 30;
          g.horizont = Math.max(100, Math.min(350, Math.round(rtt + 120)));
        }
      }
    }
    Object.keys(mg.geister).forEach((id) => { if (!da[id]) delete mg.geister[id]; });
    mg.andereVirtuell = andere;
    mg.andereEcht = andereEcht;
    if (virt && typeof imStandZeichnen === 'function') imStandZeichnen();
  }

  // Aus vfSzeneMalen (60d-virtuell.js), nach den Internet-Geistern.
  function mgGeisterMalen(gl, pv, blick, auge) {
    if (!mp.an || typeof VF === 'undefined' || !(VF.tprog || VF.prog) || !VF.pts) return;
    imGeisterZeichnen(gl, pv, blick, auge, mg.geister, mgHostJetzt(), mg.uhr);
  }
  // v1.8.136: Schatten in der Schattenkarte (aus vfSchattenPass, 60d-virtuell.js), wie die Internet-Mitspieler.
  function mgGeisterSchatten(gl, SP) {
    if (!mp.an || typeof VF === 'undefined' || !(VF.tprog || VF.prog) || !VF.pts) return;
    imGeisterSchattenQuelle(gl, SP, mg.geister, mgHostJetzt(), mg.uhr);
  }
