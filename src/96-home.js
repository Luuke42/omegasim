  // ============================== HOME ==============================
  // Der Schirm beim Laden, erreichbar ueber das Logo. Die Zahl der Einstellungen wird
  // zur Laufzeit gezaehlt, damit sie nicht veraltet.
  // At the end of the IIFE like the blocks above: it reads physEngine.config at load time to
  // count the handling parameters, and anything doing that from the middle of the file trips
  // over a const declared further down.

  // The claim on the front page has to be TRUE, so it is counted rather than typed. A number
  // written by hand goes stale on the first new slider and then the front page is lying.
  // countHandlingParams() stand hier und wurde von niemandem gerufen: es ist der Rest
  // der festen Zahl 70 auf der Startseite, die inzwischen gezaehlt wird.

  // DIE STARTSEITE IST SEIT DEM ACC-MENUE DER TITELBILDSCHIRM (51-konsole.js). Drehzahl-
  // nadel, Regen und Blitz der alten Startseite sind mit ihr entfallen, ebenso die Knoepfe
  // "Auto verbinden" und "Zur Garage" - verbunden wird jetzt auf der Kachel AUTO im
  // Fahren-Schirm. Geblieben ist die gezaehlte Zahl der Einstellungen: sie steht jetzt unter
  // Info -> Funktionen.
  //
  // Wieder GEZAEHLT, aber auf einen Zehner abgerundet: "ueber 50" ist kurz, bleibt bei jeder
  // Aenderung wahr und bricht die Zeile nicht um. Gezaehlt werden nur Dinge, die man anfasst -
  // Regler, Ankreuzfelder, Auswahlfelder -, keine Textfelder oder versteckten Hilfsfelder.
  function homeStart() {
    const el = $('home-param-count');
    if (el) {
      const echte = [...document.querySelectorAll(
        '#tab-options input[id], #tab-options select[id], '
        + '#tab-control input[id], #tab-control select[id]')]
        .filter(x => x.type === 'range' || x.type === 'checkbox' || x.tagName === 'SELECT');
      el.textContent = String(Math.max(10, Math.floor(echte.length / 10) * 10));
    }
  }
  homeStart();

  // The two warning tones have no file, so the documentation plays the code. That also means
  // the page can never demonstrate a sound the game no longer makes.
  for (const [id, n] of [['snd-fuel-20', 1], ['snd-fuel-10', 2]]) {
    const b = $(id);
    if (!b) continue;
    b.addEventListener('click', () => {
      if (!audioCtx || !soundEnabled) {
        $('snd-fuel-note').textContent = 'Ton ist aus, in den Optionen einschalten.';
        return;
      }
      $('snd-fuel-note').textContent = '';
      playFuelWarning(n);
    });
  }

  // ---- STARTSCHIRM: KNOEPFE WAEHLEN STATT TASTEN ZEIGEN (v1.3.5) ----
  // BESTELLT: "Auf dem Startbildschirm nicht die Tasten anzeigen, sondern die Buttons mit D-Pad
  // oder Pfeiltasten (oder Maus) waehlbar machen. Standardmaessig ist Start ausgewaehlt und dann
  // blau ausgefuellt so wie aktuell, sodass ich X druecken kann zum Starten (oder A auf
  // Xbox-Controller)." Die Tasten kommen aus 51-konsole.js (konsolePadTitel und der
  // Tastatur-Zuhoerer); hier steht nur, WELCHER Knopf gewaehlt ist und was er tut.
  // v1.7.38: der Tutorial-Knopf ist von der Startseite weg (das Tutorial steckt in der FAHREN-Kachel).
  const HOME_KNOEPFE = ['k-wiki', 'k-steuerung-start', 'k-starten-start'];
  const HOME_START = HOME_KNOEPFE.indexOf('k-starten-start');
  let homeFokus = HOME_START;
  function homeFokusSetzen(i) {
    homeFokus = Math.max(0, Math.min(HOME_KNOEPFE.length - 1, i));
    HOME_KNOEPFE.forEach((id, k) => {
      const el = $(id);
      if (el) el.classList.toggle('k-fokus', k === homeFokus);
    });
  }
  function homeFokusSchritt(d) {
    homeFokusSetzen((homeFokus + d + HOME_KNOEPFE.length) % HOME_KNOEPFE.length);
    if (typeof menuNavTonBewegen === 'function') menuNavTonBewegen();
  }
  function homeFokusAusloesen() {
    const el = $(HOME_KNOEPFE[homeFokus]);
    if (el) el.click();
  }
  HOME_KNOEPFE.forEach((id, k) => {
    const el = $(id);
    if (!el) return;
    // Maus und Tab-Taste waehlen mit: der blaue Knopf ist immer der, den Kreuz/Enter ausloest.
    el.addEventListener('pointerenter', () => homeFokusSetzen(k));
    el.addEventListener('focus', () => homeFokusSetzen(k));
  });
  homeFokusSetzen(HOME_START);

  // ---- TITEL-GLITCH JE BUCHSTABE (v0.8.38) ----
  // BESTELLT: "je Buchstabe je Seite (oben, unten) zufaellig festlegen, ob der Glitch-Effekt
  // blau oder rot ist." Bei jedem Laden neu gewuerfelt; die Animation je Buchstabe versetzt,
  // damit nicht alle im Gleichtakt springen. Der Titel traegt aria-label, die Buchstaben sind
  // fuer Bildschirmleser ausgeblendet.
  (function titelGlitchZerlegen() {
    const farbe = () => (Math.random() < 0.5 ? 'var(--glitch-c)' : 'var(--glitch-r)');
    document.querySelectorAll('.home-titel .home-titel-text').forEach((wort) => {
      const text = wort.textContent;
      wort.textContent = '';
      for (const ch of text) {
        const b = document.createElement('span');
        b.className = 'gl-b';
        b.setAttribute('data-t', ch);
        b.setAttribute('aria-hidden', 'true');
        b.textContent = ch;
        b.style.setProperty('--gl-o', farbe());
        b.style.setProperty('--gl-u', farbe());
        b.style.setProperty('--gl-d', (-Math.random() * 3.2).toFixed(2) + 's');
        b.style.setProperty('--gl-e', (-Math.random() * 2.7).toFixed(2) + 's');
        wort.appendChild(b);
      }
      wort.classList.add('gl-zerlegt');
    });
  })();

  // ---- PATCHNOTES-KNOPF (unten rechts auf dem Startbildschirm) ----
  // Oeffnet ein scrollbares Fenster mit den letzten drei Versions-Abschnitten aus #sub-patchnotes.
  (function patchnotesKnopf() {
    const knopf = $('home-patchnotes'), ueber = $('home-patchnotes-ueber'), inhalt = $('home-patchnotes-inhalt');
    if (!knopf || !ueber || !inhalt) return;
    const quelle = $('sub-patchnotes');
    const fuellen = () => {
      if (!quelle) return;
      inhalt.textContent = '';
      const abschnitte = [];
      let el = quelle.firstElementChild;
      while (el) {
        if (el.tagName === 'P' && el.classList.contains('muted') && el.querySelector('b')) {
          const ul = el.nextElementSibling;
          if (ul && ul.tagName === 'UL' && ul.classList.contains('muted')) abschnitte.push([el, ul]);
        }
        el = el.nextElementSibling;
      }
      for (const [p, ul] of abschnitte.slice(0, 3)) {
        const h = document.createElement('h3');
        h.textContent = t('Version') + ' ' + (p.querySelector('b').textContent || '').trim();   // im Code gesetzt: durch t()
        inhalt.appendChild(h);
        const kopie = ul.cloneNode(true);
        kopie.removeAttribute('id');
        inhalt.appendChild(kopie);
      }
    };
    knopf.addEventListener('click', () => { fuellen(); ueber.hidden = false; });
    const schliessen = $('home-patchnotes-schliessen');
    if (schliessen) schliessen.addEventListener('click', () => { ueber.hidden = true; });
    ueber.addEventListener('click', (e) => { if (e.target === ueber) ueber.hidden = true; });
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ueber.hidden) ueber.hidden = true; });
  })();
