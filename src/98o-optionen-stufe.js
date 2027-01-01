  // ============================ OPTIONEN: ANSICHT, SCHNELL-EINSTELLUNG, SUCHE, SETUP (v1.7.13, WIP) ============================
  //
  // BESTELLT (Paket 5 der Liste vom 29.11.): "Optionsstruktur ueberarbeiten, zu viele Optionen ueberfordern", mit
  // Profilen, die der Nutzer umbenannt hat: "Profile umbenennen in: Simple und Complex (Einfach und Erweitert). Ansonsten
  // ist der Vorschlag gut. Baue alles ein." Der Vorschlag:
  //   - Ansicht Einfach / Erweitert: Einfach zeigt je Seite nur die wichtigen Zeilen (OPT_WICHTIG), keine WIP-Zeilen und
  //     nicht die Kacheln fuer Fortgeschrittene (OPT_KACHEL_ERW). "Alle Optionen dieser Seite" klappt den Rest auf.
  //     Ohne Wahl gilt Erweitert (wie bisher); oben steht dann der Hinweis zur ersten Wahl.
  //   - Schnell-Einstellung (globale Presets): Einfach, Erweitert, Party, Simulation - setzen Werte ueber mehrere Seiten.
  //   - Suche ueber alle Optionszeilen (Beschriftung und Erklaertext), Treffer oeffnet die Seite und markiert die Zeile.
  //   - Geleitetes Setup: Schritt fuer Schritt (nur Text) Ansicht, Fahrgefuehl, Rundenzeiten, Ambiente, Tank, Reifen,
  //     Schaden, Getriebe; uebernommen wird erst am Ende.
  //   - Punkt an Zeilen, deren Wert von der Werkseinstellung abweicht; "Seite zuruecksetzen" je Seite.
  //   - Modus: im Modus Virtuell stehen die virtuellen Kacheln oben, Zeilen nur fuer das echte Auto sind ausgeblendet
  //     (OPT_NUR_ECHT), und die Optionen tragen den roten Akzent (CSS body.fm-virtuell #tab-options).
  //   - Schlankere Anzeige in Einfach (CSS body.opt-einfach: kein Delta in der virtuellen Fahrt).

  const OPT_STUFE_STORE = 'omegasim-opt-stufe';
  // Die wichtigen Zeilen je Seite (Id des Reglers in der Zeile). Seiten ohne Liste zeigen in Einfach alles ausser WIP.
  const OPT_WICHTIG = {
    'sub-opt-general': ['setting-cockpit', 'setting-ampel', 'dash-head-toggle', 'setting-unlock-all', 'setting-ontrack', 'setting-fuel-drain', 'pit-enable',
      'setting-crash-schaden', 'setting-wx-radar'],
    'sub-opt-feel': ['driver-assist', 'setting-grip', 'setting-brakepower', 'setting-autoshift', 'setting-brake-reverse', 'setting-topspeed-kmh', 'setting-fuelweight',
      'setting-tyres', 'setting-steer-calib'],
    'sub-opt-sound': ['sound-enable', 'sound-volume', 'ghost-sound', 'amb-enable', 'amb-volume', 'setting-rain', 'tyre-volume'],
    'sub-opt-ansagen': ['setting-announce', 'setting-announce-damage', 'setting-announce-fuel', 'setting-announce-tyre', 'setting-announce-rain',
      'setting-announce-pit', 'setting-announce-battery', 'setting-announce-battery-crit', 'setting-announce-stand-voice-mode'],
    'tab-control': ['race-mode', 'race-limit', 'race-flying', 'race-wx-start', 'race-wx-change', 'race-pit-required', 'race-fuel-start', 'sector-count'],
  };
  // Kacheln, die Einfach ausblendet (data-sub).
  const OPT_KACHEL_ERW = ['opt-vibration', 'opt-ghosts', 'opt-npcbox', 'opt-safetycar', 'opt-telemetrie', 'opt-online', 'opt-studie', 'opt-addon'];
  // Zeilen nur fuer das echte Auto (im Modus Virtuell ausgeblendet).
  const OPT_NUR_ECHT = ['setting-ontrack', 'setting-battery-comp', 'setting-battery-ref', 'setting-announce-battery', 'setting-announce-battery-crit', 'pit-trigger'];
  // Regler ohne sinnvolle Werkseinstellung (kein Punkt, kein Zuruecksetzen).
  const OPT_OHNE_WERK = ['setting-sprache', 'setting-announce-stand-browser-voice', 'setting-announce-stand-browser-voice-key', 'ghost-motor', 'mw-cyl',
    'sess-plot-pick', 'race-wx-seed', 'sim-ghosts', 'sim-laps', 'sim-fast', 'ghost-verhalten'];
  // Seiten mit Zuruecksetzen-Knopf.
  const OPT_SEITEN = ['sub-opt-general', 'sub-opt-feel', 'sub-opt-sound', 'sub-opt-ansagen', 'sub-opt-vibration', 'sub-opt-ghosts', 'sub-opt-npcbox', 'sub-opt-safetycar', 'tab-control'];   // v1.8.105: NPC-Boxenstopp

  function optStufe() { try { const v = localStorage.getItem(OPT_STUFE_STORE); return v === 'einfach' ? 'einfach' : 'erweitert'; } catch (e) { return 'erweitert'; } }
  function optStufeGewaehlt() { try { return !!localStorage.getItem(OPT_STUFE_STORE); } catch (e) { return true; } }
  function optStufeSetzen(s) {
    try { localStorage.setItem(OPT_STUFE_STORE, s === 'einfach' ? 'einfach' : 'erweitert'); } catch (e) { /* privat */ }
    optStufeAnwenden();
  }
  function optRegler(row) { return row.querySelector('input[id]:not([type=file]):not([type=button]):not([type=search]), select[id]'); }
  // Markiert Zeilen und Kacheln (einmal und nach dem Neubau einer Seite). Klassen: opt-erw (in Einfach weg),
  // opt-echt (im Modus Virtuell weg).
  function optStufeMarkieren(root) {
    const seiten = root ? [root] : [...document.querySelectorAll('#tab-options .subpage, #tab-control')];
    for (const s of seiten) {
      if (!s || !s.id) continue;
      s.classList.add('opt-stufe-seite');
      const wichtig = OPT_WICHTIG[s.id];
      let n = 0;
      s.querySelectorAll('.opt-row').forEach((r) => {
        if (r.closest('.menu-preset-box')) { r.classList.add('opt-erw'); return; }
        const el = optRegler(r);
        const wip = !!r.querySelector('.opt-label .wip-tag');
        const erw = wip || (wichtig ? !(el && wichtig.includes(el.id)) : false);
        r.classList.toggle('opt-erw', erw);
        r.classList.toggle('opt-echt', !!(el && OPT_NUR_ECHT.includes(el.id)));
        if (erw && !r.hidden) n++;
      });
      const mb = s.querySelector('.menu-preset-box');
      if (mb) mb.classList.add('opt-erw');
      // Ueberschriften, unter denen in Einfach nichts mehr steht.
      s.querySelectorAll('.opt-head').forEach((h) => {
        let alle = true, zeilen = 0;
        for (let x = h.nextElementSibling; x && !x.classList.contains('opt-head'); x = x.nextElementSibling) {
          if (x.classList.contains('opt-row')) { zeilen++; if (!x.classList.contains('opt-erw') && !x.hidden) alle = false; }
          else if (!x.hidden && !x.classList.contains('opt-alle-knopf') && !x.classList.contains('opt-reset-knopf')) alle = false;
        }
        h.classList.toggle('opt-erw', alle && zeilen > 0);
      });
      let k = s.querySelector(':scope > .opt-alle-knopf');
      if (n && !k) {
        k = document.createElement('button');
        k.type = 'button';
        k.className = 'opt-alle-knopf';
        k.addEventListener('click', () => { s.classList.toggle('opt-alle'); optAlleText(s); });
        s.appendChild(k);
      }
      if (k) { k.dataset.n = n; k.hidden = !n; optAlleText(s); }
      if (OPT_SEITEN.includes(s.id) && !s.querySelector(':scope > .opt-reset-knopf')) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'opt-reset-knopf';
        b.textContent = t('Seite zurücksetzen');
        b.addEventListener('click', () => optSeiteZuruecksetzenFragen(s));
        s.appendChild(b);
      }
      optGeaendertMarkieren(s);
    }
    // Fahrgefuehl: das Austauschfeld (JSON) und seine Knoepfe sind fuer Fortgeschrittene.
    const js = $('preset-json');
    if (js) {
      js.classList.add('opt-erw');
      const vor = js.previousElementSibling, nach = js.nextElementSibling;
      if (vor && vor.tagName === 'P') vor.classList.add('opt-erw');
      if (nach && nach.classList.contains('row')) nach.classList.add('opt-erw');
    }
    // Kacheln der Startseite.
    document.querySelectorAll('#sub-home-options .misc-tile[data-sub]').forEach((k) => k.classList.toggle('opt-erw', OPT_KACHEL_ERW.includes(k.dataset.sub)));
  }
  function optAlleText(s) {
    const k = s.querySelector(':scope > .opt-alle-knopf');
    if (!k) return;
    k.textContent = s.classList.contains('opt-alle') ? t('Weniger Optionen zeigen') : t('Alle Optionen dieser Seite zeigen') + ' (+' + k.dataset.n + ')';
  }
  function optStufeAnwenden() {
    const einfach = optStufe() === 'einfach';
    document.body.classList.toggle('opt-einfach', einfach);
    document.querySelectorAll('.opt-stufe-wahl [data-stufe]').forEach((b) => b.classList.toggle('an', b.dataset.stufe === optStufe()));
    const h = $('opt-stufe-hinweis');
    if (h) h.hidden = optStufeGewaehlt();
    document.querySelectorAll('.opt-stufe-seite').forEach((s) => { s.classList.remove('opt-alle'); optAlleText(s); });
    optModusOrdnen();
  }
  // Im Modus Virtuell stehen die virtuellen Kacheln oben (gleich unter der Startleiste).
  function optModusOrdnen() {
    const v = $('opt-gruppe-virtuell'), f = $('opt-gruppe-fahren'), ton = $('opt-gruppe-ton');
    if (!v || !f || !ton) return;
    const vfM = typeof fahrModusVirtuell === 'function' && fahrModusVirtuell();
    if (vfM) { if (v.nextElementSibling !== f) f.insertAdjacentElement('beforebegin', v); }
    else if (ton.nextElementSibling !== v) ton.insertAdjacentElement('afterend', v);
  }

  // ---- Werte und Werkseinstellung ----
  function optWerk(el) {
    if (el.type === 'checkbox') return el.defaultChecked;
    if (el.tagName === 'SELECT') { const d = [...el.options].find((x) => x.defaultSelected) || el.options[0]; return d ? d.value : ''; }
    return el.defaultValue;
  }
  function optIst(el) { return el.type === 'checkbox' ? el.checked : el.value; }
  function optAbweichend(el) {
    if (!el || OPT_OHNE_WERK.includes(el.id)) return false;
    const w = optWerk(el), i = optIst(el);
    if (el.type === 'range' || el.type === 'number') return Math.abs(+w - +i) > 1e-9;
    return String(w) !== String(i);
  }
  function optGeaendertMarkieren(root) {
    (root || document).querySelectorAll(root ? '.opt-row' : '.opt-stufe-seite .opt-row').forEach((r) => {
      const el = optRegler(r);
      r.classList.toggle('opt-geaendert', !r.hidden && optAbweichend(el));
    });
  }
  function optSeiteZuruecksetzen(s) {
    let n = 0;
    s.querySelectorAll('.opt-row').forEach((r) => {
      if (r.hidden || r.closest('.menu-preset-box')) return;
      const el = optRegler(r);
      if (!el || OPT_OHNE_WERK.includes(el.id) || !optAbweichend(el)) return;
      if (presetSet(el.id, optWerk(el))) n++;
    });
    if (typeof ghostVerhaltenSync === 'function') ghostVerhaltenSync();
    optGeaendertMarkieren(s);
    return n;
  }
  function optSeiteZuruecksetzenFragen(s) {
    const h = s.querySelector('h2');
    konsoleFrage(t('Seite zurücksetzen'), t('Alle Werte dieser Seite auf die Werkseinstellung zurücksetzen?') + (h ? ' (' + h.textContent.trim() + ')' : ''),
      [[t('Zurücksetzen'), () => { const n = optSeiteZuruecksetzen(s); showHudToast(n + ' ' + t('Werte zurückgesetzt')); }], [t('Abbrechen'), null]]);
  }

  // ---- Schnell-Einstellung (globale Presets) ----
  const OPT_SCHNELL = {
    einfach: { name: 'Einfach', fahr: 'arcade', stufe: 'einfach',
      text: 'Arcade-Fahrgefühl, Automatik, kein Tankverbrauch, kein Reifenverschleiß, kein Schaden, Rundenzeiten nur als Ton, keine Sektoren und kein Ambiente; Ansagen nur für Box und Akku. Die Ansicht wird Einfach.',
      v: { 'setting-announce': false, 'setting-announce-sektor': false, 'setting-announce-stand': false, 'setting-announce-damage': false,
        'setting-announce-fuel': false, 'setting-announce-tyre': false, 'setting-announce-rain': false, 'setting-announce-pit': true,
        'setting-announce-battery': true, 'setting-announce-battery-crit': true, 'amb-enable': false, 'setting-fuel-drain': 0, 'setting-tyres': 0,
        'setting-autoshift': true, 'setting-crash-schaden': false, 'sector-count': '1' },
      vf: { 'omegasim-vf-schaltung': 'auto' } },
    erweitert: { name: 'Erweitert', werk: true, stufe: 'erweitert',
      text: 'Alle Menüs (ohne Tastenbelegung) auf die Werkseinstellung: Tank, Reifen, Schaden und alle Ansagen wie ausgeliefert. Die Ansicht wird Erweitert.' },
    party: { name: 'Party', fahr: 'arcade',
      text: 'Für mehrere Spieler: Arcade-Fahrgefühl, kein Schaden, kurze Rennen (5 Runden), Rennstand-Ansagen und Ambiente an.',
      v: { 'setting-crash-schaden': false, 'race-mode': 'laps', 'race-limit': 5, 'setting-announce-stand': true, 'amb-enable': true, 'setting-autoshift': true } },
    simulation: { name: 'Simulation', fahr: 'propacejka',
      text: 'Sport, Handschaltung, Tankverbrauch und Reifenverschleiß normal (mal 1), Schaden an, Bremsfading und drei Sektoren.',
      v: { 'setting-fuel-drain': 1, 'setting-tyres': 1, 'setting-crash-damage': true, 'setting-crash-schaden': true, 'setting-autoshift': false,
        'setting-brake-fade': true, 'sector-count': '3' },
      vf: { 'omegasim-vf-schaltung': 'manuell' } },
  };
  function optSchnellAnwenden(key) {
    const p = OPT_SCHNELL[key];
    if (!p) return 0;
    let n = 0;
    if (p.werk && typeof MNP_BEREICHE !== 'undefined') {
      for (const b of MNP_BEREICHE) { if (!b.pad && b.id !== 'race') n += mnpWerteAnwenden(b, mnpWerksWerte(b)); }
    }
    if (p.fahr && typeof applyPreset === 'function') { applyPreset(p.fahr); n++; }
    for (const [id, v] of Object.entries(p.v || {})) if (presetSet(id, v)) n++;
    for (const [k, v] of Object.entries(p.vf || {})) { try { localStorage.setItem(k, v); } catch (e) { /* privat */ } }
    if (p.stufe) optStufeSetzen(p.stufe);
    try { localStorage.setItem('omegasim-opt-schnell', key); } catch (e) { /* privat */ }
    optGeaendertMarkieren();
    return n;
  }
  function optSchnellFragen(key) {
    const p = OPT_SCHNELL[key];
    if (!p) return;
    konsoleFrage(t('Schnell-Einstellung') + ': ' + t(p.name), t(p.text) + ' ' + t('Deine anderen Einstellungen bleiben.'),
      [[t('Übernehmen'), () => { optSchnellAnwenden(key); showHudToast(t('Schnell-Einstellung') + ': ' + t(p.name)); }], [t('Abbrechen'), null]], true);
  }

  // ---- Suche ----
  function optFalten(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss'); }
  function optSucheIndex() {
    if (typeof vfOptionenSeite === 'function') { try { vfOptionenSeite('opt-virtuell'); vfOptionenSeite('opt-vstrecke'); vfOptionenSeite('opt-vdarstellung'); vfOptionenSeite('opt-heli'); } catch (e) { /* egal */ } }
    optStufeMarkieren();
    const liste = [];
    document.querySelectorAll('#tab-options .subpage .opt-row, #tab-control .opt-row').forEach((r) => {
      if (r.hidden || r.closest('[hidden]') || r.closest('.menu-preset-box')) return;
      const lab = r.querySelector('.opt-label');
      if (!lab) return;
      const kopie = lab.cloneNode(true);
      kopie.querySelectorAll('small, .wip-tag, .opt-info, button').forEach((x) => x.remove());
      const titel = kopie.textContent.replace(/\s+/g, ' ').trim();
      if (!titel) return;
      const sm = lab.querySelector('small');
      const seite = r.closest('.subpage') || r.closest('#tab-control');
      const h2 = seite && seite.querySelector('h2');
      let kopf = null;
      for (let x = r.previousElementSibling; x; x = x.previousElementSibling) if (x.classList.contains('opt-head')) { kopf = x; break; }
      const nurText = (el) => { if (!el) return ''; const k = el.cloneNode(true); k.querySelectorAll('.wip-tag, small').forEach((y) => y.remove()); return k.textContent.replace(/\s+/g, ' ').trim(); };
      const sn = nurText(h2), kn = nurText(kopf);
      liste.push({ r, titel, seite, seiteName: sn + (kn && kn.toLowerCase() !== sn.toLowerCase() ? ' · ' + kn : ''), such: optFalten(titel + ' ' + (sm ? sm.textContent : '') + ' ' + (h2 ? h2.textContent : '')) });
    });
    return liste;
  }
  function optSuchen(q) {
    const w = optFalten(q).split(/\s+/).filter(Boolean);
    if (!w.length) return [];
    const treffer = optSucheIndex().filter((e) => w.every((x) => e.such.includes(x)));
    // Treffer im Titel zuerst.
    treffer.sort((a, b) => (w.every((x) => optFalten(b.titel).includes(x)) ? 1 : 0) - (w.every((x) => optFalten(a.titel).includes(x)) ? 1 : 0));
    return treffer;
  }
  function optSucheZeigen(q) {
    const host = $('opt-suche-treffer'), home = $('sub-home-options');
    if (!host || !home) return;
    const tr = q.trim() ? optSuchen(q) : null;
    home.classList.toggle('opt-sucht', !!tr);
    host.hidden = !tr;
    host.innerHTML = '';
    if (!tr) return;
    if (!tr.length) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = t('Keine Option gefunden.'); host.appendChild(p); return; }
    tr.slice(0, 40).forEach((e) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt-treffer';
      b.innerHTML = '<b></b><span></span>';
      b.querySelector('b').textContent = e.titel;
      b.querySelector('span').textContent = e.seiteName;
      b.addEventListener('click', () => optTrefferOeffnen(e));
      host.appendChild(b);
    });
    if (tr.length > 40) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = '+' + (tr.length - 40); host.appendChild(p); }
  }
  function optTrefferOeffnen(e) {
    const s = e.seite;
    if (!s) return;
    if (s.id === 'tab-control') { if (typeof showTab === 'function') showTab('control'); }
    else if (typeof konsoleZeige === 'function') konsoleZeige('options', s.id.replace(/^sub-/, ''));
    else showSubpage(s.id.replace(/^sub-/, ''));
    if (e.r.classList.contains('opt-erw')) { s.classList.add('opt-alle'); optAlleText(s); }
    setTimeout(() => {
      try { e.r.scrollIntoView({ block: 'center' }); } catch (x) { /* egal */ }
      e.r.classList.add('opt-blitz');
      setTimeout(() => e.r.classList.remove('opt-blitz'), 2200);
    }, 60);
  }

  // ---- Geleitetes Setup (nur Text) ----
  const OPT_SETUP = [
    { titel: 'Ansicht', text: 'Wie viele Optionen willst du sehen? Einfach zeigt nur die wichtigsten, Erweitert alle. Umschalten geht jederzeit oben in den Optionen.',
      wahl: [['Einfach', { stufe: 'einfach' }], ['Erweitert', { stufe: 'erweitert' }]] },
    { titel: 'Fahrgefühl', text: 'Wie soll sich das Auto anfühlen? Arcade verzeiht viel, Sim+ ist ausgewogen, Sport und Simulation sind fordernd.',
      wahl: [['Arcade', { fahr: 'arcade' }], ['Sim+', { fahr: 'simplus' }], ['Sport', { fahr: 'propacejka' }], ['Simulation', { fahr: 'librecorsa' }]] },
    { titel: 'Rundenzeiten', text: 'Nach jeder Runde: die Zeit ansagen oder nur der Rundenton?',
      wahl: [['Ansagen', { v: { 'setting-announce': true } }], ['Nur Ton', { v: { 'setting-announce': false } }]] },
    { titel: 'Hintergrundgeräusche', text: 'Streckenambiente (Publikum, Umgebung) beim Fahren?',
      wahl: [['An', { v: { 'amb-enable': true } }], ['Aus', { v: { 'amb-enable': false } }]] },
    { titel: 'Tank', text: 'Verbraucht das Auto Sprit, so dass du an die Box musst?',
      wahl: [['Verbrauch an', { v: { 'setting-fuel-drain': 1 } }], ['Kein Verbrauch', { v: { 'setting-fuel-drain': 0 } }]] },
    { titel: 'Reifen', text: 'Reifentemperatur und Verschleiß: kalte Reifen am Start, abgenutzte nach langem Stint.',
      wahl: [['An', { v: { 'setting-tyres': 1 } }], ['Aus', { v: { 'setting-tyres': 0 } }]] },
    { titel: 'Schaden', text: 'Machen Crashs Schaden (langsamer bis zur Reparatur in der Box)?',
      wahl: [['Schaden an', { v: { 'setting-crash-damage': true, 'setting-crash-schaden': true } }], ['Kein Schaden', { v: { 'setting-crash-schaden': false } }]] },
    { titel: 'Getriebe', text: 'Automatik oder von Hand schalten (auch für das virtuelle Fahren)?',
      wahl: [['Automatik', { v: { 'setting-autoshift': true }, vf: { 'omegasim-vf-schaltung': 'auto' } }], ['Manuell', { v: { 'setting-autoshift': false }, vf: { 'omegasim-vf-schaltung': 'manuell' } }]] },
  ];
  let optSetupWahl = null;
  function optZurueckText() { return '◀ ' + t('zurück').replace(/^./, (c) => c.toUpperCase()); }
  function optSetupStarten() { optSetupWahl = []; optSetupSchritt(0); }
  function optSetupSchritt(i) {
    if (i >= OPT_SETUP.length) { optSetupFertig(); return; }
    const s = OPT_SETUP[i];
    const knoepfe = s.wahl.map(([name, w]) => [t(name), () => { optSetupWahl[i] = w; optSetupSchritt(i + 1); }]);
    if (i > 0) knoepfe.push([optZurueckText(), () => optSetupSchritt(i - 1)]);
    knoepfe.push([t('Abbrechen'), () => { optSetupWahl = null; }]);
    konsoleFrage(t('Geleitetes Setup') + ' ' + (i + 1) + '/' + OPT_SETUP.length + ': ' + t(s.titel), t(s.text), knoepfe, true);
  }
  function optSetupFertig() {
    const zus = OPT_SETUP.map((s, i) => { const w = s.wahl.find((x) => x[1] === optSetupWahl[i]); return t(s.titel) + ': ' + (w ? t(w[0]) : '-'); }).join(' · ');
    konsoleFrage(t('Geleitetes Setup'), t('So wird eingestellt:') + ' ' + zus,
      [[t('Übernehmen'), () => { const n = optSetupAnwenden(optSetupWahl); optSetupWahl = null; showHudToast(t('Setup übernommen') + ' (' + n + ')'); }],
        [optZurueckText(), () => optSetupSchritt(OPT_SETUP.length - 1)], [t('Abbrechen'), () => { optSetupWahl = null; }]], true);
  }
  // Erst das Fahrgefuehl (es setzt viele Regler), dann die einzelnen Wahlen.
  function optSetupAnwenden(wahl) {
    let n = 0;
    const w = (wahl || []).filter(Boolean);
    w.forEach((x) => { if (x.fahr && typeof applyPreset === 'function') { applyPreset(x.fahr); n++; } });
    w.forEach((x) => {
      for (const [id, v] of Object.entries(x.v || {})) if (presetSet(id, v)) n++;
      for (const [k, v] of Object.entries(x.vf || {})) { try { localStorage.setItem(k, v); } catch (e) { /* privat */ } }
      if (x.stufe) optStufeSetzen(x.stufe);
    });
    optGeaendertMarkieren();
    return n;
  }

  // ---- Einrichten ----
  function optStufeSeite(key) {
    const s = key === 'control' ? $('tab-control') : $('sub-' + key);
    if (s) optStufeMarkieren(s);
  }
  (function optStufeEinrichten() {
    optStufeMarkieren();
    document.querySelectorAll('.opt-stufe-wahl [data-stufe]').forEach((b) => b.addEventListener('click', () => optStufeSetzen(b.dataset.stufe)));
    document.querySelectorAll('#opt-schnell [data-schnell]').forEach((b) => b.addEventListener('click', () => optSchnellFragen(b.dataset.schnell)));
    const setup = $('opt-setup');
    if (setup) setup.addEventListener('click', optSetupStarten);
    const q = $('opt-suche');
    if (q) {
      q.addEventListener('input', () => optSucheZeigen(q.value));
      q.addEventListener('search', () => optSucheZeigen(q.value));
    }
    // Punkt "geaendert" nachfuehren.
    let faellig = null;
    const nach = (e) => {
      const r = e.target && e.target.closest && e.target.closest('.opt-row');
      if (!r) return;
      clearTimeout(faellig);
      faellig = setTimeout(() => r.classList.toggle('opt-geaendert', !r.hidden && optAbweichend(optRegler(r))), 120);
    };
    ['input', 'change'].forEach((ev) => { const a = $('tab-options'), c = $('tab-control'); if (a) a.addEventListener(ev, nach); if (c) c.addEventListener(ev, nach); });
    optStufeAnwenden();
    // Gespeicherte Werte werden erst nach dem Laden in die Regler geschrieben (98b-sicherung.js u. a.).
    setTimeout(() => optGeaendertMarkieren(), 1500);
    if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => {
      document.querySelectorAll('.opt-stufe-seite').forEach(optAlleText);
      document.querySelectorAll('.opt-reset-knopf').forEach((b) => { b.textContent = t('Seite zurücksetzen'); });
    });
  })();
