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
  // wo sie vorsichtig war, langsamer; und das Rundentempo zieht leicht zu ihrem hin. Immer in den Grenzen der KI (85 bis
  // 104 % der eingestellten Stufe), nicht unter Gelb, in der Box und in der Startrunde (kiLage).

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

  // ---- Der Haken: Faktor auf das Zieltempo (aus kiTempo, 98j) ----
  function dvZustand(car, x) {
    if (!car.dvZ || car.dvZ.id !== x.id || car.dvZ.n !== currentTrackTiles.length) {
      const ziel = dvTeile(x, currentTrackTiles);
      const n = currentTrackTiles.length, h = [];
      if (ziel) for (let k = 0; k < n; k++) h.push((k + 1 < n ? ziel[k + 1] : x.ms) - ziel[k]);
      car.dvZ = { id: x.id, n, h, eigen: new Array(n).fill(0), kachel: null, seit: 0, fSum: 0, fN: 0, faktor: 1 };
    }
    return car.dvZ;
  }
  // Der Faktor aus Profil (wo schneller, wo langsamer) und Tempo (Rundenzeit), aus den eigenen gemessenen Kachelzeiten.
  function dvFaktorRechnen(st, k) {
    const n = st.n, h = st.h, e = st.eigen;
    if (h.length !== n || e.some((x) => !(x > 0))) return 1;
    const H = h.reduce((a, b) => a + b, 0), E = e.reduce((a, b) => a + b, 0);
    if (!(H > 0 && E > 0)) return 1;
    const R = E / H;                                    // >1: der NPC ist langsamer als die Person
    const rel = (i) => (e[i] / h[i]) / R;               // >1: hier ist die Person im Verhaeltnis schneller
    const profil = Math.pow(0.6 * rel(k) + 0.4 * rel((k + 1) % n), 0.6);
    const tempo = Math.pow(R, 0.5);
    return Math.max(0.85, Math.min(1.04, profil * tempo));
  }
  function dvTempo(car) {
    if (!car || car.role !== 'ghost' || !car.ghost || typeof kiLage !== 'function' || !kiLage(car)) return 1;
    const x = dvWahl(car);
    if (!x) return 1;
    const n = currentTrackTiles ? currentTrackTiles.length : 0;
    const ti = car.ghost.tileIndex;
    if (!n || ti === null || ti === undefined) return 1;
    const st = dvZustand(car, x);
    if (st.h.length !== n) return 1;
    const now = performance.now(), k = ((ti % n) + n) % n;
    if (st.kachel !== k) {
      // Kachel fertig: ihre Dauer, bereinigt um den Faktor, der auf ihr galt (sonst jagt das Profil sich selbst).
      if (st.kachel !== null && (st.kachel + 1) % n === k && st.seit) {
        const dauer = now - st.seit, f = st.fN ? st.fSum / st.fN : 1, basis = dauer * f, alt = st.eigen[st.kachel];
        if (dauer > 60 && dauer < 20000 && (!alt || (basis < alt * 3 && basis > alt / 3))) st.eigen[st.kachel] = alt ? alt * 0.6 + basis * 0.4 : basis;
      }
      st.kachel = k; st.seit = now; st.fSum = 0; st.fN = 0;
      st.faktor = dvFaktorRechnen(st, k);
    }
    st.fSum += st.faktor; st.fN++;
    return st.faktor;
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
      t('Fährt im Rhythmus einer echten Person: aus ihrer schnellsten Runde (Zeiten je Bahnteil). Der NPC misst seine eigenen Teilzeiten und wird dort schneller, wo die Person im Verhältnis schneller war, und dort langsamer, wo sie vorsichtig war. Gilt auch ohne „Menschliche KI“, in denselben Grenzen (85 bis 104 %).'),
      esc(x ? dvName(x) : (liste.length ? t('Aus') : t('keiner für diese Strecke'))), () => weiter(-1), () => weiter(1));
    z.dataset.feld = 'drivatar';
    const w = document.createElement('span');
    w.className = 'wip-tag';
    w.textContent = 'WIP';
    z.querySelector('.gk-l').insertBefore(w, z.querySelector('.gk-l small'));
    d.appendChild(z);
    if (x && car.dvZ && car.dvZ.id === x.id) {
      const gemessen = car.dvZ.eigen.filter((v) => v > 0).length;
      const p = document.createElement('div');
      p.className = 'ki-wissen ki-dv-stand';
      p.textContent = gemessen < car.dvZ.n ? t('Drivatar lernt: {k} von {n} Teilen gemessen').replace('{k}', gemessen).replace('{n}', car.dvZ.n)
        : t('Drivatar aktiv: Faktor {f} %').replace('{f}', Math.round(car.dvZ.faktor * 100));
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
      // Unter Gelb / ausserhalb des Rennens: 1.
      raceState = 'idle';
      if (kiTempo(car) !== 1) f.push('wirkt ausserhalb des Rennens');
      raceState = 'racing'; flagState = 'green';
      try { raceFormationLap = false; } catch (e) { /* egal */ }
      // Eine Runde mit gleichen Kachelzeiten (Uhr gestellt): danach ist der Faktor je Teil verschieden.
      const merkNow = performance.now; let uhr = merkNow.call(performance);
      performance.now = () => uhr;
      try {
        for (let r = 0; r < 2; r++) for (let k = 0; k < n; k++) { car.ghost.tileIndex = k; kiTempo(car); uhr += 600; }
        const werte = new Set();
        for (let k = 0; k < n; k++) { car.ghost.tileIndex = k; uhr += 600; werte.add(Math.round(kiTempo(car) * 1000)); }
        if (werte.size < 2) f.push('Faktor je Teil gleich (' + [...werte].join(',') + ')');
        if ([...werte].some((w) => w < 850 || w > 1040)) f.push('ausserhalb 85-104 %: ' + [...werte].join(','));
      } finally { performance.now = merkNow; }
      flagState = 'yellow';
      if (kiTempo(car) !== 1) f.push('wirkt unter Gelb');
    });
    try { if (roh === null) localStorage.removeItem(DV_STORE); else localStorage.setItem(DV_STORE, roh); } catch (e) { /* egal */ }
    dvDaten = null;
    return { ok: !f.length, mass: f.length ? f.join(' | ') : 'Zeile mit WIP und Ladeknopf, Wahl je NPC, nach einer Runde Faktor je Teil verschieden (85-104 %), nicht ausserhalb des Rennens und nicht unter Gelb' };
  });
