  // ============ WAHL-POPUPS DER VIRTUELLEN GARAGE (Kachelraster, v1.8.70, WIP) ==========================
  //
  // v1.8.70 BESTELLT: "Strecken-Popup im virtuellen fahren mit kacheln und bildern der streckenlayouts ersetzen. Außerdem in
  // virtueller garage so ein popup für die fahrzeugwahl machen statt pfeile links/rechts. also, ich drücke auf das fahrzeug
  // thumbnail, dann wähle ich aus allen bildern der autos aus (hoch und runterscrollen) und dann wähle ich die farbe aus aus
  // einem weiteren grid."
  //
  // Zwei Popups mit demselben Kachelraster:
  //   1. Strecke (vfStreckePopupOeffnen in 60d-virtuell.js): je Kachel das Layout von oben und der Name. Das Bild wird aus den
  //      Daten der Strecke selbst gezeichnet (Mittellinie bzw. Teile, derselbe Zeichner wie das Ladebild: vfLadeKarteSvg), die
  //      Editor-Strecke also immer in ihrem aktuellen Stand, und je Strecke gemerkt (vfStreckenBildCache).
  //   2. Fahrzeug (#vf-auto-popup): erst alle Autos (vorschau.webp und Name, hoch und runter scrollbar), dann ein zweites Raster
  //      mit den Farben und Lackierungen des gewaehlten Autos. Erst die Farbe uebernimmt Auto und Farbe zusammen; hat ein Auto
  //      nur eine Farbe, entfaellt das zweite Raster. Zurueck aus dem Farbraster fuehrt ins Autoraster.
  //
  // Bedienung: Tippen/Maus (Kachel anklicken, daneben tippen schliesst), Tastatur (Esc) und Gamepad: jede Kachel ist ein
  // .k-knopf, die Menuefuehrung (50b-menu-nav.js) schaltet im Container deshalb in den Kachelmodus (raeumliches Steuerkreuz,
  // Bestaetigen waehlt, Kreis = konsoleZurueck schliesst bzw. geht eine Stufe zurueck).

  // Eine Kachel: Bild (HTML oder URL), Name, Marke fuer die aktuelle Wahl.
  function vfWahlKachel(opt) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'k-knopf vf-gk' + (opt.aktuell ? ' aktuell' : '') + (opt.gesperrt ? ' gesperrt' : '');
    Object.keys(opt.daten || {}).forEach((k) => { b.dataset[k] = opt.daten[k]; });
    if (opt.aktuell) b.setAttribute('aria-current', 'true');
    if (opt.gesperrt) b.setAttribute('aria-disabled', 'true');
    if (opt.titel) b.title = opt.titel;
    const bild = document.createElement('span');
    bild.className = 'vf-gk-bild';
    if (opt.bildUrl) {
      const img = document.createElement('img');
      img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.draggable = false;
      img.src = opt.bildUrl;
      img.onerror = () => { img.style.visibility = 'hidden'; };
      bild.appendChild(img);
    } else if (opt.bildHtml) bild.innerHTML = opt.bildHtml;
    if (opt.bildStil) bild.style.cssText += opt.bildStil;
    if (opt.gesperrt) {
      const sch = document.createElement('span');
      sch.className = 'vf-gk-schloss';
      sch.setAttribute('aria-hidden', 'true');
      sch.textContent = '🔒';
      bild.appendChild(sch);
    }
    b.appendChild(bild);
    const n = document.createElement('span');
    n.className = 'vf-gk-name';
    n.setAttribute('data-i18n-skip', '');
    n.textContent = opt.name;
    b.appendChild(n);
    if (opt.gesperrt && opt.hinweis) {
      const hi = document.createElement('span');
      hi.className = 'vf-gk-hinweis';
      hi.setAttribute('data-i18n-skip', '');
      hi.textContent = opt.hinweis;
      b.appendChild(hi);
    }
    if (opt.aktuell) { const h = document.createElement('span'); h.className = 'vf-gk-haken'; h.textContent = '✓'; b.appendChild(h); }
    b.onclick = opt.onclick;
    return b;
  }
  // Das Popup selbst (einmal im Dokument): Kopf, scrollbares Raster, Knopf unten. Gibt { raster, zu } zurueck.
  // v1.8.95: ohneWip = true laesst die WIP-Marke weg (Rennmodus-Popup, 70c-renntyp-wahl.js).
  function vfWahlGeruest(f, titel, untertitel, zuText, zuFn, ohneWip) {
    f.innerHTML = '<div class="k-pause-dialog vf-gp-dialog"><h2></h2><div class="vf-gp-unter" hidden></div><div class="vf-gp-raster" tabindex="-1"></div></div>';
    const d = f.firstChild;
    d.querySelector('h2').innerHTML = t(titel) + (ohneWip ? '' : ' <span class="wip-tag">WIP</span>');
    if (untertitel) { const u = d.querySelector('.vf-gp-unter'); u.hidden = false; u.setAttribute('data-i18n-skip', ''); u.textContent = untertitel; }
    const zu = document.createElement('button');
    zu.type = 'button'; zu.className = 'k-knopf vf-gp-zu'; zu.textContent = zuText;
    zu.onclick = zuFn;
    d.appendChild(zu);
    return { raster: d.querySelector('.vf-gp-raster'), zu };
  }
  // Auswahl in der Menuefuehrung auf eine Kachel setzen (Index in den gerenderten .k-knopf.vf-gk, Element oder Selector).
  // v2.0.23: loest ueber .k-knopf.vf-gk auf, damit Kategorie-Kopfzeilen (.vf-gp-kat) die Fokus-Indizes nicht verschieben.
  function vfWahlFokus(ziel, f) {
    if (typeof menuNavEnsureContext !== 'function' || (f && f.hidden)) return;   // erst wenn das Popup sichtbar ist (sonst gilt noch die Garage)
    menuNavEnsureContext();
    const host = f || (typeof menuNavContainer === 'function' ? menuNavContainer() : null);
    const kacheln = host ? [...host.querySelectorAll('.k-knopf.vf-gk')] : [];
    let idx = 0;
    if (typeof ziel === 'number') {
      idx = Math.max(0, kacheln.length ? Math.min(kacheln.length - 1, ziel) : ziel);
    } else if (ziel && ziel.nodeType === 1) {
      idx = Math.max(0, kacheln.indexOf(ziel));
    } else if (typeof ziel === 'string' && host) {
      const el = host.querySelector(ziel);
      idx = el ? Math.max(0, kacheln.indexOf(el)) : 0;
    }
    menuNavIndex = idx; menuNavGezeigt = true; menuNavArmed = false; menuNavRender();
  }

  // ---- Streckenbilder ------------------------------------------------------------------------------------------------
  // Je Strecke das SVG des Layouts von oben. Die gebaute Bahn wird nach ihrem Code gemerkt (ein Eintrag, aendert sich der
  // Code, wird neu gezeichnet), die freien Strecken je Schluessel (die Mittellinie wird dafuer auf hoechstens 480 Punkte
  // ausgeduennt: ein Kachelbild braucht keine 3000 Segmente).
  const vfStreckenBildCache = {};
  function vfStreckenBildDuenn(pts) {
    const n = pts.length, schritt = Math.max(1, Math.ceil(n / 480));
    if (schritt === 1) return pts;
    const r = [];
    for (let i = 0; i < n; i += schritt) r.push(pts[i]);
    return r;
  }
  // Editor-Strecke: ihre Teile, sonst (noch nichts gebaut) die Ersatzstrecke Balkonia wie die Strecken-Kachel auf FAHREN.
  function vfEditorBahnTeile() {
    let tiles = null, ersatz = false;
    try { if (typeof currentTrackTiles !== 'undefined' && currentTrackTiles.length >= 3) tiles = currentTrackTiles; } catch (e) { tiles = null; }
    if (!tiles) {
      // v1.8.105: die Ersatzstrecke der neuesten echten Zeiten (vfErsatzCode), sonst Balkonia.
      try { const p = codeToTrack(vfErsatzCode()); if (p && p.tiles && p.tiles.length >= 3) { tiles = p.tiles; ersatz = true; } } catch (e) { /* ohne */ }
    }
    return { tiles, ersatz };
  }
  // v2.1.56 / v2.1.72: Echte Ultra-Screenshots der Karten fuer die Kategorien "Open World" & "Sonstige".
  const VF_SONSTIGE_BILD = {
    costa_corsa: 'img/strecken/vorschau-costa_corsa.webp',
    rallye: 'img/strecken/vorschau-rallye.webp',
    autobahn: 'img/strecken/vorschau-autobahn.webp',
    mx_compound: 'img/strecken/vorschau-mx_compound.webp',
    flugplatz: 'img/strecken/vorschau-flugplatz.webp',
  };
  function vfStreckenBildUrl(k) {
    return (k && VF_SONSTIGE_BILD[k]) || '';
  }
  function vfStreckenBildSvg(k) {
    if (k === 'costa_corsa') return typeof vfOwVorschauSvg === 'function' ? vfOwVorschauSvg() : '';
    if (k === 'rallye') return typeof vfRallyeVorschauSvg === 'function' ? vfRallyeVorschauSvg() : '';
    if (k === 'autobahn') return typeof vfAutobahnVorschauSvg === 'function' ? vfAutobahnVorschauSvg() : '';
    if (k === 'mx_compound') return typeof vfMxVorschauSvg === 'function' ? vfMxVorschauSvg() : '';
    if (k === 'flugplatz') return typeof vfFlugplatzVorschauSvg === 'function' ? vfFlugplatzVorschauSvg() : '';
    if (k === 'mp_tag') {
      const mp = typeof vfMpAktuelleTiles === 'function' ? vfMpAktuelleTiles() : null;
      if (!mp || !mp.tiles) return '';
      const c = vfStreckenBildCache.mp_tag;
      if (c && c.code === mp.code) return c.svg;
      let svg = '';
      try { svg = vfLadeKarteSvg(mp.tiles, null); } catch (e) { svg = ''; }
      if (svg) vfStreckenBildCache.mp_tag = { code: mp.code, svg };
      return svg;
    }
    if (k) {
      if (vfStreckenBildCache[k]) return vfStreckenBildCache[k];
      const D = typeof vfFreiCache !== 'undefined' ? vfFreiCache[k] : null;
      if (!D || !D.pts) return '';
      let svg = '';
      try { svg = vfLadeKarteSvg(null, vfStreckenBildDuenn(vfSchliessstelle(D.pts))); } catch (e) { svg = ''; }
      if (svg) vfStreckenBildCache[k] = svg;
      return svg;
    }
    const E = vfEditorBahnTeile();
    if (!E.tiles) return '';
    let code = '';
    try { code = (E.ersatz ? 'ersatz:' : '') + trackToCode(E.tiles, E.ersatz ? 0 : trackRotationDeg); } catch (e) { code = E.tiles.length + ''; }
    const c = vfStreckenBildCache[''];
    if (c && c.code === code) return c.svg;
    let svg = '';
    try { svg = vfLadeKarteSvg(E.tiles, null); } catch (e) { svg = ''; }
    if (svg) vfStreckenBildCache[''] = { code, svg };
    return svg;
  }
  // v2.0.44 / v2.1.73: Strecken-Kategorien fuer das Strecken-Popup im virtuellen Fahren (wie vfAutoKategorien bei Fahrzeugen):
  // Carrera Hybrid (Gebaute Bahn + aktuelle Multiplayer-Strecke), Rollrennstrecken, Echte Strecken, Sonstige (Open World, Rallye, Autobahn, MX, Modellflug).
  const VF_STRECKEN_KLASSEN = [
    { id: 'ch', name: 'Carrera Hybrid' },
    { id: 'roll', name: 'Rollrennstrecken' },
    { id: 'echt', name: 'Echte Strecken' },
    { id: 'sonstige', name: 'Sonstige' },
  ];
  function vfStreckeKlasse(k) {
    if (!k || k === 'mp_tag') return 'ch';
    const def = typeof VF_FREIE !== 'undefined' && VF_FREIE[k];
    if (k === 'costa_corsa' || k === 'rallye' || k === 'autobahn' || k === 'flugplatz' || k === 'mx_compound') return 'sonstige';
    if (def && (def.openWorld || def.flugplatz || def.mxCompound)) return 'sonstige';
    if (def && def.massstab > 0) return 'echt';
    return 'roll';
  }
  function vfStreckenKategorien(liste) {
    const alle = Array.isArray(liste) ? liste : (typeof vfStreckenListe === 'function' ? vfStreckenListe() : ['']);
    const jeKat = new Map();
    VF_STRECKEN_KLASSEN.forEach((d) => jeKat.set(d.id, []));
    alle.forEach((k) => {
      const id = vfStreckeKlasse(k);
      if (!jeKat.has(id)) jeKat.set(id, []);
      jeKat.get(id).push(k);
    });
    const gruppen = [];
    VF_STRECKEN_KLASSEN.forEach((d) => {
      const items = jeKat.get(d.id);
      if (items && items.length) gruppen.push({ id: d.id, name: d.name, strecken: items });
    });
    return gruppen;
  }

  // ---- Fahrzeugwahl ---------------------------------------------------------------------------------------------------
  let vfAutoPopupStufe = 'auto';   // 'auto' = Raster der Fahrzeuge, 'farbe' = Raster der Farben des gewaehlten Fahrzeugs
  let vfAutoPopupAuto = '';        // das Fahrzeug, dessen Farben gerade gezeigt werden
  let vfAutoGespId = '';           // v2.1.73: 2x Tippen/Klicken auf ein gesperrtes Auto oeffnet Info- & Freischalt-Popup
  let vfAutoGespZeit = 0;
  function vfAutoPopupOffen() { const f = document.getElementById('vf-auto-popup'); return !!(f && !f.hidden); }
  function vfAutoPopupZu() {
    const f = document.getElementById('vf-auto-popup');
    if (!f || f.hidden) return false;
    f.hidden = true;
    vfAutoPopupStufe = 'auto'; vfAutoPopupAuto = '';
    vfAutoGespId = ''; vfAutoGespZeit = 0;
    if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavRender(); }
    return true;
  }
  // v2.1.73: Info- & Direkt-Freischalt-Popup bei 2x Klick/Tipp auf ein noch nicht freigeschaltetes Fahrzeug.
  function vfAutoFreischaltPopup(autoId, autoName) {
    const name = autoName || (typeof vfAutoName === 'function' ? vfAutoName(autoId) : autoId);
    const anleitung = (typeof vfCcFreischaltAnleitung === 'function' && vfCcFreischaltAnleitung(autoId))
      || (typeof vfCcFortschrittText === 'function' ? vfCcFortschrittText(autoId) : 'Costa Corsa');
    const url = typeof vfVorschauUrl === 'function' ? vfVorschauUrl(autoId) : '';
    const bild = url ? '<img class="k-frage-auto-img" src="' + String(url).replace(/"/g, '&quot;') + '" alt="">' : '';
    const fokusZurueck = () => {
      const p = document.getElementById('vf-auto-popup');
      if (p && !p.hidden) vfWahlFokus('.k-knopf.vf-gk[data-auto="' + autoId + '"]', p);
    };
    const jetztFrei = () => {
      if (typeof vfCcManuellFreischalten === 'function') vfCcManuellFreischalten(autoId);
      else if (typeof vfCcTestFreischalten === 'function') vfCcTestFreischalten(autoId);
      if (typeof showHudToast === 'function') showHudToast(name + ' ' + t('freigeschaltet'));
      if (vfAutoPopupOffen()) vfAutoPopupZeichnen('auto', autoId);
      if (typeof vfGarageNeu === 'function') vfGarageNeu();
      fokusZurueck();
    };
    if (typeof konsoleFrage === 'function') {
      konsoleFrage('🔒 ' + name, anleitung, [
        [t('OK'), fokusZurueck],
        [t('Jetzt freischalten'), jetztFrei],
      ], false, bild);
    } else {
      jetztFrei();
    }
  }
  // Kreis / Esc: aus dem Farbraster ins Autoraster, aus dem Autoraster raus. true = es war offen.
  function vfAutoPopupZurueck() {
    if (!vfAutoPopupOffen()) return false;
    if (vfAutoPopupStufe === 'farbe') { vfAutoPopupZeichnen('auto', vfAutoPopupAuto); return true; }
    return vfAutoPopupZu();
  }
  // Fahrzeug UND Farbe uebernehmen (erst jetzt, nicht schon bei der Wahl des Fahrzeugs), Popup zu, Garage neu.
  function vfAutoPopupUebernehmen(autoId, o) {
    if (typeof vfCcFreigeschaltet === 'function' && !vfCcFreigeschaltet(autoId)) {
      if (typeof showHudToast === 'function') {
        const txt = typeof vfCcFortschrittText === 'function' ? vfCcFortschrittText(autoId) : 'Costa Corsa';
        showHudToast(t('Gesperrt') + ' · ' + txt);
      }
      return;
    }
    const store = ((typeof vfIstRallyeModus === 'function' && vfIstRallyeModus()) || (typeof vfIstGravelModus === 'function' && vfIstGravelModus())) ? VF_RALLYE_AUTO_STORE
      : (typeof vfIstFlugplatzModus === 'function' && vfIstFlugplatzModus()) ? VF_FLUG_AUTO_STORE
      : (typeof vfIstMxModus === 'function' && vfIstMxModus()) ? VF_MX_AUTO_STORE
      : VF_AUTO_STORE;
    try { localStorage.setItem(store, autoId); } catch (e) { /* egal */ }
    // vfLivreeSetzen merkt sich die Lackierung zum gewaehlten Auto: erst das Auto setzen, dann Farbe/Lackierung.
    if (!(typeof vfOhneFarbe === 'function' && vfOhneFarbe(autoId))) {
      vfLackSetzen(o ? o.v : ''); vfLivreeSetzen(o ? o.livree : '');
    }
    vfAutoPopupZu();
    vfGarageNeu();
    // v2.0.55: Direkt nach der Auswahl eines Helikopters / Luftfahrzeugs anzeigen, ob Gyro an oder aus ist.
    if (typeof vfIstLuftId === 'function' && vfIstLuftId(autoId) && typeof showHudToast === 'function') {
      const istSigma = typeof VF_DROHNE_SIGMA !== 'undefined' && autoId === VF_DROHNE_SIGMA;
      const gyroAn = istSigma ? true : (typeof vfHubGyro === 'function' ? vfHubGyro() : true);
      showHudToast(vfAutoName(autoId) + ' · ' + t('Gyro') + ': ' + (gyroAn ? t('An') : t('Aus')));
    }
  }
  function vfAutoPopupFarbBild(autoId, o) {
    // v1.8.95 BESTELLT: "Dafuer sollten auch die Vorschaubilder angezeigt werden." Autos mit Vorgabe-Lackierung (Mustang,
    // Porsche) zeigen je Lackierung und fuer Original das Vorschaubild des Autos statt der Textur.
    if (!o.v) return { bildUrl: vfLivreeVorschauUrl(autoId, o.livree) };
    if (o.livree) {
      const L = VF_LIVREEN_TEX[autoId] && VF_LIVREEN_TEX[autoId][o.livree];
      if (L) return { bildStil: 'background:#222 url("' + vfModellPfad(autoId) + L + '") center/cover no-repeat;' };
      return { bildStil: 'background:repeating-linear-gradient(135deg,#d8d8d8 0 10px,#2a2a2a 10px 20px);' };
    }
    if (o.v) return { bildStil: 'background:linear-gradient(135deg,rgba(255,255,255,.22),rgba(0,0,0,.28)),' + o.v + ';' };
    return { bildStil: 'background:linear-gradient(135deg,#c8102e 0%,#0057b8 50%,#e8e8e8 100%);' };
  }
  // Die Textur je Lackierung (auto.json livree.list[].tex) fuer das Farbfeld; wird beim ersten Oeffnen gelesen.
  const VF_LIVREEN_TEX = {};
  function vfAutoPopupLivreenLesen(autoId, danach) {
    if (!VF_LIVREES[autoId] || VF_LIVREEN_TEX[autoId]) { danach(); return; }
    fetch(vfModellPfad(autoId) + 'auto.json').then((r) => (r.ok ? r.json() : null)).then((m) => {
      const z = {};
      ((m && m.livree && m.livree.list) || []).forEach((l) => { if (l.id && l.tex) z[l.id] = l.tex; });
      VF_LIVREEN_TEX[autoId] = z;
    }).catch(() => { VF_LIVREEN_TEX[autoId] = {}; }).then(danach);
  }
  // v2.0.23: Fahrzeuge fuer das Wahl-Popup nach Klasse (oder Rallye-Unterklasse) gruppieren und deterministisch sortieren.
  function vfAutoKategorien(liste) {
    const alle = Array.isArray(liste) ? liste : vfAutoListe();
    const sprache = typeof lang !== 'undefined' ? lang : 'de';
    const cmp = (a, b) => {
      const na = String((a && a.name) || ''), nb = String((b && b.name) || '');
      const c = na.localeCompare(nb, sprache, { numeric: true, sensitivity: 'base' });
      return c !== 0 ? c : String((a && a.v) || '').localeCompare(String((b && b.v) || ''));
    };
    const gruppen = [];
    const rallyeAn = (typeof vfIstRallyeModus === 'function' && vfIstRallyeModus()) || (typeof vfIstGravelModus === 'function' && vfIstGravelModus());
    if (rallyeAn && typeof VF_RALLYE_UNTERKLASSEN !== 'undefined' && typeof vfAutoRallyeUnterklasse === 'function') {
      const rest = [];
      const jeSub = new Map();
      VF_RALLYE_UNTERKLASSEN.forEach((u) => jeSub.set(u.id, []));
      alle.forEach((a) => {
        const sub = vfAutoRallyeUnterklasse(a.v);
        if (sub && jeSub.has(sub)) jeSub.get(sub).push(a);
        else rest.push(a);
      });
      VF_RALLYE_UNTERKLASSEN.forEach((u) => {
        const items = jeSub.get(u.id);
        if (items && items.length) gruppen.push({ id: u.id, name: u.name, autos: items.slice().sort(cmp) });
      });
      if (rest.length) gruppen.push({ id: 'rally', name: 'Rallye', autos: rest.slice().sort(cmp) });
      return gruppen;
    }
    const reihe = typeof VF_AUTO_KLASSE_REIHENFOLGE !== 'undefined'
      ? VF_AUTO_KLASSE_REIHENFOLGE : ['gt3', 'gt1_dtm', 'f1', 'supercar', 'classic_race', 'classic_fun', 'motorrad', 'rally', 'flug'];
    const jeKl = new Map();
    reihe.forEach((k) => jeKl.set(k, []));
    const rest = [];
    alle.forEach((a) => {
      const k = typeof vfAutoKlasse === 'function' ? vfAutoKlasse(a.v) : '';
      if (k && jeKl.has(k)) jeKl.get(k).push(a);
      else rest.push(a);
    });
    reihe.forEach((k) => {
      const items = jeKl.get(k);
      if (items && items.length) {
        const def = typeof VF_AUTO_KLASSEN !== 'undefined' && VF_AUTO_KLASSEN[k];
        gruppen.push({ id: k, name: def ? def.name : k, autos: items.slice().sort(cmp) });
      }
    });
    if (rest.length) gruppen.push({ id: 'sonstige', name: 'Sonstige', autos: rest.slice().sort(cmp) });
    return gruppen;
  }
  function vfAutoPopupZeichnen(stufe, autoId) {
    const f = document.getElementById('vf-auto-popup');
    if (!f) return;
    vfAutoPopupStufe = stufe; vfAutoPopupAuto = autoId || '';
    if (stufe === 'farbe') {
      const opts = vfLackOptionen(autoId);
      const jetzt = autoId === vfAutoWahl() ? vfLackIndex(autoId) : -1;
      const G = vfWahlGeruest(f, 'Lackierung wählen', vfAutoName(autoId), t('Zurück'), () => vfAutoPopupZurueck());
      opts.forEach((o, i) => {
        G.raster.appendChild(vfWahlKachel(Object.assign({
          daten: { farbe: String(i) }, name: t(o.n), aktuell: i === jetzt,
          onclick: () => vfAutoPopupUebernehmen(autoId, o),
        }, vfAutoPopupFarbBild(autoId, o))));
      });
      if (typeof i18nApply === 'function') i18nApply(f);
      vfWahlFokus(Math.max(0, jetzt), f);
      // Die Lackierungs-Texturen werden nachgeladen (sie sind nur fuer die Farbfelder): danach neu zeichnen, aber nur,
      // wenn man noch im selben Raster steht.
      if (VF_LIVREES[autoId] && !VF_LIVREEN_TEX[autoId]) {
        vfAutoPopupLivreenLesen(autoId, () => { if (vfAutoPopupOffen() && vfAutoPopupStufe === 'farbe' && vfAutoPopupAuto === autoId) vfAutoPopupZeichnen('farbe', autoId); });
      }
      return;
    }
    const liste = vfAutoListe(), jetzt = vfAutoWahl();
    const unter = ((typeof vfIstRallyeModus === 'function' && vfIstRallyeModus()) || (typeof vfIstGravelModus === 'function' && vfIstGravelModus())) ? t('Rallye-Fahrzeuge')
      : (typeof vfIstFlugplatzModus === 'function' && vfIstFlugplatzModus()) ? t('Modellflugplatz · Nur Flugzeuge & Helikopter')
      : (typeof vfIstMxModus === 'function' && vfIstMxModus()) ? t('MX Freestyle Compound · Nur Motocross-Bikes') : '';
    const G = vfWahlGeruest(f, 'Fahrzeug wählen', unter, t('Schließen'), () => vfAutoPopupZu());
    const gruppen = vfAutoKategorien(liste);
    gruppen.forEach((kat) => {
      const hdr = document.createElement('div');
      hdr.className = 'vf-gp-kat';
      hdr.dataset.kat = kat.id;
      hdr.setAttribute('role', 'heading');
      hdr.setAttribute('aria-level', '3');
      const ttl = document.createElement('span');
      ttl.className = 'vf-gp-kat-titel';
      ttl.setAttribute('data-i18n-skip', '');
      ttl.textContent = t(kat.name);
      const cnt = document.createElement('span');
      cnt.className = 'vf-gp-kat-zahl';
      cnt.setAttribute('data-i18n-skip', '');
      cnt.textContent = String(kat.autos.length);
      hdr.appendChild(ttl);
      hdr.appendChild(cnt);
      G.raster.appendChild(hdr);
      kat.autos.forEach((a) => {
        const frei = typeof vfCcFreigeschaltet !== 'function' || vfCcFreigeschaltet(a.v);
        const hinweis = !frei && typeof vfCcFortschrittText === 'function' ? vfCcFortschrittText(a.v) : '';
        G.raster.appendChild(vfWahlKachel({
          daten: { auto: a.v, klasse: kat.id }, name: a.name, titel: frei ? a.name : (a.name + ' · ' + hinweis),
          aktuell: frei && a.v === jetzt, gesperrt: !frei, hinweis, bildUrl: vfVorschauUrl(a.v),
          onclick: () => {
            if (!frei) {
              const jetztMs = performance.now();
              if (vfAutoGespId === a.v && (jetztMs - vfAutoGespZeit) <= 3000) {
                vfAutoGespId = ''; vfAutoGespZeit = 0;
                vfAutoFreischaltPopup(a.v, a.name);
              } else {
                vfAutoGespId = a.v; vfAutoGespZeit = jetztMs;
                if (typeof showHudToast === 'function') {
                  showHudToast(t('Gesperrt') + ' · ' + (hinweis || 'Costa Corsa') + ' — ' + t('Nochmal tippen für Infos & Freischalten'));
                }
              }
              return;
            }
            vfAutoGespId = ''; vfAutoGespZeit = 0;
            // Nur eine Farbe: nichts mehr zu waehlen, das Fahrzeug gilt gleich (mit der aktuellen Farbe).
            const o = vfLackOptionen(a.v);
            if (o.length <= 1) vfAutoPopupUebernehmen(a.v, o[0] || null);
            else vfAutoPopupZeichnen('farbe', a.v);
          },
        }));
      });
    });
    if (typeof i18nApply === 'function') i18nApply(f);
    const zielEl = (autoId && f.querySelector('.k-knopf.vf-gk[data-auto="' + autoId + '"]'))
      || f.querySelector('.k-knopf.vf-gk.aktuell') || 0;
    vfWahlFokus(zielEl, f);
  }
  function vfAutoPopupOeffnen() {
    let f = document.getElementById('vf-auto-popup');
    if (!f) {
      f = document.createElement('div');
      f.className = 'k-pause vf-gp'; f.id = 'vf-auto-popup'; f.hidden = true;
      f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
      f.addEventListener('click', (e) => { if (e.target === f) vfAutoPopupZu(); });
      document.body.appendChild(f);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && vfAutoPopupOffen() && !(typeof konsoleFrageOffen === 'function' && konsoleFrageOffen())) {
          e.preventDefault(); e.stopImmediatePropagation(); vfAutoPopupZurueck();
        }
      }, true);
      if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => { if (vfAutoPopupOffen()) vfAutoPopupZeichnen(vfAutoPopupStufe, vfAutoPopupAuto); });
    }
    vfAutoGespId = ''; vfAutoGespZeit = 0;
    vfAutoPopupZeichnen('auto', '');
    f.hidden = false;
    if (typeof menuNavEnsureContext === 'function') {
      // hidden=false erst nach dem Zeichnen: jetzt gilt der Container, Auswahl auf das aktuelle Fahrzeug neu setzen.
      vfWahlFokus(f.querySelector('.k-knopf.vf-gk.aktuell') || 0, f);
    }
    return true;
  }
