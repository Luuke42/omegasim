  // ============================== MANYLAPS (Ausgabe, WIP) ==============================
  //
  // BESTELLT (29.11.2026, deepseek-anleitung/MANYLAPS.md): ein eigenes Projekt "manylaps" aus btsr: Replikation des
  // Better-than-average-Effekts (Svenson, 1981, Acta Psychologica 47, 143-148) mit virtuellem Fahren; nur
  // Aussen-Randsteine; Auto Vulture V5.R; Studienformat mit Rueckmeldung; Alter, Geschlecht und Lackfarbe wie im
  // Spielmenue; KEINE Datensammlung vor dem Ethikvotum. 30.11.2026: "build the standalone manylaps study but do not
  // upload it yet".
  //
  // Nur in der Ausgabe (tools/build_manylaps.py): diese Datei liegt in editions/manylaps/, nicht in src/, und kommt
  // nur in manylaps/index.html. editions/manylaps/vor.js hat vorher Senden gesperrt und den Speicher auf
  // "manylaps:..." umgeleitet.
  //
  // Ablauf: Willkommen/Einwilligung -> Alter/Geschlecht -> Lackfarbe -> Steuerung -> 1 Uebungsrunde -> Einschaetzung
  // vorher -> 3 gewertete Runden -> Einschaetzung nachher -> Rueckmeldung -> Danke. Wortlaut, Rundenzahl und Strecke
  // sind Vorschlaege (WIP) und warten auf die Entscheidung des Nutzers.
  const ML_VERSION = '0.1.0';
  // Ethikvotum: erst wenn der Nutzer sagt, dass es vorliegt, wird das true (und ein eigener Endpunkt eingetragen).
  // Solange false, sendet nichts (vor.js sperrt zusaetzlich jedes Senden).
  const MANYLAPS_SENDEN = false;
  const ML_STORE = 'manylaps.v1';
  const ML_UEBUNG_RUNDEN = 1, ML_MESS_RUNDEN = 3;
  const ML_STRECKE = VF_ERSATZ_CODE;   // Balkonia (Vorschlag)
  const ML_GESCHLECHT = [['w', 'weiblich'], ['m', 'männlich'], ['d', 'divers'], ['k', 'keine Angabe']];

  // ---- Uebersetzungen (nur diese Ausgabe; OmegaSims Woerterbuch bleibt unberuehrt) ----
  const ML_TEXTE = {
    'Testbetrieb': ['Test mode', 'Modo de prueba'],
    'Es werden keine Daten gesendet. Alles bleibt auf diesem Gerät.': ['No data is sent. Everything stays on this device.', 'No se envía ningún dato. Todo se queda en este dispositivo.'],
    'Wie gut fährst du?': ['How well do you drive?', '¿Qué tan bien conduces?'],
    'Eine kurze Studie mit virtuellem Fahren: ein paar Fragen, eine Übungsrunde und drei gewertete Runden auf einer Carrera-Bahn. Dauer etwa 8 Minuten.': ['A short study with virtual driving: a few questions, one practice lap and three timed laps on a Carrera track. About 8 minutes.', 'Un estudio breve con conducción virtual: unas preguntas, una vuelta de práctica y tres vueltas cronometradas en una pista Carrera. Unos 8 minutos.'],
    'Einwilligung': ['Consent', 'Consentimiento'],
    'Platzhalter: Der endgültige Einwilligungstext folgt mit dem Ethikvotum.': ['Placeholder: the final consent text follows with the ethics approval.', 'Texto provisional: el texto definitivo de consentimiento llegará con la aprobación ética.'],
    'Die Teilnahme ist freiwillig, und du musst mindestens 18 Jahre alt sein.': ['Taking part is voluntary, and you must be at least 18 years old.', 'La participación es voluntaria y debes tener al menos 18 años.'],
    'Du kannst jederzeit abbrechen. Es entstehen dir keine Nachteile.': ['You can stop at any time. There are no disadvantages for you.', 'Puedes abandonar en cualquier momento. No tendrás ninguna desventaja.'],
    'Erfasst werden Alter, Geschlecht, die gewählte Farbe, deine Einschätzungen, deine Rundenzeiten und das Eingabegerät, mit einem zufälligen Code und ohne deinen Namen.': ['We record age, gender, the chosen colour, your ratings, your lap times and the input device, with a random code and without your name.', 'Se registran la edad, el género, el color elegido, tus valoraciones, tus tiempos por vuelta y el dispositivo de entrada, con un código aleatorio y sin tu nombre.'],
    'Im Testbetrieb wird nichts gesendet; der Datensatz bleibt nur auf diesem Gerät und lässt sich am Ende löschen.': ['In test mode nothing is sent; the record stays on this device only and can be deleted at the end.', 'En modo de prueba no se envía nada; el registro se queda solo en este dispositivo y puede borrarse al final.'],
    'Kontakt': ['Contact', 'Contacto'],
    'folgt': ['to follow', 'pendiente'],
    'Ich bin mindestens 18 Jahre alt.': ['I am at least 18 years old.', 'Tengo al menos 18 años.'],
    'Ich habe den Text gelesen und nehme freiwillig teil.': ['I have read the text and take part voluntarily.', 'He leído el texto y participo voluntariamente.'],
    'Weiter': ['Next', 'Siguiente'],
    'Zurück': ['Back', 'Atrás'],
    'Zu dir': ['About you', 'Sobre ti'],
    'Alter': ['Age', 'Edad'],
    'Geschlecht': ['Gender', 'Género'],
    'weiblich': ['female', 'femenino'],
    'männlich': ['male', 'masculino'],
    'divers': ['diverse', 'diverso'],
    'keine Angabe': ['prefer not to say', 'prefiero no decirlo'],
    'Alter zwischen 18 und 99 eintragen.': ['Enter an age between 18 and 99.', 'Introduce una edad entre 18 y 99.'],
    'Geschlecht wählen (auch „keine Angabe“ geht).': ['Choose a gender ("prefer not to say" is fine).', 'Elige un género ("prefiero no decirlo" también vale).'],
    'Bitte beide Punkte bestätigen.': ['Please confirm both points.', 'Confirma ambos puntos.'],
    'Dein Auto': ['Your car', 'Tu coche'],
    'Vulture V5.R. Wähle eine Farbe; sie gilt in der Fahrt.': ['Vulture V5.R. Choose a colour; it is used in the drive.', 'Vulture V5.R. Elige un color; se usará en la conducción.'],
    'Original': ['Original', 'Original'],
    'Rot': ['Red', 'Rojo'], 'Blau': ['Blue', 'Azul'], 'Weiß': ['White', 'Blanco'], 'Schwarz': ['Black', 'Negro'], 'Gelb': ['Yellow', 'Amarillo'],
    'Violett': ['Purple', 'Violeta'], 'Grün': ['Green', 'Verde'], 'Orange': ['Orange', 'Naranja'],
    'Die Strecke und die Steuerung': ['The track and the controls', 'La pista y los controles'],
    'Alle fahren dieselbe Strecke mit demselben Auto, trocken und bei Tag, allein auf der Bahn.': ['Everyone drives the same track with the same car, dry and in daylight, alone on the track.', 'Todos conducen la misma pista con el mismo coche, en seco y de día, solos en la pista.'],
    'Tastatur: Pfeiltasten (hoch Gas, runter Bremse, links/rechts lenken).': ['Keyboard: arrow keys (up throttle, down brake, left/right steer).', 'Teclado: flechas (arriba acelerar, abajo frenar, izquierda/derecha girar).'],
    'Gamepad: linker Stick lenkt, rechter Trigger Gas, linker Trigger Bremse.': ['Gamepad: left stick steers, right trigger throttle, left trigger brake.', 'Mando: el stick izquierdo gira, gatillo derecho acelera, gatillo izquierdo frena.'],
    'Touch: linke Fläche lenkt, rechte Fläche Gas (oben) und Bremse (unten).': ['Touch: left area steers, right area throttle (top) and brake (bottom).', 'Táctil: el área izquierda gira, la derecha acelera (arriba) y frena (abajo).'],
    'Die Uhr startet, wenn du zum ersten Mal über Start/Ziel fährst. Kommst du von der Bahn ab, setzt dich der Knopf „Zurücksetzen“ zurück.': ['The clock starts the first time you cross start/finish. If you leave the track, the "Reset" button puts you back.', 'El reloj empieza la primera vez que cruzas la salida/meta. Si te sales de la pista, el botón "Reiniciar" te devuelve.'],
    'Übungsrunde starten': ['Start practice lap', 'Empezar vuelta de práctica'],
    'Zuerst eine Übungsrunde zum Kennenlernen. Sie wird nicht gewertet.': ['First one practice lap to get to know the track. It is not counted.', 'Primero una vuelta de práctica para conocer la pista. No cuenta.'],
    'Deine Einschätzung': ['Your rating', 'Tu valoración'],
    'Wie gut fährst du auf dieser Strecke im Vergleich zu den anderen Teilnehmenden?': ['How well do you drive on this track compared with the other participants?', '¿Qué tan bien conduces en esta pista en comparación con los demás participantes?'],
    'Stell ein, wie viel Prozent der anderen Teilnehmenden schlechter fahren als du. 50 % heißt: genau durchschnittlich.': ['Set what percentage of the other participants drive worse than you. 50 % means exactly average.', 'Indica qué porcentaje de los demás participantes conduce peor que tú. 50 % significa exactamente en la media.'],
    'Ich fahre besser als {p} % der anderen.': ['I drive better than {p} % of the others.', 'Conduzco mejor que el {p} % de los demás.'],
    'Bitte den Regler bewegen.': ['Please move the slider.', 'Mueve el control deslizante.'],
    'schlechter als alle': ['worse than everyone', 'peor que todos'],
    'durchschnittlich': ['average', 'en la media'],
    'besser als alle': ['better than everyone', 'mejor que todos'],
    'Jetzt drei gewertete Runden': ['Now three timed laps', 'Ahora tres vueltas cronometradas'],
    'Fahr so schnell, wie du sicher kannst. Gewertet werden alle drei Runden.': ['Drive as fast as you safely can. All three laps count.', 'Conduce tan rápido como puedas con seguridad. Cuentan las tres vueltas.'],
    'Gewertete Runden starten': ['Start timed laps', 'Empezar vueltas cronometradas'],
    'Und jetzt, nach den gewerteten Runden?': ['And now, after the timed laps?', '¿Y ahora, después de las vueltas cronometradas?'],
    'Deine Ergebnisse': ['Your results', 'Tus resultados'],
    'Runde': ['Lap', 'Vuelta'],
    'Übungsrunde': ['Practice lap', 'Vuelta de práctica'],
    'Beste Runde': ['Best lap', 'Mejor vuelta'],
    'Mittel der drei Runden': ['Mean of the three laps', 'Media de las tres vueltas'],
    'Deine Einschätzung vorher': ['Your rating before', 'Tu valoración antes'],
    'Deine Einschätzung nachher': ['Your rating after', 'Tu valoración después'],
    'besser als {p} %': ['better than {p} %', 'mejor que el {p} %'],
    'Wie viele Teilnehmende tatsächlich langsamer waren, zeigen wir hier, sobald die Studie mit Ethikvotum läuft. Im Testbetrieb gibt es noch keinen Vergleich.': ['How many participants were actually slower will be shown here once the study runs with ethics approval. In test mode there is no comparison yet.', 'Cuántos participantes fueron realmente más lentos se mostrará aquí cuando el estudio funcione con aprobación ética. En modo de prueba aún no hay comparación.'],
    'Worum es ging': ['What this was about', 'De qué se trataba'],
    'Die meisten Menschen halten sich für bessere Fahrerinnen und Fahrer als der Durchschnitt, obwohl das nicht für die Mehrheit stimmen kann (Better-than-average-Effekt). Diese Studie prüft, ob das auch beim virtuellen Fahren so ist und ob sich die Einschätzung nach dem Fahren ändert.': ['Most people believe they drive better than average, although that cannot be true for the majority (better-than-average effect). This study tests whether that also holds for virtual driving and whether the rating changes after driving.', 'La mayoría de las personas cree que conduce mejor que la media, aunque eso no puede ser cierto para la mayoría (efecto mejor que la media). Este estudio comprueba si eso también ocurre en la conducción virtual y si la valoración cambia después de conducir.'],
    'Fertig': ['Finish', 'Terminar'],
    'Danke für deine Teilnahme!': ['Thank you for taking part!', '¡Gracias por participar!'],
    'Dein Code': ['Your code', 'Tu código'],
    'Testbetrieb: Der Datensatz liegt nur auf diesem Gerät.': ['Test mode: the record is on this device only.', 'Modo de prueba: el registro está solo en este dispositivo.'],
    'Datensatz löschen': ['Delete record', 'Borrar registro'],
    'Datensatz gelöscht.': ['Record deleted.', 'Registro borrado.'],
    'Von vorn beginnen': ['Start again', 'Empezar de nuevo'],
    'Die Fahrt wurde beendet, bevor alle Runden gefahren waren.': ['The drive ended before all laps were completed.', 'La conducción terminó antes de completar todas las vueltas.'],
    'Nochmal fahren': ['Drive again', 'Conducir de nuevo'],
    'Studie abbrechen': ['Stop the study', 'Abandonar el estudio'],
    'Die Fahrt ließ sich nicht starten. Dieses Gerät oder dieser Browser unterstützt WebGL vielleicht nicht.': ['The drive could not be started. This device or browser may not support WebGL.', 'No se pudo iniciar la conducción. Puede que este dispositivo o navegador no admita WebGL.'],
    'Der Speicher dieses Browsers lässt sich nicht abtrennen; die Studie startet deshalb nicht.': ['This browser\'s storage cannot be separated, so the study does not start.', 'El almacenamiento de este navegador no se puede separar, por eso el estudio no se inicia.'],
    'Runde {n} von {m}': ['Lap {n} of {m}', 'Vuelta {n} de {m}'],
    'Sprache': ['Language', 'Idioma'],
    'Auf Grundlage von OmegaSim (AGPL-3.0)': ['Based on OmegaSim (AGPL-3.0)', 'Basado en OmegaSim (AGPL-3.0)'],
    'Quelltext': ['Source code', 'Código fuente'],
  };
  Object.keys(ML_TEXTE).forEach((k) => {
    if (!Object.prototype.hasOwnProperty.call(I18N_EN, k)) I18N_EN[k] = ML_TEXTE[k][0];
    if (!Object.prototype.hasOwnProperty.call(I18N_ES, k)) I18N_ES[k] = ML_TEXTE[k][1];
  });

  // ---- Zustand ----
  let ml = null;
  function mlNeu() {
    return { schritt: 'willkommen', volljaehrig: false, einwilligung: false, alter: '', geschlecht: '', farbe: 'auto',
             vorher: null, nachher: null, uebung: [], runden: [], fahrt: null, abbrueche: 0, eingabe: {}, code: '' };
  }
  function mlCode() {
    const z = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789', a = new Uint8Array(8);
    try { crypto.getRandomValues(a); } catch (e) { for (let i = 0; i < 8; i++) a[i] = Math.floor(Math.random() * 256); }
    return 'ML-' + Array.from(a, (b) => z[b % z.length]).join('');
  }
  function mlEsc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }
  function mlT(s, w) { let r = t(s); if (w) Object.keys(w).forEach((k) => { r = r.split('{' + k + '}').join(w[k]); }); return r; }
  function mlZeit(ms) {
    if (!(ms > 0)) return '–';
    const s = ms / 1000, spr = (typeof lang === 'string' && lang) || 'de';
    return s.toLocaleString(spr, { minimumFractionDigits: 3, maximumFractionDigits: 3 }) + ' s';
  }
  function mlMittel(r) { return r.length ? Math.round(r.reduce((a, b) => a + b, 0) / r.length) : null; }
  function mlListe() { try { const v = JSON.parse(localStorage.getItem(ML_STORE) || '[]'); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
  function mlListeSchreiben(l) { try { localStorage.setItem(ML_STORE, JSON.stringify(l)); } catch (e) { /* privat */ } }

  // ---- Oberflaeche ----
  const ML_CSS = `
#ml-app{position:fixed;inset:0;z-index:2147483000;overflow:auto;background:#0d1117;color:#e6edf3;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-text-size-adjust:100%}
#ml-app[hidden]{display:none}
#ml-app *{box-sizing:border-box}
.ml-kopf{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid #263041;background:#111821;position:sticky;top:0;z-index:2}
.ml-name{font-weight:800;letter-spacing:.08em;font-size:18px}
.ml-wip{font-size:11px;font-weight:700;padding:1px 6px;border-radius:4px;background:#e3b341;color:#1b1300}
.ml-sprachen{margin-left:auto;display:flex;gap:4px}
#ml-app .ml-sprachen button{min-width:44px;padding:4px 8px;font-size:13px}
.ml-test{background:#3a2a05;color:#f8dd8b;border-bottom:1px solid #5c4710;padding:8px 16px;font-size:14px}
.ml-karte{max-width:640px;margin:20px auto 40px;padding:0 16px}
.ml-karte h1{font-size:24px;margin:8px 0 12px}
.ml-karte h2{font-size:18px;margin:20px 0 8px}
.ml-karte p{margin:8px 0}
.ml-leise{color:#9aa7b4;font-size:14px}
.ml-karte ul{padding-left:20px;margin:8px 0}
.ml-karte li{margin:4px 0}
#ml-app button{font:inherit;color:#e6edf3;background:#1c2633;border:1px solid #33425a;border-radius:8px;padding:10px 16px;cursor:pointer;min-height:44px}
#ml-app button:hover{border-color:#5b7398}
#ml-app button.ml-los{background:#c8102e;border-color:#c8102e;color:#fff;font-weight:700}
#ml-app button.ml-los:disabled{background:#3a2228;border-color:#3a2228;color:#9a8288;cursor:not-allowed}
#ml-app button.ml-an{border-color:#e6edf3;background:#2b3a50}
.ml-knoepfe{display:flex;gap:10px;flex-wrap:wrap;margin-top:20px}
.ml-zeile{display:flex;align-items:center;gap:12px;margin:12px 0;flex-wrap:wrap}
.ml-zeile label{min-width:90px}
#ml-app input[type=number],#ml-app select{font:inherit;color:#e6edf3;background:#0d1117;border:1px solid #33425a;border-radius:8px;padding:8px 10px;min-height:44px}
.ml-haken{display:flex;gap:10px;align-items:flex-start;margin:10px 0;cursor:pointer}
.ml-haken input{width:22px;height:22px;margin-top:2px;flex:none}
.ml-hinweis{color:#f0a3ad;min-height:1.5em;font-size:14px}
.ml-farben{display:grid;grid-template-columns:repeat(auto-fill,minmax(92px,1fr));gap:8px;margin:12px 0}
#ml-app .ml-farben button{display:flex;flex-direction:column;align-items:center;gap:6px;padding:8px}
.ml-tupfer{width:36px;height:36px;border-radius:50%;border:2px solid #fff3;display:block}
.ml-vorschau{display:block;width:100%;max-width:420px;border-radius:10px;margin:8px 0;border:4px solid transparent}
.ml-bahn{max-width:420px;margin:8px 0}
.ml-bahn svg{width:100%;height:auto;display:block}
.ml-regler{margin:20px 0 6px}
.ml-regler input{width:100%;height:36px;accent-color:#c8102e}
.ml-regler.ml-neu input::-webkit-slider-thumb{opacity:0}
.ml-regler.ml-neu input::-moz-range-thumb{opacity:0}
.ml-skala{display:flex;justify-content:space-between;color:#9aa7b4;font-size:13px}
.ml-wert{font-size:20px;font-weight:700;margin:12px 0;min-height:1.5em}
.ml-tab{border-collapse:collapse;width:100%;margin:8px 0}
.ml-tab td{padding:6px 8px;border-bottom:1px solid #263041;text-align:left}
.ml-tab td:last-child{text-align:right;font-variant-numeric:tabular-nums}
.ml-tab tr.ml-beste td{color:#7ee787;font-weight:700}
.ml-code{font:700 20px ui-monospace,Consolas,monospace;letter-spacing:.06em}
.ml-fuss{max-width:640px;margin:0 auto 24px;padding:0 16px;color:#6e7b88;font-size:12px}
.ml-fuss a{color:#8fb4e3}
body.ml-faehrt .vf-knoepfe [data-vf]:not([data-vf="reset"]):not([data-vf="zu"]){display:none!important}
body.ml-faehrt .vf-acc-reifen,body.ml-faehrt .vf-acc-tank,body.ml-faehrt .vf-kamfrei{display:none!important}
.ml-hud{position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:2147482000;background:#000a;color:#fff;padding:4px 12px;border-radius:6px;font:700 15px system-ui,sans-serif;pointer-events:none}
.ml-hud[hidden]{display:none}
.ml-hud{white-space:nowrap}
@media (max-width:600px){.ml-hud{top:56px;font-size:13px}}
@media (max-width:480px){.ml-karte h1{font-size:21px}.ml-kopf{padding:10px 12px}}
`;
  function mlAufbauen() {
    if ($('ml-app')) return;
    const st = document.createElement('style');
    st.textContent = ML_CSS;
    document.head.appendChild(st);
    const app = document.createElement('div');
    app.id = 'ml-app';
    app.setAttribute('data-i18n-skip', '');
    document.body.appendChild(app);
    app.addEventListener('click', mlKlick);
    app.addEventListener('input', mlEingabe);
    app.addEventListener('change', mlEingabe);
    const hud = document.createElement('div');
    hud.className = 'ml-hud';
    hud.id = 'ml-hud';
    hud.setAttribute('data-i18n-skip', '');
    hud.hidden = true;
    document.body.appendChild(hud);
    document.body.classList.add('ml-edition');
    document.title = 'ManyLaps';
  }
  function mlZeigen(an) { const a = $('ml-app'); if (a) a.hidden = !an; document.body.classList.toggle('ml-faehrt', !an); }

  function mlRegler(wert, id) {
    const neu = wert === null || wert === undefined;
    return '<div class="ml-regler' + (neu ? ' ml-neu' : '') + '" id="' + id + '-box"><input type="range" min="0" max="100" step="1" id="' + id + '" value="' + (neu ? 50 : wert) + '" aria-label="' + mlEsc(t('Wie gut fährst du auf dieser Strecke im Vergleich zu den anderen Teilnehmenden?')) + '"></div>'
      + '<div class="ml-skala"><span>0 %<br>' + mlEsc(t('schlechter als alle')) + '</span><span style="text-align:center">50 %<br>' + mlEsc(t('durchschnittlich')) + '</span><span style="text-align:right">100 %<br>' + mlEsc(t('besser als alle')) + '</span></div>'
      + '<div class="ml-wert" id="' + id + '-wert">' + (neu ? '<span class="ml-leise">' + mlEsc(t('Bitte den Regler bewegen.')) + '</span>' : mlEsc(mlT('Ich fahre besser als {p} % der anderen.', { p: wert }))) + '</div>';
  }
  function mlBahnSvg() {
    try {
      const tiles = codeToTrack(ML_STRECKE).tiles;
      const merk = trackRotationDeg;
      trackRotationDeg = 0;
      try { return renderTrackPreview(tiles, null, { detailed: true, echt: true, ohneLinie: true }).html; } finally { trackRotationDeg = merk; }
    } catch (e) { return ''; }
  }

  function mlZeichnen() {
    const app = $('ml-app');
    if (!app) return;
    if (!ml) ml = mlNeu();
    const spr = (typeof lang === 'string' && lang) || 'de';
    app.setAttribute('lang', spr);
    let h = '<div class="ml-kopf"><span class="ml-name">MANYLAPS</span><span class="ml-wip">WIP</span>'
      + '<div class="ml-sprachen" role="group" aria-label="' + mlEsc(t('Sprache')) + '">'
      + ['de', 'en', 'es'].map((s) => '<button type="button" data-ml-sprache="' + s + '"' + (s === spr ? ' class="ml-an" aria-pressed="true"' : ' aria-pressed="false"') + '>' + s.toUpperCase() + '</button>').join('')
      + '</div></div>'
      + '<div class="ml-test"><b>' + mlEsc(t('Testbetrieb')) + ':</b> ' + mlEsc(t('Es werden keine Daten gesendet. Alles bleibt auf diesem Gerät.')) + '</div>'
      + '<div class="ml-karte">';
    const s = ml.schritt;
    const zurueck = '<button type="button" data-ml="zurueck">' + mlEsc(t('Zurück')) + '</button>';
    if (s === 'speicher') {
      h += '<h1>ManyLaps</h1><p>' + mlEsc(t('Der Speicher dieses Browsers lässt sich nicht abtrennen; die Studie startet deshalb nicht.')) + '</p>';
    } else if (s === 'willkommen') {
      h += '<h1>' + mlEsc(t('Wie gut fährst du?')) + '</h1>'
        + '<p>' + mlEsc(t('Eine kurze Studie mit virtuellem Fahren: ein paar Fragen, eine Übungsrunde und drei gewertete Runden auf einer Carrera-Bahn. Dauer etwa 8 Minuten.')) + '</p>'
        + '<h2>' + mlEsc(t('Einwilligung')) + '</h2>'
        + '<p class="ml-leise">' + mlEsc(t('Platzhalter: Der endgültige Einwilligungstext folgt mit dem Ethikvotum.')) + '</p><ul>'
        + ['Die Teilnahme ist freiwillig, und du musst mindestens 18 Jahre alt sein.', 'Du kannst jederzeit abbrechen. Es entstehen dir keine Nachteile.',
           'Erfasst werden Alter, Geschlecht, die gewählte Farbe, deine Einschätzungen, deine Rundenzeiten und das Eingabegerät, mit einem zufälligen Code und ohne deinen Namen.',
           'Im Testbetrieb wird nichts gesendet; der Datensatz bleibt nur auf diesem Gerät und lässt sich am Ende löschen.']
          .map((z) => '<li>' + mlEsc(t(z)) + '</li>').join('') + '</ul>'
        + '<p><b>' + mlEsc(t('Kontakt')) + ':</b> ' + mlEsc(t('folgt')) + '</p>'
        + '<label class="ml-haken"><input type="checkbox" id="ml-18"' + (ml.volljaehrig ? ' checked' : '') + '><span>' + mlEsc(t('Ich bin mindestens 18 Jahre alt.')) + '</span></label>'
        + '<label class="ml-haken"><input type="checkbox" id="ml-ok"' + (ml.einwilligung ? ' checked' : '') + '><span>' + mlEsc(t('Ich habe den Text gelesen und nehme freiwillig teil.')) + '</span></label>'
        + '<p class="ml-hinweis" id="ml-hinweis"></p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="weiter" id="ml-weiter">' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'person') {
      h += '<h1>' + mlEsc(t('Zu dir')) + '</h1>'
        + '<div class="ml-zeile"><label for="ml-alter">' + mlEsc(t('Alter')) + '</label><input type="number" id="ml-alter" min="18" max="99" step="1" inputmode="numeric" style="width:100px" value="' + mlEsc(ml.alter) + '"></div>'
        + '<div class="ml-zeile"><label for="ml-geschlecht">' + mlEsc(t('Geschlecht')) + '</label><select id="ml-geschlecht"><option value="">–</option>'
        + ML_GESCHLECHT.map((g) => '<option value="' + g[0] + '"' + (ml.geschlecht === g[0] ? ' selected' : '') + '>' + mlEsc(t(g[1])) + '</option>').join('') + '</select></div>'
        + '<p class="ml-hinweis" id="ml-hinweis"></p>'
        + '<div class="ml-knoepfe">' + zurueck + '<button type="button" class="ml-los" data-ml="weiter" id="ml-weiter">' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'farbe') {
      const f = VF_LACK_FARBEN.find((x) => x.id === ml.farbe) || VF_LACK_FARBEN[0];
      h += '<h1>' + mlEsc(t('Dein Auto')) + '</h1><p>' + mlEsc(t('Vulture V5.R. Wähle eine Farbe; sie gilt in der Fahrt.')) + '</p>'
        + '<img class="ml-vorschau" src="img/autos/v5r/vorschau.png" alt="Vulture V5.R" style="border-color:' + (f.v || 'transparent') + '">'
        + '<div class="ml-farben" role="group">' + VF_LACK_FARBEN.map((x) => '<button type="button" data-ml-farbe="' + x.id + '" aria-pressed="' + (x.id === ml.farbe) + '"' + (x.id === ml.farbe ? ' class="ml-an"' : '') + '>'
          + '<span class="ml-tupfer" style="background:' + (x.v || 'conic-gradient(#1b3f8f 0 25%,#e8e8e8 0 50%,#c8102e 0 75%,#1b3f8f 0)') + '"></span><span>' + mlEsc(t(x.n)) + '</span></button>').join('') + '</div>'
        + '<div class="ml-knoepfe">' + zurueck + '<button type="button" class="ml-los" data-ml="weiter">' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'steuerung') {
      h += '<h1>' + mlEsc(t('Die Strecke und die Steuerung')) + '</h1>'
        + '<div class="ml-bahn" data-i18n-skip>' + mlBahnSvg() + '</div>'
        + '<p>' + mlEsc(t('Alle fahren dieselbe Strecke mit demselben Auto, trocken und bei Tag, allein auf der Bahn.')) + '</p><ul>'
        + ['Tastatur: Pfeiltasten (hoch Gas, runter Bremse, links/rechts lenken).', 'Gamepad: linker Stick lenkt, rechter Trigger Gas, linker Trigger Bremse.',
           'Touch: linke Fläche lenkt, rechte Fläche Gas (oben) und Bremse (unten).'].map((z) => '<li>' + mlEsc(t(z)) + '</li>').join('') + '</ul>'
        + '<p>' + mlEsc(t('Die Uhr startet, wenn du zum ersten Mal über Start/Ziel fährst. Kommst du von der Bahn ab, setzt dich der Knopf „Zurücksetzen“ zurück.')) + '</p>'
        + '<p><b>' + mlEsc(t('Zuerst eine Übungsrunde zum Kennenlernen. Sie wird nicht gewertet.')) + '</b></p>'
        + '<div class="ml-knoepfe">' + zurueck + '<button type="button" class="ml-los" data-ml="uebung">' + mlEsc(t('Übungsrunde starten')) + '</button></div>';
    } else if (s === 'vorher' || s === 'nachher') {
      const w = s === 'vorher' ? ml.vorher : ml.nachher;
      h += '<h1>' + mlEsc(t('Deine Einschätzung')) + '</h1>'
        + (s === 'nachher' ? '<p><b>' + mlEsc(t('Und jetzt, nach den gewerteten Runden?')) + '</b></p>' : '')
        + '<p style="font-size:18px">' + mlEsc(t('Wie gut fährst du auf dieser Strecke im Vergleich zu den anderen Teilnehmenden?')) + '</p>'
        + '<p class="ml-leise">' + mlEsc(t('Stell ein, wie viel Prozent der anderen Teilnehmenden schlechter fahren als du. 50 % heißt: genau durchschnittlich.')) + '</p>'
        + mlRegler(w, 'ml-regler')
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="weiter" id="ml-weiter"' + (w === null ? ' disabled' : '') + '>' + mlEsc(t('Weiter')) + '</button></div>';
    } else if (s === 'messung-info') {
      h += '<h1>' + mlEsc(t('Jetzt drei gewertete Runden')) + '</h1>'
        + '<p>' + mlEsc(t('Fahr so schnell, wie du sicher kannst. Gewertet werden alle drei Runden.')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="messung">' + mlEsc(t('Gewertete Runden starten')) + '</button></div>';
    } else if (s === 'abbruch') {
      h += '<h1>' + mlEsc(ml.fahrt && ml.fahrt.art === 'uebung' ? t('Übungsrunde') : t('Jetzt drei gewertete Runden')) + '</h1>'
        + '<p>' + mlEsc(t('Die Fahrt wurde beendet, bevor alle Runden gefahren waren.')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="nochmal">' + mlEsc(t('Nochmal fahren')) + '</button>'
        + '<button type="button" data-ml="neu">' + mlEsc(t('Studie abbrechen')) + '</button></div>';
    } else if (s === 'startfehler') {
      h += '<p>' + mlEsc(t('Die Fahrt ließ sich nicht starten. Dieses Gerät oder dieser Browser unterstützt WebGL vielleicht nicht.')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="nochmal">' + mlEsc(t('Nochmal fahren')) + '</button>'
        + '<button type="button" data-ml="neu">' + mlEsc(t('Studie abbrechen')) + '</button></div>';
    } else if (s === 'ergebnis') {
      const r = ml.runden, beste = r.length ? Math.min.apply(null, r) : null;
      h += '<h1>' + mlEsc(t('Deine Ergebnisse')) + '</h1><table class="ml-tab"><tbody>'
        + '<tr class="ml-leise"><td>' + mlEsc(t('Übungsrunde')) + '</td><td>' + mlZeit(ml.uebung[0]) + '</td></tr>'
        + r.map((ms, i) => '<tr' + (ms === beste ? ' class="ml-beste"' : '') + '><td>' + mlEsc(t('Runde')) + ' ' + (i + 1) + '</td><td>' + mlZeit(ms) + '</td></tr>').join('')
        + '<tr><td><b>' + mlEsc(t('Beste Runde')) + '</b></td><td><b>' + mlZeit(beste) + '</b></td></tr>'
        + '<tr><td>' + mlEsc(t('Mittel der drei Runden')) + '</td><td>' + mlZeit(mlMittel(r)) + '</td></tr>'
        + '<tr><td>' + mlEsc(t('Deine Einschätzung vorher')) + '</td><td>' + mlEsc(mlT('besser als {p} %', { p: ml.vorher })) + '</td></tr>'
        + '<tr><td>' + mlEsc(t('Deine Einschätzung nachher')) + '</td><td>' + mlEsc(mlT('besser als {p} %', { p: ml.nachher })) + '</td></tr>'
        + '</tbody></table>'
        + '<p class="ml-leise">' + mlEsc(t('Wie viele Teilnehmende tatsächlich langsamer waren, zeigen wir hier, sobald die Studie mit Ethikvotum läuft. Im Testbetrieb gibt es noch keinen Vergleich.')) + '</p>'
        + '<h2>' + mlEsc(t('Worum es ging')) + '</h2>'
        + '<p>' + mlEsc(t('Die meisten Menschen halten sich für bessere Fahrerinnen und Fahrer als der Durchschnitt, obwohl das nicht für die Mehrheit stimmen kann (Better-than-average-Effekt). Diese Studie prüft, ob das auch beim virtuellen Fahren so ist und ob sich die Einschätzung nach dem Fahren ändert.')) + '</p>'
        + '<div class="ml-knoepfe"><button type="button" class="ml-los" data-ml="weiter">' + mlEsc(t('Fertig')) + '</button></div>';
    } else if (s === 'danke') {
      h += '<h1>' + mlEsc(t('Danke für deine Teilnahme!')) + '</h1>'
        + '<p>' + mlEsc(t('Dein Code')) + ': <span class="ml-code" data-i18n-skip>' + mlEsc(ml.code) + '</span></p>'
        + '<p class="ml-leise">' + mlEsc(ml.geloescht ? t('Datensatz gelöscht.') : t('Testbetrieb: Der Datensatz liegt nur auf diesem Gerät.')) + '</p>'
        + '<div class="ml-knoepfe">' + (ml.geloescht ? '' : '<button type="button" data-ml="loeschen">' + mlEsc(t('Datensatz löschen')) + '</button>')
        + '<button type="button" data-ml="neu">' + mlEsc(t('Von vorn beginnen')) + '</button></div>';
    }
    h += '</div><div class="ml-fuss">ManyLaps ' + ML_VERSION + ' · ' + mlEsc(t('Auf Grundlage von OmegaSim (AGPL-3.0)')) + ' '
      + mlEsc((($('app-version') || {}).textContent || '').trim()) + ' · <a href="https://github.com/LukasRoeseler/btsr" target="_blank" rel="noopener noreferrer">' + mlEsc(t('Quelltext')) + '</a></div>';
    app.innerHTML = h;
    mlPruefen();
  }

  // Formularpruefung (Willkommen, Person): Weiter nur, wenn alles da ist.
  function mlPruefen() {
    const b = $('ml-weiter'), hin = $('ml-hinweis');
    if (!b || !ml) return;
    let fehlt = '';
    if (ml.schritt === 'willkommen') {
      ml.volljaehrig = !!($('ml-18') || {}).checked;
      ml.einwilligung = !!($('ml-ok') || {}).checked;
      if (!ml.volljaehrig || !ml.einwilligung) fehlt = t('Bitte beide Punkte bestätigen.');
    } else if (ml.schritt === 'person') {
      const a = parseInt(($('ml-alter') || {}).value, 10);
      ml.alter = Number.isFinite(a) ? a : '';
      ml.geschlecht = ($('ml-geschlecht') || {}).value || '';
      if (!(a >= 18 && a <= 99)) fehlt = t('Alter zwischen 18 und 99 eintragen.');
      else if (!ml.geschlecht) fehlt = t('Geschlecht wählen (auch „keine Angabe“ geht).');
    } else return;
    b.disabled = !!fehlt;
    if (hin) hin.textContent = fehlt;
  }
  function mlEingabe(ev) {
    if (ev.target && ev.target.id === 'ml-regler') {
      const v = Math.round(+ev.target.value);
      if (ml.schritt === 'vorher') ml.vorher = v; else if (ml.schritt === 'nachher') ml.nachher = v;
      const box = $('ml-regler-box'); if (box) box.classList.remove('ml-neu');
      const w = $('ml-regler-wert'); if (w) w.textContent = mlT('Ich fahre besser als {p} % der anderen.', { p: v });
      const b = $('ml-weiter'); if (b) b.disabled = false;
      return;
    }
    mlPruefen();
  }
  const ML_FOLGE = { willkommen: 'person', person: 'farbe', farbe: 'steuerung', vorher: 'messung-info', nachher: 'ergebnis', ergebnis: 'danke' };
  const ML_VORHER = { person: 'willkommen', farbe: 'person', steuerung: 'farbe' };
  function mlKlick(ev) {
    const sp = ev.target.closest('[data-ml-sprache]');
    if (sp) { if (typeof setLang === 'function') setLang(sp.dataset.mlSprache); mlZeichnen(); return; }
    const fb = ev.target.closest('[data-ml-farbe]');
    if (fb) { ml.farbe = fb.dataset.mlFarbe; mlZeichnen(); return; }
    const b = ev.target.closest('[data-ml]');
    if (!b || b.disabled) return;
    const a = b.dataset.ml;
    if (a === 'weiter') {
      mlPruefen();
      if (b.disabled) return;
      if (ml.schritt === 'ergebnis') mlSpeichern();
      ml.schritt = ML_FOLGE[ml.schritt] || ml.schritt;
    } else if (a === 'zurueck') ml.schritt = ML_VORHER[ml.schritt] || ml.schritt;
    else if (a === 'uebung') { mlFahrtStarten('uebung'); return; }
    else if (a === 'messung') { mlFahrtStarten('messung'); return; }
    else if (a === 'nochmal') { mlFahrtStarten(ml.fahrt ? ml.fahrt.art : 'uebung'); return; }
    else if (a === 'neu') { if (VF.aktiv) virtuellBeenden(); ml = mlNeu(); }
    else if (a === 'loeschen') { mlListeSchreiben(mlListe().filter((x) => x.code !== ml.code)); ml.geloescht = true; }
    mlZeichnen();
    const app = $('ml-app'); if (app) app.scrollTop = 0;
  }

  // ---- Fahrt ----
  // Gleiche Bedingungen fuer alle: Vulture, keine NPCs, kein Geist, GT3-Fahrgefuehl, Automatik, Quality (mit
  // Bildraten-Wache), Mittag, trocken, die gewaehlte Farbe. Alles im eigenen Speicher (vor.js).
  function mlEinstellen() {
    try {
      localStorage.setItem(VF_AUTO_STORE, 'v5r');
      localStorage.setItem(VF_NPC_STORE, '0');
      localStorage.setItem(VF_GEIST_STORE, 'aus');
      localStorage.setItem(VF_SCHALTUNG_STORE, 'auto');
    } catch (e) { /* Speicher */ }
    vfHandlingSetzen('gt3');
    vfGrafikSetzen('qual');
    vfTageszeitSetzen('mittag');
    vfBahnSetzen('kunststoff', false);   // gebaute Bahn: Carrera-Kunststoff
    vfBodenSetzen('rore');
    const f = VF_LACK_FARBEN.find((x) => x.id === ml.farbe) || VF_LACK_FARBEN[0];
    vfLackSetzen(f.v);
    if (typeof setWeather === 'function') { try { setWeather('dry'); } catch (e) { /* ohne */ } }
    vfNpcFest = 0;
  }
  function mlHud(text) { const h = $('ml-hud'); if (!h) return; h.hidden = !text; h.textContent = text || ''; }
  function mlRundeText(f) { return mlT('Runde {n} von {m}', { n: f.runden.length + 1, m: f.soll }) + (f.art === 'uebung' ? ' · ' + t('Übungsrunde') : ''); }
  function mlFahrtStarten(art) {
    if (VF.aktiv) return;
    mlEinstellen();
    ml.fahrt = { art, runden: [], soll: art === 'uebung' ? ML_UEBUNG_RUNDEN : ML_MESS_RUNDEN, fertig: false };
    mlZeigen(false);
    let ok = false;
    try { ok = virtuellStarten({ tiles: codeToTrack(ML_STRECKE).tiles, studie: true }); } catch (e) { ok = false; }
    if (!ok) { mlZeigen(true); ml.schritt = 'startfehler'; mlZeichnen(); return; }
    requestAnimationFrame(mlLichtAus);
    mlHud(mlRundeText(ml.fahrt));
    VF.rundeHook = (ms) => {
      const f = ml.fahrt;
      if (!f || f.fertig) return;
      f.runden.push(ms);
      if (f.runden.length >= f.soll) {
        f.fertig = true;
        mlHud('');
        setTimeout(() => { if (VF.aktiv) virtuellBeenden(); }, 1500);   // die letzte Zeit kurz stehen lassen
      } else mlHud(mlRundeText(f));
    };
    VF.endeHook = mlFahrtEnde;
  }
  function mlFahrtEnde() {
    mlHud('');
    mlZeigen(true);
    const f = ml.fahrt;
    if (!f || !f.fertig) {
      ml.abbrueche++;
      ml.schritt = 'abbruch';
    } else if (f.art === 'uebung') {
      ml.uebung = f.runden.slice();
      ml.schritt = 'vorher';
    } else {
      ml.runden = f.runden.slice();
      ml.schritt = 'nachher';
    }
    mlZeichnen();
    const app = $('ml-app'); if (app) app.scrollTop = 0;
  }

  // Eingabegeraet: was waehrend der Fahrten benutzt wurde.
  window.addEventListener('keydown', (e) => { if (ml && VF.aktiv && /^Arrow|^[wasd]$/i.test(e.key)) ml.eingabe.tastatur = true; }, true);
  window.addEventListener('touchstart', () => { if (ml && VF.aktiv) ml.eingabe.touch = true; }, { capture: true, passive: true });
  window.addEventListener('gamepadconnected', () => { if (ml) ml.eingabe.gamepad = true; });

  // Datensatz (nur auf dem Geraet; Senden erst nach dem Ethikvotum, MANYLAPS_SENDEN).
  function mlDatensatz() {
    const r = ml.runden;
    return {
      code: ml.code, zeit: new Date().toISOString(), version: ML_VERSION,
      omegasim: (($('app-version') || {}).textContent || '').trim().slice(0, 20),
      sprache: (typeof lang === 'string' && lang) || '', alter: ml.alter, geschlecht: ml.geschlecht, farbe: ml.farbe,
      einschaetzung_vorher: ml.vorher, einschaetzung_nachher: ml.nachher,
      uebung_ms: ml.uebung[0] || null, runden_ms: r.slice(), beste_ms: r.length ? Math.min.apply(null, r) : null, mittel_ms: mlMittel(r),
      eingabe: Object.keys(ml.eingabe).sort().join('+') || 'unbekannt',
      bildschirm: window.innerWidth < 600 ? 'klein' : window.innerWidth < 1100 ? 'mittel' : 'gross',
      abbrueche: ml.abbrueche, strecke: ML_STRECKE, randsteine: 'aussen', gesendet: false,
    };
  }
  function mlSpeichern() {
    if (!ml.code) ml.code = mlCode();
    const l = mlListe().filter((x) => x.code !== ml.code);
    l.push(mlDatensatz());
    mlListeSchreiben(l);
    if (MANYLAPS_SENDEN) { /* nach dem Ethikvotum: eigener Endpunkt, nie das Challenge-Blatt von OmegaSim */ }
  }

  // ---- Nur das Auto, keine Einstellungen (BESTELLT 01.12.2026) ----
  // "There should be no settings and it should only be one car, one track, one feeling, one weather, no tyre wear etc.
  // There shouldn't be any sounds except car sounds." Feste Werte der App (wie die Schnell-Einstellung "Einfach", dazu
  // ohne jede Ansage), und die Funktionen, die etwas anderes als das Auto hoeren lassen oder eine Einstellung aendern,
  // tun hier nichts. Die Ausgabe liefert ausserdem nur Klangdateien des Autos aus (editions/manylaps/klang.json).
  const ML_WERTE = { 'setting-announce': false, 'setting-announce-sektor': false, 'setting-announce-stand': false,
    'setting-announce-damage': false, 'setting-announce-fuel': false, 'setting-announce-tyre': false, 'setting-announce-rain': false,
    'setting-announce-pit': false, 'setting-announce-battery': false, 'setting-announce-battery-crit': false, 'amb-enable': false,
    'setting-fuel-drain': 0, 'setting-tyres': 0, 'setting-autoshift': true, 'setting-crash-schaden': false, 'setting-crash-damage': false,
    'sector-count': '1' };
  function mlWerteSetzen() {
    for (const [id, v] of Object.entries(ML_WERTE)) { try { presetSet(id, v); } catch (e) { /* fehlt in dieser Fassung */ } }
  }
  const mlNichts = () => false, mlLeer = () => Promise.resolve(null);
  // Ansagen, Glocken, Menue- und Signaltoene, Umgebung, Tutorialstimme - und ihr Laden.
  if (typeof playAnsageClip === 'function') playAnsageClip = mlNichts;
  if (typeof lapClipsSpielen === 'function') lapClipsSpielen = mlNichts;
  if (typeof ansage === 'function') ansage = mlNichts;
  if (typeof ansageSofort === 'function') ansageSofort = mlNichts;
  if (typeof speakLap === 'function') speakLap = mlNichts;
  if (typeof statusAnsageAusloesen === 'function') statusAnsageAusloesen = mlNichts;
  if (typeof playFuelWarning === 'function') playFuelWarning = mlNichts;
  if (typeof fuelPulse === 'function') fuelPulse = mlNichts;
  if (typeof spielerWechselTon === 'function') spielerWechselTon = mlNichts;
  if (typeof akkuKritischMelden === 'function') akkuKritischMelden = mlNichts;
  if (typeof startAnsageSprechen === 'function') startAnsageSprechen = mlNichts;
  if (typeof startAnsageVorwaermen === 'function') startAnsageVorwaermen = mlNichts;
  if (typeof startAmbienceBeds === 'function') startAmbienceBeds = mlNichts;
  if (typeof playAmbienceOneShot === 'function') playAmbienceOneShot = mlNichts;
  if (typeof scheduleAmbienceEvent === 'function') scheduleAmbienceEvent = mlNichts;
  if (typeof triggerLightning === 'function') triggerLightning = mlNichts;
  if (typeof ansagenPufferSpielen === 'function') ansagenPufferSpielen = mlNichts;
  if (typeof ansagenTextSpielen === 'function') ansagenTextSpielen = mlNichts;
  if (typeof rennstandSprechen === 'function') rennstandSprechen = mlNichts;
  if (typeof playRaceEndFanfare === 'function') playRaceEndFanfare = mlNichts;
  if (typeof playLetzteRundeGlocke === 'function') playLetzteRundeGlocke = mlNichts;
  if (typeof playLapChime === 'function') playLapChime = mlNichts;
  if (typeof playLapChimeUngueltig === 'function') playLapChimeUngueltig = mlNichts;
  if (typeof playTone === 'function') playTone = mlNichts;
  if (typeof tutSprechenEcht === 'function') tutSprechenEcht = mlNichts;
  if (typeof loadVoiceSamples === 'function') loadVoiceSamples = mlLeer;
  if (typeof loadAmbience === 'function') loadAmbience = mlLeer;
  if (typeof rennstandClipsLaden === 'function') rennstandClipsLaden = mlLeer;
  if (typeof zahlenClipsLaden === 'function') zahlenClipsLaden = mlLeer;
  if (typeof rennEreignisClipsLaden === 'function') rennEreignisClipsLaden = mlLeer;
  if (typeof tutClipsLaden === 'function') tutClipsLaden = mlLeer;
  // Einstellungen waehrend der Fahrt: Kamera, Wetter, Flagge/Box, Licht, Pad-Diagnose, Ruecksetz-Automatik, Knopfleiste.
  if (typeof vfKameraWechseln === 'function') vfKameraWechseln = mlNichts;
  if (typeof vfKameraTaste === 'function') vfKameraTaste = mlNichts;
  if (typeof vfWetterKnopf === 'function') vfWetterKnopf = mlNichts;
  if (typeof vfWetterEinmal === 'function') vfWetterEinmal = mlNichts;
  if (typeof vfFlagTaste === 'function') vfFlagTaste = mlNichts;
  if (typeof requestPitStop === 'function') requestPitStop = mlNichts;
  if (typeof vfPadDiagUmschalten === 'function') vfPadDiagUmschalten = mlNichts;
  if (typeof vfAutoResetUmschalten === 'function') vfAutoResetUmschalten = mlNichts;
  if (typeof vfTouchUmschalten === 'function') vfTouchUmschalten = mlNichts;
  if (typeof vfLeisteUmschalten === 'function') vfLeisteUmschalten = mlNichts;
  // Pad: auf den Studienseiten bedient es nicht das verdeckte OmegaSim-Menue; in der Fahrt beendet Options sie (wie Escape).
  const mlAppSichtbar = () => { const a = $('ml-app'); return !!(a && !a.hidden); };
  const mlNurFahrt = (f) => function () { if (mlAppSichtbar()) return false; return f.apply(this, arguments); };
  if (typeof konsolePadTitel === 'function') konsolePadTitel = mlNurFahrt(konsolePadTitel);
  if (typeof menuNavMove === 'function') menuNavMove = mlNurFahrt(menuNavMove);
  if (typeof menuNavActivate === 'function') menuNavActivate = mlNurFahrt(menuNavActivate);
  if (typeof menuNavAdjustPad === 'function') menuNavAdjustPad = mlNurFahrt(menuNavAdjustPad);
  if (typeof menuNavTabWechsel === 'function') menuNavTabWechsel = mlNurFahrt(menuNavTabWechsel);
  if (typeof menuNavOpenInfo === 'function') menuNavOpenInfo = mlNurFahrt(menuNavOpenInfo);
  if (typeof menuNavSeitwaerts === 'function') menuNavSeitwaerts = mlNurFahrt(menuNavSeitwaerts);
  if (typeof konsoleOptionsTaste === 'function') {
    const orig = konsoleOptionsTaste;
    konsoleOptionsTaste = function (gedrueckt) {
      if (VF.aktiv) return orig(gedrueckt);
      konsoleOptionsTaste.vorher = gedrueckt;
      return false;
    };
  }
  // Licht bleibt aus (Mittag; Dreieck/Licht-Knopf schalten es sonst um).
  function mlLichtAus() {
    if (!VF.aktiv) return;
    try { if (headlightsOn) headlightsOn = false; } catch (e) { /* ohne */ }
    requestAnimationFrame(mlLichtAus);
  }

  // ---- Start: die Studie ueberdeckt OmegaSim ----
  function mlStart() {
    mlWerteSetzen();
    mlAufbauen();
    ml = mlNeu();
    if ((window.__mlBlockiert || []).some((x) => x.art === 'speicher')) ml.schritt = 'speicher';
    mlZeichnen();
  }
  if (window.OMEGA_EDITION === 'manylaps') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mlStart); else mlStart();
  }
