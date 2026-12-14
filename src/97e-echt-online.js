  // ============================== ECHTE ONLINE-GEGNER & LOKALER ZWILLING (v1.8.166 / v1.8.249, WIP) ==============================
  //
  // BESTELLT (2026-12-09 / 2026-12-11):
  //   1. "Erstmal soll es funktionieren, dass jeder fuer sich faehrt und die Zeiten des anderen angezeigt werden
  //      und position auf der virtuellen streckenkarte."
  //   2. "Danach: Das Auto des jeweils anderen spieler soll ueber Multiplayer gesteuert werden, aber wenn der mitspieler
  //      mit seinem echten auto bei sich von der bahn faehrt, soll der 'Lokale Zwilling' nicht auch von der bahn fahren
  //      sondern am Rand stehen bleiben. Oberste Prioritaet soll dabei sein, dass die Rundenzeiten moeglichst gleich sind.
  //      Zeige dann die tatsaechlichen Rundenzeiten der Gegner mit an und deren Position auf der Karte und mach optional,
  //      dass ich ein weiteres Auto bei mir verbinde, was dann in echt die Position des online-partners 'anzeigt'.
  //      Zeige auch die Diskrepanz an."
  //
  // Aufbau:
  //   - Jeder echte Mitspieler (Modus 'r' auf derselben Strecke) erscheint mit seinen TATSAECHLICH gemeldeten
  //     Rundenzeiten und seiner wahren Position auf der virtuellen Streckenkarte (Cockpit-Minikarte, Rennuebersicht,
  //     Editor, Info-Screen), auch wenn er schon im Ziel ist oder gar kein zweites Auto lokal verbunden wurde.
  //   - Optional kann ein weiteres verbundenes Carrera-Auto in der Garage die Rolle 'online' ("Online-Gegner (WIP)")
  //     erhalten (separat schaltbar ueber #on-echt-zwilling): es faehrt als "Lokaler Zwilling" auf der eigenen Matte,
  //     kalibriert seinen Grundtempo-Faktor (eoGain + eoTrim) laufend auf identische Rundenzeiten zum Online-Partner,
  //     zieht bei Abflug des Partners (abseits) sicher an den rechten Streckenrand und wartet dort im Stillstand,
  //     ohne selbst von der Bahn zu fliegen. Live- und Rundenzeit-Diskrepanz werden fortlaufend gemessen und angezeigt.
  //   - Null Mehraufwand im 45-ms-BLE-Sendetakt des Spielers (controlHeartbeat bleibt unberuehrt).

  const EO_STORE = 'omegasim-echt-online';
  const EO_ZWILLING_STORE = 'omegasim-echt-zwilling';
  const EO_STALE_MS = 4500;          // aeltere Proben: Live-Punkt/Zwilling haelt an; gemeldete Runden bleiben im Rennergebnis
  const EO_KP = 0.52;                // Reglerverstaerkung: Zieltempo je Kachel Lagefehler
  const EO_KI = 0.14;                // Integral-Nachfuehrung je Sekunde Zeitversatz (gegen bleibenden Nachlauf)
  const EO_TOTBAND = 0.03;           // Totband in Kacheln (gegen Gas-Pendeln am Zielpunkt)
  const EO_STEHT_RATE = 0.04;        // Kacheln/s: darunter gilt der ferne Fahrer als stehend
  const EO_HALT_ABW = -0.85;         // ab so vielen Kacheln Vorsprung darf das Auto bis auf 0 bremsen
  const EO_SYNC_MS = 40;             // Drossel fuer den Quellenabgleich (hoechstens ~25 Hz)
  const EO_RAND_ZIEH_MS = 520;       // so lange rollt der Zwilling noch langsam vorwaerts, um an den rechten Rand zu ziehen
  const EO_RAND_GERADE = 0.82;       // sichere Rechts-Querlage auf Geraden (bleibt im optischen Leseband der Matte)
  const EO_RAND_KURVE = 0.68;        // etwas weiter innen in Kurven, damit der Sensor nie den Mattenrand verliert
  const EO_WARN_BLINK_MS = 420;      // ruhiger Warnblinker am Streckenrand bei Partner-Abflug (Scheinwerfer <-> Bremslicht)
  const EO_WIEDER_BLINK_MS = 640;    // Doppelblitz am physischen Zwilling beim Wiederanfahren nach Partner-Rueckkehr
  const EO_FARBEN = ['#38bdf8', '#a78bfa', '#34d399', '#fbbf24', '#f472b6', '#fb923c'];

  const eo = {
    liste: [],         // aktuelle ferne Echt-Gegner mit frischen Positionsproben auf derselben Strecke
    nachId: {},        // key -> Eintrag (behaelt geglaetteten Ort ueber Takte)
    rundenCache: {},   // rennenSchl:key -> { laps, vorlauf, rundenN, letzteMs, besteMs } (ueberlebt Abflugpausen & Zieleinlauf)
    bindung: {},       // carKey -> remoteKey (stabile 1:1-Zuordnung je physischem 'online'-Auto)
    letzteUhr: 0,      // performance.now() des letzten Schritts
    syncAt: 0,         // performance.now() des letzten Quellenabgleichs
    grund: [],         // v1.9.5: warum ein Lokaler Zwilling wartet ({ name, text } je Mitspieler ohne Folgeprobe)
  };

  // ---- Optionen: #on-echt-online (Gegner auf Karte/Zeiten) & #on-echt-zwilling (optionales physisches Zwillingsauto) ----
  function eoOptionAn() {
    const el = typeof $ === 'function' ? $('on-echt-online') : null;
    if (el) return !!el.checked;
    try { return localStorage.getItem(EO_STORE) !== '0'; } catch (e) { return true; }
  }
  function eoZwillingAn() {
    const el = typeof $ === 'function' ? $('on-echt-zwilling') : null;
    if (el) return !!el.checked;
    try { return localStorage.getItem(EO_ZWILLING_STORE) !== '0'; } catch (e) { return true; }
  }
  function eoZwillingAktiv() {
    return eoOptionAn() && eoZwillingAn();
  }
  function eoZwillingeAnhalten() {
    if (typeof garage === 'undefined' || !Array.isArray(garage) || typeof stopGhost !== 'function') return;
    for (const c of garage) {
      if (c && c.role === 'online' && c.ghost && c.ghost.running) {
        try { stopGhost(c); } catch (e) { /* egal */ }
      }
    }
  }
  function eoOptionSetzen(an) {
    const v = !!an;
    try { localStorage.setItem(EO_STORE, v ? '1' : '0'); } catch (e) { /* privat */ }
    const el = typeof $ === 'function' ? $('on-echt-online') : null;
    if (el && el.checked !== v) el.checked = v;
    if (!v) {
      eoZwillingeAnhalten();
      eoZuruecksetzen();
    }
    if (typeof mpPosTakt === 'function') mpPosTakt();
    if (typeof mpPollTakt === 'function') mpPollTakt();
    if (typeof renderGarage === 'function') { try { renderGarage(); } catch (e) { /* egal */ } }
  }
  function eoZwillingSetzen(an) {
    const v = !!an;
    try { localStorage.setItem(EO_ZWILLING_STORE, v ? '1' : '0'); } catch (e) { /* privat */ }
    const el = typeof $ === 'function' ? $('on-echt-zwilling') : null;
    if (el && el.checked !== v) el.checked = v;
    if (!v) eoZwillingeAnhalten();
    else if (eoOptionAn() && typeof garage !== 'undefined' && Array.isArray(garage)
             && typeof raceState !== 'undefined' && (raceState === 'racing' || raceState === 'finishing')
             && typeof startGhost === 'function') {
      for (const c of garage) {
        if (c && c.role === 'online' && c.device && !(c.ghost && c.ghost.running)) {
          try { startGhost(c); } catch (e) { /* egal */ }
        }
      }
    }
    if (typeof renderGarage === 'function') { try { renderGarage(); } catch (e) { /* egal */ } }
  }
  (function eoOptionInit() {
    const el = typeof $ === 'function' ? $('on-echt-online') : null;
    if (el) {
      try { el.checked = localStorage.getItem(EO_STORE) !== '0'; } catch (e) { el.checked = true; }
      el.addEventListener('change', () => eoOptionSetzen(!!el.checked));
    }
    const zwEl = typeof $ === 'function' ? $('on-echt-zwilling') : null;
    if (zwEl) {
      try { zwEl.checked = localStorage.getItem(EO_ZWILLING_STORE) !== '0'; } catch (e) { zwEl.checked = true; }
      zwEl.addEventListener('change', () => eoZwillingSetzen(!!zwEl.checked));
    }
  })();

  function eoZuruecksetzen() {
    eo.liste = [];
    eo.nachId = {};
    eo.rundenCache = {};
    eo.bindung = {};
    eo.letzteUhr = 0;
    eo.syncAt = 0;
    eo.grund = [];
  }

  function eoEsc(x) {
    return String(x === undefined || x === null ? '' : x)
      .replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  }

  // Kleines Zeichen fuer Rangliste und Ergebnis: Weltkugel (Internet) oder Funkwellen (WLAN).
  function eoBadgeHtml(quelle) {
    const tip = quelle === 'mp' ? t('WLAN-Mehrspieler') : t('Internet Multiplayer');
    const svg = quelle === 'mp'
      ? '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">'
        + '<path d="M2 6.5a8.5 8.5 0 0 1 12 0M4.5 9.2a5 5 0 0 1 7 0M7 12a1.4 1.4 0 0 1 2 0" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
      : '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">'
        + '<circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/>'
        + '<ellipse cx="8" cy="8" rx="2.8" ry="6" fill="none" stroke="currentColor" stroke-width="1.2"/>'
        + '<path d="M2.2 8h11.6" stroke="currentColor" stroke-width="1.2"/></svg>';
    return '<span class="eo-badge eo-badge-' + (quelle === 'mp' ? 'mp' : 'im')
      + '" title="' + eoEsc(tip) + '">' + svg + '</span>';
  }

  // ---- Hilfen fuer Ort, Farbe und gemeldete Runden ------------------------------------------------
  function eoFarbeFuer(key) {
    let h = 0;
    const s = String(key || '');
    for (let i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) | 0;
    return EO_FARBEN[Math.abs(h) % EO_FARBEN.length];
  }

  function eoAutoKey(car) {
    if (!car) return '';
    return String((car.device && car.device.id) || car.tag || car.alias || '');
  }

  function eoVzMsText(ms) {
    if (!Number.isFinite(ms)) return '';
    const s = ms / 1000;
    return (s >= 0 ? '+' : '−') + Math.abs(s).toFixed(2).replace('.', ',') + ' s';
  }

  // Rundenliste fuer raceAllCars()/ovDaten()/renderRaceResults() aus den GEMELDETEN Runden des fernen
  // Spielers (nie lokal simuliert). Behaelt beobachtete Einzelrunden und gleicht Gesamtzeit ueber
  // vorlauf ab, damit die Sortierung (Runden, dann Gesamtzeit) exakt dem Fernstand entspricht.
  function eoRundenAbgleichen(e, n, summeMs, letzteMs, besteMs) {
    n = Math.max(0, Math.floor(Number(n) || 0));
    if (n === 0) {
      e.laps = [];
      e.vorlauf = 0;
      e.rundenN = 0;
      e.letzteMs = 0;
      e.besteMs = 0;
      return;
    }
    const gLetzte = Number.isFinite(letzteMs) && letzteMs > 0 ? Math.round(letzteMs) : 0;
    const gBeste = Number.isFinite(besteMs) && besteMs > 0 ? Math.round(besteMs) : 0;
    const gSumme = Number.isFinite(summeMs) && summeMs > 0 ? Math.round(summeMs) : 0;
    if (!Array.isArray(e.laps) || n < e.rundenN) e.laps = [];
    if (n === e.rundenN + 1 && gLetzte > 0) {
      e.laps.push({ ms: gLetzte });
    } else if (n !== e.laps.length) {
      const ersatz = gLetzte || gBeste || (gSumme ? Math.round(gSumme / n) : 10000);
      while (e.laps.length < n) e.laps.push({ ms: ersatz });
      if (e.laps.length > n) e.laps.length = n;
    }
    if (gLetzte > 0 && e.laps.length) e.laps[e.laps.length - 1] = { ms: gLetzte };
    if (gBeste > 0 && e.laps.length) {
      let minMs = Infinity;
      for (let i = 0; i < e.laps.length; i++) if (e.laps[i].ms < minMs) minMs = e.laps[i].ms;
      if (minMs > gBeste) {
        e.laps[0] = { ms: gBeste };
      }
    }
    let sum = 0;
    for (let i = 0; i < e.laps.length; i++) sum += e.laps[i].ms;
    e.vorlauf = gSumme > 0 ? Math.max(0, gSumme - sum) : 0;
    e.rundenN = n;
    e.letzteMs = gLetzte || (e.laps.length ? e.laps[e.laps.length - 1].ms : 0);
    e.besteMs = gBeste || (e.laps.length ? Math.min.apply(null, e.laps.map((l) => l.ms)) : 0);
  }

  // Adaptiver Verzug fuer die Interpolation des fernen Autos (ms): bei direktem WebRTC / EU-WebSocket
  // knapp hinter der neuesten Probe (~60-150 ms), beim Relais/WLAN passend zur gemessenen Verspaetung.
  function eoAdaptiverVerzug(g, mono) {
    const p2pFrisch = !!(g && g.p2pAt && (mono - g.p2pAt) < 1800);
    const lags = g && Array.isArray(g.lags) ? g.lags : [];
    const letzterLag = lags.length ? lags[lags.length - 1] : (p2pFrisch ? 45 : 400);
    if (p2pFrisch) return Math.max(60, Math.min(250, letzterLag + 55));
    const ziel = g && Number.isFinite(g.verzugZiel) ? g.verzugZiel * 0.55 : (letzterLag + 200);
    return Math.max(250, Math.min(2200, ziel));
  }

  // v1.9.5 BESTELLT: "Online multiplayer hat in eine Richtung geklappt, in die andere aber nicht. D.h. bei einem Spieler
  // ist der Online-Gegner-Wagen nicht losgefahren." Ursache: Faehrt der Partner VIRTUELL auf derselben gebauten Bahn
  // (echter Host, virtueller Gast; imStreckeUebernehmen laedt dem Gast genau den Bahncode des Hosts, info.c passt), sah der
  // virtuelle Gast das echte Auto des Hosts fahren (imGeistLage rechnet Teil -> Bogen), der Lokale Zwilling beim echten
  // Host blieb aber fuer immer stehen: eoQuellenSync nahm nur Partner mit g.echt. Virtuelle Proben sind Rundenanteile
  // (Periode 1); hier werden sie ueber die Teillaengen (tileLengthM) in Teil + Anteil der eigenen Bahn umgerechnet.
  let eoTeilTab = null;
  function eoTeilTabelle(tiles) {
    if (eoTeilTab && eoTeilTab.tiles === tiles && eoTeilTab.n === tiles.length) return eoTeilTab;
    const n = tiles.length, cum = [0];
    for (let i = 0; i < n; i++) {
      const L = typeof tileLengthM === 'function' ? tileLengthM(tiles[i] && tiles[i].type) : null;
      cum.push(cum[i] + (Number.isFinite(L) && L > 0 ? L : 0.43));
    }
    eoTeilTab = { tiles, n, cum, total: cum[n] };
    return eoTeilTab;
  }
  // Rundenanteil (stetig ueber Runden, z. B. 2,37) -> Teile (Runden * n + Teil + Anteil), Tempo Runden/s -> Teile/s.
  function eoVirtZiel(ziel, n) {
    const tiles = typeof currentTrackTiles !== 'undefined' ? currentTrackTiles : null;
    if (!ziel || !Number.isFinite(ziel.v) || !tiles || tiles.length !== n || !(n >= 3)) return null;
    const T = eoTeilTabelle(tiles);
    if (!(T.total > 0)) return null;
    const runden = Math.floor(ziel.v);
    const s = (ziel.v - runden) * T.total;
    let k = 0;
    while (k < n - 1 && T.cum[k + 1] <= s) k++;
    const len = Math.max(1e-6, T.cum[k + 1] - T.cum[k]);
    const f = Math.max(0, Math.min(0.999999, (s - T.cum[k]) / len));
    const r = Number.isFinite(ziel.r) ? ziel.r * T.total / len : 0;
    return { v: runden * n + k + f, q: 0, z: 0, r };
  }

  // Ein Zeitschritt fuer den geglaetteten Sollort eines fernen Gegners: interpoliert aus dem
  // Probenpuffer (imGeistZiel mit adaptivem Verzug) und bewegt sich streng monoton (nie rueckwaerts).
  // v1.8.249: Meldet der Partner "neben der Bahn" (g.abseits), friert der Sollort am Abflugteil ein
  // (statt blind weiterzulaufen), damit Karte und Lokaler Zwilling sofort reagieren.
  function eoGegnerSchritt(e, g, tNow, dt, n, mono) {
    if (!g || !g.proben || !g.proben.length || !(n >= 3)) return false;
    const verzug = eoAdaptiverVerzug(g, mono);
    const zielRoh = imGeistZiel(g, tNow - verzug);
    // v1.9.5: virtueller Partner (Periode 1, Rundenanteil) -> Teile der eigenen Bahn.
    const ziel = g.echt ? zielRoh : eoVirtZiel(zielRoh, n);
    if (!ziel || !Number.isFinite(ziel.v)) return false;
    const istAbseits = !!(g.mehr && g.abseits);
    e.abseits = istAbseits;
    const rate = istAbseits ? 0 : Math.max(0, Number.isFinite(ziel.r) ? ziel.r : 0);
    const d = Math.max(0, Math.min(0.25, dt || 0));
    if (e.ort === null || e.ort === undefined) {
      e.ort = ziel.v;
    } else if (istAbseits) {
      // Partner ist neben der Bahn: Sollort exakt an der letzten Bahnstelle festhalten (kein blindes Weiterlaufen).
      if (ziel.v > e.ort && ziel.v - e.ort < 0.35) e.ort = ziel.v;
    } else if (ziel.v - e.ort > n * 0.45) {
      // Grosser Vorwaertssprung (z. B. nach Wiedereinsetzen auf der Bahn): nachziehen statt ewig hinterherkriechen.
      e.ort = ziel.v;
    } else {
      const fehl = ziel.v - e.ort;
      const korrMax = (0.75 * rate + 0.025 * n) * d;
      let schritt = rate * d + Math.max(-korrMax, Math.min(korrMax, fehl * (1 - Math.exp(-d / 0.20))));
      if (schritt < 0) schritt = 0;
      e.ort += schritt;
    }
    if (!istAbseits && rate > EO_STEHT_RATE) {
      const a = 1 - Math.exp(-Math.max(0.01, d) / 0.9);
      e.rateMittel = Number.isFinite(e.rateMittel) && e.rateMittel > 0
        ? e.rateMittel + (rate - e.rateMittel) * a
        : rate;
    } else if (!Number.isFinite(e.rateMittel) && e.letzteMs > 1000) {
      e.rateMittel = n / (e.letzteMs / 1000);
    }
    const w = ((e.ort % n) + n) % n;
    e.index = Math.floor(w);
    e.phase = Math.max(0, Math.min(0.999999, w - e.index));
    e.rate = rate;
    e.verzug = verzug;
    e.ortGes = (e.rundenN || 0) * n + w;
    return true;
  }

  function eoRennenCacheKey(quelle, key) {
    if (quelle === 'im' && typeof im !== 'undefined' && im && im.code && im.rennen) {
      return im.code + ':' + im.rennen.nr + ':' + key;
    }
    return quelle + ':' + key;
  }

  function eoRundenMitCache(e, cacheKey, n, summeMs, letzteMs, besteMs) {
    const c = eo.rundenCache[cacheKey];
    if (c && (!e.laps || !e.laps.length) && c.rundenN > 0 && n >= c.rundenN) {
      e.laps = c.laps.map((l) => ({ ms: l.ms }));
      e.vorlauf = c.vorlauf;
      e.rundenN = c.rundenN;
      e.letzteMs = c.letzteMs || 0;
      e.besteMs = c.besteMs || 0;
    }
    eoRundenAbgleichen(e, n, summeMs, letzteMs, besteMs);
    if (e.rundenN > 0) {
      eo.rundenCache[cacheKey] = {
        laps: e.laps.map((l) => ({ ms: l.ms })),
        vorlauf: e.vorlauf || 0,
        rundenN: e.rundenN,
        letzteMs: e.letzteMs || 0,
        besteMs: e.besteMs || 0,
      };
    }
  }

  // ---- Quellen sammeln: Internet Multiplayer (im.geister) und WLAN-Mehrspieler (mg.geister) -------
  // Nur Modus 'r', nur GENAU derselbe Streckencode, nur frische Proben (<= EO_STALE_MS).
  function eoQuellenSync(erzwingen) {
    const mono = performance.now();
    if (!erzwingen && eo.syncAt && mono - eo.syncAt < EO_SYNC_MS) return eo.liste;
    const dt = eo.letzteUhr ? Math.max(0, Math.min(0.25, (mono - eo.letzteUhr) / 1000)) : 0.05;
    eo.syncAt = mono;
    eo.letzteUhr = mono;

    const virt = typeof vfAktiv === 'function' && vfAktiv();
    if (!eoOptionAn() || virt) {
      eo.liste = [];
      eo.grund = [];
      return eo.liste;
    }
    const meins = typeof imStrecke === 'function' ? imStrecke() : { c: '', n: 0 };
    const n = meins.n || (typeof currentTrackTiles !== 'undefined' && currentTrackTiles ? currentTrackTiles.length : 0);
    if (!meins.c || !(n >= 3)) {
      eo.liste = [];
      eo.grund = [];
      return eo.liste;
    }

    const aktiv = {};
    const neuListe = [];
    const grund = [];
    const grundDazu = (name, text) => { grund.push({ name: String(name || '').trim() || 'Online', text }); };

    // 1. Internet Multiplayer (EU-WebSocket / WebRTC P2P oder Apps-Script-Relais)
    if (typeof im !== 'undefined' && im && im.an && im.raum && im.geister) {
      const tIm = typeof imRennenServerJetzt === 'function' ? imRennenServerJetzt() : (typeof imServerJetzt === 'function' ? imServerJetzt() : Date.now());
      const tP2p = typeof imP2pJetzt === 'function' ? imP2pJetzt() : tIm;
      const spieler = im.raum.spieler || [];
      for (const p of spieler) {
        if (!p || !p.pid || p.pid === im.pid) continue;
        const pName = typeof imSchildName === 'function' ? imSchildName(p.name) : String(p.name || '');
        if (typeof imAktiv === 'function' && !imAktiv(p)) { grundDazu(pName, 'ist nicht aktiv'); continue; }
        const info = p.info || {};
        if (info.c !== meins.c) { grundDazu(pName, 'fährt eine andere Strecke'); continue; }
        const key = 'im:' + p.pid;
        const s = im.rennen && typeof imStandVon === 'function' ? imStandVon(p, im.rennen.nr) : null;
        if (s && (s.n > 0 || s.f)) {
          const tmp = eo.nachId[key] || { laps: [], vorlauf: 0, rundenN: 0 };
          eoRundenMitCache(tmp, eoRennenCacheKey('im', key), s.n, s.z, s.l, s.b);
        }
        const g = im.geister[p.pid];
        if (!g || !g.proben || !g.proben.length) { grundDazu(pName, 'noch keine Positionsdaten'); continue; }
        // v1.9.5: auch virtuelle Partner auf GENAU derselben gebauten Bahn (info.c oben), ausser Hubschrauber/Flugzeug.
        if (!g.echt && (info.m !== 'v' || (typeof imGeistIstFlug === 'function' && imGeistIstFlug(g)))) {
          grundDazu(pName, 'fliegt, der Zwilling folgt nur Autos');
          continue;
        }
        const letzte = g.proben[g.proben.length - 1];
        const tG = g.p2pClock ? tP2p : tIm;
        const p2pAlter = g.p2pAt ? Math.max(0, mono - g.p2pAt) : Infinity;
        const serverAlter = Math.max(0, tG - letzte.t);
        const alter = Math.min(p2pAlter, serverAlter);
        if (!(alter <= EO_STALE_MS)) { grundDazu(pName, 'Positionsdaten veraltet'); continue; }

        const e = eo.nachId[key] || (eo.nachId[key] = {
          key, pid: String(p.pid), quelle: 'im', name: '', farbe: eoFarbeFuer(key),
          ort: null, ortGes: null, index: 0, phase: 0, rate: 0, rateMittel: 0, verzug: 0,
          abseits: false, fertig: false, laps: [], vorlauf: 0, rundenN: 0, letzteMs: 0, besteMs: 0,
        });
        e.name = (typeof imSchildName === 'function' ? imSchildName(p.name) : String(p.name || '')).trim() || 'Online';
        e.alter = alter;
        e.geist = g;
        e.virt = !g.echt;
        e.p2p = p2pAlter < 1800;
        e.fertig = !!(s && s.f);
        if (s) {
          eoRundenMitCache(e, eoRennenCacheKey('im', key), s.n, s.z, s.l, s.b);
        } else {
          eoRundenAbgleichen(e, 0, 0, 0, 0);
        }
        if (eoGegnerSchritt(e, g, tG, dt, n, mono)) {
          aktiv[key] = true;
          neuListe.push(e);
        }
      }
    }

    // 2. WLAN-Mehrspieler (mg.geister aus dem w-Feld der Kartenpunkte)
    if (typeof mp !== 'undefined' && mp && mp.an && typeof mg !== 'undefined' && mg && mg.geister) {
      const tMp = typeof mgHostJetzt === 'function' ? mgHostJetzt() : Date.now();
      const fahrer = (typeof mpLetzterStand !== 'undefined' && mpLetzterStand && mpLetzterStand.fahrer) || [];
      for (const f of fahrer) {
        if (!f || !f.id || f.id === mp.id) continue;
        if (typeof mpAktiv === 'function' && !mpAktiv(f)) continue;
        if (f.posAlter !== undefined && !(Number(f.posAlter) <= EO_STALE_MS / 1000)) continue;
        const g = mg.geister[f.id];
        if (!g || !g.echt || !g.proben || !g.proben.length) continue;
        const letzte = g.proben[g.proben.length - 1];
        const alter = Math.max(0, tMp - letzte.t);
        if (!(alter <= EO_STALE_MS)) continue;

        const key = 'mp:' + f.id;
        const e = eo.nachId[key] || (eo.nachId[key] = {
          key, pid: String(f.id), quelle: 'mp', name: '', farbe: eoFarbeFuer(key),
          ort: null, ortGes: null, index: 0, phase: 0, rate: 0, rateMittel: 0, verzug: 0,
          abseits: false, fertig: false, laps: [], vorlauf: 0, rundenN: 0, letzteMs: 0, besteMs: 0,
        });
        e.name = (typeof imSchildName === 'function' ? imSchildName(f.name) : String(f.name || '')).trim() || 'WLAN';
        e.alter = alter;
        e.geist = g;
        e.p2p = false;
        const summeMs = Number.isFinite(f.summe) ? Number(f.summe) : 0;
        const letzteMs = Number.isFinite(f.letzte) && f.letzte > 0 ? Math.round(f.letzte * 1000) : 0;
        const besteMs = Number.isFinite(f.beste) && f.beste > 0 ? Math.round(f.beste * 1000) : 0;
        eoRundenMitCache(e, eoRennenCacheKey('mp', key), f.laps || 0, summeMs, letzteMs, besteMs);
        if (eoGegnerSchritt(e, g, tMp, dt, n, mono)) {
          aktiv[key] = true;
          neuListe.push(e);
        }
      }
    }

    // Veraltete Live-Eintraege aufraeumen (ihre gemeldeten Runden bleiben in eo.rundenCache erhalten).
    Object.keys(eo.nachId).forEach((k) => { if (!aktiv[k]) delete eo.nachId[k]; });
    neuListe.sort((a, b) => a.key.localeCompare(b.key));
    eo.liste = neuListe;
    eo.grund = grund;
    eoBindungenAbgleichen();
    return eo.liste;
  }

  // ---- Stabile 1:1-Zuordnung zwischen physischen 'online'-Autos und fernen Gegnern ----------------
  function eoBindungenAbgleichen() {
    if (typeof garage === 'undefined' || !Array.isArray(garage)) return;
    if (!eoZwillingAktiv()) {
      eo.bindung = {};
      return;
    }
    const onlineAutos = garage.filter((c) => c && c.role === 'online');
    const autoKeys = new Set(onlineAutos.map(eoAutoKey).filter(Boolean));
    Object.keys(eo.bindung).forEach((ck) => {
      if (!autoKeys.has(ck) || !eo.nachId[eo.bindung[ck]]) delete eo.bindung[ck];
    });
    const belegt = new Set(Object.values(eo.bindung));
    for (const car of onlineAutos) {
      const ck = eoAutoKey(car);
      if (!ck || eo.bindung[ck]) continue;
      const frei = eo.liste.find((e) => !belegt.has(e.key));
      if (frei) {
        eo.bindung[ck] = frei.key;
        belegt.add(frei.key);
      }
    }
  }

  function eoBindung(car) {
    if (!car || car.role !== 'online' || !eoZwillingAktiv()) return null;
    eoQuellenSync(false);
    const ck = eoAutoKey(car);
    const rk = ck ? eo.bindung[ck] : null;
    return rk ? (eo.nachId[rk] || null) : null;
  }

  function eoAutoFuerGegner(remoteKey) {
    if (!eoZwillingAktiv() || typeof garage === 'undefined' || !Array.isArray(garage)) return null;
    for (const car of garage) {
      if (!car || car.role !== 'online') continue;
      const ck = eoAutoKey(car);
      if (ck && eo.bindung[ck] === remoteKey) return car;
    }
    return null;
  }

  // ---- Randhalt-Steuerung & Lichtsignale fuer den Lokalen Zwilling (aus 90-ghosts.js) --------------
  function eoRandQuer(car) {
    const g = car && car.ghost;
    if (!g || car.role !== 'online' || !g.eoAmRand) return null;
    return Number.isFinite(g.eoRandQuer) ? g.eoRandQuer : EO_RAND_GERADE;
  }
  function eoRandSofort(car) {
    const g = car && car.ghost;
    return !!(g && car.role === 'online' && g.eoAmRand);
  }
  function eoRandByte(car) {
    const g = car && car.ghost;
    if (!g || car.role !== 'online' || g.eoAmRand !== 'zieht') return null;
    return Number.isFinite(g.eoRandQuer) ? g.eoRandQuer : EO_RAND_GERADE;
  }

  // v1.8.253 BESTELLT: Physisches Lichtsignal am Lokalen Zwilling:
  //   1. Partner neben der Bahn (Zwilling zieht an den Rand / wartet am Rand): ruhiges Warnblinken (Scheinwerfer <-> Bremslicht alle 420 ms).
  //   2. Partner wieder auf der Bahn (Wiederanfahrt): kurzer Doppelblitz der Scheinwerfer (pitBlinkDunkel).
  //   3. Normale Fahrt: spiegelt live Bremslicht und Lichthupe des echten Online-Partners.
  function eoLichtSignal(car, lights, now) {
    const g = car && car.ghost;
    if (!g || car.role !== 'online' || !eoZwillingAktiv()) {
      if (g) g.eoLichtModus = '';
      return lights;
    }
    const tJetzt = Number.isFinite(now) ? now : (typeof rennZeitJetzt === 'function' ? rennZeitJetzt() : Date.now());
    const headBit = typeof LIGHT_HEAD === 'number' ? LIGHT_HEAD : 0x02;
    const brakeBit = typeof LIGHT_BRAKE === 'number' ? LIGHT_BRAKE : 0x01;
    // Basisbits aus lights behalten (insbesondere RAIL_MODE.b14bit im Leitplanken-Modus sowie trackModeBit).
    const basisBit = lights & ~(headBit | brakeBit);
    if (g.eoAmRand === 'zieht' || g.eoAmRand === 'steht') {
      const seitRand = Math.max(0, tJetzt - (g.eoRandSeit || tJetzt));
      const vornAn = (Math.floor(seitRand / EO_WARN_BLINK_MS) % 2) === 0;
      g.eoLichtModus = 'warn';
      return (basisBit | (vornAn ? headBit : brakeBit)) & 0xff;
    }
    if (g.eoWiederSeit && (tJetzt - g.eoWiederSeit) >= 0 && (tJetzt - g.eoWiederSeit) < EO_WIEDER_BLINK_MS) {
      const seitWieder = tJetzt - g.eoWiederSeit;
      const dunkel = typeof pitBlinkDunkel === 'function'
        ? pitBlinkDunkel(seitWieder)
        : ((seitWieder % 260) < 110 && seitWieder < 520);
      g.eoLichtModus = 'wieder';
      return dunkel ? (lights & ~headBit & 0xff) : lights;
    }
    const gegner = eoBindung(car);
    const fg = gegner && gegner.geist;
    let out = lights;
    let modus = '';
    if (fg && fg.mehr) {
      if (fg.br) {
        out = (out | brakeBit) & 0xff;
        modus = 'bremse';
      }
      const flAktiv = !!(fg.fl || (fg.flBis && performance.now() < fg.flBis));
      if (flAktiv) {
        const dunkel = typeof pitBlinkMuster === 'function'
          ? pitBlinkMuster(Math.max(0, tJetzt) % 900)
          : ((Math.floor(Math.max(0, tJetzt) / 120) % 2) === 0);
        if (dunkel) out = out & ~headBit & 0xff;
        modus = 'lichthupe';
      }
    }
    g.eoLichtModus = modus;
    return out;
  }

  // ---- Kurven- und Bremsstil des echten Online-Partners je Streckenteil mitlernen (v1.8.253) -------
  function eoStilInit(g, n) {
    if (!g.eoStil || g.eoStil.n !== n) {
      g.eoStil = {
        n,
        grenze: null,
        zeit: 0,
        bremseOffen: false,
        kachelMs: new Array(n).fill(0),
        kachelBremse: new Array(n).fill(0),
        gemessen: 0,
        mittelMs: 0,
      };
    }
    return g.eoStil;
  }
  function eoStilStatAktualisieren(st) {
    let sum = 0, cnt = 0;
    for (let i = 0; i < st.n; i++) {
      if (st.kachelMs[i] > 0) { sum += st.kachelMs[i]; cnt++; }
    }
    st.gemessen = cnt;
    st.mittelMs = cnt > 0 ? sum / cnt : 0;
  }
  // Direkt beim Eintreffen jeder neuen Echt-Probe (imGeistFuettern -> Internet EU/WebRTC/Relay & WLAN):
  // interpoliert Kachelgrenzen exakt und lernt gleitend Durchfahrtszeit + Bremsneigung je Bahnteil k.
  function eoStilProbe(g, vorP, p) {
    const n = g && g.periode;
    if (!(n >= 3) || !p) return;
    const st = eoStilInit(g, n);
    if (p.abseits || (vorP && vorP.abseits)) {
      st.grenze = null;
      st.bremseOffen = false;
      return;
    }
    if (!vorP) {
      if (Math.abs(p.v - Math.round(p.v)) <= 0.08) {
        st.grenze = Math.round(p.v);
        st.zeit = p.t;
        st.bremseOffen = !!p.br;
      }
      return;
    }
    const dt = p.t - vorP.t;
    const dv = p.v - vorP.v;
    if (!(dt > 0 && dt <= 3500) || dv < -0.05 || dv > 2.6) {
      st.grenze = null;
      st.bremseOffen = false;
      return;
    }
    const starkVerzoegert = Number.isFinite(vorP.r) && Number.isFinite(p.r) && vorP.r > 0.6 && p.r < vorP.r * 0.72;
    if (vorP.br || p.br || starkVerzoegert) st.bremseOffen = true;
    if (st.grenze === null && Math.abs(vorP.v - Math.round(vorP.v)) <= 0.08) {
      st.grenze = Math.round(vorP.v);
      st.zeit = vorP.t;
    }
    const mStart = Math.floor(vorP.v) + 1;
    const mEnd = Math.floor(p.v);
    let geaendert = false;
    for (let m = mStart; m <= mEnd; m++) {
      const frac = dv > 1e-6 ? Math.max(0, Math.min(1, (m - vorP.v) / dv)) : 0;
      const tCross = vorP.t + frac * dt;
      if (st.grenze !== null && m > st.grenze) {
        const span = m - st.grenze;
        if (span === 1 || span === 2) {
          const einzelDauer = (tCross - st.zeit) / span;
          const alpha = span === 1 ? 0.55 : 0.30;
          for (let s = 0; s < span; s++) {
            const k = (((st.grenze + s) % n) + n) % n;
            const alt = st.kachelMs[k];
            if (einzelDauer >= 70 && einzelDauer <= 8000 && (!alt || (einzelDauer <= alt * 2.4 && einzelDauer >= alt * 0.38))) {
              st.kachelMs[k] = alt > 0 ? ((1 - alpha) * alt + alpha * einzelDauer) : einzelDauer;
              const brW = (s === span - 1 && st.bremseOffen) ? 1 : 0;
              st.kachelBremse[k] = (1 - alpha) * st.kachelBremse[k] + alpha * brW;
              geaendert = true;
            }
          }
        }
      }
      st.grenze = m;
      st.zeit = tCross;
      st.bremseOffen = !!p.br;
    }
    if (geaendert) eoStilStatAktualisieren(st);
  }

  // Relativer Kurvenstil-Faktor je Streckenteil fuer den physischen Lokalen Zwilling:
  // normiert um 1,0 (damit eoGain weiterhin exakt die Gesamtrundenzeit haelt, waehrend stilF die relative
  // Kurven-/Brems-/Beschleunigungsverteilung des Partners spiegelt, stets gedeckelt durch maxSicher).
  function eoTwinStilFaktor(car, g, gegner, basis, maxSicher, jetztMs, n) {
    const fg = gegner && gegner.geist;
    const st = fg && fg.eoStil && fg.eoStil.n === n ? fg.eoStil : null;
    const ti = g && g.tileIndex;
    if (!st || !(n >= 3) || ti === null || ti === undefined || !(basis > 0.05)) return 1;
    if (!g.eoTwinStil || g.eoTwinStil.key !== gegner.key || g.eoTwinStil.n !== n) {
      g.eoTwinStil = {
        key: gegner.key,
        n,
        basisTeil: new Array(n).fill(0),
        twinMs: new Array(n).fill(0),
        m: new Array(n).fill(0),
        kachel: null,
        seit: 0,
        fSum: 0,
        fN: 0,
        capN: 0,
        skip: 1,
      };
    }
    const ts = g.eoTwinStil;
    const unterbrochen = !!(g.eoAmRand || g.onlineWartet || car.parked || (typeof flagState !== 'undefined' && flagState !== 'green'));
    if (unterbrochen) {
      ts.kachel = null;
      ts.skip = 1;
      return 1;
    }
    const k = ((ti % n) + n) % n;
    ts.basisTeil[k] = basis;
    if (ts.kachel !== k) {
      if (ts.kachel !== null && (ts.kachel + 1) % n === k && ts.seit > 0) {
        const kp = ts.kachel;
        const dauer = jetztMs - ts.seit;
        if (ts.skip > 0) {
          ts.skip--;
        } else if (dauer >= 70 && dauer <= 8000 && st.kachelMs[kp] > 0) {
          ts.twinMs[kp] = ts.twinMs[kp] > 0 ? (0.4 * ts.twinMs[kp] + 0.6 * dauer) : dauer;
          let twinSum = 0, fernSum = 0, gemeinsam = 0;
          for (let i = 0; i < n; i++) {
            if (ts.twinMs[i] > 0 && st.kachelMs[i] > 0) {
              twinSum += ts.twinMs[i];
              fernSum += st.kachelMs[i];
              gemeinsam++;
            }
          }
          if (gemeinsam >= 2 && twinSum > 0 && fernSum > 0) {
            const twinAnteil = ts.twinMs[kp] / twinSum;
            const fernAnteil = st.kachelMs[kp] / fernSum;
            const verh = Math.max(0.75, Math.min(1.32, twinAnteil / Math.max(1e-4, fernAnteil)));
            const fAvg = ts.fN > 0 ? ts.fSum / ts.fN : (ts.m[kp] || 1);
            const gedeckelt = ts.fN > 0 && ts.capN * 2 > ts.fN;
            if (!(gedeckelt && verh > 1)) {
              ts.m[kp] = Math.max(0.62, Math.min(1.52, fAvg * (0.40 + 0.60 * verh)));
            }
          }
        }
      }
      ts.kachel = k;
      ts.seit = jetztMs;
      ts.fSum = 0;
      ts.fN = 0;
      ts.capN = 0;
    }
    if (!(st.gemessen >= 2 && st.mittelMs > 0 && st.kachelMs[k] > 0)) return 1;
    let bSum = 0, bCnt = 0;
    for (let i = 0; i < n; i++) {
      if (ts.basisTeil[i] > 0) { bSum += ts.basisTeil[i]; bCnt++; }
    }
    const basisMittel = bCnt > 0 ? bSum / bCnt : basis;
    const relPartner = st.mittelMs / st.kachelMs[k];
    const relNpc = Math.max(0.45, Math.min(1.65, basis / Math.max(0.1, basisMittel)));
    const ff = Math.max(0.68, Math.min(1.42, relPartner / relNpc));
    const grundF = ts.m[k] > 0 ? ts.m[k] : ff;
    let brMod = 1;
    if (st.kachelBremse[k] >= 0.35 && g.tileStart > 0) {
      const phase = Math.max(0, Math.min(1, (jetztMs - g.tileStart) / Math.max(120, st.kachelMs[k])));
      brMod = phase < 0.45 ? (1 + 0.09 * st.kachelBremse[k]) : (1 - 0.13 * st.kachelBremse[k]);
    }
    const stilF = Math.max(0.58, Math.min(1.55, grundF * brMod));
    ts.fSum += grundF;
    ts.fN++;
    if (basis * (g.eoGain || 1) * stilF >= maxSicher - 0.01) ts.capN++;
    return stilF;
  }

  function eoStilStand(gegner, carOpt) {
    if (!gegner || !gegner.geist || !gegner.geist.eoStil) return null;
    const st = gegner.geist.eoStil;
    const car = carOpt || eoAutoFuerGegner(gegner.key);
    const ts = car && car.ghost && car.ghost.eoTwinStil;
    return {
      n: st.n,
      gemessen: st.gemessen,
      mittelMs: st.mittelMs,
      kachelMs: st.kachelMs.slice(),
      kachelBremse: st.kachelBremse.slice(),
      twinM: ts && ts.n === st.n ? ts.m.slice() : null,
    };
  }

  // ---- Geschlossener Temporegler fuer den Lokalen Zwilling (Prioritaet #1: gleiche Rundenzeiten!) ----
  function eoReglerRechnen(basis, abw, maxSicher, gegnerRate) {
    const maxT = Math.max(0, Math.min(1, Number.isFinite(maxSicher) ? maxSicher : basis));
    const b = Math.max(0, Math.min(maxT, Number.isFinite(basis) ? basis : 0));
    if (gegnerRate !== undefined && gegnerRate < EO_STEHT_RATE && abw <= 0.15) return 0;
    const effAbw = Math.abs(abw) <= EO_TOTBAND ? 0 : (abw - Math.sign(abw) * EO_TOTBAND);
    let soll = b + EO_KP * effAbw;
    if (abw < 0) {
      if (abw <= EO_HALT_ABW) {
        soll = Math.max(0, soll);
      } else {
        // Maessig voraus: sanft drosseln, aber ueber dem Leseboden halten solange der Abstand klein ist.
        const leseBoden = Math.min(b, typeof GHOST_READ_MIN === 'number' ? GHOST_READ_MIN : 0.35);
        soll = Math.max(leseBoden * Math.max(0, 1 + abw / Math.abs(EO_HALT_ABW)), soll);
      }
    }
    return Math.max(0, Math.min(maxT, soll));
  }

  // Laufende Selbstkalibrierung des Lokalen Zwillings auf die echten Rundenzeiten & Kachelgeschwindigkeiten
  // des Online-Partners (gleicht Akku-, Motor- und Mattenunterschiede zwischen den beiden Haushalten aus).
  function eoTwinKalibrieren(car, g, gegner, maxSicher, abw, jetztMs) {
    const dt = g.eoKalAt ? Math.max(0, Math.min(0.25, (jetztMs - g.eoKalAt) / 1000)) : 0.045;
    g.eoKalAt = jetztMs;
    if (!Number.isFinite(g.eoGain) || g.eoGain <= 0) g.eoGain = 1.0;
    if (!Number.isFinite(g.eoTrim)) g.eoTrim = 0;

    // 1. Exakter Rundenzeit-Abgleich bei jeder vollendeten Zwillingsrunde (T_twin vs T_partner).
    const twinLaps = (car.race && Array.isArray(car.race.laps)) ? car.race.laps : [];
    if (twinLaps.length < (g.eoTwinLapN || 0)) {
      g.eoTwinLapN = 0;
      g.eoLetzteTwinMs = 0;
      g.eoLetzteFernMs = 0;
      g.eoRundeDiffMs = null;
      g.eoRundeMitAbseits = false;
    }
    if (twinLaps.length > (g.eoTwinLapN || 0)) {
      const idx = twinLaps.length - 1;
      const twinMs = twinLaps[idx] && twinLaps[idx].ms;
      const fernLaps = Array.isArray(gegner.laps) ? gegner.laps : [];
      const fernMs = fernLaps.length
        ? (fernLaps[Math.min(idx, fernLaps.length - 1)] || {}).ms
        : (gegner.letzteMs || 0);
      g.eoTwinLapN = twinLaps.length;
      if (Number.isFinite(twinMs) && twinMs >= 1500) {
        g.eoLetzteTwinMs = Math.round(twinMs);
        if (Number.isFinite(fernMs) && fernMs >= 1500) {
          g.eoLetzteFernMs = Math.round(fernMs);
          g.eoRundeDiffMs = Math.round(twinMs - fernMs);
          if (!g.eoRundeMitAbseits && twinMs <= fernMs * 2.2) {
            const verhaeltnis = Math.max(0.72, Math.min(1.38, twinMs / fernMs));
            g.eoGain = Math.max(0.40, Math.min(1.90, g.eoGain * (0.35 + 0.65 * verhaeltnis)));
          }
        }
      }
      g.eoRundeMitAbseits = !!gegner.abseits;
    }

    // 2. Schnelle Kacheltempo-Anpassung schon in Runde 1 (einmal je gemessenem Kachelwechsel).
    const ring = Array.isArray(g.tileRing) ? g.tileRing : [];
    if (!gegner.abseits && gegner.rateMittel > 0.25 && ring.length >= 2 && g.tilesTotal !== g.eoLastTileCal) {
      g.eoLastTileCal = g.tilesTotal;
      const letzteTileMs = ring[ring.length - 1];
      if (letzteTileMs > 80 && letzteTileMs < 4000) {
        const twinRate = 1000 / letzteTileMs;
        const rVerh = Math.max(0.80, Math.min(1.25, gegner.rateMittel / twinRate));
        const amDeckel = rVerh > 1 && (g.lastTarget || 0) >= maxSicher - 0.01;
        if (!amDeckel) {
          g.eoGain = Math.max(0.40, Math.min(1.90, g.eoGain * (0.86 + 0.14 * rVerh)));
        }
      }
    }

    // 3. Sanfter Integral-Abgleich (PI mit Anti-Windup) gegen bleibenden Zeitversatz.
    if (!gegner.abseits && gegner.rate >= EO_STEHT_RATE && Math.abs(abw) > EO_TOTBAND && dt > 0) {
      const bezugRate = Math.max(0.4, gegner.rateMittel || gegner.rate || 1.2);
      const abwSek = Math.max(-2.5, Math.min(2.5, abw / bezugRate));
      const obenSatt = abwSek > 0 && (g.lastTarget || 0) >= maxSicher - 0.01;
      const untenSatt = abwSek < 0 && (g.lastTarget || 0) <= 0.01;
      if (!obenSatt && !untenSatt) {
        g.eoTrim = Math.max(-0.18, Math.min(0.28, g.eoTrim + EO_KI * abwSek * dt));
      }
    }
  }

  function eoZielTempo(car, basis, tight, here, now) {
    const g = car && car.ghost;
    if (!g || car.role !== 'online') return basis;
    const tJetzt = now || (typeof rennZeitJetzt === 'function' ? rennZeitJetzt() : Date.now());
    const gnadeMs = typeof GHOST_START_GNADE_MS === 'number' ? GHOST_START_GNADE_MS : 3000;
    if (!eoZwillingAktiv()) {
      g.onlineWartet = true;
      g.eoAmRand = '';
      g.eoRandSeit = 0;
      g.eoZielId = null;
      g.eoAbw = null;
      g.gnadeBis = Math.max(g.gnadeBis || 0, tJetzt + gnadeMs);
      return 0;
    }
    eoQuellenSync(false);
    const gegner = eoBindung(car);
    if (!gegner) {
      g.onlineWartet = true;
      g.eoAmRand = '';
      g.eoRandSeit = 0;
      g.eoZielId = null;
      g.eoAbw = null;
      g.gnadeBis = Math.max(g.gnadeBis || 0, tJetzt + gnadeMs);
      return 0;
    }

    // Sichere Obergrenze aus dem NPC-Profil (MAX-Profil je Teil + Bremsrampe, Haarnadel und Gelb noch enger).
    let maxSicher = typeof ghostMaxTempo === 'function' ? ghostMaxTempo(car) : 1;
    const haar = (here >= 2) || (tight >= 2);
    if (haar) {
      const hm = typeof ghostCfg !== 'undefined' && Number.isFinite(ghostCfg.haarnadelMax) ? ghostCfg.haarnadelMax : 0.35;
      maxSicher = Math.min(maxSicher, hm, basis);
    }
    if (typeof flagState !== 'undefined' && flagState !== 'green') {
      maxSicher = Math.min(maxSicher, basis);
    }
    if (typeof raceFormationLap !== 'undefined' && raceFormationLap) {
      maxSicher = Math.min(maxSicher, basis);
    }

    // v1.8.249 BESTELLT: Faehrt der Online-Partner mit seinem echten Auto bei sich von der Bahn, faehrt der
    // Lokale Zwilling NICHT ebenfalls von der Bahn, sondern zieht kontrolliert an den rechten Streckenrand
    // und bleibt dort stehen, bis der Partner wieder auf der Bahn ist.
    if (gegner.abseits) {
      g.eoRundeMitAbseits = true;
      if (!g.eoRandSeit) g.eoRandSeit = tJetzt;
      g.eoRandQuer = (here > 0 || tight > 0) ? EO_RAND_KURVE : EO_RAND_GERADE;
      g.gnadeBis = Math.max(g.gnadeBis || 0, tJetzt + gnadeMs);
      if ((tJetzt - g.eoRandSeit) < EO_RAND_ZIEH_MS && !car.parked) {
        g.eoAmRand = 'zieht';
        g.onlineWartet = false;
        const kriech = Math.max(typeof GHOST_READ_MIN === 'number' ? GHOST_READ_MIN : 0.35, 0.36);
        return Math.max(0, Math.min(maxSicher, kriech));
      }
      g.eoAmRand = 'steht';
      g.onlineWartet = true;
      return 0;
    }
    if (g.eoAmRand || g.eoRandSeit) {
      g.eoAmRand = '';
      g.eoRandSeit = 0;
      g.eoRandQuer = null;
      g.eoWiederSeit = tJetzt;
      if (g.eoTwinStil) { g.eoTwinStil.kachel = null; g.eoTwinStil.skip = 1; }
    }

    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const ist = typeof ghostOrtGes === 'function' ? ghostOrtGes(car) : null;
    if (ist === null || !(n >= 3)) {
      if (gegner.rate < EO_STEHT_RATE || gegner.fertig) {
        g.onlineWartet = true;
        g.gnadeBis = Math.max(g.gnadeBis || 0, tJetzt + gnadeMs);
        return 0;
      }
      g.onlineWartet = false;
      return Math.max(0, Math.min(basis, maxSicher));
    }

    // Stetige Ausrichtung ueber Runden ohne Sprung an der halben Runde.
    if (g.eoZielId !== gegner.key || g.eoLapShift === undefined || g.eoLapShift === null) {
      g.eoZielId = gegner.key;
      g.eoLapShift = Math.round((gegner.ort - ist) / n);
      g.eoGain = 1.0;
      g.eoTrim = 0;
      g.eoKalAt = tJetzt;
    }
    let abw = (gegner.ort - g.eoLapShift * n) - ist;
    if (Math.abs(abw) > n * 0.85) {
      g.eoLapShift = Math.round((gegner.ort - ist) / n);
      abw = (gegner.ort - g.eoLapShift * n) - ist;
    }
    g.eoAbw = abw;
    g.eoZielOrt = gegner.ort;
    g.eoIstOrt = ist;

    if (gegner.fertig) {
      g.onlineWartet = true;
      g.gnadeBis = Math.max(g.gnadeBis || 0, tJetzt + gnadeMs);
      return 0;
    }

    eoTwinKalibrieren(car, g, gegner, maxSicher, abw, tJetzt);
    const stilF = eoTwinStilFaktor(car, g, gegner, basis, maxSicher, tJetzt, n);
    const leseBoden = Math.min(basis, typeof GHOST_READ_MIN === 'number' ? GHOST_READ_MIN : 0.35);
    const rohRef = basis * (g.eoGain || 1) * stilF + (g.eoTrim || 0);
    const refBasis = Math.max(stilF < 1 ? leseBoden : 0.05, Math.min(maxSicher, rohRef));
    const ziel = eoReglerRechnen(refBasis, abw, maxSicher, gegner.rate);
    g.onlineWartet = ziel <= 0.01;
    if (g.onlineWartet) {
      g.gnadeBis = Math.max(g.gnadeBis || 0, tJetzt + gnadeMs);
    }
    return ziel;
  }

  // ---- Diskrepanz-Messung zwischen Online-Partner und Lokalem Zwilling ----------------------------
  function eoDiskrepanz(gegner, carOpt) {
    if (!gegner) return null;
    const car = carOpt || eoAutoFuerGegner(gegner.key);
    const g = car && car.ghost;
    if (!car || !g) return null;
    const amRand = g.eoAmRand || '';
    const abwTeile = Number.isFinite(g.eoAbw) ? g.eoAbw : null;
    const bezugRate = Math.max(0.4, gegner.rateMittel || gegner.rate || 1.2);
    const abwMs = abwTeile !== null ? Math.round((abwTeile / bezugRate) * 1000) : null;
    const rundeDiffMs = Number.isFinite(g.eoRundeDiffMs) ? g.eoRundeDiffMs : null;
    const twinLetzteMs = g.eoLetzteTwinMs || 0;
    const fernLetzteMs = g.eoLetzteFernMs || gegner.letzteMs || 0;
    let text = '';
    if (amRand || gegner.abseits) {
      text = t('Am Rand (Partner neben der Bahn)');
    } else if (abwMs !== null) {
      const teileTxt = (abwTeile >= 0 ? '+' : '−') + Math.abs(abwTeile).toFixed(1).replace('.', ',') + ' ' + t('Teile');
      text = 'Δ ' + eoVzMsText(abwMs) + ' (' + teileTxt + ')';
      if (rundeDiffMs !== null) text += ' · ' + t('Rd.-Δ') + ' ' + eoVzMsText(rundeDiffMs);
    } else if (rundeDiffMs !== null) {
      text = t('Rd.-Δ') + ' ' + eoVzMsText(rundeDiffMs);
    }
    return {
      name: gegner.name,
      autoName: typeof garageLabel === 'function' ? garageLabel(car) : (car.alias || 'Zwilling'),
      amRand,
      abseits: !!gegner.abseits,
      abwTeile,
      abwMs,
      twinLetzteMs,
      fernLetzteMs,
      rundeDiffMs,
      gut: !amRand && !gegner.abseits && (abwMs === null || Math.abs(abwMs) <= 350),
      text,
    };
  }

  function eoDiskrepanzListe() {
    if (!eoZwillingAktiv()) return [];
    const liste = eoQuellenSync(false);
    const out = [];
    for (const e of liste) {
      const d = eoDiskrepanz(e);
      if (d && d.text) out.push(d);
    }
    // v1.9.5: Wartet ein Lokaler Zwilling ohne Partner, steht der Grund in derselben Zeile (#im-stand), kein neues Overlay.
    for (const w of eoWarteGruende()) out.push({ name: w.name, text: w.text, wartet: true, amRand: false, gut: false });
    return out;
  }

  // v1.9.5: Warum ein laufender Lokaler Zwilling (Rolle 'online') wartet: je Mitspieler ohne Folgeprobe ein kurzer Grund.
  function eoWarteGruende() {
    if (!eoZwillingAktiv() || typeof garage === 'undefined' || !Array.isArray(garage)) return [];
    eoQuellenSync(false);
    const wartend = garage.some((c) => c && c.role === 'online' && !eoBindung(c));
    if (!wartend) return [];
    if (typeof vfAktiv === 'function' && vfAktiv()) return [];
    const imRaum = typeof im !== 'undefined' && im && im.an && im.raum;
    if (!imRaum) return [];
    const gruende = (eo.grund || []).map((g) => ({ name: g.name, text: t(g.text) }));
    if (!gruende.length && !eo.liste.length) gruende.push({ name: t('Online-Gegner'), text: t('kein Mitspieler im Rennen') });
    return gruende;
  }

  function eoOvZusatzText(z) {
    if (!z || !z.online) return '';
    const key = String(z.id || '').replace(/^eo:/, '');
    const e = eo.nachId[key];
    if (!e) return '';
    const d = eoDiskrepanz(e);
    if (d && d.text) return eoEsc(t('Zwilling') + ': ' + d.text);
    if (e.abseits) return eoEsc(t('Neben der Bahn'));
    return '';
  }

  // ---- Anzeige: Karte, Rangliste, Garage ----------------------------------------------------------
  function eoKartenKuerzel(e) {
    const n = String((e && e.name) || 'ON').trim();
    return n.slice(0, 3) || 'ON';
  }

  // Kartenpunkte fuer trackCarMarks() (60-track.js): alle aktiven fernen Gegner mit ihrer wahren
  // Online-Position (bei Abflug sichtbar an den Streckenrand gerueckt und bernsteinfarben markiert).
  function eoKartenMarken(schonGebunden) {
    const liste = eoQuellenSync(false);
    if (!liste.length) return [];
    const out = [];
    for (const e of liste) {
      if (schonGebunden && schonGebunden.has(e.key)) continue;
      const auto = eoAutoFuerGegner(e.key);
      const modell = auto && typeof carModellWert === 'function' ? carModellWert(auto.modellId) : '';
      out.push({
        index: e.index,
        phase: e.phase,
        farbe: e.farbe,
        modell,
        kuerzel: eoKartenKuerzel(e) + (e.abseits ? '!' : ''),
        quer: e.abseits ? 0.85 : 0,
        abseits: !!e.abseits,
        rolle: 'online',
        fern: true,
        quelle: e.quelle,
        onlineId: e.key,
      });
    }
    return out;
  }

  // Eintraege fuer raceAllCars() (70-race.js): Name, Farbe, tatsaechlich gemeldete Runden/Zeiten des
  // fernen Spielers und sein Ort auf der Strecke (inkl. bereits ins Ziel gefahrener Mitspieler).
  function eoStandDaten() {
    if (!eoOptionAn() || (typeof vfAktiv === 'function' && vfAktiv())) return [];
    const liste = eoQuellenSync(false);
    const gesehen = new Set();
    const out = [];
    for (const e of liste) {
      gesehen.add(e.key);
      const auto = eoAutoFuerGegner(e.key);
      const farbe = auto && typeof carColor === 'function' ? carColor(auto).hex : e.farbe;
      const modellId = auto && typeof carModellWert === 'function' ? carModellWert(auto.modellId) : '';
      out.push({
        name: e.name,
        role: 'online',
        id: 'eo:' + e.key,
        fernId: e.pid,
        quelle: e.quelle,
        online: true,
        abseits: !!e.abseits,
        farbe,
        farbeId: null,
        kennung: null,
        modellId,
        alias: e.name,
        ort: e.ortGes,
        laps: e.laps || [],
        vorlauf: e.vorlauf || 0,
        sektoren: [],
      });
    }
    // Bereits abgewunkene oder kurz neben der Bahn stehende Internet-Mitspieler derselben Strecke
    // mit ihren tatsaechlichen gemeldeten Rundenzeiten weiter im Rennergebnis halten.
    if (typeof im !== 'undefined' && im && im.an && im.rennen && im.raum) {
      const meins = typeof imStrecke === 'function' ? imStrecke() : { c: '', n: 0 };
      const n = meins.n || (typeof currentTrackTiles !== 'undefined' && currentTrackTiles ? currentTrackTiles.length : 0);
      for (const p of (im.raum.spieler || [])) {
        if (!p || !p.pid || p.pid === im.pid) continue;
        const key = 'im:' + p.pid;
        if (gesehen.has(key)) continue;
        const info = p.info || {};
        if (!meins.c || info.c !== meins.c || info.m !== 'r') continue;
        const s = typeof imStandVon === 'function' ? imStandVon(p, im.rennen.nr) : null;
        if (!s || !(s.n > 0 || s.f)) continue;
        if (!s.f && typeof imAktiv === 'function' && !imAktiv(p)) continue;
        const tmp = { laps: [], vorlauf: 0, rundenN: 0, letzteMs: 0, besteMs: 0 };
        eoRundenMitCache(tmp, eoRennenCacheKey('im', key), s.n, s.z, s.l, s.b);
        const nm = (typeof imSchildName === 'function' ? imSchildName(p.name) : String(p.name || '')).trim() || 'Online';
        out.push({
          name: nm,
          role: 'online',
          id: 'eo:' + key,
          fernId: String(p.pid),
          quelle: 'im',
          online: true,
          farbe: eoFarbeFuer(key),
          farbeId: null,
          kennung: null,
          modellId: '',
          alias: nm,
          ort: (tmp.rundenN || 0) * Math.max(1, n),
          laps: tmp.laps || [],
          vorlauf: tmp.vorlauf || 0,
          sektoren: [],
        });
      }
    }
    return out;
  }

  // Kurzstatus fuer die Garagenkarte eines physischen 'online'-Autos.
  function eoGarageStatus(car) {
    if (!eoOptionAn()) return t('Option „Online-Gegner als Auto zeigen“ ist aus');
    if (!eoZwillingAn()) return t('Lokaler Zwilling ist deaktiviert');
    const g = eoBindung(car);
    if (g) {
      const cfAn = typeof imCf !== 'undefined' && imCf && imCf.aktiv;
      const weg = g.quelle === 'mp' ? 'WLAN' : (cfAn ? t('EU-Server') : (g.p2p ? 'P2P' : 'Online'));
      const d = eoDiskrepanz(g, car);
      const st = eoStilStand(g, car);
      const stilTxt = st && st.gemessen > 0
        ? ' · ' + t('Kurvenstil {k}/{n}').replace('{k}', st.gemessen).replace('{n}', st.n)
        : '';
      return t('Folgt') + ' ' + g.name + ' (' + weg + ')' + (d && d.text ? ' · ' + d.text : '') + stilTxt;
    }
    const w = eoWarteGruende();
    return t('Wartet auf Online-Gegner auf derselben Strecke') + (w.length ? ' · ' + w.map((x) => x.name + ': ' + x.text).join(' · ') : '');
  }
