  // ============================== DRIVATARE (v1.7.78, WIP) ==============================
  //
  // v1.7.78 BESTELLT: "zeiten lassen sich pro bahnteil messen, richtig? Kannst du das fuer einen Drivatar benutzen? Ich
  // moechte, dass drivatars automatisch erstellt werden, wenn leute online zeiten speichern (ergaenze das in dem menue)
  // und vor allem fuer echte autos als NPC Persoenlichkeit (zB dort im Menue Drivatar auswaehlen) baue das ein".
  //
  // Ein Drivatar ist die schnellste Runde einer Person mit ihren Teilzeiten (Spur, 70b-telemetrie.js: teile[k] = ms seit
  // Rundenstart beim Erreichen von Teil k). Er entsteht von selbst:
  //   - beim Hochladen einer eigenen Zeit mit Spur (Challenges, Community-Strecken, Streckenzeiten);
  //   - beim Laden fremder Spuren (Telemetrie der Bestenlisten, Knopf "Online-Drivatare laden" im KI-Fenster).
  // Schalter: Optionen > Online > "Drivatare aus Online-Zeiten" (ab Werk an).
  //
  // Am NPC (KI-Fenster je echtem NPC-Auto, 98j-ki-persoenlichkeit.js): Zeile "Drivatar". Der NPC misst seine eigenen
  // Kachelzeiten und vergleicht sie mit denen der Person: wo die Person im Verhaeltnis schneller war, faehrt er schneller,
  // wo sie vorsichtig war, langsamer. v1.8.151: er regelt sich je Teil auf ihre Zeit (dvKachelLernen), bis zur Grenze des
  // Autos (MAX-Profil); nicht unter Gelb, in der Box und in der Startrunde (kiLage).

  const DV_STORE = 'omegasim-drivatar.v1';
  const DV_MAX = 60;
  let dvDaten = null;
  function dvLesen() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(DV_STORE) || 'null'); } catch (e) { d = null; }
    if (!d || typeof d !== 'object') d = {};
    if (!Array.isArray(d.liste)) d.liste = [];
    if (!d.wahl || typeof d.wahl !== 'object') d.wahl = {};
    if (d.auto === undefined) d.auto = true;
    return d;
  }
  function dvD() { if (!dvDaten) dvDaten = dvLesen(); return dvDaten; }
  function dvSichern() { try { localStorage.setItem(DV_STORE, JSON.stringify(dvD())); } catch (e) { /* voll */ } }
  function dvAutoAn() { return dvD().auto !== false; }

  // Eine Spur pruefen und als Drivatar merken (je Person und Strecke die schnellste). Rueckgabe: der Eintrag oder null.
  function dvAusSpur(spur, fahrer, geraet, quelle) {
    if (!dvAutoAn() || !spur || !Array.isArray(spur.teile)) return null;
    const n = +spur.n, ms = +spur.ms, teile = spur.teile.map(Number);
    if (!(n >= 3) || teile.length !== n || !(ms > 1000) || teile[0] !== 0) return null;
    for (let k = 1; k < n; k++) if (!(teile[k] > teile[k - 1]) || teile[k] >= ms) return null;
    let p = null;
    try { p = codeToTrack(String(spur.code || '')); } catch (e) { p = null; }
    if (!p || !p.tiles || p.tiles.length !== n) return null;
    const strecke = typeof skSchluessel === 'function' ? skSchluessel(p.tiles) : String(spur.code);
    const name = String(fahrer || '').slice(0, 16) || t('Unbekannt');
    const id = (quelle === 'eigen' ? 'eigen' : 'on') + '|' + String(geraet || name).slice(0, 40) + '|' + strecke;
    const d = dvD();
    const alt = d.liste.find((x) => x.id === id);
    if (alt && alt.ms <= ms) { alt.fahrer = name; dvSichern(); return alt; }
    const e = { id, fahrer: name, geraet: String(geraet || ''), quelle: quelle === 'eigen' ? 'eigen' : 'online', strecke,
      code: String(spur.code), n, ms: Math.round(ms), teile: teile.map(Math.round), datum: Date.now() };
    d.liste = d.liste.filter((x) => x.id !== id).concat([e]);
    if (d.liste.length > DV_MAX) {
      const benutzt = new Set(Object.values(d.wahl));
      const weg = d.liste.filter((x) => !benutzt.has(x.id)).sort((a, b) => a.datum - b.datum).slice(0, d.liste.length - DV_MAX).map((x) => x.id);
      d.liste = d.liste.filter((x) => weg.indexOf(x.id) < 0);
    }
    dvSichern();
    return e;
  }
  // Drivatare, die auf die Strecke im Editor passen (gleich oder gespiegelt), schnellste zuerst.
  function dvFuerStrecke(tiles) {
    tiles = tiles || currentTrackTiles;
    if (!tiles || tiles.length < 3) return [];
    return dvD().liste.filter((x) => x.n === tiles.length && dvTeile(x, tiles)).sort((a, b) => a.ms - b.ms);
  }
  function dvTeile(x, tiles) {
    try { return typeof teleAusrichten === 'function' ? teleAusrichten(x, tiles) : (x.code === trackToCode(tiles, 0) ? x.teile.slice() : null); }
    catch (e) { return null; }
  }
  // v1.7.95 BESTELLT: "For NPCs with a drivatar, add a pictogram label (maybe a helmet?) next to their names in fitting places
  // (eg the results screen?)". Ein kleiner Helm (SVG, Farbe des Texts) mit dem Namen der Person, deren Runde der NPC faehrt;
  // mit kurz = true nur der Helm (Zeittafel), der Name steht dann im Tooltip.
  const DV_HELM_SVG = '<svg class="dv-helm-bild" viewBox="0 0 24 24" aria-hidden="true"><path d="M3.2 15.2C3.2 8.9 7.6 4.5 13.4 4.5c4.6 0 7.6 3 7.6 7.1v3.1c0 .9-.7 1.6-1.6 1.6h-6.6l-1.3 2.6H5.3c-1.2 0-2.1-1-2.1-2.1z" fill="currentColor"/><path d="M12.6 9.2h7.9c.3.8.5 1.6.5 2.4v1.3h-6.9c-.9 0-1.5-.7-1.5-1.5z" fill="#0b0d12" opacity=".75"/><path d="M5.2 13.6c1.9-.2 3.6.4 4.9 1.6" stroke="#0b0d12" stroke-width="1.1" fill="none" opacity=".55"/></svg>';
  function dvHelmHtml(fahrer, kurz) {
    const e = (x) => String(x || '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
    const titel = t('Drivatar') + ': ' + (fahrer || '?');
    return '<span class="dv-helm" title="' + e(titel) + '" aria-label="' + e(titel) + '" data-i18n-skip>' + DV_HELM_SVG
      + (kurz ? '' : '<span class="dv-helm-name">' + e(fahrer) + '</span>') + '</span>';
  }
  // Helm fuer ein echtes NPC-Auto (Rolle ghost) mit gewaehltem Drivatar, sonst ''.
  function dvHelmFuerAuto(car, kurz) {
    try { const x = car && car.role === 'ghost' ? dvWahl(car) : null; return x ? dvHelmHtml(x.fahrer, kurz) : ''; } catch (e) { return ''; }
  }
  function dvName(x) { return x ? x.fahrer + ' · ' + dvZeitText(x.ms) : t('Aus'); }
  function dvZeitText(ms) { return (ms / 1000).toFixed(2).replace('.', lang === 'en' ? '.' : ',') + ' s'; }
  function dvWahl(car) {
    const id = typeof kiAutoId === 'function' ? kiAutoId(car) : null;
    if (!id) return null;
    const w = dvD().wahl[id];
    if (!w) return null;
    return dvFuerStrecke().find((x) => x.id === w) || null;
  }
  function dvWahlSetzen(car, dvId) {
    const id = kiAutoId(car);
    if (!id) return;
    const d = dvD();
    if (dvId) d.wahl[id] = dvId; else delete d.wahl[id];
    dvSichern();
    car.dvZ = null;
  }
  // Fremde Spuren dieser Strecke holen (Streckenzeiten, passende Community-Strecken und Challenges) und merken.
  function dvOnlineLaden() {
    const tiles = currentTrackTiles;
    if (!tiles || tiles.length < 3 || typeof spurListeHolen !== 'function') return Promise.resolve(0);
    const listen = [];
    try { listen.push('strecke|' + skSchluessel(tiles)); } catch (e) { /* egal */ }
    // v1.8.105: Spuren von vor dem neuen Schluessel (Boxengasse = zwei Geraden) liegen unter dem alten.
    try { const alt = 'strecke|' + skSchluesselAlt(tiles); if (listen.indexOf(alt) < 0) listen.push(alt); } catch (e) { /* egal */ }
    try {
      const code = trackToCode(tiles, 0), sp = trackToCode(chSpiegelTiles(tiles), 0);
      if (typeof communityStrecken === 'function') communityStrecken().forEach((s) => { const c = String(s.code || '').split('@')[0]; if (c === code || c === sp) listen.push('community|' + s.id); });
    } catch (e) { /* egal */ }
    const vorher = dvD().liste.length;
    return Promise.all(listen.map((l) => spurListeHolen(l).then((m) => {
      if (!m) return null;
      const g = Object.keys(m).sort((a, b) => m[a].zeit_ms - m[b].zeit_ms).slice(0, 6);
      return Promise.all(g.map((ge) => spurHolen(l, ge).then((r) => { if (r && r.spur) dvAusSpur(r.spur, r.fahrer, r.geraet, ge === chGeraet() ? 'eigen' : 'online'); })));
    }).catch(() => null))).then(() => dvD().liste.length - vorher);
  }

  // ---- Der Haken: Faktor auf das Zieltempo (ghostTick, 90-ghosts.js) ----
  // v1.8.151 BESTELLT: "drivatare: npcs schaffen nicht die zielzeiten, bitte pruefen". Gemessen in der Rennsimulation
  // (ein NPC Mittel, SR3G2R3G, Runden 8,2 bis 8,5 s): Drivatar 7,0 s -> unveraendert 8,2 bis 8,5 s (Faktor 1,04 ohne
  // Wirkung), Drivatar 9,5 s -> 8,7 bis 9,0 s. Drei Ursachen: (1) der Faktor war auf 85 bis 104 % geklemmt, und das
  // Rundentempo zog nur mit der Wurzel (R^0,5) zur Person hin, die Runde kam ihrer Zeit also nie nahe; (2) nach dem Faktor
  // deckelten Kurvenboden, R2-Deckel und Haarnadel-Deckel auf das Mittel-Tempo, schneller ging es nur auf Geraden;
  // (3) die Teilzeiten liefen auf der Wanduhr (performance.now) statt auf der Renn-Uhr (eine Pause zaehlte mit).
  // Jetzt eine Regelung je Teil: der NPC misst seine echte Zeit auf Teil k und stellt dort seinen Faktor m[k] so nach,
  // dass er die Zeit der Person faehrt (m neu = m alt * gemessen / Ziel, je Messung hoechstens -20 / +25 %). So bleibt ihr
  // Rhythmus je Teil, und die Runde stimmt. Der Faktor wirkt am Ende der Tempokette (dvZielTempo), bis zur Grenze des
  // Autos: schneller als das MAX-Profil (ghostMaxTempo: Gerade, Kurve, R2, Haarnadel, Bremsrampe) geht es nicht, langsamer
  // als der Fahrboden (Leseschwelle) auch nicht. Haengt ein Teil an der Grenze, waechst sein Faktor nicht weiter, und die
  // fehlende Zeit holen die freien Teile (ihr Ziel mal s). Schafft das Auto die Runde gar nicht, faehrt es am Limit, und
  // das KI-Fenster sagt es. Nichts davon kostet im Takt mehr als ein paar Vergleiche: gerechnet wird je Teilwechsel.
  const DV_M_GRENZE = [0.5, 2.0];        // Faktor je Teil
  const DV_SCHRITT = [0.8, 1.25];        // Aenderung je Messung
  const DV_S_GRENZE = [0.6, 1.4];        // Ausgleich der freien Teile fuer Teile an der Grenze
  function dvZustand(car, x) {
    const n = currentTrackTiles.length;
    if (!car.dvZ || car.dvZ.id !== x.id || car.dvZ.n !== n || car.dvZ.tiles !== currentTrackTiles) {
      const ziel = dvTeile(x, currentTrackTiles), h = [];
      if (ziel) for (let k = 0; k < n; k++) h.push((k + 1 < n ? ziel[k + 1] : x.ms) - ziel[k]);
      car.dvZ = { id: x.id, tiles: currentTrackTiles, n, h, H: h.reduce((a, b) => a + b, 0), a: new Array(n).fill(0), m: new Array(n).fill(0),
        grenze: new Array(n).fill(false), kachel: null, seit: 0, fSum: 0, fN: 0, capN: 0, skip: 2, s: 1, faktor: 1, mMittel: 1 };
    }
    return car.dvZ;
  }
  // Teil k fertig: dauer = gemessene Zeit (ms), fAvg = mittlerer Faktor darauf, gedeckelt = er hing meist an der Grenze.
  function dvKachelLernen(st, k, dauer, fAvg, gedeckelt) {
    const n = st.n, ziel = st.h[k] * (st.grenze[k] ? 1 : st.s);
    if (!(dauer > 60 && dauer < 20000) || !(ziel > 0)) return;
    const alt = st.a[k];
    // Ausreisser (Stau hinter einem anderen Auto, Abflug): mehr als doppelt oder weniger als halb so lang wie zuletzt.
    if (alt && (dauer > alt * 2 || dauer < alt / 2)) return;
    st.a[k] = dauer;
    // Bezug ist der Faktor, der auf dem Teil galt (bei einem noch ungeregelten Teil das Mittel der anderen).
    const mAlt = st.m[k] || (fAvg > 0 ? fAvg : 0) || st.mMittel || 1;
    let mNeu = (fAvg > 0 ? fAvg : mAlt) * dauer / ziel;
    mNeu = Math.max(mAlt * DV_SCHRITT[0], Math.min(mAlt * DV_SCHRITT[1], mNeu));
    // An der Grenze nicht weiter in die Richtung drehen, die nichts mehr bringt (kein Aufwickeln).
    st.grenze[k] = !!gedeckelt && ((mNeu > mAlt && dauer > ziel) || (mNeu < mAlt && dauer < ziel));
    if (st.grenze[k]) mNeu = mAlt;
    st.m[k] = Math.max(DV_M_GRENZE[0], Math.min(DV_M_GRENZE[1], mNeu));
    // Mittel der geregelten Teile (gilt fuer die noch ungemessenen) und Ausgleich s fuer die Teile an der Grenze.
    let mS = 0, mN = 0, festA = 0, freiH = 0;
    for (let i = 0; i < n; i++) {
      if (st.m[i]) { mS += st.m[i]; mN++; }
      if (st.grenze[i]) festA += st.a[i] || st.h[i]; else freiH += st.h[i];
    }
    st.mMittel = mN ? mS / mN : 1;
    st.s = freiH > 0 ? Math.max(DV_S_GRENZE[0], Math.min(DV_S_GRENZE[1], (st.H - festA) / freiH)) : 1;
  }
  // Gemessene Runde (Summe der letzten Teilzeiten) oder 0, solange nicht jedes Teil gemessen ist.
  function dvRundeGemessen(st) {
    let A = 0;
    for (let i = 0; i < st.n; i++) { if (!(st.a[i] > 0)) return 0; A += st.a[i]; }
    return A;
  }
  // Am Limit: Teile haengen an der Grenze, und die Runde bleibt mehr als 3 % neben dem Ziel (zu langsam: schneller als das
  // MAX-Profil geht nicht; zu schnell: langsamer als der Fahrboden auch nicht, sonst liest das Auto die Bahn nicht mehr).
  function dvAmLimit(st) {
    const A = dvRundeGemessen(st);
    return A > 0 && Math.abs(A / st.H - 1) > 0.03 && st.grenze.some(Boolean);
  }
  // v1.8.151: die Wahl im Takt nur nachschlagen, nicht jedes Mal alle Drivatare filtern und ausrichten (dvFuerStrecke
  // legt Felder an); neu gesucht wird erst, wenn sich Wahl, Strecke oder Liste aendern.
  function dvWahlImTakt(car) {
    const id = kiAutoId(car), d = dvD();
    const w = id ? d.wahl[id] : null;
    if (!w) return null;
    const c = car.dvWahlMerk;
    if (c && c.w === w && c.tiles === currentTrackTiles && c.liste === d.liste) return c.x;
    const x = dvWahl(car);
    car.dvWahlMerk = { w, tiles: currentTrackTiles, liste: d.liste, x };
    return x;
  }
  function dvTempo(car) {
    if (!car || car.role !== 'ghost' || !car.ghost) return 1;
    // Nicht unter Gelb, in der Box, in der Startrunde: das angefangene Teil zaehlt nicht, und nach dem Wiederanfahren
    // wird ein Teil uebersprungen (es enthaelt das Beschleunigen).
    if (typeof kiLage !== 'function' || !kiLage(car)) { if (car.dvZ && car.dvZ.kachel !== null) { car.dvZ.kachel = null; car.dvZ.skip = Math.max(car.dvZ.skip, 1); } return 1; }
    const x = dvWahlImTakt(car);
    if (!x) return 1;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const ti = car.ghost.tileIndex;
    if (!n || ti === null || ti === undefined) return 1;
    const st = dvZustand(car, x);
    if (st.h.length !== n) return 1;
    const now = rennZeitJetzt(), k = ((ti % n) + n) % n;
    if (st.kachel !== k) {
      if (st.kachel !== null && (st.kachel + 1) % n === k && st.seit) {
        if (st.skip > 0) st.skip--;
        else dvKachelLernen(st, st.kachel, now - st.seit, st.fN ? st.fSum / st.fN : st.faktor, st.fN > 0 && st.capN * 2 > st.fN);
      }
      st.kachel = k; st.seit = now; st.fSum = 0; st.fN = 0; st.capN = 0;
      st.faktor = st.m[k] || st.mMittel || 1;
    }
    st.fSum += st.faktor; st.fN++;
    return st.faktor;
  }
  // Am Ende der Tempokette in ghostTick: das fertige Ziel mal Faktor, hoechstens bis zum MAX-Profil an dieser Stelle,
  // hoechstens bis zum Fahrboden hinunter. Zaehlt mit, wie oft die Grenze griff (dvTempo wertet es je Teil aus).
  function dvZielTempo(car, target, f) {
    if (!(target > 0.05) || f === 1) return target;
    let t = target * f;
    if (f > 1) {
      const g = typeof ghostMaxTempo === 'function' ? ghostMaxTempo(car) : 1;
      if (t > g) t = Math.max(target, g);
    } else {
      const boden = Math.min(target, GHOST_FAHR_MIN);
      if (t < boden) t = boden;
    }
    if (car.dvZ && t !== target * f) car.dvZ.capN++;
    return t;
  }

  // ---- Fenster: Zeile im KI-Fenster und Knopf zum Laden ----
  function dvKiZeilen(car, d, esc) {
    const liste = dvFuerStrecke(), x = dvWahl(car);
    const weiter = (r) => {
      const i = x ? liste.findIndex((y) => y.id === x.id) : -1;
      const j = i + r < -1 ? liste.length - 1 : i + r >= liste.length ? -1 : i + r;
      dvWahlSetzen(car, j < 0 ? null : liste[j].id);
      kiZeichnen();
    };
    const z = kiWertZeile('ki-dv', t('Drivatar'),
      t('Fährt im Rhythmus einer echten Person: aus ihrer schnellsten Runde (Zeiten je Bahnteil). Der NPC misst seine eigenen Teilzeiten und regelt sein Tempo je Teil, bis er ihre Zeiten fährt, höchstens so schnell, wie das Auto sicher kann (wie MAX). Gilt auch ohne „Menschliche KI“.'),
      esc(x ? dvName(x) : (liste.length ? t('Aus') : t('keiner für diese Strecke'))), () => weiter(-1), () => weiter(1));
    z.dataset.feld = 'drivatar';
    const w = document.createElement('span');
    w.className = 'wip-tag';
    w.textContent = 'WIP';
    z.querySelector('.gk-l').insertBefore(w, z.querySelector('.gk-l small'));
    d.appendChild(z);
    if (x && car.dvZ && car.dvZ.id === x.id) {
      const st = car.dvZ, gemessen = st.a.filter((v) => v > 0).length, A = dvRundeGemessen(st);
      const p = document.createElement('div');
      p.className = 'ki-wissen ki-dv-stand';
      // v1.8.151: Ziel und gefahrene Runde; am Limit sagt es, dass dieses Auto die Zeit nicht schafft.
      p.textContent = gemessen < st.n ? t('Drivatar lernt: {k} von {n} Teilen gemessen').replace('{k}', gemessen).replace('{n}', st.n)
        : dvAmLimit(st) ? t('Drivatar am Limit: Ziel {z}, dieses Auto schafft hier etwa {a}').replace('{z}', dvZeitText(x.ms)).replace('{a}', dvZeitText(A))
          : t('Drivatar aktiv: Ziel {z}, gefahren {a}').replace('{z}', dvZeitText(x.ms)).replace('{a}', dvZeitText(A));
      d.appendChild(p);
    }
  }
  function dvLadenKnopf(knopf) {
    knopf('dv-laden', t('Online-Drivatare laden'), () => {
      if (!spurUrl()) { showHudToast(t('Erst unter Optionen > Online eine Adresse eintragen')); return; }
      showHudToast(t('Drivatare werden geladen …'));
      dvOnlineLaden().then((neu) => { showHudToast(neu > 0 ? t('{n} neue Drivatare').replace('{n}', neu) : t('Keine neuen Drivatare für diese Strecke')); if (kiFensterOffen()) kiZeichnen(); });
    }, !(currentTrackTiles && currentTrackTiles.length >= 3));
  }

  // ---- Optionen > Online: Schalter ----
  (function dvOption() {
    const el = document.getElementById('on-drivatar');
    if (!el) return;
    el.checked = dvAutoAn();
    el.addEventListener('change', () => { dvD().auto = !!el.checked; dvSichern(); });
  })();

  // ---- Selbsttest: Zeile im KI-Fenster, Wahl, Faktor im Rennen ----
  stAdd('Drivatar v1.7.78: Zeile im KI-Fenster (WIP), Wahl je NPC, wirkt ohne Menschliche KI und nur bei Gruen', () => {
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const f = kiTestRahmen((f, car) => {
      localStorage.removeItem(DV_STORE); dvDaten = null;
      currentTrackTiles = codeToTrack('SG2RLGR3LGHLGLJR4G3R2').tiles;
      const n = currentTrackTiles.length, code = trackToCode(currentTrackTiles, 0), teile = [0];
      for (let k = 1; k < n; k++) teile.push(teile[k - 1] + (k % 3 ? 400 : 900));
      const x = dvAusSpur({ v: 1, code, n, ms: teile[n - 1] + 500, teile }, 'Probe', 'gProbe', 'online');
      kiOeffnen(car);
      const z = $('ki-dialog').querySelector('[data-feld="drivatar"]');
      if (!z) { f.push('keine Drivatar-Zeile'); return; }
      if (!z.querySelector('.wip-tag')) f.push('Zeile ohne WIP');
      if (!$('ki-dialog').querySelector('[data-act="dv-laden"]')) f.push('kein Knopf Online-Drivatare laden');
      z.querySelector('[data-d="1"]') ? z.querySelector('[data-d="1"]').click() : dvWahlSetzen(car, x.id);
      if (!dvWahl(car) || dvWahl(car).id !== x.id) f.push('Wahl greift nicht');
      if (kiAn(car)) f.push('Menschliche KI wurde angeschaltet');
      // Unter Gelb / ausserhalb des Rennens: 1. v1.8.151: der Drivatar steckt nicht mehr in kiTempo, sondern in dvTempo
      // (ghostTick wendet ihn am Ende der Tempokette an); kiTempo bleibt ohne Menschliche KI 1.
      raceState = 'idle';
      if (dvTempo(car) !== 1 || kiTempo(car) !== 1) f.push('wirkt ausserhalb des Rennens');
      raceState = 'racing'; flagState = 'green';
      try { raceFormationLap = false; } catch (e) { /* egal */ }
      // Zwei Runden mit gleichen Kachelzeiten (Renn-Uhr gestellt): danach ist der Faktor je Teil verschieden.
      // v1.8.151: Grenzen jetzt 50 bis 200 % je Teil (vorher 85 bis 104 % fuer alles).
      const merkNow = Date.now; let uhr = merkNow.call(Date);
      Date.now = () => uhr;
      try {
        for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { car.ghost.tileIndex = k; dvTempo(car); uhr += 600; }
        if (kiTempo(car) !== 1) f.push('kiTempo enthaelt den Drivatar noch');
        const werte = new Set();
        for (let k = 0; k < n; k++) { car.ghost.tileIndex = k; uhr += 600; werte.add(Math.round(dvTempo(car) * 1000)); }
        if (werte.size < 2) f.push('Faktor je Teil gleich (' + [...werte].join(',') + ')');
        if ([...werte].some((w) => w < 500 || w > 2000)) f.push('ausserhalb 50-200 %: ' + [...werte].join(','));
      } finally { Date.now = merkNow; }
      flagState = 'yellow';
      if (dvTempo(car) !== 1) f.push('wirkt unter Gelb');
    });
    try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
    dvDaten = null;
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Zeile mit WIP und Ladeknopf, Wahl je NPC, nach zwei Runden Faktor je Teil verschieden (50-200 %), nicht ausserhalb des Rennens und nicht unter Gelb' };
  });

  // v1.8.151 BESTELLT: "drivatare: npcs schaffen nicht die zielzeiten, bitte pruefen". Echter NPC in der Rennsimulation
  // (feste Schritte, gesaeter Zufall): zwei Runden ohne Drivatar messen seine Teilzeiten, dann faehrt er einen Drivatar mit
  // 88 % davon (schneller als seine Stufe, im MAX-Profil machbar). Nach einer Lernrunde muss jede Runde auf 3 % genau
  // sein, die Teile im Rhythmus der Person. Ein zweiter Lauf mit 60 % (unmoeglich): am Limit, und das KI-Fenster sagt es.
  stAdd('Drivatar v1.8.151: echter NPC faehrt die Zielzeit (Rennsimulation, nach einer Lernrunde auf 3 %), unmoeglich: am Limit mit Hinweis im KI-Fenster', () => {
    const f = [], m = [];
    const saat = (s) => () => { s = s + 0x6D2B79F5 | 0; let x = Math.imul(s ^ s >>> 15, 1 | s); x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x; return ((x ^ x >>> 14) >>> 0) / 4294967296; };
    let roh = null;
    try { roh = localStorage.getItem(DV_STORE); } catch (e) { roh = null; }
    const merk = { t: currentTrackTiles, rs: raceState, fs: flagState, r: Math.random, n: ($('sim-ghosts') || {}).value, l: ($('sim-laps') || {}).value };
    let merkFl = false;
    try { merkFl = raceFormationLap; } catch (e) { merkFl = false; }
    const lauf = (anteil) => {
      Math.random = saat(7);
      currentTrackTiles = codeToTrack('SR3G2R3G').tiles; lineCache = null;
      const n = currentTrackTiles.length;
      $('sim-ghosts').value = '2'; $('sim-laps').value = '10';
      localStorage.removeItem(DV_STORE); dvDaten = null;
      raceState = 'idle';
      simStart();
      const st = simState;
      if (!st) return null;
      while (st.autos.length > 1) { const b = st.autos.pop(); stopGhost(b.car); }
      const a = st.autos[0];
      raceState = 'racing'; flagState = 'green'; raceFormationLap = false;
      let kv = null, t0 = 0, runde = [], x = null, ab = 0, letzte = null;
      for (let i = 0; i < 2400 && simAn(); i++) {
        simSchritt(45);
        if (a.kachel === kv) continue;
        if (kv !== null) {
          runde[kv] = st.uhr - t0;
          if (a.kachel === 0) {
            if (!x && a.zeiten.length >= 2) {
              const h = runde.map((v) => Math.round(v * anteil)), teile = [0];
              for (let k = 1; k < n; k++) teile.push(teile[k - 1] + h[k - 1]);
              x = dvAusSpur({ v: 1, code: trackToCode(currentTrackTiles, 0), n, ms: teile[n - 1] + h[n - 1], teile }, 'Probe', 'gProbe', 'online');
              dvD().wahl[kiAutoId(a.car)] = x.id;
              ab = a.zeiten.length;
            } else if (x) letzte = runde.slice();
            runde = [];
          }
        }
        kv = a.kachel; t0 = st.uhr;
        if (x && a.zeiten.length >= ab + 4) break;
      }
      return { a, x, z: x ? a.zeiten.slice(ab) : [], letzte };
    };
    try {
      // 1. Machbar: 88 % seiner eigenen Zeiten.
      const r1 = lauf(0.88);
      if (!r1 || !r1.x) f.push('Lauf 1 ohne Drivatar');
      else {
        const ziel = r1.x.ms, z = r1.z.slice(1);
        m.push('Ziel ' + ziel + ' ms, Runden ' + r1.z.map(Math.round).join('/'));
        if (z.length < 3) f.push('zu wenige Runden: ' + r1.z.length);
        if (z.some((v) => Math.abs(v / ziel - 1) > 0.03)) f.push('Runden nicht auf 3 %');
        if (r1.letzte && r1.a.car.dvZ) {
          const h = r1.a.car.dvZ.h, abw = r1.letzte.reduce((s, v, k) => s + Math.abs(v / h[k] - 1), 0) / h.length;
          m.push('Teile im Mittel ' + (abw * 100).toFixed(1) + ' % daneben');
          if (!(abw < 0.1)) f.push('Rhythmus je Teil daneben');
        }
        if (r1.a.car.dvZ && dvAmLimit(r1.a.car.dvZ)) f.push('machbares Ziel als Limit gemeldet');
      }
      if (simAn()) simStop('Selbsttest');
      // 2. Unmoeglich: 60 %. Am Limit (MAX-Profil), und das KI-Fenster sagt es.
      const r2 = lauf(0.6);
      if (!r2 || !r2.x) f.push('Lauf 2 ohne Drivatar');
      else {
        m.push('unmoeglich ' + r2.x.ms + ' ms: ' + r2.z.slice(1).map(Math.round).join('/'));
        if (!r2.a.car.dvZ || !dvAmLimit(r2.a.car.dvZ)) f.push('unmoegliches Ziel nicht als Limit erkannt');
        kiOeffnen(r2.a.car);
        const p = $('ki-dialog').querySelector('.ki-dv-stand');
        const soll = t('Drivatar am Limit: Ziel {z}, dieses Auto schafft hier etwa {a}').split('{z}')[0];
        if (!p || p.textContent.indexOf(soll) !== 0) f.push('KI-Fenster: ' + (p ? p.textContent : 'keine Zeile'));
        kiFenster.hidden = true; kiFensterAuto = null;
      }
    } catch (e) { f.push('Fehler: ' + e.message); }
    finally {
      if (simAn()) simStop('Selbsttest');
      Math.random = merk.r; raceState = merk.rs; flagState = merk.fs;
      try { raceFormationLap = merkFl; } catch (e) { /* egal */ }
      currentTrackTiles = merk.t; lineCache = null;
      if ($('sim-ghosts') && merk.n !== undefined) $('sim-ghosts').value = merk.n;
      if ($('sim-laps') && merk.l !== undefined) $('sim-laps').value = merk.l;
      try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
      dvDaten = null;
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + m.join(', ') };
  });

  // v1.8.151: virtueller NPC mit dem echten Schritt (vfNpcSteuern, Motor, 60 Bilder/s): drei Runden ohne Drivatar messen
  // seine Teilzeiten, dann ein Drivatar mit 85 % davon. Die erste Runde ist die Startrunde, ab der zweiten auf 3 % genau.
  stAdd('Drivatar v1.8.151: virtueller NPC faehrt die Zielzeit (vfNpcSteuern mit Motor, ab der zweiten Runde auf 3 %)', () => {
    const f = [], m = [];
    const merkFlag = flagState;
    let merkFl = false;
    try { merkFl = raceFormationLap; } catch (e) { merkFl = false; }
    const fahre = (tiles, x, runden) => {
      const pts = trackCenterline(tiles), nrm = trackNormals(pts);
      const npc = { auto: 0, modell: null, P: null, idx: 0, s: null, kmh: 0, motor: vfNpcMotor(), bahn: null, offset: 0, faktor: 1,
        x: 0, y: 0, h: 0, raddreh: 0, lenkWinkel: 0, ay: 0, ax: 0, feder: { z: 0, vz: 0, th: 0, vth: 0, ph: 0, vph: 0 } };
      if (x) npc.dv = vfDvZustand(x, tiles);
      vfNpcSteuern(npc, 0, pts, nrm);
      const erg = { zeiten: [], teile: [] };
      let uhr = 0, kv = pts[npc.idx].tile, t0 = 0, rs = -1, runde = [];
      for (let i = 0; i < 60000 && erg.zeiten.length < runden; i++) {
        vfNpcSteuern(npc, 1 / 60, pts, nrm); uhr += 1 / 60;
        const k = pts[npc.idx].tile;
        if (!(k >= 0) || k === kv) continue;
        if (kv >= 0) runde[kv] = (uhr - t0) * 1000;
        t0 = uhr;
        if (k === 0) { if (rs >= 0) { erg.zeiten.push((uhr - rs) * 1000); erg.teile.push(runde); } rs = uhr; runde = []; }
        kv = k;
      }
      return erg;
    };
    try {
      flagState = 'green'; try { raceFormationLap = false; } catch (e) { /* egal */ }
      const tiles = codeToTrack('SR3G2R3G').tiles, n = tiles.length;
      const b = fahre(tiles, null, 3);
      const basis = b.teile[b.teile.length - 1] || [];
      if (basis.length !== n || basis.some((v) => !(v > 0))) f.push('Grundfahrt ohne Teilzeiten');
      else {
        const h = basis.map((v) => Math.round(v * 0.85)), teile = [0];
        for (let k = 1; k < n; k++) teile.push(teile[k - 1] + h[k - 1]);
        const x = { id: 'probe', fahrer: 'Probe', code: trackToCode(tiles, 0), n, ms: teile[n - 1] + h[n - 1], teile };
        const r = fahre(tiles, x, 4);
        m.push('Ziel ' + x.ms + ' ms, Runden ' + r.zeiten.map(Math.round).join('/'));
        const z = r.zeiten.slice(1);
        if (z.length < 3) f.push('zu wenige Runden');
        if (z.some((v) => Math.abs(v / x.ms - 1) > 0.03)) f.push('Runden nicht auf 3 %');
      }
    } catch (e) { f.push('Fehler: ' + e.message); }
    finally {
      flagState = merkFlag;
      try { raceFormationLap = merkFl; } catch (e) { /* egal */ }
    }
    return { ok: !f.length, mass: (f.length ? f.join(' | ') + ' || ' : '') + m.join(', ') };
  });
