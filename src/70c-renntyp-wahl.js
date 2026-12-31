  // ============ RENNMODUS-POPUP AUF FAHREN UND ANZEIGE DER BOXENWAHL (v1.8.95) ==========================
  //
  // v1.8.95 BESTELLT: "Wenn ich im Fahren Bildschirm (virtuell und echt) auf RACE OPTIONS klicke, dann öffne erst ein Fenster
  // mit den verfügbaren Rennmodi. Zeige darunter dann einen Button an mit "Erweiterte Einstellungen". Nimm dafür auch Kacheln
  // und Bilder."
  // Die Kachel RENNOPTIONEN auf FAHREN (Bild und Knopf "Rennoptionen") oeffnet jetzt zuerst dieses Popup. Es hat dasselbe
  // Kachelraster wie die Strecken- und Fahrzeugwahl (vfWahlKachel / vfWahlGeruest aus 60d2-wahl-popup.js): je Rennmodus das
  // Foto der Rennoptionen-Kachel (RENNTYP_FOTO aus 51-konsole.js; die SVG-Piktogramme dienen nur als Rueckfall ohne Foto) und
  // der Name. Ein Tipp setzt das versteckte Auswahlfeld
  // #race-mode und loest dessen change-Ereignis aus, also dieselben Folgen wie bisher (Limit, Knockout/Time Attack bereit,
  // FAHREN neu). Gezeigt werden nur die erlaubten Modi (renntypErlaubt: virtuell ohne Knockout/Derby, Bahn ohne Derby, Ausdruck
  // ohne Time Attack); waehrend einer laufenden Challenge ist der Modus fest, dann steht nur er da. Darunter fuehrt
  // "Erweiterte Einstellungen" auf die bisherige Seite der Rennoptionen (konsoleZeige('control')).
  // Bedienung wie die anderen Popups: Tippen, daneben tippen schliesst, Esc / Kreis (konsoleZurueck) schliesst, Gamepad und
  // Pfeiltasten im Kachelmodus der Menuefuehrung (50b-menu-nav.js, Container #renntyp-popup).

  // Piktogramme (viewBox 160 x 90, passend zum 16:9-Bildfeld der Kacheln).
  function renntypAuto(x, y, farbe, dreh) {
    return '<g transform="translate(' + x + ' ' + y + ') rotate(' + (dreh || 0) + ')">'
      + '<rect x="-14" y="-9" width="6" height="4" rx="1" fill="#111"/><rect x="8" y="-9" width="6" height="4" rx="1" fill="#111"/>'
      + '<rect x="-14" y="5" width="6" height="4" rx="1" fill="#111"/><rect x="8" y="5" width="6" height="4" rx="1" fill="#111"/>'
      + '<rect x="-17" y="-7" width="34" height="14" rx="5" fill="' + farbe + '"/>'
      + '<rect x="0" y="-5" width="7" height="10" rx="2" fill="#0b0d11" opacity=".75"/></g>';
  }
  function renntypUhr(cx, cy, r, zeiger) {
    return '<g fill="none" stroke="#f3f4f6" stroke-width="4" stroke-linecap="round">'
      + '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '"/>'
      + '<path d="M' + (cx - 6) + ' ' + (cy - r - 7) + 'h12M' + cx + ' ' + (cy - r - 7) + 'v6M' + (cx + r * 0.78) + ' ' + (cy - r * 0.78) + 'l5 -5"/>'
      + '<path d="M' + cx + ' ' + cy + (zeiger || ('l' + (r * 0.45) + ' ' + (-r * 0.55))) + '" stroke="var(--k-blau, #00a3e0)"/></g>'
      + '<circle cx="' + cx + '" cy="' + cy + '" r="3" fill="#f3f4f6"/>';
  }
  function renntypZielflagge(x, y, sp, ze, g) {
    let s = '';
    for (let i = 0; i < ze; i++) for (let j = 0; j < sp; j++) s += '<rect x="' + (x + j * g) + '" y="' + (y + i * g) + '" width="' + g + '" height="' + g + '" fill="' + ((i + j) % 2 ? '#111' : '#f3f4f6') + '"/>';
    return s;
  }
  const RENNTYP_BILD = {
    // Training: freie Runden auf einem Oval, ohne Ende.
    practice: () => '<rect x="22" y="14" width="116" height="62" rx="31" fill="none" stroke="#3b4352" stroke-width="13"/>'
      + '<rect x="22" y="14" width="116" height="62" rx="31" fill="none" stroke="#f3f4f6" stroke-width="1.6" stroke-dasharray="6 6"/>'
      + renntypAuto(80, 76, 'var(--k-blau, #00a3e0)') + '<path d="M66 45c-7-8-17-8-17 0s10 8 17 0 10-8 17-0-10 8-17 0" fill="none" stroke="#f3f4f6" stroke-width="3.2" stroke-linecap="round" transform="translate(14 0)"/>',
    // Time Attack: Stoppuhr und Medaille.
    bestzeit: () => renntypUhr(62, 50, 25)
      + '<path d="M104 18l8 18M128 18l-8 18" stroke="#e53935" stroke-width="7"/><circle cx="116" cy="54" r="17" fill="#d4a017" stroke="#f6dd7a" stroke-width="3"/>'
      + '<path d="M116 44l3 7 7 .5-5.5 4.5 2 7-6.5-4-6.5 4 2-7-5.5-4.5 7-.5z" fill="#fff6c8"/>',
    // Qualifying: Stoppuhr und Startaufstellung, der vorderste Platz (Pole) hervorgehoben.
    qualifying: () => renntypUhr(46, 52, 22)
      + '<g fill="none" stroke="#8a93a3" stroke-width="2.5"><rect x="92" y="54" width="22" height="14" rx="2"/><rect x="122" y="66" width="22" height="14" rx="2"/><rect x="122" y="40" width="22" height="14" rx="2"/></g>'
      + '<rect x="92" y="22" width="22" height="14" rx="2" fill="var(--k-blau, #00a3e0)"/><path d="M84 17h68" stroke="#f3f4f6" stroke-width="2" stroke-dasharray="4 3"/>',
    // Runden (Rennen): Startampel und Zielflagge.
    laps: () => '<rect x="26" y="10" width="108" height="30" rx="6" fill="#1c2029" stroke="#4a5262" stroke-width="2"/><path d="M80 2v8" stroke="#4a5262" stroke-width="4"/>'
      + [44, 62, 80, 98, 116].map((x) => '<circle cx="' + x + '" cy="25" r="8" fill="#e53935"/><circle cx="' + (x - 2.5) + '" cy="22.5" r="2.5" fill="#ff9b94"/>').join('')
      + '<path d="M44 50v36" stroke="#c9ced8" stroke-width="3"/>' + renntypZielflagge(46, 50, 9, 3, 7),
    // Endurance: Uhr mit Sonne und Mond (Tag und Nacht).
    endurance: () => renntypUhr(80, 50, 26, 'l0 -16M80 50l12 7')
      + '<circle cx="28" cy="48" r="9" fill="#f7d117"/><path d="M28 31v5M28 60v5M11 48h5M40 48h5M16 36l3.5 3.5M36.5 56.5l3.5 3.5M16 60l3.5-3.5M36.5 39.5l3.5-3.5" stroke="#f7d117" stroke-width="2.6" stroke-linecap="round"/>'
      + '<path d="M137 35a14 14 0 1 0 6 24a11 11 0 1 1 -6 -24z" fill="#c7d2fe"/>',
    // NPC Knockout: drei Autos, das letzte scheidet aus.
    knockout: () => '<path d="M8 66h144" stroke="#3b4352" stroke-width="2"/>' + renntypAuto(126, 52, 'var(--k-blau, #00a3e0)') + renntypAuto(84, 52, '#f7d117') + renntypAuto(40, 52, '#5b6170')
      + '<path d="M26 34l28 36M54 34l-28 36" stroke="#e53935" stroke-width="6" stroke-linecap="round"/>',
    // Demolition Derby: zwei Autos prallen zusammen.
    derby: () => renntypAuto(48, 52, 'var(--k-blau, #00a3e0)', 22) + renntypAuto(112, 52, '#e53935', -22)
      + '<path d="M80 22l5 15 14-7-6 14 15 4-15 5 6 14-14-7-5 15-5-15-14 7 6-14-15-5 15-4-6-14 14 7z" fill="#f7a400" stroke="#fff3c2" stroke-width="2" stroke-linejoin="round" transform="translate(80 49) scale(.62) translate(-80 -49)"/>',
  };
  function renntypBildSvg(m) {
    const f = RENNTYP_BILD[m];
    if (!f) return '';
    return '<svg class="renntyp-bild" viewBox="0 0 160 90" aria-hidden="true" focusable="false"><rect width="160" height="90" fill="#141922"/>' + f() + '</svg>';
  }

  function renntypPopupOffen() { const f = document.getElementById('renntyp-popup'); return !!(f && !f.hidden); }
  function renntypPopupZu(ohneFokus) {
    const f = document.getElementById('renntyp-popup');
    if (!f || f.hidden) return false;
    f.hidden = true;
    if (typeof menuNavEnsureContext === 'function') { menuNavEnsureContext(); menuNavRender(); }
    if (!ohneFokus && typeof kAktiverTab === 'function' && kAktiverTab() === 'fahren' && typeof konsoleFokusAuf === 'function') konsoleFokusAuf('fa-renn');
    return true;
  }
  // Laufende Challenge: ihr Modus gilt (chSetzen), waehlbar ist dann nichts anderes.
  function renntypFest() { try { return !!chLauf; } catch (e) { return false; } }
  function renntypPopupModi() {
    const s = $('race-mode');
    if (!s) return [];
    if (renntypFest()) return [s.value];
    return [...s.options].map((o) => o.value).filter((m) => (typeof renntypErlaubt === 'function' ? renntypErlaubt(m) : true));
  }
  function renntypPopupWaehlen(m) {
    const s = $('race-mode');
    if (s && !renntypFest() && s.value !== m) {
      s.value = m;
      s.dispatchEvent(new Event('change', { bubbles: true }));
    }
    renntypPopupZu();
    if (typeof konsoleFahrenZeichnen === 'function' && typeof kAktiverTab === 'function' && kAktiverTab() === 'fahren') konsoleFahrenZeichnen();
  }
  function renntypPopupErweitert() {
    renntypPopupZu(true);
    if (typeof konsoleZeige === 'function') konsoleZeige('control');
    else if (typeof showTab === 'function') showTab('control');
  }
  function renntypPopupZeichnen(f) {
    const s = $('race-mode'), jetzt = s ? s.value : '';
    const modi = renntypPopupModi();
    const unter = renntypFest() ? t('Während einer Challenge ist der Rennmodus fest.')
      : (typeof vfIstOpenWorldModus === 'function' && vfIstOpenWorldModus()) ? t('Auf Costa Corsa ist nur freies Fahren möglich.')
      : (typeof vfIstFlugplatzModus === 'function' && vfIstFlugplatzModus()) ? t('Auf dem Modellflugplatz ist nur Training möglich.') : '';
    const G = vfWahlGeruest(f, 'Rennmodus wählen', unter, t('Erweiterte Einstellungen') + ' ▸', () => renntypPopupErweitert(), true);
    f.querySelector('.k-pause-dialog').classList.add('renntyp-dialog');
    modi.forEach((m) => {
      const M = (typeof RACE_MODES !== 'undefined' && RACE_MODES[m]) || { label: m };
      const foto = (typeof RENNTYP_FOTO !== 'undefined' && RENNTYP_FOTO[m]) || '';
      G.raster.appendChild(vfWahlKachel({
        daten: { renntyp: m }, name: t(M.label), titel: M.hint ? t(M.hint) : t(M.label), aktuell: m === jetzt,
        bildUrl: foto || undefined, bildHtml: foto ? undefined : renntypBildSvg(m),
        onclick: () => renntypPopupWaehlen(m),
      }));
    });
    // Unter dem Raster: Erweiterte Einstellungen (Hauptknopf) und Schliessen nebeneinander.
    const reihe = document.createElement('div');
    reihe.className = 'renntyp-knoepfe';
    G.zu.classList.add('renntyp-erweitert');
    G.zu.replaceWith(reihe);
    reihe.appendChild(G.zu);
    const zu = document.createElement('button');
    zu.type = 'button'; zu.className = 'k-knopf vf-gp-zu renntyp-schliessen'; zu.textContent = t('Schließen');
    zu.onclick = () => renntypPopupZu();
    reihe.appendChild(zu);
    if (typeof i18nApply === 'function') i18nApply(f);
    return Math.max(0, modi.indexOf(jetzt));
  }
  function renntypPopupOeffnen() {
    let f = document.getElementById('renntyp-popup');
    if (!f) {
      f = document.createElement('div');
      f.className = 'k-pause vf-gp renntyp-popup'; f.id = 'renntyp-popup'; f.hidden = true;
      f.setAttribute('role', 'dialog'); f.setAttribute('aria-modal', 'true');
      f.addEventListener('click', (e) => { if (e.target === f) renntypPopupZu(); });
      document.body.appendChild(f);
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && renntypPopupOffen()) { e.preventDefault(); e.stopImmediatePropagation(); renntypPopupZu(); }
      }, true);
      if (typeof i18nOnLangChange === 'function') i18nOnLangChange(() => { if (renntypPopupOffen()) renntypPopupZeichnen(f); });
    }
    const idx = renntypPopupZeichnen(f);
    f.hidden = false;
    vfWahlFokus(idx, f);
    return true;
  }

  // ---- Anzeige der Boxenwahl (Reifen und Tankmenge) -------------------------------------------------------------------
  //
  // v1.8.95 BESTELLT: "Im virtuellen Fahren funktionieren die Tasten für Reifen und Tankmenge für Pitstop glaube ich, aber
  // nirgendwo wird etwas dazu angezeigt. Wenn ich sie drücke, blende kurz ein Tanksymbol mit der zu tankenden Menge (also 0l,
  // 55l, 110l) und ein Reifensymbol mit der Reifenmischung ein."
  // L1/R1 (bindings.tyreSelect / fuelSelect, 90-ghosts.js) rufen pitMischungWeiter() und pitVorwahlSchalten('refuel')
  // (70-race.js). Echt zeigt die Abstimmungskachel im Cockpit beides (race-pit-tyre / race-pit-fuel), dazu der HUD-Text.
  // In der virtuellen Fahrt gibt es diese Kachel nicht, und der kurze Text oben ging unter. Dort erscheinen jetzt fuer zwei
  // Sekunden rechts oben (unter der Knopfleiste, weg von der Fahrbahnmitte) ein Zapfsaeulen-Symbol mit der Menge in Litern und
  // ein Reifen in der Farbe der Mischung mit ihrem Namen; was gerade verstellt wurde, ist hervorgehoben.
  const PIT_WAHL_MS = 2000;
  let pitWahlTimer = null;
  const PIT_WAHL_TANK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 21V5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v16" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>'
    + '<path d="M2.5 21h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="6.5" y="5.5" width="6" height="5" rx="1" fill="currentColor"/>'
    + '<path d="M15 9h2.2a1.6 1.6 0 0 1 1.6 1.6v6.2a1.6 1.6 0 0 0 3.2 0V8.5L19 5.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function pitWahlReifenSvg(farbe, regen) {
    return '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="10" fill="#15171c" stroke="#2c3038" stroke-width="1.5"/>'
      + '<circle cx="12" cy="12" r="7.2" fill="none" stroke="' + farbe + '" stroke-width="2.4"/><circle cx="12" cy="12" r="4.2" fill="#9aa3b2"/><circle cx="12" cy="12" r="1.4" fill="#15171c"/>'
      + (regen ? '<path d="M5 5.5l1.6 1.6M18.9 5.5l-1.6 1.6M5 18.5l1.6-1.6M18.9 18.5l-1.6-1.6" stroke="#cfd6e2" stroke-width="1.4" stroke-linecap="round"/>' : '') + '</svg>';
  }
  // Der Stand fuer Auto 1: Mischung fuer den naechsten Stopp und die zu tankende Menge (im Stopp der laufende Plan).
  function pitWahlStand() {
    let tank = 0;
    try { tank = (pitState === 'servicing' && pitPlan) ? pitPlan.refuel : pitVorwahlIst('refuel'); } catch (e) { tank = 0; }
    const mix = typeof pitMischungWahl === 'function' ? pitMischungWahl() : 'mittel';
    return { liter: fuelLiters(tankZielNorm(tank)), mix, mixName: mischungName(mix), mixFarbe: mischungFarbe(mix), regen: mix === 'regen' };
  }
  // was: 'reifen' oder 'tank'. true = gezeigt (nur in der virtuellen Fahrt), sonst bleibt es beim HUD-Text.
  function pitWahlAnzeigen(was) {
    if (!(typeof vfAktiv === 'function' && vfAktiv()) || (typeof vfOwAktiv === 'function' && vfOwAktiv())) return false;
    let el = document.getElementById('pit-wahl-anzeige');
    if (!el) {
      el = document.createElement('div');
      el.id = 'pit-wahl-anzeige'; el.className = 'pit-wahl'; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite');
      el.setAttribute('data-i18n-skip', '');
      document.body.appendChild(el);
    }
    const S = pitWahlStand();
    el.innerHTML = '<div class="pit-wahl-zeile" data-art="tank"><span class="pit-wahl-ikon"></span><span class="pit-wahl-text"><small></small><b></b></span></div>'
      + '<div class="pit-wahl-zeile" data-art="reifen"><span class="pit-wahl-ikon"></span><span class="pit-wahl-text"><small></small><b></b></span></div>';
    const [zt, zr] = el.querySelectorAll('.pit-wahl-zeile');
    zt.querySelector('.pit-wahl-ikon').innerHTML = PIT_WAHL_TANK_SVG;
    zt.querySelector('small').textContent = t('Tanken');
    zt.querySelector('b').textContent = S.liter + ' l';
    zt.classList.toggle('aus', S.liter <= 0);
    zr.querySelector('.pit-wahl-ikon').innerHTML = pitWahlReifenSvg(S.mixFarbe, S.regen);
    zr.querySelector('small').textContent = t('Reifen');
    zr.querySelector('b').textContent = S.mixName;
    zt.classList.toggle('neu', was === 'tank');
    zr.classList.toggle('neu', was === 'reifen');
    el.dataset.was = was;
    el.classList.remove('zu');
    el.hidden = false;
    clearTimeout(pitWahlTimer);
    pitWahlTimer = setTimeout(() => { el.classList.add('zu'); pitWahlTimer = setTimeout(() => { el.hidden = true; }, 260); }, PIT_WAHL_MS);
    return true;
  }
  function pitWahlAusblenden() {
    clearTimeout(pitWahlTimer);
    const el = document.getElementById('pit-wahl-anzeige');
    if (el) { el.hidden = true; el.classList.remove('zu'); }
  }
